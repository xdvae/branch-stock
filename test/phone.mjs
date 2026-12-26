// Runs the real app on an emulator, through the WebView's debugging port: node test/phone.mjs <debug.apk>
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const PKG = 'com.xdvae.branchstock', adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28 }), sh = c => adb('shell', c).toString().trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
let ws, seq = 0, fails = 0; const pending = new Map(); mkdirSync('shots', { recursive: true });
const shot = n => writeFileSync(`shots/${n}.png`, adb('exec-out', 'screencap', '-p'));
const ok = (name, pass, x = '') => { console.log(pass ? 'PASS' : 'FAIL', name, x); if (!pass) fails++; };
async function until(name, f, ms = 30000) { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await f(); if (v) return v; } catch (e) { v = e.message; } await wait(300); } shot('failed'); throw Error(`${name}: gave up waiting (${v})`); }
async function launch() {
  if (ws) ws.close();
  sh(`am start -W -n ${PKG}/.MainActivity`);
  await until('webview', async () => {
    const pid = sh(`pidof ${PKG}`); adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
    const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(p => p.url.includes('index.html')); if (!page) return false;
    ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((y, n) => { ws.onopen = y; ws.onerror = () => n(Error('ws')); });
    ws.onmessage = m => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); } }; return true;
  }, 90000);
  await until('first screen', () => js("!!document.querySelector('h1')"));
}
async function js(code) { const id = ++seq; const r = await new Promise((y, n) => { pending.set(id, y); setTimeout(() => n(Error('no answer from the page')), 15000); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } })); }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const text = s => js(`(document.querySelector(${JSON.stringify(s)})||{}).innerText||''`);
const click = s => js(`document.querySelector(${JSON.stringify(s)}).click()`);
const type = (s, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);

adb('install', '-r', process.argv[2]);
await launch(); await wait(1500); shot('1-first-open');
ok('opens on branches', (await text('h1')) === 'Branches');
ok('Android functions reach the page', await js("typeof BranchStockNative.save==='function'"));
await click('[data-a=add-branch]'); await type('#nm', 'Test branch'); await click('#dlg [type=submit]');
await until('day', () => js("document.querySelectorAll('[data-f=avail]').length===42"));
await js("document.querySelectorAll('[data-f=avail]').forEach(e=>{e.value='1000';e.dispatchEvent(new Event('change',{bubbles:true}))})"); await wait(500); shot('2-opening');
await click('[data-a=calculate]'); await until('sold step', () => js("!!document.querySelector('#drop')")); shot('3-sold');
// A report made here, given to the page the way the file picker does
await js(`(()=>{const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([['Item Name','Qty'],['Crispy Potato Burger',10]]),'A');const f=new File([XLSX.write(w,{type:'array',bookType:'xlsx'})],'sold.xlsx'),t=new DataTransfer();t.items.add(f);const i=document.querySelector('#file');i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
await until('rejected popup', () => js("!!document.querySelector('[data-a=rej-yes]')")); await wait(300); shot('3-rejected'); await click('[data-a=rej-yes]');
await type('#rejq', 'burger bread'); await click('[data-pick]'); await type('[data-rq]', '1+1'); await wait(200); shot('3-rejected-list'); await click('#dlg [type=submit]');
await until('closing', () => js("!!document.querySelector('[data-a=excel]')")); await wait(400); shot('4-closing');
const close = n => js(`[...document.querySelectorAll('tbody tr')].find(r=>r.querySelector('b').textContent===${JSON.stringify(n)}).querySelector('.close').textContent`);
ok('10 burgers and 2 rejected breads: 1000 - 12', (await close('Burger bread')) === '988');
await type('[data-f=left][data-i=burger]', '980+10'); await type('[data-f=left][data-i=paneer]', '980'); await wait(300);
ok('actual remaining: +2 and -20', /\+2 pcs extra/.test(await text('[data-gap=burger]')) && /-20 g missing/.test(await text('[data-gap=paneer]')));
await click('[data-a=excel]'); await until('saved', () => js("document.querySelector('#dlg').open&&!!document.querySelector('[data-share]')")); shot('5-saved');
ok('Excel is in Downloads', /Test branch stock .*\.xlsx/.test(sh('ls /sdcard/Download')), sh('ls -la /sdcard/Download'));
adb('shell', 'input', 'keyevent', '4'); ok('back closes the dialog', await until('dialog closed', () => js("!document.querySelector('#dlg').open")));
adb('shell', 'input', 'keyevent', '4'); ok('back goes to branches', await until('branches', async () => (await text('h1')) === 'Branches')); shot('6-home');
sh(`am force-stop ${PKG}`); await wait(800); await launch(); ok('everything is still there after a restart', (await text('.branches')).includes('Checked today'), await text('.branches'));
await js("location.hash='#/settings'"); await wait(500); await click('[data-a=check-update]'); await until('update answer', async () => !/Checking/.test(await text('#updates'))); shot('7-settings'); console.log(await text('#updates'));
await js("BranchStockNative.update('https://example.com/x.apk','')"); await wait(500); 
await js("location.hash='#/menu'"); await wait(700); shot('8-menu');
const crash = sh('logcat -d -b crash'); ok('no crashes', !crash.includes(PKG), crash.slice(0, 1500));
ws.close(); console.log(fails ? `${fails} failed` : 'All phone checks passed'); process.exit(fails ? 1 : 0);
