// בדיקת פתירות והוגנות: מריצה את המנוע האמיתי על התיק ומוודאת שאפשר לפתור אותו בלי ניחוש.
// הפלט מכיל מונים ומזהים אטומים בלבד, אף פעם לא תוכן.
import { buildIndex, met, normCode } from '../../server/caseLoader.js';
import { newState, applyAction, tick, pickEnding, askable, boardSlots } from '../../server/engine.js';

const HOUR = 3600 * 1000;

/**
 * סימולציה "חמדנית": פותחת, מסמנת ומטיחה כל מה שמקדם, עד נקודת שבת, בכל מערכה.
 * strict=true: בלי לשאול אף שאלה (כך שתקציב השאלות לעולם לא יוצר מבוי סתום).
 * הלוח בסימולציה לא מוגבל במקום; מגבלת המקומות נבדקת בנפרד.
 * zeroLast=true: במערכה האחרונה השעון לא מתקדם (רק מה שזמין מיד, בלי לחכות לאירועים מתוזמנים).
 */
function simulate(c0, { strict, zeroLast = false }) {
  const c = { ...c0, meta: { ...c0.meta, boardSlots: 9999 } };
  const idx = buildIndex(c);
  const s = newState(c);
  const act = (role, a) => applyAction(c, idx, s, role, a);
  const nActs = c.meta.acts.length;
  const firstSeen = {}; // evidence -> המערכה שבה ניתן להשיג
  const itemAct = {}; // item -> המערכה שבה נחשף
  const actReadyAt = []; // האם תנאי המוכנות של כל מערכה מתקיים בסופה
  const lockOk = {}; // נעילה -> האם הקוד נמצא בתוכן נגיש של הטלפון השני

  const sweep = () => {
    let progress = true;
    while (progress) {
      const before = Object.keys(s.flags).length + Object.keys(itemAct).length;
      tick(c, s, zeroLast && s.act === nActs ? 0 : HOUR);
      for (const it of Object.values(idx.items)) {
        // נעילות: פותחים רק אם הקוד מופיע בתוכן שכבר גלוי בטלפון השני
        if (it.lock && it.listed(s) && !(`unlock:${it.id}` in s.flags)) {
          const code = normCode(it.lock.code);
          const found = Object.values(idx.items).some((o) => o.owner !== it.owner && o.visible(s) && normCode(o.text).includes(code));
          if (found) {
            lockOk[it.id] = true;
            act(it.owner, { a: 'unlock', id: it.id, code: it.lock.code });
          } else lockOk[it.id] ??= false;
        }
        if (!it.visible(s)) continue;
        if (!(it.id in itemAct)) itemAct[it.id] = s.act;
        act(it.owner, { a: 'seen', ids: [it.id] });
        if (it.ev && !s.pinned.some((p) => p.ev === it.ev)) {
          const r = act(it.owner, { a: 'pin', ev: it.ev });
          if (r.ok && !(it.ev in firstSeen)) firstSeen[it.ev] = s.act;
        }
      }
      for (const [sid, sus] of Object.entries(c.interrogations.suspects)) {
        if (!strict) {
          s.budgetLeft = 999;
          for (const q of askable(c, s, sid)) act('police', { a: 'ask', q: q.id });
        }
        // רק הטחות שמקדמות: שבירה או תגובה. הטחה נכונה אף פעם לא עולה כלום.
        const cur = sus.versions[s.versions[sid]];
        outer: for (const cl of cur.claims || []) {
          for (const b of cl.breaks || []) {
            if (s.pinned.some((p) => p.ev === b.evidence)) {
              act('police', { a: 'confront', suspect: sid, claim: cl.id, ev: b.evidence });
              break outer;
            }
          }
        }
        const cur2 = sus.versions[s.versions[sid]];
        for (const r of sus.reactions || []) {
          if (s.pinned.some((p) => p.ev === r.evidence) && !(`react:${sid}:${r.evidence}` in s.flags))
            act('police', { a: 'confront', suspect: sid, claim: cur2.claims[0].id, ev: r.evidence });
        }
        // תגובות למשפט מסוים: רק כשהמשפט בגרסה הנוכחית
        for (const cl of sus.versions[s.versions[sid]].claims || [])
          for (const r of cl.reactions || [])
            if (s.pinned.some((p) => p.ev === r.evidence) && !(`react:${sid}:${r.evidence}` in s.flags))
              act('police', { a: 'confront', suspect: sid, claim: cl.id, ev: r.evidence });
      }
      progress = Object.keys(s.flags).length + Object.keys(itemAct).length !== before;
    }
  };

  for (let a = 1; a <= nActs; a++) {
    act('victim', { a: 'vote', on: true });
    act('police', { a: 'vote', on: true });
    act('victim', { a: 'resume' }); // בין מערכות: ההפסקה נגמרת בלחיצה מאחד הטלפונים
    sweep();
    actReadyAt.push(met(c.meta.acts[a - 1].ready, s));
  }
  return { c, idx, s, firstSeen, itemAct, actReadyAt, lockOk };
}

const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/**
 * משחק "תקוע": שני הטלפונים לא עושים כלום חוץ מלעבור מערכה. מחזיר לכל אירוע את הדקה במערכה שבה ירה,
 * כדי לוודא שתוכן לא מחכה להמתנה ארוכה (גיבוי מתוזמן קצר לכל מה שמגיע בהתקדמות).
 */
function idleRun(c, perActMs = 40 * 60000, step = 10000) {
  const idx = buildIndex(c);
  const s = newState(c);
  const fired = {}; // event -> { act, min }
  for (let a = 1; a <= c.meta.acts.length; a++) {
    applyAction(c, idx, s, 'victim', { a: 'vote', on: true });
    applyAction(c, idx, s, 'police', { a: 'vote', on: true });
    applyAction(c, idx, s, 'victim', { a: 'resume' });
    const start = s.clock;
    for (let t = 0; t < perActMs; t += step) {
      tick(c, s, step);
      for (const id of Object.keys(s.fired)) fired[id] ??= { act: s.act, min: (s.clock - start) / 60000 };
    }
  }
  return fired;
}

/**
 * היסק סטטי: אילו דגלים בטוח קיימים (ומאיזו מערכה) כשתנאי מסוים מתקיים.
 * שמרני: "any" לא מוסיף כלום, ואירוע עם כמה טריגרים חלופיים מוסיף רק את מה שמשותף לכולם.
 */
function makeImplier(c, idx) {
  const events = Object.fromEntries((c.events || []).map((e) => [e.id, e]));
  const raw = {}; // item id -> רשימת תנאים שחייבים להתקיים כדי שיופיע
  for (const ch of c.victim.chats || []) {
    raw[ch.id] = [ch.requires];
    for (const m of ch.messages || []) raw[m.id] = [ch.requires, ch.lock ? { all: [`unlock:${ch.id}`] } : null, m.requires, m.deleted && m.recover ? m.recover.requires : null];
  }
  for (const x of [...(c.victim.gallery || []), ...(c.victim.notes || []), ...(c.police.documents || [])])
    raw[x.id] = [x.requires, x.deleted && x.recover ? x.recover.requires : null];
  for (const [id, q] of Object.entries(idx.questions)) raw[id] = [{ all: [`asked:${id}`] }, q.q.requires];
  for (const [id, cl] of Object.entries(idx.claims)) raw[id] = [{ all: [`ver:${cl.version}`] }];
  for (const id of Object.keys(idx.versions)) raw[id] = [{ all: [`ver:${id}`] }];
  const prevVer = {};
  for (const sus of Object.values(c.interrogations.suspects)) sus.versions.forEach((v, i) => i && (prevVer[v.id] = sus.versions[i - 1].id));
  const itemOf = (ref) => (ref in raw ? ref : idx.ev[ref]?.container);

  return function closure(reqs) {
    const F = new Set();
    let actMin = 1;
    const addReq = (r) => {
      if (!r) return;
      if (r.act) actMin = Math.max(actMin, r.act);
      for (const f of r.all || []) add(f);
    };
    const add = (f) => {
      if (F.has(f)) return;
      F.add(f);
      const [k, ...rest] = f.split(':');
      const arg = rest.join(':');
      if (k === 'act') actMin = Math.max(actMin, Number(arg));
      else if (k === 'event' && events[arg]) {
        const e = events[arg];
        addReq(e.requires);
        const alts = e.when.any || [e.when];
        if (alts.length === 1 && alts[0].flag) add(alts[0].flag);
        if (alts.every((w) => w.act)) actMin = Math.max(actMin, Math.min(...alts.map((w) => w.act)));
      } else if (k === 'ver' && prevVer[arg]) add(`ver:${prevVer[arg]}`);
      else if (k === 'broke' && idx.claims[arg]) add(`ver:${idx.claims[arg].version}`);
      else if (k === 'react') add(`pin:${rest[1]}`);
      else if (['pin', 'open', 'unlock', 'asked'].includes(k)) for (const r of raw[itemOf(arg)] || []) addReq(r);
    };
    for (const r of reqs) addReq(r);
    const has = (f) => F.has(f) || (f.startsWith('act:') && Number(f.slice(4)) <= actMin);
    const implied = (r) => !r || ((r.act || 0) <= actMin && (r.all || []).every(has) && (!r.any?.length || r.any.some(has)));
    /** האם הפריט (או המקור של הראיה) בטוח מופיע בטלפון כשהתנאים מתקיימים */
    const available = (ref) => {
      const id = itemOf(ref);
      return !!id && (raw[id] || []).every(implied);
    };
    return { implied, available };
  };
}

export function checkSolvable(c) {
  const problems = [];
  const fail = (code, id) => problems.push(id ? `${code} [${id}]` : code);
  const nActs = c.meta.acts.length;
  const sol = c.solution;

  const strict = simulate(c, { strict: true });
  const loose = simulate(c, { strict: false });
  const idx = strict.idx;
  // הפניה (ראיה או דגל) מושגת?
  const got = (sim, ref) => (ref in idx.ev ? ref in sim.firstSeen : ref in sim.s.flags);

  // 1. כל ראיה שהפתרון נשען עליה ניתנת להשגה בלי אף שאלה
  const required = new Set(Object.values(sol.proof).flat());
  for (const ev of required) if (!(ev in strict.firstSeen)) fail('ראיה נדרשת לא ניתנת להשגה', ev);

  // 1ב. כל ראיה בהוכחה זמינה כבר בתחילת המערכה האחרונה (כשאפשר להאשים), בלי לחכות לאירוע מתוזמן
  const atAccuse = simulate(c, { strict: true, zeroLast: true });
  for (const ev of required) if (!(ev in atAccuse.firstSeen)) fail('ראיה בהוכחה שלא זמינה בתחילת המערכה האחרונה', ev);

  // 2. שרשרת ההסקה: כל צעד נשען על דברים שניתן להשיג בלי שאלות, והיא חוצה את שני הטלפונים
  const chainEv = new Set();
  (sol.chain || []).forEach((st, i) => {
    for (const r of st.needs) {
      if (!got(strict, r)) fail('צעד בשרשרת ההסקה נשען על משהו שלא ניתן להשיג', `chain[${i}]`);
      if (r in idx.ev) chainEv.add(r);
    }
  });
  const owners = new Set([...chainEv, ...required].map((e) => idx.ev[e]?.owner));
  if (!(owners.has('victim') && owners.has('police'))) fail('הפתרון לא דורש הצלבה בין שני הטלפונים');

  // 3. כל חף מפשע ניתן לניקוי
  for (const cl of sol.clears || []) for (const r of cl.by) if (!got(loose, r)) fail('ניקוי חשוד נשען על משהו שלא ניתן להשיג', cl.suspect);

  // 4. אין תוכן יתום: כל פריט ניתן להגעה (עם שאלות)
  for (const id of Object.keys(idx.items)) if (!(id in loose.itemAct)) fail('פריט לא ניתן להגעה', id);
  for (const e of c.evidence) if (!(e.id in loose.firstSeen)) fail('ראיה לא ניתנת להשגה', e.id);

  // 5. שקרים: כל שקר ניתן להפרכה בלי שאלות, כל חשוד משקר, והאשם לא מתוודה
  let lies = 0;
  let multiBreak = 0; // שקרים שיותר מראיה אחת סותרת אותם
  let crossSuspect = 0; // שבירות שנשענות על דברי חשוד אחר
  const dir = { victim: 0, police: 0 }; // מאיזה טלפון מגיעה הראיה המפריכה
  for (const [sid, sus] of Object.entries(c.interrogations.suspects)) {
    let anyLie = false;
    for (const v of sus.versions) {
      if (!(`ver:${v.id}` in strict.s.flags)) fail('גרסה לא ניתנת להגעה', v.id);
      for (const cl of v.claims) {
        if (!cl.lie) continue;
        lies += 1;
        anyLie = true;
        const refuters = [...(cl.breaks || []).map((b) => b.evidence), ...(cl.refutedBy || [])];
        if (refuters.length > 1) multiBreak += 1;
        const ok = refuters.filter((ev) => ev in strict.firstSeen);
        if (!ok.length) fail('שקר שלא ניתן להפרכה', cl.id);
        for (const ev of ok) {
          dir[idx.ev[ev].owner] += 1;
          const src = idx.items[idx.ev[ev].container];
          if (['claim', 'answer'].includes(src.kind)) crossSuspect += 1;
        }
        // הראיה המפריכה זמינה לכל המאוחר מערכה אחת אחרי שהשקר נאמר
        const said = strict.itemAct[v.id];
        if (ok.length && Math.min(...ok.map((ev) => strict.firstSeen[ev])) > said + 1) fail('שקר שמופרך מאוחר מדי', cl.id);
      }
    }
    if (!anyLie) fail('חשוד שלא משקר בכלום', sid);
    const lastV = sus.versions[sus.versions.length - 1];
    for (const cl of lastV.claims) if (cl.lie && (cl.breaks || []).length) fail('גרסה אחרונה עם שבירה', cl.id);
    if (sid === sol.culprit && !lastV.claims.some((cl) => cl.lie)) fail('האשם מתוודה: הגרסה האחרונה שלו חייבת להכיל שקר', sid);
  }

  // 6. נעילות: הקוד נמצא בתוכן נגיש של הטלפון השני
  for (const [id, ok] of Object.entries(loose.lockOk)) if (!ok) fail('נעילה שהקוד שלה לא נמצא בטלפון השני', id);
  for (const it of Object.values(idx.items)) if (it.lock && !(it.id in loose.lockOk)) fail('נעילה שלא ניתן להגיע אליה', it.id);

  // 7. אין מבוי סתום: מגיעים למערכה האחרונה, והאשמה נכונה עם הוכחות נכונות נותנת את הסיום המושלם
  if (strict.s.act !== nActs) fail('לא ניתן להגיע למערכה האחרונה');
  strict.actReadyAt.forEach((ok, i) => !ok && fail('תנאי המוכנות של מערכה לא ניתן להשגה בזמן', `act${i + 1}`));
  {
    const { s, c: sc } = strict;
    const proof = Object.fromEntries(['culprit', 'motive', 'method'].map((k) => [k, sol.proof[k].slice(0, 1)]));
    const r1 = applyAction(sc, idx, s, 'victim', { a: 'propose', culprit: sol.culprit, motive: sol.motive, method: sol.method, proof });
    const r2 = applyAction(sc, idx, s, 'police', { a: 'approve' });
    if (!r1.ok || !r2.ok || s.phase !== 'ended') fail('לא ניתן להשלים האשמה');
    else if (s.result.score !== 3 || s.result.proofScore !== 3) fail('האשמה נכונה לא מקבלת ניקוד מלא');
    const ids = [pickEnding(c, true, 3, 3), pickEnding(c, true, 3, 0), pickEnding(c, true, 1, 0), pickEnding(c, false, 0, 0)].map((e) => e?.id);
    if (ids.some((x) => !x)) fail('חסר סיום לאחד המצבים');
    else if (new Set(ids).size < 4) fail('הסיומים לא מבחינים בין רמות דיוק');
    if (boardSlots(c) * 2 < 6) fail('אין מספיק מקום על הלוח להוכחות ההאשמה');
  }

  // 8. כל אירוע מתוזמן יורה
  for (const e of c.events || []) if (!strict.s.fired[e.id] && !loose.s.fired[e.id]) fail('אירוע שלא יורה לעולם', e.id);

  // 9. רמזים: כל רמז ניתן להשלמה, וכל ראיה נדרשת מכוסה ברמז
  const covered = new Set();
  for (const h of c.hints || []) {
    const flags = [...(h.done?.all || []), ...(h.done?.any || [])];
    if (!flags.length || !met(h.done, loose.s)) fail('רמז שלא ניתן להשלים', h.id);
    for (const f of flags) {
      if (f.startsWith('pin:')) covered.add(f.slice(4));
      if (f.startsWith('ver:')) {
        // רמז על שבירת גרסה מכסה את הראיות ששוברות אליה
        for (const sus of Object.values(c.interrogations.suspects))
          for (const v of sus.versions) for (const cl of v.claims) for (const b of cl.breaks || []) if (b.to === f.slice(4)) covered.add(b.evidence);
      }
    }
  }
  // רמה של רמז לא מפנה לתוכן שעלול עוד לא להגיע כשהיא מוצגת (refs, לפי התנאים של הרמז ושל הרמות עד אליה)
  const closure = makeImplier(c, idx);
  for (const h of c.hints || []) {
    const reqs = [h.requires];
    h.levels.forEach((l, j) => {
      if (typeof l !== 'object') return;
      reqs.push(l.requires);
      if (!met(l.requires, loose.s)) fail('רמת רמז שלא ניתן להגיע אליה', `${h.id}:${j + 1}`);
      const { available } = closure(reqs);
      for (const r of l.refs || []) if (!available(r)) fail('רמז שמפנה לתוכן שעלול עוד לא להגיע', `${h.id}:${j + 1}`);
    });
  }
  // מספיק שלכל טענה בהאשמה (מי/מניע/איך) יש לפחות ראיה אחת שרמז מוביל אליה
  for (const k of ['culprit', 'motive', 'method']) if (!sol.proof[k].some((ev) => covered.has(ev))) fail('אין רמז שמוביל להוכחה של', k);

  // 10. עקביות ציר הזמן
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
  for (const t of sol.truth || []) {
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
  {
    // חלון האירוע: האשם בזירה, ולכל חשוד אחר יש כיסוי מלא של החלון במקום אחר
    const day = (sol.crime.day || 0) * 1440;
    const from = day + mins(sol.crime.from);
    const to = day + mins(sol.crime.to);
    const covers = (sid, pred) => {
      let t = from;
      for (const x of bySuspect[sid] || []) if (pred(x) && x.a <= t && x.b >= t) t = Math.max(t, x.b);
      return t >= to;
    };
    if (!(bySuspect[sol.culprit] || []).some((x) => x.place === sol.crime.place && x.a <= to && x.b >= from)) fail('האשם לא נמצא בזירה בזמן האירוע לפי ציר האמת');
    for (const s of c.suspects) {
      if (s.id === sol.culprit || sol.accomplices?.includes(s.id)) continue;
      if (!covers(s.id, (x) => x.place !== sol.crime.place)) fail('לחשוד אין כיסוי מלא בציר האמת לזמן האירוע', s.id);
    }
  }
  for (const t of c.timeline || []) if (!met(t.requires, loose.s)) fail('רשומת ציר זמן שלא נחשפת', t.id);
  for (const t of c.timeline || []) if (t.disprovedBy && !met(t.disprovedBy, loose.s)) fail('רשומת ציר זמן שההפרכה שלה לא ניתנת להשגה', t.id);

  // 10ב. קצב: תוכן שמגיע באירוע לא מחכה יותר מרבע שעה במשחק תקוע (ההתקדמות של השחקנים מקדימה אותו)
  const MAX_WAIT_MIN = 15;
  const gating = new Set(JSON.stringify([c.victim, c.police]).match(/"event:[A-Za-z0-9_-]+"/g)?.map((x) => x.slice(7, -1)) || []);
  const idle = idleRun(c);
  const lastDrop = Array.from({ length: nActs }, () => 0);
  for (const [id, f] of Object.entries(idle)) {
    if (!gating.has(id)) continue;
    lastDrop[f.act - 1] = Math.max(lastDrop[f.act - 1], f.min);
    if (f.min > MAX_WAIT_MIN) fail('תוכן שמגיע רק אחרי המתנה ארוכה', id);
  }

  // 11. איזון: בכל מערכה שני הטלפונים מקבלים תוכן חדש
  const balance = Array.from({ length: nActs }, () => ({ victim: 0, police: 0 }));
  for (const [id, a] of Object.entries(loose.itemAct)) if (a >= 1) balance[a - 1][idx.items[id].owner] += 1;
  balance.forEach((b, i) => {
    if (i === nActs - 1) return; // המערכה האחרונה היא מערכת ההכרעה
    for (const role of ['victim', 'police']) if (!b[role]) fail('טלפון בלי תוכן חדש במערכה', `act${i + 1}:${role}`);
  });
  const words = { victim: 0, police: 0 };
  for (const it of Object.values(idx.items)) words[it.owner] += it.text ? it.text.split(/\s+/).length : 0;

  const perAct = Array.from({ length: nActs }, (_, i) => Object.values(strict.firstSeen).filter((a) => a === i + 1).length);
  return {
    ok: problems.length === 0,
    problems,
    stats: {
      requiredEvidence: required.size,
      chainSteps: (sol.chain || []).length,
      itemsPerAct: balance.map((b) => `${b.victim}+${b.police}`),
      pinnablePerAct: perAct,
      lies,
      multiBreak,
      refutedFrom: dir,
      idleLastDropMin: lastDrop.map((m) => Math.round(m)),
      crossSuspect,
      locks: Object.keys(loose.lockOk).length,
      events: (c.events || []).length,
      hintTopics: (c.hints || []).length,
      questions: Object.keys(idx.questions).length,
      questionBudget: (c.interrogations.budget || []).reduce((a, b) => a + b, 0),
      words,
    },
  };
}
