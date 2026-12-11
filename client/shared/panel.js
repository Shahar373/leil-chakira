// "מטה החקירה": החלק המשותף לשני הטלפונים. לוח, מערכות, רמזים, התראות, האשמה, השהיה, נעילות, סיום.
import { esc, para, plural, fmtClock, toast, store, textSize, wakeSupported, sfx, dedupeNotifs } from './util.js';
import { IC } from './icons.js';

const ROLE_NAME = { victim: 'הטלפון של הקורבן', police: 'תיק המשטרה' };
const otherRole = (r) => (r === 'victim' ? 'police' : 'victim');
/** אזהרה רכה: פריטים חדשים שהגיעו במשחק ועוד לא נפתחו, בכל אחד מהטלפונים */
function unreadWarn(u) {
  const WHERE = { victim: 'בטלפון של הקורבן', police: 'בתיק המשטרה' };
  const parts = ['victim', 'police'].filter((r) => u?.[r] > 0).map((r) => `${u[r] === 1 ? 'פריט חדש אחד' : `${u[r]} פריטים חדשים`} ${WHERE[r]}`);
  if (!parts.length) return '';
  return `<p class="caution compact" data-warn="unread">📬 עוד לא נפתחו: ${esc(parts.join(', ועוד '))}. כדאי לעבור עליהם קודם.</p>`;
}
/** הטלוויזיה דיווחה שאין לה קול, או שאין במחשב שלה קול עברי */
export function tvWarn(view) {
  if (!view.present?.tv || !view.tv) return '';
  if (view.tv.sound === false) return '<p class="caution" data-warn="tv-sound">📺 לטלוויזיה אין קול כרגע. לוחצים פעם אחת על המחשב שמחובר אליה, או על מקש כלשהו.</p>';
  if (view.tv.voice === false) return '<p class="caution" data-warn="tv-voice">📺 במחשב של הטלוויזיה אין קול עברי, אז הפתיחים והסיום יוצגו על המסך בלי הקראה.</p>';
  return '';
}
const KEYS = [
  ['culprit', 'מי?', 'מי'],
  ['motive', 'מה המניע?', 'מניע'],
  ['method', 'איך?', 'איך'],
];
// שלבי ההאשמה: שלושת הסעיפים ואז סיכום
const ACC_STEPS = KEYS.length + 1;
// שלבי החשיפה במסך הסיום: פתיח, שלושת הסעיפים, התוצאה, מה באמת קרה, הסודות
const END_STEPS = 7;
const END_NEXT = ['', 'מי', 'מניע', 'איך', 'התוצאה', 'מה באמת קרה', 'שאר הסודות'];
const PAUSE_ICON = '<i class="ico-pause" aria-hidden="true"></i>';
const SRC_ICON = { victim: '📱', police: '🗂️' };
const GRIP = '<i class="sheet-grip" aria-hidden="true"></i>';
const emptyAcc = () => ({ culprit: '', motive: '', method: '', proof: { culprit: [], motive: [], method: [] } });

export function newPanelState() {
  return { tab: 'board', unpinAsk: null, openEv: null, filter: '', acc: emptyAcc(), accStep: 0, proofSheet: null, endStep: 0, hintConfirm: false, hintSus: '', pauseAsk: false, propMin: null, voteAsk: false };
}

/** מצב שנשמר ב-sessionStorage יכול להיות חלקי או ישן */
export function fixPanelState(p) {
  const d = newPanelState();
  const out = { ...d, ...(p && typeof p === 'object' ? p : {}) };
  out.acc = { ...emptyAcc(), ...(out.acc || {}) };
  out.acc.proof = { ...emptyAcc().proof, ...(out.acc.proof || {}) };
  for (const [k] of KEYS) if (!Array.isArray(out.acc.proof[k])) out.acc.proof[k] = [];
  out.accStep = Math.min(ACC_STEPS - 1, Math.max(0, Number(out.accStep) || 0));
  out.endStep = Math.min(END_STEPS - 1, Math.max(0, Number(out.endStep) || 0));
  out.proofSheet = null;
  out.pauseAsk = false;
  out.hintConfirm = false;
  out.voteAsk = false;
  out.unpinAsk = null;
  out.since = null;
  return out;
}

/** הדירוג המשולב מהשרת (בשרת ישן: נגזר באותה שיטה) */
const stars = (r) => (Number.isInteger(r.stars) ? r.stars : !r.correct.culprit ? 0 : r.score >= 3 && (r.proofScore ?? 0) >= 3 ? 3 : r.score >= 3 ? 2 : 1);
const propSig = (p) => (p ? JSON.stringify(p) : null);
const actKey = (view) => `lc:act:${view.role}:${view.gameId}`;
const ackedAct = (view) => Number(store.get('localStorage', actKey(view), 0)) || 0;
/** כרטיס הפתיחה של המערכה הנוכחית עוד לא נסגר בטלפון הזה */
export const introPending = (view) => !!view && view.phase === 'play' && view.act > ackedAct(view);

/** כפתור ההשהיה שבכותרת של שני הטלפונים */
export const pauseButton = () => `<button class="hdr-btn" data-act="pause-ask" aria-label="השהיית המשחק">${IC.pause}</button>`;

/** "אחורה" של אנדרואיד: סוגר קודם מגירה או חלון אישור של המטה. מחזיר true אם נסגר משהו */
export function panelBack(ui) {
  if (ui.proofSheet) return (ui.proofSheet = null), true;
  if (ui.pauseAsk) return (ui.pauseAsk = false), true;
  return false;
}

/** שורות המשנה של ראיה ברשימה: מקור, ותקציר אם הוא מוסיף על הכותרת */
export function evMeta(p) {
  const head = String(p.title || '').replace(/…$/, '');
  const more = p.short && !p.short.startsWith(head);
  return `${p.sub ? `<small class="ev-sub" dir="auto">${esc(p.sub)}</small>` : ''}${more ? `<small dir="auto">${esc(p.short)}</small>` : ''}`;
}

/** מסך לובי, לפני תחילת המשחק: שער התיק */
export function lobbyHTML(view) {
  const me = view.role;
  const them = otherRole(me);
  const row = (on, wait, label, state) => `<li class="ready ${on ? 'on' : wait ? 'wait' : ''}"><i aria-hidden="true">${on ? IC.check : ''}</i><span>${label}</span><small>${on ? '' : state}</small></li>`;
  return `<div class="lobby" data-scroll>
    <div class="lobby-top"><span class="brand">ליל חקירה</span><span class="lobby-badge">${SRC_ICON[me]} ${esc(ROLE_NAME[me])}</span></div>
    <div class="lobby-case">
      <span class="case-tag">תיק חדש</span>
      <h1 dir="auto">${esc(view.title)}</h1>
      <p class="lobby-sub" dir="auto">${esc(view.subtitle)}</p>
      <p class="lobby-intro" dir="auto">${para(view.intro)}</p>
    </div>
    <ul class="ready-list">
      ${row(view.votes[me], true, 'אני', view.votes[me] ? '✓' : '…')}
      ${row(view.votes[them], view.present[them], esc(ROLE_NAME[them]), view.votes[them] ? '✓' : view.present[them] ? '…' : '(לא מחובר)')}
      ${row(view.present.tv, false, 'טלוויזיה', view.present.tv ? '✓' : '(לא מחוברת)')}
    </ul>
    ${tvWarn(view)}
    ${wakeSupported() ? '' : '<p class="caution" data-warn="wake">⚠️ בחיבור הזה המסך עלול להיכבות באמצע המשחק. כדאי לבטל הערב את הנעילה האוטומטית של המסך בהגדרות הטלפון.</p>'}
    <div class="lobby-cta">
      <button class="btn primary big" data-act="vote" data-on="${view.votes[me] ? '0' : '1'}">${view.votes[me] ? 'רגע, עוד לא' : 'מוכנים להתחיל'}</button>
      <p class="hint-text">המשחק מתחיל כששני הטלפונים מוכנים.</p>
      ${sizeRow()}
    </div>
  </div>`;
}

const sizeRow = () =>
  `<div class="size-row"><span>גודל טקסט</span><div class="size-seg">${['א', 'א+', 'א++']
    .map((l, i) => `<button class="size-btn ${textSize.level === i ? 'sel' : ''}" data-act="fontsize" data-n="${i}" aria-label="גודל טקסט ${i + 1}" aria-pressed="${textSize.level === i}" style="font-size:${14 + i * 3}px">${l}</button>`)
    .join('')}</div></div>`;

/** שורות ההאשמה (מי / מניע / איך) עם הראיות שהוצמדו */
function accusationRows(view, p) {
  const text = accText(view, p);
  const title = (id) => view.pinned.find((x) => x.id === id)?.title || 'ראיה שהוסרה מהלוח';
  return KEYS.map(
    ([k, , label]) =>
      `<div class="verdict" data-recap="${k}"><div><b>${label}:</b> <span dir="auto">${esc(text[k] || '—')}</span></div>
      <div class="proof-list">${(p.proof?.[k] || []).map((id) => `<span class="proof-chip" dir="auto">📌 ${esc(title(id))}</span>`).join('') || '<span class="proof-chip none">בלי הוכחה</span>'}</div></div>`,
  ).join('');
}

/** סרט קטן בראש המסך: הטלפון השני מנסח עכשיו האשמה */
function draftNote(view) {
  const d = view.drafting;
  if (!d || d === view.role || view.proposal || view.phase !== 'play' || view.paused) return '';
  return `<div class="draft-note" role="status" data-draft="${esc(d)}">⚖️ ${esc(ROLE_NAME[d])} מנסח האשמה · 🗣️ שבו יחד</div>`;
}

/** שכבות-על: השהיה, הפסקה בין מערכות, אישור השהיה, האשמה נכנסת, פתיחת מערכה */
export function overlayHTML(view, ui) {
  return draftNote(view) + overlayMain(view, ui);
}
function overlayMain(view, ui) {
  const me = view.role;
  if (view.phase === 'interlude') {
    const cur = view.acts[view.act - 1] || { title: '' };
    const next = view.acts[view.act] || null;
    return `<div class="overlay" data-overlay="interlude"><div class="overlay-card wide">
      <div class="act-card"><span class="overlay-icon">🍽️</span><h2 dir="auto">סוף ${esc(cur.title)}</h2><b dir="auto">מגישים את המנה הבאה${next?.subtitle ? `: ${esc(next.subtitle)}` : ''}</b></div>
      <p>השעון והאירועים עצורים. בטלוויזיה מוצג סיכום של מה שגיליתם עד עכשיו. כשכולם יושבים עם הצלחות, ממשיכים מאחד הטלפונים.</p>
      ${talkCue('ספרו זה לזה מה מצאתם עד עכשיו. כל טלפון ראה דברים אחרים.')}
      <p class="swap">🔄 רוצים להתחלף? זה הזמן להחליף טלפונים ביניכם. הכול נשאר במקומו, ובמערכה הבאה כל טלפון יראה מה חדש בו.</p>
      ${tvWarn(view)}
      <div class="overlay-actions">
        <button class="btn primary big" data-act="resume">התיישבנו, ממשיכים</button>
        <button class="btn ghost" data-act="vote" data-on="0">רגע, חוזרים ל${esc(cur.title)}</button>
      </div>
    </div></div>`;
  }
  if (view.paused)
    return `<div class="overlay" data-overlay="paused"><div class="overlay-card"><div class="overlay-icon">${PAUSE_ICON}</div><h2>המשחק בהשהיה</h2><p>השעון והאירועים עצורים. בתיאבון.</p><button class="btn primary big" data-act="pause" data-on="0">להמשיך</button></div></div>`;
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
  if (introPending(view)) {
    const a = view.acts[view.act - 1];
    return `<div class="overlay" data-overlay="intro"><div class="overlay-card wide">
      <div class="act-card"><span class="overlay-icon">🍽️</span><h2 dir="auto">${esc(a.title)}</h2><b dir="auto">${esc(a.subtitle)}</b></div>
      <p dir="auto">${para(view.actIntro)}</p>
      ${view.act > 1 ? talkCue('לפני שמתפצלים: מה כל אחד מתכוון לבדוק עכשיו?') : ''}
      <button class="btn primary big" data-act="intro-ok">יאללה</button>
    </div></div>`;
  }
  if (ui.since?.length && view.phase === 'play') return sinceCard(ui.since);
  if (ui.pauseAsk)
    return `<div class="overlay" data-overlay="pause-ask"><div class="overlay-card"><div class="overlay-icon">${PAUSE_ICON}</div><h2>להשהות את המשחק?</h2><p>השעון והאירועים ייעצרו בשני הטלפונים ובטלוויזיה.</p>
      <div class="row"><button class="btn primary" data-act="pause" data-on="1">להשהות</button><button class="btn" data-act="pause-cancel">ביטול</button></div></div></div>`;
  if (ui.proofSheet && view.phase === 'play' && view.accusation && !p) return proofSheet(view, ui);
  return '';
}

/** "חדש מאז שהחזקתם את הטלפון הזה": אחרי מעבר מערכה (ואולי החלפת טלפונים), מה נוסף מאז שהמכשיר הזה ראה את התיק */
function sinceCard(rows) {
  const MAX = 7;
  const shown = rows.slice(0, MAX);
  const more = rows.length - shown.length;
  return `<div class="overlay" data-overlay="since"><div class="overlay-card wide since-card">
    <h2>🆕 חדש מאז שהחזקתם את הטלפון הזה</h2>
    <div class="since-list">${shown
      .map(
        (r, i) =>
          `<button class="since-row" data-act="since-open" data-i="${i}"><span class="since-icon" aria-hidden="true">${esc(r.icon)}</span><span class="since-main"><b dir="auto">${esc(r.label)}</b>${r.n > 1 && r.unit ? `<small>${esc(plural(r.n, r.unit[0], r.unit[1]))}</small>` : ''}</span><i class="go" aria-hidden="true">${IC.chevron}</i></button>`,
      )
      .join('')}${more > 0 ? `<p class="hint-text">ועוד ${more}</p>` : ''}</div>
    <div class="overlay-actions"><button class="btn primary big" data-act="since-close">הבנתי, ממשיכים</button></div>
  </div></div>`;
}

/** מגירת ההוכחות של סעיף בהאשמה: כל הלוח, ראיות שקושרו לחשוד שנבחר קודם */
function proofSheet(view, ui) {
  const k = ui.proofSheet;
  const a = ui.acc;
  const key = KEYS.find(([id]) => id === k);
  if (!key) return '';
  const picked = a.proof[k] || [];
  const sus = view.suspects.find((s) => s.id === a.culprit);
  const list = [...view.pinned].sort((x, y) => (sus ? (y.link === sus.id) - (x.link === sus.id) : 0));
  const linked = sus ? list.filter((x) => x.link === sus.id).length : 0;
  const answer = accText(view, a)[k];
  const row = (x) => {
    const on = picked.includes(x.id);
    return `<button class="option ev ${on ? 'sel' : ''}" data-act="proof" data-key="${k}" data-ev="${esc(x.id)}" aria-pressed="${on}"><b dir="auto">${on ? '✓' : SRC_ICON[x.owner]} ${esc(x.title)}</b>${evMeta(x)}</button>`;
  };
  return `<div class="sheet-back" data-act="proof-close"></div><div class="sheet" role="dialog" aria-label="הוכחה לסעיף" data-sheet="proof">
    ${GRIP}<div class="sheet-head"><b>הוכחה לסעיף ״${key[2]}״</b><button class="sheet-x" data-act="sheet-x" aria-label="סגירה">${IC.close}</button></div>
    ${answer ? `<div class="sheet-claim" dir="auto">${key[2]}: ${esc(answer)}</div>` : ''}
    <div class="sheet-body" data-keepscroll="sheet">${
      list.length
        ? (linked ? `<div class="ev-label">מקושר ל${esc(sus.short)}</div>` : '') + list.map((x, i) => (linked && i === linked ? '<div class="ev-label">שאר הלוח</div>' : '') + row(x)).join('')
        : '<p class="hint-text">הלוח ריק. מסמנים ראיות ב-📌 (בכל אחד מהטלפונים), ואז מצמידים אותן כאן.</p>'
    }</div>
    <div class="sheet-foot"><p class="hint-text" data-proof-count="${picked.length}">הוצמדו ${picked.length} מתוך 2. ראיה אחת מספיקה, ושתיים מחזקות.</p><button class="btn primary" data-act="proof-close">סיום ✓</button></div>
  </div>`;
}

const accText = (view, p) => ({
  culprit: view.suspects.find((s) => s.id === p.culprit)?.name || '',
  motive: view.accusation?.motives.find((m) => m.id === p.motive)?.text || '',
  method: view.accusation?.methods.find((m) => m.id === p.method)?.text || '',
});

/** מסך סיום: קודם מפנים את המבט לטלוויזיה, ואז חושפים כרטיס אחרי כרטיס בהקשה */
/** השלט של הטלוויזיה בסיום: כל טלפון מדפדף שם עמוד אחד קדימה או אחורה */
function tvRemote(view, big) {
  const n = view.endPages || 0;
  const p = view.endPage || 0;
  const end = n && p >= n - 1;
  return `<div class="tv-remote ${big ? 'big' : ''}" data-tv-remote data-page="${p}">
    <span class="tv-remote-at">📺 בטלוויזיה${n ? `: ${p + 1}/${n}` : ''}</span>
    <button class="btn ghost small" data-act="endpage" data-dir="-1" ${p > 0 ? '' : 'disabled'} aria-label="העמוד הקודם בטלוויזיה">הקודם</button>
    <button class="btn primary ${big ? 'big' : 'small'}" data-act="endpage" data-dir="1" ${end ? 'disabled' : ''}>${end ? 'הגעתם לסוף ✓' : 'הבא בטלוויזיה'}</button>
  </div>`;
}

export function endingHTML(view, ui = {}) {
  const r = view.result;
  const step = Math.min(END_STEPS - 1, Math.max(0, Number(ui.endStep) || 0));
  if (step === 0)
    return `<div class="ending end-intro" data-scroll data-end-step="0">
      <div class="end-icon">📺</div>
      <h1>התיק נסגר</h1>
      <p class="ending-text">הסיום מוצג עכשיו בטלוויזיה, עמוד אחרי עמוד. מדפדפים מכאן, מכל אחד מהטלפונים.</p>
      ${tvRemote(view, true)}
      <button class="btn big" data-act="end-next">לחשוף גם כאן: ${END_NEXT[1]}</button>
      <button class="linkbtn on-dark" data-act="end-all">לחשוף הכול בבת אחת</button>
    </div>`;
  const mark = (ok) => `<span class="mark ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'}</span>`;
  const pop = (i) => (i === step ? 'pop' : '');
  const cards = [];
  KEYS.forEach(([k, , label], i) => {
    if (step < i + 1) return;
    const ok = r.correct[k];
    const proofOk = r.proofOk?.[k];
    const proof = r.truth.proof?.[k] || [];
    cards.push(`<div class="card reveal-card ${pop(i + 1)} ${ok ? 'ok' : 'no'}" data-result="${k}">
      <div class="reveal-label">${label}</div>
      <div class="reveal-guess">${mark(ok)}<span dir="auto">${esc(r.guess[k])}</span></div>
      ${ok ? '' : `<div class="reveal-truth" data-truth="${k}"><b>מה שקרה באמת:</b> <span dir="auto">${esc(r.truth[k])}</span></div>`}
      <small class="proofmark ${proofOk ? 'ok' : 'no'}" data-proof="${proofOk ? 'ok' : 'no'}">${proofOk ? '✓ ההוכחה שהצמדתם מבססת את זה' : ok ? '✗ נכון, אבל ההוכחה שהצמדתם לא מבססת את זה' : '✗ לא מבוסס'}</small>
      ${proof.length ? `<div class="ev-label sub">הראיות המכריעות</div><div class="proof-list">${proof.map((t) => `<span class="proof-chip" dir="auto">📌 ${esc(t)}</span>`).join('')}</div>` : ''}
    </div>`);
  });
  if (step >= 4)
    cards.push(`<div class="reveal-verdict ${pop(4)}" data-end="verdict">
      <div class="ending-score" data-stars="${stars(r)}">${'★'.repeat(stars(r))}${'☆'.repeat(3 - stars(r))}</div>
      <h1 dir="auto">${esc(r.ending.title)}</h1>
      <p class="ending-text" dir="auto">${para(r.ending.text)}</p>
      <p class="hint-text">תשובות נכונות: ${r.score}/3 · מוכחות: ${r.proofScore ?? 0}/3</p>
    </div>`);
  if (step >= 5) cards.push(`<div class="card reveal-card ${pop(5)}" data-end="truth"><h3>מה באמת קרה</h3><p dir="auto">${para(r.reveal)}</p></div>`);
  if (step >= 6)
    cards.push(`<div class="card reveal-card ${pop(6)}" data-end="secrets">
      <h3>וכל שאר הסודות</h3>
      ${r.secrets.map((s) => `<p dir="auto"><b>${esc(s.emoji || '')} ${esc(s.name)}:</b> ${esc(s.text)}</p>`).join('')}
    </div>
    <div class="card stats">
      <span>⏱ ${fmtClock(r.stats.clock)}</span><span>💡 ${plural(r.stats.hints, 'רמז אחד', 'רמזים')}</span><span>❓ ${plural(r.stats.questions, 'שאלה אחת', 'שאלות')}</span><span>📌 על הלוח: ${r.stats.pinned}</span>
    </div>
    <p class="end-thanks">תודה ששיחקתם. משחק חדש מתחילים ממסך הניהול.</p>`);
  const next =
    step < END_STEPS - 1
      ? `<div class="end-next"><button class="btn primary big" data-act="end-next">לחשוף: ${END_NEXT[step + 1]}</button><button class="linkbtn on-dark" data-act="end-all">לחשוף הכול בבת אחת</button></div>`
      : '';
  // השלט יושב בתחתית המסך, מחוץ לאזור הגלילה: בהישג האגודל ולא מכסה כרטיסים וכפתורים
  return `<div class="ending-wrap"><div class="ending" data-scroll data-end-step="${step}"><div class="end-kicker">התיק נסגר</div>${cards.join('')}${next}</div>${tvRemote(view, false)}</div>`;
}

function boardTab(view, ui) {
  const me = view.role;
  const mine = view.pinned.filter((p) => p.owner === me).length;
  const pips = view.boardSlots <= 16 ? `<span class="pips" aria-hidden="true">${Array.from({ length: view.boardSlots }, (_, i) => `<i class="${i < mine ? 'on' : ''}"></i>`).join('')}</span>` : '';
  const slots = `<div class="slots ${mine >= view.boardSlots ? 'full' : ''}" data-slots="${mine}/${view.boardSlots}"><span>המקומות שלי על הלוח: <b>${mine}/${view.boardSlots}</b>${mine >= view.boardSlots ? ' · מלא. הסירו משהו כדי לסמן עוד' : ''}</span>${pips}</div>`;
  if (!view.pinned.length)
    return `${slots}<div class="empty"><span class="empty-icon">📌</span>הלוח ריק.<br>אפשר לסמן ב-📌 כל הודעה, פתק, תמונה, מסמך או משפט מחקירה. מה שמסמנים מופיע כאן, בטלוויזיה ובטלפון השני. המקום מוגבל, אז בוחרים מה חשוב.</div>`;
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
    (list.length ? '' : '<div class="empty">אין ראיות בסינון הזה.</div>') +
    list
      .map((p) => {
        const sus = view.suspects.find((s) => s.id === p.link);
        const open = ui.openEv === p.id;
        return `<div class="ev-card ${open ? 'open' : ''}" style="${sus ? `--link:${esc(sus.color)}` : ''}">
        <button class="ev-head" data-act="ev-toggle" data-id="${esc(p.id)}" aria-expanded="${open}">
          <span class="ev-src">${SRC_ICON[p.owner]}</span>
          <span class="ev-title"><span dir="auto">${esc(p.title)}</span>${p.sub ? `<small class="ev-sub" dir="auto">${esc(p.sub)}</small>` : ''}</span>
          ${sus ? `<span class="chip" style="background:${esc(sus.color)}">${esc(sus.emoji)} ${esc(sus.short)}</span>` : ''}<i class="ev-caret" aria-hidden="true">${IC.chevron}</i>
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
          <div class="row"><button class="btn" data-act="focus" data-ev="${esc(p.id)}">📺 להציג בטלוויזיה</button>${p.owner === me ? `<button class="btn" data-act="src" data-ev="${esc(p.id)}">↩ למקור</button>` : ''}</div>
          ${
            ui.unpinAsk === p.id
              ? `<div class="unpin-ask" data-unpin-ask><p class="caution">הראיה הזו סומנה בטלפון השני, ורק שם אפשר לסמן אותה שוב.</p><div class="row"><button class="btn danger" data-act="unpin" data-ev="${esc(p.id)}">להסיר בכל זאת</button><button class="btn ghost" data-act="unpin-cancel">ביטול</button></div></div>`
              : `<button class="btn ghost" data-act="unpin" data-ev="${esc(p.id)}">להסיר מהלוח${p.owner === me ? '' : ' (של הטלפון השני)'}</button>`
          }</div>`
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
    .map((a, i) => `<div class="step ${i + 1 === view.act ? 'cur' : i + 1 < view.act ? 'done' : ''}"><b dir="auto">${esc(a.title)}</b><span dir="auto">${esc(a.subtitle)}</span></div>`)
    .join('');
  let body = `<div class="steps">${steps}</div><div class="card brief"><p dir="auto">${para(view.actIntro)}</p>
    <div class="row tv-row"><button class="btn small" data-act="tvcmd" data-k="intro">🔊 להקריא שוב את הפתיח</button><button class="btn small" data-act="tvcmd" data-k="recap">📺 להציג סיכום בטלוויזיה</button></div></div>${tvWarn(view)}`;
  if (!view.isLastAct) {
    // האזהרות (קצוות פתוחים, פריטים שלא נפתחו) מופיעות רק אחרי הלחיצה על ״מוכנים״, כחלק מהאישור
    const warn = (view.actReady ? '' : '<p class="caution compact" data-warn="act">🧵 נשארו קצוות פתוחים במערכה הזו. אפשר לעבור, אבל אולי שווה עוד סיבוב.</p>') + unreadWarn(view.unreadNew);
    const asking = ui.voteAsk && !view.votes[me] && warn;
    body += `<div class="card" data-vote-card>
      <h3>מעבר למערכה הבאה</h3>
      ${asking ? '' : '<p class="hint-text">עוברים רק כששני הטלפונים מאשרים. אחר כך יש הפסקה להגשת המנה הבאה, והשעון עוצר.</p>'}
      ${asking ? `<div class="warns">${warn}</div>` : ''}
      <div class="ready-row ${asking ? 'compact' : ''}"><span class="ready ${view.votes[me] ? 'on' : ''}">אני ${view.votes[me] ? '✓' : '…'}</span><span class="ready ${view.votes[them] ? 'on' : ''}">${esc(ROLE_NAME[them])} ${view.votes[them] ? '✓' : '…'}</span></div>
      ${
        asking
          ? '<button class="btn primary big" data-act="vote" data-on="1">לעבור בכל זאת</button><button class="btn ghost" data-act="vote-cancel">עוד סיבוב</button>'
          : `<button class="btn primary big" data-act="${view.votes[me] ? 'vote' : 'vote-ask'}" data-on="${view.votes[me] ? '0' : '1'}">${view.votes[me] ? 'רגע, עוד לא' : 'מוכנים למערכה הבאה'}</button>`
      }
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
      if (view.rejected && view.rejected.by !== me)
        body += `<div class="card rejected" data-rejected><h3>⚖️ הטלפון השני רוצה לחקור עוד. דברו</h3><p class="hint-text">ההאשמה שלכם נשמרה כאן. אפשר לבדוק עוד, לתקן ולהגיש שוב.</p><button class="btn" data-act="acc-step" data-step="${ACC_STEPS - 1}">לחזור להאשמה</button></div>`;
      const lists = {
        culprit: view.suspects.map((s) => ({ id: s.id, text: `${s.emoji} ${s.name}` })),
        motive: view.accusation.motives,
        method: view.accusation.methods,
      };
      const ok = (k) => !!a[k] && a.proof[k].length >= 1;
      const step = Math.min(ACC_STEPS - 1, Math.max(0, Number(ui.accStep) || 0));
      const names = [...KEYS.map(([, , l]) => l), 'סיכום'];
      const stepper = `<div class="acc-steps" role="tablist" aria-label="שלבי ההאשמה">${names
        .map((l, i) => {
          const done = i < KEYS.length ? ok(KEYS[i][0]) : false;
          return `<button role="tab" aria-selected="${i === step}" class="${i === step ? 'sel' : ''} ${done ? 'done' : ''}" data-act="acc-step" data-step="${i}"><i>${done ? '✓' : i + 1}</i>${l}</button>`;
        })
        .join('')}</div>`;
      const title = (id) => view.pinned.find((x) => x.id === id)?.title || '';
      let inner;
      if (step < KEYS.length) {
        const [k, q] = KEYS[step];
        const picked = a.proof[k];
        inner = `<div class="acc-sec" data-sec="${k}"><h4 class="acc-q">${q}</h4><div class="options">${lists[k]
          .map((o) => `<button class="option ${a[k] === o.id ? 'sel' : ''}" data-act="acc" data-key="${k}" data-val="${esc(o.id)}" aria-pressed="${a[k] === o.id}" dir="auto">${esc(o.text)}</button>`)
          .join('')}</div>
          <div class="ev-label sub">ההוכחה שלכם לסעיף הזה (ראיה אחת או שתיים מהלוח)</div>
          ${picked.length ? `<div class="proof-picked">${picked.map((id) => `<span class="proof-chip big" dir="auto"><span>📌 ${esc(title(id))}</span><button data-act="proof" data-key="${k}" data-ev="${esc(id)}" aria-label="להסיר את ההוכחה">✕</button></span>`).join('')}</div>` : ''}
          ${
            view.pinned.length
              ? `<button class="btn proof-add" data-act="proof-open" data-key="${k}">📌 ${picked.length ? 'להחליף או להוסיף הוכחה' : 'להצמיד הוכחה מהלוח'}</button>`
              : '<p class="hint-text">הלוח ריק. מסמנים ראיות ב-📌 ואז מצמידים אותן כאן.</p>'
          }</div>
          <div class="row acc-nav">${step > 0 ? `<button class="btn ghost" data-act="acc-step" data-step="${step - 1}">חזרה</button>` : ''}<button class="btn primary" data-act="acc-step" data-step="${step + 1}">להמשיך: ${names[step + 1]}</button></div>`;
      } else {
        const done = KEYS.every(([k]) => ok(k));
        const missing = KEYS.filter(([k]) => !ok(k)).map(([, , l]) => l);
        inner = `<div class="recap" data-recap><div class="ev-label">סיכום לפני הגשה</div>${accusationRows(view, a)}</div>
          ${done ? '<p class="hint-text">הטלפון השני יראה את ההאשמה ויאשר אותה בלחיצה ארוכה.</p>' : `<p class="caution" data-missing>חסר: ${missing.join(' · ')}. בכל סעיף בוחרים תשובה ומצמידים הוכחה.</p>`}
          <button class="btn danger" data-act="propose" ${done ? '' : 'disabled'}>להגיש לאישור הטלפון השני</button>
          <button class="btn ghost" data-act="acc-step" data-step="${step - 1}">חזרה</button>`;
      }
      body += `<div class="card accuse" data-acc-step="${step}">
        <h3>⚖️ האשמה סופית</h3>
        <p class="hint-text">בכל סעיף בוחרים תשובה ומצמידים לה הוכחה מהלוח. גם ההוכחות נבדקות.</p>
        ${talkCue('מחליטים יחד. הטלפון השני רואה שאתם מנסחים, והוא זה שיאשר.', 'small')}
        ${stepper}${inner}
      </div>`;
    }
  }
  return body;
}

function hintsTab(view, ui) {
  const susName = (id) => view.suspects.find((s) => s.id === id);
  const list = view.hints
    .map((h, i) => {
      const s = h.suspect && susName(h.suspect);
      return `<div class="card hint ${h.done ? 'done' : ''}"><h3>רמז ${i + 1}${s ? ` · ${esc(s.emoji)} ${esc(s.short)}` : ''}${h.done ? ' · נפתר ✓' : ''}</h3>${h.phone ? `<small class="hint-phone" data-phone="${esc(h.phone)}">${SRC_ICON[h.phone]} נוגע ל${esc(ROLE_NAME[h.phone])}</small>` : ''}${h.levels
        .map((t, j) => `<p dir="auto"><span class="lvl">${j === 0 ? 'עדין' : j === 1 ? 'ברור' : 'מפורש'}</span> ${esc(t)}</p>`)
        .join('')}${h.phone && h.phone !== view.role && !h.done ? talkCue('זה בטלפון השני. הקריאו את הרמז למי שמחזיק אותו.', 'small') : ''}</div>`;
    })
    .join('');
  const chip = (id, label, c) =>
    `<button class="chip pick ${ui.hintSus === id ? 'sel' : ''}" style="--c:${esc(c)}" data-act="hint-sus" data-suspect="${esc(id)}">${esc(label)}</button>`;
  const ask = ui.hintConfirm
    ? `<div class="card" data-hint-form><h3>על מה הרמז?</h3>
        <div class="chips">${chip('', '🧭 מה שהכי דחוף', '#2563eb')}${view.suspects.map((s) => chip(s.id, `${s.emoji} ${s.short}`, s.color)).join('')}</div>
        <p class="hint-text">הרמז יופיע בשני הטלפונים, ומספר הרמזים נספר בסיכום. הרמז הראשון עדין. בקשה נוספת באותו נושא תיתן רמז ברור יותר.</p>
        <div class="row"><button class="btn primary" data-act="hint">כן, רמז</button><button class="btn ghost" data-act="hint-cancel">לא עכשיו</button></div></div>`
    : `<button class="btn primary big" data-act="hint-ask">💡 לבקש רמז</button>`;
  return `${list || '<div class="empty" data-hints-empty><span class="empty-icon">💡</span>תקועים? רמז הוא דחיפה קטנה בכיוון, בלי לגלות את התשובה.<br>אפשר לבקש רמז כללי או רמז על חשוד מסוים.</div>'}${ask}`;
}

function notifsTab(view, notifier) {
  const list = dedupeNotifs(view.notifs).reverse();
  if (!list.length) return '<div class="empty"><span class="empty-icon">🔔</span>אין עדיין התראות.</div>';
  return list
    .map(
      (n) =>
        `<button class="notif-row" data-act="notif" data-id="${n.id}"><span class="banner-icon">${esc(n.icon || '🔔')}</span><span class="banner-text"><b dir="auto">${esc(n.title)}</b><span dir="auto">${esc(n.body)}</span></span><span class="go" aria-hidden="true">${IC.chevron}</span></button>`,
    )
    .join('');
}

/** env: { notifier } */
export function panelHTML(view, ui, env = {}) {
  const un = env.notifier?.unacked() || 0;
  const tabs = [
    ['board', '📌', 'הלוח', view.pinned.length],
    ['act', view.isLastAct ? '⚖️' : '🍽️', view.isLastAct ? 'האשמה' : 'מערכה', view.proposal && view.proposal.by !== view.role ? '!' : 0],
    ['hints', '💡', 'רמזים', 0],
    ['notifs', '🔔', 'התראות', ui.tab !== 'notifs' ? un : 0],
  ];
  const tab = tabs.some(([id]) => id === ui.tab) ? ui.tab : 'board';
  const body = tab === 'board' ? boardTab(view, ui) : tab === 'act' ? actTab(view, ui) : tab === 'hints' ? hintsTab(view, ui) : notifsTab(view, env.notifier);
  const act = view.acts[view.act - 1];
  // שורת המצב של המטה: שעון, מערכה, והשהיה במקום אחד
  const strip = `<div class="hq-strip"><div class="hq-stat"><small>⏱ זמן חקירה</small><b data-clock>00:00</b></div>${act ? `<div class="hq-stat grow"><small dir="auto">${esc(act.title)}</small><b dir="auto">${esc(act.subtitle || '')}</b></div>` : ''}<button class="hq-pause" data-act="pause-ask">${PAUSE_ICON}<span>השהיה</span></button></div>`;
  return `${strip}<div class="seg" role="tablist">${tabs
    .map(
      ([id, icon, label, n]) =>
        `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'sel' : ''}" data-act="ptab" data-tab="${id}"><span class="seg-icon">${icon}${n ? `<i class="badge ${id === 'board' ? 'calm' : ''}">${n}</i>` : ''}</span>${label}</button>`,
    )
    .join('')}</div><div class="panel-body" data-ptab="${tab}">${body}</div><div class="hq-foot">${sizeRow()}<button class="linkbtn on-dark" data-act="coach-replay">להפעיל שוב את ההדרכה</button></div>`;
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
    case 'unpin': {
      const p = (view?.pinned || []).find((x) => x.id === d.ev);
      // ראיה של הטלפון השני: רק הוא יכול לסמן אותה שוב, אז קודם מאשרים
      if (p && p.owner !== ctx.role && ui.unpinAsk !== p.id) return (ui.unpinAsk = p.id), rerender(), true;
      ui.unpinAsk = null;
      if (!ctx.act({ a: 'unpin', ev: d.ev })) return true;
      sfx.soft();
      // הסרה בהקשה אחת: אפשר להחזיר מיד (כולל הקישור לחשוד), כל עוד הטוסט על המסך
      if (p && p.owner === ctx.role)
        toast('הוסר מהלוח', '', {
          label: 'לבטל',
          run: () => {
            if (ctx.act({ a: 'pin', ev: p.id }) && p.link) ctx.act({ a: 'link', ev: p.id, suspect: p.link });
          },
        });
      else if (!p) toast('הוסר מהלוח');
      return rerender(), true;
    }
    case 'unpin-cancel':
      ui.unpinAsk = null;
      return rerender(), true;
    case 'pin': {
      // הלוח מלא בטלפון הזה: מציעים בלחיצה אחת להסיר את הראיה הוותיקה ביותר שלי ולסמן את החדשה
      const mine = (view?.pinned || []).filter((p) => p.owner === ctx.role);
      if (view && mine.length >= view.boardSlots && mine[0]) {
        const old = mine[0];
        toast(`כל המקומות שלי על הלוח תפוסים. הוותיקה ביותר: «${old.title.length > 40 ? old.title.slice(0, 39) + '…' : old.title}»`, 'offer', {
          label: 'להסיר אותה ולסמן',
          run: () => {
            ctx.act({ a: 'unpin', ev: old.id });
            ctx.act({ a: 'pin', ev: d.ev });
          },
        });
        return true;
      }
      return ctx.act({ a: 'pin', ev: d.ev }), true;
    }
    case 'vote':
      ui.voteAsk = false;
      return ctx.act({ a: 'vote', on: d.on === '1' }), true;
    case 'vote-ask': {
      // ״מוכנים״: אם נשארו קצוות פתוחים או פריטים שלא נפתחו, קודם מראים אותם, ורק אז מאשרים
      const warn = !view.actReady || (view.unreadNew && (view.unreadNew.victim > 0 || view.unreadNew.police > 0));
      if (!warn) return ctx.act({ a: 'vote', on: true }), true;
      ui.voteAsk = true;
      rerender();
      // האזהרות מקצרות את הכרטיס, אבל מוודאים שהכפתורים נשארים בטווח הראייה
      requestAnimationFrame(() => document.querySelector('[data-vote-card] .btn.primary')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      return true;
    }
    case 'vote-cancel':
      ui.voteAsk = false;
      return rerender(), true;
    case 'resume':
      return ctx.act({ a: 'resume' }), true;
    case 'tvcmd':
      return ctx.act({ a: 'tvcmd', k: d.k }), true;
    case 'endpage':
      sfx.soft();
      return ctx.act({ a: 'endpage', dir: Number(d.dir) < 0 ? -1 : 1 }), true;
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
      rerender();
      env.onIntroClosed?.();
      // התראות שחיכו מאחורי כרטיס הפתיחה מוצגות עכשיו (או אחרי רשימת ״חדש מאז״, אם נפתחה)
      notifier?.update(view);
      return true;
    case 'fontsize':
      textSize.set(d.n);
      return rerender(), true;
    case 'acc':
      ui.acc[d.key] = d.val;
      return rerender(), true;
    case 'acc-step':
      ui.accStep = Math.min(ACC_STEPS - 1, Math.max(0, Number(d.step) || 0));
      rerender();
      requestAnimationFrame(() => document.querySelector('.card.accuse')?.scrollIntoView({ block: 'start' }));
      return true;
    case 'proof-open':
      ui.proofSheet = d.key;
      return rerender(), true;
    case 'proof-close':
    case 'sheet-x':
      ui.proofSheet = null;
      return rerender(), true;
    case 'end-next':
    case 'end-all': {
      ui.endStep = act === 'end-all' ? END_STEPS - 1 : Math.min(END_STEPS - 1, (Number(ui.endStep) || 0) + 1);
      sfx.soft();
      rerender();
      const one = act === 'end-next';
      requestAnimationFrame(() => {
        const cards = document.querySelectorAll('.ending .pop, .ending .reveal-card, .ending .reveal-verdict');
        const el = one ? document.querySelector('.ending .pop') : cards[0];
        el?.scrollIntoView({ block: one ? 'center' : 'start', behavior: 'smooth' });
      });
      return true;
    }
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
      ui.proofSheet = null;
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
    case 'since-open': {
      const r = ui.since?.[Number(d.i)];
      ui.since = null;
      if (r?.open) env.openTarget?.(r.open);
      rerender();
      notifier?.update(view);
      return true;
    }
    case 'since-close':
      ui.since = null;
      rerender();
      notifier?.update(view);
      return true;
  }
  return false;
}

/** כפתור סימון גדול (למסמך, תמונה, פתק). pin = { id, pinned } */
export function pinButton(pin) {
  if (!pin) return '';
  return pin.pinned
    ? `<button class="pin done" data-act="unpin" data-ev="${esc(pin.id)}" aria-pressed="true"><i>${IC.check}</i>על הלוח · להסיר</button>`
    : `<button class="pin" data-act="pin" data-ev="${esc(pin.id)}" aria-pressed="false"><i>${IC.pin}</i>לסמן ללוח</button>`;
}

/**
 * אפקטים של נעילות: מנעד קצר כשהקוד שגוי, ורשימת הפריטים שנפתחו זה עתה.
 * prev / cur: מפה id -> lock (או null כשהפריט פתוח). קוראים אחרי שה-DOM עודכן.
 */
export function lockFx(root, prev, cur) {
  const opened = [];
  for (const [id, was] of Object.entries(prev || {})) {
    if (!was || !(id in cur)) continue;
    const now = cur[id];
    if (!now) opened.push(id);
    else if ((now.tries || 0) > (was.tries || 0)) {
      const input = root.querySelector(`[data-lock="${CSS.escape(id)}"] [data-lock-input]`);
      if (input) {
        if (now.numeric) input.value = ''; // כמו במסך נעילה אמיתי: קוד שגוי מתאפס
        const box = input.closest('.lockbox');
        for (const el of [input, box?.querySelector('[data-lock-err]')].filter(Boolean)) {
          el.classList.remove('shake');
          void el.offsetWidth;
          el.classList.add('shake');
        }
        sfx.buzz(160);
      }
    }
  }
  return opened;
}

/** שכבת "נפתח" קצרה מעל פריט שהנעילה שלו נפתחה זה עתה */
export const unlockBurst = () => '<div class="unlock-burst" aria-hidden="true"><span>🔓</span></div>';

/** סיכה קטנה לצד כל הודעה / משפט (כמו כפתור הפעולה המהירה שליד בועה): בולטת רק כשהפריט על הלוח. שטח הלחיצה 44px */
export function miniPin(pin) {
  if (!pin) return '';
  return `<button class="mpin ${pin.pinned ? 'on' : ''}" data-act="${pin.pinned ? 'unpin' : 'pin'}" data-ev="${esc(pin.id)}" aria-pressed="${!!pin.pinned}" aria-label="${pin.pinned ? 'הסרה מהלוח' : 'סימון ללוח'}"><i>${IC.pin}</i></button>`;
}

const KEYS_ROWS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
/** שורת "מדברים ביניכם": אותו סימן ואותו עיצוב בכל רגע שבו צריך את הטלפון השני */
export const talkCue = (text, cls = '') => `<p class="talk ${cls}" data-talk dir="auto"><i aria-hidden="true">🗣️</i><span>${text}</span></p>`;
const triesLeft = (n) => `נשארו ${n} ניסיונות`;
/** מסך נעילה לפריט שהגיע בלי התוכן שלו. lock = { prompt, until, tries, left, numeric }. קוד של ספרות מקבל מקלדת ספרות גדולה */
export function lockHTML(id, lock, now) {
  const wait = lock.until > now;
  const num = !!lock.numeric;
  const left = Number.isInteger(lock.left) ? lock.left : 3;
  // ניסיון שגוי אחרון (מאז החסימה האחרונה): השגיאה נשארת בתוך מסך הנעילה, לא כטוסט
  const wrong = !wait && (lock.tries || 0) > 0 && left < 3;
  const key = (k, label = k, cls = '', aria = '') => `<button class="key ${cls}" data-act="key" data-k="${k}" data-id="${esc(id)}" ${aria ? `aria-label="${aria}"` : ''} ${wait ? 'disabled' : ''}>${label}</button>`;
  let msg;
  if (wait) msg = `<p class="caution" data-lock-wait>יותר מדי ניסיונות. אפשר לנסות שוב בעוד <b data-until="${lock.until}"></b></p>`;
  else if (wrong) msg = `<p class="lock-err" data-lock-err role="alert">זה לא הקוד · ${left === 1 ? 'נשאר ניסיון אחד לפני חסימה של דקה' : triesLeft(left)}</p>`;
  else msg = `<p class="hint-text" data-lock-rule>${num ? 'הקוד הוא מספר.' : 'הקוד יכול להיות מספר או מילה.'} שלושה ניסיונות שגויים חוסמים לדקה.</p>`;
  return `<div class="lockbox ${num ? 'num' : ''} ${wrong ? 'wrong' : ''}" data-lock="${esc(id)}">
    <div class="lock-icon">${IC.lock}</div>
    <p class="lock-prompt" dir="auto">${para(lock.prompt)}</p>
    ${talkCue('הקוד מסתתר בטלפון השני. שאלו את מי שמחזיק אותו.', 'lock-talk')}
    <input class="lock-input" data-keep="lock:${esc(id)}" data-lock-input type="text" inputmode="${num ? 'none' : 'text'}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" dir="${num ? 'ltr' : 'auto'}" maxlength="${num ? 12 : 40}" placeholder="${num ? '• • • •' : 'הקוד'}" aria-label="קוד פתיחה" ${wait ? 'disabled' : ''}>
    <div class="lock-msg" data-dyn="lock">${msg}</div>
    ${num ? `<div class="keypad" dir="ltr">${KEYS_ROWS.map((k) => key(k)).join('')}${key('clear', 'ניקוי', 'fn')}${key('0')}${key('back', IC.bksp, 'fn', 'מחיקת ספרה')}</div>` : ''}
    <button class="btn primary big" data-act="unlock" data-id="${esc(id)}" ${wait ? 'disabled' : ''}>לפתוח</button>
  </div>`;
}

/** מקש במקלדת הספרות של מסך הנעילה: מעדכן את השדה במקום, בלי רינדור */
export function lockKey(root, d) {
  const input = root.querySelector(`[data-lock="${CSS.escape(d.id)}"] [data-lock-input]`);
  if (!input || input.disabled) return;
  if (d.k === 'clear') input.value = '';
  else if (d.k === 'back') input.value = input.value.slice(0, -1);
  else if (input.value.length < input.maxLength) input.value += d.k;
  sfx.buzz(8);
}

/** שולח ניסיון פתיחה מתוך מסך הנעילה */
export function unlockAction(root, d, ctx) {
  const input = root.querySelector(`[data-lock="${CSS.escape(d.id)}"] [data-lock-input]`);
  const code = (input?.value || '').trim();
  if (!code) {
    // שדה ריק: הערה בתוך מסך הנעילה, לא טוסט מעל השדה
    const box = root.querySelector(`[data-lock="${CSS.escape(d.id)}"] [data-dyn=lock]`);
    if (box) box.innerHTML = '<p class="lock-err" data-lock-err role="alert">קודם מקלידים קוד.</p>';
    return input?.focus();
  }
  if (ctx.act({ a: 'unlock', id: d.id, code }) && input) input.select?.();
}

/** מדווח לשרת כשאשף ההאשמה נפתח או נסגר בטלפון הזה (רק כשמשהו השתנה) */
let draftSent = null;
/** האשף נחשב ״מנוסח״ רק כשיש בו בחירה או הוכחה אמיתית (או שלוח ההוכחות פתוח), לא כשרק פתחו את הלשונית */
function wizardTouched(p) {
  const a = p?.acc;
  return !!(p?.proofSheet || (a && (a.culprit || a.motive || a.method || KEYS.some(([k]) => a.proof?.[k]?.length))));
}
/** panelUi (רשות): מצב המטה בטלפון הזה. בלעדיו אין דיווח של ״מנסחים״ */
export function draftSync(ctx, view, open, panelUi) {
  const mine = view?.rejected && view.rejected.by === view.role; // מי שדחה את ההצעה לא מנסח כרגע
  const on = !!open && wizardTouched(panelUi) && !mine && view?.phase === 'play' && !!view.accusation && !view.proposal && !view.paused && !introPending(view);
  if (on === draftSent || (!on && draftSent === null && view?.drafting !== view?.role)) return;
  if (ctx.act({ a: 'drafting', on }, { quiet: true })) draftSent = on;
}

/** הלחיצה הארוכה על ״לאשר״: הטלוויזיה מציגה את החתימה מתמלאת בזמן אמת */
export function bindHoldMirror(root, ctx) {
  let on = false;
  const stop = () => {
    if (!on) return;
    on = false;
    ctx.act({ a: 'hold', on: false }, { quiet: true });
  };
  root.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('[data-hold=approve]')) return;
    on = true;
    ctx.act({ a: 'hold', on: true }, { quiet: true });
  });
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}
