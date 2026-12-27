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
  function fill(text, target) {
    let t = (text || '').replace(/\{nome\}/gi, firstNameOf(target)).replace(/\{sauda[cç][aã]o\}/gi, greeting(target));
    t = t
      .replace(/[ \t]+([,.!?;:])/g, '$1') // "Oi , tudo" -> "Oi, tudo" quando {nome} fica vazio
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+|[ \t]+$/gm, '');
    return t.trim();
  }

  function validate(f) {
    if (!f.steps.length) return 'Este funil não tem etapas.';
    for (let i = 0; i < f.steps.length; i++) {
      const s = f.steps[i];
      if (s.wait === 'word' && i < f.steps.length - 1 && !ZF.triggers.kws(s).length) return `Depois da etapa ${i + 1}, escreva a resposta que o cliente precisa dar.`;
      if (s.type === 'text' && !(s.text || '').trim()) return `A etapa ${i + 1} (mensagem) está vazia.`;
      if (s.type !== 'text' && !s.media) return `A etapa ${i + 1} (${{ image: 'imagem', video: 'vídeo', audio: 'áudio' }[s.type]}) está sem arquivo.`;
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
    const text = step.type === 'text' || step.type === 'image' || step.type === 'video' ? fill(step.text, t) : '';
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
          await a.run();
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

  /* ---------- Esperar a resposta do lead antes da próxima etapa ---------- */
  const KWAIT = 'zf_waiting';
  const WAIT_MAX = 48 * 3600000; // depois disso encerra: um envio em espera bloqueia outros funis para o mesmo lead
  // só os envios em espera são gravados: podem durar horas e precisam sobreviver a um F5
  const saveWaiting = () => chrome.storage.local.set({ [KWAIT]: jobs.filter((j) => j.wait) }).catch(() => {});

  async function waitReply(job, step) {
    const t = job.target;
    const w = (job.wait = job.wait || { since: Date.now(), nudgeAt: Date.now() + (step.nudge || 5) * 60000 });
    job.status = step.wait === 'word' ? 'Esperando a resposta certa do cliente' : 'Esperando o cliente responder';
    emit();
    saveWaiting();
    try {
      while (!w.ok) {
        if (job.stop || Date.now() - w.since > WAIT_MAX) throw stopErr();
        const nudge = !w.nudged && Date.now() >= w.nudgeAt;
        if ((nudge || Date.now() >= w.checkAt) && ZF.ctx.ready) {
          delete w.checkAt;
          if (nudge) w.nudged = true; // marca antes de enviar: nunca manda dois "?"
          saveWaiting();
          try {
            const silent = await ZF.bridge.call('lastIsMine', { chatId: t.id });
            // shortcut: resposta perdida com o PC desligado só destrava "qualquer coisa"; para a específica, a ponte teria de devolver o texto
            if (!silent && step.wait === 'any') w.ok = true;
            if (nudge && silent && !w.replied && !job.stop) await ZF.bridge.call('send', { chatId: t.id, kind: 'text', text: '?' }, { timeout: 60000 });
          } catch (e) {
            console.warn('[ZapFunil] "?" não enviado', e); // não derruba o funil: continua esperando a resposta
          }
        }
        await sleep(500);
      }
    } finally {
      job.wait = null;
      saveWaiting();
    }
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg') return;
    for (const j of jobs) {
      if (!j.wait || (d.t && d.t * 1000 < j.wait.since - 60000) || !ZF.triggers.isFrom(d, j.target)) continue; // 60 s: folga entre os relógios
      const s = j.steps[j.index];
      j.wait.replied = true;
      if (s.wait === 'any' || ZF.triggers.matches(s, d.body)) j.wait.ok = true;
    }
  });
  chrome.storage.local.get(KWAIT).then((r) => {
    for (const job of r[KWAIT] || []) {
      job.wait.nudgeAt = Math.max(job.wait.nudgeAt, Date.now() + rnd(20, 180) * 1000); // PC religado: não manda todos os "?" de uma vez
      job.wait.checkAt = Date.now() + 20000; // a resposta pode ter chegado com a página fechada
      jobs.push(job);
      execute(job);
    }
  });

  async function execute(job) {
    try {
      if (!job.wait && !(job.target.id && ZF.ctx.injected) && job.steps.slice(job.index, -1).some((s) => s.wait)) {
        throw new Error('Este funil espera a resposta do cliente e precisa do WhatsApp conectado. Aguarde carregar e tente de novo.');
      }
      for (let i = job.index; i < job.total; i++) {
        if (job.stop) throw stopErr();
        job.index = i;
        job.state = 'running';
        emit();
        if (job.done <= i) await runStep(job, job.steps[i]); // retomado após F5: a etapa já foi enviada
        job.done = i + 1;
        emit();
        if (i < job.total - 1) {
          if (job.steps[i].wait) {
            if (job.target.test) (job.notes = job.notes || []).push(`Etapa ${i + 1}: o teste não espera a resposta.`);
            else await waitReply(job, job.steps[i]);
          }
          let sec = Math.max(0, Number(job.steps[i].delay) || 0);
          if (job.settings.jitter && sec > 0) sec = clamp(sec * rnd(0.85, 1.25), 0, 900);
          if (sec > 0) {
            const ok = await waitMs(job, sec * 1000, (left) => {
              job.status = `Próxima etapa em ${left}s`;
              emit();
            });
            if (!ok) throw stopErr();
          }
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
  }

  const runner = {
    jobs,
    validate,
    fill,
    firstNameOf,
    hourFor,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    isBusy: (chatId) => jobs.some((j) => j.target.id === chatId && (j.state === 'running')),

    start(funnel, target, settings) {
      if (target.id && runner.isBusy(target.id)) return null;
      try { ZF.triggers && ZF.triggers.markEntered(target, funnel.id); } catch (_) {} // envio manual, do celular ou por gatilho: o lead já entrou
      const steps = structuredClone(funnel.steps); // cópia: edições durante o envio não afetam o disparo
      const job = {
        id: ZF.store.uid(),
        funnelName: funnel.name,
        color: funnel.color,
        target,
        steps,
        total: steps.length,
        index: 0,
        done: 0,
        state: 'running',
        status: 'Preparando…',
        error: null,
        stop: false,
        settings: Object.assign({}, settings),
      };
      jobs.push(job);
      emit();
      execute(job);
      return job;
    },
    stop(job) {
      job.stop = true;
      job.status = 'Interrompendo…';
      emit();
    },
    retry(job) {
      if (job.state !== 'error') return;
      job.stop = false;
      job.error = null;
      job.state = 'running';
      job.status = 'Tentando de novo…';
      emit();
      execute(job);
    },
    dismiss(job) {
      const i = jobs.indexOf(job);
      if (i >= 0 && job.state !== 'running') {
        jobs.splice(i, 1);
        emit();
      }
    },
    async testTarget() {
      const me = await ZF.bridge.call('me');
      return { id: me.id, title: 'Você (teste)', given: 'Maria', isGroup: false, test: true };
    },
  };

  ZF.runner = runner;
})();
