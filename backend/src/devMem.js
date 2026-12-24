'use strict';
/**
 * Starts the API against an in-memory MongoDB instance with demo data seeded.
 * Useful for local development and demos before configuring MONGODB_URI.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const { start } = require('./start');
const { seedDatabase } = require('./seed/run');

(async () => {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  console.log('[dev:mem] In-memory MongoDB ready');

  await start({
    uri,
    afterConnect: async () => {
      await seedDatabase({ force: false });
    },
  });

  const stop = async () => {
    await mongod.stop().catch(() => {});
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
})().catch((err) => {
  console.error('[dev:mem] failed to start:', err);
  process.exit(1);
});
