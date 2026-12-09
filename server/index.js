// שרת: קבצים סטטיים + WebSocket. מקור האמת היחיד למצב המשחק.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import qrcode from 'qrcode-generator';
import { loadCase, listCases, buildIndex } from './caseLoader.js';
import { newState, applyAction } from './engine.js';
import { buildView } from './views.js';
import { createStore } from './store.js';
import { startScheduler } from './scheduler.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8080);
const CASES_DIR = path.resolve(process.env.CASES_DIR || path.join(ROOT, 'cases'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DEFAULT_CASE = process.env.CASE || 'demo';
const TIME_SCALE = Number(process.env.TIME_SCALE || 1);
const CLIENT_DIR = path.join(ROOT, 'client');
const UNDO_MAX = 5;
// הכתובת שמקודדת ב-QR. PUBLIC_URL (למשל כתובת ה-ts.net) גוברת; אחרת הלקוח משתמש בכתובת שלו,
// ואם היא localhost (הטלוויזיה רצה על ה-Pi עצמו) נופלים לכתובת ה-LAN.
const lanIp = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address;
const ENV = { publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, '') || null, lanUrl: lanIp ? `http://${lanIp}:${PORT}` : null, timeScale: TIME_SCALE };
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
      game = { c, idx, state: saved.state, undo: saved.undo || [] };
      return;
    } catch (e) {
      console.error('לא ניתן לשחזר מצב שמור, מתחיל משחק חדש:', e.message);
    }
  }
  freshGame(DEFAULT_CASE);
}

const persist = () => store.save({ state: game.state, undo: game.undo });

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

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/qr.svg') {
    const t = (url.searchParams.get('t') || '').slice(0, 300);
    const qr = qrcode(0, 'M');
    qr.addData(t);
    qr.make();
    res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'no-cache' });
    return res.end(qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }));
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  let file = path.join(CLIENT_DIR, p);
  if (!file.startsWith(CLIENT_DIR + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  if (!path.extname(file)) file = path.join(file, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('לא נמצא');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });
const clients = new Set(); // { ws, role }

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
      const view =
        cl.role === 'admin' ? adminView() : buildView(cl.role, game.c, game.idx, game.state, pres, ENV);
      cache[cl.role] = { view };
    }
    // לא שולחים שוב תצוגה זהה (למשל: הטלוויזיה לא מתרנדרת כשטלפון רק סימן הודעה כנקראה)
    const entry = cache[cl.role];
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
      // מונים רצים לא חוזרים אחורה, כדי שהתראות חדשות לא ייבלעו בלקוחות
      prev.notifSeq = Math.max(prev.notifSeq, game.state.notifSeq);
      prev.feedSeq = Math.max(prev.feedSeq, game.state.feedSeq);
      game.state = prev;
      toastAll('הפעולה האחרונה בוטלה');
      break;
    }
    case 'pause': {
      if (game.state.phase === 'play') game.state.paused = !!a.on;
      break;
    }
    default:
      return;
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

wss.on('connection', (ws) => {
  const cl = { ws, role: null, alive: true };
  clients.add(cl);
  ws.on('pong', () => (cl.alive = true));
  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m.t === 'hello' && ROLES.includes(m.role)) {
      cl.role = m.role;
      cl.last = null;
      return broadcast();
    }
    if (m.t === 'act' && cl.role && m.a && typeof m.a === 'object') handleAction(cl, m.a);
  });
  ws.on('close', () => {
    clients.delete(cl);
    if (cl.role) broadcast();
  });
  ws.on('error', () => {});
});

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

// ---------- הפעלה ----------
boot();
startScheduler({
  getGame: () => game,
  onChange: () => {
    persist();
    broadcast();
  },
  onIdleSave: persist,
  timeScale: TIME_SCALE,
});

function shutdown() {
  store.save({ state: game.state, undo: game.undo });
  store.flush();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(PORT, () => {
  console.log(`ליל חקירה: http://localhost:${PORT}  (תיק: ${game.state.caseId})`);
});
