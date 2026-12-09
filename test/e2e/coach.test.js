// בדיקת E2E להדרכה של תחילת המשחק: שני הטלפונים עם ?tutorial=1, כל הצעדים (כולל הפעולות שהם מבקשים),
// ושההדרכה לא חוזרת אחרי רענון. בשאר הבדיקות ההדרכה כבויה (navigator.webdriver).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 19000 + Math.floor(Math.random() * 1000);
const URL = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2e-coach-'));
let srv, browser, vic, pol;

before(async () => {
  srv = spawn('node', ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, CASE: 'demo', TIME_SCALE: '20' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => srv.stdout.once('data', resolve));
  browser = await chromium.launch();
  const open = async (role) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => assert.fail(`${role}: ${e.message}`));
    await page.goto(`${URL}/?role=${role}&tutorial=1`);
    await page.click('#go');
    return page;
  };
  vic = await open('victim');
  pol = await open('police');
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => {
    srv.once('exit', resolve);
    srv.kill('SIGTERM');
  });
  fs.rmSync(DATA, { recursive: true, force: true });
});

const step = (p) => p.evaluate(() => document.querySelector('.cm:not([hidden])')?.dataset.step ?? null);
const atStep = (p, n) => p.waitForFunction((n) => document.querySelector('.cm:not([hidden])')?.dataset.step === String(n), n, { timeout: 8000 });
const next = (p) => p.click('.cm [data-cm=next]');
/** הקשה על רכיב שנמצא בתוך החלון המואר (שם בלבד אפשר להקיש) */
async function tap(p, sel) {
  const h = await p.waitForFunction((sel) => {
    const ring = document.querySelector('.cm:not([hidden]) .cm-ring:not([hidden])');
    if (!ring) return null;
    const r = ring.getBoundingClientRect();
    for (const e of document.querySelectorAll(sel)) {
      const b = e.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      if (b.width && x > r.left && x < r.right && y > r.top && y < r.bottom) return { x, y };
    }
    return null;
  }, sel, { timeout: 8000 });
  const pt = await h.jsonValue();
  await p.mouse.click(pt.x, pt.y);
}

test('ההדרכה עולה רק אחרי כרטיס הפתיחה של המערכה הראשונה', async () => {
  await vic.click('[data-act=vote]');
  await pol.click('[data-act=vote]');
  await vic.waitForSelector('[data-overlay=intro]');
  assert.equal(await step(vic), null, 'לא מעל כרטיס הפתיחה');
  for (const p of [vic, pol]) await p.click('[data-act=intro-ok]');
  await atStep(vic, 0);
  await atStep(pol, 0);
});

test('הטלפון של הקורבן: כל הצעדים, בעשייה', async () => {
  assert.equal(await vic.locator('.cm-bubble .cm-dots i').count(), 5);
  assert.equal(await vic.locator('.cm [data-cm=next]').textContent(), 'הבא');
  await next(vic); // הטלפון של הקורבן
  await atStep(vic, 1);
  await tap(vic, '.dock [data-screen=chats]');
  await tap(vic, '.chat-row');
  await atStep(vic, 2);
  await tap(vic, '.mpin'); // סימון ללוח מתוך הצ׳אט
  await pol.waitForFunction(() => document.querySelector('.cm') !== null); // המשטרה ממשיכה בלי הפרעה
  await atStep(vic, 3);
  await tap(vic, '.kit [data-screen=panel]');
  await atStep(vic, 4);
  assert.equal(await vic.locator('.cm [data-cm=skip]').isVisible(), false, 'בכרטיס האחרון אין דילוג');
  assert.equal(await vic.locator('.cm [data-cm=next]').textContent(), 'סיום');
  assert.match(await vic.locator('.cm-title').textContent(), /מדברים ביניכם/);
  await next(vic);
  await vic.waitForSelector('.cm', { state: 'detached' });
});

test('תיק המשטרה: כל הצעדים. שאלה והטחה רק מוצגות, בלי לבזבז שאלות', async () => {
  assert.equal(await pol.locator('.cm-bubble .cm-dots i').count(), 6);
  await tap(pol, '.pin'); // המסמך נפתח לבד, מסמנים ממנו
  await atStep(pol, 1);
  await tap(pol, '.tabs [data-tab=suspects]');
  await tap(pol, '.sus-row');
  await atStep(pol, 2);
  const left = () => pol.locator('[data-act=ask-open] small').textContent().then((t) => Number(t.match(/\d+/)[0]));
  const before = await left();
  assert.match(await pol.locator('.cm-text').textContent(), /לא שואלים עכשיו/);
  await next(pol); // שאלות: רק הסבר
  await atStep(pol, 3); // הטחה: הלוח לא ריק (הטלפון של הקורבן סימן), אז הצעד מוצג
  assert.equal(await pol.locator('.line.res').count(), 0);
  await next(pol);
  await atStep(pol, 4);
  assert.equal(await pol.locator('.line.ans, .line.res').count(), 0, 'שום שאלה או הטחה לא נשלחו');
  await tap(pol, '.tabs [data-tab=panel]');
  await atStep(pol, 5);
  assert.equal(await pol.locator('.cm [data-cm=next]').textContent(), 'סיום');
  assert.match(await pol.locator('.cm-title').textContent(), /מדברים ביניכם/);
  await next(pol);
  await pol.waitForSelector('.cm', { state: 'detached' });
  await pol.click('.tabs [data-tab=suspects]'); // הלשונית חוזרת לחשוד שהיה פתוח
  await pol.waitForSelector('[data-act=ask-open]');
  assert.equal(await left(), before, 'המונה לא ירד בזמן ההדרכה');
});

test('צעד ההטחה מדלג כשהלוח ריק', async () => {
  // מסירים את כל מה שעל הלוח, ומפעילים שוב את ההדרכה בתיק המשטרה
  await pol.click('.tabs [data-tab=panel]');
  await pol.click('[data-act=ptab][data-tab=board]');
  while (await pol.locator('.ev-card').count()) {
    await pol.locator('.ev-card .ev-head').first().click();
    await pol.click('.ev-card.open [data-act=unpin]');
    const sure = pol.locator('[data-unpin-ask] [data-act=unpin]');
    if (await sure.count()) await sure.click();
    await pol.waitForTimeout(300);
  }
  await pol.click('[data-act=coach-replay]');
  await atStep(pol, 0);
  await next(pol); // בלי לסמן
  await atStep(pol, 1);
  await tap(pol, '.tabs [data-tab=suspects]'); // חוזרת ישר לחשוד שהיה פתוח
  await atStep(pol, 2);
  await next(pol);
  await atStep(pol, 4); // 3 (הטחה) דולג
  await pol.click('.cm [data-cm=skip]');
  await pol.waitForSelector('.cm', { state: 'detached' });
});

test('ההדרכה לא חוזרת אחרי רענון, ואפשר להפעיל אותה שוב מהמטה', async () => {
  for (const p of [vic, pol]) {
    await p.reload();
    await p.waitForSelector('.phone');
    await p.waitForTimeout(600);
    assert.equal(await p.locator('.cm').count(), 0);
  }
  await vic.click('.kit [data-screen=panel]');
  await vic.click('[data-act=coach-replay]');
  await atStep(vic, 0);
  await vic.waitForSelector('.home .dock'); // ההדרכה חוזרת למסך הבית
  await vic.click('.cm [data-cm=skip]');
  await vic.waitForSelector('.cm', { state: 'detached' });
  await vic.reload();
  await vic.waitForSelector('.phone');
  await vic.waitForTimeout(600);
  assert.equal(await vic.locator('.cm').count(), 0);
});
