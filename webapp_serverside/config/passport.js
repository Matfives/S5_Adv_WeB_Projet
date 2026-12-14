const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcrypt');
const { normalizeRole } = require('./accounts');
const pool = require('./database');

passport.use(
  new LocalStrategy(
    {
      usernameField: 'email',
      passwordField: 'password'
    },
    async (email, password, done) => {
      try {
        const cleanEmail = String(email || '').trim().toLowerCase();
        if (!cleanEmail || typeof email !== 'string' || typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
          return done(null, false, { message: 'Email and password are required.' });
        }

        const [rows] = await pool.query(
          `SELECT user_id, user_name, user_email, user_password_hash, user_type,
                  user_phone, user_birthdate, user_city, rest_id
           FROM Users
           WHERE LOWER(user_email) = ?
           LIMIT 1`,
          [cleanEmail]
        );

        const user = rows[0];
        if (!user || !user.user_password_hash || !['customer', 'administrator'].includes(normalizeRole(user.user_type))) {
          return done(null, false, { message: 'Invalid email or password.' });
        }

        const ok = await bcrypt.compare(String(password), user.user_password_hash);
        if (!ok) {
          return done(null, false, { message: 'Invalid email or password.' });
        }

        const { user_password_hash, ...safeUser } = user;
        return done(null, safeUser);
      } catch (err) {
        return done(err);
      }
    }
  )
);

// Keep a fingerprint on the server so a password reset invalidates old sessions.
// A role change must also require a new login, especially a promotion.
const version = 'SHA2(user_password_hash, 256)';

passport.serializeUser(async (user, done) => {
  try {
    const [[row]] = await pool.query(
      `SELECT ${version} AS credentialVersion FROM Users WHERE user_id = ?`, [user.user_id]);
    if (!row) return done(new Error('Account unavailable.'));
    done(null, { id: user.user_id, role: normalizeRole(user.user_type), credentialVersion: row.credentialVersion });
  } catch (error) {
    done(error);
  }
});

passport.deserializeUser(async (session, done) => {
  try {
    const [[user]] = await pool.query(
      `SELECT user_id, user_name, user_email, user_type,
              user_phone, user_birthdate, user_city, rest_id
       FROM Users
       WHERE user_id = ? AND ${version} <=> ?
       LIMIT 1`,
      [session.id, session.credentialVersion]
    );
    done(null, user && normalizeRole(user.user_type) === session.role ? user : false);
  } catch (err) {
    done(err);
  }
});

module.exports = passport;
