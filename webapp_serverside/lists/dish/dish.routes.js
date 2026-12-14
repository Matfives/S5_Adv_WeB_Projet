const express = require('express');
const dishController = require('./dish.controller');

const { requireRole } = require('../auth/auth.routes');
const router = express.Router();

router.get('/', dishController.getDishes);
router.get('/:id', dishController.getDish);
router.use(requireRole('administrator'));
router.post('/', dishController.createDish);
router.put('/:id', dishController.updateDish);
router.delete('/:id', dishController.deleteDish);

module.exports = router;
