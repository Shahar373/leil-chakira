// מסך כניסה: בחירת תפקיד וכפתור "התחל" (שפותח את האודיו ומבקש Wake Lock), ואז טעינת הלקוח המתאים.
import { connect, sfx, keepAwake, tts, toast, esc } from './shared/util.js';

const ROLES = {
  tv: { icon: '📺', name: 'טלוויזיה', desc: 'לוח החקירה. תצוגה בלבד.' },
  victim: { icon: '📱', name: 'הטלפון של הקורבן', desc: 'צ׳אטים, גלריה, פתקים.' },
  police: { icon: '🗂️', name: 'תיק המשטרה', desc: 'עדויות, מסמכים, חקירות.' },
};
const root = document.getElementById('root');
const qs = new URLSearchParams(location.search);
let role = ROLES[qs.get('role')] ? qs.get('role') : null;

function renderEntry() {
  root.innerHTML = `<div class="entry">
    <div class="entry-logo">🔍</div>
    <h1>ליל חקירה</h1>
    <p>מי המכשיר הזה?</p>
    <div class="entry-roles">${Object.entries(ROLES)
      .map(
        ([id, r]) =>
          `<button class="entry-role ${role === id ? 'sel' : ''}" data-role="${id}"><span>${r.icon}</span><b>${esc(r.name)}</b><small>${esc(r.desc)}</small></button>`,
      )
      .join('')}</div>
    <button class="btn primary big" id="go" ${role ? '' : 'disabled'}>התחל</button>
    <a class="entry-admin" href="/admin/">ניהול משחק</a>
  </div>`;
  root.querySelectorAll('[data-role]').forEach((b) => (b.onclick = () => ((role = b.dataset.role), renderEntry())));
  root.querySelector('#go').onclick = start;
}

async function start() {
  sfx.unlock(); // מתוך לחיצה: פותח את ה-audio context
  sfx.soft();
  keepAwake();
  tts.init();
  history.replaceState(null, '', `/?role=${role}`);
  document.body.className = `role-${role}`;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = `/${role}/style.css`;
  document.head.appendChild(css);
  const mod = await import(`./${role}/app.js`);
  let app = null;
  const ctx = { role, act: (a) => net.act(a) };
  const net = connect(
    role,
    (msg) => {
      if (msg.t === 'state') app.update(msg.view);
      else if (msg.t === 'error') toast(msg.text, 'err');
      else if (msg.t === 'toast') toast(msg.text);
    },
    (online) => document.body.classList.toggle('offline', !online),
  );
  root.innerHTML = '';
  app = mod.mount(root, ctx);
}

if (role === "tv") start(); // הטלוויזיה עולה בלי קלט (קישור ישיר: /?role=tv)
else renderEntry();
