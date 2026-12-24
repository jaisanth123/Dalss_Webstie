'use strict';
const mongoose = require('mongoose');
const { badRequest } = require('../utils/errors');

const isId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v) && /^[0-9a-fA-F]{24}$/.test(v);

/** Route param guard: validateId('id') → 400 invalid_id on malformed ObjectIds. */
const validateId =
  (param = 'id') =>
  (req, res, next) => {
    if (!isId(req.params[param])) return next(badRequest(`Invalid ${param}`, param, 'invalid_id'));
    next();
  };

function requireBody(req, res, next) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return next(badRequest('Request body must be a JSON object', undefined, 'bad_body'));
  }
  next();
}

/** Parse a finite number; returns undefined when absent, throws 400 when invalid. */
function num(value, field, { min, max, required = false, positive = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required`, field);
    return undefined;
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) throw badRequest(`${field} must be a number`, field);
  if (positive && !(n > 0)) throw badRequest(`${field} must be greater than 0`, field);
  if (min !== undefined && n < min) throw badRequest(`${field} must be at least ${min}`, field);
  if (max !== undefined && n > max) throw badRequest(`${field} must be at most ${max}`, field);
  return n;
}

function str(value, field, { required = false, max = 500, oneOf } = {}) {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    if (required) throw badRequest(`${field} is required`, field);
    return undefined;
  }
  if (typeof value !== 'string') throw badRequest(`${field} must be text`, field);
  const s = value.trim();
  if (s.length > max) throw badRequest(`${field} is too long (max ${max})`, field);
  if (oneOf && !oneOf.includes(s)) throw badRequest(`${field} must be one of: ${oneOf.join(', ')}`, field);
  return s;
}

function bool(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return ['true', '1', 'yes'].includes(String(value).toLowerCase());
}

function pin(value, field = 'pin', required = true) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest('PIN is required', field);
    return undefined;
  }
  const s = String(value);
  if (!/^\d{4,6}$/.test(s)) throw badRequest('PIN must be 4 to 6 digits', field);
  return s;
}

/** Pick only allowed keys from body. */
function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

module.exports = { isId, validateId, requireBody, num, str, bool, pin, pick };
