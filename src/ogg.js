/* ZapFunil — muxer Ogg/Opus mínimo.
 * Recebe pacotes Opus crus (saída do AudioEncoder) e gera um arquivo .ogg válido,
 * que é o formato nativo das mensagens de voz do WhatsApp (PTT).
 * Sem dependências: roda no navegador e no Node (para testes). */
(function (root) {
  'use strict';

  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = i << 24;
      for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
      t[i] = r >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let crc = 0;
    for (let i = 0; i < bytes.length; i++) crc = ((crc << 8) ^ crcTable[((crc >>> 24) & 0xff) ^ bytes[i]]) >>> 0;
    return crc >>> 0;
  }

  const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

  function buildPage(type, granule, serial, seq, packets) {
    const segs = [];
    let bodyLen = 0;
    for (const p of packets) {
      let n = p.length;
      while (n >= 255) {
        segs.push(255);
        n -= 255;
      }
      segs.push(n); // o último segmento (<255) termina o pacote
      bodyLen += p.length;
    }
    if (segs.length > 255) throw new Error('Página Ogg com segmentos demais');
    const out = new Uint8Array(27 + segs.length + bodyLen);
    const dv = new DataView(out.buffer);
    out.set(ascii('OggS'), 0);
    out[4] = 0; // versão
    out[5] = type; // 0x02 = início, 0x04 = fim
    dv.setUint32(6, granule % 4294967296 >>> 0, true);
    dv.setUint32(10, Math.floor(granule / 4294967296), true);
    dv.setUint32(14, serial, true);
    dv.setUint32(18, seq, true);
    dv.setUint32(22, 0, true);
    out[26] = segs.length;
    out.set(segs, 27);
    let o = 27 + segs.length;
    for (const p of packets) {
      out.set(p, o);
      o += p.length;
    }
    dv.setUint32(22, crc32(out), true);
    return out;
  }

  function opusHead(channels, preSkip, inputRate) {
    const b = new Uint8Array(19);
    const dv = new DataView(b.buffer);
    b.set(ascii('OpusHead'), 0);
    b[8] = 1;
    b[9] = channels;
    dv.setUint16(10, preSkip, true);
    dv.setUint32(12, inputRate, true);
    dv.setUint16(16, 0, true); // ganho
    b[18] = 0; // mapeamento de canais (mono/estéreo)
    return b;
  }

  function opusTags(vendor) {
    const v = ascii(vendor);
    const b = new Uint8Array(8 + 4 + v.length + 4);
    const dv = new DataView(b.buffer);
    b.set(ascii('OpusTags'), 0);
    dv.setUint32(8, v.length, true);
    b.set(v, 12);
    dv.setUint32(12 + v.length, 0, true);
    return b;
  }

  /**
   * @param {Uint8Array[]} packets   pacotes Opus
   * @param {number[]} samples       amostras (a 48 kHz) de cada pacote
   * @param {{preSkip?:number, channels?:number, inputRate?:number, totalSamples?:number}} opt
   */
  function muxOpus(packets, samples, opt = {}) {
    const preSkip = opt.preSkip == null ? 312 : opt.preSkip;
    const channels = opt.channels || 1;
    const serial = (Math.random() * 0xffffffff) >>> 0;
    const pages = [];
    let seq = 0;
    pages.push(buildPage(0x02, 0, serial, seq++, [opusHead(channels, preSkip, opt.inputRate || 48000)]));
    pages.push(buildPage(0x00, 0, serial, seq++, [opusTags('ZapFunil')]));

    let cum = 0;
    let i = 0;
    while (i < packets.length) {
      const group = [];
      let segCount = 0;
      while (i < packets.length && group.length < 50) {
        const need = Math.floor(packets[i].length / 255) + 1;
        if (segCount + need > 250) break;
        group.push(packets[i]);
        segCount += need;
        cum += samples[i];
        i++;
      }
      const last = i >= packets.length;
      // granule = total de amostras decodificadas (já inclui o pre-skip); na última página
      // limitamos ao tamanho real do áudio para o decoder cortar o preenchimento final
      let granule = cum;
      if (last && opt.totalSamples != null) granule = Math.min(cum, preSkip + opt.totalSamples);
      pages.push(buildPage(last ? 0x04 : 0x00, granule, serial, seq++, group));
    }
    if (!packets.length) pages.push(buildPage(0x04, preSkip, serial, seq++, []));

    const total = pages.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of pages) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  /** Lê o OpusHead de um arquivo Ogg (para saber se já é Ogg/Opus mono). */
  function sniffOggOpus(bytes) {
    if (bytes.length < 47) return null;
    const s = (o, str) => str.split('').every((c, k) => bytes[o + k] === c.charCodeAt(0));
    if (!s(0, 'OggS') || !s(28, 'OpusHead')) return null;
    return { channels: bytes[37], preSkip: bytes[38] | (bytes[39] << 8), inputRate: new DataView(bytes.buffer, bytes.byteOffset).getUint32(40, true) };
  }

  const api = { crc32, muxOpus, sniffOggOpus };
  root.ZF = root.ZF || {};
  root.ZF.ogg = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
