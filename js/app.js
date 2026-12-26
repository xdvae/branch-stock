(function () {
  'use strict';
  const C = Core, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => (n == null ? '' : n.toLocaleString('en-IN', { maximumFractionDigits: 2 }));
  const plural = (n, w, p) => `${num(n)} ${n === 1 ? w : p || w + 's'}`;
  const main = $('#main'), dlg = $('#dlg');
  const svg = (p, c = '') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = { check: svg('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.6"/>'), up: c => svg('<path d="M12 16V4m0 0L7 9m5-5l5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>', c), down: svg('<path d="M12 4v12m0 0l-5-5m5 5l5-5M4 20h16"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), gear: svg('<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>'), menu: svg('<path d="M6 4h12v16H6zM9.5 9h5M9.5 13h5"/>'), hist: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), cal: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4m8-4v4"/>') };

  /* ---------- saving: this browser, IndexedDB ---------- */
  const db = new Promise((ok, no) => {
    const r = indexedDB.open('branch-stock', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const store = async (mode, f) => {
    const d = await db;
    return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
  };
  const KEY = 'state-2', other = 'BroadcastChannel' in window ? new BroadcastChannel('branch-stock') : null;
  let S, copies = [];
  async function save() {
    try { await store('readwrite', s => s.put(S, KEY)); if (other) other.postMessage(1); }
    catch (e) { console.error(e); toast('Could not save on this device. Download a backup from Settings now.'); }
  }
  if (other) other.onmessage = async () => { S = (await store('readonly', s => s.get(KEY))) || S; if (!dlg.open) render(); };
  let tt;
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 4000); }

  /* ---------- dates and lookups ---------- */
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const shift = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(new Date());
  const long = s => toDate(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const short = s => toDate(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const recipe = id => S.recipes.find(r => r.id === id);
  const item = id => S.items.find(i => i.id === id) || { id, name: id, unit: '' };
  const amt = (id, q) => `${num(q)} ${esc(item(id).unit)}`;
  const uses = u => (u.length ? u.map(l => `${esc(item(l.item).name)} ${amt(l.item, l.qty)}`).join(', ') : 'nothing');
  const usesText = (sizes, u) => (sizes.length > 1 ? sizes.map((s, k) => `<b>${s}:</b> ${uses(u[k])}`).join('<br>') : uses(u[0]));
  const days = () => (S.days[S.branch] = S.days[S.branch] || {});
  const peek = d => days()[d] || { avail: {}, add: {}, sales: [] };
  const dayOf = d => (days()[d] = days()[d] || { avail: {}, add: {}, sales: [] });
  const branchName = () => (S.branches.find(b => b.id === S.branch) || {}).name || '';
  const soldQty = d => (d.count != null ? d.count : C.round((d.sales || []).reduce((s, x) => s + x.qty, 0)));

  /* ---------- where we are ---------- */
  const ui = { date: today(), q: '', only: 'all', find: '' };
  const route = () => { const [, page, a, b] = location.hash.split('/'); return { page: page || 'home', a, b }; };
  const go = (d, step) => { const h = `#/day/${d}${step ? '/' + step : ''}`; if (location.hash === h) render(); else location.hash = h; };
  // 1 opening stock, 2 sold, 3 remaining: the furthest a day has got
  const reached = d => { const x = peek(d); return x.closing ? 3 : x.opened ? 2 : 1; };

  function render() {
    if (!S) return;
    const act = document.activeElement, key = act && act.dataset ? act.dataset.k : null, r = route();
    if ((r.page === 'day' || r.page === 'history') && !S.branches.some(b => b.id === S.branch)) { location.replace('#/'); return; }
    topBar(r.page);
    if (r.page === 'history') historyPage(); else if (r.page === 'menu') menuPage(); else if (r.page === 'settings') settingsPage(); else if (r.page !== 'day') homePage();
    else {
      if (/^\d{4}-\d\d-\d\d$/.test(r.a)) ui.date = r.a;
      const max = reached(ui.date), step = Math.min(+r.b || max, max);
      main.innerHTML = dayBar() + stepBar(step, max) + [openingStep, soldStep, closingStep][step - 1](ui.date);
      if (step !== 2) paintProgress(); if (step === 2 && ui.hand) paintHand();
    }
    if (key) { const el = $(`[data-k="${CSS.escape(key)}"]`); if (el) { el.focus(); if (el.select && el.type !== 'search') el.select(); } }
  }

  // Home is the list of branches. Inside a branch, the bar shows which one and the way back.
  function topBar(page) {
    const a = (to, icon, t) => `<a class="ic" href="#/${to}" ${page === to ? 'aria-current="page"' : ''}>${icon}<span>${t}</span></a>`;
    $('#top').innerHTML = page === 'day' || page === 'history'
      ? `<a class="back" href="#/${page === 'history' ? 'day/' + ui.date : ''}" aria-label="${page === 'history' ? 'Back to the day' : 'All branches'}">${I.back}</a><b class="title">${esc(branchName())}</b><nav>${a('history', I.hist, 'History')}</nav>`
      : page === 'home' ? `<b class="title">Branch Stock</b><nav>${a('menu', I.menu, 'Menu')}${a('settings', I.gear, 'Settings')}</nav>`
      : `<a class="back" href="#/" aria-label="All branches">${I.back}</a><b class="title">${page === 'menu' ? 'Menu' : 'Settings'}</b>`;
  }

  // Once there is work to lose, ask for an export once a week
  const oldBackup = () => Object.values(S.days).some(b => Object.values(b).some(x => x.closing)) && (!S.lastBackup || S.lastBackup <= shift(today(), -7));
  function homePage() {
    const t = today();
    main.innerHTML = `<div class="head first"><div><h1>Branches</h1><p>${long(t)}</p></div></div>
      ${S.branches.length ? `<ul class="branches">${S.branches.map(b => {
      const x = (S.days[b.id] || {})[t] || {}, miss = C.table(S, b.id, t).filter(r => r.gap < 0).length, late = C.pending(S, b.id, t);
      const state = C.counted(x) ? ['ok', 'Checked today'] : x.closing ? ['wait', 'Enter actual remaining'] : x.opened ? ['wait', 'Add what sold'] : Object.keys(x.avail || {}).length ? ['wait', 'Opening stock started'] : late ? ['wait', `Enter actual remaining for ${short(late)}`] : ['', 'Not started today'];
      return `<li><button data-open="${b.id}"><span class="who"><b>${esc(b.name)}</b><span class="st ${state[0]}">${state[1]}</span></span>${miss ? `<span class="tag bad">${miss} missing</span>` : ''}${I.next}</button></li>`;
    }).join('')}</ul>` : '<p class="soft" style="margin-bottom:14px">Add your first branch to begin. The menu and items are already in.</p>'}
      <button class="btn add ${S.branches.length ? '' : 'main'}" data-a="add-branch">${I.plus}Add a branch</button>
      ${S.branches.length ? '' : '<p class="or"><button class="link" data-a="restore">Import a file exported earlier</button></p>'}
      ${oldBackup() ? `<div class="note row" style="margin-top:22px"><p>${S.lastBackup ? `Last export of the menu and data: <b>${short(S.lastBackup)}</b>.` : 'The menu and data are only on this phone.'} Export a copy to keep safe.</p><button class="btn push" data-a="backup">Export</button></div>` : ''}
      ${update.found ? `<div class="note good row" style="margin-top:22px"><p><b>Version ${esc(update.found.version)} is ready.</b></p><button class="btn push" data-a="see-update">See update</button></div>` : ''}`;
  }

  function dayBar() {
    const mon = shift(ui.date, -((toDate(ui.date).getDay() + 6) % 7)), t = today();
    return `<div class="days" role="group" aria-label="Day"><button class="ar" data-day="${shift(ui.date, -7)}" aria-label="Week before">‹</button>${Array.from({ length: 7 }, (_, i) => shift(mon, i)).map(d =>
      `<button data-day="${d}" aria-pressed="${d === ui.date}" aria-label="${long(d)}${C.counted(peek(d)) ? ', checked' : ''}"><span class="d">${d === t ? 'Today' : toDate(d).toLocaleDateString('en-IN', { weekday: 'short' })}</span><span class="n">${toDate(d).getDate()}</span><span class="s">${C.counted(peek(d)) ? I.check : ''}</span></button>`).join('')}
      <button class="ar" data-day="${shift(ui.date, 7)}" aria-label="Week after">›</button><label class="cal" title="Pick a date">${I.cal}<input type="date" id="pick" value="${ui.date}" aria-label="Pick a date"></label></div>`;
  }
  function stepBar(step, max) {
    return `<ol class="steps">${['Opening stock', 'Sold', 'Remaining'].map((t, i) => { const n = i + 1, done = n < max || C.counted(peek(ui.date)); return `<li class="${n === step ? 'on' : done ? 'done' : ''}"><button data-step="${n}" ${n > max ? 'disabled' : ''} ${n === step ? 'aria-current="step"' : ''}><i>${done && n !== step ? I.check : n}</i>${t}</button></li>`; }).join('')}</ol>`;
  }

  /* ---------- 1. opening stock ---------- */
  const signed = n => (n > 0 ? '+' : '-') + num(Math.abs(n));
  const gapText = (gap, unit) => (gap === 0 ? '<span class="gap soft">Matches</span>' : `<span class="gap ${gap < 0 ? 'red' : 'green'}">${signed(gap)} ${esc(unit)} ${gap < 0 ? 'missing' : 'extra'}</span>`);
  // What was really left against what should be left: missing in red, extra in green
  function matchCard(d) {
    const rows = C.table(S, S.branch, d).filter(r => r.gap != null); if (!rows.length) return '';
    const miss = rows.filter(r => r.gap < 0), more = rows.filter(r => r.gap > 0), list = (l, c) => `<ul>${l.map(r => `<li><span>${esc(r.item.name)}</span><b class="${c}">${signed(r.gap)} ${esc(r.item.unit)}</b></li>`).join('')}</ul>`;
    return `<section class="card match"><h2>${miss.length || more.length ? 'Difference' : 'Everything matches so far'}</h2>
      ${miss.length ? `<h3 class="red">${miss.length} missing</h3>${list(miss, 'red')}` : ''}${more.length ? `<h3 class="green">${more.length} extra</h3>${list(more, 'green')}` : ''}</section>`;
  }
  // One box to type an amount in. Shared by available, new stock and actual remaining.
  const box = (f, r, label, hint) => `<input data-f="${f}" data-i="${r.item.id}" data-k="${f}-${r.item.id}" value="${r[f] == null ? '' : r[f]}" data-calc="${r.item.unit}" placeholder="${hint}" inputmode="tel" autocomplete="off" enterkeyhint="next" aria-label="${esc(r.item.name)}, ${label}">`;
  function openingStep(d) {
    const rows = C.table(S, S.branch, d), late = C.pending(S, S.branch, d), from = rows.some(r => r.auto) && C.carry(S, S.branch, d);
    return `<div class="head"><div><h1>${long(d)}</h1><p>${from ? `Available is filled in from the actual remaining of <b>${short(from.date)}</b>. Change anything you like, and add new stock.` : 'Type what is available, and any new stock that came in.'}</p></div></div>
      ${late ? `<div class="note row"><p>The actual remaining for <b>${short(late)}</b> isn't entered yet. Enter it and Available here fills itself in.</p><button class="btn push" data-day="${late}">Enter it</button></div>` : ''}
      <div class="sheet"><table><thead><tr><th>Item</th><th>Available</th><th>New stock</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.item.name)}</b> <span class="unit">${esc(r.item.unit)}</span></td><td>${box('avail', r, 'available', '0')}</td><td>${box('add', r, 'new stock', '0')}</td></tr>`).join('')}</tbody></table></div>
      <div class="act"><span id="count"></span><div class="meter"><span id="bar"></span></div><button class="btn main big" data-a="calculate">Calculate</button></div>`;
  }
  function paintProgress() {
    const f = $('[data-f=left]') ? 'left' : 'avail', l = C.table(S, S.branch, ui.date), n = l.filter(r => r[f] != null).length;
    $('#count').textContent = `${n} of ${l.length} entered`; $('#bar').style.width = `${100 * n / l.length}%`;
  }

  /* ---------- 2. sold ---------- */
  function soldStep(d) {
    const day = peek(d);
    if (day.lines) return questions(day);
    if (ui.hand) return `<div class="head"><div><h1>What sold on ${short(d)}</h1><p>Type how many of each dish were sold.</p></div><button class="link push" data-a="report">Upload the report instead</button></div>
      <input type="search" id="find" data-k="find" placeholder="Find a dish" value="${esc(ui.find)}" aria-label="Find a dish" style="width:100%;margin-bottom:14px"><div id="hand"></div>
      <div class="act"><span id="handsum"></span><button class="btn main big" data-a="close-day">Show what should remain</button></div>`;
    return `<div class="head"><div><h1>What sold on ${short(d)}</h1><p>The app takes the ingredients of every dish sold off your stock.</p></div></div>
      ${day.sales.length ? `<div class="note good"><h3>${plural(soldQty(day), 'item')} sold is already in</h3><p>Uploading another report replaces it.</p></div>` : ''}
      <div class="up" id="drop">${I.up('big')}<h2>Upload the sold report</h2><p class="soft">The Excel file from the billing system. Drop it here or choose it.</p><button class="btn main big" data-a="upload">Choose file</button></div>
      <p class="or"><button class="link" data-a="hand">${day.sales.length ? 'Change the amounts by hand' : 'No report? Type the amounts by hand'}</button></p>
      ${day.sales.length ? '<div class="act"><span></span><button class="btn main big" data-a="close-day">Show what should remain</button></div>' : ''}`;
  }

  // Things the report leaves out. Asked once; the answer is kept for every later report.
  let answers = {};
  function questions(day) {
    const { ask } = C.resolve(S, day.lines);
    const chip = (n, v, t, sub) => `<button data-ans="${n}" data-v="${v}" aria-pressed="${answers[ask[n].name] === v}">${t}${sub ? `<small>${sub}</small>` : ''}</button>`;
    return `<div class="head"><div><h1>${plural(ask.length, 'quick question')}</h1><p>The report doesn't say. Answer once and it is remembered for next time.</p></div></div>
      <div class="sheet">${ask.map((q, n) => {
      if (q.kind === 'size') { const r = recipe(q.recipe); return `<div class="ask"><p><b>${esc(q.name)}</b> <span class="soft">${num(q.qty)} sold. Which size?</span></p><div class="chips">${r.sizes.map((s, k) => chip(n, String(k), s, uses(r.uses[k]))).join('')}</div></div>`; }
      return `<div class="ask"><p><b>${esc(q.name)}</b> <span class="soft">${num(q.qty)} sold. This name isn't on the menu. Which dish is it?</span></p><div class="chips"><select data-dish="${n}" aria-label="Dish"><option value="">Choose a dish</option>${dishOptions(answers[q.name] || q.guess)}</select>${chip(n, '-', 'Not on the menu', 'Leave it out')}</div></div>`;
    }).join('')}</div>
      <div class="act"><button class="link" data-a="drop-report">Cancel this report</button><button class="btn main big" data-a="answered">Show what should remain</button></div>`;
  }
  const dishOptions = sel => { let g = null, o = ''; for (const r of S.recipes) { if (r.category !== g) { if (g !== null) o += '</optgroup>'; g = r.category; o += `<optgroup label="${esc(g || 'Other')}">`; } o += `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`; } return o + '</optgroup>'; };

  function paintHand() {
    const day = peek(ui.date), q = C.norm(ui.find), sold = (r, k) => (day.sales.find(s => s.recipe === r.id && s.size === k) || {}).qty, cats = new Map();
    S.recipes.filter(r => !q || C.norm(r.name).includes(q)).forEach(r => cats.set(r.category, (cats.get(r.category) || []).concat(r)));
    $('#hand').innerHTML = [...cats].map(([c, l]) => `<h3 class="cat">${esc(c)}</h3><div class="sheet"><table><tbody>${l.flatMap(r => r.sizes.map((s, k) => `<tr><td>${k ? '' : `<b>${esc(r.name)}</b>`}</td><td class="soft">${r.sizes.length > 1 ? s : ''}</td><td style="width:120px"><input data-sold="${r.id}" data-z="${k}" data-k="h-${r.id}-${k}" data-calc="pcs" inputmode="tel" placeholder="0" value="${sold(r, k) || ''}" aria-label="${esc(r.name)} ${r.sizes.length > 1 ? s : ''}, sold"></td></tr>`)).join('')}</tbody></table></div>`).join('') || '<p>No dish matches.</p>';
    $('#handsum').textContent = `${num(soldQty(day))} sold`;
  }

  /* ---------- 3. what should remain, and what really does ---------- */
  function closingStep(d) {
    const day = peek(d), rows = C.table(S, S.branch, d), below = rows.filter(r => r.closing < 0);
    const now = C.calculate(S, day), stale = rows.some(r => (now.used[r.item.id] || 0) !== r.used || (now.rej[r.item.id] || 0) !== r.rejected), rejd = day.rejected || [], back = rejd.filter(x => x.recipe);
    const none = [...new Set(day.sales.concat(back).map(s => recipe(s.recipe)).filter(r => r && !r.uses.flat().length).map(r => r.name))];
    const doubt = day.sales.concat(back.filter(x => !day.sales.some(y => y.recipe === x.recipe))).map(x => [recipe(x.recipe), x.qty]).filter(x => x[0] && x[0].check);
    const off = [...Object.entries(C.usage(S, day.sales)), ...Object.entries(C.wasted(S, back))].filter(([id]) => item(id).off);
    return `<div class="head"><div><h1>Remaining, ${short(d)}</h1><p>${plural(soldQty(day), 'item')} sold. ${day.blind ? 'The report has no branch or date inside, so make sure it was the right file.' : "Type what is really there. It saves as you type, and you can do it the next morning."}</p></div></div>
      ${(day.warn || []).map(w => `<div class="note"><p>${esc(w)}</p></div>`).join('')}
      ${stale ? '<div class="note row"><p>The menu has changed since this was calculated.</p><button class="btn push" data-a="close-day">Calculate again</button></div>' : ''}
      ${doubt.length ? `<div class="card doubt"><h3>${plural(doubt.length, 'recipe')} to confirm</h3><p class="soft">These were sold or rejected, but their recipe looks incomplete. Until you confirm, what should remain can be wrong.</p>${doubt.map(([r, q]) => `<div><p><b>${esc(r.name)}</b> <span class="soft">${num(q)} sold. Now takes: ${uses(r.uses.flat().length ? r.uses[0] : [])}</span></p>${checkNote(r)}</div>`).join('')}</div>` : ''}
      ${below.length ? `<div class="note bad"><h3 class="red">${plural(below.length, 'item')} below zero</h3><p>The dishes sold need more than there was. Check the count, the new stock, or the recipe.</p></div>` : ''}
      <section class="card row rejbar"><div><b>Rejected</b><p class="soft">${rejd.length ? rejText(rejd) : 'Nothing'}</p></div><button class="btn push" data-a="rejected">${rejd.length ? 'Edit' : 'Add'}</button></section>
      <div class="sheet check"><table><thead><tr><th>Item</th><th class="lg">Available</th><th class="lg">New stock</th><th class="lg">Total</th><th>Used</th><th>Should remain</th><th>Actual remaining</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.item.name)}</b> <span class="unit">${esc(r.item.unit)}</span><span data-gap="${r.item.id}">${r.gap == null ? '' : gapText(r.gap, r.item.unit)}</span></td><td class="lg">${num(r.avail || 0)}</td><td class="lg">${r.add ? num(r.add) : '<span class="soft">0</span>'}</td><td class="lg">${num(r.total || 0)}</td>
        <td>${r.out ? `<button class="usedbtn" data-used="${r.item.id}" aria-label="${num(r.out)} used, show dishes">${num(r.out)}</button>${r.rejected ? `<small class="amber rejn">${num(r.rejected)} rejected</small>` : ''}` : '<span class="soft">0</span>'}</td><td class="close ${r.closing < 0 ? 'red' : ''}">${num(r.closing)}</td><td>${box('left', r, 'actual remaining', '')}</td></tr>`).join('')}</tbody></table></div>
      <div id="match">${matchCard(d)}</div>
      ${none.length ? `<details class="card"><summary>${plural(none.length, 'dish', 'dishes')} with no recipe</summary><p>Nothing was taken off the stock for: ${none.map(esc).join(', ')}. Add ingredients under Menu.</p></details>` : ''}
      ${off.length ? `<details class="card"><summary>Also used, but not on your list</summary><p>${off.map(([id, u]) => `${esc(item(id).name)} ${amt(id, u.qty)}`).join(', ')}. You can add these to the list under Settings.</p></details>` : ''}
      <div class="act"><span id="count"></span><div class="meter"><span id="bar"></span></div><button class="btn main big" data-a="excel">${I.down}Download Excel</button></div>`;
  }

  /* ---------- history ---------- */
  function historyPage() {
    const all = Object.keys(days()).filter(d => peek(d).closing || Object.keys(peek(d).avail).length).sort().reverse();
    main.innerHTML = `<h1 class="vh">History</h1>${all.length ? `<div class="sheet"><ul class="list">${all.map(d => {
      const x = peek(d), rows = C.table(S, S.branch, d), miss = rows.filter(r => r.gap < 0).length, more = rows.filter(r => r.gap > 0).length;
      return `<li><a class="day" href="#/day/${d}"><b>${long(d)}</b><span class="soft">${x.closing ? `${num(soldQty(x))} sold` : ''}</span><span class="push row">${miss ? `<span class="tag bad">${miss} missing</span>` : ''}${more ? `<span class="tag good">${more} extra</span>` : ''}<span class="tag ${C.counted(x) ? '' : 'wait'}">${C.counted(x) ? 'Checked' : x.closing ? 'Not checked yet' : 'Not finished'}</span></span></a></li>`;
    }).join('')}</ul></div>` : '<div class="card"><p>No days yet. Start with today\'s opening stock.</p></div>'}`;
  }

  /* ---------- menu ---------- */
  const noUses = r => !r.uses.flat().length && !r.fine;
  function menuPage() {
    const c = S.recipes.filter(r => r.check).length, n = S.recipes.filter(noUses).length; if (ui.only === 'check' && !c) ui.only = 'all';
    main.innerHTML = `<h1 class="vh">Menu</h1><div class="head first"><div><p>What one of each dish takes off the stock.</p></div><button class="btn push" data-a="new-dish">Add a dish</button></div>
      <div class="row"><input type="search" id="q" data-k="q" placeholder="Search dishes or ingredients" value="${esc(ui.q)}" aria-label="Search" style="flex:1 1 260px"><select id="only" data-k="only" aria-label="Show"><option value="all">All ${S.recipes.length} dishes</option><option value="check" ${ui.only === 'check' ? 'selected' : ''}>Please check (${c})</option><option value="none" ${ui.only === 'none' ? 'selected' : ''}>No ingredients (${n})</option></select></div><div id="menu"></div>`;
    paintMenu();
  }
  const checkNote = r => `${r.check ? `<div class="note"><p>${esc(r.check.why)}${r.check.uses ? `<br><b>Suggested:</b> ${usesText(r.check.sizes, r.check.uses)}` : ''}</p><div class="row" style="margin-top:8px">${r.check.uses ? `<button class="btn" data-accept="${r.id}">Use suggestion</button>` : `<button class="btn" data-dishedit="${r.id}">Edit amounts</button>`}<button class="link" data-keep="${r.id}">It's right as it is</button></div></div>` : ''}`;
  function paintMenu() {
    const q = C.norm(ui.q), cats = new Map();
    S.recipes.filter(r => (ui.only === 'all' || (ui.only === 'check' ? r.check : noUses(r))) && (!q || C.norm(r.name + ' ' + r.uses.flat().map(l => item(l.item).name).join(' ')).includes(q))).forEach(r => cats.set(r.category, (cats.get(r.category) || []).concat(r)));
    $('#menu').innerHTML = [...cats].map(([c, l]) => `<h3 class="cat">${esc(c || 'Other')}</h3><div class="sheet"><ul class="list">${l.map(r => `<li class="dish"><b>${esc(r.name)}</b><span class="uses ${r.uses.flat().length ? '' : 'soft'}">${r.uses.flat().length ? usesText(r.sizes, r.uses) : 'No ingredients'}</span><button class="link" data-dishedit="${r.id}" aria-label="Edit ${esc(r.name)}">Edit</button>
      ${checkNote(r)}</li>`).join('')}</ul></div>`).join('') || '<p style="margin-top:20px">No dish matches.</p>';
  }

  /* ---------- settings ---------- */
  function settingsPage() {
    main.innerHTML = `<h1 class="vh">Settings</h1>
      <section><h2>App updates</h2><div class="card" style="margin-top:12px" id="updates">${updateCard()}</div></section>
      <section class="block"><h2>Export menu and data</h2><div class="card" style="margin-top:12px"><p>One file with the whole menu, items, branches and every day. Keep it somewhere safe, like Google Drive or WhatsApp. If the app is ever deleted, import the file and everything is back.</p><div class="row" style="margin-top:14px"><button class="btn main" data-a="backup">Export</button><button class="btn" data-a="restore">Import</button><span class="soft">${S.lastBackup ? `Last export: ${short(S.lastBackup)}` : 'Not exported yet'}</span></div>
        ${copies.length ? `<details style="margin-top:16px"><summary>Copies the app made by itself</summary>${copies.map((c, n) => `<div class="row" style="margin-top:10px"><span>${esc(c.label)}, ${short(c.date)}</span><button class="link push" data-copy="${n}">Go back to this</button></div>`).join('')}</details>` : ''}</div></section>
      <section class="block"><h2>Branches</h2><div class="sheet"><ul class="list">${S.branches.map(b => `<li class="row"><b>${esc(b.name)}</b><button class="link push" data-ren="${b.id}">Rename</button><button class="link danger" data-delb="${b.id}">Delete</button></li>`).join('') || '<li class="soft">No branches yet.</li>'}</ul></div><p style="margin-top:12px"><button class="btn" data-a="add-branch">Add a branch</button></p></section>
      <section class="block"><h2>Items to count every day</h2><div class="sheet"><ul class="list">${S.items.map(i => `<li class="row"><label class="row" style="flex:1"><input type="checkbox" data-on="${i.id}" data-k="on-${i.id}" ${i.off ? '' : 'checked'} style="width:22px;min-height:22px;accent-color:var(--green)"> <span>${esc(i.name)} <span class="unit">${esc(i.unit)}</span></span></label><button class="link" data-itemedit="${i.id}" aria-label="Edit ${esc(i.name)}">Edit</button></li>`).join('')}</ul></div><p style="margin-top:12px"><button class="btn" data-a="new-item">Add an item</button></p></section>
      <section class="block"><h2>Menu file and remembered answers</h2><div class="card row"><button class="btn" data-a="menu-file">Update menu from her tracker file</button><button class="btn" data-a="forget">Ask me the report questions again</button></div></section>`;
  }

  /* ---------- dialogs ---------- */
  let onOk = null, draft = null;
  function show(html, wide, ok) { dlg.className = wide ? 'wide' : ''; dlg.innerHTML = `<form method="dialog" novalidate>${html}</form>`; onOk = ok; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  const close = () => { onOk = null; dlg.close(); };
  const foot = (label, cancel = 'Cancel') => `<div class="df"><button class="btn main" type="submit">${label}</button><button class="btn" type="button" data-a="cancel">${cancel}</button></div>`;
  dlg.addEventListener('submit', e => { e.preventDefault(); if (onOk) onOk(); });
  function ask(title, text, label, fn, cancel) { show(`<div class="dh"><h2>${title}</h2><p>${text}</p></div>${foot(label, cancel)}`, false, () => { close(); fn(); }); }
  function askName(title, value, label, fn) {
    show(`<div class="dh"><h2>${title}</h2></div><div class="db"><label class="f">Name<input id="nm" value="${esc(value)}" autocomplete="off"></label></div>${foot(label)}`, false, () => { const v = $('#nm').value.trim(); if (!v) return $('#nm').focus(); close(); fn(v); });
    $('#nm').focus();
  }
  function addBranch() { askName('Add a branch', '', 'Add branch', v => { const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); S.branches.push({ id, name: v }); S.branch = id; ui.date = today(); save(); go(ui.date); }); }

  function editDish(id) {
    const r = id ? recipe(id) : { name: '', category: '', sizes: ['Half', 'Full'], uses: [[], []] }, q = (k, i) => ((r.uses[k] || []).find(l => l.item === i) || {}).qty;
    draft = { id, sizes: r.sizes.slice(), lines: [...new Set(r.uses.flat().map(l => l.item))].map(i => ({ item: i, q: r.sizes.map((_, k) => q(k, i)) })) };
    show(`<div class="dh"><h2>${id ? 'Edit dish' : 'Add a dish'}</h2>${r.offer ? `<p class="soft">${esc(r.offer)}</p>` : ''}</div><div class="db"><label class="f">Name<input id="rn" value="${esc(r.name)}"></label>
      <label class="f">Category<input id="rc" list="cats" value="${esc(r.category)}"><datalist id="cats">${[...new Set(S.recipes.map(x => x.category))].map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <label class="f">Sizes<select id="rz">${[['Half', 'Full'], ['Small', 'Large'], ['Medium', 'Large'], ['One size']].map(z => `<option ${z.join() === r.sizes.join() ? 'selected' : ''} value="${z.join()}">${z.join(' and ')}</option>`).join('')}</select></label>
      <div id="ings" style="display:grid;gap:8px"></div><div class="row"><button type="button" class="btn" data-a="add-line">Add ingredient</button>${id ? '<button type="button" class="link danger push" data-a="del-dish">Delete dish</button>' : ''}</div></div>${foot('Save dish')}`, true, () => {
      const name = $('#rn').value.trim(); if (!name) return $('#rn').focus();
      const o = id ? r : { id: 'U-' + Date.now().toString(36), sub: '', offer: '' };
      Object.assign(o, { name, category: $('#rc').value.trim() || 'Other', sizes: draft.sizes, uses: draft.sizes.map((_, k) => draft.lines.filter(l => l.item && l.q[k] > 0).map(l => ({ item: l.item, qty: l.q[k] }))) }); delete o.check;
      if (!id) S.recipes.push(o); close(); save(); render(); toast('Dish saved.');
    });
    paintIngs();
  }
  function paintIngs() {
    const one = draft.sizes.length === 1;
    $('#ings').innerHTML = `<div class="ing ${one ? 'one' : ''} soft"><span>Ingredient</span>${draft.sizes.map(s => `<span>${one ? 'Amount' : s}</span>`).join('')}<span></span></div>` + draft.lines.map((l, n) => `<div class="ing ${one ? 'one' : ''}" data-l="${n}"><select class="li" aria-label="Ingredient"><option value="">Choose</option>${S.items.map(i => `<option value="${i.id}" ${i.id === l.item ? 'selected' : ''}>${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select>${draft.sizes.map((s, k) => `<input class="lq" data-s="${k}" data-calc="${esc(item(l.item).unit)}" inputmode="decimal" value="${l.q[k] == null ? '' : l.q[k]}" aria-label="${s} amount">`).join('')}<button type="button" class="x" data-delline="${n}" aria-label="Remove ingredient">×</button></div>`).join('');
  }
  function editItem(id) {
    const i = id ? item(id) : { name: '', unit: 'g' }, used = id && S.recipes.some(r => r.uses.flat().some(l => l.item === id));
    show(`<div class="dh"><h2>${id ? 'Edit item' : 'Add an item'}</h2></div><div class="db"><label class="f">Name<input id="in" value="${esc(i.name)}"></label><label class="f">Counted in<select id="iu">${[['g', 'grams'], ['ml', 'ml'], ['pcs', 'pieces']].map(([u, t]) => `<option value="${u}" ${u === i.unit ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${id && !used ? '<div><button type="button" class="link danger" data-a="del-item">Delete item</button></div>' : ''}</div>${foot('Save item')}`, false, () => {
      const name = $('#in').value.trim(); if (!name) return $('#in').focus();
      if (id) Object.assign(i, { name, unit: $('#iu').value });
      else { let n = C.slug(name) || 'item'; while (S.items.some(x => x.id === n)) n += '-2'; S.items.push({ id: n, name, unit: $('#iu').value }); }
      close(); save(); render();
    });
    draft = { id };
  }

  /* ---------- the day's work ---------- */
  // Works out and stores the closing. Called again whenever a finished day is changed.
  function finish(d) { const day = dayOf(d); Object.assign(day, C.calculate(S, day)); }
  function closeDay(fresh) {
    const d = ui.date, day = dayOf(d);
    const run = () => { finish(d); ui.hand = false; save(); go(d, 3); scrollTo(0, 0); };
    const next = () => (day.rejected || (day.closing && !fresh) ? run() : askRejected(run));
    if (!day.sales.length) return ask('Nothing sold on this day?', 'No sold items are entered, so what should remain will be the same as the total.', 'Yes, nothing sold', next, 'Go back');
    next();
  }

  /* ---------- rejected: dishes sent back, or stock thrown away ---------- */
  let rej = [], afterRej = null, picks = [];
  function askRejected(then) {
    afterRej = then;
    show(`<div class="dh"><h2>Was anything rejected?</h2><p>Dishes sent back or stock thrown away. It is taken off the stock too.</p></div><div class="df"><button class="btn main" type="button" data-a="rej-yes">Yes, add it</button><button class="btn" type="button" data-a="rej-no">No, nothing</button></div>`);
  }
  function editRejected() {
    rej = (peek(ui.date).rejected || []).map(x => ({ ...x }));
    show(`<div class="dh"><h2>What was rejected?</h2><p class="soft">Add as many as you need. A dish takes its ingredients off the stock.</p></div><div class="db"><div id="rejlist"></div>
      <input type="search" id="rejq" placeholder="Find a stock item or dish" autocomplete="off" aria-label="Find a stock item or dish"><div id="rejres" class="picks"></div></div>${foot('Save')}`, true, () => {
      const bad = rej.findIndex(x => !(x.qty > 0)); if (bad >= 0) { rej.tried = true; paintRej(); $$('[data-rq]')[bad].focus(); return; }
      const then = afterRej; dayOf(ui.date).rejected = rej.slice(); close(); then();
    });
    paintRej(); paintPicks();
  }
  const rejName = x => { if (x.item) return item(x.item).name; const r = recipe(x.recipe); return r ? r.name + (r.sizes.length > 1 ? ` (${r.sizes[x.size]})` : '') : 'Deleted dish'; };
  const rejUnit = x => (x.item ? item(x.item).unit : 'pcs');
  const rejText = l => l.map(x => `${esc(rejName(x))}: ${num(x.qty)}${x.item ? ' ' + esc(rejUnit(x)) : ''}`).join(', ');
  function paintRej() {
    $('#rejlist').innerHTML = rej.map((x, n) => `<div class="rejrow"><span><b>${esc(rejName(x))}</b>${rej.tried && !(x.qty > 0) ? '<small class="red">Type how many</small>' : ''}</span><input data-rq="${n}" data-calc="${esc(rejUnit(x))}" inputmode="tel" autocomplete="off" value="${x.qty == null ? '' : x.qty}" aria-label="${esc(rejName(x))}, how many rejected"><span class="unit">${x.item ? esc(rejUnit(x)) : ''}</span><button type="button" class="x" data-delrej="${n}" aria-label="Remove ${esc(rejName(x))}">×</button></div>`).join('');
  }
  function paintPicks() {
    const q = C.norm($('#rejq').value), hit = t => !q || C.norm(t).includes(q);
    picks = [...C.listed(S).map(i => ({ item: i.id })), ...S.recipes.flatMap(r => r.sizes.map((_, k) => ({ recipe: r.id, size: k })))].filter(x => hit(rejName(x)) && !rej.some(y => y.item === x.item && y.recipe === x.recipe && y.size === x.size));
    $('#rejres').innerHTML = picks.map((x, n) => `<button type="button" data-pick="${n}"><span>${esc(rejName(x))}</span><span class="soft">${x.item ? `Stock, ${esc(rejUnit(x))}` : 'Dish'}</span></button>`).join('') || '<p class="soft">Nothing matches.</p>';
  }

  function calculatePressed() {
    const d = ui.date, day = dayOf(d), rows = C.table(S, S.branch, d), empty = rows.filter(r => r.avail == null).map(r => r.item);
    const next = () => {
      rows.filter(r => r.auto).forEach(r => { day.avail[r.item.id] = r.avail; (day.auto = day.auto || {})[r.item.id] = true; });
      day.opened = true; if (day.closing) finish(d); save(); go(d, day.closing ? 3 : 2); scrollTo(0, 0);
    };
    if (empty.length === rows.length) return toast('Type what is available first.');
    if (empty.length) return ask(`${plural(empty.length, 'item')} not counted`, `${empty.slice(0, 6).map(i => esc(i.name)).join(', ')}${empty.length > 6 ? ` and ${empty.length - 6} more` : ''}. Count ${empty.length === 1 ? 'it' : 'them'} as 0?`, 'Yes, count as 0', () => { empty.forEach(i => { day.avail[i.id] = 0; }); next(); }, 'Go back');
    next();
  }

  async function sheetsOf(file) {
    if (/\.(pdf|jpe?g|png|webp|heic|docx?)$/i.test(file.name)) { toast("Can't read PDFs, photos or Word files. Use the Excel file."); return null; }
    try {
      const buf = await file.arrayBuffer(), wb = /\.csv$/i.test(file.name) ? XLSX.read(new TextDecoder().decode(buf), { type: 'string', raw: true }) : XLSX.read(buf);
      return wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, blankrows: false }));
    } catch (e) { console.error(e); toast(`Couldn't open ${file.name}. Save it again as .xlsx and retry.`); return null; }
  }
  async function readReport(file) {
    const sheets = file && await sheetsOf(file); if (!sheets) return;
    if (sheets.some(C.isStock)) return toast('That is the stock sheet. Choose the sold report, the one with Item Name and Qty.');
    const best = sheets.map(s => ({ sheet: s, rows: C.parseSales(s, S), meta: C.salesMeta(s) })).sort((a, b) => b.rows.length - a.rows.length)[0];
    if (!best || !best.rows.length) return pickColumns(sheets);
    useReport(best);
  }
  // A layout the app has never seen: ask which column is which, once
  function pickColumns(sheets) {
    const sheet = sheets.slice().sort((a, b) => b.length - a.length)[0], x = sheet && C.describe(sheet, S);
    if (!x || x.cols.length < 2) return toast('This file has no table of dishes and amounts.');
    const opts = (sel, none) => `<option value="">${none}</option>${x.cols.map(c => `<option value="${c.k}" ${c.k === sel ? 'selected' : ''}>${esc(c.title || 'Column ' + (c.k + 1))}: ${esc(c.eg.join(', ').slice(0, 60))}</option>`).join('')}`;
    show(`<div class="dh"><h2>This report is a new kind</h2><p>Show the app which column is which. It remembers this for the next file like it.</p></div><div class="db"><label class="f">Dish name<select id="cn">${opts(x.name, 'Choose')}</select></label><label class="f">How many sold<select id="cq">${opts(null, 'Choose')}</select></label><label class="f">Size (half, full), if it has its own column<select id="cs">${opts(null, 'No size column')}</select></label></div>${foot('Read the report')}`, true, () => {
      const n = $('#cn').value, q = $('#cq').value, z = $('#cs').value;
      if (!n) return $('#cn').focus(); if (!q || q === n) { toast('Choose the column with the number sold.'); return $('#cq').focus(); }
      const layout = { name: +n, qty: [+q], size: z ? +z : -1 }, rows = C.parseSales(sheet, S, { ...layout, start: x.start });
      if (!rows.length) return toast('No amounts in that column. Choose another one.');
      (S.layouts = S.layouts || {})[x.key] = layout; close(); save(); useReport({ rows, meta: C.salesMeta(sheet) });
    });
  }
  function useReport(best) {
    const { rows, meta } = best, d = ui.date, br = S.branches.find(b => b.id === S.branch), odd = [];
    const says = meta.outlet || '', same = !says || (br.outlet ? br.outlet === says : ` ${C.norm(says)} `.includes(` ${C.norm(br.name)} `));
    if (!same) odd.push(`It is from <b>${esc(says)}</b>, and you have <b>${esc(br.name)}</b> open.`);
    if (meta.date && meta.date !== d) odd.push(`It is for <b>${long(meta.date)}</b>, and you have <b>${long(d)}</b> open.`);
    const use = () => {
      const day = dayOf(d), sold = C.round(rows.reduce((s, r) => s + r.qty, 0));
      day.lines = rows.map(r => ({ name: r.name, size: r.size, qty: r.qty })); day.warn = []; day.count = sold; day.blind = !meta.date && !says;
      if (rows.total != null && rows.total !== sold) day.warn.push(`The app read ${num(sold)} sold, but the report's own total is ${num(rows.total)}. Something may be missing.`);
      if (meta.to) day.warn.push(`This report runs up to ${long(meta.to)}, so it covers more than one day.`);
      if (says && same) br.outlet = says;
      answers = {}; settle();
    };
    if (odd.length) ask('Is this the right report?', odd.join('<br>'), 'Use it anyway', use, 'Choose another');
    else use();
  }
  // Turn the report into sales once every question has an answer
  function settle() {
    const d = ui.date, day = dayOf(d), r = C.resolve(S, day.lines);
    if (r.ask.length) { save(); ui.hand = false; go(d, 2); return; }
    day.sales = r.sales; delete day.lines; if (r.left.length) day.warn.push(`Left out, not on the menu: ${r.left.map(l => `${l.name} (${num(l.qty)})`).join(', ')}.`);
    if (!day.sales.length) { save(); go(d, 2); return toast('None of these dishes are on the menu.'); }
    if (!(day.rejected || []).length) delete day.rejected;      // a new report, so ask again
    if (day.closing) finish(d); save(); render(); closeDay(true);
  }

  async function excel() {
    const d = ui.date, day = peek(d);
    const sold = day.sales.map(s => { const r = recipe(s.recipe); return { name: r ? r.name : 'Deleted dish', size: r && r.sizes.length > 1 ? r.sizes[s.size] : '', qty: s.qty }; });
    const full = x => toDate(x).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const wb = Excel.dayWorkbook(ExcelJS, { branch: branchName(), date: full(d), rows: C.table(S, S.branch, d), sold, rejected: (day.rejected || []).map(x => ({ name: rejName(x), size: x.item ? rejUnit(x) : 'dish', qty: x.qty })) });
    download(`${branchName().replace(/[^\w -]/g, '') || 'Branch'} stock ${d}.xlsx`, new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
  async function download(name, blob) {
    if (native) {
      const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = '';
      for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      return native.save(name, blob.type || 'application/octet-stream', btoa(bin));
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---------- the Android app around this page ---------- */
  const native = window.BranchStockNative || null, VERSION = window.APP_VERSION || '0.0.0', REPO = 'xdvae/branch-stock';
  const update = { state: 'idle', found: null };
  function updateCard() {
    const f = update.found, s = update.state;
    return `<div class="row"><div><b>Version ${esc(VERSION)}</b><p class="soft">${s === 'checking' ? 'Checking…' : s === 'none' ? 'This is the newest version.' : s === 'offline' ? "Couldn't check. Look at the internet connection and try again." : s === 'failed' ? esc(update.why) : f ? `Version ${esc(f.version)} is ready.` : 'Updates keep all your data.'}</p></div>
      ${f ? '' : `<button class="btn push" data-a="check-update" ${s === 'checking' ? 'disabled' : ''}>Check for updates</button>`}</div>
      ${f ? `<div class="news">${f.notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>${s === 'loading' ? `<div class="meter wide-m"><span style="width:${update.pct || 0}%"></span></div><p class="soft" style="margin-top:8px">Downloading, ${update.pct || 0}%</p>` : `<button class="btn main" data-a="install">${s === 'failed' ? 'Try again' : 'Update now'}</button>`}` : ''}`;
  }
  const paintUpdate = () => { const el = $('#updates'); if (el) el.innerHTML = updateCard(); };
  async function checkUpdate(quiet) {
    if (!quiet) { update.state = 'checking'; paintUpdate(); }
    // A small file GitHub serves without counting requests. Its API allows only 60 an hour per
    // internet address, and phones on mobile data share theirs, so that is just the fallback.
    const places = [`https://raw.githubusercontent.com/${REPO}/updates/latest.json?t=${Math.floor(Date.now() / 60000)}`, `https://api.github.com/repos/${REPO}/releases/latest`];
    let release = null;
    for (const url of places) {
      try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw Error('HTTP ' + r.status); release = await r.json(); break; }
      catch (e) { console.warn(url, e); }
    }
    if (release) { update.found = C.newer(release, VERSION); update.state = update.found ? 'idle' : 'none'; }
    else update.state = quiet ? 'idle' : 'offline';
    paintUpdate(); if (quiet && update.found && route().page === 'home' && !dlg.open) render();
  }
  function install() {
    const f = update.found; if (!f) return;
    if (!native) { location.href = f.url; return; }
    update.state = 'loading'; update.pct = 0; paintUpdate(); native.update(f.url, f.sha256);
  }
  const backedUp = () => { S.lastBackup = today(); save(); render(); };
  // Called by the Android side
  window.BranchStockApp = {
    saved: (name, uri) => { const b = /\.json$/.test(name); if (b) backedUp(); show(`<div class="dh"><h2>${b ? 'Exported' : 'Saved'}</h2><p>${esc(name)} is in your Downloads folder.${b ? ' Press Share and send it to Google Drive or WhatsApp too, so it is safe even if the phone is lost.' : ''}</p></div><div class="df"><button class="btn main" type="button" data-share="${esc(uri)}">Share</button><button class="btn" type="button" data-openfile="${esc(uri)}">Open</button><button class="btn" type="button" data-a="cancel">Done</button></div>`); },
    message: t => toast(t),
    progress: p => { update.pct = p; paintUpdate(); },
    updateFailed: why => { update.state = 'failed'; update.why = why; paintUpdate(); },
    updateReady: () => { update.state = 'idle'; paintUpdate(); },
    // The phone's back button. false = nothing left to go back to, so the app closes.
    back: () => {
      if (dlg.open) { close(); return true; }
      const r = route(); if (ui.hand && r.page === 'day') { ui.hand = false; render(); return true; }
      if (r.page === 'home') return false;
      location.hash = r.page === 'history' ? `#/day/${ui.date}` : '#/'; return true;
    },
  };

  const ACT = {
    cancel: close, calculate: calculatePressed, 'close-day': () => closeDay(), 'rej-yes': editRejected, 'rej-no': () => { const then = afterRej; dayOf(ui.date).rejected = []; close(); then(); },
    rejected: () => { afterRej = () => { finish(ui.date); save(); render(); }; editRejected(); }, excel, upload: () => $('#file').click(),
    hand: () => { ui.hand = true; ui.find = ''; render(); }, report: () => { ui.hand = false; render(); },
    'drop-report': () => { const x = dayOf(ui.date); delete x.lines; delete x.count; save(); render(); },
    answered: () => {
      const day = dayOf(ui.date), { ask: q } = C.resolve(S, day.lines), v = x => answers[x.name] || (x.kind === 'dish' && x.guess) || '', open = q.filter(x => !v(x));
      if (open.length) return toast(`Still to answer: ${open.map(x => x.name).join(', ')}`);
      q.forEach(x => { const a = v(x); S.aliases[C.norm(x.name)] = x.kind === 'size' ? { recipe: x.recipe, size: +a } : a === '-' ? { skip: true } : { recipe: a, size: null }; });
      settle();
    },
    'check-update': () => checkUpdate(false), install, 'see-update': () => { location.hash = '#/settings'; },
    'add-branch': addBranch, 'new-dish': () => editDish(null), 'new-item': () => editItem(null),
    'add-line': () => { draft.lines.push({ item: '', q: draft.sizes.map(() => null) }); paintIngs(); $$('.li').pop().focus(); },
    'del-dish': () => { const r = recipe(draft.id); ask(`Delete ${esc(r.name)}?`, 'Closed days keep their numbers.', 'Delete dish', () => { S.recipes = S.recipes.filter(x => x !== r); for (const k in S.aliases) if (S.aliases[k].recipe === r.id) delete S.aliases[k]; save(); render(); }); },
    'del-item': () => { const i = item(draft.id); ask(`Delete ${esc(i.name)}?`, 'It disappears from every branch and every day.', 'Delete item', () => { S.items = S.items.filter(x => x !== i); save(); render(); }); },
    backup: () => { download(`branch-stock-backup-${today()}.json`, new Blob([JSON.stringify(S)], { type: 'application/json' })); if (!native) backedUp(); },
    restore: () => $('#restore').click(), 'menu-file': () => $('#menufile').click(),
    forget: () => ask('Ask the questions again?', 'Your saved answers about sizes and dish names are cleared.', 'Clear answers', () => { S.aliases = JSON.parse(JSON.stringify(SEED.aliases)); save(); toast('Cleared.'); }),
  };

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('button'); if (!el) return; const d = el.dataset;
    if (d.a) ACT[d.a]();
    else if (d.open) { S.branch = d.open; ui.date = today(); ui.hand = false; save(); go(ui.date); scrollTo(0, 0); }
    else if (d.day) { ui.hand = false; go(d.day); scrollTo(0, 0); }
    else if (d.step) { ui.hand = false; go(ui.date, d.step); }
    else if (d.ans) { answers[C.resolve(S, peek(ui.date).lines).ask[+d.ans].name] = d.v; const y = scrollY; render(); scrollTo(0, y); }
    else if (d.used) {
      const day = peek(ui.date), l = (o, w) => ((o[d.used] || {}).from || []).map(f => ({ ...f, w })), all = [...l(C.usage(S, day.sales)), ...l(C.wasted(S, day.rejected), true)];
      show(`<div class="dh"><h2>Where ${esc(item(d.used).name)} went</h2></div><table><thead><tr><th>Dish</th><th>How many</th><th>Each</th><th>Used</th></tr></thead><tbody>${all.map(f => `<tr><td>${esc(f.name)} <span class="soft">${esc(f.size)}</span>${f.w ? ' <span class="amber">rejected</span>' : ''}</td><td>${num(f.sold)}</td><td>${num(f.each)}</td><td><b>${num(f.qty)}</b></td></tr>`).join('')}</tbody></table><div class="df"><button class="btn" type="button" data-a="cancel">Close</button></div>`, true);
    }
    else if (d.pick) { rej.push({ ...picks[+d.pick], qty: null }); $('#rejq').value = ''; paintRej(); paintPicks(); $$('[data-rq]').pop().focus(); }
    else if (d.delrej) { rej.splice(+d.delrej, 1); paintRej(); paintPicks(); }
    else if (d.op) calcKey(d.op);
    else if (d.share) { native.share(d.share); } else if (d.openfile) { native.open(d.openfile); }
    else if (d.dishedit) editDish(d.dishedit); else if (d.itemedit) editItem(d.itemedit);
    else if (d.accept) { const r = recipe(d.accept); r.uses = r.check.uses; r.sizes = r.check.sizes; if (!r.uses.flat().length) r.fine = true; delete r.check; if (route().page === 'day' && peek(ui.date).closing) finish(ui.date); save(); render(); }
    else if (d.copy) { const c = copies[+d.copy]; ask('Go back to this copy?', `The menu, items and days become what they were then (${esc(c.label.toLowerCase())}, ${short(c.date)}). Anything entered after that is replaced.`, 'Go back to it', async () => { await putCopy('Before going back to a copy'); S = JSON.parse(JSON.stringify(c.state)); S.aliases = { ...SEED.aliases, ...S.aliases }; save(); location.hash = '#/'; render(); toast('Done.'); }); }
    else if (d.keep) { delete recipe(d.keep).check; save(); render(); }
    else if (d.delline) { draft.lines.splice(+d.delline, 1); paintIngs(); }
    else if (d.ren) { const b = S.branches.find(x => x.id === d.ren); askName('Rename branch', b.name, 'Save', v => { b.name = v; save(); render(); }); }
    else if (d.delb) { const b = S.branches.find(x => x.id === d.delb); ask(`Delete ${esc(b.name)}?`, 'All its days are deleted.', 'Delete branch', async () => { await putCopy(`Before deleting ${b.name}`); S.branches = S.branches.filter(x => x !== b); delete S.days[b.id]; if (S.branch === b.id) S.branch = null; save(); render(); }); }
  });

  // Every amount box is a calculator: 10+20 becomes 30. On a phone the number keyboard hides + and -, so they sit in a strip above it.
  const amount = (t, unit) => { const v = C.amountIn(t, unit); return v == null ? C.toNum(t) : v; };
  const strip = document.createElement('div'); strip.id = 'calc'; strip.innerHTML = `<output></output>${[['+', 'plus'], ['-', 'minus'], ['×', 'times'], ['÷', 'divided by']].map(([o, n]) => `<button type="button" data-op="${o}" aria-label="${n}">${o === '-' ? '−' : o}</button>`).join('')}<button type="button" class="ok" data-op="done">Done</button>`;
  const calcOn = () => { const a = document.activeElement; return a && a.dataset && a.dataset.calc != null ? a : null; };
  function paintCalc() { const el = calcOn(), t = el ? el.value : '', v = el && /[^\d.,\s]/.test(t) ? amount(t, el.dataset.calc) : null; $('output', strip).textContent = v == null ? '' : `= ${num(v)}`; }
  function calcKey(o) {
    const el = calcOn(); if (!el) return; if (o === 'done') return el.blur();
    const all = el.selectionStart === 0 && el.selectionEnd === el.value.length, at = all ? el.value.length : el.selectionStart;
    el.setRangeText(o, at, all ? at : el.selectionEnd, 'end'); el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  strip.addEventListener('mousedown', e => e.preventDefault());      // keeps the box, and the keyboard, open
  document.addEventListener('focusin', () => { if (!calcOn() || !matchMedia('(pointer:coarse)').matches) return; (dlg.open ? dlg : document.body).append(strip); strip.classList.add('on'); paintCalc(); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!calcOn()) strip.classList.remove('on'); }));

  // Matches the actual remaining against what should remain while she types
  document.addEventListener('input', e => {
    const el = e.target, d = el.dataset; if (d.calc) paintCalc();
    if (d.f === 'left') { const it = item(d.i), v = C.amountIn(el.value, it.unit), last = peek(ui.date).closing[d.i]; $(`[data-gap="${d.i}"]`).innerHTML = v == null || last == null ? '' : gapText(C.round(v - last), it.unit); }
    else if (d.rq) { rej[+d.rq].qty = amount(el.value, d.calc); const w = $('.red', el.parentElement); if (w && rej[+d.rq].qty > 0) w.remove(); } else if (el.id === 'rejq') paintPicks();
    else if (el.id === 'q') { ui.q = el.value; paintMenu(); } else if (el.id === 'find') { ui.find = el.value; paintHand(); }
  });
  document.addEventListener('change', e => {
    const el = e.target, d = el.dataset, ing = el.closest('.ing');
    if (el.id === 'pick') { if (el.value) { ui.hand = false; go(el.value); } }
    else if (el.id === 'file') { readReport(el.files[0]); el.value = ''; }
    else if (el.id === 'menufile') { readMenu(el.files[0]); el.value = ''; }
    else if (el.id === 'restore') { restore(el.files[0]); el.value = ''; }
    else if (el.id === 'only') { ui.only = el.value; paintMenu(); }
    else if (d.f) {
      const it = item(d.i), v = C.amountIn(el.value, it.unit), day = dayOf(ui.date), o = day[d.f] = day[d.f] || {};
      if (el.value.trim() && (v == null || v < 0)) { toast(`Type an amount in ${it.unit === 'pcs' ? 'pieces' : it.unit}, like ${it.unit === 'pcs' ? '25 or 10+20' : '500 or 250+44'}.`); el.value = o[d.i] == null ? '' : o[d.i]; el.dispatchEvent(new Event('input', { bubbles: true })); return; }
      if (v == null) delete o[d.i]; else o[d.i] = v;
      if (d.f === 'avail' && day.auto) delete day.auto[d.i];
      const now = v == null && d.f === 'avail' ? C.table(S, S.branch, ui.date).find(r => r.item.id === d.i).avail : v; el.value = now == null ? '' : now;
      if (day.closing) finish(ui.date);
      if (d.f === 'left') { const next = C.follow(S, S.branch, ui.date); if (next && peek(next).closing) finish(next); }
      paintProgress(); const mc = $('#match'); if (mc) mc.innerHTML = matchCard(ui.date); save();
    }
    else if (d.sold) {
      const day = dayOf(ui.date), v = el.value.trim() ? amount(el.value, 'pcs') : 0, z = +d.z;
      if (v == null || v < 0) { toast('Type a number, like 5 or 2+3.'); return paintHand(); }
      el.value = v || '';
      day.sales = day.sales.filter(s => !(s.recipe === d.sold && s.size === z)); if (v) day.sales.push({ recipe: d.sold, size: z, qty: v });
      delete day.count; if (day.closing) finish(ui.date); $('#handsum').textContent = `${num(soldQty(day))} sold`; save();
    }
    else if (d.rq) { const v = amount(el.value, d.calc); rej[+d.rq].qty = v; el.value = v == null ? '' : v; }
    else if (d.dish) { answers[C.resolve(S, peek(ui.date).lines).ask[+d.dish].name] = el.value; }
    else if (d.on) { const i = item(d.on); if (el.checked) delete i.off; else i.off = true; save(); }
    else if (el.id === 'rz') { const z = el.value.split(','); draft.lines.forEach(l => { l.q = z.map((_, k) => (l.q[k] == null ? l.q[0] : l.q[k])); }); draft.sizes = z; paintIngs(); }
    else if (ing) { const l = draft.lines[+ing.dataset.l]; if (el.classList.contains('li')) l.item = el.value; else { const v = amount(el.value, item(l.item).unit); l.q[+d.s] = v; el.value = v == null ? '' : v; } }
  });
  document.addEventListener('keydown', e => {       // Enter moves down the column
    const t = e.target.dataset, sel = t.f ? `[data-f="${t.f}"]` : t.sold ? '[data-sold]' : null; if (e.key !== 'Enter' || !sel) return; e.preventDefault();
    const col = $$(sel), n = col[col.indexOf(e.target) + 1]; if (n) { n.focus(); n.select(); } else e.target.blur();
  });
  addEventListener('dragover', e => { e.preventDefault(); const u = $('#drop'); if (u) u.classList.add('over'); });
  addEventListener('dragleave', e => { const u = $('#drop'); if (u && !e.relatedTarget) u.classList.remove('over'); });
  addEventListener('drop', e => { e.preventDefault(); const u = $('#drop'); if (u) { u.classList.remove('over'); readReport(e.dataTransfer.files[0]); } });
  addEventListener('hashchange', () => { if (dlg.open) close(); render(); if (route().page !== 'day' || !route().b) scrollTo(0, 0); });

  async function readMenu(file) {
    const sheets = file && await sheetsOf(file); if (!sheets) return;
    const t = sheets.find(C.isTracker); if (!t) return toast("That isn't the menu tracker. It needs Menu Item Name and Ingredient 1 columns.");
    ask('Update the menu from this file?', 'Only dishes whose row changed in the file are updated.', 'Update menu', () => { const n = C.mergeRecipes(S, C.parseTracker(t, S.items)); save(); render(); toast(`${n.updated} updated, ${n.added} added.`); });
  }
  async function restore(f) {
    let s = null; try { s = f && JSON.parse(await f.text()); } catch (e) { console.error(e); }
    if (!s || s.v !== 2 || !['items', 'recipes', 'branches'].every(k => Array.isArray(s[k])) || !s.days) return toast("That isn't a file exported from Branch Stock.");
    if (![...s.items, ...s.recipes, ...s.branches].every(x => /^[\w-]+$/.test(x.id))) return toast('That backup is damaged.');
    ask('Import this file?', `It has ${plural(s.branches.length, 'branch', 'branches')} and ${plural(Object.values(s.days).reduce((n, d) => n + Object.keys(d).length, 0), 'day')}. It replaces what is in the app now.`, 'Import', async () => { if (S.branches.length) await putCopy('Before importing a file'); S = { aliases: {}, ...s }; if (!S.branches.some(b => b.id === S.branch)) S.branch = null; save(); location.hash = '#/'; render(); toast('Imported. Everything is back.'); });
  }

  async function putCopy(label) {
    try { copies = [{ label, date: today(), state: JSON.parse(JSON.stringify(S)) }, ...copies].slice(0, 5); await store('readwrite', s => s.put(copies, 'copies')); return true; }
    catch (e) { console.error(e); return false; }
  }
  // The first start of a new version puts aside a copy of everything, before the new version changes anything
  async function keepCopy() {
    try {
      copies = (await store('readonly', s => s.get('copies'))) || []; if (await store('readonly', s => s.get('version')) === VERSION) return;
      if (await putCopy(`Before version ${VERSION}`)) await store('readwrite', s => s.put(VERSION, 'version'));
    } catch (e) { console.error(e); }
  }

  // Dishes corrected in the earlier version of the app carry over; its test days do not
  async function keepOldMenu() {
    let old; try { old = await store('readonly', s => s.get('state')); } catch (e) { return; }
    if (!old || !Array.isArray(old.recipes)) return;
    for (const o of old.recipes) {
      const r = S.recipes.find(x => x.id === o.id);
      if (!r) S.recipes.push(o); else { r.name = o.name; r.sizes = o.sizes; r.uses = o.uses; r.fine = o.fine; if (!o.check) delete r.check; }
      for (const l of o.uses.flat()) if (!S.items.some(i => i.id === l.item)) { const i = (old.items || []).find(x => x.id === l.item); S.items.push({ id: l.item, name: i ? i.name : l.item, unit: i ? i.unit : 'g', off: true }); }
    }
    for (const k in old.aliases || {}) if (S.recipes.some(r => r.id === old.aliases[k].recipe)) S.aliases[k] = old.aliases[k];
  }

  (async () => {
    // Only a phone that answers "nothing saved yet" gets the starting menu. If reading fails, nothing is ever written over.
    let read = false;
    for (let n = 0; n < 4 && !read; n++) { try { S = await store('readonly', s => s.get(KEY)); read = true; } catch (e) { console.error(e); await new Promise(r => setTimeout(r, 400)); } }
    if (!read) { main.innerHTML = '<div class="note bad" style="margin-top:22px"><h3 class="red">Could not open the saved data</h3><p>Nothing was changed. Close the app and open it again. If this stays, restart the phone. Do not uninstall the app, that deletes the data.</p></div>'; return; }
    if (S) await keepCopy(); else { S = JSON.parse(JSON.stringify(SEED)); await keepOldMenu(); await save(); await store('readwrite', s => s.put(VERSION, 'version')); }
    S.aliases = { ...SEED.aliases, ...S.aliases };      // dish names learned in newer versions
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    render();
    if (native) checkUpdate(true);
  })();
})();
