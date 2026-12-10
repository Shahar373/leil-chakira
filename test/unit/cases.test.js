// ולידציה ופתירות לכל התיקים. הפלט לא חושף תוכן: רק מזהים ומונים.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listCases } from '../../server/caseLoader.js';
import { validateCaseDir, validateCase } from '../../tools/lib/validate.js';
import { checkSolvable } from '../../tools/lib/solvable.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../cases');

for (const { id } of listCases(root)) {
  test(`תיק ${id}: סכמה תקינה`, () => {
    const { errors } = validateCaseDir(path.join(root, id));
    assert.equal(errors.length, 0, `${errors.length} שגיאות סכמה (הריצו npm run check לפירוט)`);
  });
  test(`תיק ${id}: פתיר`, () => {
    const v = validateCaseDir(path.join(root, id));
    const r = checkSolvable(v.case);
    assert.equal(r.problems.length, 0, `${r.problems.length} בעיות פתירות (הריצו npm run check לפירוט)`);
  });
}

const demo = () => structuredClone(validateCaseDir(path.join(root, 'demo')).case);

test('הוולידטור תופס הפניה לראיה שלא קיימת', () => {
  const c = demo();
  c.victim.chats[0].messages[4].evidence = 'ev_nope';
  assert.ok(validateCase(c).errors.length > 0);
});

test('הוולידטור תופס דגל שמפנה למזהה שלא קיים', () => {
  const c = demo();
  c.timeline[1].requires = { all: ['pin:ev_nope'] };
  assert.ok(validateCase(c).errors.length > 0);
});

test('הוולידטור תופס disprovedBy שמפנה למזהה שלא קיים', () => {
  const c = demo();
  c.timeline[0].disprovedBy = { all: ['pin:ev_nope'] };
  assert.ok(validateCase(c).errors.length > 0);
});

test('בודק הפתירות תופס ראיה נדרשת שנעולה מאחורי שאלה', () => {
  const c = demo();
  c.police.documents.find((d) => d.id === 'doc_scene').requires = { all: ['asked:q11'] };
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('ev_crumbs')));
});

test('בודק הפתירות תופס שקר שאי אפשר להפריך', () => {
  const c = demo();
  c.interrogations.suspects.s2.versions[0].claims[0].breaks = [];
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('s2v1a')));
});

test('בודק הפתירות תופס חשוד בשני מקומות בו-זמנית', () => {
  const c = demo();
  c.solution.truth.push({ suspect: 's2', day: 1, from: '01:00', to: '02:00', place: 'roof' });
  assert.ok(!checkSolvable(c).ok);
});

test('בודק הפתירות תופס הודעות לא כרונולוגיות', () => {
  const c = demo();
  c.victim.chats[0].messages[2].time = '21:00';
  assert.ok(!checkSolvable(c).ok);
});

test('בודק הפתירות תופס אשם שמתוודה', () => {
  const c = demo();
  for (const cl of c.interrogations.suspects.s3.versions[2].claims) cl.lie = false;
  assert.ok(!checkSolvable(c).ok);
});

test('בודק הפתירות תופס נעילה שהקוד שלה לא נמצא בטלפון השני', () => {
  const c = demo();
  c.victim.notes.find((n) => n.lock).lock.code = '4242';
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('n_secret')));
});

test('בודק הפתירות תופס חשוד בלי כיסוי בזמן האירוע', () => {
  const c = demo();
  c.solution.truth = c.solution.truth.filter((t) => t.suspect !== 's2');
  assert.ok(!checkSolvable(c).ok);
});

test('הוולידטור תופס שבירה שמדלגת על גרסה, וחף מפשע בלי דרך לנקות אותו', () => {
  let c = demo();
  c.interrogations.suspects.s3.versions[0].claims[1].breaks[0].to = 's3v3';
  assert.ok(validateCase(c).errors.length > 0);
  c = demo();
  c.solution.clears.pop();
  assert.ok(validateCase(c).errors.length > 0);
});

test('בודק הפתירות תופס רמז שמפנה לתוכן שעוד לא הגיע, ומקבל אותו כשהרמה מחכה לו', () => {
  const c = demo();
  const h = c.hints.find((x) => x.id === 'h_yossi');
  h.levels[1] = { text: h.levels[1], refs: ['g_door'] };
  let r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('h_yossi')));
  h.levels[1].requires = { all: ['event:e_door'] };
  r = checkSolvable(c);
  assert.ok(r.ok, r.problems.join(' | '));
});

test('הוולידטור תופס refs למזהה שלא קיים, ו-refutedBy בלי תגובה', () => {
  let c = demo();
  c.hints[0].levels[0] = { text: 'x', refs: ['nope'] };
  assert.ok(validateCase(c).errors.length > 0);
  c = demo();
  for (const v of c.interrogations.suspects.s3.versions) for (const cl of v.claims) delete cl.reactions;
  c.interrogations.suspects.s3.reactions = [];
  assert.ok(validateCase(c).errors.some((e) => e.includes('refutedBy')));
});

test('בודק הפתירות תופס תוכן שמחכה להמתנה ארוכה במשחק תקוע', () => {
  const c = demo();
  c.events.find((e) => e.id === 'e_neighbor').when = { act: 1, after: 3600 };
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('e_neighbor')));
});

test('בודק הפתירות תופס ראיה בהוכחה שמגיעה רק אחרי תחילת המערכה האחרונה', () => {
  const c = demo();
  c.events.push({ id: 'e_late', when: { act: c.meta.acts.length, after: 30 }, to: 'victim' });
  c.victim.gallery.find((g) => g.id === 'g_door').requires = { all: ['event:e_late'] };
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('ev_door')));
});
