const express = require('express');
const c = require('./user.controller');

const { requireRole } = require('../auth/auth.routes');
const router = express.Router();

router.use(requireRole('administrator'));
router.get('/', c.getUsers);
router.get('/:id', c.getUser);
router.post('/', c.createUser);
router.put('/:id', c.updateUser);
router.delete('/:id', c.deleteUser);

module.exports = router;
