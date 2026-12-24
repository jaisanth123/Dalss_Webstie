'use strict';
const mongoose = require('mongoose');
const { jsonOpts } = require('./common');

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Supplier name is required'], trim: true, maxlength: 100 },
    phone: { type: String, trim: true, default: '', maxlength: 30 },
    notes: { type: String, trim: true, default: '', maxlength: 500 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: jsonOpts }
);

module.exports = mongoose.model('Supplier', supplierSchema);
