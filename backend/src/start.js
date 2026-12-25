'use strict';
const mongoose = require('mongoose');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { createApp } = require('./app');
const { migrateEmojiPhotosInDb } = require('./services/foodImages');
const { startEmailNotifications } = require('./services/emailNotifications');

/**
 * Start HTTP server and connect to MongoDB.
 * The server starts even if the DB is unreachable so /api/health can report it.
 */
async function start({ uri = env.MONGODB_URI, port = env.PORT, afterConnect } = {}) {
  require('./models');
  const app = createApp();
  let stopEmailNotifications = () => {};

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, () => resolve(s));
    s.on('error', reject);
  });
  console.log(`[server] Dalss Stock Book API listening on http://localhost:${port}`);

  if (!uri) {
    console.error(
      '\n  ⚠  MONGODB_URI is not set.\n' +
        '     Copy backend/.env.example to backend/.env and set MONGODB_URI\n' +
        '     (e.g. mongodb://127.0.0.1:27017/dalss or your Atlas connection string).\n' +
        '     The API will answer 503 db_unavailable until it is set.\n' +
        '     Tip: `npm run dev:mem` runs against an in-memory MongoDB with demo data.\n'
    );
  } else {
    const tryConnect = async (attempt = 1) => {
      try {
        await connectDB(uri);
        if (afterConnect) await afterConnect();
        migrateEmojiPhotosInDb().catch((err) => console.warn('[foodImages] migration warning:', err.message));
        // Ensure Eggs has default rack conversion (1 rack = 30 eggs) if not set yet.
        require('./models').Item.updateMany(
          { 'name.en': /^eggs$/i, $or: [{ packSize: { $exists: false } }, { packSize: 0 }] },
          { $set: { packUnit: 'rack', packSize: 30 } }
        ).catch(() => {});
        stopEmailNotifications = startEmailNotifications();
      } catch (err) {
        const wait = Math.min(30, attempt * 5);
        console.error(`[db] connection failed: ${err.message}. Retrying in ${wait}s...`);
        setTimeout(() => tryConnect(attempt + 1), wait * 1000).unref();
      }
    };
    await tryConnect();
  }

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down`);
    stopEmailNotifications();
    server.close();
    await mongoose.disconnect().catch(() => {});
    process.exit(0);
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

module.exports = { start };
