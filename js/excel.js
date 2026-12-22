/* The Excel file for one day, with live formulas. The same sheet serves twice: right after the morning
   count it shows what is extra (green, +2) or missing (red, -1) against the last closing; once the day
   is closed it also has Used and Remaining. */
(function (root) {
  'use strict';
  function dayWorkbook(ExcelJS, { branch, date, rows, sold, prevDate, closed }) {
    const wb = new ExcelJS.Workbook(), GREEN = 'FF14532D', PALE = 'FFEFF5F1', LINE = 'FFD5DDD8', RED = 'FFB42318';
    const font = o => ({ name: 'Calibri', size: 11, ...o }), thin = { style: 'thin', color: { argb: LINE } }, box = { top: thin, bottom: thin, left: thin, right: thin };
    const page = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
    const build = (name, title, heads, widths) => {
      const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 4, xSplit: 1, showGridLines: false }], pageSetup: { ...page, printTitlesRow: '4:4' } });
      ws.columns = widths.map(width => ({ width }));
      ws.mergeCells(1, 1, 1, heads.length); ws.mergeCells(2, 1, 2, heads.length);
      ws.getCell('A1').value = title; ws.getCell('A1').font = font({ size: 16, bold: true, color: { argb: GREEN } });
      ws.getCell('A2').value = date; ws.getCell('A2').font = font({ color: { argb: 'FF55625B' } });
      ws.getRow(1).height = 26; ws.getRow(4).height = 24;
      heads.forEach((h, i) => { const c = ws.getCell(4, i + 1); c.value = h; c.font = font({ bold: true, color: { argb: 'FFFFFFFF' } }); c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } }; c.alignment = { vertical: 'middle', horizontal: i ? 'right' : 'left', wrapText: true }; c.border = box; });
      return ws;
    };
    const style = (ws, r, n, odd) => { for (let i = 1; i <= n; i++) { const c = ws.getCell(r, i); c.font = c.font && c.font.bold ? c.font : font(); c.border = box; c.alignment = { horizontal: i > 1 ? 'right' : 'left', vertical: 'middle' }; if (odd) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALE } }; } };

    // key, heading, width. Letters are looked up by key so the formulas survive any change of order.
    const cols = [['item', 'ITEM', 24], ['unit', 'UNIT', 7]]
      .concat(prevDate ? [['last', 'LAST CLOSING', 13], ['open', 'IN STOCK', 12], ['gap', 'DIFFERENCE', 14]] : [['open', 'IN STOCK', 12]])
      .concat([['add', 'NEW STOCK', 12], ['total', 'TOTAL', 12]]).concat(closed ? [['used', 'USED', 12], ['left', 'REMAINING', 13]] : []);
    const L = {}; cols.forEach(([k], i) => { L[k] = String.fromCharCode(65 + i); });
    const ws = build('Stock', `${branch}: ${closed ? 'daily stock' : 'morning stock check'}`, cols.map(c => c[1]), cols.map(c => c[2]));
    const shape = (v, sign) => { const f = Number.isInteger(v) ? '#,##0' : '#,##0.##'; return sign ? `+${f};-${f};0` : `${f};-${f};0`; };
    rows.forEach((x, k) => {
      const r = k + 5, known = x.avail != null, blank = !known && x.add == null, at = c => `${L[c]}${r}`;
      const cell = {
        item: x.item.name, unit: x.item.unit, last: x.last == null ? '' : x.last, open: known ? x.avail : '', add: x.add || 0,
        gap: x.gap == null ? '' : { formula: `${at('open')}-${at('last')}`, result: x.gap },
        total: blank ? '' : { formula: `${at('open')}+${at('add')}`, result: x.total },
        used: x.used, left: { formula: `${at('total')}-${at('used')}`, result: x.closing },
      };
      ws.getRow(r).height = 19;
      ws.getRow(r).values = cols.map(c => cell[c[0]]);
      style(ws, r, cols.length, k % 2);
      const val = { last: x.last, open: x.avail, add: x.add || 0, gap: x.gap, total: x.total, used: x.used, left: x.closing };
      cols.forEach(([c]) => { if (val[c] != null) ws.getCell(at(c)).numFmt = shape(val[c], c === 'gap'); });
      if (closed) ws.getCell(at('left')).font = font({ bold: true, color: { argb: x.closing < 0 ? RED : 'FF15211B' } });
      if (x.gap && L.gap) {
        const g = ws.getCell(at('gap')), more = x.gap > 0;
        g.font = font({ bold: true, color: { argb: more ? 'FF11703F' : RED } });
        g.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: more ? 'FFD5F0DF' : 'FFFBDAD7' } };
      }
    });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: rows.length + 4, column: cols.length } };
    if (prevDate) {
      const miss = rows.filter(x => x.gap < 0).length, more = rows.filter(x => x.gap > 0).length, same = rows.filter(x => x.gap === 0).length, not = rows.filter(x => x.avail == null).length;
      ws.mergeCells(3, 1, 3, cols.length); ws.getRow(3).height = 20;
      ws.getCell('A3').value = { richText: [{ text: `${miss} missing`, font: font({ bold: true, color: { argb: RED } }) }, { text: '     ', font: font() }, { text: `${more} extra`, font: font({ bold: true, color: { argb: 'FF11703F' } }) }, { text: `     ${same} match${not ? `     ${not} not counted` : ''}`, font: font({ color: { argb: 'FF55625B' } }) }] };
      const c = ws.getCell(rows.length + 6, 1); c.value = `Difference = in stock now minus the closing on ${prevDate}. Green + is extra, red - is missing.`; c.font = font({ size: 10, color: { argb: 'FF55625B' } });
    }
    if (!closed) return wb;

    const w2 = build('Sold', `${branch}: sold`, ['DISH', 'SIZE', 'SOLD'], [52, 14, 12]);
    sold.forEach((x, k) => { const r = k + 5; w2.getRow(r).values = [x.name, x.size, x.qty]; w2.getRow(r).height = 19; style(w2, r, 3, k % 2); });
    if (sold.length) { const r = sold.length + 5; w2.getRow(r).values = ['TOTAL', '', { formula: `SUM(C5:C${r - 1})`, result: sold.reduce((s, x) => s + x.qty, 0) }]; for (let i = 1; i <= 3; i++) w2.getCell(r, i).font = font({ bold: true }); style(w2, r, 3); }
    return wb;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { dayWorkbook }; else root.Excel = { dayWorkbook };
})(typeof self !== 'undefined' ? self : this);
