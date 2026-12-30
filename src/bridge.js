/* ZapFunil — ponte no contexto da página (world: MAIN, document_idle).
 * Fala com o WA-JS (window.WPP) e responde às requisições do content script. */
(() => {
  'use strict';
  if (window.__zfBridge) return;
  window.__zfBridge = true;

  const reply = (m) => window.postMessage(Object.assign({ __zf: 'res' }, m), '*');
  const errMsg = (e) => String((e && (e.message || e.name)) || e || 'Erro desconhecido');
  const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
  const safe = (fn, dflt) => {
    try {
      const v = fn();
      return v === undefined ? dflt : v;
    } catch (_) {
      return dflt;
    }
  };

  /** Estado detalhado do WA-JS (usado no diagnóstico). */
  function wppState() {
    const W = window.WPP;
    return {
      injected: !!W,
      isReady: !!(W && (W.isReady || (W.loader && W.loader.isReady))),
      isFullReady: !!(W && (W.isFullReady || (W.loader && W.loader.isFullReady))),
      mainReady: !!safe(() => W.conn.isMainReady(), false),
      online: safe(() => W.conn.isOnline(), true) !== false,
      authenticated: !!safe(() => W.conn.isAuthenticated(), false),
      loader: safe(() => W.loader.loaderType || W.webpack.loaderType, ''),
      hasSend: !!(W && W.chat && typeof W.chat.sendFileMessage === 'function'),
    };
  }
  // "Pronto" = módulos carregados e funções presentes. NÃO exigimos isMainReady: ele pode falhar
  // por detalhes de versão mesmo com tudo funcionando, e qualquer falha real é tratada no envio.
  const usable = (s) => s.injected && (s.isReady || s.isFullReady) && s.hasSend;
  const need = () => {
    const s = wppState();
    if (!s.injected) throw new Error('WA-JS não foi carregado nesta página');
    if (!(s.isReady || s.isFullReady)) throw new Error('WA-JS ainda não ficou pronto (isReady=false)');
    if (!s.hasSend) throw new Error('WA-JS carregou sem as funções de envio');
  };

  const chatInfo = (c) => {
    if (!c) return null;
    const ct = c.contact || {};
    const id = (c.id && (c.id._serialized || String(c.id))) || '';
    const given = ct.name || ct.pushname || ct.shortName || '';
    const title = c.formattedTitle || c.name || ct.formattedName || given || (c.id && c.id.user) || '';
    let phone = '';
    try {
      const idw = c.id || {};
      if (idw.server === 'c.us') phone = String(idw.user || '');
      else {
        const w = ct.phoneNumber || c.phoneNumber;
        phone = String((w && (w.user || String(w._serialized || '').split('@')[0])) || '');
      }
    } catch (_) {}
    return { id, title: String(title), given: String(given), isGroup: !!c.isGroup, user: (c.id && c.id.user) || '', phone };
  };

  const sendFile = (chatId, fileOrData, opts, label, ms = 90000) =>
    withTimeout(WPP.chat.sendFileMessage(chatId, fileOrData, Object.assign({ createChat: true, waitForAck: true }, opts)), ms, 'Tempo esgotado ao enviar ' + label);

  const KINDS = ['chat', 'image', 'video', 'ptt', 'audio', 'document', 'sticker', 'location', 'vcard', 'multi_vcard']; // mensagens de verdade, sem avisos do sistema
  /** Mensagens de verdade da conversa, da mais antiga para a mais nova. */
  async function history(chatId, count) {
    // Junta as que estão na tela: valem mesmo se a busca no histórico falhar
    const shown = safe(() => WPP.chat.get(chatId).msgs.getModelsArray(), []) || [];
    const found = await WPP.chat.getMessages(chatId, { count }).catch(() => WPP.chat.getMessages(chatId, { count: 60 })).catch((e) => { if (!shown.length) throw e; return []; });
    const ms = [...new Map([...(found || []), ...shown].filter((x) => x && x.id).map((x) => [String(x.id._serialized || x.id), x])).values()];
    return ms.filter((x) => KINDS.includes(x.type)).sort((a, b) => a.t - b.t);
  }
  const handlers = {
    // Estado geral + conversa ativa (chamado a cada ~700 ms pela UI)
    async poll() {
      const s = wppState();
      let chat = null;
      let chatError = '';
      let build = '';
      if (s.injected && (s.isReady || s.isFullReady)) {
        try {
          chat = chatInfo(WPP.chat.getActiveChat());
        } catch (e) {
          chatError = errMsg(e);
        }
        build = safe(() => {
          const b = WPP.conn.getBuildConstants();
          return (b && (b.VERSION_STR || b.version)) || '';
        }, '');
      }
      return { ready: usable(s), state: s, chat, chatError, build };
    },

    // a última mensagem da conversa é minha? (lead que chegou com o PC desligado e já foi atendido pelo celular)
    async lastIsMine({ chatId }) {
      need();
      const ms = await WPP.chat.getMessages(chatId, { count: 1 });
      return !!(ms && ms[0] && ms[0].id && ms[0].id.fromMe);
    },

    /** Última mensagem de verdade da conversa (ignora avisos do sistema): { mine, t, body } ou null. */
    async lastMsg({ chatId }) {
      need();
      const ms = (await WPP.chat.getMessages(chatId, { count: 10 })) || [];
      const m = ms.filter((x) => KINDS.includes(x.type)).sort((a, b) => b.t - a.t)[0];
      return m ? { mine: !!(m.id && m.id.fromMe), t: Number(m.t) || 0, body: m.type === 'chat' ? String(m.body || '') : '' } : null;
    },

    /** Mensagens do lead nesta conversa, da mais antiga para a mais nova: [{ t, body }] (body vazio em mídia sem legenda). */
    async leadMsgs({ chatId, all }) {
      need();
      const ms = await history(chatId, all ? -1 : 60); // all: tudo o que o WhatsApp Web já baixou neste PC
      return ms.filter((x) => !x.id.fromMe).map((x) => ({ t: Number(x.t) || 0, body: String((x.type === 'chat' ? x.body : x.caption) || '') }));
    },

    /** Minhas mensagens nesta conversa, da mais antiga para a mais nova (as que falharam não contam). */
    async myMsgs({ chatId }) {
      need();
      const ms = await history(chatId, 300);
      if (!ms.length) throw new Error('A conversa ainda não carregou'); // vazio não quer dizer “nada foi enviado”
      return ms.filter((x) => x.id.fromMe && !(x.ack < 0)).map((x) => ({ id: String(x.id._serialized || x.id), t: Number(x.t) || 0, type: x.type, body: String((x.type === 'chat' ? x.body : x.caption) || ''), dur: Number(x.duration) || 0 }));
    },

    async chat({ chatId }) {
      need();
      return chatInfo(WPP.chat.get(chatId));
    },

    async phone({ chatId }) {
      need();
      return window.__zfPhoneOf(chatId);
    },

    async open({ chatId }) {
      need();
      await WPP.chat.openChatBottom(chatId);
      return true;
    },

    async me() {
      need();
      const w = WPP.conn.getMyUserId();
      return { id: w && (w._serialized || String(w)) };
    },

    async presence({ chatId, mode, ms }) {
      need();
      if (mode === 'composing') await WPP.chat.markIsComposing(chatId, ms);
      else if (mode === 'recording') await WPP.chat.markIsRecording(chatId, ms);
      else await WPP.chat.markIsPaused(chatId);
      return true;
    },

    async send(a) {
      need();
      const { chatId, kind } = a;
      if (kind === 'text') {
        const r = await withTimeout(WPP.chat.sendTextMessage(chatId, a.text, { createChat: true, waitForAck: true }), 45000, 'Tempo esgotado ao enviar (confira a conexão do celular)');
        return { id: r && r.id };
      }
      const file = new File([a.buffer], a.filename || 'arquivo', { type: a.mime || '' });
      if (kind === 'image' || kind === 'video') {
        const r = await sendFile(chatId, file, { type: kind, caption: a.caption || undefined, filename: a.filename, mimetype: a.mime }, kind === 'video' ? 'o vídeo' : 'a imagem', kind === 'video' ? 240000 : 90000);
        return { id: r && r.id };
      }
      if (kind === 'audio') {
        const base = { type: 'audio', isPtt: true, filename: a.filename || 'audio.ogg', mimetype: a.mime || 'audio/ogg; codecs=opus' };
        const tried = [];
        // 1) arquivo + onda sonora; 2) arquivo sem onda; 3) data URL (algumas versões só aceitam esse formato)
        const variants = [
          () => sendFile(chatId, file, Object.assign({ waveform: true }, base), 'o áudio'),
          () => sendFile(chatId, file, Object.assign({ waveform: false }, base), 'o áudio'),
          async () => {
            const bytes = new Uint8Array(a.buffer);
            let bin = '';
            for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            const url = 'data:' + (a.mime || 'audio/ogg; codecs=opus') + ';base64,' + btoa(bin);
            return sendFile(chatId, url, Object.assign({ waveform: false }, base), 'o áudio');
          },
        ];
        for (let i = 0; i < variants.length; i++) {
          try {
            const r = await variants[i]();
            return { id: r && r.id, variant: i + 1 };
          } catch (e) {
            const m = errMsg(e);
            if (/Tempo esgotado/.test(m)) throw e; // pode ter saído: não tentar outras variantes
            tried.push(`v${i + 1}: ${m}`);
          }
        }
        const msgs = tried.map((t) => t.replace(/^v\d+: /, ''));
        throw new Error(msgs.every((m) => m === msgs[0]) ? msgs[0] : tried.join(' | '));
      }
      throw new Error('Tipo de etapa desconhecido: ' + kind);
    },
  };

  window.addEventListener('message', async (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'req' || !handlers[d.cmd]) return; // armMic/clearMic: mic-hook.js
    try {
      reply({ id: d.id, ok: true, result: await handlers[d.cmd](d.args || {}) });
    } catch (err) {
      reply({ id: d.id, ok: false, error: errMsg(err) });
    }
  });
})();
