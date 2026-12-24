'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: process.env.MONGODB_URI || '',
  JWT_SECRET: process.env.JWT_SECRET || '',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '12h',
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  UNDO_WINDOW_SECONDS: Number(process.env.UNDO_WINDOW_SECONDS) || 30,
};

if (!env.JWT_SECRET) {
  if (env.NODE_ENV === 'production') {
    console.error('\n[config] JWT_SECRET is not set. Refusing to start in production without it.\n');
    process.exit(1);
  }
  env.JWT_SECRET = 'dev-only-insecure-secret-change-me';
  console.warn('[config] JWT_SECRET not set - using an insecure development secret. Set it in backend/.env');
}

env.CLIENT_ORIGINS = env.CLIENT_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);

module.exports = env;
