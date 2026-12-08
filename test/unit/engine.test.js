// בדיקות יחידה למנוע, על תיק ההדגמה בלבד.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCase, buildIndex } from '../../server/caseLoader.js';
import { newState, applyAction, tick } from '../../server/engine.js';
import { buildView } from '../../server/views.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../cases/demo');
const c = loadCase(dir);
const idx = buildIndex(c);
const PRESENT = { tv: true, victim: true, police: true };

function started() {
  const s = newState(c);
  applyAction(c, idx, s, 'victim', { a: 'vote', on: true });
  applyAction(c, idx, s, 'police', { a: 'vote', on: true });
  return s;
}
const act = (s, role, a) => applyAction(c, idx, s, role, a);
const nextAct = (s) => {
  act(s, 'victim', { a: 'vote', on: true });
  act(s, 'police', { a: 'vote', on: true });
};

test('המשחק מתחיל רק כששני הטלפונים מוכנים', () => {
  const s = newState(c);
  act(s, 'victim', { a: 'vote', on: true });
  assert.equal(s.phase, 'lobby');
  assert.ok(act(s, 'tv', { a: 'vote', on: true }).error);
  act(s, 'police', { a: 'vote', on: true });
  assert.equal(s.phase, 'play');
  assert.equal(s.act, 1);
  assert.equal(s.budgetLeft, c.interrogations.budget[0]);
});

test('כל טלפון רואה רק את התוכן שלו, והפתרון לא נשלח לפני הסיום', () => {
  const s = started();
  const v = buildView('victim', c, idx, s, PRESENT);
  const p = buildView('police', c, idx, s, PRESENT);
  const t = buildView('tv', c, idx, s, PRESENT);
  assert.ok(v.phone && !v.file);
  assert.ok(p.file && !p.phone);
  assert.ok(!t.phone && !t.file);
  for (const view of [v, p, t]) {
    const json = JSON.stringify(view);
    assert.equal(view.result, null);
    assert.ok(!json.includes(c.epilogue.reveal));
    assert.ok(!json.includes('"lie"'));
    assert.ok(!json.includes(c.interrogations.suspects.s3.versions[2].statement), 'גרסה שעוד לא נחשפה לא נשלחת');
  }
  assert.ok(!JSON.stringify(v).includes(c.victim.chats[0].messages[6].recover.text), 'הודעה מחוקה לא נשלחת לפני שחזור');
  assert.ok(!p.file.documents.some((d) => d.id === 'doc_flyer'), 'מסמך של מערכה 2 נעול במערכה 1');
});

test('סימון ראיה: רק מהטלפון שמחזיק אותה, ומופיע אצל כולם', () => {
  const s = started();
  assert.ok(act(s, 'police', { a: 'pin', ev: 'ev_car' }).error);
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_car' }).ok);
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_door' }).error, 'ראיה נעולה לא ניתנת לסימון');
  for (const role of ['tv', 'victim', 'police']) {
    assert.deepEqual(buildView(role, c, idx, s, PRESENT).pinned.map((p) => p.id), ['ev_car']);
  }
  assert.ok(act(s, 'police', { a: 'link', ev: 'ev_car', suspect: 's1' }).ok);
  assert.equal(buildView('tv', c, idx, s, PRESENT).pinned[0].link, 's1');
  assert.equal(buildView('tv', c, idx, s, PRESENT).timeline.length, 3);
});

test('הטחת ראיה: נכונה שוברת גרסה, שגויה משתיקה את החשוד', () => {
  const s = started();
  act(s, 'victim', { a: 'pin', ev: 'ev_car' });
  act(s, 'victim', { a: 'pin', ev: 'ev_story' });
  assert.ok(act(s, 'victim', { a: 'confront', suspect: 's1', ev: 'ev_car' }).error, 'רק תיק המשטרה חוקר');
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', ev: 'ev_crumbs' }).error, 'ראיה שלא על הלוח');
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', ev: 'ev_story' }).ok);
  assert.equal(s.versions.s1, 0);
  assert.ok(s.cooldown.s1 > s.clock);
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', ev: 'ev_car' }).error, 'בזמן השתקה');
  tick(c, s, c.interrogations.cooldownSec * 1000 + 1);
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', ev: 'ev_car' }).ok);
  assert.equal(s.versions.s1, 1);
  assert.ok('ver:s1v2' in s.flags);
  const sus = buildView('police', c, idx, s, PRESENT).file.suspects.find((x) => x.id === 's1');
  assert.equal(sus.transcript.at(-1).current, true);
});

test('תקציב שאלות מוגבל ומתחדש במערכה הבאה', () => {
  const s = started();
  assert.ok(act(s, 'police', { a: 'ask', q: 'q11' }).ok);
  assert.ok(act(s, 'police', { a: 'ask', q: 'q12' }).ok);
  assert.ok(act(s, 'police', { a: 'ask', q: 'q21' }).ok);
  assert.equal(s.budgetLeft, 0);
  assert.ok(act(s, 'police', { a: 'ask', q: 'q31' }).error);
  nextAct(s);
  assert.equal(s.budgetLeft, c.interrogations.budget[1]);
});

test('אירועים מתוזמנים: יורים בזמן, נעצרים בהשהיה, מגיעים רק לטלפון הנכון', () => {
  const s = started();
  tick(c, s, 39000);
  assert.equal(s.notifs.length, 0);
  act(s, 'police', { a: 'pause', on: true });
  assert.equal(tick(c, s, 60000), false);
  assert.equal(s.notifs.length, 0);
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_car' }).error, 'אין פעולות בהשהיה');
  act(s, 'victim', { a: 'pause', on: false });
  assert.equal(tick(c, s, 2000), true);
  assert.equal(buildView('victim', c, idx, s, PRESENT).notifs.length, 1);
  assert.equal(buildView('police', c, idx, s, PRESENT).notifs.length, 0);
  assert.ok(buildView('victim', c, idx, s, PRESENT).phone.chats.some((ch) => ch.id === 'c_tzipora'));
});

test('רמזים מדורגים: עדין ואז ברור, ונעלמים כשהנושא נפתר', () => {
  const s = started();
  act(s, 'victim', { a: 'hint' });
  let h = buildView('police', c, idx, s, PRESENT).hints;
  assert.equal(h.length, 1);
  assert.equal(h[0].levels.length, 1);
  act(s, 'police', { a: 'hint' });
  h = buildView('police', c, idx, s, PRESENT).hints;
  assert.equal(h[0].levels.length, 2);
  act(s, 'police', { a: 'hint' });
  assert.equal(buildView('police', c, idx, s, PRESENT).hints.length, 2, 'עובר לנושא הבא');
});

test('האשמה: רק במערכה האחרונה, רק באישור הטלפון השני, והסיום לפי הדיוק', () => {
  const good = { a: 'propose', culprit: c.solution.culprit, motive: c.solution.motive, method: c.solution.method };
  const run = (prop) => {
    const s = started();
    assert.ok(act(s, 'victim', prop).error, 'לא במערכה 1');
    nextAct(s);
    nextAct(s);
    assert.equal(s.act, 3);
    assert.ok(act(s, 'victim', { a: 'vote', on: true }).error);
    assert.ok(act(s, 'victim', prop).ok);
    assert.ok(act(s, 'victim', { a: 'approve' }).error, 'המציע לא מאשר לעצמו');
    assert.ok(act(s, 'police', { a: 'approve' }).ok);
    assert.equal(s.phase, 'ended');
    return buildView('tv', c, idx, s, PRESENT).result;
  };
  const perfect = run(good);
  assert.equal(perfect.score, 3);
  const otherMotive = c.meta.accusation.motives.find((m) => m.id !== c.solution.motive).id;
  const partial = run({ ...good, motive: otherMotive });
  assert.equal(partial.score, 2);
  const wrongSuspect = c.suspects.find((x) => x.id !== c.solution.culprit).id;
  const wrong = run({ ...good, culprit: wrongSuspect });
  assert.equal(wrong.correct.culprit, false);
  assert.equal(new Set([perfect.ending.title, partial.ending.title, wrong.ending.title]).size, 3);
  assert.ok(perfect.reveal && perfect.secrets.length === c.suspects.length);
});
