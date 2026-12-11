// תיקונים: ביטול מעמוד הניהול שלא מריץ את הערב אחורה, מצב שמור שלא תואם לתיק, החזקה וניסוח בזמן השהיה,
// אישור האשמה אחרי שראיה ירדה מהלוח, פתק מחוק, חורים בוולידטור, ועמוד סיום מעבר לקיים.
// על תיק ההדגמה ועל עותקים סינתטיים שלו בלבד.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCase, buildIndex } from '../../server/caseLoader.js';
import { newState, applyAction, tick, undoMerge, sanitizeState, UNDO_LABEL, NOTIF_KEEP, END_PAGES_GUESS } from '../../server/engine.js';
import { buildView, adminExtras } from '../../server/views.js';
import { validateCase } from '../../tools/lib/validate.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../cases/demo');
const c = loadCase(dir);
const idx = buildIndex(c);
const PRESENT = { tv: true, victim: true, police: true };
const allViews = (cc, ii, s) => ['tv', 'victim', 'police'].map((r) => buildView(r, cc, ii, s, PRESENT));

const mk = (cc = c, ii = idx) => {
  const s = newState(cc);
  const act = (role, a) => applyAction(cc, ii, s, role, a);
  act('victim', { a: 'vote', on: true });
  act('police', { a: 'vote', on: true });
  return { s, act, view: (role) => buildView(role, cc, ii, s, PRESENT) };
};
/** עד המערכה האחרונה */
const toLastAct = (s, act, cc = c) => {
  while (s.act < cc.meta.acts.length) {
    act('victim', { a: 'vote', on: true });
    act('police', { a: 'vote', on: true });
    act('victim', { a: 'resume' });
  }
};
/** כמו handleAction בשרת: צילום לפני פעולה שאפשר לבטל */
const undoable = (s, act, role, a) => {
  const before = structuredClone(s);
  const r = act(role, a);
  assert.ok(r.undoable, `${a.a} undoable`);
  return before;
};

test('ביטול מעמוד הניהול מחזיר רק את הצעד: השעון, אירועים, מה שנקרא, התראות, השהיה והטלוויזיה נשארים', () => {
  const { s, act, view } = mk();
  const before = undoable(s, act, 'victim', { a: 'pin', ev: 'ev_car' });
  // אחרי הסימון: קריאה, פקודה לטלוויזיה, אירוע מתוזמן שיורה, דיווח של הטלוויזיה והשהיה
  const keys = view('victim').phone.chats[0].messages.slice(0, 3).map((m) => m.key);
  act('victim', { a: 'seen', ids: keys });
  act('victim', { a: 'tvcmd', k: 'intro' });
  tick(c, s, 60000);
  assert.ok(s.fired.e_neighbor, 'האירוע ירה לפני הביטול');
  applyAction(c, idx, s, 'tv', { a: 'tvstatus', sound: true });
  act('police', { a: 'pause', on: true });
  const live = structuredClone(s);
  const u = undoMerge(before, s);
  assert.ok(!u.pinned.some((p) => p.ev === 'ev_car'), 'הסימון בוטל');
  assert.equal(u.clock, live.clock, 'השעון לא חוזר אחורה');
  assert.ok(u.fired.e_neighbor && 'event:e_neighbor' in u.flags, 'אירוע שירה נשאר');
  for (const k of keys) assert.equal(u.seen.victim[k], 1, 'מה שנקרא נשאר נקרא');
  assert.deepEqual(u.notifs, live.notifs, 'התראות נשארות');
  assert.deepEqual(u.tvCmd, live.tvCmd);
  assert.deepEqual(u.tv, live.tv);
  assert.equal(u.paused, true, 'השהיה נשארת');
  assert.ok(u.focusSeq > live.focusSeq, 'המיקוד השתנה: הטלוויזיה רואה מונה שעלה');
  assert.equal(u.undoSeq, 1);
  const v = buildView('victim', c, idx, u, PRESENT);
  assert.equal(v.undoSeq, 1, 'הטלפונים יודעים שהיה ביטול (ומאפסים את מעקב הקריאה)');
});

test('ביטול מעבר מערכה מחזיר גם את האירועים שירו בגלל המעבר', () => {
  const { s, act } = mk();
  act('victim', { a: 'vote', on: true });
  act('police', { a: 'vote', on: true });
  const before = undoable(s, act, 'victim', { a: 'resume' });
  tick(c, s, 60000);
  assert.ok(s.fired.e_door, 'אירוע של מערכה 2 ירה');
  const u = undoMerge(before, s);
  assert.equal(u.act, 1);
  assert.equal(u.phase, 'interlude');
  assert.ok(!u.fired.e_door && !('event:e_door' in u.flags), 'האירוע של המערכה שבוטלה חוזר');
  assert.equal(u.paused, false);
});

test('תווית הביטול בהתחלת המשחק: לא ״מוכנות למערכה הבאה״', () => {
  const s = newState(c);
  applyAction(c, idx, s, 'victim', { a: 'vote', on: true });
  assert.equal(adminExtras(s).undoLabel, UNDO_LABEL.ready);
  applyAction(c, idx, s, 'police', { a: 'vote', on: true });
  assert.equal(adminExtras(s).undoLabel, UNDO_LABEL.start);
  assert.notEqual(UNDO_LABEL.start, UNDO_LABEL.vote);
  applyAction(c, idx, s, 'victim', { a: 'vote', on: true });
  assert.equal(adminExtras(s).undoLabel, UNDO_LABEL.vote, 'באמצע המשחק: מוכנות למערכה הבאה');
});

test('מצב שמור שלא תואם לתיק: מנקים מזהים שלא קיימים, והתצוגות לא נופלות', () => {
  const { s, act } = mk();
  act('victim', { a: 'pin', ev: 'ev_car' });
  act('police', { a: 'pin', ev: 'ev_crumbs' });
  // התיק "נערך": פריטים, שאלות, גרסאות, רמזים וסיומים שהמצב מפנה אליהם כבר לא קיימים
  s.pinned.push({ ev: 'x_gone', by: 'victim' });
  s.links.x_gone = c.suspects[0].id;
  s.links.ev_car = 'nobody';
  s.focus = 'x_gone';
  s.focusSuspect = 'nobody';
  const sid = Object.keys(c.interrogations.suspects)[0];
  s.versions[sid] = 99;
  s.versions.ghost = 1;
  s.log[sid].push({ k: 'q', q: 'q_gone' }, { k: 's', v: 'v_gone' }, { k: 'c', ev: 'ev_car', cl: 'cl_gone', r: 'miss', i: 0 });
  const cl = c.interrogations.suspects[sid].versions[0].claims[0].id;
  s.log[sid].push({ k: 'c', ev: 'ev_car', cl, r: 'break', i: 42 });
  s.asked.q_gone = true;
  s.hints.h_gone = 2;
  s.hintOrder.push('h_gone');
  s.notifs.push({ id: 999, title: 'x' }); // בלי to
  s.proposal = { by: 'victim', culprit: c.suspects[0].id, motive: 'm_gone', method: c.meta.accusation.methods[0].id, proof: { culprit: ['ev_car'], motive: ['ev_car'], method: ['ev_car'] } };
  assert.throws(() => allViews(c, idx, s), 'בלי ניקוי התצוגה נופלת');
  const fixes = sanitizeState(c, idx, s);
  assert.ok(fixes >= 10, `fixes=${fixes}`);
  assert.deepEqual(s.pinned.map((p) => p.ev), ['ev_car', 'ev_crumbs']);
  assert.deepEqual(Object.keys(s.links), []);
  assert.equal(s.focus, 'ev_crumbs');
  assert.equal(s.focusSuspect, null);
  assert.equal(s.versions[sid], c.interrogations.suspects[sid].versions.length - 1);
  assert.ok(!('ghost' in s.versions));
  assert.ok(s.log[sid].every((l) => l.k === 's' || l.k === 'q' || l.k === 'c'));
  assert.equal(s.log[sid].length, 1, 'רק הגרסה הראשונה נשארה בתמליל');
  assert.ok(!s.asked.q_gone && !s.hints.h_gone && !s.hintOrder.includes('h_gone'));
  assert.equal(s.proposal, null);
  assert.equal(s.notifs.length, 0);
  allViews(c, idx, s);
  assert.equal(sanitizeState(c, idx, s), 0, 'פעם שנייה: אין מה לתקן');
  // תוצאה עם סיום שנמחק מהתיק: נבחר סיום קיים
  const e = mk();
  toLastAct(e.s, e.act);
  e.act('victim', { a: 'pin', ev: 'ev_car' });
  const sol = c.solution;
  e.act('victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof: { culprit: ['ev_car'], motive: ['ev_car'], method: ['ev_car'] } });
  e.act('police', { a: 'approve' });
  assert.equal(e.s.phase, 'ended');
  e.s.result.ending = 'ending_gone';
  assert.throws(() => allViews(c, idx, e.s));
  sanitizeState(c, idx, e.s);
  assert.ok(c.epilogue.endings.some((x) => x.id === e.s.result.ending));
  allViews(c, idx, e.s);
  // מצב פגום לגמרי במבנה
  const bad = { ...newState(c), pinned: 'x', log: null, hints: [], act: 'two', phase: 'weird' };
  sanitizeState(c, idx, bad);
  allViews(c, idx, bad);
});

test('לחיצת אישור לא מתחילה בזמן השהיה', () => {
  const { s, act } = mk();
  toLastAct(s, act);
  act('victim', { a: 'pin', ev: 'ev_car' });
  const sol = c.solution;
  act('victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof: { culprit: ['ev_car'], motive: ['ev_car'], method: ['ev_car'] } });
  act('police', { a: 'pause', on: true });
  assert.ok(act('police', { a: 'hold', on: true }).error, 'hold on בהשהיה נדחה');
  assert.equal(s.holding, null);
  act('police', { a: 'pause', on: false });
  assert.ok(act('police', { a: 'hold', on: true }).ok);
  assert.equal(s.holding, 'police');
  act('police', { a: 'pause', on: true });
  assert.equal(s.holding, null, 'השהיה משחררת את ההחזקה');
});

test('אישור אחרי שראיה מההוכחה ירדה מהלוח: ההאשמה חוזרת למגיש, עם התראה', () => {
  const { s, act, view } = mk();
  toLastAct(s, act);
  act('victim', { a: 'pin', ev: 'ev_car' });
  act('police', { a: 'pin', ev: 'ev_crumbs' });
  const sol = c.solution;
  act('victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof: { culprit: ['ev_car'], motive: ['ev_car'], method: ['ev_crumbs'] } });
  act('police', { a: 'hold', on: true });
  act('police', { a: 'unpin', ev: 'ev_crumbs' });
  const n0 = view('victim').notifs.length;
  const r = act('police', { a: 'approve' });
  assert.ok(r.ok && r.toast, 'המאשר מקבל הסבר');
  assert.equal(s.phase, 'play', 'התיק לא נסגר');
  assert.equal(s.proposal, null);
  assert.equal(s.holding, null);
  const vn = view('victim').notifs;
  assert.equal(vn.length, n0 + 1, 'המגיש מקבל התראה');
  assert.equal(vn.at(-1).open.tab, 'act');
  assert.match(vn.at(-1).body, /הוסרה מהלוח/);
});

test('פתק שנמחק ועוד לא שוחזר: בלי כותרת ובלי תוכן', () => {
  const cc = structuredClone(c);
  const n = cc.victim.notes.find((x) => !x.lock);
  n.deleted = true;
  n.recover = { requires: { all: ['pin:ev_car'] } };
  const ii = buildIndex(cc);
  const { act, view } = mk(cc, ii);
  let vn = view('victim').phone.notes.find((x) => x.id === n.id);
  assert.equal(vn.gone, true);
  assert.equal(vn.body, undefined);
  assert.equal(vn.title, undefined);
  assert.equal(vn.pin, undefined);
  assert.ok(!JSON.stringify(view('victim')).includes(n.body.slice(0, 20)), 'התוכן לא נשלח');
  act('victim', { a: 'pin', ev: 'ev_car' });
  vn = view('victim').phone.notes.find((x) => x.id === n.id);
  assert.equal(vn.body, n.body, 'אחרי השחזור הפתק גלוי');
  assert.ok(vn.pin);
});

test('הוולידטור: lock.alt, budget, cooldownSec ומכלים מסוג שגוי מדווחים כשגיאה ולא זורקים', () => {
  const cases = {
    'lock.alt': (x) => (x.victim.notes.find((n) => n.lock).lock.alt = 'abc'),
    'lock.alt non-string': (x) => (x.victim.notes.find((n) => n.lock).lock.alt = [5]),
    'budget strings': (x) => (x.interrogations.budget = x.interrogations.budget.map(String)),
    'budget float': (x) => (x.interrogations.budget[0] = 0.5),
    cooldownSec: (x) => (x.interrogations.cooldownSec = 'soon'),
    'hints {}': (x) => (x.hints = {}),
    'events {}': (x) => (x.events = { a: 1 }),
    'messages {}': (x) => (x.victim.chats[0].messages = {}),
    'versions string': (x) => (Object.values(x.interrogations.suspects)[0].versions = 'v'),
    'claims null entry': (x) => (Object.values(x.interrogations.suspects)[0].versions[0].claims = [null]),
    'endings {}': (x) => (x.epilogue.endings = {}),
    'acts string': (x) => (x.meta.acts = 'x'),
  };
  for (const [name, mut] of Object.entries(cases)) {
    const x = structuredClone(c);
    mut(x);
    let r;
    assert.doesNotThrow(() => (r = validateCase(x)), name);
    assert.ok(r.errors.length > 0, `${name}: נדחה`);
  }
  const ok = structuredClone(c);
  ok.victim.notes.find((n) => n.lock).lock.alt = ['abc'];
  ok.interrogations.cooldownSec = 90;
  assert.deepEqual(validateCase(ok).errors, []);
});

test('עמוד סיום: לא מדפדפים מעבר לעמודים שקיימים, גם לפני שהטלוויזיה דיווחה', () => {
  const { s, act, view } = mk();
  toLastAct(s, act);
  act('victim', { a: 'pin', ev: 'ev_car' });
  const sol = c.solution;
  act('victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof: { culprit: ['ev_car'], motive: ['ev_car'], method: ['ev_car'] } });
  act('police', { a: 'approve' });
  for (let i = 0; i < 100; i++) act('victim', { a: 'endpage', dir: 1 });
  assert.equal(s.endPage, END_PAGES_GUESS - 1, 'בלי דיווח: הערכה סבירה');
  applyAction(c, idx, s, 'tv', { a: 'tvstatus', pages: 7 });
  assert.equal(s.endPage, 6, 'הדיווח מחזיר לעמוד האחרון האמיתי');
  assert.equal(view('victim').endPage, 6);
  assert.ok(act('victim', { a: 'endpage', dir: 1 }).silent);
  act('victim', { a: 'endpage', dir: -1 });
  assert.equal(s.endPage, 5);
});

test('התראות במצב מוגבלות במספר', () => {
  const { s, act } = mk();
  for (let i = 0; i < NOTIF_KEEP + 30; i++) {
    act('victim', { a: 'vote', on: true });
    act('victim', { a: 'vote', on: false });
  }
  assert.ok(s.notifs.length <= NOTIF_KEEP);
  assert.equal(s.notifs.at(-1).id, s.notifSeq, 'האחרונות נשמרות');
});
