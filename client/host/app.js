// מסך המארח: אשף קצר שמכין את הערב מהמחשב שמחובר לטלוויזיה. בוחרים תיק, מחברים טלפונים, בודקים מסך וקול, ופותחים את התיק.
// עצמאי בכוונה (בלי shared/util.js): מדבר עם השרת דרך /api/host/* (מותר רק מהמחשב עצמו), ומחזיק WebSocket פתוח
// בלי תפקיד, רק כדי שהשרת ידע שהחלון עדיין פתוח (כלב השמירה של המפעיל).
// הטלוויזיה עצמה (/?role=tv) נטענת בתוך החלון הזה, כך שמסך מלא, נעילת השינה והקול נשמרים, ו-F2 פותח את תפריט המארח.

const root = document.getElementById('root');
const qs = new URLSearchParams(location.search);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const pad2 = (n) => String(n).padStart(2, '0');
const fmtClock = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  return h ? `${h}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}` : `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`;
};
const lsGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

// אחרי כמה זמן בלי אף טלפון מחובר נפתחת מגירת העזרה (‎?trouble_ms=N לבדיקות)
const TROUBLE_MS = Math.max(500, Number(qs.get('trouble_ms')) || 45000);
const POLL_MS = 1000;
const WINDOWS = /Windows/i.test(navigator.userAgent);
const STEPS = [
  { tab: 'בוחרים תיק', title: 'בוחרים תיק', sub: 'איזו תעלומה פותחים הערב?' },
  { tab: 'מחברים טלפונים', title: 'מחברים טלפונים', sub: 'כל טלפון סורק קוד אחד' },
  { tab: 'בודקים מסך וקול', title: 'בודקים מסך וקול', sub: 'דקה אחת, וחוסכים הפתעות באמצע' },
  { tab: 'מתחילים', title: 'מתחילים', sub: 'הכול מוכן?' },
];
const PHONE = {
  victim: { ico: '📱', name: 'הטלפון של הקורבן', has: 'הודעות · גלריה · פתקים' },
  police: { ico: '🗂️', name: 'תיק המשטרה', has: 'מסמכים · עדויות · חקירות' },
};
const PHASE = { lobby: 'עוד לא התחיל', play: 'במשחק', interlude: 'בהפסקה בין מערכות', ended: 'הסתיים' };
const SAFE = [
  ['0', 'בלי'],
  ['2.5', 'רגילים'],
  ['5', 'רחבים'],
];

const st = {
  step: 0,
  info: null,
  sel: null, // 'saved' או מזהה תיק
  modal: null, // { kind: 'new' | 'quit' | 'admin', next? }
  drawer: false,
  drawerSeen: false,
  phonesAt: 0, // מתי נכנסנו לשלב הטלפונים
  everPhone: false,
  safe: SAFE.some(([v]) => v === lsGet('lc:tv:safe')) ? lsGet('lc:tv:safe') : '2.5',
  sound: 'idle', // idle | wait | ok | novoice | off
  wake: 'idle', // idle | on | no
  board: false,
  menu: false,
  closed: null, // 'quit' | 'lost'
  failSince: null,
  busy: false,
};

// ---------- עזרי DOM ----------
const $ = (sel, el = root) => el.querySelector(sel);
/** מחליף HTML רק כשהשתנה, כדי שאנימציות (החותמת) לא יתחילו מחדש בכל עדכון */
function put(el, html) {
  if (!el || el.__h === html) return false;
  el.__h = html;
  el.innerHTML = html;
  return true;
}
function toast(text, kind = '') {
  let box = document.getElementById('h-toasts');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'h-toasts' });
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const el = Object.assign(document.createElement('div'), { className: `h-toast ${kind ? 'h-err' : ''}`, textContent: text });
  box.appendChild(el);
  setTimeout(() => el.classList.add('h-out'), 3200);
  setTimeout(() => el.remove(), 3700);
}

// ---------- שרת ----------
async function api(route, body) {
  const res = await fetch(`/api/host/${route}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'משהו השתבש. נסו שוב');
  return data;
}
function takeInfo(info) {
  const first = !st.info;
  st.info = info;
  st.failSince = null;
  if (info.presence.victim || info.presence.police) st.everPhone = true;
  if (first) {
    st.sel = info.game.inProgress ? 'saved' : info.game.caseId;
    // הכתובת שנבחרה בפעם הקודמת, אם היא עדיין קיימת
    const want = lsGet('lc:host:addr');
    if (want && want !== info.selected && info.interfaces.some((i) => i.address === want)) pickAddress(want);
  }
  if (st.sel !== 'saved' && !info.cases.some((c) => c.id === st.sel)) st.sel = info.game.inProgress ? 'saved' : info.game.caseId;
  if (st.sel === 'saved' && !info.game.inProgress) st.sel = info.game.caseId;
}
async function poll() {
  if (st.closed === 'quit') return;
  try {
    takeInfo(await api('info'));
    if (st.closed === 'lost') return location.reload();
  } catch {
    st.failSince ??= performance.now();
    // השרת נסגר (למשל מהמפעיל): אחרי כמה שניות מפסיקים לחכות
    if (performance.now() - st.failSince > 8000 && st.info) st.closed = 'lost';
  }
  tick();
}
async function pickAddress(address) {
  try {
    takeInfo(await api('network', { address }));
    lsSet('lc:host:addr', address);
  } catch (e) {
    toast(e.message, 'err');
  }
  render();
}
/** חיבור פתוח בלי תפקיד: סימן חיים לכלב השמירה של המפעיל. מתחבר מחדש לבד */
function presence() {
  if (st.closed === 'quit') return;
  try {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/`);
    ws.onclose = () => setTimeout(presence, 2000);
    ws.onerror = () => {};
  } catch {
    setTimeout(presence, 5000);
  }
}

// ---------- קול: כמו בטלוויזיה (צליל קצר + משפט ב-speechSynthesis עם קול עברי) ----------
// קול עברי טוב ככל האפשר: קודם קולות ״Natural״ (העצביים של Edge, למשל Avri / Hila), אחר כך קולות רשת, ורק בסוף הקול המקומי הישן
const heVoices = (all) => all.filter((v) => /^(he|iw)([-_]|$)/i.test(v.lang));
const voiceScore = (v) => (/natural|neural/i.test(v.name) ? 8 : 0) + (/online|wavenet|premium|enhanced/i.test(v.name) ? 4 : 0) + (v.localService === false ? 2 : 0) + (/hila|avri/i.test(v.name) ? 1 : 0);
const bestHebrewVoice = (all) => heVoices(all).sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
const sound = (() => {
  let ctx = null;
  let voice = null;
  let known = !('speechSynthesis' in window);
  const pick = () => {
    try {
      const all = speechSynthesis.getVoices();
      voice = bestHebrewVoice(all);
      if (all.length) known = true;
    } catch {}
  };
  if ('speechSynthesis' in window) {
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', () => (pick(), tick()));
    // יש דפדפנים שלא מודיעים כשאין קולות בכלל
    setTimeout(() => ((known = true), tick()), 3000);
  }
  const running = () => !!ctx && ctx.state === 'running';
  function tone(freqs, dur, vol) {
    const t0 = ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      const t = t0 + i * dur;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.6);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur * 1.7);
    });
  }
  return {
    /** true / false, או null כשעוד לא ידוע */
    get voiceOk() {
      return known ? !!voice : null;
    },
    /** שם הקול שנבחר, והאם הוא קול ״טבעי״ (עצבי) */
    get voiceName() {
      return voice ? voice.name : '';
    },
    get voiceNatural() {
      return !!voice && voiceScore(voice) >= 4;
    },
    async test() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC && !ctx) ctx = new AC();
        if (ctx && ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1500))]);
      } catch {}
      if (!running()) return 'off';
      tone([523, 659, 784, 1047], 0.16, 0.16);
      pick();
      if (!known) return 'wait';
      if (!voice) return 'novoice';
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance('בדיקת קול. אם שומעים אותי, הכול מוכן לערב.');
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = 0.95;
        setTimeout(() => speechSynthesis.speak(u), 750);
      } catch {}
      return 'ok';
    },
  };
})();

// ---------- המחשב נשאר ער ----------
let wakeLock = null;
async function keepAwake() {
  if (!window.isSecureContext || !('wakeLock' in navigator)) {
    st.wake = 'no';
    return;
  }
  if (wakeLock && !wakeLock.released) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    st.wake = 'on';
    wakeLock.addEventListener('release', () => ((st.wake = 'idle'), tick()));
  } catch {
    if (st.wake !== 'on') st.wake = 'idle';
  }
  tick();
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && keepAwake());
document.addEventListener('pointerdown', keepAwake, { passive: true });

// ---------- מסך מלא ----------
const isFull = () => !!document.fullscreenElement;
async function toggleFull() {
  try {
    if (isFull()) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    toast('לא הצלחנו לעבור למסך מלא. אפשר ללחוץ F11', 'err');
  }
}
document.addEventListener('fullscreenchange', () => render());

// ---------- מעבר בין שלבים ----------
function setStep(n) {
  st.step = Math.min(STEPS.length - 1, Math.max(0, n));
  if (st.step === 1) {
    st.phonesAt = performance.now();
    st.drawerSeen = false;
  } else st.drawer = false;
  render();
  $('.h-nav .h-primary, .h-nav .h-go, .h-launch .h-primary')?.focus({ preventScroll: true });
}
/** יוצאים משלב בחירת התיק: ממשיכים את השמור, או פותחים משחק חדש (עם אישור אם יש התקדמות למחוק) */
function go(n) {
  if (!st.info) return;
  if (st.step !== 0 || n === 0) return setStep(n);
  const g = st.info.game;
  if (st.sel === 'saved' || (!g.inProgress && st.sel === g.caseId)) return setStep(n);
  if (g.inProgress) {
    st.modal = { kind: 'new', next: n };
    return render();
  }
  newGame(st.sel, n);
}
async function newGame(caseId, next) {
  if (st.busy) return;
  st.busy = true;
  try {
    takeInfo(await api('new', { caseId }));
    st.sel = caseId;
    st.modal = null;
    st.everPhone = false;
    setStep(next);
  } catch (e) {
    toast(e.message, 'err');
    render();
  } finally {
    st.busy = false;
  }
}
async function quit() {
  st.busy = true;
  try {
    await api('quit', {});
    st.closed = 'quit';
    st.modal = null;
    st.board = false;
    try {
      if (isFull()) await document.exitFullscreen();
    } catch {}
    render();
    // חלון אפליקציה שהמפעיל פתח נסגר לבד; בדפדפן רגיל נשארת ההודעה ״אפשר לסגור את החלון״
    setTimeout(() => window.close(), 900);
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    st.busy = false;
  }
}

// ---------- הטלוויזיה בתוך החלון ----------
const boardUrl = () => `/?role=tv&safe=${encodeURIComponent(st.safe)}`;
function openBoard(push = true) {
  lsSet('lc:tv:safe', st.safe);
  st.board = true;
  st.menu = false;
  st.modal = null;
  st.drawer = false;
  // הכתובת בחלון נשארת של מסך המארח (?board=1): רענון (F5) חוזר ללוח בתוך המארח, עם F2 וכפתור הסגירה; ״אחורה״ מחזיר למסך ההכנה
  if (push) history.pushState({ lcBoard: true }, '', '/host/?board=1');
  render();
}
function closeBoard() {
  st.board = false;
  st.menu = false;
  render();
}
window.addEventListener('popstate', () => {
  if (history.state?.lcBoard) openBoard(false);
  else if (st.board) closeBoard();
});
function hostKey(e) {
  if (e.key === 'F2' && st.board) {
    e.preventDefault();
    st.menu = !st.menu;
    render();
  } else if (e.key === 'Escape') {
    if (st.modal) st.modal = null;
    else if (st.menu) st.menu = false;
    else if (st.drawer) st.drawer = false;
    else return;
    render();
  }
}
window.addEventListener('keydown', hostKey);

// ---------- תוכן השלבים ----------
const joinBase = () => st.info?.joinBase || null;
const qrSrc = (role) => `/qr.svg?role=${role}&base=${encodeURIComponent(joinBase())}`;
const selCase = () => {
  const g = st.info.game;
  return st.sel === 'saved' ? { id: g.caseId, title: g.title } : st.info.cases.find((c) => c.id === st.sel) || { id: g.caseId, title: g.title };
};

function casesHtml() {
  const { game: g, cases } = st.info;
  const saved = g.inProgress
    ? `<button class="h-case h-saved" role="radio" aria-checked="${st.sel === 'saved'}" data-sel="saved"><span class="h-tape">משחק שמור</span>
        <h3>${esc(g.title)}</h3><small>${esc(PHASE[g.phase] || '')}${g.phase === 'play' || g.phase === 'interlude' ? ` · מערכה ${g.act} מתוך ${g.acts}` : ''}${g.paused ? ' · בהשהיה' : ''}</small>
        <span class="h-case-meta">⏱ זמן חקירה: ${fmtClock(g.clock)}</span><i class="h-stamp">נבחר</i></button>`
    : '';
  return (
    saved +
    cases
      .map((c) => {
        const meta = [c.acts ? `מערכות: ${c.acts}` : '', c.minutes ? `כ-${c.minutes} דקות` : ''].filter(Boolean).join(' · ');
        return `<button class="h-case" role="radio" aria-checked="${st.sel === c.id}" data-sel="${esc(c.id)}"><span class="h-tape">${g.inProgress ? 'משחק חדש' : c.demo ? 'להתנסות' : 'תיק חקירה'}</span>
          <h3>${esc(c.title)}</h3><small>${esc(c.subtitle)}</small><span class="h-case-meta">${esc(meta)}</span><i class="h-stamp">נבחר</i></button>`;
      })
      .join('')
  );
}

function joinHtml(role) {
  const { presence, ready, game, join } = st.info;
  const here = presence[role];
  const rdy = here && ready[role] && game.phase === 'lobby';
  const p = PHONE[role];
  const url = join?.[role];
  return {
    on: here,
    html: `<i class="h-pin"></i><div class="h-join-head"><span class="h-join-ico">${p.ico}</span><b>${p.name}</b><small>${p.has}</small></div>
      ${url ? `<img src="${esc(qrSrc(role))}" alt="קוד QR: ${p.name}">` : '<div class="h-noqr">המחשב לא מחובר לרשת</div>'}
      <span class="h-join-url">${url ? `<span>${esc(joinBase())}</span><b>/?role=${role}</b>` : ''}</span>
      <span class="h-join-st"><i class="h-led"></i>${!here ? 'ממתין לסריקה…' : rdy ? 'מחובר ✓ · מוכן' : 'מחובר ✓'}</span>
      ${here ? `<i class="h-stamp h-join-stamp" data-stamp="${rdy ? 'ready' : 'on'}">${rdy ? 'מוכן' : 'מחובר'}</i>` : ''}`,
  };
}

function sideHtml() {
  const { interfaces, publicUrl, selected } = st.info;
  let net;
  if (publicUrl) net = `<div class="h-netbox" data-net="public"><span>הקודים מובילים לכתובת שהוגדרה מראש:</span><span class="h-addr">${esc(publicUrl)}</span></div>`;
  else if (!interfaces.length) net = '<p class="h-warn" data-net="none">המחשב לא מחובר לרשת. מתחברים ל-Wi-Fi, והקודים יופיעו לבד.</p>';
  else if (interfaces.length === 1) net = `<div class="h-netbox" data-net="one"><span>הכתובת של המחשב ברשת <b>${esc(interfaces[0].name)}</b>:</span><span class="h-addr">${esc(interfaces[0].url)}</span></div>`;
  else {
    net = `<div class="h-netbox" data-net="many"><span>בוחרים את חיבור הרשת שהטלפונים מחוברים אליו:</span>
      <div class="h-net-opts" role="radiogroup" aria-label="חיבור הרשת">${interfaces
        .map(
          (i) =>
            `<label class="h-net-opt ${i.address === selected ? 'h-sel' : ''}"><input type="radio" name="net" value="${esc(i.address)}" ${i.address === selected ? 'checked' : ''}><span>${esc(i.name)}</span>${i.virtual ? '<small>וירטואלי</small>' : ''}<b class="h-addr">${esc(i.address)}</b></label>`,
        )
        .join('')}</div></div>`;
  }
  return `<h2><span>איך מתחברים</span><button class="h-btn h-line h-small" data-a="drawer">🛟 הטלפון לא מתחבר?</button></h2>
    <ol class="h-steps"><li>מחברים את שני הטלפונים לאותה רשת Wi-Fi כמו המחשב</li><li>כל טלפון סורק קוד אחד במצלמה, ולוחץ ״כניסה״</li></ol>
    ${net}
    ${WINDOWS ? '<p class="h-tip"><span>🛡️</span><span>Windows שואל על Node.js? מסמנים ״רשתות פרטיות״ ומאשרים</span></p>' : ''}
    <p class="h-tip"><span>💡</span><span>כדאי להאריך את זמן כיבוי המסך בטלפונים</span></p>`;
}

function drawerHtml() {
  const base = joinBase();
  const fw = WINDOWS
    ? '<li><span><b>חומת האש של Windows</b>בהפעלה הראשונה Windows שואל אם לאפשר גישה ל-Node.js: מסמנים ״רשתות פרטיות״ ומאשרים. פספסתם? ״אבטחת Windows״ ← ״חומת אש והגנה על הרשת״ ← ״אפשר לאפליקציה לעבור דרך חומת האש״, ומסמנים ליד Node.js גם ״פרטית״ וגם ״ציבורית״.</span></li>'
    : '<li><span><b>חומת אש במחשב</b>אם המחשב שואל אם לאפשר ל-Node.js לקבל חיבורים נכנסים, מאשרים.</span></li>';
  return `<header><h2>הטלפון לא מתחבר?</h2><button class="h-btn h-line h-small" data-a="drawer-close">סגירה</button></header>
    <p>עוברים על הרשימה לפי הסדר. ברוב המקרים זה אחד משני הראשונים.</p>
    <ol>
      <li><span><b>אותה רשת Wi-Fi</b>הטלפון והמחשב מחוברים לאותה רשת? בטלפון מכבים לרגע את הגלישה הסלולרית וסורקים שוב.</span></li>
      ${fw}
      <li><span><b>רשת אורחים</b>ברשת אורחים, או בנתב עם ״בידוד מכשירים״, הטלפונים לא רואים את המחשב. עוברים לרשת הביתית הרגילה.</span></li>
      <li><span><b>נקודה חמה</b>מפעילים נקודה חמה במחשב או באחד הטלפונים, מחברים אליה את שאר המכשירים, ובוחרים כאן את חיבור הרשת החדש.</span></li>
      <li><span><b>להקליד את הכתובת</b>בדפדפן של הטלפון מקלידים${base ? ` <span class="h-addr">${esc(base)}</span>` : ' את הכתובת שמתחת לקוד'} ובוחרים איזה טלפון זה.</span></li>
    </ol>`;
}

const SOUND_TEXT = {
  idle: 'לוחצים ומקשיבים: צליל קצר, ואחריו משפט בעברית',
  wait: 'בודקים אם יש במחשב קול עברי…',
  ok: '✓ שמעתם צליל ומשפט? זה הקול שיקריא כל פתיח ואת הסיום',
  novoice: 'שמעתם צליל? מצוין, הצלילים עובדים',
  off: 'הדפדפן עוד חוסם קול. לוחצים שוב על הכפתור',
};
const soundRes = () => (st.sound === 'ok' ? 'ok' : st.sound === 'novoice' || st.sound === 'off' ? 'warn' : 'idle');
function checkHtml(kind) {
  const L = st.info.launcher;
  if (kind === 'sound') {
    const noVoice = st.sound === 'novoice' || (sound.voiceOk === false && st.sound !== 'ok');
    const how = WINDOWS ? ' להוספת קול עברי: הגדרות ← זמן ושפה ← דיבור ← הוספת קולות ← עברית, ואז פותחים מחדש את המשחק.' : ' אפשר להוסיף קול עברי בהגדרות הדיבור של המחשב.';
    return `<h2>🔊 קול<span class="h-mark" data-res="${soundRes()}">${st.sound === 'ok' ? 'עובד ✓' : noVoice ? 'בלי הקראה' : 'עוד לא נבדק'}</span></h2>
      ${
        noVoice
          ? `<p class="h-warn" data-voice="missing">אין במחשב הזה קול עברי. הצלילים יעבדו כרגיל, והפתיחים והסיום יוצגו על המסך כטקסט, בלי הקראה.${how}</p>`
          : '<p>הטלוויזיה משמיעה צלילים ומקריאה את פתיח כל מערכה ואת הסיום. בודקים שהקול יוצא מהטלוויזיה, ולא מהרמקול של המחשב.</p>'
      }
      ${
        !noVoice && sound.voiceName
          ? sound.voiceNatural
            ? `<p class="h-note" data-voice="natural">קריין: ${esc(sound.voiceName.replace(/^Microsoft\s+/, '').replace(/\s+-\s+.*$/, ''))} ✓</p>`
            : `<p class="h-warn" data-voice="basic">הקריין כרגע הוא הקול הבסיסי של המחשב (${esc(sound.voiceName.replace(/\s+-\s+.*$/, ''))}), והוא נשמע רובוטי. ${
                WINDOWS ? 'קריין טבעי (אברי או הילה) יש רק בדפדפן Edge, וצריך חיבור לאינטרנט. סוגרים את המשחק ופותחים שוב מהצלמית: היא נפתחת ב-Edge.' : 'קריין טבעי יותר: פותחים את המשחק בדפדפן Edge עם חיבור לאינטרנט.'
              }</p>`
          : ''
      }
      <div class="h-check-row"><button class="h-btn h-small ${st.sound === 'ok' || st.sound === 'novoice' ? 'h-line' : 'h-primary'}" data-a="sound">להשמיע בדיקה</button><span class="h-res" data-res="${soundRes()}" data-sound="${st.sound}">${SOUND_TEXT[st.sound]}</span></div>`;
  }
  if (kind === 'screen') {
    const full = isFull();
    return `<h2>🖥️ מסך מלא<span class="h-mark" data-res="${full ? 'ok' : 'idle'}">${full ? 'מסך מלא ✓' : 'חלון רגיל'}</span></h2>
      <p>מחברים את המחשב לטלוויזיה בכבל HDMI. ${WINDOWS ? 'לוחצים <kbd>Win</kbd>+<kbd>P</kbd> ובוחרים ״שכפול״. בחרתם ״הרחבה״? גוררים את החלון הזה לטלוויזיה.' : 'בוחרים בהגדרות התצוגה שיקוף מסך, או גוררים את החלון הזה לטלוויזיה.'}</p>
      <div class="h-check-row"><button class="h-btn h-small ${full ? 'h-line' : 'h-primary'}" data-a="full">${full ? 'לצאת ממסך מלא' : 'לעבור למסך מלא'}</button>
        ${L.active ? `<label class="h-toggle"><input type="checkbox" data-a="startfs" ${st.info.settings.startFullscreen ? 'checked' : ''}>לפתוח תמיד במסך מלא</label>` : '<span class="h-res" data-res="idle">אפשר גם F11</span>'}</div>`;
  }
  if (kind === 'safe') {
    return `<h2>📐 שולי המסך<span class="h-mark" data-res="idle">${st.safe === '0' ? 'בלי שוליים' : `${st.safe}%`}</span></h2>
      <p>יש טלוויזיות שחותכות את קצוות התמונה. ארבע הפינות הצהובות צריכות להיראות בטלוויזיה במלואן. אם הן חתוכות, מגדילים את השוליים.</p>
      <div class="h-check-row"><div class="h-opts" role="group" aria-label="שולי המסך">${SAFE.map(([v, label]) => `<button class="h-opt" data-a="safe" data-v="${v}" aria-pressed="${st.safe === v}">${label}</button>`).join('')}</div></div>`;
  }
  // המחשב נשאר ער
  const ok = L.keepAwake || st.wake === 'on';
  const text = L.keepAwake
    ? 'המחשב לא ייכנס למצב שינה כל עוד המשחק פתוח.'
    : st.wake === 'on'
      ? 'המסך יישאר דלוק כל עוד החלון הזה מוצג.'
      : st.wake === 'no'
        ? 'הדפדפן הזה לא יכול למנוע שינה. כדאי לבטל הערב את מצב השינה ואת שומר המסך בהגדרות המחשב.'
        : 'לחיצה אחת בכל מקום במסך, והמסך יישאר דלוק. כדאי גם לחבר את המחשב לחשמל.';
  return `<h2>☕ המחשב נשאר ער<span class="h-mark" data-res="${ok ? 'ok' : 'warn'}" data-wake="${ok ? 'on' : st.wake}">${ok ? 'מסודר ✓' : 'לבדוק'}</span></h2>
    <p>${text}</p><p>מחברים את המחשב לחשמל. ארוחה ארוכה מרוקנת סוללה.</p>`;
}

function startHtml() {
  const { presence, game } = st.info;
  const c = selCase();
  const row = (ok, name, text) => `<li data-ok="${ok}"><i>${ok ? '✓' : '!'}</i><b>${name}</b><span>${text}</span></li>`;
  const phone = (role) => row(presence[role], PHONE[role].name, presence[role] ? 'מחובר' : 'עוד לא מחובר');
  const snd = st.sound === 'ok' ? 'נבדק ועובד' : st.sound === 'novoice' ? 'צלילים בלבד, בלי הקראה בעברית' : 'עוד לא נבדק';
  const both = presence.victim && presence.police;
  const cont = game.inProgress;
  return `<ul class="h-sum" data-r="sum">
      ${row(true, 'התיק', `${esc(c.title)}${cont ? ` · ${esc(PHASE[game.phase] || '')}` : ''}`)}
      ${phone('victim')}${phone('police')}
      ${row(st.sound === 'ok', 'קול', snd)}
      ${row(true, 'מסך', `${isFull() ? 'מסך מלא' : 'חלון רגיל (F11 למסך מלא)'} · שוליים: ${st.safe === '0' ? 'בלי' : `${st.safe}%`}`)}
    </ul>
    <div class="h-launch"><button class="h-btn h-primary" data-a="open">${cont ? 'להמשיך את המשחק' : 'לפתוח את התיק'}</button>
      <p data-r="launch-note">${
        cont
          ? 'הטלוויזיה חוזרת בדיוק לנקודה שבה עצרתם.'
          : both
            ? 'בטלוויזיה יופיע התיק. לוחצים ״מוכנים להתחיל״ בשני הטלפונים, והמשחק מתחיל.'
            : 'אפשר לפתוח גם עכשיו. קודי הסריקה מופיעים גם בטלוויזיה, והמשחק מחכה לשני הטלפונים.'
      }</p>
      <p><kbd>F2</kbd> פותח את תפריט המארח בזמן המשחק · <button class="h-link" data-a="admin">שלט ניהול בטלפון</button></p></div>`;
}

function navHtml() {
  const { presence, game } = st.info;
  const back = st.step > 0 ? '<button class="h-btn h-line" data-a="back">חזרה</button>' : '<span></span>';
  let note = '';
  let next = '<button class="h-btn h-primary" data-a="next">המשך</button>';
  if (st.step === 0) {
    if (st.sel === 'saved') next = '<button class="h-btn h-go" data-a="next">להמשיך את המשחק השמור</button>';
    else if (game.inProgress) next = '<button class="h-btn h-primary" data-a="next">משחק חדש</button>';
    note = st.sel === 'saved' ? 'ההתקדמות שמורה במחשב הזה' : game.inProgress ? 'משחק חדש מוחק את המשחק השמור' : '';
  } else if (st.step === 1) {
    const n = Number(presence.victim) + Number(presence.police);
    note = n === 2 ? 'שני הטלפונים מחוברים' : n === 1 ? 'מחכים לטלפון השני…' : 'מחכים לטלפונים… אפשר גם להמשיך ולחבר אחר כך';
  } else if (st.step === 2) {
    note = st.sound === 'idle' ? 'עוד לא בדקתם קול. אפשר גם להמשיך בלי' : '';
  } else next = '<span></span>';
  return `${back}<span class="h-nav-note" data-r="note">${note}</span>${next}`;
}

function modalHtml() {
  const m = st.modal;
  if (!m) return '';
  let card = '';
  if (m.kind === 'new') {
    card = `<h2 id="h-mt">להתחיל משחק חדש?</h2><p>התיק: <b>${esc(selCase().title)}</b></p>
      <p>כל ההתקדמות במשחק השמור תימחק, ואי אפשר לשחזר אותה.</p>
      <div class="h-modal-btns"><button class="h-btn h-primary" data-a="confirm-new">כן, מתחילים מחדש</button><button class="h-btn h-line" data-a="modal-close">ביטול</button></div>`;
  } else if (m.kind === 'quit') {
    card = `<h2 id="h-mt">לסגור את המשחק?</h2><p>ההתקדמות נשמרת. בפעם הבאה שתפתחו את ליל חקירה, תוכלו להמשיך מאותה נקודה.</p>
      <p class="h-muted">הטלפונים יתנתקו, ושום דבר לא ימשיך לרוץ במחשב.</p>
      <div class="h-modal-btns"><button class="h-btn h-primary" data-a="confirm-quit">כן, לשמור ולסגור</button><button class="h-btn h-line" data-a="modal-close">ביטול</button></div>`;
  } else {
    const url = st.info.join?.admin;
    card = `<h2 id="h-mt">📱 שלט ניהול בטלפון</h2>
      ${url ? `<div class="h-modal-qr"><img src="${esc(qrSrc('admin'))}" alt="קוד QR: ניהול משחק"><div><p>סורקים בטלפון. משם אפשר להשהות, לבטל את הצעד האחרון ולהקריא שוב את הפתיח, בלי לראות שום דבר מהתיק.</p><span class="h-join-url">${esc(url)}</span></div></div>` : '<p class="h-warn">המחשב לא מחובר לרשת.</p>'}
      <p class="h-muted">כל מי שמחובר ל-Wi-Fi שלכם יכול לפתוח את העמוד הזה.</p>
      <div class="h-modal-btns"><button class="h-btn h-line" data-a="modal-close">סגירה</button></div>`;
  }
  return `<div class="h-modal" data-a="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-mt"><div class="h-modal-card" data-modal="${m.kind}">${card}</div></div>`;
}

function menuHtml() {
  if (!st.board || !st.menu) return '';
  return `<div class="h-menu" data-a="menu-bg" role="dialog" aria-modal="true" aria-labelledby="h-menu-t"><div class="h-modal-card">
    <h2 id="h-menu-t">תפריט המארח</h2>
    <button class="h-btn h-primary" data-a="menu-close">חזרה למשחק</button>
    <button class="h-btn" data-a="menu-setup">למסך ההכנה (חיבור טלפונים, קול)</button>
    <button class="h-btn" data-a="full">${isFull() ? 'לצאת ממסך מלא' : 'לעבור למסך מלא'}</button>
    <button class="h-btn" data-a="admin">📱 שלט ניהול בטלפון</button>
    <button class="h-btn h-line" data-a="quit">לסגור את המשחק</button>
    <p class="h-muted">F2 פותח וסוגר את התפריט הזה. המשחק ממשיך לרוץ בינתיים.</p></div></div>`;
}

// ---------- רינדור ----------
let built = null; // 'wizard' | 'closed'
let builtStep = -1;
let overlay = null;
function ensureOverlay() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.innerHTML = '<div data-o="safe"></div><div data-o="drawer"></div><div data-o="board"></div><div data-o="menu"></div><div data-o="modal"></div>';
  document.body.appendChild(overlay);
  overlay.addEventListener('click', onClick);
  overlay.addEventListener('change', onChange);
  return overlay;
}

function render() {
  if (st.closed) {
    if (built !== `closed:${st.closed}`) {
      built = `closed:${st.closed}`;
      if (overlay) overlay.innerHTML = '';
      overlay?.remove();
      overlay = null;
      root.innerHTML =
        st.closed === 'quit'
          ? '<div class="h-closed"><i class="h-stamp">נשמר</i><h1>המשחק נשמר ונסגר</h1><p>אפשר לסגור את החלון. להתראות בפעם הבאה.</p></div>'
          : '<div class="h-closed"><h1>המשחק נסגר</h1><p>פותחים אותו שוב מהצלמית ״ליל חקירה״. המשחק השמור מחכה לכם.</p></div>';
    }
    return;
  }
  if (!st.info) return;
  if (built !== 'wizard') {
    built = 'wizard';
    builtStep = -1;
    root.innerHTML = `<header class="h-top"><span class="h-brand">ליל חקירה</span><span class="h-top-sub">מסך המארח</span>
        <div class="h-top-tools"><span data-r="net"></span><button class="h-btn h-ghost" data-a="admin">📱 שלט ניהול בטלפון</button><button class="h-btn h-ghost" data-a="quit">✕ לסגור את המשחק</button></div></header>
      <main class="h-folder"><nav class="h-tabs" data-r="tabs" aria-label="שלבי ההכנה"></nav>
        <div class="h-body"><section class="h-page"><i class="h-clip"></i><div class="h-head" data-r="head"></div><div class="h-step" data-r="step"></div></section>
          <div class="h-nav" data-r="nav"></div></div></main>`;
  }
  ensureOverlay();
  put($('[data-r=net]'), st.failSince ? '<span class="h-net">אין חיבור לשרת המשחק. מנסים שוב…</span>' : '');
  put(
    $('[data-r=tabs]'),
    STEPS.map((s, i) => `<button class="h-tab ${i < st.step ? 'h-done' : ''}" data-a="tab" data-step="${i}" ${i === st.step ? 'aria-current="step"' : ''}><b>${i < st.step ? '✓' : i + 1}</b>${s.tab}</button>`).join(''),
  );
  const s = STEPS[st.step];
  put($('[data-r=head]'), `<span class="h-kicker">שלב ${st.step + 1} מתוך ${STEPS.length}</span><h1>${s.title}</h1><p>${s.sub}</p>`);
  const stepEl = $('[data-r=step]');
  if (builtStep !== st.step) {
    builtStep = st.step;
    stepEl.__h = null;
    stepEl.dataset.step = String(st.step);
    stepEl.innerHTML = [
      '<div class="h-cases" role="radiogroup" aria-label="בחירת תיק" data-r="cases"></div>',
      '<div class="h-phones"><div class="h-join" data-role="victim"></div><div class="h-join" data-role="police"></div><div class="h-side" data-r="side"></div></div>',
      '<div class="h-checks"><div class="h-check" data-check="sound"></div><div class="h-check" data-check="screen"></div><div class="h-check" data-check="safe"></div><div class="h-check" data-check="awake"></div></div>',
      '<div class="h-start" data-r="start"></div>',
    ][st.step];
  }
  if (st.step === 0) put($('[data-r=cases]'), casesHtml());
  else if (st.step === 1) {
    for (const role of ['victim', 'police']) {
      const el = $(`.h-join[data-role=${role}]`);
      const j = joinHtml(role);
      el.classList.toggle('h-on', j.on);
      put(el, j.html);
    }
    put($('[data-r=side]'), sideHtml());
  } else if (st.step === 2) for (const el of root.querySelectorAll('[data-check]')) put(el, checkHtml(el.dataset.check));
  else put($('[data-r=start]'), startHtml());
  put($('[data-r=nav]'), navHtml());

  // שכבות: מסגרת השוליים, מגירת העזרה, הטלוויזיה, תפריט המארח, חלון אישור
  const o = (name) => overlay.querySelector(`[data-o=${name}]`);
  document.documentElement.style.setProperty('--h-sx', `${st.safe}vw`);
  document.documentElement.style.setProperty('--h-sy', `${st.safe}vh`);
  put(o('safe'), st.step === 2 && !st.board && st.safe !== '0' ? '<div class="h-safe" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' : '');
  put(o('drawer'), st.step === 1 && st.drawer && !st.board ? `<aside class="h-drawer" aria-label="עזרה בחיבור">${drawerHtml()}</aside>` : '');
  if (put(o('board'), st.board ? `<iframe class="h-board" src="${esc(boardUrl())}" title="הטלוויזיה" allow="autoplay; screen-wake-lock; fullscreen"></iframe>` : '') && st.board) {
    const frame = o('board').firstElementChild;
    frame.addEventListener('load', () => {
      try {
        frame.contentWindow.addEventListener('keydown', hostKey, true);
        frame.contentWindow.focus();
      } catch {}
    });
  }
  put(o('menu'), menuHtml());
  if (put(o('modal'), modalHtml()) && st.modal) o('modal').querySelector('.h-btn')?.focus({ preventScroll: true });
  if (st.board && !st.menu && !st.modal) {
    try {
      o('board').firstElementChild?.contentWindow?.focus();
    } catch {}
  }
}

/** עדכון תקופתי: מגירת העזרה נפתחת לבד אם אף טלפון לא התחבר */
function tick() {
  if (st.step === 1 && !st.board && !st.drawer && !st.drawerSeen && !st.everPhone && st.info && performance.now() - st.phonesAt > TROUBLE_MS) {
    st.drawer = true;
    st.drawerSeen = true;
  }
  render();
}

// ---------- אירועים ----------
async function onClick(e) {
  const el = e.target.closest('[data-a], [data-sel]');
  if (!el || !st.info) return;
  if (el.dataset.sel) {
    st.sel = el.dataset.sel;
    return render();
  }
  const a = el.dataset.a;
  if (a === 'tab') go(Number(el.dataset.step));
  else if (a === 'next') go(st.step + 1);
  else if (a === 'back') setStep(st.step - 1);
  else if (a === 'drawer') ((st.drawer = !st.drawer), (st.drawerSeen = true), render());
  else if (a === 'drawer-close') ((st.drawer = false), render());
  else if (a === 'modal-close' || (a === 'modal-bg' && e.target === el)) ((st.modal = null), render());
  else if (a === 'menu-close' || (a === 'menu-bg' && e.target === el)) ((st.menu = false), render());
  else if (a === 'menu-setup') {
    // ״אחורה״ בהיסטוריה מחזיר את הכתובת למסך ההכנה וסוגר את הטלוויזיה
    if (history.state?.lcBoard) history.back();
    else closeBoard();
    st.step = 1;
    st.phonesAt = performance.now();
    st.drawerSeen = true;
  } else if (a === 'admin') ((st.modal = { kind: 'admin' }), render());
  else if (a === 'quit') ((st.modal = { kind: 'quit' }), render());
  else if (a === 'confirm-new') newGame(st.sel, st.modal?.next ?? 1);
  else if (a === 'confirm-quit') quit();
  else if (a === 'full') toggleFull();
  else if (a === 'open') openBoard();
  else if (a === 'safe') {
    st.safe = el.dataset.v;
    lsSet('lc:tv:safe', st.safe);
    render();
  } else if (a === 'sound') {
    st.sound = await sound.test();
    render();
    // עוד לא ידוע אם יש קול עברי: בודקים שוב כשהדפדפן מסיים לטעון קולות
    if (st.sound === 'wait') setTimeout(async () => ((st.sound = sound.voiceOk === null ? 'novoice' : await sound.test()), render()), 3200);
  }
}
async function onChange(e) {
  const t = e.target;
  if (t.name === 'net') pickAddress(t.value);
  else if (t.dataset.a === 'startfs') {
    try {
      takeInfo(await api('settings', { startFullscreen: t.checked }));
      toast(t.checked ? 'מהפעם הבאה המשחק ייפתח במסך מלא' : 'מהפעם הבאה המשחק ייפתח בחלון רגיל');
    } catch (err) {
      toast(err.message, 'err');
    }
    render();
  }
}
root.addEventListener('click', onClick);
root.addEventListener('change', onChange);

// ---------- התחלה ----------
keepAwake();
presence();
if (qs.get('board') === '1') {
  // רענון בזמן משחק: חוזרים ישר ללוח. ״אחורה״ מכאן מוביל למסך ההכנה
  history.replaceState(null, '', '/host/');
  openBoard(true);
}
poll();
setInterval(poll, POLL_MS);
