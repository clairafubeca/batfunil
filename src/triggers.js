/* ZapFunil — gatilhos: mensagem recebida com palavra-chave -> dispara um funil. Arquivo novo. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K = 'zf_triggers';
  const KLOG = 'zf_trig_log';
  const startedAt = Date.now();
  const DEF = { enabled: false, delayMin: 5, delayMax: 15, cooldownMin: 720, maxPerDay: 100, ignoreGroups: true, oneShot: true, rules: [] };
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

  const norm = (s) =>
    (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const kws = (r) => (r.keywords || '').split(/[,\n]/).map(norm).filter(Boolean);
  const matches = (r, text) => {
    const t = ' ' + text + ' ';
    return kws(r).some((k) => t.includes(' ' + k + ' '));
  };
  const rnd = (a, b) => a + Math.random() * Math.max(0, b - a);

  async function load() {
    const r = await chrome.storage.local.get([K, KENT, KLOG]);
    cfg = Object.assign({}, DEF, r[K] || {});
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
    if (cfg.oneShot !== false) {
      const seen = enteredOf(chatId, b.phone);
      // lead que já entrou no funil: a resposta dele é continuação da conversa, não um novo disparo
      if (seen && (rule.any || seen.f[rule.funnelId])) return;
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

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg') return;
    const OK = ['chat', '', 'image', 'video', 'ptt', 'audio', 'document', 'sticker', 'location', 'vcard', 'multi_vcard']; // ignora avisos do sistema
    if (!cfg.enabled || d.fromMe || !OK.includes(d.kind)) return;
    if (d.isGroup && cfg.ignoreGroups) return;
    if (d.t && d.t * 1000 < startedAt - 3000) return; // histórico sincronizado: ignora
    const b = buf.get(d.chatId) || { texts: [], name: '', phone: '' };
    clearTimeout(b.timer);
    b.phone = d.phone || b.phone;
    b.texts.push(d.body || '');
    b.name = d.given || b.name;
    b.timer = setTimeout(() => evaluate(d.chatId), 4000); // agrupa rajadas: avalia 4 s após a última mensagem
    buf.set(d.chatId, b);
  });

  load();
  ZF.triggers = { enabled: () => cfg.enabled, setEnabled: (v) => { cfg.enabled = !!v; save(); }, markEntered, unmarkEntered, entered: enteredOf };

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
    return h(
      'div',
      { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: back }, '‹ Ajustes'), h('span', { class: 'sp' })),
      h('div', { class: 'ltitle' }, 'Gatilhos'),
      h(
        'div',
        { class: 'scroll' },
        h('div', { class: 'group' }, sw('enabled', 'Responder automaticamente'), sw('ignoreGroups', 'Ignorar grupos'), sw('oneShot', 'Cada funil só uma vez por lead')),
        h('div', { class: 'hint' }, 'Ligado: quem já recebeu um funil não o recebe de novo, e “qualquer mensagem” só vale para quem nunca entrou em nenhum funil. A resposta do lead continua a conversa normalmente.'),
        h('div', { class: 'group' }, (() => { const b = h('button', { class: 'row srow tap', onclick: () => { if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'Toque de novo para confirmar'; setTimeout(() => { delete b.dataset.ok; b.textContent = 'Esquecer quem já entrou nos funis'; }, 4000); return; } ent = {}; saveEnt(); delete b.dataset.ok; b.textContent = 'Pronto: todos voltam a contar como novos'; } }, 'Esquecer quem já entrou nos funis'); return b; })()),
        h('div', { class: 'gtitle' }, 'Regras (palavra-chave primeiro; “qualquer mensagem” só se nenhuma combinar)'),
        list,
        h('div', { class: 'group' }, h('button', { class: 'row addrow', onclick: () => { cfg.rules.push({ id: ZF.store.uid(), keywords: '', funnelId: '' }); touch(); renderRules(); } }, '+ Novo gatilho')),
        h('div', { class: 'gtitle' }, 'Proteções'),
        h('div', { class: 'group' }, num('delayMin', 'Atraso mínimo (s)'), num('delayMax', 'Atraso máximo (s)'), num('cooldownMin', 'Não repetir para o mesmo contato por (min)'), num('maxPerDay', 'Limite de disparos por dia')),
        h('div', { class: 'hint' }, 'Só funciona com o WhatsApp Web aberto e o WA-JS ativo. Mensagens agrupadas: avalia 4 s depois da última.')
      )
    );
  };
})();
