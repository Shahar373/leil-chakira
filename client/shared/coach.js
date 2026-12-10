// הדרכה קצרה בתחילת המשחק: שכבה מעומעמת עם חלון סביב רכיב אמיתי, ובועה קצרה לידו.
// כללית לכל תיק: כל טלפון מעביר רשימת צעדים משלו. שלב שמבקש פעולה מתקדם כשהפעולה נעשתה, ותמיד יש גם "הבא".
// השכבה יושבת מחוץ ל-#root (הרינדור לא מוחק אותה), ולא נוגעת במצב המשחק: השרת ממשיך, וההתראות נאספות כרגיל.
import { store } from './util.js';

const PAD = 6; // מרווח בין הרכיב לשולי החלון
const GAP = 12; // מרווח בין החלון לבועה

/**
 * steps: [{ title, text, target?, prepare?, skip?, start?, done?, leave?, ok? }]
 *   target(): אלמנט (או מערך אלמנטים) להאיר. בלי target: כרטיס באמצע המסך.
 *   text / title: מחרוזת או פונקציה (כשהטקסט תלוי במסך הנוכחי).
 *   prepare(): מביא את המסך הנכון לפני הצעד. skip(): מדלגים על הצעד אם אין בו טעם.
 *   start(view) → מצב בסיס; done(view, base) → true כשהשחקנים עשו את הפעולה.
 *   leave(): ניקוי ביציאה מהצעד (למשל סגירת מגירה). ok: תווית הכפתור (ברירת מחדל: ״הבא״, ובאחרון ״סיום״).
 *   after: כמה זמן (ms) להשאיר את המסך נקי אחרי הפעולה, כדי לקרוא את התוצאה לפני הצעד הבא.
 *   prefer: 'above' כשהבועה צריכה לשבת מעל הרכיב (מתחתיו מופיעה התוצאה).
 */
/** הכרטיס האחרון, זהה בשני הטלפונים: כך שניהם מסיימים באותה נקודה ומתחילים לדבר */
export const TALK_STEP = {
  title: '🗣️ מדברים ביניכם',
  text: 'אף טלפון לא רואה הכול. קוד של נעילה מסתתר תמיד בטלפון השני, אז מספרים זה לזה מה מצאתם. מה שמסמנים מופיע בטלוויזיה.',
};

export function makeCoach({ role, root, steps }) {
  let view = null;
  let active = false;
  let i = 0;
  let base = null;
  let entering = false;
  let advancing = 0;
  let resting = false; // אחרי פעולה עם תוצאה: השכבה נעלמת לרגע כדי שיראו את התוצאה
  let layer = null;
  let raf = 0; // מיקום מחדש אחד לכל פריים לכל היותר, רק כשמשהו השתנה (בלי לולאה רציפה)
  let ro = null; // ResizeObserver על הרכיב המואר ועל הבועה
  let watched = [];
  let lastSig = '';
  let scrolled = null;
  const forced = new URLSearchParams(location.search).get('tutorial') === '1';
  const doneKey = () => `lc:coach:${role}:${view.gameId}`;
  const stepKey = () => `lc:coach-step:${role}:${view.gameId}`;
  // בדיקות אוטומטיות: בלי הדרכה, אלא אם ביקשו אותה בכתובת
  const allowed = () => forced || !navigator.webdriver;
  const blocked = () => !view || view.phase !== 'play' || !!root.querySelector('.overlay');
  const val = (x) => (typeof x === 'function' ? x(view) : x);

  function build() {
    layer = document.createElement('div');
    layer.className = 'cm';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', 'הדרכה');
    layer.innerHTML = `<div class="cm-block" data-s="t"></div><div class="cm-block" data-s="b"></div><div class="cm-block" data-s="l"></div><div class="cm-block" data-s="r"></div>
      <div class="cm-ring" aria-hidden="true"></div>
      <div class="cm-bubble" dir="rtl"><b class="cm-title" dir="auto"></b><p class="cm-text" dir="auto" aria-live="polite"></p>
        <div class="cm-foot"><span class="cm-dots" aria-hidden="true"></span><span class="cm-count"></span><button class="linkbtn cm-skip" data-cm="skip">לדלג על ההדרכה</button><button class="btn primary small cm-next" data-cm="next"></button></div></div>`;
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cm]');
      if (b?.dataset.cm === 'next') return go(i + 1);
      if (b?.dataset.cm === 'skip') return finish();
      // הקשה מחוץ לחלון: הבועה מזכירה את עצמה
      if (e.target.closest('.cm-block')) {
        const bub = layer.querySelector('.cm-bubble');
        bub.classList.remove('cm-nudge');
        void bub.offsetWidth;
        bub.classList.add('cm-nudge');
      }
    });
    document.body.appendChild(layer);
  }

  function begin(n) {
    active = true;
    if (!layer) build();
    layer.hidden = false;
    listen(true);
    go(n);
  }

  function go(n) {
    if (!active) return;
    clearTimeout(advancing);
    advancing = 0;
    resting = false;
    if (layer) layer.hidden = blocked();
    steps[i]?.leave?.();
    if (n >= steps.length) return finish();
    i = n;
    store.set('localStorage', stepKey(), i);
    entering = true;
    const s = steps[i];
    try {
      s.prepare?.();
    } finally {
      entering = false;
    }
    if (s.skip?.(view)) return go(i + 1);
    base = s.start ? s.start(view) : null;
    scrolled = null;
    lastSig = '';
    paint();
  }

  function finish() {
    if (!view) return;
    steps[i]?.leave?.();
    clearTimeout(advancing);
    advancing = 0;
    active = false;
    store.set('localStorage', doneKey(), 'done');
    listen(false);
    layer?.remove();
    layer = null;
  }

  /** תוכן הבועה של הצעד הנוכחי */
  function paint() {
    if (!layer) return;
    const s = steps[i];
    const last = i === steps.length - 1;
    layer.dataset.step = i;
    layer.querySelector('.cm-title').textContent = val(s.title) || '';
    layer.querySelector('.cm-text').textContent = val(s.text) || '';
    layer.querySelector('.cm-dots').innerHTML = steps.map((_, j) => `<i class="${j === i ? 'on' : j < i ? 'past' : ''}"></i>`).join('');
    layer.querySelector('.cm-count').textContent = `${i + 1}/${steps.length}`;
    const next = layer.querySelector('.cm-next');
    // אותן תוויות בשני הטלפונים: ״הבא״ בכל צעד, ״סיום״ באחרון
    next.textContent = s.ok || (last ? 'סיום' : 'הבא');
    next.classList.toggle('ghost', !!s.done);
    next.classList.toggle('primary', !s.done);
    layer.querySelector('.cm-skip').hidden = last;
    const bub = layer.querySelector('.cm-bubble');
    bub.classList.remove('cm-in');
    void bub.offsetWidth;
    bub.classList.add('cm-in');
    place();
  }

  /** האלמנט שמאירים, ואם צריך גוללים אליו פעם אחת */
  function targetRect() {
    const s = steps[i];
    if (!s.target) return null;
    let els = s.target(view);
    els = (Array.isArray(els) ? els : [els]).filter((e) => e && e.isConnected && e.getClientRects().length);
    if (!els.length) return null;
    const first = els[0];
    if (scrolled !== first) {
      scrolled = first;
      const r = first.getBoundingClientRect();
      if (r.top < 60 || r.bottom > window.innerHeight - 70) first.scrollIntoView({ block: 'center' });
    }
    const rs = els.map((e) => e.getBoundingClientRect());
    const r = { left: Math.min(...rs.map((x) => x.left)), top: Math.min(...rs.map((x) => x.top)), right: Math.max(...rs.map((x) => x.right)), bottom: Math.max(...rs.map((x) => x.bottom)) };
    const W = window.innerWidth;
    const H = window.innerHeight;
    return { left: Math.max(2, r.left - PAD), top: Math.max(2, r.top - PAD), right: Math.min(W - 2, r.right + PAD), bottom: Math.min(H - 2, r.bottom + PAD) };
  }

  /** מיקום החלון, החוסמים מסביבו והבועה */
  function place() {
    if (!layer || layer.hidden) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const r = targetRect();
    const bub = layer.querySelector('.cm-bubble');
    const sig = `${W}x${H}:${i}:${r ? [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') : '-'}:${bub.offsetHeight}`;
    if (sig === lastSig) return;
    lastSig = sig;
    const ring = layer.querySelector('.cm-ring');
    const set = (el, x, y, w, h) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });
    const [t, b, l, rr] = ['t', 'b', 'l', 'r'].map((k) => layer.querySelector(`[data-s="${k}"]`));
    layer.classList.toggle('cm-full', !r);
    if (r) {
      set(t, 0, 0, W, r.top);
      set(b, 0, r.bottom, W, H - r.bottom);
      set(l, 0, r.top, r.left, r.bottom - r.top);
      set(rr, r.right, r.top, W - r.right, r.bottom - r.top);
      set(ring, r.left, r.top, r.right - r.left, r.bottom - r.top);
      ring.hidden = false;
    } else {
      set(t, 0, 0, W, H);
      for (const el of [b, l, rr]) set(el, 0, 0, 0, 0);
      ring.hidden = true;
    }
    const bw = Math.min(W - 24, 400);
    const bh = bub.offsetHeight;
    let y;
    if (!r) y = (H - bh) / 2;
    else {
      const below = H - r.bottom - GAP;
      const above = r.top - GAP;
      const fitsB = below >= bh + 8;
      const fitsA = above >= bh + 8;
      const upper = (r.top + r.bottom) / 2 < H / 2;
      const s = steps[i];
      if (s.prefer === 'above' && fitsA) y = r.top - GAP - bh;
      else if (fitsB && (upper || !fitsA)) y = r.bottom + GAP;
      else if (fitsA) y = r.top - GAP - bh;
      // אין מקום לא מעל ולא מתחת (רכיב גדול): הבועה יושבת בקצה שבו יש יותר מקום, מעל החלק הפחות חשוב
      else y = below >= above ? H - bh - 10 : 10;
    }
    y = Math.max(8, Math.min(H - bh - 8, y));
    Object.assign(bub.style, { width: `${bw}px`, left: `${(W - bw) / 2}px`, top: `${y}px` });
  }

  /** מיקום מחדש בפריים הבא (מאוחד): אחרי רינדור, שינוי גודל, גלילה או סוף אנימציה */
  function soon() {
    if (raf || !active) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (active) place();
      observe();
    });
  }
  /** עוקבים אחרי הגודל של הרכיב המואר ושל הבועה (תוכן שנפתח, מקלדת וכו׳) */
  function observe() {
    if (!ro || !layer) return;
    const s = steps[i];
    let els = s?.target ? s.target(view) : [];
    els = (Array.isArray(els) ? els : [els]).filter((e) => e && e.isConnected);
    els.push(layer.querySelector('.cm-bubble'));
    if (els.length === watched.length && els.every((e, k) => e === watched[k])) return;
    ro.disconnect();
    watched = els;
    for (const e of els) ro.observe(e);
  }
  function listen(on) {
    const f = on ? 'addEventListener' : 'removeEventListener';
    window[f]('resize', soon);
    document[f]('scroll', soon, true);
    document[f]('transitionend', soon, true);
    document[f]('animationend', soon, true);
    if (on && !ro && 'ResizeObserver' in window) ro = new ResizeObserver(soon);
    if (!on) {
      cancelAnimationFrame(raf);
      raf = 0;
      ro?.disconnect();
      ro = null;
      watched = [];
    }
  }

  const api = {
    get active() {
      return active;
    },
    /** נקרא בסוף כל רינדור של הטלפון */
    sync(v) {
      view = v;
      if (entering) return;
      if (!active) {
        if (v.phase === 'play' && v.act === 1 && allowed() && store.get('localStorage', doneKey(), null) !== 'done' && !blocked()) {
          const saved = Number(store.get('localStorage', stepKey(), 0)) || 0;
          queueMicrotask(() => !active && !blocked() && begin(Math.min(saved, steps.length - 1)));
        }
        return;
      }
      if (v.phase !== 'play' && v.phase !== 'interlude') {
        // סוף המשחק או משחק חדש: ההדרכה נעלמת (ההתקדמות נשמרת לפי המשחק)
        active = false;
        listen(false);
        layer?.remove();
        layer = null;
        return;
      }
      // שכבת-על של המשחק (השהיה, פתיח מערכה): ההדרכה מחכה מתחתיה
      layer.hidden = blocked() || resting;
      if (layer.hidden) return;
      soon(); // הרינדור יכול להזיז את הרכיב המואר
      const s = steps[i];
      // הטקסט יכול להשתנות לפי המסך (למשל כשהמגירה נפתחת)
      const title = val(s.title) || '';
      const text = val(s.text) || '';
      if (layer.querySelector('.cm-text').textContent !== text || layer.querySelector('.cm-title').textContent !== title) {
        layer.querySelector('.cm-title').textContent = title;
        layer.querySelector('.cm-text').textContent = text;
        lastSig = '';
      }
      if (s.done && !advancing && s.done(v, base)) {
        const at = i;
        // רגע קצר כדי לראות שהפעולה הצליחה. after: פעולה עם תוצאה שצריך לקרוא (תשובה, הטחה), והשכבה זזה הצידה בינתיים
        if (s.after) (resting = true), (layer.hidden = true);
        advancing = setTimeout(() => ((advancing = 0), active && i === at && go(i + 1)), s.after || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 150 : 450));
      }
    },
    /** "להפעיל שוב את ההדרכה" מהמטה */
    replay() {
      if (!view || view.phase !== 'play') return;
      store.set('localStorage', doneKey(), null);
      if (active) return go(0);
      begin(0);
    },
  };
  // רינדור שנדחה (בזמן גלילה או לחיצה) מוחל מאוחר יותר בלי לעבור דרך render של הטלפון: מסנכרנים גם אז
  root?.addEventListener('lc:render', () => view && api.sync(view));
  return api;
}
