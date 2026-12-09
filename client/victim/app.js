// הטלפון של הקורבן: מסך בית, הודעות, גלריה, פתקים, חיפוש ומטה החקירה.
import { esc, plural, markText, snippet, tts, sfx, toast, store, makeClock, makeNotifier, makeFeedWatch, makeRouter, makeSeenTracker, renderKeepScroll, tickTimers, bindHold, forgetScroll } from '../shared/util.js';
import { newPanelState, fixPanelState, panelHTML, panelAction, panelBadge, lobbyHTML, overlayHTML, endingHTML, pinButton, miniPin, pauseButton, lockHTML, unlockAction } from '../shared/panel.js';

const PARENT = { chat: 'chats', photo: 'gallery', note: 'notes' };
const SCREENS = ['home', 'chats', 'chat', 'gallery', 'photo', 'notes', 'note', 'search', 'panel'];
const UI_KEY = 'lc:ui:victim';

export function mount(root, ctx) {
  let view = null;
  const clock = makeClock();
  const ui = { screen: 'home', id: null, q: '', panel: newPanelState() };
  // מצב זמני של המסך הנוכחי: מה היה חדש כשנכנסנו, לאן לגלול, מה להדגיש
  let t = { enter: true, fresh: new Set(), hl: null, mark: '', toBottom: false };
  const transcripts = {};
  let playing = null;
  let restored = false;

  const seen = makeSeenTracker((ids) => ctx.act({ a: 'seen', ids }, { quiet: true }));
  const feedWatch = makeFeedWatch('victim');
  const notifier = makeNotifier('victim', (open) => {
    if (open.app === 'chat') go('chat', open.id);
    else if (open.app === 'gallery') go(open.id ? 'photo' : 'gallery', open.id);
    else if (open.app === 'note') go(open.id ? 'note' : 'notes', open.id);
    else if (open.app === 'panel') openPanel(open.tab);
  });
  const route = () => ({ screen: ui.screen, id: ui.id });
  const router = makeRouter(
    (r) => show(r.screen, r.id),
    () => {
      if (ui.panel.pauseAsk) return (ui.panel.pauseAsk = false), render(), true;
      return false;
    },
  );

  function show(screen, id = null, extra = {}) {
    tts.stop();
    playing = null;
    ui.screen = SCREENS.includes(screen) ? screen : 'home';
    ui.id = id;
    t = { enter: true, fresh: new Set(), hl: null, mark: '', toBottom: false, ...extra };
    render();
  }
  function go(screen, id = null, extra = {}) {
    router.go({ screen, id });
    show(screen, id, extra);
  }
  function up() {
    const r = { screen: PARENT[ui.screen] || 'home', id: null };
    if (!router.up(r)) show(r.screen, null);
  }
  function openPanel(tab) {
    if (tab) ui.panel.tab = tab;
    if (ui.screen === 'panel') render();
    else go('panel');
  }

  const tx = (s) => markText(s, t.mark);
  const statusBar = () =>
    `<div class="statusbar"><span class="sb-clock">⏱ <span data-clock>00:00</span></span><span class="sb-act" dir="auto">${esc(view.acts[view.act - 1]?.title || '')}</span></div>`;
  const header = (title, sub, extra = '') =>
    `<div class="appbar"><button class="back" data-act="up" aria-label="חזרה">›</button>${extra}<div class="appbar-title"><b dir="auto">${esc(title)}</b>${sub ? `<small dir="auto">${esc(sub)}</small>` : ''}</div>${pauseButton()}</div>`;

  const counts = (p) => ({
    chats: p.chats.reduce((n, c) => n + c.unread, 0),
    gallery: p.gallery.filter((g) => g.isNew).length,
    notes: p.notes.filter((n) => n.isNew).length,
    panel: panelBadge(view, notifier),
  });

  function nav(p) {
    const c = counts(p);
    const cur = PARENT[ui.screen] || ui.screen;
    const b = (screen, icon, label, badge) =>
      `<button class="${cur === screen ? 'sel' : ''}" data-act="go" data-screen="${screen}" ${cur === screen ? 'aria-current="page"' : ''}><span>${icon}${badge ? `<i class="badge">${badge}</i>` : ''}</span>${label}</button>`;
    return `<nav class="vnav" aria-label="ניווט">${b('chats', '💬', 'הודעות', c.chats)}${b('gallery', '🖼️', 'גלריה', c.gallery)}${b('notes', '📝', 'פתקים', c.notes)}${b('search', '🔎', 'חיפוש', 0)}${b('panel', '🕵️', 'המטה', c.panel)}</nav>`;
  }

  function home(p) {
    const c = counts(p);
    const app = (screen, icon, label, badge, cls = '') =>
      `<button class="app ${cls}" data-act="go" data-screen="${screen}"><span class="app-icon">${icon}${badge ? `<i class="badge">${badge}</i>` : ''}</span><span>${label}</span></button>`;
    const act = view.acts[view.act - 1];
    return `<div class="statusbar"><span class="sb-act">הטלפון של ${esc(p.owner)}</span>${pauseButton()}</div><div class="home" style="${p.wallpaper ? `background:${esc(p.wallpaper)}` : ''}">
      <div class="home-clock" data-clock aria-label="שעון המשחק">00:00</div>
      <div class="home-owner">זמן חקירה</div>
      <div class="home-act" dir="auto">${esc(act.title)} · ${esc(act.subtitle)}</div>
      <button class="home-search" data-act="go" data-screen="search">🔎 חיפוש בטלפון</button>
      <div class="apps">
        ${app('chats', '💬', 'הודעות', c.chats, 'wa')}
        ${app('gallery', '🖼️', 'גלריה', c.gallery, 'gal')}
        ${app('notes', '📝', 'פתקים', c.notes, 'nt')}
        ${app('panel', '🕵️', 'מטה החקירה', c.panel, 'hq')}
      </div>
    </div>`;
  }

  function chats(p) {
    const list = [...p.chats].sort((a, b) => (b.unread > 0) - (a.unread > 0));
    return `${statusBar()}${header('הודעות', '')}<div class="list" data-scroll>${list
      .map((c) => {
        const last = c.messages.at(-1);
        let prev = '';
        if (c.lock) prev = '🔒 שיחה נעולה';
        else if (last) {
          prev = last.kind === 'deleted' ? '🚫 הודעה זו נמחקה' : last.kind === 'voice' ? '🎤 הודעה קולית' : last.image ? '📷 תמונה' : last.text || '';
          if (c.type === 'group' && !last.me && last.name && last.kind !== 'system') prev = `${last.name}: ${prev}`;
        }
        return `<button class="chat-row" data-act="go" data-screen="chat" data-id="${esc(c.id)}">
          <span class="avatar">${esc(c.emoji)}</span>
          <span class="chat-row-main"><b dir="auto">${esc(c.name)}</b><small dir="auto">${esc(prev)}</small></span>
          <span class="chat-row-side"><small>${esc(last?.time || '')}</small>${c.unread ? `<i class="badge">${c.unread}</i>` : ''}</span>
        </button>`;
      })
      .join('')}</div>`;
  }

  function bubble(m, group, quiet) {
    if (m.kind === 'system') return `<div class="daysep sys" data-k="${esc(m.key)}"><span dir="auto">${tx(m.text)}</span></div>`;
    let inner = '';
    if (m.kind === 'deleted') inner = `<span class="deleted">🚫 הודעה זו נמחקה</span>`;
    else {
      if (m.recovered) inner += `<span class="recovered">♻️ הודעה מחוקה ששוחזרה</span>`;
      if (m.image)
        inner += `<div class="msg-img" style="background:${esc(m.image.bg || '#ddd')}">${m.image.svg || `<span>${esc(m.image.emoji || '🖼️')}</span>`}${m.image.caption ? `<small dir="auto">${tx(m.image.caption)}</small>` : ''}</div>`;
      if (m.kind === 'voice') {
        const open = transcripts[m.id] || (t.mark && m.transcript);
        inner += `<div class="voice ${playing === m.id ? 'playing' : ''}"><button class="voice-play" data-act="voice" data-id="${esc(m.id)}" aria-label="${playing === m.id ? 'עצירה' : 'השמעת ההודעה הקולית'}">${playing === m.id ? '⏸' : '▶'}</button><span class="wave"></span><small>${esc(m.duration || '')}</small></div>
          ${open ? `<div class="transcript" dir="auto">${tx(m.transcript)}</div>` : `<button class="linkbtn" data-act="transcript" data-id="${esc(m.id)}">לקרוא תמלול</button>`}`;
      }
      if (m.text) inner += `<span dir="auto">${tx(m.text)}</span>`;
    }
    const fresh = !quiet && (m.isNew || t.fresh.has(m.key));
    return `<div class="msg ${m.me ? 'me' : 'them'} ${fresh ? 'new' : ''} ${t.hl === m.key ? 'hl' : ''}" data-k="${esc(m.key)}" ${m.isNew ? `data-newkey="${esc(m.key)}"` : ''}>
      <div class="bubble">${group && !m.me ? `<b class="sender" style="color:${esc(m.color || '#555')}">${esc(m.name)}</b>` : ''}${inner}<time>${esc(m.time)}</time></div>
      ${miniPin(m.pin)}
    </div>`;
  }

  function chat(p) {
    const c = p.chats.find((x) => x.id === ui.id);
    if (!c) return (ui.screen = 'chats'), (ui.id = null), chats(p);
    const head = `${statusBar()}${header(c.name, c.sub, `<span class="avatar small">${esc(c.emoji)}</span>`)}`;
    if (c.lock) return `${head}<div class="chat locked" data-scroll>${lockHTML(c.id, c.lock, clock.now())}</div>`;
    if (t.enter) t.fresh = new Set(c.messages.filter((m) => m.isNew).map((m) => m.key));
    const isFresh = (m) => m.isNew || t.fresh.has(m.key);
    // צ'אט שכולו חדש (פתיחה ראשונה): בלי מפריד ובלי הדגשות, פשוט קוראים מההתחלה
    const quiet = c.messages.every((m) => isFresh(m) || m.kind === 'deleted' || m.kind === 'system');
    let day = -1;
    let sep = quiet;
    const body = c.messages
      .map((m) => {
        let pre = '';
        if (m.day !== day) {
          day = m.day;
          pre = `<div class="daysep"><span>${esc(view.dayLabels[day] || '')}</span></div>`;
        }
        if (!sep && isFresh(m)) {
          sep = true;
          pre += `<div class="newsep" data-newsep><span>הודעות חדשות</span></div>`;
        }
        return pre + bubble(m, c.type === 'group', quiet);
      })
      .join('');
    return `${head}<div class="chat" data-scroll>${body || '<div class="empty">אין הודעות.</div>'}</div>`;
  }

  const art = (g, cls) => `<div class="${cls}" style="background:${esc(g.bg || '#ddd')}">${g.svg || `<span>${esc(g.emoji || '🖼️')}</span>`}</div>`;
  function thumb(g) {
    if (g.gone) return `<div class="thumb locked" data-id="${esc(g.id)}"><span>🗑️</span><small>קובץ מחוק</small></div>`;
    if (g.lock) return `<button class="thumb locked" data-act="go" data-screen="photo" data-id="${esc(g.id)}" aria-label="פריט נעול"><span>🔒</span><small>נעול</small></button>`;
    return `<button class="thumb" data-act="go" data-screen="photo" data-id="${esc(g.id)}" style="background:${esc(g.bg || '#ddd')}" aria-label="${esc(g.title)}">${g.svg || `<span>${esc(g.emoji || '🖼️')}</span>`}<small>${esc(g.time)}</small>${g.isNew ? '<i class="dot"></i>' : ''}${g.pin?.pinned ? '<i class="tpin">📌</i>' : ''}</button>`;
  }

  function gallery(p) {
    const normal = p.gallery.filter((g) => !g.deleted);
    const del = p.gallery.filter((g) => g.deleted);
    return `${statusBar()}${header('גלריה', plural(normal.length, 'פריט אחד', 'פריטים'))}<div class="gallery" data-scroll>
      <div class="grid">${normal.map(thumb).join('')}</div>
      ${del.length ? `<h4>נמחקו לאחרונה</h4><div class="grid">${del.map(thumb).join('')}</div>` : ''}
    </div>`;
  }

  function photo(p) {
    const g = p.gallery.find((x) => x.id === ui.id && !x.gone);
    if (!g) return (ui.screen = 'gallery'), (ui.id = null), gallery(p);
    if (g.lock) return `${statusBar()}${header('פריט נעול', '')}<div class="photo" data-scroll>${lockHTML(g.id, g.lock, clock.now())}</div>`;
    if (g.isNew) seen.add([g.key]);
    return `${statusBar()}${header(g.title, `${view.dayLabels[g.day] || ''} · ${g.time}`)}<div class="photo" data-scroll>
      ${art(g, 'photo-img')}
      ${g.caption ? `<p class="photo-cap" dir="auto">${tx(g.caption)}</p>` : ''}
      <div class="center">${pinButton(g.pin)}</div>
    </div>`;
  }

  function notes(p) {
    return `${statusBar()}${header('פתקים', '')}<div class="list notes" data-scroll>${p.notes
      .map(
        (n) =>
          `<button class="note-row" data-act="go" data-screen="note" data-id="${esc(n.id)}"><b dir="auto">${esc(n.title)}${n.isNew ? ' <i class="dot"></i>' : ''}${n.pin?.pinned ? ' 📌' : ''}</b><small dir="auto">${esc(n.time)} · ${n.lock ? '🔒 נעול' : esc(n.body.split('\n')[0].slice(0, 40))}</small></button>`,
      )
      .join('')}</div>`;
  }

  function note(p) {
    const n = p.notes.find((x) => x.id === ui.id);
    if (!n) return (ui.screen = 'notes'), (ui.id = null), notes(p);
    if (n.lock) return `${statusBar()}${header('פתקים', '')}<div class="note" data-scroll><h2 dir="auto">${esc(n.title)}</h2>${lockHTML(n.id, n.lock, clock.now())}</div>`;
    if (n.isNew) seen.add([n.key]);
    return `${statusBar()}${header('פתקים', '')}<div class="note" data-scroll><h2 dir="auto">${esc(n.title)}</h2><small>${esc(n.time)}</small><p dir="auto">${tx(n.body)}</p><div class="center">${pinButton(n.pin)}</div></div>`;
  }

  function searchResults(p) {
    const q = ui.q.trim();
    if (q.length < 2) return '<div class="empty">מחפשים בכל ההודעות, הפתקים והתמונות שפתוחים בטלפון הזה.<br>הקלידו לפחות שתי אותיות.</div>';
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
      if (n.lock) continue;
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
    return `${statusBar()}${header('חיפוש', '')}<div class="searchbar"><input type="search" class="search-input" data-keep="search" data-search dir="auto" placeholder="חיפוש בהודעות, בפתקים ובגלריה" aria-label="חיפוש" value="${esc(ui.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="list results" data-scroll><div data-dyn="results">${searchResults(p)}</div></div>`;
  }

  function render() {
    if (!view) return;
    let html;
    let key = ui.screen + ':' + (ui.id || '');
    const opts = {};
    if (view.phase === 'lobby') (html = lobbyHTML(view)), (key = 'lobby');
    else if (view.phase === 'ended') (html = endingHTML(view)), (key = 'ended');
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
      else html = `${statusBar()}${header('מטה החקירה', `${view.acts[view.act - 1].title}`)}<div class="panel" data-scroll>${panelHTML(view, ui.panel, { notifier })}</div>`;
      if (ui.screen !== 'home') html += nav(p);
      html += overlayHTML(view, ui.panel);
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
    if (replaced) {
      seen.observe(root);
      tick();
    }
    store.set('sessionStorage', UI_KEY, { gameId: view.gameId, ui });
  }

  const tick = () => tickTimers(root, clock.now(), render);
  setInterval(tick, 500);

  const env = { ctx, ui: ui.panel, rerender: render, view: () => view, notifier, openPanel };
  bindHold(root, (name) => panelAction(name, {}, env));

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
        return go(d.screen, d.id || null);
      case 'up':
        return up();
      case 'result':
        return go(d.screen, d.id || null, { hl: d.k || null, mark: ui.q.trim() });
      case 'src':
        return openSource(d.ev);
      case 'unlock':
        return unlockAction(root, d, ctx);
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

  return {
    update(v) {
      const prev = view;
      view = v;
      clock.sync(v);
      if (!prev) {
        // טעינה מחדש באמצע המשחק: חוזרים למסך שבו היינו
        const saved = store.get('sessionStorage', UI_KEY, null);
        if (saved?.gameId === v.gameId && saved.ui) {
          Object.assign(ui, { screen: SCREENS.includes(saved.ui.screen) ? saved.ui.screen : 'home', id: saved.ui.id || null, q: saved.ui.q || '' });
          Object.assign(ui.panel, fixPanelState(saved.ui.panel));
          restored = true;
        } else forgetScroll();
        router.init(route(), { screen: 'home', id: null });
      } else if (prev.gameId !== v.gameId || prev.phase !== v.phase) {
        // משחק חדש או מעבר שלב: מתחילים ממסך הבית
        if (prev.gameId !== v.gameId) {
          Object.assign(ui.panel, newPanelState());
          ui.q = '';
          forgetScroll();
          seen.reset();
        }
        ui.screen = 'home';
        ui.id = null;
        router.replace(route());
        t.enter = true;
      }
      if (v.phase === 'ended' && prev?.phase === 'play') sfx.drama();
      render();
      notifier.update(v);
      feedWatch.update(v);
      render(); // תגי ההתראות מתעדכנים אחרי notifier (בלי שינוי: לא נוגעים ב-DOM)
    },
  };
}
