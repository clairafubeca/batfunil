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
  w.ZF = { store: { uid: () => 'j' + ++n }, dom: { available: () => false }, bridge: { call: async (c, a) => {
    if (c === 'lastIsMine') return box.mine;
    if (c === 'send') { if (a.text === '?' && failNudge) { sent.push('falhou'); throw new Error('x'); } sent.push(a.text); }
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
  await sleep(30); x.pass(6); await is(x, ['A', 'falhou'], '? falhou');
  assert.equal(j.state, 'running'); x.msg({}); await is(x, ['A', 'falhou', 'B'], 'continua sem repetir A');

  x = boot(); x.run({ wait: 'any', nudge: 5 }); await sleep(30);
  let y = boot(structuredClone(x.db)); await is(y, [], 'F5: não reenvia A');
  y.msg({}); await is(y, ['B'], 'F5: retoma'); assert.equal(y.db.zf_waiting.length, 0);
  y = boot(structuredClone(x.db)); y.box.mine = false; await sleep(30); y.pass(1);
  await is(y, ['B'], 'respondeu com o PC desligado: segue, sem ?');
  x.pass(6); await sleep(60); assert.equal(x.db.zf_waiting[0].wait.nudged, true);
  y = boot(structuredClone(x.db)); await sleep(30); y.pass(10); await is(y, [], 'F5 depois do ?: não manda outro');
  y = boot(structuredClone(x.db)); y.box.mine = false; await sleep(30); y.pass(1); await is(y, ['B'], 'F5 depois do ?: percebe a resposta');

  x = boot(); const k = x.run({ wait: 'any' }); await sleep(30); x.w.ZF.runner.stop(k); await sleep(30);
  assert.equal(k.state, 'stopped'); assert.equal(x.db.zf_waiting.length, 0);
  x = boot(); const c = x.run({ wait: 'any' }); await sleep(30); x.pass(49 * 60); await sleep(60); assert.equal(c.state, 'stopped');
  x = boot(); x.run({ wait: 'any' }, { test: true }); await is(x, ['A', 'B'], 'teste não espera');
  x = boot(); x.w.ZF.ctx.injected = false; assert.equal(x.run({ wait: 'any' }).state, 'error'); await is(x, [], 'sem WhatsApp: nada sai');
  assert.match(x.w.ZF.runner.validate({ steps: [{ type: 'text', text: 'A', wait: 'word', keywords: ' , ' }, { type: 'text', text: 'B' }] }), /etapa 1/);
  console.log('ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
