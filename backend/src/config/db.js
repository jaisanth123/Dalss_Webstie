'use strict';
const mongoose = require('mongoose');

mongoose.set('strictQuery', true);
// Fail fast instead of buffering queries forever when the DB is down.
mongoose.set('bufferCommands', false);

const state = { supportsTransactions: false };

async function connectDB(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    state.supportsTransactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    state.supportsTransactions = false;
  }
  // Make sure unique indexes (e.g. Entry.clientId) exist before taking traffic.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch(() => m.init())));
  console.log(
    `[db] connected to ${mongoose.connection.name} (transactions ${state.supportsTransactions ? 'enabled' : 'not available - standalone mode'})`
  );
  return mongoose.connection;
}

function isConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Run fn(session) inside a transaction when the server supports it (replica set / Atlas),
 * otherwise run it directly with session = null (standalone mongod).
 */
async function runAtomic(fn) {
  if (!state.supportsTransactions) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { connectDB, isConnected, runAtomic, state };
