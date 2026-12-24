'use strict';

class HttpError extends Error {
  constructor(status, error, message, field) {
    super(message || error);
    this.status = status;
    this.error = error;
    if (field) this.field = field;
  }
}

const badRequest = (message, field, code = 'validation_error') => new HttpError(400, code, message, field);
const notFound = (message = 'Not found', code = 'not_found') => new HttpError(404, code, message);
const forbidden = (message = 'You are not allowed to do this', code = 'forbidden') => new HttpError(403, code, message);
const unauthorized = (message = 'Please log in', code = 'unauthorized') => new HttpError(401, code, message);

/** Wrap async route handlers so rejections reach the error handler (works on Express 4 and 5). */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
/** Quantities: keep 3 decimals (grams in kg, ml in L) to avoid float noise. */
const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;

module.exports = { HttpError, badRequest, notFound, forbidden, unauthorized, asyncHandler, round2, round3 };
