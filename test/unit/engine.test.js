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
  act(s, 'police', { a: 'resume' });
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
    assert.ok(!json.includes(c.interrogations.suspects.s3.versions[2].claims[0].text), 'גרסה שעוד לא נחשפה לא נשלחת');
  }
  assert.ok(!JSON.stringify(v).includes(c.victim.chats[0].messages.find((m) => m.recover).recover.text), 'הודעה מחוקה לא נשלחת לפני שחזור');
  assert.ok(!p.file.documents.some((d) => d.id === 'doc_flyer'), 'מסמך של מערכה 2 נעול במערכה 1');
  const locked = v.phone.notes.find((n) => n.id === 'n_secret');
  assert.ok(locked.lock && locked.body === undefined, 'פתק נעול נשלח בלי התוכן');
  assert.ok(!JSON.stringify(v).includes('1987'), 'קוד הנעילה לא נשלח לטלפון הנעול');
});

test('סימון ראיה: רק מהטלפון שמחזיק אותה, ומופיע אצל כולם', () => {
  const s = started();
  assert.ok(act(s, 'police', { a: 'pin', ev: 'ev_car' }).error);
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_car' }).ok);
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_door' }).error, 'ראיה נעולה לא ניתנת לסימון');
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'x_f2' }).ok, 'כל הודעה ניתנת לסימון, לא רק ראיות מוגדרות');
  act(s, 'victim', { a: 'unpin', ev: 'x_f2' });
  for (const role of ['tv', 'victim', 'police']) {
    assert.deepEqual(buildView(role, c, idx, s, PRESENT).pinned.map((p) => p.id), [idx.ev.ev_car.pub], 'מזהה ציבורי, לא המזהה הפנימי');
  }
  assert.ok(act(s, 'police', { a: 'link', ev: 'ev_car', suspect: 's1' }).ok);
  assert.equal(buildView('tv', c, idx, s, PRESENT).pinned[0].link, 's1');
  assert.equal(buildView('tv', c, idx, s, PRESENT).timeline.length, 3);
});

test('הלוח מוגבל במקום לכל טלפון', () => {
  const s = started();
  const ids = ['x_f1', 'x_f2', 'x_f3', 'x_f4', 'ev_car', 'x_f6'];
  for (const ev of ids) assert.ok(act(s, 'victim', { a: 'pin', ev }).ok);
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_story' }).error, 'הלוח מלא');
  assert.ok(act(s, 'police', { a: 'pin', ev: 'ev_crumbs' }).ok, 'לטלפון השני יש מקומות משלו');
  act(s, 'victim', { a: 'unpin', ev: 'x_f1' });
  assert.ok(act(s, 'victim', { a: 'pin', ev: 'ev_story' }).ok);
});

test('הטחה: צריך לבחור את המשפט הנכון. נכונה שוברת, שגויה עולה שאלה', () => {
  const s = started();
  act(s, 'victim', { a: 'pin', ev: 'ev_car' });
  act(s, 'victim', { a: 'pin', ev: 'ev_story' });
  const go = (claim, ev, role = 'police') => act(s, role, { a: 'confront', suspect: 's1', claim, ev });
  assert.ok(go('s1v1b', 'ev_car', 'victim').error, 'רק תיק המשטרה חוקר');
  assert.ok(go('s1v1b', 'ev_crumbs').error, 'ראיה שלא על הלוח');
  assert.ok(go('s2v1a', 'ev_car').error, 'משפט של חשוד אחר');
  const b0 = s.budgetLeft;
  assert.ok(go('s1v1a', 'ev_car').ok, 'ראיה נכונה במשפט הלא נכון היא הטחה שגויה');
  assert.equal(s.versions.s1, 0);
  assert.equal(s.budgetLeft, b0 - 1);
  assert.ok(go('s1v1b', 'ev_car').ok);
  assert.equal(s.versions.s1, 1);
  assert.equal(s.budgetLeft, b0 - 1, 'הטחה נכונה לא עולה כלום');
  assert.ok('ver:s1v2' in s.flags && 'broke:s1v1b' in s.flags);
  const sus = buildView('police', c, idx, s, PRESENT).file.suspects.find((x) => x.id === 's1');
  assert.equal(sus.transcript.at(-1).current, true);
  assert.equal(sus.claims.length, 2);
  assert.deepEqual(buildView('tv', c, idx, s, PRESENT).statements.s1.length, 2, 'הגרסה הנוכחית גלויה גם בטלוויזיה');
});

test('כשתקציב השאלות ריק, הטחה שגויה משתיקה את החשוד, וזה חולף', () => {
  const s = started();
  act(s, 'victim', { a: 'pin', ev: 'ev_story' });
  s.budgetLeft = 0;
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_story' }).ok);
  assert.ok(s.cooldown.s1 > s.clock);
  act(s, 'victim', { a: 'pin', ev: 'ev_car' });
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_car' }).error);
  tick(c, s, c.interrogations.cooldownSec * 1000 + 1);
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_car' }).ok);
  assert.equal(s.versions.s1, 1);
});

test('ראיה נכונה שהוטחה מוקדם מדי לא עולה כלום', () => {
  const s = started();
  act(s, 'police', { a: 'pin', ev: 'ev_crumbs' });
  const b0 = s.budgetLeft;
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's3', claim: 's3v1b', ev: 'ev_crumbs' }).ok);
  assert.equal(s.budgetLeft, b0);
  assert.equal(s.versions.s3, 0);
  assert.equal(buildView('police', c, idx, s, PRESENT).file.suspects.find((x) => x.id === 's3').transcript.at(-1).r, 'early');
});

test('נעילה: קוד שגוי לא פותח, קוד נכון פותח, ויותר מדי ניסיונות חוסמים לדקה', () => {
  const s = started();
  const un = (code, role = 'victim') => act(s, role, { a: 'unlock', id: 'n_secret', code });
  assert.ok(un('1987', 'police').error, 'רק הטלפון שמחזיק את הפריט');
  un('1111'); un('2222'); un('3333');
  assert.ok(un('1987').error, 'חסום אחרי 3 ניסיונות');
  tick(c, s, 61000);
  assert.ok(un(' 19-87 ').ok, 'רווחים ומקפים לא משנים');
  const n = buildView('victim', c, idx, s, PRESENT).phone.notes.find((x) => x.id === 'n_secret');
  assert.ok(n.body && !n.lock);
});

test('תקציב שאלות מוגבל ומתחדש, ושבירת גרסה לא מוחקת שאלות שלא נשאלו', () => {
  const s = started();
  act(s, 'victim', { a: 'pin', ev: 'ev_car' });
  act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_car' });
  assert.ok(act(s, 'police', { a: 'ask', q: 'q11' }).ok, 'שאלה מהגרסה הקודמת עדיין זמינה');
  assert.ok(act(s, 'police', { a: 'ask', q: 'q12' }).ok);
  assert.ok(act(s, 'police', { a: 'ask', q: 'q21' }).ok);
  assert.equal(s.budgetLeft, 0);
  assert.ok(act(s, 'police', { a: 'ask', q: 'q31' }).error);
  nextAct(s);
  assert.equal(s.budgetLeft, c.interrogations.budget[1]);
});

test('הודעות שלא נקראו נספרות לפי הודעה, והודעה ששוחזרה נספרת מחדש', () => {
  const s = started();
  const fam = () => buildView('victim', c, idx, s, PRESENT).phone.chats.find((x) => x.id === 'c_family');
  const all = fam().messages.map((m) => m.key);
  assert.equal(fam().unread, all.length - 1, 'מציין של הודעה מחוקה לא נספר');
  assert.ok(act(s, 'victim', { a: 'seen', ids: all }).ok);
  assert.equal(fam().unread, 0);
  assert.ok(act(s, 'victim', { a: 'seen', ids: all }).silent, 'סימון חוזר לא משדר כלום');
  nextAct(s);
  assert.equal(fam().unread, 1, 'ההודעה המחוקה שוחזרה במערכה 2');
  assert.ok(fam().messages.find((m) => m.isNew).recovered);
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
  act(s, 'victim', { a: 'hint', suspect: 's1' });
  let h = buildView('police', c, idx, s, PRESENT).hints;
  assert.equal(h.length, 1);
  assert.equal(h[0].levels.length, 1);
  act(s, 'police', { a: 'hint', suspect: 's1' });
  h = buildView('police', c, idx, s, PRESENT).hints;
  assert.equal(h[0].levels.length, 2);
  assert.ok(act(s, 'police', { a: 'hint', suspect: 's1' }).error, 'אין עוד רמזים על החשוד הזה');
  act(s, 'police', { a: 'hint' });
  assert.equal(buildView('police', c, idx, s, PRESENT).hints.length, 2, 'בלי נושא: הרמז הבא בתור');
});

test('האשמה: מערכה אחרונה, ראיות מוצמדות, אישור הטלפון השני, וסיום לפי הדיוק וההוכחות', () => {
  const sol = c.solution;
  const run = (over = {}, proofOver = {}) => {
    const s = started();
    nextAct(s);
    nextAct(s);
    tick(c, s, 3600000);
    assert.equal(s.act, 3);
    assert.ok(act(s, 'victim', { a: 'vote', on: true }).error);
    for (const ev of ['ev_door', 'ev_story', 'ev_car']) act(s, 'victim', { a: 'pin', ev });
    for (const ev of ['ev_flyer', 'ev_crumbs']) act(s, 'police', { a: 'pin', ev });
    const base = { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method };
    assert.ok(act(s, 'victim', base).error, 'חייבים להצמיד ראיות');
    assert.ok(act(s, 'victim', { ...base, proof: { culprit: ['ev_recipe'], motive: ['ev_flyer'], method: ['ev_crumbs'] } }).error, 'רק ראיות מהלוח');
    const proof = { culprit: ['ev_door'], motive: ['ev_flyer'], method: ['ev_crumbs'], ...proofOver };
    assert.ok(act(s, 'victim', { ...base, ...over, proof }).ok);
    assert.equal(buildView('police', c, idx, s, PRESENT).notifs.at(-1).open.app, 'panel', 'הטלפון השני מקבל התראה');
    assert.ok(act(s, 'victim', { a: 'approve' }).error, 'המציע לא מאשר לעצמו');
    assert.ok(act(s, 'police', { a: 'approve' }).ok);
    assert.equal(s.phase, 'ended');
    return buildView('tv', c, idx, s, PRESENT).result;
  };
  const perfect = run();
  assert.equal(perfect.score, 3);
  assert.equal(perfect.proofScore, 3);
  const lucky = run({}, { culprit: ['ev_car'], method: ['ev_story'] });
  assert.equal(lucky.score, 3);
  assert.equal(lucky.proofScore, 1);
  const otherMotive = c.meta.accusation.motives.find((m) => m.id !== sol.motive).id;
  const partial = run({ motive: otherMotive });
  assert.equal(partial.score, 2);
  const wrong = run({ culprit: c.suspects.find((x) => x.id !== sol.culprit).id });
  assert.equal(wrong.correct.culprit, false);
  assert.equal(new Set([perfect, lucky, partial, wrong].map((r) => r.ending.title)).size, 4);
  assert.ok(perfect.reveal && perfect.secrets.length === c.suspects.length && perfect.truth.proof.culprit.length);
});

test('רשומת ציר זמן שהופרכה נשארת על הציר, מסומנת disproved ולא כטענה', () => {
  const c2 = structuredClone(c);
  const t = c2.timeline.find((x) => x.id === 'tl1');
  t.kind = 'claim';
  t.disprovedBy = { all: ['pin:ev_car'] };
  const idx2 = buildIndex(c2);
  const s = newState(c2);
  applyAction(c2, idx2, s, 'victim', { a: 'vote', on: true });
  applyAction(c2, idx2, s, 'police', { a: 'vote', on: true });
  const row = () => buildView('tv', c2, idx2, s, PRESENT).timeline.find((x) => x.id === 'tl1');
  assert.equal(row().claim, true);
  assert.equal(row().disproved, undefined);
  assert.ok(applyAction(c2, idx2, s, 'victim', { a: 'pin', ev: 'ev_car' }).ok);
  assert.equal(row().disproved, true);
  assert.equal(row().claim, undefined, 'רשומה שהופרכה כבר לא מוצגת כטענה פתוחה');
});

test('הטחה ״קרוב״: ראיה מאותו צ׳אט כמו הראיה שסותרת את המשפט לא עולה שאלה', () => {
  const s = started();
  act(s, 'victim', { a: 'pin', ev: 'x_f2' });
  act(s, 'victim', { a: 'pin', ev: 'ev_story' });
  const b0 = s.budgetLeft;
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'x_f2' }).ok);
  assert.equal(s.budgetLeft, b0, 'אותו צ׳אט כמו הראיה השוברת: חינם');
  assert.equal(s.versions.s1, 0, 'וזה לא שובר את הגרסה');
  const last = () => buildView('police', c, idx, s, PRESENT).file.suspects.find((x) => x.id === 's1').transcript.at(-1);
  assert.equal(last().r, 'close');
  assert.ok(last().text, 'יש שורת תגובה גם בלי טקסט ייעודי');
  assert.equal(buildView('tv', c, idx, s, PRESENT).interro.s1.c.r, 'close');
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1a', ev: 'x_f2' }).ok);
  assert.equal(last().r, 'miss', 'משפט שאין לו ראיה סותרת מהמקור הזה: הטחה שגויה');
  assert.equal(s.budgetLeft, b0 - 1);
  assert.ok(act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_story' }).ok);
  assert.equal(last().r, 'miss', 'צ׳אט אחר: הטחה שגויה');
});

test('תגובה למשפט מסוים קודמת לתגובה הכללית, ולא עולה שאלה', () => {
  const c2 = structuredClone(c);
  c2.interrogations.suspects.s1.versions[0].claims[1].reactions = [{ evidence: 'ev_story', text: 'תגובה למשפט' }];
  c2.interrogations.suspects.s1.reactions = [{ evidence: 'ev_story', text: 'תגובה כללית' }];
  const idx2 = buildIndex(c2);
  const s = newState(c2);
  applyAction(c2, idx2, s, 'victim', { a: 'vote', on: true });
  applyAction(c2, idx2, s, 'police', { a: 'vote', on: true });
  applyAction(c2, idx2, s, 'victim', { a: 'pin', ev: 'ev_story' });
  const b0 = s.budgetLeft;
  const say = () => buildView('police', c2, idx2, s, PRESENT).file.suspects.find((x) => x.id === 's1').transcript.at(-1);
  applyAction(c2, idx2, s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1b', ev: 'ev_story' });
  assert.deepEqual([say().r, say().text], ['react', 'תגובה למשפט']);
  applyAction(c2, idx2, s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1a', ev: 'ev_story' });
  assert.deepEqual([say().r, say().text], ['react', 'תגובה כללית']);
  assert.equal(s.budgetLeft, b0);
  assert.ok('react:s1:ev_story' in s.flags);
});

test('רמת רמז לא ניתנת לפני שהתוכן שהיא מזכירה הגיע', () => {
  const c2 = structuredClone(c);
  const h = c2.hints.find((x) => x.id === 'h_yossi');
  h.levels[1] = { text: h.levels[1], refs: ['g_door'] }; // תמונה שמגיעה באירוע במערכה 2
  const idx2 = buildIndex(c2);
  const s = newState(c2);
  const a2 = (role, a) => applyAction(c2, idx2, s, role, a);
  a2('victim', { a: 'vote', on: true });
  a2('police', { a: 'vote', on: true });
  assert.ok(a2('victim', { a: 'hint', suspect: 's1' }).ok);
  assert.ok(a2('victim', { a: 'hint', suspect: 's1' }).error, 'הרמה הבאה מחכה לתמונה');
  a2('victim', { a: 'vote', on: true });
  a2('police', { a: 'vote', on: true });
  a2('victim', { a: 'resume' });
  tick(c2, s, 60000);
  assert.ok(a2('victim', { a: 'hint', suspect: 's1' }).ok);
  const hv = buildView('police', c2, idx2, s, PRESENT).hints.find((x) => x.id === 'h_yossi');
  assert.equal(typeof hv.levels[1], 'string', 'הטלפון מקבל טקסט בלבד');
});

test('אירוע עם טריגרים חלופיים יורה לפי המוקדם: התקדמות או גיבוי מתוזמן', () => {
  const c2 = structuredClone(c);
  c2.events.find((e) => e.id === 'e_neighbor').when = { any: [{ flag: 'pin:ev_car', after: 5 }, { act: 1, after: 600 }] };
  const idx2 = buildIndex(c2);
  const mk = () => {
    const s = newState(c2);
    applyAction(c2, idx2, s, 'victim', { a: 'vote', on: true });
    applyAction(c2, idx2, s, 'police', { a: 'vote', on: true });
    return s;
  };
  const fast = mk();
  tick(c2, fast, 60000);
  assert.ok(!fast.fired.e_neighbor);
  applyAction(c2, idx2, fast, 'victim', { a: 'pin', ev: 'ev_car' });
  tick(c2, fast, 6000);
  assert.ok(fast.fired.e_neighbor, 'התקדמות מקדימה את האירוע');
  const slow = mk();
  tick(c2, slow, 599000);
  assert.ok(!slow.fired.e_neighbor);
  tick(c2, slow, 2000);
  assert.ok(slow.fired.e_neighbor, 'הגיבוי המתוזמן יורה גם בלי התקדמות');
});

test('גודל הלוח לפי התיק: boardSlots נשלח לכל הטלפונים', () => {
  const s = started();
  assert.equal(buildView('police', c, idx, s, PRESENT).boardSlots, c.meta.boardSlots ?? 10);
});

test('ראיה מוגדרת ופריט רגיל נראים אותו דבר: מזהה ציבורי אחיד וכותרת באותה שיטה', () => {
  const s = started();
  const vic = () => buildView('victim', c, idx, s, PRESENT);
  const msg = (id) => vic().phone.chats.flatMap((ch) => ch.messages).find((m) => m.id === id);
  const a = msg('f5').pin.id; // הודעה שיש לה ראיה מוגדרת
  const b = msg('f2').pin.id; // הודעה רגילה
  assert.match(a, /^p[0-9a-f]{10}$/);
  assert.match(b, /^p[0-9a-f]{10}$/);
  assert.ok(act(s, 'victim', { a: 'pin', ev: a }).ok, 'הלקוח שולח את המזהה הציבורי');
  assert.ok(act(s, 'victim', { a: 'pin', ev: b }).ok);
  act(s, 'police', { a: 'pin', ev: idx.ev.ev_crumbs.pub });
  for (const role of ['victim', 'police', 'tv']) {
    const json = JSON.stringify(buildView(role, c, idx, s, PRESENT));
    assert.ok(!/"(ev_|x_)[A-Za-z0-9_]+"/.test(json) && !/\b(ev|x)_[a-z0-9]+\b/.test(json), `אין מזהה פנימי של ראיה בתצוגה של ${role}`);
    const rest = JSON.stringify({ ...c, evidence: [] });
    for (const e of c.evidence) {
      if (rest.includes(e.title)) continue; // טקסט שמופיע גם בתוכן עצמו (למשל בציר הזמן)
      assert.ok(!json.includes(`"${e.title}"`), 'כותרת הכתיבה של ראיה מוגדרת לא מוצגת');
    }
  }
  const [pa, pb] = buildView('tv', c, idx, s, PRESENT).pinned;
  assert.equal(pa.title, msg('f5').text.replace(/\s+/g, ' ').trim().slice(0, 60).replace(/.$/, (ch) => (msg('f5').text.length > 60 ? '…' : ch)), 'כותרת = טקסט ההודעה, כמו לכל הודעה');
  assert.ok(pa.sub && pb.sub, 'לשתיהן שורת מקור');
  assert.equal(pa.detail, undefined);
});

test('אזהרת מעבר מערכה סופרת פריטים חדשים שלא נפתחו בכל טלפון', () => {
  const s = started();
  const u0 = buildView('tv', c, idx, s, PRESENT).unreadNew;
  assert.deepEqual(u0, { victim: 0, police: 0 }, 'מה שהיה בפתיחה לא נספר');
  nextAct(s);
  const u1 = buildView('victim', c, idx, s, PRESENT).unreadNew;
  assert.ok(u1.victim + u1.police > 0, 'פריטי המערכה החדשה נספרים');
  for (const role of ['victim', 'police']) {
    const v = buildView(role, c, idx, s, PRESENT);
    const keys = role === 'victim'
      ? [...v.phone.chats.flatMap((ch) => ch.messages.map((m) => m.key)), ...v.phone.gallery.map((g) => g.key), ...v.phone.notes.map((n) => n.key)]
      : v.file.documents.map((d) => d.key);
    act(s, role, { a: 'seen', ids: keys });
  }
  assert.deepEqual(buildView('police', c, idx, s, PRESENT).unreadNew, { victim: 0, police: 0 }, 'אחרי פתיחה האזהרה נעלמת');
});

test('נעילה: התצוגה סופרת ניסיונות שנשארו לפני החסימה, וקוד שגוי לא שולח טוסט', () => {
  const s = started();
  const lock = () => buildView('victim', c, idx, s, PRESENT).phone.notes.find((x) => x.id === 'n_secret').lock;
  assert.equal(lock().left, 3);
  const r = act(s, 'victim', { a: 'unlock', id: 'n_secret', code: '1111' });
  assert.ok(r.ok && !r.toast, 'השגיאה מוצגת במסך הנעילה, לא כטוסט');
  assert.equal(lock().tries, 1);
  assert.equal(lock().left, 2);
  act(s, 'victim', { a: 'unlock', id: 'n_secret', code: '2222' });
  act(s, 'victim', { a: 'unlock', id: 'n_secret', code: '3333' });
  assert.ok(lock().until > s.clock);
  assert.equal(lock().left, 3, 'אחרי החסימה: שוב שלושה ניסיונות');
});

test('הטחה שגויה: התמליל אומר כמה שאלות נשארו, או שהחשוד השתתק', () => {
  const s = started();
  act(s, 'victim', { a: 'pin', ev: 'ev_car' });
  act(s, 'victim', { a: 'pin', ev: 'ev_story' });
  const b0 = s.budgetLeft;
  act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1a', ev: 'ev_car' });
  const last = () => buildView('police', c, idx, s, PRESENT).file.suspects.find((x) => x.id === 's1').transcript.at(-1);
  assert.equal(last().r, 'miss');
  assert.equal(last().left, b0 - 1);
  assert.equal(last().mute, undefined);
  s.budgetLeft = 0;
  act(s, 'police', { a: 'confront', suspect: 's1', claim: 's1v1a', ev: 'ev_story' });
  assert.equal(last().r, 'miss');
  assert.equal(last().mute, true);
  assert.equal(last().left, undefined);
});
