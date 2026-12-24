'use strict';
/* Demo master data for Dalss Time Park Restaurant and Cafe (Chettinad / South-Indian kitchen). */

const users = [
  { name: 'Dalss Owner', role: 'manager', pin: '1234', color: '#7c3aed', lang: 'en' },
  { name: 'Murugan', role: 'storekeeper', pin: '2222', color: '#0891b2', lang: 'ta' },
  { name: 'Lakshmi', role: 'cook', pin: '3333', color: '#db2777', lang: 'ta' },
  { name: 'Ravi', role: 'cook', pin: '4444', color: '#ea580c', lang: 'ta' },
];

// key is only used inside the seed to wire recipes/history.
const items = [
  // ---- meat ----
  { key: 'chicken', en: 'Chicken', ta: 'கோழிக்கறி', category: 'meat', unit: 'kg', reorderLevel: 5, lastPrice: 220, photo: '/food-images/chicken.jpg' },
  { key: 'mutton', en: 'Mutton', ta: 'ஆட்டுக்கறி', category: 'meat', unit: 'kg', reorderLevel: 3, lastPrice: 780, photo: '/food-images/mutton.jpg' },
  { key: 'fish', en: 'Seer Fish (Vanjaram)', ta: 'வஞ்சிரம் மீன்', category: 'meat', unit: 'kg', reorderLevel: 2, lastPrice: 850, photo: '/food-images/seer-fish.gif' },
  { key: 'prawns', en: 'Prawns', ta: 'இறால்', category: 'meat', unit: 'kg', reorderLevel: 1, lastPrice: 480, photo: '/food-images/prawns.jpg' },
  { key: 'eggs', en: 'Eggs', ta: 'முட்டை', category: 'meat', unit: 'pcs', reorderLevel: 60, lastPrice: 6, packUnit: 'rack', packSize: 30, photo: '/food-images/eggs.jpg' },

  // ---- vegetables ----
  { key: 'onion', en: 'Onion', ta: 'வெங்காயம்', category: 'vegetables', unit: 'kg', reorderLevel: 10, lastPrice: 35, photo: '/food-images/onion.jpg' },
  { key: 'smallOnion', en: 'Small Onion (Shallots)', ta: 'சின்ன வெங்காயம்', category: 'vegetables', unit: 'kg', reorderLevel: 4, lastPrice: 70, photo: '/food-images/small-onion.jpg' },
  { key: 'tomato', en: 'Tomato', ta: 'தக்காளி', category: 'vegetables', unit: 'kg', reorderLevel: 8, lastPrice: 30, photo: '/food-images/tomato.jpg' },
  { key: 'greenChilli', en: 'Green Chilli', ta: 'பச்சை மிளகாய்', category: 'vegetables', unit: 'kg', reorderLevel: 1, lastPrice: 60, photo: '/food-images/green-chilli.jpg' },
  { key: 'ginger', en: 'Ginger', ta: 'இஞ்சி', category: 'vegetables', unit: 'kg', reorderLevel: 1, lastPrice: 120, photo: '/food-images/ginger.jpg' },
  { key: 'garlic', en: 'Garlic', ta: 'பூண்டு', category: 'vegetables', unit: 'kg', reorderLevel: 1, lastPrice: 180, photo: '/food-images/garlic.jpg' },
  { key: 'curryLeaves', en: 'Curry Leaves', ta: 'கறிவேப்பிலை', category: 'vegetables', unit: 'pack', reorderLevel: 5, lastPrice: 10, photo: '/food-images/curry-leaves.jpg' },
  { key: 'coriander', en: 'Coriander Leaves', ta: 'கொத்தமல்லி இலை', category: 'vegetables', unit: 'pack', reorderLevel: 5, lastPrice: 10, photo: '/food-images/coriander-leaves.jpg' },
  { key: 'potato', en: 'Potato', ta: 'உருளைக்கிழங்கு', category: 'vegetables', unit: 'kg', reorderLevel: 5, lastPrice: 40, photo: '/food-images/potato.jpg' },
  { key: 'lemon', en: 'Lemon', ta: 'எலுமிச்சை', category: 'vegetables', unit: 'pcs', reorderLevel: 20, lastPrice: 5, photo: '/food-images/lemon.jpg' },

  // ---- groceries ----
  { key: 'ponniRice', en: 'Ponni Rice', ta: 'பொன்னி அரிசி', category: 'groceries', unit: 'kg', reorderLevel: 25, lastPrice: 58, photo: '/food-images/ponni-rice.jpg' },
  { key: 'basmati', en: 'Basmati Rice', ta: 'பாஸ்மதி அரிசி', category: 'groceries', unit: 'kg', reorderLevel: 10, lastPrice: 125, photo: '/food-images/basmati-rice.jpg' },
  { key: 'idliRice', en: 'Idli Rice', ta: 'இட்லி அரிசி', category: 'groceries', unit: 'kg', reorderLevel: 15, lastPrice: 45, photo: '/food-images/idli-rice.jpg' },
  { key: 'toorDal', en: 'Toor Dal', ta: 'துவரம் பருப்பு', category: 'groceries', unit: 'kg', reorderLevel: 5, lastPrice: 150, photo: '/food-images/toor-dal.jpg' },
  { key: 'uradDal', en: 'Urad Dal', ta: 'உளுத்தம் பருப்பு', category: 'groceries', unit: 'kg', reorderLevel: 5, lastPrice: 140, photo: '/food-images/urad-dal.jpg' },
  { key: 'oil', en: 'Sunflower Oil', ta: 'சூரியகாந்தி எண்ணெய்', category: 'groceries', unit: 'L', reorderLevel: 10, lastPrice: 145, photo: '/food-images/sunflower-oil.png' },
  { key: 'maida', en: 'Maida', ta: 'மைதா', category: 'groceries', unit: 'kg', reorderLevel: 10, lastPrice: 45, photo: '/food-images/maida.jpg' },
  { key: 'chilliPowder', en: 'Chilli Powder', ta: 'மிளகாய் தூள்', category: 'groceries', unit: 'kg', reorderLevel: 1, lastPrice: 320, photo: '/food-images/chilli-powder.jpg' },
  { key: 'turmeric', en: 'Turmeric Powder', ta: 'மஞ்சள் தூள்', category: 'groceries', unit: 'kg', reorderLevel: 0.5, lastPrice: 280, photo: '/food-images/turmeric-powder.jpg' },
  { key: 'pepper', en: 'Black Pepper', ta: 'மிளகு', category: 'groceries', unit: 'kg', reorderLevel: 0.5, lastPrice: 720, photo: '/food-images/black-pepper.jpg' },
  { key: 'garamMasala', en: 'Garam Masala', ta: 'கரம் மசாலா', category: 'groceries', unit: 'kg', reorderLevel: 0.5, lastPrice: 600, photo: '/food-images/garam-masala.jpg' },
  { key: 'salt', en: 'Salt', ta: 'உப்பு', category: 'groceries', unit: 'kg', reorderLevel: 3, lastPrice: 22, photo: '/food-images/salt.jpg' },
  { key: 'sugar', en: 'Sugar', ta: 'சர்க்கரை', category: 'groceries', unit: 'kg', reorderLevel: 5, lastPrice: 44, photo: '/food-images/sugar.png' },
  { key: 'tea', en: 'Tea Powder', ta: 'டீ தூள்', category: 'groceries', unit: 'kg', reorderLevel: 1, lastPrice: 480, photo: '/food-images/tea-powder.jpg' },
  { key: 'coffee', en: 'Coffee Powder', ta: 'காபி தூள்', category: 'groceries', unit: 'kg', reorderLevel: 1, lastPrice: 680, photo: '/food-images/coffee-powder.jpg' },

  // ---- dairy ----
  { key: 'milk', en: 'Milk', ta: 'பால்', category: 'dairy', unit: 'L', reorderLevel: 15, lastPrice: 54, photo: '/food-images/milk.jpg' },
  { key: 'curd', en: 'Curd', ta: 'தயிர்', category: 'dairy', unit: 'kg', reorderLevel: 3, lastPrice: 70, photo: '/food-images/curd.jpg' },
  { key: 'ghee', en: 'Ghee', ta: 'நெய்', category: 'dairy', unit: 'kg', reorderLevel: 1, lastPrice: 650, photo: '/food-images/ghee.jpg' },
  { key: 'paneer', en: 'Paneer', ta: 'பன்னீர்', category: 'dairy', unit: 'kg', reorderLevel: 1, lastPrice: 380, photo: '/food-images/paneer.jpg' },
  { key: 'butter', en: 'Butter', ta: 'வெண்ணெய்', category: 'dairy', unit: 'kg', reorderLevel: 0.5, lastPrice: 540, photo: '/food-images/butter.jpg' },
];

const suppliers = [
  { key: 'meat', name: 'Ayyanar Meat & Fish Stall', phone: '+91 98431 27645', notes: 'Chicken, mutton, fish. Delivers by 7:30 AM.', categories: ['meat'] },
  { key: 'veg', name: 'Selvam Vegetables (Koyambedu)', phone: '+91 94440 18352', notes: 'Daily vegetables & leaves. Pay weekly.', categories: ['vegetables'] },
  { key: 'grocery', name: 'Sri Murugan Provisions & Dairy', phone: '+91 90034 66721', notes: 'Rice, dal, oil, masala, milk & dairy. Credit 15 days.', categories: ['groceries', 'dairy'] },
];

// Recipes are per ONE portion, in the item's unit. min/max = typical portions per day (for history).
const dishes = [
  {
    en: 'Chicken Biryani', ta: 'சிக்கன் பிரியாணி', photo: '/food-images/chicken-biryani.jpg', min: 25, max: 40,
    recipe: { chicken: 0.2, basmati: 0.15, onion: 0.08, tomato: 0.04, ginger: 0.005, garlic: 0.006, greenChilli: 0.005, curd: 0.02, oil: 0.02, ghee: 0.01, garamMasala: 0.003, chilliPowder: 0.003, salt: 0.005, coriander: 0.05 },
  },
  {
    en: 'Mutton Chettinad', ta: 'மட்டன் செட்டிநாடு', photo: '/food-images/mutton-chettinad.jpg', min: 8, max: 15,
    recipe: { mutton: 0.15, smallOnion: 0.05, tomato: 0.04, ginger: 0.005, garlic: 0.006, pepper: 0.003, chilliPowder: 0.004, turmeric: 0.001, oil: 0.025, curryLeaves: 0.05, salt: 0.004 },
  },
  {
    en: 'Chicken 65', ta: 'சிக்கன் 65', photo: '/food-images/chicken-65.jpg', min: 10, max: 20,
    recipe: { chicken: 0.18, chilliPowder: 0.005, ginger: 0.004, garlic: 0.004, oil: 0.05, curryLeaves: 0.02, lemon: 0.25, salt: 0.003 },
  },
  {
    en: 'Idli (2 pcs)', ta: 'இட்லி (2)', photo: '/food-images/idli.jpg', min: 30, max: 50,
    recipe: { idliRice: 0.06, uradDal: 0.015, salt: 0.002 },
  },
  {
    en: 'Dosa', ta: 'தோசை', photo: '/food-images/dosa.jpg', min: 20, max: 35,
    recipe: { idliRice: 0.07, uradDal: 0.018, oil: 0.01, salt: 0.002 },
  },
  {
    en: 'Sambar (cup)', ta: 'சாம்பார்', photo: '/food-images/sambar.jpg', min: 40, max: 60,
    recipe: { toorDal: 0.025, smallOnion: 0.015, tomato: 0.02, turmeric: 0.0005, chilliPowder: 0.002, oil: 0.005, curryLeaves: 0.02, salt: 0.002 },
  },
  {
    en: 'Parotta', ta: 'பரோட்டா', photo: '/food-images/parotta.jpg', min: 20, max: 40,
    recipe: { maida: 0.08, oil: 0.015, sugar: 0.002, salt: 0.001 },
  },
  {
    en: 'Filter Coffee', ta: 'ஃபில்டர் காபி', photo: '/food-images/filter-coffee.jpg', min: 40, max: 70,
    recipe: { milk: 0.12, coffee: 0.008, sugar: 0.012 },
  },
  {
    en: 'Masala Tea', ta: 'மசாலா டீ', photo: '/food-images/masala-tea.jpg', min: 30, max: 50,
    recipe: { milk: 0.1, tea: 0.005, sugar: 0.012, ginger: 0.002 },
  },
];

// Direct "usage" (not via dish) per day: key -> [min, max] qty
const dailyUsage = {
  eggs: [20, 40],
  potato: [2, 4],
  ponniRice: [8, 14],
  paneer: [0.3, 0.8],
  butter: [0.1, 0.3],
  coriander: [1, 3],
  lemon: [5, 12],
  onion: [2, 4],
  fish: [1, 2.5],
  prawns: [0.3, 1],
  curd: [1, 2],
  oil: [1, 2],
};

module.exports = { users, items, suppliers, dishes, dailyUsage };
