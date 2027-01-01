/* node tests/plans.js — follow-ups programados por lead (runner, triggers, vars, followup, store e plans reais; WhatsApp simulado). */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const real = setTimeout, sleep = (ms = 25) => new Promise((r) => real(r, ms));
const H = 3600000, NOW = Date.parse('2026-01-15T03:00:00Z'); // madrugada: o horário escolhido vale mesmo assim
const LEAD = { chatId: '351912345678@c.us', phone: '351912345678', name: 'Ana', given: 'Ana' };

async function boot(db = {}, now = NOW) {
  db.zf_settings = { presence: false };
  const sent = [], notes = [], on = [], box = { now, msgs: [], fail: '' };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [box.now])); } static now() { return box.now; } }
  const w = { console: { warn() {} }, structuredClone, Date: D, Intl, crypto: require('crypto').webcrypto, Blob, atob, setInterval() {}, setTimeout: (f, ms) => real(f, Math.min(ms, 5)), clearTimeout, addEventListener: (_, f) => on.push(f) };
  w.chrome = { runtime: { onMessage: { addListener() {} } }, storage: { local: { get: async (k) => structuredClone(k === null ? db : Object.fromEntries([].concat(k).filter((x) => x in db).map((x) => [x, db[x]]))), set: async (o) => void Object.assign(db, JSON.parse(JSON.stringify(o))), remove: async (k) => [].concat(k).forEach((x) => delete db[x]) } } };
  w.FileReader = class { async readAsDataURL(b) { this.result = 'data:x;base64,' + Buffer.from(await b.arrayBuffer()).toString('base64'); this.onload(); } };
  w.ZF = { dom: { available: () => false }, remote: { note: (e) => notes.push(JSON.parse(JSON.stringify(e))), tagged: () => false }, bridge: { call: async (c, a) => {
    if (c === 'leadMsgs') { if (box.down) throw new Error('fora'); return box.msgs; }
    if (c === 'send') { if (box.fail) throw new Error(box.fail); sent.push(a.kind === 'text' ? a.text : a.kind + ':' + (a.caption || '')); }
    if (c === 'lastIsMine') return true;
  } } };
  vm.createContext(w);
  const win = vm.runInContext('window = self = globalThis', w);
  for (const f of ['store.js', 'runner.js', 'vars.js', 'triggers.js', 'followup.js', 'plans.js']) vm.runInContext(src(f), w);
  w.ZF.media = { attach: async (type, blob, name) => { const id = 'up' + blob.size; await w.ZF.store.putMedia(id, blob); return { id, name }; } };
  Object.assign(w.ZF.ctx, { ready: true, injected: true });
  await sleep();
  const P = w.ZF.plans;
  return { w, P, db, sent, notes, box, st: (id = 'p1') => (P.db.find((p) => p.id === id) || {}).st,
    put: (o) => P.put(Object.assign({ id: 'p1', at: box.now + H, made: box.now, stopOnReply: true, steps: [{ id: 's', type: 'text', text: 'Oi {nome}, e {conjuge|ele}?' }] }, LEAD, o)),
    msg: (body, o) => { const m = { t: Math.floor(box.now / 1000), body }; box.msgs.push(m); on.forEach((f) => f({ source: win, data: Object.assign({ __zf: 'evt', type: 'msg', kind: 'chat', chatId: LEAD.chatId, phone: LEAD.phone }, m, o) })); },
    after: async (h) => { box.now += h * H; await P.tick(); await sleep(40); } };
}

const cases = {
  async naHoraEComChaves() {
    const x = await boot(); x.msg('Ana Reis\n01/02/1990\nPedro Lima'); await sleep(); assert.equal(x.w.ZF.vars.get(LEAD.chatId), 'Pedro Lima', 'nome lido sozinho');
    x.box.now += 60000; await x.put(); await x.after(0.9); assert.deepEqual(x.sent, []); await x.after(0.2); assert.deepEqual(x.sent, ['Oi Ana, e Pedro?']); assert.equal(x.st(), 'done');
    await x.after(1); assert.equal(x.sent.length, 1); await assert.rejects(x.put(), /já foi enviado/); assert(!Object.keys(x.db.zf_rmk || {}).length, 'não entra no remarketing');
    const e = x.notes.filter((n) => n.k === 'fu').pop(); assert.equal(e.plans[0].st, 'done'); assert.equal(e.conjuge, 'Pedro Lima');
  },
  async chaveEditadaNaoMuda() {
    const x = await boot(); x.w.ZF.vars.set(LEAD.chatId, LEAD.phone, 'Zé', true); x.msg('Ana Reis\n01/02/1990\nPedro Lima'); await sleep(); assert.equal(x.w.ZF.vars.get('9@lid', LEAD.phone), 'Zé', 'vale pelo telefone também');
    x.w.ZF.vars.set(LEAD.chatId, LEAD.phone, '', true); x.msg('oi'); await sleep(); await x.put(); await x.after(1); assert.deepEqual(x.sent, ['Oi Ana, e ele?'], 'apagado à mão continua apagado');
  },
  async respondeu() {
    const x = await boot(); x.msg('antes'); await x.put(); x.box.now += 60000; x.msg('oi', { chatId: '9@lid' }); assert.equal(x.st(), 'replied'); await x.after(1); assert.deepEqual(x.sent, []);
    const y = await boot(); y.msg('antes'); await y.put(); y.box.msgs.push({ t: NOW / 1000 + 90, body: 'com o PC desligado' }); await y.after(1); assert.equal(y.st(), 'replied');
    const z = await boot(); await z.put({ stopOnReply: false }); z.box.now += 60000; z.msg('oi'); await z.after(1); assert.equal(z.sent.length, 1, 'opção desligada: envia');
    const k = await boot(); await k.put({ stopOnReply: false }); k.msg('Parar'); await k.after(1); assert.equal(k.st(), 'optout'); assert.equal(k.sent.length, 0);
  },
  async programadoComWhatsAppCarregando() {
    const x = await boot(); x.box.msgs.push({ t: NOW / 1000 - 86400, body: 'mensagem antiga' }); x.box.down = true; await x.put(); x.box.down = false; await x.after(1); assert.equal(x.sent.length, 1, 'mensagem antiga não conta como resposta');
    const y = await boot(); y.box.down = true; await y.put(); y.box.down = false; y.box.msgs.push({ t: NOW / 1000 + 60, body: 'nova' }); await y.after(1); assert.equal(y.st(), 'replied');
  },
  async bloqueiaGatilho() { const x = await boot(); await x.put(); assert(x.w.ZF.followup.has('9@lid', LEAD.phone)); },
  async durFunilEsperando() {
    const x = await boot(); await x.put(); x.w.ZF.runner.start({ id: 'f', name: 'F', steps: [{ type: 'text', text: 'A', wait: 'any', nudges: [] }, { type: 'text', text: 'B' }] }, { id: LEAD.chatId, phone: LEAD.phone }, {});
    await sleep(40); await x.after(1); assert.deepEqual(x.sent, ['A', 'Oi Ana, e ele?'], 'sai mesmo com um funil esperando resposta');
    assert.equal(x.w.ZF.runner.start({ id: 'g', name: 'G', steps: [{ type: 'text', text: 'C' }] }, { id: LEAD.chatId }, {}), null, 'outro funil continua bloqueado');
  },
  async falhas() {
    const x = await boot(); await x.put(); x.box.down = true; await x.after(1); assert.equal(x.st(), 'on', 'sem conferir a conversa não envia'); x.box.down = false; x.box.fail = 'Tempo esgotado ao enviar'; await x.after(0); assert.equal(x.st(), 'error');
    x.box.fail = ''; await x.after(1); assert.equal(x.sent.length, 0, 'não repete sozinho'); await x.put({ at: x.box.now + H, made: x.box.now }); assert.equal(x.w.ZF.runner.jobs.length, 0); await x.after(1); assert.equal(x.sent.length, 1, 'reprogramado');
    const y = await boot(); await y.put(); await y.after(14); assert.equal(y.st(), 'late'); assert.equal(y.sent.length, 0);
    const z = await boot({ zf_plans: [Object.assign({ id: 'p1', st: 'sending', at: NOW, steps: [] }, LEAD)] }); assert.equal(z.st(), 'error', 'F5 no meio do envio'); await z.after(1); assert.equal(z.sent.length, 0);
  },
  async umPorVezEReinicio() {
    const x = await boot(); await x.put(); await x.put({ id: 'p2', chatId: '5511@c.us', phone: '5511' }); const y = await boot(structuredClone(x.db), NOW + 2 * H);
    await y.P.tick(); await sleep(40); assert.equal(y.sent.length, 1); await y.P.tick(); await sleep(40); assert.equal(y.sent.length, 2);
  },
  async painel() {
    const x = await boot(), file = new Blob(['abc']), cmd = { id: 'c1', t: NOW, op: 'save', ...LEAD, plan: { id: 'p1', at: NOW + H, stopOnReply: false, steps: [{ id: 'i', type: 'image', text: 'foto', delay: 0, up: { id: 'u', n: 1, name: 'f.jpg', mime: 'image/jpeg' } }] } };
    await assert.rejects(x.P.apply(cmd, async () => { throw new Error('rede'); })); assert.equal(x.P.db.length, 0, 'sem rede: fica para depois');
    await x.P.apply(cmd, async () => file); await x.P.apply(cmd, async () => assert.fail('já aplicado')); assert.equal(x.P.db.length, 1);
    await x.P.apply({ ...cmd, id: 'c2', plan: { ...cmd.plan, steps: [{ id: 'i', type: 'image', text: 'outra legenda', delay: 0 }] } }); assert.equal(x.P.db[0].steps[0].media.id, 'up3', 'editar a legenda mantém o arquivo do PC');
    const f = x.w.ZF.store; await f.gc([]); const y = await boot(structuredClone(x.db)); await y.w.ZF.store.gc([]); assert('zf_m_up3' in y.db, 'a limpeza não apaga o arquivo programado');
    const bk = JSON.parse(await y.w.ZF.store.exportAll([{ steps: [{ nudges: [{ media: { id: 'up3' } }] }] }])); assert(bk.media.up3 && bk.extra.zf_plans.length === 1); await y.w.ZF.store.importAll(JSON.stringify(bk)); assert.equal(y.db.zf_plans[0].st, 'paused', 'backup não dispara sozinho');
    await x.after(1); assert.deepEqual(x.sent, ['image:outra legenda']);
    await x.P.apply({ ...cmd, id: 'c3', plan: { ...cmd.plan, id: 'p3', steps: [{ id: 'z', type: 'image', text: '', up: { id: 'u' } }] } }, async () => null); assert.equal(x.st('p3'), 'error'); assert.match(x.P.db.find((p) => p.id === 'p3').err, /expirou/);
    await x.P.apply({ id: 'c4', op: 'del', planId: 'p3', ...LEAD }); assert.equal(x.st('p3'), undefined); await x.P.apply({ id: 'c5', op: 'var', v: 'Rui', ...LEAD }); assert.equal(x.w.ZF.vars.get(LEAD.chatId), 'Rui');
  },
  async disparoAutomatico() {
    const T = NOW + 10 * H, x = await boot({}, T), S = x.w.ZF.store, ent = async () => (await S.load()).funnels.find((f) => f.name === 'Entrega');
    x.db.zf_funnels = [{ id: 'f1', name: 'Antigo', steps: [] }]; const a = (await S.load()).funnels, b = (await S.load()).funnels;
    assert.deepEqual(a.map((f) => f.name), ['Antigo', 'Entrega', 'Upsell'], 'entram no fim, sem mexer nos funis'); assert.deepEqual(b.map((f) => f.id), a.map((f) => f.id), 'uma vez só');
    await assert.rejects(x.P.flow(a[1], LEAD), /não tem etapas/);
    const d = new Date(T - 60000), hh = `${d.getHours()}:${d.getMinutes()}`; assert.equal(x.P.atOf({ d: 0, h: hh }), T - 60000 + 24 * H, 'hora que já passou: amanhã'); assert.equal(x.P.atOf({ d: 2, h: hh }), T - 60000 + 48 * H);
    const f = a[1]; f.when = { d: 1, h: hh, stop: false }; await S.putMedia('foto', new Blob(['abc']));
    f.steps = [{ id: 's', type: 'text', text: 'Chegou, {nome}?', delay: 0, wait: 'any', nudges: [{ id: 'n', n: 1, u: 'd', type: 'text', text: '?' }] }, { id: 't', type: 'image', text: 'guia', media: { id: 'foto', name: 'f.jpg' } }];
    await S.saveFunnels(a); const r = await Promise.allSettled([x.P.flow(f, LEAD), x.P.flow(f, LEAD)]); assert.deepEqual(r.map((y) => y.status).sort(), ['fulfilled', 'rejected'], 'toque duplo programa uma vez'); assert.equal(x.P.db.length, 1);
    const p = x.P.db[0]; assert(p.steps[0].id !== 's' && p.steps[0].nudges[0].id !== 'n' && p.steps[0].wait === 'any' && p.steps[1].media.id === 'foto'); f.steps[0].text = 'mudou';
    x.box.now += 60000; x.msg('obrigada'); assert.equal(p.st, 'on', 'resposta antes da data não cancela a entrega');
    await x.P.apply({ id: 'e1', t: T, op: 'save', ...LEAD, plan: { id: p.id, at: p.at, stopOnReply: false, steps: p.steps.map(({ id, type, text, delay }) => ({ id, type, text, delay })) } }); const q = x.P.db[0]; assert(q.flow === f.id && q.title === 'Entrega' && q.steps[0].wait === 'any' && q.steps[1].media, 'editar no painel mantém o fluxo');
    x.box.now = q.at; await x.P.tick(); await sleep(60); assert.deepEqual(x.sent, ['Chegou, Ana?'], 'espera a resposta entre as etapas'); assert.equal(x.w.ZF.runner.jobs[0].funnelName, 'Entrega');
    x.box.now += 1000; x.msg('sim'); await sleep(200); assert.deepEqual(x.sent, ['Chegou, Ana?', 'image:guia']); assert.equal(q.st, 'done');
    // painel
    const c = { id: 'c1', t: x.box.now, op: 'flow', planId: 'plano01', funnelId: f.id, title: 'Entrega', at: x.box.now + H, ...LEAD }; await x.P.apply(c); await x.P.apply(c); assert.equal(x.st('plano01'), 'on'); assert.equal(x.P.db.length, 2);
    await x.P.apply({ ...c, planId: 'plano02' }); assert.equal(x.st('plano02'), 'error'); assert.match(x.P.db.find((y) => y.id === 'plano02').err, /já está programado/);
    await x.P.apply({ ...c, planId: 'plano03', funnelId: 'sumiu' }); await x.P.apply({ ...c, planId: 'plano04', funnelId: a[2].id }); for (const id of ['plano03', 'plano04']) { assert.equal(x.st(id), 'error'); assert.equal(x.P.db.find((y) => y.id === id).steps.length, 1); }
  },
  async regrasDeData() {
    const T = new Date(2026, 0, 15, 10, 0).getTime(), x = await boot({}, T), w = (o) => ({ d: 1, h: '09:00', stop: false, ...o }), at = (...a) => new Date(2026, 0, ...a).getTime(); // quinta, 10h
    const html = path.join(__dirname, '../../batzap/public/index.html'), m = fs.existsSync(html) && fs.readFileSync(html, 'utf8').match(/function flowAt\(w\) \{[\s\S]*?\n\}/);
    const both = m ? [x.P.atOf, vm.runInContext(`(${m[0]})`, x.w)] : [x.P.atOf]; // o painel calcula a mesma hora
    for (const [o, want] of [[{}, at(16, 9)], [{ m: 'd', d: 0 }, at(16, 9)], [{ m: 'min', n: 30 }, T + H / 2], [{ m: 'hora', n: 3 }, T + 3 * H], [{ m: 'sem', wd: 1 }, at(19, 9)], [{ m: 'sem', wd: 4 }, at(22, 9)], [{ m: 'sem', wd: 4, h: '11:30' }, at(15, 11, 30)], [{ m: 'data', dt: '2026-01-31', h: '18:45' }, at(31, 18, 45)], [{ m: 'data', dt: '2026-01-10' }, at(10, 9)]]) for (const f of both) assert.equal(f(w(o)), want, JSON.stringify(o));
    const f = { id: 'fx', name: 'X', when: w({ m: 'data', dt: '2026-01-10' }), steps: [{ id: 's', type: 'text', text: 'oi', delay: 0 }] };
    await assert.rejects(x.P.flow(f, LEAD), /já passou/); assert.equal(x.P.db.length, 0, 'data passada não sai na hora');
    x.db.zf_funnels = [f]; const c = { id: 'c1', t: T, op: 'flow', planId: 'plano01', funnelId: 'fx', title: 'X', at: T + 5 * H, stop: true, ...LEAD }; await x.P.apply(c); assert.equal(x.P.db[0].at, T + 5 * H); assert.equal(x.P.db[0].stopOnReply, true, 'escolha do celular vale mais que a do fluxo');
    await x.P.apply({ ...c, planId: 'plano02', stop: undefined, chatId: '5511@c.us', phone: '5511' }); assert.equal(x.P.db[1].stopOnReply, false, 'painel antigo: vale a do fluxo');
  },
  async limpeza() { const x = await boot({ zf_m_velho: { d: 'data:,', t: '' } }); await x.w.ZF.store.gc([]); assert(!('zf_m_velho' in x.db), 'arquivo sem uso é apagado'); },
};
Promise.all(Object.entries(cases).map(([n, f]) => f().then(() => null, (e) => `${n}: ${e.stack}`))).then((r) => {
  const bad = r.filter(Boolean); bad.forEach((e) => console.error(e)); console.log(bad.length ? `${bad.length} falha(s)` : `programados: ${r.length} ok`); process.exit(bad.length ? 1 : 0);
});
