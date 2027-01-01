/* BatZap — controle pelo celular: envia eventos/estado ao servidor e executa os comandos recebidos. Arquivo novo. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K = 'zf_remote';
  const startedAt = Date.now();
  const OK_KIND = ['chat', '', 'image', 'video', 'ptt', 'audio', 'document', 'sticker', 'location', 'vcard', 'multi_vcard'];
  let cfg = { url: '', key: '', enabled: false, idleMs: 30000, activeMs: 3000 };
  let queue = [], sending = []; // sending: lote a caminho do servidor
  let phone = false;
  let status = { ok: 0, err: '' };
  let timer = null;

  // a fila fica gravada até o servidor confirmar: um F5 ou o servidor fora do ar não perde mensagens
  const saveQueue = () => chrome.storage.local.set({ zf_queue: sending.concat(queue) }).catch(() => {});
  const note = (ev) => {
    if (!cfg.enabled) return;
    queue.push(Object.assign({ t: Date.now() }, ev));
    if (queue.length > 2000) queue.shift();
    saveQueue();
    if ((ev.k === 'msg' && !ev.me) || ev.k === 'sent' || ev.k === 'tag' || ev.k === 'fu') flushSoon(); // mensagem do lead e confirmações vão na hora, sem esperar o próximo ciclo
  };
  let busy = false, again = false, flushT = null;
  const flushSoon = () => { clearTimeout(flushT); flushT = setTimeout(() => tick(), 300); };
  const save = () => chrome.storage.local.set({ [K]: cfg });

  /* ---- etiquetas do painel: "chatId|telefone|etiqueta" (lead etiquetado não recebe funil automático) ---- */
  const AUTO_TAG = 'Recebeu funil';
  let tags = null; // null = ainda não sincronizou
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const phoneOf = (id, phone) => digits(phone) || (/@c\.us$/.test(id || '') ? digits(String(id).split('@')[0]) : '');
  const leadOf = (f) => f.split('|').slice(0, 2).join('|');
  const tagged = (id, phone) => {
    const p = phoneOf(id, phone);
    return !!tags && tags.some((f) => { const [c, q] = f.split('|'); return c === id || (p && q === p); });
  };
  function setTags(next) {
    if (tags) { // etiquetas tiradas no painel: o lead volta a poder receber funil
      const still = new Set(next.map(leadOf));
      const gone = [...new Set(tags.map(leadOf))].filter((l) => !still.has(l));
      const people = new Set(gone.map((l) => l.split('|')[1] || l)); // o mesmo lead pode ter etiqueta pelo @lid e pelo @c.us
      // muitos de uma vez = Redis apagado, não ação manual: não libera ninguém (evita reenvio em massa)
      if (people.size <= 3) gone.forEach((l) => { const [id, phone] = l.split('|'); ZF.triggers.forget({ id, phone }); });
    }
    tags = next;
  }
  const tagsOf = (id, phone) => {
    const p = phoneOf(id, phone);
    return (tags || []).map((f) => f.split('|')).filter(([c, q]) => c === id || (p && q === p)).map((x) => x[2]);
  };
  const tag = (t, name = AUTO_TAG) => note({ k: 'tag', on: 1, f: [t.id, phoneOf(t.id, t.phone), name].join('|') });

  /* ---- mensagens recebidas (mesmo evento que alimenta os gatilhos) ---- */
  const AUD_KINDS = ['ptt', 'audio'];
  const pendingAud = new Map(); // id da mensagem -> { ev, timer }
  const flushAud = (mid, aud) => {
    const p = pendingAud.get(mid);
    if (!p) return;
    pendingAud.delete(mid);
    clearTimeout(p.timer);
    if (aud) {
      p.ev.aud = aud;
      if (aud.bad || (aud.err && !aud.id)) note({ k: 'cmd', title: 'Áudio não processado', detail: String(aud.err || 'falha desconhecida').slice(0, 160), bad: true });
    }
    note(p.ev);
  };
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg' || d.isGroup || !OK_KIND.includes(d.kind)) return;
    if (d.fromMe && ZF.alerts && ZF.alerts.isOwner(d)) return; // aviso do alerts.js para o dono: não é conversa
    const old = d.t && d.t * 1000 < startedAt - 3000; // chegou com o PC desligado: guarda com a hora verdadeira
    const ev = { t: old ? d.t * 1000 : Date.now(), k: 'msg', mid: d.mid, me: d.fromMe ? 1 : undefined, chatId: d.chatId, name: d.given || '', phone: d.phone || '', body: (d.body || '').slice(0, 4096), kind: d.kind };
    if (!d.fromMe && AUD_KINDS.includes(d.kind) && d.mid && cfg.enabled) {
      // áudio: espera o download e a conversão (alguns segundos) para publicar a mensagem já com o player
      pendingAud.set(d.mid, { ev, timer: setTimeout(() => flushAud(d.mid, { err: 'demorou demais para baixar', bad: 1 }), 60000) });
      return;
    }
    note(ev);
  });
  window.addEventListener('message', async (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'audio' || !pendingAud.has(d.mid)) return;
    if (!d.ok) return flushAud(d.mid, { err: String(d.err || 'falha ao baixar').slice(0, 120), bad: 1 });
    const aud = { dur: Math.round((d.dur || 0) * 10) / 10, peaks: d.peaks || [] };
    try { aud.id = await uploadAudio(d.wav, d.mime); } catch (e) { aud.err = String((e && e.message) || 'falha no envio').slice(0, 120); aud.bad = 1; }
    flushAud(d.mid, aud);
  });
  async function uploadAudio(buf, mime) {
    if (!cfg.url || !cfg.key) throw new Error('sem servidor');
    const u8 = new Uint8Array(buf), CH = 225000, n = Math.ceil(u8.length / CH); // 225000 é múltiplo de 3: o base64 de cada pedaço se junta sem emendas
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
    for (let i = 0; i < n; i++) {
      const part = u8.subarray(i * CH, (i + 1) * CH);
      let s = '';
      for (let j = 0; j < part.length; j += 0x8000) s += String.fromCharCode.apply(null, part.subarray(j, j + 0x8000));
      const res = await chrome.runtime.sendMessage({ type: 'zf:audio', url: cfg.url, key: cfg.key, body: { id, i, n, mime: mime || 'audio/wav', b64: btoa(s) } });
      if (!res || !res.ok) throw new Error((res && res.error) || 'falha no envio do áudio');
    }
    return id;
  }

  /* ---- envios: registra quando um funil começa/termina ---- */
  const runRefs = new Map(); // id do job -> id do comando do celular (para confirmar o resultado)
  ZF.runner.onChange(() => {
    for (const j of ZF.runner.jobs) {
      if (j.noted === j.state) continue;
      j.noted = j.state; // fica no envio, que é gravado: um F5 não avisa a mesma falha de novo
      const who = j.target.title || 'Conversa';
      const ref = runRefs.get(j.id);
      if (ref && ['done', 'error', 'stopped'].includes(j.state)) {
        runRefs.delete(j.id);
        note({ k: 'sent', ref, chatId: j.target.id, bad: j.state !== 'done' }); // confirma ao celular
      }
      if (['done', 'error', 'stopped'].includes(j.state) && j.done > 0 && !j.target.test && !j.target.isGroup && !j.target.plan) {
        tag(j.target); // etiqueta automática pós-funil
      }
      if (j.state === 'done') note({ k: 'job', title: `${j.funnelName} enviado`, detail: who, chatId: j.target.id, funnel: j.target.test || j.target.isGroup || j.target.rmk ? undefined : j.funnelName });
      else if (j.state === 'error') note({ k: 'job', title: `Falha: ${j.funnelName}`, detail: `${who} — ${j.error}`, bad: true });
      else if (j.state === 'stopped') note({ k: 'job', title: `${j.funnelName} interrompido`, detail: who });
    }
  });

  async function stateNow() {
    const st = await chrome.storage.local.get('zf_funnels');
    return {
      v: chrome.runtime.getManifest().version,
      wpp: !!ZF.ctx.ready,
      triggers: !!(ZF.triggers && ZF.triggers.enabled()),
      rmk: ZF.triggers ? ZF.triggers.rmkCount() : 0,
      funnels: (st.zf_funnels || []).map((f) => ({ id: f.id, name: f.name, color: f.color, steps: f.steps.length, when: f.when })),
      jobs: ZF.runner.jobs.slice(-5).map((j) => ({ who: j.target.title || 'Conversa', funnel: j.funnelName, state: j.state, status: j.status, done: j.done, total: j.total })),
    };
  }

  /* ---- mensagens digitadas no celular ---- */
  let sendChain = Promise.resolve(); // em fila: várias mensagens saem na ordem em que foram escritas
  async function sendText(c) {
    const who = c.name || (c.phone ? '+' + c.phone : 'contato');
    const fail = (why) => {
      note({ k: 'sent', ref: c.id, chatId: c.chatId, bad: true });
      note({ k: 'cmd', title: 'Mensagem não enviada', detail: `${who}: ${why}`, bad: true });
    };
    const text = String(c.text || '').trim();
    if (!text) return fail('texto vazio');
    if (!ZF.ctx.ready || !ZF.ctx.injected) return fail('o WhatsApp ainda não está pronto');
    try {
      await ZF.bridge.call('send', { chatId: c.chatId, kind: 'text', text }, { timeout: 60000 });
      note({ k: 'sent', ref: c.id, chatId: c.chatId });
      note({ k: 'cmd', title: 'Mensagem enviada', detail: `${who}: ${text.slice(0, 80)}` });
    } catch (e) {
      const m = e.message || 'erro desconhecido';
      fail(/a tempo|Tempo esgotado/i.test(m) ? 'sem confirmação do WhatsApp, confira na conversa antes de repetir' : m);
    }
  }

  /* ---- comandos vindos do celular ---- */
  async function exec(c) {
    if (Date.now() - c.t > 5 * 60000) {
      if (c.type === 'run' || c.type === 'send') note({ k: 'sent', ref: c.id, chatId: c.chatId, bad: true });
      return note({ k: 'cmd', title: 'Comando expirado', detail: 'O PC estava sem sinal; nada foi enviado.', bad: true });
    }
    if (c.type === 'toggle') {
      ZF.triggers.setEnabled(!!c.enabled);
      return note({ k: 'cmd', title: c.enabled ? 'Gatilhos ligados' : 'Gatilhos desligados', detail: 'Pelo celular' });
    }
    if (c.type === 'stopall') {
      ZF.runner.jobs.filter((j) => j.state === 'running').forEach((j) => ZF.runner.stop(j));
      return note({ k: 'cmd', title: 'Envios interrompidos', detail: 'Pelo celular' });
    }
    if (c.type === 'run') {
      const st = await chrome.storage.local.get(['zf_funnels', 'zf_settings']);
      const f = (st.zf_funnels || []).find((x) => x.id === c.funnelId);
      const err = !f ? 'Funil não encontrado' : ZF.runner.validate(f);
      if (err) {
        note({ k: 'sent', ref: c.id, chatId: c.chatId, bad: true });
        return note({ k: 'cmd', title: 'Não enviado', detail: err, bad: true });
      }
      const settings = Object.assign({ presence: true, jitter: true, audioFile: true }, st.zf_settings || {});
      const target = { id: c.chatId, phone: c.phone || '', title: c.name || (c.phone ? '+' + c.phone : 'Conversa'), given: c.name || '', isGroup: /@g\.us$/.test(c.chatId) };
      const job = ZF.runner.start(f, target, settings);
      if (!job) {
        note({ k: 'sent', ref: c.id, chatId: c.chatId, bad: true });
        return note({ k: 'cmd', title: 'Já enviando', detail: target.title, bad: true });
      }
      runRefs.set(job.id, c.id);
      note({ k: 'sent', ref: c.id, chatId: c.chatId, st: 'run' }); // o celular mostra "Enviando pelo PC" até o funil terminar
      note({ k: 'cmd', title: `${f.name} → ${target.title}`, detail: 'Disparado pelo celular' });
    }
    if (c.type === 'send') sendChain = sendChain.then(() => sendText(c));
  }

  /* ---- follow-ups programados no painel: o servidor repete o comando até a confirmação (acks) ---- */
  let done = []; // [{ id, files: arquivos que o servidor já pode apagar }]
  const applied = new Set();
  let applying = false;
  /** Baixa o arquivo em pedaços. null = expirou no servidor; falha de rede lança erro. */
  async function getFile(up) {
    const parts = [];
    for (let i = 0; i < up.n; i++) {
      const r = await chrome.runtime.sendMessage({ type: 'zf:file', url: cfg.url, key: cfg.key, id: up.id, i });
      if (r && r.status === 404) return null;
      if (!r || !r.ok) throw new Error((r && r.error) || 'falha ao baixar o arquivo');
      parts.push(Uint8Array.from(atob(r.data.b64), (x) => x.charCodeAt(0)));
    }
    return new Blob(parts, { type: up.mime });
  }
  /** Um lote por vez e fora do ciclo: um vídeo grande não segura as mensagens. O que não couber agora vem de novo no próximo. */
  async function runPlans(list) {
    if (!ZF.plans || applying) return;
    applying = true;
    const stuck = new Set(); // leads com um comando que falhou: os seguintes esperam, para excluir nunca passar na frente de criar
    for (const c of list) {
      if (applied.has(c.id) || stuck.has(c.chatId)) continue;
      try {
        await ZF.plans.apply(c, getFile);
        applied.add(c.id);
        done.push({ id: c.id, files: c.op === 'save' ? c.plan.steps.filter((s) => s.up).map((s) => ({ id: s.up.id, n: s.up.n })) : [] });
        flushSoon();
      } catch (e) {
        stuck.add(c.chatId);
        console.warn('[BatZap] follow-up do painel não aplicado', e);
      }
    }
    applying = false;
  }

  /* ---- ciclo de sincronização ---- */
  async function tick() {
    if (busy) { again = true; return; } // já sincronizando: repete logo em seguida, sem pedidos sobrepostos
    busy = true;
    clearTimeout(timer);
    try {
      if (cfg.enabled && cfg.url && cfg.key) {
        const events = (sending = queue.splice(0, 200)), acks = done.slice();
        try {
          const res = await chrome.runtime.sendMessage({ type: 'zf:sync', url: cfg.url, key: cfg.key, body: { events, acks, state: await stateNow() } });
          if (!res || !res.ok) throw new Error((res && res.error) || 'Sem resposta da extensão');
          status = { ok: Date.now(), err: '' };
          sending = [];
          done = done.filter((a) => !acks.includes(a));
          saveQueue();
          if (queue.length) again = true; // fila maior que um lote
          phone = !!res.data.phone;
          if (Array.isArray(res.data.tags)) setTags(res.data.tags);
          for (const c of res.data.commands || []) await exec(c);
          runPlans(res.data.fu || []);
        } catch (e) {
          if (sending.length) queue = events.concat(queue).slice(-2000); // não perde os eventos: tenta de novo
          sending = [];
          status.err = e.message;
        }
      }
    } finally {
      busy = false;
      timer = setTimeout(tick, phone ? cfg.activeMs : cfg.idleMs); // celular aberto: 3 s; senão: 30 s (poupa o plano gratuito)
      if (again) { again = false; flushSoon(); }
    }
  }
  // despertador do service worker (não sofre com o "congelamento" de abas em segundo plano)
  chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'zf:tick') tick(); });

  chrome.storage.local.get([K, 'zf_queue']).then((r) => {
    cfg = Object.assign(cfg, r[K] || {});
    queue = (r.zf_queue || []).concat(queue);
    tick();
  });

  ZF.remote = { note, tagged, tag, tagsOf };

  /* ---- tela de configuração (mínima) ---- */
  ZF.remoteScreen = function ({ h, back, toast }) {
    const stat = h('div', { class: 'hint' }, '');
    const upd = () => (stat.textContent = !cfg.enabled ? 'Desligado.' : status.err ? 'Erro: ' + status.err : status.ok ? 'Conectado · última sincronização às ' + new Date(status.ok).toLocaleTimeString() : 'Conectando…');
    upd();
    const iv = setInterval(() => (stat.isConnected ? upd() : clearInterval(iv)), 1000);
    const field = (key, label, ph) => h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, label), h('input', { type: 'text', value: cfg[key], placeholder: ph, style: 'width:100%;margin-top:6px', oninput: (e) => { cfg[key] = e.target.value.trim(); save(); } })));
    const keyField = field('key', 'Chave de acesso', 'a mesma da variável ZF_KEY no servidor');
    const sw = h('button', { class: 'sw', role: 'switch', 'aria-checked': String(!!cfg.enabled), 'aria-label': 'Controle pelo celular', onclick: () => { cfg.enabled = !cfg.enabled; sw.setAttribute('aria-checked', String(cfg.enabled)); save(); if (cfg.enabled) tick(); upd(); } });
    return h(
      'div',
      { class: 'screen' },
      h('div', { class: 'bar' }, h('button', { class: 'tbtn', onclick: back }, '‹ Ajustes'), h('span', { class: 'sp' })),
      h('div', { class: 'ltitle' }, 'Celular'),
      h(
        'div',
        { class: 'scroll' },
        h('div', { class: 'group' }, h('div', { class: 'row srow' }, h('div', { class: 'lt' }, h('b', {}, 'Controle pelo celular'), h('small', {}, 'Envia as conversas ao seu servidor, onde ficam salvas, e recebe comandos.')), sw)),
        h('div', { class: 'gtitle' }, 'Servidor'),
        h('div', { class: 'group' }, field('url', 'Endereço (URL)', 'https://seu-projeto.vercel.app'), keyField),
        h('div', { class: 'group', style: 'margin-top:12px' },
          h('button', { class: 'row srow tap', onclick: () => { const a = new Uint8Array(18); crypto.getRandomValues(a); cfg.key = [...a].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); save(); keyField.querySelector('input').value = cfg.key; navigator.clipboard.writeText(cfg.key).catch(() => {}); toast('Chave gerada e copiada. Cole-a na Vercel (ZF_KEY).'); } }, 'Gerar chave (e copiar)'),
          h('button', { class: 'row srow tap', onclick: () => { if (!cfg.url || !cfg.key) return toast('Preencha o endereço e a chave', 'err'); navigator.clipboard.writeText(cfg.url.replace(/\/+$/, '') + '/#k=' + encodeURIComponent(cfg.key)).then(() => toast('Link copiado: abra-o no celular'), () => toast('Não consegui copiar', 'err')); } }, 'Copiar link do celular')),
        stat,
        h('div', { class: 'hint' }, 'O link contém a chave: envie-o só para você mesmo.')
      )
    );
  };
})();
