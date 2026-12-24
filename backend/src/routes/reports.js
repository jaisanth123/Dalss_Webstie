'use strict';
const express = require('express');
const { Entry, Item } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { isId, str, num } = require('../middleware/validate');
const { asyncHandler, badRequest, round2, round3 } = require('../utils/errors');
const { TZ, parseRange, dayRange, addDays, istDayString, startOfIstDay, endOfIstDay, startOfIstDayStr } = require('../utils/ist');
const { populateEntry } = require('../services/stock');
const { sortItems } = require('./items');

const router = express.Router();
router.use(requireAuth);

const CATEGORIES = Item.CATEGORIES;
const dayExpr = (field = '$date') => ({ $dateToString: { format: '%Y-%m-%d', date: field, timezone: TZ } });

/** Sum of entry.total by bucket for a date range. */
async function sumTotals(from, to) {
  const rows = await Entry.aggregate([
    { $match: { voided: false, date: { $gte: from, $lt: to }, type: { $in: ['purchase', 'usage', 'dish', 'wastage'] } } },
    { $group: { _id: '$type', amount: { $sum: '$total' } } },
  ]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.amount]));
  return {
    bought: round2(by.purchase || 0),
    used: round2((by.usage || 0) + (by.dish || 0)),
    wasted: round2(by.wastage || 0),
  };
}

// GET /api/reports/dashboard?from=&to=
router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const range = parseRange(req.query, { days: 7 });
    const chartFromDay = addDays(range.toDay, -6);
    const chartFrom = startOfIstDayStr(chartFromDay);
    const now = new Date();

    const [items, today, rangeTotals, spendRows, recent] = await Promise.all([
      Item.find({ active: true }),
      sumTotals(startOfIstDay(now), endOfIstDay(now)),
      sumTotals(range.from, range.to),
      Entry.aggregate([
        { $match: { type: 'purchase', voided: false, date: { $gte: chartFrom, $lt: range.to } } },
        { $group: { _id: dayExpr(), amount: { $sum: '$total' } } },
      ]),
      populateEntry(Entry.find({ voided: false }).sort({ date: -1, createdAt: -1 }).limit(8)),
    ]);

    const spendMap = Object.fromEntries(spendRows.map((r) => [r._id, r.amount]));
    const stockValue = items.reduce((s, it) => s + Math.max(it.stock, 0) * (it.lastPrice || 0), 0);
    const lowStock = sortItems(items.filter((it) => it.stock < it.reorderLevel));

    res.json({
      stockValue: round2(stockValue),
      todaySpend: today.bought,
      rangeSpend: rangeTotals.bought,
      itemsCount: items.length,
      lowStock,
      spendByDay: dayRange(chartFromDay, range.toDay).map((date) => ({ date, amount: round2(spendMap[date] || 0) })),
      todayUsedCost: today.used,
      todayWasteCost: today.wasted,
      recent,
      from: range.from,
      to: range.to,
    });
  })
);

// GET /api/reports/stock?category=&from=&to=   (default range: today)
router.get(
  '/stock',
  asyncHandler(async (req, res) => {
    const range = parseRange(req.query, { days: 1 });
    const category = req.query.category ? str(req.query.category, 'category', { oneOf: CATEGORIES }) : undefined;

    const itemFilter = { active: true };
    if (category) itemFilter.category = category;
    const lineMatch = category ? { 'lines.category': category } : {};

    const [items, rows] = await Promise.all([
      Item.find(itemFilter),
      Entry.aggregate([
        { $match: { voided: false, date: { $gte: range.from, $lt: range.to }, type: { $in: ['purchase', 'usage', 'dish', 'wastage'] } } },
        { $unwind: '$lines' },
        { $match: lineMatch },
        {
          $group: {
            _id: '$lines.item',
            bought: { $sum: { $cond: [{ $eq: ['$type', 'purchase'] }, '$lines.qty', 0] } },
            used: { $sum: { $cond: [{ $in: ['$type', ['usage', 'dish']] }, '$lines.qty', 0] } },
            wasted: { $sum: { $cond: [{ $eq: ['$type', 'wastage'] }, '$lines.qty', 0] } },
          },
        },
      ]),
    ]);

    const byItem = new Map(rows.map((r) => [String(r._id), r]));
    // Include inactive items that still had movement in the range.
    const missing = rows.filter((r) => !items.some((it) => String(it._id) === String(r._id))).map((r) => r._id);
    if (missing.length) items.push(...(await Item.find({ _id: { $in: missing }, ...(category ? { category } : {}) })));

    res.json(
      sortItems(items).map((item) => {
        const r = byItem.get(String(item._id)) || {};
        return {
          item,
          bought: round3(r.bought || 0),
          used: round3(r.used || 0),
          wasted: round3(r.wasted || 0),
          left: round3(item.stock),
        };
      })
    );
  })
);

// GET /api/reports/daily-cost?from=&to=   (default range: last 7 days)
router.get(
  '/daily-cost',
  asyncHandler(async (req, res) => {
    const range = parseRange(req.query, { days: 7 });
    const days = dayRange(range.fromDay, range.toDay);
    if (days.length > 366) throw badRequest('Range too long (max 366 days)', 'from');

    const rows = await Entry.aggregate([
      { $match: { voided: false, date: { $gte: range.from, $lt: range.to }, type: { $in: ['purchase', 'usage', 'dish', 'wastage'] } } },
      { $unwind: '$lines' },
      {
        $group: {
          _id: {
            day: dayExpr(),
            category: '$lines.category',
            bucket: {
              $switch: {
                branches: [
                  { case: { $eq: ['$type', 'purchase'] }, then: 'bought' },
                  { case: { $eq: ['$type', 'wastage'] }, then: 'wasted' },
                ],
                default: 'used',
              },
            },
          },
          amount: { $sum: '$lines.amount' },
        },
      },
    ]);

    const empty = () => ({ bought: 0, used: 0, wasted: 0 });
    const map = new Map(
      days.map((date) => [date, { date, ...empty(), byCategory: Object.fromEntries(CATEGORIES.map((c) => [c, empty()])) }])
    );
    const totals = empty();
    for (const r of rows) {
      const d = map.get(r._id.day);
      if (!d) continue;
      const { bucket, category } = r._id;
      d[bucket] += r.amount;
      if (d.byCategory[category]) d.byCategory[category][bucket] += r.amount;
      totals[bucket] += r.amount;
    }
    const out = [...map.values()].map((d) => {
      for (const k of ['bought', 'used', 'wasted']) {
        d[k] = round2(d[k]);
        for (const c of CATEGORIES) d.byCategory[c][k] = round2(d.byCategory[c][k]);
      }
      return d;
    });
    for (const k of Object.keys(totals)) totals[k] = round2(totals[k]);
    res.json({ days: out, totals });
  })
);

// GET /api/reports/supplier-prices?item=&from=&to=&limit=
router.get(
  '/supplier-prices',
  asyncHandler(async (req, res) => {
    const match = { type: 'purchase', voided: false };
    if (req.query.item) {
      if (!isId(req.query.item)) throw badRequest('Invalid item', 'item');
      match['lines.item'] = req.query.item;
    }
    if (req.query.from || req.query.to) {
      const range = parseRange(req.query, { days: 30 });
      match.date = { $gte: range.from, $lt: range.to };
    }
    const limit = Math.floor(num(req.query.limit, 'limit', { min: 1, max: 1000 }) || 200);

    const entries = await Entry.find(match)
      .sort({ date: -1, createdAt: -1 })
      .limit(limit)
      .populate([
        { path: 'supplier', select: '_id name' },
        { path: 'lines.item', select: '_id name unit' },
      ]);

    const out = [];
    for (const e of entries) {
      for (const l of e.lines) {
        if (!l.item) continue;
        if (req.query.item && String(l.item._id) !== String(req.query.item)) continue;
        out.push({
          date: e.date,
          day: istDayString(e.date),
          item: { _id: l.item._id, name: l.item.name, unit: l.item.unit },
          supplier: e.supplier ? { _id: e.supplier._id, name: e.supplier.name } : null,
          unitPrice: l.unitPrice,
          qty: l.qty,
        });
      }
    }
    res.json(out.slice(0, limit));
  })
);

module.exports = router;
