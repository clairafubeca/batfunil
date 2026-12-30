/* ZapFunil — executor de funis: variáveis, presença, tentativas, fallback e tarefas em paralelo. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const stopErr = () => Object.assign(new Error('Interrompido'), { stopped: true });

  // Contexto compartilhado, atualizado pela UI (poll da conversa ativa)
  ZF.ctx = { ready: false, chat: null, build: '', injected: false };
  ZF.diag = { lastError: '', lastEngine: '' };

  const jobs = [];
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f());

  /* ---------- Variáveis ---------- */
  const lisbon = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hourCycle: 'h23' });
  /** Hora do lead: números +351 usam Lisboa; os outros, a hora deste PC. */
  const hourFor = (t, now = Date.now()) => (/^\+?351\d{9}$/.test((t && t.phone) || String((t && t.id) || '').replace(/@c\.us$/, '')) ? Number(lisbon.format(now)) : new Date(now).getHours());
  function greeting(target) {
    const h = hourFor(target);
    return h >= 5 && h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  }
  function firstNameOf(target) {
    if (!target || target.isGroup) return '';
    const raw = (target.given || '').trim();
    if (!raw || /^[+\d\s()\-.]+$/.test(raw)) return ''; // contato sem nome (só número)
    const first = raw.split(/\s+/)[0];
    return first === first.toLowerCase() || first === first.toUpperCase()
      ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
      : first;
  }
  const KEYS = /\{\s*(nome|sauda[cç][aã]o|c[oô]njuge)\s*(?:\|([^{}]*))?\}/gi;
  function fill(text, target) {
    const val = { n: firstNameOf, s: greeting, c: (x) => (ZF.vars && x ? ZF.vars.conjuge(x) : '') };
    let t = (text || '').replace(KEYS, (_, key, alt = '') => val[key[0].toLowerCase()](target) || alt.trim()); // {chave|texto se não houver}
    t = t
      .replace(/[ \t]+([,.!?;:])/g, '$1') // "Oi , tudo" -> "Oi, tudo" quando {nome} fica vazio
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+|[ \t]+$/gm, '');
    return t.trim();
  }

  const UNIT = { m: 60000, h: 3600000, d: 86400000 };
  /** Follow-ups enviados enquanto o lead não responde. Funis antigos só têm o "?" com o tempo em minutos. */
  const nudgesOf = (s) => s.nudges || [{ n: s.nudge || 5, u: 'm', type: 'text', text: '?' }];
  const NOFILE = { image: 'imagem', video: 'vídeo', audio: 'áudio' };
  const lacks = (s) => (s.type === 'text' ? !(s.text || '').trim() && 'está sem texto' : !s.media && `(${NOFILE[s.type]}) está sem arquivo`);

  function validate(f) {
    if (!f.steps.length) return 'Este funil não tem etapas.';
    for (let i = 0; i < f.steps.length; i++) {
      const s = f.steps[i];
      if (s.wait === 'word' && i < f.steps.length - 1 && !ZF.triggers.kws(s).length) return `Depois da etapa ${i + 1}, escreva a resposta que o cliente precisa dar.`;
      if (s.type === 'text' && !(s.text || '').trim()) return `A etapa ${i + 1} (mensagem) está vazia.`;
      if (s.type !== 'text' && !s.media) return `A etapa ${i + 1} (${NOFILE[s.type]}) está sem arquivo.`;
      const k = s.wait && i < f.steps.length - 1 ? nudgesOf(s).findIndex(lacks) : -1;
      if (k >= 0) return `Depois da etapa ${i + 1}, o follow-up ${k + 1} ${lacks(nudgesOf(s)[k])}.`;
    }
    return null;
  }

  /* ---------- Utilidades de espera ---------- */
  async function waitMs(job, ms, onTick) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (job.stop) return false;
      if (onTick) onTick(Math.ceil((ms - (Date.now() - t0)) / 1000));
      await sleep(Math.min(250, Math.max(1, ms - (Date.now() - t0))));
    }
    return !job.stop;
  }

  const presence = (chatId, mode, ms) => ZF.bridge.call('presence', { chatId, mode, ms }, { timeout: 6000 }).catch(() => {});

  /* ---------- Envio de uma etapa ---------- */
  function domTargetIsActive(t) {
    const c = ZF.ctx.chat;
    if (c && t.id && c.id) return c.id === t.id;
    return !!t.title && ZF.dom.chatTitle() === t.title;
  }
  const isTimeout = (e) => /Tempo esgotado/i.test((e && e.message) || '');
  const short = (m, n = 120) => (m.length > n ? m.slice(0, n - 1) + '…' : m);

  async function runStep(job, step) {
    const t = job.target;
    if (ZF.vars && /\{\s*c[oô]njuge/i.test(step.text || '') && !t.test) await ZF.vars.scan(t.id, t.phone, { given: t.given }).catch(() => {}); // última chance de achar o nome na conversa
    const text = step.type === 'text' || step.type === 'image' || step.type === 'video' ? fill(step.text, t) : '';
    if (step.type === 'text' && !text) throw new Error('A mensagem ficou vazia para este contato');
    const media = step.type !== 'text' ? await ZF.store.getMedia(step.media.id) : null;
    const wppReady = ZF.ctx.ready && !!t.id;

    // presença ("digitando…" / "gravando áudio…")
    if (job.settings.presence && wppReady) {
      let mode = null;
      let ms = 0;
      if (step.type === 'text') {
        mode = 'composing';
        ms = clamp(500 + text.length * 38, 900, 7000) * rnd(0.9, 1.15);
        job.status = 'Digitando…';
      } else if (step.type === 'audio') {
        mode = 'recording';
        ms = clamp((step.media.duration || 3) * 1000, 1200, 60000);
        job.status = 'Gravando áudio…';
      }
      if (mode) {
        emit();
        presence(t.id, mode, ms + 500);
        if (!(await waitMs(job, ms))) {
          presence(t.id, 'paused');
          throw stopErr();
        }
      }
    }
    if (job.stop) throw stopErr();
    job.status = step.type === 'text' ? 'Enviando mensagem…' : step.type === 'image' ? 'Enviando imagem…' : step.type === 'video' ? 'Enviando vídeo…' : 'Enviando áudio…';
    emit();

    const name = step.media && step.media.name;
    const bufferOf = () => media.bytes.buffer.slice(media.bytes.byteOffset, media.bytes.byteOffset + media.bytes.byteLength);

    // Cadeia de tentativas: do método mais confiável ao último recurso.
    const attempts = [];
    if (t.id && ZF.ctx.injected) {
      attempts.push({
        name: 'WA-JS',
        engine: 'WA-JS',
        retries: step.type === 'audio' ? 1 : 2, // o áudio já tem 3 variantes internas
        run: () =>
          step.type === 'text'
            ? ZF.bridge.call('send', { chatId: t.id, kind: 'text', text }, { timeout: 60000 })
            : (() => {
                const buffer = bufferOf();
                return ZF.bridge.call('send', { chatId: t.id, kind: step.type, buffer, mime: media.mime, filename: name || (step.type === 'audio' ? 'audio.ogg' : step.type === 'video' ? 'video.mp4' : 'imagem.jpg'), caption: text || undefined }, { timeout: 300000, transfer: [buffer] });
              })(),
      });
    }
    if (ZF.dom.available() && domTargetIsActive(t)) {
      if (step.type === 'text') attempts.push({ name: 'Compatibilidade', engine: 'Compatibilidade (DOM)', run: () => ZF.dom.sendText(text, job) });
      else if (step.type === 'image' || step.type === 'video') attempts.push({ name: 'Compatibilidade', engine: 'Compatibilidade (DOM)', run: () => ZF.dom.sendImage({ bytes: media.bytes, mime: media.mime, name, caption: text }, job) });
      else {
        attempts.push({ name: 'Gravação simulada', engine: 'Voz pelo microfone simulado', run: () => ZF.dom.sendAudio({ bytes: media.bytes }, job) });
        if (job.settings.audioFile !== false)
          attempts.push({ name: 'Arquivo de áudio', engine: 'Arquivo de áudio', note: 'O áudio foi enviado como arquivo (não como mensagem de voz).', run: () => ZF.dom.sendAudioFile({ bytes: media.bytes, mime: media.mime, name }, job) });
      }
    }
    if (!attempts.length) {
      throw new Error(t.id ? 'O WhatsApp ainda não está pronto. Aguarde carregar e tente de novo.' : `Abra a conversa de ${t.title || 'o contato'} e tente de novo.`);
    }

    const errors = [];
    for (const a of attempts) {
      for (let n = 0; n < (a.retries || 1); n++) {
        try {
          const r = await a.run();
          job.mid = (r && r.id) || ''; // marca na conversa até onde o funil chegou
          ZF.diag.lastEngine = a.engine;
          if (a.note) (job.notes = job.notes || []).push(`Etapa ${job.index + 1}: ${a.note}`);
          if (errors.length) console.warn('[ZapFunil] enviado por "' + a.name + '" depois de falhas:', errors);
          return;
        } catch (e) {
          if (e.stopped || job.stop) throw stopErr();
          const msg = e.message || String(e);
          if (isTimeout(e)) {
            // Pode ter sido enviado sem confirmação: NÃO repetir nem trocar de método (evitaria duplicar)
            throw new Error(msg + '. Confira na conversa se chegou antes de tentar de novo.');
          }
          const permanent = /não ficou pronto|não foi carregado|sem as funções/i.test(msg);
          if (n === (a.retries || 1) - 1 || permanent) {
            errors.push({ name: a.name, message: msg });
            break;
          }
          await sleep(1500);
        }
      }
    }
    ZF.diag.attempts = errors.map((e) => `${e.name}: ${e.message}`).join('\n');
    throw new Error(errors.length === 1 ? short(errors[0].message, 260) : errors.map((e) => `${e.name}: ${short(e.message)}`).join(' · '));
  }

  /* ---------- Gravação: um F5 ou uma queda de luz não perde o funil ---------- */
  const KWAIT = 'zf_waiting';
  let loaded = false; // antes de ler o que estava gravado, gravar apagaria tudo
  const saveJobs = () => { if (loaded) chrome.storage.local.set({ [KWAIT]: jobs.filter((j) => !j.target.test && !j.stop && ['running', 'error'].includes(j.state)) }).catch(() => {}); };
  const mark = (job) => { job.saved = Date.now(); saveJobs(); };
  /** Só o que o envio usa: a miniatura das imagens deixava cada envio gravado com mais de 100 KB. */
  const slim = (steps) => JSON.parse(JSON.stringify(steps, (k, v) => (k === 'media' && v ? { id: v.id, name: v.name, duration: v.duration } : v)));

  /* ---------- Descobrir, pela conversa, até onde o funil chegou ---------- */
  const bare = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  /** A mensagem enviada (m) é esta etapa? 2 = certeza, 1 = só o tipo bate, 0 = não. */
  function same(s, m) {
    if (s.type === 'text') {
      if (m.type !== 'chat' && m.type !== '') return 0;
      const parts = (s.text || '').replace(KEYS, '\0').split('\0').map(bare); // as chaves ({nome}, {saudação}) valem qualquer texto
      return new RegExp('^' + parts.join('.*') + '$').test(bare(m.body)) ? (parts.join('').length >= 8 ? 2 : 1) : 0;
    }
    if (!(s.type === 'audio' ? ['ptt', 'audio'] : [s.type]).includes(m.type)) return 0;
    const d = s.media && s.media.duration;
    return s.type === 'image' || !d || !m.dur ? 1 : Math.abs(d - m.dur) <= 1 ? 2 : 0;
  }
  const keyOf = (id) => String(id || '').split('_')[2] || '';
  /** Percorre as minhas mensagens em ordem. Só avança. rest: o que enviei depois da última etapa e não é do funil. */
  function locate(job, msgs) {
    const k = keyOf(job.mid) ? msgs.findIndex((m) => keyOf(m.id) === keyOf(job.mid)) : -1;
    const list = k >= 0 ? msgs.slice(k + 1) : msgs.filter((m) => m.t * 1000 >= (job.from || 0) - 60000);
    let p = k >= 0 ? job.done : 0, mid = job.mid, t = k >= 0 ? msgs[k].t : 0, rest = [];
    for (const m of list) {
      // a etapa esperada tem prioridade; pular até 3 à frente só com certeza (mensagem que o WhatsApp não carregou)
      const i = job.steps.findIndex((s, n) => n >= p && n <= p + 3 && same(s, m) > (n === p ? 0 : 1));
      if (i >= 0) { p = i + 1; mid = m.id; t = m.t; rest = []; } else rest.push(m);
    }
    rest = rest.filter((m) => !job.steps.some((s) => s.wait && nudgesOf(s).some((n) => same(n, m))));
    return p > job.done ? { done: p, mid, t, rest } : { done: job.done, mid: job.mid, t: p === job.done ? t : 0, rest };
  }
  /** Antes de continuar um envio cortado: confere na conversa o que já saiu. auto: a página recarregou, ninguém clicou. */
  async function recheck(job, auto) {
    const t = job.target;
    if (auto) {
      job.status = 'Retomando de onde parou…';
      emit();
      while (!(ZF.ctx.ready && ZF.ctx.injected)) { if (job.stop) throw stopErr(); await sleep(1000); }
      if (job.wait && !job.mid) return; // espera gravada por uma versão anterior: segue esperando
      // dá tempo de a conversa sincronizar e não manda para todos de uma vez
      if (!job.wait && !(await waitMs(job, rnd(20, 90) * 1000))) throw stopErr();
    } else if (!t.id || !ZF.ctx.ready) return;
    let msgs = null;
    while (!msgs) {
      try { msgs = (await ZF.bridge.call('myMsgs', { chatId: t.id }, { timeout: 30000 })) || []; } catch (e) {
        if (!auto) throw new Error('Não consegui ler a conversa para saber onde o funil parou. Tente de novo em instantes.');
        if (!(await waitMs(job, 10000))) throw stopErr();
      }
    }
    const r = locate(job, msgs);
    if (r.done > job.done) { Object.assign(job, { done: r.done, index: r.done - 1, mid: r.mid, nextAt: 0 }); job.wait = null; }
    const last = job.steps[job.done - 1];
    if (last && r.t && !last.wait && !job.nextAt) job.nextAt = (r.t + (Number(last.delay) || 0)) * 1000; // o tempo parado conta como espera
    if (!auto || job.wait || job.done >= job.total) return;
    const why = r.rest.length ? 'Há mensagens suas depois da última etapa' : Date.now() - job.saved > RESUME_MAX ? 'Ficou parado mais de 12 h' : '';
    if (why) throw new Error(`${why}. Parou na etapa ${job.done} de ${job.total}: confira a conversa e toque em “Tentar de novo” para continuar.`);
  }
  const offline = () => !!ZF.ctx.state && ZF.ctx.state.online === false; // a luz voltou antes da internet
  const RESUME_MAX = 12 * 3600000; // depois disso, continuar sozinho sairia fora de contexto

  /* ---------- Esperar a resposta do lead antes da próxima etapa ---------- */
  const WAIT_MAX = 48 * 3600000; // tanto tempo depois do último follow-up, encerra: um envio em espera bloqueia outros funis para o mesmo lead

  /* wait: { since, from: último follow-up (ou o início), n: próximo follow-up, nudgeAt: quando ele vence, replied, ok } */
  const gapOf = (x) => x.n * UNIT[x.u];
  async function waitReply(job, step) {
    const t = job.target, list = nudgesOf(step);
    const w = (job.wait = job.wait || { since: Date.now(), n: 0, nudgeAt: list.length ? Date.now() + gapOf(list[0]) : 0, checkAt: job.back ? Date.now() : undefined }); // retomado: a resposta pode já estar na conversa
    if (w.n == null) w.n = w.nudged ? 1 : 0; // espera gravada por uma versão anterior
    w.from = w.from || w.since;
    const pending = () => w.n < list.length && !w.replied;
    const show = () => {
      job.status = (step.wait === 'word' ? 'Esperando a resposta certa do cliente' : 'Esperando o cliente responder') + (pending() ? ` · follow-up ${w.n + 1} de ${list.length} às ${new Date(w.nudgeAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '');
      emit();
    };
    job.showWait = show;
    show();
    mark(job);
    try {
      while (!w.ok) {
        const now = Date.now();
        if (job.stop || now - (pending() ? w.nudgeAt : w.from) > WAIT_MAX) throw stopErr();
        // de 1 hora em diante o lead já largou a conversa: respeita o horário dos follow-ups
        const nudge = pending() && now >= w.nudgeAt && !(gapOf(list[w.n]) >= UNIT.h && ZF.followup && !ZF.followup.inHours(t)) && list[w.n];
        if ((nudge || now >= w.checkAt) && ZF.ctx.ready && !offline()) {
          delete w.checkAt;
          if (nudge) { // marca antes de enviar: nunca manda o mesmo duas vezes
            w.n++;
            w.from = now;
            if (list[w.n]) w.nudgeAt = now + gapOf(list[w.n]);
          }
          saveJobs();
          try {
            const silent = await ZF.bridge.call('lastIsMine', { chatId: t.id });
            // shortcut: resposta perdida com o PC desligado só destrava "qualquer coisa"; para a específica, a ponte teria de devolver o texto
            if (!silent && step.wait === 'any') w.ok = true;
            // runStep numa "sombra" do envio: se o lead responder enquanto digita, o follow-up não sai e o funil continua
            if (nudge && silent) await runStep(Object.create(job, { stop: { get: () => job.stop || !!w.replied || !!w.ok } }), nudge);
          } catch (e) {
            if (!e.stopped) {
              console.warn('[ZapFunil] follow-up não enviado', e); // não derruba o funil: continua esperando a resposta
              if (nudge) (job.notes = job.notes || []).push(`Etapa ${job.index + 1}: o follow-up ${w.n} não saiu (${short(e.message || String(e))}).`);
            }
          }
          show();
        }
        await sleep(500);
      }
    } finally {
      job.wait = null; // quem chamou grava, já com a hora da próxima etapa
    }
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg') return;
    for (const j of jobs) {
      if (!j.wait || (d.t && d.t * 1000 < j.wait.since - 60000)) continue; // 60 s: folga entre os relógios
      const s = j.steps[j.index];
      if (d.fromMe) { // alguém falou com o lead: o próximo follow-up conta a partir daqui
        const x = nudgesOf(s)[j.wait.n];
        if (x && ZF.triggers.sameLead(d, j.target)) { j.wait.nudgeAt = Math.max(j.wait.nudgeAt, (d.t ? d.t * 1000 : Date.now()) + gapOf(x)); saveJobs(); if (j.showWait) j.showWait(); }
        continue;
      }
      if (!ZF.triggers.isFrom(d, j.target)) continue;
      j.wait.replied = true;
      if (s.wait === 'any' || ZF.triggers.matches(s, d.body)) j.wait.ok = true;
      saveJobs();
    }
  });
  chrome.storage.local.get(KWAIT).then((r) => {
    for (const job of r[KWAIT] || []) {
      if (job.state === 'error' && Date.now() - job.saved > 3 * 86400000) continue; // falha antiga que ninguém retomou
      job.steps = slim(job.steps);
      delete job.showWait;
      jobs.push(job);
      if (job.state === 'error') continue; // continua no painel, com “Tentar de novo”
      if (job.wait) {
        if (Date.now() - job.wait.nudgeAt < WAIT_MAX) job.wait.nudgeAt = Math.max(job.wait.nudgeAt, Date.now() + rnd(20, 180) * 1000); // PC religado: não manda todos de uma vez
        job.wait.checkAt = Date.now() + 20000; // a resposta pode ter chegado com a página fechada
      }
      job.back = true;
      execute(job, 'auto');
    }
    loaded = true;
    saveJobs();
    emit();
    rescue().catch((e) => console.warn('[BatZap] busca de funis interrompidos', e));
  });

  /** Uma vez só: até a 2.15.2, uma queda de luz entre duas etapas apagava o envio. Acha esses leads pela conversa e os põe
   *  no painel com “Tentar de novo”. Não continua sozinho: daqui não dá para saber se foi a queda ou você que parou. */
  async function rescue() {
    const st = await chrome.storage.local.get(['zf_rescued', 'zf_entered', 'zf_funnels', 'zf_settings']);
    if (st.zf_rescued) return;
    while (!(ZF.ctx.ready && ZF.ctx.injected)) await sleep(1000);
    await sleep(30000); // as conversas ainda estão carregando
    const list = Object.entries(st.zf_entered || {});
    const first = list.length;
    for (let i = 0; i < list.length; i++) {
      const [id, e] = list[i];
      if (!/@(lid|c\.us)$/.test(id)) continue;
      const [f, from] = Object.entries(e.f).map(([k, t]) => [(st.zf_funnels || []).find((x) => x.id === k), t]).filter((x) => x[0]).sort((a, b) => b[1] - a[1])[0] || [];
      if (!f || validate(f) || Date.now() - from > 2 * 86400000) continue;
      try {
        const msgs = await ZF.bridge.call('myMsgs', { chatId: id }, { timeout: 30000 });
        const c = (await ZF.bridge.call('chat', { chatId: id })) || {}, phone = await ZF.bridge.call('phone', { chatId: id }).catch(() => '');
        const target = { id, phone: phone || c.phone || '', title: c.title || (phone ? '+' + phone : 'Conversa'), given: c.given || '', isGroup: false };
        if (jobs.some((j) => ZF.triggers.sameLead({ chatId: id, phone: target.phone }, j.target)) || (ZF.followup && ZF.followup.optout(id, target.phone))) continue;
        const job = newJob(f, target, Object.assign({ presence: true, jitter: true, audioFile: true }, st.zf_settings || {}));
        job.from = from;
        const r = locate(job, msgs);
        if (r.done >= job.total) continue; // chegou ao fim
        Object.assign(job, { state: 'error', back: true, saved: Date.now(), done: r.done, index: Math.max(0, r.done - 1), mid: r.mid, status: 'Funil interrompido',
          error: `${target.phone ? '+' + target.phone + ' · ' : ''}${r.done ? `Parou na etapa ${r.done} de ${job.total}` : 'Não encontrei nenhuma etapa enviada'}.${r.rest.length ? ' Há mensagens suas depois disso.' : ''} Confira a conversa: “Tentar de novo” continua da etapa ${r.done + 1}.` });
        jobs.push(job);
      } catch (err) { if (i < first) list.push(list[i]); console.warn('[BatZap] conversa não conferida', err); } // tenta mais uma vez, no fim da lista
    }
    emit();
    saveJobs();
    await chrome.storage.local.set({ zf_rescued: Date.now() });
  }

  async function execute(job, check) {
    try {
      if (check) await recheck(job, check === 'auto');
      if (!job.wait && !(job.target.id && ZF.ctx.injected) && job.steps.slice(job.index, -1).some((s) => s.wait)) {
        throw new Error('Este funil espera a resposta do cliente e precisa do WhatsApp conectado. Aguarde carregar e tente de novo.');
      }
      for (let i = job.index; i < job.total; i++) {
        if (job.stop) throw stopErr();
        job.index = i;
        job.state = 'running';
        emit();
        if (job.done <= i) { // retomado após F5: a etapa já foi enviada
          // nextAt: hora da etapa, gravada para continuar valendo depois de um F5 ou de uma queda de luz
          if (job.nextAt && !(await waitMs(job, job.nextAt - Date.now(), (left) => { job.status = `Próxima etapa em ${left}s`; emit(); }))) throw stopErr();
          while (offline()) {
            job.status = 'Sem internet: esperando voltar…';
            emit();
            if (!(await waitMs(job, 2000))) throw stopErr();
          }
          job.nextAt = 0;
          await runStep(job, job.steps[i]);
          job.done = i + 1;
          mark(job);
          emit();
        }
        if (i < job.total - 1 && !job.nextAt) {
          if (job.steps[i].wait) {
            if (job.target.test) (job.notes = job.notes || []).push(`Etapa ${i + 1}: o teste não espera a resposta.`);
            else await waitReply(job, job.steps[i]);
          }
          let sec = Math.max(0, Number(job.steps[i].delay) || 0);
          if (job.settings.jitter && sec > 0) sec = clamp(sec * rnd(0.85, 1.25), 0, 900);
          job.nextAt = Date.now() + sec * 1000;
          mark(job);
        }
      }
      job.state = 'done';
      job.status = 'Concluído';
      setTimeout(() => runner.dismiss(job), 8000);
    } catch (e) {
      if (e.stopped || job.stop) {
        job.state = 'stopped';
        job.status = 'Interrompido';
        setTimeout(() => runner.dismiss(job), 5000);
      } else {
        job.state = 'error';
        job.error = e.message || String(e);
        job.status = `Falhou na etapa ${job.index + 1}`;
        ZF.diag.lastError = `${new Date().toLocaleTimeString()} — ${job.error}`;
        console.warn('[ZapFunil]', e);
      }
    }
    emit();
    mark(job); // depois do emit: grava também o que os outros módulos anotaram no envio
  }

  const newJob = (funnel, target, settings) => ({
    id: ZF.store.uid(),
    funnelName: funnel.name,
    color: funnel.color,
    target,
    steps: slim(funnel.steps), // cópia: edições durante o envio não afetam o disparo
    total: funnel.steps.length,
    index: 0,
    done: 0,
    state: 'running',
    status: 'Preparando…',
    error: null,
    stop: false,
    settings: Object.assign({}, settings),
  });

  const runner = {
    jobs,
    validate,
    nudgesOf,
    UNIT,
    fill,
    firstNameOf,
    hourFor,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    isBusy: (chatId) => jobs.some((j) => j.target.id === chatId && (j.state === 'running')),

    /** wait: segundos até a primeira etapa. */
    start(funnel, target, settings, wait = 0) {
      // follow-up programado pode sair enquanto outro funil só espera a resposta do lead
      if (target.id && jobs.some((j) => j.target.id === target.id && j.state === 'running' && !(target.plan && j.wait))) return null;
      try { ZF.triggers && ZF.triggers.markEntered(target, funnel.id); } catch (_) {} // envio manual, do celular ou por gatilho: o lead já entrou
      const job = newJob(funnel, target, settings);
      job.from = Date.now();
      if (wait) job.nextAt = job.from + wait * 1000;
      jobs.push(job);
      mark(job);
      emit();
      execute(job);
      return job;
    },
    stop(job) {
      job.stop = true;
      job.status = 'Interrompendo…';
      saveJobs(); // já: uma queda agora não pode ressuscitar o que você parou
      emit();
    },
    retry(job) {
      if (job.state !== 'error') return;
      job.stop = false;
      job.error = null;
      job.state = 'running';
      job.status = 'Tentando de novo…';
      mark(job);
      emit();
      execute(job, 'click');
    },
    dismiss(job) {
      const i = jobs.indexOf(job);
      if (i >= 0 && job.state !== 'running') {
        jobs.splice(i, 1);
        saveJobs();
        emit();
      }
    },
    async testTarget() {
      const me = await ZF.bridge.call('me');
      return { id: me.id, title: 'Você (teste)', given: 'Maria', conjuge: 'João', isGroup: false, test: true };
    },
  };

  ZF.runner = runner;
})();
