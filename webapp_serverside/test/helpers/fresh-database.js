const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const mysql = require('mysql2/promise');

// Must run in its own Node process before requiring the app or its connection pool.
async function freshDatabase() {
  require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });
  const host = process.env.DB_HOST || '127.0.0.1';
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(host));
  assert.ok(!require.cache[require.resolve('../../config/database')]);
  const name = 'matking_test_' + randomBytes(10).toString('hex');
  const sql = fs.readFileSync(path.join(__dirname, '../../../Restaurant_Poisson_Sieux.sql'), 'utf8');
  // Run only the unqualified CREATE TABLE and INSERT statements in our new schema.
  const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
  assert.match(statements.shift(), /^CREATE DATABASE Restaurant CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci$/);
  assert.equal(statements.shift(), 'USE Restaurant');
  for (const statement of statements) {
    assert.match(statement, /^(CREATE TABLE|INSERT INTO) (Restaurants|Users|dish|order_|serve) \(/);
  }
  const db = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD
  });
  let created = false;
  async function close() {
    try {
      if (created) {
        assert.match(name, /^matking_test_[0-9a-f]{20}$/);
        await db.query('DROP DATABASE ??', [name]);
        created = false;
      }
    } finally { await db.end(); }
  }
  try {
    await db.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci', [name]);
    created = true;
    await db.query('USE ??', [name]);
    for (const statement of statements) await db.query(statement);
    process.env.DB_NAME = name;
    return { db, close, name };
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports = { freshDatabase };
