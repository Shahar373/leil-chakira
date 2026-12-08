// בדיקת פתירות: מריצה את המנוע האמיתי על התיק ומוודאת שאפשר לפתור אותו בלי ניחוש.
// הפלט מכיל מונים ומזהים אטומים בלבד, אף פעם לא תוכן.
import { buildIndex, met } from '../../server/caseLoader.js';
import { newState, applyAction, tick } from '../../server/engine.js';

const HOUR = 3600 * 1000;

/**
 * סימולציה "חמדנית": פותחת, מסמנת ומטיחה כל מה שאפשר עד נקודת שבת, בכל מערכה.
 * strict=true: בלי לשאול אף שאלה (כך שתקציב השאלות לעולם לא יוצר מבוי סתום).
 */
function simulate(c, idx, { strict }) {
  const s = newState(c);
  const act = (role, a) => applyAction(c, idx, s, role, a);
  const nActs = c.meta.acts.length;
  const firstSeen = {}; // evidence -> מערכה שבה ניתן להשיג
  const visited = new Set();
  let wrongConfrontBlocked = false;

  const sweep = () => {
    let progress = true;
    while (progress) {
      progress = false;
      const before = Object.keys(s.flags).length;
      tick(c, s, HOUR);
      for (const it of Object.values(idx.items)) {
        if (!it.visible(s)) continue;
        visited.add(it.id);
        act(it.owner, { a: 'open', id: it.id });
        if (it.evidence && !s.pinned.some((p) => p.ev === it.evidence)) {
          const r = act(it.owner, { a: 'pin', ev: it.evidence });
          if (r.ok && !(it.evidence in firstSeen)) firstSeen[it.evidence] = s.act;
        }
      }
      for (const [sid, sus] of Object.entries(c.interrogations.suspects)) {
        const cur = sus.versions[s.versions[sid]];
        if (!strict) {
          s.budgetLeft = 999;
          for (const q of [...(sus.questions || []), ...(cur.questions || [])]) {
            if (!s.asked[q.id] && met(q.requires, s)) act('police', { a: 'ask', q: q.id });
          }
        }
        // רק הטחות שמקדמות: שבירה או תגובה. הטחה נכונה אף פעם לא עולה כלום.
        for (const b of cur.breaks || []) {
          if (s.pinned.some((p) => p.ev === b.evidence)) {
            if ((s.cooldown[sid] || 0) > s.clock) wrongConfrontBlocked = true;
            act('police', { a: 'confront', suspect: sid, ev: b.evidence });
            break;
          }
        }
        for (const r of sus.reactions || []) {
          if (s.pinned.some((p) => p.ev === r.evidence) && !(`react:${sid}:${r.evidence}` in s.flags))
            act('police', { a: 'confront', suspect: sid, ev: r.evidence });
        }
      }
      if (Object.keys(s.flags).length !== before) progress = true;
    }
  };

  act('victim', { a: 'vote', on: true });
  act('police', { a: 'vote', on: true });
  sweep();
  while (s.act < nActs) {
    act('victim', { a: 'vote', on: true });
    act('police', { a: 'vote', on: true });
    sweep();
  }
  return { s, firstSeen, visited, wrongConfrontBlocked };
}

const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function checkSolvable(c) {
  const problems = [];
  const fail = (code, id) => problems.push(id ? `${code} [${id}]` : code);
  const idx = buildIndex(c);
  const nActs = c.meta.acts.length;

  const strict = simulate(c, idx, { strict: true });
  const loose = simulate(c, idx, { strict: false });

  // 1. כל ראיה נדרשת ניתנת להשגה בלי אף שאלה
  const required = new Set(Object.values(c.solution.proof).flat());
  for (const ev of required) if (!(ev in strict.firstSeen)) fail('ראיה נדרשת לא ניתנת להשגה', ev);

  // 2. אין תוכן יתום: כל פריט ניתן להגעה (עם שאלות)
  for (const id of Object.keys(idx.items)) if (!loose.visited.has(id)) fail('פריט לא ניתן להגעה', id);
  for (const e of c.evidence) if (!(e.id in loose.firstSeen)) fail('ראיה לא ניתנת להשגה', e.id);

  // 3. כל שקר ניתן להפרכה בראיה שאפשר להשיג בלי שאלות
  let lies = 0;
  for (const [sid, sus] of Object.entries(c.interrogations.suspects)) {
    let anyLie = false;
    for (const v of sus.versions) {
      if (!v.lie) continue;
      lies += 1;
      anyLie = true;
      const refuters = [...(v.breaks || []).map((b) => b.evidence), ...(v.refutedBy || [])];
      if (!refuters.some((ev) => ev in strict.firstSeen)) fail('שקר שלא ניתן להפרכה', v.id);
    }
    if (!anyLie) fail('חשוד שלא משקר בכלום', sid);
    // כל הגרסאות נחשפות במסלול בלי שאלות
    for (const v of sus.versions) if (!(`ver:${v.id}` in strict.s.flags)) fail('גרסה לא ניתנת להגעה', v.id);
    const lastV = sus.versions[sus.versions.length - 1];
    if (lastV.lie && !(lastV.refutedBy || []).length) fail('גרסה אחרונה שקרית בלי הפרכה', lastV.id);
  }

  // 4. אין מבוי סתום: המשחק מגיע למערכה האחרונה, והאשמה נכונה מסיימת בסיום המושלם
  if (strict.s.act !== nActs) fail('לא ניתן להגיע למערכה האחרונה');
  {
    const s = strict.s;
    const sol = c.solution;
    const r1 = applyAction(c, idx, s, 'victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method });
    const r2 = applyAction(c, idx, s, 'police', { a: 'approve' });
    if (!r1.ok || !r2.ok || s.phase !== 'ended') fail('לא ניתן להשלים האשמה');
    else if (s.result.score !== 3) fail('האשמה נכונה לא מקבלת ניקוד מלא');
    const endings = c.epilogue.endings;
    const pick = (correct, score) =>
      endings.find(
        (e) => (e.when?.culprit === undefined || e.when.culprit === correct) && (e.when?.minScore === undefined || score >= e.when.minScore),
      );
    const perfect = pick(true, 3);
    const wrong = pick(false, 0);
    const partial = pick(true, 1);
    if (!perfect || !wrong || !partial) fail('חסר סיום לאחד המצבים');
    else if (new Set([perfect.id, wrong.id, partial.id]).size < 3) fail('הסיומים לא מבחינים בין רמות דיוק');
  }

  // 5. כל אירוע מתוזמן יורה
  for (const e of c.events || []) if (!strict.s.fired[e.id]) fail('אירוע שלא יורה לעולם', e.id);

  // 6. רמזים: כל ראיה נדרשת מכוסה ברמז, וכל רמז ניתן להשלמה
  const covered = new Set();
  for (const h of c.hints || []) {
    const flags = [...(h.done?.all || []), ...(h.done?.any || [])];
    if (!flags.length || !flags.every((f) => f in loose.s.flags)) fail('רמז שלא ניתן להשלים', h.id);
    for (const f of flags) {
      if (f.startsWith('pin:')) covered.add(f.slice(4));
      if (f.startsWith('ver:')) {
        // רמז על שבירת גרסה מכסה את הראיות ששוברות אליה
        for (const sus of Object.values(c.interrogations.suspects))
          for (const v of sus.versions) for (const b of v.breaks || []) if (b.to === f.slice(4)) covered.add(b.evidence);
      }
    }
  }
  let uncovered = 0;
  for (const ev of required) if (!covered.has(ev)) uncovered += 1;

  // 7. עקביות ציר הזמן
  for (const ch of c.victim.chats || []) {
    let day = 0;
    let prev = -1;
    for (const m of ch.messages || []) {
      const d = m.day !== undefined ? m.day : day;
      const t = d * 1440 + mins(m.time);
      if (t < prev) fail('הודעות לא בסדר כרונולוגי', m.id);
      prev = t;
      day = d;
    }
  }
  const bySuspect = {};
  for (const t of c.solution.truth || []) {
    const a = (t.day || 0) * 1440 + mins(t.from);
    const b = (t.day || 0) * 1440 + mins(t.to);
    if (b < a) fail('מקטע זמן הפוך בציר האמת', t.suspect);
    (bySuspect[t.suspect] ||= []).push({ a, b, place: t.place });
  }
  for (const [sid, list] of Object.entries(bySuspect)) {
    list.sort((x, y) => x.a - y.a);
    for (let i = 1; i < list.length; i++) {
      if (list[i].a < list[i - 1].b && list[i].place !== list[i - 1].place) fail('חשוד בשני מקומות בו-זמנית', sid);
    }
  }
  if (c.solution.crime) {
    const ct = (c.solution.crime.day || 0) * 1440 + mins(c.solution.crime.time);
    const at = (sid) => (bySuspect[sid] || []).filter((x) => x.a <= ct && ct <= x.b);
    if (!at(c.solution.culprit).some((x) => x.place === c.solution.crime.place)) fail('האשם לא נמצא בזירה בזמן האירוע לפי ציר האמת');
    for (const s of c.suspects) {
      if (s.id === c.solution.culprit) continue;
      if (c.solution.accomplices?.includes(s.id)) continue;
      if (at(s.id).some((x) => x.place === c.solution.crime.place)) fail('חשוד נוסף בזירה בזמן האירוע', s.id);
    }
  }
  // ציר הזמן שעל הלוח: כל רשומה נחשפת
  for (const t of c.timeline || []) if (!met(t.requires, loose.s)) fail('רשומת ציר זמן שלא נחשפת', t.id);

  const perAct = Array.from({ length: nActs }, (_, i) => Object.values(strict.firstSeen).filter((a) => a === i + 1).length);
  return {
    ok: problems.length === 0,
    problems,
    stats: {
      requiredEvidence: required.size,
      reachableEvidence: Object.keys(loose.firstSeen).length,
      evidencePerAct: perAct,
      lies,
      events: (c.events || []).length,
      hintTopics: (c.hints || []).length,
      requiredWithoutHint: uncovered,
      questions: Object.keys(idx.questions).length,
      questionBudget: (c.interrogations.budget || []).reduce((a, b) => a + b, 0),
    },
  };
}
