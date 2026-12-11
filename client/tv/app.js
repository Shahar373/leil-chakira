// לוח החקירה לטלוויזיה. תצוגה בלבד, בלי קלט: מתעדכן חי, אזור-אזור (בלי להחליף את כל ה-DOM),
// כך שעדכון לא קשור לא מאתחל גלילה, אנימציות או דפדוף.
// הקובץ עצמאי בכוונה (בלי ייבוא מ-shared) כדי שהמסך הגדול לא יישבר משינויים בלקוחות הטלפון.

const ROTATE_MS = 20000; // סבב אוטומטי בפוקוס
const ROTATE_LAST = 5; // הסבב עובר רק על הפריטים האחרונים שסומנו
const HOLD_PIN_MS = 45000; // פריט חדש נשאר בפוקוס
const HOLD_SHOW_MS = 120000; // "הצג בטלוויזיה" מפורש נשאר יותר
const DOSSIER_HOLD_MS = 180000; // תיק חשוד נשאר עד שהסבב חוזר
const TL_PAGE_MS = 12000; // דפדוף ציר הזמן
const TL_NEW_MS = 60000; // הדגשת רשומה חדשה בציר הזמן
const CORK_PAGE_MS = 15000; // דפדוף לוח הראיות
const CORK_BIG = 8; // עד כמה ראיות מוצגות בכרטיסים גדולים (עם תקציר ומקור)
const IX_NEW_MS = 45000; // הדגשת שאלה או הטחה חדשה בכרטיס החשוד
const RECAP_AFTER_MS = 90000; // ״בפרק הקודם״ רק אחרי השהיה ארוכה מזו
const PULSE_MS = 6000; // תוצאת הטחה קצרה ליד כרטיס החשוד
const BEAT_MS = 3200; // רגע המתח לפני עמודי הסיום
const RECAP_MS = 25000; // סיכום לפי בקשה
const DRIFT_MS = 30000; // תיבת ההשהיה זזה מעט כל חצי דקה (צריבה)
const FLICKER_MS = 55000; // הבהוב המנורה: פעם בכמה זמן, לא בלולאה
const CHIP_MINI_MS = 20000; // תווית הקול מתכווצת לאייקון
const TEST_TEXT = {
  ok: '✓ הקול עובד. מה ששמעתם יוקרא בכל פתיח ובסיום',
  novoice: 'אין במחשב הזה קול עברי, אז הטקסטים יוצגו על המסך בלי הקראה',
  off: 'הקול עוד כבוי. לוחצים פעם אחת על המחשב שמחובר לטלוויזיה',
  wait: 'בודקים אם יש במחשב קול עברי…',
};
const MAP_LABEL_REM = 1.32; // גודל מינימלי לכיתוב במפה
const MAP_LABEL_MAX = 1.6; // עד כמה מותר להגדיל כיתוב ביחס למה שנכתב בתיק
// תוצאות הטחה, באותו נוסח שבתיק המשטרה
const RESULT = { break: '💥 הגרסה נשברה', react: '💬 תגובה', early: '⏳ עוד לא הזמן', close: '🎯 קרוב', miss: '✗ לא קשור' };
/** מה התוצאה אומרת לשחקנים, כמו בתיק המשטרה (לתוצאות שלא מסבירות את עצמן) */
const RESULT_WHY = { early: 'הראיה מתאימה לגרסה מאוחרת יותר', close: 'הכיוון נכון, אבל זו לא הראיה המדויקת' };
const ORDINAL = ['ראשונה', 'שנייה', 'שלישית', 'רביעית', 'חמישית'];
/** להקראה: "מערכה 2" -> "מערכה שנייה" (מנוע הדיבור קורא ספרות במגדר שגוי) */
const spokenAct = (title) => String(title || '').replace(/מערכה (\d+)/, (m, d) => (ORDINAL[d - 1] ? `מערכה ${ORDINAL[d - 1]}` : m));
const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
const byGender = (s, m, f, neutral) => (s?.gender === 'm' ? m : s?.gender === 'f' ? f : neutral);
const PHONE = { victim: '📱 הטלפון של הקורבן', police: '🗂️ תיק המשטרה' };
const SRC = { victim: '📱', police: '🗂️' };
const PHONE_ICON = SRC;
const PHONE_NAME = { victim: 'הטלפון של הקורבן', police: 'תיק המשטרה' };
const PHONE_HAS = { victim: 'הודעות · גלריה · פתקים', police: 'מסמכים · עדויות · חקירות' };
const STRINGS_MAX = 6; // מעבר לזה החוטים האדומים נמתחים רק מהראיה שבפוקוס ואל החשוד שבכרטיס
/** סוג החפץ שעל הלוח: תדפיס הודעה, תצלום, פתק, מסמך משטרתי או קטע תמליל */
const kindOf = (p) => (['message', 'gallery', 'note', 'doc', 'answer', 'claim'].includes(p.kind) ? p.kind : p.owner === 'victim' ? 'message' : 'doc');
/** התמונה של ראיה מצולמת (ה-SVG מגיע מקובץ התיק) */
const picOf = (p, cls) => {
  const a = p.art || (kindOf(p) === 'gallery' ? { emoji: '🖼️' } : null);
  return a ? `<div class="${cls}" style="background:${esc(a.bg || '#d8d2c4')}">${a.svg || `<span>${esc(a.emoji || '🖼️')}</span>`}</div>` : '';
};
/** האם התקציר רק חוזר על הכותרת (ראיה אוטומטית שהכותרת שלה היא תחילת הטקסט) */
const sameText = (title, short) => {
  const n = (x) => String(x || '').replace(/…$/, '').replace(/\s+/g, ' ').trim();
  return !n(short) || n(short).startsWith(n(title));
};

/** הדירוג שמוצג (מהשרת; בשרת ישן: נגזר באותה שיטה) */
const starsOf = (r) => (Number.isInteger(r.stars) ? r.stars : !r.correct.culprit ? 0 : r.score >= 3 && r.proofScore >= 3 ? 3 : r.score >= 3 ? 2 : 1);
/** אורך הערב במילים: "שעתיים ו-10 דקות" */
function heDur(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const hs = h === 0 ? '' : h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  const ms_ = mm ? (mm === 1 ? 'דקה' : `${mm} דקות`) : '';
  return hs && ms_ ? `${hs} ${/^\d/.test(ms_) ? 'ו-' : 'ו'}${ms_}` : hs || ms_;
}
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const para = (s) => esc(s).replace(/\n/g, '<br>');
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const last = (a) => a[a.length - 1];
const pad2 = (n) => String(n).padStart(2, '0');
function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  return h ? `${h}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}` : `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`;
}
/** מעדכן אזור רק אם ה-HTML שלו השתנה */
function put(el, html) {
  if (!el || el.__h === html) return false;
  el.__h = html;
  el.innerHTML = html;
  return true;
}
/** מפצל טקסט למקטעים של כ-max מילים בגבולות משפט, מאוזנים (בלי עמוד יתום של משפט אחד) */
function chunks(text, max) {
  const parts = String(text || '').split(/\n+|(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean);
  const total = parts.reduce((n, p) => n + words(p), 0);
  const pages = total <= max * 1.25 ? 1 : Math.ceil(total / max);
  const target = total / pages;
  const out = [];
  let cur = [];
  let n = 0;
  for (const p of parts) {
    const w = words(p);
    if (cur.length && out.length < pages - 1 && n + w / 2 > target) {
      out.push(cur.join(' '));
      cur = [];
      n = 0;
    }
    cur.push(p);
    n += w;
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}
/** מספר יציב לפי מזהה, כדי שהטיה, צבע נעץ וכדומה לא יקפצו בין רינדורים */
const seed = (id) => {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return h;
};
const tilt = (id) => (seed(id) % 5) - 2;

// ---------- שוליים בטוחים (overscan): ברירת מחדל 2.5%, ‎?safe=0 מבטל, ‎?safe=N קובע אחוז ----------
function readSafe() {
  let raw = new URLSearchParams(location.search).get('safe');
  if (raw === null) {
    // מסך הכניסה מחליף את ה-URL לפני שהמודול הזה נטען, אז קוראים גם את כתובת הניווט המקורית
    try {
      raw = new URL(performance.getEntriesByType('navigation')[0].name).searchParams.get('safe');
    } catch {}
  }
  try {
    if (raw !== null) localStorage.setItem('lc:tv:safe', raw);
    else raw = localStorage.getItem('lc:tv:safe');
  } catch {}
  if (raw === null || raw === '' || raw === '1' || Number.isNaN(Number(raw))) return 2.5;
  return Math.min(8, Math.max(0, Number(raw)));
}

// ---------- צליל והקראה ----------
// Chrome משתיק אודיו והקראה עד מחווה של משתמש. במחשב שמריץ את Chrome עם --autoplay-policy=no-user-gesture-required
// הקול עולה לבד גם אחרי טעינה מחדש. בלי הדגל: תווית על המסך עד לחיצה אחת או מקש.
// onState() נקרא בכל שינוי (הקשר האודיו הושעה, נמצא או לא נמצא קול עברי), כדי לעדכן את התווית ולדווח לשרת.
// קול עברי טוב ככל האפשר: קודם קולות ״Natural״ (העצביים של Edge, למשל Avri / Hila), אחר כך קולות רשת, ורק בסוף הקול המקומי הישן
const heVoices = (all) => all.filter((v) => /^(he|iw)([-_]|$)/i.test(v.lang));
const voiceScore = (v) => (/natural|neural/i.test(v.name) ? 8 : 0) + (/online|wavenet|premium|enhanced/i.test(v.name) ? 4 : 0) + (v.localService === false ? 2 : 0) + (/hila|avri/i.test(v.name) ? 1 : 0);
const bestHebrewVoice = (all) => heVoices(all).sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
function makeSound(onState) {
  let ctx = null;
  let voice = null;
  let voiceKnown = !('speechSynthesis' in window);
  const report = () => onState?.();
  const pick = () => {
    try {
      const all = speechSynthesis.getVoices();
      voice = bestHebrewVoice(all);
      if (all.length) voiceKnown = true;
    } catch {}
    report();
  };
  if ('speechSynthesis' in window) {
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
    // יש דפדפנים שלא מודיעים כשאין קולות בכלל
    setTimeout(() => ((voiceKnown = true), report()), 3000);
  }
  const make = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !ctx) {
        ctx = new AC();
        // הושעה (שינה, החלפת התקן שמע, לשונית ברקע): מנסים לחזור מיד, ואם לא, התווית חוזרת למסך
        ctx.onstatechange = () => {
          if (ctx.state !== 'running' && document.visibilityState === 'visible') ctx.resume?.().catch(() => {});
          report();
        };
      }
      if (ctx && ctx.state !== 'running') ctx.resume?.().catch(() => {});
    } catch {}
  };
  const running = () => !!ctx && ctx.state === 'running';
  function tone(freqs, dur = 0.12, vol = 0.15, type = 'sine') {
    if (!running()) return;
    const t0 = ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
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
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ctx && make());
  return {
    get on() {
      return running();
    },
    /** true / false, או null כשעוד לא ידוע אם יש קול עברי */
    get voiceOk() {
      return voiceKnown ? !!voice : null;
    },
    /** ניסיון בלי מחווה (עובד רק עם דגל ה-autoplay של Chrome) */
    tryAuto() {
      make();
      setTimeout(report, 300);
    },
    unlock() {
      const was = running();
      make();
      // ההקראה נפתחת מתוך המחווה עצמה: הקראה ריקה
      try {
        if (voice && !was) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 }));
      } catch {}
      setTimeout(() => {
        if (!was) tone([660, 880], 0.09, 0.1);
        report();
      }, 60);
    },
    fx(kind) {
      if (kind === 'break') tone([392, 311, 262, 196], 0.24, 0.2, 'triangle');
      else if (kind === 'act') tone([523, 659, 784, 1047], 0.16, 0.16);
      else if (kind === 'event') tone([880, 1175], 0.13, 0.15);
      else if (kind === 'pin') tone([740], 0.07, 0.09);
      else if (kind === 'ask') tone([587, 740], 0.08, 0.08);
      else if (kind === 'miss') tone([233, 175], 0.16, 0.14, 'triangle');
      else if (kind === 'page') tone([523, 659], 0.07, 0.07);
      else if (kind === 'beat') tone([147, 147, 147, 147, 147, 147, 147, 147, 147, 147, 196, 247], 0.24, 0.13, 'triangle');
    },
    say(text) {
      if (!running() || !voice || !text) return false;
      try {
        speechSynthesis.cancel();
        // מקטעים קצרים: Chrome קוטע הקראות ארוכות
        for (const part of chunks(spoken(text), 18)) {
          const u = new SpeechSynthesisUtterance(part);
          u.voice = voice;
          u.lang = voice.lang;
          u.rate = 0.95;
          speechSynthesis.speak(u);
        }
        return true;
      } catch {
        return false;
      }
    },
    hush() {
      try {
        window.speechSynthesis?.cancel();
      } catch {}
    },
  };
}

// ---------- טקסט להקראה: שעות בספרות נקראות במילים, ואימוג׳י וסימנים לא נקראים ----------
const HE_NUM = ['אפס', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע', 'עשר', 'אחת עשרה', 'שתים עשרה', 'שלוש עשרה', 'ארבע עשרה', 'חמש עשרה', 'שש עשרה', 'שבע עשרה', 'שמונה עשרה', 'תשע עשרה'];
const HE_TENS = { 2: 'עשרים', 3: 'שלושים', 4: 'ארבעים', 5: 'חמישים' };
const heNum = (n) => (n < 20 ? HE_NUM[n] : `${HE_TENS[Math.floor(n / 10)]}${n % 10 ? ` ו${HE_NUM[n % 10]}` : ''}`);
/** "02:05" -> "שתיים וחמש דקות", "22:30" -> "עשר וחצי" */
function heTime(h, m) {
  const hh = heNum(h % 12 || 12);
  if (!m) return hh;
  if (m === 15) return `${hh} ורבע`;
  if (m === 30) return `${hh} וחצי`;
  return `${hh} ו${heNum(m)}${m <= 10 ? ' דקות' : ''}`;
}
const spoken = (text) =>
  String(text || '')
    .replace(/([בלמ]?)-?\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (x, pre, h, m) => `${pre}${heTime(Number(h), Number(m))}`)
    .replace(/[\p{Extended_Pictographic}‍️]/gu, '')
    .replace(/[«»״"()·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function mount(root, ctx = {}) {
  const send = (a) => ctx.act?.(a, { quiet: true });
  document.documentElement.classList.add('tv-root');
  const safe = readSafe();
  document.documentElement.style.setProperty('--tv-sx', `${safe}vw`);
  document.documentElement.style.setProperty('--tv-sy', `${safe}vh`);

  root.innerHTML = `<div class="tv tv-has-chip"><div class="tv-shift">
      <div class="tv-stage"></div>
      <div class="tv-over" data-slot="accuse"></div>
      <div class="tv-over" data-slot="paused"></div>
      <div class="tv-over" data-slot="draft"></div>
      <div class="tv-over" data-slot="banner"></div>
      <div class="tv-over" data-slot="opening"></div>
    </div>
    <button type="button" class="tv-sound-chip" aria-label="הפעלת הקול" hidden></button>
  </div>`;
  const stage = root.querySelector('.tv-stage');
  const slot = (n) => root.querySelector(`[data-slot=${n}]`);
  const $ = (sel) => stage.querySelector(sel);

  // ---------- מצב מקומי ----------
  let view = null;
  let phase = null; // המסך שבנוי כרגע
  let gameId = null;
  const clock = { base: 0, at: 0, run: false, now: () => (clock.run ? clock.base + (performance.now() - clock.at) : clock.base) };
  let spot = null; // הראיה שבפוקוס
  let mode = 'evidence'; // evidence | suspect
  let dossier = null; // החשוד שבתיק המוצג
  let holdUntil = 0;
  let nextRotate = 0;
  let lastFocusSeq = -1;
  let lastFeed = 0;
  let banner = null;
  let bannerTimer = 0;
  // ציר הזמן
  let tlSig = '';
  let tlKnown = null; // id -> חתימה, לזיהוי רשומות חדשות
  let tlPages = [];
  let tlPage = 0;
  let tlNext = 0;
  let tlNew = {}; // id -> עד מתי מודגש
  // לוח הראיות
  let corkPage = 0;
  let corkPages = 1;
  let corkNext = 0;
  let corkPer = 0;
  let yarnKnown = new Set(); // חוטים שכבר נמתחו (ראיה>חשוד)
  // סיום
  let endList = [];
  let endSig = '';
  let endShown = -1; // העמוד שמוצג כרגע
  let endNext = 0;
  let beatDue = false; // הסיום הגיע עכשיו (ולא בטעינת דף): פותחים ברגע מתח
  let inBeat = false;
  let beatTimer = 0;
  // חקירות: מה חדש בכרטיס החשוד, פעימת תוצאה והערה בשורה התחתונה
  let ixNew = null; // { sid, kind: 'q' | 'c', until }
  let note = null; // { text, kind } מחליף את שורת העדכון עד האירוע הבא
  let pulseTimer = 0;
  let pausedAt = 0; // מתי ההשהיה האחרונה התחילה
  let recapUntil = 0; // סיכום שהתבקש מטלפון או מעמוד הניהול
  let lastCmd = 0;

  // ---------- צליל ----------
  // תווית בפינה כל עוד אין קול (מתכווצת לאייקון אחרי זמן קצר), או כשאין במחשב קול עברי.
  // כל לחיצה או מקש מנסים להפעיל את הקול מחדש (גם אחרי שהקשר האודיו הושעה). המצב מדווח לשרת, והטלפונים מזהירים
  const chip = root.querySelector('.tv-sound-chip');
  const tvEl = root.querySelector('.tv');
  let chipSince = performance.now();
  let chipKind = '';
  let reportTimer = 0;
  let sound = null;
  const syncChip = () => {
    if (!sound) return;
    const kind = !sound.on ? 'off' : sound.voiceOk === false ? 'novoice' : 'ok';
    if (kind !== chipKind) {
      chipKind = kind;
      chipSince = performance.now();
    }
    const mini = kind !== 'off' || performance.now() - chipSince > CHIP_MINI_MS;
    chip.hidden = kind === 'ok';
    chip.dataset.kind = kind;
    chip.textContent = kind === 'off' ? (mini ? '🔇' : '🔊 לחצו כאן או על מקש כלשהו להפעלת הקול') : kind === 'novoice' ? '🔈 אין קול עברי' : '';
    chip.classList.toggle('tv-chip-mini', mini);
    tvEl.classList.toggle('tv-has-chip', kind === 'off' && !mini);
    tvEl.classList.toggle('tv-has-mini', kind !== 'ok' && (mini || kind !== 'off'));
    tvEl.classList.toggle('tv-has-novoice', kind === 'novoice');
    if (phase === 'lobby') fillSoundTest();
    // דיווח לשרת (רק כשמשהו השתנה מול מה שהשרת יודע)
    clearTimeout(reportTimer);
    reportTimer = setTimeout(reportSound, 400);
  };
  const reportSound = () => {
    if (!view) return;
    const st = { sound: sound.on, voice: sound.voiceOk };
    if (view.tv && view.tv.sound === st.sound && (st.voice === null || view.tv.voice === st.voice)) return;
    send({ a: 'tvstatus', sound: st.sound, ...(st.voice === null ? {} : { voice: st.voice }) });
  };
  sound = makeSound(() => syncChip());
  sound.tryAuto();
  syncChip();
  const unlock = () => {
    if (!sound.on) sound.unlock();
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  chip.addEventListener('click', () => sound.unlock());
  /** בדיקת קול: צליל והקראה קצרה. התוצאה מוצגת בלובי (או כבאנר, כשהבקשה הגיעה מטלפון) */
  let tested = false;
  /** מה הבדיקה מצאה (לפי המצב החי, כך שקול עברי שנטען אחרי הבדיקה מתעדכן) */
  const testResult = () => (!tested ? null : !sound.on ? 'off' : sound.voiceOk === false ? 'novoice' : sound.voiceOk === null ? 'wait' : 'ok');
  function soundTest(asBanner) {
    sound.unlock();
    // הקשר האודיו נפתח באיחור קטן: מחכים לו עד שנייה וחצי
    const t0 = performance.now();
    const go = () => {
      if (!sound.on && performance.now() - t0 < 1500) return setTimeout(go, 100);
      tested = true;
      sound.fx('act');
      sound.say('בדיקת קול. אם שומעים אותי, הכול מוכן לערב.');
      if (phase === 'lobby') fillSoundTest();
      if (asBanner) showBanner({ id: -2, kind: 'event', text: TEST_TEXT[testResult()] || TEST_TEXT.ok }, '');
      syncChip();
    };
    setTimeout(go, 100);
  }

  // ---------- כתובת ההצטרפות ----------
  function joinBase() {
    if (view.joinUrl) return view.joinUrl;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    return local && view.lanUrl ? view.lanUrl : location.origin;
  }
  const qr = (role) => `/qr.svg?t=${encodeURIComponent(`${joinBase()}/?role=${role}`)}`;
  const susOf = (id) => view.suspects.find((x) => x.id === id) || null;
  const pinOf = (id) => view.pinned.find((p) => p.id === id) || null;
  /** שעון המשחק כרגע (כולל האצה בבדיקות), להשוואה מול silentUntil */
  const gameNow = () => (clock.run ? clock.base + (performance.now() - clock.at) * (view?.timeScale || 1) : clock.base);
  const dayLabel = (d) => view.dayLabels[d] || '';
  /** שני ימים רצופים עם אותה תווית מוצגים תחת כותרת אחת, בלי מפריד שני */
  const sameDay = (a, b) => a === b || dayLabel(a) === dayLabel(b);

  // ---------- לובי ----------
  function buildLobby() {
    stage.innerHTML = `<div class="tv-lobby">
      <div class="tv-lobby-file"><i class="tv-file-tab">תיק</i><i class="tv-clip"></i>
        <div class="tv-lobby-text"><div class="tv-kicker">ליל חקירה</div><h1 data-r="title"></h1><h2 data-r="sub"></h2><p class="tv-lobby-intro" data-r="intro"></p></div>
        <i class="tv-stamp tv-lobby-stamp">תיק פתוח</i></div>
      <div class="tv-lobby-join"><div class="tv-lobby-how">שני חוקרים, שני טלפונים</div><div class="tv-joins" data-r="joins"></div><div class="tv-lobby-next" data-r="next"></div><div class="tv-url" data-r="url"></div>
        <div class="tv-lobby-sound" data-r="sound"></div>
        ${window.isSecureContext ? '' : '<p class="tv-lobby-tip" data-r="wake">💡 במחשב הנייד כדאי לבטל הערב את מצב השינה ואת שומר המסך</p>'}</div>
    </div>`;
    stage.querySelector('.tv-lobby').addEventListener('click', (e) => e.target.closest('[data-tv=test]') && soundTest(false));
    fillSoundTest();
  }
  /** שורת בדיקת הקול בלובי: כפתור, ומה שהבדיקה מצאה */
  function fillSoundTest() {
    const el = $('[data-r=sound]');
    if (!el || !sound) return;
    const st = testResult() || (sound.on && sound.voiceOk === false ? 'novoice' : null);
    put(el, `<button type="button" class="tv-test" data-tv="test">🔊 לבדוק קול</button><span class="tv-test-res" data-res="${st || ''}">${st ? esc(TEST_TEXT[st]) : 'לחיצה אחת על המחשב מפעילה את הקול'}</span>`);
  }
  function fillLobby() {
    put($('[data-r=title]'), esc(view.title));
    put($('[data-r=sub]'), esc(view.subtitle));
    if (put($('[data-r=intro]'), para(view.intro))) shrinkToFit($('.tv-lobby-text'), $('[data-r=intro]'), 1.5);
    const who = (role) => {
      const here = view.present[role];
      const ready = view.votes[role];
      const st = !here ? 'סרקו כדי להצטרף' : ready ? 'מוכן ✓' : 'מחובר · לחצו ״מוכנים להתחיל״';
      return `<div class="tv-join ${here ? 'tv-on' : ''} ${ready ? 'tv-ready' : ''}" data-role="${role}"><i class="tv-pushpin"></i>
        <div class="tv-join-head"><span class="tv-join-ico">${PHONE_ICON[role]}</span><b>${PHONE_NAME[role]}</b><small>${PHONE_HAS[role]}</small></div>
        <img src="${esc(qr(role))}" alt=""><span class="tv-join-st"><i class="tv-led"></i>${st}</span>${here && ready ? '<i class="tv-stamp tv-join-stamp">מוכן</i>' : ''}</div>`;
    };
    put($('[data-r=joins]'), who('victim') + who('police'));
    const both = view.present.victim && view.present.police;
    put(
      $('[data-r=next]'),
      !both
        ? 'כל טלפון סורק קוד אחד ולוחץ ״כניסה״'
        : view.votes.victim || view.votes.police
          ? 'מחכים לטלפון השני…'
          : 'שניכם מחוברים. לחצו ״מוכנים להתחיל״ בשני הטלפונים',
    );
    put($('[data-r=url]'), esc(joinBase()));
  }

  // ---------- לוח ----------
  function buildBoard() {
    stage.innerHTML = `<div class="tv-board">
      <header class="tv-head"><div class="tv-title"><span class="tv-head-k">תיק</span><b data-r="title"></b></div>
        <div class="tv-acts-box"><div class="tv-acts" data-r="acts"></div><span class="tv-clock-sub" data-r="actsub"></span></div>
        <div class="tv-head-budget" data-r="budget"></div>
        <div class="tv-clock"><span class="tv-clock-label">⏱ זמן חקירה</span><b id="clock"></b></div></header>
      <div class="tv-wall">
        <svg class="tv-strings" data-r="strings" aria-hidden="true"></svg>
        <section class="tv-suspects" data-r="suspects"></section>
        <section class="tv-main">
          <div class="tv-col tv-tl-col"><h4><span class="tv-tape">ציר הזמן</span><span class="tv-pager" data-r="tlpager"></span></h4><div class="tv-tl-paper"><div class="tv-tl-list" id="tl"></div></div></div>
          <div class="tv-col tv-cork"><h4><span class="tv-tape" data-r="corkhead">לוח הראיות</span><span class="tv-pager" data-r="corkpager"></span></h4><div class="tv-cork-grid" data-r="cork"></div></div>
        </section>
      </div>
      <aside class="tv-col tv-side"><div class="tv-spot-slot" data-r="spot"></div><div class="tv-map" data-r="map" hidden></div><div class="tv-pulse-slot" data-r="pulse"></div></aside>
      <footer class="tv-foot"><span class="tv-feed" data-r="feed"></span><span class="tv-status" data-r="status"></span></footer>
    </div>`;
    tlSig = '';
    tlPage = 0;
    corkPage = 0;
    yarnKnown = new Set();
  }

  function fillSuspects() {
    const many = view.suspects.length >= 5;
    const el = $('[data-r=suspects]');
    el.classList.toggle('tv-many', many);
    el.style.setProperty('--tv-sus-cols', String(Math.ceil(view.suspects.length / 2)));
    put(
      el,
      view.suspects
        .map((s) => {
          const pins = view.pinned.filter((p) => p.link === s.id).length;
          const silent = ((view.interro && view.interro[s.id]?.silentUntil) || 0) > gameNow();
          return `<div class="tv-sus ${mode === 'suspect' && dossier === s.id ? 'tv-sus-on' : ''} ${silent ? 'tv-sus-silent' : ''}" data-suspect="${esc(s.id)}" style="--c:${esc(s.color)};--r:${tilt(s.id) * 0.6}deg">
            <i class="tv-pushpin" data-p="${seed(s.id) % 4}"></i>
            <div class="tv-face">${esc(s.emoji)}${silent ? `<span class="tv-sus-tape">${byGender(s, 'שותק', 'שותקת', 'לא עונה')}</span>` : ''}</div>
            <div class="tv-sus-info"><b class="tv-sus-name">${esc(s.name)}</b><span class="tv-sus-role">${esc(s.role)}</span>
              <div class="tv-sus-cnt">${pins ? `<span class="tv-pins" data-n="${pins}">📌${pins}</span>` : ''}${s.breaks ? `<span class="tv-breaks" data-n="${s.breaks}">💥${many ? '' : ' '}×${s.breaks}</span>` : ''}</div>
            </div><i class="tv-nail"></i></div>`;
        })
        .join(''),
    );
  }

  // ----- ציר הזמן: נבנה מחדש רק כשהוא עצמו משתנה, מחולק לעמודים שלמים (בלי רשומות חתוכות) -----
  const tlRow = (t, now) => {
    const s = susOf(t.suspect);
    const fresh = (tlNew[t.id] || 0) > now;
    return `<div class="tv-tl ${t.claim ? 'tv-claim' : ''} ${t.disproved ? 'tv-disproved' : ''} ${fresh ? 'tv-new' : ''}" data-id="${esc(t.id)}" style="${s ? `--c:${esc(s.color)}` : ''}"><time>${esc(t.time)}</time><span class="tv-tl-text">${fresh ? '<em class="tv-new-mark">חדש</em> ' : ''}${esc(t.text)}${t.place ? ` <span class="tv-place">📍 ${esc(t.place)}</span>` : ''}${t.claim ? ` <span class="tv-claim-mark">${s ? `לפי דברי ${esc(s.short)}` : 'לפי הגרסה'}</span>` : ''}${t.disproved ? ' <span class="tv-disproved-mark">הופרך</span>' : ''}</span></div>`;
  };
  const tlDay = (d, cont) => `<div class="tv-tl-day">${esc(dayLabel(d))}${cont ? ' · המשך' : ''}</div>`;

  function layoutTimeline() {
    const list = $('#tl');
    if (!list) return;
    const now = Date.now();
    const T = view.timeline;
    if (!T.length) {
      tlPages = [];
      list.innerHTML = '<p class="tv-muted">ציר הזמן ייבנה ככל שתתקדמו.</p>';
      put($('[data-r=tlpager]'), '');
      return;
    }
    // מדידה: כל הרשומות ותווית יום אחת, באותו פריים (בלי ציור ביניים)
    list.innerHTML = tlDay(T[0].day, true) + T.map((t) => tlRow(t, now)).join('');
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    const H = list.clientHeight;
    const hLabel = list.firstElementChild.offsetHeight + gap;
    const hs = [...list.querySelectorAll('.tv-tl')].map((e) => e.offsetHeight + gap);
    tlPages = [];
    let cur = null;
    let used = 0;
    T.forEach((t, i) => {
      const needLabel = !cur || !sameDay(T[last(cur)].day, t.day);
      const add = hs[i] + (needLabel ? hLabel : 0);
      if (!cur || used + add - gap > H) {
        cur = [];
        tlPages.push(cur);
        used = hLabel + hs[i];
      } else used += add;
      cur.push(i);
    });
    showTimeline(Math.min(tlPage, tlPages.length - 1));
  }
  function showTimeline(p) {
    const list = $('#tl');
    if (!list || !tlPages.length) return;
    tlPage = p;
    const now = Date.now();
    const T = view.timeline;
    let html = '';
    let day = null;
    tlPages[p].forEach((i, k) => {
      const t = T[i];
      // כותרת יום בראש כל עמוד, ואחריה רק כשהתווית עצמה מתחלפת
      if (day === null || !sameDay(day, t.day)) html += tlDay(t.day, k === 0 && i > 0 && sameDay(T[i - 1].day, t.day));
      day = t.day;
      html += tlRow(t, now);
    });
    list.innerHTML = html;
    put($('[data-r=tlpager]'), tlPages.length > 1 ? `${p + 1}/${tlPages.length}` : '');
    tlNext = now + TL_PAGE_MS;
    markPlaces();
  }
  function fillTimeline() {
    const sig = JSON.stringify([view.timeline, view.dayLabels]);
    if (sig === tlSig) return;
    tlSig = sig;
    const now = Date.now();
    const cur = {};
    let firstNew = null;
    for (const t of view.timeline) {
      cur[t.id] = `${t.claim ? 1 : 0}${t.disproved ? 1 : 0}`;
      // חדשה, טענה שאומתה זה עתה, או רשומה שהופרכה זה עתה
      if (tlKnown && tlKnown[t.id] !== cur[t.id]) {
        tlNew[t.id] = now + TL_NEW_MS;
        firstNew ??= t.id;
      }
    }
    tlKnown = cur;
    layoutTimeline();
    if (firstNew) {
      const idx = view.timeline.findIndex((t) => t.id === firstNew);
      const p = tlPages.findIndex((pg) => pg.includes(idx));
      if (p >= 0) showTimeline(p);
      tlNext = now + Math.max(TL_PAGE_MS, 30000); // נשארים על העמוד של הרשומה החדשה
    }
  }
  /** מדגיש במפה את המקום של רשומה חדשה בציר הזמן (אם ה-SVG מסמן חדרים ב-data-place) */
  function markPlaces() {
    const map = $('[data-r=map]');
    if (!map) return;
    const now = Date.now();
    const hot = new Set(view.timeline.filter((t) => t.place && (tlNew[t.id] || 0) > now).map((t) => t.place));
    map.querySelectorAll('[data-place]').forEach((el) => el.classList.toggle('tv-place-on', hot.has(el.getAttribute('data-place'))));
  }

  // ----- לוח הראיות: החדשות קודם, גודל טקסט קבוע, "+N" ודפדוף כשאין מקום.
  // עד CORK_BIG ראיות: כרטיסים גדולים עם מקור ושתי שורות תקציר. מעבר לזה: פריסה צפופה -----
  function fillCork(force) {
    const grid = $('[data-r=cork]');
    const n = view.pinned.length;
    const big = n <= CORK_BIG;
    grid.classList.toggle('tv-big', big);
    grid.style.setProperty('--rows', n <= 6 ? 3 : 4); // לוח דליל: כרטיסים גדולים ממלאים את המקום; עד 8 ראיות בארבע שורות
    put($('[data-r=corkhead]'), `לוח הראיות${n ? ` · ${n}` : ''}`);
    if (!n) {
      put(grid, '<p class="tv-muted">הלוח ריק. מה שתסמנו בטלפונים יופיע כאן.</p>');
      put($('[data-r=corkpager]'), '');
      corkPages = 1;
      stringsSoon();
      return;
    }
    const cs = getComputedStyle(grid);
    const cols = cs.gridTemplateColumns.split(' ').length;
    const rowH = parseFloat(cs.gridAutoRows);
    const gap = parseFloat(cs.rowGap) || 0;
    const rows = Math.max(1, Math.floor((grid.clientHeight + gap) / (rowH + gap)));
    const cap = big ? CORK_BIG : rows * cols;
    const per = n <= cap ? cap : cap - 1; // תא אחד שמור ל-"+N"
    if (per !== corkPer) force = true;
    corkPer = per;
    corkPages = Math.max(1, Math.ceil(n / per));
    const order = [...view.pinned].reverse(); // החדשות קודם
    // הראיה שבפוקוס תמיד בעמוד המוצג
    const si = order.findIndex((p) => p.id === spot);
    if (force && si >= 0 && mode === 'evidence') corkPage = Math.floor(si / per);
    if (corkPage >= corkPages) corkPage = 0;
    const slice = order.slice(corkPage * per, corkPage * per + per);
    const more = n - slice.length;
    const html =
      slice
        .map((p) => {
          const s = susOf(p.link);
          const who = s ? `<span class="tv-card-who" title="${esc(s.name)}">${esc(s.emoji)}</span>` : '';
          const sub = p.sub ? `<span class="tv-card-sub">${esc(p.sub)}</span>` : '';
          const kind = kindOf(p);
          return `<div class="tv-card tv-k-${kind} ${p.sub ? 'tv-has-sub' : ''} ${p.id === spot && mode === 'evidence' ? 'tv-on' : ''}" data-ev="${esc(p.id)}" data-owner="${esc(p.owner)}" data-kind="${kind}" ${s ? `data-link="${esc(s.id)}"` : ''} style="--r:${tilt(p.id) * 0.8}deg;${s ? `--c:${esc(s.color)}` : ''}">
            <i class="tv-pushpin" data-p="${seed(p.id) % 4}"></i>${picOf(p, 'tv-card-pic')}<div class="tv-card-in"><div class="tv-card-top">${big ? `<span class="tv-card-src">${SRC[p.owner] || ''}</span>` : ''}<b class="tv-card-title">${esc(p.title).replace(/ · /g, '\u00a0·\u00a0')}</b>${who}</div>${sub}${big && !sameText(p.title, p.short) ? `<p class="tv-card-short">${esc(p.short)}</p>` : ''}</div></div>`;
        })
        .join('') + (more > 0 ? `<div class="tv-more" data-n="${more}"><i class="tv-pushpin" data-p="1"></i>+${more}<small>נוספות</small></div>` : '');
    if (put(grid, html) && big) {
      // כרטיס שלא נכנס: מקצרים את התקציר לשורה, ואז מוותרים עליו
      grid.querySelectorAll('.tv-card').forEach((card) => {
        const sh = card.querySelector('.tv-card-short');
        const box = card.querySelector('.tv-card-in');
        const over = () => box.scrollHeight > box.clientHeight + 1;
        if (!sh || !over()) return;
        sh.classList.add('tv-one');
        if (over()) sh.remove();
      });
    }
    grid.querySelectorAll('.tv-card').forEach((c) => c.classList.toggle('tv-noshort', !c.querySelector('.tv-card-short')));
    put($('[data-r=corkpager]'), corkPages > 1 ? `${corkPage + 1}/${corkPages}` : '');
    stringsSoon();
  }

  // ----- חוטים אדומים: מהנעץ של ראיה מקושרת אל המסמר שמתחת לתצלום החשוד.
  // הנעצים של הראיות יושבים בפינה שפונה למעבר שבין שתי העמודות. כל חוט עולה במעבר הזה אל מסמר משותף
  // שמעל הלוח, ומשם נמתח אל החשוד. כך החוט גלוי לכל אורכו ואף פעם לא עובר על טקסט.
  // כשיש הרבה קישורים בעמוד, נשארים רק החוט של הראיה שבפוקוס והחוטים אל החשוד שבכרטיס -----
  function drawStrings() {
    const svg = $('[data-r=strings]');
    const grid = $('[data-r=cork]');
    if (!svg || !grid) return;
    const box = svg.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const center = (el) => {
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
    };
    const f = (n) => n.toFixed(1);
    const cards = [...stage.querySelectorAll('.tv-card[data-link]')];
    const focusSus = mode === 'suspect' ? dossier : null;
    const many = cards.length > STRINGS_MAX;
    const g = grid.getBoundingClientRect();
    const hx = g.left + g.width / 2 - box.left;
    const hy = g.top - box.top - 0.35 * rem;
    const seen = new Set();
    let html = '';
    for (const card of cards) {
      const sid = card.dataset.link;
      const on = card.classList.contains('tv-on') || sid === focusSus;
      if (many && !on) continue;
      const nail = stage.querySelector(`.tv-sus[data-suspect="${CSS.escape(sid)}"] .tv-nail`);
      const pin = card.querySelector('.tv-pushpin');
      if (!nail || !pin) continue;
      const [ax, ay] = center(pin);
      const [bx, by] = center(nail);
      const k = (seed(card.dataset.ev) % 7) / 6; // 0..1, יציב לכל ראיה
      // מהנעץ אל המסמר המשותף: כמעט ישר, עם קשת קלה לכיוון המעבר
      const c1x = hx + (ax - hx) * 0.3;
      const c1y = (ay + hy) / 2 + (0.3 + k * 0.5) * rem;
      // מהמסמר המשותף אל החשוד: חוט מתוח עם שקיעה קטנה
      const sag = Math.min(0.9 * rem, Math.hypot(bx - hx, by - hy) * 0.04) * (0.5 + k);
      const d = `M${f(ax)} ${f(ay)}Q${f(c1x)} ${f(c1y)} ${f(hx)} ${f(hy)}Q${f((hx + bx) / 2)} ${f((hy + by) / 2 + sag)} ${f(bx)} ${f(by)}`;
      const key = `${card.dataset.ev}>${sid}`;
      seen.add(key);
      const cls = `${yarnKnown.has(key) ? '' : 'tv-yarn-new'} ${focusSus && sid !== focusSus ? 'tv-yarn-dim' : ''}`;
      html += `<g class="${cls}" data-ev="${esc(card.dataset.ev)}" data-suspect="${esc(sid)}"><path class="tv-yarn-sh" d="${d}" transform="translate(${f(0.1 * rem)} ${f(0.26 * rem)})"/><path class="tv-yarn" pathLength="1" d="${d}"/><path class="tv-yarn-tw" d="${d}"/><circle class="tv-knot" cx="${f(ax)}" cy="${f(ay)}" r="${f(0.36 * rem)}"/></g>`;
    }
    if (html) html += `<circle class="tv-hub-sh" cx="${f(hx + 0.1 * rem)}" cy="${f(hy + 0.22 * rem)}" r="${f(0.44 * rem)}"/><circle class="tv-hub" cx="${f(hx)}" cy="${f(hy)}" r="${f(0.4 * rem)}"/><circle class="tv-hub-hi" cx="${f(hx - 0.12 * rem)}" cy="${f(hy - 0.13 * rem)}" r="${f(0.13 * rem)}"/>`;
    put(svg, html);
    // חוט "חדש" נמתח באנימציה פעם אחת; מה שהוסר ויחזור יימתח שוב
    yarnKnown = seen;
  }
  let yarnTimer = 0;
  /** אחרי שינוי פריסה: מציירים מיד, ושוב כשאנימציות ההטיה וההגדלה של הכרטיסים נרגעות */
  function stringsSoon() {
    drawStrings();
    clearTimeout(yarnTimer);
    yarnTimer = setTimeout(drawStrings, 520);
  }

  // ----- פוקוס: ראיה או תיק חשוד -----
  function fillSpot() {
    const el = $('[data-r=spot]');
    const side = $('.tv-side');
    let html;
    if (mode === 'suspect' && susOf(dossier)) {
      const s = susOf(dossier);
      const claims = (view.statements && view.statements[s.id]) || [];
      const ev = view.pinned.filter((p) => p.link === s.id);
      // מה קרה עכשיו בחדר החקירות: השאלה האחרונה וההטחה האחרונה, החדשה מביניהן קודם
      const ix = (view.interro && view.interro[s.id]) || {};
      const fresh = (k) => (ixNew && ixNew.sid === s.id && ixNew.kind === k && ixNew.until > Date.now() ? 'tv-ix-new' : '');
      const blocks = [];
      if (ix.q)
        blocks.push([
          ix.q.at,
          `<div class="tv-ix ${fresh('q')}" data-ix="q"><div class="tv-dossier-sub"><span>❓ השאלה האחרונה</span></div>
            <p class="tv-ix-ask">${esc(ix.q.text)}</p><p class="tv-ix-say">«${esc(ix.q.answer)}»</p></div>`,
        ]);
      if (ix.c)
        blocks.push([
          ix.c.at,
          `<div class="tv-ix ${fresh('c')}" data-ix="c" data-r="${esc(ix.c.r)}"><div class="tv-dossier-sub"><span>ההטחה האחרונה</span><span class="tv-res" data-r="${esc(ix.c.r)}">${RESULT[ix.c.r] || ''}</span></div>
            <p class="tv-ix-ask">📌 ${esc(ix.c.ev)}</p><p class="tv-ix-claim">במשפט «${esc(ix.c.claim)}»</p><p class="tv-ix-say">«${esc(ix.c.text)}»</p></div>`,
        ]);
      blocks.sort((a, b) => b[0] - a[0]);
      const hit = ix.c && ix.c.r !== 'break' ? ix.c.claim : null;
      const silent = (ix.silentUntil || 0) > gameNow();
      html = `<div class="tv-spot tv-sheet tv-dossier" data-mode="suspect" data-suspect="${esc(s.id)}" style="--c:${esc(s.color)}">
        <div class="tv-dossier-head"><div class="tv-face"><i class="tv-clip"></i>${esc(s.emoji)}</div><div class="tv-dossier-id"><h3>${esc(s.name)}</h3><span class="tv-dossier-role">${esc(s.role)}</span></div></div>
        ${s.desc ? `<p class="tv-dossier-desc">${esc(s.desc)}</p>` : ''}
        <div class="tv-dossier-sub"><span>הגרסה הנוכחית</span>${silent ? `<span class="tv-silent">🤐 ${byGender(s, 'שותק כרגע', 'שותקת כרגע', 'לא עונה כרגע')}</span>` : ''}${s.breaks ? `<span class="tv-breaks" data-n="${s.breaks}">גרסה נשברה ×${s.breaks}</span>` : ''}</div>
        <ul class="tv-claims">${claims.map((t) => `<li class="${t === hit ? 'tv-claim-hit' : ''}">${esc(t)}</li>`).join('') || `<li class="tv-muted">${byGender(s, 'עוד לא נחקר.', 'עוד לא נחקרה.', 'אין עדיין גרסה.')}</li>`}</ul>
        ${blocks.map((b) => b[1]).join('') || (claims.length ? `<div class="tv-ix tv-ix-none"><div class="tv-dossier-sub"><span>בחדר החקירות</span></div><p class="tv-ix-claim">עוד לא נשאלה שאלה. שואלים ומטיחים ראיות מתיק המשטרה, והכול יופיע כאן.</p></div>` : '')}
        ${ev.length ? `<div class="tv-dossier-sub tv-dossier-evh"><span>ראיות שקישרתם · ${ev.length}</span></div><ul class="tv-dossier-ev">${ev.map((p) => `<li data-ev="${esc(p.id)}">📌 ${esc(p.title)}</li>`).join('')}</ul>` : ''}
      </div>`;
    } else {
      const sp = pinOf(spot);
      const s = sp && susOf(sp.link);
      const kind = sp ? kindOf(sp) : '';
      const body = sp ? sp.detail || sp.short : '';
      // הודעה, פתק או משפט שהכותרת שלהם היא תחילת הטקסט: מציגים את הטקסט המלא פעם אחת
      const solo = sp && !sp.detail && sameText(sp.title, body);
      html = sp
        ? `<div class="tv-spot tv-sheet tv-k-${kind} ${solo ? 'tv-solo' : ''}" data-mode="evidence" data-ev="${esc(sp.id)}" data-kind="${kind}"><div class="tv-kicker">${sp.owner === 'victim' ? '📱 מהטלפון של הקורבן' : '🗂️ מתיק המשטרה'}</div>${picOf(sp, 'tv-spot-pic')}${solo ? '' : `<h3>${esc(sp.title)}</h3>`}${sp.sub ? `<div class="tv-spot-sub">${esc(sp.sub)}</div>` : ''}<p class="tv-spot-body">${para(solo && body.replace(/…$/, '').length < sp.title.length ? sp.title : body)}</p>${s ? `<span class="tv-linked" style="--c:${esc(s.color)}">מקושר: ${esc(s.emoji)} ${esc(s.name)}</span>` : ''}</div>`
        : `<div class="tv-spot tv-sheet tv-spot-empty" data-mode="empty"><div class="tv-kicker">התיק פתוח</div><p>מה שתסמנו בטלפונים יופיע כאן.</p></div>`;
    }
    el.dataset.tab = mode === 'suspect' && susOf(dossier) ? 'כרטיס חשוד' : 'בזרקור';
    const mapOk = !!view.map && !(mode === 'suspect' && susOf(dossier));
    const mapEl = $('[data-r=map]');
    const key = html + (mapOk ? 'm' : '');
    if (el.__k === key) return;
    el.__k = key;
    el.__h = html;
    el.innerHTML = html;
    if (view.map) put(mapEl, `<h4>${esc(view.map.title || 'מפה')}</h4>${view.map.svg}`); // ה-SVG מגיע מקובץ התיק
    mapEl.hidden = !mapOk;
    side.classList.remove('tv-nomap');
    fitMap();
    fitSpot();
    markPlaces();
  }
  /** כיתוב במפה שיוצא קטן מדי על המסך מוגדל עד לרצפת הקריאוּת (בגבול, כדי לא לשבור את השרטוט) */
  function fitMap() {
    const svg = $('[data-r=map] svg');
    const vb = svg?.viewBox?.baseVal;
    if (!svg || svg.closest('[hidden]') || !vb || !vb.width || !vb.height) return;
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / vb.width, r.height / vb.height); // פיקסלים ליחידת שרטוט
    if (!scale) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const want = (MAP_LABEL_REM * rem) / scale;
    svg.querySelectorAll('text').forEach((tx) => {
      tx.style.fontSize = '';
      const fs = parseFloat(getComputedStyle(tx).fontSize);
      if (fs && fs < want) tx.style.fontSize = `${Math.min(want, fs * MAP_LABEL_MAX).toFixed(2)}px`;
    });
  }
  function fitSpot() {
    const card = $('.tv-spot');
    if (!card) return;
    const mapEl = $('[data-r=map]');
    const body = card.querySelector('.tv-spot-body');
    if (body) {
      const clamp = () => {
        body.style.webkitLineClamp = 'unset';
        const lh = parseFloat(getComputedStyle(body).lineHeight);
        const over = body.scrollHeight > body.clientHeight + 1; // כשהטקסט קצר, scrollHeight שווה לגובה הקופסה
        body.style.webkitLineClamp = String(Math.max(1, Math.floor((body.clientHeight + 1) / lh)));
        return over;
      };
      // טקסט ארוך מדי: קודם מפנים את המפה, ורק אז מקצרים
      if (clamp() && !mapEl.hidden) {
        mapEl.hidden = true;
        clamp();
      }
      return;
    }
    if (card.dataset.mode !== 'suspect') return;
    const over = () => card.scrollHeight > card.clientHeight + 1;
    if (over()) card.querySelector('.tv-dossier-desc')?.remove();
    if (over()) card.classList.add('tv-tight');
    // סדר הוויתור: רשימת הראיות, הרגע הישן יותר מהחקירה, המשפטים, ורק בסוף הרגע האחרון
    const trim = (ul, min, label) => {
      let n = 0;
      while (over() && ul) {
        const items = ul.querySelectorAll('li:not(.tv-more-li)');
        if (items.length <= min) break;
        items[items.length - 1].remove();
        n += 1;
        let m = ul.querySelector('.tv-more-li');
        if (!m) {
          m = document.createElement('li');
          m.className = 'tv-more-li';
          ul.appendChild(m);
        }
        m.textContent = label(n);
      }
    };
    trim(card.querySelector('.tv-dossier-ev'), 1, (n) => `ועוד ${n}…`);
    const ixs = [...card.querySelectorAll('.tv-ix')];
    if (over() && ixs[1]) ixs[1].classList.add('tv-ix-short');
    if (over() && ixs[0]) ixs[0].classList.add('tv-ix-mid');
    trim(card.querySelector('.tv-claims'), 2, (n) => (n === 1 ? 'ועוד משפט אחד, בטלפון…' : `ועוד ${n} משפטים, בטלפון…`));
    if (over() && ixs[1]) ixs[1].classList.add('tv-ix-min');
    if (over() && ixs[1]) ixs[1].remove();
    if (over()) {
      card.querySelector('.tv-dossier-ev')?.remove();
      card.querySelector('.tv-dossier-evh')?.remove();
    }
    if (over() && ixs[0]) ixs[0].classList.add('tv-ix-short');
    trim(card.querySelector('.tv-claims'), 1, (n) => (n === 1 ? 'ועוד משפט אחד, בטלפון…' : `ועוד ${n} משפטים, בטלפון…`));
  }
  /** תוצאת הטחה קצרה ליד כרטיס החשוד (שבירת גרסה מקבלת באנר מלא) */
  function showPulse(r, sub) {
    const el = $('[data-r=pulse]');
    if (!el) return;
    clearTimeout(pulseTimer);
    el.innerHTML = `<div class="tv-pulse" data-r="${esc(r)}"><b>${RESULT[r] || ''}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    pulseTimer = setTimeout(() => (el.innerHTML = ''), PULSE_MS);
  }

  function fillBoard() {
    const act = view.acts[view.act - 1] || { title: '', subtitle: '' };
    put($('[data-r=title]'), esc(view.title));
    put($('[data-r=acts]'), view.acts.map((a, i) => `<span class="${i + 1 === view.act ? 'cur' : i + 1 < view.act ? 'done' : ''}">${esc(a.title)}</span>`).join(''));
    put($('[data-r=actsub]'), esc(act.subtitle));
    fillSuspects();
    fillSpot();
    fillTimeline();
    fillCork(true);
    const f = last(view.feed);
    const feedEl = $('[data-r=feed]');
    const shown = note || f;
    feedEl.className = `tv-feed ${shown ? `tv-k-${shown.kind}` : ''}`;
    put(feedEl, shown ? esc(shown.text) : '');
    const votes = (view.votes.victim ? 1 : 0) + (view.votes.police ? 1 : 0);
    put($('[data-r=status]'), votes && !view.isLastAct ? `<span class="tv-votes" data-n="${votes}">🍽️ מוכנים למערכה הבאה: ${votes}/2</span>` : '');
    put($('[data-r=budget]'), `<span class="tv-budget" data-n="${view.budgetLeft}"><span class="tv-clock-label">❓ שאלות שנשארו</span><b>${view.budgetLeft}</b></span>`);
  }

  // ---------- שכבות: האשמה, השהיה, באנר ----------
  function fillAccuse() {
    const p = view.phase === 'play' ? view.proposal : null;
    const el = slot('accuse');
    if (!p) return put(el, '');
    const acc = view.accusation || { motives: [], methods: [] };
    const s = susOf(p.culprit);
    const proof = (k) => {
      const ids = (p.proof && p.proof[k]) || [];
      return ids.length ? `<ul class="tv-acc-proof">${ids.map((id) => `<li data-ev="${esc(id)}">📌 ${esc(pinOf(id)?.title || '')}</li>`).join('')}</ul>` : '';
    };
    const row = (k, label, text) => `<div class="tv-acc-row" data-k="${k}"><span class="tv-acc-label">${label}</span><div class="tv-acc-val"><b>${text}</b>${proof(k)}</div></div>`;
    const other = p.by === 'victim' ? 'police' : 'victim';
    if (
      put(
        el,
        `<div class="tv-accuse" data-by="${esc(p.by)}"><div class="tv-accuse-card tv-sheet">
          <div class="tv-acc-head"><div><div class="tv-kicker">⚖️ האשמה סופית</div><div class="tv-acc-case">תיק: ${esc(view.title)}</div></div><i class="tv-stamp tv-acc-stamp">ממתינה לאישור</i></div>
          <div class="tv-acc-rows">
            ${row('culprit', 'מי', s ? `${esc(s.emoji)} ${esc(s.name)}` : '')}
            ${row('motive', 'מניע', esc(acc.motives.find((m) => m.id === p.motive)?.text || ''))}
            ${row('method', 'איך', esc(acc.methods.find((m) => m.id === p.method)?.text || ''))}
          </div>
          <div class="tv-acc-signs"><div class="tv-acc-sign tv-signed"><span class="tv-sig">נחתם ✓</span><small>הגיש: ${PHONE[p.by] || ''}</small></div><div class="tv-acc-sign tv-unsigned"><span class="tv-sig">ממתינים לחתימה…</span><small>מאשר: ${PHONE[other] || ''}</small></div></div>
          <div class="tv-acc-wait">${PHONE[other] || ''} צריך לאשר או לדחות.</div>
        </div></div>`,
      )
    )
      shrinkToFit(el.querySelector('.tv-accuse-card'), el.querySelector('.tv-accuse-card'), 1.5);
    // הטלפון השני מחזיק את ״לאשר״: החתימה מתמלאת על המסך
    el.querySelector('.tv-unsigned')?.classList.toggle('tv-holding', view.holding === other);
  }
  /** טלפון פתח את אשף ההאשמה: סרט קטן בראש המסך, כדי שהשני יבוא לשבת לידו */
  function fillDraft() {
    const d = view.phase === 'play' && !view.proposal && !view.paused ? view.drafting : null;
    put(slot('draft'), d ? `<div class="tv-draft" data-by="${esc(d)}">⚖️ ${esc(PHONE_NAME[d])} מנסח האשמה… שבו יחד</div>` : '');
  }
  /** "איפה אנחנו עומדים": רק מה שכבר נחשף (מגיע מהשרת ב-view.recap) */
  function recapHTML() {
    const r = view.recap;
    if (!r) return '';
    const sus = r.suspects
      .map((x) => {
        const s = susOf(x.id);
        if (!s) return '';
        const st = x.breaks ? `<span class="tv-breaks" data-n="${x.breaks}">💥 ×${x.breaks}</span>` : x.asked ? '' : `<span class="tv-rc-muted">${byGender(s, 'עוד לא נחקר', 'עוד לא נחקרה', 'עוד בלי חקירה')}</span>`;
        return `<div class="tv-rc-s" data-suspect="${esc(s.id)}" style="--c:${esc(s.color)}"><span class="tv-rc-face">${esc(s.emoji)}</span><b>${esc(s.short)}</b><small>גרסה ${x.version}</small>${st}</div>`;
      })
      .join('');
    const board = r.board.victim + r.board.police;
    const stats = [
      `<span data-k="board">📌 על הלוח: <b>${board}</b><small>${SRC.victim} ${r.board.victim} · ${SRC.police} ${r.board.police}</small></span>`,
      r.locks.opened + r.locks.left ? `<span data-k="locks">🔒 נעילות: <b>${r.locks.opened}</b><small>${r.locks.left ? `נשארו ${r.locks.left}` : 'כולן נפתחו'}</small></span>` : '',
      `<span data-k="q">❓ שאלות שנשארו: <b>${r.questionsLeft}</b><small>${r.asked ? `נשאלו ${r.asked}` : 'עוד לא נשאלה שאלה'}</small></span>`,
      `<span data-k="hints">💡 רמזים: <b>${r.hints}</b><small>${r.hintReady ? 'יש רמז חדש אם צריך' : 'אין כרגע רמז חדש'}</small></span>`,
    ].join('');
    const feed = r.feed.length ? r.feed.map((f) => `<li class="tv-k-${esc(f.kind)}">${esc(f.text)}</li>`).join('') : '<li class="tv-rc-muted">עוד לא קרה כלום</li>';
    const pins = r.pins.length ? r.pins.map((p) => `<li>${SRC[p.owner] || ''} ${esc(p.title)}</li>`).join('') : '<li class="tv-rc-muted">הלוח עוד ריק</li>';
    return `<div class="tv-recap"><div class="tv-rc-sus">${sus}</div><div class="tv-rc-stats">${stats}</div>
      <div class="tv-rc-cols"><div><h5>מה קרה לאחרונה</h5><ul>${feed}</ul></div><div><h5>החדשות על הלוח</h5><ul>${pins}</ul></div></div></div>`;
  }
  /** שכבה אחת להשהיה, להפסקה שבין המערכות ולסיכום לפי בקשה */
  function fillPaused() {
    const inter = view.phase === 'interlude';
    const paused = view.phase === 'play' && view.paused;
    const asked = view.phase === 'play' && recapUntil > Date.now();
    const el = slot('paused');
    if (!inter && !paused && !asked) {
      el.__k = '';
      return put(el, '');
    }
    const j = (role) => `<div class="tv-join tv-join-sm"><div class="tv-join-head"><span class="tv-join-ico">${PHONE_ICON[role]}</span><b>${PHONE_NAME[role]}</b></div><img src="${esc(qr(role))}" alt=""></div>`;
    const cur = view.acts[view.act - 1] || { title: '' };
    const next = view.acts[view.act] || null;
    let head;
    if (inter)
      head = `<div class="tv-paused-k">🍽️ הפסקה · השעון עצור</div><div class="tv-paused-title">סוף ${esc(cur.title)} · מגישים את המנה הבאה</div>
        <div class="tv-paused-hint">${next ? `הבא: ${esc(next.title)}${next.subtitle ? ` · ${esc(next.subtitle)}` : ''}. ` : ''}כשכולם יושבים עם הצלחות, לוחצים ״התיישבנו, ממשיכים״ באחד הטלפונים.</div>`;
    else if (paused) head = `<div class="tv-paused-title">⏸ המשחק בהשהיה</div><div class="tv-paused-hint">ממשיכים מכל אחד מהטלפונים. טלפון שהתנתק? סרקו שוב:</div>`;
    else head = `<div class="tv-paused-k">📋 סיכום ביניים</div><div class="tv-paused-title">איפה אנחנו עומדים</div>`;
    const foot = paused
      ? `<div class="tv-joins">${j('victim')}${j('police')}</div><div class="tv-url">${esc(joinBase())}</div>`
      : inter
        ? '<div class="tv-paused-swap">🔄 רוצים להתחלף? זה הזמן להחליף טלפונים ביניכם. הכול נשאר במקומו.</div>'
        : '';
    const kind = inter ? 'interlude' : paused ? 'paused' : 'recap';
    if (put(el, `<div class="tv-paused" data-kind="${kind}"><div class="tv-paused-box">${head}${recapHTML()}${foot}</div></div>`)) {
      const box = el.querySelector('.tv-paused-box');
      shrinkToFit(box, box, 1.32);
      if (el.__k !== kind) {
        el.__k = kind;
        driftNext = Date.now() + DRIFT_MS;
      } else drift(box, false);
    }
  }
  /** צריבה: התיבה זזה מעט כל חצי דקה (מעבר אחד, לא אנימציה רציפה) */
  let driftAt = [0, 0];
  let driftNext = 0;
  function drift(box, move = true) {
    if (!box) return;
    if (move) driftAt = [Math.round((Math.random() * 2 - 1) * 40) / 10, Math.round((Math.random() * 2 - 1) * 12) / 10];
    box.style.transform = `translate(${driftAt[0]}rem, ${driftAt[1]}rem)`;
  }
  function showBanner(f, sub) {
    banner = f;
    clearTimeout(bannerTimer);
    const len = f.text.length + (sub ? sub.length / 2 : 0);
    // מערכה חדשה = כרטיס כותרת (מערכה · מנה). שבירת גרסה = חותמת דיו גדולה עם שם החשוד מעליה. אירוע = פתק עדכון
    let inner = `<b>${esc(f.text)}</b>`;
    if (f.kind === 'act' && f.text.includes(' · ')) {
      const [a, ...rest] = f.text.split(' · ');
      inner = `<span class="tv-banner-k">ליל חקירה</span><b>${esc(a)}</b><span class="tv-banner-course">🍽️ ${esc(rest.join(' · '))}</span>`;
    } else if (f.kind === 'break' && f.text.includes(': ')) {
      const i = f.text.indexOf(': ');
      inner = `<span class="tv-banner-who">${esc(f.text.slice(0, i))}</span><b>${esc(f.text.slice(i + 2))}</b>`;
    } else if (f.kind === 'event') inner = `<span class="tv-banner-k">📨 עדכון בתיק</span>${inner}`;
    slot('banner').innerHTML = `<div class="tv-banner ${esc(f.kind)} tv-k-${esc(f.kind)} ${len > 60 ? 'tv-long' : len > 32 ? 'tv-mid' : ''}" data-feed="${f.id}">${inner}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    const ms = Math.min(20000, Math.max(4500, 2500 + (words(f.text) + words(sub)) * 420));
    bannerTimer = setTimeout(() => {
      if (banner === f) {
        banner = null;
        slot('banner').innerHTML = '';
      }
    }, ms);
  }

  /** ״בפרק הקודם…״: שורה אחת מהסיכום */
  function previously(v) {
    const r = v.recap;
    if (!r) return '';
    const breaks = r.suspects.reduce((n, x) => n + x.breaks, 0);
    const board = r.board.victim + r.board.police;
    const lastNews = [...r.feed].reverse().find((f) => f.kind !== 'act');
    return [breaks ? `💥 ${plural(breaks, 'גרסה אחת נשברה', 'גרסאות נשברו')}` : 'עוד לא נשברה אף גרסה', `📌 ${plural(board, 'ראיה אחת על הלוח', 'ראיות על הלוח')}`, `❓ נשארו ${plural(r.questionsLeft, 'שאלה אחת', 'שאלות')}`, lastNews ? `האחרון: ${lastNews.text}` : '']
      .filter(Boolean)
      .join(' · ');
  }
  function sayActIntro(v, delay = 900) {
    if (v.actIntro) setTimeout(() => sound.say(`${spokenAct(v.acts[v.act - 1]?.title)}. ${v.actIntro}`), delay);
  }

  // ---------- פתיחת התיק: כרטיס כותרת והפתיח בקול, החשודים ננעצים אחד-אחד, ואז הלוח (כ-20 שניות, מדלגים במקש) ----------
  let opening = null; // { timer, act }
  function startOpening(actFeed) {
    endOpening(true);
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const el = slot('opening');
    opening = { act: actFeed, timer: 0 };
    const t1 = Math.min(15000, Math.max(7000, 2500 + words(view.intro) * 430));
    el.innerHTML = `<div class="tv-open ${calm ? 'tv-calm' : ''}" data-step="title"><div class="tv-open-card tv-sheet"><i class="tv-clip"></i>
      <div class="tv-kicker">ליל חקירה · תיק חדש</div><h1>${esc(view.title)}</h1>${view.subtitle ? `<h2>${esc(view.subtitle)}</h2>` : ''}<p>${para(view.intro)}</p></div>
      <div class="tv-open-skip">דילוג: רווח במקלדת</div></div>`;
    const card = el.querySelector('.tv-open-card');
    shrinkToFit(card, card, 1.6);
    sound.fx('act');
    setTimeout(() => opening && sound.say(`${view.title}. ${view.intro}`), 600);
    opening.timer = setTimeout(() => {
      if (!opening) return;
      const n = view.suspects.length;
      el.querySelector('.tv-open').dataset.step = 'suspects';
      el.querySelector('.tv-open').innerHTML = `<div class="tv-open-sus"><div class="tv-kicker">החשודים</div><div class="tv-open-row" style="--n:${n}">${view.suspects
        .map((x, i) => `<div class="tv-open-s" style="--c:${esc(x.color)};--i:${i};--r:${tilt(x.id) * 0.8}deg"><i class="tv-pushpin" data-p="${seed(x.id) % 4}"></i><div class="tv-face">${esc(x.emoji)}</div><b>${esc(x.name)}</b><small>${esc(x.role)}</small></div>`)
        .join('')}</div></div><div class="tv-open-skip">דילוג: רווח במקלדת</div>`;
      sound.say(`החשודים. ${view.suspects.map((x) => x.name).join(', ')}.`);
      opening.timer = setTimeout(() => endOpening(), (calm ? 3000 : 2200 + n * 750) + 2500);
    }, t1);
  }
  /** סוף הפתיחה (או דילוג): הלוח, ואחריו כרטיס המערכה והפתיח שלה */
  function endOpening(silent = false) {
    if (!opening) return;
    clearTimeout(opening.timer);
    const a = opening.act;
    opening = null;
    slot('opening').innerHTML = '';
    if (silent || !view || view.phase !== 'play') return;
    sound.hush();
    if (a && !view.proposal) {
      showBanner(a, view.actIntro);
      sayActIntro(view, 400);
    }
  }

  // ---------- סיום: עמודים קצרים. הטלפונים מדפדפים (״הבא בטלוויזיה״), וכל עמוד מוקרא ----------
  // סדר: ההאשמה שלכם שורה אחרי שורה (מי, מניע, איך), הדירוג והסיום, מה באמת קרה, הראיות המכריעות,
  // הסודות, מה פספסתם, ובסוף כרזת ״התיק נסגר״. אין לולאה: הכרזה נשארת על המסך
  const pinsLine = (n) => (n ? plural(n, 'ראיה אחת על הלוח', 'ראיות על הלוח') : 'בלי ראיות על הלוח');
  function buildEndPages(r) {
    const pages = [];
    const add = (kind, html, say) => pages.push({ kind, html, say, ms: Math.min(75000, Math.max(12000, 4000 + words(say) * 450)) });
    const stars = starsOf(r);
    const starHTML = `<div class="tv-stars" data-n="${stars}" aria-label="${stars} מתוך 3">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>`;
    const po = r.proofOk || {};
    const ROWS = [
      ['culprit', 'מי'],
      ['motive', 'מניע'],
      ['method', 'איך'],
    ];
    // 1-3. ההאשמה שלכם: שורה בכל עמוד, עם חותמת לנכונות וחותמת נפרדת להוכחה
    ROWS.forEach(([k, label], i) => {
      const rows = ROWS.map(([kk, ll], j) => {
        if (j > i) return `<div class="tv-vrow tv-vrow-wait" data-k="${kk}"><b>${ll}</b><span class="tv-vrow-guess">…</span></div>`;
        const ok = !!r.correct[kk];
        const pk = !!po[kk];
        return `<div class="tv-vrow ${j === i ? 'tv-vrow-new' : ''}" data-k="${kk}" data-ok="${ok ? 1 : 0}" data-proof="${pk ? 1 : 0}"><b>${ll}</b><span class="tv-vrow-guess">${esc(r.guess[kk])}</span>
          <span class="tv-vrow-stamps"><i class="tv-vstamp ${ok ? 'ok' : 'no'}">${ok ? '✓ נכון' : '✗ לא נכון'}</i><i class="tv-vstamp tv-vproof ${pk ? 'ok' : 'no'}">${pk ? 'מוכח' : 'לא מוכח'}</i></span></div>`;
      }).join('');
      const ok = r.correct[k];
      const pk = po[k];
      add('verdict', `<div class="tv-kicker">ההאשמה שלכם · ${i + 1}/3</div><div class="tv-vrows">${rows}</div>`, `${label}: ${r.guess[k]}. ${ok ? 'נכון' : 'לא נכון'}. ${pk ? 'וההוכחה מחזיקה.' : ok ? 'אבל ההוכחה לא מחזיקה.' : ''}`);
    });
    // 4. הדירוג: כוכבים אחד עם הנוסח של הסיום
    const endParts = chunks(r.ending.text, 65);
    (endParts.length ? endParts : ['']).forEach((part, i) =>
      add(
        'ending',
        i === 0
          ? `<div class="tv-kicker">הסיום</div>${starHTML}<h1>${esc(r.ending.title)}</h1><p>${esc(part)}</p><div class="tv-scoreline">תשובות נכונות: ${r.score}/3 · מוכחות: ${r.proofScore ?? 0}/3</div>`
          : `<div class="tv-kicker">הסיום · המשך</div><p>${esc(part)}</p>`,
        `${i ? '' : `${r.ending.title}. `}${part}`,
      ),
    );
    // 5. מה באמת קרה
    const rv = chunks(r.reveal, 60);
    (rv.length ? rv : ['']).forEach((part, i) =>
      add(
        'truth',
        i === 0
          ? `<div class="tv-kicker">מה באמת קרה</div><h1>${esc(r.truth.culprit)}</h1><h2>${esc(r.truth.motive)} · ${esc(r.truth.method)}</h2><p>${esc(part)}</p>`
          : `<div class="tv-kicker">מה באמת קרה · המשך</div><p>${esc(part)}</p>`,
        `${i ? '' : `מה באמת קרה. ${r.truth.culprit}. ${r.truth.motive}. ${r.truth.method}. `}${part}`,
      ),
    );
    // 6. הראיות המכריעות
    const tp = r.truth.proof;
    if (tp && ['culprit', 'motive', 'method'].some((k) => (tp[k] || []).length)) {
      const row = (k, label) => ((tp[k] || []).length ? `<div class="tv-proofrow" data-k="${k}"><b>${label}</b><ul>${tp[k].map((t) => `<li>📌 ${esc(t)}</li>`).join('')}</ul></div>` : '');
      add('proof', `<div class="tv-kicker">הראיות המכריעות</div><div class="tv-proofs">${row('culprit', 'מי')}${row('motive', 'מניע')}${row('method', 'איך')}</div>`, `הראיות המכריעות. ${Object.values(tp).flat().join('. ')}`);
    }
    // 7. סודות: 2-3 בעמוד
    const groups = [];
    let g = [];
    let w = 0;
    for (const x of r.secrets || []) {
      const n = words(x.text) + words(x.name);
      if (g.length && (g.length >= 3 || w + n > 70)) {
        groups.push(g);
        g = [];
        w = 0;
      }
      g.push(x);
      w += n;
    }
    if (g.length) groups.push(g);
    groups.forEach((grp, i) =>
      add(
        'secrets',
        `<div class="tv-kicker">וכל שאר הסודות${groups.length > 1 ? ` · ${i + 1}/${groups.length}` : ''}</div>${grp.map((x) => `<p class="tv-secret"><b>${esc(x.emoji || '')} ${esc(x.name)}:</b> ${esc(x.text)}</p>`).join('')}`,
        grp.map((x) => `${x.name}. ${x.text}`).join(' '),
      ),
    );
    // 8. מה פספסתם: מונים בלבד
    const m = r.missed || { items: 0, versions: 0 };
    const none = !m.items && !m.versions;
    add(
      'missed',
      `<div class="tv-kicker">מה פספסתם</div><h1>${none ? 'לא פספסתם כלום' : 'נשאר עוד מה לגלות'}</h1>
        <div class="tv-missed"><div data-k="items"><b>${m.items}</b><small>${m.items === 1 ? 'פריט שלא נפתח' : 'פריטים שלא נפתחו'}</small></div><div data-k="versions"><b>${m.versions}</b><small>${m.versions === 1 ? 'גרסה שלא נחשפה' : 'גרסאות שלא נחשפו'}</small></div></div>
        <p class="tv-missed-note">${none ? 'עברתם על כל החומר ושברתם כל גרסה.' : 'רק המספרים, בלי לומר מה.'}</p>`,
      none ? 'לא פספסתם כלום.' : `מה פספסתם. ${plural(m.items, 'פריט אחד שלא נפתח', 'פריטים שלא נפתחו')}, ו${plural(m.versions, 'גרסה אחת שלא נחשפה', 'גרסאות שלא נחשפו')}.`,
    );
    // 9. הכרזה: כרטיס אחד לצילום
    const st = r.stats || {};
    const ph = st.phones || {};
    const v = ph.victim || {};
    const p = ph.police || {};
    const date = new Date(st.endedAt || Date.now()).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
    const credit = (role, parts) => `<div class="tv-credit" data-role="${role}"><b>${PHONE[role]}</b><span>${parts.filter(Boolean).join(' · ')}</span></div>`;
    const top = (v.pins || 0) === (p.pins || 0) ? '🤝 שני הטלפונים סימנו אותו מספר ראיות' : `🏅 הכי הרבה ראיות על הלוח: ${PHONE[(v.pins || 0) > (p.pins || 0) ? 'victim' : 'police']}`;
    add(
      'poster',
      `<i class="tv-stamp tv-poster-stamp">התיק נסגר</i><div class="tv-kicker">ליל חקירה · ${esc(date)}</div><h1>${esc(view.title)}</h1>${starHTML}<div class="tv-poster-end">${esc(r.ending.title)}</div>
        <div class="tv-poster-grid"><div data-k="time"><b>${esc(fmtClock(st.clock || 0))}</b><small>⏱ זמן חקירה</small></div><div data-k="breaks"><b>💥 ×${st.breaks || 0}</b><small>גרסאות נשברו</small></div><div data-k="q"><b>${st.questions || 0}</b><small>❓ שאלות</small></div><div data-k="hints"><b>${st.hints || 0}</b><small>💡 רמזים</small></div></div>
        <div class="tv-credits">${credit('victim', [pinsLine(v.pins), v.unlocks ? plural(v.unlocks, 'נעילה אחת נפתחה', 'נעילות נפתחו') : ''])}${credit('police', [p.breaks ? `💥 ${plural(p.breaks, 'גרסה אחת נשברה', 'גרסאות נשברו')}` : '', pinsLine(p.pins), p.unlocks ? plural(p.unlocks, 'נעילה אחת נפתחה', 'נעילות נפתחו') : ''])}<div class="tv-credit-top">${top}</div></div>`,
      'התיק נסגר. תודה ששיחקתם.',
    );
    return pages;
  }
  function buildEnd() {
    stage.innerHTML = `<div class="tv-end"><div class="tv-end-slot"></div><div class="tv-end-nav"><div class="tv-dots"></div><div class="tv-end-help">לעמוד הבא: ״הבא בטלוויזיה״ באחד הטלפונים</div></div></div>`;
    endSig = '';
    endShown = -1;
  }
  const endTarget = () => Math.max(0, Math.min(endList.length - 1, view.endPage || 0));
  function fillEnd() {
    const sig = JSON.stringify([view.result, view.title]);
    if (sig !== endSig) {
      endSig = sig;
      endList = buildEndPages(view.result);
      endShown = -1;
      if (view.endPages !== endList.length) send({ a: 'tvstatus', pages: endList.length });
      if (beatDue) return showBeat();
    }
    if (inBeat) {
      if ((view.endPage || 0) > 0) endBeat(); // טלפון לחץ ״הבא״ באמצע רגע המתח
      return;
    }
    if (endTarget() !== endShown) showEnd(endTarget());
  }
  /** רגע מתח קצר לפני העמוד הראשון. ההקראה מתחילה רק כשהוא נגמר */
  function showBeat() {
    beatDue = false;
    inBeat = true;
    $('.tv-end-slot').innerHTML = `<div class="tv-end-page tv-end-beat" data-kind="beat" data-ms="${BEAT_MS}"><div class="tv-beat-icon"><div class="tv-envelope"><i class="tv-seal">⚖️</i></div></div><div class="tv-kicker">התיק נסגר</div><h1>פותחים את המעטפה…</h1></div>`;
    $('.tv-dots').innerHTML = '';
    sound.fx('beat');
    clearTimeout(beatTimer);
    beatTimer = setTimeout(endBeat, BEAT_MS);
  }
  function endBeat() {
    clearTimeout(beatTimer);
    if (!inBeat) return;
    inBeat = false;
    if (phase !== 'ended' || !view?.result || !endList.length) return;
    showEnd(endTarget());
  }
  function showEnd(p, quiet = false) {
    const n = endList.length;
    if (!n) return;
    const was = endShown;
    endShown = Math.max(0, Math.min(n - 1, p));
    const pg = endList[endShown];
    const slotEl = $('.tv-end-slot');
    // עמודי ההאשמה הם אותו דף שמתמלא: בלי אנימציית כניסה בין שורה לשורה
    const same = was >= 0 && endList[was]?.kind === 'verdict' && pg.kind === 'verdict';
    slotEl.innerHTML = `<div class="tv-end-page tv-sheet ${same ? 'tv-same' : ''} ${pg.kind === 'poster' ? 'tv-poster' : ''}" data-page="${endShown}" data-pages="${n}" data-kind="${pg.kind}" data-ms="${pg.ms}" style="--r:${pg.kind === 'verdict' ? -0.5 : ((endShown % 3) - 1) * 0.5}deg"><i class="tv-clip"></i>${pg.html}</div>`;
    shrinkToFit(slotEl, slotEl.firstElementChild, 1.5);
    $('.tv-dots').innerHTML = endList.map((_, i) => `<i class="${i === endShown ? 'on' : i < endShown ? 'past' : ''}"></i>`).join('');
    const help = $('.tv-end-help');
    if (help) help.textContent = endShown >= n - 1 ? 'תודה ששיחקתם. משחק חדש מתחילים ממסך הניהול' : 'לעמוד הבא: ״הבא בטלוויזיה״ באחד הטלפונים';
    // גיבוי איטי לדפדוף, אם אף אחד לא לוחץ
    endNext = Date.now() + Math.max(45000, pg.ms * 2.5);
    if (!quiet) {
      if (was >= 0) sound.fx('page');
      sound.say(pg.say);
    }
  }

  /** מקטין גופן (em) עד שהתוכן נכנס בקופסה, ולא מתחת לרצפת הקריאוּת */
  function shrinkToFit(box, el, floorRem) {
    if (!box || !el) return;
    el.style.fontSize = '';
    // אנימציית הכניסה מזיזה ומטה את הדף: מודדים בלי האנימציה, והיא מתחילה מחדש מיד אחרי המדידה
    el.style.animation = 'none';
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    let fs = parseFloat(getComputedStyle(el).fontSize);
    const min = floorRem * rem;
    let guard = 0;
    while ((box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1) && fs > min && guard++ < 30) {
      fs = Math.max(min, fs * 0.95);
      el.style.fontSize = `${fs}px`;
    }
    el.style.animation = '';
  }

  // ---------- רינדור ----------
  function render() {
    if (!view) return;
    // ההפסקה בין המערכות היא שכבה מעל הלוח, לא מסך אחר
    const want = view.phase === 'interlude' ? 'play' : view.phase;
    if (want !== phase) {
      phase = want;
      root.querySelector('.tv').dataset.phase = phase;
      if (phase === 'lobby') buildLobby();
      else if (phase === 'ended') buildEnd();
      else buildBoard();
    }
    if (phase === 'lobby') fillLobby();
    else if (phase === 'ended') fillEnd();
    else fillBoard();
    fillAccuse();
    fillPaused();
    fillDraft();
    tickClock();
  }
  function tickClock() {
    const el = stage.querySelector('#clock');
    if (el) el.textContent = fmtClock(clock.now());
  }

  // ---------- שעון אחד לכל הסבבים ----------
  let flickerNext = Date.now() + FLICKER_MS;
  setInterval(() => {
    tickClock();
    if (chipKind === 'off' && !chip.classList.contains('tv-chip-mini')) syncChip();
    if (!view) return;
    const now = Date.now();
    // תיבת ההשהיה / ההפסקה: צעד קטן כל חצי דקה
    const pb = slot('paused').querySelector('.tv-paused-box');
    if (pb && now >= driftNext) {
      drift(pb);
      driftNext = now + DRIFT_MS;
    }
    if (recapUntil && now >= recapUntil) {
      recapUntil = 0;
      fillPaused();
    }
    // המנורה מהבהבת לרגע, פעם בכמה זמן (במקום אנימציה אינסופית)
    if (now >= flickerNext) {
      flickerNext = now + FLICKER_MS * (0.7 + Math.random() * 0.6);
      if (phase === 'play' && !pb && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        stage.classList.remove('tv-flicker');
        void stage.offsetWidth;
        stage.classList.add('tv-flicker');
      }
    }
    if (phase === 'ended') {
      // גיבוי איטי: אם אף טלפון לא דפדף, הטלוויזיה מבקשת את העמוד הבא בעצמה (ועוצרת בכרזה)
      if (!inBeat && endList.length && endShown < endList.length - 1 && now >= endNext) {
        endNext = now + 15000;
        send({ a: 'endpage', auto: true, from: view.endPage || 0 });
      }
      return;
    }
    if (opening) return;
    if (phase !== 'play' || view.paused || view.proposal || view.phase !== 'play') return;
    if (ixNew && ixNew.until <= now) ixNew = null;
    if (mode === 'suspect') fillSpot(); // שתיקה שנגמרה או הדגשה שפגה (לא נוגע ב-DOM כשאין שינוי)
    fillSuspects(); // סרט ה"שותק" על התצלום יורד כשהשתיקה נגמרת
    // פוקוס: חזרה מתיק חשוד, וסבב על הפריטים האחרונים
    if (now >= holdUntil && now >= nextRotate) {
      const recent = view.pinned.slice(-ROTATE_LAST);
      if (mode === 'suspect' && recent.length) {
        mode = 'evidence';
        dossier = null;
        nextRotate = now + ROTATE_MS;
        fillSuspects();
        fillSpot();
        fillCork(true);
      } else if (mode === 'evidence' && recent.length > 1) {
        const i = recent.findIndex((p) => p.id === spot);
        spot = recent[(i + 1) % recent.length].id;
        nextRotate = now + ROTATE_MS;
        fillSpot();
        fillCork(true);
        corkNext = now + CORK_PAGE_MS;
      }
    }
    // ציר הזמן: דפדוף, וכיבוי הדגשות שפג תוקפן
    const expired = Object.keys(tlNew).filter((id) => tlNew[id] <= now);
    if (expired.length) {
      expired.forEach((id) => delete tlNew[id]);
      showTimeline(tlPage);
    } else if (tlPages.length > 1 && now >= tlNext) showTimeline((tlPage + 1) % tlPages.length);
    // לוח הראיות: דפדוף
    if (corkPages > 1 && now >= corkNext) {
      corkPage = (corkPage + 1) % corkPages;
      corkNext = now + CORK_PAGE_MS;
      fillCork(false);
    }
  }, 1000);

  // חישוב מחדש של עמודים כשהמסך או הגופן משתנים
  let resizeTimer = 0;
  const relayout = () => {
    if (!view || phase !== 'play') return;
    layoutTimeline();
    const g = $('[data-r=cork]');
    if (g) g.__h = null;
    fillCork(true);
    const s = $('[data-r=spot]');
    if (s) s.__k = '';
    fillSpot();
  };
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => refit(), 150);
  });
  const refit = () => {
    if (!view) return;
    if (phase === 'ended') inBeat || showEnd(endShown, true);
    else if (phase === 'lobby') shrinkToFit($('.tv-lobby-text'), $('[data-r=intro]'), 1.5);
    else relayout();
    const acc = slot('accuse').querySelector('.tv-accuse-card');
    if (acc) shrinkToFit(acc, acc, 1.5);
  };
  document.fonts?.ready?.then(refit).catch(() => {});
  // הגופנים המקומיים נטענים רק כשמשתמשים בהם: מודדים שוב כשכל אחד מגיע
  let fontTimer = 0;
  document.fonts?.addEventListener?.('loadingdone', () => {
    clearTimeout(fontTimer);
    fontTimer = setTimeout(refit, 80);
  });
  // גיליון הסגנון נטען במקביל למודול: מודדים שוב כשהוא מגיע
  const css = document.querySelector('link[rel=stylesheet][href*="tv/style.css"]');
  if (css && !css.sheet) css.addEventListener('load', refit);

  // מקלדת (מחשב ב-HDMI): מקש מקדם את הסיום כמו ״הבא בטלוויזיה״, ומדלג על פתיחת התיק
  window.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', ' ', 'Enter', 'Escape'].includes(e.key)) return;
    if (opening) return void endOpening();
    if (phase !== 'ended' || !endList.length) return;
    if (inBeat) return void endBeat();
    if (e.key !== 'Escape' && endShown < endList.length - 1) send({ a: 'endpage', auto: true, from: view.endPage || 0 });
  });

  return {
    update(v) {
      const prev = view && v.gameId === gameId ? view : null;
      if (v.gameId !== gameId) {
        // משחק חדש: מאפסים את כל המצב המקומי
        gameId = v.gameId;
        spot = null;
        mode = 'evidence';
        dossier = null;
        holdUntil = nextRotate = 0;
        lastFocusSeq = v.focusSeq;
        lastFeed = v.feed.length ? last(v.feed).id : 0;
        tlKnown = null;
        tlNew = {};
        tlSig = '';
        banner = null;
        slot('banner').innerHTML = '';
        ixNew = note = null;
        beatDue = inBeat = false;
        clearTimeout(beatTimer);
        endOpening(true);
        recapUntil = 0;
        lastCmd = v.tvCmd?.seq || 0;
        phase = null;
        // טעינה באמצע משחק: מציגים את מה שהיה בפוקוס
        if (v.focusSuspect) {
          mode = 'suspect';
          dossier = v.focusSuspect;
        } else spot = v.focus;
      }
      view = v;
      clock.base = v.clock;
      clock.at = performance.now();
      clock.run = v.phase === 'play' && !v.paused;
      const now = Date.now();

      // בקשת פוקוס חדשה: פריט חדש, "הצג בטלוויזיה", פתיחת חדר חקירה או שבירת גרסה
      if (v.focusSeq !== lastFocusSeq) {
        lastFocusSeq = v.focusSeq;
        if (v.focusSuspect) {
          mode = 'suspect';
          dossier = v.focusSuspect;
          holdUntil = now + DOSSIER_HOLD_MS;
        } else if (v.focus) {
          mode = 'evidence';
          dossier = null;
          spot = v.focus;
          const fresh = prev && !prev.pinned.some((p) => p.id === v.focus);
          holdUntil = now + (fresh ? HOLD_PIN_MS : HOLD_SHOW_MS);
        }
        nextRotate = holdUntil;
        corkNext = now + CORK_PAGE_MS;
      }
      // חקירה: שאלה או הטחה חדשה מחזירה את כרטיס החשוד לפוקוס, כדי שגם מי שלא מחזיק את תיק המשטרה יעקוב
      let ixEvent = null;
      if (prev && prev.interro && v.interro && v.phase === 'play') {
        for (const s of v.suspects) {
          const a = prev.interro[s.id];
          const b = v.interro[s.id];
          if (!a || !b || b.n <= a.n) continue;
          const c = b.c && b.c.at >= a.n ? b.c : null;
          const q = b.q && b.q.at >= a.n ? b.q : null;
          if (c || q) ixEvent = { s, c, q: c ? null : q, silent: b.silentUntil > (a.silentUntil || 0) };
        }
      }
      if (ixEvent) {
        const { s, c, q } = ixEvent;
        mode = 'suspect';
        dossier = s.id;
        holdUntil = nextRotate = now + DOSSIER_HOLD_MS;
        ixNew = { sid: s.id, kind: c ? 'c' : 'q', until: now + IX_NEW_MS };
        if (q) {
          note = { kind: 'ask', text: `❓ שאלה בחקירה של ${s.name}: «${q.text}»` };
          sound.fx('ask');
        } else if (c.r !== 'break') {
          const cost = (c.r !== 'miss' ? 'לא ירדה שאלה' : ixEvent.silent ? 'נגמרו השאלות, אז אין תשובה כרגע' : 'ירדה שאלה') + (RESULT_WHY[c.r] ? `. ${RESULT_WHY[c.r]}` : '');
          note = { kind: c.r, text: `${RESULT[c.r]} · ${cost} · הטחה בחקירה של ${s.name}` };
          setTimeout(() => showPulse(c.r, cost), 0); // אחרי הרינדור, כשהלוח כבר בנוי
          sound.fx(c.r === 'miss' ? 'miss' : 'ask');
        }
      }
      if (mode === 'suspect' && !v.suspects.some((s) => s.id === dossier)) mode = 'evidence';
      if (!v.pinned.some((p) => p.id === spot)) spot = v.pinned.length ? last(v.pinned).id : null;

      // אירועים חדשים: צליל, ובאנר לרגעים הגדולים
      const fresh = v.feed.filter((f) => f.id > lastFeed);
      if (fresh.length) {
        lastFeed = last(fresh).id;
        if (!ixEvent || ixEvent.c?.r === 'break') note = null;
        if (prev) {
          const big = [...fresh].reverse().find((f) => f.kind === 'break') || [...fresh].reverse().find((f) => f.kind === 'act' || f.kind === 'event');
          const f = big || last(fresh);
          const newAct = big && big.kind === 'act' && v.act !== prev.act;
          // פתיחת התיק (המשחק התחיל עכשיו): קודם הכותרת, הפתיח והחשודים, ורק אחר כך כרטיס המערכה
          if (newAct && prev.phase === 'lobby' && v.act === 1) startOpening(big);
          else {
            sound.fx(f.kind);
            if (big && v.phase === 'play' && !v.proposal) {
              showBanner(big, newAct ? v.actIntro : '');
              if (newAct) sayActIntro(v);
            }
          }
        }
      }
      // הצעת האשמה תופסת את מרכז המסך: מפנים באנר ופעימה שעוד מוצגים
      if (v.phase !== 'play' || v.proposal) {
        banner = null;
        clearTimeout(bannerTimer);
        slot('banner').innerHTML = '';
        clearTimeout(pulseTimer);
        const pu = stage.querySelector('[data-r=pulse]');
        if (pu) pu.innerHTML = '';
      }
      if (v.phase !== 'play') note = null;
      // הסיום הגיע עכשיו: רגע מתח, ורק אחריו העמוד הראשון וההקראה (endBeat)
      if (prev && prev.phase !== 'ended' && v.phase === 'ended' && v.result) beatDue = true;
      if (v.phase !== 'ended' && inBeat) {
        inBeat = false;
        clearTimeout(beatTimer);
      }
      if (v.paused && !(prev && prev.paused)) (sound.hush(), (pausedAt = now));
      // חוזרים מהשהיה: ״בפרק הקודם…״ קצר, כדי להיזכר איפה עצרנו
      // ורק אחרי הפסקה אמיתית (לא אחרי השהיה של רגע)
      const resumed = prev && prev.paused && !v.paused && v.phase === 'play' && !v.proposal && now - pausedAt >= RECAP_AFTER_MS;
      // בקשה חד־פעמית מטלפון או מעמוד הניהול
      const cmd = v.tvCmd && v.tvCmd.seq !== lastCmd ? v.tvCmd.k : null;
      if (v.tvCmd) lastCmd = v.tvCmd.seq;
      if (cmd === 'recap') recapUntil = now + RECAP_MS;

      render();
      if (resumed) showBanner({ id: -1, kind: 'recap', text: 'בפרק הקודם…' }, previously(v));
      if (cmd === 'intro' && v.act > 0 && v.phase === 'play') {
        const a = v.acts[v.act - 1];
        showBanner({ id: -3, kind: 'act', text: `${a.title}${a.subtitle ? ' · ' + a.subtitle : ''}` }, v.actIntro);
        sayActIntro(v, 300);
      }
      if (cmd === 'soundtest') soundTest(true);
      if (prev && v.tv && (v.tv.sound !== sound.on || (sound.voiceOk !== null && v.tv.voice !== sound.voiceOk))) syncChip(); // אחרי ביטול או משחק חדש
    },
  };
}
