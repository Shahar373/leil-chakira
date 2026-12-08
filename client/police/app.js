// תיק המשטרה: מסמכים, חקירות (שאלות והטחת ראיות), ומטה החקירה.
import { esc, para, sfx, fmtClock, makeClock, makeNotifier, renderKeepScroll } from '../shared/util.js';
import { newPanelState, panelHTML, panelAction, lobbyHTML, overlayHTML, endingHTML, pinButton } from '../shared/panel.js';

const KIND = { report: 'דוח', testimony: 'עדות', document: 'מסמך', lab: 'מעבדה', photo: 'צילום' };

export function mount(root, ctx) {
  let view = null;
  const clock = makeClock();
  const ui = { tab: 'docs', id: null, panel: newPanelState(), confront: false };
  const notifier = makeNotifier('police', (open) => {
    if (open.app === 'doc') go('doc', open.id);
    else if (open.app === 'suspect') go('suspect', open.id);
  });

  function go(tab, id = null) {
    ui.tab = tab;
    ui.id = id;
    ui.confront = false;
    render();
  }

  const top = (title, back) =>
    `<div class="topbar">${back ? `<button class="back" data-act="go" data-tab="${back}">›</button>` : '<span class="shield">🛡️</span>'}<b>${esc(title)}</b><span class="top-clock" id="clock"></span></div>`;

  function nav() {
    const unread = view.file.documents.filter((d) => d.unread).length;
    const cur = ui.tab === 'doc' ? 'docs' : ui.tab === 'suspect' ? 'suspects' : ui.tab;
    const b = (id, icon, label, badge) =>
      `<button class="${cur === id ? 'sel' : ''}" data-act="go" data-tab="${id}"><span>${icon}${badge ? `<i class="badge">${badge}</i>` : ''}</span>${label}</button>`;
    return `<nav class="tabs">${b('docs', '📄', 'מסמכים', unread)}${b('suspects', '🎙️', 'חקירות', 0)}${b('panel', '🔍', 'מטה החקירה', view.proposal && view.proposal.by !== 'police' ? '!' : 0)}</nav>`;
  }

  function docs() {
    return `${top('תיק חקירה: ' + view.title)}<div class="body" data-scroll>${view.file.documents
      .map(
        (d) => `<button class="doc-row" data-act="go" data-tab="doc" data-id="${esc(d.id)}">
          <span class="doc-kind">${esc(KIND[d.kind] || 'מסמך')}</span>
          <span class="doc-main"><b>${esc(d.title)}</b><small>${esc(d.meta)}</small></span>
          ${d.unread ? '<i class="dot"></i>' : ''}${d.evidence?.pinned ? '<span>📌</span>' : ''}
        </button>`,
      )
      .join('')}</div>`;
  }

  function doc() {
    const d = view.file.documents.find((x) => x.id === ui.id);
    if (!d) return (ui.tab = 'docs'), docs();
    if (d.unread) ctx.act({ a: 'seen', id: d.id, n: 1 });
    ctx.act({ a: 'open', id: d.id });
    return `${top(KIND[d.kind] || 'מסמך', 'docs')}<div class="body" data-scroll><article class="paper">
      <div class="paper-stamp">משטרת ישראל · סודי</div>
      <h2>${esc(d.title)}</h2><small>${esc(d.meta)}</small>
      ${d.svg ? `<div class="paper-svg">${d.svg}</div>` : ''}
      <p>${para(d.body)}</p>
      <div class="center">${pinButton(d.evidence)}</div>
    </article></div>`;
  }

  function suspects() {
    return `${top('חדר חקירות')}<div class="body" data-scroll>
      <div class="budget">שאלות שנותרו: <b>${view.budgetLeft}</b><small>הטחת ראיה נכונה לא עולה שאלה. הטחה שגויה משתיקה את החשוד לזמן מה.</small></div>
      ${view.suspects
        .map(
          (s) => `<button class="sus-row" data-act="go" data-tab="suspect" data-id="${esc(s.id)}">
          <span class="avatar" style="background:${esc(s.color)}">${esc(s.emoji)}</span>
          <span class="doc-main"><b>${esc(s.name)}</b><small>${esc(s.role)}</small></span>
          ${s.breaks ? `<span class="broke">נשבר ×${s.breaks}</span>` : ''}
        </button>`,
        )
        .join('')}</div>`;
  }

  function suspect() {
    const s = view.suspects.find((x) => x.id === ui.id);
    const it = view.file.suspects.find((x) => x.id === ui.id);
    if (!s || !it) return (ui.tab = 'suspects'), suspects();
    const cooling = it.cooldownUntil > clock.now();
    const lines = it.transcript
      .map((l) => {
        if (l.k === 's')
          return `<div class="line them ${l.current ? '' : 'old'}"><div class="say"><small>${l.current ? 'הגרסה הנוכחית' : 'גרסה קודמת'}</small>${para(l.text)}</div>${l.evidence ? pinButton(l.evidence) : ''}</div>`;
        if (l.k === 'q')
          return `<div class="line me"><div class="say">${esc(l.text)}</div></div><div class="line them"><div class="say">${para(l.answer)}</div>${l.evidence ? pinButton(l.evidence) : ''}</div>`;
        return `<div class="line me"><div class="say confront">📌 מטיחים: ${esc(l.ev)}</div></div><div class="line them ${l.r}"><div class="say">${l.r === 'break' ? '<small>💥 הגרסה נשברה</small>' : ''}${para(l.text)}</div></div>`;
      })
      .join('');
    let actions;
    if (cooling) {
      actions = `<div class="cooldown">${esc(s.name)} נעלב/ה ומסרב/ת לדבר עוד <b id="cool" data-until="${it.cooldownUntil}"></b></div>`;
    } else if (ui.confront) {
      actions = `<div class="sheet"><h4>איזו ראיה להטיח ב${esc(s.name)}?</h4>
        ${view.pinned.length ? view.pinned.map((p) => `<button class="option" data-act="confront" data-ev="${esc(p.id)}">${p.owner === 'victim' ? '📱' : '🗂️'} ${esc(p.title)}</button>`).join('') : '<p class="hint-text">אין ראיות על הלוח. מסמנים ראיה ללוח בשני הטלפונים, ואז אפשר להטיח אותה.</p>'}
        <button class="btn ghost" data-act="confront-cancel">ביטול</button></div>`;
    } else {
      actions = `<div class="qs">
        ${it.questions.map((q) => `<button class="option" data-act="ask" data-q="${esc(q.id)}" ${view.budgetLeft > 0 ? '' : 'disabled'}>❓ ${esc(q.text)}</button>`).join('')}
        ${it.questions.length && view.budgetLeft <= 0 ? '<p class="hint-text">נגמרו השאלות למערכה הזו. הטחת ראיות עדיין אפשרית.</p>' : ''}
        <button class="btn danger" data-act="confront-open">📌 הטח ראיה</button>
      </div>`;
    }
    return `${top(s.name, 'suspects')}<div class="body room" data-scroll>
      <div class="sus-head"><span class="avatar big" style="background:${esc(s.color)}">${esc(s.emoji)}</span><div><b>${esc(s.name)}</b><small>${esc(s.role)} · ${esc(s.desc)}</small></div></div>
      ${lines}${actions}</div>`;
  }

  function render() {
    if (!view) return;
    let html;
    let key = ui.tab + ':' + ui.id;
    let bottom = false;
    if (view.phase === 'lobby') (html = lobbyHTML(view)), (key = 'lobby');
    else if (view.phase === 'ended') (html = endingHTML(view)), (key = 'ended');
    else {
      if (ui.tab === 'docs') html = docs();
      else if (ui.tab === 'doc') html = doc();
      else if (ui.tab === 'suspects') html = suspects();
      else if (ui.tab === 'suspect') (html = suspect()), (bottom = true);
      else html = `${top('מטה החקירה')}<div class="body panel" data-scroll>${panelHTML(view, ui.panel)}</div>`;
      html += nav() + overlayHTML(view);
    }
    renderKeepScroll(root, `<div class="phone police">${html}</div>`, key, { bottom });
    tickClock();
  }

  function tickClock() {
    const el = root.querySelector('#clock');
    if (el) el.textContent = fmtClock(clock.now());
    const cool = root.querySelector('#cool');
    if (cool) {
      const left = Number(cool.dataset.until) - clock.now();
      if (left <= 0) render();
      else cool.textContent = fmtClock(left);
    }
  }
  setInterval(tickClock, 500);

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const d = el.dataset;
    switch (d.act) {
      case 'go':
        return go(d.tab, d.id || null);
      case 'ask':
        return ctx.act({ a: 'ask', q: d.q });
      case 'confront-open':
        ui.confront = true;
        return render();
      case 'confront-cancel':
        ui.confront = false;
        return render();
      case 'confront':
        ui.confront = false;
        return ctx.act({ a: 'confront', suspect: ui.id, ev: d.ev });
    }
    if (d.act === 'pin') sfx.soft();
    panelAction(d.act, d, ctx, ui.panel, render);
  });

  return {
    update(v) {
      const prev = view;
      view = v;
      clock.sync(v);
      if (prev && prev.phase !== v.phase) ui.tab = 'docs';
      if (v.phase === 'ended' && prev?.phase === 'play') sfx.drama();
      const b = (x) => x?.suspects.reduce((n, s) => n + s.breaks, 0) || 0;
      if (prev && b(v) > b(prev)) sfx.drama();
      render();
      notifier.update(v);
    },
  };
}
