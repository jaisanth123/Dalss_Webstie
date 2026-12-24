'use strict';
/**
 * Downloads food images for all seed items & dishes into backend/public/food-images/
 * and optionally updates existing MongoDB documents that still use emojis.
 *
 * Usage:
 *   node src/seed/fetchImages.js            # download seed images to backend/public/food-images/
 *   node src/seed/fetchImages.js --force    # re-download even if file already exists
 *   node src/seed/fetchImages.js --db       # also backfill existing MongoDB items & dishes
 */
const { items, dishes } = require('./data');
const { fetchAndSaveFoodImage, resolveFoodPhoto, slugify } = require('../services/foodImages');

// Tailored search queries for South Indian ingredients & dishes so Wikipedia/Commons returns accurate photos.
const SEARCH_HINTS = {
  chicken: 'Chicken meat raw',
  mutton: 'Goat meat mutton',
  fish: 'Indo-Pacific king mackerel',
  prawns: 'Prawn shrimp raw',
  eggs: 'Chicken egg',
  onion: 'Red onion',
  smallOnion: 'Shallot',
  tomato: 'Tomato',
  greenChilli: 'Green chili pepper',
  ginger: 'Ginger root',
  garlic: 'Garlic',
  curryLeaves: 'Curry tree',
  coriander: 'Coriander',
  potato: 'Potato',
  lemon: 'Lemon',
  ponniRice: 'White rice',
  basmati: 'Basmati',
  idliRice: 'Parboiled rice',
  toorDal: 'Pigeon pea',
  uradDal: 'Vigna mungo',
  oil: 'Sunflower oil',
  maida: 'Maida flour',
  chilliPowder: 'Chili powder',
  turmeric: 'Turmeric powder',
  pepper: 'Black pepper',
  garamMasala: 'Garam masala',
  salt: 'Salt',
  sugar: 'White sugar',
  tea: 'Black tea',
  coffee: 'Coffee powder',
  milk: 'Milk',
  curd: 'Dahi curd',
  ghee: 'Ghee',
  paneer: 'Paneer',
  butter: 'Butter',
  // Dishes
  'chicken-biryani': 'Chicken biryani',
  'mutton-chettinad': 'Mutton curry',
  'chicken-65': 'Chicken 65',
  'idli': 'Idli',
  'dosa': 'Dosa',
  'sambar': 'Sambar (dish)',
  'parotta': 'Parotta',
  'filter-coffee': 'Indian filter coffee',
  'masala-tea': 'Masala chai',
};

async function fetchSeedImages({ force = false } = {}) {
  const results = { ok: [], failed: [] };

  console.log(`[fetchImages] Downloading images for ${items.length} items and ${dishes.length} dishes...`);

  for (const it of items) {
    const slug = slugify(it.en);
    const searchQuery = SEARCH_HINTS[it.key] || it.en;
    const saved = await fetchAndSaveFoodImage(it.en, { slug, searchQuery, kind: 'item', force });
    if (saved) {
      results.ok.push({ type: 'item', key: it.key, name: it.en, photo: saved });
      console.log(`  ✓ [item] ${it.en} -> ${saved}`);
    } else {
      results.failed.push({ type: 'item', key: it.key, name: it.en });
      console.warn(`  ✗ [item] ${it.en} (no image found)`);
    }
  }

  for (const d of dishes) {
    const slug = slugify(d.en);
    const searchQuery = SEARCH_HINTS[slug] || d.en;
    const saved = await fetchAndSaveFoodImage(d.en, { slug, searchQuery, kind: 'dish', force });
    if (saved) {
      results.ok.push({ type: 'dish', name: d.en, photo: saved });
      console.log(`  ✓ [dish] ${d.en} -> ${saved}`);
    } else {
      results.failed.push({ type: 'dish', name: d.en });
      console.warn(`  ✗ [dish] ${d.en} (no image found)`);
    }
  }

  console.log(`[fetchImages] Done: ${results.ok.length} saved, ${results.failed.length} failed.`);
  return results;
}

async function backfillDatabase({ force = false } = {}) {
  const mongoose = require('mongoose');
  const env = require('../config/env');
  const { connectDB } = require('../config/db');
  const { Item, Dish } = require('../models');

  if (!env.MONGODB_URI) {
    console.warn('[fetchImages] MONGODB_URI is not set — skipping DB backfill.');
    return;
  }

  await connectDB(env.MONGODB_URI);

  const dbItems = await Item.find({});
  let updatedItems = 0;
  for (const doc of dbItems) {
    const nextPhoto = await resolveFoodPhoto({ nameEn: doc.name?.en, photo: doc.photo, kind: 'item', force });
    if (nextPhoto && nextPhoto !== doc.photo) {
      await Item.updateOne({ _id: doc._id }, { $set: { photo: nextPhoto } });
      updatedItems++;
      console.log(`  [db:item] ${doc.name?.en} -> ${nextPhoto}`);
    }
  }

  const dbDishes = await Dish.find({});
  let updatedDishes = 0;
  for (const doc of dbDishes) {
    const nextPhoto = await resolveFoodPhoto({ nameEn: doc.name?.en, photo: doc.photo, kind: 'dish', force });
    if (nextPhoto && nextPhoto !== doc.photo) {
      await Dish.updateOne({ _id: doc._id }, { $set: { photo: nextPhoto } });
      updatedDishes++;
      console.log(`  [db:dish] ${doc.name?.en} -> ${nextPhoto}`);
    }
  }

  console.log(`[fetchImages] DB backfill complete: ${updatedItems} items, ${updatedDishes} dishes updated.`);
  await mongoose.disconnect();
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  const withDb = process.argv.includes('--db');

  (async () => {
    await fetchSeedImages({ force });
    if (withDb) await backfillDatabase({ force });
  })().catch((err) => {
    console.error('[fetchImages] failed:', err);
    process.exit(1);
  });
}

module.exports = { fetchSeedImages, backfillDatabase, SEARCH_HINTS };
