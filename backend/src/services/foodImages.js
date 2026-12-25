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

function isDataImageUrl(str) {
  return typeof str === 'string' && /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(str.trim());
}

function saveDataUrlImage(dataUrl, slug) {
  ensureDir();
  const match = dataUrl.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) throw new Error('Invalid image data');
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_MIMES.get(mime) || '.jpg';
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length < 200 || buf.length > 5 * 1024 * 1024) {
    throw new Error(`Invalid uploaded image size (${buf.length} bytes)`);
  }
  const saveSlug = `${slug}-u${crypto.randomBytes(2).toString('hex')}`;
  const filename = `${saveSlug}${ext}`;
  for (const file of fs.readdirSync(FOOD_IMAGES_DIR)) {
    if (file === filename) continue;
    if (file.startsWith(`${slug}.`) || file.startsWith(`${slug}-v`) || file.startsWith(`${slug}-u`)) {
      try { fs.unlinkSync(path.join(FOOD_IMAGES_DIR, file)); } catch { /* ignore */ }
    }
  }
  fs.writeFileSync(path.join(FOOD_IMAGES_DIR, filename), buf);
  return `${PUBLIC_URL_PREFIX}/${filename}`;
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

const STOP = new Set(['food', 'dish', 'the', 'and', 'with', 'of', 'in', 'fresh', 'raw']);
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
function tokensOf(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}
/** A search hit is only accepted if its title really is about the food we asked for. */
function titleMatches(title, wanted) {
  if (!wanted.length) return true;
  const have = new Set(tokensOf(title));
  const hit = wanted.filter((w) => have.has(w)).length;
  return hit >= Math.max(1, Math.ceil(wanted.length / 2)) && hit > 0;
}

/** TheMealDB hosts clean, white-background photos for common ingredients. */
async function ingredientImage(name) {
  const words = String(name || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const variants = new Set([
    words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('%20'),
    words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('_'),
  ]);
  for (const v of variants) {
    const url = `https://www.themealdb.com/images/ingredients/${v}.png`;
    try {
      const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (res.ok && /image/i.test(res.headers.get('content-type') || '')) return url;
    } catch {
      // ignore
    }
  }
  return null;
}

const BAD_IMAGE_RE =
  /flag|logo|icon|map|diagram|coat_of_arms|molecule|molecular|structure|formula|skeletal|chemical|ball-and-stick|spacefill|lattice|unit_cell|isomer|halite|halitite|mineral|specimen|herbarium|illustration|drawing|sketch|botanical|flower|blossom|plantation|farm_field|piper_nigrum|shrub|vine/i;
const BAD_WIKI_TITLE_RE =
  /\b(sucrose|sodium chloride|halite|molecule|molecular|chemical|chemistry|formula|crystal structure|mineral|piper nigrum|botanical)\b/i;
const CULINARY_ALIASES = {
  sugar: 'White sugar',
  salt: 'Table salt',
  pepper: 'Black pepper',
  'black pepper': 'Black peppercorns',
  turmeric: 'Turmeric powder',
  chilli: 'Chili powder',
  cumin: 'Cumin seeds',
  mustard: 'Mustard seeds',
  coriander: 'Coriander seeds',
  fenugreek: 'Fenugreek seeds',
  fennel: 'Fennel seeds',
  cardamom: 'Cardamom pods',
  cloves: 'Cloves spice',
  cinnamon: 'Cinnamon sticks',
  oil: 'Cooking oil',
  water: 'Drinking water',
};

function isCleanImageUrl(src) {
  if (!src) return false;
  const cleanPath = src.split('?')[0];
  if (/\.svg(\.png)?$/i.test(cleanPath)) return false;
  if (BAD_IMAGE_RE.test(cleanPath)) return false;
  return true;
}

/** Search English Wikipedia articles for a food/ingredient and return matching thumbnail URLs. */
async function searchWikipediaImages(query, wanted = []) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: query,
    gsrlimit: '8',
    prop: 'pageimages',
    pithumbsize: '400',
    pilicense: 'any',
  });
  const data = await fetchJson(`https://en.wikipedia.org/w/api.php?${params.toString()}`);
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const urls = [];
  for (const p of pages) {
    if (BAD_WIKI_TITLE_RE.test(p.title || '')) continue;
    const src = p?.thumbnail?.source;
    if (titleMatches(p.title, wanted) && isCleanImageUrl(src)) {
      urls.push(src);
    }
  }
  return urls;
}

/** Search Wikimedia Commons files (namespace 6) for photos matching the query. */
async function searchWikimediaCommonsImages(query, wanted = []) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:bitmap -diagram -molecule -formula -structure -chemical -skeletal -halite -plant -flower -tree`,
    gsrlimit: '10',
    prop: 'imageinfo',
    iiprop: 'url|mime',
    iiurlwidth: '400',
  });
  const data = await fetchJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const urls = [];
  for (const p of pages) {
    const info = p?.imageinfo?.[0];
    if (!info) continue;
    if (!ALLOWED_MIMES.has((info.mime || '').toLowerCase())) continue;
    const fileTitle = String(p.title || '').replace(/^File:/i, '').replace(/\.\w+$/, '');
    if (BAD_IMAGE_RE.test(fileTitle)) continue;
    if (!titleMatches(fileTitle, wanted)) continue;
    const url = info.thumburl || info.url;
    if (isCleanImageUrl(url)) {
      urls.push(url);
    }
  }
  return urls;
}

/** Search TheMealDB as a fallback for cooked dishes. */
async function searchMealDbImages(query, wanted = []) {
  const data = await fetchJson(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`);
  return (data?.meals || [])
    .filter((m) => titleMatches(m.strMeal, wanted) && m.strMealThumb)
    .map((m) => m.strMealThumb);
}

/** Download an image URL and save it to FOOD_IMAGES_DIR under `slug.<ext>`. */
async function downloadAndSaveImage(imageUrl, slug, { cleanupPrefix } = {}) {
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
  const prefix = cleanupPrefix || slug;
  for (const file of fs.readdirSync(FOOD_IMAGES_DIR)) {
    if (file === filename) continue;
    if (file.startsWith(`${prefix}.`) || file.startsWith(`${prefix}-v`)) {
      try { fs.unlinkSync(path.join(FOOD_IMAGES_DIR, file)); } catch { /* ignore */ }
    }
  }
  const fullPath = path.join(FOOD_IMAGES_DIR, filename);
  fs.writeFileSync(fullPath, buf);
  return `${PUBLIC_URL_PREFIX}/${filename}`;
}

/**
 * Find an online food image for `name` and save it locally under `backend/public/food-images/`.
 * If a local image for the slug already exists (and `force` is false), returns it immediately
 * without making any network calls. Pass `variant > 0` to cycle through alternative candidates.
 */
async function fetchAndSaveFoodImage(name, { slug: customSlug, searchQuery, kind = 'item', force = false, variant = 0 } = {}) {
  const cleanName = String(name || '').trim();
  const slug = customSlug ? slugify(customSlug) : slugify(cleanName);

  if (!force && !variant) {
    const existing = findExistingLocalImage(slug);
    if (existing) return existing;
  }

  // Build prioritized search queries
  const rawBase = (searchQuery || cleanName).replace(/\([^)]*\)/g, '').trim();
  const baseQuery = (kind === 'item' && CULINARY_ALIASES[rawBase.toLowerCase()]) || rawBase;
  const queries = [];
  if (searchQuery) queries.push(searchQuery);
  if (baseQuery) {
    queries.push(kind === 'dish' ? `${baseQuery} dish` : `${baseQuery} food`);
    queries.push(baseQuery);
  }
  if (rawBase && rawBase !== baseQuery) {
    queries.push(`${rawBase} food`, rawBase);
  }

  const wanted = tokensOf(rawBase || baseQuery);
  const candidates = [];
  const addCandidate = (u) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };

  // 0. Ingredients: TheMealDB's ingredient photos are exact, clean store-style matches
  if (kind === 'item' && rawBase) {
    addCandidate(await ingredientImage(rawBase));
    if (baseQuery !== rawBase) addCandidate(await ingredientImage(baseQuery));
  }

  // 1. Collect Wikipedia & MealDB & Wikimedia Commons candidates
  if (variant > 0 || candidates.length === 0) {
    for (const q of queries) {
      try {
        for (const u of await searchWikipediaImages(q, wanted)) addCandidate(u);
      } catch {
        // continue
      }
      if (!variant && candidates.length > 0) break;
    }

    if (kind === 'dish' && baseQuery && (variant > 0 || candidates.length === 0)) {
      try {
        for (const u of await searchMealDbImages(baseQuery, wanted)) addCandidate(u);
      } catch {
        // ignore
      }
    }

    if (variant > 0 || candidates.length === 0) {
      for (const q of queries) {
        try {
          for (const u of await searchWikimediaCommonsImages(q, wanted)) addCandidate(u);
        } catch {
          // continue
        }
        if (!variant && candidates.length > 0) break;
      }
    }
  }

  if (!candidates.length) return null;

  const startIdx = variant > 0 ? variant % candidates.length : 0;
  const ordered = [...candidates.slice(startIdx), ...candidates.slice(0, startIdx)];
  const saveSlug = variant > 0 || force ? `${slug}-v${crypto.randomBytes(2).toString('hex')}` : slug;

  for (const imageUrl of ordered) {
    try {
      return await downloadAndSaveImage(imageUrl, saveSlug, { cleanupPrefix: slug });
    } catch (err) {
      console.warn(`[foodImages] download failed for "${cleanName}": ${err.message}`);
    }
  }
  return null;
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

  if (isDataImageUrl(trimmed)) {
    try {
      return saveDataUrlImage(trimmed, slugify(nameEn));
    } catch (err) {
      console.warn(`[foodImages] could not save uploaded image for "${nameEn}": ${err.message}`);
      return '';
    }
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

  const items = await Item.find({}).select('_id name photo');
  for (const doc of items) {
    if (isLocalFoodImage(doc.photo)) continue;
    const nextPhoto = await resolveFoodPhoto({ nameEn: doc.name?.en, photo: doc.photo, kind: 'item' });
    if (nextPhoto && nextPhoto !== doc.photo) {
      await Item.updateOne({ _id: doc._id }, { $set: { photo: nextPhoto } });
      updated++;
    }
  }

  const dishes = await Dish.find({}).select('_id name photo');
  for (const doc of dishes) {
    if (isLocalFoodImage(doc.photo)) continue;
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
