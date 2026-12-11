// מסך המארח (/host): המחשב הנייד שמחובר לטלוויזיה מריץ את השרת וגם מכין ממנו את הערב.
// כאן: זיהוי בקשה מהמחשב עצמו (loopback), רשימת כתובות הרשת, בחירת הכתובת שמקודדת ב-QR, וה-API של המסך.
// אין כאן תוכן של תיקים: מהתיק נקראים רק שדות ציבוריים (כותרת, כותרת משנה, אורך, מספר מערכות).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------- מי מבקש ----------
/** כתובת של המחשב עצמו: 127.0.0.0/8, ::1, או IPv4 ממופה ל-IPv6 */
export function isLoopbackAddress(addr) {
  if (typeof addr !== 'string' || !addr) return false;
  const a = addr.toLowerCase().replace(/^::ffff:/, '').replace(/%.*$/, '');
  if (a === '::1' || a === '0:0:0:0:0:0:0:1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  return !!m && m[1] === '127' && m.slice(1).every((x) => Number(x) <= 255);
}

/** כותרת Host של המחשב עצמו (localhost / 127.x / [::1], עם פורט או בלי). מגן מפני DNS rebinding */
export function isLoopbackHost(host) {
  if (typeof host !== 'string' || !host) return false;
  const h = host.trim().toLowerCase();
  const m = /^\[([0-9a-f:]+)\](?::\d+)?$/.exec(h);
  if (m) return isLoopbackAddress(m[1]);
  const name = h.replace(/:\d+$/, '');
  return name === 'localhost' || isLoopbackAddress(name);
}

const FORWARDED = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded'];

/**
 * בקשה שמגיעה מהדפדפן של המחשב שמריץ את השרת: כתובת המקור היא loopback, ה-Host הוא localhost,
 * ואין כותרות של פרוקסי (tailscale serve ו-nginx מעבירים בקשות מרחוק דרך 127.0.0.1 ומוסיפים אותן).
 * remoteAddress ניתן להזרקה בשביל בדיקות.
 */
export function isLocalRequest(req, remoteAddress = req?.socket?.remoteAddress) {
  if (!isLoopbackAddress(remoteAddress)) return false;
  const h = req?.headers || {};
  if (!isLoopbackHost(h.host)) return false;
  return !FORWARDED.some((k) => k in h);
}

/** POST מדף אחר (אתר זדוני שפתוח באותו דפדפן) נדחה: Origin חייב להיות של המחשב עצמו, או לא להישלח בכלל */
export function isTrustedOrigin(req, allowLan = false) {
  const o = req?.headers?.origin;
  if (o === undefined) return true;
  try {
    const u = new URL(o);
    return isLoopbackHost(u.host) || (allowLan && u.host === req.headers.host);
  } catch {
    return false;
  }
}

// ---------- כתובות הרשת ----------
const VIRTUAL = /(virtual|vethernet|hyper-v|vmware|vmnet|vbox|docker|^br-|^veth|^virbr|wsl|loopback|tailscale|^utun|^tun|^tap|zerotier|^zt|bluetooth|^awdl|^llw|^ap\d|^anpi|^bridge|^lxc|^cni|^flannel|^podman)/i;
const WIFI = /(wi-?fi|wlan|wireless|^wl|^en0$|אלחוטי)/i;
const WIRED = /(ethernet|^eth|^en\d|^enp|^eno|^ens|lan)/i;

/**
 * כל כתובות ה-IPv4 שאינן פנימיות, הטובה ביותר ראשונה: Wi-Fi, אחריו רשת קווית, ובסוף מתאמים וירטואליים וכתובות 169.254.
 * raw ניתן להזרקה בשביל בדיקות.
 */
export function listInterfaces(raw = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(raw || {})) {
    for (const n of list || []) {
      if (!n || n.internal || !(n.family === 'IPv4' || n.family === 4)) continue;
      const linkLocal = n.address.startsWith('169.254.');
      const virtual = VIRTUAL.test(name);
      const priv = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address);
      let score = 0;
      if (WIFI.test(name)) score += 30;
      else if (WIRED.test(name)) score += 20;
      if (priv) score += 10;
      if (virtual) score -= 50;
      if (linkLocal) score -= 80;
      out.push({ name, address: n.address, virtual: virtual || linkLocal, score });
    }
  }
  // מיון יציב: סדר מערכת ההפעלה נשמר בין כתובות שוות
  return out.sort((a, b) => b.score - a.score).map(({ score, ...x }) => x);
}

/** הכתובת שנבחרת: מה שהמארח בחר אם היא עדיין קיימת, אחרת הטובה ביותר */
export function pickAddress(interfaces, preferred = null) {
  if (preferred && interfaces.some((i) => i.address === preferred)) return preferred;
  return interfaces[0]?.address || null;
}

export const lanUrlOf = (address, port) => (address ? `http://${address}:${port}` : null);

/**
 * הבסיס שמקודד ב-QR. מבוקש (requested) מתקבל רק אם הוא PUBLIC_URL או אחת מכתובות המחשב בפורט של השרת,
 * כך ש-/qr.svg?role=… לא מייצר קוד לכתובת זרה. אחרת: PUBLIC_URL, הכתובת שנבחרה, או fallback.
 */
export function resolveBase(requested, { publicUrl = null, interfaces = [], port, lanUrl = null, fallback = null } = {}) {
  const req = typeof requested === 'string' ? requested.trim().replace(/\/+$/, '') : '';
  if (req) {
    if (publicUrl && req === publicUrl) return req;
    if (interfaces.some((i) => lanUrlOf(i.address, port) === req)) return req;
  }
  return publicUrl || lanUrl || lanUrlOf(pickAddress(interfaces), port) || fallback;
}

export const JOIN_ROLES = ['victim', 'police', 'tv', 'admin'];
/** הקישור שטלפון פותח: עמוד הניהול בנתיב משלו, השאר לפי role */
export const joinTarget = (base, role) => (role === 'admin' ? `${base}/admin/` : `${base}/?role=${role}`);

// ---------- תיקים: שדות ציבוריים בלבד ----------
export function listCasesPublic(root) {
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    // תיקיות שמתחילות בקו תחתון או בנקודה הן חומרי עבודה, לא תיקים למשחק
    if (!d.isDirectory() || /^[._]/.test(d.name)) continue;
    const file = path.join(root, d.name, 'case.json');
    if (!fs.existsSync(file)) continue;
    let meta = {};
    try {
      meta = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {}
    const minutes = Number(meta.minutes ?? meta.durationMinutes);
    out.push({
      id: d.name,
      title: String(meta.title || d.name),
      subtitle: typeof meta.subtitle === 'string' ? meta.subtitle : '',
      minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
      acts: Array.isArray(meta.acts) ? meta.acts.length : null,
      demo: d.name === 'demo',
    });
  }
  // תיק ההדגמה אחרון
  return out.sort((a, b) => a.demo - b.demo || a.id.localeCompare(b.id));
}

// ---------- הגדרות המארח ----------
export function readSettings(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { startFullscreen: v?.startFullscreen === true };
  } catch {
    return {};
  }
}
function writeSettings(file, settings) {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(settings));
  } catch (e) {
    console.error('לא ניתן לשמור את הגדרות המארח', e.message);
  }
}

// ---------- ה-API ----------
function readJson(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        resolve(v && typeof v === 'object' ? v : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

/**
 * deps: { port, casesDir, env (אובייקט ENV של השרת: publicUrl, lanUrl), allowLan, getGame(), present(), tvStatus(),
 *         reset(caseId), onLanChange(), launcher, dataDir?, quit?(), touch?(), networkInterfaces?, remoteAddress? }
 */
export function createHostApi(deps) {
  const { port, casesDir, env } = deps;
  const remoteOf = deps.remoteAddress || ((req) => req.socket?.remoteAddress);
  const nets = () => listInterfaces(deps.networkInterfaces ? deps.networkInterfaces() : os.networkInterfaces());
  let chosen = null; // הכתובת שהמארח בחר במסך

  // הגדרות המארח (נשמרות ליד המצב, והמפעיל קורא אותן בהפעלה הבאה): startFullscreen
  const settingsFile = deps.dataDir ? path.join(deps.dataDir, 'host-settings.json') : null;
  let settings = { startFullscreen: false, ...readSettings(settingsFile) };

  /** מותר רק מהמחשב עצמו, אלא אם הוגדר HOST_ALLOW_LAN=1 */
  const allowed = (req) => !!deps.allowLan || isLocalRequest(req, remoteOf(req));
  const isLocal = (req) => isLocalRequest(req, remoteOf(req));

  /** מעדכן את כתובת ה-LAN של השרת (זו שגם הלובי בטלוויזיה מקודד) אם המחשב החליף רשת או שהמארח בחר אחרת */
  function syncLan(interfaces = nets()) {
    const address = pickAddress(interfaces, chosen || (env.lanUrl ? new URL(env.lanUrl).hostname : null));
    const url = lanUrlOf(address, port);
    if (url !== env.lanUrl) {
      env.lanUrl = url;
      deps.onLanChange?.();
    }
    return address;
  }

  function info() {
    const interfaces = nets();
    const selected = syncLan(interfaces);
    const g = deps.getGame();
    const s = g.state;
    const joinBase = resolveBase(null, { publicUrl: env.publicUrl, interfaces, port, lanUrl: env.lanUrl });
    return {
      port,
      publicUrl: env.publicUrl,
      lanUrl: env.lanUrl,
      joinBase,
      selected,
      interfaces: interfaces.map((i) => ({ ...i, url: lanUrlOf(i.address, port), selected: i.address === selected })),
      join: joinBase ? Object.fromEntries(JOIN_ROLES.map((r) => [r, joinTarget(joinBase, r)])) : null,
      cases: listCasesPublic(casesDir),
      game: {
        caseId: s.caseId,
        title: g.c.meta.title,
        subtitle: g.c.meta.subtitle || '',
        phase: s.phase,
        act: s.act,
        acts: g.c.meta.acts.length,
        paused: !!s.paused,
        clock: Math.round(s.clock || 0),
        inProgress: s.phase !== 'lobby',
      },
      presence: deps.present(),
      ready: { victim: !!s.votes?.victim, police: !!s.votes?.police },
      tv: deps.tvStatus?.() || { sound: null, voice: null },
      launcher: deps.launcher || { active: false, keepAwake: false, autoplay: false },
      settings,
      lanOnly: !deps.allowLan,
    };
  }

  const json = (res, status, body) => {
    const buf = Buffer.from(JSON.stringify(body));
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': buf.length });
    res.end(buf);
  };

  /** מטפל ב-/api/host/*. מחזיר true אם הבקשה טופלה */
  function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/host/')) return false;
    if (!allowed(req)) {
      json(res, 403, { error: 'מסך המארח נפתח רק מהמחשב שמריץ את המשחק' });
      return true;
    }
    if (isLocal(req)) deps.touch?.();
    const route = url.pathname.slice('/api/host/'.length);
    if (route === 'info' && (req.method === 'GET' || req.method === 'HEAD')) {
      json(res, 200, info());
      return true;
    }
    if (!['new', 'network', 'settings', 'quit'].includes(route)) {
      json(res, 404, { error: 'לא נמצא' });
      return true;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' });
      res.end();
      return true;
    }
    if (!isTrustedOrigin(req, !!deps.allowLan) || !/^application\/json\b/i.test(req.headers['content-type'] || '')) {
      json(res, 403, { error: 'בקשה לא מורשית' });
      return true;
    }
    readJson(req)
      .then((body) => {
        if (route === 'new') {
          const id = String(body.caseId || '');
          if (!listCasesPublic(casesDir).some((c) => c.id === id)) return json(res, 400, { error: 'תיק לא קיים' });
          deps.reset(id);
        } else if (route === 'settings') {
          if (typeof body.startFullscreen === 'boolean') settings = { ...settings, startFullscreen: body.startFullscreen };
          writeSettings(settingsFile, settings);
        } else if (route === 'quit') {
          // עונים קודם, ואז שומרים ויוצאים. במצב מפעיל (scripts/start.mjs) גם המפעיל נסגר
          if (!deps.quit) return json(res, 400, { error: 'אי אפשר לסגור את השרת מכאן' });
          json(res, 200, { ok: true });
          return void setTimeout(() => deps.quit(), 150);
        } else {
          const address = String(body.address || '');
          if (!nets().some((i) => i.address === address)) return json(res, 400, { error: 'הכתובת הזאת כבר לא זמינה במחשב' });
          chosen = address;
        }
        json(res, 200, info());
      })
      .catch(() => json(res, 400, { error: 'בקשה לא תקינה' }));
    return true;
  }

  /** הכתובת ל-/qr.svg?role=…&base=… */
  function qrText(role, base, fallback) {
    if (!JOIN_ROLES.includes(role)) return null;
    const b = resolveBase(base, { publicUrl: env.publicUrl, interfaces: nets(), port, lanUrl: env.lanUrl, fallback });
    return b ? joinTarget(b, role) : null;
  }

  return { allowed, isLocal, handle, info, qrText, syncLan };
}
