'use strict';
const express = require('express');
const { Entry } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { requireBody, validateId, num, bool, isId } = require('../middleware/validate');
const { asyncHandler, badRequest } = require('../utils/errors');
const { parseRange } = require('../utils/ist');
const { createEntry, undoEntry, populateEntry } = require('../services/stock');

const router = express.Router();
router.use(requireAuth);

// POST /api/entries
router.post(
  '/',
  requireBody,
  asyncHandler(async (req, res) => {
    const out = await createEntry(req.user, req.body);
    res.status(out.status).json(out.body);
  })
);

// GET /api/entries?type=&from=&to=&limit=&user=&item=&includeVoided=
// Default range is today (IST). Shared kitchen book: every role sees every entry.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { from, to } = parseRange(req.query, { days: 1 });
    const filter = { date: { $gte: from, $lt: to } };
    if (req.query.type) {
      const types = String(req.query.type).split(',').map((t) => t.trim()).filter(Boolean);
      for (const t of types) if (!Entry.TYPES.includes(t)) throw badRequest(`Invalid type ${t}`, 'type');
      filter.type = types.length === 1 ? types[0] : { $in: types };
    }
    if (req.query.user) {
      if (!isId(req.query.user)) throw badRequest('Invalid user', 'user');
      filter.user = req.query.user;
    }
    if (req.query.item) {
      if (!isId(req.query.item)) throw badRequest('Invalid item', 'item');
      filter['lines.item'] = req.query.item;
    }
    if (bool(req.query.includeVoided) === false) filter.voided = false;
    const limit = num(req.query.limit, 'limit', { min: 1, max: 1000 }) || 200;
    const entries = await populateEntry(Entry.find(filter).sort({ date: -1, createdAt: -1 }).limit(Math.floor(limit)));
    res.json(entries);
  })
);

// POST /api/entries/:id/undo
router.post(
  '/:id/undo',
  validateId(),
  asyncHandler(async (req, res) => {
    res.json(await undoEntry(req.user, req.params.id));
  })
);

module.exports = router;
