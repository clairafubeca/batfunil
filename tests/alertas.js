/* node tests/alertas.js — leitura automática das conversas (alerts.js real) contra mensagens fictícias rotuladas em alertas.json. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const on = [], sent = [], tags = [], timers = [], db = {}; let fail = '';
let now = Date.now();
class D extends Date { static now() { return now; } }
const w = { Date: D, setTimeout: (f) => timers.push(f), clearTimeout: (i) => { if (i) timers[i - 1] = null; }, addEventListener: (_, f) => on.push(f) };
w.window = w.self = w;
w.ZF = { diag: {}, remote: { tag: (t, n) => tags.push(n) }, bridge: { call: async (_, a) => { if (fail) throw new Error(fail); sent.push(a.text); } } };
w.chrome = { storage: { local: { get: async () => ({}), set: async (o) => void Object.assign(db, o) } } };
vm.createContext(w); const win = vm.runInContext('window = self = globalThis', w);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/alerts.js'), 'utf8'), w);
const kinds = (t) => [...new Set(w.ZF.alerts.classify(t).map((h) => ({ atraso: 'entrega', dados: 'compra' }[h.k] || h.k)))].sort().join('+');
const say = async (body, o) => { on.forEach((f) => f({ source: win, data: Object.assign({ __zf: 'evt', type: 'msg', kind: 'chat', chatId: '1@lid', phone: '351910000000', given: 'Maria', body, t: now / 1000 }, o) })); timers.splice(0).forEach((f) => f && f()); await new Promise((r) => setImmediate(r)); };

(async () => {
  const bad = JSON.parse(fs.readFileSync(path.join(__dirname, 'alertas.json'), 'utf8')).filter((x) => kinds(x.t) !== [...x.r].sort().join('+'));
  assert.deepStrictEqual(bad.map((x) => `${x.t} => ${kinds(x.t)}`), []);
  await say('Oi, quero a leitura grátis');
  assert.deepStrictEqual([sent, tags], [[], []], 'lead que acabou de chegar: nem aviso, nem etiqueta');
  await say('vou pensar'); assert.deepStrictEqual([sent.length, tags], [0, ['Objeção: Indecisão']], 'só etiqueta');
  await say('manda o link do pagamento');
  assert.equal(sent[0], '*Maria* quer comprar\n“manda o link do pagamento”\nwa.me/351910000000');
  await say('quero comprar'); assert.equal(sent.length, 1, 'mesmo assunto: não repete');
  for (const t of ['mby', 'mbway', 'MB Way', 'mb-way?', 'mb', 'Multibanco', 'multi banco', 'dados multibanco', 'dados do multibanco pfv', 'ent e ref', 'Ent. e Ref.', 'ent/ref', 'ref e ent', 'ent', 'Ent?', 'entidade e referência', 'a referência?', 'manda a ref', 'ent 12345 ref 123 456 789', 'iban', 'nib?', 'dados para pagamento', 'Não consigo pagar por aqui, só por multibanco', 'não tenho mbway', 'posso pagar por mbway e saber se ele volta?'])
    assert.deepEqual([...w.ZF.alerts.classify(t).map((h) => h.k)], ['dados'], t);
  for (const t of ['ent o que ele sente por mim?', 'pode ser ent', 'ent tá bom', 'sinto uma entidade espiritual em casa', 'há uma entidade que me persegue', 'ele mandou-me dinheiro por mbway', 'rua das flores, ponto de referência o café', 'em referência ao meu ex', 'tou confiar em si, foi a única que me disse a verdade', 'tenho 2 filhos e um emprego no banco'])
    assert.deepEqual([...w.ZF.alerts.classify(t).map((h) => h.k)].filter((k) => k !== 'endereco'), [], t);
  assert.deepEqual([...w.ZF.alerts.classify('já paguei por multibanco').map((h) => h.k)], ['pagou']);
  await say('ent e ref'); assert.equal(sent[1], '*Maria* quer os dados para pagar\n“ent e ref”\nwa.me/351910000000', 'pedir os dados depois de "quero" avisa de novo'); sent.pop();
  now += 13 * 3600000; await say('manda o iban'); assert.equal(sent.length, 2, 'depois de 12 h avisa de novo');
  assert.ok(Object.keys(db.zf_alerts).length, 'grava o que já avisou: F5 não repete');
  await say('Rua Bahia 45', { chatId: '2@c.us', phone: '5528900000000' }); await say('Mudei, entrega na Rua Goias 90, cep 28020-000', { chatId: '2@c.us', phone: '5528900000000' });
  assert.equal(sent.length, 4, 'endereço corrigido avisa de novo'); assert.match(sent[3], /Goias 90, cep 28020-000/);
  fail = 'desconectado'; await say('já paguei', { chatId: '3@lid', phone: '' }); fail = ''; timers.splice(0).forEach((f) => f && f()); await new Promise((r) => setImmediate(r));
  assert.equal(sent[4], '*Maria* diz que já pagou\n“já paguei”', 'envio falhou: tenta de novo');
  fail = 'O WhatsApp não respondeu a tempo'; await say('já paguei', { chatId: '4@lid', phone: '' }); fail = ''; assert.equal(timers.length, 0, 'pode ter saído: não repete');
  assert.ok(w.ZF.alerts.isOwner({ fromMe: true, chatId: '9@lid', body: sent[4] }), 'eco do aviso não é conversa');
  console.log('ok');
})().catch((e) => { console.error(e.message); process.exit(1); });
