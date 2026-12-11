// ולידטור סכמה לקובצי תיק. הודעות השגיאה מכילות נתיבים ומזהים בלבד, אף פעם לא תוכן.
import fs from 'node:fs';
import path from 'node:path';
import { CASE_FILES, buildIndex } from '../../server/caseLoader.js';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const FLAG = /^(pin|asked|ver|event|open|act|react|broke|unlock):.+$/;

export function validateCaseDir(dir) {
  const errors = [];
  const c = {};
  for (const [key, file] of Object.entries(CASE_FILES)) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) {
      errors.push(`${file}: קובץ חסר`);
      continue;
    }
    try {
      c[key] = JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {
      errors.push(`${file}: JSON לא תקין`);
    }
  }
  if (errors.length) return { errors, stats: {} };
  return validateCase(c);
}

/**
 * מבנה המכלים (מערך / אובייקט) בכל מקום שהבדיקות עוברות עליו. מכל מסוג שגוי (למשל hints: {})
 * מדווח כשגיאה רגילה במקום לזרוק באמצע הבדיקה. מחזיר רשימת שגיאות (נתיבים בלבד).
 */
function checkShape(c) {
  const errors = [];
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const want = (v, kind, where, required = false) => {
    if (v === undefined || v === null) {
      if (required) errors.push(`${where}: חסר`);
      return kind === 'arr' ? [] : {};
    }
    const ok = kind === 'arr' ? Array.isArray(v) : isObj(v);
    if (!ok) errors.push(`${where}: חייב להיות ${kind === 'arr' ? 'מערך' : 'אובייקט'}`);
    return ok ? v : kind === 'arr' ? [] : {};
  };
  const items = (list, where, each) => want(list, 'arr', where).forEach((x, i) => (isObj(x) ? each?.(x, `${where}[${i}]`) : errors.push(`${where}[${i}]: חייב להיות אובייקט`)));
  for (const [key, file] of Object.entries(CASE_FILES)) {
    const arr = ['suspects', 'evidence', 'events', 'hints', 'timeline'].includes(key);
    want(c[key], arr ? 'arr' : 'obj', file, key !== 'events' && key !== 'hints' && key !== 'timeline' && key !== 'evidence');
  }
  if (errors.length) return errors;
  const m = c.meta;
  items(m.acts, 'case.json acts');
  want(m.places, 'obj', 'case.json places');
  want(m.dayLabels, 'arr', 'case.json dayLabels');
  const acc = want(m.accusation, 'obj', 'case.json accusation');
  for (const k of ['motives', 'methods']) items(acc[k], `case.json accusation.${k}`);
  items(c.suspects, 'suspects.json');
  items(c.evidence, 'evidence.json');
  const V = c.victim;
  want(V.contacts, 'obj', 'victim-phone.json contacts');
  items(V.chats, 'victim-phone.json chats', (ch, w) => items(ch.messages, `${w} messages`));
  items(V.gallery, 'victim-phone.json gallery');
  items(V.notes, 'victim-phone.json notes');
  items(c.police.documents, 'police-file.json documents');
  const I = c.interrogations;
  want(I.budget, 'arr', 'interrogations.json budget');
  for (const [sid, sus] of Object.entries(want(I.suspects, 'obj', 'interrogations.json suspects', true))) {
    const w = `interrogations.json ${sid}`;
    if (!isObj(sus)) {
      errors.push(`${w}: חייב להיות אובייקט`);
      continue;
    }
    want(sus.deflect, 'arr', `${w} deflect`);
    items(sus.reactions, `${w} reactions`);
    items(sus.questions, `${w} questions`);
    items(sus.versions, `${w} versions`, (v, vw) => {
      items(v.questions, `${vw} questions`);
      items(v.claims, `${vw} claims`, (cl, cw) => {
        items(cl.breaks, `${cw} breaks`);
        items(cl.reactions, `${cw} reactions`);
        want(cl.refutedBy, 'arr', `${cw} refutedBy`);
      });
    });
  }
  items(c.events, 'events.json');
  items(c.hints, 'hints.json', (h, w) => want(h.levels, 'arr', `${w} levels`));
  items(c.timeline, 'timeline.json');
  const S = c.solution;
  want(S.proof, 'obj', 'solution.json proof');
  items(S.truth, 'solution.json truth');
  items(S.chain, 'solution.json chain');
  items(S.clears, 'solution.json clears');
  want(S.accomplices, 'arr', 'solution.json accomplices');
  items(c.epilogue.endings, 'epilogue.json endings');
  items(c.epilogue.secrets, 'epilogue.json secrets');
  return errors;
}

export function validateCase(c) {
  const shape = checkShape(c || {});
  if (shape.length) return { errors: shape, stats: {}, case: c };
  try {
    return validateBody(c);
  } catch (e) {
    // רשת ביטחון: מבנה שהבדיקות לא צפו. בלי תוכן מהתיק, רק סוג השגיאה
    return { errors: [`הוולידטור נכשל על מבנה לא צפוי בתיק (${e?.name || 'Error'})`], stats: {}, case: c };
  }
}

function validateBody(c) {
  const errors = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const isStr = (v) => typeof v === 'string' && v.length > 0;
  const isArr = Array.isArray;
  const need = (obj, where, fields) => {
    for (const f of fields) if (!isStr(obj?.[f])) err(where, `שדה חובה חסר "${f}"`);
  };

  // ---- מזהים ייחודיים גלובלית ----
  const ids = new Set();
  const claim = (id, where) => {
    if (!isStr(id)) return err(where, 'מזהה חסר');
    if (!/^[A-Za-z0-9_-]+$/.test(id)) err(where, `מזהה לא חוקי "${id}"`);
    if (ids.has(id)) err(where, `מזהה כפול "${id}"`);
    ids.add(id);
  };

  // ---- case.json ----
  const m = c.meta;
  need(m, 'case.json', ['id', 'title']);
  if (!isArr(m.acts) || m.acts.length < 1) err('case.json', 'נדרשת לפחות מערכה אחת');
  (m.acts || []).forEach((a, i) => need(a, `case.json acts[${i}]`, ['title']));
  const nActs = (m.acts || []).length;
  if (m.boardSlots !== undefined && !(Number.isInteger(m.boardSlots) && m.boardSlots >= 4)) err('case.json', 'boardSlots חייב להיות מספר שלם, 4 לפחות');
  const places = m.places && typeof m.places === 'object' ? new Set(Object.keys(m.places)) : null;
  if (!places) err('case.json', 'places חסר (רשימת המקומות בתיק)');
  const acc = m.accusation || {};
  const actReady = (m.acts || []).map((a) => a.ready);
  for (const k of ['motives', 'methods']) {
    if (!isArr(acc[k]) || acc[k].length < 2) err('case.json', `accusation.${k}: נדרשות לפחות 2 אפשרויות`);
    (acc[k] || []).forEach((o, i) => {
      need(o, `case.json accusation.${k}[${i}]`, ['id', 'text']);
      claim(o.id, `case.json accusation.${k}[${i}]`);
    });
  }

  // ---- חשודים ----
  if (!isArr(c.suspects) || c.suspects.length < 2) err('suspects.json', 'נדרשים לפחות 2 חשודים');
  const suspectIds = new Set();
  (c.suspects || []).forEach((s, i) => {
    need(s, `suspects.json [${i}]`, ['id', 'name']);
    claim(s.id, `suspects.json [${i}]`);
    if (s.gender !== undefined && s.gender !== 'm' && s.gender !== 'f') err(`suspects.json [${i}]`, 'gender חייב להיות "m" או "f" (או להישמט)');
    suspectIds.add(s.id);
  });

  // ---- ראיות ----
  const evIds = new Set();
  const evUse = {};
  (c.evidence || []).forEach((e, i) => {
    need(e, `evidence.json [${i}]`, ['id', 'title', 'short']);
    if (isStr(e.detail) && e.detail.length > 220) err(`evidence.json [${i}]`, 'detail ארוך מדי לטלוויזיה (עד 220 תווים)');
    claim(e.id, `evidence.json [${i}]`);
    evIds.add(e.id);
    evUse[e.id] = 0;
  });
  const useEv = (id, where) => {
    if (id === undefined) return;
    if (!evIds.has(id)) return err(where, `ראיה לא מוכרת "${id}"`);
    evUse[id] += 1;
  };

  // ---- תנאי פתיחה ----
  const reqs = []; // נבדקים בסוף, אחרי שכל המזהים ידועים
  const checkReq = (req, where) => {
    if (req === undefined) return;
    if (typeof req !== 'object' || req === null) return err(where, 'requires חייב להיות אובייקט');
    for (const k of Object.keys(req)) if (!['act', 'all', 'any'].includes(k)) err(where, `requires: מפתח לא מוכר "${k}"`);
    if (req.act !== undefined && !(Number.isInteger(req.act) && req.act >= 1 && req.act <= nActs))
      err(where, 'requires.act מחוץ לטווח');
    for (const k of ['all', 'any']) {
      if (req[k] === undefined) continue;
      if (!isArr(req[k])) err(where, `requires.${k} חייב להיות מערך`);
      else for (const f of req[k]) reqs.push([f, where]);
    }
  };

  const lockIds = new Set();
  // lock = { code, prompt, alt?: [קודים חלופיים] }
  const checkLock = (lock, where) => {
    if (!lock || typeof lock !== 'object') return err(where, 'lock חייב להיות אובייקט');
    if (!isStr(lock.code) || !isStr(lock.prompt)) err(where, 'lock דורש code ו-prompt');
    if (lock.alt !== undefined && !(isArr(lock.alt) && lock.alt.every(isStr))) err(where, 'lock.alt חייב להיות מערך של מחרוזות');
  };
  const checkItem = (it, where, { time = false } = {}) => {
    claim(it.id, where);
    checkReq(it.requires, where);
    useEv(it.evidence, where);
    if (time && !TIME.test(it.time || '')) err(where, 'time חייב להיות HH:MM');
    if (it.day !== undefined && !(Number.isInteger(it.day) && it.day >= 0)) err(where, 'day חייב להיות מספר שלם');
    if (it.lock !== undefined) {
      checkLock(it.lock, where);
      lockIds.add(it.id);
    }
    if (it.deleted) {
      if (it.recover) checkReq(it.recover.requires, where + ' recover');
      if (it.evidence && !it.recover) err(where, 'פריט מחוק עם ראיה חייב recover');
    }
  };

  actReady.forEach((r, i) => checkReq(r, `case.json acts[${i}] ready`));

  // ---- טלפון הקורבן ----
  const V = c.victim;
  need(V, 'victim-phone.json', ['owner']);
  const contacts = V.contacts || {};
  (V.chats || []).forEach((ch, i) => {
    const w = `victim-phone.json chats[${i}]`;
    need(ch, w, ['id', 'name']);
    claim(ch.id, w);
    checkReq(ch.requires, w);
    if (ch.lock !== undefined) {
      checkLock(ch.lock, w);
      lockIds.add(ch.id);
    }
    if (!isArr(ch.messages) || !ch.messages.length) err(w, 'צ׳אט בלי הודעות');
    (ch.messages || []).forEach((msg, j) => {
      const mw = `${w} messages[${j}]`;
      checkItem(msg, mw, { time: true });
      if (msg.from !== 'me' && !contacts[msg.from]) err(mw, `שולח לא מוכר "${msg.from}"`);
      const kind = msg.kind || 'text';
      if (!['text', 'voice', 'image', 'system'].includes(kind)) err(mw, `kind לא מוכר "${kind}"`);
      if (kind === 'voice' && !isStr(msg.transcript)) err(mw, 'הודעה קולית בלי transcript');
      if (kind === 'image' && !msg.image) err(mw, 'הודעת תמונה בלי image');
      if (kind === 'text' && !msg.deleted && !isStr(msg.text)) err(mw, 'הודעה בלי text');
      if (msg.deleted && msg.recover && !isStr(msg.recover.text) && !isStr(msg.text) && kind === 'text')
        err(mw, 'recover בלי text');
    });
  });
  (V.gallery || []).forEach((g, i) => {
    const w = `victim-phone.json gallery[${i}]`;
    need(g, w, ['id', 'title']);
    checkItem(g, w, { time: true });
    if (!g.svg && !g.emoji) err(w, 'נדרש svg או emoji');
  });
  (V.notes || []).forEach((n, i) => {
    const w = `victim-phone.json notes[${i}]`;
    need(n, w, ['id', 'title', 'body']);
    checkItem(n, w);
  });

  // ---- תיק המשטרה ----
  (c.police.documents || []).forEach((d, i) => {
    const w = `police-file.json documents[${i}]`;
    need(d, w, ['id', 'title', 'body']);
    checkItem(d, w);
  });

  // ---- חקירות ----
  const I = c.interrogations;
  if (!isArr(I.budget) || I.budget.length !== nActs) err('interrogations.json', 'budget חייב להכיל ערך לכל מערכה');
  else if (!I.budget.every((b) => Number.isInteger(b) && b >= 0)) err('interrogations.json', 'budget: כל ערך חייב להיות מספר שלם, 0 ומעלה');
  if (I.cooldownSec !== undefined && !(typeof I.cooldownSec === 'number' && Number.isFinite(I.cooldownSec) && I.cooldownSec > 0)) err('interrogations.json', 'cooldownSec חייב להיות מספר חיובי (שניות)');
  const verIds = new Set();
  const claimIds = new Set();
  const stats = { versions: 0, lies: 0, questions: 0 };
  for (const sid of suspectIds) if (!I.suspects?.[sid]) err('interrogations.json', `אין חקירה לחשוד "${sid}"`);
  for (const [sid, sus] of Object.entries(I.suspects || {})) {
    const w = `interrogations.json ${sid}`;
    if (!suspectIds.has(sid)) err(w, 'חשוד לא מוכר');
    if (!isArr(sus.deflect) || !sus.deflect.length) err(w, 'נדרש deflect (תגובות להטחה שגויה)');
    if (!isArr(sus.versions) || !sus.versions.length) err(w, 'נדרשת לפחות גרסה אחת');
    for (const v of sus.versions || []) verIds.add(v.id);
    const checkQ = (q, qw) => {
      need(q, qw, ['id', 'text', 'answer']);
      checkItem(q, qw);
      stats.questions += 1;
    };
    (sus.questions || []).forEach((q, i) => checkQ(q, `${w} questions[${i}]`));
    for (const k of ['early', 'close']) if (sus[k] !== undefined && !isStr(sus[k])) err(w, `${k} חייב להיות טקסט`);
    const checkReactions = (list, rw) =>
      (list || []).forEach((r, i) => {
        if (!evIds.has(r.evidence)) err(`${rw} reactions[${i}]`, `ראיה לא מוכרת "${r.evidence}"`);
        if (!isStr(r.text)) err(`${rw} reactions[${i}]`, 'text חסר');
      });
    checkReactions(sus.reactions, w);
    const susReacts = new Set((sus.reactions || []).map((r) => r.evidence));
    (sus.versions || []).forEach((v, i) => {
      const vw = `${w} versions[${i}]`;
      need(v, vw, ['id']);
      claim(v.id, vw);
      stats.versions += 1;
      if (!isArr(v.claims) || !v.claims.length) err(vw, 'נדרש לפחות משפט אחד ב-claims');
      (v.questions || []).forEach((q, j) => checkQ(q, `${vw} questions[${j}]`));
      const next = sus.versions[i + 1]?.id;
      (v.claims || []).forEach((cl, k) => {
        const cw = `${vw} claims[${k}]`;
        need(cl, cw, ['id', 'text']);
        claim(cl.id, cw);
        claimIds.add(cl.id);
        useEv(cl.evidence, cw);
        if (typeof cl.lie !== 'boolean') err(cw, 'lie חייב להיות true/false');
        if (cl.lie) stats.lies += 1;
        if (!cl.lie && (cl.breaks || []).length) err(cw, 'רק משפט שקרי יכול להישבר');
        checkReactions(cl.reactions, cw);
        for (const e of cl.refutedBy || []) {
          if (!evIds.has(e)) err(cw, `refutedBy: ראיה לא מוכרת "${e}"`);
          // ראיה שמפריכה משפט בלי לשבור אותו לא אמורה לעלות שאלה: צריכה תגובה (למשפט או כללית)
          else if (!(cl.reactions || []).some((r) => r.evidence === e) && !susReacts.has(e)) err(cw, `refutedBy: אין תגובה לראיה "${e}" (הטחה נכונה תעלה שאלה)`);
        }
        (cl.breaks || []).forEach((b, j) => {
          const bw = `${cw} breaks[${j}]`;
          if (!evIds.has(b.evidence)) err(bw, `ראיה לא מוכרת "${b.evidence}"`);
          if (!isStr(b.reaction)) err(bw, 'reaction חסר');
          // שבירה מובילה תמיד לגרסה הבאה, כדי שאי אפשר יהיה לדלג על גרסה שתוכן אחר תלוי בה
          if (b.to !== next) err(bw, 'שבירה חייבת להוביל לגרסה הבאה ברשימה');
        });
      });
    });
  }

  // ---- אירועים ----
  const eventIds = new Set();
  (c.events || []).forEach((e, i) => {
    const w = `events.json [${i}]`;
    claim(e.id, w);
    eventIds.add(e.id);
    checkReq(e.requires, w);
    if (!['victim', 'police', 'both'].includes(e.to)) err(w, 'to חייב להיות victim/police/both');
    if (isStr(e.feed) && e.feed.length > 60) err(w, 'feed ארוך מדי לבאנר בטלוויזיה (עד 60 תווים)');
    // when: טריגר אחד, או when.any: כמה טריגרים חלופיים (המוקדם קובע)
    if (e.when?.any !== undefined && (!isArr(e.when.any) || !e.when.any.length)) err(w, 'when.any חייב להיות מערך לא ריק');
    const alts = isArr(e.when?.any) ? e.when.any : [e.when];
    alts.forEach((t, j) => {
      const tw = e.when?.any ? `${w} when.any[${j}]` : w;
      if (!t || (t.act === undefined && !isStr(t.flag) && t.idle === undefined)) return err(tw, 'when חייב act, flag או idle');
      if (t.idle !== undefined && !(typeof t.idle === 'number' && t.idle >= 30)) err(tw, 'when.idle חייב להיות 30 שניות לפחות');
      if (t.act !== undefined && !(t.act >= 1 && t.act <= nActs)) err(tw, 'when.act מחוץ לטווח');
      if (t.flag) reqs.push([t.flag, tw]);
      if (t.after !== undefined && !(typeof t.after === 'number' && t.after >= 0)) err(tw, 'when.after לא תקין');
    });
    if (e.open && !['chat', 'gallery', 'note', 'doc', 'suspect', 'panel'].includes(e.open.app)) err(w, 'open.app לא מוכר');
    if (e.open && !['suspect', 'panel'].includes(e.open.app)) reqs.push([`open:${e.open.id}`, w + ' open']);
  });

  // ---- רמזים ----
  const hintRefs = []; // נבדקים בסוף, אחרי שכל המזהים ידועים
  (c.hints || []).forEach((h, i) => {
    const w = `hints.json [${i}]`;
    claim(h.id, w);
    checkReq(h.requires, w);
    checkReq(h.done, w + ' done');
    if (!h.done) err(w, 'done חסר');
    // רמה: מחרוזת, או { text, requires?, refs? }. refs = מזהי פריטים או ראיות שהרמה מזכירה
    const lvOk = (l) => isStr(l) || (l && typeof l === 'object' && isStr(l.text));
    if (!isArr(h.levels) || h.levels.length < 2 || !h.levels.every(lvOk)) err(w, 'נדרשות לפחות 2 רמות רמז');
    (isArr(h.levels) ? h.levels : []).forEach((l, j) => {
      if (!l || typeof l !== 'object') return;
      const lw = `${w} levels[${j}]`;
      for (const k of Object.keys(l)) if (!['text', 'requires', 'refs', 'phone'].includes(k)) err(lw, `מפתח לא מוכר "${k}"`);
      if (l.phone !== undefined && !['victim', 'police'].includes(l.phone)) err(lw, 'phone חייב להיות victim או police');
      checkReq(l.requires, lw);
      if (l.refs !== undefined && !isArr(l.refs)) err(lw, 'refs חייב להיות מערך');
      for (const r of isArr(l.refs) ? l.refs : []) hintRefs.push([r, lw]);
    });
    if (h.suspect !== undefined && !suspectIds.has(h.suspect)) err(w, 'חשוד לא מוכר');
    // phone (רשות): לאיזה טלפון הרמז נוגע. ההתראה על הרמז אומרת את זה לשניכם
    if (h.phone !== undefined && !['victim', 'police'].includes(h.phone)) err(w, 'phone חייב להיות victim או police');
  });

  // ---- ציר זמן ----
  (c.timeline || []).forEach((t, i) => {
    const w = `timeline.json [${i}]`;
    need(t, w, ['id', 'text']);
    checkItem(t, w, { time: true });
    if (t.suspect && !suspectIds.has(t.suspect)) err(w, 'חשוד לא מוכר');
    if (t.kind !== undefined && !['fact', 'claim'].includes(t.kind)) err(w, 'kind חייב להיות fact או claim');
    checkReq(t.confirmedBy, w + ' confirmedBy');
    checkReq(t.disprovedBy, w + ' disprovedBy');
    if (t.place !== undefined && places && !places.has(t.place)) err(w, `מקום לא מוכר "${t.place}"`);
  });

  // ---- פתרון ----
  const S = c.solution;
  if (!suspectIds.has(S.culprit)) err('solution.json', 'culprit לא מוכר');
  if (!(acc.motives || []).some((x) => x.id === S.motive)) err('solution.json', 'motive לא מוכר');
  if (!(acc.methods || []).some((x) => x.id === S.method)) err('solution.json', 'method לא מוכר');
  for (const k of ['culprit', 'motive', 'method']) {
    const list = S.proof?.[k];
    if (!isArr(list) || !list.length) err('solution.json', `proof.${k}: נדרשת לפחות ראיה אחת`);
    for (const e of list || []) if (!evIds.has(e)) err('solution.json', `proof.${k}: ראיה לא מוכרת "${e}"`);
  }
  (S.truth || []).forEach((t, i) => {
    const w = `solution.json truth[${i}]`;
    if (!suspectIds.has(t.suspect)) err(w, 'חשוד לא מוכר');
    if (!TIME.test(t.from || '') || !TIME.test(t.to || '')) err(w, 'from/to חייבים להיות HH:MM');
    if (!isStr(t.place)) err(w, 'place חסר');
    else if (places && !places.has(t.place)) err(w, `מקום לא מוכר "${t.place}"`);
  });
  if (!S.crime || !TIME.test(S.crime.from || '') || !TIME.test(S.crime.to || '') || !isStr(S.crime.place)) err('solution.json', 'crime דורש from, to ו-place');
  else if (places && !places.has(S.crime.place)) err('solution.json', 'crime.place לא מוכר');
  // שרשרת ההסקה: צעדים מראיות לעובדות, עד מי/מניע/איך
  const refOk = (r) => evIds.has(r) || (isStr(r) && FLAG.test(r));
  if (!isArr(S.chain) || !S.chain.length) err('solution.json', 'chain חסר (שרשרת ההסקה)');
  (S.chain || []).forEach((st, i) => {
    const w = `solution.json chain[${i}]`;
    if (!isArr(st.needs) || !st.needs.length || !st.needs.every(refOk)) err(w, 'needs לא תקין');
    for (const r of st.needs || []) if (!evIds.has(r)) reqs.push([r, w]);
    if (!isStr(st.yields)) err(w, 'yields חסר');
  });
  for (const k of ['culprit', 'motive', 'method'])
    if (!(S.chain || []).some((st) => st.yields === k)) err('solution.json', `chain לא מגיע ל-${k}`);
  // ניקוי חפים מפשע
  for (const sid of suspectIds) {
    if (sid === S.culprit || (S.accomplices || []).includes(sid)) continue;
    const cl = (S.clears || []).find((x) => x.suspect === sid);
    if (!cl) err('solution.json', `clears: אין דרך לנקות את "${sid}"`);
    else if (!isArr(cl.by) || !cl.by.length || !cl.by.every(refOk)) err('solution.json', `clears "${sid}": by לא תקין`);
    else for (const r of cl.by) if (!evIds.has(r)) reqs.push([r, `solution.json clears ${sid}`]);
  }

  // ---- אפילוג ----
  const E = c.epilogue;
  if (!isArr(E.endings) || !E.endings.length) err('epilogue.json', 'endings חסר');
  (E.endings || []).forEach((e, i) => {
    need(e, `epilogue.json endings[${i}]`, ['id', 'title', 'text']);
    // stars (רשות): הדירוג שמוצג ליד הסיום, 0-3. בלי: נגזר מהדיוק ומההוכחות
    if (e.stars !== undefined && !(Number.isInteger(e.stars) && e.stars >= 0 && e.stars <= 3)) err(`epilogue.json endings[${i}]`, 'stars חייב להיות מספר שלם בין 0 ל-3');
  });
  // סיומים שכולם עם stars: הדירוג לא עולה לאורך הרשימה (הסיום הראשון שמתאים נבחר, אז הטובים קודם)
  const st = (E.endings || []).map((e) => e.stars);
  if (st.length && st.every(Number.isInteger) && st.some((x, i) => i && x > st[i - 1])) err('epilogue.json', 'stars: דירוג של סיום מאוחר גבוה מסיום שלפניו');
  if (!isStr(E.reveal)) err('epilogue.json', 'reveal חסר');
  for (const sid of suspectIds)
    if (!(E.secrets || []).some((x) => x.suspect === sid)) err('epilogue.json', `אין סיכום לחשוד "${sid}"`);

  // ---- ראיות מוגדרות: בדיוק מקור אחד (לשאר הפריטים נוצרת ראיה אוטומטית) ----
  for (const [id, n] of Object.entries(evUse)) {
    if (n === 0) err('evidence.json', `לראיה "${id}" אין מקור`);
    if (n > 1) err('evidence.json', `לראיה "${id}" יותר ממקור אחד`);
  }

  for (const [r, where] of hintRefs) if (!isStr(r) || !ids.has(r)) err(where, `refs: מזהה לא קיים "${r}"`);

  // ---- דגלים בתנאים ----
  for (const [f, where] of reqs) {
    if (!isStr(f) || !FLAG.test(f)) {
      err(where, `דגל לא חוקי "${f}"`);
      continue;
    }
    const [kind, ...rest] = f.split(':');
    const arg = rest.join(':');
    const ok =
      kind === 'pin' ? evIds.has(arg)
      : kind === 'ver' ? verIds.has(arg)
      : kind === 'broke' ? claimIds.has(arg)
      : kind === 'unlock' ? lockIds.has(arg)
      : kind === 'event' ? eventIds.has(arg)
      : kind === 'act' ? Number(arg) >= 1 && Number(arg) <= nActs
      : kind === 'react' ? suspectIds.has(rest[0]) && evIds.has(rest[1])
      : ids.has(arg); // asked / open
    if (!ok) err(where, `דגל מפנה למזהה לא קיים "${f}"`);
  }

  if (!errors.length) {
    // מזהים ציבוריים של ראיות חייבים להיות ייחודיים (הלקוח רואה רק אותם)
    try {
      const { ev } = buildIndex(c);
      const seen = new Map();
      for (const e of Object.values(ev)) {
        if (seen.has(e.pub)) err('evidence', `התנגשות מזהה ציבורי בין "${seen.get(e.pub)}" ל-"${e.id}"`);
        seen.set(e.pub, e.id);
      }
    } catch { /* שגיאות מבנה מדווחות למעלה */ }
  }

  stats.suspects = suspectIds.size;
  stats.evidence = evIds.size;
  stats.chats = (V.chats || []).length;
  stats.messages = (V.chats || []).reduce((n, ch) => n + (ch.messages || []).length, 0);
  stats.gallery = (V.gallery || []).length;
  stats.notes = (V.notes || []).length;
  stats.documents = (c.police.documents || []).length;
  stats.events = (c.events || []).length;
  stats.hints = (c.hints || []).length;
  stats.timeline = (c.timeline || []).length;
  return { errors, stats, case: c };
}
