'use strict';
// Auto-translate between English and Tamil (no API key; free public endpoints).
const TAMIL_RE = /[\u0B80-\u0BFF]/;
const TIMEOUT_MS = 8000;

const hasTamil = (s) => TAMIL_RE.test(String(s || ''));

async function viaGoogle(text, from, to) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (data?.[0] || []).map((p) => p?.[0] || '').join('').trim();
}

async function viaMyMemory(text, from, to) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return String(data?.responseData?.translatedText || '').trim();
}

async function translate(text, from, to) {
  for (const fn of [viaGoogle, viaMyMemory]) {
    try {
      const out = await fn(text, from, to);
      if (out && out.toLowerCase() !== text.toLowerCase()) return out;
    } catch {
      // try next provider
    }
  }
  return '';
}

/**
 * Given { en, ta } where one may be blank (or the wrong script), return both filled.
 * Falls back to copying the given value if translation is unavailable.
 */
async function fillNames({ en, ta }) {
  let e = String(en || '').trim();
  let t = String(ta || '').trim();
  // User typed Tamil into the English box (or vice-versa): sort it out.
  if (e && hasTamil(e) && !t) { t = e; e = ''; }
  if (t && !hasTamil(t) && !e) { e = t; t = ''; }
  if (e && !t) t = (await translate(e, 'en', 'ta')) || e;
  else if (t && !e) e = (await translate(t, 'ta', 'en')) || t;
  return { en: e, ta: t };
}

module.exports = { fillNames, translate, hasTamil };

/** Express middleware: auto-fill whichever of body.name.en / body.name.ta is missing. */
async function fillBodyName(req, _res, next) {
  try {
    const n = req.body && req.body.name;
    if (n && typeof n === 'object' && (String(n.en || '').trim() || String(n.ta || '').trim())) {
      req.body.name = await fillNames(n);
    }
    next();
  } catch (err) {
    next(err);
  }
}
module.exports.fillBodyName = fillBodyName;
