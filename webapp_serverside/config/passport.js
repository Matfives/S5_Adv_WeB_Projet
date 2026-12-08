const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcrypt');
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
        if (!cleanEmail || !password) {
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
        if (!user || !user.user_password_hash) {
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

passport.serializeUser((user, done) => {
  done(null, user.user_id);
});

passport.deserializeUser(async (userId, done) => {
  try {
    const [rows] = await pool.query(
      `SELECT user_id, user_name, user_email, user_type,
              user_phone, user_birthdate, user_city, rest_id
       FROM Users
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );
    done(null, rows[0] || false);
  } catch (err) {
    done(err);
  }
});

module.exports = passport;