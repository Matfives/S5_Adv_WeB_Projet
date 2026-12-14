const express = require('express');
const { requireRole } = require('../auth/auth.routes');
const controller = require('./serve.controller');

const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/me', requireRole('customer'), controller.myTeam);

router.use(requireRole('administrator'));
router.get('/options', controller.options);
router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:staffId/:customerId', controller.show);
router.put('/:staffId/:customerId', controller.replace);
router.delete('/:staffId/:customerId', controller.remove);

module.exports = router;
