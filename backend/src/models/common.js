'use strict';
const mongoose = require('mongoose');

const nameSchema = new mongoose.Schema(
  {
    en: { type: String, required: [true, 'English name is required'], trim: true, maxlength: 80 },
    ta: { type: String, trim: true, default: '', maxlength: 120 },
  },
  { _id: false }
);

/** Shared toJSON options: keep _id, drop __v and the duplicate `id` virtual. */
const jsonOpts = {
  virtuals: true,
  versionKey: false,
  transform(doc, ret) {
    delete ret.id;
    return ret;
  },
};

module.exports = { nameSchema, jsonOpts };
