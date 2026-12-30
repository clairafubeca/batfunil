/* node tests/queda.js — queda de luz ou F5 no meio do funil (runner.js + triggers.js reais, WhatsApp simulado). */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const real = setTimeout, sleep = (ms = 60) => new Promise((r) => real(r, ms));
const ID = '55@lid', H = 3600000;

/** chat: a conversa, que sobrevive à queda. db: o que foi gravado no disco. */
function boot(db = {}, chat = [], o = {}) {
  const sent = [], on = [], box = { now: o.now || Date.parse('2026-01-15T12:00:00Z'), off: false, lost: false };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [box.now])); } static now() { return box.now; } }
  const w = { console: { warn() {} }, structuredClone, Date: D, Intl, setInterval() {}, setTimeout: (f, ms) => real(() => box.off || f(), Math.min(ms, 3)), clearTimeout, addEventListener: (_, f) => on.push(f) };
  w.chrome = { storage: { local: { get: async (k) => structuredClone(db), set: async (x) => void (box.off || box.lost || Object.assign(db, JSON.parse(JSON.stringify(x)))) } } };
  let n = 0;
  w.ZF = { store: { uid: () => 'j' + ++n + box.now, getMedia: async () => ({ bytes: new Uint8Array(3), mime: 'x' }) }, dom: { available: () => false }, bridge: { call: async (c, a) => {
    if (c === 'lastIsMine') return !chat.length || !!chat[chat.length - 1].id;
    if (c === 'myMsgs') { if (box.blind) throw new Error('carregando'); return chat.filter((m) => m.id); }
    if (c === 'chat') return { title: 'Ana', given: 'Ana' };
    if (c === 'phone') return '';
    if (c === 'send') {
      const m = { id: 'true_' + ID + '_' + chat.length, t: box.now / 1000, type: a.kind === 'text' ? 'chat' : a.kind === 'audio' ? 'ptt' : a.kind, body: a.text || a.caption || '', dur: a.kind === 'audio' ? Number(a.filename) : 0 };
      chat.push(m); sent.push(a.text || a.kind + a.filename);
      if (box.cut === sent.length) { box.off = true; return new Promise(() => {}); } // saiu, mas a luz caiu antes da confirmação
      return { id: m.id };
    }
  } } };
  vm.createContext(w);
  const win = vm.runInContext('window = self = globalThis', w);
  vm.runInContext(src('runner.js'), w); vm.runInContext(src('triggers.js'), w);
  Object.assign(w.ZF.ctx, { ready: !o.cold, injected: !o.cold, state: { online: true } });
  const x = { w, db, chat, sent, box, jobs: w.ZF.runner.jobs,
    run: (steps, t) => w.ZF.runner.start({ id: 'f', name: 'F', steps }, Object.assign({ id: ID }, t), {}),
    msg: (body) => { chat.push({ body, t: box.now / 1000 }); on.forEach((f) => f({ source: win, data: { __zf: 'evt', type: 'msg', kind: 'chat', chatId: ID, phone: '', body, t: box.now / 1000 } })); },
    pass: async (sec) => { box.now += sec * 1000; await sleep(); },
    /** Cai a luz e o PC volta depois de sec segundos. */
    cut: (sec, o2 = {}) => { box.off = true; return boot(structuredClone(db), chat, Object.assign({ now: box.now + sec * 1000 }, o2)); } };
  return x;
}
const T = (text, delay = 0, o) => Object.assign({ type: 'text', text, delay }, o), A = (dur, delay = 0) => ({ type: 'audio', delay, media: { id: 'a' + dur, name: String(dur), duration: dur, peaks: [1], thumb: 'x'.repeat(999) } });
const FUNIL = [T('Olá {nome}, tudo bem consigo?', 60), A(5.4, 60), T('Escolha três cartas agora', 60, { wait: 'any', nudges: [{ n: 5, u: 'm', type: 'text', text: '?' }] }), A(15.8, 60), A(16.6, 60), T('Fim da leitura')];

const cases = {
  async noIntervalo() {
    const x = boot(); x.run(FUNIL); await sleep(); assert.equal(x.sent.length, 1);
    assert(!JSON.stringify(x.db.zf_waiting).includes('xxx'), 'miniatura não é gravada');
    const y = x.cut(10); await sleep(); assert.deepEqual(y.sent, [], 'espera a conversa carregar'); await y.pass(95);
    assert.deepEqual(y.sent, ['audio5.4']); await y.pass(70); assert.equal(y.sent[1], 'Escolha três cartas agora'); assert.equal(y.jobs.length, 1);
  },
  async quedaDepoisDaResposta() {
    const x = boot(); x.run(FUNIL); await sleep(); await x.pass(61); await x.pass(61); x.msg('1, 5 e 9'); await sleep(); assert.equal(x.sent.length, 3);
    const y = x.cut(5); await sleep(); await y.pass(95); assert.deepEqual(y.sent, ['audio15.8'], 'não espera outra resposta');
  },
  async respondeuNoEscuro() {
    const x = boot(); x.run(FUNIL); await sleep(); await x.pass(61); await x.pass(61); x.chat.push({ body: '1', t: x.box.now / 1000 });
    const y = x.cut(5); await sleep(); await y.pass(30); await y.pass(61); assert.deepEqual(y.sent, ['audio15.8']);
  },
  async noMeioDoEnvio() {
    const x = boot(); x.box.cut = 2; x.run(FUNIL); await sleep(); await x.pass(61); assert.equal(x.sent.length, 2);
    const y = x.cut(5); await sleep(); await y.pass(95); assert.deepEqual(y.sent, ['Escolha três cartas agora'], 'o áudio que saiu não se repete');
  },
  async discoAtrasado() {
    const x = boot(); x.run(FUNIL); await sleep(); x.box.lost = true; await x.pass(61); await x.pass(61); assert.equal(x.sent.length, 3); // as últimas gravações não chegaram ao disco
    const y = x.cut(5); await sleep(); await y.pass(95); assert.deepEqual(y.sent, [], 'nada em dobro'); assert(y.jobs[0].wait); y.msg('2'); await sleep(); await y.pass(61); assert.deepEqual(y.sent, ['audio15.8']);
  },
  async semWhatsAppESemInternet() {
    const x = boot(); x.run(FUNIL); await sleep();
    const y = x.cut(5, { cold: true }); await y.pass(200); assert.deepEqual(y.sent, []); assert.equal(y.jobs[0].state, 'running');
    Object.assign(y.w.ZF.ctx, { ready: true, injected: true, state: { online: false } }); y.box.blind = true; await sleep(); await y.pass(95); assert.deepEqual(y.sent, [], 'sem ler a conversa não envia');
    y.box.blind = false; await y.pass(11); assert.deepEqual(y.sent, [], 'sem internet não envia'); y.w.ZF.ctx.state.online = true; await y.pass(3); assert.deepEqual(y.sent, ['audio5.4']);
  },
  async voceAssumiu() {
    const x = boot(); x.run(FUNIL); await sleep(); x.chat.push({ id: 'true_55@lid_zz', t: x.box.now / 1000, type: 'chat', body: 'Oi, sou eu mesma' });
    const y = x.cut(60); await sleep(); await y.pass(95); assert.deepEqual(y.sent, []); assert.equal(y.jobs[0].state, 'error'); await sleep();
    const z = y.cut(60); await sleep(); assert.equal(z.jobs[0].state, 'error', 'o aviso continua no painel'); z.w.ZF.runner.retry(z.jobs[0]); await sleep(); assert.deepEqual(z.sent, ['audio5.4'], 'continua ao clicar');
  },
  async muitoTempo() { const x = boot(); x.run(FUNIL); await sleep(); const y = x.cut(13 * 3600); await sleep(); await y.pass(95); assert.deepEqual(y.sent, []); assert.match(y.jobs[0].error, /12 h/); },
  async paradoNaoVolta() { const x = boot(); const j = x.run(FUNIL); await sleep(); x.w.ZF.runner.stop(j); const y = x.cut(1); await sleep(); assert.equal(y.jobs.length, 0); },
  async atrasoDoGatilho() {
    const x = boot(); x.w.ZF.runner.start({ id: 'f', name: 'F', steps: FUNIL }, { id: ID }, {}, 30); await sleep(); assert.equal(x.sent.length, 0);
    x.chat.push({ body: 'olá', t: 1 }); const y = x.cut(5); await sleep(); await y.pass(95); assert.deepEqual(y.sent, ['Olá, tudo bem consigo?']);
  },
  async cortadosPelaVersaoAntiga() {
    const now = Date.parse('2026-01-15T12:00:00Z'), t = now / 1000 - 1800, me = (n, o) => Object.assign({ id: 'true_55@lid_' + n, t: t + n * 60 }, o);
    const chat = () => [{ body: 'oi', t }, me(1, { type: 'chat', body: 'Olá Ana, tudo bem consigo?' }), me(2, { type: 'ptt', body: '', dur: 5 }), me(3, { type: 'chat', body: 'Escolha três cartas agora' }), me(8, { type: 'chat', body: '?' }), { body: '3', t: t + 500 }, me(9, { type: 'ptt', body: '', dur: 16 })];
    const db = () => ({ zf_settings: { presence: false }, zf_entered: { [ID]: { t: t * 1000, f: { f: t * 1000 } }, 'p:55': { t: 1, f: { f: t * 1000 } } }, zf_funnels: [{ id: 'f', name: 'F', steps: FUNIL }] });
    let x = boot(db(), chat(), { now }); await sleep(); await x.pass(95); assert.deepEqual(x.sent, [], 'não envia sozinho'); assert(x.db.zf_rescued); assert.match(x.jobs[0].error, /etapa 4 de 6/); x.w.ZF.runner.retry(x.jobs[0]); await sleep(); assert.deepEqual(x.sent, ['audio16.6']);
    x = boot(db(), chat().concat(me(10, { type: 'ptt', dur: 17 }), me(11, { type: 'chat', body: 'Fim da leitura' })), { now }); await sleep(); assert.equal(x.jobs.length, 0, 'terminado não volta');
  },
};
(async () => { let bad = 0; for (const [n, f] of Object.entries(cases)) await f().catch((e) => { bad++; console.error(n + ': ' + e.stack.split('\n').slice(0, 14).join('\n')); }); console.log(bad ? bad + ' falha(s)' : `queda: ${Object.keys(cases).length} ok`); process.exit(bad ? 1 : 0); })();
