// מנוע המשחק: מצב, פעולות ותנאי פתיחה. גנרי לחלוטין, מונע-נתונים.
import crypto from 'node:crypto';
import { met, normCode } from './caseLoader.js';

export const PHONES = ['victim', 'police'];
const other = (role) => (role === 'victim' ? 'police' : 'victim');
/** שגיאת "החשוד בשתיקה": בשם ובמגדר כשיש, ובנוסח ניטרלי כשאין */
const silent = (c, sid) => {
  const s = c.suspects.find((x) => x.id === sid);
  if (s?.gender === 'm') return `${s.name} מסרב לדבר כרגע`;
  if (s?.gender === 'f') return `${s.name} מסרבת לדבר כרגע`;
  return 'אין תשובה כרגע. נסו שוב בעוד רגע';
};
const LOCK_TRIES = 3;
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
  };
}

function setFlag(state, flag) {
  if (!(flag in state.flags)) state.flags[flag] = state.clock;
}
const progress = (state) => (state.lastProgress = state.clock);

function feed(state, text, kind = 'info', by = null) {
  state.feed.push({ id: ++state.feedSeq, text, kind, by });
  if (state.feed.length > 20) state.feed.shift();
}

function notify(state, to, n) {
  state.notifs.push({ id: ++state.notifSeq, to, ...n });
}

const lastAct = (c) => c.meta.acts.length;
export const boardSlots = (c) => c.meta.boardSlots ?? 10;

function advanceAct(c, state) {
  state.act += 1;
  state.phase = 'play';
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
    at: state.clock,
  };
  state.proposal = null;
  state.phase = 'ended';
  feed(state, 'התיק נסגר', 'act');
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

/**
 * מפעיל פעולת שחקן. משנה את state במקום.
 * מחזיר { ok: true, undoable?, silent? } או { error }.
 */
export function applyAction(c, idx, state, role, a) {
  if (!PHONES.includes(role)) return { error: 'תצוגה בלבד' };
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
      if (!playing) return { error: 'המשחק עוד לא התחיל או שכבר הסתיים' };
      state.paused = !!a.on;
      return { ok: true };
    }
  }

  if (state.paused) return { error: 'המשחק בהשהיה' };

  switch (a.a) {
    case 'vote': {
      if (state.phase === 'ended') return { error: 'התיק נסגר' };
      if (state.act >= lastAct(c)) return { error: 'זו המערכה האחרונה' };
      state.votes[role] = !!a.on;
      if (state.votes.victim && state.votes.police) advanceAct(c, state);
      else if (a.on && playing)
        notify(state, [other(role)], { icon: '🍽️', title: 'מוכנים למערכה הבאה?', body: 'הטלפון השני מוכן לעבור. מאשרים במטה החקירה.', open: { app: 'panel', tab: 'act' } });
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
        return { ok: true, toast: 'זה לא הקוד. נסו שוב' };
      }
      setFlag(state, `unlock:${a.id}`);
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
      state.log[sid].push({ k: 'c', ev: a.ev, cl: claim.id, r: 'miss', i: misses % Math.max(1, (sus.deflect || []).length) });
      if (state.budgetLeft > 0) state.budgetLeft -= 1;
      else state.cooldown[sid] = state.clock + (c.interrogations.cooldownSec ?? 120) * 1000;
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
      notify(state, [other(role)], { icon: '⚖️', title: 'האשמה ממתינה לאישור', body: 'הטלפון השני הגיש האשמה סופית.', open: { app: 'panel', tab: 'act' } });
      return { ok: true, undoable: true };
    }
    case 'reject': {
      if (!state.proposal) return { ok: true, silent: true };
      if (state.proposal.by !== role) notify(state, [state.proposal.by], { icon: '⚖️', title: 'ההאשמה לא אושרה', body: 'הטלפון השני רוצה לחשוב עוד.', open: { app: 'panel', tab: 'act' } });
      state.proposal = null;
      return { ok: true, undoable: true };
    }
    case 'approve': {
      if (!playing || !state.proposal) return { error: 'אין האשמה לאישור' };
      if (state.proposal.by !== other(role)) return { error: 'הטלפון השני צריך לאשר' };
      if (!Object.values(state.proposal.proof).flat().every(isPinned)) {
        state.proposal = null;
        return { ok: true, toast: 'ראיה שהוצמדה להאשמה הוסרה מהלוח. הגישו מחדש' };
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
  state.clock += dtMs;
  let changed = false;
  let again = true;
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
      state.fired[ev.id] = true;
      setFlag(state, `event:${ev.id}`);
      if (byIdle) progress(state);
      const to = ev.to === 'both' ? PHONES : [ev.to];
      if (ev.title) notify(state, to, { title: ev.title, body: ev.body || '', icon: ev.icon, open: ev.open });
      if (ev.feed) feed(state, ev.feed, 'event');
      changed = again = true;
    }
  }
  return changed;
}
