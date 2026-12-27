'use strict';
const express = require('express');
const { CookedDish, Dish } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { requireBody, validateId, isId, num, str } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound, round3 } = require('../utils/errors');
const { istDayString, addDays } = require('../utils/ist');
const { createEntry } = require('../services/stock');

const router = express.Router();
router.use(requireAuth);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/cooked-dishes/unmarked-previous — dishes from before today with remainingQty > 0
router.get(
  '/unmarked-previous',
  asyncHandler(async (req, res) => {
    const today = istDayString();
    const list = await CookedDish.find({
      serviceDate: { $lt: today },
      remainingQty: { $gt: 0 },
    })
      .populate(CookedDish.POPULATE)
      .sort({ serviceDate: -1, createdAt: -1 })
      .limit(20);
    res.json({ today, dishes: list });
  })
);

// GET /api/cooked-dishes?date=YYYY-MM-DD
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const today = istDayString();
    const date = req.query.date ? str(req.query.date, 'date') : today;
    if (!DATE_RE.test(date)) throw badRequest('Invalid date', 'date');
    const tomorrow = addDays(date, 1);

    const [todayList, tomorrowReused] = await Promise.all([
      CookedDish.find({ serviceDate: date }).populate(CookedDish.POPULATE).sort({ createdAt: -1 }),
      CookedDish.find({ serviceDate: tomorrow, source: 'reused' })
        .populate(CookedDish.POPULATE)
        .sort({ createdAt: -1 }),
    ]);

    res.json({ date, tomorrow, dishes: todayList, tomorrowReused });
  })
);

// POST /api/cooked-dishes { items: [{ dish, qty, unit, lines?, note? }], date? }
router.post(
  '/',
  requireBody,
  asyncHandler(async (req, res) => {
    const rawItems = Array.isArray(req.body.items) ? req.body.items : [req.body];
    if (!rawItems.length || rawItems.length > 50) throw badRequest('Select at least one dish', 'items');

    const serviceDate = req.body.date ? str(req.body.date, 'date') : istDayString();
    if (!DATE_RE.test(serviceDate)) throw badRequest('Invalid date', 'date');

    const created = [];
    for (let i = 0; i < rawItems.length; i++) {
      const row = rawItems[i];
      if (!row || typeof row !== 'object' || !isId(row.dish)) {
        throw badRequest('Please choose a dish', `items.${i}.dish`);
      }
      const qty = round3(num(row.qty, `items.${i}.qty`, { required: true, positive: true, max: 10000 }));
      const rawUnit = row.unit === 'l' ? 'L' : row.unit;
      const unit = str(rawUnit, `items.${i}.unit`, { oneOf: CookedDish.UNITS }) || 'persons';
      const cookMode = str(row.cookMode, `items.${i}.cookMode`, { oneOf: CookedDish.MODES }) || 'bulk';
      const note = str(row.note, `items.${i}.note`, { max: 300 }) || '';

      const dishDoc = await Dish.findById(row.dish).lean();
      if (!dishDoc) throw badRequest('Dish not found', `items.${i}.dish`);

      let entryId = null;
      if (dishDoc.recipe && dishDoc.recipe.length > 0) {
        const entryPayload = {
          type: 'dish',
          dish: String(dishDoc._id),
          portions: qty,
          ...(Array.isArray(row.lines) && row.lines.length > 0
            ? { lines: row.lines.map((l) => ({ item: String(l.item), qty: l.qty })) }
            : {}),
          ...(note ? { note } : {}),
        };
        const out = await createEntry(req.user, entryPayload);
        entryId = out.body?.entry?._id || null;
      }

      const isServeNow = cookMode === 'serve_now';
      const doc = await CookedDish.create({
        dish: dishDoc._id,
        serviceDate,
        originalDate: new Date(),
        qty,
        remainingQty: isServeNow ? 0 : qty,
        usedQty: isServeNow ? qty : 0,
        unit,
        cookMode,
        source: 'fresh',
        entry: entryId,
        user: req.user._id,
        note,
      });
      created.push(await doc.populate(CookedDish.POPULATE));
    }

    res.status(201).json({ created });
  })
);

// POST /api/cooked-dishes/:id/action { action: 'use' | 'waste' | 'reuse', qty, note? }
router.post(
  '/:id/action',
  validateId(),
  requireBody,
  asyncHandler(async (req, res) => {
    const action = str(req.body.action, 'action', { required: true, oneOf: ['use', 'waste', 'reuse'] });
    const batch = await CookedDish.findById(req.params.id).populate(CookedDish.POPULATE);
    if (!batch) throw notFound('Cooked dish not found');

    const qty = round3(num(req.body.qty, 'qty', { required: true, positive: true, max: 10000 }));
    if (qty > round3(batch.remainingQty + 0.0001)) {
      throw badRequest(`Cannot exceed remaining quantity (${batch.remainingQty} ${batch.unit})`, 'qty');
    }

    const note = str(req.body.note, 'note', { max: 300 }) || '';
    const nextRemaining = Math.max(0, round3(batch.remainingQty - qty));
    batch.remainingQty = nextRemaining;

    let tomorrowBatch = null;
    if (action === 'use') {
      batch.usedQty = round3((batch.usedQty || 0) + qty);
      if (note) batch.note = batch.note ? `${batch.note} · ${note}` : note;
    } else if (action === 'waste') {
      batch.wastedQty = round3((batch.wastedQty || 0) + qty);
      if (note) batch.note = batch.note ? `${batch.note} · ${note}` : note;
    } else {
      batch.reusedQty = round3((batch.reusedQty || 0) + qty);
      const today = istDayString();
      const targetDate = req.body.targetDate && DATE_RE.test(String(req.body.targetDate))
        ? String(req.body.targetDate)
        : batch.serviceDate < today
          ? today
          : addDays(batch.serviceDate, 1);
      const created = await CookedDish.create({
        dish: batch.dish._id || batch.dish,
        serviceDate: targetDate,
        originalDate: batch.originalDate,
        qty,
        remainingQty: qty,
        unit: batch.unit,
        source: 'reused',
        reusedFrom: batch._id,
        user: req.user._id,
        note,
      });
      tomorrowBatch = await created.populate(CookedDish.POPULATE);
    }

    await batch.save();
    res.json({ batch, tomorrowBatch });
  })
);

module.exports = router;
