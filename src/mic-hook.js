/* ZapFunil — gancho do microfone (world: MAIN, document_start).
 * Precisa rodar ANTES do WhatsApp para pegar as funções originais. Quando um áudio está "armado",
 * o WhatsApp recebe esse áudio no lugar do microfone, e grava/envia como mensagem de voz (modo compatibilidade). */
(() => {
  'use strict';
  if (window.__zfMic) return;
  window.__zfMic = true;

  let armedBuf = null;
  let actx = null;
  const md = navigator.mediaDevices;

  if (md && md.getUserMedia) {
    const origGUM = md.getUserMedia.bind(md);
    md.getUserMedia = async function (c) {
      if (armedBuf && c && c.audio) {
        actx = actx || new AudioContext();
        if (actx.state === 'suspended') await actx.resume();
        const dest = actx.createMediaStreamDestination();
        const src = actx.createBufferSource();
        src.buffer = armedBuf;
        src.connect(dest);
        src.start(actx.currentTime + 0.4); // folga para o gravador do WhatsApp iniciar
        armedBuf = null; // uso único: depois volta ao microfone real
        return dest.stream;
      }
      return origGUM(c);
    };
  }

  // Se o computador não tem microfone (ou a permissão não foi dada), o WhatsApp nem chega a pedir o áudio.
  // Enquanto o áudio está armado, fingimos que existe um microfone liberado.
  if (md && md.enumerateDevices) {
    const origEnum = md.enumerateDevices.bind(md);
    md.enumerateDevices = async function () {
      const list = await origEnum();
      if (armedBuf && !list.some((d) => d.kind === 'audioinput' && d.deviceId)) {
        return list.concat([{ deviceId: 'zapfunil-mic', kind: 'audioinput', label: 'ZapFunil', groupId: 'zapfunil', toJSON() { return this; } }]);
      }
      return list;
    };
  }
  if (navigator.permissions && navigator.permissions.query) {
    const origQuery = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = function (d) {
      if (armedBuf && d && d.name === 'microphone') {
        return Promise.resolve(Object.assign(new EventTarget(), { state: 'granted', name: 'microphone', onchange: null }));
      }
      return origQuery(d);
    };
  }

  window.addEventListener('message', async (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'req' || (d.cmd !== 'armMic' && d.cmd !== 'clearMic')) return;
    const reply = (m) => window.postMessage(Object.assign({ __zf: 'res', id: d.id }, m), '*');
    try {
      if (d.cmd === 'clearMic') {
        armedBuf = null;
        return reply({ ok: true, result: true });
      }
      actx = actx || new AudioContext();
      armedBuf = await actx.decodeAudioData(d.args.buffer.slice(0));
      reply({ ok: true, result: { duration: armedBuf.duration } });
    } catch (err) {
      reply({ ok: false, error: 'Não consegui preparar o áudio: ' + String((err && err.message) || err) });
    }
  });
})();
