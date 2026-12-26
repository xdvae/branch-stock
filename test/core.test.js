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
test('actual remaining is matched with what should remain, each day on its own', () => {
  const s = S(), d = D(s, '2026-01-21', { avail: { paneer: 1000, mint: 500, burger: 10 }, add: { paneer: 200 }, sales: [{ recipe: rec(s, 'Fresh Paneer Bowl'), size: 0, qty: 4 }] });
  eq(row(s, '2026-01-21', 'paneer').gap, null); eq([C.counted(d), C.pending(s, 'b', '2026-01-22'), C.pending(s, 'b', '2026-01-21')], [false, '2026-01-21', null]);
  d.left = { paneer: 780, mint: 500, burger: 12, irish: 0 };
  eq(['paneer', 'mint', 'burger', 'irish', 'peri-peri'].map(i => row(s, '2026-01-21', i).gap), [-20, 0, 2, 0, null]);
  eq([C.counted(d), C.pending(s, 'b', '2026-01-22')], [true, null]);
  s.days.b['2026-01-22'] = { avail: { paneer: 700 }, add: {}, sales: [] };
  eq([row(s, '2026-01-22', 'paneer').gap, row(s, '2026-01-21', 'paneer').gap], [null, -20]);
});
test('every amount is a calculator', () => {
  const t = (x, u = 'pcs') => C.amountIn(x, u);
  eq(['2+1', '10+20', '10 - 3', '10x12', '10×12-5', '2+3*4', '(2+1)*10', '100/4', '100÷8', '1.5+1.5', '1,000+20', '7'].map(x => t(x)), [3, 30, 7, 120, 115, 14, 30, 25, 12.5, 3, 1020, 7]);
  eq([t('2kg+500', 'g'), t('2kg x 3', 'g'), t('1.5 ltr', 'ml'), t('half+2')], [2500, 6000, 1500, 2.5]);
  eq(['10+', '+', '5/0', '(2+1', '2 3', 'abc', '10**2', '1+2)'].map(x => t(x)), Array(8).fill(null)); eq(t('-'), 0);
});
test('actual remaining becomes the next available, and stays editable', () => {
  const s = S(), a = D(s, '2026-01-25', { avail: { paneer: 1000, mint: 500, burger: 10 } }), A = i => row(s, '2026-01-26', i);
  eq([A('paneer').avail, C.carry(s, 'b', '2026-01-26')], [null, null]);                       // not counted yet, so nothing to fill in
  a.left = { paneer: 780, mint: 500, burger: 0 };
  eq([A('paneer').avail, A('paneer').auto, A('burger').avail, A('irish').avail], [780, true, 0, null]); eq(C.carry(s, 'b', '2026-01-26').date, '2026-01-25'); eq(C.carry(s, 'b', '2026-01-25'), null);
  const b = s.days.b['2026-01-26'] = { avail: { paneer: 700 }, add: { mint: 5 }, sales: [] };
  eq([A('paneer').avail, A('paneer').auto, A('mint').total], [700, false, 505]);             // typed wins
  Object.assign(b, { opened: true, auto: { mint: true } }); b.avail.mint = 500; a.left.mint = 480; a.left.paneer = 1;
  eq([C.follow(s, 'b', '2026-01-25'), b.avail], ['2026-01-26', { paneer: 700, mint: 480 }]); eq(C.follow(s, 'b', '2026-01-25'), null);
  eq(row(s, '2026-01-27', 'mint').avail, null);                                              // the 26th is not counted yet: never skip back to the 25th
});
test('20 there, 15 used, 2 rejected: 17 used, 3 should remain', () => {
  const s = S(), f = rec(s, 'Crispy Potato Burger');
  const d = D(s, '2026-01-25', { avail: { burger: 20, 'veg-patty': 20, paneer: 500 }, sales: [{ recipe: f, size: 0, qty: 15 }], rejected: [{ recipe: f, size: 0, qty: 2 }, { item: 'paneer', qty: 120 }] });
  const b = row(s, '2026-01-25', 'burger'), p = row(s, '2026-01-25', 'paneer');
  eq([b.used, b.rejected, b.out, b.closing], [15, 2, 17, 3]); eq([p.used, p.rejected, p.closing], [0, 120, 380]); eq(d.closing['veg-patty'], 3);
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
test('Excel: available, new, total, used, should remain, actual remaining, difference', async () => {
  const ExcelJS = require('../vendor/exceljs.min.js'), { dayWorkbook } = require('../js/excel.js'), s = S();
  D(s, '2026-01-21', { avail: { paneer: 1000, burger: 10, mint: 1500 }, add: { paneer: 200 }, sales: [{ recipe: rec(s, 'Fresh Paneer Bowl'), size: 0, qty: 4 }], rejected: [{ item: 'paneer', qty: 50 }] }).left = { paneer: 730, burger: 12, mint: 1500 };
  const w = new ExcelJS.Workbook(); await w.xlsx.load(await dayWorkbook(ExcelJS, { branch: 'B', date: 'Wednesday', rows: C.table(s, 'b', '2026-01-21'), sold: [{ name: 'X', size: 'Half', qty: 2 }], rejected: [{ name: 'Paneer', size: 'g', qty: 50 }] }).xlsx.writeBuffer());
  const ws = w.getWorksheet('Stock'), find = n => { for (let r = 6; r < 60; r++) if (String(ws.getCell(r, 1).value).startsWith(n + ' (')) return ws.getRow(r); };
  eq(ws.getRow(5).values.slice(1), ['Item', 'Available', 'New stock', 'Total', 'Used', 'Rejected', 'Total used', 'Should remain', 'Actual remain', 'Difference']); eq(['A1', 'A2', 'A3'].map(a => ws.getCell(a).text), ['Daily stock report', 'Branch:  B', 'Date:  Wednesday']); eq(w.worksheets.map(x => x.name), ['Stock', 'Sold', 'Rejected']);
  const p = find('Paneer'), n = p.number, v = [2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => p.getCell(i).value);
  eq(v.map(x => (x && x.formula ? x.result : x)), [1000, 200, 1200, 400, 50, 450, 750, 730, -20]); eq([v[2], v[5], v[6], v[8]].map(x => x.formula), [`B${n}+C${n}`, `E${n}+F${n}`, `D${n}-G${n}`, `I${n}-H${n}`]);
  eq([p.getCell(10).font.color.argb, p.getCell(10).numFmt], ['FFB42318', '+#,##0;-#,##0;0']);
  const b = find('Burger bread').getCell(10), i = find('Irish');
  eq([b.value.result, b.font.color.argb, find('Mint').getCell(10).value.result || 0, i.getCell(9).value || null, i.getCell(10).value || null], [2, 'FF11703F', 0, null, null]);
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
