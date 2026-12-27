'use strict';
const mongoose = require('mongoose');
const { nameSchema, jsonOpts } = require('./common');

const UNITS = ['persons', 'kg', 'g', 'pcs', 'ml', 'L'];

const recipeLineSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: [true, 'Recipe item is required'] },
    qty: { type: Number, required: true, min: [0, 'Recipe qty must be positive'] },
  },
  { _id: false }
);

const dishSchema = new mongoose.Schema(
  {
    name: { type: nameSchema, required: true },
    unit: { type: String, enum: UNITS, default: 'persons' },
    photo: { type: String, default: '', maxlength: 2000 },
    recipe: { type: [recipeLineSchema], default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: jsonOpts }
);

dishSchema.statics.UNITS = UNITS;

module.exports = mongoose.model('Dish', dishSchema);
