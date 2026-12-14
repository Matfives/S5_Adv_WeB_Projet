const pool = require('../../config/database');

const { problem } = require('../../config/accounts');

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

async function getAllOrders(owner) {
  const where = owner === null ? '' : ' WHERE o.user_id = ?';
  const [rows] = await pool.execute(
    SELECT + where + ' ORDER BY o.order_date, o.order_hour, o.order_id, o.user_id, o.dish_id',
    owner === null ? [] : [owner]
  );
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

async function createCheckout(userId, orderId, items, table, address) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Serialize this customer's check-and-insert, including concurrent retries
    // whose dish sets differ. A key on individual lines alone cannot do this.
    const [[owner]] = await conn.execute(
      "SELECT user_id FROM Users WHERE user_id = ? AND LOWER(TRIM(user_type)) IN ('client','customer') FOR UPDATE",
      [userId]
    );
    if (!owner) throw problem(403, 'Customer account unavailable.');
    const [existing] = await conn.execute(
      'SELECT dish_id, order_quantity, order_table, order_AdressBill, order_finalSum FROM order_ WHERE order_id = ? AND user_id = ?',
      [orderId, userId]
    );
    if (existing.length) {
      const total = existing[0].order_finalSum;
      const matches = total !== null && items.length === existing.length && existing.every(row =>
        row.order_table === table && row.order_AdressBill === address && row.order_finalSum === total &&
        items.some(item => item.dish_id === row.dish_id && item.quantity === row.order_quantity)
      );
      if (!matches) throw problem(409, 'This checkout ID was already used. Check My orders before starting another order.');
      await conn.commit();
      return { order_id: orderId, order_finalSum: Number(total), items: items.length, replayed: true };
    }

    const [dishes] = await conn.query(
      'SELECT dish_id, dish_price FROM dish WHERE dish_id IN (?) FOR SHARE',
      [items.map(item => item.dish_id)]
    );
    if (dishes.length !== items.length || dishes.some(d => d.dish_price === null || Number(d.dish_price) < 0)) {
      throw problem(400, 'A selected dish is unavailable. Review your order.');
    }
    const prices = new Map(dishes.map(d => [d.dish_id, Math.round(Number(d.dish_price) * 100)]));
    const cents = items.reduce((sum, item) => sum + prices.get(item.dish_id) * item.quantity, 0);
    if (!Number.isSafeInteger(cents) || cents > 999999999999999) throw problem(400, 'Order total exceeds the supported range.');
    const total = cents / 100;
    // One statement gives every line the same date, time and full order total.
    const values = items.map(() => '(?, ?, ?, ?, ?, CURDATE(), CURTIME(), ?, ?)').join(', ');
    await conn.execute(
      `INSERT INTO order_ (user_id, dish_id, order_id, order_quantity, order_finalSum,
         order_date, order_hour, order_table, order_AdressBill) VALUES ${values}`,
      items.flatMap(item => [userId, item.dish_id, orderId, item.quantity, total, table, address])
    );
    await conn.commit();
    return { order_id: orderId, order_finalSum: total, items: items.length, replayed: false };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

module.exports = { getAllOrders, getOrderByKeys, createOrder, updateOrder, deleteOrder, createCheckout };
