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
  const a = Math.max(0, j - span);
  const b = Math.min(str.length, j + needle.length + span);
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
export function connect(role, onMsg, onStatus) {
  let ws = null;
  let retry = 0;
  let timer = null;
  let lastWarn = 0;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/`;
  function open() {
    clearTimeout(timer);
    timer = null;
    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => {
      retry = 0;
      sock.send(JSON.stringify({ t: 'hello', role }));
      onStatus?.(true);
    };
    sock.onmessage = (e) => onMsg(JSON.parse(e.data));
    sock.onclose = () => {
      if (ws !== sock) return;
      onStatus?.(false);
      timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
    };
    sock.onerror = () => sock.close();
  }
  // חזרה מנעילת מסך / רשת: לא מחכים ל-backoff
  const kick = () => {
    if (document.visibilityState !== 'visible') return;
    if (!ws || ws.readyState > 1) {
      retry = 0;
      open();
    }
  };
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('online', kick);
  window.addEventListener('pageshow', kick);
  open();
  return {
    /** מחזיר false אם הפעולה לא נשלחה. quiet: בלי טוסט (לפעולות רקע כמו seen) */
    act(a, { quiet = false } = {}) {
      if (ws?.readyState === 1) {
        ws.send(JSON.stringify({ t: 'act', a }));
        return true;
      }
      if (!quiet && Date.now() - lastWarn > 2500) {
        lastWarn = Date.now();
        toast('אין חיבור כרגע. נסו שוב בעוד רגע', 'err');
      }
      kick();
      return false;
    },
  };
}

// ---------- שעון משחק מקומי (השרת שולח רק בשינויים) ----------
export function makeClock() {
  let base = 0;
  let at = 0;
  let running = false;
  let scale = 1;
  return {
    sync(view) {
      scale = view.timeScale || 1; // האצת שעון לבדיקות
      base = view.clock;
      at = performance.now();
      running = view.phase === 'play' && !view.paused;
    },
    now: () => (running ? base + (performance.now() - at) * scale : base),
  };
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

// ---------- הקראת תמלול (אופציונלי, רק אם יש קול עברי) ----------
export const tts = {
  voice: null,
  init() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      this.voice = speechSynthesis.getVoices().find((v) => /^(he|iw)([-_]|$)/i.test(v.lang)) || null;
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
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.dir = 'auto';
  el.textContent = text;
  const life = action ? 7000 : 3200;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act';
    b.textContent = action.label;
    b.addEventListener('click', () => {
      el.remove();
      action.run();
    });
    el.append(' ', b);
    el.classList.add('has-act');
  }
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.classList.add('out'), life);
  setTimeout(() => el.remove(), life + 500);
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
 * ואז היא לא מוצגת כבאנר.
 */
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
      notifs = view.notifs || [];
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
      // התראה שהיעד שלה כבר על המסך: בלי באנר
      const handled = fresh.filter((n) => opts.intercept?.(n));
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
    isAcked: (id) => acked.has(id),
    unacked: () => notifs.filter((n) => !acked.has(n.id)).length,
  };
  return api;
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
  if (sameKey && root._html === html && !anchor && !toBottom) return false;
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
  const target = anchor ? el.querySelector(anchor) : null;
  if (toBottom) el.scrollTop = el.scrollHeight;
  else if (target) {
    el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - Math.min(90, el.clientHeight / 4);
  } else if (top !== null) el.scrollTop = bottom && atBottom ? el.scrollHeight : top;
  else if (!fresh && scrollMem.has(key)) el.scrollTop = scrollMem.get(key);
  else el.scrollTop = bottom ? el.scrollHeight : 0;
  return true;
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
  const sent = new Set();
  let io = null;
  let timer = null;
  const flush = () => {
    timer = null;
    if (!pending.size) return;
    const ids = [...pending];
    if (send(ids)) {
      pending.clear();
      ids.forEach((k) => sent.add(k));
    } else timer = setTimeout(flush, 2000);
  };
  const add = (keys) => {
    for (const k of keys) if (k && !sent.has(k)) pending.add(k);
    if (pending.size && !timer) timer = setTimeout(flush, 500);
  };
  return {
    add,
    observe(root) {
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
      const ok = el.isConnected;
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
}
