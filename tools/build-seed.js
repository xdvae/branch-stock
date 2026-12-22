// node tools/build-seed.js <Menu_Ingredients_Tracker.ods>  ->  js/seed.js
const fs = require('fs'), path = require('path');
const XLSX = require('../vendor/xlsx.full.min.js'), Core = require('../js/core.js');

// The daily list: her stock Excel, same items, same order. [id, name, unit]
const LIST = [['caramel', 'Caramel', 'g'], ['hazelnut', 'Hazelnut', 'g'], ['lemon-tea', 'Lemon tea', 'g'], ['peach-tea', 'Peach tea', 'g'], ['green-apple', 'Green apple', 'g'], ['mint', 'Mint', 'g'], ['irish', 'Irish', 'g'],
  ['cranberry-dry', 'Cranberry (dried)', 'g'], ['blackcurrant', 'Black currant', 'g'], ['potato-tikki', 'Potato tikki', 'pcs'], ['simple-fries', 'Simple fries', 'g'], ['masala-fries', 'Masala fries', 'g'], ['brown-rice', 'Brown rice', 'g'], ['veg-patty', 'Veg patty', 'pcs'],
  ['strawberry', 'Strawberry', 'g'], ['cranberry', 'Cranberry (frozen)', 'g'], ['blueberry', 'Blueberry', 'g'], ['blackberry', 'Blackberry', 'g'], ['paneer', 'Paneer', 'g'], ['mid-bread', 'Mid bread', 'pcs'], ['small-bread', 'Small bread', 'pcs'], ['burger', 'Burger bread', 'pcs'], ['pizza-m', 'Pizza base M', 'pcs'], ['pizza-l', 'Pizza base L', 'pcs'],
  ['chicken-roasted', 'Chicken roasted', 'g'], ['chicken-steam', 'Chicken steam', 'g'], ['chicken-makhni', 'Chicken makhni', 'g'], ['seekh-kabab', 'Seekh kabab', 'g'], ['chicken-teriyaki', 'Chicken teriyaki', 'g'], ['peri-peri', 'Peri peri', 'g'], ['soya-chaap', 'Soya chaap', 'g'], ['five-bean', 'Five bean', 'g'], ['mushroom', 'Mushroom', 'g'], ['paneer-makhni', 'Paneer makhni', 'g'],
  ['glass-400', 'Glass 400', 'pcs'], ['glass-500', 'Glass 500', 'pcs'], ['cont-l', 'Container L', 'pcs'], ['cont-m', 'Container M', 'pcs'], ['coke-10', 'Coke 10', 'pcs'], ['coke-can', 'Coke can', 'pcs'], ['diet-coke-can', 'Diet Coke can', 'pcs'], ['energy-drink', 'Energy drink', 'pcs']];
// In recipes, but not on her list. Kept off the daily count; can be switched on in Settings.
const OFF = [['cheese', 'Cheese', 'g'], ['brown-pasta', 'Brown pasta', 'g'], ['sweet-corn', 'Sweet corn', 'g'], ['veggies', 'Veggies', 'g']];
const items = LIST.map(([id, name, unit]) => ({ id, name, unit })).concat(OFF.map(([id, name, unit]) => ({ id, name, unit, off: true })));

const L = o => Object.entries(o).map(([item, qty]) => ({ item, qty }));
const pm = 'The tracker says plain paneer, but Paneer makhni is a separate item on the stock list. Which one goes in?';
// Rows that look wrong or unfinished. `uses` is a proposal only: nothing changes until she accepts it.
const checks = {
  'M-068': [pm, [L({ 'small-bread': 1, 'paneer-makhni': 30 }), L({ 'mid-bread': 1, 'paneer-makhni': 50 })]],
  'M-100': [pm, [L({ 'pizza-m': 1, 'paneer-makhni': 50 }), L({ 'pizza-l': 1, 'paneer-makhni': 70 })]],
  'M-121': [pm, [L({ 'paneer-makhni': 50 }), L({ 'paneer-makhni': 100 })]],
  'M-142': ['The tracker lists only bread and paneer. The combo also has a cappuccino, and may use Paneer makhni.', [L({ 'small-bread': 1, 'paneer-makhni': 30, 'glass-400': 1 })]],
  'M-143': ['The tracker leaves out the glass for the cappuccino.', [L({ 'small-bread': 1, 'chicken-makhni': 30, 'glass-400': 1 })]],
  'M-141': ['The tracker lists only the bread. The combo is burger, fries and Coke.', [L({ burger: 1, 'veg-patty': 1, 'simple-fries': 200, 'coke-10': 1 })]],
  'M-144': ['The tracker lists only the base. The normal large Farm House also uses 70 g veggies.', [L({ 'pizza-l': 1, veggies: 70 })]],
  'M-145': ['The tracker leaves out the glass for the cappuccino.', [L({ 'cont-l': 1, 'brown-rice': 200, 'glass-400': 1 })]],
  'M-146': ['The tracker leaves out the glass for the juice.', [L({ 'cont-l': 1, 'brown-rice': 200, 'glass-400': 1 })]],
  'M-108': ['No recipe yet. The menu says Pepsi but the stock sheet has Coke.', [L({ 'coke-10': 1 })]],
  'M-112': ['No recipe yet. The menu says Pepsi but the stock sheet has Coke.', [L({ 'coke-can': 1 })]],
  'M-113': ['No recipe yet. The menu says Diet Pepsi but the stock sheet has Diet Coke.', [L({ 'diet-coke-can': 1 })]],
  'M-079': ['No recipe yet.', [L({ 'mid-bread': 1 })]],
  'M-080': ['No recipe yet.', [L({ 'mid-bread': 1 })]],
};
const fries = 'The billing report sells this in Medium and Large, but the tracker has one amount, 200 g. Edit it and put in both.';
checks['M-091'] = checks['M-092'] = [fries, 'ask'];
const choc = 'The tracker lists grilled bread for this chocolate, which looks like a copy mistake.';
['M-104', 'M-105', 'M-106'].forEach(id => { checks[id] = [choc, null]; });

// Names the billing report uses that differ from the menu
const ALIASES = {
  'farm house': { recipe: 'M-144', size: null },            // sold at 299 under Combo: the large special offer
  'rice meal and orange': { recipe: 'M-146', size: null },  // 229, the combo with orange juice
  'olive oil roasted chicken breast sandwich regular': { recipe: 'M-075', size: 1 },
  'fresh paneer bowl burger': { recipe: 'M-083', size: null },
  'cold coffee cold coffees half': { recipe: 'M-045', size: null },
};
const wb = XLSX.read(fs.readFileSync(process.argv[2]));
const rows = XLSX.utils.sheet_to_json(wb.Sheets.Menu_Ingredients, { header: 1, defval: null });
const state = { v: 2, branch: null, branches: [], items, recipes: [], aliases: ALIASES, days: {} };
Core.mergeRecipes(state, Core.parseTracker(rows, items));
for (const r of state.recipes) {
  const c = checks[r.id];
  if (c && c[1] === 'ask') { r.check = { why: c[0] }; r.sizes = ['Medium', 'Large']; r.uses = [r.uses[0], r.uses[0]]; }
  else if (c) r.check = { why: c[0], uses: c[1] || [[]], sizes: c[1] ? r.sizes : ['One size'] };
}
fs.writeFileSync(path.join(__dirname, '../js/seed.js'),
  '/* Generated by tools/build-seed.js from the menu tracker. */\n(function (r) { const s = ' + JSON.stringify(state).replace(/\{"id":/g, '\n{"id":') +
  ';\nif (typeof module !== "undefined" && module.exports) module.exports = s; else r.SEED = s; })(typeof self !== "undefined" ? self : this);\n');
console.log(items.length, 'items', state.recipes.length, 'recipes', state.recipes.filter(r => !r.uses.flat().length).length, 'without ingredients', Object.keys(checks).length, 'to check');
