/* The Excel file for one day, with live formulas: available + new = total, minus used and rejected = should remain,
   against the actual remaining. Difference is green +2 for extra, red -1 for missing, 0 for a match. */
(function (root) {
  'use strict';
  function dayWorkbook(ExcelJS, { branch, date, rows, sold, rejected = [] }) {
    const wb = new ExcelJS.Workbook(), GREEN = 'FF14532D', PALE = 'FFEFF5F1', LINE = 'FFD5DDD8', RED = 'FFB42318';
    const font = o => ({ name: 'Calibri', size: 11, ...o }), thin = { style: 'thin', color: { argb: LINE } }, box = { top: thin, bottom: thin, left: thin, right: thin }, HEAD = 5, FIRST = HEAD + 1;
    const page = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
    const build = (name, title, heads, widths) => {
      const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: HEAD, xSplit: 1, showGridLines: false }], pageSetup: { ...page, printTitlesRow: `${HEAD}:${HEAD}` } });
      ws.columns = widths.map(width => ({ width }));
      const line = (r, height, value) => { ws.mergeCells(r, 1, r, heads.length); ws.getRow(r).height = height; const c = ws.getCell(r, 1); c.value = value; c.alignment = { vertical: 'middle', horizontal: 'left', indent: r === 1 ? 1 : 0 }; return c; };
      const label = (k, v) => ({ richText: [{ text: `${k}:  `, font: font({ size: 12, color: { argb: 'FF55625B' } }) }, { text: v, font: font({ size: 13, bold: true, color: { argb: 'FF15211B' } }) }] });
      const top = line(1, 32, title); top.font = font({ size: 17, bold: true, color: { argb: 'FFFFFFFF' } }); top.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
      line(2, 24, label('Branch', branch)); line(3, 22, label('Date', date)); line(4, 22, ''); ws.getRow(HEAD).height = 24;
      heads.forEach((h, i) => { const c = ws.getCell(HEAD, i + 1); c.value = h; c.font = font({ bold: true, color: { argb: 'FFFFFFFF' } }); c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } }; c.alignment = { vertical: 'middle', horizontal: i ? 'right' : 'left', wrapText: true }; c.border = box; });
      return ws;
    };
    const style = (ws, r, n, odd) => { for (let i = 1; i <= n; i++) { const c = ws.getCell(r, i); c.font = c.font && c.font.bold ? c.font : font(); c.border = box; c.alignment = { horizontal: i > 1 ? 'right' : 'left', vertical: 'middle' }; if (odd) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALE } }; } };

    // key, heading, width. Letters are looked up by key so the formulas survive any change of order.
    const cols = [['item', 'Item', 24], ['open', 'Available', 12], ['add', 'New stock', 12], ['total', 'Total', 12], ['used', 'Used', 10], ['rej', 'Rejected', 11], ['out', 'Total used', 12], ['should', 'Should remain', 15], ['left', 'Actual remain', 15], ['gap', 'Difference', 13]];
    const L = {}; cols.forEach(([k], i) => { L[k] = String.fromCharCode(65 + i); });
    const ws = build('Stock', 'Daily stock report', cols.map(c => c[1]), cols.map(c => c[2]));
    const shape = (v, sign) => { const f = Number.isInteger(v) ? '#,##0' : '#,##0.##'; return sign ? `+${f};-${f};0` : `${f};-${f};0`; };
    rows.forEach((x, k) => {
      const r = k + FIRST, at = c => `${L[c]}${r}`, val = { open: x.avail || 0, add: x.add || 0, total: x.total || 0, used: x.used, rej: x.rejected, out: x.out, should: x.closing, left: x.left, gap: x.gap };
      const sum = { total: `${at('open')}+${at('add')}`, out: `${at('used')}+${at('rej')}`, should: `${at('total')}-${at('out')}`, gap: `${at('left')}-${at('should')}` };
      const cell = { item: `${x.item.name} (${x.item.unit})` };
      for (const c in val) cell[c] = val[c] == null ? '' : sum[c] ? { formula: sum[c], result: val[c] } : val[c];     // not typed in yet stays empty
      ws.getRow(r).height = 19;
      ws.getRow(r).values = cols.map(c => cell[c[0]]);
      style(ws, r, cols.length, k % 2);
      cols.forEach(([c]) => { if (val[c] != null) ws.getCell(at(c)).numFmt = shape(val[c], c === 'gap'); });
      ws.getCell(at('should')).font = font({ bold: true, color: { argb: x.closing < 0 ? RED : 'FF15211B' } });
      if (x.rejected) ws.getCell(at('rej')).font = font({ bold: true, color: { argb: 'FF8A5300' } });
      if (x.gap) {
        const g = ws.getCell(at('gap')), more = x.gap > 0;
        g.font = font({ bold: true, color: { argb: more ? 'FF11703F' : RED } });
        g.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: more ? 'FFD5F0DF' : 'FFFBDAD7' } };
      }
    });
    ws.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: rows.length + HEAD, column: cols.length } };
    {
      const miss = rows.filter(x => x.gap < 0).length, more = rows.filter(x => x.gap > 0).length, same = rows.filter(x => x.gap === 0).length, not = rows.filter(x => x.left == null).length;
      ws.getCell('A4').value = { richText: [{ text: `${miss} missing`, font: font({ bold: true, color: { argb: RED } }) }, { text: '     ', font: font() }, { text: `${more} extra`, font: font({ bold: true, color: { argb: 'FF11703F' } }) }, { text: `     ${same} match${not ? `     ${not} not entered` : ''}`, font: font({ color: { argb: 'FF55625B' } }) }] };
      const c = ws.getCell(rows.length + FIRST + 1, 1); c.value = `Total used = used + rejected. Difference = actual remain minus should remain. Green + is extra, red - is missing.`; c.font = font({ size: 10, color: { argb: 'FF55625B' } });
    }

    const w2 = build('Sold', 'Dishes sold', ['Dish', 'Size', 'Sold'], [52, 14, 12]);
    sold.forEach((x, k) => { const r = k + FIRST; w2.getRow(r).values = [x.name, x.size, x.qty]; w2.getRow(r).height = 19; style(w2, r, 3, k % 2); });
    if (sold.length) { const r = sold.length + FIRST; w2.getRow(r).values = ['Total', '', { formula: `SUM(C${FIRST}:C${r - 1})`, result: sold.reduce((s, x) => s + x.qty, 0) }]; for (let i = 1; i <= 3; i++) w2.getCell(r, i).font = font({ bold: true }); style(w2, r, 3); }
    if (rejected.length) {
      const w3 = build('Rejected', 'Rejected', ['Item or dish', 'Unit', 'Rejected'], [52, 14, 12]);
      rejected.forEach((x, k) => { const r = k + FIRST; w3.getRow(r).values = [x.name, x.size, x.qty]; w3.getRow(r).height = 19; style(w3, r, 3, k % 2); });
    }
    return wb;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { dayWorkbook }; else root.Excel = { dayWorkbook };
})(typeof self !== 'undefined' ? self : this);
