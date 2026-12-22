// node tools/bundle.js  ->  dist/branch-stock.html, the whole app in one file that opens with a double-click
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(root, f), 'utf8');
const css = rd('css/app.css').replace(/url\(\.\.\/(fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(root, f)).toString('base64')})`);
const version = JSON.parse(rd('package.json')).version;
const html = rd('index.html').replace('<script ', () => `<script>window.APP_VERSION='${version}'</script>\n<script `).replace(/<link rel="stylesheet"[^>]+>/, () => `<style>${css}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>${rd(f).replace(/<\/script/gi, '<\\/script')}</script>`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/branch-stock.html'), html);
