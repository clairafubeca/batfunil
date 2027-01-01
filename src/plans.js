/* BatZap — follow-ups programados para um lead: data, hora e mensagens escolhidas na conversa ou no painel do celular. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K = 'zf_plans';
  const LATE = 12 * 3600000; // PC desligado por mais tempo que isso: não manda fora de contexto
  /* { id, chatId, phone, name, given, at, made, seen: hora da última mensagem do lead ao programar, stopOnReply,
   *   steps: etapas iguais às de um funil, flow e title: disparo automático de onde veio (se veio de um), st: on|sending|done|replied|late|paused|error|optout, err, cmd } */
  let db = [];
  let ready = false;
  const subs = new Set();
  const same = (id, phone) => { const k = ZF.triggers.keysOf(id, phone); return (p) => ZF.triggers.keysOf(p.chatId, p.phone).some((x) => k.includes(x)); };
  const of = (id, phone) => db.filter(same(id, phone)).sort((a, b) => a.at - b.at);
  const save = () => (ready ? chrome.storage.local.set({ [K]: db }) : Promise.reject(new Error('Follow-ups ainda carregando')));

  /** Manda ao painel tudo o que está programado para este lead, e o nome do cônjuge. */
  function publish(id, phone) {
    if (!ZF.remote || /@g\.us$/.test(id)) return;
    const plans = of(id, phone).slice(-20).map((p) => ({ id: p.id, at: p.at, stopOnReply: p.stopOnReply, st: p.st, err: p.err || '', flow: p.flow, title: p.title, steps: p.steps.map((s) => ({ id: s.id, type: s.type, text: s.text || '', delay: s.delay || 0, file: s.media ? s.media.name : '' })) }));
    ZF.remote.note({ k: 'fu', chatId: id, phone: phone || '', plans, conjuge: ZF.vars.get(id, phone) });
  }
  const changed = (p) => { subs.forEach((f) => f()); publish(p.chatId, p.phone); return save(); };
  const quiet = (p) => changed(p).catch((e) => console.warn('[BatZap] follow-up programado não salvo', e));

  /** Cria ou troca um follow-up. A hora da última mensagem do lead fica guardada para saber se ele respondeu depois. */
  async function put(p) {
    if (!ready) throw new Error('Follow-ups ainda carregando');
    const msgs = await ZF.bridge.call('leadMsgs', { chatId: p.chatId }).catch(() => []);
    const before = msgs.map((m) => m.t).filter((t) => t * 1000 <= p.made + 60000);
    p.seen = before.length ? Math.max(...before) : Math.floor(p.made / 1000); // WhatsApp ainda carregando: sem isto, uma mensagem antiga contaria como resposta
    const i = db.findIndex((x) => x.id === p.id);
    if (i >= 0 && ['sending', 'done'].includes(db[i].st)) throw new Error('Este follow-up já foi enviado');
    if (ZF.followup.optout(p.chatId, p.phone)) throw new Error('Este contato está em “não contactar”');
    if (p.flow && active(p.flow, p.chatId, p.phone, p.id)) throw new Error(`“${p.title}” já está programado para este lead`);
    Object.assign(p, { st: 'on', err: '' });
    ZF.runner.jobs.filter((j) => j.target.plan === p.id && j.state === 'error').forEach(ZF.runner.dismiss); // “Tentar de novo” da versão antiga mandaria em dobro
    if (i >= 0) db[i] = p; else db.push(p);
    await changed(p);
  }
  const active = (flow, id, phone, except) => of(id, phone).find((p) => p.flow === flow && p.id !== except && ['on', 'sending'].includes(p.st));

  /* ---------- disparos automáticos (Entrega, Upsell…): um toque na conversa programa uma cópia do fluxo ---------- */
  /** Hora do envio pela regra do fluxo. Se a hora já passou, vai para o próximo dia (ou a próxima semana); só a data específica pode devolver o passado. */
  function atOf(w) {
    const now = new Date(), x = new Date(now), [h, m] = w.h.split(':');
    if (w.m === 'min' || w.m === 'hora') return now.getTime() + w.n * (w.m === 'hora' ? 3600000 : 60000);
    if (w.m === 'data') { const [a, b, c] = w.dt.split('-'); x.setFullYear(a, b - 1, c); }
    else x.setDate(x.getDate() + (w.m === 'sem' ? (w.wd - x.getDay() + 7) % 7 : w.d));
    x.setHours(h, m, 0, 0);
    if (x <= now && w.m !== 'data') x.setDate(x.getDate() + (w.m === 'sem' ? 7 : 1));
    return x.getTime();
  }
  /** Cópia com ids novos: mudar o fluxo depois não mexe no que já está programado. */
  const planFrom = (f, lead) => ({ id: ZF.store.uid(), chatId: lead.chatId, phone: lead.phone || '', name: lead.name || '', given: lead.given || '', at: atOf(f.when), made: Date.now(), stopOnReply: f.when.stop, flow: f.id, title: f.name,
    steps: structuredClone(f.steps).map((s) => { [s, ...(s.nudges || [])].forEach((x) => (x.id = ZF.store.uid())); return s; }) });
  async function flow(f, lead) {
    const err = ZF.runner.validate(f);
    if (err) throw new Error(err);
    const p = planFrom(f, lead);
    if (p.at <= Date.now()) throw new Error('A data deste disparo já passou. Escolha outra.');
    await put(p);
    return p;
  }
  function remove(id) {
    const p = db.find((x) => x.id === id);
    if (!p) return;
    ZF.runner.jobs.filter((j) => j.target.plan === id && j.state === 'running').forEach(ZF.runner.stop);
    db.splice(db.indexOf(p), 1);
    quiet(p);
  }

  /** Um envio por ciclo, na hora marcada (sem limite de horário: foi você que escolheu). */
  let ticking = false;
  async function tick() {
    if (!ready || ticking || !ZF.ctx.ready || !ZF.ctx.injected) return;
    ticking = true;
    try {
      for (const p of db.filter((x) => x.st === 'on' && x.at <= Date.now()).sort((a, b) => a.at - b.at)) {
        if (Date.now() - p.at > LATE) { p.st = 'late'; await quiet(p); continue; }
        if (ZF.followup.optout(p.chatId, p.phone)) { p.st = 'optout'; await quiet(p); continue; }
        if (p.stopOnReply) {
          let msgs;
          try { msgs = await ZF.bridge.call('leadMsgs', { chatId: p.chatId }); } catch (_) { continue; } // não deu para conferir: tenta no próximo ciclo
          if (msgs.some((m) => m.t > p.seen)) { p.st = 'replied'; await quiet(p); continue; }
        }
        if (ZF.runner.jobs.some((j) => j.target.id === p.chatId && j.state === 'running' && !j.wait)) continue; // outro funil está enviando agora: espera a vez
        const cfg = Object.assign({ presence: true, jitter: true, audioFile: true }, (await chrome.storage.local.get('zf_settings')).zf_settings || {});
        if (p.st !== 'on' || !db.includes(p)) continue; // mudou enquanto conferia
        p.st = 'sending';
        try { await changed(p); } catch (_) { p.st = 'on'; return; } // sem gravar antes, um F5 mandaria de novo
        if (!db.includes(p)) continue;
        // rmk: não entra no remarketing
        const target = { id: p.chatId, phone: p.phone, title: p.name || (p.phone ? '+' + p.phone : 'Conversa'), given: p.given, isGroup: false, rmk: true, plan: p.id };
        if (ZF.runner.start({ id: 'plan', name: p.title || 'Follow-up programado', color: '#ff9f0a', steps: p.steps }, target, cfg)) return;
        p.st = 'on'; // um funil começou neste instante
        await quiet(p);
      }
    } finally { ticking = false; }
  }
  setInterval(() => tick(), 20000);
  chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'zf:tick') tick(); }); // com a aba escondida, o setInterval atrasa

  ZF.runner.onChange(() => {
    for (const j of ZF.runner.jobs) {
      if (!j.target.plan || j.planSt === j.state) continue;
      j.planSt = j.state;
      const p = db.find((x) => x.id === j.target.plan);
      if (!p) continue;
      p.st = { running: 'sending', done: 'done' }[j.state] || 'error';
      p.err = j.state === 'error' ? j.error : j.state === 'stopped' ? `Interrompido na mensagem ${j.index + 1}` : '';
      quiet(p);
    }
  });

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg' || d.isGroup) return;
    const out = ZF.followup.stopOf(d.body) === 'optout';
    for (const p of db) {
      if (p.st !== 'on' || !ZF.triggers.isFrom(d, { id: p.chatId, phone: p.phone })) continue;
      if (!out && !(p.stopOnReply && d.t > p.seen)) continue;
      p.st = out ? 'optout' : 'replied';
      quiet(p);
    }
  });
  ZF.vars.onChange((id, phone) => { subs.forEach((f) => f()); publish(id, phone); });

  chrome.storage.local.get([K, 'zf_waiting']).then((r) => {
    const cut = Date.now() - 30 * 86400000;
    db = (r[K] || []).filter((p) => p.st === 'on' || p.at > cut);
    for (const p of db) if (p.st === 'sending' && !(r.zf_waiting || []).some((j) => j.target.plan === p.id)) Object.assign(p, { st: 'error', err: 'A página recarregou durante o envio. Confira a conversa antes de reprogramar.' });
    ready = true;
    subs.forEach((f) => f());
    setTimeout(() => db.filter((p) => ['on', 'error'].includes(p.st)).forEach((p) => publish(p.chatId, p.phone)), 5000); // depois que a conexão com o painel carregar
  });

  /* ---------- comandos do painel ({ id, t, op: save|flow|del|var|scan, ... }) ---------- */
  /** Erro de rede é lançado (o servidor entrega o comando de novo); qualquer outro problema aparece no follow-up. */
  async function apply(c, getFile) {
    if (!ready) throw new Error('carregando');
    if (c.op === 'var') return void ZF.vars.set(c.chatId, c.phone, c.v, true);
    if (c.op === 'scan') { // o painel abriu a tela de um lead sem nome guardado
      if (!ZF.ctx.ready) throw new Error('WhatsApp carregando');
      await ZF.vars.scan(c.chatId, c.phone, { given: c.name }).catch((e) => { ZF.diag.conjuge = e.message; });
      return void publish(c.chatId, c.phone);
    }
    if (c.op === 'del') { remove(c.planId); return void publish(c.chatId, c.phone); }
    if (c.op === 'flow') {
      if (db.some((x) => x.id === c.planId)) return void publish(c.chatId, c.phone);
      const f = ((await chrome.storage.local.get('zf_funnels')).zf_funnels || []).find((x) => x.id === c.funnelId && x.when);
      const p = Object.assign(planFrom(f || { id: c.funnelId, name: c.title, steps: [], when: { d: 0, h: '0:0', stop: false } }, { chatId: c.chatId, phone: c.phone, name: c.name, given: c.name }), { id: c.planId, at: c.at, made: c.t });
      if (typeof c.stop === 'boolean') p.stopOnReply = c.stop;
      const err = f ? ZF.runner.validate(f) : 'este disparo não existe mais no PC';
      if (!err) try { return await put(p); } catch (e) { return fail(p, e.message); }
      if (!p.steps.length) p.steps = [{ id: ZF.store.uid(), type: 'text', text: '', delay: 0 }]; // as telas mostram a primeira mensagem
      return fail(p, err);
    }
    const old = db.find((x) => x.id === c.plan.id);
    if (old && (old.cmd === c.id || ['sending', 'done'].includes(old.st))) return void publish(c.chatId, c.phone);
    let err = '';
    const steps = [];
    for (const s of c.plan.steps) {
      const step = Object.assign({}, old && old.steps.find((x) => x.id === s.id), { id: s.id, type: s.type, text: s.text, delay: s.delay }); // o arquivo que já estava no PC continua
      if (s.up) {
        const blob = await getFile(s.up);
        try {
          if (!blob) throw new Error('O arquivo expirou antes de chegar ao PC. Envie de novo.');
          step.media = await ZF.media.attach(s.type, blob, s.up.name);
        } catch (e) { err = err || e.message; }
      }
      steps.push(step);
    }
    const p = { id: c.plan.id, cmd: c.id, chatId: c.chatId, phone: c.phone, name: c.name, given: c.name, at: c.plan.at, made: c.t, stopOnReply: c.plan.stopOnReply, flow: old && old.flow, title: old && old.title, steps };
    err = err || ZF.runner.validate(p) || '';
    if (!err) try { return await put(p); } catch (e) { err = e.message; }
    await fail(p, err);
  }
  /** O follow-up do painel que não pôde ser programado fica na lista, com o motivo. */
  async function fail(p, err) {
    db = db.filter((x) => x.id !== p.id);
    db.push(Object.assign(p, { seen: 0, st: 'error', err }));
    await changed(p);
  }

  /* ============================== Tela da conversa ============================== */
  const when = (t) => {
    const d = new Date(t), day = (x) => new Date(x).setHours(0, 0, 0, 0), n = Math.round((day(t) - day(Date.now())) / 86400000);
    return (n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })) + ', ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };
  const ST = { on: 'Programado', sending: 'Enviando…', done: 'Enviado', replied: 'Cancelado: o lead respondeu', late: 'Não enviado: o PC estava desligado', paused: 'Pausado pelo backup: abra e salve para valer', error: 'Não enviado', optout: 'Cancelado: não contactar' };
  const status = (p) => (p.st === 'error' && p.err ? 'Não enviado: ' + p.err : ST[p.st]);
  const ICON = { text: 'text', image: 'image', video: 'video', audio: 'mic' };
  const LABEL = { image: 'Imagem', video: 'Vídeo', audio: 'Áudio' };

  ZF.plansScreen = function ({ h, ic, toast, confirmDialog, edit, back, close }) {
    const el = h('div', { class: 'screen' });
    let shown = null;
    const row = (p, who) => {
      const s = p.steps[0], text = ZF.runner.fill(s.text, { id: p.chatId, phone: p.phone, given: p.given });
      const more = p.steps.length > 1 ? ` · mais ${p.steps.length - 1}` : '';
      const open = () => (['sending', 'done'].includes(p.st) ? toast('Este já foi enviado') : edit(structuredClone(p)));
      return h('div', { class: 'row lead' },
        h('button', { class: 'lead-open', onclick: open }, h('span', { class: 'sico ' + s.type }, ic(ICON[s.type])),
          h('span', { class: 'meta' }, h('span', { class: 't' }, who ? `${p.name || '+' + p.phone}` : (p.title ? p.title + ' · ' : '') + when(p.at)), h('span', { class: 's' }, (who ? (p.title ? p.title + ' · ' : '') + when(p.at) + ' · ' : '') + (text || LABEL[s.type]) + more), h('span', { class: 's st-' + p.st }, status(p)))),
        h('button', { class: 'ibtn sm', title: 'Excluir', 'aria-label': 'Excluir follow-up', onclick: async () => {
          if (['on', 'sending', 'paused'].includes(p.st) && !(await confirmDialog({ title: 'Excluir este follow-up?', message: 'Ele não será enviado.', ok: 'Excluir', danger: true }))) return;
          remove(p.id);
        } }, ic('trash')));
    };
    function draw() {
      const c = ZF.ctx.chat, ok = c && c.id && !c.isGroup;
      shown = ok ? c.id : '';
      const mine = ok ? of(c.id, c.phone) : [], isMine = new Set(mine);
      const next = mine.filter((p) => p.st !== 'done' && p.st !== 'replied'), past = mine.filter((p) => !next.includes(p)).reverse().slice(0, 5);
      const others = db.filter((p) => !isMine.has(p) && ['on', 'error', 'late', 'paused'].includes(p.st)).sort((a, b) => a.at - b.at);
      const list = (t, l, who) => (l.length ? [h('div', { class: 'gtitle' }, t), h('div', { class: 'group' }, l.map((p) => row(p, who)))] : null);
      const name = ok && h('input', { class: 'fld', placeholder: 'Não encontrado', maxLength: 80, value: ZF.vars.get(c.id, c.phone), 'aria-label': 'Nome do cônjuge', onchange: (e) => { const v = e.target.value.trim(); e.target.blur(); ZF.vars.set(c.id, c.phone, v, true); toast(v ? 'Nome salvo' : 'Nome apagado'); } });
      const body = h('div', { class: 'scroll' },
        ok
          ? [h('div', { class: 'group' },
              h('button', { class: 'row addrow', onclick: () => edit({ id: ZF.store.uid(), chatId: c.id, phone: c.phone || '', name: c.title || '', given: c.given || '', at: Date.now() + 3600000, stopOnReply: true, isNew: true, steps: [{ id: ZF.store.uid(), type: 'text', text: '', delay: 3 }] }) }, ic('plus'), 'Programar follow-up')),
            list('Próximos', next), list('Últimos', past),
            h('div', { class: 'gtitle' }, 'Dados do lead'),
            h('div', { class: 'group' }, h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Cônjuge'), h('small', {}, 'Vira {conjuge} nas mensagens (só o primeiro nome).')), name),
              h('button', { class: 'row srow tap', onclick: async () => {
                try { const old = ZF.vars.get(c.id, c.phone), v = await ZF.vars.scan(c.id, c.phone, { force: true, given: c.given }); toast(v && v !== old ? 'Encontrei: ' + v : `Não achei outro nome (${ZF.diag.conjuge})`, v ? undefined : 'err'); } catch (e) { toast(e.message, 'err'); }
              } }, 'Procurar o nome na conversa'))]
          : h('div', { class: 'hint', style: 'padding:0 4px 12px' }, c && !c.isGroup ? 'Aguarde o WhatsApp conectar para programar.' : 'Abra a conversa de um lead para programar um follow-up.'),
        list('Outros leads', others, true));
      const old = el.querySelector('.scroll'), top = old ? old.scrollTop : 0;
      el.replaceChildren(h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: back }, ic('chevL'), 'Funis'), h('span', { class: 'sp' }), h('button', { class: 'ibtn', title: 'Fechar', 'aria-label': 'Fechar painel', onclick: close }, ic('x'))),
        h('div', { class: 'ltitle' }, 'Follow-up'), h('div', { class: 'sub' }, ok ? c.title || 'Conversa aberta' : 'Nenhuma conversa aberta'), body);
      body.scrollTop = top;
      if (ok) ZF.vars.scan(c.id, c.phone, { given: c.given }).catch((e) => { ZF.diag.conjuge = e.message; }); // conversa de antes da atualização: procura o nome ao abrir
    }
    draw();
    const typing = () => { const a = el.getRootNode().activeElement; return !!a && el.contains(a) && a.tagName === 'INPUT'; };
    const sub = () => (el.isConnected ? !typing() && draw() : subs.delete(sub));
    requestAnimationFrame(() => subs.add(sub));
    const iv = setInterval(() => { // a conversa aberta muda sem avisar
      if (!el.isConnected) return clearInterval(iv);
      const c = ZF.ctx.chat;
      if ((c && c.id && !c.isGroup ? c.id : '') !== shown) draw();
    }, 700);
    return el;
  };

  ZF.plans = { has: (id, phone) => db.some(same(id, phone)), pending: (id, phone) => of(id, phone).filter((p) => p.st === 'on').length, put, flow, planFrom, active, atOf, remove, tick, apply, when, onChange: (f) => subs.add(f), get db() { return db; } };
})();
