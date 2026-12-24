'use strict';
const express = require('express');
const { User } = require('../models');
const { signToken, requireAuth } = require('../middleware/auth');
const { requireBody, isId, str } = require('../middleware/validate');
const { asyncHandler, badRequest, HttpError } = require('../utils/errors');

const router = express.Router();

// ---- Wrong-PIN lockout: 5 wrong tries per user → locked for 1 minute ----
const MAX_FAILS = 5;
const LOCK_MS = 60 * 1000;
const attempts = new Map(); // userId -> { fails, lockedUntil }

function checkLock(userId) {
  const a = attempts.get(userId);
  if (a && a.lockedUntil && a.lockedUntil > Date.now()) {
    const retryAfter = Math.ceil((a.lockedUntil - Date.now()) / 1000);
    const err = new HttpError(429, 'too_many_attempts', `Too many wrong PINs. Try again in ${retryAfter} seconds.`);
    err.extra = { retryAfter };
    throw err;
  }
  if (a && a.lockedUntil && a.lockedUntil <= Date.now()) attempts.delete(userId);
}

function recordFail(userId) {
  const a = attempts.get(userId) || { fails: 0, lockedUntil: 0 };
  a.fails += 1;
  if (a.fails >= MAX_FAILS) {
    a.lockedUntil = Date.now() + LOCK_MS;
    a.fails = 0;
  }
  attempts.set(userId, a);
  return MAX_FAILS - a.fails;
}

// Keep the map from growing forever.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) if (!v.lockedUntil || v.lockedUntil < now - LOCK_MS * 10) attempts.delete(k);
}, 10 * 60 * 1000).unref();

const publicUser = (u) => ({ _id: u._id, name: u.name, role: u.role, color: u.color, lang: u.lang });

// GET /api/auth/users — active users for the name tiles (no auth)
router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const users = await User.find({ active: true }).sort({ role: 1, name: 1 }).lean();
    // role order: manager, storekeeper, cook
    const order = { manager: 0, storekeeper: 1, cook: 2 };
    users.sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name));
    res.json(users.map(publicUser));
  })
);

// POST /api/auth/login { userId, pin }
router.post(
  '/login',
  requireBody,
  asyncHandler(async (req, res) => {
    const { userId, pin } = req.body;
    if (!isId(userId)) throw badRequest('Please choose your name', 'userId');
    if (pin === undefined || pin === null || pin === '') throw badRequest('PIN is required', 'pin');
    checkLock(userId);

    const user = await User.findById(userId).select('+pinHash');
    if (!user || !user.active) throw new HttpError(404, 'user_not_found', 'User not found');

    const ok = await user.checkPin(String(pin));
    if (!ok) {
      const left = recordFail(userId);
      checkLock(userId); // throws 429 if this was the 5th miss
      const err = new HttpError(401, 'bad_pin', 'Wrong PIN');
      err.extra = { attemptsLeft: left };
      throw err;
    }
    attempts.delete(userId);
    res.json({ token: signToken(user), user: user.toJSON() });
  })
);

// POST /api/auth/default-login — 1-click login as the default normal user (non-manager)
router.post(
  '/default-login',
  asyncHandler(async (req, res) => {
    let user = await User.findOne({ active: true, role: { $ne: 'manager' } }).sort({ createdAt: 1 });
    if (!user) {
      // Fallback: create a default normal user if none exist
      user = new User({ name: 'Staff', role: 'storekeeper', color: '#0891b2', lang: 'en', active: true });
      await user.setPin('0000');
      await user.save();
    }
    res.json({ token: signToken(user), user: user.toJSON() });
  })
);

// POST /api/auth/manager-login { pin } — PIN login for manager (unlocks Attendance)
router.post(
  '/manager-login',
  requireBody,
  asyncHandler(async (req, res) => {
    const rawPin = req.body.pin;
    if (rawPin === undefined || rawPin === null || rawPin === '') throw badRequest('PIN is required', 'pin');
    const lockKey = 'manager-login';
    checkLock(lockKey);

    const managers = await User.find({ active: true, role: 'manager' }).select('+pinHash');
    if (!managers.length) throw new HttpError(404, 'user_not_found', 'Manager account not found');

    let matched = null;
    for (const m of managers) {
      if (await m.checkPin(String(rawPin))) {
        matched = m;
        break;
      }
    }

    if (!matched) {
      const left = recordFail(lockKey);
      checkLock(lockKey);
      const err = new HttpError(401, 'bad_pin', 'Wrong PIN');
      err.extra = { attemptsLeft: left };
      throw err;
    }

    attempts.delete(lockKey);
    res.json({ token: signToken(matched), user: matched.toJSON() });
  })
);

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => res.json({ user: req.user.toJSON() }));

// PATCH /api/auth/me { lang }
router.patch(
  '/me',
  requireAuth,
  requireBody,
  asyncHandler(async (req, res) => {
    const lang = str(req.body.lang, 'lang', { required: true, oneOf: ['en', 'ta'] });
    req.user.lang = lang;
    await req.user.save();
    res.json({ user: req.user.toJSON() });
  })
);

module.exports = router;
