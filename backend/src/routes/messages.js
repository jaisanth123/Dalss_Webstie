'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { ManagerMessage } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireBody, validateId, num, str } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound } = require('../utils/errors');

const router = express.Router();
router.use(requireAuth);

const VOICE_DIR = path.resolve(__dirname, '..', '..', 'public', 'voice-notes');
const VOICE_MIMES = new Map([
  ['audio/webm', '.webm'],
  ['audio/ogg', '.ogg'],
  ['audio/mp4', '.m4a'],
  ['audio/mpeg', '.mp3'],
  ['audio/wav', '.wav'],
  ['audio/aac', '.aac'],
]);

function saveVoiceNote(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  const match = dataUrl.trim().match(/^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) throw badRequest('Invalid voice note audio', 'voiceNoteData');
  const mime = match[1].toLowerCase();
  const ext = VOICE_MIMES.get(mime) || '.webm';
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length < 100 || buf.length > 4 * 1024 * 1024) {
    throw badRequest('Voice note is too large (max 4MB)', 'voiceNoteData');
  }
  fs.mkdirSync(VOICE_DIR, { recursive: true });
  const filename = `note-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(VOICE_DIR, filename), buf);
  return `/voice-notes/${filename}`;
}

function removeVoiceNoteFile(voiceNote) {
  if (!voiceNote || typeof voiceNote !== 'string' || !voiceNote.startsWith('/voice-notes/')) return;
  const fullPath = path.join(VOICE_DIR, path.basename(voiceNote));
  if (fs.existsSync(fullPath)) {
    try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
  }
}

const POPULATE = [
  { path: 'sender', select: '_id name role color' },
  { path: 'recipient', select: '_id name role color' },
];

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const messages = await ManagerMessage.find({}).populate(POPULATE).sort({ createdAt: -1 });
    res.json(messages);
  })
);

router.post(
  '/',
  requireRole('manager'),
  requireBody,
  asyncHandler(async (req, res) => {
    const category = str(req.body.category, 'category', { oneOf: ManagerMessage.CATEGORIES }) || 'task';
    const body = str(req.body.body, 'body', { max: 2000 }) || '';
    const title = str(req.body.title, 'title', { max: 120 }) || '';
    const voiceNote = req.body.voiceNoteData ? saveVoiceNote(req.body.voiceNoteData) : '';
    const voiceDuration = voiceNote ? num(req.body.voiceDuration, 'voiceDuration', { min: 0, max: 3600 }) || 0 : 0;

    if (!body && !voiceNote) {
      throw badRequest('Add an instruction or record a voice note', 'body');
    }

    let dueAt = null;
    if (req.body.dueMinutes !== undefined && req.body.dueMinutes !== null && req.body.dueMinutes !== '') {
      const mins = num(req.body.dueMinutes, 'dueMinutes', { positive: true, max: 60 * 24 * 30 });
      dueAt = new Date(Date.now() + mins * 60 * 1000);
    } else if (req.body.dueAt) {
      const parsed = new Date(req.body.dueAt);
      if (Number.isNaN(parsed.getTime())) throw badRequest('Invalid timeline date', 'dueAt');
      dueAt = parsed;
    }

    const message = await ManagerMessage.create({
      sender: req.user._id,
      recipient: null,
      category,
      title,
      body,
      voiceNote,
      voiceDuration,
      dueAt,
    });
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
    const message = await ManagerMessage.findById(req.params.id);
    if (!message) throw notFound('Task not found');

    if (message.status !== 'done') {
      if (status === 'done') {
        message.status = 'done';
        message.acknowledgedAt = message.acknowledgedAt || new Date();
        message.viewedAt = message.viewedAt || new Date();
        message.doneAt = new Date();
      } else if (message.status === 'pending') {
        message.status = 'in_progress';
        message.acknowledgedAt = message.acknowledgedAt || new Date();
        message.viewedAt = new Date();
      }
      await message.save();
    }
    await message.populate(POPULATE);
    res.json(message);
  })
);

// Cooks click "Okay" on the first-time / pushed popup
router.patch(
  '/:id/ack',
  validateId(),
  asyncHandler(async (req, res) => {
    const message = await ManagerMessage.findById(req.params.id);
    if (!message) throw notFound('Task not found');
    message.acknowledgedAt = new Date();
    await message.save();
    await message.populate(POPULATE);
    res.json(message);
  })
);

// Manager pushes notification again so it pops up on the Cooks' dashboard
router.post(
  '/:id/push',
  requireRole('manager'),
  validateId(),
  asyncHandler(async (req, res) => {
    const message = await ManagerMessage.findById(req.params.id);
    if (!message) throw notFound('Task not found');
    if (message.status === 'done') throw badRequest('Task is already done', 'status');
    message.acknowledgedAt = null;
    message.pushCount = (message.pushCount || 0) + 1;
    message.lastPushedAt = new Date();
    await message.save();
    await message.populate(POPULATE);
    res.json(message);
  })
);

router.delete(
  '/:id',
  requireRole('manager'),
  validateId(),
  asyncHandler(async (req, res) => {
    const message = await ManagerMessage.findByIdAndDelete(req.params.id);
    if (!message) throw notFound('Task not found');
    removeVoiceNoteFile(message.voiceNote);
    res.status(204).end();
  })
);

module.exports = router;
