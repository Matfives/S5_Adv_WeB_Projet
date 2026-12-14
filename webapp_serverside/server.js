const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const session = require('express-session');
const passport = require('./config/passport');

const authRoutes = require('./lists/auth/auth.routes');
const dishRoutes = require('./lists/dish/dish.routes');
const restaurantRoutes = require('./lists/restaurant/restaurant.routes');
const userRoutes = require('./lists/user/user.routes');
const orderRoutes = require('./lists/order/order.routes');
const serveRoutes = require('./lists/serve/serve.routes');
const statisticsRoutes = require('./lists/statistics/statistics.routes');

const app = express();
const production = process.env.NODE_ENV === 'production';
const configuredSecret = process.env.SESSION_SECRET?.trim();
if (production && (!configuredSecret || Buffer.byteLength(configuredSecret) < 32)) {
  throw new Error('Production requires a random SESSION_SECRET of at least 32 bytes.');
}
const secret = configuredSecret || require('node:crypto').randomBytes(32).toString('hex');
const port = Number(process.env.PORT || 9000);

app.use(cors({
  origin: ['http://localhost:8080', 'http://localhost:8081'],
  credentials: true
}));
app.use(express.json());
app.use('/static', express.static(path.join(__dirname, 'static')));

app.use(
  session({
    secret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: production,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24
    }
  })
);

app.use(passport.initialize());
app.use(passport.session());
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/dishes', dishRoutes);
app.use('/api/restaurants', restaurantRoutes);
app.use('/api/users', userRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/serve', serveRoutes);
app.use('/api/statistics', statisticsRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found.' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.publicMessage) return res.status(error.status).json({ error: error.publicMessage });

  let status = error.status || 500;
  let message = 'Internal server error.';

  if (error.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON request body.';
  } else if (error.code === 'ER_ROW_IS_REFERENCED_2') {
    status = 409;
    message = 'This record is used by other records and cannot be deleted.';
  } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    status = 400;
    message = 'A referenced record (restaurant, user or dish) does not exist.';
  } else if (error.code === 'ER_DUP_ENTRY') {
    status = 409;
    message = req.path.startsWith('/api/users') || req.path === '/api/auth/register'
      ? 'This email address is already in use.' : 'This record already exists.';
  } else if (['ER_DATA_TOO_LONG', 'ER_WARN_DATA_OUT_OF_RANGE', 'ER_TRUNCATED_WRONG_VALUE'].includes(error.code)) {
    status = 400;
    message = 'Check field lengths, dates and numeric values.';
  } else if (status >= 500) {
    console.error('Request failed:', error.code || error.name);
  }

  res.status(status).json({ error: message });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Matking backend running at http://localhost:${port}`);
  });
}

module.exports = app;
