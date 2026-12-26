/* All the counting and file-reading rules. No page code in here, so it can be tested
   with Node and reused as it is inside the Android app. */
(function (root) {
  'use strict';
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const isNum = v => typeof v === 'number' && isFinite(v);

  function toNum(v) {
    if (isNum(v)) return v;
    if (v == null) return null;
    const m = String(v).replace(/,/g, '').trim().match(/^x?\s*(-?\d+(?:\.\d+)?)\s*(?:x|nos?|pcs?|pc|g|gm|gms|ml|plates?|units?)?\.?$/i);
    return m ? Number(m[1]) : null;
  }

  // An amount the way it is written on the count sheet, in the item's own unit:
  // "250+44" 294, "10x12-5" 115, "(2+1)*10" 30, "2kg" 2000 (g items), "1.5 ltr" 1500 (ml items), "half" 0.5, a dash 0.
  // null when it can't be turned into that unit ("1 bot" of something counted in grams).
  const MEASURE = { kg: ['g', 1000], kgs: ['g', 1000], g: ['g', 1], gm: ['g', 1], gms: ['g', 1], gn: ['g', 1], l: ['ml', 1000], lt: ['ml', 1000], ltr: ['ml', 1000], ltrs: ['ml', 1000], litre: ['ml', 1000], liter: ['ml', 1000], ml: ['ml', 1], pc: ['pcs', 1], pcs: ['pcs', 1], piece: ['pcs', 1], pieces: ['pcs', 1] };
  function amountIn(text, unit) {
    if (isNum(text)) return text;
    const t = String(text == null ? '' : text).toLowerCase().replace(/,/g, '').trim();
    if (!t) return null;
    if (/^[-–—_]+$/.test(t) || /^(nil|none|no)$/.test(t)) return 0;
    // a small calculator: + - x / and brackets, multiplying before adding
    const x = t.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/([\d.)½a-wyz])\s*x\s*(?=[\d.(½])/g, '$1*');
    const re = /\s*(?:(half|½|\d+\.?\d*|\.\d+)\s*([a-z]*)\.?|([-+*/()]))\s*/y, toks = [];
    while (re.lastIndex < x.length) {
      const m = re.exec(x); if (!m) return null;
      if (m[3]) { toks.push(m[3]); continue; }
      const half = /half|½/.test(m[1]), u = m[2] && MEASURE[m[2]];
      if (m[2] && (!u || u[0] !== unit)) return null;
      if (!m[2] && half && unit !== 'pcs') return null;
      toks.push((half ? 0.5 : Number(m[1])) * (u ? u[1] : 1));
    }
    let i = 0;
    const one = () => { const k = toks[i++]; if (k === '(') { const v = sum(); return toks[i++] === ')' ? v : NaN; } return typeof k === 'number' ? k : NaN; };
    const many = () => { let v = one(); while (toks[i] === '*' || toks[i] === '/') v = toks[i++] === '*' ? v * one() : v / one(); return v; };
    const sum = () => { let v = many(); while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + many() : v - many(); return v; };
    const v = sum();
    return i === toks.length && isFinite(v) ? round(v) : null;
  }

  /* ---------- recipe tracker ---------- */

  // Ingredients whose stock item depends on the size sold: [half/small, full/large]
  const SIZED = [
    [/^cont/, ['cont-m', 'cont-l']],
    [/^glass/, ['glass-400', 'glass-500']],
    [/pizza base/, ['pizza-m', 'pizza-l']],
    [/burger bread/, ['burger', 'burger']],
    [/bread/, ['small-bread', 'mid-bread']],
  ];
  // Spellings used in the tracker -> stock item id
  const NAMES = [
    [/haz+elnut|haazelnut/, 'hazelnut'], [/car[ae]m[ae]l/, 'caramel'], [/irish/, 'irish'],
    [/lemon mint/, 'mint'], [/green apple/, 'green-apple'], [/le[a]?mon (ice )?tea/, 'lemon-tea'], [/peach/, 'peach-tea'],
    [/black ?b+err?y/, 'blackberry'], [/blueberry/, 'blueberry'], [/strawberry/, 'strawberry'], [/cranberry/, 'cranberry'],
    [/soya/, 'soya-chaap'], [/pan+eer makh/, 'paneer-makhni'], [/pan+eer/, 'paneer'], [/mushroom/, 'mushroom'],
    [/five +beans?/, 'five-bean'], [/seekh/, 'seekh-kabab'], [/chicken makh/, 'chicken-makhni'], [/peri/, 'peri-peri'],
    [/ter[iy]?[ay]*k[iy]/, 'chicken-teriyaki'], [/steam/, 'chicken-steam'], [/ro[a]?sted/, 'chicken-roasted'],
    [/potato tikki/, 'potato-tikki'], [/veg patty/, 'veg-patty'], [/brow+n rice/, 'brown-rice'],
    [/masala fr/, 'masala-fries'], [/sim(p)?le fr/, 'simple-fries'], [/brown pasta/, 'brown-pasta'],
    [/sweet corn/, 'sweet-corn'], [/veggies/, 'veggies'], [/cheese/, 'cheese'],
  ];
  const slug = s => norm(s).replace(/ /g, '-');

  function resolveIngredient(name, items) {
    const n = norm(name);
    const s = SIZED.find(([re]) => re.test(n));
    if (s) return s[1].slice();
    const hit = NAMES.find(([re]) => re.test(n));
    if (hit) return [hit[1], hit[1]];
    const own = items.find(i => norm(i.name) === n);
    const id = own ? own.id : slug(name);
    return [id, id];
  }

  function amount(v) {           // "70gm" -> 70, "100m" (typo) -> 100, "full" -> null
    const m = String(v == null ? '' : v).match(/(\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) : null;
  }
  const sizeWord = v => { const n = norm(v); return /^(half|small)$/.test(n) ? 0 : /^(full|large)$/.test(n) ? 1 : null; };

  const headerIndex = (rows, test) => rows.slice(0, 30).findIndex(r => r && test(r.map(norm)));

  function isTracker(rows) { return headerIndex(rows, h => h.includes('menu item name') && h.includes('ingredient 1')) >= 0; }

  function parseTracker(rows, items) {
    const hi = headerIndex(rows, h => h.includes('menu item name') && h.includes('ingredient 1'));
    if (hi < 0) return [];
    const h = rows[hi].map(norm), col = n => h.indexOf(n);
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      const name = String(r[col('menu item name')] || '').trim();
      if (!name) continue;
      const category = String(r[col('category')] || '').replace(/^\d+\.\s*/, '').trim();
      const variant = String(r[col('size variant')] || '').trim();
      const combo = /combo|special/i.test(category);
      const lines = [];
      let differs = false;
      for (let i = 1; i <= 5; i++) {
        const c = col('ingredient ' + i), ing = c < 0 ? '' : String(r[c] || '').trim();
        if (!ing) continue;
        const raw = [r[c + 1], r[c + 2]], ids = resolveIngredient(ing, items);
        const sized = SIZED.some(([re]) => re.test(norm(ing)));
        const pair = raw.map((v, k) => {
          if (sized) {
            const w = sizeWord(v), a = amount(v);
            const at = w != null ? w : a === 400 ? 0 : a === 500 ? 1 : k;
            return { item: ids[at], qty: 1 };
          }
          return { item: ids[k], qty: amount(v) || 0 };
        });
        if (pair[0].item !== pair[1].item || pair[0].qty !== pair[1].qty) differs = true;
        lines.push(pair);
      }
      const two = !combo && (variant.includes('/') || differs);
      const words = /small/i.test(variant) ? ['Small', 'Large'] : ['Half', 'Full'];
      const sizes = two ? words : ['One size'];
      out.push({
        id: String(r[col('item id')] || slug(name)).trim(), name, category,
        sub: String(r[col('subcategory')] || '').trim(),
        offer: String(r[col('offer details prep notes')] || '').trim(),
        sizes, uses: sizes.map((_, k) => mergeLines(lines.map(p => p[k]))),
      });
    }
    return out;
  }
  function mergeLines(lines) {
    const m = new Map();
    for (const l of lines) if (l.qty > 0) m.set(l.item, round((m.get(l.item) || 0) + l.qty));
    return [...m].map(([item, qty]) => ({ item, qty }));
  }

  // Bring in a newer tracker. Dishes she edited in the app stay as they are unless that row changed in the file.
  function mergeRecipes(state, parsed) {
    let added = 0, updated = 0;
    for (const p of parsed) {
      const src = JSON.stringify([p.sizes, p.uses]);
      const old = state.recipes.find(r => r.id === p.id);
      if (!old) { state.recipes.push({ ...p, src }); added++; }
      else if (old.src !== src) {
        Object.assign(old, p, { src }); delete old.check; updated++;
      }
      for (const u of p.uses.flat()) if (!state.items.some(i => i.id === u.item)) {
        const n = u.item.replace(/-/g, ' ');
        state.items.push({ id: u.item, name: n[0].toUpperCase() + n.slice(1), unit: 'g', off: true });
      }
    }
    return { added, updated };
  }

  /* ---------- stock sheet ---------- */

  const stockHeader = h => h.includes('item') && h.includes('in stock');
  const isStock = rows => headerIndex(rows, stockHeader) >= 0;

  /* ---------- sales report ---------- */

  const SIZE_TOKENS = {
    half: 0, small: 0, sm: 0, s: 0, h: 0, medium: 0, med: 0, m: 0, regular: null, reg: null, '400ml': 0, '400': 0,
    full: 1, large: 1, lg: 1, l: 1, f: 1, '500ml': 1, '500': 1,
  };
  const sizeOf = text => { for (const t of norm(text).split(' ')) if (SIZE_TOKENS[t] != null) return SIZE_TOKENS[t]; return null; };
  const REGULAR = /\breg(ular)?\b/;

  function lev(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 2) return 9;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      p = c;
    }
    return p[b.length];
  }
  const near = (a, b) => a === b || a + 's' === b || b + 's' === a || (Math.min(a.length, b.length) >= 5 && lev(a, b) <= (Math.min(a.length, b.length) >= 8 ? 2 : 1));
  const FILLER = new Set(['and', 'the', 'with', 'of', 'a']);
  const FIX = { pesi: 'peri', margareta: 'margherita', veggies: 'veggie' };
  const words = s => norm(s).replace(/\bmilk shake(s?)\b/g, 'milkshake$1').split(' ').filter(w => w && !FILLER.has(w)).map(w => FIX[w] || w);

  const KINDS = ['sandwich', 'salad', 'bowl', 'pizza', 'burger', 'shake', 'milkshake', 'smoothie', 'juice', 'coffee', 'pasta', 'fries', 'combo'];

  function makeMatcher(state) {
    const recs = state.recipes.map(r => ({ r, n: norm(r.name), w: words(r.name) }));
    const df = {};
    recs.forEach(x => new Set(x.w).forEach(w => { df[w] = (df[w] || 0) + 1; }));
    const wt = w => {
      let d = df[w];
      if (!d) { const k = Object.keys(df).find(z => near(w, z)); d = k ? df[k] : 1; }
      return Math.log(1 + recs.length / d);
    };
    const exact = n => { const x = recs.find(x => x.n === n); return x && x.r; };
    // -> { recipe, size, sure }.  size is null when the dish has two sizes and the file does not say which.
    return function match(name, sizeText) {
      const n = norm(name);
      const given = sizeText != null && String(sizeText).trim() ? sizeOf(sizeText) : null;
      const finish = (r, inName, sure) => {
        let s = given != null ? given : inName;
        // Zomato sells sandwiches as Small and Regular, and prices Regular like the counter's Full.
        // For other dishes "Regular" could be either size, so it is asked once and remembered.
        if (s == null && /sandwich/i.test(r.name) && REGULAR.test(norm(name) + ' ' + norm(sizeText))) s = 1;
        const same = r.sizes.length === 1 || JSON.stringify(r.uses[0]) === JSON.stringify(r.uses[1]);
        return { recipe: r.id, size: s == null && same ? 0 : s == null ? null : Math.min(s, r.sizes.length - 1), sure };
      };
      const known = (state.aliases || {})[n];
      if (known) {
        const r = state.recipes.find(r => r.id === known.recipe), z = sizeOf(name);
        if (r) return finish(r, z != null ? z : known.size == null ? null : known.size, true);
      }
      let r = exact(n);
      if (r) return finish(r, null, true);
      const bare = n.split(' ').filter(t => !(t in SIZE_TOKENS)).join(' ');
      const inName = sizeOf(name);
      if (bare && bare !== n && (r = exact(bare))) return finish(r, inName, true);
      const q = words(bare || n);
      if (!q.length) return { recipe: null, size: null, sure: false };
      const scored = recs.map(x => {
        const left = x.w.slice(); let hit = 0;
        for (const w of q) { const k = left.findIndex(z => near(w, z)); if (k >= 0) { hit += wt(left[k]); left.splice(k, 1); } }
        // A sandwich is never a bowl, however alike the rest of the name is
        const kinds = a => KINDS.filter(k => a.some(w => near(w, k))), kq = kinds(q), kx = kinds(x.w);
        const clash = kq.length && kx.length && !kq.some(k => kx.includes(k)) ? 0.7 : 1;
        const tot = a => a.reduce((s, w) => s + wt(w), 0);
        return { r: x.r, s: clash * 2 * hit / (tot(q) + tot(x.w)) };
      }).sort((a, b) => b.s - a.s);
      const [a, b] = scored;
      if (!a || a.s < 0.5) return { recipe: null, size: null, sure: false };
      return finish(a.r, inName, a.s >= 0.93 && a.s - b.s > 0.04);
    };
  }

  const H = {
    name: /^(menu )?(item|items|dish|dishes|product|products|particular|particulars|menu|description)( name| names)?$|^menu item|^name$/,
    qty: /qty|quantity|\bsold\b|^count$|^nos?$|units|pcs|orders|^sale$|^sales$/,
    size: /^(size|variant|variation|variation name|variant name|portion|size variant|serving|type)$/,
    money: /amount|price|rate|value|revenue|₹|\brs\b|cost/,
  };

  // Branch and period, when the billing system prints them above the table
  function salesMeta(rows) {
    const after = label => {
      for (const r of rows.slice(0, 12)) for (let i = 0; r && i < r.length; i++) if (norm(r[i]) === label) return r.slice(i + 1).find(v => v != null && String(v).trim() !== '');
    };
    const when = v => { const m = String(v == null ? '' : v).match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s+(\d{1,2}))?/); return m && { date: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, hour: +(m[4] || 0) }; };
    const outlet = after('outlet') || after('branch'), from = when(after('from') || after('date')), to = when(after('to'));
    const days = from && to ? Math.round((Date.parse(to.date) - Date.parse(from.date)) / 864e5) : 0;
    return { outlet: outlet ? String(outlet).trim() : null, date: from ? from.date : null, to: days > 1 || (days === 1 && to.hour >= 9) ? to.date : null };
  }

  // "Sandwich (Full and Extra Roasted Chicken)" sold 2 -> the sandwich x2 and the extra x2.
  // The same extra on several dishes becomes one line.
  function splitExtras(lines) {
    const out = [], extras = new Map();
    const extra = (name, size, qty, on) => {
      const k = norm(name + ' ' + size), o = extras.get(k);
      if (o) { o.qty = round(o.qty + qty); o.on += on; } else { const n = { name, size, qty, on }; extras.set(k, n); }
    };
    for (const l of lines) {
      const m = l.name.match(/^(.*)\(([^()]*\bextra\b[^()]*)\)\s*$/i);
      if (m) {
        const parts = m[2].split(/\s*(?:,|\+|&|\band\b(?=\s+extra\b))\s*/i).filter(Boolean), own = parts.filter(p => !/^extra\b/i.test(p));
        out.push({ ...l, name: m[1].trim() + (own.length ? ` (${own.join(', ')})` : '') });
        parts.filter(p => /^extra\b/i.test(p)).forEach(p => extra(p, '', l.qty, l.qty));
      } else if (/^extra\b/i.test(l.name)) extra(l.name, l.size, l.qty, 0);
      else out.push(l);
    }
    return out.concat([...extras.values()]);
  }

  const filled = rows => rows.filter(r => r && r.some(v => v != null && String(v).trim() !== ''));

  // Which columns hold the dish, how many sold, and the size. null when the headings don't say.
  function findColumns(rows) {
    rows = filled(rows);
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      let h = rows[i].map(norm);
      const name = h.findIndex(x => H.name.test(x));
      if (name < 0) continue;
      // Two-row heading: order types on top, Qty / Price / Total underneath
      const under = rows[i + 1], two = under && !norm(under[name]) && under.map(norm).some(x => H.qty.test(x));
      if (two) h = Array.from({ length: Math.max(h.length, under.length) }, (_, k) => (k === name ? h[k] : norm(under[k])));
      const start = i + (two ? 2 : 1);
      const lo = h.findIndex(x => /^(half|small)( qty| quantity| sold)?$/.test(x)), hi = h.findIndex(x => /^(full|large)( qty| quantity| sold)?$/.test(x));
      if (lo >= 0 && hi >= 0) return { name, lo, hi, start };
      const cols = h.map((x, k) => k).filter(k => k !== name && H.qty.test(h[k]) && !H.money.test(h[k]));
      const all = cols.find(k => /^total (sold|qty|quantity)|^(sold|qty|quantity) total/.test(h[k]));
      if (cols.length) return { name, qty: all != null ? [all] : two ? cols : [cols[0]], size: h.findIndex((x, k) => k !== name && H.size.test(x)), start };
    }
    return null;
  }

  // For a layout nobody has seen before: its columns with a few examples, for the person to choose from,
  // and a key so the choice is remembered for the next file with the same headings.
  function describe(rows, state) {
    rows = filled(rows);
    const match = makeMatcher(state), text = v => typeof v === 'string' && /[a-z]{3}/i.test(v), width = Math.max(0, ...rows.map(r => r.length));
    const head = Math.max(0, rows.slice(0, 30).findIndex(r => r.filter(text).length >= 2 && !r.some(v => toNum(v) != null)));
    const body = rows.slice(head, head + 40), isHead = !rows[head] || !rows[head].some(v => toNum(v) != null), data = isHead ? body.slice(1) : body;
    const cols = Array.from({ length: width }, (_, k) => ({ k, title: isHead && rows[head] ? String(rows[head][k] == null ? '' : rows[head][k]).trim() : '', eg: data.map(r => r[k]).filter(v => v != null && String(v).trim() !== '').slice(0, 3).map(String),
      dishes: data.filter(r => text(r[k]) && match(r[k]).recipe).length, whole: data.filter(r => { const n = toNum(r[k]); return n != null && n % 1 === 0; }).length })).filter(x => x.eg.length);
    const name = cols.slice().sort((a, b) => b.dishes - a.dishes)[0];
    return { cols, name: name && name.dishes ? name.k : null, start: isHead ? head + 1 : head, key: cols.map(x => norm(x.title) || '#' + x.k).join('|') };
  }

  // Rows of a sheet -> [{ name, size, qty }]. `.total` is the report's own total, to check against.
  function parseSales(rows, state, chosen) {
    rows = filled(rows);
    let c = chosen || findColumns(rows);
    if (!c) {
      const known = (state.layouts || {})[describe(rows, state).key];
      if (!known) return [];
      c = { ...known, start: describe(rows, state).start };
    }
    const out = [], tidy = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim(), sum = r => { const v = c.qty.map(k => toNum(r[k])).filter(isNum); return v.length ? round(v.reduce((a, b) => a + b, 0)) : null; };
    let total = null;
    for (const r of rows.slice(c.start)) {
      const name = tidy(r[c.name]);
      if (/^(grand )?total/i.test(name) && c.qty) total = sum(r);
      if (!name || /^(grand |sub )?total/i.test(name)) continue;
      const push = (n, size, q) => { q = toNum(q); if (q != null && q > 0) out.push({ name: n, size, qty: q }); };
      if (c.lo != null) { push(name, 'half', r[c.lo]); push(name, 'full', r[c.hi]); continue; }
      const size = c.size >= 0 ? tidy(r[c.size]) : '';
      // A variation column can repeat the whole name: "Corn Delite Pizza" / "Corn Delite Pizza (Small)"
      if (size && norm(size).startsWith(norm(name))) push(size, '', sum(r)); else push(name, size, sum(r));
    }
    out.total = total;
    return out;
  }

  /* ---------- the sums ---------- */

  function usage(state, sales) {      // -> { itemId: { qty, from: [{ name, size, sold, qty }] } }
    const byId = new Map(state.recipes.map(r => [r.id, r])), out = {};
    for (const s of sales || []) {
      const r = byId.get(s.recipe);
      if (!r) continue;
      const k = Math.min(s.size || 0, r.sizes.length - 1);
      for (const l of r.uses[k] || []) {
        const o = out[l.item] || (out[l.item] = { qty: 0, from: [] }), q = round(l.qty * s.qty);
        o.qty = round(o.qty + q);
        o.from.push({ name: r.name, size: r.sizes.length > 1 ? r.sizes[k] : '', sold: s.qty, each: l.qty, qty: q });
      }
    }
    return out;
  }

  // What rejected things take off the stock: whole dishes through their recipe, stock items as they are
  function wasted(state, rejected) {
    const list = rejected || [], out = usage(state, list.filter(x => x.recipe));
    for (const x of list.filter(x => x.item)) {
      const o = out[x.item] || (out[x.item] = { qty: 0, from: [] }), i = state.items.find(y => y.id === x.item);
      o.qty = round(o.qty + x.qty); o.from.push({ name: i ? i.name : x.item, size: '', sold: x.qty, each: 1, qty: x.qty });
    }
    return out;
  }

  // The report's lines -> what sold, plus the questions only a person can answer.
  // Answers are kept in state.aliases, so each question is asked once.
  function resolve(state, lines) {
    const match = makeMatcher(state), sales = [], ask = [], left = [];
    for (const l of splitExtras(lines)) {
      const known = (state.aliases || {})[norm(l.name)];
      if (known && known.skip) { left.push({ name: l.name, qty: l.qty }); continue; }
      const m = match(l.name, l.size);
      if (!m.recipe || !m.sure) ask.push({ kind: 'dish', name: l.name, qty: l.qty, guess: m.recipe });
      else if (m.size == null) ask.push({ kind: 'size', name: l.name, qty: l.qty, recipe: m.recipe });
      else addSale(sales, m.recipe, m.size, l.qty);
    }
    return { sales, ask, left };
  }
  function addSale(sales, recipe, size, qty) {
    const o = sales.find(s => s.recipe === recipe && s.size === size);
    if (o) o.qty = round(o.qty + qty); else sales.push({ recipe, size, qty });
  }

  const listed = state => state.items.filter(i => !i.off);
  // The last day before `date` that was calculated but whose actual remaining was never typed in
  function pending(state, branch, date) {
    const days = state.days[branch] || {}, d = Object.keys(days).filter(x => x < date && days[x].closing).sort().pop();
    return d && !counted(days[d]) ? d : null;
  }
  const counted = day => !!day.left && Object.keys(day.left).length > 0;
  const begun = x => !!(x.closing || x.opened);
  // The actual remaining of the last day worked on is what is available on `date`
  function carry(state, branch, date) {
    const days = state.days[branch] || {}, d = Object.keys(days).filter(x => x < date && begun(days[x])).sort().pop();
    return d && counted(days[d]) ? { date: d, left: days[d].left } : null;
  }
  // An actual remaining was corrected after the next day had started: amounts that were filled in from it follow.
  // Amounts typed by hand stay. Returns the day that changed, or null.
  function follow(state, branch, date) {
    const days = state.days[branch] || {}, d = Object.keys(days).filter(x => x > date && begun(days[x])).sort()[0], left = (days[date] || {}).left || {};
    if (!d || !days[d].auto) return null;
    const ids = Object.keys(days[d].auto).filter(id => isNum(left[id]) && days[d].avail[id] !== left[id]);
    ids.forEach(id => { days[d].avail[id] = left[id]; });
    return ids.length ? d : null;
  }
  // available + new - used - rejected = closing, for every item on the list
  function calculate(state, day) {
    const u = usage(state, day.sales), w = wasted(state, day.rejected), closing = {}, used = {}, rej = {};
    for (const i of listed(state)) {
      const q = u[i.id] ? u[i.id].qty : 0, x = w[i.id] ? w[i.id].qty : 0;
      if (q) used[i.id] = q;
      if (x) rej[i.id] = x;
      closing[i.id] = round((day.avail[i.id] || 0) + (day.add[i.id] || 0) - q - x);
    }
    return { closing, used, rej };
  }
  // One row per item, ready for the screen and for Excel. out = used + rejected, closing = what should remain,
  // left = what was really there, gap = left - closing.
  function table(state, branch, date) {
    const day = (state.days[branch] || {})[date] || {}, n = (o, id) => (o && isNum(o[id]) ? o[id] : null), from = begun(day) ? null : carry(state, branch, date);
    return listed(state).map(item => {
      const id = item.id, typed = n(day.avail, id), auto = typed == null && from ? n(from.left, id) : null, avail = typed == null ? auto : typed;
      const add = n(day.add, id), closing = n(day.closing, id), left = n(day.left, id), used = n(day.used, id) || 0, rejected = n(day.rej, id) || 0;
      return { item, avail, auto: auto != null, add, total: avail == null && add == null ? null : round((avail || 0) + (add || 0)), used, rejected, out: round(used + rejected), closing, left, gap: left != null && closing != null ? round(left - closing) : null };
    });
  }

  // A GitHub release -> { version, url, sha256, notes } if it is newer than `now` and has an APK
  function newer(release, now) {
    const v = t => { const m = String(t || '').match(/^v?(\d+)\.(\d+)\.(\d+)$/); return m && m.slice(1).map(Number); };
    const a = v(release.tag_name), b = v(now), apk = (release.assets || []).find(x => /\.apk$/.test(x.name));
    if (!a || !b || !apk || release.draft || release.prerelease) return null;
    const d = [0, 1, 2].map(i => a[i] - b[i]).find(x => x) || 0;
    if (d <= 0) return null;
    return { version: a.join('.'), url: apk.browser_download_url, sha256: String(apk.digest || '').replace(/^sha256:/, ''), notes: String(release.body || '').split(/\r?\n/).map(l => l.replace(/^\s*[-*#]+\s*/, '').trim()).filter(Boolean).slice(0, 12) };
  }

  const api = { newer, norm, toNum, round, slug, amountIn, isTracker, parseTracker, mergeRecipes, isStock, findColumns, describe, parseSales, salesMeta, splitExtras, makeMatcher, usage, wasted, resolve, addSale, listed, pending, counted, carry, follow, calculate, table };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
