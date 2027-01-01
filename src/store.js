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

  /** Ids de todos os arquivos citados num objeto: etapas, follow-ups dentro delas, programados e envios em espera. */
  const mediaIds = (o, out = new Set()) => {
    if (o && typeof o === 'object') {
      if (o.media && o.media.id) out.add(o.media.id);
      Object.values(o).forEach((v) => mediaIds(v, out));
    }
    return out;
  };
  const EXTRA = ['zf_triggers', 'zf_remote', 'zf_followup', 'zf_plans', 'zf_vars']; // gatilhos, conexão com o celular, follow-ups e chaves dos leads também entram no backup
  const fresh = new Set(); // arquivos desta sessão: podem estar num rascunho ainda não salvo

  const store = {
    uid,
    COLORS,
    defaultFunnels,
    /** Disparo automático: um funil com data. when: { h: horário, stop: cancela se o lead responder antes,
     *  m: regra (sem ela vale 'd'): d = d dias depois do toque; min | hora = n minutos ou horas depois; sem = próximo dia da semana wd (0 = domingo); data = dt, AAAA-MM-DD }. d, h e stop existem sempre. */
    autoFunnel: (name, color) => ({ id: uid(), name, color, steps: [], when: { d: 1, h: '09:00', stop: false } }),

    async load() {
      const r = await chrome.storage.local.get([K_FUNNELS, K_SETTINGS]);
      let funnels = Array.isArray(r[K_FUNNELS]) && r[K_FUNNELS].length ? r[K_FUNNELS] : null;
      const fresh = !funnels;
      if (!funnels) funnels = defaultFunnels();
      const settings = Object.assign({}, DEFAULT_SETTINGS, r[K_SETTINGS] || {});
      const auto = funnels.some((f) => f.when);
      if (!auto) for (const [i, name] of ['Entrega', 'Upsell'].entries()) funnels.push(store.autoFunnel(name, COLORS[i + 1])); // no fim da lista: não muda os atalhos
      if (fresh || !auto) await chrome.storage.local.set({ [K_FUNNELS]: funnels });
      return { funnels, settings, fresh };
    },
    saveFunnels: (f) => chrome.storage.local.set({ [K_FUNNELS]: f }),
    saveSettings: (s) => chrome.storage.local.set({ [K_SETTINGS]: s }),

    async putMedia(id, blob) {
      fresh.add(MEDIA + id);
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
      const all = await chrome.storage.local.get(null);
      const used = mediaIds([funnels, all.zf_waiting, all.zf_plans]); // envios em espera e programados ainda vão usar os deles
      const stale = Object.keys(all).filter((k) => k.startsWith(MEDIA) && !used.has(k.slice(MEDIA.length)) && !fresh.has(k));
      if (stale.length) await chrome.storage.local.remove(stale);
    },

    async exportAll(funnels) {
      const media = {};
      const extra = await chrome.storage.local.get(EXTRA);
      for (const id of mediaIds([funnels, extra.zf_plans])) {
        const r = await chrome.storage.local.get(MEDIA + id);
        if (r[MEDIA + id]) media[id] = r[MEDIA + id];
      }
      return JSON.stringify({ app: 'zapfunil', version: 3, exportedAt: new Date().toISOString(), funnels, media, extra });
    },
    async importAll(text) {
      const d = JSON.parse(text);
      if (!d || d.app !== 'zapfunil' || !Array.isArray(d.funnels)) throw new Error('Este arquivo não é um backup do ZapFunil');
      const toSet = {};
      for (const [id, m] of Object.entries(d.media || {})) toSet[MEDIA + id] = m;
      toSet[K_FUNNELS] = d.funnels;
      store.lastImportHadExtra = false;
      for (const k of EXTRA) if (d.extra && d.extra[k]) { toSet[k] = d.extra[k]; store.lastImportHadExtra = true; }
      if (toSet.zf_followup) {
        const fu = toSet.zf_followup, now = (await chrome.storage.local.get('zf_followup')).zf_followup;
        const out = ((now && now.leads) || []).filter((l) => l.st === 'optout'); // backup antigo não libera quem pediu para sair
        fu.leads = out.concat(fu.leads.filter((l) => !out.some((o) => o.id === l.id || (o.phone && o.phone === l.phone))));
        fu.leads.forEach((l) => { if (l.st === 'on') l.st = 'paused'; }); // nem dispara mensagens sozinho
      }
      for (const p of toSet.zf_plans || []) if (p.st === 'on' || p.st === 'sending') p.st = 'paused'; // nem os programados
      await chrome.storage.local.set(toSet);
      return d.funnels;
    },
  };

  ZF.store = store;
})();
