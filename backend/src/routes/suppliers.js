'use strict';
const express = require('express');
const { Supplier } = require('../models');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireBody, validateId, str, bool } = require('../middleware/validate');
const { asyncHandler, notFound } = require('../utils/errors');

const router = express.Router();
router.use(requireAuth);

function readBody(body, creating) {
  const data = {};
  const name = str(body.name, 'name', { required: creating, max: 100 });
  if (name !== undefined) data.name = name;
  if (body.phone !== undefined) data.phone = str(body.phone, 'phone', { max: 30 }) || '';
  if (body.notes !== undefined) data.notes = str(body.notes, 'notes', { max: 500 }) || '';
  const active = bool(body.active);
  if (active !== undefined) data.active = active;
  return data;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = bool(req.query.includeInactive) ? {} : { active: true };
    res.json(await Supplier.find(filter).sort({ name: 1 }));
  })
);

router.post(
  '/',
  requireRole('manager'),
  requireBody,
  asyncHandler(async (req, res) => {
    res.status(201).json(await Supplier.create(readBody(req.body, true)));
  })
);

router.put(
  '/:id',
  requireRole('manager'),
  validateId(),
  requireBody,
  asyncHandler(async (req, res) => {
    const s = await Supplier.findByIdAndUpdate(req.params.id, { $set: readBody(req.body, false) }, { returnDocument: 'after', runValidators: true });
    if (!s) throw notFound('Supplier not found');
    res.json(s);
  })
);

router.delete(
  '/:id',
  requireRole('manager'),
  validateId(),
  asyncHandler(async (req, res) => {
    const s = await Supplier.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { returnDocument: 'after' });
    if (!s) throw notFound('Supplier not found');
    res.json(s);
  })
);

module.exports = router;
