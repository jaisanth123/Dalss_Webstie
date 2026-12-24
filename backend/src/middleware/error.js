'use strict';
const mongoose = require('mongoose');
const { HttpError } = require('../utils/errors');

function notFoundApi(req, res) {
  res.status(404).json({ error: 'not_found', message: `No route ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return;

  if (err instanceof HttpError) {
    const body = { error: err.error, message: err.message };
    if (err.field) body.field = err.field;
    if (err.extra) Object.assign(body, err.extra);
    return res.status(err.status).json(body);
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({
      error: 'validation_error',
      message: first ? first.message : 'Invalid data',
      field: first ? first.path : undefined,
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: 'invalid_id', message: `Invalid value for ${err.path}`, field: err.path });
  }

  if (err && err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0];
    return res.status(409).json({ error: 'duplicate', message: `Duplicate value for ${field}`, field });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'bad_json', message: 'Request body is not valid JSON' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'too_large', message: 'Request body too large' });
  }

  if (err && /buffering timed out|ECONNREFUSED|MongoNotConnected|Server selection timed out|Client must be connected/i.test(err.message || '')) {
    return res.status(503).json({ error: 'db_unavailable', message: 'Database is not reachable right now' });
  }

  console.error('[error]', err);
  res.status(500).json({ error: 'server_error', message: 'Something went wrong on the server' });
}

module.exports = { errorHandler, notFoundApi };
