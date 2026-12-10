// תיק המשטרה: מסמכים, חקירות (שאלות והטחת ראיות במשפטים), חיפוש ומטה החקירה.
import { esc, plural, cap99, byGender, markText, snippet, sfx, toast, store, makeClock, makeNotifier, makeFeedWatch, makeSinceTracker, makeRouter, makeSeenTracker, renderKeepScroll, tickTimers, bindHold, bindLongPress, placeNotices, forgetScroll } from '../shared/util.js';
import { newPanelState, fixPanelState, panelHTML, panelAction, panelBadge, panelBack, evMeta, lockFx, unlockBurst, lobbyHTML, overlayHTML, endingHTML, draftSync, introPending, bindHoldMirror, pinButton, miniPin, pauseButton, lockHTML, lockKey, unlockAction } from '../shared/panel.js';
import { IC, CREST } from '../shared/icons.js';
import { makeCoach, TALK_STEP } from '../shared/coach.js';

const KIND = { report: 'דוח', testimony: 'עדות', document: 'מסמך', lab: 'מעבדה', photo: 'צילום' };
const TABS = ['docs', 'doc', 'suspects', 'suspect', 'search', 'panel'];
const PARENT = { doc: 'docs', suspect: 'suspects' };
const UI_KEY = 'lc:ui:police';
const RESULT = {
  break: ['💥 הגרסה נשברה', 'לא ירדה שאלה'],
  react: ['💬 תגובה', 'לא ירדה שאלה'],
  early: ['⏳ עוד לא הזמן', 'לא ירדה שאלה. הראיה הזאת תתאים לגרסה מאוחרת יותר. קודם שברו את הגרסה הנוכחית בראיה אחרת'],
  close: ['🎯 קרוב', 'לא ירדה שאלה. הכיוון נכון, אבל זו לא הראיה המדויקת'],
  miss: ['✗ לא קשור', 'ירדה שאלה'],
};
/** המחיר של הטחה שגויה, במפורש: כמה שאלות נשארו אחריה, או שהחשוד השתתק */
const missCost = (l, s) =>
  l.mute ? `נגמרו השאלות, ו${s.short} ${byGender(s, 'שותק', 'שותקת', 'לא עונה')} לזמן מה` : Number.isInteger(l.left) ? `ירדה שאלה · ${l.left === 1 ? 'נשארה שאלה אחת' : l.left ? `נשארו ${l.left} שאלות` : 'לא נשארו שאלות'}` : 'ירדה שאלה';

export function mount(root, ctx) {
  let view = null;
  const clock = makeClock();
  const ui = { tab: 'docs', id: null, q: '', last: { docs: null, suspects: null }, panel: newPanelState() };
  // מצב זמני של חדר החקירות: משפט שנבחר, מגירה פתוחה, בחירה במגירה
  let room = { claim: null, sheet: null, ev: null, q: null };
  let t = { enter: true, hl: null, mark: '', toBottom: false };
  let restored = false;
  // הרגע שבו גרסה נשברת מול העיניים: קודם שתיקה קצרה ("…"), ואז התגובה, החותמת והגרסה החדשה
  let beat = null; // { sid, phase: 'typing' | 'show' }
  let beatTimer = 0;
  let navDir = 'push'; // כיוון המעבר בין מסכים, לאנימציה
  let lastKey = null;
  const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const seen = makeSeenTracker((ids) => ctx.act({ a: 'seen', ids }, { quiet: true }));
  const feedWatch = makeFeedWatch('police');
  /** פתיחת יעד של התראה או של שורה ב״חדש מאז״ */
  function openTarget(open) {
    if (open.app === 'doc') go(open.id ? 'doc' : 'docs', open.id);
    else if (open.app === 'suspect') go(open.id ? 'suspect' : 'suspects', open.id);
    else if (open.app === 'panel') openPanel(open.tab);
  }
  // מה גלוי עכשיו בתיק המשטרה, לרשימת ״חדש מאז שהחזקתם את הטלפון הזה״
  const since = makeSinceTracker('police', (v) => {
    const out = [];
    for (const d of v.file.documents) if (!d.lock) out.push({ key: `d:${d.key}`, group: `d:${d.id}`, icon: '📄', label: d.title, open: { app: 'doc', id: d.id } });
    for (const it of v.file.suspects) {
      const s = v.suspects.find((x) => x.id === it.id);
      if (s && versionsOf(it) > 1) out.push({ key: `v:${it.versionKey}`, group: `v:${it.id}`, icon: '🎙️', label: `גרסה חדשה: ${s.name}`, open: { app: 'suspect', id: it.id } });
      for (const q of it.questions) out.push({ key: `q:${q.id}`, group: `q:${it.id}`, icon: '❓', label: `שאלות חדשות ל${s?.short || ''}`, open: { app: 'suspect', id: it.id } });
    }
    return out;
  });
  function checkSince() {
    if (!view) return;
    const rows = since.update(view, !introPending(view) && !view.paused && document.visibilityState !== 'hidden');
    if (rows) (ui.panel.since = rows), render();
  }
  const notifier = makeNotifier(
    'police',
    openTarget,
    {
      // כרטיס פתיחת המערכה (או רשימת ״חדש מאז״) פתוח: הבאנרים מחכים עד שסוגרים אותו
      hold: () => introPending(view) || !!ui.panel.since,
      // הפריט שההתראה מכריזה עליו כבר פתוח: אין צורך בבאנר
      here: (n) => !!n.open?.id && ((n.open.app === 'doc' && ui.tab === 'doc') || (n.open.app === 'suspect' && ui.tab === 'suspect')) && ui.id === n.open.id,
      // בזמן ההדרכה ההתראות לא קופצות מעל המסך
      quiet: () => !!coach?.active,
      // המטה כבר פתוח: מחליפים לשונית במקום באנר שמכסה אותה
      intercept(n) {
        if (n.open?.app !== 'panel' || ui.tab !== 'panel' || view?.phase !== 'play' || ui.panel.proofSheet) return false;
        if (n.open.tab) ui.panel.tab = n.open.tab;
        toast(`${n.icon || '🔔'} ${n.title}`);
        render();
        return true;
      },
    },
  );
  const route = () => ({ tab: ui.tab, id: ui.id });
  const closeSheet = () => ((room.sheet = null), (room.ev = null), (room.q = null), (room.claim = null));
  const router = makeRouter(
    (r) => ((navDir = 'pop'), show(r.tab, r.id)),
    () => {
      // "אחורה" של אנדרואיד סוגר קודם מגירה או חלון אישור
      if (room.sheet) return closeSheet(), render(), true;
      if (panelBack(ui.panel)) return render(), true;
      return false;
    },
  );

  function show(tab, id = null, extra = {}) {
    ui.tab = TABS.includes(tab) ? tab : 'docs';
    ui.id = id;
    if (ui.tab === 'doc') ui.last.docs = id;
    if (ui.tab === 'suspect') ui.last.suspects = id;
    room = { claim: null, sheet: null, ev: null, q: null };
    t = { enter: true, hl: null, mark: '', toBottom: false, ...extra };
    if (ui.tab === 'suspect' && id) ctx.act({ a: 'focus', suspect: id }, { quiet: true });
    render();
  }
  function go(tab, id = null, extra = {}) {
    navDir = 'push';
    router.go({ tab, id });
    show(tab, id, extra);
  }
  function up() {
    const parent = PARENT[ui.tab] || 'docs';
    ui.last[parent] = null;
    const r = { tab: parent, id: null };
    navDir = 'pop';
    if (!router.up(r)) show(r.tab, null);
  }
  /** לחיצה על לשונית: חוזרים לפריט שהיה פתוח בה. לחיצה שנייה: לרשימה */
  function goTab(tab) {
    const cur = PARENT[ui.tab] || ui.tab;
    const detail = tab === 'docs' ? 'doc' : tab === 'suspects' ? 'suspect' : null;
    if (detail && cur !== tab && ui.last[tab]) return go(detail, ui.last[tab]);
    if (detail) ui.last[tab] = null;
    // יש התראות שעוד לא נפתחו: המטה נפתח ישר על הרשימה שלהן
    if (tab === 'panel' && cur !== 'panel' && notifier.unacked() && !(view.proposal && view.proposal.by !== 'police')) (ui.panel.tab = 'notifs'), notifier.ackAll();
    go(tab);
  }
  function openPanel(tab) {
    if (tab) ui.panel.tab = tab;
    if (ui.tab === 'panel') render();
    else go('panel');
  }

  const tx = (s) => markText(s, t.mark);
  const backBtn = () => `<button class="back" data-act="up" aria-label="חזרה">${IC.back}</button>`;
  const top = (title, back, { pause = true, sub = '', kicker = '' } = {}) =>
    `<div class="topbar">${back ? backBtn() : `<span class="shield">${CREST}</span>`}<div class="top-title">${kicker ? `<small class="kicker">${esc(kicker)}</small>` : ''}<b dir="auto">${esc(title)}</b>${sub ? `<small dir="auto">${esc(sub)}</small>` : ''}</div>${actChip()}${pause ? pauseButton() : ''}</div>`;
  // בכותרת: באיזו מערכה (ואיזו מנה) אנחנו. שעון החקירה מוצג רק במטה, כדי שלא ירגיש כמו לחץ זמן
  const actChip = () => {
    const a = view.acts[view.act - 1];
    if (ui.tab === 'panel') return ''; // במטה המערכה כבר מוצגת בשורת המצב
    return a ? `<span class="top-act" data-top-act title="${esc(a.subtitle || '')}">${esc(a.title)}</span>` : '';
  };

  function nav() {
    // התגים סופרים רק מה שהגיע במהלך המשחק: מסמך חדש, גרסה חדשה. מה שהיה שם מההתחלה מסומן בנקודה ברשימה
    const unread = view.file.documents.filter((d) => d.isNew && d.late).length;
    const fresh = view.file.suspects.filter((s) => s.isNew && versionsOf(s) > 1).length;
    const cur = PARENT[ui.tab] || ui.tab;
    const b = (id, icon, label, badge) =>
      `<button class="${cur === id ? 'sel' : ''}" data-act="tab" data-tab="${id}" ${cur === id ? 'aria-current="page"' : ''}><span class="tab-icon">${icon}${badge ? `<i class="badge">${typeof badge === 'number' ? cap99(badge) : badge}</i>` : ''}</span>${label}</button>`;
    return `<nav class="tabs" aria-label="ניווט">${b('docs', IC.folder, 'מסמכים', unread)}${b('suspects', IC.interview, 'חקירות', fresh)}${b('search', IC.search, 'חיפוש', 0)}${b('panel', IC.detective, 'המטה', panelBadge(view, notifier))}</nav>`;
  }

  const versionsOf = (it) => it.transcript.filter((l) => l.k === 's').length;
  const kindOf = (d) => (KIND[d.kind] ? d.kind : 'document');

  /** תוכן התיק: כל מסמך כשורה במפתח, עם דף ממוזער לפי הסוג */
  function docs() {
    const list = view.file.documents;
    return `${top(view.title, null, { kicker: 'תיק המשטרה' })}<div class="body folder" data-scroll>
      <div class="folder-tab"><b>תוכן התיק</b><small>${plural(list.length, 'מסמך אחד', 'מסמכים')}</small></div>
      <div class="folder-sheet">${
        list
          .map(
            (d, i) => `<button class="doc-row k-${kindOf(d)} ${d.lock ? 'locked' : ''}" data-act="go" data-tab="doc" data-id="${esc(d.id)}">
          <span class="doc-thumb" aria-hidden="true">${d.lock ? IC.lock : '<i></i><i></i><i></i>'}</span>
          <span class="doc-main"><span class="doc-kind">${esc(KIND[d.kind] || 'מסמך')} · ${i + 1}</span><b dir="auto">${esc(d.title)}</b><small dir="auto">${d.lock ? 'נעול' : esc(d.meta)}</small></span>
          <span class="doc-marks">${d.isNew ? '<i class="dot" aria-label="חדש"></i>' : ''}${d.pin?.pinned ? '<span class="tpin">📌</span>' : ''}</span>
          <i class="go" aria-hidden="true">${IC.chevron}</i>
        </button>`,
          )
          .join('') || '<div class="empty">אין עדיין מסמכים בתיק המשטרה.</div>'
      }</div></div>`;
  }

  /** גוף המסמך כפסקאות. שורה בסוגריים שמתחילה ב"בכתב יד" מוצגת כהערה בכתב יד */
  function paperBody(body) {
    return String(body || '')
      .split(/\n{2,}/)
      .map(
        (par) =>
          `<p dir="auto">${par
            .split('\n')
            .map((line) => {
              const m = line.match(/^\((בכתב יד[^:]*):\s*(.+)\)$/);
              return m ? `<span class="hand"><small>${esc(m[1])}</small>${tx(m[2])}</span>` : tx(line);
            })
            .join('<br>')}</p>`,
      )
      .join('');
  }

  function doc() {
    const all = view.file.documents;
    const i = all.findIndex((x) => x.id === ui.id);
    const d = all[i];
    if (!d) return (ui.tab = 'docs'), (ui.id = null), docs();
    const kind = KIND[d.kind] || 'מסמך';
    const head = (stamp) =>
      `<header class="letterhead">${CREST}<div><b>משטרת ישראל</b><small dir="auto">תיק חקירה: ${esc(view.title)}</small></div><span class="paper-stamp">${stamp}</span></header>
      <dl class="form"><div><dt>סוג</dt><dd>${esc(kind)}</dd></div><div><dt>מועד</dt><dd dir="auto">${esc(d.meta || '—')}</dd></div><div><dt>מסמך</dt><dd>${i + 1} מתוך ${all.length}</dd></div></dl>`;
    if (d.lock)
      return `${top(kind, 'docs')}<div class="body desk" data-scroll><article class="paper k-${kindOf(d)} sealed">${head('חסוי')}<h2 dir="auto">${esc(d.title)}</h2>${lockHTML(d.id, d.lock, clock.now())}</article></div>`;
    if (d.isNew) seen.add([d.key]);
    const opened = t.opened === d.id;
    return `${top(kind, 'docs')}<div class="body desk" data-scroll><article class="paper k-${kindOf(d)} ${opened ? 'just-open' : ''}">${opened ? unlockBurst() : ''}
      ${d.kind === 'document' || d.kind === 'photo' ? '<i class="clip" aria-hidden="true"></i>' : ''}
      ${head('סודי')}
      <h2 dir="auto">${esc(d.title)}</h2>
      ${d.svg ? `<div class="paper-svg">${d.svg}</div>` : ''}
      <div class="paper-body">${paperBody(d.body)}</div>
      <footer class="paper-foot"><span>עמוד 1 מתוך 1</span></footer>
    </article></div><div class="dock">${pinButton(d.pin)}</div>`;
  }

  const cooling = (it) => it.cooldownUntil > clock.now();
  /** תמונת מעצר: האימוג׳י של החשוד על רקע סרגל גובה */
  const mug = (s, cls = '') => `<span class="mug ${cls}" style="--c:${esc(s.color)}"><span>${esc(s.emoji)}</span></span>`;

  function suspects() {
    return `${top('חדר חקירות')}<div class="body" data-scroll>
      <div class="budget"><span class="budget-n">שאלות שנשארו: <b data-budget>${view.budgetLeft}</b></span><small>הטחה נכונה לא עולה שאלה. הטחה שגויה עולה שאלה אחת, וכשנגמרות השאלות היא משתיקה את החשוד לזמן מה.</small></div>
      ${view.suspects
        .map((s) => {
          const it = view.file.suspects.find((x) => x.id === s.id);
          if (!it) return '';
          const n = it.questions.length;
          // "גרסה חדשה" רק כשהגרסה באמת התחלפה. חשוד שעוד לא דיברו איתו מסומן אחרת
          const changed = it.isNew && versionsOf(it) > 1;
          const untouched = it.isNew && !changed && it.transcript.every((l) => l.k === 's');
          return `<button class="sus-row" data-act="go" data-tab="suspect" data-id="${esc(s.id)}">
          ${mug(s)}
          <span class="doc-main"><b dir="auto">${esc(s.name)}${changed ? ' <i class="dot" data-new aria-label="גרסה חדשה"></i>' : ''}</b><small dir="auto">${esc(s.role)}</small>
            <span class="sus-meta">${cooling(it) ? `<span class="tag mute">🤐 ${byGender(s, 'שותק עוד', 'שותקת עוד', 'שתיקה · עוד')} <b data-until="${it.cooldownUntil}"></b></span>` : ''}<span class="tag" data-qcount="${n}">❓ ${n ? plural(n, 'שאלה פתוחה אחת', 'שאלות פתוחות') : 'אין שאלות חדשות'}</span>${changed ? '<span class="tag new">גרסה חדשה</span>' : untouched ? `<span class="tag idle" data-untouched>${byGender(s, 'עוד לא נחקר', 'עוד לא נחקרה', 'עוד לא בחקירה')}</span>` : ''}</span></span>
          ${s.breaks ? `<span class="broke">💥 ×${s.breaks}</span>` : ''}
          <i class="go" aria-hidden="true">${IC.chevron}</i>
        </button>`;
        })
        .join('')}</div>`;
  }

  /** התמליל: דף גרסה (המשפטים ניתנים להקשה), ותורות דיבור של החוקרים ושל החשוד */
  function transcript(it, s) {
    const isBreak = (l) => l.k === 'c' && l.r === 'break';
    const lastBreak = it.transcript.findLastIndex(isBreak);
    const live = beat && beat.sid === it.id && lastBreak >= 0 ? beat.phase : null;
    // המשפטים שהגרסה נשברה עליהם. בזמן השתיקה שלפני התגובה, האחרון עוד לא מסומן
    const broken = new Set(it.transcript.filter((l, i) => isBreak(l) && !(live === 'typing' && i === lastBreak)).map((l) => l.cl));
    const freshCl = live === 'show' ? it.transcript[lastBreak].cl : null;
    const who = `<small class="who" dir="auto">${esc(s.short)}</small>`;
    let ver = 0;
    return it.transcript
      .map((l, i) => {
        if (live === 'typing' && i > lastBreak) return '';
        if (l.k === 's') {
          ver++;
          const rows = l.claims
            .map((c) =>
              l.current
                ? `<div class="claim-row" data-long><button class="claim ${room.claim === c.id ? 'sel' : ''} ${t.hl === c.id ? 'hl' : ''}" data-act="claim" data-claim="${esc(c.id)}" data-k="${esc(c.id)}" aria-pressed="${room.claim === c.id}" dir="auto">${tx(c.text)}</button>${miniPin(c.pin)}</div>`
                : `<div class="claim-row" data-long><span class="claim static ${t.hl === c.id ? 'hl' : ''} ${broken.has(c.id) ? 'broken' : ''} ${freshCl === c.id ? 'fresh' : ''}" data-k="${esc(c.id)}" ${broken.has(c.id) ? 'data-broken' : ''}><span dir="auto">${tx(c.text)}</span>${broken.has(c.id) ? '<i class="stamp" aria-label="כאן נשברה הגרסה">💥</i>' : ''}</span>${miniPin(c.pin)}</div>`,
            )
            .join('');
          // בזמן השתיקה הגרסה שנשברה עוד נראית כמו שהייתה, בלי כפתורים
          const old = !l.current;
          return `<div class="line them ver ${old ? 'old' : 'cur'} ${live === 'show' && l.current ? 'pop' : ''}"><div class="say"><div class="ver-head"><b dir="auto">הגרסה של ${esc(s.short)} · ${ver}</b><small>${l.current ? 'הגרסה הנוכחית · הקישו על משפט כדי להטיח בו ראיה' : 'גרסה קודמת (נשברה)'}</small></div>${rows}</div></div>`;
        }
        if (l.k === 'q')
          return `<div class="line me"><div class="say"><small class="who">שאלתם</small><span dir="auto">${tx(l.text)}</span></div></div><div class="line them ans"><div class="say-row" data-long><div class="say ${t.hl === 'q' + i ? 'hl' : ''}" data-k="q${i}">${who}<span dir="auto">${tx(l.answer)}</span></div>${miniPin(l.pin)}</div></div>`;
        const [label, free] = RESULT[l.r] || RESULT.miss;
        const cost = l.r === 'miss' || !RESULT[l.r] ? missCost(l, s) : free;
        const me = `<div class="line me"><div class="say confront" data-k="c${i}"><small class="who">על השולחן</small><b dir="auto">📌 הטחתם: ${esc(l.ev)}</b><span class="against" dir="auto">במשפט: «${esc(l.claim)}»</span></div></div>`;
        if (live === 'typing' && i === lastBreak) return `${me}<div class="line them" data-typing><div class="say typing" role="status" aria-label="שתיקה"><i></i><i></i><i></i></div></div>`;
        const boom = live === 'show' && i === lastBreak;
        return `${me}
          <div class="line them res ${esc(l.r)} ${boom ? 'boom' : ''}" data-result="${esc(l.r)}"><div class="say"><small class="res-label">${label}</small><small class="res-cost ${l.r === 'miss' ? 'paid' : 'free'}" data-cost-line>${esc(cost)}</small>${who}<span dir="auto">${tx(l.text)}</span></div></div>`;
      })
      .join('');
  }

  /** גרסה נשברה מול העיניים: שתיקה קצרה, ואז התגובה עם צליל ורטט */
  function startBeat(sid) {
    clearTimeout(beatTimer);
    beat = { sid, phase: 'typing' };
    beatTimer = setTimeout(
      () => {
        beat = { sid, phase: 'show' };
        sfx.crack();
        t.toBottom = true;
        render();
        beatTimer = setTimeout(() => {
          beat = null;
          render();
        }, 2400);
      },
      calm() ? 300 : 1100,
    );
  }

  const GRIP = '<i class="sheet-grip" aria-hidden="true"></i>';
  const sheetX = () => `<button class="sheet-x" data-act="sheet-close" aria-label="ביטול">${IC.close}</button>`;
  function sheet(s, it) {
    if (room.sheet === 'ask') {
      const q = it.questions.find((x) => x.id === room.q);
      const left = view.budgetLeft;
      return `<div class="sheet-back" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-label="שאלות" data-sheet="ask">
        ${GRIP}<div class="sheet-head"><b>מה לשאול את ${esc(s.short)}?</b>${sheetX()}</div>
        <div class="sheet-body" data-keepscroll="sheet">
          ${it.questions.map((x) => `<button class="option ${room.q === x.id ? 'sel' : ''}" data-act="ask-pick" data-q="${esc(x.id)}" aria-pressed="${room.q === x.id}" dir="auto">❓ ${esc(x.text)}</button>`).join('') || '<p class="hint-text">אין כרגע שאלות חדשות. גרסה חדשה או ראיה חדשה יכולות לפתוח שאלות.</p>'}
        </div>
        <div class="sheet-foot">${
          left <= 0
            ? '<p class="caution">נגמרו השאלות למערכה הזו. הטחת ראיות עדיין אפשרית.</p>'
            : q
              ? `<p dir="auto">לשאול: «${esc(q.text)}»? זה עולה שאלה אחת, ויישארו לכם <b>${left - 1}</b>.</p><button class="btn primary big" data-act="ask" data-q="${esc(q.id)}">לשאול (נשארו ${left})</button>`
              : `<p class="hint-text">בחרו שאלה. נשארו <b>${left}</b> שאלות במערכה הזו.</p>`
        }</div></div>`;
    }
    const claim = it.claims.find((c) => c.id === room.claim);
    const list = [...view.pinned].sort((a, b) => (b.link === s.id) - (a.link === s.id));
    const linked = list.filter((p) => p.link === s.id).length;
    const ev = view.pinned.find((p) => p.id === room.ev);
    const cost = view.budgetLeft > 0 ? `הטחה שגויה עולה שאלה אחת (נשארו ${view.budgetLeft}).` : `נגמרו השאלות: הטחה שגויה תשתיק את החשוד לזמן מה.`;
    const row = (p) =>
      `<button class="option ev ${room.ev === p.id ? 'sel' : ''}" data-act="confront-pick" data-ev="${esc(p.id)}" aria-pressed="${room.ev === p.id}"><b dir="auto">${p.owner === 'victim' ? '📱' : '🗂️'} ${esc(p.title)}</b>${evMeta(p)}</button>`;
    return `<div class="sheet-back" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-label="הטחת ראיה" data-sheet="confront">
      ${GRIP}<div class="sheet-head"><b>מה מטיחים ב${esc(s.short)}?</b>${sheetX()}</div>
      <div class="sheet-claim" dir="auto">במשפט: «${esc(claim?.text || '')}»</div>
      <div class="sheet-body" data-keepscroll="sheet">
        ${
          list.length
            ? (linked ? `<div class="ev-label">מקושר ל${esc(s.short)}</div>` : '') +
              list.map((p, i) => (linked && i === linked ? '<div class="ev-label">שאר הלוח</div>' : '') + row(p)).join('')
            : '<p class="hint-text">הלוח ריק. מסמנים ראיות ב-📌 (בכל אחד מהטלפונים), ואז אפשר להטיח.</p>'
        }
      </div>
      <div class="sheet-foot">${
        ev
          ? `<p dir="auto">להטיח את «${esc(ev.title)}»?</p><p class="caution" data-cost>${cost}</p><button class="btn danger big" data-act="confront" data-ev="${esc(ev.id)}">להטיח</button>`
          : `<p class="hint-text" data-cost>${list.length ? 'בחרו ראיה. ' + cost : ''}</p>`
      }</div></div>`;
  }

  function suspect() {
    const s = view.suspects.find((x) => x.id === ui.id);
    const it = view.file.suspects.find((x) => x.id === ui.id);
    if (!s || !it) return (ui.tab = 'suspects'), (ui.id = null), suspects();
    if (it.isNew) seen.add([it.versionKey]);
    if (room.claim && !it.claims.some((c) => c.id === room.claim)) (room.claim = null), room.sheet === 'confront' && closeSheet(); // הגרסה התחלפה
    let dock;
    if (cooling(it)) {
      closeSheet();
      dock = `<div class="cooldown">${esc(s.short)} ${byGender(s, 'לא מוכן לדבר עוד', 'לא מוכנה לדבר עוד', 'לא עונה כרגע. אפשר לנסות שוב בעוד')} <b data-until="${it.cooldownUntil}"></b></div>`;
    } else {
      // הקשה על משפט פותחת מיד את מגירת ההטחה. הכפתור כאן רק מזכיר איך
      dock = `<div class="row"><button class="btn two" data-act="ask-open"><span>❓ שאלות (${it.questions.length})</span><small>נשארו ${view.budgetLeft}</small></button><button class="btn danger two" data-act="confront-open"><span>📌 להטיח ראיה</span><small>מקישים על משפט</small></button></div>`;
    }
    return `${top(s.name, 'suspects', { sub: s.role })}<div class="body room" data-scroll>
      <div class="sus-head">${mug(s, 'big')}<div><b dir="auto">${esc(s.name)}</b><small dir="auto">${esc(s.role)} · ${esc(s.desc)}</small><span class="rec"><i></i>חקירה מוקלטת</span></div></div>
      ${transcript(it, s)}</div>
      <div class="dock">${dock}</div>${room.sheet && !cooling(it) ? sheet(s, it) : ''}`;
  }

  function searchResults() {
    const q = ui.q.trim();
    if (q.length < 2) return '<div class="empty"><span class="empty-icon">🔎</span>מחפשים בכל המסמכים והתמלילים שפתוחים בתיק המשטרה.<br>הקלידו לפחות שתי אותיות.</div>';
    const out = [];
    const push = (icon, where, text, tab, id, k) => {
      const sn = snippet(text, q);
      if (sn && out.length < 60) out.push(`<button class="res-row" data-act="result" data-tab="${tab}" data-id="${esc(id)}" data-k="${esc(k || '')}"><span class="res-icon">${icon}</span><span class="res-main"><small dir="auto">${esc(where)}</small><span dir="auto">${sn}</span></span></button>`);
    };
    for (const d of view.file.documents) {
      if (d.lock) continue;
      const where = `${KIND[d.kind] || 'מסמך'} · ${d.title}`;
      if (snippet(d.body, q)) push('📄', where, d.body, 'doc', d.id);
      else if (snippet(d.title, q)) push('📄', KIND[d.kind] || 'מסמך', d.title, 'doc', d.id);
      else push('📄', where, d.meta, 'doc', d.id);
    }
    for (const it of view.file.suspects) {
      const s = view.suspects.find((x) => x.id === it.id);
      const who = `חקירה · ${s?.name || ''}`;
      it.transcript.forEach((l, i) => {
        if (l.k === 's') for (const c of l.claims) push('🎙️', `${who} · ${l.current ? 'גרסה נוכחית' : 'גרסה קודמת'}`, c.text, 'suspect', it.id, c.id);
        else if (l.k === 'q') {
          if (snippet(l.answer, q)) push('🎙️', `${who} · תשובה`, l.answer, 'suspect', it.id, 'q' + i);
          else push('🎙️', `${who} · שאלה`, l.text, 'suspect', it.id, 'q' + i);
        } else push('🎙️', `${who} · הטחה`, l.text, 'suspect', it.id, 'c' + i);
      });
    }
    if (!out.length) return '<div class="empty">לא נמצא כלום. זכרו שהטלפון השני רואה דברים אחרים.</div>';
    return `<div class="res-count">${out.length >= 60 ? 'מוצגות 60 התוצאות הראשונות' : plural(out.length, 'תוצאה אחת', 'תוצאות')}</div>${out.join('')}`;
  }

  function search() {
    return `${top('חיפוש בתיק המשטרה')}<div class="searchbar"><input type="search" class="search-input" data-keep="search" data-search dir="auto" placeholder="חיפוש במסמכים ובתמלילים" aria-label="חיפוש" value="${esc(ui.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="body results" data-scroll><div data-dyn="results">${searchResults()}</div></div>`;
  }

  function render() {
    if (!view) return;
    // אשף ההאשמה פתוח בטלפון הזה: הטלפון השני והטלוויזיה רואים שמנסחים
    draftSync(ctx, view, ui.tab === 'panel' && ui.panel.tab === 'act', ui.panel);
    let html;
    let key;
    const opts = {};
    if (view.phase === 'lobby') (html = lobbyHTML(view)), (key = 'lobby');
    else if (view.phase === 'ended') (html = endingHTML(view, ui.panel)), (key = 'ended');
    else {
      if (ui.tab === 'docs') html = docs();
      else if (ui.tab === 'doc') html = doc();
      else if (ui.tab === 'suspects') html = suspects();
      else if (ui.tab === 'suspect') (html = suspect()), (opts.bottom = true);
      else if (ui.tab === 'search') html = search();
      else html = `${top('מטה החקירה', null, { pause: false })}<div class="body panel" data-scroll>${panelHTML(view, ui.panel, { notifier })}</div>`;
      html += nav() + overlayHTML(view, ui.panel);
      key = ui.tab + ':' + (ui.id || '');
      if (t.enter) {
        if (t.hl) opts.anchor = `[data-k="${CSS.escape(t.hl)}"]`;
        else if (t.mark) opts.anchor = 'mark.hit';
      }
      if (t.toBottom) opts.toBottom = true;
    }
    const firstPaint = restored;
    restored = false;
    const replaced = renderKeepScroll(root, `<div class="phone police">${html}</div>`, key, firstPaint ? { bottom: opts.bottom } : opts);
    t.enter = false;
    t.toBottom = false;
    placeNotices(root);
    if (replaced) {
      // מעבר בין מסכים: התוכן החדש נכנס מהצד (קדימה) או חוזר (אחורה)
      if (lastKey !== null && lastKey !== key) root.querySelector('.body')?.classList.add(navDir === 'pop' ? 'pop-in' : 'push-in');
      lastKey = key;
      tick();
    }
    store.set('sessionStorage', UI_KEY, { gameId: view.gameId, ui });
    coach.sync(view);
    notifier.sweep();
  }

  // ---------- הדרכה בתחילת המערכה הראשונה ----------
  const myPins = (v) => v.pinned.filter((x) => x.owner === 'police').length;
  const openDoc = () => view.file.documents.find((d) => !d.lock);
  const curSuspect = () => (ui.tab === 'suspect' ? view.file.suspects.find((x) => x.id === ui.id) : null);
  /** חדר חקירות פתוח מול חשוד שאפשר לדבר איתו (קודם מי שכבר פתוח) */
  function toRoom() {
    const it = curSuspect();
    if (it && !cooling(it)) return;
    const s = view.suspects.find((x) => view.file.suspects.some((y) => y.id === x.id && !cooling(y)));
    if (s) go('suspect', s.id);
  }
  const coach = makeCoach({
    role: 'police',
    root,
    steps: [
      {
        // מסמך פתוח מתיק המשטרה, וסימון ראשון ללוח (חינם)
        title: '📌 מסמנים ללוח',
        text: 'זה מסמך מתיק המשטרה. מה שמסמנים מופיע בטלוויזיה ובטלפון השני, ואפשר להטיח אותו בחשודים.',
        prepare: () => {
          const d = view.file.documents.find((x) => x.id === ui.id);
          if (ui.tab !== 'doc' || !d || d.lock) openDoc() && go('doc', openDoc().id);
        },
        skip: () => !openDoc(),
        target: () => root.querySelector('.dock .pin'),
        start: myPins,
        done: (v, n) => myPins(v) > n,
      },
      {
        title: '🎙️ חקירות',
        text: () => (ui.tab === 'suspects' ? 'כאן חוקרים את החשודים. בחרו חשוד.' : 'כאן חוקרים את החשודים. הקישו על ״חקירות״.'),
        skip: () => !view.file.suspects.length,
        target: () => (ui.tab === 'suspects' ? root.querySelector('.sus-row') : root.querySelector('.tabs [data-tab=suspects]')),
        done: () => ui.tab === 'suspect',
      },
      {
        // רק מראים: שאלה אמיתית עולה מהמונה, אז ההדרכה לא מבקשת לשאול
        title: '❓ שאלות',
        text: () => `כל שאלה עולה אחת מהמונה. במערכה הזו ${view.budgetLeft === 1 ? 'נשארה שאלה אחת' : `נשארו ${view.budgetLeft} שאלות`}, אז לא שואלים עכשיו. שואלים כשיש סיבה.`,
        prepare: toRoom,
        skip: () => !curSuspect(),
        target: () => root.querySelector('[data-act=ask-open]') || root.querySelector('.dock'),
        leave: () => room.sheet && (closeSheet(), render()),
      },
      {
        // רק מראים. בלוח ריק אין מה להטיח, אז מדלגים
        title: '💥 מטיחים ראיה',
        text: 'מקישים על משפט מהגרסה, ובוחרים ראיה מהלוח שסותרת אותו. הטחה נכונה שוברת את הגרסה ולא עולה שאלה. רק הטחה שגויה (״לא קשור״) עולה שאלה אחת.',
        prepare: toRoom,
        skip: () => !view.pinned.length || !curSuspect()?.claims.length,
        target: () => root.querySelector('.line.ver.cur'),
        prefer: 'above',
        leave: () => room.sheet && (closeSheet(), render()),
      },
      {
        title: '🕵️ המטה',
        text: 'מרכז החקירה, משותף לשני הטלפונים: הלוח, רמזים כשנתקעים, והמעבר למערכה הבאה. פתחו אותו.',
        target: () => root.querySelector('.tabs [data-tab=panel]'),
        done: () => ui.tab === 'panel',
      },
      TALK_STEP,
    ],
  });

  const tick = () => tickTimers(root, clock.now(), render);
  setInterval(tick, 500);

  const env = { ctx, ui: ui.panel, rerender: render, view: () => view, notifier, openPanel, openTarget, onIntroClosed: checkSince };
  bindHold(root, (name) => panelAction(name, {}, env));
  bindHoldMirror(root, ctx);
  // לחיצה ארוכה על משפט או תשובה: דרך נוספת לסמן ללוח
  bindLongPress(root, '[data-long]', (el) => {
    const pin = el.querySelector('.mpin');
    if (!pin) return;
    sfx.buzz(30);
    if (pin.dataset.act === 'pin') sfx.soft();
    panelAction(pin.dataset.act, pin.dataset, env);
  });
  const locksOf = (v) => Object.fromEntries((v?.file?.documents || []).map((d) => [d.id, d.lock || null]));

  function openSource(ev) {
    const d = view.file.documents.find((d) => d.pin?.id === ev);
    if (d) return go('doc', d.id);
    for (const it of view.file.suspects) {
      for (let i = 0; i < it.transcript.length; i++) {
        const l = it.transcript[i];
        if (l.k === 'q' && l.pin?.id === ev) return go('suspect', it.id, { hl: 'q' + i });
        const c = l.k === 's' && l.claims.find((c) => c.pin?.id === ev);
        if (c) return go('suspect', it.id, { hl: c.id });
      }
    }
    toast('המקור לא זמין כרגע');
  }

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const d = el.dataset;
    switch (d.act) {
      case 'go':
        return go(d.tab, d.id || null);
      case 'tab':
        return goTab(d.tab);
      case 'up':
        return up();
      case 'result':
        return go(d.tab, d.id || null, { hl: d.k || null, mark: ui.q.trim() });
      case 'src':
        return openSource(d.ev);
      case 'unlock':
        return unlockAction(root, d, ctx);
      case 'key':
        return lockKey(root, d);
      case 'claim':
        // הקשה על משפט מהגרסה הנוכחית: "שמים ראיה על השולחן" מולו
        room.claim = d.claim;
        room.sheet = 'confront';
        room.ev = null;
        return render();
      case 'ask-open':
        room.sheet = 'ask';
        room.q = null;
        return render();
      case 'ask-pick':
        room.q = room.q === d.q ? null : d.q;
        return render();
      case 'ask':
        if (ctx.act({ a: 'ask', q: d.q })) {
          closeSheet();
          t.toBottom = true;
        }
        return render();
      case 'confront-open': {
        // מראים איפה מקישים: גוללים לגרסה הנוכחית ומהבהבים אותה
        toast('קודם בוחרים משפט: הקישו על משפט מהגרסה הנוכחית');
        const cur = root.querySelector('.line.ver.cur');
        cur?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
        cur?.classList.remove('nudge');
        void cur?.offsetWidth;
        cur?.classList.add('nudge');
        return;
      }
      case 'confront-pick':
        room.ev = room.ev === d.ev ? null : d.ev;
        return render();
      case 'confront':
        if (room.claim && ctx.act({ a: 'confront', suspect: ui.id, claim: room.claim, ev: d.ev })) {
          closeSheet();
          t.toBottom = true;
        }
        return render();
      case 'sheet-close':
      case 'confront-cancel':
        closeSheet();
        return render();
      case 'coach-replay':
        return coach.replay();
    }
    if (d.act === 'pin') sfx.soft();
    panelAction(d.act, d, env);
  });
  root.addEventListener('input', (e) => {
    if (!e.target.matches?.('[data-search]')) return;
    ui.q = e.target.value;
    render();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.matches?.('[data-lock-input]')) root.querySelector(`[data-act=unlock]`)?.click();
    else if (e.target.matches?.('[data-search]')) e.target.blur();
  });

  const logLen = (v) => v?.file?.suspects.reduce((n, s) => n + s.transcript.length, 0) || 0;

  // ההפסקה בין המערכות היא שכבה מעל אותו מסך: לא מאפסת את מה שפתוח
  const stage = (x) => (x.phase === 'interlude' ? 'play' : x.phase);

  return {
    update(v) {
      const prev = view;
      view = v;
      clock.sync(v);
      if (!prev) {
        const saved = store.get('sessionStorage', UI_KEY, null);
        if (saved?.gameId === v.gameId && saved.ui) {
          Object.assign(ui, { tab: TABS.includes(saved.ui.tab) ? saved.ui.tab : 'docs', id: saved.ui.id || null, q: saved.ui.q || '', last: { docs: null, suspects: null, ...(saved.ui.last || {}) } });
          Object.assign(ui.panel, fixPanelState(saved.ui.panel));
          restored = true;
          if (ui.tab === 'suspect' && ui.id && v.phase === 'play') ctx.act({ a: 'focus', suspect: ui.id }, { quiet: true });
        } else forgetScroll();
        router.init(route(), { tab: 'docs', id: null });
      } else if (prev.gameId !== v.gameId || stage(prev) !== stage(v)) {
        if (prev.gameId !== v.gameId) {
          Object.assign(ui.panel, newPanelState());
          ui.q = '';
          ui.last = { docs: null, suspects: null };
          forgetScroll();
          seen.reset();
        }
        ui.tab = 'docs';
        ui.id = null;
        room = { claim: null, sheet: null, ev: null, q: null };
        router.replace(route());
        t.enter = true;
      }
      // ביטול מעמוד הניהול: פריט שכבר דווח כנקרא יכול לחזור להיות חדש, אז מדווחים שוב
      if (prev && prev.gameId === v.gameId && (prev.undoSeq || 0) !== (v.undoSeq || 0)) seen.reset();
      if (v.phase === 'ended' && prev?.phase === 'play') sfx.drama();
      const b = (x) => x?.suspects.reduce((n, s) => n + s.breaks, 0) || 0;
      const bs = (x, sid) => x?.suspects.find((s) => s.id === sid)?.breaks || 0;
      if (prev && v.phase === 'play' && b(v) > b(prev)) {
        if (ui.tab === 'suspect' && bs(v, ui.id) > bs(prev, ui.id)) startBeat(ui.id);
        else sfx.crack();
      } else if (prev && b(v) < b(prev)) {
        // ביטול פעולה: אין מה לחגוג
        clearTimeout(beatTimer);
        beat = null;
      }
      // תשובה חדשה בתמליל (גם אחרי undo): נגללים אליה
      if (prev && ui.tab === 'suspect' && logLen(v) > logLen(prev)) t.toBottom = true;
      // הטחה שגויה: המחיר מוצג גם כהודעה בולטת, לא רק בתמליל
      if (prev && v.phase === 'play')
        for (const it of v.file.suspects) {
          const before = prev.file?.suspects.find((x) => x.id === it.id)?.transcript.length ?? it.transcript.length;
          const s = v.suspects.find((x) => x.id === it.id);
          for (const l of it.transcript.slice(before)) if (l.k === 'c' && l.r === 'miss' && s) toast(`✗ ${missCost(l, s)}`, 'err');
        }
      render();
      // נעילה: קוד שגוי מנער את השדה, קוד נכון חושף את המסמך
      if (prev && lockFx(root, locksOf(prev), locksOf(v)).includes(ui.id) && ui.tab === 'doc') {
        t.opened = ui.id;
        sfx.win();
        render();
        setTimeout(() => ((t.opened = null), render()), 1600);
      }
      notifier.update(v);
      feedWatch.update(v);
      checkSince();
      render(); // תגי ההתראות מתעדכנים אחרי notifier (בלי שינוי: לא נוגעים ב-DOM)
    },
  };
}
