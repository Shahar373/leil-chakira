// הטלפון של הקורבן: מסך בית, הודעות, גלריה, פתקים, ומטה החקירה.
import { esc, para, tts, sfx, makeNotifier, renderKeepScroll } from '../shared/util.js';
import { newPanelState, panelHTML, panelAction, lobbyHTML, overlayHTML, endingHTML, pinButton } from '../shared/panel.js';

export function mount(root, ctx) {
  let view = null;
  const ui = { screen: 'home', id: null, panel: newPanelState(), transcripts: {}, playing: null };
  const notifier = makeNotifier('victim', (open) => {
    if (open.app === 'chat') go('chat', open.id);
    else if (open.app === 'gallery') go('photo', open.id);
    else if (open.app === 'note') go('note', open.id);
  });

  const opened = new Set();
  const openOnce = (id) => {
    if (opened.has(id)) return;
    opened.add(id);
    ctx.act({ a: 'open', id });
  };

  function go(screen, id = null) {
    opened.clear();
    tts.stop();
    ui.playing = null;
    ui.screen = screen;
    ui.id = id;
    render();
  }

  const nowTime = () => new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const statusBar = () =>
    `<div class="statusbar"><span>${nowTime()}</span><span class="sb-icons">📶 🔋</span></div>`;
  const header = (title, sub, back = 'home', extra = '') =>
    `<div class="appbar"><button class="back" data-act="go" data-screen="${back}">›</button><div class="appbar-title"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${extra}</div>`;

  function home(p) {
    const unreadChats = p.chats.reduce((n, c) => n + c.unread, 0);
    const unreadG = p.gallery.filter((g) => g.unread).length;
    const unreadN = p.notes.filter((n) => n.unread).length;
    const app = (screen, icon, label, badge, cls = '') =>
      `<button class="app ${cls}" data-act="go" data-screen="${screen}"><span class="app-icon">${icon}${badge ? `<i class="badge">${badge}</i>` : ''}</span><span>${label}</span></button>`;
    const act = view.acts[view.act - 1];
    return `${statusBar()}<div class="home" style="${p.wallpaper ? `background:${esc(p.wallpaper)}` : ''}">
      <div class="home-clock">${nowTime()}</div>
      <div class="home-owner">הטלפון של ${esc(p.owner)}</div>
      <div class="home-act">${esc(act.title)} · ${esc(act.subtitle)}</div>
      <div class="apps">
        ${app('chats', '💬', 'הודעות', unreadChats, 'wa')}
        ${app('gallery', '🖼️', 'גלריה', unreadG, 'gal')}
        ${app('notes', '📝', 'פתקים', unreadN, 'nt')}
        ${app('panel', '🔍', 'מטה החקירה', view.proposal && view.proposal.by !== 'victim' ? '!' : 0, 'hq')}
      </div>
    </div>`;
  }

  function chats(p) {
    const list = [...p.chats].sort((a, b) => (b.unread > 0) - (a.unread > 0));
    return `${statusBar()}${header('הודעות', '', 'home')}<div class="list" data-scroll>${list
      .map((c) => {
        const last = c.messages.at(-1);
        const prev = !last ? '' : last.kind === 'deleted' ? '🚫 הודעה זו נמחקה' : last.kind === 'voice' ? '🎤 הודעה קולית' : last.kind === 'image' ? '📷 תמונה' : last.text;
        return `<button class="chat-row" data-act="go" data-screen="chat" data-id="${esc(c.id)}">
          <span class="avatar">${esc(c.emoji)}</span>
          <span class="chat-row-main"><b>${esc(c.name)}</b><small>${esc(prev || '')}</small></span>
          <span class="chat-row-side"><small>${esc(last?.time || '')}</small>${c.unread ? `<i class="badge">${c.unread}</i>` : ''}</span>
        </button>`;
      })
      .join('')}</div>`;
  }

  function bubble(m, group) {
    let inner = '';
    if (m.kind === 'deleted') inner = `<span class="deleted">🚫 הודעה זו נמחקה</span>`;
    else {
      if (m.recovered) inner += `<span class="recovered">♻️ הודעה מחוקה ששוחזרה</span>`;
      if (m.image)
        inner += `<div class="msg-img" style="background:${esc(m.image.bg || '#ddd')}">${m.image.svg || `<span>${esc(m.image.emoji || '🖼️')}</span>`}${m.image.caption ? `<small>${esc(m.image.caption)}</small>` : ''}</div>`;
      if (m.kind === 'voice') {
        const open = ui.transcripts[m.id];
        inner += `<div class="voice ${ui.playing === m.id ? 'playing' : ''}"><button class="voice-play" data-act="voice" data-id="${esc(m.id)}">${ui.playing === m.id ? '⏸' : '▶'}</button><span class="wave"></span><small>${esc(m.duration || '')}</small></div>
          ${open ? `<div class="transcript">${esc(m.transcript)}</div>` : `<button class="linkbtn" data-act="transcript" data-id="${esc(m.id)}">הצג תמלול</button>`}`;
      }
      if (m.text) inner += `<span>${para(m.text)}</span>`;
    }
    return `<div class="msg ${m.me ? 'me' : 'them'}">
      <div class="bubble">${group && !m.me ? `<b class="sender" style="color:${esc(m.color || '#555')}">${esc(m.name)}</b>` : ''}${inner}<time>${esc(m.time)}</time></div>
      ${m.evidence ? `<div class="msg-pin">${pinButton(m.evidence)}</div>` : ''}
    </div>`;
  }

  function chat(p) {
    const c = p.chats.find((x) => x.id === ui.id);
    if (!c) return (ui.screen = 'chats'), chats(p);
    let day = -1;
    const body = c.messages
      .map((m) => {
        let sep = '';
        if (m.day !== day) {
          day = m.day;
          sep = `<div class="daysep"><span>${esc(view.dayLabels[day] || '')}</span></div>`;
        }
        return sep + bubble(m, c.type === 'group');
      })
      .join('');
    return `${statusBar()}${header(c.name, c.sub, 'chats', `<span class="avatar small">${esc(c.emoji)}</span>`)}<div class="chat" data-scroll>${body}</div>
      <div class="composer"><span>אין אפשרות לשלוח הודעות מהמכשיר הזה</span></div>`;
  }

  const thumb = (g) =>
    g.locked
      ? `<div class="thumb locked"><span>🗑️</span><small>קובץ מחוק</small></div>`
      : `<button class="thumb" data-act="go" data-screen="photo" data-id="${esc(g.id)}" style="background:${esc(g.bg || '#ddd')}">${g.svg || `<span>${esc(g.emoji || '🖼️')}</span>`}<small>${esc(g.time)}</small>${g.unread ? '<i class="dot"></i>' : ''}</button>`;

  function gallery(p) {
    const normal = p.gallery.filter((g) => !g.deleted);
    const del = p.gallery.filter((g) => g.deleted);
    return `${statusBar()}${header('גלריה', `${normal.length} פריטים`, 'home')}<div class="gallery" data-scroll>
      <div class="grid">${normal.map(thumb).join('')}</div>
      ${del.length ? `<h4>נמחקו לאחרונה</h4><div class="grid">${del.map(thumb).join('')}</div>` : ''}
    </div>`;
  }

  function photo(p) {
    const g = p.gallery.find((x) => x.id === ui.id && !x.locked);
    if (!g) return (ui.screen = 'gallery'), gallery(p);
    return `${statusBar()}${header(g.title, `${view.dayLabels[g.day] || ''} · ${g.time}`, 'gallery')}<div class="photo" data-scroll>
      <div class="photo-img" style="background:${esc(g.bg || '#ddd')}">${g.svg || `<span>${esc(g.emoji || '🖼️')}</span>`}</div>
      ${g.caption ? `<p class="photo-cap">${para(g.caption)}</p>` : ''}
      <div class="center">${pinButton(g.evidence)}</div>
    </div>`;
  }

  function notes(p) {
    return `${statusBar()}${header('פתקים', '', 'home')}<div class="list notes" data-scroll>${p.notes
      .map(
        (n) =>
          `<button class="note-row" data-act="go" data-screen="note" data-id="${esc(n.id)}"><b>${esc(n.title)}${n.unread ? ' <i class="dot"></i>' : ''}</b><small>${esc(n.time)} · ${esc(n.body.split('\n')[0].slice(0, 40))}</small></button>`,
      )
      .join('')}</div>`;
  }

  function note(p) {
    const n = p.notes.find((x) => x.id === ui.id);
    if (!n) return (ui.screen = 'notes'), notes(p);
    return `${statusBar()}${header('פתקים', '', 'notes')}<div class="note" data-scroll><h2>${esc(n.title)}</h2><small>${esc(n.time)}</small><p>${para(n.body)}</p><div class="center">${pinButton(n.evidence)}</div></div>`;
  }

  function markSeen(p) {
    if (ui.screen === 'chat') {
      const c = p.chats.find((x) => x.id === ui.id);
      if (c) {
        if (c.unread) ctx.act({ a: 'seen', id: c.id, n: c.messages.length });
        openOnce(c.id);
        for (const m of c.messages) if (m.kind !== 'deleted') openOnce(m.id);
      }
    } else if (ui.screen === 'photo' || ui.screen === 'note') {
      const list = ui.screen === 'photo' ? p.gallery : p.notes;
      const it = list.find((x) => x.id === ui.id);
      if (it?.unread) ctx.act({ a: 'seen', id: it.id, n: 1 });
      if (it) openOnce(it.id);
    }
  }

  function render() {
    if (!view) return;
    let html;
    let key = ui.screen + ':' + ui.id;
    let bottom = false;
    if (view.phase === 'lobby') (html = lobbyHTML(view)), (key = 'lobby');
    else if (view.phase === 'ended') (html = endingHTML(view)), (key = 'ended');
    else {
      const p = view.phone;
      if (ui.screen === 'home') html = home(p);
      else if (ui.screen === 'chats') html = chats(p);
      else if (ui.screen === 'chat') (html = chat(p)), (bottom = true);
      else if (ui.screen === 'gallery') html = gallery(p);
      else if (ui.screen === 'photo') html = photo(p);
      else if (ui.screen === 'notes') html = notes(p);
      else if (ui.screen === 'note') html = note(p);
      else html = `${statusBar()}${header('מטה החקירה', `${view.acts[view.act - 1].title}`, 'home')}<div class="panel" data-scroll>${panelHTML(view, ui.panel)}</div>`;
      html += overlayHTML(view);
      markSeen(p);
    }
    renderKeepScroll(root, `<div class="phone victim">${html}</div>`, key, { bottom });
  }

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const d = el.dataset;
    if (d.act === 'go') return go(d.screen, d.id || null);
    if (d.act === 'transcript') {
      ui.transcripts[d.id] = true;
      return render();
    }
    if (d.act === 'voice') {
      const m = view.phone.chats.flatMap((c) => c.messages).find((m) => m.id === d.id);
      if (!m) return;
      if (ui.playing === d.id) {
        tts.stop();
        ui.playing = null;
        return render();
      }
      // הקראה אם יש קול עברי במכשיר. אם אין, פשוט מציגים את התמלול.
      ui.transcripts[d.id] = true;
      const ok = tts.speak(m.transcript, () => {
        ui.playing = null;
        render();
      });
      ui.playing = ok ? d.id : null;
      return render();
    }
    if (d.act === 'pin') sfx.soft();
    panelAction(d.act, d, ctx, ui.panel, render);
  });

  setInterval(() => {
    const el = root.querySelector('.statusbar span');
    if (el) el.textContent = nowTime();
  }, 20000);

  return {
    update(v) {
      const prevPhase = view?.phase;
      view = v;
      if (prevPhase && prevPhase !== v.phase) ui.screen = 'home';
      if (v.phase === 'ended' && prevPhase === 'play') sfx.drama();
      render();
      notifier.update(v);
    },
  };
}
