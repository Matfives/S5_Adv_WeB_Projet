const pool = require('../../config/database');

const SELECT = `
  SELECT o.user_id, o.dish_id, o.order_id, o.order_quantity, o.order_finalSum,
         DATE_FORMAT(o.order_date, '%Y-%m-%d') AS order_date,
         o.order_hour, o.order_table, o.order_AdressBill,
         u.user_name AS customerName,
         d.dish_name AS dishName
  FROM order_ o
  JOIN Users u ON u.user_id = o.user_id
  JOIN dish d ON d.dish_id = o.dish_id
`;

async function getAllOrders() {
  const [rows] = await pool.query(`${SELECT} ORDER BY o.order_date, o.order_hour, o.order_id, o.user_id`);
  return rows;
}

async function getOrderByKeys(orderId, userId, dishId) {
  const [rows] = await pool.query(
    `${SELECT} WHERE o.order_id = ? AND o.user_id = ? AND o.dish_id = ?`,
    [orderId, userId, dishId]
  );
  return rows[0] || null;
}

async function createOrder(o) {
  await pool.query(
    `INSERT INTO order_ (user_id, dish_id, order_id, order_quantity, order_finalSum,
                         order_date, order_hour, order_table, order_AdressBill)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [o.user_id, o.dish_id, o.order_id, o.order_quantity, o.order_finalSum,
     o.order_date, o.order_hour, o.order_table, o.order_AdressBill]
  );
  return getOrderByKeys(o.order_id, o.user_id, o.dish_id);
}

async function updateOrder(orderId, userId, dishId, o) {
  const [result] = await pool.query(
    `UPDATE order_
     SET order_quantity = ?, order_finalSum = ?, order_date = ?, order_hour = ?,
         order_table = ?, order_AdressBill = ?
     WHERE order_id = ? AND user_id = ? AND dish_id = ?`,
    [o.order_quantity, o.order_finalSum, o.order_date, o.order_hour,
     o.order_table, o.order_AdressBill, orderId, userId, dishId]
  );
  return result.affectedRows === 0 ? null : getOrderByKeys(orderId, userId, dishId);
}

async function deleteOrder(orderId, userId, dishId) {
  const [result] = await pool.query(
    'DELETE FROM order_ WHERE order_id = ? AND user_id = ? AND dish_id = ?',
    [orderId, userId, dishId]
  );
  return result.affectedRows > 0;
}

// items: [{ dish_id, quantity }]. One order = one order_id, one row per dish.
async function createCheckout(userId, items, table, address) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const dishIds = items.map(item => item.dish_id);
    const [dishes] = await conn.query(
      'SELECT dish_id, dish_price FROM dish WHERE dish_id IN (?)',
      [dishIds]
    );
    if (dishes.length !== dishIds.length) {
      await conn.rollback();
      return { error: 'One or more dishes do not exist.', status: 400 };
    }

    // Next order id: CMD001, CMD002, ...
    const [[last]] = await conn.query(
      `SELECT MAX(CAST(SUBSTRING(order_id, 4) AS UNSIGNED)) AS n
       FROM order_ WHERE order_id REGEXP '^CMD[0-9]+$' FOR UPDATE`
    );
    const orderId = 'CMD' + String((last.n || 0) + 1).padStart(3, '0');

    // Total computed in cents from the database prices, never from the browser.
    const priceCents = new Map(dishes.map(d => [d.dish_id, Math.round(Number(d.dish_price) * 100)]));
    const totalCents = items.reduce((sum, item) => sum + priceCents.get(item.dish_id) * item.quantity, 0);
    const total = totalCents / 100;

    for (const item of items) {
      await conn.query(
        `INSERT INTO order_ (user_id, dish_id, order_id, order_quantity, order_finalSum,
                             order_date, order_hour, order_table, order_AdressBill)
         VALUES (?, ?, ?, ?, ?, CURDATE(), CURTIME(), ?, ?)`,
        [userId, item.dish_id, orderId, item.quantity, total, table, address]
      );
    }

    await conn.commit();
    return { order_id: orderId, order_finalSum: total, items: items.length };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

module.exports = {
  getAllOrders, getOrderByKeys, createOrder, updateOrder, deleteOrder, createCheckout
};