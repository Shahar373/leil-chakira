// טעינת תיק מהדיסק ובניית אינדקס. אין כאן שום לוגיקה ספציפית לתיק.
import fs from 'node:fs';
import path from 'node:path';

export const CASE_FILES = {
  meta: 'case.json',
  suspects: 'suspects.json',
  evidence: 'evidence.json',
  victim: 'victim-phone.json',
  police: 'police-file.json',
  interrogations: 'interrogations.json',
  events: 'events.json',
  hints: 'hints.json',
  timeline: 'timeline.json',
  solution: 'solution.json',
  epilogue: 'epilogue.json',
};

export function loadCase(dir) {
  const c = {};
  for (const [key, file] of Object.entries(CASE_FILES)) {
    c[key] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
  return c;
}

export function listCases(root) {
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'case.json')))
    .map((d) => {
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(root, d.name, 'case.json'), 'utf8'));
        return { id: d.name, title: meta.title || d.name };
      } catch {
        return { id: d.name, title: d.name };
      }
    });
}

/** תנאי פתיחה: { act?, all?: [flag], any?: [flag] } */
export function met(req, state) {
  if (!req) return true;
  if (req.act && state.act < req.act) return false;
  if (req.all && !req.all.every((f) => f in state.flags)) return false;
  if (req.any && req.any.length && !req.any.some((f) => f in state.flags)) return false;
  return true;
}

/** תוכן של פריט גלוי (פריט מחוק גלוי רק אחרי שחזור) */
export function contentVisible(item, state) {
  if (!met(item.requires, state)) return false;
  if (item.deleted) return !!item.recover && met(item.recover.requires, state);
  return true;
}

/**
 * אינדקס: כל פריט תוכן בתיק עם פונקציית נראות, ומיפוי ראיה -> הפריט שמכיל אותה.
 * items[id] = { id, owner: 'victim'|'police', kind, evidence?, visible(state) }
 */
export function buildIndex(c) {
  const items = {};
  const ev = {};
  const versions = {}; // versionId -> { suspect, index }
  const questions = {}; // questionId -> { suspect, version|null, q }
  const add = (it) => {
    items[it.id] = it;
  };

  for (const e of c.evidence) ev[e.id] = { ...e, container: null, owner: null };

  for (const chat of c.victim.chats || []) {
    const chatVis = (s) => met(chat.requires, s);
    add({ id: chat.id, owner: 'victim', kind: 'chat', visible: chatVis });
    for (const m of chat.messages || []) {
      add({
        id: m.id,
        owner: 'victim',
        kind: 'message',
        evidence: m.evidence,
        // הודעה מחוקה בלי אפשרות שחזור נחשבת "גלויה" כשהמציין שלה מוצג
        visible: (s) => chatVis(s) && (m.deleted && !m.recover ? met(m.requires, s) : contentVisible(m, s)),
      });
    }
  }
  for (const g of c.victim.gallery || [])
    add({ id: g.id, owner: 'victim', kind: 'gallery', evidence: g.evidence, visible: (s) => contentVisible(g, s) });
  for (const n of c.victim.notes || [])
    add({ id: n.id, owner: 'victim', kind: 'note', evidence: n.evidence, visible: (s) => contentVisible(n, s) });
  for (const d of c.police.documents || [])
    add({ id: d.id, owner: 'police', kind: 'doc', evidence: d.evidence, visible: (s) => contentVisible(d, s) });

  for (const [sid, sus] of Object.entries(c.interrogations.suspects || {})) {
    const addQ = (q, vid) => {
      questions[q.id] = { suspect: sid, version: vid, q };
      add({ id: q.id, owner: 'police', kind: 'answer', evidence: q.evidence, visible: (s) => !!s.asked[q.id] });
    };
    for (const q of sus.questions || []) addQ(q, null);
    (sus.versions || []).forEach((v, i) => {
      versions[v.id] = { suspect: sid, index: i };
      add({
        id: v.id,
        owner: 'police',
        kind: 'statement',
        evidence: v.evidence,
        visible: (s) => `ver:${v.id}` in s.flags,
      });
      for (const q of v.questions || []) addQ(q, v.id);
    });
  }

  for (const it of Object.values(items)) {
    if (it.evidence && ev[it.evidence]) {
      ev[it.evidence].container = it.id;
      ev[it.evidence].owner = it.owner;
    }
  }
  return { items, ev, versions, questions };
}
