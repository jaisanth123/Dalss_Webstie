'use strict';
const { start } = require('./src/start');

start().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
