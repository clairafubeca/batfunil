// Clique no ícone da extensão: abre/fecha o painel (ou abre o WhatsApp Web).
chrome.action.onClicked.addListener(async (tab) => {
  if (tab && tab.url && tab.url.startsWith('https://web.whatsapp.com/')) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'zf:toggle' });
    } catch (e) {
      chrome.tabs.reload(tab.id); // content script ainda não estava presente (ex.: extensão recém-instalada)
    }
  } else {
    chrome.tabs.create({ url: 'https://web.whatsapp.com/' });
  }
});

chrome.runtime.onInstalled.addListener(async (d) => {
  if (d.reason !== 'install' && d.reason !== 'update') return;
  const tabs = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' });
  for (const t of tabs) chrome.tabs.reload(t.id); // injeta a nova versão nas abas já abertas
});

// Despertador: a cada 30 s cutuca as abas do WhatsApp Web para sincronizar mesmo com a aba escondida.
chrome.alarms.create('zf-tick', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== 'zf-tick') return;
  const tabs = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' });
  for (const t of tabs) chrome.tabs.sendMessage(t.id, { type: 'zf:tick' }).catch(() => {});
});

// ---- Controle pelo celular: a extensão fala com o servidor (Vercel) a partir daqui, sem restrições de CORS ----
chrome.runtime.onMessage.addListener((m, _sender, send) => {
  if (!m || (!['zf:sync', 'zf:audio', 'zf:file'].includes(m.type))) return;
  (async () => {
    try {
      const base = String(m.url || '').replace(/\/+$/, '');
      if (!/^https?:\/\//.test(base)) return send({ ok: false, error: 'URL do servidor inválida' });
      const r = m.type === 'zf:file' ? await fetch(`${base}/api/audio?id=${encodeURIComponent(m.id)}&i=${m.i | 0}`, { headers: { 'x-zf-key': m.key } }) : await fetch(base + (m.type === 'zf:audio' ? '/api/audio' : '/api/sync'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-zf-key': m.key }, body: JSON.stringify(m.body) });
      const j = await r.json().catch(() => ({}));
      send(r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status, status: r.status });
    } catch (e) {
      send({ ok: false, error: 'Sem conexão com o servidor' });
    }
  })();
  return true; // resposta assíncrona
});
