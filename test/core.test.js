const test = require('node:test'), eq = require('node:assert').deepStrictEqual, C = require('../js/core.js'), seed = require('../js/seed.js');
const S = () => JSON.parse(JSON.stringify({ ...seed, branches: [{ id: 'b', name: 'B' }], days: { b: {} } }));
const rec = (s, n) => s.recipes.find(r => r.name === n).id;

test('half and full take different amounts and packing', () => {
  const s = S(), id = rec(s, 'Fresh Paneer Veg Mid-Salad');
  const u = C.usage(s, [{ recipe: id, size: 0, qty: 2 }, { recipe: id, size: 1, qty: 3 }]);
  eq([u.paneer.qty, u['cont-m'].qty, u['cont-l'].qty], [440, 2, 3]);
});
test('matches names the way branches write them', () => {
  const s = S(), m = C.makeMatcher(s), name = (n, z) => { const x = m(n, z); return [x.recipe && s.recipes.find(r => r.id === x.recipe).name, x.size]; };
  eq(name('masala fries'), ['Masala Fries', 0]);
  eq(name('Masala Fries (Large)'), ['Masala Fries', 1]);
  eq(name('Veg Farm House Pizza (Large)'), ['Veg Farm House Pizza', 1]);
  eq(name('Chicken Makhni Sandwich', 'Half'), ['Chicken Makhni Sandwich', 0]);
  eq(name('Chiken Makhni Sandwhich - Full'), ['Chicken Makhni Sandwich', 1]);
  eq(name('Pepsi Can Large'), ['Pepsi Can Large', 0]);
  eq(name('Fresh Paneer Veg Mid-Salad'), ['Fresh Paneer Veg Mid-Salad', null]);
  eq(name('Olive Oil Roasted Chicken Breast Sandwich (Regular)'), ['Olive Oil Roasted Chicken Bread Sandwich', 1]);
  eq(m('Delivery charge').recipe, null);
  s.aliases['special no 4'] = { recipe: rec(s, 'Masala Fries'), size: 1 }; eq(C.makeMatcher(s)('Special No. 4').recipe, rec(s, 'Masala Fries'));
});
test('unsure matches are never marked sure', () => {
  const m = C.makeMatcher(S());
  for (const n of ['Chicken Sandwich', 'Paneer Pizza', 'Milkshake', 'Teriyaki']) eq(m(n).sure, false, n);
});
test('every menu name matches itself', () => { const s = S(), m = C.makeMatcher(s); for (const r of s.recipes) { const x = m(r.name); eq([x.sure, s.recipes.find(z => z.id === x.recipe).name], [true, r.name]); } });
test('sales layouts: heading rows, half/full columns, no headings, totals', () => {
  const s = S();
  eq([...C.parseSales([['Branch report'], [], ['S.No', 'Item Name', 'Size', 'Qty Sold', 'Amount'], [1, 'Masala Fries', '', 4, 400], [2, 'Cold Coffee', 'Half', '3', 300], ['', 'Total', '', 7, 700]], s)],
    [{ name: 'Masala Fries', size: '', qty: 4 }, { name: 'Cold Coffee', size: 'Half', qty: 3 }]);
  eq(C.parseSales([['Item', 'Half', 'Full'], ['Cold Coffee', 2, 1], ['Green Tea', 0, 5]], s).map(r => [r.name, r.size, r.qty]), [['Cold Coffee', 'half', 2], ['Cold Coffee', 'full', 1], ['Green Tea', 'full', 5]]);
});
test('re-importing the tracker keeps edits unless that row changed', () => {
  const s = S(), hdr = ['Item ID', 'Category', 'Subcategory', 'Menu Item Name', 'Size / Variant', 'Type', 'Ingredient 1', 'Half Qty 1', 'Full Qty 1'];
  const row = q => [hdr, ['M-092', '6. Burgers', '', 'Masala Fries', 'Standard', '', 'masala fry', q, q]];
  C.mergeRecipes(s, C.parseTracker(row('200gm'), s.items));
  const r = s.recipes.find(x => x.id === 'M-092'); r.uses = [[{ item: 'masala-fries', qty: 180 }]];
  eq(C.mergeRecipes(s, C.parseTracker(row('200gm'), s.items)).updated, 0); eq(r.uses[0][0].qty, 180);
  C.mergeRecipes(s, C.parseTracker(row('220gm'), s.items)); eq(r.uses[0][0].qty, 220);
});
test('every ingredient in a recipe or suggestion is a real stock item', () => {
  const ids = new Set(seed.items.map(i => i.id));
  for (const r of seed.recipes) for (const l of r.uses.flat().concat(r.check && r.check.uses ? r.check.uses.flat() : [])) eq(ids.has(l.item), true, r.name + ' ' + l.item);
});

// Same layout as the billing system's "Order Type Wise Item Report", with made-up numbers
const REPORT = [
  ['ORDER TYPE WISE ITEM REPORT'], ['Outlet', 'Test Outlet', null, null, 'Store ID', null, '1'], ['From', '21-12-2026 09:00', null, null, 'To', null, '21-12-2026 23:59'], ['Order Status', 'Fulfilled'],
  ['Item Name', 'QUICK BILL', null, null, null, 'ZOMATO', null, null, null, 'ALL ORDER TYPES'],
  [null, 'Qty', 'Avg Price', 'Discount', 'Total', 'Qty', 'Avg Price', 'Discount', 'Total', 'Total Sold', 'Total Avg Price', 'Total Discount', 'Total Amount'],
  ['Paneer Makhni Sandwiches (Full)', 3, 1, 0, 3, 2, 1, 0, 2, 5, 1, 0, 5],
  ['Five Colour Fruit Mid Salad (Regular)', 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 0, 1],
  ['Steamed Chicken Bread Sandwiches (Full and Extra Roasted Chicken)', 2, 1, 0, 2, 0, 0, 0, 0, 2, 1, 0, 2],
  ['Extra Roasted Chicken', 1, 1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1],
  ['TOTAL', 6, 1, 0, 6, 3, 1, 0, 3, 9, 1, 0, 9]];
test('billing report: order types are added up, branch and date are read, extras split out', () => {
  const s = S(), rows = C.parseSales(REPORT, s);
  eq(rows.map(r => r.qty), [5, 1, 2, 1]); eq(rows.total, 9);
  eq(C.salesMeta(REPORT), { outlet: 'Test Outlet', date: '2026-12-21', to: null });
  eq(C.splitExtras(rows).map(r => [r.name, r.qty, r.on]), [['Paneer Makhni Sandwiches (Full)', 5, undefined], ['Five Colour Fruit Mid Salad (Regular)', 1, undefined], ['Steamed Chicken Bread Sandwiches (Full)', 2, undefined], ['Extra Roasted Chicken', 3, 2]]);
});
test('Regular is full for sandwiches, asked for the rest, and the answer is remembered', () => {
  const s = S(), n = 'Five Colour Fruit Mid Salad (Regular)';
  eq(C.makeMatcher(s)('Paneer Makhani Sandwich (Regular)').size, 1); eq(C.makeMatcher(s)(n).size, null);
  s.aliases[C.norm(n)] = { recipe: C.makeMatcher(s)(n).recipe, size: 0 }; eq(C.makeMatcher(s)(n).size, 0);
});
test('amounts as written on the count sheet', () => {
  const t = (x, u) => C.amountIn(x, u);
  eq([t('250+44', 'g'), t('2kg', 'g'), t('1.5 Ltr', 'ml'), t('500gm', 'g'), t('—', 'g'), t('03', 'pcs'), t('Half', 'pcs'), t('1kg+200', 'g')], [294, 2000, 1500, 500, 0, 3, 0.5, 1200]);
  eq([t('1 Bot', 'g'), t('2kg', 'pcs'), t('half', 'g'), t('', 'g'), t('abc', 'pcs')], [null, null, null, null, null]);
});
const D = (s, d, o) => { const day = { avail: {}, add: {}, sales: [], ...o }; s.days.b[d] = day; Object.assign(day, C.calculate(s, day)); return day; };
const row = (s, d, id) => C.table(s, 'b', d).find(r => r.item.id === id);
test('the daily list is her 42 items, in her order', () => {
  const l = C.listed(seed).map(i => i.name); eq(l.length, 42); eq([l[0], l[18], l[21], l[41]], ['Caramel', 'Paneer', 'Burger bread', 'Energy drink']);
});
test('10 burgers sold take 10 breads and 10 patties', () => {
  const s = S(), d = D(s, '2026-01-01', { avail: { burger: 47, 'veg-patty': 48 }, add: { burger: 9 }, sales: [{ recipe: rec(s, 'Crispy Potato Burger'), size: 0, qty: 10 }] });
  eq([d.closing.burger, d.used.burger, d.closing['veg-patty'], d.closing.paneer], [46, 10, 38, 0]);
});
test('available the next day is matched with the last closing', () => {
  const s = S(); D(s, '2026-01-01', { avail: { paneer: 1000, mint: 500 }, sales: [{ recipe: rec(s, 'Fresh Paneer Bowl'), size: 0, qty: 4 }] });
  s.days.b['2026-01-02'] = { avail: { paneer: 580, mint: 500 }, add: { paneer: 1000 }, sales: [] };
  eq([row(s, '2026-01-02', 'paneer').last, row(s, '2026-01-02', 'paneer').gap, row(s, '2026-01-02', 'mint').gap, row(s, '2026-01-02', 'irish').gap], [600, -20, 0, null]);
  eq(row(s, '2026-01-01', 'paneer').gap, null);
  D(s, '2026-01-02', s.days.b['2026-01-02']); eq(s.days.b['2026-01-02'].closing.paneer, 1580);
  eq(C.before(s, 'b', '2026-01-09').date, '2026-01-02');   // days off in between
});
test('a saved closing does not move when a recipe is edited later', () => {
  const s = S(), f = rec(s, 'Fresh Paneer Bowl'); D(s, '2026-01-01', { avail: { paneer: 1000 }, sales: [{ recipe: f, size: 0, qty: 4 }] });
  s.recipes.find(r => r.id === f).uses[0][0].qty = 50; eq(row(s, '2026-01-01', 'paneer').closing, 600);
});
test('questions are asked once, then remembered', () => {
  const s = S(), lines = [{ name: 'Extra Steamed Chicken', size: '', qty: 2 }, { name: 'Dragon Zinger', size: '', qty: 1 }, { name: 'Masala Fries (Large)', size: '', qty: 3 }];
  let r = C.resolve(s, lines); eq(r.ask.map(a => [a.kind, a.name]).sort(), [['dish', 'Dragon Zinger'], ['size', 'Extra Steamed Chicken']]); eq(r.sales.length, 1);
  s.aliases[C.norm('Extra Steamed Chicken')] = { recipe: rec(s, 'Extra Steamed Chicken'), size: 1 }; s.aliases[C.norm('Dragon Zinger')] = { skip: true };
  r = C.resolve(s, lines); eq([r.ask.length, r.left.length, r.sales.length], [0, 1, 2]); eq(C.usage(s, r.sales)['chicken-steam'].qty, 200);
});
test('Excel: extra is a green plus, missing a red minus, before and after closing', async () => {
  const ExcelJS = require('../vendor/exceljs.min.js'), { dayWorkbook } = require('../js/excel.js'), s = S();
  D(s, '2026-01-01', { avail: { paneer: 1000, burger: 10, mint: 1500 }, sales: [{ recipe: rec(s, 'Fresh Paneer Bowl'), size: 0, qty: 4 }] });
  s.days.b['2026-01-02'] = { avail: { paneer: 580, burger: 12, mint: 1500 }, add: { paneer: 1000 }, sales: [] };
  const make = async (closed, prevDate = 'Thursday') => { const buf = await dayWorkbook(ExcelJS, { branch: 'B', date: 'Friday', prevDate, closed, rows: C.table(s, 'b', '2026-01-02'), sold: [{ name: 'X', size: 'Half', qty: 2 }] }).xlsx.writeBuffer(), wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); return wb; };
  const heads = w => w.getWorksheet('Stock').getRow(4).values.slice(1), row = (w, n) => { const x = w.getWorksheet('Stock'); for (let r = 5; r < 60; r++) if (x.getCell(r, 1).value === n) return x.getRow(r); };
  let w = await make(false);
  eq(heads(w), ['ITEM', 'UNIT', 'LAST CLOSING', 'IN STOCK', 'DIFFERENCE', 'NEW STOCK', 'TOTAL']); eq(w.worksheets.length, 1);
  const p = row(w, 'Paneer'), b = row(w, 'Burger bread'), i = row(w, 'Irish');
  eq([p.getCell(5).value.formula, p.getCell(5).value.result, p.getCell(5).font.color.argb, p.getCell(5).numFmt], [`D${p.number}-C${p.number}`, -20, 'FFB42318', '+#,##0;-#,##0;0']);
  eq([b.getCell(5).value.result, b.getCell(5).font.color.argb, p.getCell(7).value.result], [2, 'FF11703F', 1580]);
  eq([row(w, 'Mint').getCell(5).value.result || 0, i.getCell(4).value || null, i.getCell(5).value || null], [0, null, null]);      // matches; not counted stays empty
  D(s, '2026-01-02', s.days.b['2026-01-02']); w = await make(true);
  eq(heads(w), ['ITEM', 'UNIT', 'LAST CLOSING', 'IN STOCK', 'DIFFERENCE', 'NEW STOCK', 'TOTAL', 'USED', 'REMAINING']); const q = row(w, 'Paneer');
  eq([q.getCell(9).value.formula, q.getCell(9).value.result, w.worksheets.length], [`G${q.number}-H${q.number}`, 1580, 2]);
  eq(heads(await make(true, null)), ['ITEM', 'UNIT', 'IN STOCK', 'NEW STOCK', 'TOTAL', 'USED', 'REMAINING']);
});
test('updates: only a newer, finished release with an APK counts', () => {
  const rel = (tag, o) => ({ tag_name: tag, body: '## New\n- Faster\n', assets: [{ name: 'branch-stock.apk', browser_download_url: 'https://github.com/x', digest: 'sha256:ab' }], ...o });
  eq(C.newer(rel('v1.10.0'), '1.9.3'), { version: '1.10.0', url: 'https://github.com/x', sha256: 'ab', notes: ['New', 'Faster'] });
  eq([C.newer(rel('v1.2.0'), '1.2.0'), C.newer(rel('v1.1.9'), '1.2.0'), C.newer(rel('v2.0.0', { assets: [] }), '1.0.0'), C.newer(rel('v2.0.0', { prerelease: true }), '1.0.0'), C.newer(rel('latest'), '1.0.0')], [null, null, null, null, null]);
});
// Same layout as the billing system's "Item report", with made-up numbers. SKU must never be read as the amount.
const ITEMS = [['Item Name', 'Variation Name', 'SKU', 'HSN Code', 'Unit Measure Type', 'Category', 'Items Sold', 'Unit Selling Price', 'Avg Selling Price', 'Gross Sales', 'Refunds', 'Net Sales(Gross Sales - Discount)', 'Taxes', 'Net Total(Net Sales + Taxes)'],
  ['Burger Combo', null, 372, null, 'count', 'Combo', 7, '119.00', 119, 833, 0, 833, 0, 833],
  ['Cappuccino Hot Coffee', 'Cappuccino Hot Coffee\n (Half)', 236, null, 'count', 'Hot Coffee', 4, 139, 139, 556, 0, 556, 0, 556],
  ['Corn Delite Pizza', 'Corn Delite Pizza (Small)', 343, null, 'count', 'Pizza', 2, 199, 199, 398, 0, 398, 0, 398],
  ['Guava-MILK SHAKES', 'Guava-MILK SHAKES (Half)', 49, null, 'count', 'Shakes', 1, 135, 135, 135, 0, 135, 0, 135],
  ['Orange-FRESH JUICES', 'Orange-FRESH JUICES (Half)', 100, null, 'count', 'Juices', 2, 135, 135, 270, 0, 270, 0, 270],
  ['Farm House', null, 367, null, 'count', 'Combo', 3, 299, 299, 897, 0, 897, 0, 897],
  ['Rice Meal and Orange', null, 368, null, 'count', 'Combo', 1, 229, 229, 229, 0, 229, 0, 229],
  ['Margareta Pizza', null, 207, null, 'count', 'Pizza', 1, 129, 129, 129, 0, 129, 0, 129]];
test('item report: Items Sold is the amount, the size comes from the variation', () => {
  const s = S(), l = C.parseSales(ITEMS, s), r = C.resolve(s, l), nm = x => { const q = s.recipes.find(z => z.id === x.recipe); return [q.name, q.sizes[x.size], x.qty]; };
  eq(l.map(x => x.qty), [7, 4, 2, 1, 2, 3, 1, 1]);
  eq(r.sales.map(nm), [['Burger Combo', 'One size', 7], ['Cappuccino Hot Coffee', 'Half', 4], ['Corn Delite Pizza', 'Small', 2], ['Guava Milkshake', 'Half', 1], ['Orange Fresh Juice', 'Half', 2], ['Veg Farmhouse Pizza (Special Offer)', 'One size', 3], ['Rice Meal Combo (with Orange Juice)', 'One size', 1]]);
  eq(r.ask.map(a => [a.kind, a.name, s.recipes.find(z => z.id === (a.guess || a.recipe)).name]).map(a => a.slice(1)), [['Margareta Pizza', 'Margherita Pizza']]); eq(r.ask[0].kind, 'size');
  eq(C.salesMeta(ITEMS), { outlet: null, date: null, to: null });
});
test('an unknown layout is asked about, never guessed, then remembered', () => {
  const s = S(), odd = [['Ref', 'Naam', 'Kitna', 'Rate'], [501, 'Masala Fries', 4, 149], [502, 'Cold Coffee', 2, 159]];
  eq([...C.parseSales(odd, s)], []); const x = C.describe(odd, s); eq([x.name, x.start, x.cols.map(c => c.title)], [1, 1, ['Ref', 'Naam', 'Kitna', 'Rate']]);
  s.layouts = { [x.key]: { name: 1, qty: [2], size: -1 } }; eq(C.parseSales(odd, s).map(r => [r.name, r.qty]), [['Masala Fries', 4], ['Cold Coffee', 2]]);
  eq([...C.parseSales([['Masala Fries', 4], ['Cold Coffee', 2]], S())], []); eq(C.describe([['Masala Fries', 4], ['Cold Coffee', 2]], S()).start, 0);
});
