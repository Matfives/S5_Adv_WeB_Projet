const { normalizeRole, accountInput, problem } = require('../../config/accounts');
const passport = require('../../config/passport');
const users = require('../user/user.repository');

async function register(req, res, next) {
  try {
    const body = req.body || {};
    for (const field of ['role', 'user_type']) {
      if (field in body && normalizeRole(body[field]) !== 'customer') {
        throw problem(403, 'Public registration is limited to customers.');
      }
    }

    const input = await accountInput({
      user_name: body.user_name,
      user_type: 'customer',
      user_email: body.email,
      password: body.password,
      user_phone: body.user_phone,
      user_birthdate: body.user_birthdate,
      user_city: body.user_city
    });

    const user = await users.createUser(input);

    req.login(user, (error) => {
      if (error) return next(error);
      return res.status(201).json({ user, role: 'customer' });
    });
  } catch (error) {
    return next(error);
  }
}

function login(req, res, next) {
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
}

function logout(req, res, next) {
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
}

function me(req, res) {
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
}

module.exports = { register, login, logout, me };