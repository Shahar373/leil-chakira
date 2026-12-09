// E2E: חיבור שמת בשקט (Wi-Fi שנפל בלי close). Playwright לא סוגר WebSocket קיים ב-setOffline,
// אז "מחרישים" את ה-socket מתוך הדף: הוא נשאר OPEN אבל לא מקבל (ולפעמים גם לא שולח) כלום.
// בודקים: טוסט "לא נשלח", התחברות מחדש, שליחה חוזרת שמוחלת פעם אחת בלבד, ודחיית רינדור בזמן נגיעה.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { pubId } from '../../server/caseLoader.js';

const P = { f2: pubId('demo', 'x_f2'), car: pubId('demo', 'ev_car') };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8224;
const URL = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2e-rc-'));
let srv, browser, vic, pol, side;

before(async () => {
  srv = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, CASE: 'demo', TIME_SCALE: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => srv.stdout.once('data', resolve));
  browser = await chromium.launch();
  vic = await open('victim');
  pol = await open('police');
  // לקוח צד (לשונית אחרת של הטלפון של הקורבן): משנה מצב בזמן שהדף "חירש"
  side = new WebSocket(`ws://localhost:${PORT}/`);
  await new Promise((r) => side.once('open', r));
  side.send(JSON.stringify({ t: 'hello', role: 'victim', cid: 'side' }));
});

after(async () => {
  side?.close();
  await browser?.close();
  await new Promise((resolve) => {
    if (!srv || srv.exitCode !== null) return resolve();
    srv.once('exit', resolve);
    srv.kill('SIGTERM');
  });
  fs.rmSync(DATA, { recursive: true, force: true });
});

let sideSeq = 0;
const sideAct = (a) => side.send(JSON.stringify({ t: 'act', a, seq: ++sideSeq }));

async function open(role) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  // כל WebSocket שהדף פותח נשמר ב-window.__socks, כדי שהבדיקה תוכל "להרוג" אותו בשקט
  await ctx.addInitScript(() => {
    const W = window.WebSocket;
    window.__socks = [];
    window.WebSocket = class extends W {
      constructor(...args) {
        super(...args);
        window.__socks.push(this);
      }
    };
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => assert.fail(`${role}: ${e.message}`));
  await page.goto(`${URL}/?role=${role}`);
  await page.click('#go');
  return page;
}
const see = (page, sel, opts) => page.waitForSelector(sel, { timeout: 8000, ...opts });
const sockCount = (page) => page.evaluate(() => window.__socks.length);
/** החיבור נשאר "פתוח" אבל לא מעביר כלום. outbound: גם שליחה נבלעת */
const deafen = (page, outbound) =>
  page.evaluate((out) => {
    const s = window.__socks.at(-1);
    s.onmessage = null;
    s.addEventListener = () => {};
    if (out) s.send = () => {};
  }, outbound);

test('פתיחה: משחק רץ, הטלפון של הקורבן בצ׳אט', async () => {
  await vic.click('[data-act=vote]');
  await pol.click('[data-act=vote]');
  for (const p of [vic, pol]) await p.click('[data-act=intro-ok]');
  await vic.click('.sysbar [data-act=home]');
  await vic.click('.home [data-act=go][data-screen=chats]');
  await vic.click('[data-id=c_family]');
  await see(vic, `[data-act=pin][data-ev=${P.f2}]`);
});

test('רינדור מהשרת ממתין כשהאצבע על המסך', async () => {
  await vic.evaluate(() => (document.querySelector('.chat').__old = 1));
  const box = await vic.locator('.chat').boundingBox();
  await vic.mouse.move(box.x + 20, box.y + box.height / 2);
  await vic.mouse.down();
  sideAct({ a: 'pin', ev: P.f2 }); // משנה את הצ׳אט שעל המסך
  await vic.waitForTimeout(800);
  assert.equal(await vic.evaluate(() => document.querySelector('.chat').__old), 1, 'DOM not replaced while pointer is down');
  await vic.mouse.up();
  await see(vic, `[data-act=unpin][data-ev=${P.f2}]`);
  sideAct({ a: 'unpin', ev: P.f2 });
  await see(vic, `[data-act=pin][data-ev=${P.f2}]`);
});

test('ניתוק שקט: הפעולה לא אושרה, טוסט, התחברות מחדש ושליחה חוזרת', async () => {
  const n0 = await sockCount(vic);
  await deafen(vic, true);
  await vic.click(`[data-act=pin][data-ev=${P.f2}]`);
  await vic.getByText('לא נשלח, מנסים שוב').first().waitFor({ timeout: 8000 });
  // ping בלי תשובה תוך 3 שניות: חיבור חדש, והפעולה נשלחת שוב
  await vic.waitForFunction((n) => window.__socks.length > n, n0, { timeout: 8000 });
  await see(vic, `[data-act=unpin][data-ev=${P.f2}]`);
  await see(pol, '.dock, .tabs'); // הדף השני חי
  await see(vic, 'body:not(.offline)');
});

test('ack שאבד: השליחה החוזרת לא מוחלת פעם שנייה', async () => {
  // P.f2 על הלוח. הדף חירש: מסיר אותו (השרת מחיל), ה-ack לא מגיע
  await deafen(vic, false);
  const n0 = await sockCount(vic);
  await vic.click(`[data-act=unpin][data-ev=${P.f2}]`);
  await new Promise((r) => setTimeout(r, 500));
  // בינתיים לשונית אחרת מסמנת אותו שוב
  sideAct({ a: 'pin', ev: P.f2 });
  await vic.waitForFunction((n) => window.__socks.length > n, n0, { timeout: 12000 });
  // אחרי ההתחברות מחדש ה-unpin נשלח שוב עם אותו seq: השרת מזהה כפילות, והפריט נשאר על הלוח
  await see(vic, 'body:not(.offline)');
  await vic.waitForTimeout(1500);
  assert.equal(await vic.locator(`[data-act=unpin][data-ev=${P.f2}]`).count(), 1);
  assert.equal(await vic.locator(`[data-act=pin][data-ev=${P.f2}]`).count(), 0);
});
