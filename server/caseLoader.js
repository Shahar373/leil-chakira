// טעינת תיק מהדיסק ובניית אינדקס. אין כאן שום לוגיקה ספציפית לתיק.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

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

/** פריט נעול בקוד נפתח רק אחרי פעולת unlock */
export const unlocked = (item, state) => !item.lock || `unlock:${item.id}` in state.flags;

/** תוכן של פריט גלוי (פריט מחוק גלוי רק אחרי שחזור, פריט נעול רק אחרי פתיחה) */
export function contentVisible(item, state) {
  if (!met(item.requires, state) || !unlocked(item, state)) return false;
  if (item.deleted) return !!item.recover && met(item.recover.requires, state);
  return true;
}

/**
 * מזהה ציבורי של ראיה: גיבוב קצר ויציב, זהה בצורתו לכל פריט. הלקוחות רואים רק אותו,
 * כך שאי אפשר להבחין בין ראיה שהוגדרה בתיק לבין פריט רגיל לפי המזהה.
 */
export const pubId = (caseId, evId) => 'p' + crypto.createHash('sha1').update(`${caseId}|${evId}`).digest('hex').slice(0, 10);

export const normCode = (s) => String(s ?? '').toLowerCase().replace(/[\s\-_.:/]/g, '');
/** קיצור טקסט: חותכים בגבול מילה (ולעולם לא בתוך שעה או מספר), ומוסיפים … */
const clip = (s, n = 160) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  let cut = n - 1;
  if (s[cut] !== ' ') {
    const sp = s.lastIndexOf(' ', cut);
    if (sp >= n * 0.5) cut = sp;
  }
  return s.slice(0, cut).replace(/[\s,;:·\-–(]+$/, '') + '…';
};

/**
 * אינדקס: כל פריט תוכן בתיק עם פונקציית נראות. כל פריט תוכן ניתן לסימון ללוח:
 * לפריט שהוגדרה לו ראיה ב-evidence.json משתמשים בה, ולשאר נוצרת ראיה אוטומטית (x_<id>)
 * מהטקסט עצמו. כך הממשק לא מסגיר אילו פריטים חשובים.
 */
export function buildIndex(c) {
  const items = {}; // id -> { id, owner, kind, ev, text, lock?, visible(state), listed(state) }
  const ev = {}; // evidence id -> { id, title, short, detail, owner, container, authored }
  const versions = {}; // versionId -> { suspect, index }
  const claims = {}; // claimId -> { suspect, version, claim }
  const questions = {}; // questionId -> { suspect, version|null, q }
  const byPub = {}; // מזהה ציבורי -> מזהה ראיה
  const authored = Object.fromEntries((c.evidence || []).map((e) => [e.id, e]));
  const susClaims = (sid) => {
    const s = c.suspects.find((x) => x.id === sid);
    return s?.gender === 'm' ? `${s.name} טוען` : s?.gender === 'f' ? `${s.name} טוענת` : `הגרסה של ${susName(sid)}`;
  };
  const susName = (sid) => c.suspects.find((s) => s.id === sid)?.name || sid;
  const contacts = c.victim.contacts || {};

  const add = (it, auto) => {
    items[it.id] = it;
    if (!auto) return;
    const a = it.evidence && authored[it.evidence];
    const id = a ? a.id : `x_${it.id}`;
    it.ev = id;
    // התצוגה זהה לכל הפריטים מאותו סוג, בין אם הוגדרה להם ראיה ובין אם לא: אחרת הכותרת מסגירה מה חשוב.
    // title/short ב-evidence.json הם הערות כתיבה בלבד ולא מוצגים.
    ev[id] = {
      id,
      pub: pubId(c.meta?.id || '', id),
      title: clip(auto.title, 60),
      // שורת מקור קצרה (מי · איפה · מתי), לתצוגה מתחת לכותרת
      sub: clip(auto.sub || '', 80),
      short: clip(auto.short),
      owner: it.owner,
      container: it.id,
      authored: !!a,
    };
    byPub[ev[id].pub] = id;
  };

  for (const chat of c.victim.chats || []) {
    const chatListed = (s) => met(chat.requires, s);
    const chatVis = (s) => chatListed(s) && unlocked(chat, s);
    add({ id: chat.id, owner: 'victim', kind: 'chat', lock: chat.lock, text: '', visible: chatVis, listed: chatListed });
    for (const m of chat.messages || []) {
      const who = m.from === 'me' ? c.victim.owner : contacts[m.from]?.name || m.from;
      const body = m.deleted ? m.recover?.text ?? m.text : m.text;
      const text = [body, m.transcript, m.image?.caption].filter(Boolean).join(' ');
      const it = {
        id: m.id,
        owner: 'victim',
        kind: 'message',
        chat: chat.id,
        evidence: m.evidence,
        text,
        // הודעה מחוקה בלי אפשרות שחזור נחשבת "גלויה" כשהמציין שלה מוצג
        visible: (s) => chatVis(s) && (m.deleted && !m.recover ? met(m.requires, s) : contentVisible(m, s)),
      };
      if (m.kind === 'system' || (m.deleted && !m.recover)) add(it);
      else {
        // הכותרת היא ההודעה עצמה: "מי · צ׳אט · שעה" זהה לכל ההודעות באותו צ׳אט ולא אומר כלום על הלוח
        const where = [...new Set([who, chat.name])].join(' · ') + (m.time ? ` · ${m.time}` : '');
        add(it, { title: text || where, sub: where, short: text });
      }
    }
  }
  const simple = (list, owner, kind, mk) => {
    for (const x of list || []) {
      const { title, short, text } = mk(x);
      add(
        {
          id: x.id,
          owner,
          kind,
          evidence: x.evidence,
          lock: x.lock,
          text: text || '',
          visible: (s) => contentVisible(x, s),
          listed: (s) => met(x.requires, s),
        },
        { title, short },
      );
    }
  };
  simple(c.victim.gallery, 'victim', 'gallery', (g) => ({ title: `${g.title} · ${g.time}`, short: g.caption || g.title, text: `${g.title} ${g.caption || ''}` }));
  simple(c.victim.notes, 'victim', 'note', (n) => ({ title: `פתק: ${n.title}`, short: n.body, text: `${n.title} ${n.body}` }));
  simple(c.police.documents, 'police', 'doc', (d) => ({ title: d.title, short: d.body, text: `${d.title} ${d.meta || ''} ${d.body}` }));

  for (const [sid, sus] of Object.entries(c.interrogations.suspects || {})) {
    const addQ = (q, vid) => {
      questions[q.id] = { suspect: sid, version: vid, q };
      add(
        { id: q.id, owner: 'police', kind: 'answer', evidence: q.evidence, text: `${q.text} ${q.answer}`, visible: (s) => !!s.asked[q.id] },
        { title: q.answer, sub: `${susName(sid)} · תשובה בחקירה`, short: q.answer },
      );
    };
    for (const q of sus.questions || []) addQ(q, null);
    (sus.versions || []).forEach((v, i) => {
      versions[v.id] = { suspect: sid, index: i };
      const reached = (s) => `ver:${v.id}` in s.flags;
      add({ id: v.id, owner: 'police', kind: 'version', text: '', visible: reached });
      for (const cl of v.claims || []) {
        claims[cl.id] = { suspect: sid, version: v.id, claim: cl };
        add(
          { id: cl.id, owner: 'police', kind: 'claim', evidence: cl.evidence, text: cl.text, visible: reached },
          { title: cl.text, sub: susClaims(sid), short: cl.text },
        );
      }
      for (const q of v.questions || []) addQ(q, v.id);
    });
  }
  return { items, ev, versions, claims, questions, byPub };
}
