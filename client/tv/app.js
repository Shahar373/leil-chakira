// לוח החקירה לטלוויזיה. תצוגה בלבד, בלי קלט: מתעדכן חי, אזור-אזור (בלי להחליף את כל ה-DOM),
// כך שעדכון לא קשור לא מאתחל גלילה, אנימציות או דפדוף.
// הקובץ עצמאי בכוונה (בלי ייבוא מ-shared) כדי שהמסך הגדול לא יישבר משינויים בלקוחות הטלפון.

const ROTATE_MS = 20000; // סבב אוטומטי בפוקוס
const ROTATE_LAST = 5; // הסבב עובר רק על הפריטים האחרונים שסומנו
const HOLD_PIN_MS = 45000; // פריט חדש נשאר בפוקוס
const HOLD_SHOW_MS = 120000; // "הצג בטלוויזיה" מפורש נשאר יותר
const DOSSIER_HOLD_MS = 180000; // תיק חשוד נשאר עד שהסבב חוזר
const TL_PAGE_MS = 12000; // דפדוף ציר הזמן
const TL_NEW_MS = 60000; // הדגשת רשומה חדשה בציר הזמן
const CORK_PAGE_MS = 15000; // דפדוף לוח הראיות
const ORDINAL = ['ראשונה', 'שנייה', 'שלישית', 'רביעית', 'חמישית'];
/** להקראה: "מערכה 2" -> "מערכה שנייה" (מנוע הדיבור קורא ספרות במגדר שגוי) */
const spokenAct = (title) => String(title || '').replace(/מערכה (\d+)/, (m, d) => (ORDINAL[d - 1] ? `מערכה ${ORDINAL[d - 1]}` : m));
const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
const byGender = (s, m, f, neutral) => (s?.gender === 'm' ? m : s?.gender === 'f' ? f : neutral);
const PHONE = { victim: '📱 הטלפון של הקורבן', police: '🗂️ תיק המשטרה' };

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const para = (s) => esc(s).replace(/\n/g, '<br>');
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const last = (a) => a[a.length - 1];
const pad2 = (n) => String(n).padStart(2, '0');
function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  return h ? `${h}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(t % 60)}` : `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`;
}
/** מעדכן אזור רק אם ה-HTML שלו השתנה */
function put(el, html) {
  if (!el || el.__h === html) return false;
  el.__h = html;
  el.innerHTML = html;
  return true;
}
/** מפצל טקסט למקטעים של כ-max מילים בגבולות משפט, מאוזנים (בלי עמוד יתום של משפט אחד) */
function chunks(text, max) {
  const parts = String(text || '').split(/\n+|(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean);
  const total = parts.reduce((n, p) => n + words(p), 0);
  const pages = total <= max * 1.25 ? 1 : Math.ceil(total / max);
  const target = total / pages;
  const out = [];
  let cur = [];
  let n = 0;
  for (const p of parts) {
    const w = words(p);
    if (cur.length && out.length < pages - 1 && n + w / 2 > target) {
      out.push(cur.join(' '));
      cur = [];
      n = 0;
    }
    cur.push(p);
    n += w;
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}
const tilt = (id) => {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return (h % 5) - 2;
};

// ---------- שוליים בטוחים (overscan): ברירת מחדל 2.5%, ‎?safe=0 מבטל, ‎?safe=N קובע אחוז ----------
function readSafe() {
  let raw = new URLSearchParams(location.search).get('safe');
  if (raw === null) {
    // מסך הכניסה מחליף את ה-URL לפני שהמודול הזה נטען, אז קוראים גם את כתובת הניווט המקורית
    try {
      raw = new URL(performance.getEntriesByType('navigation')[0].name).searchParams.get('safe');
    } catch {}
  }
  try {
    if (raw !== null) localStorage.setItem('lc:tv:safe', raw);
    else raw = localStorage.getItem('lc:tv:safe');
  } catch {}
  if (raw === null || raw === '' || raw === '1' || Number.isNaN(Number(raw))) return 2.5;
  return Math.min(8, Math.max(0, Number(raw)));
}

// ---------- צליל והקראה. הכול שקט עד מחווה ראשונה של משתמש, ונשאר שקט אם אין כזו ----------
function makeSound() {
  let ctx = null;
  let on = false;
  let voice = null;
  const pick = () => {
    try {
      voice = speechSynthesis.getVoices().find((v) => /^(he|iw)([-_]|$)/i.test(v.lang)) || null;
    } catch {}
  };
  if ('speechSynthesis' in window) {
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
  }
  function tone(freqs, dur = 0.12, vol = 0.15, type = 'sine') {
    if (!ctx || ctx.state !== 'running') return;
    const t0 = ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f;
      const t = t0 + i * dur;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.6);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur * 1.7);
    });
  }
  return {
    get on() {
      return on;
    },
    unlock() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC && !ctx) ctx = new AC();
        ctx?.resume?.();
      } catch {}
      on = true;
      tone([660, 880], 0.09, 0.1);
    },
    fx(kind) {
      if (!on) return;
      if (kind === 'break') tone([392, 311, 262, 196], 0.24, 0.2, 'triangle');
      else if (kind === 'act') tone([523, 659, 784, 1047], 0.16, 0.16);
      else if (kind === 'event') tone([880, 1175], 0.13, 0.15);
      else if (kind === 'pin') tone([740], 0.07, 0.09);
    },
    say(text) {
      if (!on || !voice || !text) return false;
      try {
        speechSynthesis.cancel();
        // מקטעים קצרים: Chrome קוטע הקראות ארוכות
        for (const part of chunks(text, 18)) {
          const u = new SpeechSynthesisUtterance(part);
          u.voice = voice;
          u.lang = voice.lang;
          u.rate = 0.95;
          speechSynthesis.speak(u);
        }
        return true;
      } catch {
        return false;
      }
    },
    hush() {
      try {
        window.speechSynthesis?.cancel();
      } catch {}
    },
  };
}

export function mount(root) {
  document.documentElement.classList.add('tv-root');
  const safe = readSafe();
  document.documentElement.style.setProperty('--tv-sx', `${safe}vw`);
  document.documentElement.style.setProperty('--tv-sy', `${safe}vh`);

  root.innerHTML = `<div class="tv tv-has-chip"><div class="tv-shift">
      <div class="tv-stage"></div>
      <div class="tv-over" data-slot="accuse"></div>
      <div class="tv-over" data-slot="paused"></div>
      <div class="tv-over" data-slot="banner"></div>
    </div>
    <button type="button" class="tv-sound-chip">🔊 לחצו כאן או על מקש כלשהו להפעלת הקול</button>
  </div>`;
  const stage = root.querySelector('.tv-stage');
  const slot = (n) => root.querySelector(`[data-slot=${n}]`);
  const $ = (sel) => stage.querySelector(sel);

  // ---------- מצב מקומי ----------
  let view = null;
  let phase = null; // המסך שבנוי כרגע
  let gameId = null;
  const clock = { base: 0, at: 0, run: false, now: () => (clock.run ? clock.base + (performance.now() - clock.at) : clock.base) };
  let spot = null; // הראיה שבפוקוס
  let mode = 'evidence'; // evidence | suspect
  let dossier = null; // החשוד שבתיק המוצג
  let holdUntil = 0;
  let nextRotate = 0;
  let lastFocusSeq = -1;
  let lastFeed = 0;
  let banner = null;
  let bannerTimer = 0;
  // ציר הזמן
  let tlSig = '';
  let tlKnown = null; // id -> חתימה, לזיהוי רשומות חדשות
  let tlPages = [];
  let tlPage = 0;
  let tlNext = 0;
  let tlNew = {}; // id -> עד מתי מודגש
  // לוח הראיות
  let corkPage = 0;
  let corkPages = 1;
  let corkNext = 0;
  let corkPer = 0;
  // סיום
  let endList = [];
  let endSig = '';
  let endPage = 0;
  let endNext = 0;

  // ---------- צליל ----------
  const sound = makeSound();
  const chip = root.querySelector('.tv-sound-chip');
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    sound.unlock();
    chip.remove();
    root.querySelector('.tv').classList.remove('tv-has-chip');
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  // ---------- כתובת ההצטרפות ----------
  function joinBase() {
    if (view.joinUrl) return view.joinUrl;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    return local && view.lanUrl ? view.lanUrl : location.origin;
  }
  const qr = (role) => `/qr.svg?t=${encodeURIComponent(`${joinBase()}/?role=${role}`)}`;
  const susOf = (id) => view.suspects.find((x) => x.id === id) || null;
  const pinOf = (id) => view.pinned.find((p) => p.id === id) || null;

  // ---------- לובי ----------
  function buildLobby() {
    stage.innerHTML = `<div class="tv-lobby">
      <div class="tv-lobby-text"><div class="tv-kicker">ליל חקירה</div><h1 data-r="title"></h1><h2 data-r="sub"></h2><p class="tv-lobby-intro" data-r="intro"></p></div>
      <div class="tv-lobby-join"><div class="tv-joins" data-r="joins"></div><div class="tv-lobby-next" data-r="next"></div><div class="tv-url" data-r="url"></div></div>
    </div>`;
  }
  function fillLobby() {
    put($('[data-r=title]'), esc(view.title));
    put($('[data-r=sub]'), esc(view.subtitle));
    if (put($('[data-r=intro]'), para(view.intro))) shrinkToFit($('.tv-lobby-text'), $('[data-r=intro]'), 1.5);
    const who = (role) => {
      const here = view.present[role];
      const ready = view.votes[role];
      const st = !here ? 'סרקו כדי להצטרף' : ready ? 'מוכן ✓' : 'מחובר · לחצו ״מוכנים להתחיל״';
      return `<div class="join tv-join ${here ? 'on' : ''} ${ready ? 'ready' : ''}" data-role="${role}"><img src="${esc(qr(role))}" alt=""><b>${PHONE[role]}</b><span>${st}</span></div>`;
    };
    put($('[data-r=joins]'), who('victim') + who('police'));
    const both = view.present.victim && view.present.police;
    put(
      $('[data-r=next]'),
      !both
        ? 'כל טלפון סורק קוד אחד ולוחץ ״כניסה״'
        : view.votes.victim || view.votes.police
          ? 'מחכים לטלפון השני…'
          : 'שניכם מחוברים. לחצו ״מוכנים להתחיל״ בשני הטלפונים',
    );
    put($('[data-r=url]'), esc(joinBase()));
  }

  // ---------- לוח ----------
  function buildBoard() {
    stage.innerHTML = `<div class="tv-board">
      <header class="tv-head"><div class="tv-title"><b data-r="title"></b></div>
        <div class="tv-acts" data-r="acts"></div>
        <div class="tv-clock"><span class="tv-clock-sub" data-r="actsub"></span><span class="tv-clock-label">⏱ זמן חקירה</span><b id="clock"></b></div></header>
      <section class="tv-suspects" data-r="suspects"></section>
      <section class="tv-main">
        <div class="tv-col tv-tl-col"><h4><span>ציר הזמן</span><span class="tv-pager" data-r="tlpager"></span></h4><div class="tv-tl-list" id="tl"></div></div>
        <div class="tv-col tv-cork"><h4><span data-r="corkhead">לוח הראיות</span><span class="tv-pager" data-r="corkpager"></span></h4><div class="tv-cork-grid" data-r="cork"></div></div>
        <div class="tv-col tv-side"><div class="tv-spot-slot" data-r="spot"></div><div class="tv-map" data-r="map" hidden></div></div>
      </section>
      <footer class="tv-foot"><span class="tv-feed" data-r="feed"></span><span class="tv-status" data-r="status"></span></footer>
    </div>`;
    tlSig = '';
    tlPage = 0;
    corkPage = 0;
  }

  function fillSuspects() {
    const many = view.suspects.length >= 5;
    const el = $('[data-r=suspects]');
    el.classList.toggle('tv-many', many);
    put(
      el,
      view.suspects
        .map((s) => {
          const pins = view.pinned.filter((p) => p.link === s.id).length;
          return `<div class="sus tv-sus ${mode === 'suspect' && dossier === s.id ? 'tv-sus-on' : ''}" data-suspect="${esc(s.id)}" style="--c:${esc(s.color)}">
            <div class="tv-face">${esc(s.emoji)}</div>
            <div class="tv-sus-info"><b class="tv-sus-name">${esc(many ? s.short : s.name)}</b>${many ? '' : `<span class="tv-sus-role">${esc(s.role)}</span>`}
              <div class="tv-sus-cnt">${pins ? `<span class="tv-pins" data-n="${pins}">📌${pins}</span>` : ''}${s.breaks ? `<span class="tv-breaks" data-n="${s.breaks}">💥${many ? '' : ' '}×${s.breaks}</span>` : ''}</div>
            </div></div>`;
        })
        .join(''),
    );
  }

  // ----- ציר הזמן: נבנה מחדש רק כשהוא עצמו משתנה, מחולק לעמודים שלמים (בלי רשומות חתוכות) -----
  const tlRow = (t, now) => {
    const s = susOf(t.suspect);
    const fresh = (tlNew[t.id] || 0) > now;
    return `<div class="tv-tl ${t.claim ? 'tv-claim' : ''} ${fresh ? 'tv-new' : ''}" data-id="${esc(t.id)}" style="${s ? `--c:${esc(s.color)}` : ''}"><time>${esc(t.time)}</time><span class="tv-tl-text">${fresh ? '<em class="tv-new-mark">חדש</em> ' : ''}${esc(t.text)}${t.place ? ` <span class="tv-place">📍 ${esc(t.place)}</span>` : ''}${t.claim ? ` <span class="tv-claim-mark">${s ? `לפי דברי ${esc(s.short)}` : 'לפי הגרסה'}</span>` : ''}</span></div>`;
  };
  const tlDay = (d, cont) => `<div class="tv-tl-day">${esc(view.dayLabels[d] || '')}${cont ? ' · המשך' : ''}</div>`;

  function layoutTimeline() {
    const list = $('#tl');
    if (!list) return;
    const now = Date.now();
    const T = view.timeline;
    if (!T.length) {
      tlPages = [];
      list.innerHTML = '<p class="tv-muted">ציר הזמן ייבנה ככל שתתקדמו.</p>';
      put($('[data-r=tlpager]'), '');
      return;
    }
    // מדידה: כל הרשומות ותווית יום אחת, באותו פריים (בלי ציור ביניים)
    list.innerHTML = tlDay(T[0].day, true) + T.map((t) => tlRow(t, now)).join('');
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    const H = list.clientHeight;
    const hLabel = list.firstElementChild.offsetHeight + gap;
    const hs = [...list.querySelectorAll('.tv-tl')].map((e) => e.offsetHeight + gap);
    tlPages = [];
    let cur = null;
    let used = 0;
    T.forEach((t, i) => {
      const needLabel = !cur || T[last(cur)].day !== t.day;
      const add = hs[i] + (needLabel ? hLabel : 0);
      if (!cur || used + add - gap > H) {
        cur = [];
        tlPages.push(cur);
        used = hLabel + hs[i];
      } else used += add;
      cur.push(i);
    });
    showTimeline(Math.min(tlPage, tlPages.length - 1));
  }
  function showTimeline(p) {
    const list = $('#tl');
    if (!list || !tlPages.length) return;
    tlPage = p;
    const now = Date.now();
    const T = view.timeline;
    let html = '';
    let day = null;
    tlPages[p].forEach((i, k) => {
      const t = T[i];
      if (t.day !== day) {
        day = t.day;
        html += tlDay(day, k === 0 && i > 0 && T[i - 1].day === day);
      }
      html += tlRow(t, now);
    });
    list.innerHTML = html;
    put($('[data-r=tlpager]'), tlPages.length > 1 ? `${p + 1}/${tlPages.length}` : '');
    tlNext = now + TL_PAGE_MS;
    markPlaces();
  }
  function fillTimeline() {
    const sig = JSON.stringify([view.timeline, view.dayLabels]);
    if (sig === tlSig) return;
    tlSig = sig;
    const now = Date.now();
    const cur = {};
    let firstNew = null;
    for (const t of view.timeline) {
      cur[t.id] = `${t.claim ? 1 : 0}`;
      // חדשה, או טענה שאומתה זה עתה
      if (tlKnown && tlKnown[t.id] !== cur[t.id]) {
        tlNew[t.id] = now + TL_NEW_MS;
        firstNew ??= t.id;
      }
    }
    tlKnown = cur;
    layoutTimeline();
    if (firstNew) {
      const idx = view.timeline.findIndex((t) => t.id === firstNew);
      const p = tlPages.findIndex((pg) => pg.includes(idx));
      if (p >= 0) showTimeline(p);
      tlNext = now + Math.max(TL_PAGE_MS, 30000); // נשארים על העמוד של הרשומה החדשה
    }
  }
  /** מדגיש במפה את המקום של רשומה חדשה בציר הזמן (אם ה-SVG מסמן חדרים ב-data-place) */
  function markPlaces() {
    const map = $('[data-r=map]');
    if (!map) return;
    const now = Date.now();
    const hot = new Set(view.timeline.filter((t) => t.place && (tlNew[t.id] || 0) > now).map((t) => t.place));
    map.querySelectorAll('[data-place]').forEach((el) => el.classList.toggle('tv-place-on', hot.has(el.getAttribute('data-place'))));
  }

  // ----- לוח הראיות: החדשות קודם, גודל טקסט קבוע, "+N" ודפדוף כשאין מקום -----
  function fillCork(force) {
    const grid = $('[data-r=cork]');
    const n = view.pinned.length;
    const big = n <= 6;
    grid.classList.toggle('tv-big', big);
    put($('[data-r=corkhead]'), `לוח הראיות${n ? ` · ${n}` : ''}`);
    if (!n) {
      put(grid, '<p class="tv-muted">הלוח ריק. מה שתסמנו בטלפונים יופיע כאן.</p>');
      put($('[data-r=corkpager]'), '');
      corkPages = 1;
      return;
    }
    const cs = getComputedStyle(grid);
    const cols = cs.gridTemplateColumns.split(' ').length;
    const rowH = parseFloat(cs.gridAutoRows);
    const gap = parseFloat(cs.rowGap) || 0;
    const rows = Math.max(1, Math.floor((grid.clientHeight + gap) / (rowH + gap)));
    const cap = rows * cols;
    const per = n <= cap ? cap : cap - 1; // תא אחד שמור ל-"+N"
    if (per !== corkPer) force = true;
    corkPer = per;
    corkPages = Math.max(1, Math.ceil(n / per));
    const order = [...view.pinned].reverse(); // החדשות קודם
    // הראיה שבפוקוס תמיד בעמוד המוצג
    const si = order.findIndex((p) => p.id === spot);
    if (force && si >= 0 && mode === 'evidence') corkPage = Math.floor(si / per);
    if (corkPage >= corkPages) corkPage = 0;
    const slice = order.slice(corkPage * per, corkPage * per + per);
    const more = n - slice.length;
    const html =
      slice
        .map((p) => {
          const s = susOf(p.link);
          return `<div class="pin-card tv-card ${p.id === spot && mode === 'evidence' ? 'spot' : ''}" data-ev="${esc(p.id)}" data-owner="${esc(p.owner)}" ${s ? `data-link="${esc(s.id)}"` : ''} style="--r:${tilt(p.id)}deg;${s ? `--c:${esc(s.color)}` : ''}">
            <i class="tv-pushpin"></i><b class="tv-card-title">${esc(p.title)}</b>${s ? `<span class="tv-card-who" title="${esc(s.name)}">${esc(s.emoji)}</span>` : ''}</div>`;
        })
        .join('') + (more > 0 ? `<div class="tv-more" data-n="${more}">+${more}<small>נוספות</small></div>` : '');
    put(grid, html);
    put($('[data-r=corkpager]'), corkPages > 1 ? `${corkPage + 1}/${corkPages}` : '');
  }

  // ----- פוקוס: ראיה או תיק חשוד -----
  function fillSpot() {
    const el = $('[data-r=spot]');
    const side = $('.tv-side');
    let html;
    if (mode === 'suspect' && susOf(dossier)) {
      const s = susOf(dossier);
      const claims = (view.statements && view.statements[s.id]) || [];
      const ev = view.pinned.filter((p) => p.link === s.id);
      html = `<div class="tv-spot tv-dossier" data-mode="suspect" data-suspect="${esc(s.id)}" style="--c:${esc(s.color)}">
        <div class="tv-dossier-head"><div class="tv-face">${esc(s.emoji)}</div><div class="tv-dossier-id"><div class="tv-kicker">כרטיס חשוד</div><h3>${esc(s.name)}</h3><span class="tv-dossier-role">${esc(s.role)}</span></div></div>
        <div class="tv-dossier-sub"><span>הגרסה הנוכחית</span>${s.breaks ? `<span class="tv-breaks" data-n="${s.breaks}">גרסה נשברה ×${s.breaks}</span>` : ''}</div>
        <ul class="tv-claims">${claims.map((t) => `<li>${esc(t)}</li>`).join('') || `<li class="tv-muted">${byGender(s, 'עוד לא נחקר.', 'עוד לא נחקרה.', 'אין עדיין גרסה.')}</li>`}</ul>
        ${ev.length ? `<div class="tv-dossier-sub"><span>ראיות שקישרתם · ${ev.length}</span></div><ul class="tv-dossier-ev">${ev.map((p) => `<li data-ev="${esc(p.id)}">📌 ${esc(p.title)}</li>`).join('')}</ul>` : ''}
      </div>`;
    } else {
      const sp = pinOf(spot);
      const s = sp && susOf(sp.link);
      html = sp
        ? `<div class="tv-spot spot-card" data-mode="evidence" data-ev="${esc(sp.id)}"><div class="tv-kicker">${sp.owner === 'victim' ? '📱 מהטלפון של הקורבן' : '🗂️ מתיק המשטרה'}</div><h3>${esc(sp.title)}</h3><p class="tv-spot-body">${para(sp.detail || sp.short)}</p>${s ? `<span class="tv-linked" style="--c:${esc(s.color)}">מקושר: ${esc(s.emoji)} ${esc(s.name)}</span>` : ''}</div>`
        : `<div class="tv-spot tv-spot-empty" data-mode="empty"><div class="tv-kicker">בזרקור</div><p>מה שתסמנו בטלפונים יופיע כאן.</p></div>`;
    }
    const mapOk = !!view.map && !(mode === 'suspect' && susOf(dossier));
    const mapEl = $('[data-r=map]');
    const key = html + (mapOk ? 'm' : '');
    if (el.__k === key) return;
    el.__k = key;
    el.__h = html;
    el.innerHTML = html;
    if (view.map) put(mapEl, `<h4>${esc(view.map.title || 'מפה')}</h4>${view.map.svg}`); // ה-SVG מגיע מקובץ התיק
    mapEl.hidden = !mapOk;
    side.classList.remove('tv-nomap');
    fitSpot();
    markPlaces();
  }
  function fitSpot() {
    const card = $('.tv-spot');
    if (!card) return;
    const mapEl = $('[data-r=map]');
    const body = card.querySelector('.tv-spot-body');
    if (body) {
      const clamp = () => {
        body.style.webkitLineClamp = 'unset';
        const lh = parseFloat(getComputedStyle(body).lineHeight);
        const over = body.scrollHeight > body.clientHeight + 1; // כשהטקסט קצר, scrollHeight שווה לגובה הקופסה
        body.style.webkitLineClamp = String(Math.max(1, Math.floor((body.clientHeight + 1) / lh)));
        return over;
      };
      // טקסט ארוך מדי: קודם מפנים את המפה, ורק אז מקצרים
      if (clamp() && !mapEl.hidden) {
        mapEl.hidden = true;
        clamp();
      }
      return;
    }
    if (card.dataset.mode !== 'suspect') return;
    const over = () => card.scrollHeight > card.clientHeight + 1;
    if (over()) card.classList.add('tv-tight');
    // קודם מקצרים את רשימת הראיות, ורק אז את המשפטים
    const trim = (ul, min, label) => {
      let n = 0;
      while (over() && ul) {
        const items = ul.querySelectorAll('li:not(.tv-more-li)');
        if (items.length <= min) break;
        items[items.length - 1].remove();
        n += 1;
        let m = ul.querySelector('.tv-more-li');
        if (!m) {
          m = document.createElement('li');
          m.className = 'tv-more-li';
          ul.appendChild(m);
        }
        m.textContent = label(n);
      }
    };
    trim(card.querySelector('.tv-dossier-ev'), 1, (n) => `ועוד ${n}…`);
    trim(card.querySelector('.tv-claims'), 2, (n) => (n === 1 ? 'ועוד משפט אחד, בטלפון…' : `ועוד ${n} משפטים, בטלפון…`));
  }

  function fillBoard() {
    const act = view.acts[view.act - 1] || { title: '', subtitle: '' };
    put($('[data-r=title]'), esc(view.title));
    put($('[data-r=acts]'), view.acts.map((a, i) => `<span class="${i + 1 === view.act ? 'cur' : i + 1 < view.act ? 'done' : ''}">${esc(a.title)}</span>`).join(''));
    put($('[data-r=actsub]'), esc(act.subtitle));
    fillSuspects();
    fillSpot();
    fillTimeline();
    fillCork(true);
    const f = last(view.feed);
    const feedEl = $('[data-r=feed]');
    feedEl.className = `tv-feed ${f ? `tv-k-${f.kind}` : ''}`;
    put(feedEl, f ? esc(f.text) : '');
    const votes = (view.votes.victim ? 1 : 0) + (view.votes.police ? 1 : 0);
    put(
      $('[data-r=status]'),
      `${votes && !view.isLastAct ? `<span class="tv-votes" data-n="${votes}">🍽️ מוכנים למערכה הבאה: ${votes}/2</span>` : ''}<span class="tv-budget" data-n="${view.budgetLeft}">❓ שאלות שנשארו: ${view.budgetLeft}</span>`,
    );
  }

  // ---------- שכבות: האשמה, השהיה, באנר ----------
  function fillAccuse() {
    const p = view.phase === 'play' ? view.proposal : null;
    const el = slot('accuse');
    if (!p) return put(el, '');
    const acc = view.accusation || { motives: [], methods: [] };
    const s = susOf(p.culprit);
    const proof = (k) => {
      const ids = (p.proof && p.proof[k]) || [];
      return ids.length ? `<ul class="tv-acc-proof">${ids.map((id) => `<li data-ev="${esc(id)}">📌 ${esc(pinOf(id)?.title || '')}</li>`).join('')}</ul>` : '';
    };
    const row = (k, label, text) => `<div class="tv-acc-row" data-k="${k}"><span class="tv-acc-label">${label}</span><div class="tv-acc-val"><b>${text}</b>${proof(k)}</div></div>`;
    const other = p.by === 'victim' ? 'police' : 'victim';
    if (
      put(
        el,
        `<div class="tv-accuse" data-by="${esc(p.by)}"><div class="tv-accuse-card">
          <div class="tv-kicker">⚖️ האשמה סופית · ממתינה לאישור</div>
          <div class="tv-acc-rows">
            ${row('culprit', 'מי', s ? `${esc(s.emoji)} ${esc(s.name)}` : '')}
            ${row('motive', 'מניע', esc(acc.motives.find((m) => m.id === p.motive)?.text || ''))}
            ${row('method', 'איך', esc(acc.methods.find((m) => m.id === p.method)?.text || ''))}
          </div>
          <div class="tv-acc-wait">הגיש: ${PHONE[p.by] || ''}. ${PHONE[other] || ''} צריך לאשר או לדחות.</div>
        </div></div>`,
      )
    )
      shrinkToFit(el.querySelector('.tv-accuse-card'), el.querySelector('.tv-accuse-card'), 1.5);
  }
  function fillPaused() {
    const on = view.phase === 'play' && view.paused;
    const j = (role) => `<div class="tv-join tv-join-sm"><img src="${esc(qr(role))}" alt=""><b>${PHONE[role]}</b></div>`;
    put(
      slot('paused'),
      on
        ? `<div class="tv-paused"><div class="tv-paused-box"><div class="tv-paused-title">⏸ המשחק בהשהיה</div>
            <div class="tv-paused-hint">ממשיכים מכל אחד מהטלפונים. טלפון שהתנתק? סרקו שוב:</div>
            <div class="tv-joins">${j('victim')}${j('police')}</div><div class="tv-url">${esc(joinBase())}</div></div></div>`
        : '',
    );
  }
  function showBanner(f, sub) {
    banner = f;
    clearTimeout(bannerTimer);
    const len = f.text.length + (sub ? sub.length / 2 : 0);
    slot('banner').innerHTML = `<div class="tv-banner ${esc(f.kind)} tv-k-${esc(f.kind)} ${len > 60 ? 'tv-long' : len > 32 ? 'tv-mid' : ''}" data-feed="${f.id}"><b>${esc(f.text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    const ms = Math.min(20000, Math.max(4500, 2500 + (words(f.text) + words(sub)) * 420));
    bannerTimer = setTimeout(() => {
      if (banner === f) {
        banner = null;
        slot('banner').innerHTML = '';
      }
    }, ms);
  }

  // ---------- סיום: עמודים קצרים, זמן הצגה לפי מספר המילים ----------
  function buildEndPages(r) {
    const mark = (ok) => `<span class="tv-mark ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'}</span>`;
    const pages = [];
    const add = (kind, html, text) => pages.push({ kind, html, ms: Math.min(75000, Math.max(12000, 4000 + words(text) * 450)) });
    const stars = `${'★'.repeat(r.score)}${'☆'.repeat(Math.max(0, 3 - r.score))}`;
    // 1. הסיום
    const endParts = chunks(r.ending.text, 65);
    (endParts.length ? endParts : ['']).forEach((part, i) =>
      add('ending', `<div class="tv-kicker tv-stars">${stars}</div><h1>${esc(r.ending.title)}</h1><p>${esc(part)}</p>`, `${i ? '' : r.ending.title} ${part}`),
    );
    // 2. ההאשמה שלכם
    const po = r.proofOk || {};
    const v = (k, label) =>
      `<div class="tv-verdict" data-k="${k}" data-ok="${r.correct[k] ? 1 : 0}">${mark(r.correct[k])}<b>${label}:</b> <span>${esc(r.guess[k])}</span>${r.correct[k] && r.proofOk ? `<em class="tv-proof ${po[k] ? 'ok' : 'no'}" data-ok="${po[k] ? 1 : 0}">${po[k] ? 'הוכח ✓' : 'בלי הוכחה מספקת'}</em>` : ''}</div>`;
    add(
      'verdict',
      `<div class="tv-kicker">ההאשמה שלכם</div><div class="tv-verdicts">${v('culprit', 'מי')}${v('motive', 'מניע')}${v('method', 'איך')}</div>
       <div class="tv-scoreline">${stars} · ${r.score}/3 תשובות נכונות${r.proofScore !== undefined ? ` · ${r.proofScore}/3 הוכחות` : ''}</div>`,
      `${r.guess.culprit} ${r.guess.motive} ${r.guess.method} x x x x x x`,
    );
    // 3. מה באמת קרה
    const rv = chunks(r.reveal, 60);
    (rv.length ? rv : ['']).forEach((part, i) =>
      add(
        'truth',
        i === 0
          ? `<div class="tv-kicker">מה באמת קרה</div><h1>${esc(r.truth.culprit)}</h1><h2>${esc(r.truth.motive)} · ${esc(r.truth.method)}</h2><p>${esc(part)}</p>`
          : `<div class="tv-kicker">מה באמת קרה · המשך</div><p>${esc(part)}</p>`,
        `${i ? '' : `${r.truth.culprit} ${r.truth.motive} ${r.truth.method}`} ${part}`,
      ),
    );
    // 4. הראיות המכריעות
    const tp = r.truth.proof;
    if (tp && ['culprit', 'motive', 'method'].some((k) => (tp[k] || []).length)) {
      const row = (k, label) => ((tp[k] || []).length ? `<div class="tv-proofrow" data-k="${k}"><b>${label}</b><ul>${tp[k].map((t) => `<li>📌 ${esc(t)}</li>`).join('')}</ul></div>` : '');
      add('proof', `<div class="tv-kicker">הראיות המכריעות</div><div class="tv-proofs">${row('culprit', 'מי')}${row('motive', 'מניע')}${row('method', 'איך')}</div>`, Object.values(tp).flat().join(' '));
    }
    // 5. סודות: 2-3 בעמוד
    const groups = [];
    let g = [];
    let w = 0;
    for (const s of r.secrets || []) {
      const n = words(s.text) + words(s.name);
      if (g.length && (g.length >= 3 || w + n > 70)) {
        groups.push(g);
        g = [];
        w = 0;
      }
      g.push(s);
      w += n;
    }
    if (g.length) groups.push(g);
    const stats = `<div class="tv-stats">⏱ ${fmtClock(r.stats.clock)} · 💡 ${plural(r.stats.hints, 'רמז אחד', 'רמזים')} · ❓ ${plural(r.stats.questions, 'שאלה אחת', 'שאלות')} · 📌 ${r.stats.pinned} על הלוח</div>`;
    groups.forEach((grp, i) =>
      add(
        'secrets',
        `<div class="tv-kicker">וכל שאר הסודות${groups.length > 1 ? ` · ${i + 1}/${groups.length}` : ''}</div>${grp.map((s) => `<p class="tv-secret"><b>${esc(s.emoji || '')} ${esc(s.name)}:</b> ${esc(s.text)}</p>`).join('')}${i === groups.length - 1 ? stats : ''}`,
        grp.map((s) => `${s.name} ${s.text}`).join(' '),
      ),
    );
    if (!groups.length) add('stats', `<div class="tv-kicker">סיכום</div>${stats}`, '');
    return pages;
  }
  function buildEnd() {
    stage.innerHTML = `<div class="tv-end"><div class="tv-end-slot"></div><div class="tv-end-nav"><div class="tv-dots"></div><div class="tv-end-bar"><i></i></div></div></div>`;
    endSig = '';
  }
  function fillEnd() {
    const sig = JSON.stringify(view.result);
    if (sig === endSig) return;
    endSig = sig;
    endList = buildEndPages(view.result);
    showEnd(0);
  }
  function showEnd(p) {
    const n = endList.length;
    endPage = ((p % n) + n) % n;
    const pg = endList[endPage];
    const slotEl = $('.tv-end-slot');
    slotEl.innerHTML = `<div class="tv-end-page" data-page="${endPage}" data-pages="${n}" data-kind="${pg.kind}" data-ms="${pg.ms}">${pg.html}</div>`;
    shrinkToFit(slotEl, slotEl.firstElementChild, 1.5);
    $('.tv-dots').innerHTML = endList.map((_, i) => `<i class="${i === endPage ? 'on' : ''}"></i>`).join('');
    const bar = $('.tv-end-bar i');
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = `tv-bar ${pg.ms}ms linear forwards`;
    endNext = Date.now() + pg.ms;
  }

  /** מקטין גופן (em) עד שהתוכן נכנס בקופסה, ולא מתחת לרצפת הקריאוּת */
  function shrinkToFit(box, el, floorRem) {
    if (!box || !el) return;
    el.style.fontSize = '';
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    let fs = parseFloat(getComputedStyle(el).fontSize);
    const min = floorRem * rem;
    let guard = 0;
    while ((box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1) && fs > min && guard++ < 30) {
      fs = Math.max(min, fs * 0.95);
      el.style.fontSize = `${fs}px`;
    }
  }

  // ---------- רינדור ----------
  function render() {
    if (!view) return;
    if (view.phase !== phase) {
      phase = view.phase;
      root.querySelector('.tv').dataset.phase = phase;
      if (phase === 'lobby') buildLobby();
      else if (phase === 'ended') buildEnd();
      else buildBoard();
    }
    if (phase === 'lobby') fillLobby();
    else if (phase === 'ended') fillEnd();
    else fillBoard();
    fillAccuse();
    fillPaused();
    tickClock();
  }
  function tickClock() {
    const el = stage.querySelector('#clock');
    if (el) el.textContent = fmtClock(clock.now());
  }

  // ---------- שעון אחד לכל הסבבים ----------
  setInterval(() => {
    tickClock();
    if (!view) return;
    const now = Date.now();
    if (phase === 'ended') {
      if (endList.length > 1 && now >= endNext) showEnd(endPage + 1);
      return;
    }
    if (phase !== 'play' || view.paused || view.proposal) return;
    // פוקוס: חזרה מתיק חשוד, וסבב על הפריטים האחרונים
    if (now >= holdUntil && now >= nextRotate) {
      const recent = view.pinned.slice(-ROTATE_LAST);
      if (mode === 'suspect' && recent.length) {
        mode = 'evidence';
        dossier = null;
        nextRotate = now + ROTATE_MS;
        fillSuspects();
        fillSpot();
        fillCork(true);
      } else if (mode === 'evidence' && recent.length > 1) {
        const i = recent.findIndex((p) => p.id === spot);
        spot = recent[(i + 1) % recent.length].id;
        nextRotate = now + ROTATE_MS;
        fillSpot();
        fillCork(true);
        corkNext = now + CORK_PAGE_MS;
      }
    }
    // ציר הזמן: דפדוף, וכיבוי הדגשות שפג תוקפן
    const expired = Object.keys(tlNew).filter((id) => tlNew[id] <= now);
    if (expired.length) {
      expired.forEach((id) => delete tlNew[id]);
      showTimeline(tlPage);
    } else if (tlPages.length > 1 && now >= tlNext) showTimeline((tlPage + 1) % tlPages.length);
    // לוח הראיות: דפדוף
    if (corkPages > 1 && now >= corkNext) {
      corkPage = (corkPage + 1) % corkPages;
      corkNext = now + CORK_PAGE_MS;
      fillCork(false);
    }
  }, 1000);

  // חישוב מחדש של עמודים כשהמסך או הגופן משתנים
  let resizeTimer = 0;
  const relayout = () => {
    if (!view || phase !== 'play') return;
    layoutTimeline();
    fillCork(true);
    const s = $('[data-r=spot]');
    if (s) s.__k = '';
    fillSpot();
  };
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => refit(), 150);
  });
  const refit = () => {
    if (!view) return;
    if (phase === 'ended') showEnd(endPage);
    else if (phase === 'lobby') shrinkToFit($('.tv-lobby-text'), $('[data-r=intro]'), 1.5);
    else relayout();
    const acc = slot('accuse').querySelector('.tv-accuse-card');
    if (acc) shrinkToFit(acc, acc, 1.5);
  };
  document.fonts?.ready?.then(refit).catch(() => {});
  // גיליון הסגנון נטען במקביל למודול: מודדים שוב כשהוא מגיע
  const css = document.querySelector('link[rel=stylesheet][href*="tv/style.css"]');
  if (css && !css.sheet) css.addEventListener('load', refit);

  // מקלדת (מחשב ב-HDMI): חצים מדפדפים בעמודי הסיום
  window.addEventListener('keydown', (e) => {
    if (phase !== 'ended' || !endList.length) return;
    if (e.key === 'ArrowLeft' || e.key === ' ' || e.key === 'Enter') showEnd(endPage + 1);
    else if (e.key === 'ArrowRight') showEnd(endPage - 1);
  });

  return {
    update(v) {
      const prev = view && v.gameId === gameId ? view : null;
      if (v.gameId !== gameId) {
        // משחק חדש: מאפסים את כל המצב המקומי
        gameId = v.gameId;
        spot = null;
        mode = 'evidence';
        dossier = null;
        holdUntil = nextRotate = 0;
        lastFocusSeq = v.focusSeq;
        lastFeed = v.feed.length ? last(v.feed).id : 0;
        tlKnown = null;
        tlNew = {};
        tlSig = '';
        banner = null;
        slot('banner').innerHTML = '';
        phase = null;
        // טעינה באמצע משחק: מציגים את מה שהיה בפוקוס
        if (v.focusSuspect) {
          mode = 'suspect';
          dossier = v.focusSuspect;
        } else spot = v.focus;
      }
      view = v;
      clock.base = v.clock;
      clock.at = performance.now();
      clock.run = v.phase === 'play' && !v.paused;
      const now = Date.now();

      // בקשת פוקוס חדשה: פריט חדש, "הצג בטלוויזיה", פתיחת חדר חקירה או שבירת גרסה
      if (v.focusSeq !== lastFocusSeq) {
        lastFocusSeq = v.focusSeq;
        if (v.focusSuspect) {
          mode = 'suspect';
          dossier = v.focusSuspect;
          holdUntil = now + DOSSIER_HOLD_MS;
        } else if (v.focus) {
          mode = 'evidence';
          dossier = null;
          spot = v.focus;
          const fresh = prev && !prev.pinned.some((p) => p.id === v.focus);
          holdUntil = now + (fresh ? HOLD_PIN_MS : HOLD_SHOW_MS);
        }
        nextRotate = holdUntil;
        corkNext = now + CORK_PAGE_MS;
      }
      if (mode === 'suspect' && !v.suspects.some((s) => s.id === dossier)) mode = 'evidence';
      if (!v.pinned.some((p) => p.id === spot)) spot = v.pinned.length ? last(v.pinned).id : null;

      // אירועים חדשים: צליל, ובאנר לרגעים הגדולים
      const fresh = v.feed.filter((f) => f.id > lastFeed);
      if (fresh.length) {
        lastFeed = last(fresh).id;
        if (prev) {
          const big = [...fresh].reverse().find((f) => f.kind === 'break') || [...fresh].reverse().find((f) => f.kind === 'act' || f.kind === 'event');
          const f = big || last(fresh);
          sound.fx(f.kind);
          if (big && v.phase === 'play') {
            const newAct = big.kind === 'act' && v.act !== prev.act;
            showBanner(big, newAct ? v.actIntro : '');
            if (newAct && v.actIntro) setTimeout(() => sound.say(`${spokenAct(v.acts[v.act - 1]?.title)}. ${v.actIntro}`), 900);
          }
        }
      }
      if (v.phase !== 'play') {
        banner = null;
        slot('banner').innerHTML = '';
      }
      if (prev && prev.phase !== 'ended' && v.phase === 'ended' && v.result) setTimeout(() => sound.say(`${v.result.ending.title}. ${v.result.ending.text}`), 1200);
      if (v.paused && !(prev && prev.paused)) sound.hush();

      render();
    },
  };
}
