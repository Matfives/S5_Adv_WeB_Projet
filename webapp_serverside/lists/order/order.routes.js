const express = require('express');
const c = require('./order.controller');
const { requireRole } = require('../auth/auth.routes');

const router = express.Router();
const canRead = requireRole('customer', 'administrator');
const admin = requireRole('administrator');

router.get('/', canRead, c.getOrders);
router.get('/:orderId/:userId/:dishId', canRead, c.getOrder);
router.post('/checkout', requireRole('customer'), c.checkout);
router.post('/', admin, c.createOrder);
router.put('/:orderId/:userId/:dishId', admin, c.updateOrder);
router.delete('/:orderId/:userId/:dishId', admin, c.deleteOrder);

module.exports = router;
