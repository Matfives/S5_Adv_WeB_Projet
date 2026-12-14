const express = require('express');
const c = require('./restaurant.controller');

const { requireRole } = require('../auth/auth.routes');
const router = express.Router();

router.get('/', c.getRestaurants);
router.get('/:id', c.getRestaurant);
router.use(requireRole('administrator'));
router.post('/', c.createRestaurant);
router.put('/:id', c.updateRestaurant);
router.delete('/:id', c.deleteRestaurant);

module.exports = router;
