'use strict';
const express = require('express');
const { Dish, Item } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { requireBody, validateId, isId, num, str, bool } = require('../middleware/validate');
const { asyncHandler, badRequest, notFound } = require('../utils/errors');
const { readName } = require('./items');
const { resolveFoodPhoto } = require('../services/foodImages');
const { fillBodyName } = require('../services/translate');

const router = express.Router();
router.use(requireAuth);

const POP = { path: 'recipe.item', select: '_id name unit photo' };

async function readBody(body, creating) {
  const data = {};
  const name = readName(body.name, creating);
  if (name) data.name = name;
  if (body.unit !== undefined) {
    const rawUnit = body.unit === 'l' ? 'L' : body.unit;
    data.unit = str(rawUnit, 'unit', { oneOf: Dish.UNITS }) || 'persons';
  }
  if (body.photo !== undefined) {
    const isDataImg = typeof body.photo === 'string' && body.photo.trim().startsWith('data:image/');
    data.photo = str(body.photo, 'photo', { max: isDataImg ? 4_000_000 : 2000 }) || '';
  }
  const active = bool(body.active);
  if (active !== undefined) data.active = active;
  if (body.recipe !== undefined) {
    if (!Array.isArray(body.recipe)) throw badRequest('Recipe must be a list', 'recipe');
    const recipe = body.recipe.map((r, i) => {
      const itemId = r && typeof r.item === 'object' && r.item ? r.item._id : r && r.item;
      if (!isId(itemId)) throw badRequest('Please choose an item', `recipe.${i}.item`);
      const qty = num(r.qty, `recipe.${i}.qty`, { required: true, positive: true, max: 1e5 });
      return { item: itemId, qty };
    });
    const ids = [...new Set(recipe.map((r) => String(r.item)))];
    const found = await Item.countDocuments({ _id: { $in: ids } });
    if (found !== ids.length) throw badRequest('One of the recipe items does not exist', 'recipe');
    data.recipe = recipe;
  }
  return data;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = bool(req.query.includeInactive) ? {} : { active: true };
    const dishes = await Dish.find(filter).populate(POP);
    dishes.sort((a, b) => a.name.en.localeCompare(b.name.en));
    res.json(dishes);
  })
);

router.post(
  '/',
  requireBody,
  fillBodyName,
  asyncHandler(async (req, res) => {
    const data = await readBody(req.body, true);
    data.photo = await resolveFoodPhoto({
      nameEn: data.name?.en,
      photo: data.photo,
      kind: 'dish',
    });
    const dish = await Dish.create(data);
    res.status(201).json(await dish.populate(POP));
  })
);

router.put(
  '/:id',
  validateId(),
  requireBody,
  fillBodyName,
  asyncHandler(async (req, res) => {
    const data = await readBody(req.body, false);
    const refreshPhoto = bool(req.body.refreshPhoto) === true;
    if (data.photo !== undefined || refreshPhoto) {
      let nameEn = data.name?.en;
      if (!nameEn) {
        const existing = await Dish.findById(req.params.id).select('name');
        if (!existing) throw notFound('Dish not found');
        nameEn = existing.name?.en;
      }
      data.photo = await resolveFoodPhoto({
        nameEn,
        photo: refreshPhoto ? '' : data.photo,
        kind: 'dish',
        force: refreshPhoto,
      });
    }
    const dish = await Dish.findByIdAndUpdate(req.params.id, { $set: data }, {
      returnDocument: 'after',
      runValidators: true,
    }).populate(POP);
    if (!dish) throw notFound('Dish not found');
    res.json(dish);
  })
);

router.delete(
  '/:id',
  validateId(),
  asyncHandler(async (req, res) => {
    const dish = await Dish.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { returnDocument: 'after' }).populate(POP);
    if (!dish) throw notFound('Dish not found');
    res.json(dish);
  })
);

module.exports = router;
