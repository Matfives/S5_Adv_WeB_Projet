-- MySQL 8.0.45 / Workbench. See docs/MIGRATION_001.md before execution.
-- Stop all writers. Review the backup and this file first. Use a fresh session.
-- DDL implicitly commits. ROLLBACK cannot undo the sequence of ALTERs.
-- The final CALL defaults to a refusal. Even routine creation is DDL.
USE Restaurant;

DELIMITER $$
CREATE PROCEDURE matking_upgrade_001(IN reviewed BOOLEAN, IN finalize_accounts BOOLEAN)
SQL SECURITY INVOKER
BEGIN
  DECLARE old_key VARCHAR(255);
  DECLARE has_email BOOLEAN;
  DECLARE has_hash BOOLEAN;
  DECLARE has_quantity BOOLEAN;
  DECLARE delete_action VARCHAR(20);
  DECLARE pending_accounts INT;
  DECLARE before_users BIGINT;
  DECLARE before_lines BIGINT;

  IF NOT (reviewed <=> TRUE) OR LOWER(DATABASE()) <> 'restaurant'
     OR @@foreign_key_checks <> 1 OR @@autocommit <> 1
     OR @@sql_mode NOT REGEXP 'STRICT_(TRANS|ALL)_TABLES' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Review backup and migration, use Restaurant, strict mode, autocommit and FK checks on';
  END IF;

  -- Validate the audited starting point before any application table DDL.
  IF (SELECT COUNT(*) FROM information_schema.tables
      WHERE table_schema = DATABASE() AND engine = 'InnoDB'
        AND LOWER(table_name) IN ('users','order_','restaurants','dish','serve')) <> 5 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Expected all five InnoDB tables';
  END IF;

  SELECT COUNT(*) INTO before_users FROM Users;
  SELECT COUNT(*) INTO before_lines FROM order_;
  SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
    INTO old_key FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'order_' AND index_name = 'PRIMARY';
  IF old_key IS NULL OR old_key NOT IN ('user_id,dish_id','order_id,user_id,dish_id')
     OR EXISTS (SELECT 1 FROM order_ WHERE order_id IS NULL OR TRIM(order_id) = '')
     OR EXISTS (SELECT 1 FROM order_ GROUP BY order_id,user_id,dish_id HAVING COUNT(*) > 1)
     OR EXISTS (SELECT 1 FROM information_schema.key_column_usage
                WHERE referenced_table_schema = DATABASE() AND referenced_table_name = 'order_') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Review order keys, incoming references or missing IDs';
  END IF;

  IF EXISTS (SELECT 1 FROM Users WHERE user_name IS NULL OR TRIM(user_name) = ''
             OR user_type IS NULL OR LOWER(TRIM(user_type)) NOT IN
                ('customer','client','livreur','administrator','admin'))
     OR EXISTS (SELECT 1 FROM Users u LEFT JOIN Restaurants r ON r.rest_id = u.rest_id
                WHERE u.rest_id IS NOT NULL AND r.rest_id IS NULL)
     OR EXISTS (SELECT 1 FROM order_ o LEFT JOIN Users u ON u.user_id = o.user_id
                LEFT JOIN dish d ON d.dish_id = o.dish_id WHERE u.user_id IS NULL OR d.dish_id IS NULL)
     OR EXISTS (SELECT 1 FROM serve s LEFT JOIN Users a ON a.user_id = s.user_id
                LEFT JOIN Users b ON b.user_id = s.user_id_1 WHERE a.user_id IS NULL OR b.user_id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Review missing names, unknown roles or orphaned links';
  END IF;

  SELECT COUNT(*) INTO has_email FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Users' AND column_name = 'user_email';
  SELECT COUNT(*) INTO has_hash FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'Users' AND column_name = 'user_password_hash';
  SELECT COUNT(*) INTO has_quantity FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'order_' AND column_name = 'order_quantity';

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND
      ((table_name = 'Users' AND (
        (column_name IN ('user_name','user_type') AND column_type <> 'varchar(50)') OR
        (column_name = 'rest_id' AND column_type <> 'int') OR
        (column_name = 'user_email' AND column_type <> 'varchar(100)') OR
        (column_name = 'user_password_hash' AND column_type <> 'varchar(255)'))) OR
       (table_name = 'order_' AND (
        (column_name = 'order_id' AND column_type <> 'varchar(50)') OR
        (column_name = 'order_quantity' AND column_type <> 'int'))))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unexpected column types. Inspect before changing constraints';
  END IF;

  IF has_email THEN
    IF EXISTS (SELECT 1 FROM Users WHERE user_email IS NOT NULL
               AND (TRIM(user_email) = '' OR LENGTH(user_email) <> LENGTH(TRIM(user_email))))
       OR EXISTS (SELECT 1 FROM Users WHERE user_email IS NOT NULL
                  GROUP BY LOWER(TRIM(user_email)) HAVING COUNT(*) > 1) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Resolve blank, padded or duplicate emails locally first';
    END IF;
  END IF;

  IF has_quantity THEN
    IF EXISTS (SELECT 1 FROM order_ WHERE order_quantity IS NULL OR order_quantity < 1) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Reconcile existing missing or invalid quantities first';
    END IF;
  ELSE
    -- Only these audited seed rows have documented quantity 1. Count and
    -- unique target keys above prevent duplicates from passing this check.
    IF before_lines <> 10 OR (SELECT COUNT(*) FROM order_
        WHERE (order_id, user_id, dish_id, order_finalSum, order_date) IN (
          ('CMD001',1,2,24,'2024-01-10'), ('CMD001',2,2,24,'2024-01-10'),
          ('CMD002',4,1,22,'2024-01-11'), ('CMD002',6,6,22,'2024-01-11'),
          ('CMD003',8,8,19,'2024-01-12'), ('CMD003',10,9,19,'2024-01-12'),
          ('CMD004',1,5,21,'2024-01-13'), ('CMD004',2,3,21,'2024-01-13'),
          ('CMD005',6,7,25,'2024-01-14'), ('CMD005',8,10,25,'2024-01-14')
        )) <> 10 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Legacy data differs from reviewed seed. Verify quantities before proceeding';
    END IF;
  END IF;

  SELECT MAX(delete_rule) INTO delete_action FROM information_schema.referential_constraints
    WHERE constraint_schema = DATABASE() AND table_name = 'Users'
      AND constraint_name = 'fk_users_restaurant';
  IF EXISTS (SELECT 1 FROM information_schema.key_column_usage
      WHERE table_schema = DATABASE() AND table_name = 'Users' AND referenced_table_name IS NOT NULL
      AND (constraint_name NOT IN ('fk_users_restaurant','matking_001_rest_guard')
        OR column_name <> 'rest_id' OR referenced_table_schema <> DATABASE()
        OR referenced_table_name <> 'Restaurants' OR referenced_column_name <> 'rest_id'))
     OR (delete_action IS NOT NULL AND delete_action NOT IN ('NO ACTION','RESTRICT','SET NULL')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unexpected Users foreign key. Review SHOW CREATE TABLE first';
  END IF;

  -- Credentials stay NULL for dormant legacy accounts. Passport cannot
  -- authenticate an account without a hash. UNIQUE allows multiple NULLs.
  IF NOT has_email THEN
    ALTER TABLE Users ADD COLUMN user_email VARCHAR(100) NULL AFTER user_name;
  END IF;
  IF NOT has_hash THEN
    ALTER TABLE Users ADD COLUMN user_password_hash VARCHAR(255) NULL AFTER user_email;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
                 WHERE table_schema = DATABASE() AND table_name = 'Users' AND non_unique = 0
                 GROUP BY index_name HAVING COUNT(*) = 1 AND MAX(column_name) = 'user_email'
                 AND MAX(sub_part) IS NULL) THEN
    ALTER TABLE Users ADD UNIQUE KEY user_email (user_email);
  END IF;

  -- Preserve every legacy role. Client is already accepted by Passport.
  -- A Livreur / serve assignment confers no administrator privileges.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
      AND table_name = 'Users' AND ((column_name IN ('user_name','user_type') AND is_nullable = 'YES')
        OR (column_name = 'user_type' AND NOT (column_default <=> 'customer'))
        OR (column_name = 'rest_id' AND is_nullable = 'NO'))) THEN
    ALTER TABLE Users MODIFY user_name VARCHAR(50) NOT NULL,
                      MODIFY user_type VARCHAR(50) NOT NULL DEFAULT 'customer',
                      MODIFY rest_id INT NULL;
  END IF;

  -- Keep a second, restrictive FK during the change. MySQL with checks on
  -- needs separate statements for dropping and adding the same FK name.
  IF delete_action IN ('NO ACTION','RESTRICT') THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.referential_constraints
        WHERE constraint_schema = DATABASE() AND table_name = 'Users'
          AND constraint_name = 'matking_001_rest_guard') THEN
      ALTER TABLE Users ADD CONSTRAINT matking_001_rest_guard
        FOREIGN KEY (rest_id) REFERENCES Restaurants(rest_id);
    END IF;
    ALTER TABLE Users DROP FOREIGN KEY fk_users_restaurant;
  END IF;
  IF NOT (delete_action <=> 'SET NULL') THEN
    ALTER TABLE Users ADD CONSTRAINT fk_users_restaurant
      FOREIGN KEY (rest_id) REFERENCES Restaurants(rest_id) ON DELETE SET NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.referential_constraints
      WHERE constraint_schema = DATABASE() AND table_name = 'Users'
        AND constraint_name = 'matking_001_rest_guard') THEN
    ALTER TABLE Users DROP FOREIGN KEY matking_001_rest_guard;
  END IF;

  -- The old primary key supplies the FK's user_id index. Install a replacement
  -- first. The existing fk_order_dish index and both constraints stay intact.
  IF NOT EXISTS (SELECT 1 FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = 'order_' AND index_name <> 'PRIMARY'
        AND seq_in_index = 1 AND column_name = 'user_id' AND is_visible = 'YES') THEN
    ALTER TABLE order_ ADD INDEX fk_order_user (user_id);
  END IF;
  IF old_key = 'user_id,dish_id' THEN
    ALTER TABLE order_ MODIFY order_id VARCHAR(50) NOT NULL,
      DROP PRIMARY KEY, ADD PRIMARY KEY (order_id, user_id, dish_id);
  END IF;
  IF NOT has_quantity THEN
    ALTER TABLE order_ ADD COLUMN order_quantity INT NOT NULL DEFAULT 1 AFTER order_id;
  ELSEIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
      AND table_name = 'order_' AND column_name = 'order_quantity'
      AND (is_nullable = 'YES' OR NOT (column_default <=> '1'))) THEN
    ALTER TABLE order_ MODIFY order_quantity INT NOT NULL DEFAULT 1;
  END IF;

  -- Optional later pass only after every account has real credentials.
  -- This checks format only. Verify credentials through Passport separately.
  SELECT COUNT(*) INTO pending_accounts FROM Users
    WHERE user_email IS NULL OR user_email NOT REGEXP '^[^@[:space:]]+@[^@[:space:]]+$'
       OR user_password_hash IS NULL OR NOT REGEXP_LIKE(user_password_hash,
          '^[$]2[ab][$](0[4-9]|[12][0-9]|3[01])[$][./A-Za-z0-9]{53}$','c');
  IF finalize_accounts THEN
    IF pending_accounts > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Credentials incomplete. Leave authentication columns nullable';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'Users' AND column_name IN ('user_email','user_password_hash')
        AND is_nullable = 'YES') THEN
      ALTER TABLE Users MODIFY user_email VARCHAR(100) NOT NULL,
                        MODIFY user_password_hash VARCHAR(255) NOT NULL;
    END IF;
  END IF;

  IF before_users <> (SELECT COUNT(*) FROM Users) OR before_lines <> (SELECT COUNT(*) FROM order_) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Counts changed. Keep writers stopped and inspect the backup';
  END IF;
  SELECT before_users AS users_preserved, before_lines AS lines_preserved,
         pending_accounts AS accounts_pending, SUM(order_quantity) AS units,
         COUNT(DISTINCT order_id,user_id) AS logical_orders FROM order_;
END$$
DELIMITER ;

-- After approval, change ONLY the first FALSE to TRUE in the Workbench editor.
-- The second flag stays FALSE until the separate finalization review.
CALL matking_upgrade_001(FALSE, FALSE);
DROP PROCEDURE matking_upgrade_001;
SHOW CREATE TABLE Users;
SHOW CREATE TABLE order_;
