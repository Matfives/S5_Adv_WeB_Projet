const express = require('express');
const { requireRole } = require('../auth/auth.routes');
const controller = require('./statistics.controller');

const router = express.Router();

router.use(requireRole('administrator'));
router.get('/dashboard', controller.getDashboard);

module.exports = router;
