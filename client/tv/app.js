// לוח החקירה לטלוויזיה. תצוגה בלבד, בלי קלט: מתעדכן חי ועובר לבד לראיה האחרונה.
import { esc, para, fmtClock, makeClock, sfx } from '../shared/util.js';

const ROTATE_MS = 14000; // סבב אוטומטי בין הראיות שעל הלוח
const HOLD_MS = 30000; // ראיה חדשה נשארת בפוקוס לפני שהסבב ממשיך

export function mount(root) {
  let view = null;
  const clock = makeClock();
  let spot = null; // הראיה שבפוקוס
  let holdUntil = 0;
  let lastFeed = 0;
  let endPage = 0;
  let banner = null;

  const origin = location.origin;
  const qr = (role) => `/qr.svg?t=${encodeURIComponent(`${origin}/?role=${role}`)}`;

  function lobby() {
    const who = (role, icon, name) =>
      `<div class="join ${view.present[role] ? 'on' : ''}"><img src="${qr(role)}" alt=""><b>${icon} ${name}</b><span>${view.present[role] ? (view.votes[role] ? 'מוכן ✓' : 'מחובר') : 'סרקו כדי להצטרף'}</span></div>`;
    return `<div class="tv-lobby">
      <div class="tv-lobby-text"><div class="kicker">ליל חקירה</div><h1>${esc(view.title)}</h1><h2>${esc(view.subtitle)}</h2><p>${para(view.intro)}</p><div class="url">${esc(origin)}</div></div>
      <div class="joins">${who('victim', '📱', 'הטלפון של הקורבן')}${who('police', '🗂️', 'תיק המשטרה')}</div>
    </div>`;
  }

  function ended() {
    const r = view.result;
    const mark = (ok) => `<span class="mark ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'}</span>`;
    const pages = [
      `<div class="kicker">${'★'.repeat(r.score)}${'☆'.repeat(3 - r.score)}</div><h1>${esc(r.ending.title)}</h1><p>${para(r.ending.text)}</p>
       <div class="verdicts"><div>${mark(r.correct.culprit)} <b>מי:</b> ${esc(r.guess.culprit)}</div><div>${mark(r.correct.motive)} <b>מניע:</b> ${esc(r.guess.motive)}</div><div>${mark(r.correct.method)} <b>איך:</b> ${esc(r.guess.method)}</div></div>`,
      `<div class="kicker">מה באמת קרה</div><h1>${esc(r.truth.culprit)}</h1><h2>${esc(r.truth.motive)} · ${esc(r.truth.method)}</h2><p>${para(r.reveal)}</p>`,
      `<div class="kicker">וכל שאר הסודות</div>${r.secrets.map((s) => `<p class="secret"><b>${esc(s.emoji || '')} ${esc(s.name)}:</b> ${esc(s.text)}</p>`).join('')}
       <div class="stats">⏱ ${fmtClock(r.stats.clock)} · 💡 ${r.stats.hints} רמזים · ❓ ${r.stats.questions} שאלות · 📌 ${r.stats.pinned} ראיות</div>`,
    ];
    return `<div class="tv-end"><div class="tv-end-page" data-page="${endPage % pages.length}">${pages[endPage % pages.length]}</div><div class="dots">${pages.map((_, i) => `<i class="${i === endPage % pages.length ? 'on' : ''}"></i>`).join('')}</div></div>`;
  }

  function board() {
    const act = view.acts[view.act - 1];
    const linked = (sid) => view.pinned.filter((p) => p.link === sid);
    const suspects = view.suspects
      .map(
        (s) => `<div class="sus" style="--c:${esc(s.color)}">
        <div class="sus-face">${esc(s.emoji)}</div>
        <div class="sus-info"><b>${esc(s.name)}</b><small>${esc(s.role)}</small>
          <div class="sus-tags">${s.breaks ? `<span class="stamp">שיקר/ה ×${s.breaks}</span>` : ''}${linked(s.id).map((p) => `<span class="tag">📌 ${esc(p.title)}</span>`).join('')}</div>
        </div></div>`,
      )
      .join('');

    let day = -1;
    const tl = view.timeline
      .map((t) => {
        let sep = '';
        if (t.day !== day) {
          day = t.day;
          sep = `<div class="tl-day">${esc(view.dayLabels[day] || '')}</div>`;
        }
        const s = view.suspects.find((x) => x.id === t.suspect);
        return `${sep}<div class="tl" style="${s ? `--c:${esc(s.color)}` : ''}"><time>${esc(t.time)}</time><span>${esc(t.text)}</span></div>`;
      })
      .join('');

    const n = view.pinned.length;
    const size = n > 12 ? 'xs' : n > 6 ? 'sm' : '';
    const cards = view.pinned
      .map((p, i) => {
        const s = view.suspects.find((x) => x.id === p.link);
        return `<div class="pin-card ${p.id === spot ? 'spot' : ''}" style="--r:${((i * 37) % 7) - 3}deg;${s ? `--c:${esc(s.color)}` : ''}">
          <i class="pushpin"></i><b>${esc(p.title)}</b>${s ? `<span class="tag">${esc(s.emoji)} ${esc(s.name)}</span>` : ''}</div>`;
      })
      .join('');

    const sp = view.pinned.find((p) => p.id === spot);
    const spS = sp && view.suspects.find((x) => x.id === sp.link);
    const spotlight = sp
      ? `<div class="spot-card" data-ev="${esc(sp.id)}"><div class="kicker">${sp.owner === 'victim' ? '📱 מהטלפון של הקורבן' : '🗂️ מתיק המשטרה'}</div><h3>${esc(sp.title)}</h3><p>${esc(sp.detail || sp.short)}</p>${spS ? `<span class="tag big" style="--c:${esc(spS.color)}">קשור ל: ${esc(spS.emoji)} ${esc(spS.name)}</span>` : ''}</div>`
      : `<div class="spot-card empty"><div class="kicker">בפוקוס</div><p>ראיות שתסמנו בטלפונים יופיעו כאן.</p></div>`;

    const feed = view.feed.at(-1);
    return `<div class="tv-board">
      <header><div class="tv-title"><b>${esc(view.title)}</b></div>
        <div class="tv-acts">${view.acts.map((a, i) => `<span class="${i + 1 === view.act ? 'cur' : i + 1 < view.act ? 'done' : ''}">${esc(a.title)}</span>`).join('')}</div>
        <div class="tv-clock"><span>${esc(act.subtitle)}</span><b id="clock"></b></div></header>
      <section class="tv-suspects">${suspects}</section>
      <section class="tv-main">
        <div class="col tl-col"><h4>ציר הזמן</h4><div class="tl-list" id="tl">${tl || '<p class="muted">ציר הזמן ייבנה ככל שתסמנו ראיות.</p>'}</div></div>
        <div class="col cork ${size}"><h4>לוח הראיות${n ? ` · ${n}` : ''}</h4><div class="cork-grid">${cards || '<p class="muted">הלוח ריק.</p>'}</div></div>
        <div class="col side">${spotlight}${view.map ? `<div class="map"><h4>${esc(view.map.title || 'מפה')}</h4>${view.map.svg}</div>` : ''}</div>
      </section>
      <footer class="${feed ? feed.kind : ''}">${feed ? esc(feed.text) : ''}${view.proposal ? ' · ⚖️ האשמה ממתינה לאישור' : ''}</footer>
      ${view.paused ? '<div class="tv-paused"><div>⏸ המשחק בהשהיה</div></div>' : ''}
      ${banner ? `<div class="tv-banner ${banner.kind}">${esc(banner.text)}</div>` : ''}
    </div>`;
  }

  function render() {
    if (!view) return;
    root.innerHTML = `<div class="tv">${view.phase === 'lobby' ? lobby() : view.phase === 'ended' ? ended() : board()}</div>`;
    const tl = root.querySelector('#tl');
    if (tl) tl.scrollTop = tl.scrollHeight;
    tickClock();
  }

  function tickClock() {
    const el = root.querySelector('#clock');
    if (el) el.textContent = fmtClock(clock.now());
  }
  setInterval(tickClock, 1000);

  // סבב אוטומטי: ראיות בלוח, ועמודי הסיום
  setInterval(() => {
    if (!view) return;
    if (view.phase === 'ended') {
      endPage += 1;
      return render();
    }
    if (view.phase !== 'play' || view.paused || view.pinned.length < 2 || Date.now() < holdUntil) return;
    const i = view.pinned.findIndex((p) => p.id === spot);
    spot = view.pinned[(i + 1) % view.pinned.length].id;
    render();
  }, ROTATE_MS);

  let lastFocusKey = '';
  return {
    update(v) {
      const prev = view;
      view = v;
      clock.sync(v);
      if (v.phase !== 'ended') endPage = 0;
      // ראיה חדשה או בקשת "הצג בטלוויזיה": קופצים אליה
      const fk = `${v.focus}:${v.focusSeq}:${v.pinned.length}`;
      if (v.focus && fk !== lastFocusKey) {
        spot = v.focus;
        holdUntil = Date.now() + HOLD_MS;
      }
      lastFocusKey = fk;
      if (!v.pinned.some((p) => p.id === spot)) spot = v.pinned.at(-1)?.id || null;
      // באנר לאירועים חדשים
      const f = v.feed.at(-1);
      if (f && f.id > lastFeed) {
        if (prev && (f.kind === 'break' || f.kind === 'act' || f.kind === 'event')) {
          banner = f;
          const mine = f.id;
          setTimeout(() => {
            if (banner?.id === mine) {
              banner = null;
              render();
            }
          }, 4500);
          f.kind === 'break' ? sfx.drama() : sfx.ping();
        }
        lastFeed = f.id;
      }
      render();
    },
  };
}
