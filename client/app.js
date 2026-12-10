// מסך כניסה: בחירת תפקיד וכפתור "התחל" (שפותח את האודיו ומבקש Wake Lock), ואז טעינת הלקוח המתאים.
import { connect, sfx, keepAwake, tts, toast, esc, store, textSize, fromServer } from './shared/util.js';
import { IC } from './shared/icons.js';

const ROLES = {
  tv: { icon: IC.tv, theme: '#0a0d12', name: 'טלוויזיה', desc: 'חשודים, ציר זמן ולוח הראיות. תצוגה בלבד.' },
  victim: { icon: IC.phone, theme: '#000000', name: 'הטלפון של הקורבן', desc: 'הודעות, גלריה, פתקים.' },
  police: { icon: IC.folder, theme: '#0a1220', name: 'תיק המשטרה', desc: 'עדויות, מסמכים, חקירות.' },
};
const root = document.getElementById('root');
const qs = new URLSearchParams(location.search);
let role = ROLES[qs.get('role')] ? qs.get('role') : null;

// סמל המשחק: זכוכית מגדלת על ירח
const LOGO = `<svg class="entry-logo" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#1a2438" stroke="#f2cf52" stroke-width="2.5"/><path d="M78 22a34 34 0 1 0 20 52A30 30 0 0 1 78 22z" fill="#f2cf52" opacity=".9"/><circle cx="50" cy="56" r="20" fill="rgba(160,200,255,.18)" stroke="#fff" stroke-width="6"/><path d="M65 71l20 20" stroke="#fff" stroke-width="8" stroke-linecap="round"/><path d="M40 50a11 11 0 0 1 9-7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/></svg>`;

function renderEntry() {
  root.innerHTML = `<div class="entry">
    <div class="entry-hero">${LOGO}<h1>ליל חקירה</h1><div class="entry-tag">תעלומה לשני חוקרים, לערב אחד</div></div>
    <p class="entry-q">איזה מכשיר זה?</p>
    <div class="entry-roles" role="radiogroup" aria-label="איזה מכשיר זה?">${Object.entries(ROLES)
      .map(
        ([id, r]) =>
          `<button class="entry-role ${role === id ? 'sel' : ''}" data-role="${id}" role="radio" aria-checked="${role === id}"><span class="er-icon">${r.icon}</span><b>${esc(r.name)}</b><small>${esc(r.desc)}</small><i class="er-check">${IC.check}</i></button>`,
      )
      .join('')}</div>
    <button class="btn primary big" id="go" ${role ? '' : 'disabled'}>כניסה</button>
    <a class="entry-admin" href="/admin/">ניהול משחק</a>
  </div>`;
  root.querySelectorAll('[data-role]').forEach((b) => (b.onclick = () => ((role = b.dataset.role), renderEntry())));
  root.querySelector('#go').onclick = start;
}

async function start() {
  // מתוך לחיצה האודיו נפתח מיד. בהמשך אוטומטי אחרי טעינה מחדש הוא נפתח בנגיעה הראשונה במסך
  sfx.unlock();
  sfx.soft();
  keepAwake();
  tts.init();
  if (role !== 'tv') store.set('sessionStorage', 'lc:started', role);
  // ?tutorial=1 נשאר בכתובת: מפעיל את ההדרכה גם בדפדפן אוטומטי (בדיקות)
  history.replaceState(history.state, '', `/?role=${role}${qs.get('tutorial') === '1' ? '&tutorial=1' : ''}`);
  document.body.className = `role-${role}`;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', ROLES[role].theme);
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = `/${role}/style.css`;
  document.head.appendChild(css);
  // המודולים של התפקיד נטענים במקביל לקובץ הראשי (במקום בשרשרת ייבוא)
  for (const href of [`/${role}/app.js`, ...(role === 'tv' ? [] : ['/shared/panel.js', '/shared/coach.js'])]) {
    const l = document.createElement('link');
    l.rel = 'modulepreload';
    l.href = href;
    document.head.appendChild(l);
  }
  const mod = await import(`./${role}/app.js`);
  let app = null;
  const ctx = { role, act: (a, o) => net.act(a, o) };
  const net = connect(
    role,
    (msg) => {
      // עדכון מהשרת: אם המשתמש גולל או נוגע במסך, החלפת ה-DOM ממתינה לרגע שקט (ראו renderKeepScroll)
      if (msg.t === 'state') fromServer(() => app.update(msg.view));
      else if (msg.t === 'beat') app?.beat?.(msg.clock);
      else if (msg.t === 'error') toast(msg.text, 'err');
      else if (msg.t === 'toast') toast(msg.text);
    },
    (online) => document.body.classList.toggle('offline', !online),
  );
  // עד שהמצב הראשון מגיע מהשרת: מסך המתנה קצר (בטלפונים)
  root.innerHTML = role === 'tv' ? '' : '<div class="splash"><span class="brand">ליל חקירה</span><i aria-hidden="true"></i><span>מתחברים…</span></div>';
  app = mod.mount(root, ctx);
}

textSize.apply();
// הטלוויזיה עולה בלי קלט (קישור ישיר: /?role=tv). טלפון שכבר התחיל בלשונית הזו ממשיך מעצמו אחרי טעינה מחדש
if (role === 'tv' || (role && store.get('sessionStorage', 'lc:started', null) === role)) start();
else renderEntry();
