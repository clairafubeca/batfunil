/* node tests/conjuge.js — leitura do nome do cônjuge nas mensagens do lead (vars.js real). */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const w = { chrome: { storage: { local: { get: async () => ({}), set: async () => {} } } }, addEventListener() {}, console, setTimeout, clearTimeout };
vm.createContext(w); vm.runInContext('window = self = globalThis', w);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/vars.js'), 'utf8'), w);
// cada caso: mensagens do lead (uma string ou várias) -> nome esperado
const C = [
  ['Maria Silva\n12/03/1980\nCarlos Souza', 'Carlos Souza'],
  ['Maria Silva 12/03/1980 Carlos Souza', 'Carlos Souza'],
  [['Maria Silva', '12/03/1980', 'Carlos'], 'Carlos'],
  [['maria silva 12-3-80', 'carlos alberto de souza'], 'Carlos Alberto de Souza'],
  [['Oi', 'Quero saber se ele volta', 'Maria Silva', '12/03/1980', 'Carlos Souza', 'Obrigada', 'Lisboa'], 'Carlos Souza'],
  ['Maria Inês Fontoura Vale 14/03/1987\nTiago Miguel Serrano Pires 02-11-1984', 'Tiago Miguel Serrano Pires'],
  ['Meu nome é Jéssica Andrade Lopes, nasci 22/07/1995\nEle é Wellington, 10 de janeiro de 1990', 'Wellington'],
  ['Carla Sofia Rua Monteiro\n5/9/1979\nele chama se Paulo Casas 17/12/1975', 'Paulo Casas'],
  ['Vera 23-08-90\nTiago 5-1-88', 'Tiago'],
  ['O meu nome é Carla Sofia, nasci a 14/03/1981. Ele é o Rui Miguel, 02/11/1978', 'Rui Miguel'],
  ['Sónia Maria Trindade Lopes 14/03/1978\nele é Rui Miguel Antunes 02/11/1975', 'Rui Miguel Antunes'],
  ['Nome: Ana Reis\nData de nascimento: 01/02/1990\nEsposo: joão pedro', 'João Pedro'],
  ['Nome completo: Ana Reis\nNascimento: 01/02/1990\nNome do esposo: João Pedro 🙏', 'João Pedro'],
  ['ANA REIS\n01021990\nJOÃO D\'ÁVILA', 'João D\'Ávila'],
  ['Ana Reis 1 de maio de 1990, Pedro Lima', 'Pedro Lima'],
  [['Ana Reis 01/05/1990', 'Pedro Lima 03/04/1988', 'muito obrigada', 'fico no aguardo'], 'Pedro Lima'],
  ['Ana Reis\nPedro Lima\n01/05/1990', 'Pedro Lima'],
  ['o meu marido chama-se Rui', 'Rui'],
  [['João Reis', '01/05/1990', 'o nome dela é Ana Lima'], 'Ana Lima'],
  [['Oi', 'a consulta foi 10/02/2024', 'certo', 'ok', 'sim', 'Ana Reis 01/05/1990', 'Rui Lima', 'obrigada', 'o', 'nome dele é Tiago, meu filho'], 'Rui Lima'], // conversa longa: vale o trecho da data de nascimento
  // formatos comuns que a 2.15.0 recusava
  ['Ana Reis\nCarlos Souza', 'Carlos Souza'], [['Ana Reis', 'Carlos Souza'], 'Carlos Souza'], [['Ana', 'Carlos'], 'Carlos', 'Ana'], ['Ana Reis 12/03/1980 e Carlos Souza 05/06/1978', 'Carlos Souza'],
  ['Ana Reis\n12/03/1980\nEsposo Carlos Souza', 'Carlos Souza'], [['Ana Reis 12/03/1980', 'Meu marido Carlos Souza'], 'Carlos Souza'], ['Ana Reis\n12/03/1980\nCarlos Dias', 'Carlos Dias'],
  ['Ana Reis\n12/03\nCarlos Souza', 'Carlos Souza'], ['Ana Reis\n12-mar-1980\nCarlos', 'Carlos'], ['Ana Reis\n12,03,1980\nCarlos', 'Carlos'], ['12/03/1980\nCarlos Souza', '', 'Lena'], ['ana reis\ncarlos souza', 'Carlos Souza', 'Ana'], ['12/03/1980\nAna Reis\nCarlos', 'Carlos'], ['Ana Reis\n1980\nCarlos', 'Carlos'],
  ['Ana e Carlos\n12/03/1980', 'Carlos'], ['Ana Reis 12/03/1980 marido Carlos', 'Carlos'], ['Ana Reis 12/03/1980 Carlos Leão', 'Carlos Leão'], ['Boa noite Ana Reis\n12/03/1980\nCarlos', 'Carlos'],
  ['Meu nome Ana Reis\nData 12/03/1980\nEsposo é Carlos', 'Carlos'], ['Ana 12/3/80\nNome do meu marido Carlos Souza', 'Carlos Souza'], ['Ana Reis\n43 anos\nCarlos Souza', 'Carlos Souza'], ['Ana Reis 12/03/1980\nesposo carlos souza', 'Carlos Souza'],
  ['Maria Costa e Silva 12/03/1980', ''], ['12/03/1980\nAna Reis', '', 'Ana'], ['12/03/1980 Ana Reis', ''],
  // não pode inventar nome
  [['Ana', 'Comprei pão', 'Almocei'], '', 'Ana'], ['Rua das Flores 12, Porto, telefone 912345678', ''], ['uso grau faz uns 10 anos\nlonge e perto', ''], ['Corolla 2019/2020 preto, placa ABC1D23', ''], ['Moro em Lisboa faz 10 anos', ''],
  [['Ana', 'Ana Reis 01/05/1990'], ''], [['Ana Reis 01/05/1990', 'Ana'], ''], [['Ana', 'Ana Reis 01/05/1990', 'Rui'], 'Rui'],
  ['O nome dela é Patrícia, trabalha na farmácia', ''],
  ['Maria Silva\n12/03/1980', ''], [['Maria Silva 12/03/1980', 'Ok obrigada', 'Bom dia'], ''], ['nasci em 14/03/1968', ''],
  ['O meu é 19.08.1968 o dele não sei ao certo, só sei que é escorpião', ''], ['Sandra Pinto 12-09-88\nDele so sei o primeiro nome e que faz anos em junho', ''],
  ['Olá! Posso ter mais informações sobre isso?', ''], ['vou falar com meu marido e te aviso', ''], ['ele é casado', ''], ['meu marido me deixou', ''], ['é pro meu marido', ''],
  ['Ana Reis 01/05/1990\nele é Leão', ''], ['Ana Reis 01/05/1990\nmeu marido foi embora', ''], ['perdi muito dinheiro com o meu marido', ''], [['Ana Reis', '01/05/1990', 'Ana Reis'], ''],
];
let bad = 0;
for (const [m, want, given] of C) {
  const got = w.ZF.vars.parse([].concat(m).map((body, i) => ({ t: 1000 + i * 20, body })), given);
  if (got !== want) { bad++; console.error(`✘ ${JSON.stringify(m)}\n   veio "${got}", esperado "${want}"`); }
}
// nenhuma frase real de conversa comum pode virar nome sem data nem rótulo
for (const { t } of JSON.parse(fs.readFileSync(path.join(__dirname, 'alertas.json'), 'utf8'))) {
  const got = w.ZF.vars.parse([{ t: 1, body: t }]);
  if (got && !/\d.*\d/s.test(t)) { bad++; console.error(`✘ falso positivo: "${t}" -> "${got}"`); } else if (got) console.log(`   ${got}  <-  ${t.replace(/\n/g, ' / ').slice(0, 110)}`);
}
console.log(bad ? `${bad} falha(s)` : `cônjuge: ${C.length} ok`);
process.exit(bad ? 1 : 0);
