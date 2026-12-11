// כלים משותפים לכל הלקוחות: חיבור, צליל, רטט, Wake Lock, הקראה, טוסטים, התראות, ניווט ורינדור.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** טקסט מרובה שורות -> HTML בטוח */
export const para = (s) => esc(s).replace(/\n/g, '<br>');

/** "רמז אחד" / "3 רמזים" */
export const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);

/** תג מספרי: מעל 99 מציגים "99+" */
export const cap99 = (n) => (n > 99 ? '99+' : n);

/** ניסוח לפי מגדר החשוד (gender: 'm' | 'f'). בלי מגדר: הנוסח הניטרלי */
export const byGender = (s, m, f, neutral) => (s?.gender === 'm' ? m : s?.gender === 'f' ? f : neutral);

/** קיפול לחיפוש: גרש/גרשיים עבריים ומירכאות מעוצבות כמו ' ו-", מקף עליון וקווים מפרידים כמו -. אורך המחרוזת נשמר */
const fold = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[\u05F3\u2018\u2019`]/g, "'")
    .replace(/[\u05F4\u201C\u201D]/g, '"')
    .replace(/[\u05BE\u2010-\u2015]/g, '-');

/** כמו para, אבל מסמן מופעים של מחרוזת החיפוש ב-<mark> */
export function markText(s, q) {
  const str = String(s ?? '');
  const needle = fold((q || '').trim());
  if (needle.length < 2) return para(str);
  const low = fold(str);
  let out = '';
  let i = 0;
  for (;;) {
    const j = low.indexOf(needle, i);
    if (j < 0) break;
    out += para(str.slice(i, j)) + `<mark class="hit">${esc(str.slice(j, j + needle.length))}</mark>`;
    i = j + needle.length;
  }
  return out + para(str.slice(i));
}

/** קטע קצר סביב ההתאמה הראשונה, לתוצאות חיפוש. מחזיר null אם אין התאמה */
export function snippet(s, q, span = 34) {
  const str = String(s ?? '').replace(/\s+/g, ' ');
  const needle = fold((q || '').trim());
  const j = fold(str).indexOf(needle);
  if (j < 0) return null;
  let a = Math.max(0, j - span);
  let b = Math.min(str.length, j + needle.length + span);
  // חותכים בגבול מילה: לא באמצע מילה, שעה או מספר
  if (a > 0 && str[a - 1] !== ' ') {
    const sp = str.indexOf(' ', a);
    if (sp >= 0 && sp < j) a = sp + 1;
  }
  if (b < str.length && str[b] !== ' ') {
    const sp = str.lastIndexOf(' ', b);
    if (sp > j + needle.length) b = sp;
  }
  return (a > 0 ? '…' : '') + markText(str.slice(a, b), needle) + (b < str.length ? '…' : '');
}

export function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

// ---------- אחסון מקומי סלחני ----------
export const store = {
  get(area, key, def = null) {
    try {
      const v = window[area].getItem(key);
      return v === null ? def : JSON.parse(v);
    } catch {
      return def;
    }
  },
  set(area, key, val) {
    try {
      window[area].setItem(key, JSON.stringify(val));
    } catch {}
  },
};

// ---------- חיבור WebSocket עם התחברות מחדש ----------
// ניתוק שקט (Wi-Fi שנפל בלי close): השרת שולח beat כל ~10 שניות, ואם שום דבר לא הגיע 25 שניות מתחברים מחדש.
// חזרה למסך / לרשת: ping, ואם אין תשובה תוך 3 שניות מתחברים מחדש.
// כל פעולה נושאת seq. פעולה שלא קיבלה ack נשלחת שוב אחרי ההתחברות (השרת מזהה כפילויות לפי seq).
const SILENT_MS = 25000;
const PROBE_MS = 3000;
const ACK_WARN_MS = 5000;
const QUEUE_MAX_AGE = 10 * 60 * 1000;
export function connect(role, onMsg, onStatus) {
  let ws = null;
  let retry = 0;
  let timer = null;
  let lastWarn = 0;
  let lastRx = 0;
  let openedAt = 0;
  let probeTimer = null;
  let seq = 0;
  const queue = []; // פעולות שנשלחו ועוד לא אושרו: { seq, a, at, quiet, warned }
  // מזהה הלשונית (לזיהוי כפילויות בשרת). randomUUID לא זמין ב-HTTP רגיל
  const cid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/`;
  const hidden = () => document.visibilityState === 'hidden';
  const sendRaw = (m) => {
    if (ws?.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(m));
      return true;
    } catch {
      return false;
    }
  };
  function open() {
    clearTimeout(timer);
    clearTimeout(probeTimer);
    timer = probeTimer = null;
    const sock = new WebSocket(url);
    ws = sock;
    openedAt = performance.now();
    sock.onopen = () => {
      retry = 0;
      lastRx = performance.now();
      sendRaw({ t: 'hello', role, cid });
      sendRaw({ t: 'vis', hidden: hidden() });
      // מה שלא אושר לפני הניתוק נשלח שוב, לפי הסדר
      const now = Date.now();
      for (let i = queue.length - 1; i >= 0; i--) if (now - queue[i].at > QUEUE_MAX_AGE) queue.splice(i, 1);
      for (const q of queue) sendRaw({ t: 'act', a: q.a, seq: q.seq });
      onStatus?.(true);
    };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      lastRx = performance.now();
      clearTimeout(probeTimer);
      probeTimer = null;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.t === 'ack') {
        const i = queue.findIndex((q) => q.seq === msg.seq);
        if (i >= 0) queue.splice(i, 1);
        return;
      }
      if (msg.t === 'beat' || msg.t === 'pong') {
        if (typeof msg.clock === 'number') resyncClocks(msg.clock);
        return onMsg({ t: 'beat', clock: msg.clock });
      }
      onMsg(msg);
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      onStatus?.(false);
      timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
    };
    sock.onerror = () => sock.close();
  }
  /** החיבור נראה פתוח אבל מת: סוגרים ופותחים מחדש מיד */
  function reconnect() {
    const old = ws;
    ws = null;
    try {
      old?.close();
    } catch {}
    onStatus?.(false);
    retry = 0;
    open();
  }
  /** בודק שהחיבור חי: ping, ואם אין שום תשובה תוך 3 שניות, מתחברים מחדש */
  function probe() {
    if (!ws || ws.readyState > 1) return reconnect();
    if (ws.readyState === 0 || probeTimer) return;
    if (!sendRaw({ t: 'ping' })) return reconnect();
    probeTimer = setTimeout(() => {
      probeTimer = null;
      reconnect();
    }, PROBE_MS);
  }
  const wake = () => {
    if (hidden()) return;
    probe();
  };
  document.addEventListener('visibilitychange', () => {
    sendRaw({ t: 'vis', hidden: hidden() });
    wake();
  });
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', wake);
  // שומר: שקט ארוך מדי, ניסיון התחברות תקוע, ופעולות שלא אושרו
  setInterval(() => {
    if (hidden()) return;
    const now = performance.now();
    if (ws?.readyState === 1 && now - lastRx > SILENT_MS) return reconnect();
    if (ws?.readyState === 0 && now - openedAt > 10000) return reconnect();
    const late = queue.filter((q) => !q.warned && Date.now() - q.at > ACK_WARN_MS);
    if (late.length) {
      late.forEach((q) => (q.warned = true));
      if (late.some((q) => !q.quiet)) toast('לא נשלח, מנסים שוב', 'err');
      probe();
    }
  }, 1000);
  open();
  return {
    /** מחזיר false אם הפעולה לא נשלחה. quiet: בלי טוסט (לפעולות רקע כמו seen) */
    act(a, { quiet = false } = {}) {
      if (ws?.readyState === 1) {
        const q = { seq: ++seq, a, at: Date.now(), quiet, warned: false };
        queue.push(q);
        if (queue.length > 50) queue.shift();
        sendRaw({ t: 'act', a, seq: q.seq });
        return true;
      }
      if (!quiet && Date.now() - lastWarn > 2500) {
        lastWarn = Date.now();
        toast('אין חיבור כרגע. נסו שוב בעוד רגע', 'err');
      }
      wake();
      return false;
    },
    /** לבדיקות: כמה פעולות מחכות לאישור */
    get pending() {
      return queue.length;
    },
  };
}

// ---------- שעון משחק מקומי (השרת שולח רק בשינויים, ו-beat כל ~10 שניות לסנכרון) ----------
const clocks = new Set();
function resyncClocks(ms) {
  for (const c of clocks) c.resync(ms);
}
export function makeClock() {
  let base = 0;
  let at = 0;
  let running = false;
  let scale = 1;
  const c = {
    sync(view) {
      scale = view.timeScale || 1; // האצת שעון לבדיקות
      base = view.clock;
      at = performance.now();
      running = view.phase === 'play' && !view.paused;
    },
    /** זמן המשחק מהשרת (beat/pong): מתקן סטייה, למשל אחרי שהמכשיר ישן */
    resync(ms) {
      if (!at) return;
      base = ms;
      at = performance.now();
    },
    now: () => (running ? base + (performance.now() - at) * scale : base),
  };
  clocks.add(c);
  return c;
}

// ---------- צליל ורטט ----------
let audioCtx = null;
let audioHooked = false;
export const sfx = {
  /** פותח את האודיו. בטוח לקרוא בכל רגע: אם אין עדיין מחוות משתמש, ייפתח בנגיעה הראשונה */
  unlock() {
    const wake = () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC && !audioCtx) audioCtx = new AC();
        if (audioCtx && audioCtx.state !== 'running') audioCtx.resume?.();
      } catch {}
    };
    wake();
    if (audioHooked) return;
    audioHooked = true;
    document.addEventListener('pointerdown', wake, { passive: true });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
  },
  tone(freqs = [880, 1175], dur = 0.12, vol = 0.15) {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const t0 = audioCtx.currentTime;
    freqs.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = t0 + i * dur;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.6);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + dur * 1.7);
    });
  },
  buzz(p) {
    try {
      if ('vibrate' in navigator) navigator.vibrate(p);
    } catch {}
  },
  ping() {
    this.tone([880, 1175]);
    this.buzz([120, 60, 120]);
  },
  drama() {
    this.tone([392, 311, 262], 0.22, 0.18);
    this.buzz(300);
  },
  soft() {
    this.tone([660], 0.08, 0.08);
  },
  /** רגע שמח קצר: נעילה שנפתחה */
  win() {
    this.tone([523, 784, 1047], 0.1, 0.13);
    this.buzz([40, 60, 120]);
  },
  /** גרסה שנשברה */
  crack() {
    this.tone([392, 311, 262], 0.22, 0.18);
    this.buzz([60, 40, 220]);
  },
};

// ---------- Wake Lock: רק ב-secure context ורק אם הדפדפן תומך ----------
export const wakeSupported = () => !!window.isSecureContext && 'wakeLock' in navigator;
export function keepAwake() {
  if (!wakeSupported()) return false;
  let lock = null;
  const request = async () => {
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {}
  };
  request();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!lock || lock.released)) request();
  });
  // אם הבקשה הראשונה נדחתה (בלי מחוות משתמש), מנסים שוב בנגיעה
  document.addEventListener('pointerdown', () => (!lock || lock.released) && request(), { passive: true });
  return true;
}

// ---------- גודל טקסט ----------
const FZ = [1, 1.15, 1.3];
export const textSize = {
  get level() {
    const n = Number(store.get('localStorage', 'lc:fz', 0));
    return n >= 0 && n < FZ.length ? n : 0;
  },
  apply() {
    document.documentElement.style.setProperty('--fz', String(FZ[this.level]));
  },
  set(n) {
    store.set('localStorage', 'lc:fz', Math.max(0, Math.min(FZ.length - 1, Number(n) || 0)));
    this.apply();
  },
};

// קול עברי טוב ככל האפשר: קודם קולות ״Natural״ (העצביים של Edge, למשל Avri / Hila), אחר כך קולות רשת, ורק בסוף הקול המקומי הישן
const heVoices = (all) => all.filter((v) => /^(he|iw)([-_]|$)/i.test(v.lang));
const voiceScore = (v) => (/natural|neural/i.test(v.name) ? 8 : 0) + (/online|wavenet|premium|enhanced/i.test(v.name) ? 4 : 0) + (v.localService === false ? 2 : 0) + (/hila|avri/i.test(v.name) ? 1 : 0);
export const bestHebrewVoice = (all) => heVoices(all).sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;

// ---------- הקראת תמלול (אופציונלי, רק אם יש קול עברי) ----------
export const tts = {
  voice: null,
  init() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      this.voice = bestHebrewVoice(speechSynthesis.getVoices());
    };
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
  },
  get available() {
    return !!this.voice;
  },
  speak(text, onEnd) {
    if (!this.voice) return false;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = this.voice;
      u.lang = this.voice.lang;
      u.onend = u.onerror = () => onEnd?.();
      speechSynthesis.speak(u);
      return true;
    } catch {
      return false;
    }
  },
  stop() {
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  },
};

// ---------- טוסט ----------
// טוסט זהה שחוזר לא נערם: הקיים מתארך ומקבל מונה (×2). כששדה קלט ממוקד, הטוסטים זזים ממנו.
const toastsLive = new Map(); // `${kind}|${text}` -> { el, n, timers }
/** אם אזור הטוסטים מכסה את שדה הקלט הממוקד (מקלדת פתוחה), מזיזים אותו מעל השדה או מתחתיו */
function placeToasts() {
  const box = document.getElementById('toasts');
  if (!box) return;
  box.style.top = box.style.bottom = '';
  const ae = document.activeElement;
  if (!box.children.length || !ae?.matches?.('input, textarea, [contenteditable=""], [contenteditable=true]')) return;
  const r = ae.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (!r.height || b.bottom < r.top - 6 || b.top > r.bottom + 6) return;
  const above = r.top - b.height - 12;
  box.style.bottom = 'auto';
  box.style.top = `${above >= 8 ? above : r.bottom + 12}px`;
}
document.addEventListener('focusin', placeToasts);
document.addEventListener('focusout', () => setTimeout(placeToasts, 0));
window.visualViewport?.addEventListener('resize', placeToasts);

/** action (רשות): { label, run } = כפתור אחד בתוך הטוסט, והטוסט נשאר קצת יותר זמן */
export function toast(text, kind = '', action = null) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const life = action ? (kind === "offer" ? 10000 : 8000) : 3200;
  const id = `${kind}|${text}`;
  let t = toastsLive.get(id);
  const arm = () => {
    t.timers.forEach(clearTimeout);
    t.timers = [
      setTimeout(() => t.el.classList.add('out'), life),
      setTimeout(() => {
        t.el.remove();
        if (toastsLive.get(id) === t) toastsLive.delete(id);
        placeToasts();
      }, life + 500),
    ];
  };
  if (t && t.el.isConnected) {
    // אותו טוסט שוב: מונה במקום טוסט נוסף
    t.n++;
    t.el.classList.remove('out');
    let c = t.el.querySelector('.toast-n');
    if (!c) {
      c = document.createElement('b');
      c.className = 'toast-n';
      c.style.cssText = 'margin-inline-start:8px;opacity:.75;font-weight:700';
      t.el.insertBefore(c, t.el.querySelector('.toast-act'));
    }
    c.textContent = `×${t.n}`;
    if (action) t.action = action;
    box.appendChild(t.el); // הכי עדכני למטה
    arm();
    return;
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.dir = 'auto';
  el.textContent = text;
  t = { el, n: 1, timers: [], action };
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act';
    b.textContent = action.label;
    const cur = t;
    b.addEventListener('click', () => {
      el.remove();
      toastsLive.delete(id);
      cur.action.run();
    });
    el.append(' ', b);
    el.classList.add('has-act');
  }
  toastsLive.set(id, t);
  box.appendChild(el);
  // עם מקלדת פתוחה יש פחות מקום: שניים במקום שלושה
  const max = document.activeElement?.matches?.('input, textarea') ? 2 : 3;
  while (box.children.length > max) box.firstChild.remove();
  arm();
  placeToasts();
}

// ---------- התראות נכנסות ----------
// באנר מלא לכמה שניות, ואז הוא נעלם ונשאר כמספר על כפתור ״המטה״ (כדי לא לכסות את המסך לאורך זמן).
// כל ההתראות נשארות ברשימה שבמטה החקירה.
const BANNER_MS = 5000;
/** הטוסטים יושבים מתחת לבאנרים: מעדכנים את גובה אזור הבאנרים כמשתנה CSS */
function syncBannerHeight() {
  const box = document.getElementById('banners');
  const set = () => document.documentElement.style.setProperty('--banners-h', `${box ? box.offsetHeight + (box.children.length ? 8 : 0) : 0}px`);
  set();
  setTimeout(set, 350);
}
function bannerBox() {
  let box = document.getElementById('banners');
  if (!box) {
    box = document.createElement('div');
    box.id = 'banners';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-label', 'התראות');
    document.body.appendChild(box);
  }
  return box;
}
/** באנר חד־פעמי לרגע גדול (למשל גרסה שנשברה בטלפון השני). לא נשמר ברשימת ההתראות */
export function moment({ icon = '', title, body = '', cls = '', ms = 4500 }) {
  const el = document.createElement('div');
  el.className = `banner moment ${cls}`;
  el.innerHTML = `<div class="banner-main"><span class="banner-icon">${esc(icon)}</span><span class="banner-text"><b dir="auto">${esc(title)}</b><span dir="auto">${esc(body)}</span></span></div>`;
  const close = () => {
    el.classList.add('out');
    setTimeout(() => (el.remove(), syncBannerHeight()), 300);
  };
  el.onclick = close;
  bannerBox().appendChild(el);
  syncBannerHeight();
  setTimeout(close, ms);
}
/**
 * opts.intercept(n): מחזיר true אם ההתראה טופלה במקום (למשל המטה כבר פתוח והלשונית הוחלפה),
 * ואז היא לא מוצגת כבאנר. opts.hold(): מחזיר true כשאסור להציג באנרים עכשיו (כרטיס פתיחת מערכה),
 * וההתראות מחכות לקריאה הבאה ל-update.
 */
/** התראות זהות ברצף (אותו כותרת וגוף, למשל אותו רמז פעמיים) מוצגות פעם אחת: נשארת העדכנית */
export function dedupeNotifs(list) {
  return (list || []).filter((n, i, a) => !(a[i + 1] && a[i + 1].title === n.title && a[i + 1].body === n.body));
}
export function makeNotifier(role, onOpen, opts = {}) {
  let gameId = null;
  let last = 0; // המזהה האחרון שהוצג כבאנר
  let acked = new Set(); // התראות שנפתחו / נסגרו
  let notifs = [];
  let box = null;
  const els = new Map();
  // אין פעמון צף: התראות שהבאנר שלהן התכווץ נספרות בתג של ״המטה״ בסרגל התחתון, ופתיחת המטה מביאה ישר לרשימה
  const syncBell = () => opts.onCount?.();
  const kLast = () => `lc:notif:${role}:${gameId}`;
  const kAck = () => `lc:notif-ack:${role}:${gameId}`;
  const saveAck = () => store.set('localStorage', kAck(), [...acked]);
  const drop = (id) => {
    const el = els.get(id);
    if (!el) return;
    els.delete(id);
    el.classList.add('out');
    setTimeout(() => (el.remove(), syncBannerHeight()), 300);
    syncBell();
  };
  const ack = (id) => {
    acked.add(id);
    saveAck();
    drop(id);
    syncBell();
  };
  const api = {
    update(view) {
      let reload = false;
      if (view.gameId !== gameId) {
        gameId = view.gameId;
        last = Number(store.get('localStorage', kLast(), 0)) || 0;
        acked = new Set(store.get('localStorage', kAck(), []));
        for (const id of [...els.keys()]) drop(id);
        reload = true;
      }
      notifs = dedupeNotifs(view.notifs);
      // כרטיס פתיחת מערכה על המסך: הבאנרים מחכים עד שסוגרים אותו (ואז update נקרא שוב)
      if (view.phase !== 'ended' && opts.hold?.()) return syncBell(), false;
      // המשחק נגמר: מסך הסיום נקי מבאנרים ומהפעמון
      if (view.phase === 'ended') {
        last = notifs.reduce((m, n) => Math.max(m, n.id), last);
        store.set('localStorage', kLast(), last);
        api.ackAll();
        return false;
      }
      // התראה שבוטלה (undo) נעלמת גם מהמסך
      for (const id of [...els.keys()]) if (!notifs.some((n) => n.id === id)) drop(id);
      // אחרי טעינה מחדש: באנרים שעוד לא טופלו חוזרים למסך, בלי צליל
      const back = reload ? notifs.filter((n) => n.id <= last && !acked.has(n.id)).slice(-3) : [];
      const news = notifs.filter((n) => n.id > last);
      let fresh = [...back, ...news];
      if (!fresh.length) return syncBell(), false;
      last = Math.max(last, ...fresh.map((n) => n.id));
      store.set('localStorage', kLast(), last);
      // ההדרכה פעילה: ההתראות לא קופצות מעל המסך. הן נשארות ברשימה ובמונה של ״המטה״
      if (opts.quiet?.()) return syncBell(), false;
      // התראה שהיעד שלה כבר על המסך: בלי באנר
      const handled = fresh.filter((n) => opts.intercept?.(n) || opts.here?.(n));
      if (handled.length) {
        for (const n of handled) acked.add(n.id);
        saveAck();
        fresh = fresh.filter((n) => !handled.includes(n));
        if (news.some((n) => handled.includes(n))) sfx.soft();
        if (!fresh.length) return syncBell(), true;
      }
      box = bannerBox();
      for (const n of fresh) {
        const el = document.createElement('div');
        el.className = 'banner';
        el.dataset.notif = n.id;
        el.innerHTML = `<button class="banner-main" data-banner="open"><span class="banner-icon">${esc(n.icon || '🔔')}</span><span class="banner-text"><b dir="auto">${esc(n.title)}</b><span dir="auto">${esc(n.body)}</span></span></button><button class="banner-x" data-banner="close" aria-label="סגירת ההתראה">✕</button>`;
        el.querySelector('[data-banner=open]').onclick = () => api.open(n.id);
        el.querySelector('[data-banner=close]').onclick = () => ack(n.id);
        box.appendChild(el);
        els.set(n.id, el);
        setTimeout(() => drop(n.id), BANNER_MS);
      }
      // לא יותר משלושה באנרים על המסך. הישנים נשארים ברשימה שבמטה
      while (els.size > 3) drop(els.keys().next().value);
      if (news.some((n) => !handled.includes(n))) sfx.ping();
      syncBannerHeight();
      syncBell();
      return true;
    },
    open(id) {
      const n = notifs.find((x) => x.id === Number(id));
      ack(Number(id));
      if (n?.open) onOpen(n.open);
    },
    ackAll() {
      for (const n of notifs) acked.add(n.id);
      saveAck();
      for (const id of [...els.keys()]) drop(id);
      syncBell();
    },
    /** נקרא אחרי כל רינדור: באנר שהפריט שהוא מכריז עליו כבר פתוח נעלם (ונספר כנקרא) */
    sweep() {
      let any = false;
      for (const id of [...els.keys()]) {
        const n = notifs.find((x) => x.id === id);
        if (n && opts.here?.(n)) (any = true), ack(id);
      }
      return any;
    },
    isAcked: (id) => acked.has(id),
    unacked: () => notifs.filter((n) => !acked.has(n.id)).length,
  };
  return api;
}

/**
 * "חדש מאז שהחזקתם את הטלפון הזה": המכשיר זוכר (ב-localStorage, לפי gameId) אילו פריטים כבר היו גלויים בו.
 * כשנכנסים למערכה חדשה, update מחזיר את מה שנוסף מאז, מקובץ לשורות, פעם אחת. list(view) מחזיר
 * [{ key, group, icon, label, open }] של כל מה שגלוי עכשיו (key ייחודי לפריט, group = שורה אחת ברשימה).
 */
export function makeSinceTracker(role, list) {
  let gameId = null;
  let known = null; // { act, keys: Set }
  const k = () => `lc:known:${role}:${gameId}`;
  const save = () => store.set('localStorage', k(), { act: known.act, keys: [...known.keys] });
  return {
    /** ready: המסך באמת מוצג (כרטיס הפתיחה נסגר, הדף לא ברקע). מחזיר שורות להצגה או null */
    update(view, ready) {
      if (view.gameId !== gameId) {
        gameId = view.gameId;
        const saved = store.get('localStorage', k(), null);
        known = saved && Array.isArray(saved.keys) ? { act: Number(saved.act) || 0, keys: new Set(saved.keys) } : null;
      }
      if (view.phase !== 'play' || !ready) return null;
      const items = list(view);
      if (!known) {
        known = { act: view.act, keys: new Set(items.map((x) => x.key)) };
        save();
        return null;
      }
      const fresh = view.act > known.act ? items.filter((x) => !known.keys.has(x.key)) : [];
      const size = known.keys.size;
      for (const x of items) known.keys.add(x.key);
      if (view.act !== known.act || known.keys.size !== size) {
        known.act = view.act;
        save();
      }
      if (!fresh.length) return null;
      const rows = new Map();
      for (const x of fresh) {
        const r = rows.get(x.group) || { icon: x.icon, label: x.label, open: x.open, n: 0, unit: x.unit };
        r.n += 1;
        rows.set(x.group, r);
      }
      return [...rows.values()];
    },
  };
}

/** טוסט כשהטלפון השני עשה משהו (סימון ללוח, שבירת גרסה, פתיחת נעילה) */
export function makeFeedWatch(role) {
  let gameId = null;
  let last = 0;
  return {
    update(view) {
      const feed = view.feed || [];
      const max = feed.reduce((m, f) => Math.max(m, f.id), 0);
      if (view.gameId !== gameId) {
        gameId = view.gameId;
        const saved = store.get('localStorage', `lc:feed:${role}:${gameId}`, null);
        last = saved === null ? max : Number(saved) || 0;
      }
      for (const f of feed) {
        if (f.id <= last || !f.by || f.by === role || view.phase !== 'play') continue;
        if (f.kind === 'break') {
          // הרגע הגדול של החקירה מגיע גם לטלפון השני, לא כטוסט רגיל
          moment({ icon: '💥', title: f.text, body: 'הגרסה החדשה מוצגת בטלוויזיה', cls: 'break' });
          sfx.crack();
        } else toast(`${f.by === 'victim' ? '📱' : '🗂️'} ${f.text}`);
      }
      if (max !== last) {
        last = max;
        store.set('localStorage', `lc:feed:${role}:${gameId}`, last);
      }
    },
  };
}

// ---------- ניווט: כפתור "אחורה" של אנדרואיד נשאר בתוך האפליקציה ----------
/**
 * onRoute(route) נקרא כשהדפדפן חוזר אחורה/קדימה. onBack() מחזיר true אם "אחורה" טופל מקומית
 * (למשל סגירת מגירה), ואז נשארים באותו מסך.
 */
export function makeRouter(onRoute, onBack) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let stack = []; // שיקוף של מה שדחפנו להיסטוריה מאז הטעינה
  let cur = null;
  window.addEventListener('popstate', (e) => {
    const st = e.state;
    if (onBack?.()) {
      history.pushState({ lc: 1, route: cur }, '');
      return;
    }
    if (!st || !st.lc || st.lc === 'root') {
      // הגענו לקצה: נשארים במסך הראשי במקום לצאת מהמשחק
      history.pushState({ lc: 1, route: st?.home || cur }, '');
      stack = [];
      if (st?.home) {
        cur = st.home;
        onRoute(cur);
      }
      return;
    }
    stack.pop();
    cur = st.route;
    onRoute(cur);
  });
  return {
    init(route, home) {
      cur = route;
      if (history.state?.lc === 1) history.replaceState({ lc: 1, route }, '');
      else {
        history.replaceState({ lc: 'root', home }, '');
        history.pushState({ lc: 1, route }, '');
      }
    },
    go(route) {
      if (same(route, cur)) return;
      stack.push(cur);
      cur = route;
      history.pushState({ lc: 1, route }, '');
    },
    /** כפתור "חזרה" שבמסך: אם המסך הקודם בהיסטוריה הוא היעד, חוזרים באמת. אחרת מחליפים במקום */
    up(route) {
      if (stack.length && same(stack[stack.length - 1], route)) return history.back(), true;
      cur = route;
      history.replaceState({ lc: 1, route }, '');
      return false;
    },
    /** "חזרה" למסך הקודם, מה שהוא לא יהיה (למשל ממטה החקירה או מהחיפוש). מחזיר false אם אין לאן */
    back() {
      if (!stack.length) return false;
      history.back();
      return true;
    },
    /** עדכון שקט של המסך הנוכחי (למשל אחרי איפוס משחק) */
    replace(route) {
      cur = route;
      history.replaceState({ lc: 1, route }, '');
    },
  };
}

// ---------- רינדור: בלי החלפת DOM מיותרת, עם זיכרון גלילה לכל מסך ----------
// עדכון שהגיע מהשרת בזמן שהמשתמש גולל או נוגע במסך לא מחליף את ה-DOM מיד: הוא ממתין לסוף הגלילה
// (scrollend, או 250ms בלי תנועה) ולהרמת האצבע. כך גלילה בצ׳אט ארוך לא נתקעת, ולחיצה ארוכה לאישור
// לא מאבדת את הכפתור שמתחת לאצבע. החלפה שנדחתה לא מחכה יותר מ-MAX_DEFER_MS.
const IDLE_MS = 250;
const MAX_DEFER_MS = 3000;
let remoteDepth = 0;
let lastScroll = -1e9;
let ownScrollUntil = 0;
const downPointers = new Set();
const deferred = new Map(); // root -> { html, key, opts, since }
let deferTimer = null;
/** מריץ fn (בדרך כלל app.update) כעדכון מהשרת: רינדור שלו יכול להידחות בזמן גלילה / נגיעה */
export function fromServer(fn) {
  remoteDepth++;
  try {
    return fn();
  } finally {
    remoteDepth--;
  }
}
const busy = () => downPointers.size > 0 || performance.now() - lastScroll < IDLE_MS;
const markScroll = () => {
  if (performance.now() > ownScrollUntil) lastScroll = performance.now();
};
const opt = { capture: true, passive: true };
window.addEventListener('scroll', markScroll, opt);
window.addEventListener('touchmove', markScroll, opt);
window.addEventListener('wheel', markScroll, opt);
window.addEventListener('scrollend', () => ((lastScroll = -1e9), flushDeferredSoon()), opt);
window.addEventListener('pointerdown', (e) => downPointers.add(e.pointerId), opt);
for (const ev of ['pointerup', 'pointercancel'])
  window.addEventListener(
    ev,
    (e) => {
      downPointers.delete(e.pointerId);
      flushDeferredSoon();
    },
    opt,
  );
window.addEventListener('blur', () => (downPointers.clear(), flushDeferredSoon()));
function flushDeferredSoon(ms = 0) {
  if (!deferred.size) return;
  clearTimeout(deferTimer);
  deferTimer = setTimeout(flushDeferred, ms);
}
function flushDeferred() {
  deferTimer = null;
  const now = performance.now();
  for (const [root, d] of [...deferred]) {
    if (busy() && now - d.since < MAX_DEFER_MS) continue;
    deferred.delete(root);
    if (!root.isConnected) continue;
    if (renderKeepScroll(root, d.html, d.key, d.opts)) root.dispatchEvent(new CustomEvent('lc:render'));
  }
  if (deferred.size) flushDeferredSoon(100);
}

const scrollMem = new Map(Object.entries(store.get('sessionStorage', 'lc:scroll', {})));
const saveScroll = () => store.set('sessionStorage', 'lc:scroll', Object.fromEntries([...scrollMem].slice(-60)));
window.addEventListener('pagehide', () => {
  const root = document.getElementById('root');
  const el = root?.querySelector('[data-scroll]');
  if (el && root._key) scrollMem.set(root._key, el.scrollTop);
  saveScroll();
});
export const forgetScroll = () => (scrollMem.clear(), saveScroll());

/**
 * מחליף את תוכן root ב-html, אלא אם לא השתנה דבר. מחזיר true אם ה-DOM הוחלף.
 * key = זהות המסך. אפשרויות: bottom (מסך שנפתח בתחתיתו), anchor (סלקטור לגלול אליו),
 * toBottom (לגלול לתחתית בכל מקרה), fresh (להתעלם מזיכרון הגלילה).
 * שדה קלט ממוקד (input[data-keep]) לא מוחלף: מתעדכנים רק אזורי [data-dyn].
 */
export function renderKeepScroll(root, html, key, { bottom = false, anchor = null, toBottom = false, fresh = false } = {}) {
  const sameKey = root._key === key;
  if (sameKey && root._html === html && !anchor && !toBottom) return deferred.delete(root), false;
  if (remoteDepth && sameKey && !anchor && !toBottom && busy()) {
    const d = deferred.get(root);
    const since = d?.since ?? performance.now();
    if (performance.now() - since < MAX_DEFER_MS) {
      deferred.set(root, { html, key, opts: { bottom, fresh }, since });
      flushDeferredSoon(IDLE_MS);
      return false;
    }
  }
  deferred.delete(root);
  const old = root.querySelector('[data-scroll]');
  let top = null;
  let atBottom = false;
  const subs = {};
  if (old && root._key !== undefined) {
    scrollMem.set(root._key, old.scrollTop);
    if (sameKey) {
      top = old.scrollTop;
      atBottom = old.scrollHeight - old.scrollTop - old.clientHeight < 60;
      root.querySelectorAll('[data-keepscroll]').forEach((el) => (subs[el.dataset.keepscroll] = el.scrollTop));
    }
  }
  const ae = document.activeElement;
  if (sameKey && ae && root.contains(ae) && ae.matches?.('input[data-keep]') && !anchor && !toBottom) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const olds = [...root.querySelectorAll('[data-dyn]')];
    const news = [...tpl.content.querySelectorAll('[data-dyn]')];
    const still = [...tpl.content.querySelectorAll('input[data-keep]')].some((i) => i.dataset.keep === ae.dataset.keep && i.disabled === ae.disabled);
    if (still && olds.length && olds.length === news.length && olds.every((o, i) => o.dataset.dyn === news[i].dataset.dyn)) {
      olds.forEach((o, i) => {
        if (o.innerHTML !== news[i].innerHTML) o.innerHTML = news[i].innerHTML;
      });
      root._html = html;
      return true;
    }
  }
  const vals = {};
  let focusKey = null;
  let sel = null;
  root.querySelectorAll('input[data-keep]').forEach((i) => {
    vals[i.dataset.keep] = i.value;
    if (i === ae) {
      focusKey = i.dataset.keep;
      sel = [i.selectionStart, i.selectionEnd];
    }
  });
  root.innerHTML = html;
  root._html = html;
  root._key = key;
  root.querySelectorAll('input[data-keep]').forEach((i) => {
    if (i.dataset.keep in vals && sameKey) i.value = vals[i.dataset.keep];
    if (sameKey && i.dataset.keep === focusKey && !i.disabled) {
      i.focus({ preventScroll: true });
      try {
        i.setSelectionRange(sel[0], sel[1]);
      } catch {}
    }
  });
  for (const [k, v] of Object.entries(subs)) {
    const el = root.querySelector(`[data-keepscroll="${k}"]`);
    if (el) el.scrollTop = v;
  }
  const el = root.querySelector('[data-scroll]');
  if (!el) return true;
  ownScrollUntil = performance.now() + 100; // הגלילה שלנו לא נחשבת גלילה של המשתמש
  const target = anchor ? el.querySelector(anchor) : null;
  let toEnd = false;
  if (toBottom) toEnd = true;
  else if (target) {
    el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - Math.min(90, el.clientHeight / 4);
  } else if (top !== null) {
    if (bottom && atBottom) toEnd = true;
    else el.scrollTop = top;
  } else if (!fresh && scrollMem.has(key)) el.scrollTop = scrollMem.get(key);
  else if (bottom) toEnd = true;
  else el.scrollTop = 0;
  if (toEnd) stickToEnd(el);
  return true;
}

/**
 * גלילה לתחתית. עם content-visibility הגובה של שורות מחוץ למסך משוער, וכשהשורות האחרונות נפרסות באמת
 * scrollHeight משתנה: מתקנים שוב בפריימים הבאים, כל עוד המשתמש לא גלל בעצמו.
 */
function stickToEnd(el, tries = 40, still = 0, lastH = -1) {
  const t0 = lastScroll;
  ownScrollUntil = performance.now() + 100;
  el.scrollTop = el.scrollHeight;
  if (tries <= 0) return;
  requestAnimationFrame(() => {
    if (!el.isConnected || lastScroll !== t0) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    // מסיימים רק אחרי שהגובה התייצב כמה פריימים ברצף (שורות מחוץ למסך נפרסות באמת רק כשמתקרבים אליהן)
    const calm = gap <= 1 && el.scrollHeight === lastH ? still + 1 : 0;
    if (calm < 4) stickToEnd(el, tries - 1, calm, el.scrollHeight);
  });
}

/** ספירות לאחור ושעונים שמתעדכנים בלי רינדור מלא: [data-clock], [data-until] */
export function tickTimers(root, now, rerender) {
  root.querySelectorAll('[data-clock]').forEach((el) => {
    const t = fmtClock(now);
    if (el.textContent !== t) el.textContent = t;
  });
  let expired = false;
  root.querySelectorAll('[data-until]').forEach((el) => {
    const left = Number(el.dataset.until) - now;
    if (left <= 0) expired = true;
    else {
      const t = fmtClock(left + 999);
      if (el.textContent !== t) el.textContent = t;
    }
  });
  if (expired) rerender();
}

/**
 * אוסף פריטים "חדשים" שבאמת נגללו לתוך המסך ושולח אותם כאצווה אחת.
 * קוראים ל-observe(root) אחרי כל החלפת DOM. הפריטים מסומנים ב-[data-newkey].
 */
export function makeSeenTracker(send) {
  const pending = new Set();
  // מפתח -> מתי נשלח. אם הפריט עדיין מוצג כחדש זמן רב אחרי השליחה (הפעולה אבדה בתור, או בוטלה בשרת), שולחים שוב
  const sent = new Map();
  const RESEND_MS = 20000;
  let io = null;
  let timer = null;
  const flush = () => {
    timer = null;
    if (!pending.size) return;
    const ids = [...pending];
    if (send(ids)) {
      pending.clear();
      const now = Date.now();
      ids.forEach((k) => sent.set(k, now));
    } else timer = setTimeout(flush, 2000);
  };
  const add = (keys) => {
    const now = Date.now();
    for (const k of keys) if (k && !(now - (sent.get(k) ?? -Infinity) < RESEND_MS)) pending.add(k);
    // אצווה כל ~1.5 שניות: כל seen גורם לשרת לשלוח תצוגה חדשה ולרינדור מחדש של המסך
    if (pending.size && !timer) timer = setTimeout(flush, 1500);
  };
  const api = {
    add,
    observe(root) {
      if (!root._seenHook) {
        // רינדור שנדחה (בזמן גלילה) והוחל מאוחר יותר
        root._seenHook = true;
        root.addEventListener('lc:render', () => api.observe(root));
      }
      io?.disconnect();
      io = null;
      const items = root.querySelectorAll('[data-newkey]');
      if (!items.length) return;
      const scroller = root.querySelector('[data-scroll]');
      if (!('IntersectionObserver' in window) || !scroller) return add([...items].map((e) => e.dataset.newkey));
      io = new IntersectionObserver(
        (entries) => add(entries.filter((e) => e.isIntersecting).map((e) => e.target.dataset.newkey)),
        { root: scroller, threshold: 0.5 },
      );
      items.forEach((e) => io.observe(e));
    },
    /** אחרי undo בשרת פריט יכול לחזור להיות "חדש" */
    reset() {
      sent.clear();
    },
  };
  return api;
}

/**
 * לחיצה ארוכה על פריט (selector) כדרך נוספת לפעולה, למשל סימון ללוח. onLong(el) נקרא אחרי ms בלי תזוזה.
 * ההקשה שמסיימת את הלחיצה הארוכה נבלעת, כדי שלא תפעיל גם את הכפתור שמתחת.
 */
export function bindLongPress(root, selector, onLong, ms = 520) {
  let timer = null;
  let start = null;
  let swallowUntil = 0;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    start = null;
  };
  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.(selector);
    if (!el || e.target.closest('input, [data-nolong]') || (e.button !== undefined && e.button > 0)) return;
    cancel();
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      timer = null;
      if (!el.isConnected) return;
      swallowUntil = Date.now() + 700;
      onLong(el);
    }, ms);
  });
  root.addEventListener('pointermove', (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
  });
  for (const ev of ['pointerup', 'pointercancel', 'scroll']) root.addEventListener(ev, cancel, true);
  root.addEventListener(
    'click',
    (e) => {
      if (Date.now() < swallowUntil) {
        swallowUntil = 0;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
  root.addEventListener('contextmenu', (e) => e.target.closest?.(selector) && e.preventDefault());
}

/** לחיצה ארוכה לאישור: [data-hold="name"]. onDone(name) נקרא אחרי ms רצופים */
export function bindHold(root, onDone, ms = 1500) {
  let cancel = null;
  root.addEventListener('contextmenu', (e) => e.target.closest?.('[data-hold]') && e.preventDefault());
  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('[data-hold]');
    if (!el || el.disabled) return;
    cancel?.();
    el.style.setProperty('--hold-ms', `${ms}ms`);
    el.classList.add('holding');
    const name = el.dataset.hold;
    const timer = setTimeout(() => {
      // הכפתור הוחלף באמצע ההחזקה (הגיע מצב חדש): מחפשים את אותו כפתור במסך החדש
      const cur = el.isConnected ? el : root.querySelector(`[data-hold="${CSS.escape(name)}"]`);
      const ok = !!cur && !cur.disabled;
      stop();
      if (ok) {
        sfx.buzz(80);
        onDone(name);
      }
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      el.classList.remove('holding');
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      cancel = null;
    };
    cancel = stop;
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });
  // מקלדת / קורא מסך: Enter כפול במקום החזקה
  let armed = 0;
  root.addEventListener('keydown', (e) => {
    const el = e.target.closest?.('[data-hold]');
    if (!el || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (Date.now() - armed < 3000) return (armed = 0), onDone(el.dataset.hold);
    armed = Date.now();
    toast('לחצו שוב לאישור');
  });
}

/** באנרים וטוסטים יושבים מתחת לכותרת של המסך, ובמטה החקירה מתחת ללשוניות (כדי לא לכסות אותן) */
export function placeNotices(root) {
  let y = 6;
  for (const el of root.querySelectorAll('.statusbar, .appbar, .topbar, .seg')) {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > y && r.bottom < window.innerHeight * 0.5) y = r.bottom;
  }
  document.documentElement.style.setProperty('--notice-top', `${Math.round(y + 6)}px`);
  // טוסטים יושבים מעל הרצועה התחתונה הגבוהה ביותר (ניווט, שדה הודעה, כפתורי פעולה)
  let low = window.innerHeight;
  for (const el of root.querySelectorAll('.sysbar, .tabs, .dock, .composer, .coach')) {
    const r = el.getBoundingClientRect();
    if (r.height && r.top > window.innerHeight * 0.45 && r.top < low) low = r.top;
  }
  document.documentElement.style.setProperty('--toast-bottom', `${Math.round(window.innerHeight - low)}px`);
}
