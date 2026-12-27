/* node tests/recebimento.js — login percebido tarde ainda liga o recebimento de mensagens (bridge-msgs.js real, WA-JS simulado). */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
let auth = false, tick, logins = 0, listeners = 0;
const loader = { isLoggedIn: false, setLoggedIn() { this.isLoggedIn = true; logins++; } };
const w = { setTimeout, clearInterval() { tick = null; }, setInterval: (f) => { tick = f; return 1; }, postMessage() {}, WPP: { isReady: true, loader, conn: { isAuthenticated: () => auth }, on: () => listeners++ } };
w.window = w;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/bridge-msgs.js'), 'utf8'), w);
tick(); assert.deepStrictEqual([logins, listeners], [0, 0], 'na tela de QR: continua tentando');
auth = true; tick(); assert.deepStrictEqual([logins, listeners, tick], [1, 1, null], 'logou: liga uma vez e para de tentar');
console.log('ok');
