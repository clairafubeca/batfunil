/* node tests/followup.js — follow-ups (runner.js + triggers.js + followup.js reais, WhatsApp simulado). */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const real = setTimeout, sleep = (ms = 15) => new Promise((r) => real(r, ms));
const H = 3600000, NOON = Date.parse('2026-01-15T12:00:00Z'); // meio-dia em Lisboa
const LEAD = { id: '351912345678@c.us', phone: '351912345678', title: 'Ana Sousa', given: 'Ana' };

async function boot({ stage = {}, db, now = NOON } = {}) {
  const sent = [], on = [], box = { last: null, fail: '', now };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [box.now])); } static now() { return box.now; } }
  const step = (id, n, u, text) => ({ id, n, u, text, funnelId: '' });
  db = db || { zf_settings: { presence: false }, zf_triggers: { enabled: true, delayMin: 0, delayMax: 0, rules: [{ id: 'r', any: true, funnelId: 'F' }] }, zf_funnels: [{ id: 'F', name: 'Funil', steps: [{ type: 'text', text: 'funil', delay: 0 }] }],
    zf_followup: { stages: [Object.assign({ id: 's1', name: 'Preço', auto: true, then: '', steps: [step('a', 3, 'h', 'Oi {nome}, {saudacao}'), step('b', 1, 'd', 'dois')] }, stage), { id: 's2', name: 'Link', auto: false, then: 's1', steps: [step('c', 5, 'm', 'link')] }], leads: [] } };
  const w = { console: { warn() {} }, structuredClone, Date: D, Intl, setInterval() {}, setTimeout: (f, ms) => real(f, Math.min(ms, 5)), clearTimeout, addEventListener: (_, f) => on.push(f) };
  w.chrome = { storage: { local: { get: async () => structuredClone(db), set: async (o) => void Object.assign(db, JSON.parse(JSON.stringify(o))) } } };
  w.ZF = { store: { uid: () => 'j' + Math.random() }, dom: { available: () => false }, bridge: { call: async (c, a) => {
    if (c === 'lastMsg') return box.last;
    if (c === 'phone') return box.phone || '';
    if (c === 'send') { if (box.during) box.during(); if (box.fail) throw new Error(box.fail); sent.push(a.text); box.last = { mine: true, t: box.now / 1000 }; }
  } } };
  vm.createContext(w);
  const win = vm.runInContext('window = self = globalThis', w);
  for (const f of ['runner.js', 'triggers.js', 'followup.js']) vm.runInContext(src(f), w);
  Object.assign(w.ZF.ctx, { ready: true, injected: true });
  await sleep();
  const F = w.ZF.followup;
  return { w, F, db, sent, box, lead: () => F.db.leads[0],
    msg: (o) => on.forEach((f) => f({ source: win, data: Object.assign({ __zf: 'evt', type: 'msg', kind: 'chat', chatId: LEAD.id, phone: LEAD.phone, body: 'oi', t: box.now / 1000 }, o) })),
    after: async (h) => { box.now += h * H; await F.tick(); await sleep(); } };
}
const eq = (x, list, why = 'mensagens enviadas') => assert.deepStrictEqual(x.sent, list, why);

const cases = {
  async sequencia() {
    const x = await boot(); assert(x.F.add(LEAD, 's1')); assert.equal(x.F.add(LEAD, 's1'), null, 'não duplica o lead');
    await x.after(2); eq(x, [], 'antes do tempo');
    await x.after(1); eq(x, ['Oi Ana, Boa tarde'], 'no tempo, com variáveis');
    await x.after(0); eq(x, ['Oi Ana, Boa tarde'], 'não repete');
    await x.after(24); assert.equal(x.sent.length, 2); assert.equal(x.lead().st, 'done');
    await x.after(24); assert.equal(x.sent.length, 2, 'acabou');
  },
  async resposta() {
    const x = await boot(); x.F.add(LEAD, 's1'); await x.after(3);
    x.msg({ chatId: '99@lid' }); assert.equal(x.lead().st, 'replied', 'resposta pelo @lid');
    await sleep(60); await x.after(24); eq(x, ['Oi Ana, Boa tarde'], 'para e não dispara gatilho');
    x.F.resume(x.lead()); x.box.last = { mine: false, t: x.box.now / 1000 - 90 }; await x.after(24); assert.equal(x.sent.length, 2, 'retomar vale mesmo se a última mensagem é antiga do lead');
  },
  async respostaComPcDesligado() {
    const x = await boot(); x.F.add(LEAD, 's1'); await x.after(3);
    x.box.last = { mine: false, t: x.box.now / 1000 + 10 }; await x.after(24); assert.equal(x.sent.length, 1); assert.equal(x.lead().st, 'replied');
  },
  async parar() {
    const x = await boot(); x.F.add(LEAD, 's1'); x.msg({ body: 'PARAR.' }); assert.equal(x.lead().st, 'optout');
    x.F.move(x.lead(), 's1'); await x.after(24); eq(x, [], 'optout resiste à troca de etapa'); assert(await x.F.send(x.lead())); eq(x, [], 'nem à mão');
    const y = await boot(); y.F.add(LEAD, 's1'); y.box.fail = 'caiu'; y.box.during = () => y.msg({ body: 'sair' }); await y.after(3); assert.equal(y.lead().st, 'optout', 'pediu para sair durante um envio que falhou');
  },
  async atendenteFalou() {
    const x = await boot(); x.F.add(LEAD, 's1'); x.box.now += 2 * H; x.msg({ fromMe: true, phone: '' });
    await x.after(2); eq(x, [], 'conta da mensagem da atendente'); await x.after(1); assert.equal(x.sent.length, 1);
    const y = await boot(); y.F.add(LEAD, 's1'); y.box.last = { mine: true, t: (NOON + 2 * H) / 1000 }; await y.after(3); eq(y, [], 'também se foi com o PC desligado'); await y.after(2); assert.equal(y.sent.length, 1);
  },
  async horarioDeLisboa() {
    for (const [now, ok] of [['2026-01-15T08:59:00Z', 0], ['2026-01-15T09:00:00Z', 1], ['2026-07-15T08:00:00Z', 1], ['2026-07-15T18:59:00Z', 1], ['2026-07-15T19:00:00Z', 0]]) {
      const x = await boot({ now: Date.parse(now) - 3 * H }); x.F.add(LEAD, 's1'); await x.after(3); assert.equal(x.sent.length, ok, now);
    }
  },
  async manualEAvanco() {
    const x = await boot({ stage: { auto: false, then: 's2' } }); x.F.add(LEAD, 's1'); await x.after(48); eq(x, [], 'manual não envia sozinho');
    assert.equal(x.F.summary(), '1 para enviar'); assert.equal(await x.F.send(x.lead()), ''); await x.F.send(x.lead());
    assert.equal(x.lead().stage, 's2', 'vai para a próxima etapa'); await x.F.send(x.lead()); assert.equal(x.lead().st, 'done', 'não volta para trás: sem ciclo');
  },
  async falhas() {
    const x = await boot(); x.F.add(LEAD, 's1'); x.box.fail = 'sem rede'; await x.after(3);
    assert.deepStrictEqual([x.lead().st, x.lead().n], ['error', 0], 'falha certa: mantém a mensagem'); await x.after(24); assert.equal(x.lead().n, 0, 'não insiste sozinho');
    const y = await boot(); y.F.add(LEAD, 's1'); y.box.fail = 'Tempo esgotado ao enviar'; await y.after(3); assert.deepStrictEqual([y.lead().st, y.lead().n], ['error', 1], 'talvez tenha saído: não repete');
  },
  async reinicioEFila() {
    const x = await boot(); x.F.add(LEAD, 's1'); x.F.add({ id: '5511999999999@c.us', title: 'Beto', given: 'Beto' }, 's1'); await sleep();
    const y = await boot({ db: structuredClone(x.db), now: NOON + 48 * H }); await y.F.tick(); assert.equal(y.sent.length, 1, '1 por vez'); y.box.last = null; await y.F.tick(); assert.equal(y.sent.length, 2); await y.F.tick(); assert.equal(y.sent.length, 2, 'atraso não acumula');
  },
  async etapaVaziaEFunil() {
    const x = await boot({ stage: { steps: [{ id: 'a', n: 1, u: 'h', text: ' ', funnelId: '' }] } }); x.F.add(LEAD, 's1'); await x.after(3); eq(x, []); assert.equal(x.F.dueAt(x.lead()), null);
    const y = await boot({ stage: { steps: [{ id: 'a', n: 1, u: 'h', text: '', funnelId: 'F' }] } }); y.F.add(LEAD, 's1'); await y.after(3); await sleep(60); eq(y, ['funil']); await sleep(20); assert(!Object.keys(y.db.zf_rmk || {}).length, 'não entra no remarketing');
  },
  async funilQueFalha() {
    const x = await boot({ stage: { steps: [{ id: 'a', n: 1, u: 'h', text: '', funnelId: 'F' }] } }); x.F.add(LEAD, 's1'); x.box.fail = 'Tempo esgotado ao enviar'; await x.after(3); await sleep(60);
    assert.equal(x.lead().st, 'error'); assert.match(x.lead().err, /funil parou/); x.box.fail = ''; x.w.ZF.runner.retry(x.w.ZF.runner.jobs[0]); await sleep(60); assert.equal(x.lead().st, 'done', 'tentar de novo limpa o erro');
  },
  async semTelefone() {
    const L = { id: '777@lid', title: 'Rita', given: 'Rita' };
    const x = await boot(); x.F.add(L, 's1'); await x.after(3); eq(x, [], 'sem número não envia sozinho'); assert.equal(await x.F.send(x.lead()), '', 'à mão pode');
    const y = await boot({ now: Date.parse('2026-01-15T18:00:00Z') }); y.box.phone = LEAD.phone; y.F.add(L, 's1'); await sleep(); assert.equal(y.lead().phone, LEAD.phone); await y.after(3); eq(y, [], '21h em Lisboa');
  },
  async manualConfereResposta() {
    const x = await boot({ stage: { auto: false } }); x.F.add(LEAD, 's1'); x.box.last = { mine: false, t: NOON / 1000 + 60, body: 'Parar' }; x.box.now += 3 * H;
    assert.match(await x.F.send(x.lead()), /já respondeu/); eq(x, []); assert.equal(x.lead().st, 'optout', 'PARAR com o PC desligado');
  },
  async backup() {
    const x = await boot(); vm.runInContext(src('store.js'), x.w); x.F.add(LEAD, 's1'); await sleep(); const old = JSON.stringify({ app: 'zapfunil', funnels: [], extra: { zf_followup: Object.assign({}, x.db.zf_followup, { leads: [...x.db.zf_followup.leads, { id: 'b@c.us', phone: '', st: 'on' }] }) } });
    x.msg({ body: 'sair' }); await sleep(); await x.w.ZF.store.importAll(old);
    assert.deepStrictEqual(x.db.zf_followup.leads.map((l) => l.st), ['optout', 'paused']);
  },
};
Promise.all(Object.entries(cases).map(([n, f]) => f().then(() => null, (e) => `${n}: ${e.stack}`))).then((r) => {
  const bad = r.filter(Boolean); bad.forEach((e) => console.error(e)); console.log(bad.length ? `${bad.length} falha(s)` : `follow-up: ${r.length} ok`); process.exit(bad.length ? 1 : 0);
});
