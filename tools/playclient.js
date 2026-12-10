#!/usr/bin/env node
// לקוח טקסט למשחק ניסיון אוטומטי: מתחבר כתפקיד, מציג את מה שהטלפון מציג, ושולח פעולות.
// אינו קורא שום קובץ תיק: רואה רק את מה שהשרת שולח לתפקיד, בדיוק כמו שחקן.
//
//   node tools/playclient.js <port> <role> index              תקציר: מערכה, התראות, רשימות, לוח, רמזים
//   node tools/playclient.js <port> <role> read <id>          פותח פריט (צ'אט, תמונה, פתק, מסמך, חשוד) ומסמן כנקרא
//   node tools/playclient.js <port> <role> act '<json>'       שולח פעולה, למשל '{"a":"pin","ev":"p0123abcd45"}' (מזהה ציבורי מתוך התצוגה)
//   node tools/playclient.js <port> <role> raw <path>         שדה גולמי מהתצוגה, למשל accusation או result
//
// כל הרצה מוסיפה לקובץ PLAYLOG (אם הוגדר) שורה עם מספר המילים שהוצגו, לצורך הערכת זמן קריאה.
import WebSocket from 'ws';
import fs from 'node:fs';

const [port, role, cmd, arg] = process.argv.slice(2);
if (!port || !['victim', 'police'].includes(role) || !cmd) {
  console.error('usage: playclient <port> victim|police index|read <id>|act <json>|raw <path>');
  process.exit(2);
}

const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
let view = null;
const msgs = [];
let shown = '';
const out = (s = '') => { shown += s + '\n'; };

const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k === 'svg' || k === 'color' || k === 'bg' ? undefined : v)));
const words = (s) => (s.match(/[֐-׿A-Za-z0-9]+/g) || []).length;

function waitState(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

function index(v) {
  out(`phase=${v.phase} act=${v.act}/${v.acts?.length} paused=${v.paused} clock=${Math.round((v.clock || 0) / 1000)}s budgetLeft=${v.budgetLeft} boardSlots=${JSON.stringify(v.boardSlots)} votes=${JSON.stringify(v.votes)}`);
  if (v.actIntro) out(`actIntro: ${v.actIntro}`);
  if (v.phase === 'lobby') out(`intro: ${v.intro || ''}`);
  if (v.actReady) out(`actReady: ${JSON.stringify(v.actReady)}`);
  if (v.notifs?.length) out(`notifs: ${v.notifs.slice(-8).map((n) => `[${n.title}: ${n.body}]`).join(' ')}`);
  if (v.feed?.length) out(`feed: ${v.feed.slice(-6).map((f) => f.text).join(' | ')}`);
  if (v.phone) {
    out('CHATS:');
    for (const c of v.phone.chats) out(`  ${c.id} "${c.name}" msgs=${c.messages?.length ?? 0} unread=${c.unread || 0}${c.lock ? ` LOCKED(${c.lock.prompt})` : ''}`);
    out('GALLERY: ' + v.phone.gallery.map((g) => `${g.id}${g.lock ? '(LOCKED)' : g.gone ? '(gone)' : g.isNew ? '*' : ''}`).join(' '));
    out('NOTES: ' + v.phone.notes.map((n) => (n.gone ? `${n.id} (deleted)` : `${n.id} "${n.title || ''}"${n.lock ? `(LOCKED: ${n.lock.prompt})` : n.isNew ? '*' : ''}`)).join(' | '));
  }
  if (v.file) {
    out('DOCUMENTS:');
    for (const d of v.file.documents) out(`  ${d.id} "${d.title}"${d.lock ? ` LOCKED(${d.lock.prompt})` : d.isNew ? ' *new' : ''}`);
    out('SUSPECTS (interrogation):');
    for (const s of v.file.suspects) {
      const pub = v.suspects.find((x) => x.id === s.id) || {};
      out(`  ${s.id} ${pub.name} (${pub.role || pub.short || ''}) questions=${s.questions?.length} claims=${s.claims?.length}${s.isNew ? ' *new version' : ''}${s.cooldownUntil > v.clock ? ' SILENT' : ''}`);
    }
  } else {
    out('SUSPECTS: ' + v.suspects.map((s) => `${s.id} ${s.name} (${s.role || s.short || ''}) breaks=${s.breaks || 0}`).join(' | '));
  }
  out(`BOARD (${v.pinned.length}): ` + v.pinned.map((p) => `${p.id} "${p.title}"${p.link ? `->${p.link}` : ''} [by ${p.owner}]`).join(' | '));
  out(`HINTS: count=${v.hintCount} ` + (v.hints || []).map((h) => `${h.id}${h.suspect ? `(${h.suspect})` : ''}: ${(h.levels || []).join(' / ')}`).join(' || '));
  if (v.proposal) out(`PROPOSAL pending: ${JSON.stringify(strip(v.proposal))}`);
  if (v.phase === 'ended') out(`RESULT: ${JSON.stringify(strip(v.result))}`);
}

function read(v, id) {
  const keys = [];
  const pinTxt = (p) => (p ? ` {pin:${p.id}${p.pinned ? ' PINNED' : ''}}` : '');
  const c = v.phone?.chats.find((x) => x.id === id);
  if (c) {
    if (c.lock) return out(`LOCKED: ${c.lock.prompt}`);
    out(`CHAT "${c.name}" ${c.sub || ''}`);
    for (const m of c.messages) {
      keys.push(m.key);
      const who = m.me ? v.phone.owner || 'me' : m.name || '';
      const body = m.kind === 'voice' ? `[voice ${m.duration || ''}] ${m.transcript || ''}` : m.kind === 'image' ? `[photo] ${m.image?.caption || ''} ${m.text || ''}` : m.kind === 'deleted' ? '[deleted message]' : m.text || '';
      out(`  d${m.day ?? ''} ${m.time || ''} ${who}: ${body}${m.recovered ? ` [recovered: ${m.recovered}]` : ''}${pinTxt(m.pin)}`);
    }
  }
  const g = v.phone?.gallery.find((x) => x.id === id);
  if (g) {
    if (g.gone) out(`PHOTO d${g.day} ${g.time || ''} [deleted file, not recovered]`);
    else (keys.push(g.key), out(g.lock ? `LOCKED: ${g.lock.prompt}` : `PHOTO d${g.day} ${g.time} "${g.title || ''}" ${g.emoji || ''} ${g.caption || ''}${pinTxt(g.pin)}`));
  }
  const n = v.phone?.notes.find((x) => x.id === id);
  if (n) {
    if (n.gone) out(`NOTE ${n.time || ''} [deleted note, not recovered]`);
    else (keys.push(n.key), out(n.lock ? `LOCKED: ${n.lock.prompt}` : `NOTE "${n.title}" ${n.time || ''}\n${n.body}${pinTxt(n.pin)}`));
  }
  const d = v.file?.documents.find((x) => x.id === id);
  if (d) {
    keys.push(d.key);
    if (d.lock) out(`LOCKED: ${d.lock.prompt}`);
    else out(`DOCUMENT "${d.title}" (${d.kind || ''}) ${d.meta ? JSON.stringify(d.meta) : ''}\n${typeof d.body === 'string' ? d.body : JSON.stringify(strip(d.body), null, 1)}${pinTxt(d.pin)}`);
  }
  const s = v.file?.suspects.find((x) => x.id === id);
  if (s) {
    const pub = v.suspects.find((x) => x.id === id) || {};
    keys.push(s.versionKey);
    out(`SUSPECT ${pub.name}: ${pub.desc || ''}`);
    out('TRANSCRIPT:');
    for (const t of s.transcript || []) {
      if (t.k === 's') out(`  [${t.current ? 'CURRENT VERSION' : 'old version'}] ` + t.claims.map((c2) => `(${c2.id}) ${c2.text}${pinTxt(c2.pin)}`).join(' '));
      if (t.k === 'q') out(`  Q: ${t.text}\n  A: ${t.answer}${pinTxt(t.pin)}`);
      if (t.k === 'c') out(`  CONFRONT [${t.r}] claim=${t.claim} ev=${t.ev}: ${t.text}`);
    }
    out('ASKABLE QUESTIONS: ' + (s.questions || []).map((q) => `(${q.id}) ${q.text}`).join(' | '));
    out('CURRENT CLAIMS: ' + (s.claims || []).map((c2) => `(${c2.id}) ${c2.text}`).join(' | '));
  }
  if (!keys.length && !s && !g?.gone && !n?.gone) out(`no item with id ${id}`);
  return keys.filter(Boolean);
}

// כמו טלפון אמיתי: hello ואז vis (המסך מוצג), כדי שהשרת לא יחשוב ששני הטלפונים נעלמו ויפעיל השהיה אוטומטית
ws.on('open', () => {
  ws.send(JSON.stringify({ t: 'hello', role }));
  ws.send(JSON.stringify({ t: 'vis', hidden: false }));
});
ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.t === 'state') view = m.view;
  else if (m.t === 'toast' || m.t === 'error') msgs.push(`${m.t.toUpperCase()}: ${m.text}`);
});
ws.on('error', (e) => { console.error(String(e)); process.exit(1); });

(async () => {
  for (let i = 0; i < 50 && !view; i++) await waitState(100);
  if (!view) { console.error('no state from server'); process.exit(1); }
  if (cmd === 'index') index(view);
  else if (cmd === 'read') {
    const keys = read(view, arg);
    if (keys.length) { ws.send(JSON.stringify({ t: 'act', a: { a: 'seen', ids: keys } })); await waitState(250); }
  } else if (cmd === 'act') {
    ws.send(JSON.stringify({ t: 'act', a: JSON.parse(arg) }));
    await waitState(700);
    out(msgs.length ? msgs.join('\n') : 'sent (no toast/error)');
  } else if (cmd === 'raw') {
    let o = view;
    for (const k of (arg || '').split('.').filter(Boolean)) o = o?.[k];
    out(JSON.stringify(strip(o ?? null), null, 1));
  }
  if (cmd !== 'act' && msgs.length) out(msgs.join('\n'));
  process.stdout.write(shown);
  if (process.env.PLAYLOG) fs.appendFileSync(process.env.PLAYLOG, JSON.stringify({ t: Date.now(), role, cmd, arg, act: view.act, words: words(shown) }) + '\n');
  ws.close();
  process.exit(0);
})();
