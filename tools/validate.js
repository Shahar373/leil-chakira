#!/usr/bin/env node
// ולידטור סכמה. שימוש: node tools/validate.js [caseId ...]   (ברירת מחדל: כל התיקים)
// הפלט לא חושף תוכן: רק נתיבים, מזהים ומונים.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listCases } from '../server/caseLoader.js';
import { validateCaseDir } from './lib/validate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'cases');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : listCases(root).map((c) => c.id);
let bad = 0;
for (const id of ids) {
  const { errors, stats } = validateCaseDir(path.join(root, id));
  if (errors.length) {
    bad += 1;
    console.log(`✗ ${id}: ${errors.length} שגיאות סכמה`);
    for (const e of errors) console.log(`    ${e}`);
  } else {
    console.log(
      `✓ ${id}: סכמה תקינה · ${stats.suspects} חשודים · ${stats.evidence} ראיות · ${stats.messages} הודעות ב-${stats.chats} צ׳אטים · ` +
        `${stats.documents} מסמכים · ${stats.versions} גרסאות (${stats.lies} שקרים) · ${stats.questions} שאלות · ${stats.events} אירועים`,
    );
  }
}
process.exit(bad ? 1 : 0);
