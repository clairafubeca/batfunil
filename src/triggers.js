/* ZapFunil — gatilhos: mensagem recebida com palavra-chave -> dispara um funil. Arquivo novo. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K = 'zf_triggers';
  const KLOG = 'zf_trig_log';
  const startedAt = Date.now();
  const RMK_DEF = {
    enabled: true,
    steps: [
      { h: 3, text: 'Oi {nome}, conseguiu ver os valores que te mandei? Ficou alguma dúvida?', funnelId: '' },
      { h: 24, text: '{nome}, a maioria dos nossos clientes fecha no compre 1 e leve 2, porque rende muito mais. Quer que eu separe o seu?', funnelId: '' },
      { h: 48, text: 'Última chamada, {nome}! A condição do compre 1 e leve 2 é por tempo limitado. Posso garantir o seu?', funnelId: '' },
    ],
  };
  const DEF = { enabled: false, delayMin: 5, delayMax: 15, cooldownMin: 720, maxPerDay: 100, ignoreGroups: true, oneShot: true, rules: [], rmk: RMK_DEF };
  let cfg = Object.assign({}, DEF);
  const buf = new Map(); // chatId -> {texts, name, phone, timer}

  /* ---- quem já entrou em quais funis (permanente; não zera à meia-noite) ---- */
  const KENT = 'zf_entered';
  let ent = {}; // chave (chatId ou "p:telefone") -> { t, f: { funnelId: quando } }
  let entTimer = null;
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const keysOf = (id, phone) => {
    const k = [];
    if (id) k.push(id);
    const p = digits(phone) || (/@c\.us$/.test(id || '') ? digits(String(id).split('@')[0]) : '');
    if (p) k.push('p:' + p); // o mesmo lead pode aparecer como @lid ou @c.us: o telefone une os dois
    return k;
  };
  const enteredOf = (id, phone) => {
    let hit = null;
    for (const k of keysOf(id, phone)) {
      const e = ent[k];
      if (!e) continue;
      hit = hit || { t: e.t, f: {} };
      Object.assign(hit.f, e.f);
    }
    return hit;
  };
  const saveEnt = () => {
    clearTimeout(entTimer);
    entTimer = setTimeout(() => chrome.storage.local.set({ [KENT]: ent }), 400);
  };
  function markEntered(target, funnelId) {
    if (!target || !funnelId) return;
    const now = Date.now();
    for (const k of keysOf(target.id, target.phone)) {
      const e = ent[k] || (ent[k] = { t: now, f: {} });
      e.f[funnelId] = now;
    }
    saveEnt();
  }
  function unmarkEntered(target, funnelId) {
    for (const k of keysOf(target && target.id, target && target.phone)) {
      const e = ent[k];
      if (!e) continue;
      delete e.f[funnelId];
      if (!Object.keys(e.f).length) delete ent[k];
    }
    saveEnt();
  }

  const OK = ['chat', '', 'image', 'video', 'ptt', 'audio', 'document', 'sticker', 'location', 'vcard', 'multi_vcard']; // ignora avisos do sistema
  const norm = (s) =>
    (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const kws = (r) => (r.keywords || '').split(/[,\n]/).map(norm).filter(Boolean);
  const matches = (r, text) => {
    const t = ' ' + text + ' ';
    return kws(r).some((k) => t.includes(' ' + k + ' '));
  };
  /** A mensagem recebida (d) é deste lead? O telefone une @lid e @c.us. */
  const sameLead = (d, t) => keysOf(d.chatId, d.phone).some((k) => keysOf(t.id, t.phone).includes(k));
  const isFrom = (d, t) => !d.fromMe && OK.includes(d.kind) && sameLead(d, t);
  const rnd = (a, b) => a + Math.random() * Math.max(0, b - a);
  // lead com etiqueta (painel), em follow-up ou que já entrou em QUALQUER funil: a mensagem dele é continuação da conversa, nunca um novo disparo
  const blocked = (id, phone) => !!((ZF.followup && ZF.followup.has(id, phone)) || (ZF.remote && ZF.remote.tagged(id, phone)) || (cfg.oneShot !== false && enteredOf(id, phone)));

  /* ---- resposta imediata a "preço?" no começo da conversa, em paralelo ao funil ---- */
  const PRICE = /(^| )(preco|precos|valor|valores|qto|qnto|custa|custo|quanto (custa|e|fica|sai|ta|que|vai|seria))( |$)/; // "quanto tempo" não conta
  const QUICK = ['Só um instante {nome}, já irei enviar os valores para você!', 'Opa {nome}, só um instantinho que já te mando os valores!', 'Já já te passo os valores {nome}, só um instante!'];
  const quick = new Set(); // chatIds que já receberam a resposta rápida nesta sessão
  function quickPrice(d) {
    const t = norm(d.body);
    if (d.old || d.isGroup || quick.has(d.chatId) || !PRICE.test(t) || !cfg.rules.some((r) => r.funnelId && (r.any || matches(r, t)))) return; // só quando um funil vai disparar
    if (blocked(d.chatId, d.phone) || ZF.runner.isBusy(d.chatId)) return;
    quick.add(d.chatId);
    const text = ZF.runner.fill(QUICK[Math.floor(Math.random() * QUICK.length)], { given: d.given || '' });
    ZF.bridge.call('send', { chatId: d.chatId, kind: 'text', text }, { timeout: 60000 }).catch(() => quick.delete(d.chatId));
  }
  let forgetQ = Promise.resolve();
  const forget = (target) => (forgetQ = forgetQ.then(async () => { // etiqueta tirada no painel: volta a ser lead novo. Em fila: ler+gravar o log em paralelo perderia a limpeza
    for (const k of keysOf(target.id, target.phone)) delete ent[k];
    saveEnt();
    const log = (await chrome.storage.local.get(KLOG))[KLOG];
    if (!log || !log.last) return;
    for (const k of Object.keys(log.last)) if (k.startsWith(target.id + '|')) delete log.last[k];
    await chrome.storage.local.set({ [KLOG]: log });
  }).catch(() => {}));

  async function load() {
    const r = await chrome.storage.local.get([K, KENT, KLOG, KRMK]);
    cfg = Object.assign({}, DEF, r[K] || {});
    cfg.rmk = structuredClone(cfg.rmk || RMK_DEF);
    rmk = Object.assign(r[KRMK] || {}, rmk);
    const first = !r[KENT];
    ent = Object.assign(r[KENT] || {}, ent);
    const cut = Date.now() - 400 * 86400000;
    for (const k of Object.keys(ent)) if (!ent[k] || ent[k].t < cut) delete ent[k];
    if (first && r[KLOG] && r[KLOG].last) {
      // primeira vez após a atualização: aproveita o que o registro antigo ainda lembra
      for (const key of Object.keys(r[KLOG].last)) {
        const [chatId, ruleId] = key.split('|');
        const rule = cfg.rules.find((x) => x.id === ruleId);
        if (rule && rule.funnelId) markEntered({ id: chatId }, rule.funnelId);
      }
    }
    saveEnt();
  }
  const save = () => chrome.storage.local.set({ [K]: cfg });

  async function allowed(chatId, ruleId) {
    const day = new Date().toISOString().slice(0, 10);
    const r = await chrome.storage.local.get(KLOG);
    const log = r[KLOG] || { day, count: 0, last: {} };
    if (log.day !== day) { log.day = day; log.count = 0; } // o limite diário zera à meia-noite; o intervalo por contato NÃO
    log.last = log.last || {};
    const last = log.last[chatId + '|' + ruleId] || 0;
    if (Date.now() - last < cfg.cooldownMin * 60000) return false;
    if (log.count >= cfg.maxPerDay) return false;
    return log;
  }
  async function mark(log, chatId, ruleId) {
    log.count++;
    log.last[chatId + '|' + ruleId] = Date.now();
    for (const k of Object.keys(log.last)) if (Date.now() - log.last[k] > 7 * 86400000) delete log.last[k];
    await chrome.storage.local.set({ [KLOG]: log });
  }

  async function evaluate(chatId) {
    const b = buf.get(chatId);
    buf.delete(chatId);
    if (!b || !cfg.enabled) return;
    const text = norm(b.texts.join(' '));
    const rule = cfg.rules.find((r) => r.funnelId && !r.any && matches(r, text)) || cfg.rules.find((r) => r.funnelId && r.any); // palavra-chave tem prioridade; "qualquer mensagem" é o curinga
    if (!rule) return;
    if (ZF.runner.isBusy(chatId)) return;
    if (b.old) { // chegou com o PC desligado: só dispara se ninguém respondeu pelo celular
      try { if (await ZF.bridge.call('lastIsMine', { chatId })) return; } catch (_) { return; }
    }
    const seen = enteredOf(chatId, b.phone), lead0 = { id: chatId, phone: b.phone };
    if (seen && b.phone && !ent['p:' + digits(b.phone)]) Object.keys(seen.f).forEach((f) => markEntered(lead0, f)); // une @lid e @c.us pelo telefone
    if (blocked(chatId, b.phone)) {
      if (seen && ZF.remote && !ZF.remote.tagged(chatId, b.phone)) ZF.remote.tag(lead0); // lead de antes das etiquetas: passa a aparecer no painel
      return;
    }
    const log = await allowed(chatId, rule.id);
    if (!log) return;
    await mark(log, chatId, rule.id); // marca já: evita disparo duplicado durante o atraso
    const lead = { id: chatId, phone: b.phone };
    markEntered(lead, rule.funnelId);
    setTimeout(async () => {
      if (!cfg.enabled) return unmarkEntered(lead, rule.funnelId);
      const st = await chrome.storage.local.get(['zf_funnels', 'zf_settings']);
      const f = (st.zf_funnels || []).find((x) => x.id === rule.funnelId);
      if (!f || ZF.runner.validate(f)) return unmarkEntered(lead, rule.funnelId);
      const settings = Object.assign({ presence: true, jitter: true, audioFile: true }, st.zf_settings || {});
      const target = { id: chatId, phone: b.phone || '', title: b.name || (b.phone ? '+' + b.phone : 'Conversa'), given: b.name || '', isGroup: false };
      if (!ZF.runner.start(f, target, settings)) unmarkEntered(lead, rule.funnelId);
      else {
        ZF.diag.lastTrigger = `${new Date().toLocaleTimeString()} — "${f.name}" para ${target.title}`;
        if (ZF.remote) ZF.remote.note({ k: 'trigger', title: `${f.name} → ${target.title}`, detail: rule.any ? 'Qualquer mensagem' : 'Palavra-chave' });
      }
    }, rnd(cfg.delayMin, cfg.delayMax) * 1000);
  }

  /* ---------- Remarketing: quem recebeu o funil e ficou em silêncio ---------- */
  const KRMK = 'zf_rmk';
  let rmk = {}; // chatId -> { phone, given, t: fim do funil, n: mensagens já enviadas }
  let rmkTimer = null;
  const saveRmk = () => { clearTimeout(rmkTimer); rmkTimer = setTimeout(() => chrome.storage.local.set({ [KRMK]: rmk }), 400); };
  const ADVANCE = (t) => !/^(Recebeu funil|Remarketing \d+)$/.test(t); // etiqueta de avanço (endereço, quer comprar, pedido…) encerra o remarketing
  ZF.runner.onChange(() => {
    for (const j of ZF.runner.jobs) {
      if (j.state !== 'done' || j.rmkSeen || j.target.rmk || j.target.test || j.target.isGroup || !j.target.id) continue;
      j.rmkSeen = true;
      rmk[j.target.id] = { phone: j.target.phone || '', given: j.target.given || '', t: Date.now(), n: 0 };
      saveRmk();
    }
  });
  /** Um passo por vez (no máximo 1 envio por minuto), só das 9h às 20h. now: para testes. */
  async function rmkTick(now = Date.now()) {
    const hr = new Date(now).getHours();
    if (!cfg.rmk.enabled || hr < 9 || hr >= 20 || !ZF.ctx.ready) return;
    for (const [id, r] of Object.entries(rmk)) {
      const step = cfg.rmk.steps[r.n];
      const tags = (ZF.remote && ZF.remote.tagsOf(id, r.phone)) || [];
      if (!step || now - r.t > 7 * 86400000 || tags.some(ADVANCE) || (ZF.followup && ZF.followup.has(id, r.phone))) { delete rmk[id]; saveRmk(); continue; }
      if (now - r.t < step.h * 3600000 || ZF.runner.isBusy(id)) continue;
      r.n++;
      saveRmk();
      const target = { id, phone: r.phone, title: r.given || (r.phone ? '+' + r.phone : 'Conversa'), given: r.given, isGroup: false, rmk: true };
      const st = await chrome.storage.local.get(['zf_funnels', 'zf_settings']);
      const f = step.funnelId && (st.zf_funnels || []).find((x) => x.id === step.funnelId);
      try {
        if (f) ZF.runner.start(f, target, Object.assign({ presence: true, jitter: true, audioFile: true }, st.zf_settings || {}));
        else await ZF.bridge.call('send', { chatId: id, kind: 'text', text: ZF.runner.fill(step.text, target) }, { timeout: 60000 });
        if (ZF.remote) { ZF.remote.tag(target, 'Remarketing ' + r.n); ZF.remote.note({ k: 'trigger', title: `Remarketing ${r.n} → ${target.title}`, detail: f ? f.name : step.text.slice(0, 80) }); }
      } catch (_) { r.n--; saveRmk(); } // falhou: tenta no próximo minuto
      return;
    }
  }
  setInterval(() => rmkTick(), 60000);

  window.addEventListener('message', (e) => {
    let d = e.data;
    if (e.source === window && d && d.__zf === 'evt' && d.type === 'msg' && !d.fromMe && rmk[d.chatId]) { delete rmk[d.chatId]; saveRmk(); } // lead respondeu: para o remarketing
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg') return;
    if (!cfg.enabled || d.fromMe || !OK.includes(d.kind)) return;
    if (d.isGroup && cfg.ignoreGroups) return;
    const old = !!(d.t && d.t * 1000 < startedAt - 3000); // chegou enquanto o PC estava desligado
    if (old && d.t * 1000 < Date.now() - 12 * 3600000) return; // histórico antigo: ignora
    const b = buf.get(d.chatId) || { texts: [], name: '', phone: '' };
    b.old = b.old || old;
    d = Object.assign({}, d, { old });
    clearTimeout(b.timer);
    b.phone = d.phone || b.phone;
    b.texts.push(d.body || '');
    b.name = d.given || b.name;
    b.timer = setTimeout(() => evaluate(d.chatId), 4000); // agrupa rajadas: avalia 4 s após a última mensagem
    buf.set(d.chatId, b);
    quickPrice(d);
  });

  load();
  ZF.triggers = { enabled: () => cfg.enabled, setEnabled: (v) => { cfg.enabled = !!v; save(); }, markEntered, unmarkEntered, forget, entered: enteredOf, keysOf, sameLead, isFrom, kws, matches: (r, body) => matches(r, norm(body)), rmkTick, rmkCount: () => (cfg.rmk.enabled ? Object.keys(rmk).length : 0) };

  /* ---------- Tela de configuração (mínima; usa helpers do painel) ---------- */
  ZF.triggersScreen = function ({ h, funnels, back }) {
    const touch = () => {
      cfg.rules.forEach((r) => (r.id = r.id || ZF.store.uid()));
      save();
    };
    const num = (key, label) =>
      h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, label)), h('input', { type: 'number', min: 0, value: cfg[key], style: 'width:70px', oninput: (e) => { cfg[key] = Number(e.target.value) || 0; touch(); } }));
    const sw = (key, label) => {
      const b = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(!!cfg[key]), 'aria-label': label, onclick: () => { cfg[key] = !cfg[key]; b.setAttribute('aria-checked', String(cfg[key])); touch(); } });
      return h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, label)), b);
    };
    const list = h('div', {});
    function renderRules() {
      list.replaceChildren(
        ...cfg.rules.map((r, i) =>
          h(
            'div',
            { class: 'step', style: 'margin-bottom:8px' },
            h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Qualquer mensagem do lead'), h('small', {}, 'Dispara ao receber qualquer mensagem (texto, áudio, imagem…). Palavras-chave têm prioridade.')), (() => { const b = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(!!r.any), 'aria-label': 'Qualquer mensagem', onclick: () => { r.any = !r.any; touch(); renderRules(); } }); return b; })()),
            r.any ? null : h('textarea', { class: 'bubble', rows: 2, placeholder: 'Palavras-chave, separadas por vírgula (ex.: preço, quanto custa)', value: r.keywords || '', oninput: (e) => { r.keywords = e.target.value; touch(); } }),
            h('div', { class: 'row srow' }, 'Disparar:', h('select', { onchange: (e) => { r.funnelId = e.target.value; touch(); } }, h('option', { value: '' }, '— escolha o funil —'), funnels.map((f) => h('option', { value: f.id, selected: f.id === r.funnelId }, f.name))), h('button', { class: 'tbtn', onclick: () => { cfg.rules.splice(i, 1); touch(); renderRules(); } }, 'Remover'))
          )
        )
      );
    }
    renderRules();
    const rmkList = h('div', {});
    function renderRmk() {
      rmkList.replaceChildren(
        ...cfg.rmk.steps.map((s, i) =>
          h(
            'div',
            { class: 'step', style: 'margin-bottom:8px' },
            h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, `Mensagem ${i + 1}`), h('small', {}, 'horas depois do fim do funil')), h('input', { type: 'number', min: 1, value: s.h, style: 'width:70px', 'aria-label': 'Horas', oninput: (e) => { s.h = Math.max(1, Number(e.target.value) || 1); touch(); } })),
            h('textarea', { class: 'bubble', rows: 2, placeholder: 'Texto (ex.: Oi {nome}, ficou alguma dúvida?)', value: s.text || '', oninput: (e) => { s.text = e.target.value; touch(); } }),
            h('div', { class: 'row srow' }, 'Ou enviar o funil:', h('select', { onchange: (e) => { s.funnelId = e.target.value; touch(); } }, h('option', { value: '' }, '— só o texto —'), funnels.map((f) => h('option', { value: f.id, selected: f.id === s.funnelId }, f.name))), h('button', { class: 'tbtn', onclick: () => { cfg.rmk.steps.splice(i, 1); touch(); renderRmk(); } }, 'Remover'))
          )
        )
      );
    }
    renderRmk();
    return h(
      'div',
      { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: back }, '‹ Ajustes'), h('span', { class: 'sp' })),
      h('div', { class: 'ltitle' }, 'Gatilhos'),
      h(
        'div',
        { class: 'scroll' },
        h('div', { class: 'group' }, sw('enabled', 'Responder automaticamente'), sw('ignoreGroups', 'Ignorar grupos'), sw('oneShot', 'Funil só uma vez por lead')),
        h('div', { class: 'hint' }, 'Ligado: quem já entrou em qualquer funil não recebe outro automaticamente; a resposta dele continua a conversa. Lead com etiqueta no painel do celular também não recebe. Tire a etiqueta para liberar o funil de novo. Quem pergunta o preço logo no começo recebe na hora “Só um instante {nome}, já irei enviar os valores”, junto com o funil.'),
        h('div', { class: 'group' }, (() => { const b = h('button', { class: 'row srow tap', onclick: () => { if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'Toque de novo para confirmar'; setTimeout(() => { delete b.dataset.ok; b.textContent = 'Esquecer quem já entrou nos funis'; }, 4000); return; } ent = {}; saveEnt(); delete b.dataset.ok; b.textContent = 'Pronto: todos voltam a contar como novos'; } }, 'Esquecer quem já entrou nos funis'); return b; })()),
        h('div', { class: 'gtitle' }, 'Regras (palavra-chave primeiro; “qualquer mensagem” só se nenhuma combinar)'),
        list,
        h('div', { class: 'group' }, h('button', { class: 'row addrow', onclick: () => { cfg.rules.push({ id: ZF.store.uid(), keywords: '', funnelId: '' }); touch(); renderRules(); } }, '+ Novo gatilho')),
        h('div', { class: 'gtitle' }, 'Remarketing: quem recebeu o funil e não respondeu'),
        h('div', { class: 'group' }, (() => { const b = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(!!cfg.rmk.enabled), 'aria-label': 'Remarketing', onclick: () => { cfg.rmk.enabled = !cfg.rmk.enabled; b.setAttribute('aria-checked', String(cfg.rmk.enabled)); touch(); } }); return h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Mandar lembretes automáticos'), h('small', {}, `${Object.keys(rmk).length} lead(s) na fila agora`)), b); })()),
        rmkList,
        h('div', { class: 'group' }, h('button', { class: 'row addrow', onclick: () => { const last = cfg.rmk.steps[cfg.rmk.steps.length - 1]; cfg.rmk.steps.push({ h: last ? last.h + 24 : 3, text: '', funnelId: '' }); touch(); renderRmk(); } }, '+ Nova mensagem de remarketing')),
        h('div', { class: 'hint' }, 'Cada mensagem sai depois do tempo indicado, contado a partir do fim do funil. Para sozinho se o lead responder ou ganhar uma etiqueta como "Mandou endereço", "Quer comprar" ou "Pedido agendado". Só envia das 9h às 20h, com o WhatsApp Web aberto. Use {nome} para o primeiro nome.'),
        h('div', { class: 'gtitle' }, 'Proteções'),
        h('div', { class: 'group' }, num('delayMin', 'Atraso mínimo (s)'), num('delayMax', 'Atraso máximo (s)'), num('cooldownMin', 'Não repetir para o mesmo contato por (min)'), num('maxPerDay', 'Limite de disparos por dia')),
        h('div', { class: 'hint' }, 'Só funciona com o WhatsApp Web aberto e o WA-JS ativo. Mensagens agrupadas: avalia 4 s depois da última.')
      )
    );
  };
})();
