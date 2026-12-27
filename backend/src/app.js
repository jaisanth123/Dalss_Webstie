'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const { rateLimit } = require('express-rate-limit');

const env = require('./config/env');
const { isConnected } = require('./config/db');
const { errorHandler, notFoundApi } = require('./middleware/error');
const { FOOD_IMAGES_DIR, PUBLIC_URL_PREFIX } = require('./services/foodImages');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // The SPA may load emoji/fonts/images from elsewhere; keep CSP off to avoid breaking it.
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, cb) {
        // Same-origin / curl / mobile webviews send no Origin.
        if (!origin || env.CLIENT_ORIGINS.includes('*') || env.CLIENT_ORIGINS.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(compression());
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  app.use(express.json({ limit: '5mb' }));

  // Serve locally cached food images and task voice notes.
  fs.mkdirSync(FOOD_IMAGES_DIR, { recursive: true });
  app.use(PUBLIC_URL_PREFIX, express.static(FOOD_IMAGES_DIR, { maxAge: '30d' }));
  const voiceDir = path.resolve(__dirname, '..', 'public', 'voice-notes');
  fs.mkdirSync(voiceDir, { recursive: true });
  app.use('/voice-notes', express.static(voiceDir, { maxAge: '30d' }));

  // Generous global limiter (a whole kitchen may share one IP).
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 600,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res) => res.status(429).json({ error: 'rate_limited', message: 'Too many requests, slow down' }),
    })
  );

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, db: isConnected() ? 'connected' : 'disconnected', time: new Date().toISOString() });
  });

  // Everything below needs the DB.
  app.use('/api', (req, res, next) => {
    if (!isConnected()) {
      return res.status(503).json({ error: 'db_unavailable', message: 'Database is not connected. Check MONGODB_URI.' });
    }
    next();
  });

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', require('./routes/users'));
  app.use('/api/items', require('./routes/items'));
  app.use('/api/suppliers', require('./routes/suppliers'));
  app.use('/api/dishes', require('./routes/dishes'));
  app.use('/api/cooked-dishes', require('./routes/cookedDishes'));
  app.use('/api/entries', require('./routes/entries'));
  app.use('/api/reports', require('./routes/reports'));
  app.use('/api/attendance', require('./routes/attendance'));
  app.use('/api/messages', require('./routes/messages'));
  app.use('/api', notFoundApi);

  // Production: serve the built frontend with SPA fallback.
  const dist = path.resolve(__dirname, '..', '..', 'Frontend', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api') || req.path.startsWith('/assets/')) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
    console.log(`[app] serving frontend from ${dist}`);
  }

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
