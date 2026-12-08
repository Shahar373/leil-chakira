// בדיקות E2E של הסנכרון: שרת אמיתי + שלושה דפדפנים (טלוויזיה ושני טלפונים) על תיק ההדגמה.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 18000 + Math.floor(Math.random() * 1000);
const URL = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2e-'));
let srv, browser, tv, vic, pol, admin;

function startServer() {
  srv = spawn('node', ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, CASE: 'demo', TIME_SCALE: '20' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return new Promise((resolve) => srv.stdout.once('data', resolve));
}
const stopServer = () =>
  new Promise((resolve) => {
    srv.once('exit', resolve);
    srv.kill('SIGTERM');
  });

async function open(role, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'he-IL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => assert.fail(`${role}: ${e.message}`));
  await page.goto(role === 'admin' ? `${URL}/admin/` : `${URL}/?role=${role}`);
  if (role === 'victim' || role === 'police') await page.click('#go');
  return page;
}
const see = (page, sel, opts) => page.waitForSelector(sel, { timeout: 8000, ...opts });
const seeText = (page, text) => page.getByText(text).first().waitFor({ timeout: 8000 });

before(async () => {
  await startServer();
  browser = await chromium.launch();
  tv = await open('tv', { width: 1920, height: 1080 });
  vic = await open('victim', { width: 390, height: 844 });
  pol = await open('police', { width: 390, height: 844 });
  admin = await open('admin', { width: 600, height: 900 });
});

after(async () => {
  await browser?.close();
  await stopServer();
  fs.rmSync(DATA, { recursive: true, force: true });
});

test('לובי: הטלוויזיה מציגה קודי QR ומי מחובר', async () => {
  await see(tv, '.tv-lobby');
  assert.equal(await tv.locator('.join.on').count(), 2);
  const src = await tv.locator('.join img').first().getAttribute('src');
  const svg = await (await fetch(URL + src)).text();
  assert.ok(svg.startsWith('<svg'));
});

test('המשחק מתחיל רק כששני הטלפונים מוכנים', async () => {
  await vic.click('[data-act=vote]');
  await seeText(tv, 'מוכן ✓');
  assert.equal(await tv.locator('.tv-board').count(), 0);
  await pol.click('[data-act=vote]');
  await see(tv, '.tv-board');
  await see(vic, '.home');
  await see(pol, '.doc-row');
});

test('כל טלפון רואה רק את החלק שלו', async () => {
  assert.equal(await vic.locator('.doc-row').count(), 0);
  assert.equal(await pol.locator('.app').count(), 0);
});

test('ראיה שסומנה בטלפון אחד מופיעה בטלוויזיה ובטלפון השני', async () => {
  await vic.click('[data-screen=chats]');
  await vic.click('[data-id=c_family]');
  await vic.click('[data-ev=ev_car]');
  await see(tv, '.pin-card');
  await see(tv, '.spot-card[data-ev=ev_car]');
  await pol.click('.tabs [data-tab=panel]');
  await see(pol, '[data-act=ev-toggle][data-id=ev_car]');
});

test('קישור ראיה לחשוד מתעדכן בטלוויזיה', async () => {
  await pol.click('[data-act=ev-toggle][data-id=ev_car]');
  await pol.click('[data-act=link][data-suspect=s1]');
  await see(tv, '.sus .tag');
});

test('הטחת ראיה נכונה שוברת גרסה, והטלוויזיה מכריזה', async () => {
  await pol.click('.tabs [data-tab=suspects]');
  await pol.click('.sus-row[data-id=s1]');
  await pol.click('[data-act=confront-open]');
  await pol.click('[data-act=confront][data-ev=ev_car]');
  await see(pol, '.line.break');
  await see(tv, '.tv-banner.break');
  await see(tv, '.stamp');
});

test('אירוע מתוזמן קופץ רק בטלפון הנכון', async () => {
  await see(vic, '.banner'); // אחרי 40 שניות משחק (מואץ פי 20)
  assert.equal(await pol.locator('.banner').count(), 0);
  await vic.click('.banner');
  await seeText(vic, 'תא מטען');
});

test('השהיה משותפת: נראית בכל המסכים ועוצרת את השעון', async () => {
  await pol.click('.tabs [data-tab=panel]');
  await pol.click('[data-act=ptab][data-tab=act]');
  await pol.click('[data-act=pause][data-on="1"]');
  await see(vic, '.overlay');
  await see(tv, '.tv-paused');
  const t1 = await tv.locator('#clock').textContent();
  await tv.waitForTimeout(1500);
  assert.equal(await tv.locator('#clock').textContent(), t1);
  await vic.click('.overlay [data-act=pause]');
  await see(tv, '.tv-paused', { state: 'detached' });
  await see(pol, '.overlay', { state: 'detached' });
});

test('ביטול פעולה אחרונה מעמוד הניהול', async () => {
  await vic.click('.back');
  await vic.click('[data-id=c_dana]');
  await vic.click('[data-ev=ev_story]');
  await tv.waitForFunction(() => document.querySelectorAll('.pin-card').length === 2);
  await admin.click('[data-a=undo]');
  await tv.waitForFunction(() => document.querySelectorAll('.pin-card').length === 1);
  await see(vic, '[data-act=pin][data-ev=ev_story]');
});

test('המצב שורד ריסטרט של השרת, והלקוחות מתחברים מחדש', async () => {
  await stopServer();
  await see(tv, 'body.offline');
  assert.ok(fs.existsSync(path.join(DATA, 'state.json')));
  await startServer();
  await see(tv, 'body:not(.offline)');
  await see(tv, '.pin-card');
  await see(tv, '.stamp');
  await see(vic, 'body:not(.offline)');
  await see(pol, 'body:not(.offline)');
});

test('מעבר מערכה רק בהסכמת שני הטלפונים', async () => {
  await vic.click('.back');
  await vic.click('.back');
  await vic.click('[data-screen=panel]');
  await vic.click('[data-act=ptab][data-tab=act]');
  await vic.click('[data-act=vote]');
  await see(pol, '.ready.on >> nth=0');
  assert.equal(await tv.locator('.tv-acts span.cur').textContent(), 'מערכה 1');
  await pol.click('[data-act=vote]');
  await tv.waitForFunction(() => document.querySelector('.tv-acts span.cur')?.textContent === 'מערכה 2');
  await see(pol, '.banner'); // מסמך חדש במערכה 2
});

test('האשמה סופית: הצעה בטלפון אחד, אישור בשני, סיום בכל המסכים', async () => {
  await vic.click('[data-act=vote]');
  await pol.click('[data-act=vote]');
  await tv.waitForFunction(() => document.querySelector('.tv-acts span.cur')?.textContent === 'מערכה 3');
  await vic.click('[data-act=acc][data-key=culprit][data-val=s3]');
  await vic.click('[data-act=acc][data-val=m2]');
  await vic.click('[data-act=acc][data-val=h2]');
  await vic.click('[data-act=propose]');
  assert.equal(await vic.locator('[data-act=approve]').count(), 0, 'המציע לא יכול לאשר לעצמו');
  await pol.click('[data-act=approve]');
  await see(tv, '.tv-end');
  await see(vic, '.ending');
  await see(pol, '.ending');
  await seeText(pol, 'מה באמת קרה');
});

test('משחק חדש מעמוד הניהול מחזיר את כולם ללובי', async () => {
  await admin.click('[data-a=ask-reset]');
  await admin.click('[data-a=reset]');
  await see(tv, '.tv-lobby');
  await see(vic, '.lobby');
  await see(pol, '.lobby');
});
