// Automatiza el formulario "Crear seguimiento" en https://effi.com.co/app/seguimiento_comercial
(() => {
  const VERSION = 'EFFI Seguimientos v0.6.0';
  const norm = v => (v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => document.querySelector(s);
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const send = async message => { const r = await chrome.runtime.sendMessage(message); if (r?.error) throw Error(r.error); return r || {}; };

  async function waitFor(fn, ms, error) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(250); }
    if (error) throw Error(error);
    return null;
  }

  // ---- Puente con effi-main.js (mundo de la página) ----
  let seq = 0;
  function page(cmd, ...args) {
    const id = 'e' + (++seq) + Date.now();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { window.removeEventListener('message', onMsg); reject(Error('Effi no respondió (' + cmd + ').')); }, 8000);
      function onMsg(event) {
        const d = event.data;
        if (event.source !== window || !d || d.__effiExt !== 'res' || d.id !== id) return;
        clearTimeout(timer); window.removeEventListener('message', onMsg);
        d.error ? reject(Error(d.error)) : resolve(d.result);
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ __effiExt: 'req', id, cmd, args }, location.origin);
    });
  }

  // ---- Aviso flotante ----
  let panel;
  function status(text, kind) {
    if (!panel) {
      panel = document.createElement('aside');
      panel.style.cssText = 'position:fixed;bottom:18px;left:18px;z-index:2147483647;color:#fff;padding:14px 16px;max-width:400px;border-radius:10px;font:14px/1.45 system-ui;box-shadow:0 3px 18px #0006';
      document.body.append(panel);
    }
    panel.style.background = kind === 'error' ? '#8f1d1d' : kind === 'ok' ? '#12805c' : '#08245b';
    panel.textContent = VERSION + ' · ' + text;
    const close = document.createElement('button');
    close.textContent = 'Cerrar';
    close.style.cssText = 'margin-left:10px;background:#fff;color:#08245b;border:0;border-radius:5px;padding:2px 8px;cursor:pointer';
    close.onclick = () => { panel.remove(); panel = null; };
    panel.append(close);
  }

  // ---- Cliente exacto: mismo camino que a mano ----
  // Grupo Effi › Empresas (por ID) → clic en el nombre comercial → cliente que aparece → «Crear seguimiento comercial».
  async function getDoc(url, what) {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw Error('No se pudo consultar ' + what + ' (HTTP ' + res.status + ').');
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (/\/ingreso/.test(res.url) || (doc.querySelector('input[type=password]') && !doc.querySelector('table tbody tr')))
      throw Error('Tu sesión de Effi venció. Inicia sesión y vuelve a usar la extensión.');
    return doc;
  }

  async function lookupClient(id) {
    status('Consultando la empresa ' + id + '…');
    const doc = await getDoc('/app/empresa/consultar?id=' + encodeURIComponent(id), 'la empresa ' + id);
    const btn = [...doc.querySelectorAll('.ver-detalles[data-id]')].find(b => b.getAttribute('data-id') === id);
    if (!btn) throw Error('No se encontró la empresa con ID ' + id + '. Revisa el ID (no es el NIT).');
    const empresa = (btn.getAttribute('data-nombre') || '').trim();
    const link = (btn.closest('tr') || doc).querySelector('a[href*="tercero/cliente"]');
    if (!link) throw Error('El nombre comercial de la empresa ' + id + ' no tiene enlace a un cliente.');

    status('Abriendo el cliente de ' + empresa + '…');
    const cdoc = await getDoc(new URL(link.getAttribute('href'), location.href).href, 'el cliente de la empresa ' + id);
    let rows = [...cdoc.querySelectorAll('table tbody tr')].filter(tr => tr.querySelector('.ver-detalles[data-tercero]'));
    if (!rows.length) throw Error('El nombre comercial de la empresa ' + id + ' no llevó a ningún cliente.');
    if (rows.length > 1) {
      // Si salen varios, vale el que tiene esta empresa en su lista «Empresas:».
      const mine = rows.filter(tr => [...tr.querySelectorAll('a[href*="empresa/consultar"]')].some(a => a.textContent.split(/[\s,]+/).includes(id)));
      if (mine.length === 1) rows = mine;
      else throw Error('El nombre comercial de la empresa ' + id + ' lleva a ' + rows.length + ' clientes. Crea el seguimiento desde el cliente correcto en Effi.');
    }
    const det = rows[0].querySelector('.ver-detalles[data-tercero]');
    const crear = [...rows[0].querySelectorAll('a[href*="seguimiento_comercial"]')].find(a => /crear/i.test(a.textContent));
    if (!crear) throw Error('El cliente no tiene la opción «Crear seguimiento comercial» para tu usuario.');
    return {
      empresa,
      tercero: det.getAttribute('data-tercero'),
      cliente: (det.getAttribute('data-nombre_cliente') || '').trim(),
      crearUrl: new URL(crear.getAttribute('href'), location.href).href
    };
  }

  function thirdPhone() {
    const text = ($('#info_tercero_CR')?.innerText || '') + '\n' + ($('#modalCrear .modal-body')?.innerText || '');
    const pick = label => ((text.match(new RegExp(label + ':\\s*([+\\d][\\d\\s]{6,})')) || [])[1] || '').replace(/\D/g, '');
    return pick('WhatsApp') || pick('Celular');
  }

  // ---- Llenado de campos ----
  async function setSelect(id, value, label) {
    const sel = $('#' + id);
    if (!sel) throw Error('No se encontró el campo ' + label + '.');
    if (![...sel.options].some(o => o.value === String(value))) throw Error('La opción ' + value + ' no está disponible en ' + label + '.');
    const got = await page('setSelect', id, String(value));
    if (String(got) !== String(value)) throw Error('Effi no conservó el valor de ' + label + '.');
    await sleep(250);
  }
  async function setText(id, value, label) {
    if (!$('#' + id)) throw Error('No se encontró el campo ' + label + '.');
    await page('setValue', id, value);
    await sleep(150);
  }

  function resolveType(task) {
    const sel = $('#t_seguimiento_CR');
    if ([...sel.options].some(o => o.value === task.tipo.id)) return task.tipo.id;
    const byName = [...sel.options].find(o => norm(o.textContent.replace(/^\d+\s*-\s*/, '')) === norm(task.tipo.name));
    if (byName) return byName.value;
    throw Error('El tipo «' + task.tipo.name + '» no está disponible para tu usuario en Effi.');
  }

  async function ready() {
    await waitFor(() => $('#form_CR'), 20000, 'No se encontró el formulario de seguimientos. Inicia sesión en Effi y vuelve a usar la extensión.');
    let ok = false;
    for (let i = 0; i < 20 && !ok; i++) { ok = await page('ping').catch(() => false); if (!ok) await sleep(300); }
    if (!ok) throw Error('No se pudo conectar con la página de Effi. Recárgala.');
  }

  // Paso 1: ubicar el cliente exacto y abrir su «Crear seguimiento comercial».
  async function prepare(task) {
    const client = await lookupClient(task.empresaId);
    await send({ type: 'update', patch: { stage: 'form', client } });
    status('Abriendo el seguimiento de ' + client.cliente + '…');
    location.href = client.crearUrl;
  }

  // Paso 2: Effi ya abrió el formulario con ese cliente; se completan los demás campos.
  async function fillForm(task) {
    const client = task.client;
    status('Abriendo el formulario de ' + client.cliente + '…');
    await ready();
    await waitFor(() => visible($('#modalCrear')) && $('#tercero_CR')?.value, 12000, 'Effi no abrió el formulario con el cliente. Intenta de nuevo.');
    await sleep(600);
    if ($('#tercero_CR').value !== client.tercero)
      throw Error('El formulario quedó con un tercero distinto al cliente de la empresa ' + task.empresaId + '. No se llenó nada: revisa en Effi.');
    const thirdName = $('#nombre_tercero_CR')?.value || client.cliente;

    status('Completando el seguimiento de ' + thirdName + '…');
    const celular = thirdPhone();
    if (!celular) throw Error('No se encontró WhatsApp ni Celular en la ficha del tercero; completa la descripción del canal a mano.');
    await setSelect('t_seguimiento_CR', resolveType(task), 'Tipo de seguimiento');
    await setSelect('canal_CR', '3', 'Canal de contacto');
    await setText('detalle_canal_CR', celular, 'Descripción del canal');
    await setSelect('contacto_CR', '1', 'Resultado del contacto');
    await waitFor(() => visible($('#persona_contacto_CR')), 3000, 'No apareció el campo Persona de contacto.');
    await setText('persona_contacto_CR', task.persona, 'Persona de contacto');
    await setText('observacion_CR', task.observacion, 'Observación');
    await setSelect('resumen_CR', '1', 'Resumen del seguimiento');
    await setText('alerta_seguimiento_CR', '', 'Alerta de próximo seguimiento');
    document.querySelectorAll('.ui-datepicker').forEach(d => d.style.display = 'none');
    if ($('#tercero_CR').value !== client.tercero) throw Error('El cliente del formulario cambió mientras se llenaba. Revisa antes de guardar.');

    await send({ type: 'finish' });
    $('#observacion_CR')?.scrollIntoView({ block: 'center' });
    status('Todo listo para ' + thirdName + ' (tercero ' + client.tercero + '). Revisa o ajusta los datos y pulsa «Crear seguimiento».', 'ok');
  }

  // Observa el botón final «Crear seguimiento» del formulario para informar a la consola (barra Pendiente -> Generado).
  function watchSubmit() {
    if (window.__effiWatch) return; window.__effiWatch = true;
    document.addEventListener('click', async ev => {
      if (!ev.target.closest?.('#btnValidarCrear')) return;
      send({ type: 'segSubmitting' }).catch(() => {});
      // Si Effi no recarga la página, el formulario (modal) se cierra al crearse; si sigue abierto, hubo un error de validación.
      const end = Date.now() + 20000;
      await sleep(1500);
      while (Date.now() < end) {
        if (!visible($('#modalCrear'))) { send({ type: 'segGenerated' }).catch(() => {}); return; }
        await sleep(500);
      }
      send({ type: 'segRevert' }).catch(() => {});
    }, true);
  }

  async function run() {
    watchSubmit();
    send({ type: 'segLoaded' }).catch(() => {});
    const { task } = await send({ type: 'get' });
    if (!task) return;
    if (task.stage === 'fill') return prepare(task);
    if (task.stage === 'form') return fillForm(task);
  }

  run().catch(async error => {
    await chrome.runtime.sendMessage({ type: 'finish' }).catch(() => {});
    status(error.message, 'error');
  });
})();
