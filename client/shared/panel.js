// "מטה החקירה": החלק המשותף לשני הטלפונים. לוח, מערכות, רמזים, התראות, האשמה, השהיה, נעילות, סיום.
import { esc, para, plural, fmtClock, toast, store, textSize, wakeSupported } from './util.js';

const ROLE_NAME = { victim: 'הטלפון של הקורבן', police: 'תיק המשטרה' };
const otherRole = (r) => (r === 'victim' ? 'police' : 'victim');
const KEYS = [
  ['culprit', 'מי?', 'מי'],
  ['motive', 'מה המניע?', 'מניע'],
  ['method', 'איך?', 'איך'],
];
const emptyAcc = () => ({ culprit: '', motive: '', method: '', proof: { culprit: [], motive: [], method: [] } });

export function newPanelState() {
  return { tab: 'board', openEv: null, filter: '', acc: emptyAcc(), hintConfirm: false, hintSus: '', pauseAsk: false, propMin: null };
}

/** מצב שנשמר ב-sessionStorage יכול להיות חלקי או ישן */
export function fixPanelState(p) {
  const d = newPanelState();
  const out = { ...d, ...(p && typeof p === 'object' ? p : {}) };
  out.acc = { ...emptyAcc(), ...(out.acc || {}) };
  out.acc.proof = { ...emptyAcc().proof, ...(out.acc.proof || {}) };
  for (const [k] of KEYS) if (!Array.isArray(out.acc.proof[k])) out.acc.proof[k] = [];
  out.pauseAsk = false;
  out.hintConfirm = false;
  return out;
}

const propSig = (p) => (p ? JSON.stringify(p) : null);
const actKey = (view) => `lc:act:${view.role}:${view.gameId}`;
const ackedAct = (view) => Number(store.get('localStorage', actKey(view), 0)) || 0;

/** כפתור ההשהיה שבכותרת של שני הטלפונים */
export const pauseButton = () => `<button class="hdr-btn" data-act="pause-ask" aria-label="השהיית המשחק">⏸</button>`;

/** מסך לובי, לפני תחילת המשחק */
export function lobbyHTML(view) {
  const me = view.role;
  const them = otherRole(me);
  return `<div class="lobby" data-scroll>
    <div class="lobby-badge">${me === 'victim' ? '📱' : '🗂️'} ${esc(ROLE_NAME[me])}</div>
    <h1 dir="auto">${esc(view.title)}</h1>
    <p class="lobby-sub" dir="auto">${esc(view.subtitle)}</p>
    <p class="lobby-intro" dir="auto">${para(view.intro)}</p>
    <div class="ready-row">
      <span class="ready ${view.votes[me] ? 'on' : ''}">אני ${view.votes[me] ? '✓' : '…'}</span>
      <span class="ready ${view.votes[them] ? 'on' : ''}">${esc(ROLE_NAME[them])} ${view.votes[them] ? '✓' : view.present[them] ? '…' : '(לא מחובר)'}</span>
      <span class="ready ${view.present.tv ? 'on' : ''}">טלוויזיה ${view.present.tv ? '✓' : '(לא מחוברת)'}</span>
    </div>
    <button class="btn primary big" data-act="vote" data-on="${view.votes[me] ? '0' : '1'}">${view.votes[me] ? 'רגע, עוד לא' : 'מוכנים להתחיל'}</button>
    <p class="hint-text">המשחק מתחיל כששני הטלפונים מוכנים.</p>
    ${wakeSupported() ? '' : '<p class="caution" data-warn="wake">⚠️ בחיבור הזה המסך עלול להיכבות באמצע המשחק. כדאי לבטל הערב את הנעילה האוטומטית של המסך בהגדרות הטלפון.</p>'}
    ${sizeRow()}
  </div>`;
}

const sizeRow = () =>
  `<div class="size-row"><span>גודל טקסט</span>${['א', 'א+', 'א++']
    .map((l, i) => `<button class="size-btn ${textSize.level === i ? 'sel' : ''}" data-act="fontsize" data-n="${i}" aria-label="גודל טקסט ${i + 1}" style="font-size:${14 + i * 3}px">${l}</button>`)
    .join('')}</div>`;

/** שורות ההאשמה (מי / מניע / איך) עם הראיות שהוצמדו */
function accusationRows(view, p) {
  const text = {
    culprit: view.suspects.find((s) => s.id === p.culprit)?.name || '',
    motive: view.accusation?.motives.find((m) => m.id === p.motive)?.text || '',
    method: view.accusation?.methods.find((m) => m.id === p.method)?.text || '',
  };
  const title = (id) => view.pinned.find((x) => x.id === id)?.title || 'ראיה שהוסרה מהלוח';
  return KEYS.map(
    ([k, , label]) =>
      `<div class="verdict" data-recap="${k}"><div><b>${label}:</b> <span dir="auto">${esc(text[k] || '—')}</span></div>
      <div class="proof-list">${(p.proof?.[k] || []).map((id) => `<span class="proof-chip" dir="auto">📌 ${esc(title(id))}</span>`).join('') || '<span class="proof-chip none">בלי ראיה</span>'}</div></div>`,
  ).join('');
}

/** שכבות-על: השהיה, אישור השהיה, האשמה נכנסת, פתיחת מערכה */
export function overlayHTML(view, ui) {
  const me = view.role;
  if (view.paused)
    return `<div class="overlay" data-overlay="paused"><div class="overlay-card"><div class="overlay-icon">⏸</div><h2>המשחק בהשהיה</h2><p>השעון והאירועים עצורים. בתיאבון.</p><button class="btn primary" data-act="pause" data-on="0">להמשיך</button></div></div>`;
  const p = view.proposal;
  if (p && p.by !== me && ui.propMin !== propSig(p))
    return `<div class="overlay" data-overlay="proposal"><div class="overlay-card wide">
      <div class="overlay-icon">⚖️</div><h2>האשמה סופית ממתינה לאישור</h2>
      <p class="hint-text">${esc(ROLE_NAME[p.by])} הגיש את ההאשמה הזו:</p>
      <div class="recap">${accusationRows(view, p)}</div>
      <p class="caution">אישור סוגר את התיק. אין דרך חזרה.</p>
      <button class="btn danger hold" data-hold="approve" data-act="approve-hold"><i class="hold-fill"></i><span>החזיקו לחוץ כדי לאשר ולסגור את התיק</span></button>
      <button class="btn" data-act="reject">עוד לא, חוזרים לחקור</button>
      <button class="linkbtn on-light" data-act="prop-min">רגע, בודקים משהו קודם</button>
    </div></div>`;
  if (view.phase === 'play' && view.act > ackedAct(view)) {
    const a = view.acts[view.act - 1];
    return `<div class="overlay" data-overlay="intro"><div class="overlay-card wide">
      <div class="overlay-icon">🍽️</div><h2 dir="auto">${esc(a.title)}</h2><b dir="auto">${esc(a.subtitle)}</b>
      <p dir="auto">${para(view.actIntro)}</p>
      ${view.act > 1 ? '<p class="swap">🔄 רוצים להתחלף? פשוט מחליפים טלפונים ביניכם. הכול נשאר במקומו.</p>' : ''}
      <button class="btn primary" data-act="intro-ok">יאללה</button>
    </div></div>`;
  }
  if (ui.pauseAsk)
    return `<div class="overlay" data-overlay="pause-ask"><div class="overlay-card"><div class="overlay-icon">⏸</div><h2>להשהות את המשחק?</h2><p>השעון והאירועים ייעצרו בשני הטלפונים ובטלוויזיה.</p>
      <div class="row"><button class="btn primary" data-act="pause" data-on="1">להשהות</button><button class="btn" data-act="pause-cancel">ביטול</button></div></div></div>`;
  return '';
}

/** מסך סיום */
export function endingHTML(view) {
  const r = view.result;
  const mark = (ok) => `<span class="mark ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'}</span>`;
  return `<div class="ending" data-scroll>
    <div class="ending-score">${'★'.repeat(r.score)}${'☆'.repeat(3 - r.score)}</div>
    <h1 dir="auto">${esc(r.ending.title)}</h1>
    <p class="ending-text" dir="auto">${para(r.ending.text)}</p>
    <div class="card">
      <h3>ההאשמה שלכם</h3>
      ${KEYS.map(
        ([k, , label]) =>
          `<div class="verdict" data-result="${k}"><div>${mark(r.correct[k])}<b>${label}:</b> <span dir="auto">${esc(r.guess[k])}</span></div>
          <small class="proofmark ${r.proofOk?.[k] ? 'ok' : 'no'}" data-proof="${r.proofOk?.[k] ? 'ok' : 'no'}">${r.proofOk?.[k] ? '✓ ההוכחה שהצמדתם מבססת את זה' : r.correct[k] ? '✗ נכון, אבל ההוכחה שהצמדתם לא מבססת את זה' : '✗ לא מבוסס'}</small></div>`,
      ).join('')}
      <p class="hint-text">תשובות נכונות: ${r.score}/3 · מבוססות בראיות: ${r.proofScore ?? 0}/3</p>
    </div>
    <div class="card">
      <h3>מה באמת קרה</h3>
      ${KEYS.map(
        ([k, , label]) =>
          `<div class="verdict" data-truth="${k}"><div><b>${label}:</b> <span dir="auto">${esc(r.truth[k])}</span></div>
          <div class="proof-list">${(r.truth.proof?.[k] || []).map((t) => `<span class="proof-chip" dir="auto">📌 ${esc(t)}</span>`).join('')}</div></div>`,
      ).join('')}
      <p dir="auto">${para(r.reveal)}</p>
    </div>
    <div class="card">
      <h3>וכל שאר הסודות</h3>
      ${r.secrets.map((s) => `<p dir="auto"><b>${esc(s.emoji || '')} ${esc(s.name)}:</b> ${esc(s.text)}</p>`).join('')}
    </div>
    <div class="card stats">
      <span>⏱ ${fmtClock(r.stats.clock)}</span><span>💡 ${plural(r.stats.hints, 'רמז אחד', 'רמזים')}</span><span>❓ ${plural(r.stats.questions, 'שאלה אחת', 'שאלות')}</span><span>📌 ${r.stats.pinned} על הלוח</span>
    </div>
  </div>`;
}

function boardTab(view, ui) {
  const me = view.role;
  const mine = view.pinned.filter((p) => p.owner === me).length;
  const slots = `<div class="slots ${mine >= view.boardSlots ? 'full' : ''}" data-slots="${mine}/${view.boardSlots}">המקומות שלי על הלוח: <b>${mine}/${view.boardSlots}</b>${mine >= view.boardSlots ? ' · מלא. הסירו משהו כדי לסמן עוד' : ''}</div>`;
  if (!view.pinned.length)
    return `${slots}<div class="empty">הלוח ריק.<br>אפשר לסמן ב-📌 כל הודעה, פתק, תמונה, מסמך או משפט מחקירה. מה שמסמנים מופיע כאן, בטלוויזיה ובטלפון השני. המקום מוגבל, אז בוחרים מה חשוב.</div>`;
  const f = ui.filter;
  const filters =
    view.pinned.length > 5
      ? `<div class="chips filters">${[['', 'הכול'], ['-', 'בלי חשוד'], ...view.suspects.map((s) => [s.id, `${s.emoji} ${s.short}`])]
          .map(([id, label]) => `<button class="chip pick small ${f === id ? 'sel' : ''}" style="--c:#64748b" data-act="board-filter" data-f="${esc(id)}">${esc(label)}</button>`)
          .join('')}</div>`
      : '';
  const list = view.pinned.filter((p) => !f || !filters || (f === '-' ? !p.link : p.link === f));
  return (
    slots +
    filters +
    (list.length ? '' : '<div class="empty">אין פריטים בסינון הזה.</div>') +
    list
      .map((p) => {
        const sus = view.suspects.find((s) => s.id === p.link);
        const open = ui.openEv === p.id;
        return `<div class="ev-card ${open ? 'open' : ''}" style="${sus ? `--link:${esc(sus.color)}` : ''}">
        <button class="ev-head" data-act="ev-toggle" data-id="${esc(p.id)}" aria-expanded="${open}">
          <span class="ev-src">${p.owner === 'victim' ? '📱' : '🗂️'}</span>
          <span class="ev-title" dir="auto">${esc(p.title)}</span>
          ${sus ? `<span class="chip" style="background:${esc(sus.color)}">${esc(sus.emoji)} ${esc(sus.short)}</span>` : ''}
        </button>
        ${
          open
            ? `<div class="ev-body"><p dir="auto">${esc(p.short)}</p>
          <div class="ev-label">לקשר לחשוד:</div>
          <div class="chips">${view.suspects
            .map(
              (s) =>
                `<button class="chip pick ${p.link === s.id ? 'sel' : ''}" style="--c:${esc(s.color)}" data-act="link" data-ev="${esc(p.id)}" data-suspect="${p.link === s.id ? '' : esc(s.id)}">${esc(s.emoji)} ${esc(s.short)}</button>`,
            )
            .join('')}</div>
          <div class="row"><button class="btn small" data-act="focus" data-ev="${esc(p.id)}">📺 להציג בטלוויזיה</button>${p.owner === me ? `<button class="btn small" data-act="src" data-ev="${esc(p.id)}">↩ למקור</button>` : ''}</div>
          <button class="btn small ghost" data-act="unpin" data-ev="${esc(p.id)}">להסיר מהלוח${p.owner === me ? '' : ' (של הטלפון השני)'}</button></div>`
            : ''
        }
      </div>`;
      })
      .join('')
  );
}

/** מנקה מההאשמה המקומית ראיות שכבר לא על הלוח */
function pruneAcc(view, a) {
  const on = new Set(view.pinned.map((p) => p.id));
  for (const [k] of KEYS) a.proof[k] = a.proof[k].filter((id) => on.has(id));
}

function actTab(view, ui) {
  const me = view.role;
  const them = otherRole(me);
  const steps = view.acts
    .map((a, i) => `<div class="step ${i + 1 === view.act ? 'cur' : i + 1 < view.act ? 'done' : ''}"><b>${esc(a.title)}</b><span>${esc(a.subtitle)}</span></div>`)
    .join('');
  let body = `<div class="steps">${steps}</div><div class="card"><p dir="auto">${para(view.actIntro)}</p></div>`;
  if (!view.isLastAct) {
    body += `<div class="card">
      <h3>מעבר למערכה הבאה</h3>
      <p class="hint-text">עוברים רק כששני הטלפונים מאשרים. מה שכבר נפתח נשאר זמין.</p>
      ${view.actReady || view.votes[me] ? '' : '<p class="caution" data-warn="act">🧵 נראה שנשארו קצוות פתוחים במערכה הזו. אפשר לעבור בכל זאת, אבל אולי שווה עוד סיבוב.</p>'}
      <div class="ready-row"><span class="ready ${view.votes[me] ? 'on' : ''}">אני ${view.votes[me] ? '✓' : '…'}</span><span class="ready ${view.votes[them] ? 'on' : ''}">${esc(ROLE_NAME[them])} ${view.votes[them] ? '✓' : '…'}</span></div>
      <button class="btn primary" data-act="vote" data-on="${view.votes[me] ? '0' : '1'}">${view.votes[me] ? 'רגע, עוד לא' : 'מוכנים למערכה הבאה'}</button>
    </div>`;
  } else if (view.accusation) {
    const p = view.proposal;
    if (p) {
      const mine = p.by === me;
      body += `<div class="card accuse">
        <h3>⚖️ האשמה ממתינה לאישור</h3>
        <div class="recap">${accusationRows(view, p)}</div>
        ${
          mine
            ? `<p class="hint-text">ממתינים לאישור מ${esc(ROLE_NAME[them])}.</p><button class="btn ghost" data-act="reject">לבטל את ההאשמה</button>`
            : ui.propMin !== propSig(p)
              ? ''
              : `<p class="caution">אישור סוגר את התיק. אין דרך חזרה.</p>
               <button class="btn danger hold" data-hold="approve" data-act="approve-hold"><i class="hold-fill"></i><span>החזיקו לחוץ כדי לאשר ולסגור את התיק</span></button>
               <button class="btn ghost" data-act="reject">עוד לא</button>`
        }
      </div>`;
    } else {
      const a = ui.acc;
      pruneAcc(view, a);
      const lists = {
        culprit: view.suspects.map((s) => ({ id: s.id, text: `${s.emoji} ${s.name}` })),
        motive: view.accusation.motives,
        method: view.accusation.methods,
      };
      const section = ([k, q]) =>
        `<div class="acc-sec" data-sec="${k}"><div class="ev-label">${q}</div><div class="options">${lists[k]
          .map((o) => `<button class="option ${a[k] === o.id ? 'sel' : ''}" data-act="acc" data-key="${k}" data-val="${esc(o.id)}" dir="auto">${esc(o.text)}</button>`)
          .join('')}</div>
          <div class="ev-label sub">ההוכחה שלכם (ראיה אחת או שתיים מהלוח):</div>
          ${
            view.pinned.length
              ? `<div class="chips">${view.pinned
                  .map((p) => `<button class="chip pick proof ${a.proof[k].includes(p.id) ? 'sel' : ''}" style="--c:#8a6400" data-act="proof" data-key="${k}" data-ev="${esc(p.id)}" dir="auto">${a.proof[k].includes(p.id) ? '✓' : '📌'} ${esc(p.title)}</button>`)
                  .join('')}</div>`
              : '<p class="hint-text">אין כלום על הלוח. מסמנים ראיות ב-📌 ואז מצמידים אותן כאן.</p>'
          }</div>`;
      const done = KEYS.every(([k]) => a[k] && a.proof[k].length >= 1);
      const missing = KEYS.filter(([k]) => !a[k] || !a.proof[k].length).map(([, , l]) => l);
      body += `<div class="card accuse">
        <h3>⚖️ האשמה סופית</h3>
        <p class="hint-text">בכל סעיף בוחרים תשובה ומצמידים לה הוכחה מהלוח. גם ההוכחות נבדקות.</p>
        ${KEYS.map(section).join('')}
        <div class="recap" data-recap><div class="ev-label">סיכום לפני הגשה</div>${accusationRows(view, a)}</div>
        ${done ? '' : `<p class="hint-text">חסר: ${missing.join(', ')}</p>`}
        <button class="btn danger" data-act="propose" ${done ? '' : 'disabled'}>להגיש לאישור הטלפון השני</button>
      </div>`;
    }
  }
  body += `<button class="btn ghost" data-act="pause-ask">⏸ להשהות את המשחק</button>${sizeRow()}`;
  return body;
}

function hintsTab(view, ui) {
  const susName = (id) => view.suspects.find((s) => s.id === id);
  const list = view.hints
    .map((h, i) => {
      const s = h.suspect && susName(h.suspect);
      return `<div class="card hint ${h.done ? 'done' : ''}"><h3>רמז ${i + 1}${s ? ` · ${esc(s.emoji)} ${esc(s.short)}` : ''}${h.done ? ' · נפתר ✓' : ''}</h3>${h.levels
        .map((t, j) => `<p dir="auto"><span class="lvl">${j === 0 ? 'עדין' : j === 1 ? 'ברור' : 'מפורש'}</span> ${esc(t)}</p>`)
        .join('')}</div>`;
    })
    .join('');
  const chip = (id, label, c) =>
    `<button class="chip pick ${ui.hintSus === id ? 'sel' : ''}" style="--c:${esc(c)}" data-act="hint-sus" data-suspect="${esc(id)}">${esc(label)}</button>`;
  const ask = ui.hintConfirm
    ? `<div class="card" data-hint-form><h3>על מה הרמז?</h3>
        <div class="chips">${chip('', '🧭 מה שהכי דחוף', '#2563eb')}${view.suspects.map((s) => chip(s.id, `${s.emoji} ${s.short}`, s.color)).join('')}</div>
        <p class="hint-text">הרמז יופיע בשני הטלפונים, ומספר הרמזים נספר בסיכום. הרמז הראשון עדין. בקשה נוספת באותו נושא תיתן רמז ברור יותר.</p>
        <div class="row"><button class="btn primary" data-act="hint">כן, רמז</button><button class="btn ghost" data-act="hint-cancel">לא עכשיו</button></div></div>`
    : `<button class="btn primary" data-act="hint-ask">💡 לבקש רמז</button>`;
  return `${list || '<div class="empty">עוד לא ביקשתם רמזים. כל הכבוד.<br>אפשר לבקש רמז כללי או רמז על חשוד מסוים.</div>'}${ask}`;
}

function notifsTab(view, notifier) {
  const list = [...(view.notifs || [])].reverse();
  if (!list.length) return '<div class="empty">אין עדיין התראות.</div>';
  return list
    .map(
      (n) =>
        `<button class="notif-row" data-act="notif" data-id="${n.id}"><span class="banner-icon">${esc(n.icon || '🔔')}</span><span class="banner-text"><b dir="auto">${esc(n.title)}</b><span dir="auto">${esc(n.body)}</span></span><span class="go">‹</span></button>`,
    )
    .join('');
}

/** env: { notifier } */
export function panelHTML(view, ui, env = {}) {
  const un = env.notifier?.unacked() || 0;
  const tabs = [
    ['board', `📌 הלוח${view.pinned.length ? ` (${view.pinned.length})` : ''}`],
    ['act', view.isLastAct ? '⚖️ האשמה' : '🍽️ מערכה'],
    ['hints', '💡 רמזים'],
    ['notifs', `🔔${un && ui.tab !== 'notifs' ? ` (${un})` : ''}`],
  ];
  const tab = tabs.some(([id]) => id === ui.tab) ? ui.tab : 'board';
  const body = tab === 'board' ? boardTab(view, ui) : tab === 'act' ? actTab(view, ui) : tab === 'hints' ? hintsTab(view, ui) : notifsTab(view, env.notifier);
  return `<div class="seg" role="tablist">${tabs
    .map(([id, label]) => `<button role="tab" aria-selected="${tab === id}" ${id === 'notifs' ? 'aria-label="התראות"' : ''} class="${tab === id ? 'sel' : ''}" data-act="ptab" data-tab="${id}">${label}</button>`)
    .join('')}</div><div class="panel-body" data-ptab="${tab}">${body}</div>`;
}

/** סימן על אייקון המטה: האשמה ממתינה או התראות שלא נפתחו */
export function panelBadge(view, notifier) {
  if (view.proposal && view.proposal.by !== view.role) return '!';
  return notifier?.unacked() || 0;
}

/**
 * מטפל בלחיצות של המטה ושל שכבות-העל. מחזיר true אם טופל.
 * env: { ctx, ui (מצב המטה), rerender, view(), notifier }
 */
export function panelAction(act, d, env) {
  const { ctx, ui, rerender, notifier } = env;
  const view = env.view();
  switch (act) {
    case 'ptab':
      ui.tab = d.tab;
      ui.hintConfirm = false;
      if (d.tab === 'notifs') notifier?.ackAll();
      return rerender(), true;
    case 'ev-toggle':
      ui.openEv = ui.openEv === d.id ? null : d.id;
      return rerender(), true;
    case 'board-filter':
      ui.filter = d.f || '';
      return rerender(), true;
    case 'link':
      return ctx.act({ a: 'link', ev: d.ev, suspect: d.suspect || null }), true;
    case 'focus':
      if (ctx.act({ a: 'focus', ev: d.ev })) toast('מוצג בטלוויזיה 📺');
      return true;
    case 'unpin':
      return ctx.act({ a: 'unpin', ev: d.ev }), true;
    case 'pin':
      return ctx.act({ a: 'pin', ev: d.ev }), true;
    case 'vote':
      return ctx.act({ a: 'vote', on: d.on === '1' }), true;
    case 'pause-ask':
      ui.pauseAsk = true;
      return rerender(), true;
    case 'pause-cancel':
      ui.pauseAsk = false;
      return rerender(), true;
    case 'pause':
      ui.pauseAsk = false;
      ctx.act({ a: 'pause', on: d.on === '1' });
      return rerender(), true;
    case 'intro-ok':
      store.set('localStorage', actKey(view), view.act);
      return rerender(), true;
    case 'fontsize':
      textSize.set(d.n);
      return rerender(), true;
    case 'acc':
      ui.acc[d.key] = d.val;
      return rerender(), true;
    case 'proof': {
      const list = ui.acc.proof[d.key];
      const i = list.indexOf(d.ev);
      if (i >= 0) list.splice(i, 1);
      else if (list.length >= 2) return toast('אפשר להצמיד עד שתי ראיות לכל סעיף'), true;
      else list.push(d.ev);
      return rerender(), true;
    }
    case 'propose': {
      const a = ui.acc;
      return ctx.act({ a: 'propose', culprit: a.culprit, motive: a.motive, method: a.method, proof: a.proof }), true;
    }
    case 'approve-hold':
      // לחיצה קצרה לא מאשרת: צריך להחזיק
      return true;
    case 'approve':
      return ctx.act({ a: 'approve' }), true;
    case 'reject':
      ui.propMin = null;
      return ctx.act({ a: 'reject' }), true;
    case 'prop-min':
      ui.propMin = propSig(view.proposal);
      ui.tab = 'act';
      env.openPanel?.('act');
      return rerender(), true;
    case 'hint-ask':
      ui.hintConfirm = true;
      return rerender(), true;
    case 'hint-sus':
      ui.hintSus = d.suspect || '';
      return rerender(), true;
    case 'hint-cancel':
      ui.hintConfirm = false;
      return rerender(), true;
    case 'hint':
      ui.hintConfirm = false;
      ctx.act(ui.hintSus ? { a: 'hint', suspect: ui.hintSus } : { a: 'hint' });
      return rerender(), true;
    case 'notif':
      return notifier?.open(d.id), true;
  }
  return false;
}

/** כפתור סימון גדול (למסמך, תמונה, פתק). pin = { id, pinned } */
export function pinButton(pin) {
  if (!pin) return '';
  return pin.pinned
    ? `<button class="pin done" data-act="unpin" data-ev="${esc(pin.id)}" aria-pressed="true">📌 על הלוח · להסיר</button>`
    : `<button class="pin" data-act="pin" data-ev="${esc(pin.id)}" aria-pressed="false">📌 לסמן ללוח</button>`;
}

/** סיכה קטנה ולא בולטת, לכל הודעה / משפט. שטח הלחיצה 44px */
export function miniPin(pin) {
  if (!pin) return '';
  return `<button class="mpin ${pin.pinned ? 'on' : ''}" data-act="${pin.pinned ? 'unpin' : 'pin'}" data-ev="${esc(pin.id)}" aria-pressed="${!!pin.pinned}" aria-label="${pin.pinned ? 'הסרה מהלוח' : 'סימון ללוח'}"><i>📌</i></button>`;
}

/** מסך נעילה לפריט שהגיע בלי התוכן שלו. lock = { prompt, until } */
export function lockHTML(id, lock, now) {
  const wait = lock.until > now;
  return `<div class="lockbox" data-lock="${esc(id)}">
    <div class="lock-icon">🔒</div>
    <p class="lock-prompt" dir="auto">${para(lock.prompt)}</p>
    <input class="lock-input" data-keep="lock:${esc(id)}" data-lock-input type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" dir="auto" maxlength="40" placeholder="הקוד" aria-label="קוד פתיחה" ${wait ? 'disabled' : ''}>
    <div data-dyn="lock">${
      wait
        ? `<p class="caution" data-lock-wait>יותר מדי ניסיונות. אפשר לנסות שוב בעוד <b data-until="${lock.until}"></b></p>`
        : '<p class="hint-text">הקוד יכול להיות מספר או מילה. שלושה ניסיונות שגויים חוסמים לדקה.</p>'
    }</div>
    <button class="btn primary" data-act="unlock" data-id="${esc(id)}" ${wait ? 'disabled' : ''}>לפתוח</button>
  </div>`;
}

/** שולח ניסיון פתיחה מתוך מסך הנעילה */
export function unlockAction(root, d, ctx) {
  const input = root.querySelector(`[data-lock="${CSS.escape(d.id)}"] [data-lock-input]`);
  const code = (input?.value || '').trim();
  if (!code) return input?.focus(), toast('הקלידו קוד');
  if (ctx.act({ a: 'unlock', id: d.id, code }) && input) input.select?.();
}
