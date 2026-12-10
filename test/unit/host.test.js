// מסך המארח: זיהוי בקשה מהמחשב עצמו, בחירת כתובת הרשת ל-QR, ה-API (/api/host/*), וכלב השמירה של המפעיל.
// שרת אמיתי על פורטים 8305-8306 (תיק ההדגמה), ועוד שרת HTTP קטן שעוטף את createHostApi עם כתובת מקור מוזרקת.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import {
  isLoopbackAddress,
  isLoopbackHost,
  isLocalRequest,
  isTrustedOrigin,
  listInterfaces,
  pickAddress,
  resolveBase,
  joinTarget,
  listCasesPublic,
  createHostApi,
} from '../../server/host.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cleanup = [];
after(async () => {
  for (const fn of cleanup.reverse()) await fn();
});
const tmpDir = (prefix) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanup.push(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};

function request(port, p, { method = 'GET', headers = {}, body, host = '127.0.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const post = (port, p, body, headers = {}) => request(port, p, { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...headers } });

test('isLoopbackAddress: רק כתובות של המחשב עצמו', () => {
  for (const a of ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1', '0:0:0:0:0:0:0:1']) assert.equal(isLoopbackAddress(a), true, a);
  for (const a of ['192.168.1.5', '10.0.0.1', '::ffff:192.168.1.5', '128.0.0.1', '1127.0.0.1', '127.0.0.256', 'fe80::1', '', null, undefined, 'localhost']) {
    assert.equal(isLoopbackAddress(a), false, String(a));
  }
});

test('isLoopbackHost: כותרת Host של localhost בלבד', () => {
  for (const h of ['localhost', 'localhost:8080', 'LOCALHOST:1', '127.0.0.1:8080', '[::1]:8080', '[::1]']) assert.equal(isLoopbackHost(h), true, h);
  for (const h of ['192.168.1.5:8080', 'evil.example', 'localhost.evil.example', 'pi.tailnet.ts.net', '', undefined, '127.0.0.1.evil.example:80']) {
    assert.equal(isLoopbackHost(h), false, String(h));
  }
});

test('isLocalRequest: כתובת מקור, Host וכותרות פרוקסי', () => {
  const req = (remote, headers) => ({ socket: { remoteAddress: remote }, headers });
  assert.equal(isLocalRequest(req('127.0.0.1', { host: 'localhost:8080' })), true);
  assert.equal(isLocalRequest(req('::1', { host: '[::1]:8080' })), true);
  // טלפון ברשת הביתית
  assert.equal(isLocalRequest(req('192.168.1.7', { host: '192.168.1.5:8080' })), false);
  assert.equal(isLocalRequest(req('::ffff:192.168.1.7', { host: 'localhost:8080' })), false);
  // tailscale serve / nginx: מגיע מ-127.0.0.1 אבל עם כותרות של פרוקסי או Host חיצוני
  assert.equal(isLocalRequest(req('127.0.0.1', { host: 'localhost:8080', 'x-forwarded-for': '100.64.0.9' })), false);
  assert.equal(isLocalRequest(req('127.0.0.1', { host: 'pi.tailnet.ts.net' })), false);
  // DNS rebinding: אתר זר שמצביע ל-127.0.0.1
  assert.equal(isLocalRequest(req('127.0.0.1', { host: 'evil.example:8080' })), false);
  // כתובת מקור מוזרקת גוברת על ה-socket
  assert.equal(isLocalRequest(req('127.0.0.1', { host: 'localhost' }), '10.0.0.3'), false);
  assert.equal(isLocalRequest({ headers: {} }), false);
});

test('isTrustedOrigin: POST מאתר אחר נדחה', () => {
  assert.equal(isTrustedOrigin({ headers: {} }), true);
  assert.equal(isTrustedOrigin({ headers: { origin: 'http://localhost:8080' } }), true);
  assert.equal(isTrustedOrigin({ headers: { origin: 'http://127.0.0.1:8080' } }), true);
  assert.equal(isTrustedOrigin({ headers: { origin: 'https://evil.example' } }), false);
  assert.equal(isTrustedOrigin({ headers: { origin: 'null' } }), false);
  assert.equal(isTrustedOrigin({ headers: { origin: 'http://192.168.1.5:8080', host: '192.168.1.5:8080' } }), false);
  assert.equal(isTrustedOrigin({ headers: { origin: 'http://192.168.1.5:8080', host: '192.168.1.5:8080' } }, true), true);
});

const NETS = {
  'Loopback Pseudo-Interface 1': [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
  'vEthernet (WSL)': [{ address: '172.24.96.1', family: 'IPv4', internal: false }],
  Ethernet: [
    { address: 'fe80::1', family: 'IPv6', internal: false },
    { address: '10.0.0.7', family: 'IPv4', internal: false },
  ],
  'Wi-Fi': [{ address: '192.168.1.23', family: 'IPv4', internal: false }],
  'Bluetooth Network Connection': [{ address: '169.254.12.9', family: 'IPv4', internal: false }],
};

test('listInterfaces: רק IPv4 חיצוני, Wi-Fi ראשון ומתאמים וירטואליים בסוף', () => {
  const list = listInterfaces(NETS);
  assert.deepEqual(list.map((i) => i.address), ['192.168.1.23', '10.0.0.7', '172.24.96.1', '169.254.12.9']);
  assert.deepEqual(list.map((i) => i.virtual), [false, false, true, true]);
  assert.equal(list[0].name, 'Wi-Fi');
  assert.deepEqual(listInterfaces({}), []);
  // Node 18.0 מחזיר family כמספר
  assert.equal(listInterfaces({ wlan0: [{ address: '192.168.0.4', family: 4, internal: false }] })[0].address, '192.168.0.4');
  assert.deepEqual(listInterfaces({ en0: [{ address: '192.168.0.9', family: 'IPv4', internal: false }], utun3: [{ address: '100.64.0.2', family: 'IPv4', internal: false }] }).map((i) => i.name), ['en0', 'utun3']);
});

test('pickAddress ו-resolveBase: הבסיס ל-QR הוא רק PUBLIC_URL או כתובת של המחשב', () => {
  const interfaces = listInterfaces(NETS);
  assert.equal(pickAddress(interfaces), '192.168.1.23');
  assert.equal(pickAddress(interfaces, '10.0.0.7'), '10.0.0.7');
  assert.equal(pickAddress(interfaces, '8.8.8.8'), '192.168.1.23');
  assert.equal(pickAddress([]), null);
  const ctx = { interfaces, port: 8080, lanUrl: 'http://192.168.1.23:8080' };
  assert.equal(resolveBase('http://10.0.0.7:8080', ctx), 'http://10.0.0.7:8080');
  assert.equal(resolveBase('http://10.0.0.7:8080/', ctx), 'http://10.0.0.7:8080');
  // כתובת זרה, פורט אחר או localhost: נופלים לכתובת שנבחרה
  assert.equal(resolveBase('http://evil.example', ctx), 'http://192.168.1.23:8080');
  assert.equal(resolveBase('http://10.0.0.7:9999', ctx), 'http://192.168.1.23:8080');
  assert.equal(resolveBase('http://localhost:8080', ctx), 'http://192.168.1.23:8080');
  assert.equal(resolveBase(null, ctx), 'http://192.168.1.23:8080');
  // PUBLIC_URL גובר כברירת מחדל, אבל המארח עדיין יכול לבקש כתובת LAN
  const pub = { ...ctx, publicUrl: 'https://pi.tailnet.ts.net' };
  assert.equal(resolveBase(null, pub), 'https://pi.tailnet.ts.net');
  assert.equal(resolveBase('https://pi.tailnet.ts.net', pub), 'https://pi.tailnet.ts.net');
  assert.equal(resolveBase('http://10.0.0.7:8080', pub), 'http://10.0.0.7:8080');
  assert.equal(resolveBase(null, { interfaces: [], port: 8080, fallback: 'http://localhost:8080' }), 'http://localhost:8080');
  assert.equal(joinTarget('http://10.0.0.7:8080', 'victim'), 'http://10.0.0.7:8080/?role=victim');
  assert.equal(joinTarget('http://10.0.0.7:8080', 'admin'), 'http://10.0.0.7:8080/admin/');
});

test('listCasesPublic: שדות ציבוריים בלבד, בלי תיקיות עבודה', () => {
  const dir = tmpDir('lc-cases-');
  const mk = (id, meta) => {
    fs.mkdirSync(path.join(dir, id));
    if (meta) fs.writeFileSync(path.join(dir, id, 'case.json'), typeof meta === 'string' ? meta : JSON.stringify(meta));
  };
  mk('zeta', { title: 'תיק ז', subtitle: 'ערב שלם', minutes: 150, acts: [{}, {}, {}], intro: 'סוד', accusation: { x: 1 } });
  mk('demo', { title: 'הדגמה', acts: [{}] });
  mk('_council', { title: 'לא תיק' });
  mk('empty');
  mk('broken', '{not json');
  const list = listCasesPublic(dir);
  assert.deepEqual(list.map((c) => c.id), ['broken', 'zeta', 'demo']);
  assert.deepEqual(list[1], { id: 'zeta', title: 'תיק ז', subtitle: 'ערב שלם', minutes: 150, acts: 3, demo: false });
  assert.deepEqual(list[2], { id: 'demo', title: 'הדגמה', subtitle: '', minutes: null, acts: 1, demo: true });
  assert.equal(list[0].title, 'broken');
  assert.deepEqual(listCasesPublic(path.join(dir, 'nope')), []);
  const real = listCasesPublic(path.join(ROOT, 'cases'));
  assert.ok(real.some((c) => c.id === 'demo' && c.demo && c.acts === 3));
  assert.ok(real.every((c) => !c.id.startsWith('_')));
});

// ---------- createHostApi מאחורי שרת קטן, עם כתובת מקור וכתובות רשת מוזרקות ----------
async function fakeHost(over = {}) {
  const calls = { reset: [], quit: 0, lan: 0 };
  const env = { publicUrl: null, lanUrl: null };
  const game = { c: { meta: { title: 'תיק בדיקה', subtitle: 'משנה', acts: [{}, {}] } }, state: { caseId: 'demo', phase: 'lobby', act: 0, paused: false, clock: 0, votes: { victim: true, police: false } } };
  let remote = '127.0.0.1';
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (api.handle(req, res, url)) return;
    if (url.pathname === '/qr') return res.end(api.qrText(url.searchParams.get('role'), url.searchParams.get('base'), 'http://fallback') || 'none');
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  cleanup.push(() => new Promise((r) => srv.close(r)));
  const api = createHostApi({
    port,
    casesDir: path.join(ROOT, 'cases'),
    env,
    getGame: () => game,
    present: () => ({ tv: false, victim: true, police: false }),
    reset: (id) => calls.reset.push(id),
    quit: () => calls.quit++,
    onLanChange: () => calls.lan++,
    networkInterfaces: () => NETS,
    remoteAddress: () => remote,
    dataDir: tmpDir('lc-hostset-'),
    ...over,
  });
  return { port, calls, env, game, api, setRemote: (a) => (remote = a) };
}

test('/api/host/info: כתובות, תיקים, משחק ונוכחות', async () => {
  const h = await fakeHost();
  const r = await request(h.port, '/api/host/info');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /application\/json/);
  assert.equal(r.headers['cache-control'], 'no-store');
  const i = r.json;
  assert.equal(i.port, h.port);
  assert.equal(i.selected, '192.168.1.23');
  assert.equal(i.joinBase, `http://192.168.1.23:${h.port}`);
  assert.equal(i.lanUrl, i.joinBase);
  assert.equal(h.env.lanUrl, i.joinBase, 'גם הלובי בטלוויזיה מקודד את אותה כתובת');
  assert.equal(i.interfaces.length, 4);
  assert.deepEqual(i.interfaces[0], { name: 'Wi-Fi', address: '192.168.1.23', virtual: false, url: i.joinBase, selected: true });
  assert.equal(i.join.victim, `${i.joinBase}/?role=victim`);
  assert.equal(i.join.admin, `${i.joinBase}/admin/`);
  assert.ok(i.cases.some((c) => c.id === 'demo'));
  assert.deepEqual(i.game, { caseId: 'demo', title: 'תיק בדיקה', subtitle: 'משנה', phase: 'lobby', act: 0, acts: 2, paused: false, clock: 0, inProgress: false });
  assert.deepEqual(i.presence, { tv: false, victim: true, police: false });
  assert.deepEqual(i.ready, { victim: true, police: false });
  assert.deepEqual(i.settings, { startFullscreen: false });
  assert.equal(i.lanOnly, true);
  // אין בתשובה שום תוכן של התיק
  assert.ok(!/intro|solution|suspects|evidence/.test(r.text));
});

test('הגנת loopback: בקשה מכתובת ברשת נדחית, גם קריאה וגם פעולות', async () => {
  const h = await fakeHost();
  h.setRemote('192.168.1.77');
  assert.equal((await request(h.port, '/api/host/info')).status, 403);
  assert.equal((await post(h.port, '/api/host/new', { caseId: 'demo' })).status, 403);
  assert.equal((await post(h.port, '/api/host/quit', {})).status, 403);
  assert.equal(h.api.allowed({ socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost' } }), false, 'הכתובת המוזרקת קובעת');
  assert.deepEqual(h.calls.reset, []);
  assert.equal(h.calls.quit, 0);
  h.setRemote('127.0.0.1');
  assert.equal((await request(h.port, '/api/host/info')).status, 200);
  // HOST_ALLOW_LAN=1: מותר גם מהרשת
  const open = await fakeHost({ allowLan: true });
  open.setRemote('192.168.1.77');
  const r = await request(open.port, '/api/host/info');
  assert.equal(r.status, 200);
  assert.equal(r.json.lanOnly, false);
});

test('/api/host/new: רק תיק קיים, רק POST עם JSON, ורק מהמחשב עצמו', async () => {
  const h = await fakeHost();
  assert.equal((await request(h.port, '/api/host/new')).status, 405);
  assert.equal((await post(h.port, '/api/host/new', { caseId: 'nope' })).status, 400);
  assert.equal((await post(h.port, '/api/host/new', { caseId: '../demo' })).status, 400);
  assert.equal((await post(h.port, '/api/host/new', { caseId: 'demo' }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(h.port, '/api/host/new', { caseId: 'demo' }, { 'Content-Type': 'text/plain' })).status, 403);
  assert.equal((await request(h.port, '/api/host/new', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: undefined })).status, 400);
  assert.deepEqual(h.calls.reset, []);
  const ok = await post(h.port, '/api/host/new', { caseId: 'demo' }, { Origin: `http://localhost:${h.port}` });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.game.caseId, 'demo');
  assert.deepEqual(h.calls.reset, ['demo']);
  assert.equal((await request(h.port, '/api/host/unknown')).status, 404);
});

test('/api/host/network ו-qrText: ה-QR מקודד את הכתובת שנבחרה, לא localhost ולא כתובת זרה', async () => {
  const h = await fakeHost();
  const qr = async (q) => (await request(h.port, `/qr?${q}`)).text;
  await request(h.port, '/api/host/info');
  assert.equal(await qr('role=victim'), `http://192.168.1.23:${h.port}/?role=victim`);
  assert.equal(await qr(`role=police&base=${encodeURIComponent(`http://10.0.0.7:${h.port}`)}`), `http://10.0.0.7:${h.port}/?role=police`);
  assert.equal(await qr(`role=victim&base=${encodeURIComponent('http://evil.example')}`), `http://192.168.1.23:${h.port}/?role=victim`);
  assert.equal(await qr(`role=admin&base=${encodeURIComponent(`http://localhost:${h.port}`)}`), `http://192.168.1.23:${h.port}/admin/`);
  assert.equal(await qr('role=hacker'), 'none');
  // המארח בוחר חיבור אחר
  const lanBefore = h.calls.lan;
  assert.equal((await post(h.port, '/api/host/network', { address: '8.8.8.8' })).status, 400);
  const r = await post(h.port, '/api/host/network', { address: '10.0.0.7' });
  assert.equal(r.status, 200);
  assert.equal(r.json.selected, '10.0.0.7');
  assert.equal(r.json.joinBase, `http://10.0.0.7:${h.port}`);
  assert.equal(r.json.interfaces.find((i) => i.selected).name, 'Ethernet');
  assert.equal(h.env.lanUrl, `http://10.0.0.7:${h.port}`);
  assert.equal(h.calls.lan, lanBefore + 1, 'הטלוויזיה מקבלת את הכתובת החדשה');
  assert.equal(await qr('role=victim'), `http://10.0.0.7:${h.port}/?role=victim`);
  // PUBLIC_URL גובר
  h.env.publicUrl = 'https://pi.tailnet.ts.net';
  assert.equal(await qr('role=victim'), 'https://pi.tailnet.ts.net/?role=victim');
  assert.equal((await request(h.port, '/api/host/info')).json.joinBase, 'https://pi.tailnet.ts.net');
});

test('כתובת שנעלמה (החלפת רשת): נבחרת מחדש לבד', async () => {
  let nets = NETS;
  const h = await fakeHost({ networkInterfaces: () => nets });
  await post(h.port, '/api/host/network', { address: '10.0.0.7' });
  nets = { 'Wi-Fi': [{ address: '192.168.43.12', family: 'IPv4', internal: false }] };
  const i = (await request(h.port, '/api/host/info')).json;
  assert.equal(i.selected, '192.168.43.12');
  assert.equal(h.env.lanUrl, `http://192.168.43.12:${h.port}`);
  nets = {};
  const none = (await request(h.port, '/api/host/info')).json;
  assert.equal(none.selected, null);
  assert.equal(none.joinBase, null);
  assert.equal(none.join, null);
  assert.deepEqual(none.interfaces, []);
});

test('/api/host/settings נשמר לדיסק, ו-/api/host/quit קורא לסגירה אחרי התשובה', async () => {
  const dataDir = tmpDir('lc-hostset2-');
  const h = await fakeHost({ dataDir });
  const r = await post(h.port, '/api/host/settings', { startFullscreen: true, other: 'x' });
  assert.deepEqual(r.json.settings, { startFullscreen: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'host-settings.json'), 'utf8')), { startFullscreen: true });
  const again = await fakeHost({ dataDir });
  assert.equal((await request(again.port, '/api/host/info')).json.settings.startFullscreen, true);
  const q = await post(h.port, '/api/host/quit', {});
  assert.deepEqual(q.json, { ok: true });
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(h.calls.quit, 1);
});

// ---------- השרת האמיתי ----------
function startServer(port, env = {}) {
  const data = tmpDir('lc-host-');
  const proc = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: data, CASE: 'demo', PUBLIC_URL: '', HOST_ALLOW_LAN: '', HOST_WATCHDOG_MS: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr.on('data', (d) => (err += d));
  const exited = new Promise((resolve) => proc.once('exit', (code) => resolve(code)));
  cleanup.push(async () => {
    if (proc.exitCode === null) proc.kill('SIGTERM');
    await exited;
  });
  return new Promise((resolve, reject) => {
    proc.stdout.once('data', () => resolve({ proc, data, port, exited, stderr: () => err }));
    proc.once('exit', (code) => reject(new Error(`server exited ${code}: ${err}`)));
  });
}
const lanIp = listInterfaces()[0]?.address || null;

test('שרת: /host ו-/api/host/info מהמחשב עצמו, הפניה מ-/ למסך המארח, וטלפונים נשארים במסך הכניסה', async () => {
  const s = await startServer(8305);
  const info = await request(8305, '/api/host/info');
  assert.equal(info.status, 200);
  assert.equal(info.json.port, 8305);
  assert.equal(info.json.game.caseId, 'demo');
  assert.equal(info.json.game.inProgress, false);
  assert.deepEqual(info.json.presence, { tv: false, victim: false, police: false });
  assert.deepEqual(info.json.launcher, { active: false, keepAwake: false, autoplay: false });
  const page = await request(8305, '/host/');
  assert.equal(page.status, 200);
  assert.match(page.text, /\/host\/app\.js/);
  assert.equal((await request(8305, '/host/app.js')).status, 200);
  assert.equal((await request(8305, '/host/style.css')).status, 200);
  // הדפדפן של המחשב עצמו, בלי תפקיד: מסך המארח
  const rootRes = await request(8305, '/', { headers: { Host: 'localhost:8305' } });
  assert.equal(rootRes.status, 302);
  assert.equal(rootRes.headers.location, '/host/');
  assert.equal((await request(8305, '/?role=tv')).status, 200);
  assert.equal((await request(8305, '/?entry=1')).status, 200);
  // מאחורי פרוקסי (tailscale serve) או עם Host חיצוני: לא מסך המארח
  for (const headers of [{ 'X-Forwarded-For': '100.64.0.9' }, { Host: 'pi.tailnet.ts.net' }]) {
    assert.equal((await request(8305, '/', { headers })).status, 200, JSON.stringify(headers));
    assert.equal((await request(8305, '/host/', { headers })).status, 403);
    assert.equal((await request(8305, '/api/host/info', { headers })).status, 403);
    assert.equal((await post(8305, '/api/host/new', { caseId: 'demo' }, headers)).status, 403);
  }
  // ושאר השרת לא השתנה: POST לנתיב אחר נדחה, /admin פתוח כמו קודם
  assert.equal((await request(8305, '/admin/', { method: 'POST' })).status, 405);
  assert.equal((await request(8305, '/admin/', { headers: { 'X-Forwarded-For': '100.64.0.9' } })).status, 200);
  assert.equal(s.stderr(), '');
});

test('שרת: בקשה אמיתית מכתובת הרשת של המחשב (לא loopback) נדחית', { skip: lanIp ? false : 'אין במכונה כתובת רשת חיצונית' }, async () => {
  const opts = { host: lanIp };
  assert.equal((await request(8305, '/api/host/info', opts)).status, 403);
  assert.equal((await request(8305, '/host/', opts)).status, 403);
  assert.equal((await request(8305, '/host/app.js', opts)).status, 403);
  const r = await post(8305, '/api/host/new', { caseId: 'demo' });
  assert.equal(r.status, 200);
  assert.equal((await request(8305, '/api/host/new', { ...opts, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: { caseId: 'demo' } })).status, 403);
  // טלפון מקבל את מסך הכניסה הרגיל ואת עמוד הניהול
  const entry = await request(8305, '/', opts);
  assert.equal(entry.status, 200);
  assert.match(entry.text, /id="root"/);
  assert.equal((await request(8305, '/admin/', opts)).status, 200);
});

test('שרת: /qr.svg?role=…&base=… מקודד את הכתובת שנבחרה, ו-?t= ממשיך לעבוד', async () => {
  const info = (await request(8305, '/api/host/info')).json;
  const qr = async (q) => {
    const r = await request(8305, `/qr.svg?${q}`);
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /svg/);
    return r.text;
  };
  const viaT = (text) => qr(`t=${encodeURIComponent(text)}`);
  const base = info.joinBase || 'http://127.0.0.1:8305';
  assert.equal(await qr('role=victim'), await viaT(`${base}/?role=victim`));
  assert.equal(await qr(`role=police&base=${encodeURIComponent(base)}`), await viaT(`${base}/?role=police`));
  assert.equal(await qr(`role=admin&base=${encodeURIComponent('http://evil.example')}`), await viaT(`${base}/admin/`));
  assert.notEqual(await qr('role=victim'), await qr('role=police'));
  if (info.joinBase) assert.notEqual(await qr('role=victim'), await viaT('http://localhost:8305/?role=victim'), 'לא localhost');
});

test('שרת: משחק חדש מהמארח הוא אותה פעולת reset של הניהול, והנוכחות מתעדכנת', async () => {
  const ws = new WebSocket('ws://127.0.0.1:8305/');
  await new Promise((r) => ws.once('open', r));
  const states = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'state') states.push(m.view);
  });
  ws.send(JSON.stringify({ t: 'hello', role: 'victim', cid: 'host-test' }));
  ws.send(JSON.stringify({ t: 'act', a: { a: 'vote', on: true }, seq: 1 }));
  await new Promise((r) => setTimeout(r, 300));
  let info = (await request(8305, '/api/host/info')).json;
  assert.equal(info.presence.victim, true);
  assert.equal(info.ready.victim, true);
  const gameId = states.at(-1).gameId;
  const r = await post(8305, '/api/host/new', { caseId: 'demo' });
  assert.equal(r.status, 200);
  assert.equal(r.json.ready.victim, false, 'משחק חדש: ההצבעות מתאפסות');
  await new Promise((res) => setTimeout(res, 200));
  assert.notEqual(states.at(-1).gameId, gameId, 'הטלפון קיבל משחק חדש');
  ws.close();
  await new Promise((res) => setTimeout(res, 200));
  info = (await request(8305, '/api/host/info')).json;
  assert.equal(info.presence.victim, false);
});

test('שרת: כלב השמירה של המפעיל סוגר את השרת כשאף חלון מקומי לא מחובר, ו-/api/host/quit סוגר מיד', async () => {
  const s = await startServer(8306, { HOST_WATCHDOG_MS: '500', HOST_WATCHDOG_GRACE_MS: '700' });
  const ws = new WebSocket('ws://127.0.0.1:8306/');
  await new Promise((r) => ws.once('open', r));
  // חלון מקומי מחובר (גם בלי תפקיד): השרת נשאר חי הרבה אחרי זמן החסד
  await new Promise((r) => setTimeout(r, 1800));
  assert.equal(s.proc.exitCode, null);
  assert.equal((await request(8306, '/api/host/info')).status, 200);
  ws.close();
  const code = await Promise.race([s.exited, new Promise((r) => setTimeout(() => r('timeout'), 4000))]);
  assert.equal(code, 0, 'יציאה מסודרת אחרי שהחלון נסגר');
  assert.ok(fs.existsSync(path.join(s.data, 'state.json')), 'המצב נשמר');

  // בלי המשתנה (Pi, פיתוח): השרת לא נסגר לבד, אבל ״לסגור את המשחק״ עובד
  const s2 = await startServer(8306);
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(s2.proc.exitCode, null);
  assert.equal((await post(8306, '/api/host/quit', {}, { 'X-Forwarded-For': '1.2.3.4' })).status, 403);
  assert.equal((await post(8306, '/api/host/quit', {})).status, 200);
  assert.equal(await Promise.race([s2.exited, new Promise((r) => setTimeout(() => r('timeout'), 3000))]), 0);
});
