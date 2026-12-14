const assert = require('node:assert/strict');
const path = require('node:path');
const bcrypt = require('bcrypt');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });
const pool = require('../../config/database');

// Every table is TEMPORARY and belongs to ONE connection. These names shadow
// existing tables only on that connection; closing it removes the fixtures.
// No initialization script, persistent DDL, or persistent DML is executed.
const TABLES = [
  `CREATE TEMPORARY TABLE Restaurants (
    rest_id INT AUTO_INCREMENT PRIMARY KEY, rest_name VARCHAR(50),
    rest_adress VARCHAR(50), rest_size VARCHAR(50), rest_phone INT, rest_hours VARCHAR(50)
  ) ENGINE=InnoDB`,
  `CREATE TEMPORARY TABLE Users (
    user_id INT AUTO_INCREMENT PRIMARY KEY, user_name VARCHAR(50) NOT NULL,
    user_email VARCHAR(100) NOT NULL UNIQUE, user_password_hash VARCHAR(255) NOT NULL,
    user_type VARCHAR(50) NOT NULL DEFAULT 'customer', user_phone VARCHAR(50),
    user_birthdate VARCHAR(50), user_city VARCHAR(50), rest_id INT NULL
  ) ENGINE=InnoDB`,
  `CREATE TEMPORARY TABLE dish (
    dish_id INT AUTO_INCREMENT PRIMARY KEY, dish_type VARCHAR(50), dish_name VARCHAR(50),
    dish_price DECIMAL(15,2), dish_calories VARCHAR(50), dish_ingredients VARCHAR(50)
  ) ENGINE=InnoDB`,
  `CREATE TEMPORARY TABLE order_ (
    user_id INT NOT NULL, dish_id INT NOT NULL, order_id VARCHAR(50) NOT NULL,
    order_quantity INT NOT NULL DEFAULT 1, order_finalSum DECIMAL(15,2),
    order_date DATE, order_hour TIME, order_table INT, order_AdressBill VARCHAR(50),
    PRIMARY KEY (order_id, user_id, dish_id)
  ) ENGINE=InnoDB`,
  `CREATE TEMPORARY TABLE serve (
    user_id INT NOT NULL, user_id_1 INT NOT NULL, PRIMARY KEY (user_id, user_id_1)
  ) ENGINE=InnoDB`
];

async function openFixture() {
  const originalQuery = pool.query.bind(pool);
  const originalGetConnection = pool.getConnection.bind(pool);
  const checksumSql = 'CHECKSUM TABLE Restaurants, Users, dish, order_, serve EXTENDED';
  const [before] = await originalQuery(checksumSql);
  const connection = await originalGetConnection();
  let patched = false;
  try {
    for (const sql of TABLES) await connection.query(sql);
    // Nothing is seeded unless ALL five temporary tables were created.
    const sources = {
      Restaurants: { rest_id: 'INT', rest_name: 'VARCHAR(50)' },
      Users: { user_id: 'INT', user_name: 'VARCHAR(50)', user_type: 'VARCHAR(50)', rest_id: 'INT' },
      dish: { dish_id: 'INT', dish_name: 'VARCHAR(50)', dish_type: 'VARCHAR(50)' },
      order_: { order_id: 'VARCHAR(50)', user_id: 'INT', dish_id: 'INT', order_quantity: 'INT', order_finalSum: 'DECIMAL(15,2)', order_date: 'DATE' },
      serve: { user_id: 'INT', user_id_1: 'INT' }
    };
    async function fixtureQuery(sql, params) {
      // MySQL cannot open one TEMPORARY table twice in a SELECT (including
      // the required self-join and repeated CTE references). For statistics
      // SELECTs only, read the REAL temporary rows once, then bind them into
      // typed JSON_TABLE source CTEs. These shadow the five physical names.
      // Production CTEs/joins/parameters/aggregates are executed unchanged by
      // MySQL; no business result is mocked or calculated by JavaScript.
      if (!/^\s*WITH logical_orders AS/.test(sql)) return connection.query(sql, params);
      const sourceCtes = [];
      const sourceParams = [];
      for (const [table, columns] of Object.entries(sources)) {
        const select = Object.keys(columns).map(column => column === 'order_date'
          ? "DATE_FORMAT(order_date, '%Y-%m-%d') AS order_date" : column).join(', ');
        const [rows] = await connection.query(`SELECT ${select} FROM ${table}`);
        sourceParams.push(JSON.stringify(rows));
        const definitions = Object.entries(columns).map(([name, type]) => `${name} ${type} PATH '$.${name}'`).join(', ');
        sourceCtes.push(`${table} AS (SELECT * FROM JSON_TABLE(?, '$[*]' COLUMNS (${definitions})) AS source_rows)`);
      }
      return connection.query(`WITH ${sourceCtes.join(', ')}, ${sql.trim().slice(5)}`, [...sourceParams, ...params]);
    }
    // The test transport pins auth, CRUD and repository queries to that same
    // real MySQL session. Only pool allocation is substituted, never SQL rows.
    const pinnedConnection = {
      query: fixtureQuery,
      commit: connection.commit.bind(connection),
      rollback: connection.rollback.bind(connection),
      release() {}
    };
    pool.query = pinnedConnection.query;
    pool.getConnection = async () => pinnedConnection;
    patched = true;

    const password = 'Temporary-statistics-fixture-only';
    const hash = await bcrypt.hash(password, 4);
    async function reset() {
      await connection.query('DELETE FROM serve');
      await connection.query('DELETE FROM order_');
      await connection.query('DELETE FROM dish');
      await connection.query('DELETE FROM Users');
      await connection.query('DELETE FROM Restaurants');
      await connection.query(`INSERT INTO Restaurants (rest_id, rest_name) VALUES
        (1, 'Active restaurant'), (2, 'Inactive restaurant'), (3, 'No customers')`);
      await connection.query(`INSERT INTO Users
        (user_id, user_name, user_email, user_password_hash, user_type, rest_id) VALUES
        (1, 'Ana', 'ana@example.invalid', ?, 'customer', 1),
        (2, 'Ben', 'ben@example.invalid', ?, 'customer', 1),
        (3, 'No restaurant customer', 'unlinked@example.invalid', ?, 'customer', NULL),
        (4, 'No orders customer', 'inactive@example.invalid', ?, 'customer', 2),
        (10, 'Omar', 'fixture-admin@example.invalid', ?, 'administrator', 1),
        (11, 'Ruth', 'staff@example.invalid', ?, 'administrator', NULL)`, Array(6).fill(hash));
      await connection.query(`INSERT INTO dish (dish_id, dish_name, dish_type, dish_price) VALUES
        (1, 'Rice', 'Plat', 11), (2, 'Cake', 'Dessert', 7),
        (3, 'Unused starter', 'Entree', 5), (4, 'Unused tea', 'Drink', 2)`);
      await connection.query(`INSERT INTO order_
        (order_id, user_id, dish_id, order_quantity, order_finalSum, order_date) VALUES
        ('SHARED', 1, 1, 2, 30, '2024-01-10'),
        ('SHARED', 1, 2, 1, 30, '2024-01-10'),
        ('SHARED', 2, 1, 4, 40, '2024-01-10'),
        ('SECOND', 1, 1, 1, 10, '2024-01-11'),
        ('UNLINKED', 3, 2, 3, 15, '2024-01-12')`);
      await connection.query(`INSERT INTO serve VALUES (10, 1), (10, 2), (10, 3), (10, 4), (11, 1)`);
    }
    await reset();
    const app = require('../../server');
    return {
      app, connection, reset, password,
      async close() {
        pool.query = originalQuery;
        pool.getConnection = originalGetConnection;
        // Destroy instead of returning the session with shadow tables to pool.
        connection.destroy();
        try {
          const [after] = await originalQuery(checksumSql);
          assert.deepEqual(after, before, 'Persistent table checksums must remain unchanged');
        } finally {
          await pool.end();
        }
      }
    };
  } catch (error) {
    if (patched) { pool.query = originalQuery; pool.getConnection = originalGetConnection; }
    connection.destroy();
    await pool.end();
    throw error;
  }
}

module.exports = { openFixture };
