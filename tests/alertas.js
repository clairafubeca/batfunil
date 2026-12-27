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
const kinds = (t) => [...new Set(w.ZF.alerts.classify(t).map((h) => (h.k === 'atraso' ? 'entrega' : h.k)))].sort().join('+');
const say = async (body, o) => { on.forEach((f) => f({ source: win, data: Object.assign({ __zf: 'evt', type: 'msg', kind: 'chat', chatId: '1@lid', phone: '351910000000', given: 'Maria', body, t: now / 1000 }, o) })); timers.splice(0).forEach((f) => f && f()); await new Promise((r) => setImmediate(r)); };

(async () => {
  const bad = JSON.parse(fs.readFileSync(path.join(__dirname, 'alertas.json'), 'utf8')).filter((x) => kinds(x.t) !== [...x.r].sort().join('+'));
  assert.deepStrictEqual(bad.map((x) => `${x.t} => ${kinds(x.t)}`), []);
  await say('Oi, quero a leitura grátis');
  assert.deepStrictEqual([sent, tags], [[], []], 'lead que acabou de chegar: nem aviso, nem etiqueta');
  await say('vou pensar'); assert.deepStrictEqual([sent.length, tags], [0, ['Objeção: Indecisão']], 'só etiqueta');
  await say('manda o link do pagamento');
  assert.equal(sent[0], '*Maria* quer comprar\n“manda o link do pagamento”\nwa.me/351910000000');
  await say('manda o iban'); assert.equal(sent.length, 1, 'mesmo assunto: não repete');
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
