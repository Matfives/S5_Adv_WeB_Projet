const express = require('express');
const bcrypt = require('bcrypt');
const passport = require('../../config/passport');
const pool = require('../../config/database');

const router = express.Router();
const SALT_ROUNDS = 10;

function normalizeRole(rawRole) {
  const value = String(rawRole || 'customer').trim().toLowerCase();
  if (value === 'admin' || value === 'administrator') return 'administrator';
  if (value === 'client' || value === 'customer') return 'customer';
  return null;
}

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

// POST /api/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const {
      user_name,
      email,
      password,
      role,
      user_phone = null,
      user_birthdate = null,
      user_city = null,
      rest_id = null
    } = req.body;

    const cleanName = String(user_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const resolvedRole = normalizeRole(role || 'customer');

    if (!cleanName || !cleanEmail || !cleanPassword) {
      return res.status(400).json({ error: 'Name, email and password are required.' });
    }
    if (cleanPassword.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }
    if (!resolvedRole) {
      return res.status(400).json({ error: 'Role must be customer or administrator.' });
    }

    const [existing] = await pool.query(
      'SELECT user_id FROM Users WHERE LOWER(user_email) = ? LIMIT 1',
      [cleanEmail]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email already used.' });
    }

    const passwordHash = await bcrypt.hash(cleanPassword, SALT_ROUNDS);

    const [result] = await pool.query(
      `INSERT INTO Users
        (user_name, user_email, user_password_hash, user_type, user_phone, user_birthdate, user_city, rest_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanName,
        cleanEmail,
        passwordHash,
        resolvedRole,
        user_phone || null,
        user_birthdate || null,
        user_city || null,
        rest_id || null
      ]
    );

    const createdUser = {
      user_id: result.insertId,
      user_name: cleanName,
      user_email: cleanEmail,
      user_type: resolvedRole,
      user_phone: user_phone || null,
      user_birthdate: user_birthdate || null,
      user_city: user_city || null,
      rest_id: rest_id || null
    };

    req.login(createdUser, (err) => {
      if (err) return next(err);
      return res.status(201).json({
        user: createdUser,
        role: resolvedRole
      });
    });
  } catch (err) {
    return next(err);
  }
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
        role: normalizeRole(user.user_type) || 'customer'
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
    role: normalizeRole(req.user.user_type) || 'customer'
  });
});

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.requireRole = requireRole;