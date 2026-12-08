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

test('בודק הפתירות תופס ראיה נדרשת שנעולה מאחורי שאלה', () => {
  const c = demo();
  c.police.documents[1].requires = { all: ['asked:q11'] };
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('ev_crumbs')));
});

test('בודק הפתירות תופס שקר שאי אפשר להפריך', () => {
  const c = demo();
  c.interrogations.suspects.s2.versions[0].breaks = [];
  const r = checkSolvable(c);
  assert.ok(!r.ok && r.problems.some((p) => p.includes('s2v1')));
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
