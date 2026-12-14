const express = require('express');
const { normalizeRole, accountInput, problem } = require('../../config/accounts');
const passport = require('../../config/passport');
const users = require('../user/user.repository');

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

// Only the administrator directory can choose a new user's role.
router.post('/register', async (req, res, next) => {
  const body = req.body || {};
  for (const field of ['role', 'user_type']) {
    if (field in body && normalizeRole(body[field]) !== 'customer') {
      throw problem(403, 'Public registration is limited to customers.');
    }
  }
  const input = await accountInput({
    user_name: body.user_name, user_type: 'customer', user_email: body.email,
    password: body.password, user_phone: body.user_phone,
    user_birthdate: body.user_birthdate, user_city: body.user_city
  });
  const user = await users.createUser(input);
  req.login(user, error => {
    if (error) return next(error);
    res.status(201).json({ user, role: 'customer' });
  });
});

// POST /api/auth/login
router.post('/login', (req, res, next) => {
  passport.authenticate('local', (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      return res.status(401).json({ error: info?.message || 'Invalid credentials.' });
    }

    req.login(user, (loginErr) => {
      if (loginErr) return next(loginErr);
      return res.json({
        user,
        role: normalizeRole(user.user_type)
      });
    });
  })(req, res, next);
});

// POST /api/auth/logout
router.post('/logout', (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    if (req.session) {
      req.session.destroy(() => {
        res.clearCookie('connect.sid');
        return res.json({ message: 'Logged out.' });
      });
    } else {
      return res.json({ message: 'Logged out.' });
    }
  });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  if (!req.isAuthenticated || !req.isAuthenticated() || !req.user) {
    return res.json({
      isAuthenticated: false,
      user: null,
      role: 'visitor'
    });
  }

  return res.json({
    isAuthenticated: true,
    user: req.user,
    role: normalizeRole(req.user.user_type)
  });
});

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.requireRole = requireRole;
