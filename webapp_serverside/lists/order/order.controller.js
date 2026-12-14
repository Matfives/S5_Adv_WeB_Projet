const { randomUUID } = require('node:crypto');
const { normalizeRole, problem } = require('../../config/accounts');
const repo = require('./order.repository');

function positiveInt(value) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function customerScope(req) {
  return normalizeRole(req.user.user_type) === 'customer' ? req.user.user_id : null;
}

function format(order) {
  return {
    ...order,
    order_finalSum: order.order_finalSum === null ? null : Number(order.order_finalSum)
  };
}

function parseKeys(req, res) {
  const orderId = String(req.params.orderId || '').trim();
  const userId = Number(req.params.userId);
  const dishId = Number(req.params.dishId);
  if (!orderId || !positiveInt(userId) || !positiveInt(dishId)) {
    res.status(400).json({ error: 'Invalid order identifiers.' });
    return null;
  }
  return { orderId, userId, dishId };
}

// Validates the editable fields (everything except the key columns).
function validateFields(b, res) {
  const sum = Number(b.order_finalSum);
  const quantity = b.order_quantity === '' || b.order_quantity == null ? 1 : Number(b.order_quantity);
  const table = b.order_table === '' || b.order_table == null ? null : Number(b.order_table);
  if (!positiveInt(quantity)) {
    res.status(400).json({ error: 'order_quantity must be a whole number of at least 1.' });
    return null;
  }
  if (b.order_finalSum === '' || b.order_finalSum == null || !Number.isFinite(sum) || sum < 0) {
    res.status(400).json({ error: 'order_finalSum must be a positive number.' });
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.order_date || '')) {
    res.status(400).json({ error: 'order_date must use the YYYY-MM-DD format.' });
    return null;
  }
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(b.order_hour || '')) {
    res.status(400).json({ error: 'order_hour must use the HH:MM format.' });
    return null;
  }
  if (table !== null && !positiveInt(table)) {
    res.status(400).json({ error: 'order_table must be a number.' });
    return null;
  }
  return {
    order_quantity: quantity,
    order_finalSum: sum,
    order_date: b.order_date,
    order_hour: b.order_hour,
    order_table: table,
    order_AdressBill: b.order_AdressBill ?? null
  };
}

async function getOrders(req, res, next) {
  try {
    res.json((await repo.getAllOrders(customerScope(req))).map(format));
  } catch (error) {
    next(error);
  }
}

async function getOrder(req, res, next) {
  try {
    const keys = parseKeys(req, res);
    if (!keys) return;
    const owner = customerScope(req);
    if (owner !== null && keys.userId !== owner) {
      return res.status(403).json({ error: 'You may only view your own orders.' });
    }
    const order = await repo.getOrderByKeys(keys.orderId, keys.userId, keys.dishId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.json(format(order));
  } catch (error) {
    next(error);
  }
}

async function createOrder(req, res, next) {
  try {
    const b = req.body || {};
    const userId = Number(b.user_id);
    const dishId = Number(b.dish_id);
    const orderId = String(b.order_id || '').trim();
    if (!positiveInt(userId) || !positiveInt(dishId)) {
      return res.status(400).json({ error: 'user_id and dish_id are required.' });
    }
    if (!orderId || orderId.length > 50 || /^CMD-[0-9a-f-]{36}$/i.test(orderId)) {
      return res.status(400).json({ error: 'Enter an order ID of 1–50 characters outside the reserved checkout format.' });
    }
    const fields = validateFields(b, res);
    if (!fields) return;
    const order = await repo.createOrder({ user_id: userId, dish_id: dishId, order_id: orderId, ...fields });
    res.status(201).json(format(order));
  } catch (error) {
    next(error);
  }
}

async function updateOrder(req, res, next) {
  try {
    const keys = parseKeys(req, res);
    if (!keys) return;
    const fields = validateFields(req.body || {}, res);
    if (!fields) return;
    const order = await repo.updateOrder(keys.orderId, keys.userId, keys.dishId, fields);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.json(format(order));
  } catch (error) {
    next(error);
  }
}

async function deleteOrder(req, res, next) {
  try {
    const keys = parseKeys(req, res);
    if (!keys) return;
    const deleted = await repo.deleteOrder(keys.orderId, keys.userId, keys.dishId);
    if (!deleted) return res.status(404).json({ error: 'Order not found.' });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

// The session supplies the owner. Prices are fetched inside the transaction.
async function checkout(req, res) {
  const b = req.body || {};
  const userId = req.user.user_id;
  if (b.user_id !== undefined && b.user_id !== userId) throw problem(403, 'You may only order for yourself.');
  if (!positiveInt(b.order_table)) throw problem(400, 'Enter a positive table number.');
  const address = typeof b.order_AdressBill === 'string' ? b.order_AdressBill.trim() : '';
  if (!address || address.length > 50) throw problem(400, 'Enter a billing address of at most 50 characters.');
  if (!Array.isArray(b.items) || !b.items.length) throw problem(400, 'Select at least one dish.');

  const merged = new Map();
  for (const item of b.items) {
    if (!positiveInt(item?.dish_id) || !positiveInt(item.quantity)) throw problem(400, 'Check the dish and quantity.');
    const quantity = (merged.get(item.dish_id) || 0) + item.quantity;
    if (quantity > 20) throw problem(400, 'The maximum per dish is 20.');
    merged.set(item.dish_id, quantity);
  }
  const items = [...merged].map(([dish_id, quantity]) => ({ dish_id, quantity }));
  const token = b.checkoutId === undefined ? randomUUID() : b.checkoutId;
  if (typeof token !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(token)) {
    throw problem(400, 'Invalid checkout ID.');
  }
  const result = await repo.createCheckout(userId, 'CMD-' + token.toLowerCase(), items, b.order_table, address);
  res.status(result.replayed ? 200 : 201).json(result);
}

module.exports = { getOrders, getOrder, createOrder, updateOrder, deleteOrder, checkout };
