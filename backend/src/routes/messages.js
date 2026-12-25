'use strict';
const express = require('express');
const { ManagerMessage, User } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireBody, validateId, isId, str } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound } = require('../utils/errors');

const router = express.Router();
router.use(requireAuth);

const POPULATE = [
  { path: 'sender', select: '_id name role color' },
  { path: 'recipient', select: '_id name role color' },
];

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = req.user.role === 'manager' ? { sender: req.user._id } : { recipient: req.user._id };
    const messages = await ManagerMessage.find(filter).populate(POPULATE).sort({ createdAt: -1 });
    res.json(messages);
  })
);

router.post(
  '/',
  requireRole('manager'),
  requireBody,
  asyncHandler(async (req, res) => {
    if (!isId(req.body.recipientId)) throw badRequest('Choose a staff member', 'recipientId');
    const recipient = await User.findOne({ _id: req.body.recipientId, active: true });
    if (!recipient || recipient.role === 'manager' || String(recipient._id) === String(req.user._id)) {
      throw badRequest('Choose an active non-manager staff member', 'recipientId');
    }
    const category = str(req.body.category, 'category', { oneOf: ManagerMessage.CATEGORIES }) || 'general';
    const body = str(req.body.body, 'body', { required: true, max: 2000 });
    const title = str(req.body.title, 'title', { max: 120 }) || '';
    const message = await ManagerMessage.create({ sender: req.user._id, recipient: recipient._id, category, title, body });
    await message.populate(POPULATE);
    res.status(201).json(message);
  })
);

router.patch(
  '/:id/status',
  validateId(),
  requireBody,
  asyncHandler(async (req, res) => {
    const status = str(req.body.status, 'status', { required: true, oneOf: ['in_progress', 'done'] });
    const message = await ManagerMessage.findOne({ _id: req.params.id, recipient: req.user._id });
    if (!message) throw notFound('Message not found');

    if (message.status !== 'done') {
      if (status === 'done') {
        message.status = 'done';
        message.viewedAt = message.viewedAt || new Date();
        message.doneAt = new Date();
      } else if (message.status === 'pending') {
        message.status = 'in_progress';
        message.viewedAt = new Date();
      }
      await message.save();
    }
    await message.populate(POPULATE);
    res.json(message);
  })
);

router.delete(
  '/:id',
  requireRole('manager'),
  validateId(),
  asyncHandler(async (req, res) => {
    const message = await ManagerMessage.findOneAndDelete({ _id: req.params.id, sender: req.user._id });
    if (!message) throw notFound('Message not found');
    res.status(204).end();
  })
);

module.exports = router;