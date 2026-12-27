/* ZapFunil — persistência (chrome.storage.local). Mídias ficam em chaves separadas. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const K_FUNNELS = 'zf_funnels';
  const K_SETTINGS = 'zf_settings';
  const MEDIA = 'zf_m_';

  const uid = () => (crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14));
  const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#ff453a', '#64d2ff'];

  const DEFAULT_SETTINGS = { presence: true, jitter: true, confirm: false, shortcuts: true, audioFile: true, onboarded: false };

  const defaultFunnels = () =>
    [1, 2, 3].map((n) => ({ id: uid(), name: 'Funil ' + n, color: COLORS[n - 1], steps: [] }));

  const blobToDataURL = (blob) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });

  function dataURLToBytes(url) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  const store = {
    uid,
    COLORS,
    defaultFunnels,

    async load() {
      const r = await chrome.storage.local.get([K_FUNNELS, K_SETTINGS]);
      let funnels = Array.isArray(r[K_FUNNELS]) && r[K_FUNNELS].length ? r[K_FUNNELS] : null;
      const fresh = !funnels;
      if (!funnels) funnels = defaultFunnels();
      const settings = Object.assign({}, DEFAULT_SETTINGS, r[K_SETTINGS] || {});
      if (fresh) await chrome.storage.local.set({ [K_FUNNELS]: funnels });
      return { funnels, settings, fresh };
    },
    saveFunnels: (f) => chrome.storage.local.set({ [K_FUNNELS]: f }),
    saveSettings: (s) => chrome.storage.local.set({ [K_SETTINGS]: s }),

    async putMedia(id, blob) {
      await chrome.storage.local.set({ [MEDIA + id]: { d: await blobToDataURL(blob), t: blob.type } });
    },
    async getMedia(id) {
      const r = await chrome.storage.local.get(MEDIA + id);
      const m = r[MEDIA + id];
      if (!m) throw new Error('Arquivo da etapa não encontrado — escolha-o novamente');
      const bytes = dataURLToBytes(m.d);
      return { bytes, mime: m.t, blob: new Blob([bytes], { type: m.t }) };
    },
    delMedia: (id) => chrome.storage.local.remove(MEDIA + id),

    /** Remove mídias que nenhum funil usa mais. */
    async gc(funnels) {
      const used = new Set();
      funnels.forEach((f) => f.steps.forEach((s) => s.media && used.add(MEDIA + s.media.id)));
      const all = await chrome.storage.local.get(null);
      (all.zf_waiting || []).forEach((j) => j.steps.forEach((s) => s.media && used.add(MEDIA + s.media.id))); // funis esperando resposta ainda vão enviar
      const stale = Object.keys(all).filter((k) => k.startsWith(MEDIA) && !used.has(k));
      if (stale.length) await chrome.storage.local.remove(stale);
    },

    async exportAll(funnels) {
      const media = {};
      for (const f of funnels)
        for (const s of f.steps)
          if (s.media) {
            const r = await chrome.storage.local.get(MEDIA + s.media.id);
            if (r[MEDIA + s.media.id]) media[s.media.id] = r[MEDIA + s.media.id];
          }
      const extra = await chrome.storage.local.get(['zf_triggers', 'zf_remote', 'zf_followup']); // gatilhos, conexão com o celular e follow-ups também entram no backup
      return JSON.stringify({ app: 'zapfunil', version: 3, exportedAt: new Date().toISOString(), funnels, media, extra });
    },
    async importAll(text) {
      const d = JSON.parse(text);
      if (!d || d.app !== 'zapfunil' || !Array.isArray(d.funnels)) throw new Error('Este arquivo não é um backup do ZapFunil');
      const toSet = {};
      for (const [id, m] of Object.entries(d.media || {})) toSet[MEDIA + id] = m;
      toSet[K_FUNNELS] = d.funnels;
      store.lastImportHadExtra = false;
      for (const k of ['zf_triggers', 'zf_remote', 'zf_followup']) if (d.extra && d.extra[k]) { toSet[k] = d.extra[k]; store.lastImportHadExtra = true; }
      if (toSet.zf_followup) {
        const fu = toSet.zf_followup, now = (await chrome.storage.local.get('zf_followup')).zf_followup;
        const out = ((now && now.leads) || []).filter((l) => l.st === 'optout'); // backup antigo não libera quem pediu para sair
        fu.leads = out.concat(fu.leads.filter((l) => !out.some((o) => o.id === l.id || (o.phone && o.phone === l.phone))));
        fu.leads.forEach((l) => { if (l.st === 'on') l.st = 'paused'; }); // nem dispara mensagens sozinho
      }
      await chrome.storage.local.set(toSet);
      return d.funnels;
    },
  };

  ZF.store = store;
})();
