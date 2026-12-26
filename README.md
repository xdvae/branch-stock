# Branch Stock

Daily stock for each branch, as an Android app and a web page. Home lists the branches. Open one, pick the day, then three steps:

1. **Opening stock**: type Available and New stock for the 42 items, press Calculate. Available is filled in from the last day's Actual remaining and can be changed. If that Actual remaining is corrected later, amounts that were filled in follow; typed ones stay.
2. **Sold**: upload the billing system's Order Type Wise Item Report, or type the amounts by hand. Then the app asks if anything was rejected: stock items or dishes, as many as needed.
3. **Remaining**: shows Used and Should remain (available + new - used - rejected, where used is dishes sold x their ingredients). Type the Actual remaining, that night or the next morning. Missing shows in red (-1), extra in green (+2), a match is 0. The Excel has all of it.

Every amount box is a calculator: 10+20, 10x12-5, (2+1)x10.

## Run it

- `npm run build` makes `dist/branch-stock.html`, the whole app in one file. Double-click to open.
- `npm test` runs the tests.

Data is stored in the browser (IndexedDB) on that device only. Settings has backup and restore.

## Publish an update

1. Change `version` in `package.json` (1.0.0 to 1.0.1).
2. Write what changed in `docs/release-notes.md`. The app shows this text.
3. Push to `main`. GitHub tests the app, builds a signed APK and publishes it. Phones find it under Settings, Check for updates.

The signing key is in the repository secrets `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD`. Keep your own copy: without the same key, phones refuse updates and the app has to be reinstalled, losing its data.

## Her data and updates

An update never touches saved menus, items, branches or days. `test/upgrade.py` fills every published version and opens the new one on top; if anything differs, nothing is published. The app also keeps a copy of everything from before an update, an import or deleting a branch, the last five (Settings). Export saves it all to one file outside the app, the only thing that survives uninstalling. Changes to `js/seed.js` only reach new installs.

## Rules worth knowing

- What should remain is saved as it was calculated. Editing a recipe later does not change past days; the day offers "Calculate again".
- Half uses small bread, container M and glass 400. Full uses mid bread, container L and glass 500.
- Zomato's "Regular" sandwich counts as Full. If a report gives no size, or a name that isn't on the menu, the app asks once and remembers.
- "(Full and Extra Roasted Chicken)" counts as the dish plus the extra.

## Code

| File | What it does |
| --- | --- |
| `js/core.js` | Recipes, report reading and all the sums. No page code |
| `js/excel.js` | The Excel download |
| `js/app.js` | The screens |
| `js/seed.js` | Starting items and menu, made by `node tools/build-seed.js <tracker.ods>` |
| `android/` | The Android app: a small shell that shows the page, picks and saves files, installs updates |
| `test/phone.mjs` | Runs the app on an emulator |
| `vendor/` | SheetJS 0.20.3 (reads Excel), ExcelJS 4 (writes it) |
