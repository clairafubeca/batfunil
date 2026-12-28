/* node tests/espera.js — espera por resposta entre etapas (runner.js + triggers.js reais, WhatsApp simulado). */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const real = setTimeout, sleep = (ms) => new Promise((r) => real(r, ms));

function boot(db = {}, failNudge = false) {
  const sent = [], on = [], box = { mine: true };
  let skew = 0;
  class D extends Date { static now() { return Date.now() + skew; } }
  const w = { console: { warn() {} }, structuredClone, Date: D, setInterval() {}, setTimeout: (f, ms) => real(f, Math.min(ms, 5)), clearTimeout, addEventListener: (_, f) => on.push(f) };
  w.window = w.self = w;
  w.chrome = { storage: { local: { get: async () => structuredClone(db), set: async (o) => void Object.assign(db, JSON.parse(JSON.stringify(o))) } } };
  let n = 0;
  w.ZF = { store: { uid: () => 'j' + ++n, getMedia: async () => ({ bytes: new Uint8Array(3), mime: 'image/png' }) }, dom: { available: () => false }, bridge: { call: async (c, a) => {
    if (c === 'lastIsMine') return box.mine;
    if (c === 'send') { if (box.before) box.before(a); if (a.kind !== 'text') return void sent.push(a.kind + ':' + a.caption); if (a.text === '?' && failNudge) { sent.push('falhou'); throw new Error('x'); } sent.push(a.text); }
  } } };
  vm.createContext(w);
  const win = vm.runInContext('window = self = globalThis', w);
  vm.runInContext(src('runner.js'), w);
  vm.runInContext(src('triggers.js'), w);
  Object.assign(w.ZF.ctx, { ready: true, injected: true });
  const msg = (o) => on.forEach((f) => f({ source: win, data: Object.assign({ __zf: 'evt', type: 'msg', kind: 'chat', chatId: '55@c.us', phone: '55', body: '', t: D.now() / 1000 }, o) }));
  const run = (step, target) => w.ZF.runner.start({ id: 'f', name: 'F', steps: [Object.assign({ type: 'text', text: 'A', delay: 0 }, step), { type: 'text', text: 'B' }] }, Object.assign({ id: '55@c.us' }, target), {});
  return { w, db, sent, msg, run, box, pass: (min) => (skew += min * 60000) };
}
const is = async (x, list, why) => { await sleep(80); assert.deepStrictEqual(x.sent, list, why); };

(async () => {
  let x = boot(); x.run({});
  await is(x, ['A', 'B'], 'sem a opção, segue pelo tempo');

  x = boot(); x.run({ wait: 'any', nudge: 5 });
  await is(x, ['A'], 'espera');
  x.msg({ fromMe: true }); x.msg({ kind: 'e2e_notification' }); x.msg({ chatId: '99@c.us', phone: '99' });
  await is(x, ['A'], 'ignora minhas mensagens, avisos e outros contatos');
  x.pass(6); await is(x, ['A', '?'], 'silêncio: manda ?');
  x.pass(60); await is(x, ['A', '?'], 'um ? só');
  x.msg({ kind: 'ptt', chatId: '123@lid' });
  await is(x, ['A', '?', 'B'], 'áudio pelo @lid com o mesmo telefone');

  x = boot(); x.run({ wait: 'word', keywords: 'Não, quero', nudge: 5 });
  await sleep(30); x.msg({ body: 'querosene?' }); x.pass(6);
  await is(x, ['A'], 'resposta errada: espera, sem ?');
  x.msg({ body: 'Eu QUERO!' }); await is(x, ['A', 'B'], 'palavra certa');

  x = boot({}, true); const j = x.run({ wait: 'any', nudge: 5 });
  await sleep(30); x.pass(6); await is(x, ['A', 'falhou', 'falhou'], '? falhou nas 2 tentativas'); assert.match(j.notes[0], /follow-up 1 não saiu/);
  assert.equal(j.state, 'running'); x.msg({}); await is(x, ['A', 'falhou', 'falhou', 'B'], 'continua sem repetir A');

  x = boot(); x.run({ wait: 'any', nudge: 5 }); await sleep(30);
  let y = boot(structuredClone(x.db)); await is(y, [], 'F5: não reenvia A');
  y.msg({}); await is(y, ['B'], 'F5: retoma'); assert.equal(y.db.zf_waiting.length, 0);
  y = boot(structuredClone(x.db)); y.box.mine = false; await sleep(30); y.pass(1);
  await is(y, ['B'], 'respondeu com o PC desligado: segue, sem ?');
  x.pass(6); await sleep(60); assert.equal(x.db.zf_waiting[0].wait.n, 1);
  y = boot(structuredClone(x.db)); await sleep(30); y.pass(10); await is(y, [], 'F5 depois do ?: não manda outro');
  y = boot(structuredClone(x.db)); y.box.mine = false; await sleep(30); y.pass(1); await is(y, ['B'], 'F5 depois do ?: percebe a resposta');

  x = boot(); const k = x.run({ wait: 'any' }); await sleep(30); x.w.ZF.runner.stop(k); await sleep(30);
  assert.equal(k.state, 'stopped'); assert.equal(x.db.zf_waiting.length, 0);
  x = boot(); const c = x.run({ wait: 'any' }); await sleep(30); x.pass(49 * 60); await sleep(60); assert.equal(c.state, 'stopped');
  x = boot(); x.run({ wait: 'any' }, { test: true }); await is(x, ['A', 'B'], 'teste não espera');
  x = boot(); x.w.ZF.ctx.injected = false; assert.equal(x.run({ wait: 'any' }).state, 'error'); await is(x, [], 'sem WhatsApp: nada sai');
  assert.match(x.w.ZF.runner.validate({ steps: [{ type: 'text', text: 'A', wait: 'word', keywords: ' , ' }, { type: 'text', text: 'B' }] }), /etapa 1/);

  // sequência personalizada: texto com chave, imagem e um além de 48 h
  const N = [{ id: 'a', n: 5, u: 'm', type: 'text', text: '?' }, { id: 'b', n: 30, u: 'm', type: 'text', text: '{nome}, vi algo sobre {conjuge|essa pessoa}' }, { id: 'c', n: 2, u: 'h', type: 'image', text: 'olha', media: { id: 'm', name: 'x.png' } }, { id: 'd', n: 3, u: 'd', type: 'text', text: 'fim' }];
  x = boot(); x.w.ZF.vars = { conjuge: () => 'Rui', scan: async () => {} }; let hours = false; x.w.ZF.followup = { inHours: () => hours };
  x.run({ wait: 'any', nudges: N }, { given: 'ana' }); await sleep(30);
  x.pass(6); await is(x, ['A', '?'], '1º'); x.pass(29); await is(x, ['A', '?'], 'o 2º conta a partir do 1º');
  x.pass(2); await is(x, ['A', '?', 'Ana, vi algo sobre Rui'], '2º com as chaves, a qualquer hora');
  x.pass(130); assert.equal(x.sent.length, 3, 'de 1 h em diante respeita o horário'); hours = true; await is(x, ['A', '?', 'Ana, vi algo sobre Rui', 'image:olha'], '3º é imagem');
  y = boot(structuredClone(x.db)); await sleep(30); y.pass(71 * 60); await is(y, [], 'F5 no meio: não repete'); y.pass(4 * 60); await is(y, ['fim'], '4º depois de 3 dias'); y.pass(47 * 60); await is(y, ['fim']); y.msg({}); await is(y, ['fim', 'B'], 'respondeu depois do último');
  x.msg({ body: 'oi' }); await sleep(80); assert.equal(x.sent[4], 'B'); x.pass(9999); await sleep(60); assert.equal(x.sent.length, 5, 'respondeu: nada mais sai');

  // responde enquanto o follow-up está digitando: não sai
  x = boot(); x.w.ZF.runner.start({ id: 'f', name: 'F', steps: [{ type: 'image', media: { id: 'm' }, text: 'A', wait: 'any', nudges: [N[0]] }, { type: 'text', text: 'B' }] }, { id: '55@c.us' }, {});
  await sleep(50); const jb = x.w.ZF.runner.jobs[0]; jb.settings.presence = true; x.pass(6); await sleep(12); assert.equal(x.sent.length, 1); x.msg({}); await sleep(60); assert(!x.sent.includes('?'), 'cancelado no meio da digitação');

  // a atendente falou: conta de novo
  x = boot(); x.run({ wait: 'any', nudges: [N[1]] }); await sleep(30); x.pass(20); x.msg({ fromMe: true }); x.pass(20); await is(x, ['A'], 'conta da mensagem da atendente'); x.pass(11); await sleep(60); assert.equal(x.sent.length, 2);
  // espera gravada pela versão 2.14
  const oldJob = { id: 'v', funnelName: 'F', target: { id: '55@c.us' }, steps: [{ type: 'text', text: 'A', wait: 'any', nudge: 5 }, { type: 'text', text: 'B' }], total: 2, index: 0, done: 1, settings: {}, state: 'running', wait: { since: Date.now(), nudgeAt: Date.now() - 1, nudged: true } };
  y = boot({ zf_waiting: [oldJob] }); await sleep(30); y.pass(30); await is(y, [], 'o "?" antigo já saiu'); y.msg({}); await is(y, ['B']);
  x = boot(); x.run({ wait: 'any', nudges: [] }); await sleep(30); x.pass(600); await is(x, ['A'], 'sem follow-up: só espera');
  assert.match(x.w.ZF.runner.validate({ steps: [{ type: 'text', text: 'A', wait: 'any', nudges: [{ type: 'image' }] }, { type: 'text', text: 'B' }] }), /follow-up 1 \(imagem\) está sem arquivo/);
  assert.equal(x.w.ZF.runner.fill('E o {conjuge|seu amor}, {nome|amiga}?', {}), 'E o seu amor, amiga?', 'alternativa quando não há nome');
  console.log('ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
