const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { openFixture } = require('./helpers/statistics-fixture');

test('real MySQL 8 statistics + Express/Passport sessions on connection-local temporary fixtures', async t => {
  const fixture = await openFixture();
  const server = fixture.app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function request(path, cookie, options = {}) {
      const response = await fetch(`${base}${path}`, {
        ...options, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...options.headers }
      });
      return { status: response.status, headers: response.headers,
        data: response.status === 204 ? null : await response.json() };
    }
    async function login(email) {
      const result = await request('/auth/login', null, { method: 'POST', body: JSON.stringify({ email, password: fixture.password }) });
      assert.equal(result.status, 200);
      return result.headers.get('set-cookie').split(';')[0];
    }
    const admin = await login('fixture-admin@example.invalid');
    const customer = await login('ana@example.invalid');
    async function dashboard(query = '') {
      const result = await request(`/statistics/dashboard${query}`, admin);
      assert.equal(result.status, 200, JSON.stringify(result.data));
      assert.equal(result.headers.get('cache-control'), 'no-store');
      return result.data;
    }

    await t.test('real session authorization: admin 200, visitor 401, customer 403; public browsing 200', async () => {
      assert.equal((await request('/statistics/dashboard')).status, 401);
      assert.equal((await request('/statistics/dashboard', customer)).status, 403);
      assert.equal((await request('/statistics/dashboard', admin)).status, 200);
      assert.equal((await request('/dishes')).status, 200);
      assert.equal((await request('/restaurants')).status, 200);
    });

    await t.test('multi-dish totals deduplicated and reused IDs distinguished by customer', async () => {
      const data = await dashboard();
      assert.deepEqual(data.filters, { startDate: null, endDate: null });
      for (const [key, value] of Object.entries({ restaurants: 3, users: 6, dishes: 4,
        orderLines: 5, logicalOrders: 4, serviceAssignments: 5, customersWithOrders: 3,
        totalRecordedOrderValue: 95, averageOrderValue: 23.75, totalQuantity: 11,
        valuedOrderCount: 4, problemOrderCount: 0 })) assert.equal(data.overview[key], value, key);
      assert.equal(data.bestSellingDishes[0].totalQuantity, 7);
      assert.equal(data.bestSellingDishes[0].orderCount, 3);
      assert.equal(data.customers.find(row => row.userId === 1).totalRecordedSpending, 40);
      assert.equal(data.customers.find(row => row.userId === 1).orderCount, 2);
    });

    await t.test('zero activity, NULL restaurants, tied ranks and weighted restaurant averages', async () => {
      const data = await dashboard();
      const unused = data.bestSellingDishes.filter(row => row.totalQuantity === 0);
      assert.equal(unused.length, 2);
      assert.equal(unused[0].popularityRank, unused[1].popularityRank);
      const active = data.restaurants.find(row => row.restaurantId === 1);
      assert.equal(active.customerCount, 2);
      assert.equal(active.orderCount, 3);
      assert.equal(active.totalRecordedOrderValue, 80);
      assert.equal(active.averageOrderValue, 26.67);
      const inactive = data.restaurants.find(row => row.restaurantId === 2);
      assert.equal(inactive.customerCount, 1);
      assert.equal(inactive.orderCount, 0);
      assert.equal(inactive.averageOrderValue, null);
      assert.equal(data.restaurants.find(row => row.restaurantId === 3).customerCount, 0);
      assert.equal(data.customers.find(row => row.userId === 3).totalRecordedSpending, 15);
      assert.equal(data.customers.find(row => row.userId === 4).orderCount, 0);
    });

    await t.test('five-table service joins do not multiply totals and retain staff without restaurants', async () => {
      const data = await dashboard();
      const staff = data.serviceAssignments.find(row => row.staffId === 10);
      assert.equal(staff.assignedCustomerCount, 4);
      assert.equal(staff.orderCount, 4);
      assert.equal(staff.totalRecordedSpending, 95);
      const other = data.serviceAssignments.find(row => row.staffId === 11);
      assert.equal(other.restaurantName, null);
      assert.equal(other.orderCount, 2);
      assert.equal(other.totalRecordedSpending, 40);
      // Shared customers deliberately make staff figures non-additive.
      assert.ok(staff.totalRecordedSpending + other.totalRecordedSpending > data.overview.totalRecordedOrderValue);
    });

    await t.test('category quantities and daily logical order counts are SQL aggregates', async () => {
      const data = await dashboard();
      const category = data.categories.find(row => row.category === 'Plat');
      assert.equal(category.totalQuantity, 7);
      assert.equal(category.dishCount, 1);
      assert.equal(category.orderCount, 3);
      assert.equal(category.quantityShare, 63.64);
      const day = data.dailyActivity.find(row => row.orderDate === '2024-01-10');
      assert.equal(day.orderCount, 2);
      assert.equal(day.totalRecordedOrderValue, 70);
      assert.equal(day.averageOrderValue, 35);
    });

    await t.test('date filters include both bounds and preserve inventory; invalid/injection input returns 400', async () => {
      const filtered = await dashboard('?startDate=2024-01-10&endDate=2024-01-10');
      assert.equal(filtered.overview.logicalOrders, 2);
      assert.equal(filtered.overview.totalRecordedOrderValue, 70);
      assert.equal(filtered.overview.totalQuantity, 7);
      assert.equal(filtered.overview.dishes, 4);
      assert.equal((await dashboard('?startDate=2024-01-12')).overview.totalRecordedOrderValue, 15);
      assert.equal((await dashboard('?endDate=2024-01-10')).overview.totalRecordedOrderValue, 70);
      for (const query of ['startDate=2024-02-30', 'startDate=2024-01-12&endDate=2024-01-01',
        'startDate=2024-01-01&startDate=2024-01-02', 'startDate=',
        `endDate=${encodeURIComponent("2024-01-01' OR 1=1 --")}`]) {
        assert.equal((await request(`/statistics/dashboard?${query}`, admin)).status, 400, query);
      }
      const empty = await dashboard('?startDate=2099-01-01');
      assert.equal(empty.overview.logicalOrders, 0);
      assert.equal(empty.overview.totalRecordedOrderValue, 0);
      assert.equal(empty.overview.averageOrderValue, null);
      assert.equal(empty.dailyActivity.length, 0);
      assert.ok(empty.bestSellingDishes.every(row => row.totalQuantity === 0 && row.quantityShare === 0));
    });

    await t.test('creating/deleting a dish through REST changes dashboard counts immediately', async () => {
      const created = await request('/dishes', admin, { method: 'POST', body: JSON.stringify({ dish_name: 'Temporary API dish', dish_type: 'Test', dish_price: 1 }) });
      assert.equal(created.status, 201);
      try {
        assert.equal((await dashboard()).overview.dishes, 5);
      } finally {
        assert.equal((await request(`/dishes/${created.data.dish_id}`, admin, { method: 'DELETE' })).status, 204);
      }
      assert.equal((await dashboard()).overview.dishes, 4);
    });

    await t.test('conflicting/partial/NULL totals are flagged and excluded, zero totals remain valid, dates filter whole orders', async () => {
      try {
        await fixture.connection.query(`INSERT INTO order_
          (order_id, user_id, dish_id, order_quantity, order_finalSum, order_date) VALUES
          ('BAD', 1, 1, 1, 20, '2024-01-13'), ('BAD', 1, 2, 2, 25, '2024-01-14'),
          ('MISSING', 2, 1, 1, 10, '2024-01-15'), ('MISSING', 2, 2, 1, NULL, NULL),
          ('NULL', 3, 1, 1, NULL, NULL), ('ZERO', 4, 4, 1, 0, '2024-01-16')`);
        const data = await dashboard();
        for (const [key, value] of Object.entries({ logicalOrders: 8, orderLines: 11,
          totalQuantity: 18, valuedOrderCount: 5, totalRecordedOrderValue: 95,
          averageOrderValue: 19, inconsistentTotalOrders: 1, missingTotalOrders: 2,
          unvaluedOrderCount: 3, inconsistentDateOrders: 1, missingDateOrders: 2,
          problemOrderCount: 3 })) assert.equal(data.overview[key], value, key);
        assert.equal(data.dataQuality.orders.length, 3);
        assert.equal(data.dataQuality.orders.find(row => row.orderId === 'BAD').minTotal, 20);
        assert.ok(data.dailyActivity.some(row => row.orderDate === null && row.orderCount === 1));
        const day = await dashboard('?startDate=2024-01-13&endDate=2024-01-13');
        assert.equal(day.overview.orderLines, 2); // Include the Jan 14 line too.
        assert.equal(day.overview.totalQuantity, 3);
        assert.equal(day.overview.totalRecordedOrderValue, 0);
        assert.equal(day.overview.inconsistentTotalOrders, 1);
        assert.equal((await dashboard('?startDate=2024-01-14&endDate=2024-01-14')).overview.logicalOrders, 0);
      } finally { await fixture.reset(); }
    });

    await t.test('same-order dishes in one category count as one category order; category and customer ties use DENSE_RANK', async () => {
      try {
        await fixture.connection.query("UPDATE dish SET dish_type = 'Plat' WHERE dish_id = 2");
        await fixture.connection.query("INSERT INTO order_ (order_id,user_id,dish_id,order_quantity,order_finalSum,order_date) VALUES ('TIE',3,4,1,25,'2024-01-13')");
        const data = await dashboard();
        assert.equal(data.categories.find(row => row.category === 'Plat').orderCount, 4);
        const ranks = data.customers.filter(row => row.totalRecordedSpending === 40).map(row => row.spendingRank);
        assert.deepEqual(ranks, [1, 1, 1]);
      } finally { await fixture.reset(); }
    });

    await t.test('response does not contain contacts, billing addresses or password hashes', async () => {
      assert.doesNotMatch(JSON.stringify(await dashboard()), /user_email|password|user_phone|user_birthdate|user_city|AdressBill|@example|\$2[aby]\$/i);
    });

    await t.test('data quality sample is capped but the overview still reports every problem order', async () => {
      try {
        const rows = Array.from({ length: 55 }, (_, index) => {
          const id = `QUALITY-${String(index).padStart(3, '0')}`;
          return [[id, 1, 1, 1, 1, '2024-01-20'], [id, 1, 2, 1, 2, '2024-01-20']];
        }).flat();
        await fixture.connection.query('INSERT INTO order_ (order_id,user_id,dish_id,order_quantity,order_finalSum,order_date) VALUES ?', [rows]);
        const data = await dashboard();
        assert.equal(data.overview.problemOrderCount, 55);
        assert.equal(data.overview.unvaluedOrderCount, 55);
        assert.equal(data.overview.totalRecordedOrderValue, 95);
        assert.equal(data.dataQuality.orders.length, 50);
        assert.equal(data.dataQuality.sampleLimit, 50);
      } finally { await fixture.reset(); }
    });

    await t.test('entirely empty database returns zero counts, NULL averages and empty sections', async () => {
      try {
        for (const table of ['serve', 'order_', 'dish', 'Users', 'Restaurants']) await fixture.connection.query(`DELETE FROM ${table}`);
        // Keep only an administrator so Passport can deserialize a real session.
        await fixture.connection.query('INSERT INTO Users (user_id,user_name,user_email,user_password_hash,user_type) VALUES (10, ?, ?, ?, ?)',
          ['Temporary admin', 'fixture-admin@example.invalid', 'not-used-for-login', 'administrator']);
        const data = await dashboard();
        assert.equal(data.overview.users, 1);
        assert.equal(data.overview.logicalOrders, 0);
        assert.equal(data.overview.totalRecordedOrderValue, 0);
        assert.equal(data.overview.averageOrderValue, null);
        for (const key of ['bestSellingDishes', 'customers', 'restaurants', 'categories', 'serviceAssignments', 'dailyActivity']) assert.deepEqual(data[key], []);
      } finally { await fixture.reset(); }
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
    await fixture.close();
  }
});
