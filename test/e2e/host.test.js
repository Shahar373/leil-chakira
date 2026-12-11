// E2E: מסך המארח (/host) על תיק ההדגמה. עוברים על האשף, שני "טלפונים" מתחברים והסטטוס מתהפך ל״מחובר״ ול״מוכן״,
// פותחים את התיק (הטלוויזיה נטענת בתוך החלון, והכתובת היא ‎/host/?board=1, כך שרענון חוזר ללוח), חוזרים עם F2, מתחילים משחק חדש וסוגרים.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8307;
const URL = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2e-host-'));
let srv, srvExit, browser, host, hostCtx;
const errors = [];

before(async () => {
  srv = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, CASE: 'demo', TIME_SCALE: '1', PUBLIC_URL: '', HOST_WATCHDOG_MS: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  srvExit = new Promise((resolve) => srv.once('exit', (code) => resolve(code)));
  await new Promise((resolve) => srv.stdout.once('data', resolve));
  browser = await chromium.launch();
  hostCtx = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'he-IL' });
  host = await hostCtx.newPage();
  host.on('pageerror', (e) => errors.push(e.message));
});

after(async () => {
  await browser?.close();
  if (srv && srv.exitCode === null) srv.kill('SIGTERM');
  await srvExit;
  fs.rmSync(DATA, { recursive: true, force: true });
});

const info = () => host.evaluate(() => fetch('/api/host/info', { cache: 'no-store' }).then((r) => r.json()));
const stepNo = () => host.locator('.h-tab[aria-current=step]').getAttribute('data-step');
async function openPhone(role) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  const page = await ctx.newPage();
  await page.goto(`${URL}/?role=${role}`);
  await page.click('#go');
  return page;
}
/** לשונית נוספת של אותו טלפון, דרך WebSocket: לוחצת ״מוכנים להתחיל״ בלי להישען על הממשק של הטלפון */
function sideVote(role) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/`);
    ws.once('open', () => {
      ws.send(JSON.stringify({ t: 'hello', role, cid: `side-${role}-${Date.now()}` }));
      ws.send(JSON.stringify({ t: 'act', a: { a: 'vote', on: true }, seq: 1 }));
      setTimeout(() => (ws.close(), resolve()), 300);
    });
  });
}

test('הדפדפן של המחשב עצמו נוחת במסך המארח, והאשף נפתח בבחירת תיק', async () => {
  await host.goto(`${URL}/`);
  await host.waitForSelector('.h-tabs .h-tab');
  assert.equal(new globalThis.URL(host.url()).pathname, '/host/');
  assert.equal(await host.title(), 'ליל חקירה · מסך המארח');
  assert.equal(await stepNo(), '0');
  assert.equal(await host.locator('.h-tab').count(), 4);
  // תיק ההדגמה מוצג ונבחר (המשחק עוד לא התחיל, אז אין כרטיס ״משחק שמור״)
  const demo = host.locator('.h-case[data-sel=demo]');
  assert.equal(await demo.getAttribute('aria-checked'), 'true');
  assert.match(await demo.innerText(), /מי אכל את העוגה\?/);
  assert.equal(await host.locator('.h-case.h-saved').count(), 0);
  assert.equal((await host.locator('.h-nav [data-a=next]').innerText()).trim(), 'המשך');
});

test('מחברים טלפונים: קוד לכל טלפון עם כתובת הרשת, והסטטוס מתהפך ל״מחובר״ ואז ל״מוכן״', async () => {
  await host.click('.h-nav [data-a=next]');
  assert.equal(await stepNo(), '1');
  const i = await info();
  for (const role of ['victim', 'police']) {
    const card = host.locator(`.h-join[data-role=${role}]`);
    assert.match(await card.locator('.h-join-st').innerText(), /ממתין לסריקה/);
    assert.equal(await card.locator('.h-join-stamp').count(), 0);
    if (i.joinBase) {
      // ה-QR מקודד את כתובת הרשת שנבחרה, לא localhost, והכתובת כתובה גם מתחתיו
      const src = await card.locator('img').getAttribute('src');
      assert.equal(src, `/qr.svg?role=${role}&base=${encodeURIComponent(i.joinBase)}`);
      assert.ok(!/localhost|127\.0\.0\.1/.test(i.joinBase));
      assert.equal((await card.locator('.h-join-url').innerText()).replace(/\s+/g, ''), `${i.joinBase}/?role=${role}`);
    }
  }
  assert.match(await host.locator('.h-side').innerText(), /כדאי להאריך את זמן כיבוי המסך בטלפונים/);
  assert.match(await host.locator('[data-r=note]').innerText(), /מחכים לטלפונים/);

  const vic = await openPhone('victim');
  await host.waitForSelector('.h-join[data-role=victim].h-on');
  assert.match(await host.locator('.h-join[data-role=victim] .h-join-st').innerText(), /מחובר ✓/);
  assert.equal((await host.locator('.h-join[data-role=victim] .h-join-stamp').innerText()).trim(), 'מחובר');
  assert.equal(await host.locator('.h-join[data-role=police].h-on').count(), 0);
  assert.match(await host.locator('[data-r=note]').innerText(), /מחכים לטלפון השני/);

  const pol = await openPhone('police');
  await host.waitForSelector('.h-join[data-role=police].h-on');
  await host.waitForFunction(() => /שני הטלפונים מחוברים/.test(document.querySelector('[data-r=note]')?.textContent || ''));

  await sideVote('victim');
  await host.waitForSelector('.h-join[data-role=victim] .h-join-stamp[data-stamp=ready]');
  assert.equal((await host.locator('.h-join[data-role=victim] .h-join-stamp').innerText()).trim(), 'מוכן');
  assert.match(await host.locator('.h-join[data-role=victim] .h-join-st').innerText(), /מוכן/);
  assert.equal(await host.locator('.h-join[data-role=police] .h-join-stamp').getAttribute('data-stamp'), 'on');
  // מגירת העזרה נפתחת ונסגרת ביד (לבד היא נפתחת רק כשאף טלפון לא התחבר)
  assert.equal(await host.locator('.h-drawer').count(), 0);
  await host.click('[data-a=drawer]');
  assert.match(await host.locator('.h-drawer').innerText(), /אותה רשת Wi-Fi[\s\S]*רשת אורחים[\s\S]*להקליד את הכתובת/);
  await host.keyboard.press('Escape');
  assert.equal(await host.locator('.h-drawer').count(), 0);
  // שלט הניהול: QR לעמוד /admin
  await host.click('.h-top [data-a=admin]');
  if (i.joinBase) assert.equal(await host.locator('.h-modal img').getAttribute('src'), `/qr.svg?role=admin&base=${encodeURIComponent(i.joinBase)}`);
  await host.click('[data-a=modal-close]');
  assert.equal(await host.locator('.h-modal').count(), 0);
  // טלפון שהתנתק חוזר ל״ממתין״
  await pol.context().close();
  await host.waitForSelector('.h-join[data-role=police]:not(.h-on)');
  await openPhone('police');
  await host.waitForSelector('.h-join[data-role=police].h-on');
  await vic.bringToFront();
});

test('מגירת העזרה נפתחת לבד כשאף טלפון לא מתחבר', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'he-IL' });
  const page = await ctx.newPage();
  // בחלון הזה "אף טלפון לא מחובר": מסתירים את הנוכחות האמיתית
  await page.route('**/api/host/info', async (route) => {
    const r = await route.fetch();
    const j = await r.json();
    j.presence = { tv: false, victim: false, police: false };
    await route.fulfill({ response: r, json: j });
  });
  await page.goto(`${URL}/host/?trouble_ms=1200`);
  await page.click('.h-nav [data-a=next]');
  assert.equal(await page.locator('.h-drawer').count(), 0);
  await page.waitForSelector('.h-drawer', { timeout: 6000 });
  assert.match(await page.locator('.h-drawer h2').innerText(), /הטלפון לא מתחבר\?/);
  await page.click('[data-a=drawer-close]');
  await page.waitForTimeout(1800);
  assert.equal(await page.locator('.h-drawer').count(), 0, 'אחרי סגירה ביד המגירה לא קופצת שוב');
  await ctx.close();
});

test('בודקים מסך וקול: בדיקת קול, שוליים ומצב השינה', async () => {
  await host.click('.h-nav [data-a=next]');
  assert.equal(await stepNo(), '2');
  assert.equal(await host.locator('.h-check').count(), 4);
  assert.equal(await host.locator('[data-sound]').getAttribute('data-sound'), 'idle');
  await host.click('[data-a=sound]');
  await host.waitForFunction(() => ['ok', 'novoice', 'off'].includes(document.querySelector('[data-sound]')?.dataset.sound), null, { timeout: 8000 });
  const res = await host.locator('[data-sound]').getAttribute('data-sound');
  // בלי קול עברי (כמו ב-Chromium של הבדיקות) המסך אומר את זה במפורש
  if (res === 'novoice') assert.match(await host.locator('[data-voice=missing]').innerText(), /אין במחשב הזה קול עברי[\s\S]*כטקסט/);
  // מסגרת השוליים מוצגת ומשתנה לפי הבחירה
  assert.equal(await host.locator('.h-safe').count(), 1);
  await host.click('[data-a=safe][data-v="5"]');
  assert.equal(await host.locator('[data-a=safe][data-v="5"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await host.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--h-sx').trim()), '5vw');
  assert.equal(await host.evaluate(() => localStorage.getItem('lc:tv:safe')), '5');
  await host.click('[data-a=safe][data-v="0"]');
  assert.equal(await host.locator('.h-safe').count(), 0);
  await host.click('[data-a=safe][data-v="5"]');
  // http://localhost הוא secure context, אז יש תשובה לגבי נעילת השינה
  assert.ok(['on', 'idle', 'no'].includes(await host.locator('[data-wake]').getAttribute('data-wake')));
  assert.equal(await host.evaluate(() => window.isSecureContext), true);
});

test('מתחילים: סיכום, ו״לפתוח את התיק״ מעלה את הטלוויזיה בכתובת ‎/host/?board=1, ורענון חוזר ללוח', async () => {
  await host.click('.h-nav [data-a=next]');
  assert.equal(await stepNo(), '3');
  const rows = host.locator('.h-sum li');
  assert.equal(await rows.count(), 5);
  assert.match(await rows.nth(0).innerText(), /מי אכל את העוגה\?/);
  assert.equal(await rows.nth(1).getAttribute('data-ok'), 'true');
  assert.equal(await rows.nth(2).getAttribute('data-ok'), 'true');
  assert.match(await rows.nth(4).innerText(), /שוליים: 5%/);
  assert.equal((await host.locator('[data-a=open]').innerText()).trim(), 'לפתוח את התיק');
  await host.click('[data-a=open]');
  await host.waitForSelector('iframe.h-board');
  const u = new globalThis.URL(host.url());
  assert.equal(u.pathname + u.search, '/host/?board=1');
  // הטלוויזיה האמיתית רצה בתוך החלון ומחוברת לשרת
  await host.waitForFunction(() => fetch('/api/host/info', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.presence.tv), null, { timeout: 10000 });
  let frame = host.frames().find((f) => f !== host.mainFrame());
  // מסך הכניסה מקצר את הכתובת ל-‎/?role=tv; השוליים עוברים בכתובת הטעינה וב-localStorage
  assert.equal(await host.locator('iframe.h-board').getAttribute('src'), '/?role=tv&safe=5');
  assert.equal(new globalThis.URL(frame.url()).searchParams.get('role'), 'tv');
  await frame.waitForSelector('#root *');
  assert.equal(await frame.evaluate(() => document.body.classList.contains('role-tv')), true);
  // רענון (F5) בזמן משחק: חוזרים ללוח בתוך המארח, ו-F2 עדיין עובד
  await host.reload();
  await host.waitForSelector('iframe.h-board');
  assert.equal(new globalThis.URL(host.url()).pathname, '/host/');
  await host.waitForFunction(() => fetch('/api/host/info', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.presence.tv), null, { timeout: 10000 });
  frame = host.frames().find((f) => f !== host.mainFrame());
  await frame.waitForSelector('#root *');
  // F2: תפריט המארח, וחזרה למסך ההכנה בלי לטעון מחדש
  await host.keyboard.press('F2');
  await host.waitForSelector('.h-menu');
  await host.keyboard.press('F2');
  assert.equal(await host.locator('.h-menu').count(), 0);
  await frame.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })));
  await host.waitForSelector('.h-menu');
  await host.click('[data-a=menu-setup]');
  await host.waitForFunction(() => !document.querySelector('iframe.h-board'));
  assert.equal(new globalThis.URL(host.url()).pathname, '/host/');
  assert.equal(await stepNo(), '1');
  await host.waitForFunction(() => fetch('/api/host/info', { cache: 'no-store' }).then((r) => r.json()).then((j) => !j.presence.tv));
});

test('משחק שמור: כרטיס ״להמשיך״, ומשחק חדש רק אחרי אישור', async () => {
  await sideVote('victim');
  await sideVote('police');
  await host.waitForFunction(() => fetch('/api/host/info', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.game.phase === 'play'));
  await host.goto(`${URL}/host/`);
  await host.waitForSelector('.h-case.h-saved');
  const saved = host.locator('.h-case.h-saved');
  assert.equal(await saved.getAttribute('aria-checked'), 'true');
  assert.match(await saved.innerText(), /משחק שמור[\s\S]*מי אכל את העוגה\?[\s\S]*במשחק · מערכה 1 מתוך 3/);
  assert.equal((await host.locator('.h-nav [data-a=next]').innerText()).trim(), 'להמשיך את המשחק השמור');
  // ממשיכים: בלי אישור ובלי איפוס
  await host.click('.h-nav [data-a=next]');
  assert.equal(await stepNo(), '1');
  assert.equal((await info()).game.phase, 'play');
  // חוזרים ובוחרים משחק חדש: חלון אישור, וביטול לא משנה כלום
  await host.click('.h-tab[data-step="0"]');
  await host.click('.h-case[data-sel=demo]');
  assert.equal((await host.locator('.h-nav [data-a=next]').innerText()).trim(), 'משחק חדש');
  await host.click('.h-nav [data-a=next]');
  assert.match(await host.locator('.h-modal-card[data-modal=new]').innerText(), /להתחיל משחק חדש\?[\s\S]*תימחק/);
  await host.click('[data-a=modal-close]');
  assert.equal((await info()).game.phase, 'play');
  assert.equal(await stepNo(), '0');
  await host.click('.h-nav [data-a=next]');
  await host.click('[data-a=confirm-new]');
  await host.waitForFunction(() => document.querySelector('.h-tab[aria-current=step]')?.dataset.step === '1');
  const i = await info();
  assert.equal(i.game.phase, 'lobby');
  assert.equal(i.game.inProgress, false);
});

test('לסגור את המשחק: אישור, שמירה, והשרת נסגר', async () => {
  await host.click('.h-top [data-a=quit]');
  assert.match(await host.locator('.h-modal-card[data-modal=quit]').innerText(), /לסגור את המשחק\?[\s\S]*ההתקדמות נשמרת/);
  await host.keyboard.press('Escape');
  assert.equal(await host.locator('.h-modal').count(), 0);
  assert.equal(srv.exitCode, null);
  await host.click('.h-top [data-a=quit]');
  await host.click('[data-a=confirm-quit]');
  await host.waitForSelector('.h-closed');
  assert.match(await host.locator('.h-closed').innerText(), /המשחק נשמר ונסגר[\s\S]*אפשר לסגור את החלון/);
  assert.equal(await Promise.race([srvExit, new Promise((r) => setTimeout(() => r('timeout'), 5000))]), 0);
  assert.ok(fs.existsSync(path.join(DATA, 'state.json')));
  assert.deepEqual(errors, []);
});
