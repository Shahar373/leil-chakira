// המפעיל (scripts/start.mjs) וקובצי ההפעלה: ארגומנטים, בחירת פורט, איתור דפדפן, מופע יחיד, וריצה אמיתית עם --no-open
// על פורט 8308 (עולה, עונה ב-/host, נסגר מסודר). קובצי Windows לא רצים כאן: נבדקים רק הקידוד, סופי השורות והמבנה.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, pickPort, findBrowser, browserArgs, EXIT } from '../../scripts/start.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const procs = [];
const dirs = [];
after(async () => {
  for (const p of procs) {
    if (p.exitCode === null) p.kill('SIGKILL');
  }
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

test('parseArgs: דגלים, ברירות מחדל ושגיאות', () => {
  assert.deepEqual(parseArgs([]), { open: true, port: null, caseId: null, prepare: false, watchdog: true, help: false });
  assert.deepEqual(parseArgs(['--no-open', '--port', '8090', '--case', 'demo']), { open: false, port: 8090, caseId: 'demo', prepare: false, watchdog: true, help: false });
  assert.equal(parseArgs(['--port=9000']).port, 9000);
  assert.equal(parseArgs(['--case=case1']).caseId, 'case1');
  assert.equal(parseArgs(['--prepare']).prepare, true);
  assert.equal(parseArgs(['--no-watchdog']).watchdog, false);
  for (const bad of [['--port', 'abc'], ['--port', '0'], ['--port', '70000'], ['--port'], ['--case', '../x'], ['--case'], ['--nope']]) {
    assert.throws(() => parseArgs(bad), /./, bad.join(' '));
  }
});

test('pickPort: פורט תפוס מדלג לבא אחריו', async () => {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(8309, r));
  try {
    const p = await pickPort(8309, 5);
    assert.ok(p > 8309 && p <= 8313, `נבחר ${p}`);
  } finally {
    await new Promise((r) => srv.close(r));
  }
  assert.equal(await pickPort(8309, 5), 8309);
});

test('findBrowser: ב-Windows Edge לפני Chrome (קריין עברי טבעי), במק Chrome, בנתיבי ההתקנה הרגילים', () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\דנה\\AppData\\Local' };
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const chromeUser = 'C:\\Users\\דנה\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
  assert.equal(findBrowser(env, 'win32', (f) => f === edge), edge);
  assert.equal(findBrowser(env, 'win32', (f) => f === edge || f === chromeUser), edge);
  assert.equal(findBrowser(env, 'win32', (f) => f === chromeUser), chromeUser);
  assert.equal(findBrowser(env, 'win32', () => false), null);
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  assert.equal(findBrowser({ HOME: '/Users/x' }, 'darwin', (f) => f === macChrome), macChrome);
  assert.equal(findBrowser({ HOME: '/Users/x' }, 'darwin', () => false), null);
  // LC_BROWSER גובר
  assert.equal(findBrowser({ ...env, LC_BROWSER: 'D:\\b.exe' }, 'win32', () => true), 'D:\\b.exe');
});

test('browserArgs: חלון אפליקציה, פרופיל ייעודי וקול בלי לחיצה', () => {
  const args = browserArgs('http://localhost:8080/host/', '/data/browser-profile');
  assert.equal(args[0], '--app=http://localhost:8080/host/');
  assert.ok(args.includes('--user-data-dir=/data/browser-profile'));
  assert.ok(args.includes('--autoplay-policy=no-user-gesture-required'));
  assert.ok(args.includes('--start-maximized') && !args.includes('--start-fullscreen'));
  assert.ok(browserArgs('u', 'p', { fullscreen: true }).includes('--start-fullscreen'));
});

test('קובצי Windows: CRLF בלבד, ‎.bat ו-‎.vbs ב-ASCII, ‎.ps1 עם BOM של UTF-8', () => {
  const win = ['install-windows.bat', 'uninstall-windows.bat', 'start-windows.bat', 'scripts/windows/launch.vbs', 'scripts/windows/common.ps1', 'scripts/windows/install.ps1', 'scripts/windows/uninstall.ps1', 'scripts/windows/launch.ps1'];
  for (const f of win) {
    const b = read(f);
    const text = b.toString('latin1');
    assert.equal(text.replace(/\r\n/g, '').search(/[\r\n]/), -1, `${f}: סוף שורה שאינו CRLF`);
    assert.ok(text.endsWith('\r\n'), `${f}: שורה אחרונה בלי CRLF`);
    if (f.endsWith('.ps1')) {
      assert.deepEqual([...b.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${f}: חסר BOM (PowerShell 5.1 יקרא את העברית כג׳יבריש)`);
      assert.ok(/[\u0590-\u05ff]/.test(b.toString('utf8')), `${f}: UTF-8 תקין עם עברית`);
      assert.ok(!b.toString('utf8').includes('\ufffd'));
    } else assert.ok(b.every((c) => c < 0x80), `${f}: תו שאינו ASCII (cmd ו-wscript קוראים בדף הקוד של המערכת)`);
  }
  // ה-bat מפנה לסקריפט שקיים, עם נתיב במירכאות (רווחים ועברית בנתיב)
  for (const [bat, ps] of [['install-windows.bat', 'install.ps1'], ['uninstall-windows.bat', 'uninstall.ps1'], ['start-windows.bat', 'launch.ps1']]) {
    const t = read(bat).toString('ascii');
    assert.ok(t.includes(`-ExecutionPolicy Bypass -File "%~dp0scripts\\windows\\${ps}"`), bat);
    assert.ok(t.includes('cd /d "%~dp0"'), bat);
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts/windows', ps)));
  }
  const vbs = read('scripts/windows/launch.vbs').toString('ascii');
  assert.match(vbs, /-WindowStyle Hidden -File """ & here & "\\launch\.ps1"""/);
  assert.match(vbs, /sh\.Run cmd, 0, False/);
  // קודי היציאה של המפעיל מתורגמים להודעות ב-launch.ps1
  const launch = read('scripts/windows/launch.ps1').toString('utf8');
  for (const code of [EXIT.deps, EXIT.server, EXIT.node]) assert.match(launch, new RegExp(`\\n\\s+${code} \\{ \\$why = `));
  // .gitattributes: בלי המרת סופי שורות לקבצים האלה
  const attrs = read('.gitattributes').toString('utf8');
  for (const ext of ['bat', 'vbs', 'ps1']) assert.match(attrs, new RegExp(`^\\*\\.${ext} -text$`, 'm'));
  assert.match(attrs, /^\*\.ico binary$/m);
});

test('קובצי macOS / Linux: LF, shebang והרשאת הרצה', { skip: process.platform === 'win32' }, () => {
  for (const f of ['start-mac.command', 'start-linux.sh']) {
    const t = read(f).toString('utf8');
    assert.ok(t.startsWith('#!/bin/sh\n'), f);
    assert.ok(!t.includes('\r'), f);
    assert.match(t, /node scripts\/start\.mjs "\$@"/);
    assert.match(t, /https:\/\/nodejs\.org\//);
    assert.ok(fs.statSync(path.join(ROOT, f)).mode & 0o100, `${f}: חסרה הרשאת הרצה`);
  }
});

test('הצלמית: קובץ ICO תקין עם כמה גדלים (כולל 16 ו-256), תמונות PNG', () => {
  const b = read('scripts/windows/leil-chakira.ico');
  assert.equal(b.readUInt16LE(0), 0);
  assert.equal(b.readUInt16LE(2), 1);
  const n = b.readUInt16LE(4);
  assert.ok(n >= 5);
  const sizes = [];
  for (let i = 0; i < n; i++) {
    const e = 6 + 16 * i;
    sizes.push(b.readUInt8(e) || 256);
    const size = b.readUInt32LE(e + 8);
    const off = b.readUInt32LE(e + 12);
    assert.ok(off + size <= b.length);
    assert.equal(b.subarray(off, off + 8).toString('hex'), '89504e470d0a1a0a');
  }
  assert.ok(sizes.includes(16) && sizes.includes(32) && sizes.includes(48) && sizes.includes(256));
});

function launch(args, env) {
  const p = spawn(process.execPath, ['scripts/start.mjs', ...args], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  procs.push(p);
  return { p, out: () => out, exited: new Promise((r) => p.once('exit', (code) => r(code))) };
}
const hit = async (url) => {
  try {
    return (await fetch(url, { redirect: 'manual' })).status;
  } catch {
    return 0;
  }
};
async function until(fn, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

test('start.mjs --no-open --port: עולה, /host עונה, מופע שני רק מזהה את הראשון, ו-SIGINT סוגר מסודר', { skip: process.platform === 'win32' }, async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-launch-'));
  dirs.push(data);
  const env = { DATA_DIR: data, CASE: 'demo', PORT: '', HOST_WATCHDOG_MS: '' };
  const a = launch(['--no-open', '--port', '8308'], env);
  assert.ok(await until(async () => (await hit('http://127.0.0.1:8308/host/')) === 200), `השרת לא עלה:\n${a.out()}`);
  const info = await (await fetch('http://127.0.0.1:8308/api/host/info')).json();
  assert.equal(info.port, 8308);
  assert.equal(info.launcher.active, true);
  assert.equal(info.game.caseId, 'demo');
  assert.equal(await hit('http://127.0.0.1:8308/'), 302);
  // הנעילה נכתבת רגע אחרי שהשרת עונה
  assert.ok(await until(() => fs.existsSync(path.join(data, 'launcher.lock')), 5000));
  const lock = JSON.parse(fs.readFileSync(path.join(data, 'launcher.lock'), 'utf8'));
  assert.equal(lock.port, 8308);
  assert.equal(lock.pid, a.p.pid);
  assert.ok(await until(() => /http:\/\/localhost:8308\/host\//.test(a.out()), 5000), a.out());
  assert.ok(fs.readFileSync(path.join(data, 'launcher.log'), 'utf8').includes('--- start'));
  // מופע שני על אותה תיקיית נתונים: לא מעלה שרת נוסף
  const b = launch(['--no-open', '--port', '8308'], env);
  assert.equal(await Promise.race([b.exited, new Promise((r) => setTimeout(() => r('timeout'), 8000))]), 0);
  assert.match(b.out(), /Already running: http:\/\/localhost:8308\/host\//);
  assert.equal(await hit('http://127.0.0.1:8308/host/'), 200, 'המופע הראשון ממשיך לרוץ');
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'launcher.lock'), 'utf8')).pid, a.p.pid);
  a.p.kill('SIGINT');
  assert.equal(await Promise.race([a.exited, new Promise((r) => setTimeout(() => r('timeout'), 8000))]), 0);
  assert.ok(!fs.existsSync(path.join(data, 'launcher.lock')), 'קובץ הנעילה נמחק');
  assert.ok(fs.existsSync(path.join(data, 'state.json')), 'המצב נשמר');
  assert.equal(await hit('http://127.0.0.1:8308/host/'), 0, 'השרת נסגר');
});

test('start.mjs: ״לסגור את המשחק״ (/api/host/quit) סוגר גם את המפעיל, ונעילה ישנה לא חוסמת הפעלה', { skip: process.platform === 'win32' }, async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-launch-'));
  dirs.push(data);
  // נעילה שנשארה מתהליך שמת
  fs.writeFileSync(path.join(data, 'launcher.lock'), JSON.stringify({ pid: 2 ** 22 + 12345, port: 8308 }));
  const a = launch(['--no-open', '--port=8308'], { DATA_DIR: data, CASE: 'demo', PORT: '', HOST_WATCHDOG_MS: '' });
  assert.ok(await until(async () => (await hit('http://127.0.0.1:8308/host/')) === 200), a.out());
  const r = await fetch('http://127.0.0.1:8308/api/host/quit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 200);
  assert.equal(await Promise.race([a.exited, new Promise((res) => setTimeout(() => res('timeout'), 8000))]), 0);
  assert.ok(!fs.existsSync(path.join(data, 'launcher.lock')));
  assert.equal(await hit('http://127.0.0.1:8308/host/'), 0);
});

test('start.mjs: דגל לא מוכר יוצא עם קוד שימוש, ו---prepare רק מוודא שהתלויות מותקנות', async () => {
  const bad = launch(['--nope'], {});
  assert.equal(await bad.exited, EXIT.usage);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-launch-'));
  dirs.push(data);
  const prep = launch(['--prepare'], { DATA_DIR: data });
  assert.equal(await prep.exited, EXIT.ok);
  assert.match(prep.out(), /Ready/);
});
