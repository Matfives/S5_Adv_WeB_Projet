const express = require('express');
const { normalizeRole } = require('../../config/accounts');
const authController = require('./auth.controller');

const router = express.Router();

function requireAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) {
    return next();
  }
  return res.status(401).json({ error: 'Authentication required.' });
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.isAuthenticated || !req.isAuthenticated()) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const role = normalizeRole(req.user.user_type);
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    return next();
  };
}

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/logout', authController.logout);
router.get('/me', authController.me);

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.requireRole = requireRole;