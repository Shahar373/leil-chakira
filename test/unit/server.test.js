// השרת עצמו (תהליך אמיתי על פורט קבוע 8221-8222, תיק ההדגמה): כתובת פגומה, מטמון HTTP,
// זיהוי פעולה כפולה לפי seq, דופק, והשהיה אוטומטית כששני הטלפונים לא פעילים.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const servers = [];

function startServer(port, env = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-srv-'));
  const proc = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: data, CASE: 'demo', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr.on('data', (d) => (err += d));
  const s = { proc, data, port, stderr: () => err };
  servers.push(s);
  return new Promise((resolve, reject) => {
    proc.stdout.once('data', () => resolve(s));
    proc.once('exit', (code) => reject(new Error(`server exited ${code}: ${err}`)));
  });
}

function get(port, p, headers = {}) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: p, headers }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      })
      .on('error', reject);
  });
}

/** לקוח WebSocket קטן: תור הודעות ו-next(predicate) */
function client(port, role, cid) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/`);
  const msgs = [];
  const waiters = [];
  let last = null;
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'state') last = m.view;
    msgs.push(m);
    for (const w of [...waiters]) if (w.pred(m)) (waiters.splice(waiters.indexOf(w), 1), w.resolve(m));
  });
  const c = {
    ws,
    msgs,
    send: (m) => ws.send(JSON.stringify(m)),
    next(pred, ms = 4000) {
      const hit = msgs.find(pred);
      if (hit) return (msgs.splice(msgs.indexOf(hit), 1), Promise.resolve(hit));
      return new Promise((resolve, reject) => {
        const w = { pred, resolve: (m) => (clearTimeout(t), msgs.splice(msgs.indexOf(m), 1), resolve(m)) };
        const t = setTimeout(() => (waiters.splice(waiters.indexOf(w), 1), reject(new Error('timeout waiting for message'))), ms);
        waiters.push(w);
      });
    },
    lastState: () => last,
    close: () => new Promise((r) => (ws.once('close', r), ws.close())),
  };
  return new Promise((resolve) =>
    ws.once('open', () => {
      c.send({ t: 'hello', role, cid });
      resolve(c);
    }),
  );
}
const isState = (m) => m.t === 'state';

let A; // השרת הראשי
before(async () => {
  A = await startServer(8221, { BEAT_MS: '300' });
});
after(async () => {
  for (const s of servers) {
    if (s.proc.exitCode === null) {
      const done = new Promise((r) => s.proc.once('exit', r));
      s.proc.kill('SIGTERM');
      await done;
    }
    fs.rmSync(s.data, { recursive: true, force: true });
  }
});

test('כתובת פגומה מחזירה 400 והשרת ממשיך לעבוד', async () => {
  for (const p of ['/%E0%A4%A', '/%', '/a%00b.js', '/%E0%A4%A/x']) assert.equal((await get(A.port, p)).status, 400, p);
  // ‎/ מהמחשב עצמו מפנה למסך המארח (/host); מסך הכניסה הרגיל נשאר ב-‎/?entry=1
  assert.equal((await get(A.port, '/')).status, 302);
  assert.equal((await get(A.port, '/?entry=1')).status, 200);
  assert.equal(A.proc.exitCode, null);
  assert.equal((await get(A.port, '/../server/index.js')).status, 404); // נורמליזציה של URL: נשאר בתוך client
  assert.equal((await get(A.port, '/..%2fserver/index.js')).status, 403);
});

test('מטמון HTTP: ETag ו-304, gzip, גופנים לשנה', async () => {
  const r = await get(A.port, '/shared/util.js', { 'Accept-Encoding': 'gzip, br' });
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-encoding'], 'gzip');
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.match(r.headers.vary, /Accept-Encoding/);
  const plain = await get(A.port, '/shared/util.js');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(zlib.gunzipSync(r.body).toString(), plain.body.toString());
  assert.ok(r.body.length < plain.body.length / 2);
  const etag = r.headers.etag;
  assert.ok(etag);
  assert.equal((await get(A.port, '/shared/util.js', { 'If-None-Match': etag })).status, 304);
  assert.equal((await get(A.port, '/shared/util.js', { 'If-Modified-Since': r.headers['last-modified'] })).status, 304);
  assert.equal((await get(A.port, '/shared/util.js', { 'If-None-Match': '"other"' })).status, 200);
  const font = await get(A.port, '/fonts/fonts.css');
  assert.match(font.headers['cache-control'], /max-age=31536000, immutable/);
});

test('פעולה שנשלחת שוב עם אותו seq לא מוחלת פעמיים, גם בחיבור חדש', async () => {
  const vic = await client(A.port, 'victim', 'tabV');
  const pol = await client(A.port, 'police', 'tabP');
  await vic.next(isState);
  await pol.next(isState);
  vic.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 });
  assert.deepEqual(await vic.next((m) => m.t === 'ack'), { t: 'ack', seq: 1 });
  pol.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 }); // seq נפרד לכל לקוח
  assert.equal((await pol.next((m) => m.t === 'ack')).dup, undefined);
  let v = (await vic.next((m) => isState(m) && m.view.phase === 'play')).view;
  // פריט ראשון שאפשר לסמן
  const msg = v.phone.chats.flatMap((c) => c.messages || []).find((m) => m.pin);
  assert.ok(msg, 'demo has a pinnable message');
  const ev = msg.pin.id;
  vic.send({ t: 'act', a: { a: 'pin', ev }, seq: 2 });
  await vic.next((m) => m.t === 'ack' && m.seq === 2);
  vic.send({ t: 'act', a: { a: 'unpin', ev }, seq: 3 });
  await vic.next((m) => m.t === 'ack' && m.seq === 3);
  // הטלפון חשב שהחיבור נפל לפני ה-ack: מתחבר מחדש עם אותו מזהה לשונית ושולח שוב את 2
  await vic.close();
  const vic2 = await client(A.port, 'victim', 'tabV');
  vic2.send({ t: 'act', a: { a: 'pin', ev }, seq: 2 });
  assert.deepEqual(await vic2.next((m) => m.t === 'ack'), { t: 'ack', seq: 2, dup: true });
  v = (await vic2.next(isState)).view;
  assert.ok(!v.pinned.some((p) => p.id === ev), 'resent pin must not be applied again');
  // לשונית אחרת (מזהה אחר) עם אותו seq כן מוחלת
  const vic3 = await client(A.port, 'victim', 'tabOther');
  vic3.send({ t: 'act', a: { a: 'pin', ev }, seq: 2 });
  assert.equal((await vic3.next((m) => m.t === 'ack')).dup, undefined);
  v = (await vic3.next((m) => isState(m) && m.view.pinned.some((p) => p.id === ev))).view;
  assert.ok(v);
  // ping -> pong עם השעון, ו-beat תקופתי
  vic3.send({ t: 'ping' });
  assert.equal(typeof (await vic3.next((m) => m.t === 'pong')).clock, 'number');
  assert.equal(typeof (await vic3.next((m) => m.t === 'beat', 2000)).clock, 'number');
  for (const c of [vic2, vic3, pol]) await c.close();
});

test('הודעות זבל לא מפילות את השרת', async () => {
  const c = await client(A.port, 'victim', 'junk');
  for (const m of ['nope', '1', 'null', '[]', '{"t":"act","a":null,"seq":9}', '{"t":"act","a":{"a":"pin","ev":{}},"seq":"x"}', '{"t":"vis"}'])
    c.ws.send(m);
  c.send({ t: 'ping' });
  await c.next((m) => m.t === 'pong');
  assert.equal(A.proc.exitCode, null);
  await c.close();
});

test('השהיה אוטומטית כששני הטלפונים מוסתרים או מנותקים', async () => {
  const B = await startServer(8222, { BEAT_MS: '200', AUTO_PAUSE_MS: '800' });
  const vic = await client(B.port, 'victim', 'v');
  const pol = await client(B.port, 'police', 'p');
  const tv = await client(B.port, 'tv', 't');
  vic.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 });
  pol.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 });
  await tv.next((m) => isState(m) && m.view.phase === 'play');
  // טלפון אחד מוסתר: לא משהים
  vic.send({ t: 'vis', hidden: true });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(tv.lastState().paused, false);
  // גם השני נעלם (מנותק): השהיה רגילה
  await pol.close();
  const v = (await tv.next((m) => isState(m) && m.view.paused, 4000)).view;
  assert.equal(v.paused, true);
  assert.match(B.stderr(), /השהיה אוטומטית/);
  // בלי חידוש אוטומטי: טלפון שחוזר למסך לא מבטל את ההשהיה
  vic.send({ t: 'vis', hidden: false });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(tv.lastState().paused, true);
  vic.send({ t: 'act', a: { a: 'pause', on: false }, seq: 2 });
  assert.equal((await tv.next((m) => isState(m) && !m.view.paused)).view.paused, false);
  for (const c of [vic, tv]) await c.close();
});

test('state.json פגום: השרת עולה מהגיבוי', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-srv-'));
  // מצב שמור תקין כגיבוי, וקובץ ראשי חתוך
  const C0 = await startServer(8223, { DATA_DIR: data });
  const vic = await client(C0.port, 'victim', 'v');
  vic.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 });
  await vic.next((m) => m.t === 'ack');
  await vic.close();
  await new Promise((r) => (C0.proc.once('exit', r), C0.proc.kill('SIGTERM')));
  const f = path.join(data, 'state.json');
  fs.copyFileSync(f, f + '.bak');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').slice(0, 50));
  const C1 = await startServer(8223, { DATA_DIR: data });
  const tv = await client(C1.port, 'tv', 't');
  const v = (await tv.next(isState)).view;
  assert.equal(v.votes.victim, true, 'vote restored from .bak');
  assert.match(C1.stderr(), /פגום/);
  assert.ok(fs.readdirSync(data).some((x) => x.startsWith('state.json.bad-')));
  await tv.close();
});

test('אחרי ריסטרט: פעולה שנשלחת שוב עם seq מוכר לא מוחלת פעמיים, והחזקה של טלפון שהתנתק משתחררת', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-srv-'));
  const D0 = await startServer(8225, { DATA_DIR: data });
  let vic = await client(D0.port, 'victim', 'V1');
  let pol = await client(D0.port, 'police', 'P1');
  vic.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 });
  pol.send({ t: 'act', a: { a: 'vote', on: true }, seq: 1 });
  let p = (await pol.next((m) => isState(m) && m.view.phase === 'play')).view;
  const doc = p.file.documents.find((d) => d.pin);
  pol.send({ t: 'act', a: { a: 'pin', ev: doc.pin.id }, seq: 2 });
  await pol.next((m) => m.t === 'ack' && m.seq === 2);
  p = (await pol.next((m) => isState(m) && m.view.pinned.some((x) => x.id === doc.pin.id))).view;
  const sus = p.file.suspects[0];
  const budget = p.budgetLeft;
  // הטחה (שגויה או לא, היא נרשמת בתמליל) ורמז: שתי פעולות שאסור להחיל פעמיים
  pol.send({ t: 'act', a: { a: 'confront', suspect: sus.id, claim: sus.claims[0].id, ev: doc.pin.id }, seq: 3 });
  pol.send({ t: 'act', a: { a: 'hint' }, seq: 4 });
  await pol.next((m) => m.t === 'ack' && m.seq === 4);
  p = (await pol.next((m) => isState(m) && m.view.hintCount === 1)).view;
  const logLen = p.file.suspects[0].transcript.length;
  const left = p.budgetLeft;
  assert.ok(left <= budget);
  await vic.close();
  await pol.close();
  await new Promise((r) => (D0.proc.once('exit', r), D0.proc.kill('SIGTERM')));
  // השרת עלה מחדש; הלשונית לא קיבלה ack לפני הניתוק ושולחת שוב
  const D1 = await startServer(8225, { DATA_DIR: data });
  pol = await client(D1.port, 'police', 'P1');
  pol.send({ t: 'act', a: { a: 'confront', suspect: sus.id, claim: sus.claims[0].id, ev: doc.pin.id }, seq: 3 });
  pol.send({ t: 'act', a: { a: 'hint' }, seq: 4 });
  assert.deepEqual(await pol.next((m) => m.t === 'ack' && m.seq === 3), { t: 'ack', seq: 3, dup: true });
  assert.deepEqual(await pol.next((m) => m.t === 'ack' && m.seq === 4), { t: 'ack', seq: 4, dup: true });
  p = pol.lastState() || (await pol.next(isState)).view;
  assert.equal(p.hintCount, 1, 'הרמז לא ניתן פעמיים');
  assert.equal(p.budgetLeft, left, 'התקציב לא ירד פעמיים');
  assert.equal(p.file.suspects[0].transcript.length, logLen, 'ההטחה לא נרשמה פעמיים');
  // החזקת כפתור האישור: הטלפון מתנתק באמצע ומתחבר מלשונית חדשה. ההחזקה לא נשארת תקועה
  vic = await client(D1.port, 'victim', 'V2');
  let seqV = 10;
  let seqP = 10;
  for (let i = 0; i < 2; i++) {
    vic.send({ t: 'act', a: { a: 'vote', on: true }, seq: ++seqV });
    pol.send({ t: 'act', a: { a: 'vote', on: true }, seq: ++seqP });
    await vic.next((m) => isState(m) && m.view.phase === 'interlude');
    vic.send({ t: 'act', a: { a: 'resume' }, seq: ++seqV });
    await vic.next((m) => isState(m) && m.view.phase === 'play' && m.view.act === i + 2);
  }
  let v = vic.lastState();
  const msg = v.phone.chats.flatMap((c) => c.messages || []).find((m) => m.pin && !m.pin.pinned);
  vic.send({ t: 'act', a: { a: 'pin', ev: msg.pin.id }, seq: ++seqV });
  await vic.next((m) => m.t === 'ack' && m.seq === seqV);
  const acc = v.accusation;
  const ev = [msg.pin.id];
  vic.send({ t: 'act', a: { a: 'propose', culprit: v.suspects[0].id, motive: acc.motives[0].id, method: acc.methods[0].id, proof: { culprit: ev, motive: ev, method: ev } }, seq: ++seqV });
  await vic.next((m) => isState(m) && m.view.proposal);
  pol.send({ t: 'act', a: { a: 'hold', on: true }, seq: ++seqP });
  v = (await vic.next((m) => isState(m) && m.view.holding === 'police')).view;
  await pol.close();
  const pol2 = await client(D1.port, 'police', 'P2');
  await pol2.next(isState);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(pol2.lastState().holding, null, 'ההחזקה שוחררה כשהטלפון התנתק');
  assert.equal(vic.lastState().holding, null);
  for (const c of [vic, pol2]) await c.close();
});
