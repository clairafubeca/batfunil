/* ZapFunil — motor de compatibilidade (DOM). Usado quando o WA-JS não está disponível ou falha,
 * e apenas para a conversa que está aberta na tela. Procura os botões por rótulo (aria-label) e ícone,
 * em português, inglês e espanhol, porque o WhatsApp muda classes e ícones com frequência. */
(function () {
  'use strict';
  const ZF = (self.ZF = self.ZF || {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s, r = document) => r.querySelector(s);

  const RE_SEND = /^(enviar|send|enviar mensagem|enviar mensaje|enviar mensagem de voz|send voice message)\b/i;
  const RE_MIC = /(mensagem de voz|voice message|mensaje de voz|gravar|grabar|record|microfone|micr[oó]fono|microphone|\bvoz\b|\bvoice\b)/i;
  const RE_CLOSE = /^(fechar|close|cerrar|cancelar|cancel)$/i;

  const visible = (el) => !!(el && (el.offsetParent !== null || el.getClientRects().length));
  const labelOf = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-tooltip') || '').trim();
  const iconOf = (el) => {
    const i = el.matches && el.matches('[data-icon]') ? el : el.querySelector('[data-icon]');
    return i ? i.getAttribute('data-icon') || '' : '';
  };
  const buttons = (root) => [...(root || document).querySelectorAll('button,[role="button"]')].filter(visible);

  const footer = () => $('#main footer') || $('footer');
  const mainInput = () =>
    $('#main footer div[contenteditable="true"]') || $('footer div[contenteditable="true"]') || $('#main div[contenteditable="true"][role="textbox"]');

  const isSend = (b) => RE_SEND.test(labelOf(b)) || /^(send|wds-ic-send)/.test(iconOf(b)) || b.getAttribute('data-testid') === 'send';
  const sendBtn = () => buttons().filter(isSend).pop() || null; // o último no DOM (preview de mídia fica por cima)
  const micBtn = () => {
    const root = footer() || document;
    return buttons(root).find((b) => !isSend(b) && (RE_MIC.test(labelOf(b)) || /ptt|mic/.test(iconOf(b)))) || null;
  };
  const captionBox = () =>
    [...document.querySelectorAll('[contenteditable="true"]')].find((e) => e !== mainInput() && !e.closest('footer') && !e.closest('#side') && visible(e));

  /** "Mapa" dos botões do rodapé: ajuda a descobrir o que mudou quando algo não é encontrado. */
  function snapshot() {
    const root = footer() || document.body;
    return buttons(root)
      .slice(0, 20)
      .map((b) => `${b.tagName.toLowerCase()}[${labelOf(b) || '-'}|${iconOf(b) || '-'}|${b.getAttribute('data-testid') || '-'}]`)
      .join(' ');
  }
  function fail(msg) {
    ZF.diag.dom = snapshot();
    throw new Error(msg);
  }

  /** Clique "completo" (pointer + mouse), para botões que ignoram o .click() simples. */
  function realClick(el) {
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, o)));
    el.dispatchEvent(new MouseEvent('mousedown', o));
    el.dispatchEvent(new PointerEvent('pointerup', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, o)));
    el.dispatchEvent(new MouseEvent('mouseup', o));
    el.dispatchEvent(new MouseEvent('click', o));
  }

  const stopErr = () => Object.assign(new Error('Interrompido'), { stopped: true });
  async function until(fn, sig, timeout = 10000, step = 120) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (sig && sig.stop) throw stopErr();
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }
  async function need(fn, sig, timeout, what) {
    const v = await until(fn, sig, timeout);
    if (!v) fail(`Não encontrei ${what} na tela do WhatsApp (a interface pode ter mudado).`);
    return v;
  }

  async function typeInto(el, text) {
    el.focus();
    document.execCommand('selectAll', false);
    document.execCommand('delete', false);
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) document.execCommand('insertLineBreak');
      if (lines[i]) document.execCommand('insertText', false, lines[i]);
    }
  }
  function clearComposer() {
    const el = mainInput();
    if (!el) return;
    el.focus();
    document.execCommand('selectAll', false);
    document.execCommand('delete', false);
  }
  function closePreview() {
    const x = buttons().find((b) => RE_CLOSE.test(labelOf(b)) || /^(x|x-viewer|wds-ic-close|close)$/.test(iconOf(b)));
    if (x) x.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }
  async function clickAndConfirm(el, confirmFn, sig, timeout = 6000) {
    el.click();
    if (await until(confirmFn, sig, timeout)) return true;
    realClick(el); // alguns botões só respondem a pointer events
    return !!(await until(confirmFn, sig, timeout));
  }

  const dom = {
    available: () => !!mainInput(),
    snapshot,
    chatTitle() {
      const el = $('#main header span[dir="auto"]');
      return el ? el.textContent.trim() : '';
    },

    async sendText(text, sig) {
      const input = await need(mainInput, sig, 10000, 'o campo de mensagem');
      try {
        await typeInto(input, text);
        const btn = await need(sendBtn, sig, 8000, 'o botão de enviar');
        await sleep(250);
        const done = () => !mainInput() || mainInput().textContent.trim() === '';
        if (!(await clickAndConfirm(btn, done, sig, 4000))) fail('Cliquei em enviar, mas a mensagem não saiu.');
      } catch (e) {
        clearComposer(); // não deixa texto "preso" no campo do usuário
        throw e;
      }
      await sleep(400);
    },

    async sendImage({ bytes, mime, name, caption }, sig) {
      const input = await need(mainInput, sig, 10000, 'o campo de mensagem');
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], name || 'imagem.jpg', { type: mime || 'image/jpeg' }));
      input.focus();
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      try {
        const cap = await need(captionBox, sig, 12000, 'a tela de pré-visualização da imagem');
        if (caption && caption.trim()) {
          await typeInto(cap, caption);
          await sleep(300);
        }
        const btn = await need(sendBtn, sig, 8000, 'o botão de enviar da imagem');
        await sleep(500);
        if (!(await clickAndConfirm(btn, () => !captionBox(), sig, 15000))) fail('A imagem não foi enviada.');
      } catch (e) {
        closePreview();
        throw e;
      }
      await sleep(800);
    },

    /** Mensagem de voz de verdade: grava o áudio escolhido pelo "microfone simulado". */
    async sendAudio({ bytes }, sig) {
      await need(mainInput, sig, 10000, 'o campo de mensagem');
      clearComposer();
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const { duration } = await ZF.bridge.call('armMic', { buffer }, { transfer: [buffer], timeout: 20000 });
      try {
        const mic = await need(micBtn, sig, 8000, 'o botão de gravar áudio');
        const recording = () => sendBtn(); // na gravação, o botão de enviar aparece no lugar do microfone
        if (!(await clickAndConfirm(mic, recording, sig, 6000))) fail('O WhatsApp não entrou no modo de gravação (microfone bloqueado?).');
        const end = Date.now() + duration * 1000 + 1200;
        while (Date.now() < end) {
          if (sig && sig.stop) throw stopErr();
          await sleep(150);
        }
        const send = await need(sendBtn, sig, 5000, 'o botão de enviar a gravação');
        const back = () => micBtn() && !sendBtn();
        if (!(await clickAndConfirm(send, back, sig, 8000))) fail('A gravação foi feita, mas o envio não foi confirmado.');
      } finally {
        ZF.bridge.call('clearMic').catch(() => {});
      }
      await sleep(900);
    },

    /** Último recurso: anexa o áudio como ARQUIVO (toca no chat, mas não é mensagem de voz). */
    async sendAudioFile({ bytes, mime, name }, sig) {
      const input = await need(mainInput, sig, 10000, 'o campo de mensagem');
      clearComposer();
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], name || 'audio.ogg', { type: mime || 'audio/ogg' }));
      input.focus();
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      try {
        const btn = await need(sendBtn, sig, 12000, 'o botão de enviar o arquivo de áudio');
        await sleep(500);
        if (!(await clickAndConfirm(btn, () => !sendBtn(), sig, 20000))) fail('O arquivo de áudio não foi enviado.');
      } catch (e) {
        closePreview();
        throw e;
      }
      await sleep(900);
    },
  };

  ZF.dom = dom;
})();
