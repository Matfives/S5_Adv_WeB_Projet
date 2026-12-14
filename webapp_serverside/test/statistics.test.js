const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { parseDateFilters, getDashboard } = require('../lists/statistics/statistics.controller');
const repository = require('../lists/statistics/statistics.repository');
const { requireRole } = require('../lists/auth/auth.routes');
const pool = require('../config/database');

after(() => pool.end());

test('date filters default to all time and accept valid inclusive/open ranges', () => {
  assert.deepEqual(parseDateFilters({}), { startDate: null, endDate: null });
  for (const value of ['2024-02-29', '1000-01-01', '9999-12-31']) {
    assert.deepEqual(parseDateFilters({ startDate: value, endDate: value }), { startDate: value, endDate: value });
  }
  assert.equal(parseDateFilters({ endDate: '2024-01-31' }).startDate, null);
});

test('date filters reject impossible dates, duplicate parameters, objects and SQL payloads', () => {
  for (const value of ['', '2023-02-29', '2024-02-30', '2024-04-31', '2024-13-01',
    '0000-01-01', '0999-12-31', '2024-1-01', '2024-01-01T00:00:00Z',
    "2024-01-01' OR 1=1 --", ['2024-01-01', '2024-01-02'], {}, 20240101]) {
    assert.throws(() => parseDateFilters({ startDate: value }), { status: 400 });
    assert.throws(() => parseDateFilters({ endDate: value }), { status: 400 });
  }
  assert.throws(() => parseDateFilters({ startDate: '2024-02-01', endDate: '2024-01-01' }), { status: 400 });
  assert.throws(() => parseDateFilters({ unknown: 'value' }), { status: 400 });
});

function responseDouble() {
  return {
    statusCode: 200, headers: {},
    status(code) { this.statusCode = code; return this; },
    set(key, value) { this.headers[key] = value; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('existing role middleware admits administrators and blocks visitors/customers (mock requests)', () => {
  const protect = requireRole('administrator');
  for (const [authenticated, role, expected] of [
    [false, null, 401], [true, 'customer', 403], [true, 'administrator', 200], [true, 'admin', 200]
  ]) {
    const response = responseDouble();
    let passed = false;
    protect({ isAuthenticated: () => authenticated, user: { user_type: role } }, response, () => { passed = true; });
    assert.equal(response.statusCode, expected);
    assert.equal(passed, expected === 200);
  }
});

test('controller converts MySQL decimals, retains NULL averages, and forwards validated filters (mock repository)', async () => {
  const original = repository.getDashboard;
  repository.getDashboard = async filters => {
    assert.deepEqual(filters, { startDate: '2024-01-01', endDate: null });
    return {
      overview: { totalRecordedOrderValue: '95.00', averageOrderValue: null, logicalOrders: 4 },
      bestSellingDishes: [{ dishId: 1, dishName: '123', totalQuantity: '7', quantityShare: '63.64' }],
      customers: [], restaurants: [], categories: [], serviceAssignments: [], dailyActivity: [], qualityOrders: []
    };
  };
  try {
    const response = responseDouble();
    await getDashboard({ query: { startDate: '2024-01-01' } }, response, error => { throw error; });
    assert.equal(response.headers['Cache-Control'], 'no-store');
    assert.equal(response.body.overview.totalRecordedOrderValue, 95);
    assert.equal(response.body.overview.averageOrderValue, null);
    assert.equal(response.body.bestSellingDishes[0].dishName, '123');
    assert.equal(response.body.bestSellingDishes[0].quantityShare, 63.64);
  } finally { repository.getDashboard = original; }
});

test('controller rejects invalid dates before querying and exposes schema failures without fake results', async () => {
  const original = repository.getDashboard;
  let calls = 0;
  repository.getDashboard = async () => { calls++; throw Object.assign(new Error('private SQL details'), { code: 'ER_BAD_FIELD_ERROR' }); };
  try {
    const invalid = responseDouble();
    await getDashboard({ query: { startDate: 'bad' } }, invalid, error => { throw error; });
    assert.equal(invalid.statusCode, 400);
    assert.equal(calls, 0);
    const outdated = responseDouble();
    await getDashboard({ query: {} }, outdated, error => { throw error; });
    assert.equal(outdated.statusCode, 503);
    assert.match(outdated.body.error, /current project database schema/);
    assert.doesNotMatch(JSON.stringify(outdated.body), /private SQL/);
    let forwarded;
    const failure = Object.assign(new Error('unavailable'), { code: 'ECONNREFUSED' });
    repository.getDashboard = async () => { throw failure; };
    await getDashboard({ query: {} }, responseDouble(), error => { forwarded = error; });
    assert.equal(forwarded, failure);
  } finally { repository.getDashboard = original; }
});

test('repository binds dates in all SELECTs and closes its read-only transaction on success/failure (mock connection)', async t => {
  const original = pool.getConnection;
  try {
    for (const fail of [false, true]) {
      await t.test(fail ? 'failure rolls back and releases' : 'success commits and releases', async () => {
        const selects = [];
        const lifecycle = [];
        const failure = new Error('test connection failure');
        pool.getConnection = async () => ({
          async query(sql, params) {
            if (!params) { lifecycle.push(sql); return [[]]; }
            selects.push({ sql, params });
            if (fail) throw failure;
            return [[]];
          },
          async commit() { lifecycle.push('commit'); },
          async rollback() { lifecycle.push('rollback'); },
          release() { lifecycle.push('release'); }
        });
        const operation = repository.getDashboard({ startDate: '2024-01-10', endDate: '2024-01-12' });
        if (fail) await assert.rejects(operation, failure);
        else await operation;
        assert.equal(selects.length, fail ? 1 : 8);
        for (const { sql, params } of selects) {
          assert.deepEqual(params, ['2024-01-10', '2024-01-10', '2024-01-12', '2024-01-12']);
          assert.doesNotMatch(sql, /2024-01-/);
          assert.match(sql, /orderDate >= \?/);
        }
        assert.deepEqual(lifecycle, [
          'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ',
          'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY',
          fail ? 'rollback' : 'commit', 'release'
        ]);
      });
    }
  } finally { pool.getConnection = original; }
});
