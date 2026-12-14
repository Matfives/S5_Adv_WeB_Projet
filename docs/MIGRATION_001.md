# Restaurant migration 001 · Sprint 1.1

**Pending backup review, migration review and approval.** The inspection on 14 December 2026 used the backend's existing connection in a read-only transaction. No migration or persistent account setup was performed. Keep the application offline during migration. Do not execute the initialization file.

## What was found

MySQL 8.0.45 reports `restaurant` with `lower_case_table_names=1`. The identifiers `Restaurant`, `Users` and `Restaurants` resolve to the lowercase names here. All five tables are InnoDB with `utf8mb4_0900_ai_ci`. Strict mode is enabled. No triggers or incoming foreign keys to `order_` were found. The three auto-increment counters are 11.

Compared `SHOW CREATE TABLE` for all five tables and INFORMATION_SCHEMA metadata (columns, indexes, constraints and engines) with [the project schema](../Restaurant_Poisson_Sieux.sql), Passport, the authentication routes, checkout and [the statistics queries](STATISTICS.md).

| Column or constraint | Live database | Project definition and migration behavior |
| --- | --- | --- |
| Users.user_name | VARCHAR(50) NULL | VARCHAR(50) NOT NULL after checking all names |
| Users.user_email | Missing | VARCHAR(100) UNIQUE immediately, NULL allowed until finalization |
| Users.user_password_hash | Missing | VARCHAR(255) NULL until finalization |
| Users.user_type | VARCHAR(50) NULL, default NULL | VARCHAR(50) NOT NULL DEFAULT 'customer'. Keep existing values |
| Users.rest_id | INT NOT NULL | INT NULL |
| fk_users_restaurant | Users.rest_id → Restaurants.rest_id, ON DELETE NO ACTION | ON DELETE SET NULL, same name and columns. Retain the rest_id index |
| order_.order_id | VARCHAR(50) NULL | VARCHAR(50) NOT NULL |
| order_.order_quantity | Missing | INT NOT NULL DEFAULT 1 after the audited seed check |
| order_ primary key | (user_id, dish_id) | (order_id, user_id, dish_id). A customer can order the same dish on different orders |
| order_ user index | Supplied by old primary key | Add an index beginning with user_id before changing the key, as required by fk_order_user |

The project ultimately requires both authentication fields to be NOT NULL. The first pass deliberately defers these two constraints. The unique email index allows multiple NULLs. A legacy user with no credentials cannot authenticate. No seed credentials are copied. The migration issues no UPDATE, INSERT or DELETE against business rows.

All other columns, defaults and keys match. Restaurants, dish and serve require no changes. The remaining four foreign keys use NO ACTION for delete and update, as expected. All five use NO ACTION for update.

| Constraint | From | To |
| --- | --- | --- |
| fk_order_user | order_.user_id | Users.user_id |
| fk_order_dish | order_.dish_id | dish.dish_id |
| fk_serve_livreur | serve.user_id | Users.user_id |
| fk_serve_client | serve.user_id_1 | Users.user_id |

The primary keys on Restaurants, Users and dish are their integer IDs. The serve key is (user_id, user_id_1), with a separate user_id_1 index. The dish_id index on order_ stays in place. The existing primary key supports serve.user_id.

## Compatibility and decisions to review

Each table has 10 rows. Comparison with the checked-in INSERT values found a match on every existing field except user_type. All names and order IDs are present and nonblank. All 10 users have valid restaurant links, all 10 lines have a user and dish, and all 10 assignments have both users. All 10 proposed three-column keys are distinct. Five order IDs each occur for two different users. All 10 logical orders currently have one line each, a known date and a non-null total.

| Live value | IDs | Evidence and policy |
| --- | --- | --- |
| Client | 1, 2, 4, 6, 8, 10 | All six appear as customers in serve and have orders. Passport and statistics already recognize Client as customer. Preserve the spelling |
| Livreur | 3, 5, 7, 9 | These are the four staff IDs in serve. The new seed labels them administrator. Delivery duties alone do not authorize administrator access. Preserve Livreur with no credentials pending an explicit decision |

The legacy database has no quantity field. The checked-in seed specifies 1 for every matching row. The first pass checks the line count, distinct keys and all 10 combinations of order ID, user, dish, total and date. It stops on a mismatch. Review the one-unit assumption against your records before approval. An existing quantity column takes precedence on subsequent runs. Invalid quantities stop the migration. Existing amounts, dates and identifiers are never rewritten.

## Workbench procedure after approval

1. Confirm that the manual backup covers structure and data for all five tables and can be restored. Review [001_upgrade_restaurant_schema.sql](../migrations/001_upgrade_restaurant_schema.sql) and the decisions above. Confirm the local instance and stop Express and all other writers. Keep them stopped until the checks below pass.
2. In MySQL Workbench, connect to the **same local MySQL instance** used by the backend. Use a fresh SQL tab with autocommit enabled and stop execution on errors. Use a maintenance account with SELECT, ALTER, INDEX, REFERENCES and routine creation, execution and removal privileges. The migration creates a short-lived procedure. Run this read-only check first.

   ```sql
   USE Restaurant;
   SELECT DATABASE(), VERSION(), @@port, @@autocommit, @@foreign_key_checks, @@sql_mode;
   SHOW CREATE TABLE Users;
   SHOW CREATE TABLE order_;
   SELECT user_type, COUNT(*) FROM Users GROUP BY user_type;
   SELECT ROUTINE_NAME FROM information_schema.ROUTINES
   WHERE ROUTINE_SCHEMA = DATABASE() AND ROUTINE_NAME = 'matking_upgrade_001';
   ```

3. Verify the database, port, strict mode, autocommit 1, foreign_key_checks 1 and the expected definitions above. The routine query should return no row on a clean run. If it exists, inspect its origin before continuing. Never overwrite an unknown routine.
4. Choose **File → Open SQL Script** and open only `migrations/001_upgrade_restaurant_schema.sql`. After explicit approval, change the call at the bottom in the editor to `CALL matking_upgrade_001(TRUE, FALSE);`. Leave the second flag FALSE. Keep the guarded version on disk. The shipped FALSE flag blocks the application changes, but running the file still creates a procedure. Do not use it as a preview.
5. With no selection, use **Query → Execute (All or Selection)** in the SQL editor so Workbench processes the DELIMITER lines. Do not execute individual ALTER statements. Check Action Output for errors. Expect 10 users, 10 lines, 10 accounts pending, 10 units and 10 logical orders before provisioning. Review both SHOW CREATE results against the table above. Confirm that only the canonical restaurant FK remains.
6. Run the following cross-checks before restarting the app. Expect the five original counts of 10, 10 logical orders, 10 units, €222 total and €22.20 average. No credentials appear in these results.

   ```sql
   SELECT (SELECT COUNT(*) FROM Restaurants) AS restaurants,
          (SELECT COUNT(*) FROM Users) AS users,
          (SELECT COUNT(*) FROM dish) AS dishes,
          (SELECT COUNT(*) FROM order_) AS order_lines,
          (SELECT COUNT(*) FROM serve) AS assignments;
   WITH orders AS (
     SELECT order_id, user_id, SUM(order_quantity) AS units,
            CASE WHEN COUNT(order_finalSum) = COUNT(*)
                      AND MIN(order_finalSum) = MAX(order_finalSum)
                 THEN MIN(order_finalSum) END AS amount
     FROM order_ GROUP BY order_id, user_id
   )
   SELECT COUNT(*) AS logical_orders, SUM(units), SUM(amount), ROUND(AVG(amount),2)
   FROM orders;
   SELECT TABLE_NAME, CONSTRAINT_NAME, UPDATE_RULE, DELETE_RULE
   FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE();
   ```

**Failure and repeat runs.** MySQL DDL can implicitly commit. A normal ROLLBACK cannot reverse earlier ALTERs. Keep writers stopped on failure. Record the failing step and inspect both definitions, row counts and foreign keys. A temporary restrictive FK named `matking_001_rest_guard` protects the restaurant link during replacement. The script recognizes that intermediate state. It keeps foreign_key_checks enabled and uses separate ALTERs because of [MySQL's foreign-key ALTER restrictions](https://dev.mysql.com/doc/refman/8.0/en/alter-table.html) and [online DDL rules](https://dev.mysql.com/doc/refman/8.0/en/innodb-online-ddl-operations.html).

If an interrupted run left its procedure, inspect `SHOW CREATE PROCEDURE Restaurant.matking_upgrade_001;` and verify it is exactly this helper. Only then remove the leftover helper with `DROP PROCEDURE Restaurant.matking_upgrade_001;` before rerunning the reviewed file. Completed schema steps are detected using metadata. Investigate any data mismatch before retrying. Restore from the verified backup if recovery requires it.

## Local account setup

Use a private interactive PowerShell terminal. The [local tool](../webapp_serverside/scripts/restaurant-account.js) reads the existing backend configuration, requires loopback MySQL and prompts with echo disabled. Never put the credentials in SQL, command arguments, a file or chat. Use separate unique addresses and passwords. Passwords require at least 12 characters after trimming and no more than 72 UTF-8 bytes. The tool uses bcrypt cost 12 and a fresh salt, parameterized writes and a transaction. It refuses to overwrite an existing email or hash.

```powershell
Set-Location C:\Users\mathp\Documents\GitHub\S5_Adv_WeB_Projet\webapp_serverside
node scripts/restaurant-account.js administrator
```

This recommended option creates a **separate administrator** with a NULL restaurant. Enter its display name, email and password twice as prompted, then type YES to confirm. The user count becomes 11. All four Livreur records stay intact. For a customer, activate only an account whose owner has authorized setup. The following example uses legacy Client ID 1. It keeps the original role and restaurant link.

```powershell
node scripts/restaurant-account.js customer 1
node scripts/restaurant-account.js verify
```

If the project owner explicitly designates an existing Livreur as administrator, the alternative syntax is `node scripts/restaurant-account.js administrator ID` with the reviewed numeric ID. This changes that one role, preserves both serve links and restaurant association, and creates no extra user. The tool refuses customer-to-admin promotion. Skip this option unless the change is intended.

The optional finalization pass uses `CALL matking_upgrade_001(TRUE, TRUE);` only after a new review, backup and successful provisioning of **every** account. It checks email presence/shape and bcrypt format before enforcing both NOT NULL constraints. This format check cannot establish ownership or validate passwords. Leave finalization pending while delivery staff lack an approved login role. The current user CRUD insert also omits credentials and will require separate work before finalization. Its inner join omits users without restaurants. The existing registration page permits administrator selection. These pre-existing issues remain outside Sprint 1.1.

## Persistent validation after migration

The verify command starts the real Express app on a temporary loopback port using the configured database. Enter customer credentials first and administrator credentials second. It tests login and cookie restoration via /api/auth/me, visitor 401, customer 403, administrator 200, the seven response sections, live counts, spending and staff totals, a historical date filter, invalid date rejection and a newer refresh timestamp. It prints aggregate results only. It never writes test orders. A zero multi-dish count means that case still needs a controlled test.

Start the backend with `npm.cmd start` from webapp_serverside and the frontend with `npm.cmd run serve -- --port 8081` from webapp_clientside in separate terminals. Open [Login](http://localhost:8081/login), sign in as administrator, reload /admin and compare All time and Refresh against these observations. The dashboard should restore the session and advance Last updated. Test From and To both set to 10 January 2024, then All time.

| Section | Reference for unchanged legacy rows |
| --- | --- |
| Overview | 10 restaurants, 10 dishes, 10 users before separate admin creation, 10 lines, 10 orders, 6 ordering customers, 10 assignments, €222 and €22.20 average |
| Dishes | Dish 2 appears twice. Dish 4 has no lines. With reviewed quantities these correspond to 2 and 0 units |
| Customers | IDs 1, 2, 4, 6, 8, 10 have €45, €45, €22, €47, €44, €19 respectively |
| Restaurant associations | Each of those six customers is linked to the restaurant with the same ID. Restaurants 3, 5, 7 and 9 have no customer orders |
| Categories | Plat has 8 menu dishes and 8 lines, Dessert and Entree have 1 dish and 1 line each |
| Assignments | Staff 3, 5, 7, 9 have 3, 3, 2, 2 assigned customers and 5, 5, 3, 4 orders worth €112, €113, €63, €92 respectively. Customer overlap makes these totals non-additive |
| Daily | 10–14 January 2024 have two orders each, worth €48, €44, €38, €42 and €50. Day 10 alone averages €24 |

For a controlled multi-dish check after approval, use a unique test order ID and two existing dishes for the same customer. Verify the ID is unused. Prefer a transaction rolled back on the same connection for SQL checks. HTTP requests use separate connections and cannot see uncommitted rows. For HTTP validation use a temporary committed order only if still needed, with a unique ID, cleanup in a finally block matching both full keys, and a final baseline check. Two lines of quantities 2 and 1 repeating €30 should add one order, two lines, three units and €30 to the overview and that customer's spending. Each assigned staff row should increase once. Never modify a real order for this test.

## Verification status before approval

- Completed read-only inspection, seed comparison and independent aggregate checks on the persistent database. The values above are a baseline, not a migrated dashboard result.
- MySQL Shell parsed the six SQL statements offline, including the procedure body. Server execution, privileges, DDL behavior and repeat execution remain untested.
- Node syntax passed. The tool refused the old schema before prompting. Isolated MySQL temporary tables and the Sprint 1 test adapter passed bcrypt provisioning, duplicate-email and role guards, login, restored sessions, access controls, counts, spending, assignments, date checks and refresh. Inputs were generated in memory. Temporary tables were removed and persistent checksums matched. Interactive terminal entry remains untested.
- No migrated persistent login, browser refresh, date filter or multi-dish API result has been verified. No frontend or application runtime code was changed.
