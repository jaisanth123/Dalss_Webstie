'use strict';
const crypto = require('crypto');
const { User, Item, Supplier, Dish, Entry } = require('../models');
const { users, items, suppliers, dishes, dailyUsage } = require('./data');
const { round2, round3 } = require('../utils/errors');

// Deterministic PRNG so demo data looks consistent and realistic every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function istDateAt(daysAgo, hour, minute = 0) {
  // Build a timestamp for IST (UTC+05:30) `daysAgo` before today.
  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate() - daysAgo;
  const utcMs = Date.UTC(y, m, d, hour, minute, 0) - 5.5 * 3600 * 1000;
  return new Date(utcMs);
}

async function seedDatabase({ force = false, silent = false } = {}) {
  const log = (...a) => {
    if (!silent) console.log('[seed]', ...a);
  };

  const existingUsers = await User.countDocuments();
  if (existingUsers > 0 && !force) {
    log('Database already has data — skipping (pass --force to wipe & reseed).');
    return { skipped: true };
  }

  if (force) {
    await Promise.all([
      Entry.deleteMany({}),
      Dish.deleteMany({}),
      Supplier.deleteMany({}),
      Item.deleteMany({}),
      User.deleteMany({}),
    ]);
    log('Cleared existing collections.');
  }

  const rand = mulberry32(20261218);
  const between = (min, max) => min + rand() * (max - min);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  // 1. Users
  const userDocs = [];
  for (const u of users) {
    const doc = new User({ name: u.name, role: u.role, color: u.color, lang: u.lang, active: true });
    await doc.setPin(u.pin);
    await doc.save();
    userDocs.push(doc);
  }
  const byRole = (role) => userDocs.filter((u) => u.role === role);
  const storekeeper = byRole('storekeeper')[0] || userDocs[0];
  const cooks = byRole('cook').length ? byRole('cook') : [userDocs[0]];

  // 2. Suppliers
  const supplierByCat = new Map();
  const supplierDocs = [];
  for (const s of suppliers) {
    const doc = await Supplier.create({ name: s.name, phone: s.phone, notes: s.notes, active: true });
    supplierDocs.push(doc);
    for (const c of s.categories) supplierByCat.set(c, doc);
  }

  // 3. Items (start with comfortable opening stock)
  const itemByKey = new Map();
  const stockMap = new Map();
  for (const it of items) {
    const opening = round3(Math.max(it.reorderLevel * 2.4, it.unit === 'pcs' ? 90 : 6));
    const doc = await Item.create({
      name: { en: it.en, ta: it.ta },
      category: it.category,
      unit: it.unit,
      stock: opening,
      reorderLevel: it.reorderLevel,
      lastPrice: it.lastPrice,
      packUnit: it.packUnit || '',
      packSize: it.packSize || 0,
      photo: it.photo,
      active: true,
    });
    itemByKey.set(it.key, doc);
    stockMap.set(it.key, opening);
  }

  // 4. Dishes
  const dishDocs = [];
  for (const d of dishes) {
    const recipe = Object.entries(d.recipe)
      .filter(([k]) => itemByKey.has(k))
      .map(([k, qty]) => ({ item: itemByKey.get(k)._id, qty }));
    const doc = await Dish.create({ name: { en: d.en, ta: d.ta }, photo: d.photo, recipe, active: true });
    dishDocs.push({ doc, meta: d });
  }

  // 5. Generate 10 days of realistic kitchen entries (9 days ago through today)
  const entriesToInsert = [];
  const priceMap = new Map(items.map((it) => [it.key, it.lastPrice]));

  for (let daysAgo = 9; daysAgo >= 0; daysAgo--) {
    const isToday = daysAgo === 0;

    // Morning purchases: vegetables & meat daily; groceries/dairy every 2-3 days
    const purchaseCats = ['meat', 'vegetables'];
    if (daysAgo % 2 === 0) purchaseCats.push('dairy');
    if (daysAgo % 3 === 0) purchaseCats.push('groceries');

    for (const cat of purchaseCats) {
      const catItems = items.filter((it) => it.category === cat);
      const chosen = catItems.filter(() => rand() < (cat === 'groceries' ? 0.55 : 0.72));
      if (!chosen.length) chosen.push(catItems[0]);

      const lines = chosen.map((it) => {
        const basePrice = it.lastPrice;
        // Slight price movement across days (±8%)
        const unitPrice = round2(basePrice * (0.94 + rand() * 0.14));
        priceMap.set(it.key, unitPrice);
        const qty = round3(
          it.unit === 'pcs'
            ? Math.round(between(25, 80))
            : Math.max(0.5, Math.round(between(it.reorderLevel * 0.6, it.reorderLevel * 1.4) * 2) / 2)
        );
        stockMap.set(it.key, round3((stockMap.get(it.key) || 0) + qty));
        const doc = itemByKey.get(it.key);
        return {
          item: doc._id,
          category: doc.category,
          qty,
          unitPrice,
          amount: round2(qty * unitPrice),
        };
      });

      entriesToInsert.push({
        type: 'purchase',
        clientId: `seed-pur-${daysAgo}-${cat}-${crypto.randomUUID().slice(0, 8)}`,
        user: storekeeper._id,
        date: istDateAt(daysAgo, 7, Math.floor(between(10, 55))),
        supplier: (supplierByCat.get(cat) || supplierDocs[0])._id,
        lines,
        total: round2(lines.reduce((s, l) => s + l.amount, 0)),
      });
    }

    // Dishes cooked during the day
    const dishSubset = isToday ? dishDocs.slice(0, 6) : dishDocs;
    for (const { doc, meta } of dishSubset) {
      const portions = Math.round(between(meta.min, meta.max) * (isToday ? 0.65 : 1));
      const lines = Object.entries(meta.recipe)
        .filter(([k]) => itemByKey.has(k))
        .map(([k, perPortion]) => {
          const qty = round3(perPortion * portions);
          stockMap.set(k, round3((stockMap.get(k) || 0) - qty));
          const itDoc = itemByKey.get(k);
          const unitPrice = priceMap.get(k) || itDoc.lastPrice;
          return {
            item: itDoc._id,
            category: itDoc.category,
            qty,
            unitPrice,
            amount: round2(qty * unitPrice),
          };
        });
      entriesToInsert.push({
        type: 'dish',
        clientId: `seed-dish-${daysAgo}-${doc._id.toString().slice(-6)}`,
        user: pick(cooks)._id,
        date: istDateAt(daysAgo, Math.floor(between(8, 18)), Math.floor(between(0, 59))),
        dish: doc._id,
        portions,
        lines,
        total: round2(lines.reduce((s, l) => s + l.amount, 0)),
      });
    }

    // Direct kitchen usage
    const usageLines = [];
    for (const [key, [min, max]] of Object.entries(dailyUsage)) {
      if (!itemByKey.has(key) || rand() > 0.78) continue;
      const itDoc = itemByKey.get(key);
      const raw = between(min, max) * (isToday ? 0.6 : 1);
      const qty = itDoc.unit === 'pcs' ? Math.max(1, Math.round(raw)) : round3(Math.max(0.25, Math.round(raw * 4) / 4));
      stockMap.set(key, round3((stockMap.get(key) || 0) - qty));
      const unitPrice = priceMap.get(key) || itDoc.lastPrice;
      usageLines.push({
        item: itDoc._id,
        category: itDoc.category,
        qty,
        unitPrice,
        amount: round2(qty * unitPrice),
      });
    }
    if (usageLines.length) {
      entriesToInsert.push({
        type: 'usage',
        clientId: `seed-use-${daysAgo}`,
        user: pick(cooks)._id,
        date: istDateAt(daysAgo, 14, 15),
        lines: usageLines,
        total: round2(usageLines.reduce((s, l) => s + l.amount, 0)),
      });
    }

    // Occasional wastage (about every other day + today)
    if (daysAgo % 2 === 0) {
      const wasteKey = pick(['tomato', 'milk', 'coriander', 'curd', 'onion', 'chicken']);
      const itDoc = itemByKey.get(wasteKey);
      const qty = itDoc.unit === 'pack' ? 1 : 0.5;
      stockMap.set(wasteKey, round3((stockMap.get(wasteKey) || 0) - qty));
      const unitPrice = priceMap.get(wasteKey) || itDoc.lastPrice;
      entriesToInsert.push({
        type: 'wastage',
        clientId: `seed-waste-${daysAgo}`,
        user: pick(cooks)._id,
        date: istDateAt(daysAgo, 17, 30),
        reason: pick(['spoiled', 'spilled', 'returned']),
        lines: [{ item: itDoc._id, category: itDoc.category, qty, unitPrice, amount: round2(qty * unitPrice) }],
        total: round2(qty * unitPrice),
      });
    }
  }

  await Entry.insertMany(entriesToInsert);

  // 6. Finalise item stocks — keep stocks positive and intentionally make 4 items low for demo alerts.
  const forceLow = {
    tomato: 3.5,
    chicken: 2.5,
    milk: 8,
    curryLeaves: 2,
  };
  for (const it of items) {
    const doc = itemByKey.get(it.key);
    let finalStock = Math.max(round3(it.reorderLevel * 1.3), round3(stockMap.get(it.key) || 0));
    if (forceLow[it.key] !== undefined) finalStock = forceLow[it.key];
    const finalPrice = priceMap.get(it.key) || it.lastPrice;
    await Item.updateOne({ _id: doc._id }, { $set: { stock: finalStock, lastPrice: finalPrice } });
  }

  log(`Seeded ${userDocs.length} users, ${items.length} items, ${supplierDocs.length} suppliers, ${dishDocs.length} dishes, ${entriesToInsert.length} entries.`);
  return { skipped: false, users: userDocs.length, items: items.length, dishes: dishDocs.length, entries: entriesToInsert.length };
}

if (require.main === module) {
  const mongoose = require('mongoose');
  const env = require('../config/env');
  const { connectDB } = require('../config/db');
  const force = process.argv.includes('--force');

  (async () => {
    if (!env.MONGODB_URI) {
      console.error('MONGODB_URI is not set. Create backend/.env from backend/.env.example first.');
      process.exit(1);
    }
    await connectDB(env.MONGODB_URI);
    await seedDatabase({ force });
    await mongoose.disconnect();
  })().catch((err) => {
    console.error('[seed] failed:', err);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
