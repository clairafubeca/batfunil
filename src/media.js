/* ZapFunil — áudio (conversão para voz OGG/Opus, gravação, ondas) e imagens. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const SR = 48000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------- Áudio ---------------- */
  async function decodeToMono48k(arrayBuffer) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const tmp = new AC();
    let decoded;
    try {
      decoded = await tmp.decodeAudioData(arrayBuffer.slice(0));
    } catch (e) {
      throw new Error('Não consegui ler este áudio. Use MP3, M4A, WAV ou OGG.');
    } finally {
      if (tmp.close) tmp.close();
    }
    const frames = Math.max(1, Math.ceil(decoded.duration * SR));
    const off = new OfflineAudioContext(1, frames, SR); // mixagem para mono + resample
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  }

  function peaksOf(pcm, n = 44) {
    const step = Math.max(1, Math.floor(pcm.length / n));
    const out = [];
    let max = 0;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      const a = i * step;
      const b = Math.min(pcm.length, a + step);
      for (let k = a; k < b; k++) sum += pcm[k] * pcm[k];
      const rms = Math.sqrt(sum / Math.max(1, b - a));
      out.push(rms);
      if (rms > max) max = rms;
    }
    return out.map((v) => Math.max(0.06, max ? +(v / max).toFixed(3) : 0.06));
  }

  async function encodeOpus(pcm) {
    if (typeof AudioEncoder === 'undefined') throw new Error('AudioEncoder indisponível');
    const cfg = { codec: 'opus', sampleRate: SR, numberOfChannels: 1, bitrate: 32000, opus: { frameDuration: 20000, application: 'voip' } };
    const sup = await AudioEncoder.isConfigSupported(cfg);
    if (!sup.supported) throw new Error('Codec Opus indisponível');

    const packets = [];
    const samples = [];
    let preSkip = null;
    let failure = null;
    const enc = new AudioEncoder({
      output: (chunk, meta) => {
        const b = new Uint8Array(chunk.byteLength);
        chunk.copyTo(b);
        packets.push(b);
        samples.push(Math.round(((chunk.duration || 20000) * SR) / 1e6));
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (preSkip === null && d) {
          const u = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
          if (u.length >= 12 && u[0] === 0x4f && u[1] === 0x70) preSkip = u[10] | (u[11] << 8); // "OpusHead"
        }
      },
      error: (e) => (failure = e),
    });
    enc.configure(cfg);

    const FRAME = 960; // 20 ms
    for (let off = 0; off < pcm.length; off += FRAME) {
      let data = pcm.subarray(off, off + FRAME);
      if (data.length < FRAME) {
        const pad = new Float32Array(FRAME);
        pad.set(data);
        data = pad;
      }
      const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: FRAME, numberOfChannels: 1, timestamp: Math.round((off * 1e6) / SR), data });
      enc.encode(ad);
      ad.close();
      if (failure) throw failure;
      while (enc.encodeQueueSize > 60) await sleep(4);
    }
    await enc.flush();
    enc.close();
    if (failure) throw failure;
    if (!packets.length) throw new Error('Nenhum dado de áudio gerado');
    return { packets, samples, preSkip: preSkip == null ? 312 : preSkip };
  }

  /** Converte qualquer áudio em mensagem de voz do WhatsApp (OGG/Opus mono). */
  async function toVoiceNote(file) {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const pcm = await decodeToMono48k(ab);
    const duration = pcm.length / SR;
    if (duration < 0.3) throw new Error('Áudio muito curto');
    if (duration > 15 * 60) throw new Error('Áudio muito longo (máximo 15 minutos)');
    const peaks = peaksOf(pcm);

    const sniff = ZF.ogg.sniffOggOpus(bytes);
    if (sniff && sniff.channels === 1) {
      return { blob: new Blob([bytes], { type: 'audio/ogg; codecs=opus' }), mime: 'audio/ogg; codecs=opus', duration, peaks, converted: false, ok: true };
    }
    try {
      const { packets, samples, preSkip } = await encodeOpus(pcm);
      const ogg = ZF.ogg.muxOpus(packets, samples, { preSkip, channels: 1, inputRate: SR, totalSamples: pcm.length });
      return { blob: new Blob([ogg], { type: 'audio/ogg; codecs=opus' }), mime: 'audio/ogg; codecs=opus', duration, peaks, converted: true, ok: true };
    } catch (e) {
      console.warn('[ZapFunil] conversão para Opus falhou, usando o original', e);
      return { blob: file, mime: file.type || 'audio/mpeg', duration, peaks, converted: false, ok: false };
    }
  }

  async function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Microfone indisponível neste navegador');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      throw new Error('Permita o microfone para web.whatsapp.com (ícone de cadeado na barra de endereço)');
    }
    const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.start(250);
    const release = () => stream.getTracks().forEach((t) => t.stop());
    return {
      stop: () =>
        new Promise((res) => {
          rec.onstop = () => {
            release();
            res(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
          };
          rec.stop();
        }),
      cancel() {
        try {
          rec.onstop = null;
          rec.stop();
        } catch (_) {}
        release();
      },
    };
  }

  /* ---------------- Imagens ---------------- */
  async function processImage(file) {
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch (e) {
      throw new Error('Não consegui abrir esta imagem. Use JPG, PNG ou WebP.');
    }
    const MAX = 1600;
    const scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const isGif = file.type === 'image/gif';
    let blob = file;
    let mime = file.type || 'image/jpeg';
    if (!isGif && (scale < 1 || file.size > 1.5 * 1024 * 1024)) {
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);
      blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.87));
      mime = 'image/jpeg';
    }
    const tw = 240;
    const ts = Math.min(1, tw / Math.max(bmp.width, bmp.height));
    const tc = document.createElement('canvas');
    tc.width = Math.max(1, Math.round(bmp.width * ts));
    tc.height = Math.max(1, Math.round(bmp.height * ts));
    const tctx = tc.getContext('2d');
    tctx.fillStyle = '#fff';
    tctx.fillRect(0, 0, tc.width, tc.height);
    tctx.drawImage(bmp, 0, 0, tc.width, tc.height);
    const thumb = tc.toDataURL('image/jpeg', 0.72);
    const out = { blob, mime, width: bmp.width, height: bmp.height, thumb };
    if (bmp.close) bmp.close();
    return out;
  }

  /** Vídeo: guarda o arquivo como está e tira uma miniatura (se o Chrome conseguir decodificar). */
  async function processVideo(file) {
    const MAX = 32 * 1024 * 1024;
    if (file.size > MAX) throw new Error('Vídeo muito grande (máximo 32 MB). Comprima ou corte o vídeo.');
    const url = URL.createObjectURL(file);
    const info = await new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      v.playsInline = true;
      const done = (o) => {
        v.removeAttribute('src');
        v.load();
        resolve(o);
      };
      const t = setTimeout(() => done({ thumb: '', duration: 0, width: 0, height: 0 }), 7000);
      v.onerror = () => {
        clearTimeout(t);
        done({ thumb: '', duration: 0, width: 0, height: 0 });
      };
      v.onloadeddata = () => {
        v.currentTime = Math.min(1, (v.duration || 1) / 2);
      };
      v.onseeked = () => {
        clearTimeout(t);
        const s = Math.min(1, 240 / Math.max(v.videoWidth, v.videoHeight, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(v.videoWidth * s));
        c.height = Math.max(1, Math.round(v.videoHeight * s));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        done({ thumb: c.toDataURL('image/jpeg', 0.7), duration: v.duration || 0, width: v.videoWidth, height: v.videoHeight });
      };
      v.src = url;
    });
    URL.revokeObjectURL(url);
    return Object.assign({ blob: file, mime: file.type || 'video/mp4' }, info);
  }

  /** Prepara o arquivo de uma etapa, guarda e devolve os dados que ficam nela (media). */
  async function attach(type, blob, name) {
    const id = ZF.store.uid();
    const r = await (type === 'image' ? processImage(blob) : type === 'video' ? processVideo(blob) : toVoiceNote(blob));
    await ZF.store.putMedia(id, r.blob);
    const m = { id, name: name || { image: 'imagem.jpg', video: 'video.mp4', audio: 'audio' }[type], mime: r.mime, size: r.blob.size, duration: r.duration };
    if (type !== 'audio') return Object.assign(m, { thumb: r.thumb, width: r.width, height: r.height });
    if (r.ok) m.name = m.name.replace(/\.[^.]+$/, '') + '.ogg';
    return Object.assign(m, { peaks: r.peaks, converted: r.converted, ok: r.ok });
  }

  ZF.media = { attach, toVoiceNote, startRecording, processImage, processVideo, peaksOf };
})();
