// כלים משותפים לכל הלקוחות: חיבור, צליל, רטט, Wake Lock, הקראה, טוסטים והתראות.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** טקסט מרובה שורות -> HTML בטוח */
export const para = (s) => esc(s).replace(/\n/g, '<br>');

export function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

// ---------- חיבור WebSocket עם התחברות מחדש ----------
export function connect(role, onMsg, onStatus) {
  let ws = null;
  let retry = 0;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/`;
  function open() {
    ws = new WebSocket(url);
    ws.onopen = () => {
      retry = 0;
      ws.send(JSON.stringify({ t: 'hello', role }));
      onStatus?.(true);
    };
    ws.onmessage = (e) => onMsg(JSON.parse(e.data));
    ws.onclose = () => {
      onStatus?.(false);
      setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
    };
    ws.onerror = () => ws.close();
  }
  open();
  return {
    act(a) {
      if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'act', a }));
    },
  };
}

// ---------- שעון משחק מקומי (השרת שולח רק בשינויים) ----------
export function makeClock() {
  let base = 0;
  let at = 0;
  let running = false;
  return {
    sync(view) {
      base = view.clock;
      at = performance.now();
      running = view.phase === 'play' && !view.paused;
    },
    now: () => (running ? base + (performance.now() - at) : base),
  };
}

// ---------- צליל ורטט ----------
let audioCtx = null;
export const sfx = {
  /** חייב להיקרא מתוך לחיצה של המשתמש */
  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !audioCtx) audioCtx = new AC();
      audioCtx?.resume?.();
    } catch {}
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
  ping() {
    this.tone([880, 1175]);
    if ('vibrate' in navigator) navigator.vibrate([120, 60, 120]);
  },
  drama() {
    this.tone([392, 311, 262], 0.22, 0.18);
    if ('vibrate' in navigator) navigator.vibrate(300);
  },
  soft() {
    this.tone([660], 0.08, 0.08);
  },
};

// ---------- Wake Lock: רק ב-secure context ורק אם הדפדפן תומך ----------
export function keepAwake() {
  if (!window.isSecureContext || !('wakeLock' in navigator)) return false;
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
  return true;
}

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
export function toast(text, kind = '') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3100);
}

// ---------- התראות נכנסות (באנר כמו בטלפון) ----------
export function makeNotifier(role, onOpen) {
  let gameId = null;
  let last = 0;
  const key = () => `lc:notif:${role}:${gameId}`;
  let box = null;
  return {
    update(view) {
      if (view.gameId !== gameId) {
        gameId = view.gameId;
        last = Number(localStorage.getItem(key()) || 0);
      }
      const fresh = (view.notifs || []).filter((n) => n.id > last);
      if (!fresh.length) return;
      last = Math.max(...fresh.map((n) => n.id));
      try {
        localStorage.setItem(key(), String(last));
      } catch {}
      if (!box) {
        box = document.createElement('div');
        box.id = 'banners';
        document.body.appendChild(box);
      }
      for (const n of fresh) {
        const el = document.createElement('button');
        el.className = 'banner';
        el.innerHTML = `<span class="banner-icon">${esc(n.icon || '🔔')}</span><span class="banner-text"><b>${esc(n.title)}</b><span>${esc(n.body)}</span></span><span class="banner-now">עכשיו</span>`;
        const close = () => {
          el.classList.add('out');
          setTimeout(() => el.remove(), 300);
        };
        el.onclick = () => {
          close();
          if (n.open) onOpen(n.open);
        };
        box.appendChild(el);
        setTimeout(close, 9000);
      }
      sfx.ping();
    },
  };
}

/** שומר מיקום גלילה בין רינדורים. key משתנה => גלילה לפי ברירת המחדל של המסך. */
export function renderKeepScroll(root, html, key, { bottom = false } = {}) {
  const old = root.querySelector('[data-scroll]');
  const prevKey = root.dataset.scrollKey;
  let top = null;
  let atBottom = false;
  if (old && prevKey === key) {
    top = old.scrollTop;
    atBottom = old.scrollHeight - old.scrollTop - old.clientHeight < 60;
  }
  root.innerHTML = html;
  root.dataset.scrollKey = key;
  const el = root.querySelector('[data-scroll]');
  if (!el) return;
  if (top === null) el.scrollTop = bottom ? el.scrollHeight : 0;
  else el.scrollTop = bottom && atBottom ? el.scrollHeight : top;
}
