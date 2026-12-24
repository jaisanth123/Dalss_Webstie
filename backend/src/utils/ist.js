'use strict';
// India has no DST, so IST is always UTC+05:30.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const TZ = 'Asia/Kolkata';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' of the IST calendar day containing `date`. */
function istDayString(date = new Date()) {
  return new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC Date for 00:00 IST of the given 'YYYY-MM-DD'. */
function startOfIstDayStr(dayStr) {
  return new Date(new Date(`${dayStr}T00:00:00.000Z`).getTime() - IST_OFFSET_MS);
}

function startOfIstDay(date = new Date()) {
  return startOfIstDayStr(istDayString(date));
}

/** Exclusive end (00:00 IST of the next day). */
function endOfIstDay(date = new Date()) {
  return new Date(startOfIstDay(date).getTime() + DAY_MS);
}

function addDays(dayStr, n) {
  return new Date(new Date(`${dayStr}T00:00:00.000Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

/** List of 'YYYY-MM-DD' from..to inclusive. */
function dayRange(fromStr, toStr) {
  const out = [];
  for (let d = fromStr; d <= toStr && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

function parseInput(value) {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value);
  if (DATE_ONLY.test(s)) return { dateOnly: true, day: s };
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return { invalid: true };
  return { dateOnly: false, date: d };
}

/**
 * Parse ?from=&to= query values. Date-only values are whole IST days (inclusive).
 * Returns { from: Date (inclusive), to: Date (exclusive), fromDay, toDay } or throws a 400.
 * defaults: { days: number of IST days ending today (default 1 = today) }
 */
function parseRange(query, { days = 1 } = {}) {
  const { badRequest } = require('./errors');
  const f = parseInput(query.from);
  const t = parseInput(query.to);
  if (f && f.invalid) throw badRequest('Invalid "from" date', 'from');
  if (t && t.invalid) throw badRequest('Invalid "to" date', 'to');

  let to;
  if (!t) to = endOfIstDay(new Date());
  else if (t.dateOnly) to = new Date(startOfIstDayStr(t.day).getTime() + DAY_MS);
  else to = t.date;

  let from;
  if (!f) {
    const lastDay = istDayString(new Date(to.getTime() - 1));
    from = startOfIstDayStr(addDays(lastDay, -(days - 1)));
  } else if (f.dateOnly) from = startOfIstDayStr(f.day);
  else from = f.date;

  if (from >= to) throw badRequest('"from" must be before "to"', 'from');
  return {
    from,
    to,
    fromDay: istDayString(from),
    toDay: istDayString(new Date(to.getTime() - 1)),
  };
}

module.exports = {
  TZ,
  DAY_MS,
  IST_OFFSET_MS,
  istDayString,
  startOfIstDay,
  startOfIstDayStr,
  endOfIstDay,
  addDays,
  dayRange,
  parseRange,
};
