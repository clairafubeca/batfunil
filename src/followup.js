/* BatZap — follow-ups estilo CRM: etapas criadas pelo usuário, leads em cada etapa e envio manual ou automático. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K = 'zf_followup';
  const { UNIT } = ZF.runner;
  const SLACK = 60000; // folga entre o relógio do PC e o do WhatsApp
  const KINDS = ['chat', '', 'image', 'video', 'ptt', 'audio', 'document', 'sticker', 'location', 'vcard', 'multi_vcard'];
  /* stages: [{ id, name, color, auto, then: id da próxima etapa, steps: [{ id, n, u: m|h|d, text, funnelId }] }]
   * leads: [{ id, phone, name, given, stage, n: próxima mensagem, since: início da contagem, at: data escolhida à mão, sent, st: on|paused|replied|done|error|optout, err, note }] */
  let db = { from: 9, to: 20, stages: [], leads: [] };
  let ready = false;
  const sending = new Set();
  const subs = new Set();
  const emit = () => subs.forEach((f) => f());
  const save = () => (ready ? chrome.storage.local.set({ [K]: db }) : Promise.reject(new Error('Follow-ups ainda carregando')));
  const changed = () => { emit(); return save().catch((e) => console.warn('[BatZap] follow-up não salvo', e)); };

  const stageOf = (l) => db.stages.find((s) => s.id === l.stage);
  const stepOf = (l) => { const s = stageOf(l); return s && s.steps[l.n]; };
  const usable = (p) => !!p && !!(p.funnelId || (p.text || '').trim());
  const find = (id, phone) => { const k = ZF.triggers.keysOf(id, phone); return db.leads.find((l) => ZF.triggers.keysOf(l.id, l.phone).some((x) => k.includes(x))); };
  /** Quando a próxima mensagem vence (null = nada a enviar). Calculado na hora: mudar o tempo da etapa vale para todos os leads dela. */
  const dueAt = (l) => { const p = stepOf(l); return l.st !== 'on' || !usable(p) ? null : l.at || l.since + p.n * UNIT[p.u]; };
  const isDue = (l, now = Date.now()) => { const t = dueAt(l); return t !== null && t <= now; };
  const arm = (l) => Object.assign(l, { st: 'on', since: Date.now(), at: null, sent: false, err: '' });

  function add(chat, stageId) {
    if (!ready || !chat || !chat.id || chat.isGroup || find(chat.id, chat.phone)) return null;
    const l = arm({ id: chat.id, phone: chat.phone || '', name: chat.title || '', given: chat.given || '', stage: stageId, n: 0, note: '' });
    db.leads.unshift(l);
    changed();
    fillPhone(l);
    return l;
  }
  const move = (l, stageId) => { l.stage = stageId; l.n = 0; if (l.st !== 'optout') arm(l); changed(); };
  function resume(l) {
    const s = stageOf(l);
    if (s && s.steps.length && l.n >= s.steps.length) l.n = 0; // já tinha terminado: recomeça a etapa
    arm(l);
    changed();
  }
  function advance(l) {
    l.n++;
    const s = stageOf(l);
    if (l.n < s.steps.length) return;
    const from = db.stages.indexOf(s), to = db.stages.findIndex((x) => x.id === s.then);
    if (to > from) { l.stage = db.stages[to].id; l.n = 0; } // só anda para a frente: nunca forma um ciclo de mensagens
    else l.st = 'done';
  }

  const stopOf = (body) => (/^\s*(parar|pare|sair|stop)\s*[.!]*\s*$/i.test(body || '') ? 'optout' : 'replied');
  const hasNumber = (l) => !!l.phone || /@c\.us$/.test(l.id);
  async function fillPhone(l) { // conversa @lid: sem o número real não dá para saber o fuso do lead
    if (hasNumber(l)) return;
    try { const p = await ZF.bridge.call('phone', { chatId: l.id }); if (p) { l.phone = p; changed(); } } catch (_) {}
  }
  const inHours = (l) => { const hr = ZF.runner.hourFor(l); return hr >= db.from && hr < db.to; };
  const canAuto = (l) => { const s = stageOf(l); return !!s && s.auto && s.id !== editing() && db.leads.includes(l) && isDue(l); };

  /** Confere a conversa antes de enviar: um evento pode ter se perdido com o PC desligado. '' = pode enviar. */
  async function check(l, auto) {
    if (l.st !== 'on') return ''; // retomado à mão, com o usuário vendo o estado
    let last;
    try { last = await ZF.bridge.call('lastMsg', { chatId: l.id }); } catch (_) { return 'Não consegui conferir a conversa. Tente de novo.'; }
    if (l.st === 'on' && last && !last.mine && (l.sent || last.t * 1000 > l.since)) { l.st = stopOf(last.body); changed(); }
    if (l.st !== 'on') return 'O lead já respondeu. Veja a conversa antes de enviar.';
    if (!auto) return '';
    if (last && last.mine && !l.at && last.t * 1000 > l.since + SLACK) { l.since = last.t * 1000; changed(); } // alguém falou com o lead pelo celular: conta de novo
    return canAuto(l) ? '' : 'Ainda não é a hora';
  }

  /** Envia a mensagem atual do lead. Devolve o texto do erro, ou '' se saiu. */
  async function send(l, auto = false) {
    if (sending.has(l.id)) return 'Já estou enviando para este lead';
    if (l.st === 'optout') return 'Este contato pediu para não receber mensagens';
    if (!ZF.ctx.ready || !ZF.ctx.injected) return 'O WhatsApp ainda não está pronto';
    if (ZF.runner.isBusy(l.id)) return 'Já há um funil em andamento com este lead';
    sending.add(l.id);
    const no = await check(l, auto), step = stepOf(l);
    if (no || !usable(step)) { sending.delete(l.id); emit(); return no || 'Esta etapa não tem mensagem para enviar'; }
    const before = { stage: l.stage, n: l.n, st: l.st, since: l.since, at: l.at, sent: l.sent };
    const target = { id: l.id, phone: l.phone, title: l.name || 'Conversa', given: l.given, isGroup: false, rmk: true, fu: true }; // rmk: não entra também no remarketing
    try {
      const st = await chrome.storage.local.get(['zf_funnels', 'zf_settings']);
      const f = step.funnelId && (st.zf_funnels || []).find((x) => x.id === step.funnelId);
      const bad = step.funnelId && (f ? ZF.runner.validate(f) : 'O funil desta mensagem foi excluído');
      if (bad) throw new Error(bad);
      if (!f && ZF.vars && /\{\s*c[oô]njuge/i.test(step.text)) await ZF.vars.scan(l.id, l.phone, { given: l.given }).catch(() => {});
      const text = f ? '' : ZF.runner.fill(step.text, target);
      if (!f && !text) throw new Error('A mensagem ficou vazia para este contato');
      Object.assign(l, { st: 'on', since: Date.now(), at: null, sent: true, err: '' });
      advance(l);
      await save(); // grava antes de enviar: se a página cair no meio, não manda duas vezes
      if (f) { if (!ZF.runner.start(f, target, Object.assign({ presence: true, jitter: true, audioFile: true }, st.zf_settings || {}))) throw new Error('Já há um funil em andamento com este lead'); }
      else await ZF.bridge.call('send', { chatId: l.id, kind: 'text', text }, { timeout: 60000 });
      if (ZF.remote) ZF.remote.note({ k: 'trigger', title: `Follow-up → ${target.title}`, detail: f ? f.name : text.slice(0, 80) });
      return '';
    } catch (e) {
      const m = String((e && e.message) || e);
      const maybe = /a tempo|Tempo esgotado/i.test(m); // pode ter saído: não volta para a mesma mensagem
      const answered = l.st === 'optout' || l.st === 'replied' ? l.st : ''; // respondeu durante o envio
      if (!maybe) Object.assign(l, before);
      l.st = answered || 'error';
      l.err = maybe ? 'Sem confirmação do WhatsApp. Confira na conversa antes de retomar.' : m;
      return l.err;
    } finally {
      sending.delete(l.id);
      changed();
    }
  }

  /** Etapas automáticas: no máximo 1 envio por minuto, no horário do lead. */
  let ticking = false;
  async function tick() {
    if (!ready || ticking || !ZF.ctx.ready || !ZF.ctx.injected) return;
    ticking = true;
    try {
      for (const l of db.leads.filter(canAuto).sort((a, b) => dueAt(a) - dueAt(b))) {
        await fillPhone(l);
        if (!hasNumber(l) || !inHours(l)) continue;
        if (!(await send(l, true)) || l.st === 'error') return;
      }
    } finally {
      ticking = false;
      emit();
    }
  }
  setInterval(() => tick(), 60000);

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg' || d.isGroup || !KINDS.includes(d.kind)) return;
    const t = d.t ? d.t * 1000 : Date.now();
    if (d.fromMe) { // você falou com o lead: o tempo conta a partir daqui
      const l = find(d.chatId, d.phone);
      if (l && l.st === 'on' && t > l.since) { l.since = t; changed(); }
      return;
    }
    const l = find(d.chatId, d.phone);
    if (!l || l.st === 'optout' || t < l.since - SLACK) return;
    l.phone = l.phone || d.phone || '';
    l.st = stopOf(d.body);
    changed();
  });

  ZF.runner.onChange(() => { // funil do follow-up que falha ou é interrompido não pode passar por enviado
    for (const j of ZF.runner.jobs) {
      const l = j.target.fu && db.leads.find((x) => x.id === j.target.id);
      if (!l) continue;
      if ((j.state === 'error' || j.state === 'stopped') && !j.fuPrev) {
        j.fuPrev = l.st;
        if (l.st === 'on' || l.st === 'done') { l.st = 'error'; l.err = `o funil parou na etapa ${j.index + 1}. Confira a conversa antes de continuar.`; changed(); }
      } else if (j.state === 'done' && j.fuPrev) { // “Tentar de novo” deu certo
        if (l.st === 'error') { l.st = j.fuPrev; l.err = ''; changed(); }
        j.fuPrev = '';
      }
    }
  });

  chrome.storage.local.get(K).then((r) => { db = Object.assign(db, r[K] || {}); ready = true; emit(); });

  const counts = () => {
    const now = Date.now();
    return { total: db.leads.length, due: db.leads.filter((l) => isDue(l, now)).length, replied: db.leads.filter((l) => l.st === 'replied').length };
  };
  const summary = () => {
    const c = counts();
    return [c.due && `${c.due} para enviar`, c.replied && `${c.replied} ${c.replied === 1 ? 'respondeu' : 'responderam'}`].filter(Boolean).join(' · ') || (c.total ? `${c.total} ${c.total === 1 ? 'lead' : 'leads'} em acompanhamento` : 'Organize e acompanhe seus leads');
  };

  /* ============================== Tela ============================== */
  let screen = null; // { el, isOpen }
  const V = { name: 'leads', id: null, q: '', filter: '' }; // leads | lead | stages | stage
  /** Etapa aberta no editor: não envia texto pela metade. */
  const editing = () => (screen && screen.el.isConnected && screen.isOpen() && V.name === 'stage' ? V.id : null);
  const fmtWhen = (t) => {
    const d = new Date(t), day = (x) => new Date(x).setHours(0, 0, 0, 0), diff = Math.round((day(t) - day(Date.now())) / 86400000);
    const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return (diff === 0 ? 'hoje' : diff === 1 ? 'amanhã' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })) + ' às ' + hm;
  };
  function statusOf(l) {
    const s = stageOf(l), t = dueAt(l);
    if (sending.has(l.id)) return 'Enviando…';
    if (l.st === 'optout') return 'Não contactar';
    if (l.st === 'replied') return 'Respondeu';
    if (l.st === 'paused') return 'Pausado';
    if (l.st === 'done') return 'Sequência concluída';
    if (l.st === 'error') return 'Não enviado: ' + l.err;
    if (t === null) return s && s.steps[l.n] ? `Mensagem ${l.n + 1} está vazia` : 'Sem mensagens nesta etapa';
    const m = `Mensagem ${l.n + 1} de ${s.steps.length}`;
    if (s.auto && !hasNumber(l)) return `${m} · sem número visível: envie à mão`;
    return t <= Date.now() ? `${m} · ${s.auto ? 'na fila' : 'para enviar'}` : `${m} · ${fmtWhen(t)}`;
  }

  ZF.followupScreen = function (ui) {
    const { h, ic, toast, confirmDialog, showMenu, insertAtCursor, autosize, funnels } = ui;
    const el = h('div', { class: 'screen' });
    screen = { el, isOpen: ui.isOpen };
    let refresh = () => {};
    const show = (name, id = null) => { V.name = name; V.id = id; draw(); };
    const bar = (label, back) => h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: back }, ic('chevL'), label), h('span', { class: 'sp' }));
    const title = (t) => h('div', { class: 'ltitle' }, t);
    const row = (label, desc, ctl) => h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), ctl);
    const options = (list, cur) => list.map(([v, l]) => h('option', { value: v, selected: v === cur }, l));
    const stageOpts = () => db.stages.map((s) => [s.id, s.name || 'Sem nome']);
    const tabs = () => h('div', { class: 'seg', role: 'group', 'aria-label': 'Ver' }, [['leads', 'Leads'], ['stages', 'Etapas']].map(([v, l]) => h('button', { 'aria-pressed': String(V.name === v), onclick: () => show(v) }, l)));
    const sendNow = async (l) => { const p = stepOf(l), err = await send(l); toast(err || (p.funnelId ? 'Funil iniciado' : 'Mensagem enviada'), err ? 'err' : undefined); };

    function leadsView() {
      const addBox = h('div', {}), list = h('div', {});
      const filter = h('div', { class: 'ffilter' }, h('input', { class: 'fld', type: 'search', placeholder: 'Buscar lead', 'aria-label': 'Buscar lead', value: V.q, oninput: (e) => { V.q = e.target.value; drawList(); } }), h('select', { class: 'fld', 'aria-label': 'Filtrar', onchange: (e) => { V.filter = e.target.value; drawList(); } }, options([['', 'Todos'], ['#due', 'Para enviar'], ['#replied', 'Responderam'], ...stageOpts()], V.filter)));
      let shown, pick = (db.stages[0] || {}).id;
      const drawAdd = () => {
        const c = ZF.ctx.chat, l = c && c.id && find(c.id, c.phone);
        const key = [c && c.id, l && l.id, db.stages.length].join('|');
        if (key === shown) return;
        shown = key;
        if (!db.stages.length) return addBox.replaceChildren(h('div', { class: 'card' }, h('h4', {}, 'Comece criando uma etapa'), h('p', {}, 'A etapa diz em que ponto o lead está. Você escolhe o nome, as mensagens e o tempo de cada uma.'), h('button', { class: 'pill', onclick: newStage }, 'Criar etapa')));
        if (!c || !c.id || c.isGroup) return addBox.replaceChildren(h('div', { class: 'hint', style: 'padding:0 4px 12px' }, 'Abra a conversa de um lead para adicioná-lo aqui.'));
        addBox.replaceChildren(h('div', { class: 'group', style: 'margin-bottom:12px' }, l
          ? h('button', { class: 'row srow tap', onclick: () => show('lead', l.id) }, `Ver ${l.name || 'este lead'}`)
          : row(c.title || 'Conversa aberta', 'Conversa aberta', [h('select', { class: 'fld', 'aria-label': 'Etapa', onchange: (e) => (pick = e.target.value) }, options(stageOpts(), pick)), h('button', { class: 'pill', onclick: () => { if (add(c, pick)) toast('Lead adicionado'); else toast('Não consegui adicionar este lead', 'err'); } }, 'Adicionar')])));
      };
      const drawList = () => {
        const q = V.q.trim().toLowerCase(), now = Date.now();
        const rank = (l) => (l.st === 'replied' ? 0 : l.st === 'error' ? 1 : dueAt(l) !== null ? 2 : 3);
        const found = db.leads
          .filter((l) => (V.filter === '' || (V.filter === '#due' ? isDue(l, now) : V.filter === '#replied' ? l.st === 'replied' : l.stage === V.filter)) && (!q || (l.name + ' ' + l.phone + ' ' + l.note).toLowerCase().includes(q)))
          .sort((a, b) => rank(a) - rank(b) || (dueAt(a) || 0) - (dueAt(b) || 0));
        filter.style.display = db.leads.length ? '' : 'none';
        list.replaceChildren(found.length
          ? h('div', { class: 'group' }, found.map((l) => {
            const s = stageOf(l) || {};
            return h('div', { class: 'row lead' },
              h('button', { class: 'lead-open', onclick: () => show('lead', l.id) }, h('span', { class: 'dot', style: `background:${s.color}` }), h('span', { class: 'meta' }, h('span', { class: 't' }, l.name || '+' + l.phone), h('span', { class: 's' }, `${s.name || 'Sem nome'} · ${statusOf(l)}`))),
              isDue(l, now) && (!s.auto || !hasNumber(l)) ? h('button', { class: 'pill', disabled: sending.has(l.id), onclick: () => sendNow(l) }, 'Enviar') : null);
          }))
          : h('div', { class: 'hint' }, db.leads.length ? 'Nenhum lead neste filtro.' : 'Nenhum lead ainda.'));
      };
      refresh = () => { drawAdd(); drawList(); };
      refresh();
      const iv = setInterval(() => (addBox.isConnected ? drawAdd() : clearInterval(iv)), 1000); // a conversa aberta muda sem avisar
      return [bar('Funis', ui.back), title('Follow-ups'), tabs(), h('div', { class: 'scroll' }, addBox,
        filter,
        list)];
    }

    function leadView() {
      const l = db.leads.find((x) => x.id === V.id);
      if (!l) { V.name = 'leads'; return leadsView(); }
      const s = stageOf(l) || { steps: [] }, step = stepOf(l), f = step && step.funnelId && funnels.find((x) => x.id === step.funnelId);
      const local = (t) => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
      const due = dueAt(l), act = (label, fn, cls = 'row srow tap') => h('button', { class: cls, onclick: fn }, label);
      refresh = draw;
      return [bar('Follow-ups', () => show('leads')), title(l.name || '+' + l.phone), h('div', { class: 'sub' }, statusOf(l)), h('div', { class: 'scroll' },
        h('div', { class: 'group' },
          row('Etapa', 'Trocar de etapa recomeça a contagem.', h('select', { class: 'fld', 'aria-label': 'Etapa', onchange: (e) => { e.target.blur(); move(l, e.target.value); } }, options(stageOpts(), l.stage))),
          due !== null ? row('Próxima mensagem', 'No horário deste computador.', h('input', { class: 'fld', type: 'datetime-local', 'aria-label': 'Data da próxima mensagem', value: local(due), onchange: (e) => { const t = new Date(e.target.value).getTime(); if (t) { l.at = t; changed(); } } })) : null),
        usable(step) ? [h('div', { class: 'gtitle' }, 'Vai enviar'), h('div', { class: 'card fprev' }, step.funnelId ? `Funil: ${f ? f.name : 'excluído'}` : ZF.runner.fill(step.text, l))] : null,
        h('div', { class: 'gtitle' }, 'Nota'),
        h('textarea', { class: 'bubble', rows: 2, placeholder: 'Só você vê. Ex.: ficou de decidir na sexta', value: l.note, 'aria-label': 'Nota', oninput: (e) => { l.note = e.target.value; save().catch(() => toast('Não consegui salvar', 'err')); } }),
        h('div', { class: 'group', style: 'margin-top:12px' },
          act('Abrir conversa', () => ZF.bridge.call('open', { chatId: l.id }).catch(() => toast('Não consegui abrir a conversa', 'err'))),
          l.st !== 'optout' && usable(step) ? act('Enviar agora', () => sendNow(l)) : null,
          l.st === 'on' ? act('Pausar', () => { l.st = 'paused'; changed(); }) : l.st !== 'optout' ? act(s.steps.length && l.n >= s.steps.length ? 'Recomeçar etapa' : 'Retomar', () => resume(l)) : null,
          l.st === 'optout'
            ? act('Liberar contato', async () => { if (await confirmDialog({ title: 'Liberar este contato?', message: 'Só libere se a pessoa voltou a aceitar mensagens. Ele fica pausado até você retomar.', ok: 'Liberar' })) { l.st = 'paused'; changed(); } })
            : act('Não contactar', () => { l.st = 'optout'; changed(); })),
        h('div', { class: 'group', style: 'margin-top:12px' }, act('Remover dos follow-ups', async () => {
          if (!(await confirmDialog({ title: 'Remover este lead?', message: l.st === 'optout' ? 'A nota e a marca de “não contactar” serão apagadas.' : 'A nota e o andamento serão apagados. A conversa continua no WhatsApp.', ok: 'Remover', danger: true }))) return;
          db.leads.splice(db.leads.indexOf(l), 1); V.name = 'leads'; changed(); draw();
        }, 'dangerbtn')))];
    }

    function newStage() {
      const s = { id: ZF.store.uid(), name: '', color: ZF.store.COLORS[db.stages.length % ZF.store.COLORS.length], auto: false, then: '', steps: [] };
      db.stages.push(s);
      changed();
      show('stage', s.id);
    }
    function stagesView() {
      refresh = () => {};
      const hour = (key, label) => row(label, null, h('input', { class: 'fld', type: 'number', min: 0, max: 24, value: db[key], 'aria-label': label, onchange: (e) => {
        const v = Math.round(Number(e.target.value)), next = Object.assign({ from: db.from, to: db.to }, { [key]: v });
        if (e.target.value === '' || !(next.from >= 0 && next.from < next.to && next.to <= 24)) { e.target.value = db[key]; return toast('O início precisa ser antes do fim, entre 0 e 24', 'err'); }
        db[key] = v; changed();
      } }));
      return [bar('Funis', ui.back), title('Follow-ups'), tabs(), h('div', { class: 'scroll' },
        h('div', { class: 'group' }, db.stages.map((s) => {
          const n = db.leads.filter((l) => l.stage === s.id).length;
          return h('button', { class: 'row', onclick: () => show('stage', s.id) }, h('span', { class: 'dot', style: `background:${s.color}` }), h('span', { class: 'meta' }, h('span', { class: 't' }, s.name || 'Sem nome'), h('span', { class: 's' }, `${n} ${n === 1 ? 'lead' : 'leads'} · ${s.steps.length} ${s.steps.length === 1 ? 'mensagem' : 'mensagens'} · ${s.auto ? 'automático' : 'manual'}`)), h('span', { class: 'chev' }, ic('chevR')));
        }), h('button', { class: 'row addrow', onclick: newStage }, ic('plus'), 'Nova etapa')),
        h('div', { class: 'gtitle' }, 'Horário dos envios automáticos'),
        h('div', { class: 'group' }, hour('from', 'Das (hora)'), hour('to', 'Até (hora)')),
        h('div', { class: 'hint' }, 'Números +351 seguem a hora de Lisboa; os outros, a deste computador. O WhatsApp Web precisa estar aberto. Sai no máximo 1 mensagem por minuto. Os follow-ups de 1 hora ou mais dentro dos funis também seguem este horário.'))];
    }

    function stageView() {
      refresh = () => {};
      const s = db.stages.find((x) => x.id === V.id);
      if (!s) { V.name = 'stages'; return stagesView(); }
      const at = db.stages.indexOf(s), mine = () => db.leads.filter((l) => l.stage === s.id);
      const swapSteps = (i, j) => {
        if (mine().some((l) => l.n === Math.max(i, j))) return toast('Há leads que já receberam uma destas mensagens e esperam a outra. Mova-os antes de trocar a ordem.', 'err');
        swap(s.steps, i, j);
      };
      const swap = (list, i, j) => { [list[i], list[j]] = [list[j], list[i]]; changed(); draw(); };
      const setAuto = async () => {
        if (!s.auto) {
          const bad = s.steps.findIndex((p) => !usable(p));
          if (!s.steps.length || bad >= 0) return toast(s.steps.length ? `A mensagem ${bad + 1} está vazia` : 'Adicione uma mensagem primeiro', 'err');
          const n = mine().filter((l) => isDue(l)).length;
          if (n && !(await confirmDialog({ title: 'Ligar o envio automático?', message: `${n} ${n === 1 ? 'lead já passou do tempo e vai' : 'leads já passaram do tempo e vão'} começar a receber, uma mensagem por minuto.`, ok: 'Ligar' }))) return;
        }
        s.auto = !s.auto; changed(); draw();
      };
      const stepCard = (p, i) => {
        const ta = h('textarea', { class: 'bubble', rows: 2, placeholder: 'Escreva a mensagem…', value: p.text, 'aria-label': `Texto da mensagem ${i + 1}`, oninput: (e) => { p.text = e.target.value; autosize(ta); changed(); } });
        requestAnimationFrame(() => autosize(ta));
        const menu = h('button', { class: 'ibtn sm', 'aria-label': 'Mais ações', onclick: () => showMenu(menu, [
          { label: 'Mover para cima', icon: 'up', disabled: !i, run: () => swapSteps(i, i - 1) },
          { label: 'Mover para baixo', icon: 'down', disabled: i === s.steps.length - 1, run: () => swapSteps(i, i + 1) },
          { label: 'Remover', icon: 'trash', danger: true, run: () => removeStep(s, i) },
        ]) }, ic('dots'));
        return h('div', { class: 'step', style: 'margin-bottom:8px' },
          h('div', { class: 'sh' }, h('div', { class: 'stype' }, `Mensagem ${i + 1}`), menu),
          h('div', { class: 'fwait' }, 'Enviar após', h('input', { class: 'fld', type: 'number', min: 1, value: p.n, 'aria-label': 'Tempo', oninput: (e) => { p.n = Math.max(1, Number(e.target.value) || 1); changed(); } }), h('select', { class: 'fld', 'aria-label': 'Unidade', onchange: (e) => { p.u = e.target.value; changed(); } }, options([['m', 'minutos'], ['h', 'horas'], ['d', 'dias']], p.u))),
          p.funnelId ? null : [ta, h('div', { class: 'vars' }, h('span', { class: 'lab' }, 'Inserir:'), ZF.vars.LIST.map(([v, ins, tip]) => h('button', { class: 'vchip', title: tip, onclick: () => insertAtCursor(ta, ins) }, v)))],
          h('div', { class: 'fwait', style: 'margin:8px 0 0' }, 'Conteúdo', h('select', { class: 'fld', 'aria-label': 'Conteúdo', onchange: (e) => { p.funnelId = e.target.value; changed(); draw(); } }, options([['', 'Texto'], ...funnels.map((f) => [f.id, 'Funil: ' + f.name]), ...(p.funnelId && !funnels.some((f) => f.id === p.funnelId) ? [[p.funnelId, 'Funil excluído']] : [])], p.funnelId))));
      };
      function removeStep(stage, i) {
        stage.steps.splice(i, 1);
        for (const l of db.leads) if (l.stage === stage.id) { if (l.n > i) l.n--; if (l.st === 'on' && stage.steps.length && l.n >= stage.steps.length) l.st = 'done'; }
        if (!stage.steps.length) stage.auto = false;
        changed(); draw();
      }
      const colors = h('div', { class: 'colors', role: 'group', 'aria-label': 'Cor da etapa' }, ZF.store.COLORS.map((c) => h('button', { class: 'cdot', style: `--c:${c}`, 'aria-label': 'Cor ' + c, 'aria-pressed': String(s.color === c), onclick: () => { s.color = c; changed(); draw(); } })));
      const later = db.stages.slice(at + 1).map((x) => [x.id, 'Ir para ' + (x.name || 'Sem nome')]);
      return [bar('Etapas', () => show('stages')),
        h('input', { class: 'titleinput', value: s.name, placeholder: 'Nome da etapa', maxLength: 40, 'aria-label': 'Nome da etapa', oninput: (e) => { s.name = e.target.value; changed(); } }), colors,
        h('div', { class: 'scroll' },
          h('div', { class: 'group', style: 'margin-bottom:12px' },
            row('Enviar sozinho', s.auto ? 'O BatZap envia quando der o tempo.' : 'O lead aparece como “para enviar” e você toca em Enviar.', h('button', { class: 'sw', role: 'switch', 'aria-checked': String(s.auto), 'aria-label': 'Enviar sozinho', onclick: setAuto })),
            later.length ? row('Depois da última mensagem', null, h('select', { class: 'fld', 'aria-label': 'Depois da última mensagem', onchange: (e) => { s.then = e.target.value; changed(); } }, options([['', 'Encerrar'], ...later], s.then))) : null),
          s.steps.map(stepCard),
          h('div', { class: 'group' }, h('button', { class: 'row addrow', onclick: () => { s.steps.push({ id: ZF.store.uid(), n: 1, u: 'd', text: '', funnelId: '' }); changed(); draw(); } }, ic('plus'), 'Adicionar mensagem')),
          h('div', { class: 'hint' }, 'O tempo conta da última mensagem que você ou o BatZap mandou ao lead. Se ele responder, a sequência para. Com esta tela aberta, a etapa não envia sozinha.'),
          h('div', { class: 'group', style: 'margin-top:18px' },
            at > 0 ? h('button', { class: 'row srow tap', onclick: () => swap(db.stages, at, at - 1) }, 'Mover etapa para cima') : null,
            h('button', { class: 'dangerbtn', onclick: async () => {
              const n = mine().length;
              if (n) return toast(`Mova ou remova ${n === 1 ? 'o lead' : `os ${n} leads`} desta etapa primeiro`, 'err');
              if (!(await confirmDialog({ title: `Excluir “${s.name || 'Sem nome'}”?`, message: 'As mensagens desta etapa serão apagadas.', ok: 'Excluir', danger: true }))) return;
              if (mine().length) return;
              db.stages.splice(db.stages.indexOf(s), 1); changed(); show('stages');
            } }, 'Excluir etapa')))];
    }

    function draw() {
      const old = el.querySelector('.scroll'), key = V.name + V.id, top = old && el.dataset.key === key ? old.scrollTop : 0;
      const kids = !ready ? [bar('Funis', ui.back), title('Follow-ups'), h('div', { class: 'hint' }, 'Carregando…')] : { leads: leadsView, lead: leadView, stages: stagesView, stage: stageView }[V.name]();
      if (!ready) refresh = draw;
      el.dataset.key = key;
      el.replaceChildren(...kids.flat(Infinity).filter(Boolean));
      const now = el.querySelector('.scroll');
      if (now) now.scrollTop = top;
    }
    draw();
    const sub = () => {
      if (screen.el !== el) return subs.delete(sub); // outra tela assumiu
      const a = el.getRootNode().activeElement;
      if (el.isConnected && !(V.name === 'lead' && a && el.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) refresh(); // não apaga o que está sendo digitado
    };
    subs.add(sub);
    return el;
  };

  ZF.followup = { has: (id, phone) => !!find(id, phone) || !!(ZF.plans && ZF.plans.has(id, phone)), optout: (id, phone) => (find(id, phone) || {}).st === 'optout', inHours, stopOf, add, move, resume, send, tick, dueAt, summary, onChange: (f) => subs.add(f), get db() { return db; } };
})();
