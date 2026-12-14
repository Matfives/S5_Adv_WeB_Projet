const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { freshDatabase } = require('./helpers/fresh-database');

test('fresh install with real Express, bcrypt, Passport and MySQL', async t => {
  const fixture = await freshDatabase();
  const { db } = fixture;
  let pool, server;
  try {
    pool = require('../config/database');
    const [[state]] = await pool.query('SELECT DATABASE() db');
    assert.equal(state.db, fixture.name);
    const { provision } = require('../scripts/restaurant-account');
    const adminEmail = 'admin@example.invalid';
    const password = randomUUID();
    const adminId = await provision(db, 'administrator', null, 'Test administrator', adminEmail, password);
    server = require('../server').listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api';

    async function request(cookie, method, url, expected, body) {
      const response = await fetch(base + url, {
        method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify(body)
      });
      const data = response.status === 204 ? null : await response.json();
      assert.ok(!/credentialVersion|user_password_hash|\$2[aby]\$|"password"/i.test(JSON.stringify(data)), 'Credential leaked in response');
      assert.ok([expected].flat().includes(response.status), method + ' ' + url + ' returned ' + response.status);
      return { data, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }
    const login = async (email, secret = password) =>
      (await request(null, 'POST', '/auth/login', 200, { email, password: secret })).cookie;
    const admin = await login(adminEmail);
    const manage = async (method, path, status = 200, body) => (await request(admin, method, path, status, body)).data;
    const dashboard = () => manage('GET', '/statistics/dashboard');
    const baseline = await dashboard();
    assert.equal(baseline.overview.users, 11);
    assert.equal(baseline.overview.totalRecordedOrderValue, 222);
    assert.equal(baseline.overview.serviceAssignments, 10);
    const data = { user_name: 'New customer', email: 'Test@example.invalid', password: randomUUID() };
    let customer, id;

    await t.test('registration enforces customer role, unique email and password rules', async () => {
      for (const extra of [{ role: 'administrator' }, { user_type: 'admin' }, { role: 'customer', user_type: 'Livreur' }]) {
        await request(null, 'POST', '/auth/register', 403, { ...data, ...extra });
      }
      for (const extra of [{ email: 'wrong' }, { password: 'short' }, { password: 'é'.repeat(37) }]) {
        await request(null, 'POST', '/auth/register', 400, { ...data, ...extra });
      }
      const registration = await request(null, 'POST', '/auth/register', 201, data);
      id = registration.data.user.user_id;
      assert.equal(registration.data.role, 'customer');
      assert.equal(registration.data.user.user_email, data.email.toLowerCase());
      const [[record]] = await db.execute('SELECT user_password_hash FROM Users WHERE user_id=?', [id]);
      assert.ok(await require('bcrypt').compare(data.password, record.user_password_hash));
      await request(null, 'POST', '/auth/register', 409, { ...data, email: data.email.toLowerCase() });
      assert.equal((await request(registration.cookie, 'GET', '/auth/me', 200)).data.user.user_id, id);
      await request(registration.cookie, 'POST', '/auth/logout', 200);
      await request(registration.cookie, 'GET', '/orders', 401);
      customer = await login(data.email, data.password);
    });

    await t.test('public reads and role checks on every management resource', async () => {
      for (const path of ['/restaurants', '/dishes']) await request(null, 'GET', path, 200);
      for (const path of ['/users', '/statistics/dashboard', '/serve', '/serve/options']) {
        await request(null, 'GET', path, 401);
        await request(customer, 'GET', path, 403);
      }
      for (const path of ['/orders', '/orders/CMD001/1/2', '/serve/me']) await request(null, 'GET', path, 401);
      for (const path of ['/restaurants', '/dishes', '/users', '/orders', '/serve']) {
        const suffix = path === '/orders' ? '/CMD001/1/2' : path === '/serve' ? '/3/1' : '/1';
        for (const method of ['POST', 'PUT', 'DELETE']) {
          const url = path + (method === 'POST' ? '' : suffix);
          await request(null, method, url, 401);
          await request(customer, method, url, 403);
        }
      }
      await request(admin, 'POST', '/orders/checkout', 403);
      await request(null, 'POST', '/orders/checkout', 401);
      assert.deepEqual((await request(customer, 'GET', '/orders?user_id=1', 200)).data, []);
      await request(customer, 'GET', '/orders/CMD001/1/2', 403);
    });

    await t.test('users, restaurant links, password changes and last administrator guard', async () => {
      const users = await manage('GET', '/users');
      const current = users.find(u => u.user_id === adminId);
      assert.equal(current.rest_id, null);
      await manage('DELETE', '/users/' + adminId, 409);
      await manage('PUT', '/users/' + adminId, 409, { ...current, user_type: 'customer' });
      await manage('PUT', '/users/' + adminId, 400, { ...current, user_email: '' });
      const staff = await manage('GET', '/users/3');
      assert.equal(staff.user_type, 'Livreur');
      assert.equal((await manage('PUT', '/users/3', 200, { ...staff, user_city: 'Nice' })).user_email, null);
      await manage('DELETE', '/users/3', 409);
      const restaurant = await manage('POST', '/restaurants', 201, { rest_name: 'Temporary' });
      const place = '/restaurants/' + restaurant.rest_id;
      await manage('PUT', place, 200, { rest_name: 'Revised' });
      assert.equal((await manage('GET', place)).rest_name, 'Revised');
      const input = { user_type: 'customer', user_name: 'Second', user_email: 'other@example.invalid', password: randomUUID(), rest_id: restaurant.rest_id };
      await manage('POST', '/users', 400, { ...input, user_email: 'wrong' });
      await manage('POST', '/users', 409, { ...input, user_email: data.email });
      const other = await manage('POST', '/users', 201, input);
      const path = '/users/' + other.user_id;
      assert.equal(other.rest_name, 'Revised');
      await manage('PUT', path, 409, { ...other, user_email: data.email });
      await manage('PUT', path, 400, { ...other, rest_id: 99999 });
      await manage('PUT', path, 200, { ...other, user_name: 'Edited', password: '' });
      const originalSession = await login(input.user_email, input.password);
      await manage('DELETE', place, 204);
      const edited = await manage('GET', path);
      assert.equal(edited.rest_id, null);
      assert.equal(edited.user_name, 'Edited');
      const replacement = randomUUID();
      await manage('PUT', path, 200, { ...edited, password: replacement });
      await request(null, 'POST', '/auth/login', 401, { email: input.user_email, password: input.password });
      await request(originalSession, 'GET', '/orders', 401);
      const newSession = await login(input.user_email, replacement);
      await manage('PUT', path, 200, { ...edited, user_type: 'administrator' });
      await request(newSession, 'GET', '/users', 401);
      const promoted = await login(input.user_email, replacement);
      await request(promoted, 'GET', '/users', 200);
      await manage('DELETE', path, 204);
      await manage('GET', path, 404);
    });

    await t.test('menu CRUD, composite order lines and foreign key conflicts', async () => {
      const dish = await manage('POST', '/dishes', 201, { dish_name: 'Test', dish_price: 1 });
      const path = '/dishes/' + dish.dish_id;
      await manage('PUT', path, 200, { dish_name: 'Updated', dish_price: 2 });
      assert.equal((await manage('GET', path)).dish_price, 2);
      const line = { user_id: id, order_id: 'DEMO', dish_id: dish.dish_id, order_quantity: 2,
        order_finalSum: 4, order_date: '2026-12-17', order_hour: '10:00', order_table: 1 };
      const row = '/orders/DEMO/' + id + '/' + dish.dish_id;
      await manage('POST', '/orders', 201, line);
      await manage('POST', '/orders', 409, line);
      await manage('DELETE', path, 409);
      await manage('DELETE', '/users/' + id, 409);
      await manage('PUT', row, 200, { ...line, order_quantity: 3, order_finalSum: 6 });
      assert.equal((await manage('GET', row)).order_finalSum, 6);
      assert.equal((await dashboard()).overview.totalRecordedOrderValue, 228);
      await manage('DELETE', row, 204);
      await manage('GET', row, 404);
      await manage('DELETE', path, 204);
      assert.equal((await dashboard()).overview.dishes, 10);
    });

    await t.test('atomic checkout, trusted menu prices, concurrent replay and ownership', async () => {
      const cart = { checkoutId: randomUUID(), order_table: 3, order_AdressBill: 'Demo',
        items: [{ dish_id: 2, quantity: 2, dish_price: 0 }, { dish_id: 3, quantity: 1 }], order_finalSum: 1 };
      const pay = (body, status) => request(customer, 'POST', '/orders/checkout', status, body);
      await pay({ ...cart, user_id: 1 }, 403);
      for (const extra of [{ items: [] }, { items: [null] }, { checkoutId: 'invalid' }, { order_table: true },
        { items: [...cart.items, { dish_id: 2, quantity: 19 }] }, { items: [...cart.items, { dish_id: 99999, quantity: 1 }] },
        { items: [{ dish_id: 1, quantity: 1.5 }] }, { order_AdressBill: ' ' }]) await pay({ ...cart, ...extra }, 400);
      assert.equal((await dashboard()).overview.logicalOrders, 10);
      const results = await Promise.all([pay(cart, [200, 201]), pay(cart, [200, 201])]);
      assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
      const order = results[0].data;
      assert.equal(order.order_finalSum, 39);
      assert.equal(order.order_id, results[1].data.order_id);
      await pay({ ...cart, order_table: 4 }, 409);
      await pay(cart, 200);
      const own = (await request(customer, 'GET', '/orders', 200)).data;
      assert.equal(own.length, 2);
      assert.ok(own.every(o => o.user_id === id && o.order_finalSum === 39));
      await request(customer, 'GET', '/orders/' + order.order_id + '/' + id + '/2', 200);
      const other = await request(null, 'POST', '/auth/register', 201, { ...data, email: 'third@example.invalid' });
      await request(other.cookie, 'GET', '/orders/' + order.order_id + '/' + id + '/2', 403);
      assert.deepEqual((await request(other.cookie, 'GET', '/orders', 200)).data, []);
      const stats = (await dashboard()).overview;
      assert.deepEqual([stats.logicalOrders, stats.orderLines, stats.totalQuantity, stats.totalRecordedOrderValue], [11, 12, 13, 261]);
      const more = await Promise.all([pay({ ...cart, checkoutId: randomUUID() }, 201), pay({ ...cart, checkoutId: randomUUID() }, 201)]);
      assert.notEqual(more[0].data.order_id, more[1].data.order_id);
    });

    await t.test('Delivery driver and customer roles, team isolation and live analytics', async () => {
      const driver = await manage('POST', '/users', 201, { user_name: 'Driver', user_type: 'Delivery driver' });
      const pair = { staffId: driver.user_id, customerId: id };
      const path = '/serve/' + driver.user_id + '/' + id;
      const before = await dashboard();
      await manage('POST', '/serve', 201, pair);
      assert.equal((await manage('GET', path)).restaurantName, null);
      assert.equal((await request(customer, 'GET', '/serve/me?customerId=1', 200)).data[0].staffId, driver.user_id);
      const after = await dashboard();
      assert.equal(after.overview.serviceAssignments, 11);
      assert.equal(after.overview.totalRecordedOrderValue, before.overview.totalRecordedOrderValue);
      assert.equal(after.serviceAssignments.find(s => s.staffId === driver.user_id).totalRecordedSpending, 117);
      await manage('PUT', path, 200, { staffId: 3, customerId: id });
      await manage('DELETE', '/serve/3/' + id, 204);
      await manage('DELETE', '/users/' + driver.user_id, 204);
      assert.equal((await dashboard()).overview.serviceAssignments, 10);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (pool) await pool.end();
    await fixture.close();
  }
});
