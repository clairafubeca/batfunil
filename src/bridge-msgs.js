/* ZapFunil — escuta mensagens recebidas (world: MAIN) e repassa ao painel.
 * v2.6: resolve o número real do lead (chats @lid) e baixa/converte áudios recebidos (PTT) para o celular. */
(() => {
  'use strict';
  if (window.__zfMsgs) return;
  window.__zfMsgs = true;
  const post = (m, type) => window.postMessage(Object.assign({ __zf: 'evt', type: type || 'msg' }, m), '*');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const TEXT_KINDS = ['chat', ''];
  const AUDIO_KINDS = ['ptt', 'audio'];

  /** Número de telefone real. Chats novos usam @lid (identificador interno): o número vem do mapa LID -> telefone do WhatsApp. */
  async function phoneOf(remote) {
    if (!remote) return '';
    if (/@c\.us$/.test(remote)) return remote.split('@')[0];
    if (!/@lid$/.test(remote)) return '';
    const lidUser = remote.split('@')[0];
    // aceita só telefone de verdade: 8-15 dígitos, de um @c.us e diferente do código interno do contato
    const pn = (v) => {
      try {
        if (!v) return '';
        let user = '', server = 'c.us';
        if (typeof v === 'string') { user = v.split('@')[0]; if (v.includes('@')) server = v.split('@')[1]; }
        else { user = String(v.user || (typeof v.id === 'string' ? v.id : '') || String(v._serialized || '').split('@')[0] || ''); server = v.server || String(v._serialized || '').split('@')[1] || 'c.us'; }
        const d = user.replace(/\D/g, '');
        return server === 'c.us' && d.length >= 8 && d.length <= 15 && d !== lidUser ? d : '';
      } catch (_) { return ''; }
    };
    const fmt = (s) => (typeof s === 'string' && /^\+/.test(s.trim()) ? pn(s.replace(/[^\d]/g, '')) : '');
    let p = '';
    try { const e = await Promise.race([WPP.contact.getPnLidEntry(remote), sleep(2500).then(() => null)]); p = pn(e && e.phoneNumber); } catch (_) {}
    if (p) return p;
    let c = null;
    try { c = WPP.contact.get(remote); } catch (_) {}
    if (c) {
      for (const get of [() => c.phoneNumber, () => c.pnForLid, () => c.pn]) { try { p = pn(get()); } catch (_) {} if (p) return p; }
      try { p = fmt(c.formattedPhone); } catch (_) {}
      if (p) return p;
    }
    try {
      const wid = WPP.whatsapp.WidFactory.createWid(remote);
      for (const get of [() => WPP.whatsapp.lidPnCache.getPhoneNumber(wid), () => WPP.whatsapp.functions.getPhoneNumber(wid)]) { try { p = pn(get()); } catch (_) {} if (p) return p; }
    } catch (_) {}
    try { const ch = WPP.chat.get(remote); p = fmt(ch && ch.formattedTitle) || pn(ch && ch.contact && ch.contact.phoneNumber); } catch (_) {}
    return p;
  }

  window.__zfPhoneOf = phoneOf; // usado também pela ponte (bridge.js)

  /* ---------- áudio: baixa, desenha a onda e converte para WAV (toca em qualquer celular) ---------- */
  function peaksOf(buf, n) {
    const ch = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / n));
    const out = [];
    for (let i = 0; i < n; i++) {
      let max = 0;
      const s = i * step, e = Math.min(ch.length, s + step), inc = Math.max(1, (e - s) >> 6);
      for (let j = s; j < e; j += inc) { const v = Math.abs(ch[j]); if (v > max) max = v; }
      out.push(max);
    }
    const top = Math.max(0.001, ...out);
    return out.map((v) => Math.round(Math.pow(v / top, 0.7) * 100));
  }
  function wavOf(f32, rate) {
    const n = f32.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, f32[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return buf;
  }
  async function processAudio(mid, knownDur) {
    let blob = null, lastErr = '';
    for (let i = 0; i < 6 && !blob; i++) { // o WhatsApp às vezes demora para liberar o arquivo
      try { blob = await WPP.chat.downloadMedia(mid); } catch (e) { lastErr = String((e && (e.message || e.code)) || e); await sleep(1000 * (i + 1)); }
    }
    if (!blob) throw new Error('não consegui baixar o áudio (' + (lastErr || 'sem resposta') + ')');
    const ab = await blob.arrayBuffer();
    const raw = ab.slice(0);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let buf;
    try { buf = await ctx.decodeAudioData(ab); } catch (e) {
      // não deu para converter: manda o arquivo original (toca no Chrome/Android; pode não tocar em iPhone)
      if (raw.byteLength < 2800000) return { dur: knownDur || 0, peaks: [], wav: raw, mime: blob.type || 'audio/ogg', raw: true };
      throw new Error('não consegui converter o áudio');
    } finally { try { ctx.close(); } catch (_) {} }
    const dur = buf.duration;
    if (dur > 180) throw new Error('áudio longo demais (mais de 3 min)');
    const rate = Math.max(8000, Math.min(16000, Math.floor(3000000 / (2 * dur)))); // mantém o arquivo abaixo de ~3 MB
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(dur * rate)), rate);
    const src = off.createBufferSource();
    src.buffer = buf; src.connect(off.destination); src.start();
    const r = await off.startRendering();
    return { dur, peaks: peaksOf(buf, 48), wav: wavOf(r.getChannelData(0), rate), mime: 'audio/wav' };
  }

  let hooked = false;
  function hook() {
    const W = window.WPP;
    if (hooked) return true;
    if (!(W && (W.isReady || W.isFullReady) && typeof W.on === 'function')) return false;
    if (!W.loader.isLoggedIn) { // o WhatsApp atual não emite mais main_loaded: sem isto, um login percebido tarde deixa o WA-JS sem receber mensagens
      if (!W.conn.isAuthenticated()) return false;
      W.loader.setLoggedIn();
    }
    W.on('chat.new_message', async (m) => {
      try {
        const id = m.id || {};
        const remote = (id.remote && (id.remote._serialized || String(id.remote))) || '';
        const mid = id._serialized || String(id);
        let given = id.fromMe ? '' : m.notifyName || ''; // nas minhas mensagens, notifyName é o MEU nome
        try {
          const c = WPP.contact.get(remote);
          given = (c && (c.name || c.pushname || c.shortName)) || given;
        } catch (_) {}
        const kind = m.type || '';
        const isGroup = !!m.isGroupMsg || /@g\.us$/.test(remote) || /status@broadcast/.test(remote);
        const fromMe = !!id.fromMe;
        const phone = isGroup ? '' : await phoneOf(remote);
        post({
          chatId: remote, fromMe, isGroup, kind, mid, phone, given,
          // em mídia, "body" é a miniatura em base64: só o texto de verdade (ou a legenda) interessa
          body: TEXT_KINDS.includes(kind) ? String(m.body || '') : String(m.caption || ''),
          t: Number(m.t) || 0,
        });
        if (!fromMe && !isGroup && AUDIO_KINDS.includes(kind)) {
          try {
            const a = await processAudio(mid, Number(m.duration) || 0);
            post({ mid, chatId: remote, ok: true, dur: a.dur, peaks: a.peaks, wav: a.wav, mime: a.mime }, 'audio');
          } catch (e) {
            post({ mid, chatId: remote, ok: false, err: String((e && e.message) || e) }, 'audio');
          }
        }
      } catch (_) {}
    });
    hooked = true;
    return true;
  }
  const iv = setInterval(() => hook() && clearInterval(iv), 1000);
})();
