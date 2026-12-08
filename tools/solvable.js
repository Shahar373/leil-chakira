#!/usr/bin/env node
// בדיקת פתירות. שימוש: node tools/solvable.js [caseId ...]   (ברירת מחדל: כל התיקים)
// הפלט לא חושף תוכן: רק PASS/FAIL, מונים ומזהים אטומים.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listCases } from '../server/caseLoader.js';
import { validateCaseDir } from './lib/validate.js';
import { checkSolvable } from './lib/solvable.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'cases');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : listCases(root).map((c) => c.id);
let bad = 0;
for (const id of ids) {
  const v = validateCaseDir(path.join(root, id));
  if (v.errors.length) {
    bad += 1;
    console.log(`✗ ${id}: סכמה לא תקינה, הריצו קודם את validate`);
    continue;
  }
  const r = checkSolvable(v.case);
  const s = r.stats;
  console.log(
    `${r.ok ? '✓ PASS' : '✗ FAIL'} ${id}: ${s.requiredEvidence} ראיות נדרשות · ${s.reachableEvidence} ראיות ניתנות להשגה ` +
      `(לפי מערכה: ${s.evidencePerAct.join('/')}) · ${s.lies} שקרים ניתנים להפרכה · ${s.events} אירועים · ` +
      `${s.hintTopics} נושאי רמז (${s.requiredWithoutHint} ראיות נדרשות בלי רמז) · ${s.questions} שאלות, תקציב ${s.questionBudget}`,
  );
  if (!r.ok) {
    bad += 1;
    for (const p of r.problems) console.log(`    ${p}`);
  }
}
process.exit(bad ? 1 : 0);
