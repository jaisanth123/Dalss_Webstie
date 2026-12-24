'use strict';
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const { unauthorized, forbidden } = require('../utils/errors');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

/** Requires a valid Bearer JWT for an active user; sets req.user. */
async function requireAuth(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized('Please log in', 'no_token');
    let payload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET);
    } catch (e) {
      throw unauthorized(
        e.name === 'TokenExpiredError' ? 'Session expired, please log in again' : 'Invalid session',
        e.name === 'TokenExpiredError' ? 'token_expired' : 'bad_token'
      );
    }
    const user = await User.findById(payload.sub);
    if (!user || !user.active) throw unauthorized('User no longer active', 'user_inactive');
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Role guard: requireRole('manager') or requireRole('manager','storekeeper'). */
const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden(`This needs ${roles.join(' or ')} access`));
    next();
  };

module.exports = { signToken, requireAuth, requireRole };
