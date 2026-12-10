// מנוע המשחק: מצב, פעולות ותנאי פתיחה. גנרי לחלוטין, מונע-נתונים.
import crypto from 'node:crypto';
import { met, normCode, contentVisible, unlocked } from './caseLoader.js';

export const PHONES = ['victim', 'police'];
const other = (role) => (role === 'victim' ? 'police' : 'victim');
/** שגיאת "החשוד בשתיקה": בשם ובמגדר כשיש, ובנוסח ניטרלי כשאין */
const silent = (c, sid) => {
  const s = c.suspects.find((x) => x.id === sid);
  if (s?.gender === 'm') return `${s.name} מסרב לדבר כרגע`;
  if (s?.gender === 'f') return `${s.name} מסרבת לדבר כרגע`;
  return 'אין תשובה כרגע. נסו שוב בעוד רגע';
};
const PHONE_NAME = { victim: 'הטלפון של הקורבן', police: 'תיק המשטרה' };
/** לאיזה טלפון נוגעת רמת רמז: phone של הרמה, ואחריו phone של הנושא (רשות) */
export const hintPhone = (h, level) => {
  const l = h?.levels?.[level];
  const p = (l && typeof l === 'object' && l.phone) || h?.phone;
  return PHONES.includes(p) ? p : null;
};
export const LOCK_TRIES = 3;
const LOCK_WAIT_MS = 60000;

/** רמת רמז: מחרוזת, או { text, requires?, refs? } (refs = מזהי פריטים או ראיות שהרמז מזכיר) */
export const levelText = (l) => (typeof l === 'string' ? l : l?.text || '');
/** פריט שהרמז מפנה אליו "זמין" כשהוא מופיע בטלפון (פריט נעול נחשב זמין כשהוא מופיע, גם לפני הפתיחה) */
export function refAvailable(idx, state, ref) {
  const it = idx.items[ref] || idx.items[idx.ev[ref]?.container];
  if (!it) return false;
  return it.listed ? it.listed(state) : it.visible(state);
}
/** רמת רמז זמינה רק כשהתנאי שלה מתקיים וכל מה שהיא מזכירה כבר הגיע */
export function levelOpen(idx, state, l) {
  if (typeof l === 'string' || !l) return true;
  return met(l.requires, state) && (l.refs || []).every((r) => refAvailable(idx, state, r));
}

/** קבוצת המקור של ראיה: אותו צ׳אט, אותו חשוד (משפטים ותשובות), או הפריט עצמו */
export function sourceGroup(idx, ev) {
  const e = idx.ev[ev];
  const it = e && idx.items[e.container];
  if (!it) return null;
  if (it.kind === 'message') return `chat:${it.chat}`;
  if (it.kind === 'claim') return `sus:${idx.claims[it.id]?.suspect}`;
  if (it.kind === 'answer') return `sus:${idx.questions[it.id]?.suspect}`;
  return `item:${it.id}`;
}

export function newState(c) {
  const versions = {};
  const log = {};
  for (const sid of Object.keys(c.interrogations.suspects || {})) {
    versions[sid] = 0;
    log[sid] = [];
  }
  return {
    v: 2,
    gameId: crypto.randomBytes(4).toString('hex'),
    caseId: c.meta.id,
    phase: 'lobby', // lobby | play | ended
    act: 0,
    paused: false,
    clock: 0, // זמן משחק במילישניות (לא מתקדם בהשהיה)
    lastProgress: 0, // זמן המשחק של ההתקדמות האחרונה (לאירועי "תקיעות")
    flags: {}, // flag -> זמן המשחק שבו נקבע
    pinned: [], // [{ ev, by }]
    links: {}, // ev -> suspect
    versions, // suspect -> אינדקס גרסה נוכחית
    log, // suspect -> תמליל חקירה
    asked: {},
    budgetLeft: 0,
    cooldown: {}, // suspect -> זמן משחק שעד אליו מסרב לדבר
    lockTries: {}, // item -> מספר ניסיונות שגויים
    lockUntil: {}, // item -> זמן משחק שעד אליו הנעילה חסומה
    votes: { victim: false, police: false },
    proposal: null,
    result: null,
    notifs: [],
    notifSeq: 0,
    fired: {},
    hints: {}, // hintId -> מספר רמות שנחשפו
    hintOrder: [],
    seen: { victim: {}, police: {} },
    focus: null,
    focusSeq: 0,
    focusSuspect: null,
    feed: [],
    feedSeq: 0,
    ...extras(),
  };
}

/** שדות שנוספו אחרי v2. מצב שמור ישן לא מכיל אותם, אז משלימים בכל כניסה למנוע */
const extras = () => ({
  endPage: 0, // העמוד שמוצג בטלוויזיה בסיום (הטלפונים מקדמים)
  tv: { sound: null, voice: null, pages: 0 }, // מה שהטלוויזיה דיווחה על עצמה
  tvCmd: { k: null, seq: 0 }, // בקשה חד־פעמית לטלוויזיה: recap | intro | soundtest
  drafting: null, // הטלפון שמנסח עכשיו האשמה
  holding: null, // הטלפון שמחזיק עכשיו את כפתור האישור
  rejected: null, // { by }: ההאשמה האחרונה נדחתה
  stats: { victim: { pins: 0, unlocks: 0, hints: 0, breaks: 0 }, police: { pins: 0, unlocks: 0, hints: 0, breaks: 0 } },
  wall: { start: 0, end: 0 }, // זמן אמיתי (ms) של תחילת המשחק ושל הסגירה, לכרזת הסיום
  lastKind: null, // סוג הפעולה האחרונה שאפשר לבטל, לתווית בעמוד הניהול
  undoSeq: 0, // עולה בכל ביטול מעמוד הניהול, כדי שהטלפונים ידעו שפריטים יכולים לחזור להיות "חדשים"
});
export function ensureState(state) {
  const d = extras();
  for (const k of Object.keys(d)) if (state[k] === undefined) state[k] = d[k];
  return state;
}

function setFlag(state, flag) {
  if (!(flag in state.flags)) state.flags[flag] = state.clock;
}
const progress = (state) => (state.lastProgress = state.clock);

function feed(state, text, kind = 'info', by = null) {
  state.feed.push({ id: ++state.feedSeq, text, kind, by });
  if (state.feed.length > 20) state.feed.shift();
}

/** כמה התראות נשמרות במצב (הלקוחות מציגים רק את האחרונות; מעבר לזה המצב רק תופח) */
export const NOTIF_KEEP = 60;
function notify(state, to, n) {
  state.notifs.push({ id: ++state.notifSeq, to, ...n });
  if (state.notifs.length > NOTIF_KEEP) state.notifs.splice(0, state.notifs.length - NOTIF_KEEP);
}

const lastAct = (c) => c.meta.acts.length;
export const boardSlots = (c) => c.meta.boardSlots ?? 10;

function advanceAct(c, state) {
  state.act += 1;
  state.phase = 'play';
  if (state.act === 1) state.wall.start = Date.now();
  state.votes = { victim: false, police: false };
  state.budgetLeft += (c.interrogations.budget || [])[state.act - 1] || 0;
  setFlag(state, `act:${state.act}`);
  if (state.act === 1) {
    for (const [sid, sus] of Object.entries(c.interrogations.suspects || {})) {
      if (!sus.versions?.[0]) continue;
      setFlag(state, `ver:${sus.versions[0].id}`);
      state.log[sid].push({ k: 's', v: sus.versions[0].id });
    }
  }
  progress(state);
  const a = c.meta.acts[state.act - 1];
  feed(state, `${a.title}${a.subtitle ? ' · ' + a.subtitle : ''}`, 'act');
}

function finish(c, state) {
  const p = state.proposal;
  const sol = c.solution;
  const correct = {};
  const proofOk = {};
  for (const k of ['culprit', 'motive', 'method']) {
    correct[k] = p[k] === sol[k];
    proofOk[k] = correct[k] && (p.proof[k] || []).some((e) => sol.proof[k].includes(e));
  }
  const score = Object.values(correct).filter(Boolean).length;
  const proofScore = Object.values(proofOk).filter(Boolean).length;
  const ending = pickEnding(c, correct.culprit, score, proofScore);
  state.result = {
    proposal: { culprit: p.culprit, motive: p.motive, method: p.method, proof: p.proof },
    correct,
    proofOk,
    score,
    proofScore,
    ending: ending.id,
    stars: starsOf(ending, correct, score, proofScore),
    at: state.clock,
  };
  state.proposal = null;
  state.drafting = state.holding = null;
  state.endPage = 0;
  state.wall.end = Date.now();
  state.phase = 'ended';
  feed(state, 'התיק נסגר', 'act');
}

/**
 * דירוג אחד (0-3 כוכבים) שמתאים לנוסח של הסיום: `stars` שהוגדר בסיום עצמו גובר.
 * אחרת: אשם שגוי 0, אשם נכון 1, כל שלושת הסעיפים נכונים 2, ונכונים ומוכחים כולם 3.
 */
export function starsOf(ending, correct, score, proofScore) {
  if (Number.isInteger(ending?.stars)) return Math.max(0, Math.min(3, ending.stars));
  if (!correct.culprit) return 0;
  if (score >= 3 && proofScore >= 3) return 3;
  return score >= 3 ? 2 : 1;
}

/** הסיום הראשון שתנאיו מתקיימים: when = { culprit?, minScore?, minProof? } */
export function pickEnding(c, culpritOk, score, proofScore) {
  const list = c.epilogue.endings;
  return (
    list.find(
      (e) =>
        (e.when?.culprit === undefined || e.when.culprit === culpritOk) &&
        (e.when?.minScore === undefined || score >= e.when.minScore) &&
        (e.when?.minProof === undefined || proofScore >= e.when.minProof),
    ) || list[list.length - 1]
  );
}

/** שאלות שאפשר לשאול כרגע: של החשוד ושל כל גרסה שכבר נחשפה (שבירת גרסה לא מוחקת שאלות) */
export function askable(c, state, sid) {
  const sus = c.interrogations.suspects[sid];
  const reached = sus.versions.slice(0, state.versions[sid] + 1);
  return [...(sus.questions || []), ...reached.flatMap((v) => v.questions || [])].filter(
    (q) => !state.asked[q.id] && met(q.requires, state),
  );
}

/** הלקוחות שולחים מזהי ראיה ציבוריים (ראו pubId). ממירים אותם למזהים הפנימיים; מזהה פנימי עובר כמו שהוא */
function withEvIds(idx, a) {
  if (!a || typeof a !== 'object') return a;
  const map = (x) => (typeof x === 'string' && !(x in idx.ev) && idx.byPub?.[x]) || x;
  const out = { ...a };
  if ('ev' in out) out.ev = map(out.ev);
  if (out.proof && typeof out.proof === 'object')
    out.proof = Object.fromEntries(Object.entries(out.proof).map(([k, v]) => [k, Array.isArray(v) ? v.map(map) : v]));
  return out;
}

/** פעולות שמותרות גם בהפסקה שבין המערכות */
const INTERLUDE_OK = new Set(['seen', 'vote', 'resume', 'drafting', 'hold', 'tvcmd', 'endpage']);
/** תוויות לעמוד הניהול: רק סוג הצעד שיבוטל, בלי התוכן */
export const UNDO_LABEL = {
  ready: 'מוכנות להתחלה',
  start: 'התחלת המשחק',
  vote: 'מוכנות למערכה הבאה',
  resume: 'מעבר מערכה',
  pin: 'סימון ללוח',
  unpin: 'הסרה מהלוח',
  link: 'קישור ראיה לחשוד',
  unlock: 'פתיחת נעילה',
  ask: 'שאלה בחקירה',
  confront: 'הטחה בחקירה',
  hint: 'רמז',
  propose: 'הגשת האשמה',
  reject: 'דחיית האשמה',
  approve: 'סגירת התיק',
};

/**
 * מפעיל פעולת שחקן. משנה את state במקום.
 * מחזיר { ok: true, undoable?, silent? } או { error }.
 * פריט שנחשף באמצע מערכה בגלל דגל (למשל הודעה ששוחזרה) ואין לו התראה אחרת מקבל התראה כאן.
 */
export function applyAction(c, idx, state, role, a) {
  ensureState(state);
  if (role === 'tv') return tvAction(state, a);
  if (!PHONES.includes(role)) return { error: 'תצוגה בלבד' };
  const watch = state.phase === 'play' && a?.a !== 'resume';
  const before = watch ? visibleNow(c, state) : null;
  const lobby = state.phase === 'lobby';
  const r = doAction(c, idx, state, role, a);
  // הצבעה בלובי היא מוכנות להתחלה (או התחלת המשחק), לא מעבר מערכה
  if (r.undoable) state.lastKind = a.a === 'vote' && lobby ? (state.phase === 'lobby' ? 'ready' : 'start') : a.a;
  if (before && r.ok && !r.silent && state.phase === 'play') {
    // פריט שהטלפון הזה פתח בעצמו בקוד: הוא כבר רואה אותו
    const skip = a.a === 'unlock' ? role : null;
    announceNew(c, state, before, visibleNow(c, state), skip ? [skip] : []);
  }
  return r;
}

/** הטלוויזיה היא תצוגה בלבד, אבל מדווחת על עצמה (קול, עמודי סיום) ומדפדפת לבד בסיום כגיבוי */
function tvAction(state, a) {
  if (a?.a === 'tvstatus') {
    const tv = { ...state.tv };
    if (typeof a.sound === 'boolean') tv.sound = a.sound;
    if (typeof a.voice === 'boolean') tv.voice = a.voice;
    if (Number.isInteger(a.pages) && a.pages >= 0 && a.pages <= 60) tv.pages = a.pages;
    if (JSON.stringify(tv) === JSON.stringify(state.tv)) return { ok: true, silent: true };
    state.tv = tv;
    // טלפון דפדף לפני שהטלוויזיה ידעה כמה עמודים יש: חוזרים לעמוד האחרון האמיתי
    if (tv.pages && state.endPage > tv.pages - 1) state.endPage = tv.pages - 1;
    return { ok: true };
  }
  if (a?.a === 'endpage' && a.auto) {
    // דפדוף אוטומטי איטי: רק אם אף טלפון לא דפדף בינתיים (from = העמוד שהטלוויזיה הציגה)
    if (state.phase !== 'ended' || a.from !== state.endPage) return { ok: true, silent: true };
    if (state.endPage >= endMax(state)) return { ok: true, silent: true };
    state.endPage += 1;
    return { ok: true };
  }
  return { error: 'תצוגה בלבד' };
}

/** כמה עמודי סיום יש בטלוויזיה (לפני שהיא דיווחה: הערכה סבירה, כדי שהטלפונים לא ידפדפו לעמוד שלא קיים) */
export const END_PAGES_GUESS = 12;
const endMax = (state) => (state.tv?.pages ? state.tv.pages : END_PAGES_GUESS) - 1;

/** פקודות מעמוד הניהול שעוברות דרך המנוע (מחזיר null לפעולה לא מוכרת) */
export function applyAdmin(c, idx, state, a) {
  ensureState(state);
  if (a?.a === 'tvcmd') return tvCmd(state, a.k);
  return null;
}
function tvCmd(state, k) {
  if (!['recap', 'intro', 'soundtest'].includes(k)) return { error: 'בקשה לא מוכרת' };
  if (k !== 'soundtest' && state.phase === 'lobby') return { error: 'המשחק עוד לא התחיל' };
  state.tvCmd = { k, seq: (state.tvCmd?.seq || 0) + 1 };
  return { ok: true, toast: k === 'recap' ? 'הסיכום מוצג בטלוויזיה 📺' : k === 'intro' ? 'הפתיח מוקרא שוב בטלוויזיה 📺' : 'בודקים קול בטלוויזיה 📺' };
}

/** כל פריט תוכן שגלוי כרגע בטלפונים: מזהה -> { owner, kind, chat?, restored? } */
export function visibleNow(c, state) {
  const out = new Map();
  for (const ch of c.victim.chats || []) {
    if (!met(ch.requires, state) || !unlocked(ch, state)) continue;
    for (const m of ch.messages || []) {
      if (m.kind === 'system' || (m.deleted && !m.recover) || !contentVisible(m, state)) continue;
      out.set(m.id, { owner: 'victim', kind: 'message', chat: ch, restored: !!m.deleted });
    }
  }
  for (const g of c.victim.gallery || []) if (contentVisible(g, state)) out.set(g.id, { owner: 'victim', kind: 'gallery', item: g, restored: !!g.deleted });
  for (const n of c.victim.notes || []) if (contentVisible(n, state)) out.set(n.id, { owner: 'victim', kind: 'note', item: n });
  for (const d of c.police.documents || []) if (contentVisible(d, state)) out.set(d.id, { owner: 'police', kind: 'doc', item: d });
  return out;
}

/** התראה על פריטים שהופיעו עכשיו (פריט אחד: לאן בדיוק; כמה: כמה ואיפה הראשון) */
function announceNew(c, state, before, after, skipOwners = []) {
  const fresh = {};
  for (const [id, x] of after) if (!before.has(id) && !skipOwners.includes(x.owner)) (fresh[x.owner] ||= []).push([id, x]);
  for (const [owner, list] of Object.entries(fresh)) {
    const [id, x] = list[0];
    const open = x.kind === 'message' ? { app: 'chat', id: x.chat.id } : { app: x.kind, id };
    let n;
    if (x.kind === 'message') {
      const many = list.filter(([, y]) => y.kind === 'message' && y.chat === x.chat).length;
      n = x.restored
        ? { icon: '♻️', title: many > 1 ? 'הודעות שנמחקו שוחזרו' : 'הודעה שנמחקה שוחזרה', body: `בצ׳אט ${x.chat.name}` }
        : { icon: '💬', title: many > 1 ? 'הודעות חדשות' : 'הודעה חדשה', body: `בצ׳אט ${x.chat.name}` };
    } else if (x.kind === 'gallery') n = { icon: '🖼️', title: x.restored ? 'תמונה שנמחקה שוחזרה' : 'תמונה חדשה בגלריה', body: x.item.title || '' };
    else if (x.kind === 'note') n = { icon: '📝', title: 'פתק חדש', body: x.item.title || '' };
    else n = { icon: '📄', title: 'מסמך חדש בתיק', body: x.item.title || '' };
    if (list.length > 1 && !list.every(([, y]) => y.kind === 'message' && y.chat === x.chat)) n.body = `${n.body ? n.body + ' · ' : ''}ועוד ${list.length - 1} פריטים`;
    notify(state, [owner], { ...n, open });
  }
}

function doAction(c, idx, state, role, a) {
  a = withEvIds(idx, a);
  const playing = state.phase === 'play';
  const isPinned = (ev) => state.pinned.some((p) => p.ev === ev);

  switch (a.a) {
    case 'seen': {
      // סימון פריטים כנקראו (אצווה אחת). קובע גם דגלי open לתנאי פתיחה ולרמזים.
      const ids = Array.isArray(a.ids) ? a.ids.slice(0, 500) : [];
      let changed = false;
      for (const key of ids) {
        if (typeof key !== 'string') continue;
        const id = key.split('~')[0]; // "id~r" = הודעה ששוחזרה, נספרת מחדש כלא נקראה
        const it = idx.items[id];
        if (!it || it.owner !== role || !it.visible(state)) continue;
        if (!state.seen[role][key]) {
          state.seen[role][key] = 1;
          changed = true;
        }
        if (!(`open:${id}` in state.flags)) {
          setFlag(state, `open:${id}`);
          changed = true;
        }
      }
      return changed ? { ok: true } : { ok: true, silent: true };
    }
    case 'pause': {
      if (state.phase === 'interlude') return { error: 'השעון כבר עצור עד שממשיכים למערכה הבאה' };
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      state.paused = !!a.on;
      if (state.paused) state.holding = null;
      return { ok: true };
    }
    case 'tvcmd':
      return tvCmd(state, a.k);
    case 'drafting': {
      // טלפון פתח או סגר את אשף ההאשמה: הטלפון השני והטלוויזיה רואים שמנסחים
      const on = !!a.on && playing && !state.proposal && state.act >= lastAct(c);
      const next = on ? role : state.drafting === role ? null : state.drafting;
      if (next === state.drafting) return { ok: true, silent: true };
      state.drafting = next;
      return { ok: true };
    }
    case 'hold': {
      // הלחיצה הארוכה על ״לאשר״: הטלוויזיה מציגה את החתימה מתמלאת
      if (a.on && state.paused) return { error: 'המשחק בהשהיה' };
      const on = !!a.on && playing && !!state.proposal && state.proposal.by !== role;
      const next = on ? role : state.holding === role ? null : state.holding;
      if (next === state.holding) return { ok: true, silent: true };
      state.holding = next;
      return { ok: true };
    }
    case 'endpage': {
      if (state.phase !== 'ended') return { ok: true, silent: true };
      const to = Math.max(0, Math.min(endMax(state), state.endPage + (Number(a.dir) < 0 ? -1 : 1)));
      if (to === state.endPage) return { ok: true, silent: true };
      state.endPage = to;
      return { ok: true };
    }
  }

  if (state.paused) return { error: 'המשחק בהשהיה' };
  if (state.phase === 'interlude' && !INTERLUDE_OK.has(a.a)) return { error: 'הפסקה בין המערכות. ממשיכים ב״התיישבנו, ממשיכים״' };

  switch (a.a) {
    case 'vote': {
      if (state.phase === 'ended') return { error: 'התיק נסגר' };
      if (state.phase === 'interlude') {
        // ״לחזור למערכה״: ביטול ההצבעה מחזיר את המשחק למערכה הנוכחית, והשעון ממשיך
        if (a.on) return { ok: true, silent: true };
        state.votes[role] = false;
        state.phase = 'play';
        return { ok: true, undoable: true };
      }
      if (state.act >= lastAct(c)) return { error: 'זו המערכה האחרונה' };
      state.votes[role] = !!a.on;
      if (state.votes.victim && state.votes.police) {
        // התחלת המשחק: ישר למערכה הראשונה. בין מערכות: הפסקה (השעון והאירועים עצורים) עד ״התיישבנו, ממשיכים״
        if (state.phase === 'lobby') advanceAct(c, state);
        else {
          state.phase = 'interlude';
          state.drafting = state.holding = null;
        }
      } else if (a.on && playing)
        notify(state, [other(role)], { icon: '🍽️', title: 'מוכנים למערכה הבאה?', body: 'הטלפון השני מוכן לעבור. מאשרים במטה החקירה.', open: { app: 'panel', tab: 'act' } });
      return { ok: true, undoable: true };
    }
    case 'resume': {
      if (state.phase !== 'interlude') return { ok: true, silent: true };
      advanceAct(c, state);
      const t = c.meta.acts[state.act - 1];
      notify(state, [other(role)], { icon: '📺', title: 'תסתכלו בטלוויזיה', body: `${t.title} מתחילה. הפתיח מוקרא בטלוויזיה.`, open: { app: 'panel', tab: 'act' } });
      return { ok: true, undoable: true };
    }
    case 'pin': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      const e = idx.ev[a.ev];
      if (!e) return { error: 'פריט לא קיים' };
      if (e.owner !== role || !idx.items[e.container].visible(state)) return { error: 'הפריט לא זמין' };
      if (isPinned(a.ev)) return { ok: true, silent: true };
      if (state.pinned.filter((p) => p.by === role).length >= boardSlots(c))
        return { error: `כל ${boardSlots(c)} המקומות שלך על הלוח תפוסים. כדי לסמן עוד, מסירים פריט` };
      state.pinned.push({ ev: a.ev, by: role });
      state.stats[role].pins += 1;
      setFlag(state, `pin:${a.ev}`);
      state.focus = a.ev;
      state.focusSuspect = null;
      state.focusSeq += 1;
      progress(state);
      feed(state, `חדש על הלוח: ${e.title}`, 'pin', role);
      return { ok: true, undoable: true };
    }
    case 'unpin': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      const i = state.pinned.findIndex((p) => p.ev === a.ev);
      if (i < 0) return { ok: true, silent: true };
      state.pinned.splice(i, 1);
      delete state.links[a.ev];
      if (state.focus === a.ev) state.focus = state.pinned.at(-1)?.ev || null;
      return { ok: true, undoable: true };
    }
    case 'link': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      if (!isPinned(a.ev)) return { error: 'הפריט כבר לא על הלוח' };
      if (a.suspect && !c.suspects.some((s) => s.id === a.suspect)) return { error: 'חשוד לא קיים' };
      if (a.suspect) state.links[a.ev] = a.suspect;
      else delete state.links[a.ev];
      return { ok: true, undoable: true };
    }
    case 'focus': {
      // "הצג בטלוויזיה": ראיה מהלוח או תיק של חשוד
      if (a.suspect) {
        if (!c.suspects.some((s) => s.id === a.suspect)) return { error: 'חשוד לא קיים' };
        if (state.focusSuspect === a.suspect) return { ok: true, silent: true };
        state.focusSuspect = a.suspect;
      } else {
        if (!isPinned(a.ev)) return { error: 'הפריט כבר לא על הלוח' };
        state.focus = a.ev;
        state.focusSuspect = null;
      }
      state.focusSeq += 1;
      return { ok: true };
    }
    case 'unlock': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      const it = idx.items[a.id];
      if (!it || !it.lock || it.owner !== role || !it.listed(state)) return { error: 'אין מה לפתוח' };
      if (`unlock:${a.id}` in state.flags) return { ok: true, silent: true };
      if ((state.lockUntil[a.id] || 0) > state.clock) return { error: 'יותר מדי ניסיונות. נסו שוב בעוד דקה' };
      const codes = [it.lock.code, ...(it.lock.alt || [])].map(normCode);
      if (!codes.includes(normCode(a.code))) {
        state.lockTries[a.id] = (state.lockTries[a.id] || 0) + 1;
        if (state.lockTries[a.id] % LOCK_TRIES === 0) state.lockUntil[a.id] = state.clock + LOCK_WAIT_MS;
        // בלי טוסט: הטלפון מציג את השגיאה בתוך מסך הנעילה (lock.tries / lock.left)
        return { ok: true };
      }
      setFlag(state, `unlock:${a.id}`);
      state.stats[role].unlocks += 1;
      progress(state);
      feed(state, 'נעילה נפתחה בטלפון של הקורבן', 'event', role);
      return { ok: true, undoable: true, toast: 'נפתח! 🔓' };
    }
    case 'ask': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      if (role !== 'police') return { error: 'רק תיק המשטרה מנהל חקירות' };
      const qi = idx.questions[a.q];
      if (!qi) return { error: 'שאלה לא קיימת' };
      const sid = qi.suspect;
      if (state.asked[a.q]) return { ok: true, silent: true };
      if (!askable(c, state, sid).some((q) => q.id === a.q)) return { error: 'השאלה לא זמינה' };
      if ((state.cooldown[sid] || 0) > state.clock) return { error: silent(c, sid) };
      if (state.budgetLeft <= 0) return { error: 'נגמרו השאלות למערכה הזו' };
      state.budgetLeft -= 1;
      state.asked[a.q] = true;
      setFlag(state, `asked:${a.q}`);
      state.log[sid].push({ k: 'q', q: a.q });
      progress(state);
      return { ok: true, undoable: true };
    }
    case 'confront': {
      // מטיחים ראיה מהלוח במשפט מסוים בגרסה הנוכחית של החשוד
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      if (role !== 'police') return { error: 'רק תיק המשטרה מנהל חקירות' };
      const sid = a.suspect;
      const sus = c.interrogations.suspects[sid];
      if (!sus) return { error: 'חשוד לא קיים' };
      const cur = sus.versions[state.versions[sid]];
      const claim = (cur.claims || []).find((x) => x.id === a.claim);
      if (!claim) return { error: 'בחרו משפט מהגרסה הנוכחית' };
      if (!isPinned(a.ev)) return { error: 'אפשר להטיח רק מה שעל הלוח' };
      if ((state.cooldown[sid] || 0) > state.clock) return { error: silent(c, sid) };
      const bi = (claim.breaks || []).findIndex((b) => b.evidence === a.ev);
      if (bi >= 0) {
        const br = claim.breaks[bi];
        state.versions[sid] = idx.versions[br.to].index;
        setFlag(state, `ver:${br.to}`);
        setFlag(state, `broke:${claim.id}`);
        state.log[sid].push({ k: 'c', ev: a.ev, cl: claim.id, r: 'break', i: bi });
        state.log[sid].push({ k: 's', v: br.to });
        state.focusSuspect = sid;
        state.focusSeq += 1;
        state.stats[role].breaks += 1;
        progress(state);
        feed(state, `${c.suspects.find((s) => s.id === sid)?.name || ''}: הגרסה נשברה!`, 'break', role);
        return { ok: true, undoable: true };
      }
      // תגובה אנושית (חינם): קודם תגובה למשפט הזה, ואז תגובה כללית של החשוד
      const ci = (claim.reactions || []).findIndex((r) => r.evidence === a.ev);
      const ri = ci >= 0 ? -1 : (sus.reactions || []).findIndex((r) => r.evidence === a.ev);
      if (ci >= 0 || ri >= 0) {
        setFlag(state, `react:${sid}:${a.ev}`);
        state.log[sid].push(ci >= 0 ? { k: 'c', ev: a.ev, cl: claim.id, r: 'react', i: ci, on: 'claim' } : { k: 'c', ev: a.ev, cl: claim.id, r: 'react', i: ri });
        return { ok: true, undoable: true };
      }
      // ראיה נכונה שהוטחה מוקדם מדי (רלוונטית לגרסה מאוחרת יותר): לא עולה כלום
      const later = sus.versions.slice(state.versions[sid] + 1).some((v) => (v.claims || []).some((x) => (x.breaks || []).some((b) => b.evidence === a.ev)));
      if (later) {
        state.log[sid].push({ k: 'c', ev: a.ev, cl: claim.id, r: 'early' });
        return { ok: true, undoable: true };
      }
      // "קרוב": הראיה מאותו מקור (אותו צ׳אט, אותו מסמך, אותו חשוד) כמו ראיה שסותרת את המשפט הזה. לא עולה כלום
      const g = sourceGroup(idx, a.ev);
      const refuters = [...(claim.breaks || []).map((b) => b.evidence), ...(claim.refutedBy || [])];
      if (g && refuters.some((e) => sourceGroup(idx, e) === g)) {
        state.log[sid].push({ k: 'c', ev: a.ev, cl: claim.id, r: 'close' });
        return { ok: true, undoable: true };
      }
      // הטחה שגויה עולה שאלה מהתקציב. כשהתקציב ריק, החשוד משתתק לזמן מה (כך אין מבוי סתום).
      const misses = state.log[sid].filter((l) => l.k === 'c' && l.r === 'miss').length;
      const entry = { k: 'c', ev: a.ev, cl: claim.id, r: 'miss', i: misses % Math.max(1, (sus.deflect || []).length) };
      // המחיר נרשם ברשומה, כדי שהתמליל יגיד במפורש מה ירד: שאלה (left = כמה נשארו אחריה) או שתיקה (mute)
      if (state.budgetLeft > 0) (state.budgetLeft -= 1), (entry.left = state.budgetLeft);
      else (state.cooldown[sid] = state.clock + (c.interrogations.cooldownSec ?? 120) * 1000), (entry.mute = true);
      state.log[sid].push(entry);
      return { ok: true, undoable: true };
    }
    case 'hint': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      const h = (c.hints || []).find(
        (h) =>
          (!a.suspect || h.suspect === a.suspect) &&
          met(h.requires, state) &&
          !met(h.done, state) &&
          (state.hints[h.id] || 0) < h.levels.length &&
          levelOpen(idx, state, h.levels[state.hints[h.id] || 0]),
      );
      if (!h) return { error: a.suspect ? 'אין כרגע רמז חדש בכיוון הזה. נסו ״מה שהכי דחוף״' : 'אין כרגע רמז חדש. נסו להצליב את מה שכבר יש לכם' };
      state.hints[h.id] = (state.hints[h.id] || 0) + 1;
      if (!state.hintOrder.includes(h.id)) state.hintOrder.push(h.id);
      state.stats[role].hints += 1;
      // שני הטלפונים מקבלים התראה. כשהרמז נוגע לטלפון מסוים (phone ברמה או בנושא), ההתראה אומרת לאיזה
      const ph = hintPhone(h, state.hints[h.id] - 1);
      notify(state, PHONES, {
        icon: '💡',
        title: role === 'victim' ? 'רמז חדש מהטלפון של הקורבן' : 'רמז חדש מתיק המשטרה',
        body: ph ? `הרמז נוגע ל${PHONE_NAME[ph]}. הוא מחכה במטה, בלשונית הרמזים.` : 'הוא מחכה במטה, בלשונית הרמזים.',
        open: { app: 'panel', tab: 'hints' },
      });
      return { ok: true, undoable: true };
    }
    case 'propose': {
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      if (state.act < lastAct(c)) return { error: 'האשמה אפשרית רק במערכה האחרונה' };
      const acc = c.meta.accusation;
      if (
        !c.suspects.some((s) => s.id === a.culprit) ||
        !acc.motives.some((m) => m.id === a.motive) ||
        !acc.methods.some((m) => m.id === a.method)
      )
        return { error: 'בחרו מי, מניע ואיך' };
      const proof = {};
      for (const k of ['culprit', 'motive', 'method']) {
        const list = Array.isArray(a.proof?.[k]) ? [...new Set(a.proof[k])] : [];
        if (list.length < 1 || list.length > 2 || !list.every(isPinned)) return { error: 'לכל סעיף מצמידים ראיה אחת או שתיים מהלוח' };
        proof[k] = list;
      }
      state.proposal = { by: role, culprit: a.culprit, motive: a.motive, method: a.method, proof };
      state.drafting = state.holding = state.rejected = null;
      notify(state, [other(role)], { icon: '⚖️', title: 'האשמה ממתינה לאישור', body: 'הטלפון השני הגיש האשמה סופית. 📺 היא מוצגת גם בטלוויזיה.', open: { app: 'panel', tab: 'act' } });
      return { ok: true, undoable: true };
    }
    case 'reject': {
      if (!state.proposal) return { ok: true, silent: true };
      if (state.proposal.by !== role) {
        notify(state, [state.proposal.by], { icon: '⚖️', title: 'הטלפון השני רוצה לחקור עוד. דברו', body: 'ההאשמה שלכם נשמרה. אפשר לחזור אליה, לתקן ולהגיש שוב.', open: { app: 'panel', tab: 'act' } });
        state.rejected = { by: role };
      }
      state.proposal = null;
      state.holding = null;
      return { ok: true, undoable: true };
    }
    case 'approve': {
      if (!playing || !state.proposal) return { error: 'אין האשמה לאישור' };
      if (state.proposal.by !== other(role)) return { error: 'הטלפון השני צריך לאשר' };
      if (!Object.values(state.proposal.proof).flat().every(isPinned)) {
        // ראיה מההוכחה ירדה מהלוח בינתיים: ההאשמה חוזרת למגיש, עם הסבר (ולא נעלמת בשקט)
        notify(state, [state.proposal.by], {
          icon: '⚖️',
          title: 'ההאשמה חזרה אליכם',
          body: 'ראיה שהצמדתם להאשמה הוסרה מהלוח. מסמנים אותה שוב, או בוחרים ראיה אחרת, ומגישים מחדש.',
          open: { app: 'panel', tab: 'act' },
        });
        state.proposal = null;
        state.holding = state.drafting = state.rejected = null;
        return { ok: true, toast: 'ראיה שהוצמדה להאשמה הוסרה מהלוח. ההאשמה חזרה לטלפון השני כדי להגיש מחדש' };
      }
      finish(c, state);
      return { ok: true, undoable: true };
    }
  }
  return { error: 'משהו השתבש. רעננו את הדף ונסו שוב' };
}

/** זמן המשחק שבו טריגר אחד של אירוע מגיע: { idle } / { flag, after } / { act, after }. undefined = עוד לא */
function dueOf(w, state) {
  // אירוע "תקיעות": יורה אחרי פרק זמן בלי התקדמות
  if (w.idle !== undefined) return state.lastProgress + w.idle * 1000;
  const base = state.flags[w.flag || `act:${w.act}`];
  return base === undefined ? undefined : base + (w.after || 0) * 1000;
}

/** מקדם את שעון המשחק ומפעיל אירועים מתוזמנים. מחזיר true אם משהו השתנה. */
export function tick(c, state, dtMs) {
  if (state.phase !== 'play' || state.paused) return false;
  ensureState(state);
  state.clock += dtMs;
  let changed = false;
  let again = true;
  let before = null; // מה שהיה גלוי לפני האירוע הראשון שירה עכשיו
  const told = new Set(); // טלפונים שקיבלו התראה מהאירוע עצמו
  while (again) {
    again = false;
    for (const ev of c.events || []) {
      if (state.fired[ev.id] || !met(ev.requires, state)) continue;
      // when.any: כמה טריגרים חלופיים (התקדמות של השחקנים, וגיבוי מתוזמן קצר). האירוע יורה לפי המוקדם שבהם
      let due = Infinity;
      let byIdle = false;
      for (const w of ev.when.any || [ev.when]) {
        const d = dueOf(w, state);
        if (d !== undefined && d < due) [due, byIdle] = [d, w.idle !== undefined];
      }
      if (state.clock < due) continue;
      before ??= visibleNow(c, state);
      state.fired[ev.id] = true;
      setFlag(state, `event:${ev.id}`);
      if (byIdle) progress(state);
      const to = ev.to === 'both' ? PHONES : [ev.to];
      if (ev.title) {
        notify(state, to, { title: ev.title, body: ev.body || '', icon: ev.icon, open: ev.open });
        to.forEach((r) => told.add(r));
      }
      if (ev.feed) feed(state, ev.feed, 'event');
      changed = again = true;
    }
  }
  // תוכן שהאירוע חשף בלי התראה משלו (למשל אירוע שקט שמשחזר הודעה): התראה כללית
  if (before) announceNew(c, state, before, visibleNow(c, state), [...told]);
  return changed;
}

/**
 * ביטול מעמוד הניהול: מחזירים את החלטות השחקנים לצילום שלפני הצעד (prev), אבל לא את מה שנקבע
 * בזמן או בקבלה מאז: השעון, אירועים שירו, דגלי פתיחה (open:), מה שנקרא, התראות, השהיה, דיווחי הטלוויזיה
 * והפקודות אליה, ומונים רצים. כך ביטול של סימון בטעות לא מחזיר את כל הערב אחורה.
 * אירועים שירו אחרי מעבר מערכה או שלב שמבוטל עכשיו כן חוזרים אחורה (הם תוצאה של המעבר).
 * מחזיר את המצב החדש (prev, אחרי מיזוג).
 */
export function undoMerge(prev, live) {
  ensureState(prev);
  ensureState(live);
  const sameStage = prev.act === live.act && (prev.phase === live.phase || (prev.phase !== 'lobby' && live.phase !== 'lobby'));
  prev.clock = Math.max(prev.clock || 0, live.clock || 0);
  // דגלים שנקבעים מעצמם (אירועים) או מקריאה (open:): נשמרים מהמצב החי
  for (const [f, t] of Object.entries(live.flags || {})) {
    if (f in prev.flags) continue;
    if (f.startsWith('open:') || (sameStage && f.startsWith('event:'))) prev.flags[f] = t;
  }
  if (sameStage) {
    prev.fired = { ...prev.fired, ...live.fired };
    // שורות פיד של אירועים שירו בינתיים
    const known = new Set(prev.feed.map((f) => f.id));
    prev.feed = [...prev.feed, ...live.feed.filter((f) => f.kind === 'event' && !known.has(f.id))].slice(-20);
    prev.lastProgress = Math.max(prev.lastProgress || 0, live.lastProgress || 0);
  }
  prev.seen = structuredClone(live.seen);
  prev.notifs = structuredClone(live.notifs);
  prev.notifSeq = Math.max(prev.notifSeq || 0, live.notifSeq || 0);
  prev.feedSeq = Math.max(prev.feedSeq || 0, live.feedSeq || 0);
  // השהיה: רק במשחק (ביטול שמחזיר ללובי או להפסקה לא משאיר השהיה תקועה)
  prev.paused = prev.phase === 'play' ? !!live.paused : false;
  if (prev.paused) prev.holding = null;
  prev.tv = structuredClone(live.tv);
  prev.tvCmd = structuredClone(live.tvCmd);
  prev.lockTries = { ...prev.lockTries, ...live.lockTries };
  prev.lockUntil = { ...prev.lockUntil, ...live.lockUntil };
  prev.wall = { ...live.wall, ...(prev.phase === 'ended' ? {} : { end: 0 }) };
  if (prev.phase === 'lobby') prev.wall.start = 0;
  // הטלוויזיה מגיבה לעליית focusSeq: אם המיקוד חוזר למשהו אחר, היא צריכה לראות שינוי
  const focusChanged = prev.focus !== live.focus || prev.focusSuspect !== live.focusSuspect;
  prev.focusSeq = Math.max(prev.focusSeq || 0, live.focusSeq || 0) + (focusChanged ? 1 : 0);
  prev.undoSeq = (live.undoSeq || 0) + 1;
  return prev;
}

/**
 * מצב שמור שלא מתאים לתיק (התיק נערך אחרי שהמשחק נשמר): מנקים כל הפניה למזהה שכבר לא קיים,
 * כדי שהתצוגות לא ייפלו. מחזיר מספר התיקונים (מונים בלבד, בלי מזהים או תוכן, ללוג).
 */
export function sanitizeState(c, idx, state) {
  ensureState(state);
  let fixes = 0;
  const fix = (n = 1) => (fixes += n);
  const obj = (k, d) => {
    if (!state[k] || typeof state[k] !== 'object' || Array.isArray(state[k]) !== Array.isArray(d)) (state[k] = d), fix();
  };
  for (const [k, d] of Object.entries({ flags: {}, pinned: [], links: {}, versions: {}, log: {}, asked: {}, cooldown: {}, lockTries: {}, lockUntil: {}, fired: {}, hints: {}, hintOrder: [], notifs: [], feed: [] }))
    obj(k, d);
  if (!state.seen || typeof state.seen !== 'object') (state.seen = {}), fix();
  for (const r of PHONES) if (!state.seen[r] || typeof state.seen[r] !== 'object') (state.seen[r] = {}), fix();
  if (!state.votes || typeof state.votes !== 'object') (state.votes = { victim: false, police: false }), fix();
  const nn = state.notifs.length;
  state.notifs = state.notifs.filter((n) => n && typeof n === 'object' && Array.isArray(n.to));
  fix(nn - state.notifs.length);
  state.notifs = state.notifs.slice(-NOTIF_KEEP); // מצב ישן מלפני ההגבלה: רק מקצרים
  const nf = state.feed.length;
  state.feed = state.feed.filter((f) => f && typeof f === 'object');
  fix(nf - state.feed.length);
  if (!['lobby', 'play', 'interlude', 'ended'].includes(state.phase)) (state.phase = 'lobby'), fix();
  const nActs = c.meta.acts.length;
  if (!Number.isInteger(state.act) || state.act < 0 || state.act > nActs) (state.act = Math.max(0, Math.min(nActs, Number.parseInt(state.act, 10) || 0))), fix();
  if (state.phase !== 'lobby' && state.act < 1) (state.phase = 'lobby'), fix();
  for (const k of ['clock', 'lastProgress', 'budgetLeft', 'notifSeq', 'feedSeq', 'focusSeq', 'endPage', 'undoSeq'])
    if (typeof state[k] !== 'number' || !Number.isFinite(state[k])) (state[k] = 0), fix();

  const evOk = (e) => typeof e === 'string' && !!idx.ev[e];
  const susOk = (sid) => c.suspects.some((s) => s.id === sid);
  const before = state.pinned.length;
  const pinSeen = new Set();
  state.pinned = state.pinned.filter((p) => p && evOk(p.ev) && PHONES.includes(p.by) && !pinSeen.has(p.ev) && pinSeen.add(p.ev));
  fix(before - state.pinned.length);
  for (const [e, sid] of Object.entries(state.links)) if (!evOk(e) || !susOk(sid) || !pinSeen.has(e)) delete state.links[e], fix();
  if (state.focus !== null && !evOk(state.focus)) (state.focus = state.pinned.at(-1)?.ev || null), fix();
  if (state.focusSuspect !== null && !susOk(state.focusSuspect)) (state.focusSuspect = null), fix();

  // גרסאות ותמלילים: רק חשודים, גרסאות, משפטים ושאלות שעדיין קיימים בתיק
  const SUS = c.interrogations.suspects || {};
  for (const sid of Object.keys(state.versions)) if (!SUS[sid]) delete state.versions[sid], fix();
  for (const sid of Object.keys(state.log)) if (!SUS[sid]) delete state.log[sid], fix();
  for (const [sid, sus] of Object.entries(SUS)) {
    const n = (sus.versions || []).length;
    const v = state.versions[sid];
    if (!Number.isInteger(v) || v < 0 || v >= Math.max(1, n)) (state.versions[sid] = Math.max(0, Math.min(n - 1, Number.parseInt(v, 10) || 0))), fix();
    if (!Array.isArray(state.log[sid])) (state.log[sid] = []), fix();
    const okEntry = (l) => {
      if (!l || typeof l !== 'object') return false;
      if (l.k === 's') return idx.versions[l.v]?.suspect === sid;
      if (l.k === 'q') return idx.questions[l.q]?.suspect === sid;
      if (l.k !== 'c') return false;
      const cl = idx.claims[l.cl];
      if (!cl || cl.suspect !== sid || typeof l.ev !== 'string') return false;
      const i = l.i;
      if (l.r === 'break') return Number.isInteger(i) && !!cl.claim.breaks?.[i];
      if (l.r === 'react') return Number.isInteger(i) && !!(l.on === 'claim' ? cl.claim.reactions : sus.reactions)?.[i];
      return ['early', 'close', 'miss'].includes(l.r);
    };
    const len = state.log[sid].length;
    state.log[sid] = state.log[sid].filter(okEntry);
    fix(len - state.log[sid].length);
  }
  for (const q of Object.keys(state.asked)) if (!idx.questions[q]) delete state.asked[q], fix();
  for (const sid of Object.keys(state.cooldown)) if (!SUS[sid]) delete state.cooldown[sid], fix();

  const hints = Array.isArray(c.hints) ? c.hints : [];
  for (const [id, n] of Object.entries(state.hints)) {
    const h = hints.find((x) => x.id === id);
    const max = Array.isArray(h?.levels) ? h.levels.length : 0;
    if (!h || !Number.isInteger(n) || n < 1) delete state.hints[id], fix();
    else if (n > max) (state.hints[id] = max), fix();
  }
  const ho = state.hintOrder.length;
  state.hintOrder = [...new Set(state.hintOrder)].filter((id) => state.hints[id] > 0);
  fix(ho - state.hintOrder.length);
  for (const id of Object.keys(state.hints)) if (!state.hintOrder.includes(id)) state.hintOrder.push(id), fix();

  // האשמה ממתינה ותוצאה: רק מזהים שקיימים בתיק
  const acc = c.meta.accusation || { motives: [], methods: [] };
  const p = state.proposal;
  if (p) {
    const ok =
      typeof p === 'object' &&
      PHONES.includes(p.by) &&
      susOk(p.culprit) &&
      acc.motives?.some((m) => m.id === p.motive) &&
      acc.methods?.some((m) => m.id === p.method) &&
      p.proof &&
      ['culprit', 'motive', 'method'].every((k) => Array.isArray(p.proof[k]) && p.proof[k].every(evOk));
    if (!ok) (state.proposal = null), (state.holding = null), fix();
  }
  if (state.result) {
    const r = state.result;
    if (!r || typeof r !== 'object' || !r.proposal || !r.correct) {
      // אין ממה לבנות את הסיום: חוזרים למערכה האחרונה, להאשמה מחדש
      state.result = null;
      if (state.phase === 'ended') (state.phase = 'play'), (state.act = nActs);
      fix();
    } else {
      if (!c.epilogue.endings.some((e) => e.id === r.ending)) (r.ending = pickEnding(c, !!r.correct.culprit, r.score || 0, r.proofScore || 0).id), fix();
      r.proposal.proof = Object.fromEntries(['culprit', 'motive', 'method'].map((k) => [k, (r.proposal.proof?.[k] || []).filter(evOk)]));
    }
  } else if (state.phase === 'ended') (state.phase = 'play'), (state.act = nActs), fix();
  if (state.phase === 'ended' && state.endPage > endMax(state)) state.endPage = Math.max(0, endMax(state));
  for (const k of ['drafting', 'holding']) if (state[k] !== null && !PHONES.includes(state[k])) (state[k] = null), fix();
  return fixes;
}
