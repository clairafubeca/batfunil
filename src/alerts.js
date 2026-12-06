/* BatZap — alertas: lê as mensagens do lead em tempo real e avisa no WhatsApp do dono
 * quando aparece objeção, endereço/CEP ou intenção de compra. Envia pelo próprio WhatsApp conectado. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const TO = '5522999705752'; // número que recebe os avisos (contato ".")
  const WAIT = 15000; // junta a rajada de mensagens: avisa 15 s após a última
  const COOL = 10 * 60000; // mesmo lead + mesmo tipo: no máximo 1 aviso a cada 10 min
  const startedAt = Date.now();
  const buf = new Map(); // chatId -> { texts, name, phone, loc, timer }
  const last = new Map(); // chatId|tipo -> quando avisou

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const OBJ = [
    ['💸', 'Preço', /\b(caro|muito caro|carissimo|nao tenho dinheiro|sem dinheiro|sem grana|ta puxado|desconto|mais barato|abaixa|parcela|parcelar|so tenho)\b/],
    ['🤔', 'Indecisão', /\b(vou pensar|deixa eu ver|depois (eu )?(vejo|falo|compro)|mais tarde|outro dia|semana que vem|mes que vem|quando receber|vou ver)\b/],
    ['🛡️', 'Confiança', /\b(golpe|confiavel|confiar|medo|e seguro|e original|funciona mesmo|da resultado|tem garantia|reclame aqui|enganad)/],
    ['🙋', 'Consultar alguém', /\b(meu marido|minha esposa|minha mulher|meu esposo|minha mae|meu pai|vou falar com|vou perguntar)\b/],
    ['🚚', 'Entrega', /\b(frete|demora|prazo|quando chega|nao vou estar|nao estou em casa|trabalho o dia)\b/],
    ['🚫', 'Desistência', /\b(nao quero|nao tenho interesse|desisto|desisti|cancela|cancelar|para de mandar|nao preciso)\b/],
  ];
  const BUY = /\b(quero|pode mandar|pode enviar|fechado|fechar|vou querer|como faco (pra|para) (pedir|comprar)|aceito|bora|manda (pra|para) mim)\b/;
  const CEP = /\b\d{5}-?\d{3}\b/;
  const TAG = { end: 'Mandou endereço', buy: 'Quer comprar' };
  const STREET = /\b(rua|r\.|avenida|av\.?|travessa|tv\.?|alameda|estrada|rodovia|praca|bairro|numero|n[ºo°]\s*\d)/;

  /** Classifica o texto do lead. Devolve a lista de avisos (vazia = nada a avisar). */
  function classify(text, hasLoc) {
    const t = norm(text), out = [];
    if (hasLoc || CEP.test(t) || (STREET.test(t) && /\d/.test(t))) out.push({ k: 'end', ic: '📍', label: 'Endereço enviado' });
    for (const [ic, label, re] of OBJ) if (re.test(t)) out.push({ k: 'obj:' + label, ic, label: 'Objeção · ' + label });
    if (!out.some((x) => x.k.startsWith('obj')) && BUY.test(t)) out.push({ k: 'buy', ic: '🛒', label: 'Quer comprar' });
    return out;
  }

  const fmtPhone = (d) => (d && d.startsWith('55') && d.length >= 12 ? `+55 ${d.slice(2, 4)} ${d.slice(4, -4)}-${d.slice(-4)}` : d ? '+' + d : 'Número indisponível');
  function render(b, hits) {
    const said = b.texts.filter(Boolean).join('\n').slice(0, 600);
    const hh = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return [
      `🔔 *BatZap · Lead pede atenção*`,
      ``,
      `👤 *${b.name || 'Sem nome'}*`,
      `📱 ${fmtPhone(b.phone)}`,
      ``,
      ...hits.map((h) => `${h.ic} *${h.label}*`),
      ``,
      `💬 Mensagem:`,
      ...(said ? said.split('\n').map((l) => `> ${l}`) : ['> (localização ou mídia)']),
      ``,
      `🕒 ${hh}${b.phone ? `  ·  👉 wa.me/${b.phone}` : ''}`,
    ].join('\n');
  }

  async function flush(chatId) {
    const b = buf.get(chatId);
    buf.delete(chatId);
    if (!b) return;
    const now = Date.now();
    const hits = classify(b.texts.join('\n'), b.loc).filter((h) => now - (last.get(chatId + '|' + h.k) || 0) > COOL);
    if (!hits.length) return;
    hits.forEach((h) => last.set(chatId + '|' + h.k, now));
    if (ZF.remote) hits.forEach((h) => ZF.remote.tag({ id: chatId, phone: b.phone }, TAG[h.k] || h.label.replace('Objeção · ', 'Objeção: '))); // etapa visível no painel
    try {
      await ZF.bridge.call('send', { chatId: TO + '@c.us', kind: 'text', text: render(b, hits) }, { timeout: 60000 });
    } catch (e) {
      hits.forEach((h) => last.delete(chatId + '|' + h.k)); // falhou: deixa avisar de novo na próxima mensagem
      if (ZF.diag) ZF.diag.lastAlertError = String((e && e.message) || e);
    }
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg') return;
    if (d.fromMe || d.isGroup || !d.chatId) return;
    if (d.phone === TO || d.chatId === TO + '@c.us') return; // nunca avisa sobre a própria conversa de avisos
    if (d.t && d.t * 1000 < startedAt - 3000) return; // histórico sincronizado: ignora
    const b = buf.get(d.chatId) || { texts: [], name: '', phone: '', loc: false };
    clearTimeout(b.timer);
    b.texts.push(d.body || '');
    b.phone = d.phone || b.phone;
    b.name = d.given || b.name;
    b.loc = b.loc || d.kind === 'location';
    b.timer = setTimeout(() => flush(d.chatId), WAIT);
    buf.set(d.chatId, b);
  });

  ZF.alerts = { classify, render };
})();
