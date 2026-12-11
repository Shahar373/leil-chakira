// שרת: קבצים סטטיים + WebSocket. מקור האמת היחיד למצב המשחק.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import qrcode from 'qrcode-generator';
import { loadCase, listCases, buildIndex } from './caseLoader.js';
import { newState, applyAction, applyAdmin, undoMerge, sanitizeState } from './engine.js';
import { buildView, adminExtras } from './views.js';
import { createStore } from './store.js';
import { startScheduler } from './scheduler.js';
import { createHostApi, listInterfaces, pickAddress, lanUrlOf, isLoopbackAddress } from './host.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8080);
const CASES_DIR = path.resolve(process.env.CASES_DIR || path.join(ROOT, 'cases'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DEFAULT_CASE = process.env.CASE || 'demo';
const TIME_SCALE = Number(process.env.TIME_SCALE || 1);
const CLIENT_DIR = path.join(ROOT, 'client');
const UNDO_MAX = 5;
// דופק לכל לקוח (גם מסנכרן שעון), והשהיה אוטומטית כששני הטלפונים מנותקים או מוסתרים
const BEAT_MS = Number(process.env.BEAT_MS || 10000);
const AUTO_PAUSE_MS = Number(process.env.AUTO_PAUSE_MS || 3 * 60 * 1000);
const SEQ_KEEP = 64; // כמה מספרי פעולה אחרונים זוכרים לכל לקוח, כדי ששליחה חוזרת לא תוחל פעמיים
// הכתובת שמקודדת ב-QR. PUBLIC_URL (למשל כתובת ה-ts.net) גוברת; אחרת הלקוח משתמש בכתובת שלו,
// ואם היא localhost (הטלוויזיה רצה על ה-Pi עצמו) נופלים לכתובת ה-LAN.
// כשיש כמה כתובות (Wi-Fi, כבל, מתאמים וירטואליים) נבחרת הטובה ביותר; המארח יכול להחליף במסך /host.
const lanIp = pickAddress(listInterfaces(os.networkInterfaces()));
const ENV = { publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, '') || null, lanUrl: lanUrlOf(lanIp, PORT), timeScale: TIME_SCALE };
const ROLES = ['tv', 'victim', 'police', 'admin'];

const store = createStore(path.join(DATA_DIR, 'state.json'));
let game = null; // { c, idx, state, undo }

function openCase(id) {
  const c = loadCase(path.join(CASES_DIR, id));
  return { c, idx: buildIndex(c) };
}

function freshGame(caseId) {
  const { c, idx } = openCase(caseId);
  game = { c, idx, state: newState(c), undo: [] };
}

function boot() {
  const saved = store.load();
  if (saved?.state?.caseId) {
    try {
      const { c, idx } = openCase(saved.state.caseId);
      // התיק יכול להשתנות אחרי שהמשחק נשמר (עריכה, עדכון): מנקים הפניות למזהים שכבר לא קיימים
      const fixes = sanitizeState(c, idx, saved.state);
      if (fixes) console.error(`המצב השמור לא תאם את התיק: ${fixes} תיקונים`);
      const undo = [];
      for (const u of Array.isArray(saved.undo) ? saved.undo : []) {
        try {
          if (!u || typeof u !== 'object') continue;
          sanitizeState(c, idx, u);
          undo.push(u);
        } catch {}
      }
      game = { c, idx, state: saved.state, undo };
      restoreSeqs(saved.seqs);
      return;
    } catch (e) {
      console.error('לא ניתן לשחזר מצב שמור, מתחיל משחק חדש:', e.message);
    }
  }
  freshGame(DEFAULT_CASE);
}

// seqs: הטבלה של פעולות שכבר טופלו נשמרת יחד עם המצב, כדי ששליחה חוזרת אחרי ריסטרט לא תוחל פעמיים
const snapshot = () => ({ state: game.state, undo: game.undo, seqs: dumpSeqs() });
const persist = () => store.save(snapshot());

// ---------- HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

// קבצים סטטיים: מטמון בזיכרון (כולל גרסה דחוסה), ETag/Last-Modified ו-304.
// HTML/JS/CSS: no-cache (תמיד בודקים מול השרת, כך שעדכון נקלט מיד). גופנים: לשנה.
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);
const fileCache = new Map(); // file -> { mtimeMs, size, etag, lastMod, body, gz }

function loadFile(file, cb) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return cb(err || new Error('not a file'));
    const hit = fileCache.get(file);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return cb(null, hit);
    fs.readFile(file, (err2, body) => {
      if (err2) return cb(err2);
      const ext = path.extname(file);
      const ent = {
        mtimeMs: st.mtimeMs,
        size: st.size,
        etag: `W/"${crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`,
        lastMod: new Date(Math.floor(st.mtimeMs / 1000) * 1000).toUTCString(),
        type: MIME[ext] || 'application/octet-stream',
        body,
        gz: COMPRESSIBLE.has(ext) && body.length >= 1024 ? zlib.gzipSync(body, { level: 9 }) : null,
      };
      fileCache.set(file, ent);
      cb(null, ent);
    });
  });
}

function notModified(req, ent) {
  const inm = req.headers['if-none-match'];
  if (inm) return inm.split(',').some((t) => t.trim().replace(/^W\//, '') === ent.etag.replace(/^W\//, '') || t.trim() === '*');
  const ims = Date.parse(req.headers['if-modified-since'] || '');
  return !Number.isNaN(ims) && Math.floor(ent.mtimeMs / 1000) * 1000 <= ims;
}

function serveFile(req, res, file, pathname) {
  loadFile(file, (err, ent) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('לא נמצא');
    }
    const headers = {
      'Content-Type': ent.type,
      'Cache-Control': pathname.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ETag: ent.etag,
      'Last-Modified': ent.lastMod,
    };
    if (ent.gz) headers.Vary = 'Accept-Encoding';
    if (notModified(req, ent)) {
      res.writeHead(304, headers);
      return res.end();
    }
    let body = ent.body;
    if (ent.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      body = ent.gz;
      headers['Content-Encoding'] = 'gzip';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}

function handleHttp(req, res) {
  const url = new URL(req.url, 'http://x');
  // מסך המארח וה-API שלו: רק מהמחשב שמריץ את השרת (אלא אם HOST_ALLOW_LAN=1)
  if (hostApi.handle(req, res, url)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  if (/^\/host(\/|$)/.test(url.pathname) && !hostApi.allowed(req)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('מסך המארח נפתח רק מהמחשב שמריץ את המשחק. בטלפון סורקים את הקוד שעל המסך.');
  }
  // הדפדפן של המחשב עצמו, בלי תפקיד: מסך המארח. טלפונים ממשיכים לקבל את מסך הכניסה (וגם ‎/?entry=1)
  if (url.pathname === '/' && !url.searchParams.has('role') && !url.searchParams.has('entry') && hostApi.isLocal(req)) {
    res.writeHead(302, { Location: '/host/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (url.pathname === '/qr.svg') {
    // ‎?role=victim&base=http://192.168.1.20:8080: הקישור נבנה בשרת, ו-base מתקבל רק אם הוא אחת מכתובות המחשב
    const role = url.searchParams.get('role');
    const t = (role ? hostApi.qrText(role, url.searchParams.get('base'), `http://${req.headers.host}`) || '' : url.searchParams.get('t') || '').slice(0, 300);
    const qr = qrcode(0, 'M');
    qr.addData(t);
    qr.make();
    res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'no-cache' });
    return res.end(qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }));
  }
  let p = decodeURIComponent(url.pathname); // כתובת פגומה (%E0%A4%A) זורקת URIError -> 400
  if (p.includes('\0')) throw new URIError('null byte');
  if (p.endsWith('/')) p += 'index.html';
  let file = path.join(CLIENT_DIR, p);
  if (!file.startsWith(CLIENT_DIR + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  if (!path.extname(file)) file = path.join(file, 'index.html');
  serveFile(req, res, file, p);
}

const hostApi = createHostApi({
  port: PORT,
  casesDir: CASES_DIR,
  env: ENV,
  allowLan: process.env.HOST_ALLOW_LAN === '1',
  getGame: () => game,
  present: () => present(),
  tvStatus: () => adminExtras(game.state).tv,
  // אותה פעולת reset של עמוד הניהול (בלי לקוח: אין למי לשלוח שגיאה)
  reset: (caseId) => handleAdmin({ ws: { readyState: 0 } }, { a: 'reset', caseId }),
  onLanChange: () => broadcast(),
  dataDir: DATA_DIR,
  quit: () => shutdown(),
  touch: () => (localSeen = performance.now()),
  launcher: { active: process.env.LC_LAUNCHER === '1', keepAwake: process.env.LC_KEEP_AWAKE === '1', autoplay: process.env.LC_AUTOPLAY === '1' },
});

const server = http.createServer((req, res) => {
  try {
    handleHttp(req, res);
  } catch (e) {
    if (!(e instanceof URIError || e instanceof TypeError)) console.error('שגיאה בבקשת HTTP', req.url, e);
    if (!res.headersSent) res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('בקשה לא תקינה');
  }
});

// ---------- WebSocket ----------
// דחיסה: תצוגה מלאה של טלפון היא עשרות KB של JSON חוזר, ודוחסת פי 5-10
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024, perMessageDeflate: { threshold: 1024 } });
const clients = new Set(); // { ws, role, cid, hidden, alive, last }

function present() {
  const p = { tv: false, victim: false, police: false };
  for (const cl of clients) if (cl.role in p) p[cl.role] = true;
  return p;
}

function adminView() {
  const s = game.state;
  return {
    role: 'admin',
    cases: listCases(CASES_DIR),
    caseId: s.caseId,
    title: game.c.meta.title,
    phase: s.phase,
    act: s.act,
    acts: game.c.meta.acts.length,
    paused: s.paused,
    clock: Math.round(s.clock),
    undoCount: game.undo.length,
    joinUrl: ENV.publicUrl,
    lanUrl: ENV.lanUrl,
    present: present(),
    ...adminExtras(s),
  };
}

function send(cl, msg) {
  if (cl.ws.readyState === 1) cl.ws.send(JSON.stringify(msg));
}

function broadcast() {
  const pres = present();
  const cache = {};
  for (const cl of clients) {
    if (!cl.role) continue;
    if (!cache[cl.role]) {
      // תצוגה שנכשלת (מצב שלא תואם לתיק וכו׳) לא מפילה את השרת ולא עוצרת את שאר התפקידים
      try {
        const view =
          cl.role === 'admin' ? adminView() : buildView(cl.role, game.c, game.idx, game.state, pres, ENV);
        cache[cl.role] = { view };
      } catch (e) {
        console.error('שגיאה בבניית התצוגה של', cl.role, e);
        cache[cl.role] = { failed: true };
      }
    }
    // לא שולחים שוב תצוגה זהה (למשל: הטלוויזיה לא מתרנדרת כשטלפון רק סימן הודעה כנקראה)
    const entry = cache[cl.role];
    if (entry.failed) continue;
    if (!entry.json) {
      const { clock, ...rest } = entry.view; // השעון לבדו לא מצדיק שליחה: הלקוח מקדם אותו בעצמו
      entry.key = JSON.stringify(rest);
      entry.json = JSON.stringify({ t: 'state', view: entry.view });
    }
    if (cl.last === entry.key) continue;
    cl.last = entry.key;
    if (cl.ws.readyState === 1) cl.ws.send(entry.json);
  }
}

function toastAll(text) {
  for (const cl of clients) if (cl.role && cl.role !== 'admin') send(cl, { t: 'toast', text });
}

function handleAdmin(cl, a) {
  switch (a.a) {
    case 'reset': {
      const id = String(a.caseId || game.state.caseId);
      if (!listCases(CASES_DIR).some((x) => x.id === id)) return send(cl, { t: 'error', text: 'תיק לא קיים' });
      freshGame(id);
      break;
    }
    case 'undo': {
      const prev = game.undo.pop();
      if (!prev) return send(cl, { t: 'error', text: 'אין מה לבטל' });
      // רק החלטות השחקנים חוזרות אחורה. השעון, אירועים שירו, מה שנקרא, התראות, השהיה והטלוויזיה נשארים
      game.state = undoMerge(prev, game.state);
      toastAll('הפעולה האחרונה בוטלה');
      break;
    }
    case 'pause': {
      if (game.state.phase === 'play') game.state.paused = !!a.on;
      break;
    }
    default: {
      const r = applyAdmin(game.c, game.idx, game.state, a);
      if (!r) return;
      if (r.error) return send(cl, { t: 'error', text: r.error });
      if (r.toast) send(cl, { t: 'toast', text: r.toast });
      break;
    }
  }
  persist();
  broadcast();
}

function handleAction(cl, a) {
  if (cl.role === 'admin') return handleAdmin(cl, a);
  const before = structuredClone(game.state);
  let r;
  try {
    r = applyAction(game.c, game.idx, game.state, cl.role, a);
  } catch (e) {
    game.state = before;
    console.error('שגיאה בפעולה', a?.a, e);
    return send(cl, { t: 'error', text: 'משהו השתבש. נסו שוב' });
  }
  if (r.error) return send(cl, { t: 'error', text: r.error });
  if (r.toast) send(cl, { t: 'toast', text: r.toast });
  if (r.silent) return;
  if (r.undoable) {
    game.undo.push(before);
    if (game.undo.length > UNDO_MAX) game.undo.shift();
  }
  persist();
  broadcast();
}

// מספרי פעולה שכבר טופלו, לכל לקוח (תפקיד + מזהה לשונית). שליחה חוזרת אחרי ניתוק מקבלת ack בלי להיות מוחלת שוב
const handled = new Map(); // `${role}:${cid}` -> { set, order }
function seenSeq(cl, seq) {
  const key = `${cl.role}:${cl.cid || ''}`;
  let h = cl.cid ? handled.get(key) : cl.seqs;
  if (!h) {
    h = { set: new Set(), order: [] };
    if (cl.cid) {
      handled.set(key, h);
      if (handled.size > 32) handled.delete(handled.keys().next().value);
    } else cl.seqs = h;
  }
  if (h.set.has(seq)) return true;
  h.set.add(seq);
  h.order.push(seq);
  if (h.order.length > SEQ_KEEP) h.set.delete(h.order.shift());
  return false;
}
/** הטבלה לשמירה עם המצב: { 'role:cid': [seq...] } (רק לקוחות עם מזהה לשונית) */
function dumpSeqs() {
  return Object.fromEntries([...handled].map(([k, h]) => [k, h.order]));
}
function restoreSeqs(saved) {
  handled.clear();
  if (!saved || typeof saved !== 'object') return;
  for (const [k, order] of Object.entries(saved).slice(-32)) {
    if (!Array.isArray(order)) continue;
    const o = order.filter(Number.isSafeInteger).slice(-SEQ_KEEP);
    handled.set(k, { set: new Set(o), order: o });
  }
}

function onMessage(cl, m) {
  if (m.t === 'hello' && ROLES.includes(m.role)) {
    cl.role = m.role;
    cl.cid = typeof m.cid === 'string' ? m.cid.slice(0, 40) : null;
    cl.last = null;
    return broadcast();
  }
  if (m.t === 'ping') return send(cl, { t: 'pong', clock: Math.round(sched.clockNow()) });
  if (m.t === 'vis') {
    cl.hidden = !!m.hidden;
    return checkIdle();
  }
  if (m.t === 'act' && cl.role && m.a && typeof m.a === 'object') {
    // טלפון שפועל נחשב נוכח להשהיה האוטומטית, גם אם מעולם לא שלח vis או שהחיבור קצר (למשל לקוח טקסט)
    if (cl.role in lastActBy) lastActBy[cl.role] = performance.now();
    const seq = Number.isSafeInteger(m.seq) ? m.seq : null;
    if (seq !== null && seenSeq(cl, seq)) return send(cl, { t: 'ack', seq, dup: true });
    try {
      handleAction(cl, m.a);
    } finally {
      if (seq !== null) send(cl, { t: 'ack', seq });
    }
  }
}

wss.on('connection', (ws, req) => {
  // local: דפדפן של המחשב עצמו (מסך המארח או הטלוויזיה), בשביל כלב השמירה של המפעיל
  const cl = { ws, role: null, cid: null, hidden: false, alive: true, local: isLoopbackAddress(req?.socket?.remoteAddress) };
  clients.add(cl);
  ws.on('pong', () => (cl.alive = true));
  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    cl.alive = true;
    try {
      onMessage(cl, m);
    } catch (e) {
      console.error('שגיאה בטיפול בהודעה', m.t, e);
      send(cl, { t: 'error', text: 'משהו השתבש. נסו שוב' });
    }
  });
  ws.on('close', () => {
    // אסור שסגירת חיבור תזרוק החוצה (uncaughtException מפיל את השרת)
    try {
      clients.delete(cl);
      releaseRole(cl.role);
      if (cl.role) broadcast();
      checkIdle();
    } catch (e) {
      console.error('שגיאה בסגירת חיבור', e);
    }
  });
  ws.on('error', () => {});
});

// ping ברמת WebSocket: מנתק חיבורים מתים בצד השרת
setInterval(() => {
  for (const cl of clients) {
    if (!cl.alive) {
      cl.ws.terminate();
      continue;
    }
    cl.alive = false;
    cl.ws.ping();
  }
}, 20000);

// דופק: הלקוח יודע שהחיבור חי (ומתחבר מחדש אם הוא שותק ~25 שניות), ומסנכרן את השעון המקומי
setInterval(() => {
  const msg = JSON.stringify({ t: 'beat', clock: Math.round(sched.clockNow()) });
  for (const cl of clients) if (cl.role && cl.ws.readyState === 1) cl.ws.send(msg);
  checkIdle();
}, BEAT_MS);

// הטלפון האחרון של תפקיד התנתק: מי שהחזיק את כפתור האישור או ניסח האשמה כבר לא עושה את זה
function releaseRole(role) {
  if (!game || (role !== 'victim' && role !== 'police')) return;
  if ([...clients].some((c) => c.role === role && c.ws.readyState <= 1)) return;
  const s = game.state;
  let changed = false;
  for (const k of ['holding', 'drafting']) if (s[k] === role) (s[k] = null), (changed = true);
  if (changed) persist();
}

// השהיה אוטומטית: אף טלפון לא מחובר ומוצג במשך AUTO_PAUSE_MS. בלי חידוש אוטומטי: טלפון ממשיך כרגיל
let idleSince = null;
const lastActBy = { victim: -Infinity, police: -Infinity }; // מתי כל טלפון שלח פעולה לאחרונה
function checkIdle() {
  if (!game) return;
  const now = performance.now();
  const active =
    [...clients].some((cl) => (cl.role === 'victim' || cl.role === 'police') && !cl.hidden && cl.ws.readyState === 1) ||
    Object.values(lastActBy).some((t) => now - t < AUTO_PAUSE_MS);
  const s = game.state;
  if (active || s.phase !== 'play' || s.paused) {
    idleSince = null;
    return;
  }
  if (idleSince === null) idleSince = now;
  if (now - idleSince < AUTO_PAUSE_MS) return;
  idleSince = null;
  const r = applyAction(game.c, game.idx, s, 'victim', { a: 'pause', on: true });
  if (r.error) return;
  console.error('השהיה אוטומטית: שני הטלפונים לא פעילים');
  persist();
  broadcast();
}

// כלב שמירה למצב "אפליקציה" (המפעיל מגדיר HOST_WATCHDOG_MS): כשאף חלון במחשב עצמו לא מחובר זמן ממושך
// (החלון נסגר), שומרים ויוצאים, כדי ששום דבר לא יישאר לרוץ ברקע. בלי המשתנה (Pi, פיתוח): לא פעיל.
const WATCHDOG_MS = Number(process.env.HOST_WATCHDOG_MS || 0);
const WATCHDOG_GRACE_MS = Number(process.env.HOST_WATCHDOG_GRACE_MS || Math.max(WATCHDOG_MS, 120000));
let localSeen = null; // מתי נראה לאחרונה חלון מקומי
if (WATCHDOG_MS > 0) {
  const t0 = performance.now();
  setInterval(() => {
    const now = performance.now();
    if ([...clients].some((cl) => cl.local && cl.ws.readyState === 1)) localSeen = now;
    // עד שהחלון הראשון מתחבר נותנים לדפדפן זמן לעלות
    const idle = localSeen === null ? now - t0 - WATCHDOG_GRACE_MS : now - localSeen - WATCHDOG_MS;
    if (idle < 0) return;
    console.log('חלון המשחק נסגר. שומרים ויוצאים');
    shutdown();
  }, Math.min(5000, Math.max(250, WATCHDOG_MS / 4))).unref();
}

// ---------- הפעלה ----------
boot();
const sched = startScheduler({
  getGame: () => game,
  onChange: () => {
    persist();
    broadcast();
  },
  onIdleSave: persist,
  timeScale: TIME_SCALE,
});

function shutdown() {
  store.save(snapshot());
  store.flush();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
// סגירת חלון המסוף, או בקשה מהמפעיל (scripts/start.mjs) דרך ערוץ ה-IPC: אותה יציאה מסודרת
process.on('SIGHUP', shutdown);
if (process.send) {
  process.on('message', (m) => m === 'shutdown' && shutdown());
  process.on('disconnect', shutdown);
}
// שגיאה לא צפויה: שומרים את המצב ויוצאים. systemd (Restart=on-failure) מעלה את השרת מחדש
function crash(kind, e) {
  console.error(kind, e);
  try {
    if (game) {
      store.save(snapshot());
      store.flush();
    }
  } catch (e2) {
    console.error('לא ניתן לשמור את המצב', e2);
  }
  process.exit(1);
}
process.on('uncaughtException', (e) => crash('uncaughtException', e));
process.on('unhandledRejection', (e) => crash('unhandledRejection', e));

server.listen(PORT, () => {
  console.log(`ליל חקירה: http://localhost:${PORT}  (תיק: ${game.state.caseId})`);
});
