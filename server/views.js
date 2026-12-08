// סינון המצב לפי תפקיד. תוכן נעול, תוכן של הטלפון השני והפתרון לא עוזבים את השרת.
import { met, contentVisible } from './caseLoader.js';

function common(c, idx, s, present) {
  const last = c.meta.acts.length;
  const act = s.act > 0 ? c.meta.acts[s.act - 1] : null;
  const breaks = (sid) => s.log[sid]?.filter((l) => l.k === 'c' && l.r === 'break').length || 0;
  const view = {
    gameId: s.gameId,
    title: c.meta.title,
    subtitle: c.meta.subtitle || '',
    intro: c.meta.intro || '',
    victim: c.meta.victim || null,
    dayLabels: c.meta.dayLabels || [],
    phase: s.phase,
    act: s.act,
    acts: c.meta.acts.map((a) => ({ title: a.title, subtitle: a.subtitle || '' })),
    actIntro: act?.intro || '',
    isLastAct: s.act >= last,
    paused: s.paused,
    clock: Math.round(s.clock),
    present,
    votes: s.votes,
    budgetLeft: s.budgetLeft,
    suspects: c.suspects.map((x) => ({
      id: x.id,
      name: x.name,
      role: x.role || '',
      desc: x.desc || '',
      emoji: x.emoji || '👤',
      color: x.color || '#888',
      breaks: breaks(x.id),
    })),
    pinned: s.pinned.map((p) => {
      const e = idx.ev[p.ev];
      return { id: p.ev, title: e.title, short: e.short || '', owner: e.owner, link: s.links[p.ev] || null };
    }),
    focus: s.focus,
    focusSeq: s.focusSeq || 0,
    proposal: s.proposal,
    accusation: s.phase !== 'lobby' && s.act >= last ? c.meta.accusation : null,
    hints: s.hintOrder.map((id) => {
      const h = c.hints.find((h) => h.id === id);
      return { id, levels: h.levels.slice(0, s.hints[id]), done: met(h.done, s) };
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
      score: r.score,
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
      },
      reveal: c.epilogue.reveal || '',
      secrets: (c.epilogue.secrets || []).map((x) => ({ name: nameOf(x.suspect), emoji: c.suspects.find((y) => y.id === x.suspect)?.emoji, text: x.text })),
      stats: { clock: r.at, hints: view.hintCount, questions: Object.keys(s.asked).length, pinned: s.pinned.length },
    };
  }
  return view;
}

const evInfo = (idx, s, id) =>
  id && idx.ev[id] ? { id, title: idx.ev[id].title, pinned: s.pinned.some((p) => p.ev === id) } : undefined;

const art = (x) => (x ? { svg: x.svg, emoji: x.emoji, bg: x.bg, caption: x.caption } : undefined);

function victimView(c, idx, s) {
  const P = c.victim;
  const contacts = P.contacts || {};
  const chats = (P.chats || [])
    .filter((ch) => met(ch.requires, s))
    .map((ch) => {
      let day = 0;
      const messages = [];
      for (const m of ch.messages || []) {
        if (m.day !== undefined) day = m.day;
        if (!met(m.requires, s)) continue;
        const rec = !!(m.deleted && m.recover && met(m.recover.requires, s));
        const hidden = !!m.deleted && !rec;
        const ct = contacts[m.from] || {};
        messages.push({
          id: m.id,
          me: m.from === 'me',
          name: m.from === 'me' ? '' : ct.name || m.from,
          color: ct.color,
          system: m.kind === 'system' || undefined,
          day,
          time: m.time,
          kind: hidden ? 'deleted' : m.kind || 'text',
          text: hidden ? undefined : rec && m.recover.text !== undefined ? m.recover.text : m.text,
          recovered: rec || undefined,
          transcript: hidden ? undefined : m.transcript,
          duration: hidden ? undefined : m.duration,
          image: hidden ? undefined : art(m.image),
          evidence: hidden ? undefined : evInfo(idx, s, m.evidence),
        });
      }
      return {
        id: ch.id,
        name: ch.name,
        emoji: ch.emoji || '👤',
        color: ch.color,
        type: ch.type || 'private',
        sub: ch.sub || '',
        messages,
        unread: Math.max(0, messages.length - (s.seen.victim[ch.id] || 0)),
      };
    });
  const gallery = (P.gallery || [])
    .filter((g) => met(g.requires, s))
    .map((g) => {
      const ok = contentVisible(g, s);
      return {
        id: g.id,
        deleted: g.deleted || undefined,
        locked: !ok || undefined,
        title: ok ? g.title : undefined,
        day: g.day || 0,
        time: g.time,
        ...(ok ? art(g) : {}),
        evidence: ok ? evInfo(idx, s, g.evidence) : undefined,
        unread: ok && !s.seen.victim[g.id] ? true : undefined,
      };
    });
  const notes = (P.notes || [])
    .filter((n) => contentVisible(n, s))
    .map((n) => ({
      id: n.id,
      title: n.title,
      time: n.time || '',
      body: n.body,
      evidence: evInfo(idx, s, n.evidence),
      unread: !s.seen.victim[n.id] || undefined,
    }));
  return { owner: P.owner, wallpaper: P.wallpaper, chats, gallery, notes };
}

function policeView(c, idx, s) {
  const documents = (c.police.documents || [])
    .filter((d) => contentVisible(d, s))
    .map((d) => ({
      id: d.id,
      title: d.title,
      kind: d.kind || 'document',
      meta: d.meta || '',
      body: d.body,
      svg: d.svg,
      evidence: evInfo(idx, s, d.evidence),
      unread: !s.seen.police[d.id] || undefined,
    }));
  const I = c.interrogations;
  const suspects = Object.entries(I.suspects || {}).map(([sid, sus]) => {
    const cur = sus.versions[s.versions[sid]];
    const allQ = [...(sus.questions || []), ...sus.versions.flatMap((v) => v.questions || [])];
    const transcript = (s.log[sid] || []).map((l) => {
      if (l.k === 's') {
        const v = sus.versions[idx.versions[l.v].index];
        return { k: 's', text: v.statement, current: v.id === cur.id, evidence: evInfo(idx, s, v.evidence) };
      }
      if (l.k === 'q') {
        const q = allQ.find((q) => q.id === l.q);
        return { k: 'q', text: q.text, answer: q.answer, evidence: evInfo(idx, s, q.evidence) };
      }
      const title = idx.ev[l.ev]?.title || '';
      if (l.r === 'break') {
        const v = sus.versions[idx.versions[l.v].index];
        return { k: 'c', ev: title, r: 'break', text: v.breaks[l.i].reaction };
      }
      if (l.r === 'react') return { k: 'c', ev: title, r: 'react', text: sus.reactions[l.i].text };
      return { k: 'c', ev: title, r: 'miss', text: (sus.deflect || [])[l.i] || 'אין לי מה להגיד על זה.' };
    });
    const questions = [...(sus.questions || []), ...(cur.questions || [])]
      .filter((q) => !s.asked[q.id] && met(q.requires, s))
      .map((q) => ({ id: q.id, text: q.text }));
    return { id: sid, transcript, questions, cooldownUntil: s.cooldown[sid] || 0 };
  });
  return { documents, suspects };
}

function tvView(c, idx, s, view) {
  view.pinned = view.pinned.map((p) => ({ ...p, detail: idx.ev[p.id].detail || '' }));
  view.timeline = (c.timeline || [])
    .filter((t) => met(t.requires, s))
    .map((t) => ({ id: t.id, day: t.day || 0, time: t.time, text: t.text, suspect: t.suspect || null }))
    .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  view.map = c.meta.map || null;
}

export function buildView(role, c, idx, s, present) {
  const view = common(c, idx, s, present);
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
  return view;
}
