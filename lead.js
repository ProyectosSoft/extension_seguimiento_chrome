// EFFI Seguimientos - modo leads (COM_INS_07). Lógica pura, sin DOM ni chrome.*: se prueba en Node con capturas reales del CRM.
// Lee el HTML del listado de Contactos (/app/tercero/contacto?celular=...) y de Seguimientos (/app/seguimiento_comercial?tercero=...) y devuelve el semáforo del paso «Buscar contacto».
(function (root) {
  'use strict';
  const digits = s => String(s == null ? '' : s).replace(/\D/g, '');

  // ---- Teléfonos ----
  // Dos números son el mismo si coinciden en sus últimos dígitos (el lead escribe con indicativo, +57/+593/..., y el ERP guarda el número sin él).
  // Se comparan hasta 10 dígitos; con menos (p. ej. 8 en Guatemala y Costa Rica) se comparan todos los que tenga el más corto, con un mínimo de 8.
  function samePhone(a, b) {
    const x = digits(a), y = digits(b), n = Math.min(10, x.length, y.length);
    return n >= 8 && x.slice(-n) === y.slice(-n);
  }
  // Contactos cuyo celular o WhatsApp coincide con el número buscado (el filtro del ERP es parcial: aquí se vuelve exacto).
  const matchContacts = (contacts, phone) => (contacts || []).filter(c => samePhone(c.celular, phone) || samePhone(c.whatsapp, phone));

  // ---- Direcciones del CRM (confirmadas con capturas del 2026-12-02: el filtro viaja por la URL, método GET) ----
  const contactsUrl = (param, value) => '/app/tercero/contacto?' + param + '=' + encodeURIComponent(value);
  const followupsUrl = c => '/app/seguimiento_comercial?tercero=' + encodeURIComponent(c.tercero) + '&nombre_tercero=' + encodeURIComponent(c.nombre || '');

  // ---- Lectura del HTML del CRM ----
  const decode = s => String(s == null ? '' : s).replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const TAG_A = /<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const detailTag = (html, mustHave) => (String(html || '').match(TAG_A) || []).find(t => /\bclass="[^"]*\bver-detalles\b/.test(t) && mustHave.test(t));
  function dataAttrs(tag) { const o = {}, re = /\bdata-([\w-]+)="([^"]*)"/g; let m; while ((m = re.exec(tag))) o[m[1]] = decode(m[2]); return o; }

  // Contactos del listado: cada fila trae su «Ver más detalles» con los datos en atributos data-*.
  function parseContacts(html) {
    const out = [];
    for (const t of String(html || '').match(TAG_A) || []) {
      if (!/\bclass="[^"]*\bver-detalles\b/.test(t) || !/\bdata-tercero="/.test(t)) continue;
      const a = dataAttrs(t); if (!a.tercero) continue;
      out.push({ tercero: a.tercero, nombre: a.nombre_contacto || '', celular: a.celular || '', whatsapp: a.whatsapp || '', vigente: a.vigente == null ? '1' : a.vigente, responsable: a.nombre_responsable_asignado || '', marketing: a.nombre_t_marketing || '', creado: a.fecha_trans || '' });
    }
    return out;
  }
  // Seguimientos del listado: id, vigencia, responsable y alerta salen del «Ver más detalles»; la fecha, de la tercera columna (ID | Fecha | ...).
  function parseFollowups(html) {
    const rows = [], dateRe = /\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?/;
    for (const chunk of String(html || '').split(/<tr[\s>]/i).slice(1)) {
      const tag = detailTag(chunk, /\bdata-id="/); if (!tag) continue;
      const a = dataAttrs(tag), tds = chunk.split(/<td[\s>]/i).slice(1), m = dateRe.exec(tds[2] || '');
      rows.push({ id: a.id, vigente: a.vigente == null ? '1' : a.vigente, responsable: a.responsable || '', alerta: a.alerta_seguimiento || '', fecha: m ? m[0] : '' });
    }
    return rows;
  }
  // «2 resultados encontrados» (se quitan las etiquetas por si el número viene en un <span>).
  function parseTotal(html) {
    const m = /(\d+)\s+resultados?\s+encontrados?/i.exec(String(html || '').replace(/<[^>]*>/g, ' '));
    return m ? +m[1] : null;
  }
  // Resumen de los seguimientos vigentes de un contacto: el más reciente y si la lista está completa.
  // Si el CRM muestra más resultados de los que vienen en la página y no están ordenados del más nuevo al más antiguo, no se puede asegurar cuál es el último.
  function followupSummary(html) {
    const all = parseFollowups(html), rows = all.filter(r => r.vigente !== '0'), total = parseTotal(html);
    const dated = rows.filter(r => r.fecha), dates = dated.map(r => r.fecha);
    const desc = dates.length >= 2 && dates.every((d, i) => i === 0 || dates[i - 1] >= d);   // con una sola fila no hay orden que comprobar
    const last = dated.reduce((b, r) => (!b || r.fecha > b.fecha ? r : b), null);
    return { count: rows.length, total, complete: total == null || total <= all.length || desc, last };
  }

  // ---- Antigüedad y semáforo ----
  // Meses calendario completos entre dos fechas (a <= b).
  function monthsBetween(a, b) {
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) m -= 1;
    return Math.max(0, m);
  }
  // Antigüedad del último seguimiento según el instructivo 4.2: menos de 1 mes, de 1 a 3 meses (sin regla definida) o más de 3 meses.
  function ageKind(last, now) {
    if (!last) return { kind: 'none' };
    const d = new Date(typeof last === 'string' ? last.replace(' ', 'T') : last), n = new Date(now == null ? Date.now() : now);
    if (isNaN(d)) return { kind: 'none' };
    const m = monthsBetween(d, n);
    return { kind: m < 1 ? 'recent' : m < 3 ? 'mid' : 'old', months: m };
  }
  // Semáforo del paso «Buscar contacto»: level = new | free | blocked | undefined | review.
  // ctx (opcional, de followupSummary): { complete, last:{responsable, alerta} } para decir a quién pasar el lead y avisar si la lista está incompleta.
  function traffic(matches, lastDate, now, ctx) {
    const n = (matches || []).length, c = ctx || {};
    if (!n) return { level: 'new', title: 'No existe el contacto', hint: 'Créalo con Contacto comercial marcado (normal o «Pauta ID»).' };
    if (n > 1) return { level: 'review', title: 'Hay ' + n + ' contactos con ese número', hint: 'Revisa cuál corresponde antes de continuar.' };
    if (c.complete === false) return { level: 'review', title: 'La lista de seguimientos tiene varias páginas', hint: 'Abre los seguimientos en el CRM y revisa cuál es el último.' };
    const a = ageKind(lastDate, now), who = c.last && c.last.responsable ? ' Responsable: ' + c.last.responsable + '.' : '';
    if (a.kind === 'none') return { level: 'free', title: 'Existe y no tiene seguimientos', hint: 'Puedes continuar el proceso y asignarte como responsable.' };
    if (a.kind === 'recent') return { level: 'blocked', title: 'Seguimiento de hace menos de 1 mes', hint: 'Pásalo al comercial encargado de ese seguimiento con la información del cliente.' + who };
    if (a.kind === 'mid') return { level: 'undefined', title: 'Último seguimiento de hace ' + a.months + (a.months === 1 ? ' mes' : ' meses'), hint: 'El instructivo no define qué hacer entre 1 y 3 meses: consulta al área comercial.' + who };
    return { level: 'free', title: 'Último seguimiento de hace más de 3 meses', hint: 'Puedes continuar el proceso y asignarte como responsable.' };
  }

  root.__effiLead = { digits, samePhone, matchContacts, contactsUrl, followupsUrl, parseContacts, parseFollowups, parseTotal, followupSummary, monthsBetween, ageKind, traffic };
})(typeof window !== 'undefined' ? window : globalThis);
