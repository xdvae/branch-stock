/* The Excel file for one day. Uses her sheet's columns, with live formulas for Total, Remaining and Difference. */
(function (root) {
  'use strict';
  function dayWorkbook(ExcelJS, { branch, date, rows, sold, prevDate }) {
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

    const heads = ['ITEM', 'UNIT', 'IN STOCK', 'NEW STOCK', 'TOTAL', 'USED', 'REMAINING'].concat(prevDate ? ['LAST CLOSING', 'DIFFERENCE'] : []);
    const ws = build('Stock', `${branch}: daily stock`, heads, [26, 8, 12, 12, 12, 12, 13, 14, 13].slice(0, heads.length));
    rows.forEach((x, k) => {
      const r = k + 5;
      ws.getRow(r).height = 19;
      ws.getRow(r).values = [x.item.name, x.item.unit, x.avail || 0, x.add || 0, { formula: `C${r}+D${r}`, result: x.total || 0 }, x.used, { formula: `E${r}-F${r}`, result: x.closing }]
        .concat(prevDate ? [x.last == null ? '' : x.last, x.last == null ? '' : { formula: `C${r}-H${r}`, result: x.gap || 0 }] : []);
      ws.getCell(r, 7).font = font({ bold: true });
      style(ws, r, heads.length, k % 2);
      for (let i = 3; i <= heads.length; i++) ws.getCell(r, i).numFmt = i === 9 ? '+#,##0.##;[Red]-#,##0.##;0' : '#,##0.##;[Red]-#,##0.##;0';
      if (x.gap) ws.getCell(r, 9).font = font({ bold: true, color: { argb: x.gap < 0 ? RED : GREEN } });
    });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: rows.length + 4, column: heads.length } };
    if (prevDate) { const c = ws.getCell(rows.length + 6, 1); c.value = `Difference = in stock counted this day minus the closing on ${prevDate}. A minus means missing.`; c.font = font({ size: 10, color: { argb: 'FF55625B' } }); }

    const w2 = build('Sold', `${branch}: sold`, ['DISH', 'SIZE', 'SOLD'], [52, 14, 12]);
    sold.forEach((x, k) => { const r = k + 5; w2.getRow(r).values = [x.name, x.size, x.qty]; w2.getRow(r).height = 19; style(w2, r, 3, k % 2); });
    if (sold.length) { const r = sold.length + 5; w2.getRow(r).values = ['TOTAL', '', { formula: `SUM(C5:C${r - 1})`, result: sold.reduce((s, x) => s + x.qty, 0) }]; for (let i = 1; i <= 3; i++) w2.getCell(r, i).font = font({ bold: true }); style(w2, r, 3); }
    return wb;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { dayWorkbook }; else root.Excel = { dayWorkbook };
})(typeof self !== 'undefined' ? self : this);
