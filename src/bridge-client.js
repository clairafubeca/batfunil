/* ZapFunil — cliente da ponte (lado isolado) */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const pending = new Map();
  let seq = 0;

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__zf !== 'res') return;
    const p = pending.get(d.id);
    if (!p) return;
    pending.delete(d.id);
    clearTimeout(p.t);
    d.ok ? p.res(d.result) : p.rej(new Error(d.error || 'Falha na ponte'));
  });

  function call(cmd, args = {}, { timeout = 15000, transfer = [] } = {}) {
    return new Promise((res, rej) => {
      const id = ++seq;
      const t = setTimeout(() => {
        pending.delete(id);
        rej(new Error('O WhatsApp não respondeu a tempo'));
      }, timeout);
      pending.set(id, { res, rej, t });
      window.postMessage({ __zf: 'req', id, cmd, args }, '*', transfer);
    });
  }

  ZF.bridge = { call };
})();
