// בדיקות E2E של הסנכרון: שרת אמיתי + שלושה דפדפנים (טלוויזיה ושני טלפונים) על תיק ההדגמה.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { pubId } from '../../server/caseLoader.js';

// מזהים ציבוריים (אטומים) של פריטי ה-demo, כמו שהלקוח רואה אותם
const P = { f2: pubId('demo', 'x_f2'), car: pubId('demo', 'ev_car'), story: pubId('demo', 'ev_story') };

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

const introOk = async () => {
  for (const p of [vic, pol]) {
    await p.click('[data-act=intro-ok]');
    // ממערכה 2: רשימת ״חדש מאז שהחזקתם את הטלפון הזה״ (כשנוסף משהו)
    const since = p.locator('[data-overlay=since] [data-act=since-close]');
    if (await since.count()) await since.click();
  }
};
const closeBanners = async (p) => {
  for (const b of await p.locator('[data-banner=close]').all()) await b.click().catch(() => {});
};
const policeTab = (tab) => pol.click(`.tabs [data-tab=${tab}]`);
// בטלפון של הקורבן פותחים אפליקציה כמו בטלפון אמיתי: כפתור הבית, ואז האייקון
const victimApp = async (screen) => {
  await vic.click('.sysbar [data-act=home]');
  await vic.click(`.home [data-act=go][data-screen=${screen}]`);
};
const hold = async (page, sel) => {
  const box = await page.locator(sel).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1900);
  await page.mouse.up();
};

test('לובי: הטלוויזיה מציגה קודי QR ומי מחובר', async () => {
  await see(tv, '.tv-lobby');
  await tv.waitForFunction(() => document.querySelectorAll('.tv-join.tv-on').length === 2);
  const src = await tv.locator('.tv-join img').first().getAttribute('src');
  const svg = await (await fetch(URL + src)).text();
  assert.ok(svg.startsWith('<svg'));
});

test('המשחק מתחיל רק כששני הטלפונים מוכנים', async () => {
  await vic.click('[data-act=vote]');
  await see(tv, '.tv-join.tv-ready');
  assert.equal(await tv.locator('.tv-board').count(), 0);
  await pol.click('[data-act=vote]');
  await see(tv, '.tv-board');
  await introOk();
  await see(vic, '.home');
  await see(pol, '.doc-row');
});

test('כל טלפון רואה רק את החלק שלו', async () => {
  assert.equal(await vic.locator('.doc-row').count(), 0);
  assert.equal(await pol.locator('.app').count(), 0);
});

test('כל הודעה ניתנת לסימון, והסימון מופיע בטלוויזיה ובטלפון השני', async () => {
  await victimApp('chats');
  await vic.click('[data-id=c_family]');
  await vic.click(`[data-act=pin][data-ev=${P.f2}]`); // הודעה רגילה, לא ראיה מוגדרת
  await see(tv, `.tv-card[data-ev=${P.f2}]`);
  await vic.click(`[data-act=unpin][data-ev=${P.f2}]`);
  await see(tv, `.tv-card[data-ev=${P.f2}]`, { state: 'detached' });
  await vic.click(`[data-act=pin][data-ev=${P.car}]`);
  await see(tv, `.tv-card[data-ev=${P.car}]`);
  await see(tv, `.tv-spot[data-mode="evidence"][data-ev=${P.car}]`);
  await policeTab('panel');
  await see(pol, `[data-act=ev-toggle][data-id=${P.car}]`);
});

test('קישור ראיה לחשוד מתעדכן בטלוויזיה', async () => {
  await pol.click(`[data-act=ev-toggle][data-id=${P.car}]`);
  await pol.click(`[data-act=link][data-ev=${P.car}][data-suspect=s1]`);
  await see(tv, '.tv-sus[data-suspect=s1] .tv-pins[data-n="1"]');
});

test('הטחה: בוחרים משפט וראיה. נכונה שוברת גרסה, והטלוויזיה מציגה את תיק החשוד', async () => {
  await policeTab('suspects');
  await pol.click('.sus-row[data-id=s1]');
  await see(tv, '.tv-spot[data-mode="suspect"][data-suspect=s1]');
  await pol.click('[data-act=claim][data-claim=s1v1b]'); // הקשה על משפט פותחת את מגירת ההטחה
  await pol.click(`[data-act=confront-pick][data-ev=${P.car}]`);
  await see(pol, '[data-cost]');
  await pol.click('[data-act=confront]');
  await see(pol, '[data-result=break]');
  await see(tv, '.tv-banner.break');
  await see(tv, '.tv-sus[data-suspect=s1] .tv-breaks[data-n="1"]');
  assert.equal(await tv.locator('.tv-claims li').count(), 2, 'הגרסה החדשה מוצגת בטלוויזיה');
});

test('אירוע מתוזמן קופץ רק בטלפון הנכון', async () => {
  // אחרי 40 שניות משחק (מואץ פי 20). הבאנר נעלם אחרי כמה שניות, אז אם הוא כבר ירד פותחים מרשימת ההתראות במטה
  await vic.waitForFunction(() => document.querySelector('.banner[data-notif]') || document.querySelector('.sysbar [data-act=bell] .badge, .badge'), null, { timeout: 8000 }).catch(() => {});
  assert.equal(await pol.locator('.banner[data-notif]').count(), 0, 'לא קפץ בתיק המשטרה');
  const banner = vic.locator('.banner[data-notif] [data-banner=open]');
  const viaBanner = (await banner.count()) && (await banner.first().click({ timeout: 1500 }).then(() => true, () => false));
  if (!viaBanner) {
    await vic.click('.sysbar [data-act=home]');
    await vic.click('[data-act=go][data-screen=panel]');
    await vic.click('[data-act=ptab][data-tab=notifs]');
    await vic.click('[data-act=notif]');
  }
  await seeText(vic, 'תא מטען');
  assert.equal(await pol.locator('[data-act=ptab][data-tab=notifs] .badge').count(), 0, 'אין התראה בתיק המשטרה');
});

test('נעילה בטלפון הקורבן נפתחת בקוד שנמצא בתיק המשטרה', async () => {
  await policeTab('docs');
  await pol.click('.doc-row[data-id=doc_rachel]');
  await seeText(pol, '1987');
  await victimApp('notes');
  await vic.click('[data-id=n_secret]');
  // מסך הנעילה אומר איפה הקוד, והשגיאה מופיעה בתוכו (לא כטוסט), עם הניסיונות שנשארו
  await see(vic, '[data-lock] [data-talk]');
  assert.match(await vic.locator('[data-lock] [data-talk]').textContent(), /בטלפון השני/);
  await vic.fill('[data-lock-input]', '0000');
  await vic.click('[data-act=unlock]');
  await see(vic, '[data-lock] [data-lock-err]');
  assert.match(await vic.locator('[data-lock-err]').textContent(), /זה לא הקוד · נשארו 2 ניסיונות/);
  assert.equal(await vic.locator('.toast').filter({ hasText: 'זה לא הקוד' }).count(), 0, 'בלי טוסט מעל השדה');
  await vic.fill('[data-lock-input]', '1987');
  await vic.click('[data-act=unlock]');
  await seeText(vic, 'מחברת המתכונים');
});

test('הסרה מהלוח בהקשה אחת אפשר לבטל מהטוסט, והקישור לחשוד חוזר', async () => {
  await policeTab('panel');
  await pol.click('[data-act=ptab][data-tab=board]');
  const openCard = async (p) => {
    const head = p.locator(`[data-act=ev-toggle][data-id=${P.car}]`);
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  };
  await openCard(pol);
  // ראיה של הטלפון השני: קודם אישור
  await pol.click(`.ev-card.open [data-act=unpin][data-ev=${P.car}]`);
  await see(pol, '[data-unpin-ask]');
  await pol.click('[data-act=unpin-cancel]');
  await see(pol, '[data-unpin-ask]', { state: 'detached' });
  // הטלפון שסימן: הסרה מיידית, וטוסט ״הוסר מהלוח · לבטל״
  await vic.click('.sysbar [data-act=home]');
  await vic.click('[data-act=go][data-screen=panel]');
  await vic.click('[data-act=ptab][data-tab=board]');
  await openCard(vic);
  await vic.click(`.ev-card.open [data-act=unpin][data-ev=${P.car}]`);
  await see(tv, `.tv-card[data-ev=${P.car}]`, { state: 'detached' });
  await vic.locator('.toast', { hasText: 'הוסר מהלוח' }).locator('.toast-act').click();
  await see(tv, `.tv-card[data-ev=${P.car}]`);
  await see(tv, '.tv-sus[data-suspect=s1] .tv-pins[data-n="1"]');
});

test('השהיה משותפת: נראית בכל המסכים ועוצרת את השעון', async () => {
  await pol.click('[data-act=pause-ask]');
  await pol.click('[data-act=pause][data-on="1"]');
  await see(vic, '[data-overlay=paused]');
  await see(tv, '.tv-paused');
  const t1 = await tv.locator('#clock').textContent();
  await tv.waitForTimeout(1500);
  assert.equal(await tv.locator('#clock').textContent(), t1);
  await vic.click('[data-overlay=paused] [data-act=pause]');
  await see(tv, '.tv-paused', { state: 'detached' });
  await see(pol, '[data-overlay=paused]', { state: 'detached' });
});

test('ביטול פעולה אחרונה מעמוד הניהול', async () => {
  await victimApp('chats');
  await vic.click('[data-id=c_dana]');
  await vic.click(`[data-act=pin][data-ev=${P.story}]`);
  await see(tv, `.tv-card[data-ev=${P.story}]`);
  await admin.click('[data-a=undo]');
  await see(tv, `.tv-card[data-ev=${P.story}]`, { state: 'detached' });
  await see(vic, `[data-act=pin][data-ev=${P.story}]`);
});

test('המצב שורד ריסטרט של השרת, והלקוחות מתחברים מחדש', async () => {
  await stopServer();
  await see(tv, 'body.offline');
  assert.ok(fs.existsSync(path.join(DATA, 'state.json')));
  await startServer();
  await see(tv, 'body:not(.offline)');
  await see(tv, `.tv-card[data-ev=${P.car}]`);
  await see(tv, '.tv-sus[data-suspect=s1] .tv-breaks[data-n="1"]');
  await see(vic, 'body:not(.offline)');
  await see(pol, 'body:not(.offline)');
});

test('רענון הדף מחזיר לאותו מסך בלי לעבור שוב במסך הכניסה', async () => {
  await vic.reload();
  await see(vic, `[data-act=pin][data-ev=${P.story}]`);
  assert.equal(await vic.locator('#go').count(), 0);
});

const voteNext = async (n) => {
  await closeBanners(vic);
  await closeBanners(pol);
  await vic.click('[data-act=go][data-screen=panel]');
  await vic.click('[data-act=ptab][data-tab=act]');
  // ״מוכנים״: אם נשארו קצוות פתוחים, האזהרה מופיעה רק עכשיו, עם ״לעבור בכל זאת״
  const ready = async (p) => {
    await p.click('[data-act=vote-ask]');
    const anyway = p.locator('[data-vote-card] [data-act=vote][data-on="1"]');
    if (await anyway.count()) await anyway.click();
  };
  await ready(vic);
  await policeTab('panel');
  await pol.click('[data-act=ptab][data-tab=act]');
  assert.equal(await tv.locator('.tv-acts span.cur').textContent(), `מערכה ${n - 1}`);
  await ready(pol);
  // הפסקה: המערכה לא מתחלפת עד ״התיישבנו, ממשיכים״
  await see(vic, '[data-overlay=interlude]');
  await see(tv, '.tv-paused[data-kind=interlude]');
  assert.equal(await tv.locator('.tv-acts span.cur').textContent(), `מערכה ${n - 1}`);
  await pol.click('[data-overlay=interlude] [data-act=resume]');
  await tv.waitForFunction((t) => document.querySelector('.tv-acts span.cur')?.textContent === t, `מערכה ${n}`);
  await introOk();
};

test('מעבר מערכה רק בהסכמת שני הטלפונים', async () => {
  await voteNext(2);
  await see(pol, '.banner'); // מסמך חדש במערכה 2
});

test('האשמה סופית: ראיות מוצמדות, הצעה בטלפון אחד, אישור בלחיצה ארוכה בשני', async () => {
  await voteNext(3);
  await vic.click('[data-act=go][data-screen=panel]');
  await vic.click('[data-act=ptab][data-tab=act]');
  // שלב אחר שלב: בוחרים תשובה, מצמידים הוכחה מתוך הגיליון, וממשיכים
  const steps = [['culprit', 's3'], ['motive', 'm2'], ['method', 'h2']];
  for (const [i, [k, val]] of steps.entries()) {
    await see(vic, `.accuse[data-acc-step="${i}"]`);
    await vic.click(`[data-act=acc][data-key=${k}][data-val=${val}]`);
    if (i === 0) {
      // בלי הוכחות אי אפשר להגיש
      await vic.click('.acc-steps [data-act=acc-step][data-step="3"]');
      assert.ok(await vic.locator('[data-act=propose]').isDisabled(), 'אי אפשר להגיש בלי ראיות');
      await see(vic, '[data-missing]');
      await vic.click('.acc-steps [data-act=acc-step][data-step="0"]');
    }
    await vic.click(`[data-act=proof-open][data-key=${k}]`);
    await vic.click(`.sheet [data-act=proof][data-key=${k}][data-ev=${P.car}]`);
    await vic.click('.sheet [data-act=proof-close]');
    await see(vic, '.sheet', { state: 'detached' });
    await vic.click(`.acc-nav [data-act=acc-step][data-step="${i + 1}"]`);
  }
  await see(vic, '.accuse[data-acc-step="3"]');
  await vic.click('[data-act=propose]');
  await see(tv, '.tv-accuse');
  await see(pol, '[data-overlay=proposal]');
  await pol.click('[data-hold=approve]'); // לחיצה רגילה לא מאשרת
  assert.equal(await tv.locator('.tv-end').count(), 0);
  await hold(pol, '[data-hold=approve]');
  await see(tv, '.tv-end');
  await see(vic, '.ending');
  await see(pol, '.ending.end-intro'); // קודם מסתכלים יחד בטלוויזיה
  // הטלפון מדפדף בטלוויזיה: עמוד אחרי עמוד, בלי לולאה
  await pol.click('[data-act=endpage][data-dir="1"]');
  await see(tv, '.tv-end-page[data-page="1"]');
  await see(vic, '.tv-remote'); // גם הטלפון השני רואה את העמוד
  await pol.click('[data-act=end-next]');
  await see(pol, '.reveal-card[data-result]');
  await pol.click('[data-act=end-all]');
  await seeText(pol, 'מה באמת קרה');
  await see(pol, '[data-end=secrets]');
});

test('משחק חדש מעמוד הניהול מחזיר את כולם ללובי', async () => {
  await admin.click('[data-a=ask-reset]');
  await admin.click('[data-a=reset]');
  await see(tv, '.tv-lobby');
  await see(vic, '.lobby');
  await see(pol, '.lobby');
});
