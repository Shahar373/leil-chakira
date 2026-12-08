// "מטה החקירה": החלק המשותף לשני הטלפונים. לוח הראיות, מערכות, רמזים, האשמה, השהיה, סיום.
import { esc, para, fmtClock } from './util.js';

const ROLE_NAME = { victim: 'הטלפון של הקורבן', police: 'תיק המשטרה' };
const otherRole = (r) => (r === 'victim' ? 'police' : 'victim');

export function newPanelState() {
  return { tab: 'board', openEv: null, acc: { culprit: '', motive: '', method: '' }, hintConfirm: false };
}

/** מסך לובי, לפני תחילת המשחק */
export function lobbyHTML(view) {
  const me = view.role;
  const them = otherRole(me);
  return `<div class="lobby" data-scroll>
    <div class="lobby-badge">${me === 'victim' ? '📱' : '🗂️'} ${esc(ROLE_NAME[me])}</div>
    <h1>${esc(view.title)}</h1>
    <p class="lobby-sub">${esc(view.subtitle)}</p>
    <p class="lobby-intro">${para(view.intro)}</p>
    <div class="ready-row">
      <span class="ready ${view.votes[me] ? 'on' : ''}">את/ה ${view.votes[me] ? '✓' : '…'}</span>
      <span class="ready ${view.votes[them] ? 'on' : ''}">${esc(ROLE_NAME[them])} ${view.votes[them] ? '✓' : view.present[them] ? '…' : '(לא מחובר)'}</span>
      <span class="ready ${view.present.tv ? 'on' : ''}">טלוויזיה ${view.present.tv ? '✓' : '(לא מחוברת)'}</span>
    </div>
    <button class="btn primary big" data-act="vote" data-on="${view.votes[me] ? '0' : '1'}">${view.votes[me] ? 'רגע, עוד לא' : 'מוכנים להתחיל'}</button>
    <p class="hint-text">המשחק מתחיל כששני הטלפונים מוכנים.</p>
  </div>`;
}

/** שכבות-על: השהיה */
export function overlayHTML(view) {
  if (view.paused)
    return `<div class="overlay"><div class="overlay-card"><div class="overlay-icon">⏸</div><h2>המשחק בהשהיה</h2><p>השעון והאירועים עצורים.</p><button class="btn primary" data-act="pause" data-on="0">המשך</button></div></div>`;
  return '';
}

/** מסך סיום */
export function endingHTML(view) {
  const r = view.result;
  const mark = (ok) => `<span class="mark ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'}</span>`;
  return `<div class="ending" data-scroll>
    <div class="ending-score">${'★'.repeat(r.score)}${'☆'.repeat(3 - r.score)}</div>
    <h1>${esc(r.ending.title)}</h1>
    <p class="ending-text">${para(r.ending.text)}</p>
    <div class="card">
      <h3>ההאשמה שלכם</h3>
      <div class="verdict">${mark(r.correct.culprit)}<b>מי:</b> ${esc(r.guess.culprit)}</div>
      <div class="verdict">${mark(r.correct.motive)}<b>מניע:</b> ${esc(r.guess.motive)}</div>
      <div class="verdict">${mark(r.correct.method)}<b>איך:</b> ${esc(r.guess.method)}</div>
    </div>
    <div class="card">
      <h3>מה באמת קרה</h3>
      <p><b>${esc(r.truth.culprit)}</b> · ${esc(r.truth.motive)} · ${esc(r.truth.method)}</p>
      <p>${para(r.reveal)}</p>
    </div>
    <div class="card">
      <h3>וכל שאר הסודות</h3>
      ${r.secrets.map((s) => `<p><b>${esc(s.emoji || '')} ${esc(s.name)}:</b> ${esc(s.text)}</p>`).join('')}
    </div>
    <div class="card stats">
      <span>⏱ ${fmtClock(r.stats.clock)}</span><span>💡 ${r.stats.hints} רמזים</span><span>❓ ${r.stats.questions} שאלות</span><span>📌 ${r.stats.pinned} ראיות</span>
    </div>
  </div>`;
}

function boardTab(view, ui) {
  if (!view.pinned.length)
    return `<div class="empty">הלוח ריק.<br>כשמוצאים משהו חשוד, לוחצים על <b>📌 סמן ללוח</b> והוא יופיע כאן, בטלוויזיה ובטלפון השני.</div>`;
  return view.pinned
    .map((p) => {
      const sus = view.suspects.find((s) => s.id === p.link);
      const open = ui.openEv === p.id;
      return `<div class="ev-card ${open ? 'open' : ''}" style="${sus ? `--link:${esc(sus.color)}` : ''}">
        <button class="ev-head" data-act="ev-toggle" data-id="${esc(p.id)}">
          <span class="ev-src">${p.owner === 'victim' ? '📱' : '🗂️'}</span>
          <span class="ev-title">${esc(p.title)}</span>
          ${sus ? `<span class="chip" style="background:${esc(sus.color)}">${esc(sus.emoji)} ${esc(sus.name)}</span>` : ''}
        </button>
        ${
          open
            ? `<div class="ev-body"><p>${esc(p.short)}</p>
          <div class="ev-label">קשר לחשוד:</div>
          <div class="chips">${view.suspects
            .map(
              (s) =>
                `<button class="chip pick ${p.link === s.id ? 'sel' : ''}" style="--c:${esc(s.color)}" data-act="link" data-ev="${esc(p.id)}" data-suspect="${p.link === s.id ? '' : esc(s.id)}">${esc(s.emoji)} ${esc(s.name)}</button>`,
            )
            .join('')}</div>
          <div class="row"><button class="btn small" data-act="focus" data-ev="${esc(p.id)}">📺 הצג בטלוויזיה</button><button class="btn small ghost" data-act="unpin" data-ev="${esc(p.id)}">הסר מהלוח</button></div></div>`
            : ''
        }
      </div>`;
    })
    .join('');
}

function actTab(view, ui) {
  const me = view.role;
  const them = otherRole(me);
  const steps = view.acts
    .map((a, i) => `<div class="step ${i + 1 === view.act ? 'cur' : i + 1 < view.act ? 'done' : ''}"><b>${esc(a.title)}</b><span>${esc(a.subtitle)}</span></div>`)
    .join('');
  let body = `<div class="steps">${steps}</div><div class="card"><p>${para(view.actIntro)}</p></div>`;
  if (!view.isLastAct) {
    body += `<div class="card">
      <h3>מעבר למערכה הבאה</h3>
      <p class="hint-text">עוברים רק כששני הטלפונים מאשרים. מה שכבר נפתח נשאר זמין.</p>
      <div class="ready-row"><span class="ready ${view.votes[me] ? 'on' : ''}">את/ה ${view.votes[me] ? '✓' : '…'}</span><span class="ready ${view.votes[them] ? 'on' : ''}">${esc(ROLE_NAME[them])} ${view.votes[them] ? '✓' : '…'}</span></div>
      <button class="btn primary" data-act="vote" data-on="${view.votes[me] ? '0' : '1'}">${view.votes[me] ? 'בטל אישור' : 'מוכנים למערכה הבאה'}</button>
    </div>`;
  } else if (view.accusation) {
    const p = view.proposal;
    const name = (id) => view.suspects.find((s) => s.id === id)?.name || '';
    const mot = (id) => view.accusation.motives.find((m) => m.id === id)?.text || '';
    const met = (id) => view.accusation.methods.find((m) => m.id === id)?.text || '';
    if (p) {
      const mine = p.by === me;
      body += `<div class="card accuse">
        <h3>⚖️ האשמה ממתינה לאישור</h3>
        <div class="verdict"><b>מי:</b> ${esc(name(p.culprit))}</div>
        <div class="verdict"><b>מניע:</b> ${esc(mot(p.motive))}</div>
        <div class="verdict"><b>איך:</b> ${esc(met(p.method))}</div>
        ${
          mine
            ? `<p class="hint-text">ממתינים לאישור מ${esc(ROLE_NAME[them])}.</p><button class="btn ghost" data-act="reject">בטל את ההאשמה</button>`
            : `<p class="hint-text">אישור סוגר את התיק. אין דרך חזרה.</p><div class="row"><button class="btn danger" data-act="approve">מאשר/ת, סוגרים תיק</button><button class="btn ghost" data-act="reject">עוד לא</button></div>`
        }
      </div>`;
    } else {
      const a = ui.acc;
      const opts = (list, sel, key, label) =>
        `<div class="ev-label">${label}</div><div class="options">${list
          .map(
            (o) =>
              `<button class="option ${sel === o.id ? 'sel' : ''}" data-act="acc" data-key="${key}" data-val="${esc(o.id)}">${esc(o.text)}</button>`,
          )
          .join('')}</div>`;
      body += `<div class="card accuse">
        <h3>⚖️ האשמה סופית</h3>
        ${opts(view.suspects.map((s) => ({ id: s.id, text: `${s.emoji} ${s.name}` })), a.culprit, 'culprit', 'מי?')}
        ${opts(view.accusation.motives, a.motive, 'motive', 'מה המניע?')}
        ${opts(view.accusation.methods, a.method, 'method', 'איך?')}
        <button class="btn danger" data-act="propose" ${a.culprit && a.motive && a.method ? '' : 'disabled'}>הגש האשמה לאישור</button>
      </div>`;
    }
  }
  body += `<button class="btn ghost" data-act="pause" data-on="1">⏸ השהה את המשחק</button>`;
  return body;
}

function hintsTab(view, ui) {
  const list = view.hints
    .map(
      (h, i) => `<div class="card hint ${h.done ? 'done' : ''}"><h3>רמז ${i + 1}${h.done ? ' · נפתר ✓' : ''}</h3>${h.levels
        .map((t, j) => `<p><span class="lvl">${j === 0 ? 'עדין' : j === 1 ? 'ברור' : 'מפורש'}</span> ${esc(t)}</p>`)
        .join('')}</div>`,
    )
    .join('');
  const ask = ui.hintConfirm
    ? `<div class="card"><p>לקבל רמז? הרמז יופיע בשני הטלפונים, ומספר הרמזים נספר בסיכום.</p><div class="row"><button class="btn primary" data-act="hint">כן, רמז</button><button class="btn ghost" data-act="hint-cancel">לא עכשיו</button></div></div>`
    : `<button class="btn primary" data-act="hint-ask">💡 בקש רמז</button>`;
  return `${list || '<div class="empty">עוד לא ביקשתם רמזים. כל הכבוד.<br>רמז ראשון תמיד עדין. בקשה נוספת על אותו נושא נותנת רמז ברור יותר.</div>'}${ask}`;
}

export function panelHTML(view, ui) {
  const tabs = [
    ['board', `📌 הלוח${view.pinned.length ? ` (${view.pinned.length})` : ''}`],
    ['act', view.isLastAct ? '⚖️ האשמה' : '🍽️ מערכה'],
    ['hints', '💡 רמזים'],
  ];
  const body = ui.tab === 'board' ? boardTab(view, ui) : ui.tab === 'act' ? actTab(view, ui) : hintsTab(view, ui);
  return `<div class="seg">${tabs
    .map(([id, label]) => `<button class="${ui.tab === id ? 'sel' : ''}" data-act="ptab" data-tab="${id}">${label}</button>`)
    .join('')}</div><div class="panel-body">${body}</div>`;
}

/** מטפל בלחיצות של המטה. מחזיר true אם טופל. */
export function panelAction(act, d, ctx, ui, rerender) {
  switch (act) {
    case 'ptab':
      ui.tab = d.tab;
      ui.hintConfirm = false;
      return rerender(), true;
    case 'ev-toggle':
      ui.openEv = ui.openEv === d.id ? null : d.id;
      return rerender(), true;
    case 'link':
      return ctx.act({ a: 'link', ev: d.ev, suspect: d.suspect || null }), true;
    case 'focus':
      return ctx.act({ a: 'focus', ev: d.ev }), true;
    case 'unpin':
      return ctx.act({ a: 'unpin', ev: d.ev }), true;
    case 'pin':
      return ctx.act({ a: 'pin', ev: d.ev }), true;
    case 'vote':
      return ctx.act({ a: 'vote', on: d.on === '1' }), true;
    case 'pause':
      return ctx.act({ a: 'pause', on: d.on === '1' }), true;
    case 'acc':
      ui.acc[d.key] = d.val;
      return rerender(), true;
    case 'propose':
      return ctx.act({ a: 'propose', ...ui.acc }), true;
    case 'approve':
      return ctx.act({ a: 'approve' }), true;
    case 'reject':
      return ctx.act({ a: 'reject' }), true;
    case 'hint-ask':
      ui.hintConfirm = true;
      return rerender(), true;
    case 'hint-cancel':
      ui.hintConfirm = false;
      return rerender(), true;
    case 'hint':
      ui.hintConfirm = false;
      return ctx.act({ a: 'hint' }), true;
  }
  return false;
}

/** כפתור סימון ראיה ללוח */
export function pinButton(ev) {
  if (!ev) return '';
  return ev.pinned
    ? `<span class="pin done">📌 על הלוח</span>`
    : `<button class="pin" data-act="pin" data-ev="${esc(ev.id)}">📌 סמן ללוח</button>`;
}
