const repo = require('./order.repository');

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
  if (!orderId || !Number.isInteger(userId) || !Number.isInteger(dishId)) {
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
  if (!Number.isInteger(quantity) || quantity < 1) {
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
  if (table !== null && !Number.isInteger(table)) {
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
    res.json((await repo.getAllOrders()).map(format));
  } catch (error) {
    next(error);
  }
}

async function getOrder(req, res, next) {
  try {
    const keys = parseKeys(req, res);
    if (!keys) return;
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
    if (!Number.isInteger(userId) || !Number.isInteger(dishId)) {
      return res.status(400).json({ error: 'user_id and dish_id are required.' });
    }
    if (!orderId) {
      return res.status(400).json({ error: 'order_id is required.' });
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

// Customer checkout. Body: { user_id, items: [{ dish_id, quantity }], order_table, order_AdressBill }
async function checkout(req, res, next) {
  try {
    const b = req.body || {};
    const userId = Number(b.user_id);
    const table = Number(b.order_table);
    const address = String(b.order_AdressBill || '').trim();
    const rawItems = Array.isArray(b.items) ? b.items : [];

    if (!Number.isInteger(userId)) {
      return res.status(400).json({ error: 'user_id is required.' });
    }

    // Merge duplicate dishes by adding their quantities.
    const merged = new Map();
    for (const raw of rawItems) {
      const dishId = Number(raw && raw.dish_id);
      const quantity = Number(raw && raw.quantity);
      if (!Number.isInteger(dishId) || !Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ error: 'Each item needs a dish_id and a quantity of at least 1.' });
      }
      merged.set(dishId, (merged.get(dishId) || 0) + quantity);
    }
    const items = [...merged].map(([dish_id, quantity]) => ({ dish_id, quantity }));

    if (items.length === 0) {
      return res.status(400).json({ error: 'The order must contain at least one dish.' });
    }
    if (items.some(item => item.quantity > 20)) {
      return res.status(400).json({ error: 'The quantity of a dish cannot exceed 20.' });
    }
    if (!Number.isInteger(table) || table < 1) {
      return res.status(400).json({ error: 'order_table must be a positive number.' });
    }
    if (!address || address.length > 50) {
      return res.status(400).json({ error: 'order_AdressBill is required (50 characters max).' });
    }

    const result = await repo.createCheckout(userId, items, table, address);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

module.exports = { getOrders, getOrder, createOrder, updateOrder, deleteOrder, checkout };