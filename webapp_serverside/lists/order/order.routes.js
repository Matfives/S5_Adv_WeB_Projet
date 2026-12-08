const express = require('express');
const c = require('./order.controller');

const router = express.Router();

router.get('/', c.getOrders);
router.post('/', c.createOrder);
router.post('/checkout', c.checkout);
router.get('/:orderId/:userId/:dishId', c.getOrder);
router.put('/:orderId/:userId/:dishId', c.updateOrder);
router.delete('/:orderId/:userId/:dishId', c.deleteOrder);

module.exports = router;