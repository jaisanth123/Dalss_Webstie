'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FOOD_IMAGES_DIR = path.resolve(__dirname, '..', '..', 'public', 'food-images');
const PUBLIC_URL_PREFIX = '/food-images';
const USER_AGENT = 'DalssStockBook/1.0 (https://github.com/dalss-time-park; local-kitchen-app)';
const FETCH_TIMEOUT_MS = 12000;

const ALLOWED_MIMES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

function ensureDir() {
  fs.mkdirSync(FOOD_IMAGES_DIR, { recursive: true });
}

function slugify(text) {
  const base = String(text || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ') // drop parenthetical notes like "(2 pcs)" or "(cup)"
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `food-${crypto.randomBytes(4).toString('hex')}`;
}

function isLocalFoodImage(photo) {
  if (typeof photo !== 'string' || !photo.startsWith(`${PUBLIC_URL_PREFIX}/`)) return false;
  const filename = path.basename(photo);
  return fs.existsSync(path.join(FOOD_IMAGES_DIR, filename));
}

function isHttpUrl(str) {
  return typeof str === 'string' && /^https?:\/\//i.test(str.trim());
}

/** Check if an image for this slug is already saved on disk. */
function findExistingLocalImage(slug) {
  ensureDir();
  for (const ext of ['.jpg', '.png', '.webp', '.jpeg', '.gif']) {
    const file = path.join(FOOD_IMAGES_DIR, `${slug}${ext}`);
    if (fs.existsSync(file) && fs.statSync(file).size > 500) {
      return `${PUBLIC_URL_PREFIX}/${slug}${ext}`;
    }
  }
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** Search English Wikipedia articles for a food/ingredient and return its thumbnail URL. */
async function searchWikipediaImage(query) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: query,
    gsrlimit: '5',
    prop: 'pageimages',
    pithumbsize: '400',
    pilicense: 'any',
  });
  const data = await fetchJson(`https://en.wikipedia.org/w/api.php?${params.toString()}`);
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const p of pages) {
    const src = p?.thumbnail?.source;
    if (src && !/\.svg(\.png)?$/i.test(src) && !/flag|logo|icon|map|diagram/i.test(src)) {
      return src;
    }
  }
  return null;
}

/** Search Wikimedia Commons files (namespace 6) for a photo matching the query. */
async function searchWikimediaCommonsImage(query) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: '6',
    prop: 'imageinfo',
    iiprop: 'url|mime',
    iiurlwidth: '400',
  });
  const data = await fetchJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const p of pages) {
    const info = p?.imageinfo?.[0];
    if (!info) continue;
    if (!ALLOWED_MIMES.has((info.mime || '').toLowerCase())) continue;
    const url = info.thumburl || info.url;
    if (url && !/flag|logo|icon|map|diagram|coat_of_arms/i.test(url)) {
      return url;
    }
  }
  return null;
}

/** Search TheMealDB as a fallback for cooked dishes. */
async function searchMealDbImage(query) {
  const data = await fetchJson(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`);
  const thumb = data?.meals?.[0]?.strMealThumb;
  return thumb || null;
}

/** Download an image URL and save it to FOOD_IMAGES_DIR under `slug.<ext>`. */
async function downloadAndSaveImage(imageUrl, slug) {
  ensureDir();
  const res = await fetch(imageUrl, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Image download failed (${res.status}) for ${imageUrl}`);

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  let ext = ALLOWED_MIMES.get(contentType);
  if (!ext) {
    const urlPath = new URL(imageUrl).pathname.toLowerCase();
    if (urlPath.endsWith('.png')) ext = '.png';
    else if (urlPath.endsWith('.webp')) ext = '.webp';
    else if (urlPath.endsWith('.jpg') || urlPath.endsWith('.jpeg')) ext = '.jpg';
    else throw new Error(`Unsupported image content-type: ${contentType || 'unknown'}`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500 || buf.length > 8 * 1024 * 1024) {
    throw new Error(`Invalid image size (${buf.length} bytes)`);
  }

  const filename = `${slug}${ext}`;
  const fullPath = path.join(FOOD_IMAGES_DIR, filename);
  fs.writeFileSync(fullPath, buf);
  return `${PUBLIC_URL_PREFIX}/${filename}`;
}

/**
 * Find an online food image for `name` and save it locally under `backend/public/food-images/`.
 * If a local image for the slug already exists (and `force` is false), returns it immediately
 * without making any network calls.
 */
async function fetchAndSaveFoodImage(name, { slug: customSlug, searchQuery, kind = 'item', force = false } = {}) {
  const cleanName = String(name || '').trim();
  const slug = customSlug ? slugify(customSlug) : slugify(cleanName);

  if (!force) {
    const existing = findExistingLocalImage(slug);
    if (existing) return existing;
  }

  // Build prioritized search queries
  const baseQuery = (searchQuery || cleanName).replace(/\([^)]*\)/g, '').trim();
  const queries = [];
  if (searchQuery) queries.push(searchQuery);
  if (baseQuery) {
    queries.push(kind === 'dish' ? `${baseQuery} dish` : `${baseQuery} food`);
    queries.push(baseQuery);
  }

  let imageUrl = null;

  // 1. Try Wikipedia article thumbnails first (cleanest food photos)
  for (const q of queries) {
    try {
      imageUrl = await searchWikipediaImage(q);
      if (imageUrl) break;
    } catch {
      // continue to next query/source
    }
  }

  // 2. Try TheMealDB for dishes
  if (!imageUrl && kind === 'dish' && baseQuery) {
    try {
      imageUrl = await searchMealDbImage(baseQuery);
    } catch {
      // ignore
    }
  }

  // 3. Try Wikimedia Commons file search
  if (!imageUrl) {
    for (const q of queries) {
      try {
        imageUrl = await searchWikimediaCommonsImage(q);
        if (imageUrl) break;
      } catch {
        // continue
      }
    }
  }

  if (!imageUrl) return null;

  try {
    return await downloadAndSaveImage(imageUrl, slug);
  } catch (err) {
    console.warn(`[foodImages] download failed for "${cleanName}": ${err.message}`);
    return null;
  }
}

/**
 * Resolve the `photo` field for a created/updated item or dish:
 * - If `photo` is already a valid local `/food-images/...` file -> keep it.
 * - If `photo` is an external `http(s)://...` URL -> download & save locally once.
 * - Otherwise (empty or emoji) -> search online by `nameEn`, download & save locally once.
 * Falls back gracefully to the original `photo` if offline or no image found.
 */
async function resolveFoodPhoto({ nameEn, photo, kind = 'item', force = false }) {
  const trimmed = typeof photo === 'string' ? photo.trim() : '';

  if (!force && isLocalFoodImage(trimmed)) {
    return trimmed;
  }

  if (isHttpUrl(trimmed)) {
    const slug = `${slugify(nameEn)}-${crypto.createHash('md5').update(trimmed).digest('hex').slice(0, 6)}`;
    const existing = findExistingLocalImage(slug);
    if (existing) return existing;
    try {
      return await downloadAndSaveImage(trimmed, slug);
    } catch (err) {
      console.warn(`[foodImages] could not cache external URL for "${nameEn}": ${err.message}`);
      return trimmed;
    }
  }

  if (!nameEn) return trimmed;

  const saved = await fetchAndSaveFoodImage(nameEn, { kind, force });
  return saved || trimmed;
}

/**
 * Background migration: for any existing Item or Dish in MongoDB that still has
 * an emoji or empty photo instead of a local `/food-images/...` file, resolve
 * and save the image locally (reusing already-downloaded files first).
 */
async function migrateEmojiPhotosInDb() {
  const { Item, Dish } = require('../models');
  let updated = 0;

  const items = await Item.find({ photo: { $not: /^\/food-images\// } }).select('_id name photo');
  for (const doc of items) {
    const nextPhoto = await resolveFoodPhoto({ nameEn: doc.name?.en, photo: doc.photo, kind: 'item' });
    if (nextPhoto && nextPhoto !== doc.photo) {
      await Item.updateOne({ _id: doc._id }, { $set: { photo: nextPhoto } });
      updated++;
    }
  }

  const dishes = await Dish.find({ photo: { $not: /^\/food-images\// } }).select('_id name photo');
  for (const doc of dishes) {
    const nextPhoto = await resolveFoodPhoto({ nameEn: doc.name?.en, photo: doc.photo, kind: 'dish' });
    if (nextPhoto && nextPhoto !== doc.photo) {
      await Dish.updateOne({ _id: doc._id }, { $set: { photo: nextPhoto } });
      updated++;
    }
  }

  if (updated > 0) {
    console.log(`[foodImages] Updated ${updated} existing food records with locally saved images.`);
  }
}

module.exports = {
  FOOD_IMAGES_DIR,
  PUBLIC_URL_PREFIX,
  slugify,
  isLocalFoodImage,
  findExistingLocalImage,
  downloadAndSaveImage,
  fetchAndSaveFoodImage,
  resolveFoodPhoto,
  migrateEmojiPhotosInDb,
};
