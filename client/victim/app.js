// הטלפון של הקורבן: מסך בית של אנדרואיד, אפליקציות (הודעות, גלריה, פתקים), ומעליהן כלי החקירה (חיפוש ומטה החקירה).
import { esc, plural, cap99, markText, snippet, tts, sfx, toast, store, makeClock, makeNotifier, makeFeedWatch, makeSinceTracker, makeRouter, makeSeenTracker, renderKeepScroll, tickTimers, bindHold, bindLongPress, placeNotices, forgetScroll } from '../shared/util.js';
import { newPanelState, fixPanelState, panelHTML, panelAction, panelBadge, panelBack, lockFx, unlockBurst, lobbyHTML, overlayHTML, endingHTML, draftSync, introPending, bindHoldMirror, pinButton, miniPin, lockHTML, lockKey, unlockAction } from '../shared/panel.js';
import { IC, APPS } from '../shared/icons.js';
import { makeCoach, TALK_STEP } from '../shared/coach.js';

const PARENT = { chat: 'chats', photo: 'gallery', note: 'notes' };
const SCREENS = ['home', 'chats', 'chat', 'gallery', 'photo', 'notes', 'note', 'search', 'panel'];
// חיפוש ומטה החקירה הם כלי חקירה, לא חלק מהטלפון של הקורבן: נראים אחרת, ו"חזרה" מהם מחזירה למסך הקודם
const TOOLS = ['search', 'panel'];
const UI_KEY = 'lc:ui:victim';
const NOTE_COLORS = 5;
const AV_COLORS = ['#5b8def', '#e0795f', '#52a67a', '#a56cc1', '#d19a2e', '#3aa6b9', '#c9647d'];

/** מספר יציב ממחרוזת: לצבעים ולגלי קול שנראים אותו דבר בכל רינדור */
function hash(s) {
  let h = 7;
  for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}
const avColor = (key, color) => color || AV_COLORS[hash(key) % AV_COLORS.length];
/** אות ראשונה לעיגול של שולח בקבוצה */
const initial = (name) => [...String(name || '?').trim()][0] || '?';

export function mount(root, ctx) {
  let view = null;
  const clock = makeClock();
  const ui = { screen: 'home', id: null, q: '', filter: 'all', panel: newPanelState() };
  // מצב זמני של המסך הנוכחי: מה היה חדש כשנכנסנו, לאן לגלול, מה להדגיש
  let t = { enter: true, fresh: new Set(), hl: null, mark: '', toBottom: false, opened: null };
  const transcripts = {};
  let playing = null;
  let restored = false;
  let recents = false; // מסך "אפליקציות פתוחות"
  let delTip = null; // הסבר קטן על הודעה שנמחקה (המפתח שלה)
  let delTimer = 0;
  let navDir = 'push'; // כיוון המעבר בין מסכים, לאנימציה
  let lastKey = null;

  const seen = makeSeenTracker((ids) => ctx.act({ a: 'seen', ids }, { quiet: true }));
  const feedWatch = makeFeedWatch('victim');
  /** פתיחת יעד של התראה או של שורה ב״חדש מאז״ */
  function openTarget(open) {
    if (open.app === 'chat') go('chat', open.id);
    else if (open.app === 'gallery') go(open.id ? 'photo' : 'gallery', open.id);
    else if (open.app === 'note') go(open.id ? 'note' : 'notes', open.id);
    else if (open.app === 'panel') openPanel(open.tab);
  }
  // מה גלוי עכשיו בטלפון הזה, לרשימת ״חדש מאז שהחזקתם את הטלפון הזה״
  const since = makeSinceTracker('victim', (v) => {
    const out = [];
    for (const c of v.phone.chats) {
      if (c.lock) continue;
      for (const m of c.messages)
        if (m.kind !== 'system' && m.kind !== 'deleted') out.push({ key: `m:${m.key}`, group: `c:${c.id}`, icon: '💬', label: c.name, unit: ['הודעה חדשה אחת', 'הודעות חדשות'], open: { app: 'chat', id: c.id } });
    }
    for (const g of v.phone.gallery) if (!g.lock && !g.gone) out.push({ key: `g:${g.key}`, group: `g:${g.id}`, icon: '🖼️', label: g.title, open: { app: 'gallery', id: g.id } });
    for (const n of v.phone.notes) if (!n.lock && !n.gone) out.push({ key: `n:${n.key}`, group: `n:${n.id}`, icon: '📝', label: n.title, open: { app: 'note', id: n.id } });
    return out;
  });
  function checkSince() {
    if (!view) return;
    const rows = since.update(view, !introPending(view) && !view.paused && document.visibilityState !== 'hidden');
    if (rows) (ui.panel.since = rows), render();
  }
  const notifier = makeNotifier(
    'victim',
    openTarget,
    {
      // כרטיס פתיחת המערכה (או רשימת ״חדש מאז״) פתוח: הבאנרים מחכים עד שסוגרים אותו
      hold: () => introPending(view) || !!ui.panel.since,
      // הפריט שההתראה מכריזה עליו כבר פתוח: אין צורך בבאנר
      here: (n) => !!n.open?.id && ((n.open.app === 'chat' && ui.screen === 'chat') || (n.open.app === 'gallery' && ui.screen === 'photo') || (n.open.app === 'note' && ui.screen === 'note')) && ui.id === n.open.id,
      // בזמן ההדרכה ההתראות לא קופצות מעל המסך
      quiet: () => !!coach?.active,
      // המטה כבר פתוח: מחליפים לשונית במקום באנר שמכסה אותה
      intercept(n) {
        if (n.open?.app !== 'panel' || ui.screen !== 'panel' || view?.phase !== 'play' || ui.panel.proofSheet) return false;
        if (n.open.tab) ui.panel.tab = n.open.tab;
        toast(`${n.icon || '🔔'} ${n.title}`);
        render();
        return true;
      },
    },
  );
  const route = () => ({ screen: ui.screen, id: ui.id });
  const router = makeRouter(
    (r) => ((navDir = 'pop'), show(r.screen, r.id)),
    () => {
      if (recents) return (recents = false), render(), true;
      if (panelBack(ui.panel)) return render(), true;
      return false;
    },
  );

  function show(screen, id = null, extra = {}) {
    tts.stop();
    playing = null;
    recents = false;
    ui.screen = SCREENS.includes(screen) ? screen : 'home';
    ui.id = id;
    t = { enter: true, fresh: new Set(), hl: null, mark: '', toBottom: false, opened: null, ...extra };
    render();
  }
  function go(screen, id = null, extra = {}) {
    navDir = 'push';
    router.go({ screen, id });
    show(screen, id, extra);
  }
  /** "חזרה": קודם סוגרים מה שפתוח מעל המסך, אחר כך עולים רמה (או חוזרים למסך הקודם, מכלי החקירה) */
  function up() {
    if (recents) return (recents = false), render();
    if (panelBack(ui.panel)) return render();
    if (ui.screen === 'home') return;
    navDir = 'pop';
    if (TOOLS.includes(ui.screen) && router.back()) return;
    const r = { screen: PARENT[ui.screen] || 'home', id: null };
    if (!router.up(r)) show(r.screen, null);
  }
  function openPanel(tab) {
    if (tab) ui.panel.tab = tab;
    if (ui.screen === 'panel') render();
    else go('panel');
  }

  const tx = (s) => markText(s, t.mark);
  // שורת מצב של טלפון אמיתי: השעון קפוא על ההודעה האחרונה שהייתה בטלפון. שעון המשחק והמערכה מוצגים במטה החקירה
  function frozen() {
    let best = null;
    for (const c of view.phone.chats)
      for (const m of c.messages) if (!m.late && m.time && m.kind !== 'system' && (!best || m.day > best.day || (m.day === best.day && m.time > best.time))) best = m;
    return best;
  }
  const statusBar = () =>
    `<div class="statusbar" aria-hidden="true"><span class="sb-time">${esc(frozen()?.time || '')}</span><span class="sb-icons">${IC.wifi}${IC.signal}<span class="sb-pct">23%</span><i class="sb-bat"><b></b></i></span></div>`;
  const backBtn = () => `<button class="back" data-act="up" aria-label="חזרה">${IC.back}</button>`;
  /** כותרת של אפליקציה בטלפון. big: כותרת ראשית של האפליקציה (בלי חץ חזרה, כמו באפליקציה אמיתית) */
  const appbar = (title, sub, { big = false, lead = '', actions = '' } = {}) =>
    `<header class="appbar ${big ? 'big' : ''}">${big ? '' : backBtn()}${lead}<div class="appbar-title"><b dir="auto">${esc(title)}</b>${sub ? `<small dir="auto">${esc(sub)}</small>` : ''}</div>${actions}</header>`;
  /** כותרת של כלי חקירה (חיפוש, המטה) */
  const toolbar = (icon, title) => `<header class="appbar tool">${backBtn()}<div class="appbar-title"><b>${icon} ${esc(title)}</b><small>כלי חקירה</small></div></header>`;
  const inert = (icon, label) => `<button class="bar-btn" data-act="inert" aria-label="${label}">${icon}</button>`;

  // תגים סופרים רק מה שהגיע במהלך המשחק. מה שהיה בטלפון מההתחלה ועוד לא נקרא מסומן בנקודה ברשימות
  const arrived = (c) => c.messages.filter((m) => m.isNew && m.late).length;
  const counts = (p) => ({
    chats: p.chats.reduce((n, c) => n + arrived(c), 0),
    gallery: p.gallery.filter((g) => g.isNew && g.late).length,
    notes: p.notes.filter((n) => n.isNew && n.late).length,
    panel: panelBadge(view, notifier),
  });
  // נקודת התראה (כמו באנדרואיד) כשיש חומר שעוד לא נפתח, גם אם לא הגיע עכשיו
  const dots = (p) => ({
    chats: p.chats.some((c) => c.unread),
    gallery: p.gallery.some((g) => g.isNew),
    notes: p.notes.some((n) => n.isNew),
  });
  const badge = (n, dot = false) => (n ? `<i class="badge">${typeof n === 'number' ? cap99(n) : n}</i>` : dot ? '<i class="ndot" aria-label="יש חומר שלא נפתח"></i>' : '');

  /** הסרגל התחתון: מקשי המערכת של הטלפון (חזרה, בית, אפליקציות), ולצידם תווית כלי החקירה */
  function sysbar(p) {
    const c = counts(p);
    const kit = (screen, icon, label, n) =>
      `<button class="${ui.screen === screen ? 'sel' : ''}" data-act="go" data-screen="${screen}" ${ui.screen === screen ? 'aria-current="page"' : ''}><span class="kit-icon">${icon}${badge(n)}</span><span>${label}</span></button>`;
    return `<nav class="sysbar" aria-label="ניווט">
      <div class="sys-keys">
        <button class="sys" data-act="up" aria-label="חזרה" ${ui.screen === 'home' && !recents ? 'data-dim' : ''}>${IC.sysBack}</button>
        <button class="sys" data-act="home" aria-label="מסך הבית">${IC.sysHome}</button>
        <button class="sys" data-act="recents" aria-label="אפליקציות פתוחות" aria-pressed="${recents}">${IC.sysRecents}</button>
      </div>
      <div class="kit" role="group" aria-label="כלי חקירה">${kit('search', IC.search, 'חיפוש', 0)}${kit('panel', IC.detective, 'המטה', c.panel)}</div>
    </nav>`;
  }

  const APP_LIST = [
    ['chats', 'messages', 'הודעות'],
    ['gallery', 'gallery', 'גלריה'],
    ['notes', 'notes', 'פתקים'],
  ];

  function home(p) {
    const c = counts(p);
    const d = dots(p);
    const app = (screen, icon, label) =>
      `<button class="app" data-act="go" data-screen="${screen}"><span class="app-icon">${APPS[icon]()}${badge(c[screen], d[screen])}</span><span class="app-name">${label}</span></button>`;
    const deco = (icon, label) => `<button class="app deco" data-act="inert-app"><span class="app-icon">${APPS[icon]()}</span><span class="app-name">${label}</span></button>`;
    const f = frozen();
    return `<div class="vscreen app-home" style="${p.wallpaper ? `--wall:${esc(p.wallpaper)}` : ''}">${statusBar()}<div class="home">
      <div class="ev-tag" dir="auto"><i aria-hidden="true"></i>הטלפון של ${esc(p.owner)}</div>
      <div class="glance"><div class="home-clock">${esc(f?.time || '')}</div><div class="home-day" dir="auto">${esc(f ? view.dayLabels[f.day] || '' : '')}</div></div>
      <div class="home-grid">${deco('phone', 'טלפון')}${deco('camera', 'מצלמה')}${deco('clock', 'שעון')}${deco('settings', 'הגדרות')}</div>
      <button class="home-search" data-act="go" data-screen="search">${IC.search}<span>חיפוש בטלפון</span></button>
      <div class="dock">${APP_LIST.map(([s, i, l]) => app(s, i, l)).join('')}</div>
    </div></div>`;
  }

  /** "אפליקציות פתוחות": מעבר מהיר בין שלוש האפליקציות, כמו כפתור הריבוע באנדרואיד */
  function recentsHTML(p) {
    const c = counts(p);
    const d = dots(p);
    const cur = PARENT[ui.screen] || ui.screen;
    const info = {
      chats: plural(p.chats.length, 'שיחה אחת', 'שיחות'),
      gallery: plural(p.gallery.filter((g) => !g.gone).length, 'פריט אחד', 'פריטים'),
      notes: plural(p.notes.length, 'פתק אחד', 'פתקים'),
    };
    return `<div class="recents" data-act="recents-close"><div class="recents-title">אפליקציות פתוחות</div><div class="rc-cards">${APP_LIST.map(
      ([s, i, l]) =>
        `<button class="rc-card ${cur === s ? 'cur' : ''}" data-act="go" data-screen="${s}"><span class="app-icon">${APPS[i]()}${badge(c[s], d[s])}</span><b>${l}</b><small>${info[s]}</small></button>`,
    ).join('')}</div></div>`;
  }

  const avatar = (c, cls = '') => `<span class="avatar ${cls}" style="--av:${esc(avColor(c.id, c.color))}">${esc(c.emoji)}</span>`;

  function chats(p) {
    const f = ui.filter;
    const all = [...p.chats].sort((a, b) => (arrived(b) > 0) - (arrived(a) > 0));
    const list = all.filter((c) => (f === 'unread' ? c.unread || arrived(c) : f === 'groups' ? c.type === 'group' : true));
    const nUnread = all.filter((c) => c.unread || arrived(c)).length;
    const chip = (id, label) => `<button class="fchip ${f === id ? 'sel' : ''}" data-act="chat-filter" data-f="${id}" aria-pressed="${f === id}">${label}</button>`;
    const rows = list
      .map((c) => {
        const last = c.messages.at(-1);
        let prev = '';
        let pre = '';
        if (c.lock) pre = `<i class="pv-ic">${IC.lock}</i>`, (prev = 'שיחה נעולה');
        else if (last) {
          if (last.kind === 'deleted') pre = `<i class="pv-ic">${IC.ban}</i>`, (prev = 'הודעה זו נמחקה');
          else if (last.kind === 'voice') pre = `<i class="pv-ic">${IC.mic}</i>`, (prev = `הודעה קולית${last.duration ? ` (${last.duration})` : ''}`);
          else if (last.image) pre = `<i class="pv-ic">${IC.camera}</i>`, (prev = last.text || 'תמונה');
          else prev = last.text || '';
          if (last.me && last.kind !== 'deleted' && last.kind !== 'system') pre = `<i class="pv-ic ticks">${IC.ticks}</i>` + pre;
          else if (c.type === 'group' && !last.me && last.name && last.kind !== 'system') prev = `${last.name}: ${prev}`;
        }
        const n = arrived(c);
        const un = n || c.unread;
        return `<button class="chat-row ${un ? 'unread' : ''}" data-act="go" data-screen="chat" data-id="${esc(c.id)}">
          ${avatar(c)}
          <span class="chat-row-main"><span class="cr-top"><b dir="auto">${esc(c.name)}</b><small class="cr-time">${esc(last?.time || '')}</small></span>
          <span class="cr-bot"><small class="cr-prev">${pre}<span dir="auto">${esc(prev)}</span></small>${n ? `<i class="badge" data-arrived>${cap99(n)}</i>` : c.unread ? '<i class="dot" data-unread aria-label="עוד לא נקרא"></i>' : ''}</span></span>
        </button>`;
      })
      .join('');
    return `<div class="vscreen app-chats">${statusBar()}${appbar('הודעות', '', { big: true, actions: `<button class="bar-btn" data-act="go" data-screen="search" aria-label="חיפוש">${IC.search}</button>${inert(IC.more, 'עוד')}` })}
      <div class="fchips">${chip('all', 'הכול')}${chip('unread', `לא נקראו${nUnread ? ` ${nUnread}` : ''}`)}${chip('groups', 'קבוצות')}</div>
      <div class="list" data-scroll>${rows || '<div class="empty">אין שיחות בסינון הזה.</div>'}</div></div>`;
  }

  /** גל קול: עמודות בגבהים קבועים לכל הודעה */
  function wave(id) {
    let h = hash(id);
    let out = '';
    for (let i = 0; i < 30; i++) {
      h = (h * 1103515245 + 12345) >>> 0;
      out += `<i style="height:${18 + ((h >>> 16) % 80)}%"></i>`;
    }
    return `<span class="wave" aria-hidden="true">${out}</span>`;
  }

  function bubble(m, group, quiet, first) {
    if (m.kind === 'system') return `<div class="daysep sys" data-k="${esc(m.key)}"><span dir="auto">${tx(m.text)}</span></div>`;
    let inner = '';
    let cls = '';
    if (m.kind === 'deleted')
      inner = `<button class="deleted" data-act="deleted-info" data-k="${esc(m.key)}" aria-expanded="${delTip === m.key}">${IC.ban}<span>הודעה זו נמחקה</span></button><i class="tsp"></i>${
        delTip === m.key ? `<span class="del-tip" role="status" data-del-tip>ההודעה נמחקה לפני שהטלפון הגיע אליכם, ואי אפשר לקרוא אותה. אם היא תשוחזר, היא תופיע כאן.</span>` : ''
      }`;
    else {
      if (m.recovered) inner += `<span class="recovered">♻️ הודעה מחוקה ששוחזרה</span>`;
      if (m.image) {
        cls += ' has-img';
        inner += `<div class="msg-img" style="background:${esc(m.image.bg || '#ddd')}">${m.image.svg || `<span>${esc(m.image.emoji || '🖼️')}</span>`}</div>${m.image.caption ? `<small class="img-cap" dir="auto">${tx(m.image.caption)}</small>` : ''}`;
      }
      if (m.kind === 'voice') {
        const open = transcripts[m.id] || (t.mark && m.transcript);
        const on = playing === m.id;
        cls += ' has-voice';
        inner += `<div class="voice ${on ? 'playing' : ''}"><span class="v-av" style="--av:${esc(avColor(m.name || 'me', m.color))}">${esc(initial(m.me ? view.phone.owner : m.name))}<i>${IC.mic}</i></span><button class="voice-play" data-act="voice" data-id="${esc(m.id)}" aria-label="${on ? 'עצירה' : 'השמעת ההודעה הקולית'}">${on ? IC.stop : IC.play}</button><span class="v-mid">${wave(m.id)}<small>${esc(m.duration || '')}</small></span>${on ? '<span class="v-speed">×1</span>' : ''}</div>
          ${open ? `<div class="transcript" dir="auto"><small>תמלול</small>${tx(m.transcript)}</div>` : `<button class="linkbtn" data-act="transcript" data-id="${esc(m.id)}">לקרוא תמלול</button>`}`;
      }
      if (m.text) inner += `<span class="txt" dir="auto">${tx(m.text)}</span><i class="tsp"></i>`;
    }
    const fresh = !quiet && (m.isNew || t.fresh.has(m.key));
    // בקבוצה: עיגול עם האות הראשונה של השולח, ליד ההודעה הראשונה ברצף
    const av = group && !m.me ? (first ? `<span class="m-av" style="--av:${esc(avColor(m.name, m.color))}" aria-hidden="true">${esc(initial(m.name))}</span>` : '<span class="m-av none"></span>') : '';
    return `<div class="msg ${m.me ? 'me' : 'them'} ${first ? 'first' : ''} ${fresh ? 'new' : ''} ${m.pin?.pinned ? 'pinned' : ''} ${t.hl === m.key ? 'hl' : ''}" data-k="${esc(m.key)}" ${m.pin ? 'data-long' : ''} ${m.isNew ? `data-newkey="${esc(m.key)}"` : ''}>
      ${av}<div class="bubble${cls}">${group && !m.me && first ? `<b class="sender" style="color:${esc(avColor(m.name, m.color))}" dir="auto">${esc(m.name)}</b>` : ''}${inner}<time>${m.pin?.pinned ? '<i class="onboard" aria-label="על הלוח">📌</i>' : ''}${esc(m.time)}${m.me && m.kind !== 'deleted' ? `<i class="ticks" aria-hidden="true">${IC.ticks}</i>` : ''}</time></div>
      ${miniPin(m.pin)}
    </div>`;
  }

  function chat(p) {
    const c = p.chats.find((x) => x.id === ui.id);
    if (!c) return (ui.screen = 'chats'), (ui.id = null), chats(p);
    // שיחה פרטית: שורת "התחברות אחרונה" לפי ההודעה האחרונה של הצד השני
    const theirs = c.type !== 'group' && !c.lock ? c.messages.findLast((m) => !m.me && m.kind !== 'system' && m.time) : null;
    const sub = c.sub || (theirs ? `התחברות אחרונה ${view.dayLabels[theirs.day] || ''} · ${theirs.time}` : '');
    const head = `${statusBar()}${appbar(c.name, sub, { lead: avatar(c, 'small'), actions: `${inert(IC.video, 'שיחת וידאו')}${inert(IC.phone, 'שיחה קולית')}` })}`;
    if (c.lock) return `<div class="vscreen app-chat">${head}<div class="chat locked" data-scroll>${lockHTML(c.id, c.lock, clock.now())}</div></div>`;
    if (t.enter) t.fresh = new Set(c.messages.filter((m) => m.isNew).map((m) => m.key));
    const isFresh = (m) => m.isNew || t.fresh.has(m.key);
    // צ'אט שכולו חדש (פתיחה ראשונה): בלי מפריד ובלי הדגשות, פשוט קוראים מההתחלה
    const quiet = c.messages.every((m) => isFresh(m) || m.kind === 'deleted' || m.kind === 'system');
    let day = -1;
    let sep = quiet;
    let who = null;
    const body = c.messages
      .map((m) => {
        let pre = '';
        if (m.day !== day) {
          // שני ימים רצופים עם אותה תווית: בלי מפריד נוסף
          if (day === -1 || (view.dayLabels[m.day] || '') !== (view.dayLabels[day] || '')) pre = `<div class="daysep"><span>${esc(view.dayLabels[m.day] || '')}</span></div>`;
          day = m.day;
        }
        if (!sep && isFresh(m)) {
          sep = true;
          pre += `<div class="newsep" data-newsep><span>הודעות חדשות</span></div>`;
        }
        const w = m.kind === 'system' ? null : m.me ? '*me' : m.name || '*them';
        const first = pre !== '' || w !== who;
        who = w;
        return pre + bubble(m, c.type === 'group', quiet, first);
      })
      .join('');
    // רמז חד-פעמי, עד שמסמנים משהו מהטלפון הזה
    const coach = view.pinned.some((x) => x.owner === 'victim') ? '' : '<div class="coach" data-coach>💡 הקישו על 📌 או לחצו לחיצה ארוכה על הודעה כדי לסמן אותה ללוח</div>';
    return `<div class="vscreen app-chat">${head}<div class="chat ${t.opened === c.id ? 'just-open' : ''}" data-scroll>${t.opened === c.id ? unlockBurst() : ''}${body || '<div class="empty">אין הודעות.</div>'}</div>${coach}
      <button class="composer" data-act="composer" aria-label="אי אפשר לכתוב: הטלפון במצב ראיות"><span class="c-field">${IC.emoji}<em>הודעה</em>${IC.clip}${IC.camera}</span><i class="c-mic" aria-hidden="true">${IC.mic}</i></button></div>`;
  }

  const art = (g, cls) => `<div class="${cls}" style="background:${esc(g.bg || '#ddd')}">${g.svg || `<span>${esc(g.emoji || '🖼️')}</span>`}</div>`;
  function thumb(g) {
    if (g.gone) return `<div class="thumb locked" data-id="${esc(g.id)}">${IC.trash}<small>קובץ מחוק</small></div>`;
    if (g.lock) return `<button class="thumb locked" data-act="go" data-screen="photo" data-id="${esc(g.id)}" aria-label="פריט נעול">${IC.lock}<small>נעול</small></button>`;
    return `<button class="thumb" data-act="go" data-screen="photo" data-id="${esc(g.id)}" style="background:${esc(g.bg || '#ddd')}" aria-label="${esc(g.title)}">${g.svg || `<span>${esc(g.emoji || '🖼️')}</span>`}<small>${esc(g.time)}</small>${g.isNew ? '<i class="dot"></i>' : ''}${g.pin?.pinned ? '<i class="tpin">📌</i>' : ''}</button>`;
  }

  function gallery(p) {
    const normal = p.gallery.filter((g) => !g.deleted);
    const del = p.gallery.filter((g) => g.deleted);
    // קיבוץ לפי תווית היום, כמו באפליקציית תמונות. החדש למעלה
    const groups = [];
    for (const g of [...normal].sort((a, b) => b.day - a.day || String(b.time).localeCompare(String(a.time)))) {
      const label = view.dayLabels[g.day] || '';
      if (groups.at(-1)?.label === label) groups.at(-1).items.push(g);
      else groups.push({ label, items: [g] });
    }
    return `<div class="vscreen app-gallery">${statusBar()}${appbar('גלריה', plural(normal.length, 'פריט אחד', 'פריטים'), { big: true, actions: inert(IC.more, 'עוד') })}<div class="gallery" data-scroll>
      ${groups.map((gr) => `<h4 dir="auto">${esc(gr.label)}</h4><div class="grid">${gr.items.map(thumb).join('')}</div>`).join('') || '<div class="empty">אין תמונות.</div>'}
      ${del.length ? `<h4 class="trash">${IC.trash}נמחקו לאחרונה</h4><div class="grid">${del.map(thumb).join('')}</div>` : ''}
    </div></div>`;
  }

  function photo(p) {
    const g = p.gallery.find((x) => x.id === ui.id && !x.gone);
    if (!g) return (ui.screen = 'gallery'), (ui.id = null), gallery(p);
    if (g.lock) return `<div class="vscreen app-photo">${statusBar()}${appbar('פריט נעול', '')}<div class="photo locked" data-scroll>${lockHTML(g.id, g.lock, clock.now())}</div></div>`;
    if (g.isNew) seen.add([g.key]);
    return `<div class="vscreen app-photo">${statusBar()}${appbar(g.title, `${view.dayLabels[g.day] || ''} · ${g.time}`)}<div class="photo ${t.opened === g.id ? 'just-open' : ''}" data-scroll>${t.opened === g.id ? unlockBurst() : ''}
      ${art(g, 'photo-img')}
      ${g.caption ? `<p class="photo-cap" dir="auto">${tx(g.caption)}</p>` : ''}
      <dl class="photo-info"><dt>פרטים</dt><dd dir="auto">${esc(g.title)}</dd><dd dir="auto">${esc(view.dayLabels[g.day] || '')} · ${esc(g.time)}</dd></dl>
    </div><div class="actbar">${pinButton(g.pin)}</div></div>`;
  }

  function notes(p) {
    return `<div class="vscreen app-notes">${statusBar()}${appbar('פתקים', plural(p.notes.length, 'פתק אחד', 'פתקים'), { big: true, actions: inert(IC.more, 'עוד') })}<div class="notes" data-scroll><div class="note-grid">${p.notes
      .map(
        (n, i) =>
          n.gone
            ? `<div class="note-row nc${i % NOTE_COLORS} locked"><b>פתק מחוק</b><span class="note-lock">${IC.trash}<span>נמחק</span></span><small><span dir="auto">${esc(n.time)}</span></small></div>`
            : `<button class="note-row nc${i % NOTE_COLORS} ${n.lock ? 'locked' : ''}" data-act="go" data-screen="note" data-id="${esc(n.id)}"><b dir="auto">${esc(n.title)}</b>${
            n.lock ? `<span class="note-lock">${IC.lock}<span>נעול</span></span>` : `<span class="note-prev" dir="auto">${esc(n.body.slice(0, 160))}</span>`
          }<small><span dir="auto">${esc(n.time)}</span>${n.isNew ? '<i class="dot"></i>' : ''}${n.pin?.pinned ? '<i class="tpin">📌</i>' : ''}</small></button>`,
      )
      .join('')}</div>${p.notes.length ? '' : '<div class="empty">אין פתקים.</div>'}</div></div>`;
  }

  function note(p) {
    const i = p.notes.findIndex((x) => x.id === ui.id);
    const n = p.notes[i];
    if (!n || n.gone) return (ui.screen = 'notes'), (ui.id = null), notes(p);
    if (n.lock) return `<div class="vscreen app-note nc${i % NOTE_COLORS}">${statusBar()}${appbar(n.title, 'פתק נעול')}<div class="note locked" data-scroll>${lockHTML(n.id, n.lock, clock.now())}</div></div>`;
    if (n.isNew) seen.add([n.key]);
    return `<div class="vscreen app-note nc${i % NOTE_COLORS}">${statusBar()}${appbar('פתקים', '')}<div class="note ${t.opened === n.id ? 'just-open' : ''}" data-scroll>${t.opened === n.id ? unlockBurst() : ''}<h2 dir="auto">${esc(n.title)}</h2><small>${n.time ? `נערך: ${esc(n.time)}` : ''}</small><p dir="auto">${tx(n.body)}</p></div><div class="actbar">${pinButton(n.pin)}</div></div>`;
  }

  function searchResults(p) {
    const q = ui.q.trim();
    if (q.length < 2) return `<div class="empty"><span class="empty-icon">🔎</span>מחפשים בכל ההודעות, הפתקים והתמונות שפתוחים בטלפון הזה.<br>הקלידו לפחות שתי אותיות.</div>`;
    const out = [];
    const push = (icon, where, text, screen, id, k) => {
      const sn = snippet(text, q);
      if (sn && out.length < 60) out.push(`<button class="res-row" data-act="result" data-screen="${screen}" data-id="${esc(id)}" data-k="${esc(k || '')}"><span class="res-icon">${icon}</span><span class="res-main"><small dir="auto">${esc(where)}</small><span dir="auto">${sn}</span></span></button>`);
    };
    for (const c of p.chats) {
      if (c.lock) continue;
      for (const m of c.messages) {
        if (m.kind === 'deleted') continue;
        const who = m.me ? 'אני' : m.name;
        const where = `${c.name}${who && c.type === 'group' ? ' · ' + who : ''} · ${m.time || ''}`;
        for (const part of [m.text, m.transcript, m.image?.caption]) if (part) push('💬', where, part, 'chat', c.id, m.key);
      }
    }
    for (const n of p.notes) {
      if (n.lock || n.gone) continue;
      if (snippet(n.body, q)) push('📝', `פתק · ${n.title}`, n.body, 'note', n.id);
      else push('📝', 'פתק', n.title, 'note', n.id);
    }
    for (const g of p.gallery) {
      if (g.lock || g.gone) continue;
      if (snippet(g.caption, q)) push('🖼️', `גלריה · ${g.title}`, g.caption, 'photo', g.id);
      else push('🖼️', 'גלריה', g.title, 'photo', g.id);
    }
    if (!out.length) return '<div class="empty">לא נמצא כלום. זכרו שהטלפון השני רואה דברים אחרים.</div>';
    return `<div class="res-count">${out.length >= 60 ? 'מוצגות 60 התוצאות הראשונות' : plural(out.length, 'תוצאה אחת', 'תוצאות')}</div>${out.join('')}`;
  }

  function search(p) {
    return `<div class="vscreen tool">${toolbar('🔎', 'חיפוש')}<div class="searchbar"><input type="search" class="search-input" data-keep="search" data-search dir="auto" placeholder="חיפוש בהודעות, בפתקים ובגלריה" aria-label="חיפוש" value="${esc(ui.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="list results" data-scroll><div data-dyn="results">${searchResults(p)}</div></div></div>`;
  }

  function render() {
    if (!view) return;
    // אשף ההאשמה פתוח בטלפון הזה: הטלפון השני והטלוויזיה רואים שמנסחים
    draftSync(ctx, view, ui.screen === 'panel' && ui.panel.tab === 'act', ui.panel);
    let html;
    let key = ui.screen + ':' + (ui.id || '');
    const opts = {};
    if (view.phase === 'lobby') (html = lobbyHTML(view)), (key = 'lobby');
    else if (view.phase === 'ended') (html = endingHTML(view, ui.panel)), (key = 'ended');
    else {
      const p = view.phone;
      if (ui.screen === 'home') html = home(p);
      else if (ui.screen === 'chats') html = chats(p);
      else if (ui.screen === 'chat') (html = chat(p)), (opts.bottom = true);
      else if (ui.screen === 'gallery') html = gallery(p);
      else if (ui.screen === 'photo') html = photo(p);
      else if (ui.screen === 'notes') html = notes(p);
      else if (ui.screen === 'note') html = note(p);
      else if (ui.screen === 'search') html = search(p);
      else html = `<div class="vscreen tool">${toolbar('🕵️', 'מטה החקירה')}<div class="panel" data-scroll>${panelHTML(view, ui.panel, { notifier })}</div></div>`;
      if (recents) html += recentsHTML(p);
      html += sysbar(p) + overlayHTML(view, ui.panel);
      key = ui.screen + ':' + (ui.id || '');
      if (t.enter) {
        // כניסה למסך: קודם להדגשה מהחיפוש / מהלוח, אחר כך להודעה החדשה הראשונה
        if (t.hl) opts.anchor = `[data-k="${CSS.escape(t.hl)}"]`;
        else if (t.mark) opts.anchor = 'mark.hit';
        else if (ui.screen === 'chat' && t.fresh.size) opts.anchor = '[data-newsep], [data-newkey]';
      }
    }
    const firstPaint = restored;
    restored = false;
    const replaced = renderKeepScroll(root, `<div class="phone victim">${html}</div>`, key, firstPaint ? { bottom: opts.bottom } : opts);
    t.enter = false;
    placeNotices(root);
    if (replaced) {
      // מעבר בין מסכים: המסך החדש נכנס מהצד (קדימה) או חוזר (אחורה)
      if (lastKey !== null && lastKey !== key) root.querySelector('.vscreen')?.classList.add(navDir === 'pop' ? 'pop-in' : 'push-in');
      lastKey = key;
      seen.observe(root);
      tick();
    }
    store.set('sessionStorage', UI_KEY, { gameId: view.gameId, ui });
    coach.sync(view);
    notifier.sweep();
  }

  // ---------- הדרכה בתחילת המערכה הראשונה ----------
  const myPins = (v) => v.pinned.filter((x) => x.owner === 'victim').length;
  const openChat = () => view.phone.chats.find((c) => !c.lock);
  let coachMsg = null;
  /** הודעה שאפשר לסמן ונראית כולה במסך. נשארים עם אותה הודעה כל עוד היא על המסך */
  function visibleMsg() {
    const box = root.querySelector('.chat[data-scroll]');
    if (!box) return null;
    const b = box.getBoundingClientRect();
    const inside = (el) => {
      const r = el.getBoundingClientRect();
      return el.isConnected && r.height && r.top >= b.top + 4 && r.bottom <= b.bottom - 4;
    };
    if (coachMsg && inside(coachMsg)) return coachMsg;
    const all = [...box.querySelectorAll('.msg[data-long]')].filter(inside);
    coachMsg = all.filter((el) => !el.classList.contains('pinned')).at(-1) || all.at(-1) || null;
    return coachMsg;
  }
  const coach = makeCoach({
    role: 'victim',
    root,
    steps: [
      {
        title: '📱 הטלפון של הקורבן',
        text: 'קוראים כאן הודעות, תמונות ופתקים. אי אפשר לכתוב, רק לחקור.',
        prepare: () => ui.screen !== 'home' && go('home'),
        target: () => root.querySelector('.home .dock'),
      },
      {
        title: '💬 פותחים צ׳אט',
        text: () => (ui.screen === 'chats' ? 'בחרו שיחה מהרשימה.' : 'הקישו על ״הודעות״ ובחרו שיחה.'),
        prepare: () => !['home', 'chats'].includes(ui.screen) && go('home'),
        skip: () => !openChat(),
        target: () =>
          ui.screen === 'chats'
            ? root.querySelector(`.chat-row[data-id="${CSS.escape(openChat().id)}"]`) || root.querySelector('.chat-row')
            : root.querySelector('.dock [data-screen=chats]'),
        done: () => ui.screen === 'chat',
      },
      {
        title: '📌 מסמנים ללוח',
        text: 'לחיצה ארוכה על הודעה, או הקשה על 📌 לידה. מה שמסמנים מופיע בטלוויזיה ובטלפון השני.',
        prepare: () => {
          coachMsg = null;
          const c = view.phone.chats.find((x) => x.id === ui.id);
          if (ui.screen !== 'chat' || !c || c.lock) openChat() && go('chat', openChat().id);
        },
        skip: () => !openChat(),
        target: () => {
          const m = visibleMsg();
          return m && [m.querySelector('.bubble'), m.querySelector('.mpin')];
        },
        start: myPins,
        done: (v, n) => myPins(v) > n,
      },
      {
        title: '🕵️ המטה',
        text: 'מרכז החקירה, משותף לשני הטלפונים: הלוח, רמזים כשנתקעים, והמעבר למערכה הבאה. 🔎 חיפוש מוצא טקסט בכל החומר. פתחו את המטה.',
        target: () => root.querySelector('.sysbar .kit'),
        done: () => ui.screen === 'panel',
      },
      TALK_STEP,
    ],
  });

  const tick = () => tickTimers(root, clock.now(), render);
  setInterval(tick, 500);

  const env = { ctx, ui: ui.panel, rerender: render, view: () => view, notifier, openPanel, openTarget, onIntroClosed: checkSince };
  bindHold(root, (name) => panelAction(name, {}, env));
  bindHoldMirror(root, ctx);
  // לחיצה ארוכה על הודעה: דרך נוספת לסמן ללוח (או להסיר)
  bindLongPress(root, '.msg[data-long]', (el) => {
    const pin = el.querySelector('.mpin');
    if (!pin) return;
    sfx.buzz(30);
    if (pin.dataset.act === 'pin') sfx.soft();
    panelAction(pin.dataset.act, pin.dataset, env);
  });
  const locksOf = (v) => Object.fromEntries([...(v?.phone?.chats || []), ...(v?.phone?.gallery || []), ...(v?.phone?.notes || [])].map((x) => [x.id, x.lock || null]));

  function openSource(ev) {
    const p = view.phone;
    for (const c of p.chats) {
      const m = c.messages.find((m) => m.pin?.id === ev);
      if (m) return go('chat', c.id, { hl: m.key });
    }
    const g = p.gallery.find((g) => g.pin?.id === ev);
    if (g) return go('photo', g.id);
    const n = p.notes.find((n) => n.pin?.id === ev);
    if (n) return go('note', n.id);
    toast('המקור לא זמין כרגע');
  }

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const d = el.dataset;
    switch (d.act) {
      case 'go':
        // יש התראות שעוד לא נפתחו: המטה נפתח ישר על הרשימה שלהן
        if (d.screen === 'panel' && ui.screen !== 'panel' && notifier.unacked() && !(view.proposal && view.proposal.by !== 'victim')) (ui.panel.tab = 'notifs'), notifier.ackAll();
        return go(d.screen, d.id || null);
      case 'up':
        return up();
      case 'home':
        if (ui.screen === 'home') return recents ? ((recents = false), render()) : undefined;
        return go('home');
      case 'recents':
        recents = !recents;
        return render();
      case 'recents-close':
        recents = false;
        return render();
      case 'chat-filter':
        ui.filter = d.f || 'all';
        return render();
      case 'result':
        return go(d.screen, d.id || null, { hl: d.k || null, mark: ui.q.trim() });
      case 'src':
        return openSource(d.ev);
      case 'unlock':
        return unlockAction(root, d, ctx);
      case 'key':
        return lockKey(root, d);
      case 'composer':
      case 'inert':
        return toast('הטלפון הזה הוא ראיה: אפשר לקרוא ולסמן ללוח, אי אפשר לכתוב');
      case 'inert-app':
        return toast('אין כאן שום דבר ששייך לחקירה. החומר נמצא בהודעות, בגלריה ובפתקים');
      case 'coach-replay':
        return coach.replay();
      case 'deleted-info':
        // הקשה על הודעה שנמחקה: הסבר קצר במקום, שנעלם לבד
        clearTimeout(delTimer);
        delTip = delTip === d.k ? null : d.k;
        if (delTip) delTimer = setTimeout(() => ((delTip = null), render()), 4000);
        return render();
      case 'transcript':
        transcripts[d.id] = true;
        return render();
      case 'voice': {
        const m = view.phone.chats.flatMap((c) => c.messages).find((m) => m.id === d.id);
        if (!m) return;
        if (playing === d.id) {
          tts.stop();
          playing = null;
          return render();
        }
        // הקראה אם יש קול עברי במכשיר. אם אין, פשוט מציגים את התמלול.
        transcripts[d.id] = true;
        const ok = tts.speak(m.transcript, () => {
          playing = null;
          render();
        });
        playing = ok ? d.id : null;
        return render();
      }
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

  // ההפסקה בין המערכות היא שכבה מעל אותו מסך: לא מאפסת את מה שפתוח
  const stage = (x) => (x.phase === 'interlude' ? 'play' : x.phase);

  return {
    update(v) {
      const prev = view;
      view = v;
      clock.sync(v);
      if (!prev) {
        // טעינה מחדש באמצע המשחק: חוזרים למסך שבו היינו
        const saved = store.get('sessionStorage', UI_KEY, null);
        if (saved?.gameId === v.gameId && saved.ui) {
          Object.assign(ui, { screen: SCREENS.includes(saved.ui.screen) ? saved.ui.screen : 'home', id: saved.ui.id || null, q: saved.ui.q || '', filter: ['all', 'unread', 'groups'].includes(saved.ui.filter) ? saved.ui.filter : 'all' });
          Object.assign(ui.panel, fixPanelState(saved.ui.panel));
          restored = true;
        } else forgetScroll();
        router.init(route(), { screen: 'home', id: null });
      } else if (prev.gameId !== v.gameId || stage(prev) !== stage(v)) {
        // משחק חדש או מעבר שלב: מתחילים ממסך הבית
        if (prev.gameId !== v.gameId) {
          Object.assign(ui.panel, newPanelState());
          ui.q = '';
          ui.filter = 'all';
          forgetScroll();
          seen.reset();
        }
        ui.screen = 'home';
        ui.id = null;
        recents = false;
        router.replace(route());
        t.enter = true;
      }
      // ביטול מעמוד הניהול: פריט שכבר דווח כנקרא יכול לחזור להיות חדש, אז מדווחים שוב
      if (prev && prev.gameId === v.gameId && (prev.undoSeq || 0) !== (v.undoSeq || 0)) seen.reset();
      if (v.phase === 'ended' && prev?.phase === 'play') sfx.drama();
      render();
      // נעילה: קוד שגוי מנער את השדה, קוד נכון חושף את התוכן
      if (prev && lockFx(root, locksOf(prev), locksOf(v)).includes(ui.id) && ['chat', 'photo', 'note'].includes(ui.screen)) {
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
