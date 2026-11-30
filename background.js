const EFFI_URL = 'https://effi.com.co/app/seguimiento_comercial';
const CONSOLE_URL = 'https://effi.com.co/app/chat/consola';
const TTL = 10 * 60 * 1000;
// Devuelve la única pestaña del CRM: la que usó la extensión antes, o una de Seguimientos ya abierta.
async function crmTab() {
  const { crmTabId } = await chrome.storage.session.get('crmTabId');
  if (crmTabId) {
    try { const t = await chrome.tabs.get(crmTabId); if (t?.url?.startsWith('https://effi.com.co/')) return t; } catch {}
  }
  const open = await chrome.tabs.query({ url: EFFI_URL + '*' });
  return open[0] || null;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  (async () => {
    // «start» solo se acepta desde la consola de atención de Effichat.
    const fromConsole = sender.id === chrome.runtime.id && !!sender.tab && (sender.url || '').replace(/\/$/, '').startsWith(CONSOLE_URL);
    if (message.type === 'start') {
      if (!fromConsole) throw Error('Solo se puede iniciar desde la consola de atención.');
      const t = message.task || {};
      if (!/^\d{1,20}$/.test(t.empresaId || '') || !t.tipo?.id || !t.persona || typeof t.observacion !== 'string') throw Error('Datos incompletos.');
      const task = { empresaId: t.empresaId, tipo: { id: String(t.tipo.id), name: String(t.tipo.name || '') }, persona: String(t.persona).slice(0, 120), observacion: t.observacion.slice(0, 1000) };
      let tab = await crmTab();
      if (tab) {
        await chrome.storage.session.set({ ['task:' + tab.id]: { ...task, stage: 'fill', expires: Date.now() + TTL } });
        await chrome.tabs.update(tab.id, { url: EFFI_URL, active: true }); // recarga con el formulario limpio
        await chrome.windows.update(tab.windowId, { focused: true });
      } else {
        tab = await chrome.tabs.create({ url: 'about:blank', active: true, index: sender.tab.index + 1 });
        await chrome.storage.session.set({ ['task:' + tab.id]: { ...task, stage: 'fill', expires: Date.now() + TTL } });
        await chrome.tabs.update(tab.id, { url: EFFI_URL });
      }
      await chrome.storage.session.set({ crmTabId: tab.id, seg: { status: 'pendiente', empresaId: task.empresaId, chat: String(t.chat || '').slice(0, 160), at: Date.now() } });
      return {};
    }
    // Estado de la barra «Pendiente / Generado» de la consola.
    if (message.type === 'segStatus' && fromConsole) return { seg: (await chrome.storage.session.get('seg')).seg || null };
    if (message.type === 'segReset' && fromConsole) { await chrome.storage.session.remove('seg'); return {}; }
    if (String(message.type).startsWith('seg') && sender.tab && sender.url?.startsWith('https://effi.com.co/app/seguimiento_comercial')) {
      const { crmTabId, seg } = await chrome.storage.session.get(['crmTabId', 'seg']);
      if (!seg || sender.tab.id !== crmTabId) return {};
      const set = async patch => {
        await chrome.storage.session.set({ seg: { ...seg, ...patch } });
        // Un solo CRM por chat: el «Generado» se guarda por conversación y sobrevive al cierre de la ventana.
        if (patch.status === 'generado' && seg.chat) {
          const { effiDone = {} } = await chrome.storage.local.get('effiDone');
          const lim = Date.now() - 30 * 86400000;
          for (const k of Object.keys(effiDone)) if ((effiDone[k].at || 0) < lim) delete effiDone[k];
          effiDone[seg.chat + '|' + seg.empresaId] = { empresaId: seg.empresaId, at: Date.now() };
          await chrome.storage.local.set({ effiDone });
        }
      };
      if (message.type === 'segSubmitting') await set({ sending: Date.now() });
      // La página se recargó poco después de pulsar «Crear seguimiento»: el seguimiento se generó.
      else if (message.type === 'segLoaded') { if (seg.sending && Date.now() - seg.sending < 45000) await set({ status: 'generado', sending: 0 }); }
      else if (message.type === 'segGenerated') await set({ status: 'generado', sending: 0 });
      else if (message.type === 'segRevert') await set({ sending: 0 });
      return {};
    }
    if (!sender.tab || !sender.url?.startsWith('https://effi.com.co/app/')) return {};
    const key = 'task:' + sender.tab.id;
    const task = (await chrome.storage.session.get(key))[key];
    if (!task || task.expires < Date.now()) { await chrome.storage.session.remove(key); return {}; }
    if (message.type === 'get') return { task };
    if (message.type === 'update') { await chrome.storage.session.set({ [key]: { ...task, ...message.patch } }); return {}; }
    if (message.type === 'finish') await chrome.storage.session.remove(key);
    return {};
  })().then(respond).catch(error => respond({ error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener(async id => {
  await chrome.storage.session.remove('task:' + id);
  const { crmTabId } = await chrome.storage.session.get('crmTabId');
  if (crmTabId === id) await chrome.storage.session.remove('crmTabId');
});
