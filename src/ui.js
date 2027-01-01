/* BatZap — interface (painel lateral estilo Apple, em Shadow DOM) */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const { store, runner, media, bridge } = ZF;
  if (document.getElementById('zf-host')) return; // evita injeção dupla

  /* ============================== Helpers ============================== */
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false && k !== 'disabled' && k !== 'draggable') continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  const ICONS = {
    bat: '<path class="f" d="M11.89 17.46C11.81 17.08 11.44 16.30 11.01 15.65C10.67 15.14 9.92 14.36 9.48 14.07C8.37 13.34 7.08 13.14 5.73 13.49C5.19 13.62 5.22 13.63 5.13 13.36C5.08 13.22 4.96 12.94 4.86 12.71C4.21 11.33 3.24 10.47 1.93 10.12C1.45 9.99 0.43 9.88 0.16 9.93C-0.05 9.97 -0.04 9.92 0.20 9.62C0.74 8.92 1.62 8.19 2.63 7.58C3.53 7.05 4.78 6.52 5.40 6.41C5.53 6.38 5.55 6.39 5.55 6.48C5.55 6.68 5.78 7.07 6.07 7.38C6.77 8.12 7.98 8.71 9.23 8.89C9.51 8.93 9.81 8.96 9.90 8.96L10.07 8.96L10.07 8.73C10.07 8.44 10.18 7.85 10.31 7.46L10.42 7.15L10.50 7.41C10.62 7.76 10.91 8.32 11.07 8.51L11.20 8.67L11.44 8.58C11.75 8.46 12.29 8.46 12.63 8.58C12.87 8.67 12.89 8.67 12.96 8.59C13.06 8.49 13.28 7.98 13.41 7.58C13.47 7.40 13.53 7.23 13.56 7.21C13.63 7.12 13.93 8.34 13.93 8.75L13.93 8.95L14.32 8.93C16.15 8.85 17.47 8.17 18.52 6.78C18.72 6.52 18.82 6.42 18.89 6.42C18.95 6.42 19.19 6.48 19.41 6.54C20.51 6.86 22.01 7.84 23.15 8.97C23.55 9.37 24.00 9.91 24.00 10.00C24.00 10.02 23.90 10.02 23.78 10.00C23.39 9.93 22.56 9.95 22.20 10.03C21.72 10.13 21.07 10.45 20.66 10.79C20.07 11.26 19.62 11.85 19.01 12.95C18.82 13.28 18.67 13.56 18.66 13.57C18.65 13.57 18.44 13.52 18.18 13.46C17.55 13.29 16.67 13.25 16.09 13.36C15.11 13.56 14.12 14.18 13.37 15.04C12.83 15.68 12.25 16.69 12.02 17.38C11.98 17.51 11.94 17.62 11.93 17.62C11.92 17.62 11.90 17.55 11.89 17.46Z"/>',
    bolt: '<path class="f" d="M13.2 2.2 4.6 13.6a.6.6 0 0 0 .5 1h5.3l-1.1 7a.5.5 0 0 0 .9.4l8.6-11.4a.6.6 0 0 0-.5-1h-5.3l1.1-7a.5.5 0 0 0-.9-.4z"/>',
    text: '<path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3.5 20.5l1.5-4.6A8.5 8.5 0 1 1 21 11.5z"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="3.5"/><circle cx="9" cy="10" r="1.7"/><path d="m21 16-5-4.6L7.5 19.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
    micf: '<rect class="f" x="8.5" y="2.5" width="7" height="12" rx="3.5"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
    chevL: '<path d="m14.5 5-7 7 7 7"/>',
    chevR: '<path d="m9.5 5 7 7-7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    dots: '<circle class="f" cx="5.5" cy="12" r="1.6"/><circle class="f" cx="12" cy="12" r="1.6"/><circle class="f" cx="18.5" cy="12" r="1.6"/>',
    sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.3"/><circle cx="8" cy="17" r="2.3"/>',
    play: '<path class="f" d="M8 5.2v13.6a.5.5 0 0 0 .77.42l10.6-6.8a.5.5 0 0 0 0-.84L8.77 4.78A.5.5 0 0 0 8 5.2z"/>',
    pause: '<rect class="f" x="6.5" y="5" width="4" height="14" rx="1.2"/><rect class="f" x="13.5" y="5" width="4" height="14" rx="1.2"/>',
    stop: '<rect class="f" x="6" y="6" width="12" height="12" rx="2.5"/>',
    grip: '<g class="f"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></g>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4M9 15.2l2.2 2 3.8-4"/>',
    send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/>',
    up: '<path d="m6.5 14.5 5.5-5.5 5.5 5.5"/>',
    down: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
    refresh: '<path d="M19.5 11A7.5 7.5 0 1 0 17.3 16.3M19.5 4.5V11H13"/>',
    download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10.5 5-3v9l-5-3z"/>',
    upload: '<path d="M12 15V4M7.5 8 12 3.5 16.5 8M5 20h14"/>',
  };
  const ic = (n) => {
    const s = document.createElement('span');
    s.style.display = 'contents';
    s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
    return s;
  };
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const ALT = isMac ? '⌥' : 'Alt+';
  const fmtSec = (n) => (n < 60 ? `${n} s` : `${Math.floor(n / 60)} min${n % 60 ? ' ' + (n % 60) + ' s' : ''}`);
  const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const TYPE_LABEL = { text: 'Mensagem', image: 'Imagem', video: 'Vídeo', audio: 'Áudio' };
  const TYPE_ICON = { text: 'text', image: 'image', video: 'video', audio: 'mic' };

  /* ============================== Estado ============================== */
  const S = {
    funnels: [],
    settings: {},
    open: false,
    screen: 'home',
    editId: null,
    addOpen: false,
    busy: new Set(), // etapas processando arquivo
    rec: null, // gravação em andamento {stepId, recorder, t0, timer}
    player: null, // {stepId, audio, url}
  };
  const funnelById = (id) => S.funnels.find((f) => f.id === id);

  /* ============================== Host / Shadow ============================== */
  const host = document.createElement('div');
  host.id = 'zf-host';
  const root = host.attachShadow({ mode: 'open' });
  // impede que atalhos/colar/arrastar do WhatsApp interfiram no que é digitado no painel
  ['keydown', 'keyup', 'keypress', 'paste', 'copy', 'cut', 'dragenter', 'dragover', 'drop'].forEach((ev) => host.addEventListener(ev, (e) => e.stopPropagation()));

  const launcher = h('button', { class: 'launcher', title: 'Abrir BatZap', 'aria-label': 'Abrir BatZap', onclick: () => setOpen(true) }, ic('bat'), h('span', { class: 'ldot' }));
  // follow-up da conversa aberta, sempre à vista ao lado do chat
  const fuBtn = h('button', { class: 'launcher fu', hidden: true, onclick: () => { setOpen(true); if (S.screen !== 'plan') go('plans', { dir: 'fwd' }); } }, ic('clock'), h('span', { class: 'fn' }));
  // disparos automáticos da conversa aberta: abre a lista, um toque programa
  const autoBtn = h('button', { class: 'launcher au', hidden: true, title: 'Disparos automáticos', 'aria-label': 'Disparos automáticos', onclick: openAutos }, ic('cal'));
  const autosEl = h('div', { class: 'autos', popover: 'auto', role: 'dialog', 'aria-label': 'Disparos automáticos' });
  const bodyEl = h('div', { class: 'body' });
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'BatZap' }, bodyEl);
  const dockEl = h('div', { class: 'dock' });
  const toastsEl = h('div', { class: 'toasts' });
  root.append(h('style', {}, ZF.css), launcher, fuBtn, autoBtn, autosEl, sheet, dockEl, toastsEl);

  function applyTheme() {
    const d = document.documentElement;
    const b = document.body;
    const dark =
      d.classList.contains('dark') || (b && b.classList.contains('dark')) || (!(d.classList.contains('light') || (b && b.classList.contains('light'))) && matchMedia('(prefers-color-scheme: dark)').matches);
    host.dataset.theme = dark ? 'dark' : 'light';
  }
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  if (document.body) new MutationObserver(applyTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  applyTheme();

  /* ============================== Toast / Diálogo / Menu ============================== */
  function toast(msg, kind) {
    const t = h('div', { class: 'toast' + (kind === 'err' ? ' err' : ''), role: 'status' }, msg);
    toastsEl.append(t);
    setTimeout(() => t.remove(), kind === 'err' ? 4200 : 2400);
  }

  function confirmDialog({ title, message, ok = 'OK', cancel = 'Cancelar', danger = false }) {
    if (!S.open) setOpen(true); // atalhos de teclado: garante que o diálogo fique visível
    return new Promise((res) => {
      const done = (v) => {
        scrim.remove();
        res(v);
      };
      const scrim = h(
        'div',
        { class: 'scrim', onclick: (e) => e.target === scrim && done(false) },
        h(
          'div',
          { class: 'alert', role: 'alertdialog' },
          h('div', { class: 'at' }, title),
          message ? h('div', { class: 'am' }, message) : null,
          h('div', { class: 'ab' }, h('button', { onclick: () => done(false) }, cancel), h('button', { class: danger ? 'danger' : '', onclick: () => done(true) }, ok))
        )
      );
      sheet.append(scrim);
      scrim.querySelector('.ab button:last-child').focus();
    });
  }

  let openMenu = null;
  function closeMenu() {
    if (openMenu) openMenu.remove();
    openMenu = null;
  }
  function showMenu(anchor, items) {
    closeMenu();
    const r = anchor.getBoundingClientRect();
    const sr = sheet.getBoundingClientRect();
    const m = h(
      'div',
      { class: 'menu', role: 'menu' },
      items.map((it) => h('button', { class: 'mi' + (it.danger ? ' danger' : ''), role: 'menuitem', disabled: !!it.disabled, onclick: () => { closeMenu(); it.run(); } }, it.label, it.icon ? ic(it.icon) : null))
    );
    sheet.append(m);
    const top = Math.min(r.bottom - sr.top + 6, sr.height - m.offsetHeight - 12);
    m.style.top = Math.max(8, top) + 'px';
    m.style.right = Math.max(8, sr.right - r.right) + 'px';
    openMenu = m;
  }
  sheet.addEventListener('pointerdown', (e) => {
    if (openMenu && !e.composedPath().includes(openMenu)) closeMenu();
  });

  /* ============================== Conversa ativa (poll) ============================== */
  let polling = false;
  const domChat = () => (ZF.dom.available() ? { id: null, title: ZF.dom.chatTitle(), given: ZF.dom.chatTitle(), isGroup: false, user: '' } : null);

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      const r = await bridge.call('poll', {}, { timeout: 2500 });
      ZF.ctx.bridgeOk = true;
      ZF.ctx.ready = r.ready;
      ZF.ctx.state = r.state;
      ZF.ctx.injected = !!(r.state && r.state.injected);
      ZF.ctx.chatError = r.chatError || '';
      ZF.ctx.build = r.build || ZF.ctx.build;
      ZF.ctx.chat = r.chat || domChat(); // sem id: só o modo compatibilidade consegue enviar
    } catch (_) {
      ZF.ctx.bridgeOk = false;
      ZF.ctx.ready = false;
      ZF.ctx.injected = false;
      ZF.ctx.state = null;
      ZF.ctx.chat = domChat();
    }
    polling = false;
    updateChatUI();
  }
  let pollTimer = null;
  function schedulePoll() {
    clearInterval(pollTimer);
    pollTimer = setInterval(poll, S.open ? 700 : 3000);
  }

  const engineState = () => {
    if (ZF.ctx.ready) return { cls: 'on', label: 'Conectado ao WhatsApp' };
    if (ZF.ctx.injected) return { cls: 'warn', label: 'WA-JS carregado, mas ainda não ficou pronto' };
    if (ZF.ctx.bridgeOk) return { cls: 'warn', label: 'WA-JS não carregou (modo compatibilidade)' };
    return { cls: '', label: 'Aguardando o WhatsApp…' };
  };

  function updateChatUI() {
    const es = engineState();
    const dot = launcher.querySelector('.ldot');
    dot.className = 'ldot ' + es.cls;
    const chip = root.querySelector('[data-chip]');
    const chat = ZF.ctx.chat;
    if (chip) {
      chip.querySelector('.dot').className = 'dot ' + (chat ? 'on' : '');
      chip.querySelector('.n').textContent = chat ? chat.title || 'Conversa aberta' : 'Abra uma conversa para enviar';
      chip.title = es.label;
    }
    const warn = root.querySelector('[data-warn]');
    if (warn) {
      warn.hidden = !ZF.ctx.bridgeOk || ZF.ctx.ready;
      warn.textContent = 'Modo compatibilidade: o envio de áudio pode falhar. Toque para ver o diagnóstico.';
    }
    const lead = chat && chat.id && !chat.isGroup, n = lead ? ZF.plans.pending(chat.id, chat.phone) : 0;
    fuBtn.hidden = S.open || !lead;
    autoBtn.hidden = fuBtn.hidden || !S.funnels.some((f) => f.when);
    if (autosEl.dataset.chat !== (lead ? chat.id : '')) autosEl.hidePopover(); // trocou de conversa: a lista era de outro lead
    fuBtn.title = lead ? `Follow-up de ${chat.title || 'este lead'}${n ? ` · ${plural(n, 'programado', 'programados')}` : ''}` : '';
    fuBtn.setAttribute('aria-label', fuBtn.title);
    fuBtn.querySelector('.fn').textContent = n || '';
    const fuRow = root.querySelector('[data-plans]');
    if (fuRow) fuRow.textContent = !lead ? 'Abra a conversa de um lead' : `${chat.title || 'Conversa aberta'} · ${n ? plural(n, 'programado', 'programados') : 'nada programado'}`;
    const busy = !!(chat && chat.id && runner.isBusy(chat.id));
    root.querySelectorAll('[data-send]').forEach((b) => {
      b.disabled = !chat || busy;
      b.title = !chat ? 'Abra uma conversa primeiro' : busy ? 'Já enviando para esta conversa' : b.dataset.t || '';
    });
    const diag = root.querySelector('[data-diag]');
    if (diag) renderDiag(diag);
  }

  /* ============================== Disparos automáticos da conversa ============================== */
  const WEEK = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const whenText = (w) => (w.m === 'min' ? `${plural(w.n, 'minuto', 'minutos')} depois` : w.m === 'hora' ? `${plural(w.n, 'hora', 'horas')} depois`
    : `${w.m === 'sem' ? 'Próximo dia: ' + WEEK[w.wd] : w.m === 'data' ? w.dt.split('-').reverse().join('/') : w.d ? plural(w.d, 'dia', 'dias') + ' depois' : 'No mesmo dia'}, às ${w.h}`);
  async function openAutos() {
    while (polling) await new Promise((r) => setTimeout(r, 50));
    await poll(); // a conversa guardada pode ter até 3 s: sem isto, daria para programar para o lead anterior
    if (autoBtn.hidden) return;
    drawAutos();
    autosEl.showPopover();
  }
  function drawAutos() {
    const c = ZF.ctx.chat, lead = { chatId: c.id, phone: c.phone, name: c.title, given: c.given };
    autosEl.dataset.chat = c.id;
    autosEl.replaceChildren(h('div', { class: 'gtitle' }, `Programar para ${c.title || 'este lead'}`), ...S.funnels.filter((f) => f.when).map((f) => {
      const p = ZF.plans.active(f.id, c.id, c.phone), err = runner.validate(f);
      const at = ZF.plans.atOf(f.when), past = at <= Date.now();
      const pickTime = () => { // mesmo editor do follow-up: data, hora e mensagens só para este lead
        autosEl.hidePopover(); setOpen(true);
        if (S.screen === 'plan' && S.planDirty) return toast('Salve ou descarte antes o follow-up que está aberto', 'err');
        S.plan = p ? structuredClone(p) : Object.assign(ZF.plans.planFrom(f, lead), { isNew: true }, past && { at: Date.now() + 3600000 });
        S.planDirty = false;
        go('plan', { dir: 'fwd' });
      };
      const run = async (e) => {
        if (!err && past) return pickTime();
        if (err) { autosEl.hidePopover(); setOpen(true); go('edit', { id: f.id, dir: 'fwd' }); return f.steps.length ? toast(err, 'err') : undefined; }
        e.currentTarget.disabled = true; // toque duplo
        try { toast(`Programado: ${f.name}, ${ZF.plans.when((await ZF.plans.flow(f, lead)).at).toLowerCase()}`); autosEl.hidePopover(); } catch (x) { toast(x.message, 'err'); drawAutos(); }
      };
      return h('div', { class: 'arow' }, h('button', { class: 'row', disabled: !!p, onclick: run }, h('span', { class: 'fi', style: `--c:${f.color}` }, ic('cal')),
        h('span', { class: 'meta' }, h('span', { class: 't' }, f.name || 'Sem nome'), h('span', { class: 's' }, p ? `Já programado: ${ZF.plans.when(p.at).toLowerCase()}` : !f.steps.length ? 'Vazio · toque para montar' : err ? 'Incompleto · toque para ajustar' : past ? 'A data já passou: escolha outra' : ZF.plans.when(at)))),
        (p ? p.st === 'on' : !err) && h('button', { class: 'pill sec', onclick: pickTime }, p ? 'Mudar' : 'Escolher'));
    }));
  }

  /* ============================== Dock de envios ============================== */
  function renderDock() {
    dockEl.replaceChildren(
      ...runner.jobs.map((job) => {
        const pct = job.state === 'done' ? 100 : Math.round((job.done / job.total) * 100);
        const who = job.target.title || 'Conversa';
        const iconStop = job.state === 'running' ? h('button', { class: 'ibtn sm', title: 'Parar', 'aria-label': 'Parar envio', onclick: () => runner.stop(job) }, ic('stop')) : h('button', { class: 'ibtn sm', title: 'Dispensar', 'aria-label': 'Dispensar', onclick: () => runner.dismiss(job) }, ic('x'));
        return h(
          'div',
          { class: 'job', 'data-state': job.state, style: `--c:${job.color || 'var(--blue)'}` },
          h('div', { class: 'jh' }, h('div', { class: 'jt' }, who, ' ', h('span', {}, '· ' + job.funnelName)), iconStop),
          h('div', { class: 'js' }, job.state === 'done' ? ic('check') : null, job.state === 'done' ? 'Concluído · ' + plural(job.total, 'etapa enviada', 'etapas enviadas') : `${job.status}${job.state === 'running' ? ` (${Math.min(job.index + 1, job.total)}/${job.total})` : ''}`),
          h('div', { class: 'prog' }, h('i', { style: `width:${pct}%` })),
          job.notes && job.notes.length && job.state !== 'error' ? h('div', { class: 'jn' }, job.notes.join(' ')) : null,
          job.state === 'error'
            ? h('div', {}, h('div', { class: 'je' }, job.error), h('div', { class: 'jbtns' }, h('button', { class: 'pill', onclick: () => runner.retry(job) }, 'Tentar de novo'), h('button', { class: 'pill sec', onclick: () => runner.dismiss(job) }, 'Dispensar')))
            : null
        );
      })
    );
    requestAnimationFrame(() => host.style.setProperty('--dock-h', dockEl.children.length ? dockEl.offsetHeight + 8 + 'px' : '0px'));
    updateChatUI();
  }
  runner.onChange(renderDock);
  ZF.followup.onChange(() => { const n = root.querySelector('[data-fu]'); if (n) n.textContent = ZF.followup.summary(); });

  ZF.plans.onChange(updateChatUI);

  /* ============================== Navegação / salvamento ============================== */
  let saveT = null;
  let savedEl = null;
  const saveSoon = () => {
    clearTimeout(saveT);
    saveT = setTimeout(flushSave, 350);
  };
  async function flushSave() {
    const pendingSave = saveT !== null;
    clearTimeout(saveT);
    saveT = null;
    if (!pendingSave) return;
    try {
      await store.saveFunnels(S.funnels);
      if (savedEl) {
        savedEl.classList.add('show');
        setTimeout(() => savedEl && savedEl.classList.remove('show'), 1300);
      }
    } catch (e) {
      toast('Não consegui salvar: ' + e.message, 'err');
    }
  }

  function render(dir) {
    const scr = S.screen === 'edit' ? editScreen() : S.screen === 'settings' ? settingsScreen() : S.screen === 'triggers' ? ZF.triggersScreen({ h, funnels: S.funnels, back: () => go('settings', { dir: 'back' }) }) : S.screen === 'remote' ? ZF.remoteScreen({ h, toast, back: () => go('settings', { dir: 'back' }) }) : S.screen === 'plan' ? editScreen() : S.screen === 'plans' ? ZF.plansScreen({ h, ic, toast, confirmDialog, close: () => setOpen(false), edit: (p) => { S.plan = p; S.planDirty = false; go('plan', { dir: 'fwd' }); }, back: () => go('home', { dir: 'back' }) }) : S.screen === 'followup' ? ZF.followupScreen({ h, ic, toast, confirmDialog, showMenu, insertAtCursor, autosize, funnels: S.funnels, isOpen: () => S.open, back: () => go('home', { dir: 'back' }) }) : homeScreen();
    scr.classList.add(dir === 'fwd' ? 'in-right' : dir === 'back' ? 'in-left' : 'x');
    bodyEl.replaceChildren(scr);
    updateChatUI();
  }
  function go(screen, { id, dir } = {}) {
    closeMenu();
    stopAudio();
    cancelRec();
    flushSave();
    S.leave = null;
    S.screen = screen;
    if (id) S.editId = id;
    S.addOpen = false;
    render(dir);
  }
  function setOpen(v) {
    S.open = v;
    sheet.toggleAttribute('data-open', v);
    launcher.hidden = v;
    updateChatUI();
    schedulePoll();
    if (v) poll();
    else {
      closeMenu();
      stopAudio();
      cancelRec();
      flushSave();
    }
  }

  /* ============================== Envio ============================== */
  async function onSend(f) {
    const err = runner.validate(f);
    if (err) {
      toast(err, 'err');
      if (S.screen !== 'edit' || S.editId !== f.id) {
        setOpen(true);
        go('edit', { id: f.id, dir: 'fwd' });
      }
      return;
    }
    const chat = ZF.ctx.chat;
    if (!chat) {
      toast('Abra uma conversa primeiro', 'err');
      return;
    }
    const target = { id: chat.id, title: chat.title, given: chat.given, isGroup: chat.isGroup, phone: chat.phone };
    if (chat.isGroup) {
      const ok = await confirmDialog({ title: 'Enviar para um grupo?', message: `“${chat.title}” é um grupo. Todos os participantes vão receber este funil.`, ok: 'Enviar' });
      if (!ok) return;
    } else if (S.settings.confirm) {
      const ok = await confirmDialog({ title: `Enviar “${f.name}”?`, message: `Destino: ${chat.title || 'conversa aberta'}`, ok: 'Enviar' });
      if (!ok) return;
    }
    if (!runner.start(f, target, S.settings)) toast('Já estou enviando para esta conversa');
  }

  async function onTest(f) {
    const err = runner.validate(f);
    if (err) return toast(err, 'err');
    try {
      const target = await runner.testTarget();
      if (!runner.start(f, target, S.settings)) toast('Já há um teste em andamento');
      else toast('Enviando o teste para você…');
    } catch (e) {
      toast(ZF.ctx.ready ? e.message : 'O teste precisa do WhatsApp conectado. Aguarde carregar e tente de novo.', 'err');
    }
  }

  /* ============================== Tela: Funis ============================== */
  function summary(f) {
    if (!f.steps.length) return 'Vazio · toque para montar';
    const c = { text: 0, image: 0, video: 0, audio: 0 };
    let sec = 0;
    f.steps.forEach((s, i) => {
      c[s.type]++;
      if (i < f.steps.length - 1) sec += Number(s.delay) || 0;
      if (S.settings.presence) {
        if (s.type === 'audio' && s.media) sec += Math.min(60, s.media.duration || 0); // "gravando áudio…"
        if (s.type === 'text') sec += Math.min(7, Math.max(0.9, 0.5 + (s.text || '').length * 0.038)); // "digitando…"
      }
    });
    const parts = [];
    if (c.text) parts.push(plural(c.text, 'mensagem', 'mensagens'));
    if (c.image) parts.push(plural(c.image, 'imagem', 'imagens'));
    if (c.video) parts.push(plural(c.video, 'vídeo', 'vídeos'));
    if (c.audio) parts.push(plural(c.audio, 'áudio', 'áudios'));
    return (f.when ? whenText(f.when) + ' · ' : '') + parts.join(', ') + ' · ~' + fmtSec(Math.round(sec));
  }

  function funnelRow(f, i) {
    const open = () => go('edit', { id: f.id, dir: 'fwd' });
    const hint = i < 9 && S.settings.shortcuts ? `Enviar (${ALT}${i + 1})` : 'Enviar';
    return h(
      'div',
      { class: 'row funnel', role: 'button', tabindex: 0, onclick: (e) => !e.target.closest('button') && open(), onkeydown: (e) => e.key === 'Enter' && !e.target.closest('button') && open() },
      h('div', { class: 'fi', style: `--c:${f.color}` }, ic(!f.steps.length ? 'plus' : f.when ? 'cal' : 'bolt')),
      h('div', { class: 'meta' }, h('div', { class: 't' }, f.name || 'Sem nome'), h('div', { class: 's' }, summary(f))),
      f.steps.length && !f.when ? h('button', { class: 'pill', 'data-send': '', 'data-t': hint, title: hint, onclick: () => onSend(f) }, 'Enviar') : h('button', { class: 'pill sec', onclick: open }, f.steps.length ? 'Editar' : 'Montar'), // com data: “Enviar” aqui sairia na hora
      h('span', { class: 'chev' }, ic('chevR'))
    );
  }

  function homeScreen() {
    const chip = h('div', { class: 'chip', 'data-chip': '' }, h('span', { class: 'dot' }), h('span', { class: 'n' }, ''));
    const newFunnel = (auto) => {
      const n = S.funnels.length + 1, color = store.COLORS[(n - 1) % store.COLORS.length];
      const f = auto ? store.autoFunnel('Novo disparo', color) : { id: store.uid(), name: 'Funil ' + n, color, steps: [] };
      S.funnels.push(f);
      store.saveFunnels(S.funnels);
      go('edit', { id: f.id, dir: 'fwd' });
    };
    const onboarding = S.settings.onboarded
      ? null
      : h(
          'div',
          { class: 'card' },
          h('h4', {}, 'Bem-vindo ao BatZap'),
          h('p', {}, 'Monte uma sequência de mensagens, imagens e áudios e envie tudo com um toque.'),
          h('ol', {}, h('li', {}, 'Toque em um funil e adicione as etapas.'), h('li', {}, 'Use “Testar comigo” para conferir o resultado.'), h('li', {}, 'Abra uma conversa e toque em Enviar.')),
          h('button', { class: 'pill', onclick: () => { S.settings.onboarded = true; store.saveSettings(S.settings); render(); } }, 'Entendi')
        );
    const rows = (auto) => S.funnels.map((f, i) => !f.when === !auto && funnelRow(f, i)); // o índice da lista inteira é o do atalho
    const list = [
      h('div', { class: 'group' }, rows(false), h('button', { class: 'row addrow', onclick: () => newFunnel(false) }, ic('plus'), 'Novo funil')),
      h('div', { class: 'gtitle' }, 'Disparos automáticos'),
      h('div', { class: 'group' }, rows(true), h('button', { class: 'row addrow', onclick: () => newFunnel(true) }, ic('plus'), 'Novo disparo')),
    ];
    return h(
      'div',
      { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'ibtn', title: 'Ajustes', 'aria-label': 'Ajustes', onclick: () => go('settings', { dir: 'fwd' }) }, ic('sliders')), h('span', { class: 'sp' }), h('button', { class: 'ibtn', title: 'Fechar', 'aria-label': 'Fechar painel', onclick: () => setOpen(false) }, ic('x'))),
      h('div', { class: 'ltitle' }, 'Funis'),
      h('div', { class: 'chiprow' }, chip, h('button', { class: 'warnbar', 'data-warn': '', hidden: true, onclick: () => go('settings', { dir: 'fwd' }) }, '')),
      h(
        'div',
        { class: 'scroll' },
        onboarding,
        h('div', { class: 'group', style: 'margin-bottom:12px' }, h('button', { class: 'row', onclick: () => go('plans', { dir: 'fwd' }) }, h('span', { class: 'fi', style: '--c:#ff9f0a' }, ic('send')), h('span', { class: 'meta' }, h('span', { class: 't' }, 'Programar follow-up'), h('span', { class: 's', 'data-plans': '' })), h('span', { class: 'chev' }, ic('chevR'))), h('button', { class: 'row', onclick: () => go('followup', { dir: 'fwd' }) }, h('span', { class: 'fi', style: '--c:#30d158' }, ic('clock')), h('span', { class: 'meta' }, h('span', { class: 't' }, 'Follow-ups'), h('span', { class: 's', 'data-fu': '' }, ZF.followup.summary())), h('span', { class: 'chev' }, ic('chevR')))),
        list,
        h('div', { class: 'hint' }, 'Nos textos, ', h('kbd', {}, '{nome}'), ' vira o primeiro nome do contato, ', h('kbd', {}, '{saudacao}'), ' vira Bom dia, Boa tarde ou Boa noite e ', h('kbd', {}, '{conjuge}'), ' vira o nome do cônjuge que o lead mandou.')
      )
    );
  }

  /* ============================== Tela: Editor ============================== */
  function stopAudio() {
    const p = S.player;
    if (!p) return;
    S.player = null;
    try {
      p.audio.pause();
      URL.revokeObjectURL(p.url);
      p.ui.btn.replaceChildren(ic('play'));
      [...p.ui.wave.children].forEach((b) => b.classList.remove('p'));
      p.ui.tm.textContent = fmtClock(p.dur || 0);
    } catch (_) {}
  }
  async function togglePlay(s, ui) {
    if (S.player && S.player.stepId === s.id) return stopAudio();
    stopAudio();
    let m;
    try {
      m = await store.getMedia(s.media.id);
    } catch (e) {
      return toast(e.message, 'err');
    }
    const url = URL.createObjectURL(m.blob);
    const audio = new Audio(url);
    S.player = { stepId: s.id, audio, url, ui, dur: s.media.duration };
    ui.btn.replaceChildren(ic('pause'));
    const bars = [...ui.wave.children];
    audio.ontimeupdate = () => {
      const p = audio.duration ? audio.currentTime / audio.duration : 0;
      const n = Math.floor(p * bars.length);
      bars.forEach((b, k) => b.classList.toggle('p', k < n));
      ui.tm.textContent = fmtClock(audio.currentTime);
    };
    audio.onended = stopAudio;
    audio.play().catch(() => {
      toast('Não consegui reproduzir este áudio', 'err');
      stopAudio();
    });
  }

  function cancelRec() {
    const r = S.rec;
    if (!r) return;
    clearInterval(r.timer);
    r.recorder.cancel();
    S.rec = null;
  }

  function insertAtCursor(ta, token) {
    const a = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
    const b = ta.selectionEnd == null ? a : ta.selectionEnd;
    ta.setRangeText(token, a, b, 'end');
    ta.focus();
    ta.dispatchEvent(new Event('input'));
  }
  const autosize = (ta) => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(240, ta.scrollHeight + 2) + 'px';
  };

  function editScreen() {
    const plan = S.screen === 'plan' ? S.plan : null; // cópia do follow-up programado: só vale ao tocar em Programar
    const f = plan || funnelById(S.editId);
    const touch = plan ? () => (S.planDirty = true) : saveSoon;
    if (!f) {
      S.screen = 'home';
      return homeScreen();
    }
    savedEl = h('span', { class: 'saved' }, 'Salvo');
    const stepsEl = h('div', { class: 'steps' });
    const addEl = h('div', { class: 'addwrap' });
    const scrollEl = h('div', { class: 'scroll' });
    let dragFrom = -1;

    const clearMarks = () => stepsEl.querySelectorAll('.drop-before,.drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));
    const vars = (ta) =>
      h(
        'div',
        { class: 'vars' },
        h('span', { class: 'lab' }, 'Inserir:'),
        ZF.vars.LIST.map(([v, ins, tip]) => h('button', { class: 'vchip', title: tip, onclick: () => insertAtCursor(ta, ins) }, v))
      );

    /* ----- mídia ----- */
    async function setFile(s, file, name) {
      S.busy.add(s.id);
      renderSteps();
      try {
        s.media = await media.attach(s.type, file, name || file.name);
        touch();
        if (s.media.ok === false) toast('Não consegui converter; vou enviar no formato original', 'err');
        if (s.type === 'video' && !/mp4/i.test(s.media.mime)) toast('Dica: MP4 (H.264) é o formato mais compatível com o WhatsApp', 'err');
      } catch (e) {
        toast(e.message, 'err');
      } finally {
        S.busy.delete(s.id);
        renderSteps();
      }
    }
    async function startRec(s) {
      if (S.rec) return;
      try {
        const recorder = await media.startRecording();
        S.rec = { stepId: s.id, recorder, t0: Date.now() };
        S.rec.timer = setInterval(() => {
          const el = root.querySelector('[data-rect]');
          if (el && S.rec) el.textContent = fmtClock((Date.now() - S.rec.t0) / 1000);
        }, 250);
        renderSteps();
      } catch (e) {
        toast(e.message, 'err');
      }
    }
    async function finishRec(s) {
      const r = S.rec;
      if (!r) return;
      clearInterval(r.timer);
      S.rec = null;
      const blob = await r.recorder.stop();
      await setFile(s, blob, 'gravacao.ogg');
    }

    /* ----- corpos de cada tipo ----- */
    function bodyText(s) {
      const ta = h('textarea', { class: 'bubble', rows: 2, placeholder: 'Escreva a mensagem…', value: s.text || '', 'aria-label': 'Texto da mensagem', oninput: (e) => { s.text = e.target.value; autosize(ta); touch(); } });
      requestAnimationFrame(() => autosize(ta));
      return h('div', {}, ta, vars(ta));
    }
    function bodyImage(s) {
      if (S.busy.has(s.id)) return h('div', { class: 'busy' }, h('div', { class: 'spin' }), 'Preparando imagem…');
      const pick = (file) => file && setFile(s, file);
      if (!s.media) {
        const zone = h(
          'label',
          { class: 'drop', ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); }, ondragleave: () => zone.classList.remove('over'), ondrop: (e) => { e.preventDefault(); zone.classList.remove('over'); pick(e.dataTransfer.files[0]); } },
          ic('image'),
          'Escolher imagem ou soltar aqui',
          h('input', { type: 'file', accept: 'image/*', onchange: (e) => pick(e.target.files[0]) })
        );
        return zone;
      }
      const cap = h('textarea', { class: 'bubble cap', rows: 1, placeholder: 'Legenda (opcional)', value: s.text || '', 'aria-label': 'Legenda da imagem', oninput: (e) => { s.text = e.target.value; autosize(cap); touch(); } });
      requestAnimationFrame(() => autosize(cap));
      return h(
        'div',
        {},
        h(
          'div',
          { class: 'thumbrow' },
          h('img', { class: 'thumb', src: s.media.thumb, alt: 'Pré-visualização' }),
          h('div', { class: 'tinfo' }, h('div', { class: 'nm' }, s.media.name), h('div', { class: 'sz' }, `${s.media.width}×${s.media.height} · ${fmtSize(s.media.size)}`), h('label', { class: 'tbtn', style: 'cursor:pointer' }, 'Trocar imagem', h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: (e) => pick(e.target.files[0]) })))
        ),
        cap,
        vars(cap)
      );
    }
    function bodyVideo(s) {
      if (S.busy.has(s.id)) return h('div', { class: 'busy' }, h('div', { class: 'spin' }), 'Preparando vídeo…');
      const pick = (file) => file && setFile(s, file);
      const accept = 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.3gp';
      if (!s.media) {
        const zone = h('label', { class: 'drop', ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); }, ondragleave: () => zone.classList.remove('over'), ondrop: (e) => { e.preventDefault(); zone.classList.remove('over'); pick(e.dataTransfer.files[0]); } }, ic('video'), 'Escolher vídeo (MP4…) ou soltar aqui', h('input', { type: 'file', accept, onchange: (e) => pick(e.target.files[0]) }));
        return zone;
      }
      const cap = h('textarea', { class: 'bubble cap', rows: 1, placeholder: 'Legenda (opcional)', value: s.text || '', 'aria-label': 'Legenda do vídeo', oninput: (e) => { s.text = e.target.value; autosize(cap); touch(); } });
      requestAnimationFrame(() => autosize(cap));
      const m = s.media;
      return h('div', {}, h('div', { class: 'thumbrow' }, m.thumb ? h('img', { class: 'thumb', src: m.thumb, alt: 'Pré-visualização' }) : h('div', { class: 'thumb' }), h('div', { class: 'tinfo' }, h('div', { class: 'nm' }, m.name), h('div', { class: 'sz' }, `${m.duration ? fmtClock(m.duration) + ' · ' : ''}${fmtSize(m.size)}`), h('label', { class: 'tbtn', style: 'cursor:pointer' }, 'Trocar vídeo', h('input', { type: 'file', accept, style: 'display:none', onchange: (e) => pick(e.target.files[0]) })))), cap, vars(cap));
    }
    function bodyAudio(s) {
      if (S.busy.has(s.id)) return h('div', { class: 'busy' }, h('div', { class: 'spin' }), 'Preparando áudio…');
      if (S.rec && S.rec.stepId === s.id)
        return h('div', { class: 'recrow' }, h('span', { class: 'recdot' }), h('span', { class: 'rect', 'data-rect': '' }, '0:00'), h('button', { class: 'pill sec', onclick: () => { cancelRec(); renderSteps(); } }, 'Cancelar'), h('button', { class: 'pill red', onclick: () => finishRec(s) }, 'Concluir'));
      const pick = (file) => file && setFile(s, file);
      if (!s.media)
        return h('div', { class: 'duo' }, h('label', { class: 'pick' }, ic('upload'), 'Escolher arquivo', h('input', { type: 'file', accept: 'audio/*,.ogg,.opus,.m4a,.mp3,.wav,.aac', onchange: (e) => pick(e.target.files[0]) })), h('button', { class: 'pick rec', onclick: () => startRec(s) }, ic('micf'), 'Gravar agora'));
      const m = s.media;
      const wave = h('div', { class: 'wave' }, (m.peaks || []).map((v) => h('i', { style: `height:${Math.round(18 + v * 82)}%` })));
      const tm = h('span', { class: 'tm' }, fmtClock(m.duration || 0));
      const btn = h('button', { class: 'pbtn', 'aria-label': 'Ouvir', onclick: () => togglePlay(s, { btn, wave, tm }) }, ic('play'));
      return h(
        'div',
        {},
        h('div', { class: 'player' }, btn, wave, tm),
        h('div', { class: 'arow' }, h('label', { class: 'tbtn', style: 'cursor:pointer' }, 'Trocar arquivo', h('input', { type: 'file', accept: 'audio/*,.ogg,.opus,.m4a,.mp3,.wav,.aac', style: 'display:none', onchange: (e) => pick(e.target.files[0]) })), h('button', { class: 'tbtn', onclick: () => startRec(s) }, 'Regravar')),
        m.ok === false ? h('div', { class: 'warn' }, 'Mantido no formato original; pode não tocar em alguns celulares.') : null
      );
    }

    const bodyOf = (s) => ({ text: bodyText, image: bodyImage, video: bodyVideo, audio: bodyAudio })[s.type](s);

    /* ----- cartão da etapa ----- */
    function stepCard(s, i) {
      const card = h('div', { class: 'step', 'data-id': s.id });
      const grip = h('span', {
        class: 'grip',
        draggable: true,
        title: 'Arraste para reordenar',
        ondragstart: (e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/zf-step', String(i));
          e.dataTransfer.setDragImage(card, 16, 16);
          dragFrom = i;
          card.classList.add('dragging');
        },
        ondragend: () => {
          card.classList.remove('dragging');
          clearMarks();
          dragFrom = -1;
        },
      }, ic('grip'));
      card.addEventListener('dragover', (e) => {
        if (dragFrom < 0) return;
        e.preventDefault();
        const r = card.getBoundingClientRect();
        const before = e.clientY < r.top + r.height / 2;
        clearMarks();
        card.classList.add(before ? 'drop-before' : 'drop-after');
        card.dataset.pos = before ? 'b' : 'a';
      });
      card.addEventListener('drop', (e) => {
        if (dragFrom < 0) return;
        e.preventDefault();
        let to = i + (card.dataset.pos === 'b' ? 0 : 1);
        const from = dragFrom;
        dragFrom = -1;
        clearMarks();
        if (to > from) to--;
        if (to !== from) move(from, to);
      });
      const menuBtn = h('button', { class: 'ibtn sm', 'aria-label': 'Mais ações', title: 'Mais ações', onclick: () => showMenu(menuBtn, [
        { label: 'Mover para cima', icon: 'up', disabled: i === 0, run: () => move(i, i - 1) },
        { label: 'Mover para baixo', icon: 'down', disabled: i === f.steps.length - 1, run: () => move(i, i + 1) },
        { label: 'Duplicar', icon: 'copy', run: () => { const c = structuredClone(s); [c, ...(c.nudges || [])].forEach((x) => (x.id = store.uid())); f.steps.splice(i + 1, 0, c); touch(); renderSteps(); } },
        { label: 'Remover', icon: 'trash', danger: true, run: () => { if (S.rec && S.rec.stepId === s.id) cancelRec(); f.steps.splice(i, 1); touch(); renderSteps(); } },
      ]) }, ic('dots'));
      card.append(
        h('div', { class: 'sh' }, grip, h('div', { class: 'stype' }, h('span', { class: 'sico ' + s.type }, ic(TYPE_ICON[s.type])), TYPE_LABEL[s.type]), menuBtn),
        bodyOf(s)
      );
      return card;
    }
    function move(from, to) {
      const [m] = f.steps.splice(from, 1);
      f.steps.splice(to, 0, m);
      touch();
      renderSteps();
    }

    /* ----- o que mandar enquanto o lead não responde ----- */
    function nudgeList(s) {
      if (!s.nudges) s.nudges = runner.nudgesOf(s).map((x) => Object.assign({ id: store.uid() }, x)); // funil antigo: o "?" vira um follow-up editável
      const add = () => { s.nudges.push({ id: store.uid(), n: s.nudges.length ? 1 : 5, u: s.nudges.length ? 'h' : 'm', type: 'text', text: '' }); touch(); renderSteps(); };
      return h('div', { class: 'nudges' },
        h('div', { class: 'nt' }, 'Se ele não responder'),
        s.nudges.map((x, i) => h('div', { class: 'nudge' },
          h('div', { class: 'fwait' }, i ? 'Mais' : 'Após',
            h('input', { class: 'fld', type: 'number', min: 1, value: x.n, 'aria-label': `Tempo do follow-up ${i + 1}`, oninput: (e) => { x.n = Math.max(1, Number(e.target.value) || 1); touch(); } }),
            h('select', { class: 'fld', 'aria-label': 'Unidade', onchange: (e) => { x.u = e.target.value; touch(); } }, [['m', 'min'], ['h', 'horas'], ['d', 'dias']].map(([v, l]) => h('option', { value: v, selected: v === x.u }, l))),
            h('select', { class: 'fld', 'aria-label': 'Tipo', onchange: (e) => { if (S.rec && S.rec.stepId === x.id) cancelRec(); x.type = e.target.value; delete x.media; touch(); renderSteps(); } }, Object.entries(TYPE_LABEL).map(([v, l]) => h('option', { value: v, selected: v === x.type }, l))),
            h('span', { class: 'sp' }),
            h('button', { class: 'ibtn sm', title: 'Remover', 'aria-label': `Remover follow-up ${i + 1}`, onclick: () => { if (S.rec && S.rec.stepId === x.id) cancelRec(); s.nudges.splice(i, 1); touch(); renderSteps(); } }, ic('trash'))),
          bodyOf(x))),
        h('button', { class: 'tbtn', onclick: add }, ic('plus'), 'Follow-up'),
        h('div', { class: 'nh' }, s.nudges.length ? 'Cada tempo conta a partir da mensagem anterior. Para assim que ele responder. Os de 1 hora ou mais só saem no horário definido em Follow-ups → Etapas.' : 'Só espera a resposta, sem mandar nada.'));
    }

    function gapRow(s) {
      const val = h('span', { class: 'gv' }, fmtSec(Number(s.delay) || 0));
      const set = (n) => {
        s.delay = Math.max(0, Math.min(900, n));
        val.textContent = fmtSec(s.delay);
        touch();
      };
      const cur = () => Number(s.delay) || 0;
      const mode = h('select', { 'aria-label': 'Quando enviar a próxima etapa', onchange: (e) => { s.wait = e.target.value; touch(); renderSteps(); } }, [['', 'Seguir pelo tempo'], ['any', 'Só se responder qualquer coisa'], ['word', 'Só se responder algo específico']].map(([v, l]) => h('option', { value: v, selected: v === (s.wait || '') }, l)));
      return h(
        'div',
        { class: 'gap' },
        h('div', { class: 'gwait' },
          mode,
          s.wait === 'word' ? h('input', { type: 'text', value: s.keywords || '', placeholder: 'Ex.: sim, quero, pode mandar', 'aria-label': 'Respostas aceitas, separadas por vírgula', oninput: (e) => { s.keywords = e.target.value; touch(); } }) : null,
          ),
        s.wait ? nudgeList(s) : null,
        h('div', { class: 'stepper', role: 'group', 'aria-label': 'Tempo de espera antes da próxima etapa' }, h('span', { class: 'lbl' }, ic('clock'), s.wait ? 'Depois, aguardar' : 'Aguardar'), h('button', { 'aria-label': 'Menos', onclick: () => set(cur() - (cur() > 10 ? 5 : 1)) }, '−'), val, h('button', { 'aria-label': 'Mais', onclick: () => set(cur() + (cur() >= 10 ? 5 : 1)) }, '+'))
      );
    }

    function renderSteps() {
      stepsEl.replaceChildren(...f.steps.flatMap((s, i) => [stepCard(s, i), i < f.steps.length - 1 ? gapRow(s) : null].filter(Boolean)));
      if (!f.steps.length) stepsEl.append(h('div', { class: 'hint', style: 'text-align:center;padding:18px 0 4px' }, 'Nenhuma etapa ainda. Adicione a primeira abaixo.'));
      const tiles = S.addOpen
        ? h('div', { class: 'tiles' }, ['text', 'image', 'video', 'audio'].map((t) => h('button', { class: 'tile', onclick: () => addStep(t) }, h('span', { class: 'sico ' + t }, ic(TYPE_ICON[t])), TYPE_LABEL[t])))
        : null;
      addEl.replaceChildren(...[h('div', { class: 'group', style: 'margin-top:12px' }, h('button', { class: 'row addrow', 'aria-expanded': String(S.addOpen), onclick: () => { S.addOpen = !S.addOpen; renderSteps(); } }, ic(S.addOpen ? 'x' : 'plus'), S.addOpen ? 'Cancelar' : plan ? 'Adicionar mensagem' : 'Adicionar etapa')), tiles].filter(Boolean));
    }
    function addStep(type) {
      const s = { id: store.uid(), type, text: '', delay: type === 'text' ? 3 : 4 };
      f.steps.push(s);
      S.addOpen = false;
      touch();
      renderSteps();
      requestAnimationFrame(() => {
        scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: 'smooth' });
        const last = stepsEl.querySelector(`.step[data-id="${s.id}"] textarea`);
        if (last) last.focus();
      });
    }

    const colors = h('div', { class: 'colors', role: 'group', 'aria-label': 'Cor do funil' }, store.COLORS.map((c) => h('button', { class: 'cdot', style: `--c:${c}`, 'aria-label': 'Cor ' + c, 'aria-pressed': String(f.color === c), onclick: () => { f.color = c; touch(); colors.querySelectorAll('.cdot').forEach((b) => b.setAttribute('aria-pressed', String(b.style.getPropertyValue('--c') === c))); } })));

    const whenCard = () => {
      const w = f.when;
      const sw = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(w.stop), 'aria-label': 'Cancelar se ele responder antes', onclick: () => { w.stop = !w.stop; sw.setAttribute('aria-checked', String(w.stop)); touch(); } });
      const next = h('small', {}), rule = h('div', { class: 'row quick' });
      const set = (o) => { Object.assign(w, o); touch(); show(); };
      const show = () => { const at = ZF.plans.atOf(w); next.textContent = at <= Date.now() ? 'Esta data já passou.' : `Tocando agora, sairia: ${ZF.plans.when(at)} (horário deste computador).`; };
      const num = (k, min, max, label) => h('input', { class: 'fld', type: 'number', min, max, value: w[k], 'aria-label': label, oninput: (e) => set({ [k]: Math.min(max, Math.max(min, Math.floor(Number(e.target.value)) || 0)) }) });
      const draw = () => {
        const m = w.m || 'd', span = m === 'min' || m === 'hora';
        rule.replaceChildren(...[
          m === 'd' && num('d', 0, 365, 'Dias depois'), span && num('n', 1, 999, 'Quantidade'),
          h('select', { class: 'fld', 'aria-label': 'Regra', onchange: (e) => { const d = new Date(Date.now() + 86400000); set({ m: e.target.value, n: w.n || 1, wd: w.wd == null ? 1 : w.wd, dt: w.dt || new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }); draw(); } },
            [['min', 'minutos depois'], ['hora', 'horas depois'], ['d', 'dias depois'], ['sem', 'dia da semana'], ['data', 'data específica']].map(([v, l]) => h('option', { value: v, selected: v === m }, l))),
          m === 'sem' && h('select', { class: 'fld', 'aria-label': 'Dia da semana', onchange: (e) => set({ wd: Number(e.target.value) }) }, WEEK.map((l, i) => h('option', { value: i, selected: i === w.wd }, l))),
          m === 'data' && h('input', { class: 'fld', type: 'date', value: w.dt, 'aria-label': 'Data', onchange: (e) => e.target.value && set({ dt: e.target.value }) }),
          !span && 'às', !span && h('input', { class: 'fld', type: 'time', value: w.h, 'aria-label': 'Horário', onchange: (e) => e.target.value && set({ h: e.target.value }) }),
        ].filter(Boolean));
      };
      draw(); show();
      return h('div', { class: 'group', style: 'margin-bottom:12px' },
        h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Quando enviar'), next)),
        rule,
        h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Cancelar se ele responder antes')), sw));
    };

    renderSteps();
    if (plan) return planEditor(plan, touch, scrollEl, [stepsEl, addEl]);
    if (f.when) scrollEl.append(whenCard());
    scrollEl.append(
      stepsEl,
      addEl,
      h('div', { class: 'group', style: 'margin-top:18px' }, h('button', { class: 'dangerbtn', onclick: async () => {
        const ok = await confirmDialog({ title: `Excluir “${f.name}”?`, message: 'As etapas e os arquivos deste funil serão removidos.', ok: 'Excluir', danger: true });
        if (!ok) return;
        S.funnels = S.funnels.filter((x) => x.id !== f.id);
        await store.saveFunnels(S.funnels);
        store.gc(S.funnels).catch(() => {});
        go('home', { dir: 'back' });
      } }, 'Excluir funil'))
    );

    return h(
      'div',
      { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: () => go('home', { dir: 'back' }) }, ic('chevL'), 'Funis'), h('span', { class: 'sp' }), savedEl, h('button', { class: 'tbtn bold', onclick: () => go('home', { dir: 'back' }) }, 'OK')),
      h('input', { class: 'titleinput', value: f.name, placeholder: 'Nome do funil', maxLength: 40, 'aria-label': 'Nome do funil', oninput: (e) => { f.name = e.target.value; touch(); } }),
      colors,
      scrollEl,
      h('div', { class: 'footbar' }, h('button', { class: 'pill sec big', title: 'Envia este funil para a sua própria conversa', onclick: () => onTest(f) }, ic('send'), 'Testar comigo'), h('button', { class: 'pill big', 'data-send': '', onclick: () => onSend(f) }, 'Enviar agora'))
    );
  }

  /* ============================== Tela: programar um follow-up (mesmo editor de etapas do funil) ============================== */
  function planEditor(p, touch, scrollEl, steps) {
    const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const lisbon = h('small', {});
    const time = h('input', { class: 'fld', type: 'datetime-local', 'aria-label': 'Quando enviar', onchange: (e) => { const t = new Date(e.target.value).getTime(); if (t) set(t); } });
    const set = (t, quiet) => {
      p.at = t;
      time.value = local(t);
      lisbon.textContent = /^351\d{9}$/.test(p.phone || p.chatId.split('@')[0]) ? `Em Portugal: ${new Date(t).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'No horário deste computador';
      if (!quiet) touch();
    };
    set(p.at, true);
    const at9 = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.setHours(9, 0, 0, 0); };
    const quick = [['30 min', () => Date.now() + 18e5], ['1 h', () => Date.now() + 36e5], ['3 h', () => Date.now() + 108e5], ['Amanhã 9h', () => at9(1)], ['3 dias', () => at9(3)], ['7 dias', () => at9(7)]];
    const sw = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(!!p.stopOnReply), 'aria-label': 'Cancelar se ele responder antes', onclick: () => { p.stopOnReply = !p.stopOnReply; sw.setAttribute('aria-checked', String(p.stopOnReply)); touch(); } });
    const close = () => go('plans', { dir: 'back' });
    const leave = async () => { if (!S.planDirty || (await confirmDialog({ title: 'Descartar as mudanças?', message: 'Este follow-up ainda não foi salvo.', ok: 'Descartar', danger: true }))) close(); };
    S.leave = leave;
    const ready = () => { const err = S.busy.size || S.rec ? 'Espere o arquivo terminar de preparar' : runner.validate(p); if (err) toast(p.steps.length ? err : 'Adicione uma mensagem', 'err'); return !err; };
    const save = async () => {
      if (!ready()) return;
      if (p.at <= Date.now()) return toast('Escolha um horário que ainda não passou', 'err');
      const { isNew, ...plan } = p;
      ok.disabled = true;
      try { await ZF.plans.put(Object.assign(plan, { made: Date.now() })); toast('Programado: ' + ZF.plans.when(p.at).toLowerCase()); close(); } catch (e) { ok.disabled = false; toast(e.message, 'err'); }
    };
    const ok = h('button', { class: 'pill big', onclick: save }, p.isNew ? 'Programar' : 'Salvar');
    scrollEl.append(
      h('div', { class: 'group' },
        h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Quando'), lisbon), time),
        h('div', { class: 'row quick' }, quick.map(([l, t]) => h('button', { class: 'vchip', onclick: () => set(t()) }, l))),
        h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Cancelar se ele responder antes')), sw)),
      h('div', { class: 'gtitle' }, 'Mensagens'), ...steps,
      h('div', { class: 'hint' }, 'O WhatsApp Web precisa estar aberto neste computador na hora do envio.'));
    return h('div', { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: leave }, ic('chevL'), 'Voltar'), h('span', { class: 'sp' })),
      h('div', { class: 'ltitle' }, p.title || (p.isNew ? 'Novo follow-up' : 'Editar follow-up')), h('div', { class: 'sub' }, 'Para ' + (p.name || '+' + p.phone)),
      scrollEl,
      h('div', { class: 'footbar' }, h('button', { class: 'pill sec big', title: 'Envia para a sua própria conversa', onclick: () => ready() && onTest(Object.assign({ name: 'Follow-up', color: '#ff9f0a' }, p)) }, ic('send'), 'Testar comigo'), ok));
  }

  /* ============================== Tela: Ajustes ============================== */
  const yn = (v) => (v ? 'sim' : 'não');
  function renderDiag(box) {
    const es = engineState();
    const st = ZF.ctx.state;
    const row = (k, v) => h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, k)), h('span', { class: 'val' }, v));
    box.replaceChildren(
      ...[
      row('Conexão', es.label),
      row('WA-JS', st ? `carregado: ${yn(st.injected)} · pronto: ${yn(st.isReady || st.isFullReady)} · principal: ${yn(st.mainReady)}${st.loader ? ' · ' + st.loader : ''}` : 'sem resposta da ponte'),
      row('WhatsApp Web', ZF.ctx.build || '—'),
      row('Último envio via', ZF.diag.lastEngine || '—'),
      row('Último erro', ZF.diag.lastError || 'Nenhum'),
      ZF.diag.attempts ? row('Tentativas', ZF.diag.attempts) : null,
      ].filter(Boolean)
    );
  }

  function settingsScreen() {
    const toggle = (key, label, desc) => {
      const sw = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(!!S.settings[key]), 'aria-label': label, onclick: () => { S.settings[key] = !S.settings[key]; sw.setAttribute('aria-checked', String(S.settings[key])); store.saveSettings(S.settings); } });
      return h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, label), h('small', {}, desc)), sw);
    };
    const diag = h('div', { class: 'group', 'data-diag': '' });
    renderDiag(diag);

    const exportAll = async () => {
      try {
        const text = await store.exportAll(S.funnels);
        const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `zapfunil-backup-${new Date().toISOString().slice(0, 10)}.json` });
        root.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        toast('Backup exportado');
      } catch (e) {
        toast(e.message, 'err');
      }
    };
    const importAll = async (file) => {
      if (!file) return;
      try {
        const text = await file.text();
        JSON.parse(text);
        const ok = await confirmDialog({ title: 'Importar backup?', message: 'Isso substitui os funis atuais. Se o backup tiver gatilhos, conexão com o celular ou follow-ups, eles também substituem os atuais. Quem está em “não contactar” continua assim.', ok: 'Importar', danger: true });
        if (!ok) return;
        await store.importAll(text);
        S.funnels = (await store.load()).funnels; // backup antigo não tem os disparos automáticos
        if (store.lastImportHadExtra) { toast('Backup importado. Recarregando…'); setTimeout(() => location.reload(), 900); return; } // gatilhos/conexão restaurados: recarrega para valerem
        toast('Backup importado');
        go('home', { dir: 'back' });
      } catch (e) {
        toast(e instanceof SyntaxError ? 'Arquivo inválido' : e.message, 'err');
      }
    };
    const copyDiag = async () => {
      const info = { extensao: chrome.runtime.getManifest().version, ua: navigator.userAgent, ctx: { ready: ZF.ctx.ready, injected: ZF.ctx.injected, build: ZF.ctx.build, bridgeOk: ZF.ctx.bridgeOk, wpp: ZF.ctx.state, chatError: ZF.ctx.chatError, chat: ZF.ctx.chat && { id: !!ZF.ctx.chat.id, group: ZF.ctx.chat.isGroup } }, diag: Object.assign({}, ZF.diag, { telaAgora: ZF.dom.snapshot() }), settings: S.settings };
      try {
        await navigator.clipboard.writeText(JSON.stringify(info, null, 2));
        toast('Diagnóstico copiado');
      } catch (_) {
        toast('Não consegui copiar', 'err');
      }
    };

    return h(
      'div',
      { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: () => go('home', { dir: 'back' }) }, ic('chevL'), 'Funis'), h('span', { class: 'sp' })),
      h('div', { class: 'ltitle' }, 'Ajustes'),
      h(
        'div',
        { class: 'scroll' },
        h('div', { class: 'gtitle' }, 'Envio'),
        h('div', { class: 'group' }, toggle('presence', 'Simular digitação e gravação', 'O contato vê “digitando…” e “gravando áudio…” antes de cada etapa.'), toggle('jitter', 'Variar os intervalos', 'Muda o tempo de espera em alguns por cento, para soar natural.'), toggle('confirm', 'Confirmar antes de enviar', 'Pede um toque extra antes de disparar o funil.'), toggle('audioFile', 'Se a voz falhar, enviar como arquivo de áudio', 'Último recurso: o áudio chega como arquivo no chat, em vez de ficar sem enviar.')),
        h('div', { class: 'gtitle' }, 'Atalhos'),
        h('div', { class: 'group' }, toggle('shortcuts', `Atalhos ${ALT}1 a ${ALT}9`, 'Envia o funil correspondente para a conversa aberta.')),
        h('div', { class: 'group', style: 'margin-top:12px' }, h('button', { class: 'row srow tap', onclick: () => go('triggers', { dir: 'fwd' }) }, 'Gatilhos automáticos'), h('button', { class: 'row srow tap', onclick: () => go('remote', { dir: 'fwd' }) }, 'Controle pelo celular')),
        h('div', { class: 'gtitle' }, 'Diagnóstico'),
        diag,
        h('div', { class: 'group', style: 'margin-top:8px' }, h('button', { class: 'row srow tap', onclick: copyDiag }, 'Copiar diagnóstico')),
        h('div', { class: 'gtitle' }, 'Backup'),
        h('div', { class: 'group' }, h('button', { class: 'row srow tap', onclick: exportAll }, 'Exportar funis e arquivos'), h('label', { class: 'row srow tap' }, 'Importar backup', h('input', { type: 'file', accept: 'application/json,.json', onchange: (e) => importAll(e.target.files[0]) }))),
        h('div', { class: 'hint', style: 'padding-bottom:18px' }, 'O BatZap usa a biblioteca aberta WA-JS. Automatizar o WhatsApp pode contrariar os termos do serviço e levar a bloqueios. Use só com contatos que esperam sua mensagem e evite intervalos muito curtos.')
      )
    );
  }

  /* ============================== Atalhos / mensagens / init ============================== */
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && S.open && e.composedPath().includes(host)) {
        if (openMenu) closeMenu();
        else if (sheet.querySelector('.scrim')) sheet.querySelector('.scrim').remove();
        else if (S.leave) S.leave();
        else if (S.screen !== 'home') go('home', { dir: 'back' });
        else setOpen(false);
        return;
      }
      if (S.settings.shortcuts && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
        const f = S.funnels[Number(e.code.slice(5)) - 1];
        if (!f || f.when) return; // disparo com data não sai na hora por atalho
        e.preventDefault();
        e.stopPropagation();
        onSend(f);
      }
    },
    true
  );

  try {
    chrome.runtime.onMessage.addListener((m) => {
      if (m && m.type === 'zf:toggle') setOpen(!S.open);
    });
  } catch (_) {}

  (async function init() {
    const { funnels, settings, fresh } = await store.load();
    S.funnels = funnels;
    S.settings = settings;
    document.documentElement.append(host);
    render();
    renderDock();
    poll();
    schedulePoll();
    store.gc(funnels).catch(() => {});
    if (fresh) setOpen(true);
  })();
})();
