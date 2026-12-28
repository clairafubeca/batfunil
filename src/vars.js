/* BatZap — chaves do lead: lê na conversa o nome do cônjuge e guarda para usar como {conjuge}. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K = 'zf_vars';
  let db = {}; // chatId ou "p:telefone" -> { v: nome completo ('' = apagado à mão), m: 1 se foi você que escreveu }
  const subs = new Set();
  const ready = chrome.storage.local.get(K).then((r) => { db = Object.assign(r[K] || {}, db); });
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  /* ---------- leitura do nome ---------- */
  const MES = 'janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
  const DATE = String.raw`(?<!\d)(?:\d{1,2}\s*[/.\-]\s*\d{1,2}\s*[/.\-]\s*(?:19|20)?\d{2}|\d{1,2}\s+\d{1,2}\s+(?:19|20)\d{2}|\d{4}-\d{2}-\d{2}|(?:0[1-9]|[12]\d|3[01])(?:0\d|1[0-2])(?:19|20)\d{2}|\d{1,2}º?\s+(?:de\s+)?(?:${MES})(?:\s+(?:de\s+|do\s+)?(?:19|20)?\d{2})?)(?!\d)`;
  const hasDate = (s) => new RegExp(DATE, 'i').test(s);
  const REL = '(?:espos[oa]|marido|mulher|c[oô]njuge|companheir[oa]|namorad[oa]|noiv[oa]|parceir[oa]|ex-?marido|ex-?mulher|ex)';
  // "marido: X", "nome dele é X", "ele chama-se X": vale sem data. "ele é X" só vale com a data de nascimento junto (senão "ele é Leão" viraria nome)
  const STRONG = new RegExp(String.raw`^(?:e\s+)?(?:(?:o\s+|a\s+)?(?:nome\s+)?(?:completo\s+)?(?:d[oa]\s+)?(?:meu\s+|minha\s+)?${REL}(?:\s*[:=\-–]\s*|\s+(?:[eé]\s+[oa]\s+|se\s+chama\s+|chama(?:-|\s)?se\s+|chama\s+))|(?:o\s+)?nome\s+(?:completo\s+)?(?:dele|dela)\s*(?:[:=\-–]|[eé]\s)\s*|(?:ele|ela)\s+(?:se\s+chama|chama(?:-|\s)?se|chama)\s+|(?:dele|dela)\s*[:=]\s*)(?:[oa]\s+)?`, 'i');
  const WEAK = new RegExp(String.raw`^(?:e\s+)?(?:(?:ele|ela)\s+[eé]\s+(?:[oa]\s+)?|(?:o\s+|a\s+)?(?:dele|dela)\s+(?:[eé]\s+)?(?:[oa]\s+)?|(?:o\s+|a\s+)?(?:meu\s+|minha\s+)${REL}\s+(?:[eé]\s+)?)`, 'i');
  const MINE = /^(?:(?:o\s+)?meu\s+nome(?:\s+completo)?\s*(?:[:=\-–]|[eé]\s)\s*|nome(?:\s+completo)?\s*[:=\-–]\s*|(?:eu\s+)?(?:me\s+chamo|chamo(?:-|\s)me|sou)\s+(?:[oa]\s+)?|eu\s*[:=\-–]\s*|(?:o\s+)?meu\s*[:=\-–]\s*)/i;
  const TAIL = /[\s,;:\-–(]*(?:e\s+)?(?:nasci|nasceu|nascid[oa]|nascimento|data(?:\s+de)?(?:\s+nascimento)?|d\.?\s?n\.?)(?:\s+(?:a|em|no|dia|dela|dele|de|nascimento))*\s*[:\-–]?\s*$/i;
  const PART = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
  const STOP = new Set((
    'sim nao ok okay oi ola bom boa dia tarde noite obrigada obrigado obg brigada grata grato por favor certo certa isso isto esta estou esse essa este aqui ali la ' +
    'quero queria preciso gostaria saber ver fazer faz pode posso vou vai vamos aguardo aguardando espero esperar pronto feito mandei enviei segue agora hoje ontem amanha depois antes ' +
    'eu ele ela nos eles voce vc tu te me meu minha seu sua dele dela com sem para pra pro no na em ao um uma que quem quando como onde porque pq qual quanto quantos mas ou se ja ainda so ' +
    'muito muita mais menos tudo nada alguem ninguem casada casado casados separada separado solteira solteiro divorciada divorciado viuva viuvo juntos junto anos ano mes meses dias semana hora horas ' +
    'signo aries carneiro touro gemeos caranguejo cancer leao virgem balanca libra escorpiao sagitario capricornio aquario peixes ' +
    'nome completo data nascimento nasci nasceu nascida nascido chama chamo chamo-me marido esposo esposa mulher companheiro companheira namorado namorada noivo noiva parceiro parceira conjuge ex ' +
    'lisboa braga coimbra setubal aveiro faro leiria portugal brasil angola suica franca luxemburgo ' +
    'amor ajuda ajude socorro consulta leitura tarot cartas carta valor preco pagar gratis amem deus fico fica foi era sou tem tenho ha sei acho moro mora vive trabalha volta voltar gosta gosto ama amo traiu traicao desculpa desculpe senhora senhor dona medium mestre ' +
    'mensagem audio foto video bem mal tudo-bem entendi combinado perfeito claro beleza blz ta tá ne né hum ah'
  ).split(' '));
  const title = (s) => s.toLowerCase().split(' ').map((w, i) => (i && PART.has(w) ? w : w.replace(/(^|[-'’])\p{L}/gu, (c) => c.toUpperCase()))).join(' ');

  /** Devolve o texto como nome próprio, ou '' se não parece um. */
  function nameOf(s) {
    s = s.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/\s+/g, ' ');
    const w = s.split(' ');
    if (!s || w.length > 8 || (w.length === 1 && s.length < 3)) return '';
    if (!w.every((x) => /^\p{L}[\p{L}'’\-]*\.?$/u.test(x)) || w.some((x) => STOP.has(norm(x))) || PART.has(norm(w[0])) || PART.has(norm(w[w.length - 1]))) return '';
    return title(s);
  }
  const strip = (s) => { let p; do { p = s; s = s.replace(TAIL, ''); } while (s !== p); return s; };

  /** Nomes citados num texto, em ordem: [{ v, him: é o do cônjuge }]. */
  function namesIn(text) {
    const out = [], dated = hasDate(text);
    const chunks = text.replace(new RegExp(DATE, 'gi'), '\n').split(/[\n,;|•/()!?]+|\.\s+|\s+-\s+/);
    for (let c of chunks) {
      c = strip(c.replace(/[\p{Extended_Pictographic}\u200d\ufe0f*_~]/gu, ' ').trim());
      if (!c) continue;
      const strong = STRONG.test(c), weak = !strong && dated && WEAK.test(c);
      const rest = strong ? c.replace(STRONG, '') : weak ? c.replace(WEAK, '') : c.replace(MINE, '');
      const v = nameOf(rest);
      if (!v || (weak && !/^\p{Lu}/u.test(rest))) continue;
      out.push({ v, him: weak || (strong && (dated || !/^\s*(?:e\s+)?(?:o\s+)?(?:nome\s+(?:completo\s+)?)?(?:ela|dela)(?!\p{L})/iu.test(c))) }); // "o nome dela é X" sem data pode ser a rival
    }
    return out;
  }

  /** Acha o nome do cônjuge nas mensagens do lead ([{ t, body }], da mais antiga para a mais nova). '' = não achou.
   *  Regra: o nome com rótulo ("marido: X"); sem rótulo, o último de dois nomes diferentes junto da data de nascimento. */
  function parse(msgs) {
    const list = msgs.map((m) => ({ t: m.t, dated: hasDate(m.body || ''), names: namesIn(m.body || '') }));
    const labeled = (l) => l.flatMap((m) => m.names).filter((n) => n.him).pop();
    const people = (l) => new Set(l.map((n) => norm(n.v.split(' ')[0]))).size; // "Ana" e "Ana Reis" são a mesma pessoa
    for (let a = 0; a < list.length; a++) { // cada trecho com data, do começo da conversa em diante: uma data qualquer não encerra a busca
      if (!list[a].dated) continue;
      let b = a;
      while (b + 1 < list.length && list.slice(b + 1, b + 4).some((m) => m.dated)) b++; // datas em mensagens separadas
      const near = (m) => Math.abs(m.t - list[a].t) < 1800 || Math.abs(m.t - list[b].t) < 1800;
      const before = list.slice(Math.max(0, a - 3), a).filter(near), core = list.slice(a, b + 1), after = list.slice(b + 1, b + 4).filter(near);
      const him = labeled([...before, ...core, ...after]);
      if (him) return him.v;
      let all = core.flatMap((m) => m.names);
      if (people(all) < 2) all = [...before.flatMap((m) => m.names), ...all, ...after.map((m) => m.names[0]).filter(Boolean).slice(0, 1)]; // nome, data e cônjuge em mensagens separadas
      if (people(all) > 1) return all[all.length - 1].v;
      a = b;
    }
    return (labeled(list) || { v: '' }).v;
  }

  /* ---------- guardar e usar ---------- */
  const rec = (id, phone) => ZF.triggers.keysOf(id, phone).map((k) => db[k]).find(Boolean);
  const get = (id, phone) => (rec(id, phone) || { v: '' }).v;
  function set(id, phone, v, manual) {
    for (const k of ZF.triggers.keysOf(id, phone)) db[k] = { v: String(v || '').trim().slice(0, 80), m: manual ? 1 : 0 };
    chrome.storage.local.set({ [K]: db }).catch((e) => console.warn('[BatZap] chave não salva', e));
    subs.forEach((f) => f(id, phone));
  }
  /** Procura na conversa inteira (recent: só nas últimas mensagens). Não troca um nome já guardado, a menos que force. */
  async function scan(id, phone, force, recent) {
    await ready;
    if (!id || (!force && rec(id, phone))) return get(id, phone);
    const v = parse(await ZF.bridge.call('leadMsgs', { chatId: id, all: !recent }, { timeout: 45000 }));
    if (v && (force || !rec(id, phone))) set(id, phone, v);
    return v || get(id, phone);
  }

  const timers = new Map();
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'evt' || d.type !== 'msg' || d.fromMe || d.isGroup || !d.body || rec(d.chatId, d.phone)) return;
    clearTimeout(timers.get(d.chatId)); // o lead costuma mandar em várias mensagens: lê 5 s depois da última
    timers.set(d.chatId, setTimeout(() => { timers.delete(d.chatId); scan(d.chatId, d.phone, false, true).catch(() => {}); }, 5000));
  });

  ZF.vars = {
    parse, get, set, scan,
    /** Primeiro nome, para usar no texto. */
    conjuge: (t) => (t.conjuge || get(t.id, t.phone)).split(' ')[0],
    onChange: (f) => subs.add(f),
    // [mostrado no botão, o que é inserido, explicação]
    LIST: [['{nome}', '{nome}', 'Primeiro nome do contato'], ['{saudacao}', '{saudacao}', 'Bom dia, Boa tarde ou Boa noite'], ['{conjuge}', '{conjuge|essa pessoa}', 'Primeiro nome do cônjuge. Depois da barra vai o texto usado quando não há nome']],
  };
})();
