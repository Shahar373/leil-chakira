// בדיקות יחידה לזרימת הערב: הפסקה בין מערכות, סיום עם דירוג עקבי, ניסוח האשמה, התראות רמז ותוכן שנחשף.
// על תיק ההדגמה ועל עותקים סינתטיים שלו בלבד.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCase, buildIndex } from '../../server/caseLoader.js';
import { newState, applyAction, applyAdmin, tick, pickEnding, starsOf } from '../../server/engine.js';
import { buildView, adminExtras } from '../../server/views.js';
import { validateCase } from '../../tools/lib/validate.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../cases/demo');
const c = loadCase(dir);
const idx = buildIndex(c);
const PRESENT = { tv: true, victim: true, police: true };

const mk = (cc = c, ii = idx) => {
  const s = newState(cc);
  const act = (role, a) => applyAction(cc, ii, s, role, a);
  act('victim', { a: 'vote', on: true });
  act('police', { a: 'vote', on: true });
  return { s, act, view: (role) => buildView(role, cc, ii, s, PRESENT) };
};

test('הפסקה בין מערכות: שתי הצבעות עוצרות את השעון, ״התיישבנו, ממשיכים״ פותח את המערכה הבאה', () => {
  const { s, act, view } = mk();
  assert.equal(s.phase, 'play');
  act('victim', { a: 'vote', on: true });
  act('police', { a: 'vote', on: true });
  assert.equal(s.phase, 'interlude');
  assert.equal(s.act, 1, 'המערכה עוד לא התחלפה');
  const clock = s.clock;
  assert.equal(tick(c, s, 600000), false);
  assert.equal(s.clock, clock, 'השעון והאירועים עצורים בהפסקה');
  assert.ok(act('victim', { a: 'pin', ev: 'ev_car' }).error, 'בהפסקה לא מסמנים');
  assert.ok(act('police', { a: 'pause', on: true }).error, 'אין השהיה בתוך הפסקה');
  const tv = view('tv');
  assert.equal(tv.phase, 'interlude');
  assert.ok(tv.recap && tv.recap.suspects.length === c.suspects.length, 'הטלוויזיה מקבלת סיכום');
  // ״לחזור למערכה״: ביטול בטעות
  act('police', { a: 'vote', on: false });
  assert.equal(s.phase, 'play');
  assert.equal(s.act, 1);
  assert.deepEqual(s.votes, { victim: true, police: false });
  act('police', { a: 'vote', on: true });
  assert.equal(s.phase, 'interlude');
  assert.ok(act('police', { a: 'resume' }).undoable);
  assert.equal(s.phase, 'play');
  assert.equal(s.act, 2);
  const n = view('victim').notifs.at(-1);
  assert.equal(n.icon, '📺', 'הטלפון השני מקבל ״תסתכלו בטלוויזיה״');
  assert.deepEqual(n.open, { app: 'panel', tab: 'act' });
  assert.equal(adminExtras(s).undoLabel, 'מעבר מערכה', 'עמוד הניהול מקבל רק את סוג הצעד');
});

test('סיכום בטלוויזיה: רק מה שכבר נחשף', () => {
  const { s, act, view } = mk();
  act('victim', { a: 'pin', ev: 'ev_car' });
  act('police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_car' });
  const r = view('tv').recap;
  assert.equal(r.suspects.find((x) => x.id === 's1').breaks, 1);
  assert.equal(r.suspects.find((x) => x.id === 's1').version, 2);
  assert.equal(r.board.victim, 1);
  assert.equal(r.locks.left, 1);
  assert.equal(r.pins[0].owner, 'victim');
  assert.ok(r.feed.some((f) => f.kind === 'break'));
  const json = JSON.stringify(r);
  assert.ok(!json.includes(c.interrogations.suspects.s3.versions[1].claims[0].text), 'בלי גרסאות שלא נחשפו');
  assert.equal(view('victim').recap, undefined, 'רק לטלוויזיה');
  assert.ok(act('police', { a: 'tvcmd', k: 'recap' }).ok);
  assert.equal(view('tv').tvCmd.k, 'recap');
  assert.ok(applyAdmin(c, idx, s, { a: 'tvcmd', k: 'intro' }).ok);
  assert.equal(view('tv').tvCmd.seq, 2);
  assert.equal(applyAdmin(c, idx, s, { a: 'nope' }), null);
});

test('דירוג הסיום עקבי עם הנוסח: כוכבים לפי הדיוק וההוכחות, או stars מהתיק', () => {
  const C = { culprit: true, motive: true, method: true };
  assert.equal(starsOf({}, C, 3, 3), 3);
  assert.equal(starsOf({}, C, 3, 0), 2, 'צדקתם אבל ההוכחות חלשות: לא שלושה כוכבים');
  assert.equal(starsOf({}, { ...C, motive: false }, 2, 2), 1);
  assert.equal(starsOf({}, { ...C, culprit: false }, 2, 2), 0);
  assert.equal(starsOf({ stars: 1 }, C, 3, 3), 1);
  // כל סיום בתיק ההדגמה: הדירוג לא עולה לאורך הרשימה
  const combos = [];
  for (const cul of [true, false]) for (let score = cul ? 1 : 0; score <= 3; score++) for (let proof = 0; proof <= (cul ? score : 0); proof++) combos.push([cul, score, proof]);
  const rank = (e) => c.epilogue.endings.indexOf(e);
  for (const a of combos)
    for (const b of combos) {
      const ea = pickEnding(c, a[0], a[1], a[2]);
      const eb = pickEnding(c, b[0], b[1], b[2]);
      const sa = starsOf(ea, { culprit: a[0] }, a[1], a[2]);
      const sb = starsOf(eb, { culprit: b[0] }, b[1], b[2]);
      if (rank(ea) < rank(eb)) assert.ok(sa >= sb, `סיום טוב יותר לא מקבל פחות כוכבים (${a} מול ${b})`);
    }
});

test('סיום: הטלפונים מדפדפים בטלוויזיה, בלי לולאה, והכרזה מקבלת מונים', () => {
  const { s, act, view } = mk();
  for (const r of ['victim', 'police']) {
    act(r, { a: 'vote', on: true });
  }
  act('victim', { a: 'resume' });
  for (const r of ['victim', 'police']) act(r, { a: 'vote', on: true });
  act('victim', { a: 'resume' });
  assert.equal(s.act, 3);
  tick(c, s, 3600000);
  for (const ev of ['ev_door', 'ev_story', 'ev_car']) act('victim', { a: 'pin', ev });
  for (const ev of ['ev_flyer', 'ev_crumbs']) act('police', { a: 'pin', ev });
  const sol = c.solution;
  act('victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof: { culprit: ['ev_car'], motive: ['ev_flyer'], method: ['ev_story'] } });
  assert.ok(act('police', { a: 'hold', on: true }).ok);
  assert.equal(view('tv').holding, 'police', 'הטלוויזיה רואה את הלחיצה הארוכה');
  act('police', { a: 'approve' });
  assert.equal(s.phase, 'ended');
  const r = view('tv').result;
  assert.equal(r.score, 3);
  assert.ok(r.proofScore < 3);
  assert.equal(r.stars, 2, 'כוכבים לפי הדירוג המשולב, לא לפי מספר התשובות הנכונות');
  assert.ok(r.missed.items >= 0 && r.missed.versions >= 0);
  assert.ok(r.stats.evening >= 0 && r.stats.phones.victim.pins === 3 && r.stats.phones.police.pins === 2);
  assert.equal(view('victim').endPage, 0);
  assert.ok(act('victim', { a: 'endpage', dir: -1 }).silent, 'לא לפני העמוד הראשון');
  // הטלוויזיה מדווחת כמה עמודים יש
  assert.ok(applyAction(c, idx, s, 'tv', { a: 'tvstatus', pages: 3 }).ok);
  act('victim', { a: 'endpage', dir: 1 });
  act('police', { a: 'endpage', dir: 1 });
  assert.equal(s.endPage, 2);
  assert.ok(act('police', { a: 'endpage', dir: 1 }).silent, 'אחרי הכרזה אין עוד עמוד ואין לולאה');
  // דפדוף אוטומטי מהטלוויזיה רק מהעמוד שהיא הציגה
  act('police', { a: 'endpage', dir: -1 });
  assert.ok(applyAction(c, idx, s, 'tv', { a: 'endpage', auto: true, from: 0 }).silent);
  assert.ok(applyAction(c, idx, s, 'tv', { a: 'endpage', auto: true, from: 1 }).ok);
  assert.equal(s.endPage, 2);
  assert.ok(applyAction(c, idx, s, 'tv', { a: 'pin', ev: 'ev_car' }).error, 'הטלוויזיה עדיין תצוגה בלבד');
});

test('ניסוח האשמה: הטלפון השני והטלוויזיה רואים מי מנסח, ודחייה מחזירה למגיש', () => {
  const { s, act, view } = mk();
  assert.ok(act('victim', { a: 'drafting', on: true }).silent, 'לא לפני המערכה האחרונה');
  for (let i = 0; i < 2; i++) {
    act('victim', { a: 'vote', on: true });
    act('police', { a: 'vote', on: true });
    act('police', { a: 'resume' });
  }
  assert.ok(act('victim', { a: 'drafting', on: true }).ok);
  assert.equal(view('police').drafting, 'victim');
  assert.equal(view('tv').drafting, 'victim');
  assert.equal(buildView('tv', c, idx, s, { tv: true, victim: false, police: true }).drafting, null, 'טלפון שהתנתק לא מנסח');
  assert.ok(act('victim', { a: 'drafting', on: true }).silent);
  act('police', { a: 'drafting', on: false });
  assert.equal(s.drafting, 'victim', 'רק המנסח מכבה');
  tick(c, s, 3600000);
  for (const ev of ['ev_door', 'ev_car']) act('victim', { a: 'pin', ev });
  const sol = c.solution;
  assert.ok(act('victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof: { culprit: ['ev_car'], motive: ['ev_car'], method: ['ev_door'] } }).ok);
  assert.equal(s.drafting, null, 'הגשה מסיימת את הניסוח');
  act('police', { a: 'reject' });
  const n = view('victim').notifs.at(-1);
  assert.equal(n.title, 'הטלפון השני רוצה לחקור עוד. דברו');
  assert.deepEqual(n.open, { app: 'panel', tab: 'act' });
  assert.deepEqual(view('victim').rejected, { by: 'police' });
});

test('רמז: שני הטלפונים מקבלים התראה, עם הטלפון שהרמז נוגע אליו', () => {
  const { act, view } = mk();
  assert.ok(act('police', { a: 'hint', suspect: 's1' }).ok);
  for (const r of ['victim', 'police']) {
    const n = view(r).notifs.at(-1);
    assert.equal(n.icon, '💡');
    assert.deepEqual(n.open, { app: 'panel', tab: 'hints' });
    assert.ok(n.body.includes('הטלפון של הקורבן'), 'הרמז מתויג לטלפון של הקורבן');
  }
  assert.equal(view('police').hints[0].phone, 'victim');
  // רמה עם phone משלה גוברת על הנושא
  const c2 = structuredClone(c);
  c2.hints[0].levels[0] = { text: c2.hints[0].levels[0], phone: 'police' };
  const t = mk(c2, buildIndex(c2));
  t.act('victim', { a: 'hint', suspect: 's1' });
  assert.equal(t.view('victim').hints[0].phone, 'police');
  assert.equal(validateCase(c2).errors.length, 0);
  c2.hints[0].phone = 'tv';
  assert.ok(validateCase(c2).errors.some((e) => e.includes('phone')), 'הוולידטור דוחה phone לא מוכר');
});

test('תוכן שנחשף באמצע מערכה בגלל דגל מקבל התראה (כשאין לו התראה אחרת)', () => {
  const c2 = structuredClone(c);
  const f = c2.victim.chats.flatMap((ch) => ch.messages).find((m) => m.recover);
  f.recover.requires = { all: ['asked:q11'] }; // שאלה בתיק המשטרה משחזרת הודעה בטלפון של הקורבן
  const t = mk(c2, buildIndex(c2));
  const before = t.view('victim').notifs.length;
  assert.ok(t.act('police', { a: 'ask', q: 'q11' }).ok);
  const ns = t.view('victim').notifs;
  assert.equal(ns.length, before + 1);
  assert.equal(ns.at(-1).icon, '♻️');
  assert.equal(ns.at(-1).open.app, 'chat');
  assert.equal(t.view('police').notifs.filter((n) => n.icon === '♻️').length, 0, 'רק לטלפון שמחזיק את ההודעה');
  // אירוע עם התראה משלו לא מקבל התראה כפולה
  const t2 = mk();
  const n0 = t2.view('victim').notifs.length;
  tick(c, t2.s, 60000); // e_neighbor (עם כותרת) יורה
  assert.equal(t2.view('victim').notifs.length, n0 + 1);
});

test('הטלוויזיה מדווחת על הקול, והטלפונים רואים את זה', () => {
  const { s, view } = mk();
  assert.deepEqual(view('victim').tv, { sound: null, voice: null });
  assert.ok(applyAction(c, idx, s, 'tv', { a: 'tvstatus', sound: true, voice: false }).ok);
  assert.ok(applyAction(c, idx, s, 'tv', { a: 'tvstatus', sound: true, voice: false }).silent, 'בלי שינוי: בלי שידור');
  assert.deepEqual(view('police').tv, { sound: true, voice: false });
  assert.deepEqual(adminExtras(s).tv, { sound: true, voice: false });
});

test('מצב שמור ישן (בלי השדות החדשים) ממשיך לעבוד', () => {
  const { s } = mk();
  for (const k of ['endPage', 'tv', 'tvCmd', 'drafting', 'holding', 'rejected', 'stats', 'wall', 'lastKind']) delete s[k];
  assert.ok(applyAction(c, idx, s, 'victim', { a: 'pin', ev: 'ev_car' }).ok);
  assert.ok(buildView('tv', c, idx, s, PRESENT).recap);
  assert.equal(s.stats.victim.pins, 1);
});
