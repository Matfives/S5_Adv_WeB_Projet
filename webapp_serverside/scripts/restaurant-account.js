// Run from a private interactive terminal. Never pass credentials as arguments.
const path = require('node:path');
const readline = require('node:readline/promises');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const bcrypt = require('bcrypt');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
const pool = require('../config/database');

class LocalError extends Error {}
function check(condition, message) {
  if (!condition) throw new LocalError(message);
}

// Send readline's echo and editing sequences to a sink, including for email.
// Keep prompts on stdout. Ctrl+C cancels before any database write.
async function hidden(prompt) {
  const sink = new Writable({ write(chunk, encoding, done) { done(); } });
  const reader = readline.createInterface({ input: process.stdin, output: sink,
    terminal: true, historySize: 0 });
  const cancel = new AbortController();
  reader.on('SIGINT', () => cancel.abort());
  process.stdout.write(prompt + ' (hidden) ');
  try {
    return await reader.question('', { signal: cancel.signal });
  } finally {
    reader.close();
    process.stdin.pause();
    process.stdout.write('\n');
  }
}

async function provision(connection, role, id, name, email, password) {
  check(['administrator', 'customer'].includes(role), 'Unknown role.');
  check(id || (role === 'administrator' && name && name.trim() && name.length <= 50),
    'A new administrator needs a display name of 1–50 characters.');
  check(/^[^\s@]+@[^\s@]+$/.test(email) && email.length <= 100 && email === email.trim().toLowerCase(),
    'Enter a valid email address of at most 100 characters.');
  check(password.trim().length >= 12 && Buffer.byteLength(password) <= 72,
    'Use at least 12 non-padding characters and at most 72 UTF-8 bytes.');
  const hash = await bcrypt.hash(password, 12);
  await connection.beginTransaction();
  try {
    if (id) {
      const [[account]] = await connection.execute(
        'SELECT user_type, (user_email IS NULL AND user_password_hash IS NULL) AS unused FROM Users WHERE user_id = ? FOR UPDATE',
        [id]);
      check(account && account.unused, 'Account absent or credentials already present. No reset performed.');
      const current = account.user_type.trim().toLowerCase();
      const allowed = role === 'administrator' ? ['livreur', 'admin', 'administrator'] : ['customer', 'client'];
      check(allowed.includes(current), 'This role change requires a separate account review.');
      const [result] = await connection.execute(
        'UPDATE Users SET user_email = ?, user_password_hash = ?, user_type = ? WHERE user_id = ? AND user_email IS NULL AND user_password_hash IS NULL',
        [email, hash, role === 'customer' ? account.user_type : role, id]);
      check(result.affectedRows === 1, 'Account changed concurrently. No update made.');
    } else {
      const [result] = await connection.execute(
        'INSERT INTO Users (user_name, user_email, user_password_hash, user_type, rest_id) VALUES (?, ?, ?, ?, NULL)',
        [name.trim(), email, hash, role]);
      id = result.insertId;
    }
    await connection.commit();
    return id;
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}

// Use the real app and database, with a private loopback port and fresh sessions.
// Never print HTTP bodies, session cookies, SQL errors or credential fields.
async function verify(ask) {
  const server = require('../server').listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    const route = '/statistics/dashboard';
    const get = async (url, cookie, expected = 200) => {
      const res = await fetch(base + url, { headers: cookie ? { Cookie: cookie } : {} });
      check(res.status === expected, url + ' returned HTTP ' + res.status + ', expected ' + expected);
      return res.json();
    };
    await get(route, null, 401);
    console.log('Visitor denied (401).');
    for (const role of ['customer', 'administrator']) {
      const email = await ask(role + ' email');
      const password = await ask(role + ' password');
      const login = await fetch(base + '/auth/login', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      check(login.ok && login.headers.has('set-cookie'), role + ' login failed.');
      const cookie = login.headers.get('set-cookie').split(';')[0];
      const me = await get('/auth/me', cookie);
      check(me.isAuthenticated && me.role === role, role + ' session restoration failed.');
      console.log(role + ' login and session restoration passed.');
      if (role === 'customer') {
        await get(route, cookie, 403);
        console.log('Customer denied (403).');
        continue;
      }
      const data = await get(route, cookie);
      const o = data.overview;
      for (const key of ['bestSellingDishes','customers','restaurants','categories','serviceAssignments','dailyActivity']) {
        check(Array.isArray(data[key]), 'Missing section ' + key);
        console.log(key, data[key].length, 'rows');
      }
      const [[live]] = await pool.query(
        'SELECT (SELECT COUNT(*) FROM Restaurants) AS restaurants, (SELECT COUNT(*) FROM Users) AS users, ' +
        '(SELECT COUNT(*) FROM dish) AS dishes, (SELECT COUNT(*) FROM serve) AS serviceAssignments, ' +
        'COUNT(*) AS orderLines, COUNT(DISTINCT user_id,order_id) AS logicalOrders, ' +
        'COALESCE(SUM(order_quantity),0) AS totalQuantity FROM order_');
      for (const key of Object.keys(live)) check(o[key] === Number(live[key]), 'Live count mismatch for ' + key);
      check(data.restaurants.length === o.restaurants && data.bestSellingDishes.length === o.dishes,
        'Restaurant or dish coverage mismatch.');
      // Independent reconciliation using one row per valid order and another
      // grouping by staff. Keep orders with unusable totals in the counts.
      const orders = 'SELECT user_id, order_id, COUNT(*) AS lineCount, ' +
        'CASE WHEN COUNT(order_finalSum)=COUNT(*) AND MIN(order_finalSum)=MAX(order_finalSum) ' +
        'THEN MAX(order_finalSum) END AS amount FROM order_ GROUP BY user_id,order_id';
      const [[values]] = await pool.query(
        'SELECT COALESCE(SUM(amount),0) AS total, ROUND(AVG(amount),2) AS meanValue, ' +
        'COUNT(CASE WHEN lineCount>1 THEN 1 END) AS multi FROM (' + orders + ') t');
      check(o.totalRecordedOrderValue === Number(values.total) &&
        o.averageOrderValue === (values.meanValue === null ? null : Number(values.meanValue)),
        'Recorded order value or average mismatch.');
      const [staff] = await pool.query(
        'SELECT s.user_id, COUNT(DISTINCT s.user_id_1) AS assigned, COUNT(t.order_id) AS n, ' +
        'COALESCE(SUM(t.amount),0) AS spent FROM serve s LEFT JOIN (' + orders +
        ') t ON t.user_id=s.user_id_1 GROUP BY s.user_id');
      check(staff.length === data.serviceAssignments.length && staff.every(row =>
        data.serviceAssignments.some(a => a.staffId === row.user_id && a.assignedCustomerCount === row.assigned &&
          a.orderCount === row.n && a.totalRecordedSpending === Number(row.spent))), 'Staff totals mismatch.');
      console.log('Counts, staff and spending matched. Recorded total and average', o.totalRecordedOrderValue, o.averageOrderValue);
      console.log('Multi-dish orders present:', values.multi);
      const day = await get(route + '?startDate=2024-01-10&endDate=2024-01-10', cookie);
      check(day.dailyActivity.every(row => row.orderDate === '2024-01-10'), 'Date filter mismatch.');
      console.log('10 January 2024 orders and value', day.overview.logicalOrders, day.overview.totalRecordedOrderValue);
      await get(route + '?startDate=2024-02-30', cookie, 400);
      const fresh = await get(route, cookie);
      check(Date.parse(fresh.generatedAt) > Date.parse(data.generatedAt), 'Refresh did not advance timestamp.');
      console.log('Administrator access, date checks and fresh API timestamp passed.');
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function main() {
  const [mode, rawId, ...extra] = process.argv.slice(2);
  check(!extra.length && ['administrator','customer','verify'].includes(mode)
    && (rawId === undefined || (mode !== 'verify' && /^[1-9]\d*$/.test(rawId) && Number(rawId) <= 2147483647))
    && (mode !== 'customer' || rawId),
    'Usage: node scripts/restaurant-account.js administrator [ID] | customer ID | verify');
  check(['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST || '127.0.0.1'),
    'This command is limited to a local MySQL server.');
  const [[state]] = await pool.query(
    "SELECT DATABASE() AS db, (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() " +
    "AND ((table_name='Users' AND column_name IN ('user_email','user_password_hash')) " +
    "OR (table_name='order_' AND column_name='order_quantity'))) AS ready");
  check(state.db?.toLowerCase() === 'restaurant' && state.ready === 3,
    'Restaurant migration 001 is required. No credentials requested or written.');
  check(process.stdin.isTTY && process.stdout.isTTY, 'Use an interactive terminal without redirection.');
  if (mode === 'verify') return verify(hidden);

  const id = rawId ? Number(rawId) : null;
  const name = id ? null : await hidden('New administrator display name');
  const email = (await hidden('Account email')).trim().toLowerCase();
  const password = await hidden('New password');
  check(password === await hidden('Repeat password'), 'Passwords did not match.');
  const action = id ? 'Activate user #' + id + ' as ' + mode : 'Create a separate administrator';
  check(await hidden(action + ' in Restaurant. Type YES to confirm') === 'YES', 'Cancelled.');
  const connection = await pool.getConnection();
  try {
    const userId = await provision(connection, mode, id, name, email, password);
    console.log('Configured ' + mode + ' access for user #' + userId);
  } finally { connection.release(); }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof LocalError ? error.message :
      error.code === 'ER_DUP_ENTRY' ? 'Email already in use.' : 'Operation stopped. Check local configuration and database state.');
    process.exitCode = 1;
  }).finally(() => pool.end());
}

module.exports = { provision, verify };
