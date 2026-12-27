'use strict';
const express = require('express');
const { User } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireBody, validateId, str, pin, bool } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound } = require('../utils/errors');

const router = express.Router();
router.use(requireAuth);

const ROLES = User.ROLES;

function readUserBody(body, { creating }) {
  const data = {};
  const name = str(body.name, 'name', { required: creating, max: 60 });
  if (name !== undefined) data.name = name;
  const role = str(body.role, 'role', { required: creating, oneOf: ROLES });
  if (role !== undefined) data.role = role;
  const color = str(body.color, 'color', { max: 7 });
  if (color !== undefined) {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw badRequest('Color must be a hex like #1a2b3c', 'color');
    data.color = color;
  }
  const lang = str(body.lang, 'lang', { oneOf: ['en', 'ta'] });
  if (lang !== undefined) data.lang = lang;
  const active = bool(body.active);
  if (active !== undefined) data.active = active;
  return data;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const users = await User.find().sort({ active: -1, name: 1 });
    res.json(users);
  })
);

router.post(
  '/',
  requireRole('manager'),
  requireBody,
  asyncHandler(async (req, res) => {
    const data = readUserBody(req.body, { creating: true });
    const p = pin(req.body.pin, 'pin', true);
    const user = new User(data);
    await user.setPin(p);
    await user.save();
    res.status(201).json(user);
  })
);

router.put(
  '/:id',
  requireRole('manager'),
  validateId(),
  requireBody,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw notFound('User not found');
    const data = readUserBody(req.body, { creating: false });
    const isSelf = String(user._id) === String(req.user._id);
    if (isSelf && (data.role && data.role !== 'manager')) throw badRequest('You cannot remove your own manager role', 'role');
    if (isSelf && data.active === false) throw badRequest('You cannot deactivate yourself', 'active');
    Object.assign(user, data);
    const p = pin(req.body.pin, 'pin', false);
    if (p) await user.setPin(p);
    await user.save();
    res.json(user);
  })
);

router.delete(
  '/:id',
  requireRole('manager'),
  validateId(),
  asyncHandler(async (req, res) => {
    if (String(req.params.id) === String(req.user._id)) throw badRequest('You cannot deactivate yourself', 'id');
    const user = await User.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { returnDocument: 'after' });
    if (!user) throw notFound('User not found');
    res.json(user);
  })
);

module.exports = router;
