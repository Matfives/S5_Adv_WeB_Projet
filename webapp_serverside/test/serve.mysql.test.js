// Opt-in integration test for the migrated local Restaurant database.
// Run with other writers idle. Only previously unused serve pairs are written.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
require('dotenv').config({ path: require('node:path').join(__dirname, '../.env'), quiet: true });
const pool = require('../config/database');

const checksum = 'CHECKSUM TABLE Users, serve, order_, Restaurants, dish EXTENDED';
const pairs = 'SELECT user_id AS staffId, user_id_1 AS customerId FROM serve ORDER BY user_id, user_id_1';
const key = pair => '/' + pair.staffId + '/' + pair.customerId;

test('service HTTP, Passport sessions and persistent Restaurant data', async t => {
  t.after(() => pool.end());
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST || '127.0.0.1'));
  const [[state]] = await pool.query('SELECT DATABASE() db, @@foreign_key_checks fk');
  assert.equal(state.db.toLowerCase(), 'restaurant');
  assert.equal(state.fk, 1);
  const [before] = await pool.query(checksum);
  const [original] = await pool.query(pairs);
  const [users] = await pool.query('SELECT user_id, user_type, rest_id FROM Users ORDER BY user_id');
  const role = u => u.user_type.trim().toLowerCase();
  const adminUser = users.find(u => ['administrator', 'admin'].includes(role(u)));
  const staff = users.filter(u => ['livreur', 'delivery driver'].includes(role(u)));
  const customers = users.filter(u => ['client', 'customer'].includes(role(u)));
  const free = [];
  for (const s of staff) {
    for (const c of customers) {
      const pair = { staffId: s.user_id, customerId: c.user_id };
      if (!original.some(row => key(row) === key(pair))) free.push(pair);
    }
  }
  const first = free[0];
  const second = first && free.find(p => p.staffId !== first.staffId && p.customerId !== first.customerId);
  assert.ok(adminUser && first && second, 'Need an admin and two unused pairs with different staff and customers');
  const customerUser = users.find(u => u.user_id === first.customerId);

  // Only the initial credential lookup is stubbed. Never change a real password.
  // Passport checks bcrypt and restores each session from the real Users table.
  const password = randomUUID();
  const hash = await bcrypt.hash(password, 4);
  const identities = new Map([adminUser, customerUser].map(u => [randomUUID() + '@example.invalid', u]));
  const query = pool.query.bind(pool);
  t.mock.method(pool, 'query', (sql, params) => {
    if (!sql.includes('WHERE LOWER(user_email) = ?')) return query(sql, params);
    const user = identities.get(params[0]);
    return [user ? [{ ...user, user_password_hash: hash }] : []];
  });

  const server = require('../server').listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function login(email) {
    const response = await fetch(base + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  const [admin, customer] = await Promise.all([...identities.keys()].map(login));
  async function request(cookie, method, url, status, body) {
    const response = await fetch(base + url, {
      method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    assert.equal(response.status, status, method + ' ' + url + ' expected ' + status + ', got ' + response.status);
    if (status === 204) return;
    const data = await response.json();
    if (url.startsWith('/serve')) {
      assert.doesNotMatch(JSON.stringify(data), /user_email|password|phone|birthdate|user_city|@example|\$2[aby]\$/i);
    }
    return data;
  }
  const get = path => request(admin, 'GET', '/serve' + path, 200);
  const dashboard = () => request(admin, 'GET', '/statistics/dashboard', 200);
  const team = () => request(customer, 'GET', '/serve/me?customerId=' + second.customerId, 200);
  const initial = await get('');
  const baseline = await dashboard();
  assert.equal(initial.length, original.length);
  assert.equal(baseline.overview.serviceAssignments, original.length);
  assert.deepEqual(initial.map(key).sort(), original.map(key).sort());

  await t.test('all route guards, session-only team and public browsing', async () => {
    for (const [method, suffix] of [['GET', ''], ['GET', '/options'], ['GET', key(first)],
      ['POST', ''], ['PUT', key(first)], ['DELETE', key(first)]]) {
      await request(null, method, '/serve' + suffix, 401);
      await request(customer, method, '/serve' + suffix, 403);
    }
    await request(null, 'GET', '/serve/me', 401);
    await request(admin, 'GET', '/serve/me', 403);
    await request(customer, 'GET', '/statistics/dashboard', 403);
    await request(null, 'GET', '/dishes', 200);
    await request(null, 'GET', '/restaurants', 200);
    const expected = initial.filter(r => r.customerId === first.customerId)
      .map(({ staffId, staffName, restaurantName }) => ({ staffId, staffName, restaurantName }));
    assert.deepEqual(await team(), expected);
  });

  await t.test('eligible options include unlinked users and exclude administrators', async () => {
    const options = await get('/options');
    for (const [choices, expected] of [[options.staff, staff], [options.customers, customers]]) {
      assert.deepEqual(choices.map(c => c.id).sort(), expected.map(u => u.user_id).sort());
      assert.ok(choices.every(c => c.name));
    }
  });

  await t.test('invalid IDs, missing users, wrong roles and missing assignments', async () => {
    for (const staffId of [0, -1, 1.5, '2e1', true, null, [], {}, 2147483648, first.customerId, adminUser.user_id, second.customerId]) {
      await request(admin, 'POST', '/serve', 400, { ...first, staffId });
    }
    const absent = Math.max(...users.map(u => u.user_id)) + 1;
    await request(admin, 'POST', '/serve', 400, { ...first, staffId: absent });
    await request(admin, 'POST', '/serve', 400, { ...first, customerId: absent });
    await request(admin, 'POST', '/serve', 400, { ...first, customerId: second.staffId });
    await request(admin, 'GET', '/serve/abc/1', 400);
    await request(admin, 'GET', '/serve' + key(first), 404);
    await request(admin, 'PUT', '/serve' + key(first), 404, second);
    await request(admin, 'DELETE', '/serve' + key(first), 404);
  });

  // Everything except the assignment count, staff rows and refresh time must be identical.
  async function checkStats(pair) {
    const live = await dashboard();
    const expected = structuredClone(baseline);
    expected.generatedAt = live.generatedAt;
    if (pair) {
      expected.overview.serviceAssignments++;
      const person = baseline.customers.find(c => c.userId === pair.customerId);
      const row = expected.serviceAssignments.find(s => s.staffId === pair.staffId);
      if (row) {
        row.assignedCustomerCount++;
        row.orderCount += person.orderCount;
        row.valuedOrderCount += person.valuedOrderCount;
        row.totalRecordedSpending = Number((row.totalRecordedSpending + person.totalRecordedSpending).toFixed(2));
      } else {
        const added = live.serviceAssignments.find(s => s.staffId === pair.staffId);
        assert.equal(added.assignedCustomerCount, 1);
        assert.equal(added.orderCount, person.orderCount);
        assert.equal(added.valuedOrderCount, person.valuedOrderCount);
        assert.equal(added.totalRecordedSpending, person.totalRecordedSpending);
        expected.serviceAssignments.push(added);
      }
      expected.serviceAssignments.sort((a, b) => b.totalRecordedSpending - a.totalRecordedSpending || a.staffId - b.staffId);
    }
    assert.deepEqual(live, expected);
    t.diagnostic('Assignments ' + live.overview.serviceAssignments + ', recorded total ' + live.overview.totalRecordedOrderValue);
  }

  let owned = null;
  try {
    await t.test('add, read, reject duplicate, replace both IDs, delete and refresh statistics', async () => {
      const created = await request(admin, 'POST', '/serve', 201, first);
      owned = first;
      assert.equal(key(created), key(first));
      assert.ok(created.staffName && created.customerName && created.staffRole);
      assert.deepEqual(await get(key(first)), created);
      assert.ok((await team()).some(s => s.staffId === first.staffId));
      assert.ok((await pool.query(pairs))[0].some(p => key(p) === key(first)));
      await checkStats(first);
      await request(admin, 'POST', '/serve', 409, first);
      await request(admin, 'PUT', '/serve' + key(first), 400, { ...first, customerId: first.staffId });
      const duplicate = original.find(p => staff.some(s => s.user_id === p.staffId) && customers.some(c => c.user_id === p.customerId));
      if (duplicate) await request(admin, 'PUT', '/serve' + key(first), 409, duplicate);
      assert.deepEqual(await get(key(first)), created);
      const changed = await request(admin, 'PUT', '/serve' + key(first), 200, second);
      owned = second;
      assert.equal(key(changed), key(second));
      assert.deepEqual(await get(key(second)), changed);
      await request(admin, 'GET', '/serve' + key(first), 404);
      assert.ok(!(await team()).some(s => s.staffId === first.staffId));
      await checkStats(second);
      await request(admin, 'DELETE', '/serve' + key(second), 204);
      owned = null;
      await request(admin, 'GET', '/serve' + key(second), 404);
      await checkStats(null);
    });
  } finally {
    if (owned) await pool.execute('DELETE FROM serve WHERE user_id = ? AND user_id_1 = ?', [owned.staffId, owned.customerId]);
    assert.deepEqual((await pool.query(pairs))[0], original);
    assert.deepEqual((await pool.query(checksum))[0], before);
    const [[links]] = await pool.query(`
      SELECT COUNT(*) AS orphans FROM serve s
      LEFT JOIN Users a ON a.user_id = s.user_id
      LEFT JOIN Users b ON b.user_id = s.user_id_1
      WHERE a.user_id IS NULL OR b.user_id IS NULL`);
    assert.equal(links.orphans, 0);
    t.diagnostic('Original pairs and all five persistent checksums matched. No orphaned assignments.');
  }
});
