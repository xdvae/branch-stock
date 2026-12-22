// Installs this code with a low version number, updates it to the published release from inside
// the app, and checks nothing was lost: node test/update.mjs <old.apk> <published version>
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , apk, want] = process.argv, PKG = 'com.xdvae.branchstock';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28 }), sh = c => adb('shell', c).toString().trim(), wait = ms => new Promise(r => setTimeout(r, ms));
const version = () => (sh(`dumpsys package ${PKG}`).match(/versionName=(\S+)/) || [])[1];
let step = 0; mkdirSync('shots', { recursive: true });
const shot = n => writeFileSync(`shots/u${++step}-${n}.png`, adb('exec-out', 'screencap', '-p'));
function screen() {
  sh('uiautomator dump /sdcard/ui.xml'); const xml = sh('cat /sdcard/ui.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(m => { const g = k => (m[0].match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || ''; const b = g('bounds').match(/\d+/g).map(Number); return { text: (g('text') || g('content-desc')).trim(), cls: g('class'), x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 }; });
}
async function find(re, ms = 60000) {
  const end = Date.now() + ms; let seen = [];
  while (Date.now() < end) { try { seen = screen(); const n = seen.filter(n => re.test(n.text)).pop(); if (n) return n; } catch (e) { seen = [{ text: e.message }]; } await wait(700); }
  shot('stuck'); throw Error(`Never saw ${re}. On screen: ${seen.map(n => n.text).filter(Boolean).join(' | ')}`);
}
const tap = async re => { const n = await find(re); sh(`input tap ${n.x} ${n.y}`); await wait(900); };

adb('install', '-r', apk); console.log('Installed', version());
sh(`appops set ${PKG} REQUEST_INSTALL_PACKAGES allow`);
sh(`am start -W -n ${PKG}/.MainActivity`);
await tap(/^Add a branch$/); await find(/^Name$/); sh('input text Keepme'); await wait(500); await tap(/^Add branch$/); await find(/Keepme/);
sh('input keyevent 4'); await wait(1200);
if (!screen().some(n => /^Settings$/.test(n.text))) sh('input keyevent 4');    // the first one may only have closed the keyboard
await tap(/^Settings$/); // a new release can take a few minutes to show up everywhere
for (let i = 0; i < 14; i++) { if (screen().some(n => /^Update now$/.test(n.text))) break; await tap(/^Check for updates$/); await wait(i ? 25000 : 4000); }
await find(/^Update now$/); shot('found'); await tap(/^Update now$/);
await tap(/^Update$/i); shot('installing');
const end = Date.now() + 120000; while (version() !== want && Date.now() < end) await wait(1000);
console.log(version() === want ? 'PASS' : 'FAIL', 'updated to', version());
if (version() !== want) { shot('not-updated'); process.exit(1); }
// Android may still be finishing the install and close the app once more, so open it again if needed. A crash always fails.
let back = false;
for (let i = 1; i <= 5 && !back; i++) {
  await wait(3000); console.log(`Opening, try ${i}:`, sh(`am start -W -n ${PKG}/.MainActivity`).replace(/\s+/g, ' '));
  try { await find(/Keepme/, 15000); back = true; } catch (e) { console.log(e.message); }
}
const crash = sh('logcat -b crash -d'), ours = crash.includes(PKG);
console.log(ours ? `FAIL the app crashed\n${crash.slice(-4000)}` : 'PASS no crash');
if (!back) console.log(sh(`logcat -b events -d | grep ${PKG} | tail -30`));
console.log(back ? 'PASS the branch is still there' : 'FAIL the branch was not shown'); shot('after');
if (ours || !back) process.exit(1);
