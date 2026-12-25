'use strict';
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Item, Entry, Dish, Supplier } = require('../models');
const { runAtomic, state: dbState } = require('../config/db');
const env = require('../config/env');
const { isId, num, str } = require('../middleware/validate');
const { HttpError, badRequest, notFound, forbidden, round2, round3 } = require('../utils/errors');
const { queueLowStockTransitions } = require('./emailNotifications');

const SIGN = { purchase: 1, usage: -1, dish: -1, wastage: -1, adjustment: 1 };

const populateEntry = (q) => q.populate(Entry.POPULATE);

async function loadEntry(id, session) {
  return populateEntry(Entry.findById(id).session(session || null));
}

function buildWarnings(items) {
  return items
    .filter((it) => it.stock < 0)
    .map((it) => ({
      item: { _id: it._id, name: it.name, unit: it.unit, stock: it.stock },
      message: `${it.name.en} stock is now ${round3(it.stock)} ${it.unit} (below zero). Please check the count.`,
    }));
}

async function queueStockAlerts(beforeItems, afterItems, sourceKey) {
  try {
    await queueLowStockTransitions(beforeItems, afterItems, sourceKey);
  } catch (err) {
    console.warn(`[email] could not queue low-stock alert for ${sourceKey}: ${err.name || 'error'}`);
  }
}

function isDupKey(err) {
  return err && (err.code === 11000 || (err.errorResponse && err.errorResponse.code === 11000));
}

/**
 * Apply $inc stock changes. Returns updated items. In standalone mode (no transaction),
 * if something fails midway, already-applied increments are reversed (best effort).
 */
async function applyIncrements(changes, session) {
  const applied = [];
  const beforeById = new Map();
  try {
    for (const c of changes) {
      const update = { $inc: { stock: c.delta } };
      if (c.set) update.$set = c.set;
      const before = await Item.findByIdAndUpdate(c.item, update, { returnDocument: 'before', session });
      if (!before) throw notFound('Item not found');
      const key = String(before._id);
      if (!beforeById.has(key)) beforeById.set(key, before.toObject());
      applied.push(c);
    }
  } catch (err) {
    if (!session) {
      for (const c of applied) {
        await Item.updateOne({ _id: c.item }, { $inc: { stock: -c.delta } }).catch(() => {});
      }
    }
    throw err;
  }
  const ids = [...new Set(changes.map((c) => String(c.item)))];
  const items = await Item.find({ _id: { $in: ids } }).session(session || null);
  // Round float noise (e.g. 0.1 + 0.2) — cheap follow-up $set only where needed.
  for (const it of items) {
    const r = round3(it.stock);
    if (r !== it.stock) {
      await Item.updateOne({ _id: it._id, stock: it.stock }, { $set: { stock: r } }, { session });
      it.stock = r;
    }
  }
  return { items, beforeItems: [...beforeById.values()] };
}

/** Parse and validate the POST /api/entries body into a ready-to-save entry document. */
async function prepareEntry(user, body) {
  const type = str(body.type, 'type', { required: true, oneOf: Entry.TYPES });
  if (type === 'adjustment' && user.role !== 'manager') {
    throw forbidden('Only the manager can correct stock counts');
  }

  let date = new Date();
  if (body.date !== undefined && body.date !== null && body.date !== '') {
    const d = new Date(body.date);
    if (Number.isNaN(d.getTime())) throw badRequest('Invalid date', 'date');
    // Offline time from the device; never allow it to be in the future.
    date = d > date ? date : d;
  }

  const note = str(body.note, 'note', { max: 500 }) || '';

  let supplier = null;
  if (body.supplier) {
    if (type !== 'purchase') throw badRequest('Supplier is only for purchases', 'supplier');
    if (!isId(body.supplier)) throw badRequest('Invalid supplier', 'supplier');
    const s = await Supplier.findById(body.supplier).lean();
    if (!s) throw badRequest('Supplier not found', 'supplier');
    supplier = s._id;
  }

  let reason = null;
  if (body.reason) {
    if (type !== 'wastage') throw badRequest('Reason is only for wastage', 'reason');
    reason = str(body.reason, 'reason', { oneOf: Entry.REASONS });
  }

  let dish = null;
  let portions = null;
  let rawLines;

  if (type === 'dish') {
    if (!isId(body.dish)) throw badRequest('Please choose a dish', 'dish');
    portions = num(body.portions, 'portions', { required: true, positive: true, max: 10000 });
    const d = await Dish.findById(body.dish).lean();
    if (!d) throw badRequest('Dish not found', 'dish');
    if (!d.recipe || d.recipe.length === 0) throw badRequest('This dish has no recipe yet', 'dish');
    dish = d._id;
    if (body.lines !== undefined) {
      if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > 200) {
        throw badRequest('Invalid dish ingredients', 'lines');
      }
      const recipeItems = new Set(d.recipe.map((line) => String(line.item)));
      const seen = new Set();
      rawLines = body.lines.map((line, idx) => {
        if (!line || typeof line !== 'object' || !isId(line.item)) {
          throw badRequest('Please choose an item', `lines.${idx}.item`);
        }
        const itemId = String(line.item);
        if (!recipeItems.has(itemId) || seen.has(itemId)) {
          throw badRequest('Dish ingredients must match its recipe', `lines.${idx}.item`);
        }
        seen.add(itemId);
        return { item: line.item, qty: round3(num(line.qty, `lines.${idx}.qty`, { required: true, positive: true, max: 1e6 })), idx };
      });
    } else {
      const merged = new Map();
      for (const r of d.recipe) {
        const k = String(r.item);
        merged.set(k, (merged.get(k) || 0) + r.qty * portions);
      }
      rawLines = [...merged].map(([item, qty]) => ({ item, qty: round3(qty) }));
    }
  } else {
    if (body.dish) throw badRequest('Dish is only for dish entries', 'dish');
    if (!Array.isArray(body.lines) || body.lines.length === 0) throw badRequest('Add at least one item', 'lines');
    if (body.lines.length > 200) throw badRequest('Too many lines', 'lines');
    rawLines = body.lines.map((l, i) => {
      if (!l || typeof l !== 'object') throw badRequest('Invalid line', `lines.${i}`);
      if (!isId(l.item)) throw badRequest('Please choose an item', `lines.${i}.item`);
      const qty =
        type === 'adjustment'
          ? num(l.qty, `lines.${i}.qty`, { required: true })
          : num(l.qty, `lines.${i}.qty`, { required: true, positive: true, max: 1e6 });
      if (type === 'adjustment' && qty === 0) throw badRequest('Difference cannot be zero', `lines.${i}.qty`);
      const unitPrice = type === 'purchase' ? num(l.unitPrice, `lines.${i}.unitPrice`, { min: 0, max: 1e7 }) : undefined;
      return { item: l.item, qty: round3(qty), unitPrice, idx: i };
    });
  }

  const ids = [...new Set(rawLines.map((l) => String(l.item)))];
  const items = await Item.find({ _id: { $in: ids } }).lean();
  const byId = new Map(items.map((it) => [String(it._id), it]));

  const lines = rawLines.map((l, i) => {
    const it = byId.get(String(l.item));
    if (!it) throw badRequest('Item not found', type === 'dish' ? 'dish' : `lines.${l.idx ?? i}.item`);
    const unitPrice = round2(type === 'purchase' && l.unitPrice !== undefined ? l.unitPrice : it.lastPrice || 0);
    const line = {
      item: it._id,
      category: it.category,
      qty: l.qty,
      unitPrice,
      amount: round2(l.qty * unitPrice),
    };
    if (type === 'purchase') line.prevPrice = it.lastPrice || 0;
    return line;
  });

  const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  const paidTotal = type === 'purchase' ? num(body.paidTotal, 'paidTotal', { min: 0, max: 1e7 }) : undefined;
  let discount = 0;
  let total = subtotal;
  if (paidTotal !== undefined) {
    total = round2(paidTotal);
    discount = Math.max(0, round2(subtotal - total));
  } else {
    const rawDiscount = type === 'purchase' ? num(body.discount, 'discount', { min: 0, max: 1e7 }) || 0 : 0;
    discount = Math.min(subtotal, round2(rawDiscount));
    total = round2(subtotal - discount);
  }

  return { type, user: user._id, date, supplier, dish, portions, reason, note, lines, discount, total };
}

function changesFor(entryLines, type, direction = 1) {
  return entryLines.map((l) => {
    const c = { item: l.item, delta: round3(SIGN[type] * l.qty * direction) };
    if (type === 'purchase' && direction === 1) c.set = { lastPrice: l.unitPrice };
    return c;
  });
}

async function duplicateResponse(existing) {
  const entry = await loadEntry(existing._id);
  const items = await Item.find({ _id: { $in: existing.lines.map((l) => l.item) } });
  return { status: 200, body: { entry, items, warnings: [], duplicate: true } };
}

/** POST /api/entries */
async function createEntry(user, body) {
  const clientId = str(body.clientId, 'clientId', { max: 100 }) || crypto.randomUUID();

  const existing = await Entry.findOne({ clientId }).lean();
  if (existing) return duplicateResponse(existing);

  const doc = await prepareEntry(user, body);
  doc.clientId = clientId;

  let result;
  try {
    result = await runAtomic(async (session) => {
      const [entry] = await Entry.create([doc], { session });
      let updated;
      try {
        updated = await applyIncrements(changesFor(doc.lines, doc.type), session);
      } catch (err) {
        if (!session) await Entry.deleteOne({ _id: entry._id }).catch(() => {});
        throw err;
      }
      return { entryId: entry._id, ...updated };
    });
  } catch (err) {
    if (isDupKey(err)) {
      // Lost a race with a concurrent resend of the same clientId.
      const again = await Entry.findOne({ clientId }).lean();
      if (again) return duplicateResponse(again);
    }
    throw err;
  }

  const entry = await loadEntry(result.entryId);
  await queueStockAlerts(result.beforeItems, result.items, `entry:${result.entryId}`);
  return { status: 201, body: { entry, items: result.items, warnings: buildWarnings(result.items) } };
}

/** POST /api/entries/:id/undo */
async function undoEntry(user, entryId) {
  const entry = await Entry.findById(entryId).lean();
  if (!entry) throw notFound('Entry not found');
  if (entry.voided) throw new HttpError(409, 'already_voided', 'This entry was already undone');

  const isManager = user.role === 'manager';
  if (!isManager) {
    if (String(entry.user) !== String(user._id)) throw forbidden('You can only undo your own entries', 'not_owner');
    const ageMs = Date.now() - new Date(entry.createdAt).getTime();
    if (ageMs > env.UNDO_WINDOW_SECONDS * 1000) {
      throw new HttpError(410, 'undo_expired', `Undo is only possible within ${env.UNDO_WINDOW_SECONDS} seconds`);
    }
  }

  const items = await runAtomic(async (session) => {
    // Atomic claim: only one request can flip voided false → true.
    const claimed = await Entry.findOneAndUpdate(
      { _id: entry._id, voided: false },
      { $set: { voided: true, voidedAt: new Date(), voidedBy: user._id } },
      { returnDocument: 'after', session }
    );
    if (!claimed) throw new HttpError(409, 'already_voided', 'This entry was already undone');
    try {
      const updated = await applyIncrements(changesFor(entry.lines, entry.type, -1), session);
      // Restore the previous price for purchases if nobody has bought the item since.
      if (entry.type === 'purchase') {
        for (const l of entry.lines) {
          if (typeof l.prevPrice === 'number') {
            await Item.updateOne(
              { _id: l.item, lastPrice: l.unitPrice },
              { $set: { lastPrice: l.prevPrice } },
              { session }
            );
          }
        }
        updated.items = await Item.find({ _id: { $in: updated.items.map((i) => i._id) } }).session(session || null);
      }
      return updated;
    } catch (err) {
      if (!session) {
        await Entry.updateOne({ _id: entry._id }, { $set: { voided: false, voidedAt: null, voidedBy: null } }).catch(() => {});
      }
      throw err;
    }
  });

  await queueStockAlerts(items.beforeItems, items.items, `undo:${entry._id}`);
  return { entry: await loadEntry(entry._id), items: items.items, warnings: buildWarnings(items.items) };
}

/** POST /api/items/:id/count { count, note } — physical count correction. */
async function countItem(user, itemId, body) {
  const count = round3(num(body.count, 'count', { required: true, min: -1e6, max: 1e7 }));
  const note = str(body.note, 'note', { max: 500 }) || '';
  const clientId = str(body.clientId, 'clientId', { max: 100 }) || crypto.randomUUID();

  const existing = await Entry.findOne({ clientId }).lean();
  if (existing) {
    const item = await Item.findById(itemId);
    return { item, entry: await loadEntry(existing._id), duplicate: true };
  }

  const out = await runAtomic(async (session) => {
    // $set returns the old doc atomically, so diff = count - old is exact even under concurrency.
    const before = await Item.findOneAndUpdate(
      { _id: itemId },
      { $set: { stock: count } },
      { returnDocument: 'before', session }
    );
    if (!before) throw notFound('Item not found');
    const diff = round3(count - (before.stock || 0));
    const price = round2(before.lastPrice || 0);
    try {
      const [entry] = await Entry.create(
        [
          {
            type: 'adjustment',
            clientId,
            user: user._id,
            date: new Date(),
            note,
            lines: [{ item: before._id, category: before.category, qty: diff, unitPrice: price, amount: round2(diff * price) }],
            total: round2(diff * price),
          },
        ],
        { session }
      );
      return { entryId: entry._id, beforeItem: before.toObject() };
    } catch (err) {
      if (!session) await Item.updateOne({ _id: itemId, stock: count }, { $set: { stock: before.stock } }).catch(() => {});
      throw err;
    }
  });

  const item = await Item.findById(itemId);
  await queueStockAlerts([out.beforeItem], [item], `count:${out.entryId}`);
  return { item, entry: await loadEntry(out.entryId) };
}

module.exports = { createEntry, undoEntry, countItem, populateEntry, dbState, mongoose };
