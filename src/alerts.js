/* BatZap — alertas: lê as mensagens do lead em tempo real e avisa no WhatsApp do dono
 * só quando ele precisa agir (compra, pagamento, endereço ou objeção real). Envia pelo próprio WhatsApp conectado. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const TO = '5522999705752'; // número que recebe os avisos (contato ".")
  const WAIT = 15000; // junta a rajada de mensagens: avisa 15 s após a última
  const COOL = 12 * 3600000; // mesmo lead + mesmo assunto: um aviso a cada 12 h
  const startedAt = Date.now();
  const buf = new Map(); // chatId -> { texts, name, phone, loc, timer }
  let last = {}; // lead|assunto -> quando tratou (gravado: F5 não repete aviso)
  chrome.storage.local.get('zf_alerts').then((r) => { last = Object.assign(r.zf_alerts || {}, last); });
  const mine = new Set(); // avisos enviados: o eco deles não é conversa

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ \t]+/g, ' ').trim();
  const PAY = '(pix|iban|mb ?way|multibanco|cartao|transferencia|boleto|pagamento)';
  const MBW = String.raw`m\.?b[ .-]?(w[a-z]{1,3}|uay)|mby|mbay|mbey|mwbay|embway`; // MB WAY e as grafias erradas mais comuns
  const MULTI = String.raw`mul\w{0,3}[ -]?ban[ckq]o?s?|multiban`;
  /* Regras por linha da mensagem. say: frase do aviso (sem say = só etiqueta, não avisa); re: reconhece; not: descarta.
   * No tarot, medo, marido, confiar, golpe e desistir são o assunto da consulta: só contam quando falam da compra. */
  const RULES = [
    { k: 'pagou', say: 'diz que já pagou', tag: 'Quer comprar',
      re: /^(ja )?(paguei|transferi|comprovante|comprovativo)( (sim|ja|aqui))?[.!?]*$|\b(ja paguei|ja transferi|acabei de (pagar|transferir)|(pagamento|transferencia) efetuad[oa]|(enviei|mandei|transferi) (\w+ ){0,2}(dinheiro|valor)|paguei (agora|hoje|ontem|na |no (multibanco|pix)|segunda|terca|quarta|quinta|sexta)|(ta|esta|foi) pago|(pix|pagamento|transferencia) (foi )?(feit[oa]|enviad[oa])|(fiz|acabei de fazer) (agora |ja |hoje )?(o |a )?(pix|mb ?way|pagamento|transferencia)|(segue|mandei|enviei|aqui) (esta )?(o )?comprova(nte|tivo))\b/,
      not: /\b((ainda )?nao paguei|caro|tarolog\w+|vident\w+|outr[oa]s?|renda|(paguei|pagar) (\w+ )?contas?|luz|aluguel|(pelos|pelo|meus) erros?|(ele|ela) (ja )?(me )?(pagou|mandou|enviou)|(a|para|pra) (ele|ela)|(meu|minha) (marido|ex)|nao foi)\b/ },
    // assunto separado de "compra": quem já disse "quero" e horas depois pede os dados gera um aviso novo
    { k: 'dados', say: 'quer os dados para pagar', tag: 'Quer comprar',
      re: new RegExp([
        String.raw`\b(${MBW}|${MULTI}|iban|nib|payshop)\b`,
        String.raw`^mb[ ?.!]*$|\b(por|no|pelo|via|dados|pagar|fazer|o|tem|aceita) mb\b`,
        // "ent" sozinho também é "então": só conta isolado, com "ref", com número ou pedido pelo nome
        String.raw`^(a |os )?(ent|entidade|ref|refs|referencias?)[ ?.!:]*$`, String.raw`\b(ent|entidade)\b[ .:]*(e|ou|com|[\/,+&-])?[ .]*(a |da )?ref(s|erencias?)?\b`, String.raw`\bref(s|erencias?)?\b[ .:]*(e|ou|[\/,+&-])?[ .]*(a |da )?(ent|entidade)\b`,
        String.raw`\b(ent|entidade)\b[ .:]*\d{5}\b`, String.raw`\bref(erencia)?\b[ .:]*\d{3} ?\d{3}`, String.raw`\b(a|da|qual|quais|dados|numero|codigo) ent[ ?.!]*$`,
        String.raw`\b(manda|mande|mandar|envia|envie|enviar|passa|passe|qual|quais|gera|gerar|falta|preciso da|nova|outra)\b[^?.!]{0,25}\b(ref|entidade|referencia)\b`,
        String.raw`\bdados\b (do |da |de |pra |para )?(o |a |eu )?(pagamento|pagar|transferencia|transferir|deposit\w+|conta|banc\w+)\b`,
      ].join('|')),
      not: /\b(ele|ela|ex|marido|namorad[oa])\b[^,.;?]{0,30}\b(mand|envi|transfer|pag|ped|devol|us|fez|roub|tir|lev)\w*|\bponto de referencia\b|\bem ref(erencia)? (a|ao|aos)\b|\bentidades? (espirit|do mal|ma\b|ruim|negativ|malign|das trevas|que )/ },
    { k: 'compra', say: 'quer comprar', tag: 'Quer comprar',
      re: new RegExp([
        String.raw`\b(quero|queria|qro|vou|posso|gostaria de|desejo) (ja |sim |mesmo )?((comprar|encomendar|pagar|levar)\b|fechar(?=$|[,.!]| (o |um )?(pedido|kit|negocio|compra|\d)))`,
        String.raw`\bvou querer\b(?! (saber|ver|ouvir|continuar))`, String.raw`\b(bora|vamos|pode) fechar\b|^fechado\b`, String.raw`\b(avancar com (o|a) (compra|encomenda|pedido|trabalho|ritual)|(quero|vou|para|pra) (eu )?fazer (o|a|um|uma) (compra|encomenda|pedido))\b`,
        String.raw`\b(pode )?separ(a|ar|e) (\d|o kit|um kit)\b`, String.raw`\bfico com (os materiais|o kit|el[ea]s)\b`,
        String.raw`\b(onde|como) (e que )?(eu )?(compro|encomendo|pago)\b`, String.raw`\bcomo (e que )?(eu )?(faco|posso|fazer) (pra|para|o|a)? ?(comprar|pagar|encomendar|pagamento|compra|encomenda)\b`,
        String.raw`\b(manda|mande|mandar|envia|envie|enviar|passa|passe|qual|quais|aceita|aceitam|prefiro|dados|link|numero|pagar|da para|da pra|posso)\b[^?.!]{0,30}\b${PAY}\b`, String.raw`\b(da|dar|pode ser|posso) \b[^?.!]{0,15}\b(por|o|a|no) ${PAY}\b`, String.raw`^(chave )?(pix|iban|mb ?way|multibanco)( por favor| pfv)?[ ?.!]*$`, String.raw`\b(vou ficar|fico|ficar) com (a promocao|o kit|os materiais|\d+ (resinas?|kits?|frascos?|unidades?|oculos))\b`, String.raw`^quero (o kit|\d+ (resinas?|kits?|frascos?|unidades?|oculos))\b`, String.raw`\blink\b.{0,15}\b(pra|para) (eu )?(pagar|comprar)\b`, String.raw`\bdados (pra|para) (pagar|transferir)\b`,
      ].join('|')),
      not: /\bem (\d|duas|tres) vezes\b|\b(nao|nunca) (quero|vou|queria|posso) (\w+ )?(comprar|encomendar|fechar|pagar|levar|querer)\b|\b(comprar|pagar|levar) (uma? |a |o )?(casa|carro|anel|presente|roupa|comida|renda|aluguel|erros?|pel[oa]s?|el[ea])\b|\bainda nao sei\b|\bnao consigo\b|\b(se|acha bem eu) (posso|vou) \b|\bantes de\b|\bvou (fechar|levar) (a (porta|loja|vida|conta)|os? (olhos?|filhos?)|as? (filhas?|criancas?))\b/ },
    { k: 'preco', say: 'travou no preço', tag: 'Objeção: Preço',
      re: /\bso tenho (uns )?\d+ (euros?|reais|conto)|\b(achei|ta|esta) (\w+ )?salgado\b|\b(caro|(muito|mt|mto|ta|esta|achei|e) cara|salgado|puxado)\b(?= (pra|para) mim|[ .!]*$| (viu|demais|moc|neste|nesse|agora|isso|isto))|\bcaro demais\b|\bdescont(o|inho)\b|\bparcel(a|am|ar|ado)\b|\bpagar em (\d|duas|tres|vezes|prestacoes)|\b(faz|fazem|fazer|deixa) (\w+ )?(por (menos|\d+)|menos|mais barato)\b|\bmais barato\b|\b((nao|n) tenho|to sem|tou sem|estou sem|sem) (\w+ )?(dinheiro|grana|possibilidades?|condic\w+|verba)\b|\bnao (tenho como|consigo|posso|da para|da pra) pagar\b|\b(estou|to|tou) (\w+ )?lis[oa]\b|\b(tanto|muito) dinheiro\b|\bfacada\b/,
      not: /\bnao (consigo|posso|da para|da pra) pagar (\w+ ){0,2}(aqui|assim|cartao|pix|link|site)\b|\bnao (e|ta|esta|acho|achei)( \w+)? caro\b|\be (muito )?caro ?\?|\bcaro (amig|senhor)|\b(gastei|paguei|perdi|oficina|polimento|costas|minha cara|cara de|na cara|a cara)\b|\b(ele|ela|ex|marido|namorad\w)\b/ },
    { k: 'confianca', say: 'está na dúvida se é confiável', tag: 'Objeção: Confiança',
      re: /\b(golpes?|burla|burlao|burloes|fraude|vigarice|golpistas?)\b|\bcheira.{0,6} a esquema\b|\bfunciona (mesmo|de verdade)\b|\b(confiavel|de confianca)\b|\bconfiar (em|n[ao]) (si|voces?|vcs?|ti)\b|\b(fui|sido) (\w+ )?(enganad|burlad)[oa]\b.{0,20}\b(outr|tarolog|vident|net|internet)|\bnao confio em pagar\b|\bnao me (vai|vao) enganar\b|\bse eu pagar e (depois )?|\bcomo (e que )?(eu )?sei (que|se) (\w+ ){0,3}(vao|e|nao e|entreg\w+|golpe|burla)\b|\bbom (demais )?(pra|para) ser verdade\b|\breclame aqui\b|\btem cnpj\b|\bse (isso|isto) e (verdad\w+|serio)\b/,
      not: /\b(to|tou|estou|vou) (a )?confiar (em|n[ao])\b|\b(destino|vida|bau|marido|namorad[oa]|(meu|minha) ex|ele|ela|amig[oa]|pessoa de confianca)\b|\bnao (to|estou|tou) desconfi/ },
    { k: 'desistencia', say: 'não quer continuar', tag: 'Objeção: Desistência',
      re: /^(\w+ )?ja nao quero\b(?=$|[,.!])|^nao quero continuar(?=$|[,.!])|\bse (e|for) (a |para |pra )?pag(ar|o)\b.{0,6}\bnao quero\b|\bvou deixar (pra|para) la(?=$|[,.!])|^(eu )?quero (cancelar|(o )?(meu )?(reembolso|dinheiro de volta))[ .!]*$|\bnao quero (mais( nada)?( nao)?(?= ?([,.!]|$|obrigad))|(mais )?(comprar|encomendar|continuar (a|com a|com) (leitura|consulta|isto|isso))\b|nada(?=$|[,.!]| nao\b| obrigad))|\bnao quero mais$|\b(nao tenho|sem|perdi o|ja nao tenho) (mais )?interesse\b|\bnao (estou|to|tou) (mais )?interessad[oa]\b|(^|\b(por favor|favor|pfv) )(para|pare|parem|parar) de (me )?(mandar|enviar|chamar|incomodar)\b|\bnao me (mande|manda|envie|mandem|enviem|chame|incomode)\b|\bdesist(o|i) (da|do) (compra|encomenda|pedido|leitura|consulta)\b|\b(cancel(a|ar|e|em)|pode cancelar) (o |a |meu |minha )*(pedido|compra|encomenda)\b|\bvou (te |vos |lhe )?(bloquear|denunciar)\b|\bdeixa quieto\b|\bja comprei (em|noutr|com) (outr|lad)|\bquero parar por aqui\b/,
      not: /\b(ele|ela|marido|ex)\b/ },
    { k: 'atraso', say: 'reclama que não chegou', tag: 'Objeção: Entrega',
      re: /\bnao (chegou|recebi) (ainda )?(o )?(meu |minha )?(pedido|encomenda|produto)\b|\b(pedido|encomenda|materiais|produto|resinas?|oculos)\b.{0,25}\b(nao|nunca) (\w+ )?(cheg\w+|receb\w+)|\bnao recebi (ainda )?(os|o|a|meu|minha|as) (materiais|pedido|encomenda|produto|resinas?|oculos)\b|\b(demorou|ta demorando|esta a demorar) (demais |muito )?(pra|para|a) chegar\b/,
      not: /\bdele\b/ },
    { k: 'indecisao', tag: 'Objeção: Indecisão',
      re: /\bagora nao posso( comprar\b|.{0,25}\b(mes|semana)\b)|\bquando cair o (pagamento|salario)\b|\b(vou|preciso|deixa eu|deixe.me|quero) pensar\b(?! n?(ele|ela|em mim))|\bdepois (eu )?(vejo|te chamo|digo se)\b|\b(quando|qdo) (eu )?receber\b(?=$| (o (ordenado|salario|pagamento)|eu|te|compro|,))|\b(mes|semana) (que|q) vem\b.{0,20}\b(compr|encomend|chamo|falo|fecho)|\bmais pra frente\b|\bnao decido\b|\bainda nao sei se\b.{0,12}\b(quer|compr|encomend|vou querer)|\bdormir sobre\b/,
      not: /\b(ele|ela|leitura|ex)\b/ },
    { k: 'consultar', tag: 'Objeção: Consultar alguém',
      re: /\b(falar|ver|perguntar|mostrar) (isso |isto )?(com|pra|para|pro|a|ao) (o |a )?(meu|minha|patroa|mulher|esposa|marido|ela|ele)\b.{0,45}\b(antes|primeiro|compr\w+|pag\w+|pedir|encomend\w+|compensa|aviso|decide)\b|\b(ver|falar) com (a |o )?(minha |meu )?(esposa|marido|mulher|patroa)\b.{0,12}\b(libera|deixa|aprova)|\bcompro depois de falar\b|\b(antes de|so) (comprar|pedir|encomendar|compro)\b.{0,30}\b(falar|perguntar)\b|\b(esposa|marido|mulher|mae|pai) (e )?(que|q) (decide|trata)\b/,
      not: /\b(leitura|discut\w+|oportunidade)\b/ },
    { k: 'entrega', tag: 'Objeção: Entrega',
      re: /\bprazo\b|\b(pagar|paga|valor do|e o|tem) frete\b|\bportes\b|\b(enviam|entregam|estafeta|ctt)\b|^entregam? em \w|\bfrete e (gratis|quanto|pago)\b|\b(entregador|motoboy) (passa|chega|vem)\b|\bquantos dias\b.{0,12}\bchegar\b|\bchega (que|a que) horas\b|\b(tempo|demora\w*)\b.{0,30}\b(chegar|entregar?)\b|\bchega(m)? (a tempo|quando|ate)\b/,
      not: /\b(faco entrega|ele|ela|marido)\b|\btrabalho (nos|com)\b/ },
  ];
  const VIA = String.raw`(rua|r\.|avenida|av\.?|travessa|tv\.?|alameda|estrada|rodovia|praca|praceta|largo|beco|calcada|urbanizacao)`;
  const ADDR = [
    new RegExp(String.raw`(^|[\s,:])${VIA} [^\n\d]{2,40}[ ,]*(n[.ºo°]{0,2} ?)?(\d{1,5}\b(?![/.-]\d)|s\/n)`),
    /\b(quadra|qd|lote|conj)\.? ?\w{1,4}\b.{0,20}\b(lote|lt|casa|conj)\.? ?\w{1,4}\b/,
    /\b(sitio|fazenda|chacara|povoado|zona rural)\b.{0,50}\b(km \d+|s\/n|zona rural|nao tem cep)/,
    /(^|[^\d-])(\d{5}-\d{3}|\d{4}-\d{3})(?![\d-])/,
    /\b(cep|codigo postal|cod\.? postal)\b\W{0,4}\d{2}\.?\d{2,3}[ -]?\d{3}\b/,
  ];
  const NOT_ADDR = /\b(ele|ela|moro|mora|vive|encontrei|bati|riscaram|anos|meses|semanas?|dias|horas|ha \d+|as \d+)\b/;
  const isAddr = (l) => {
    if (/^\d{8}$/.test(l)) return !/^(0[1-9]|[12]\d|3[01])(0\d|1[0-2])(19|20)\d\d$/.test(l) && l[0] !== '9'; // CEP sem hífen; data de nascimento e telefone não contam
    return ADDR.slice(3).some((re) => re.test(l)) || (ADDR.some((re) => re.test(l)) && !NOT_ADDR.test(l)); // com CEP é endereço mesmo que a linha fale de outra coisa
  };

  /** Classifica a rajada do lead: [{ k, say, tag, lines }], na ordem de importância (vazia = nada a fazer). */
  function classify(text, hasLoc) {
    const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean), out = [];
    const add = (r, hit) => hit.length && out.push({ k: r.k, say: r.say, tag: r.tag, lines: hit });
    for (const r of RULES) add(r, lines.filter((l) => { const n = norm(l); return r.re.test(n) && !(r.not && r.not.test(n)); }));
    const addr = lines.filter((l) => isAddr(norm(l)));
    if (addr.length || hasLoc) out.splice(out.findIndex((x) => x.k === 'compra' || x.k === 'dados') + 1, 0, { k: 'endereco', say: 'mandou o endereço', tag: 'Mandou endereço', lines: addr.length ? lines : ['Localização'] });
    const has = (k) => out.some((x) => x.k === k);
    return out.filter((x) => !(x.k === 'compra' && (has('pagou') || has('dados') || has('desistencia'))) && !(x.k === 'dados' && (has('pagou') || has('desistencia'))) && !(x.k === 'entrega' && (has('atraso') || has('confianca'))));
  }

  const clean = (s) => String(s || '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
  /** Aviso curto: quem, o quê, a frase do lead e o link. */
  function render(b, hits) {
    const max = hits.some((x) => x.k === 'endereco') ? 500 : 180; // endereço não pode sair cortado
    const said = clean([...new Set(hits.flatMap((x) => x.lines))].join(' / '));
    return [
      `*${clean(b.name) || (b.phone ? '+' + b.phone : 'Lead sem nome')}* ${hits.map((x) => x.say).join(' e ')}`,
      `“${said.length > max ? said.slice(0, max - 1) + '…' : said}”`,
      b.phone ? `wa.me/${b.phone}` : '',
    ].filter(Boolean).join('\n');
  }

  async function deliver(text, left = 3) {
    mine.add(text);
    try {
      await ZF.bridge.call('send', { chatId: TO + '@c.us', kind: 'text', text }, { timeout: 60000 });
    } catch (e) {
      const m = String((e && e.message) || e);
      if (ZF.diag) ZF.diag.lastAlertError = m;
      if (left && !/a tempo|Tempo esgotado/i.test(m)) setTimeout(() => deliver(text, left - 1), 60000); // sem confirmação pode ter saído: não repete
    }
  }

  function flush(chatId) {
    const b = buf.get(chatId);
    buf.delete(chatId);
    if (!b) return;
    const now = Date.now(), lead = b.phone || chatId; // o telefone une @lid e @c.us
    const fresh = classify(b.texts.join('\n'), b.loc).filter((h) => {
      const key = lead + '|' + h.k + (h.k === 'endereco' ? '|' + norm(h.lines.join(' ')) : ''); // endereço corrigido ou completado avisa de novo
      if (now - (last[key] || 0) <= COOL) return false;
      last[key] = now;
      return true;
    });
    if (!fresh.length) return;
    for (const k of Object.keys(last)) if (now - last[k] > COOL) delete last[k];
    chrome.storage.local.set({ zf_alerts: last }).catch(() => {});
    if (ZF.remote) new Set(fresh.map((h) => h.tag)).forEach((t) => ZF.remote.tag({ id: chatId, phone: b.phone }, t)); // etapa visível no painel
    const hits = fresh.filter((h) => h.say);
    if (hits.length) deliver(render(b, hits));
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg') return;
    if (d.fromMe || d.isGroup || !d.chatId) return;
    if (ZF.alerts.isOwner(d)) return; // nunca avisa sobre a própria conversa de avisos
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

  ZF.alerts = { classify, render, isOwner: (d) => d.phone === TO || d.chatId === TO + '@c.us' || (d.fromMe && mine.has(d.body)) };
})();
