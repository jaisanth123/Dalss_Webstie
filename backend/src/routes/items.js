'use strict';
const express = require('express');
const { Item } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { requireBody, validateId, num, str, bool } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound } = require('../utils/errors');
const { countItem } = require('../services/stock');
const { queueLowStockTransitions } = require('../services/emailNotifications');
const { resolveFoodPhoto, fetchAndSaveFoodImage } = require('../services/foodImages');
const { fillBodyName } = require('../services/translate');

const router = express.Router();
router.use(requireAuth);

const CAT_ORDER = { meat: 0, vegetables: 1, groceries: 2, dairy: 3 };
const sortItems = (items) =>
  items.sort(
    (a, b) =>
      (CAT_ORDER[a.category] ?? 9) - (CAT_ORDER[b.category] ?? 9) ||
      a.name.en.localeCompare(b.name.en, 'en', { sensitivity: 'base' })
  );

function readName(value, required) {
  if (value === undefined) {
    if (required) throw badRequest('Name is required', 'name.en');
    return undefined;
  }
  if (!value || typeof value !== 'object') throw badRequest('Name must be { en, ta }', 'name');
  const en = str(value.en, 'name.en', { required: true, max: 80 });
  const ta = str(value.ta, 'name.ta', { max: 120 }) || '';
  return { en, ta };
}

function readItemBody(body, creating) {
  const data = {};
  const name = readName(body.name, creating);
  if (name) data.name = name;
  const category = str(body.category, 'category', { required: creating, oneOf: Item.CATEGORIES });
  if (category) data.category = category;
  const unit = str(body.unit, 'unit', { required: creating, oneOf: Item.UNITS });
  if (unit) data.unit = unit;
  const reorderLevel = num(body.reorderLevel, 'reorderLevel', { min: 0, max: 1e7 });
  if (reorderLevel !== undefined) data.reorderLevel = reorderLevel;
  const lastPrice = num(body.lastPrice, 'lastPrice', { min: 0, max: 1e7 });
  if (lastPrice !== undefined) data.lastPrice = Math.round(lastPrice * 100) / 100;
  if (body.packUnit !== undefined) data.packUnit = str(body.packUnit, 'packUnit', { max: 30 }) || '';
  const packSize = num(body.packSize, 'packSize', { min: 0, max: 1e5 });
  if (packSize !== undefined) data.packSize = Math.round(packSize);
  if (body.photo !== undefined) {
    const isDataImg = typeof body.photo === 'string' && body.photo.trim().startsWith('data:image/');
    data.photo = str(body.photo, 'photo', { max: isDataImg ? 4_000_000 : 2000 }) || '';
  }
  const active = bool(body.active);
  if (active !== undefined) data.active = active;
  return data;
}

// GET /api/items?category=&includeInactive=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.category) {
      filter.category = str(req.query.category, 'category', { oneOf: Item.CATEGORIES });
    }
    if (!bool(req.query.includeInactive)) filter.active = true;
    const items = await Item.find(filter);
    res.json(sortItems(items));
  })
);

router.get(
  '/:id',
  validateId(),
  asyncHandler(async (req, res) => {
    const item = await Item.findById(req.params.id);
    if (!item) throw notFound('Item not found');
    res.json(item);
  })
);

// POST /api/items/fetch-photo { nameEn, kind, variant }
router.post(
  '/fetch-photo',
  requireBody,
  asyncHandler(async (req, res) => {
    const nameEn = str(req.body.nameEn, 'nameEn', { required: true, max: 120 });
    const kind = str(req.body.kind, 'kind', { oneOf: ['item', 'dish'] }) || 'item';
    const variant = Math.max(1, Math.round(num(req.body.variant, 'variant', { min: 1, max: 50 }) || 1));
    const photo = await fetchAndSaveFoodImage(nameEn, { kind, force: true, variant });
    res.json({ photo: photo || '' });
  })
);

router.post(
  '/',
  requireBody,
  fillBodyName,
  asyncHandler(async (req, res) => {
    const data = readItemBody(req.body, true);
    const stock = num(req.body.stock, 'stock', { min: 0, max: 1e7 });
    if (stock !== undefined) data.stock = stock;
    data.photo = await resolveFoodPhoto({
      nameEn: data.name?.en,
      photo: data.photo,
      kind: 'item',
    });
    const item = await Item.create(data);
    await queueLowStockTransitions([], [item], `item-created:${item._id}`).catch((err) => {
      console.warn(`[email] could not queue low-stock alert for item ${item._id}: ${err.name || 'error'}`);
    });
    res.status(201).json(item);
  })
);

// Stock is never edited directly here — use /count (creates an audit entry).
router.put(
  '/:id',
  validateId(),
  requireBody,
  fillBodyName,
  asyncHandler(async (req, res) => {
    const data = readItemBody(req.body, false);
    if (req.user.role !== 'manager') {
      delete data.packUnit;
      delete data.packSize;
    }
    const refreshPhoto = bool(req.body.refreshPhoto) === true;
    if (data.photo !== undefined || refreshPhoto) {
      let nameEn = data.name?.en;
      if (!nameEn) {
        const existing = await Item.findById(req.params.id).select('name');
        if (!existing) throw notFound('Item not found');
        nameEn = existing.name?.en;
      }
      data.photo = await resolveFoodPhoto({
        nameEn,
        photo: refreshPhoto ? '' : data.photo,
        kind: 'item',
        force: refreshPhoto,
      });
    }
    const before = await Item.findByIdAndUpdate(req.params.id, { $set: data }, { returnDocument: 'before', runValidators: true });
    if (!before) throw notFound('Item not found');
    const item = await Item.findById(req.params.id);
    if (!item) throw notFound('Item not found');
    await queueLowStockTransitions([before], [item], `item-updated:${item._id}:${item.updatedAt.getTime()}`).catch((err) => {
      console.warn(`[email] could not queue low-stock alert for item ${item._id}: ${err.name || 'error'}`);
    });
    res.json(item);
  })
);

router.delete(
  '/:id',
  validateId(),
  asyncHandler(async (req, res) => {
    const item = await Item.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { returnDocument: 'after' });
    if (!item) throw notFound('Item not found');
    res.json(item);
  })
);

// POST /api/items/:id/count { count, note }
router.post(
  '/:id/count',
  validateId(),
  requireBody,
  asyncHandler(async (req, res) => {
    const out = await countItem(req.user, req.params.id, req.body);
    res.status(out.duplicate ? 200 : 201).json(out);
  })
);

module.exports = router;
module.exports.readName = readName;
module.exports.sortItems = sortItems;
