// סינון המצב לפי תפקיד. תוכן נעול, תוכן של הטלפון השני והפתרון לא עוזבים את השרת.
import { met, contentVisible, unlocked } from './caseLoader.js';
import { askable, boardSlots, levelText, hintPhone, UNDO_LABEL, LOCK_TRIES } from './engine.js';

/** מזהה ציבורי של ראיה (או null) */
const pubOf = (idx, ev) => (ev && idx.ev[ev]?.pub) || null;

const EARLY = 'לא ברור לי מה זה קשור למה שאמרתי עכשיו.';
const CLOSE = 'רגע. מה בדיוק אתם רוצים להגיד בזה?';
const DEFLECT = 'אין לי מה להגיד על זה.';
/** מה החשוד עונה להטחה, לפי התוצאה שנרשמה בתמליל */
function confrontText(idx, sus, l) {
  const claim = idx.claims[l.cl]?.claim;
  if (l.r === 'break') return claim.breaks[l.i].reaction;
  if (l.r === 'react') return (l.on === 'claim' ? claim.reactions : sus.reactions)[l.i].text;
  if (l.r === 'early') return sus.early || EARLY;
  if (l.r === 'close') return sus.close || CLOSE;
  return (sus.deflect || [])[l.i] || DEFLECT;
}

function common(c, idx, s, present, env) {
  const last = c.meta.acts.length;
  const act = s.act > 0 ? c.meta.acts[s.act - 1] : null;
  const breaks = (sid) => s.log[sid]?.filter((l) => l.k === 'c' && l.r === 'break').length || 0;
  const evTitle = (id) => idx.ev[id]?.title || '';
  const appeared = (id) => !!idx.ev[id] && !!idx.items[idx.ev[id].container]?.visible(s);
  const shown = (list) => (list.some(appeared) ? list.filter(appeared) : list);
  const view = {
    gameId: s.gameId,
    // עולה בכל ביטול מעמוד הניהול: הטלפונים מאפסים את מה שכבר דיווחו כנקרא
    undoSeq: s.undoSeq || 0,
    title: c.meta.title,
    subtitle: c.meta.subtitle || '',
    intro: c.meta.intro || '',
    victim: c.meta.victim || null,
    dayLabels: c.meta.dayLabels || [],
    joinUrl: env?.publicUrl || null,
    lanUrl: env?.lanUrl || null,
    timeScale: env?.timeScale || 1,
    phase: s.phase,
    act: s.act,
    acts: c.meta.acts.map((a) => ({ title: a.title, subtitle: a.subtitle || '' })),
    // מה שהטלוויזיה דיווחה על עצמה (null = עוד לא ידוע). לאזהרה בטלפונים כשאין קול או קול עברי
    tv: { sound: s.tv?.sound ?? null, voice: s.tv?.voice ?? null },
    // הטלפון שמנסח עכשיו האשמה / מחזיק את כפתור האישור (רק כשהוא מחובר)
    drafting: s.drafting && present?.[s.drafting] ? s.drafting : null,
    holding: s.holding && present?.[s.holding] ? s.holding : null,
    rejected: s.rejected || null,
    // עד שהטלוויזיה מדווחת כמה עמודים יש, הטלפונים יכולים לדפדף קדימה; לא מציגים עמוד שלא קיים
    endPage: s.tv?.pages ? Math.min(s.endPage || 0, s.tv.pages - 1) : s.endPage || 0,
    endPages: s.tv?.pages || 0,
    actIntro: act?.intro || '',
    actReady: act ? met(act.ready, s) : true,
    isLastAct: s.act >= last,
    paused: s.paused,
    clock: Math.round(s.clock),
    present,
    votes: s.votes,
    budgetLeft: s.budgetLeft,
    boardSlots: boardSlots(c),
    suspects: c.suspects.map((x) => ({
      id: x.id,
      name: x.name,
      short: x.short || x.name,
      gender: x.gender === 'm' || x.gender === 'f' ? x.gender : null,
      role: x.role || '',
      desc: x.desc || '',
      emoji: x.emoji || '👤',
      color: x.color || '#888',
      breaks: breaks(x.id),
    })),
    pinned: s.pinned.map((p) => {
      const e = idx.ev[p.ev];
      return { id: e.pub, title: e.title, sub: e.sub || '', short: e.short || '', owner: e.owner, src: e.container, link: s.links[p.ev] || null };
    }),
    // מזהי ראיה יוצאים תמיד כמזהים ציבוריים אחידים (pubId)
    focus: pubOf(idx, s.focus),
    focusSuspect: s.focusSuspect,
    focusSeq: s.focusSeq || 0,
    proposal: s.proposal && { ...s.proposal, proof: Object.fromEntries(Object.entries(s.proposal.proof).map(([k, v]) => [k, v.map((x) => pubOf(idx, x))])) },
    accusation: s.phase !== 'lobby' && s.act >= last ? c.meta.accusation : null,
    hints: s.hintOrder.map((id) => {
      const h = c.hints.find((h) => h.id === id);
      return { id, suspect: h.suspect || null, phone: hintPhone(h, s.hints[id] - 1), levels: h.levels.slice(0, s.hints[id]).map(levelText), done: met(h.done, s) };
    }),
    hintCount: Object.values(s.hints).reduce((a, b) => a + b, 0),
    feed: s.feed.slice(-6),
    result: null,
  };
  if (s.phase === 'ended' && s.result) {
    const r = s.result;
    const sol = c.solution;
    const acc = c.meta.accusation;
    const ending = c.epilogue.endings.find((e) => e.id === r.ending);
    const nameOf = (id) => c.suspects.find((x) => x.id === id)?.name || '';
    view.result = {
      correct: r.correct,
      proofOk: r.proofOk,
      score: r.score,
      proofScore: r.proofScore,
      ending: { title: ending.title, text: ending.text },
      guess: {
        culprit: nameOf(r.proposal.culprit),
        motive: acc.motives.find((m) => m.id === r.proposal.motive)?.text || '',
        method: acc.methods.find((m) => m.id === r.proposal.method)?.text || '',
      },
      truth: {
        culprit: nameOf(sol.culprit),
        motive: acc.motives.find((m) => m.id === sol.motive)?.text || '',
        method: acc.methods.find((m) => m.id === sol.method)?.text || '',
        // רק ראיות שהופיעו במשחק הזה (כשאף אחת לא הופיעה: כל הרשימה), כדי לא להציג פריט שהשחקנים לא יכלו לראות
        proof: Object.fromEntries(['culprit', 'motive', 'method'].map((k) => [k, shown(sol.proof[k]).map(evTitle)])),
      },
      reveal: c.epilogue.reveal || '',
      secrets: (c.epilogue.secrets || []).map((x) => ({ name: nameOf(x.suspect), emoji: c.suspects.find((y) => y.id === x.suspect)?.emoji, text: x.text })),
      stars: Number.isInteger(r.stars) ? r.stars : null,
      stats: {
        clock: r.at,
        hints: view.hintCount,
        questions: Object.keys(s.asked).length,
        pinned: s.pinned.length,
        breaks: view.suspects.reduce((n, x) => n + x.breaks, 0),
        // אורך הערב בזמן אמיתי (כולל הפסקות), כשידוע
        evening: s.wall?.start && s.wall?.end ? s.wall.end - s.wall.start : 0,
        endedAt: s.wall?.end || 0,
        phones: { victim: { ...(s.stats?.victim || {}) }, police: { ...(s.stats?.police || {}) } },
      },
      // מה פספסתם: מונים בלבד, בלי לומר מה
      missed: missed(c, s),
    };
  }
  return view;
}

/** פריטים שהופיעו ולא נפתחו אף פעם, וגרסאות שלא נחשפו. מונים בלבד */
function missed(c, s) {
  const opened = (id) => `open:${id}` in s.flags;
  let items = 0;
  for (const ch of c.victim.chats || []) {
    if (!met(ch.requires, s)) continue;
    const msgs = (ch.messages || []).filter((m) => met(m.requires, s));
    if (!unlocked(ch, s) || !msgs.some((m) => opened(m.id))) items += 1;
  }
  const one = (x) => met(x.requires, s) && (!unlocked(x, s) || (contentVisible(x, s) && !opened(x.id)));
  for (const x of [...(c.victim.gallery || []), ...(c.victim.notes || []), ...(c.police.documents || [])]) if (one(x)) items += 1;
  let versions = 0;
  for (const [sid, sus] of Object.entries(c.interrogations.suspects || {})) versions += Math.max(0, (sus.versions || []).length - 1 - (s.versions[sid] || 0));
  return { items, versions };
}

/**
 * טלוויזיה: "איפה אנחנו עומדים", להפסקה בין המערכות ולהשהיה. רק מה שכבר נחשף:
 * גרסה ושבירות לכל חשוד, מונה הלוח, נעילות, שאלות ורמזים, הכותרות האחרונות והראיות האחרונות.
 */
function recap(c, idx, s, view) {
  const locks = [...(c.victim.chats || []), ...(c.victim.gallery || []), ...(c.victim.notes || []), ...(c.police.documents || [])].filter((x) => x.lock && met(x.requires, s));
  const opened = locks.filter((x) => unlocked(x, s)).length;
  const hintReady = (c.hints || []).some(
    (h) => met(h.requires, s) && !met(h.done, s) && (s.hints[h.id] || 0) < h.levels.length,
  );
  return {
    suspects: view.suspects.map((x) => ({ id: x.id, version: (s.versions[x.id] || 0) + 1, breaks: x.breaks, asked: (s.log[x.id] || []).filter((l) => l.k === 'q').length })),
    board: { victim: s.pinned.filter((p) => p.by === 'victim').length, police: s.pinned.filter((p) => p.by === 'police').length, slots: boardSlots(c) },
    locks: { opened, left: locks.length - opened },
    questionsLeft: s.budgetLeft,
    asked: Object.keys(s.asked).length,
    hints: view.hintCount,
    hintReady,
    feed: s.feed.filter((f) => f.kind !== 'pin').slice(-4).map((f) => ({ text: f.text, kind: f.kind })),
    pins: s.pinned.slice(-4).reverse().map((p) => ({ title: idx.ev[p.ev]?.title || '', owner: idx.ev[p.ev]?.owner || p.by })),
  };
}

/** לעמוד הניהול: תווית הצעד שיבוטל (בלי התוכן) ומה שהטלוויזיה דיווחה */
export function adminExtras(s) {
  return { undoLabel: UNDO_LABEL[s.lastKind] || null, tv: { sound: s.tv?.sound ?? null, voice: s.tv?.voice ?? null } };
}

/** מידע הסימון של פריט: כל פריט תוכן ניתן לסימון */
const pinInfo = (idx, s, itemId) => {
  const ev = idx.items[itemId]?.ev;
  return ev ? { id: idx.ev[ev].pub, pinned: s.pinned.some((p) => p.ev === ev) } : undefined;
};
const art = (x) => (x ? { svg: x.svg, emoji: x.emoji, bg: x.bg, caption: x.caption } : undefined);
/** numeric: כל הקודים האפשריים הם ספרות בלבד, ואז הטלפונים מציגים מקלדת ספרות. הקוד עצמו לא נשלח */
const lockInfo = (x, s) => ({
  prompt: x.lock.prompt || 'הקלידו את הקוד',
  until: s.lockUntil[x.id] || 0,
  tries: s.lockTries?.[x.id] || 0,
  // ניסיונות שנשארו לפני החסימה הבאה
  left: LOCK_TRIES - ((s.lockTries?.[x.id] || 0) % LOCK_TRIES),
  numeric: [x.lock.code, ...(x.lock.alt || [])].every((c) => /^\d+$/.test(String(c ?? '').trim())) || undefined,
});
/** פריט שלא היה זמין בפתיחת המשחק (הגיע במערכה מאוחרת, באירוע או בשחזור): רק כאלה נספרים בתגי "חדש" */
const START = { act: 1, flags: {} };
const late = (...xs) => xs.some((x) => x && !met(x.requires, START)) || undefined;

function victimView(c, idx, s) {
  const P = c.victim;
  const contacts = P.contacts || {};
  const seen = s.seen.victim;
  const chats = (P.chats || [])
    .filter((ch) => met(ch.requires, s))
    .map((ch) => {
      const base = { id: ch.id, name: ch.name, emoji: ch.emoji || '👤', color: ch.color, type: ch.type || 'private', sub: ch.sub || '' };
      if (!unlocked(ch, s)) return { ...base, lock: lockInfo(ch, s), messages: [], unread: 0 };
      let day = 0;
      const messages = [];
      for (const m of ch.messages || []) {
        if (m.day !== undefined) day = m.day;
        if (!met(m.requires, s)) continue;
        const rec = !!(m.deleted && m.recover && met(m.recover.requires, s));
        const hidden = !!m.deleted && !rec;
        const ct = contacts[m.from] || {};
        const key = rec ? `${m.id}~r` : m.id;
        messages.push({
          id: m.id,
          key,
          isNew: (!hidden && !seen[key]) || undefined,
          late: rec || late(ch, m),
          me: m.from === 'me',
          name: m.from === 'me' ? '' : ct.name || m.from,
          color: ct.color,
          day,
          time: m.time,
          kind: hidden ? 'deleted' : m.kind || 'text',
          text: hidden ? undefined : rec && m.recover.text !== undefined ? m.recover.text : m.text,
          recovered: rec || undefined,
          transcript: hidden ? undefined : m.transcript,
          duration: hidden ? undefined : m.duration,
          image: hidden ? undefined : art(m.image),
          pin: hidden || m.kind === 'system' ? undefined : pinInfo(idx, s, m.id),
        });
      }
      return { ...base, messages, unread: messages.filter((m) => m.isNew).length };
    });
  const gallery = (P.gallery || [])
    .filter((g) => met(g.requires, s))
    .map((g) => {
      const base = { id: g.id, key: g.id, deleted: g.deleted || undefined, day: g.day || 0, time: g.time };
      if (!unlocked(g, s)) return { ...base, lock: lockInfo(g, s) };
      if (!contentVisible(g, s)) return { ...base, gone: true };
      return { ...base, title: g.title, ...art(g), pin: pinInfo(idx, s, g.id), isNew: !seen[g.id] || undefined, late: late(g, g.deleted && g.recover) };
    });
  const notes = (P.notes || [])
    .filter((n) => met(n.requires, s))
    .map((n) => {
      const base = { id: n.id, key: n.id, time: n.time || '' };
      if (!unlocked(n, s)) return { ...base, title: n.title, lock: lockInfo(n, s) };
      // פתק שנמחק ועוד לא שוחזר: רק המציין, בלי הכותרת והתוכן (כמו בגלריה)
      if (!contentVisible(n, s)) return { ...base, deleted: true, gone: true };
      return { ...base, title: n.title, deleted: n.deleted || undefined, body: n.body, pin: pinInfo(idx, s, n.id), isNew: !seen[n.id] || undefined, late: late(n, n.deleted && n.recover) };
    });
  return { owner: P.owner, wallpaper: P.wallpaper, chats, gallery, notes };
}

function claimsOf(v) {
  return (v.claims || []).map((cl) => ({ id: cl.id, text: cl.text }));
}

function policeView(c, idx, s) {
  const seen = s.seen.police;
  const documents = (c.police.documents || [])
    .filter((d) => met(d.requires, s))
    .map((d) => {
      const base = { id: d.id, key: d.id, title: d.title, kind: d.kind || 'document', meta: d.meta || '' };
      if (!unlocked(d, s)) return { ...base, lock: lockInfo(d, s) };
      if (!contentVisible(d, s)) return null;
      return { ...base, body: d.body, svg: d.svg, pin: pinInfo(idx, s, d.id), isNew: !seen[d.id] || undefined, late: late(d) };
    })
    .filter(Boolean);
  const I = c.interrogations;
  const suspects = Object.entries(I.suspects || {}).map(([sid, sus]) => {
    const cur = sus.versions[s.versions[sid]];
    const allQ = [...(sus.questions || []), ...sus.versions.flatMap((v) => v.questions || [])];
    const claimText = (id) => idx.claims[id]?.claim.text || '';
    const transcript = (s.log[sid] || []).map((l) => {
      if (l.k === 's') {
        const v = sus.versions[idx.versions[l.v].index];
        const current = v.id === cur.id;
        return { k: 's', current, claims: (v.claims || []).map((cl) => ({ id: cl.id, text: cl.text, pin: pinInfo(idx, s, cl.id) })) };
      }
      if (l.k === 'q') {
        const q = allQ.find((q) => q.id === l.q);
        return { k: 'q', text: q.text, answer: q.answer, pin: pinInfo(idx, s, q.id) };
      }
      return { k: 'c', ev: idx.ev[l.ev]?.title || '', claim: claimText(l.cl), cl: l.cl, r: l.r, text: confrontText(idx, sus, l), left: l.left, mute: l.mute || undefined };
    });
    return {
      id: sid,
      transcript,
      claims: claimsOf(cur),
      questions: askable(c, s, sid).map((q) => ({ id: q.id, text: q.text })),
      cooldownUntil: s.cooldown[sid] || 0,
      isNew: !seen[cur.id] || undefined,
      versionKey: cur.id,
    };
  });
  return { documents, suspects };
}

/**
 * טלוויזיה: הרגע האחרון בחקירה של חשוד (שאלה ותשובה, הטחה ותוצאה), כדי שגם מי שמחזיק את הטלפון של הקורבן יעקוב.
 * רק מה שכבר נאמר בחדר החקירות (אותו תמליל שבתיק המשטרה). גרסאות שעוד לא נחשפו והפתרון לא נשלחים.
 */
function tvInterro(c, idx, s, sid, sus) {
  const log = s.log[sid] || [];
  const out = { n: log.length, silentUntil: s.cooldown[sid] || 0, q: null, c: null };
  const allQ = [...(sus.questions || []), ...sus.versions.flatMap((v) => v.questions || [])];
  for (let i = log.length - 1; i >= 0 && !(out.q && out.c); i--) {
    const l = log[i];
    if (l.k === 'q' && !out.q) {
      const q = allQ.find((q) => q.id === l.q);
      if (q) out.q = { at: i, text: q.text, answer: q.answer };
    } else if (l.k === 'c' && !out.c) {
      const claim = idx.claims[l.cl]?.claim;
      out.c = { at: i, r: l.r, ev: idx.ev[l.ev]?.title || '', evId: pubOf(idx, l.ev), claim: claim?.text || '', claimId: l.cl, text: confrontText(idx, sus, l) };
    }
  }
  return out;
}

/** טלוויזיה: התמונה של פריט גלריה או של הודעה עם תמונה, כדי שראיה מצולמת תיראה על הלוח כתצלום */
function tvArt(c, it) {
  const x =
    it?.kind === 'gallery'
      ? (c.victim.gallery || []).find((g) => g.id === it.id)
      : it?.kind === 'message'
        ? (c.victim.chats || []).find((ch) => ch.id === it.chat)?.messages?.find((m) => m.id === it.id)?.image
        : null;
  return x && (x.svg || x.emoji) ? { svg: x.svg, emoji: x.emoji, bg: x.bg } : undefined;
}

function tvView(c, idx, s, view) {
  // kind = סוג הפריט המקורי (message | gallery | note | doc | answer | claim), כדי שהלוח יציג כל ראיה כחפץ מהסוג שלה
  view.pinned = view.pinned.map((p) => {
    const e = idx.ev[idx.byPub[p.id]];
    const it = idx.items[e.container];
    return { ...p, sub: p.sub || e.sub || '', kind: it?.kind || '', art: tvArt(c, it) };
  });
  view.timeline = (c.timeline || [])
    .filter((t) => met(t.requires, s))
    .map((t) => ({
      id: t.id,
      day: t.day || 0,
      time: t.time,
      text: t.text,
      suspect: t.suspect || null,
      place: t.place || null,
      // "claim" = לפי דברי חשוד, עד שמתקבל אימות
      claim: (t.kind === 'claim' && !(t.confirmedBy && met(t.confirmedBy, s))) || undefined,
      // "disproved" = ראיה מאוחרת הפריכה את הרשומה. נשארת על הציר, מחוקה בקו
      disproved: (t.disprovedBy && met(t.disprovedBy, s)) || undefined,
    }))
    .map((t) => (t.disproved ? { ...t, claim: undefined } : t))
    .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  view.map = c.meta.map || null;
  // תיק חשוד לתצוגה משותפת: הגרסה הנוכחית שלו גלויה לשני השחקנים על המסך
  view.statements = Object.fromEntries(
    Object.entries(c.interrogations.suspects || {}).map(([sid, sus]) => [sid, s.phase === 'lobby' ? [] : claimsOf(sus.versions[s.versions[sid]]).map((x) => x.text)]),
  );
  view.interro = Object.fromEntries(Object.entries(c.interrogations.suspects || {}).map(([sid, sus]) => [sid, tvInterro(c, idx, s, sid, sus)]));
  view.recap = s.phase === 'play' || s.phase === 'interlude' ? recap(c, idx, s, view) : null;
  view.tvCmd = s.tvCmd || { k: null, seq: 0 };
}

/** כמה פריטים שהגיעו באמצע המשחק (לא היו בפתיחה) עוד לא נפתחו, בכל טלפון. לאזהרה לפני מעבר מערכה */
function unreadNew(c, idx, s, view) {
  const phone = view.phone || victimView(c, idx, s);
  const file = view.file || policeView(c, idx, s);
  const fresh = (x) => (x.isNew && x.late ? 1 : 0);
  const victim =
    phone.chats.reduce((n, ch) => n + ch.messages.filter((m) => m.kind !== 'deleted' && m.kind !== 'system').reduce((k, m) => k + fresh(m), 0), 0) +
    phone.gallery.reduce((n, g) => n + fresh(g), 0) +
    phone.notes.reduce((n, x) => n + fresh(x), 0);
  const police = file.documents.reduce((n, d) => n + fresh(d), 0);
  return { victim, police };
}

export function buildView(role, c, idx, s, present, env) {
  const view = common(c, idx, s, present, env);
  view.role = role;
  const notifsFor = (r) => s.notifs.filter((n) => n.to.includes(r)).map(({ to, ...n }) => n);
  if (role === 'victim') {
    view.notifs = notifsFor('victim');
    if (s.phase !== 'lobby') view.phone = victimView(c, idx, s);
  } else if (role === 'police') {
    view.notifs = notifsFor('police');
    if (s.phase !== 'lobby') view.file = policeView(c, idx, s);
  } else if (role === 'tv') {
    tvView(c, idx, s, view);
  }
  if (s.phase === 'play' || s.phase === 'interlude') view.unreadNew = unreadNew(c, idx, s, view);
  return view;
}
