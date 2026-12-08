// מנוע המשחק: מצב, פעולות ותנאי פתיחה. גנרי לחלוטין, מונע-נתונים.
import crypto from 'node:crypto';
import { met } from './caseLoader.js';

export const PHONES = ['victim', 'police'];
const other = (role) => (role === 'victim' ? 'police' : 'victim');

export function newState(c) {
  const versions = {};
  const log = {};
  for (const sid of Object.keys(c.interrogations.suspects || {})) {
    versions[sid] = 0;
    log[sid] = [];
  }
  return {
    v: 1,
    gameId: crypto.randomBytes(4).toString('hex'),
    caseId: c.meta.id,
    phase: 'lobby', // lobby | play | ended
    act: 0,
    paused: false,
    clock: 0, // זמן משחק במילישניות (לא מתקדם בהשהיה)
    flags: {}, // flag -> זמן המשחק שבו נקבע
    pinned: [], // [{ ev, by }]
    links: {}, // ev -> suspect
    versions, // suspect -> אינדקס גרסה נוכחית
    log, // suspect -> תמליל חקירה
    asked: {},
    budgetLeft: 0,
    cooldown: {}, // suspect -> זמן משחק שעד אליו מסרב לדבר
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
    feed: [],
    feedSeq: 0,
  };
}

function setFlag(state, flag) {
  if (!(flag in state.flags)) state.flags[flag] = state.clock;
}

function feed(state, text, kind = 'info') {
  state.feed.push({ id: ++state.feedSeq, text, kind });
  if (state.feed.length > 20) state.feed.shift();
}

function notify(state, to, n) {
  state.notifs.push({ id: ++state.notifSeq, to, ...n });
}

function lastAct(c) {
  return c.meta.acts.length;
}

function advanceAct(c, state) {
  state.act += 1;
  state.phase = 'play';
  state.votes = { victim: false, police: false };
  state.budgetLeft += (c.interrogations.budget || [])[state.act - 1] || 0;
  setFlag(state, `act:${state.act}`);
  if (state.act === 1) {
    for (const sus of Object.values(c.interrogations.suspects || {})) {
      if (sus.versions?.[0]) setFlag(state, `ver:${sus.versions[0].id}`);
    }
    for (const [sid, sus] of Object.entries(c.interrogations.suspects || {})) {
      if (sus.versions?.[0]) state.log[sid].push({ k: 's', v: sus.versions[0].id });
    }
  }
  const a = c.meta.acts[state.act - 1];
  feed(state, `${a.title}${a.subtitle ? ' · ' + a.subtitle : ''}`, 'act');
}

function finish(c, state) {
  const p = state.proposal;
  const sol = c.solution;
  const correct = {
    culprit: p.culprit === sol.culprit,
    motive: p.motive === sol.motive,
    method: p.method === sol.method,
  };
  const score = Object.values(correct).filter(Boolean).length;
  const ending =
    c.epilogue.endings.find(
      (e) =>
        (e.when?.culprit === undefined || e.when.culprit === correct.culprit) &&
        (e.when?.minScore === undefined || score >= e.when.minScore),
    ) || c.epilogue.endings[c.epilogue.endings.length - 1];
  state.result = { proposal: { culprit: p.culprit, motive: p.motive, method: p.method }, correct, score, ending: ending.id, at: state.clock };
  state.proposal = null;
  state.phase = 'ended';
  feed(state, 'התיק נסגר', 'act');
}

/**
 * מפעיל פעולת שחקן. משנה את state במקום.
 * מחזיר { ok: true, undoable } או { error }.
 */
export function applyAction(c, idx, state, role, a) {
  const isPhone = PHONES.includes(role);
  if (!isPhone) return { error: 'תצוגה בלבד' };
  const playing = state.phase === 'play';

  switch (a.a) {
    case 'seen': {
      if (typeof a.id !== 'string') return { error: 'bad' };
      const prev = state.seen[role][a.id];
      const n = Number(a.n) || 1;
      if (prev === n) return { ok: true, silent: true };
      state.seen[role][a.id] = n;
      return { ok: true };
    }
    case 'open': {
      const it = idx.items[a.id];
      if (!it || it.owner !== role || !it.visible(state)) return { ok: true, silent: true };
      if (`open:${a.id}` in state.flags) return { ok: true, silent: true };
      setFlag(state, `open:${a.id}`);
      return { ok: true };
    }
    case 'pause': {
      if (!playing) return { error: 'המשחק לא פעיל' };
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
      return { ok: true, undoable: true };
    }
    case 'pin': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      const e = idx.ev[a.ev];
      if (!e || !e.container) return { error: 'ראיה לא קיימת' };
      if (e.owner !== role || !idx.items[e.container].visible(state)) return { error: 'הראיה לא זמינה' };
      if (state.pinned.some((p) => p.ev === a.ev)) return { ok: true, silent: true };
      state.pinned.push({ ev: a.ev, by: role });
      setFlag(state, `pin:${a.ev}`);
      state.focus = a.ev;
      feed(state, `ראיה חדשה על הלוח: ${e.title}`, 'pin');
      return { ok: true, undoable: true };
    }
    case 'unpin': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      const i = state.pinned.findIndex((p) => p.ev === a.ev);
      if (i < 0) return { ok: true, silent: true };
      state.pinned.splice(i, 1);
      delete state.links[a.ev];
      if (state.focus === a.ev) state.focus = state.pinned.at(-1)?.ev || null;
      return { ok: true, undoable: true };
    }
    case 'link': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      if (!state.pinned.some((p) => p.ev === a.ev)) return { error: 'הראיה לא על הלוח' };
      if (a.suspect && !c.suspects.some((s) => s.id === a.suspect)) return { error: 'חשוד לא קיים' };
      if (a.suspect) state.links[a.ev] = a.suspect;
      else delete state.links[a.ev];
      state.focus = a.ev;
      return { ok: true, undoable: true };
    }
    case 'focus': {
      if (!state.pinned.some((p) => p.ev === a.ev)) return { error: 'הראיה לא על הלוח' };
      state.focus = a.ev;
      state.focusSeq = (state.focusSeq || 0) + 1;
      return { ok: true };
    }
    case 'ask': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      if (role !== 'police') return { error: 'רק תיק המשטרה מנהל חקירות' };
      const qi = idx.questions[a.q];
      if (!qi) return { error: 'שאלה לא קיימת' };
      const sid = qi.suspect;
      const cur = c.interrogations.suspects[sid].versions[state.versions[sid]];
      if (qi.version && qi.version !== cur.id) return { error: 'השאלה כבר לא רלוונטית' };
      if (!met(qi.q.requires, state)) return { error: 'השאלה לא זמינה' };
      if (state.asked[a.q]) return { ok: true, silent: true };
      if ((state.cooldown[sid] || 0) > state.clock) return { error: 'החשוד מסרב לדבר כרגע' };
      if (state.budgetLeft <= 0) return { error: 'נגמרו השאלות למערכה הזו' };
      state.budgetLeft -= 1;
      state.asked[a.q] = true;
      setFlag(state, `asked:${a.q}`);
      state.log[sid].push({ k: 'q', q: a.q });
      return { ok: true, undoable: true };
    }
    case 'confront': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      if (role !== 'police') return { error: 'רק תיק המשטרה מנהל חקירות' };
      const sus = c.interrogations.suspects[a.suspect];
      if (!sus) return { error: 'חשוד לא קיים' };
      if (!state.pinned.some((p) => p.ev === a.ev)) return { error: 'אפשר להטיח רק ראיה שעל הלוח' };
      if ((state.cooldown[a.suspect] || 0) > state.clock) return { error: 'החשוד מסרב לדבר כרגע' };
      const sid = a.suspect;
      const cur = sus.versions[state.versions[sid]];
      const bi = (cur.breaks || []).findIndex((b) => b.evidence === a.ev);
      if (bi >= 0) {
        const br = cur.breaks[bi];
        state.versions[sid] = idx.versions[br.to].index;
        setFlag(state, `ver:${br.to}`);
        setFlag(state, `broke:${cur.id}`);
        state.log[sid].push({ k: 'c', ev: a.ev, r: 'break', v: cur.id, i: bi });
        state.log[sid].push({ k: 's', v: br.to });
        const name = c.suspects.find((s) => s.id === sid)?.name || '';
        feed(state, `${name}: הגרסה נשברה!`, 'break');
        return { ok: true, undoable: true };
      }
      const ri = (sus.reactions || []).findIndex((r) => r.evidence === a.ev);
      if (ri >= 0) {
        setFlag(state, `react:${sid}:${a.ev}`);
        state.log[sid].push({ k: 'c', ev: a.ev, r: 'react', i: ri });
        return { ok: true, undoable: true };
      }
      const misses = state.log[sid].filter((l) => l.k === 'c' && l.r === 'miss').length;
      state.log[sid].push({ k: 'c', ev: a.ev, r: 'miss', i: misses % Math.max(1, (sus.deflect || []).length) });
      state.cooldown[sid] = state.clock + (c.interrogations.cooldownSec ?? 120) * 1000;
      return { ok: true, undoable: true };
    }
    case 'hint': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      const h = (c.hints || []).find(
        (h) => met(h.requires, state) && !met(h.done, state) && (state.hints[h.id] || 0) < h.levels.length,
      );
      if (!h) return { error: 'אין כרגע רמז חדש. נסו להצליב את מה שכבר יש לכם' };
      state.hints[h.id] = (state.hints[h.id] || 0) + 1;
      if (!state.hintOrder.includes(h.id)) state.hintOrder.push(h.id);
      return { ok: true, undoable: true };
    }
    case 'propose': {
      if (!playing) return { error: 'המשחק לא פעיל' };
      if (state.act < lastAct(c)) return { error: 'האשמה אפשרית רק במערכה האחרונה' };
      const acc = c.meta.accusation;
      if (
        !c.suspects.some((s) => s.id === a.culprit) ||
        !acc.motives.some((m) => m.id === a.motive) ||
        !acc.methods.some((m) => m.id === a.method)
      )
        return { error: 'יש לבחור מי, מניע ואיך' };
      state.proposal = { by: role, culprit: a.culprit, motive: a.motive, method: a.method };
      return { ok: true, undoable: true };
    }
    case 'reject': {
      if (!state.proposal) return { ok: true, silent: true };
      state.proposal = null;
      return { ok: true, undoable: true };
    }
    case 'approve': {
      if (!playing || !state.proposal) return { error: 'אין האשמה לאישור' };
      if (state.proposal.by !== other(role)) return { error: 'הטלפון השני צריך לאשר' };
      finish(c, state);
      return { ok: true, undoable: true };
    }
  }
  return { error: 'פעולה לא מוכרת' };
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
      if (state.fired[ev.id]) continue;
      const flag = ev.when.flag || `act:${ev.when.act}`;
      const base = state.flags[flag];
      if (base === undefined || !met(ev.requires, state)) continue;
      if (state.clock < base + (ev.when.after || 0) * 1000) continue;
      state.fired[ev.id] = true;
      setFlag(state, `event:${ev.id}`);
      const to = ev.to === 'both' ? PHONES : [ev.to];
      if (ev.title) notify(state, to, { title: ev.title, body: ev.body || '', icon: ev.icon, open: ev.open });
      if (ev.feed) feed(state, ev.feed, 'event');
      changed = again = true;
    }
  }
  return changed;
}
