const pool = require('../../config/database');

const STAFF = ['livreur', 'delivery driver'];
const CUSTOMERS = ['client', 'customer'];
const roleOf = user => user.user_type.trim().toLowerCase();

const SELECT = `
  SELECT staff.user_id AS staffId, staff.user_name AS staffName, staff.user_type AS staffRole,
         customer.user_id AS customerId, customer.user_name AS customerName,
         r.rest_name AS restaurantName
  FROM serve AS s
  JOIN Users AS staff ON staff.user_id = s.user_id
  JOIN Users AS customer ON customer.user_id = s.user_id_1
  LEFT JOIN Restaurants AS r ON r.rest_id = staff.rest_id
`;

async function list() {
  const [rows] = await pool.query(SELECT + ' ORDER BY staffName, customerName, staffId, customerId');
  return rows;
}

async function find({ staffId, customerId }, db = pool) {
  const [rows] = await db.execute(SELECT + ' WHERE s.user_id = ? AND s.user_id_1 = ?', [staffId, customerId]);
  return rows[0];
}

async function myTeam(customerId) {
  const [rows] = await pool.execute(`
    SELECT staff.user_id AS staffId, staff.user_name AS staffName, r.rest_name AS restaurantName
    FROM serve AS s
    JOIN Users AS staff ON staff.user_id = s.user_id
    LEFT JOIN Restaurants AS r ON r.rest_id = staff.rest_id
    WHERE s.user_id_1 = ?
    ORDER BY staffName, staffId`, [customerId]);
  return rows;
}

async function options() {
  // Users without a restaurant can still be assigned.
  const [rows] = await pool.query(`
    SELECT user_id AS id, user_name AS name, user_type
    FROM Users ORDER BY user_name, user_id`);
  const choices = roles => rows.filter(user => roles.includes(roleOf(user)))
    .map(({ id, name }) => ({ id, name }));
  return { staff: choices(STAFF), customers: choices(CUSTOMERS) };
}

async function save(pair, current) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const { staffId, customerId } = pair;
    // Keep the roles stable until the write finishes.
    const [users] = await db.execute(
      'SELECT user_id, user_type FROM Users WHERE user_id IN (?, ?) FOR SHARE',
      [staffId, customerId]
    );
    const staff = users.find(user => user.user_id === staffId);
    const customer = users.find(user => user.user_id === customerId);
    if (!staff || !customer || !STAFF.includes(roleOf(staff)) || !CUSTOMERS.includes(roleOf(customer))) {
      await db.rollback();
      return { invalid: true };
    }

    if (current) {
      // Update both parts together. A conflicting key leaves the old pair intact.
      const [result] = await db.execute(
        'UPDATE serve SET user_id = ?, user_id_1 = ? WHERE user_id = ? AND user_id_1 = ?',
        [staffId, customerId, current.staffId, current.customerId]
      );
      if (!result.affectedRows) {
        await db.rollback();
        return { missing: true };
      }
    } else {
      await db.execute('INSERT INTO serve (user_id, user_id_1) VALUES (?, ?)', [staffId, customerId]);
    }

    const assignment = await find(pair, db);
    await db.commit();
    return { assignment };
  } catch (error) {
    await db.rollback();
    // The shared error handler maps MySQL duplicate keys to HTTP 409.
    throw error;
  } finally {
    db.release();
  }
}

async function remove({ staffId, customerId }) {
  const [result] = await pool.execute(
    'DELETE FROM serve WHERE user_id = ? AND user_id_1 = ?', [staffId, customerId]
  );
  return result.affectedRows === 1;
}

module.exports = { list, find, myTeam, options, save, remove };
