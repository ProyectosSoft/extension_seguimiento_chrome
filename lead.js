// EFFI Seguimientos - modo leads (COM_INS_07). Lógica pura, sin DOM ni chrome.*: se prueba en Node.
// Entrada: contactos ya leídos del CRM [{tercero, nombre, celular, whatsapp}] y fecha del último seguimiento. Salida: el semáforo del paso «Buscar contacto».
(function (root) {
  'use strict';
  const digits = s => String(s == null ? '' : s).replace(/\D/g, '');

  // Dos números son el mismo si coinciden en sus últimos dígitos (el lead escribe con indicativo, +57/+593/..., y el ERP guarda el número sin él).
  // Se comparan hasta 10 dígitos; con menos (p. ej. 8 en Guatemala y Costa Rica) se comparan todos los que tenga el más corto, con un mínimo de 8.
  function samePhone(a, b) {
    const x = digits(a), y = digits(b), n = Math.min(10, x.length, y.length);
    return n >= 8 && x.slice(-n) === y.slice(-n);
  }
  // Contactos cuyo celular o WhatsApp coincide con el número buscado (el filtro del ERP es parcial: aquí se vuelve exacto).
  const matchContacts = (contacts, phone) => (contacts || []).filter(c => samePhone(c.celular, phone) || samePhone(c.whatsapp, phone));

  // Meses calendario completos entre dos fechas (a <= b).
  function monthsBetween(a, b) {
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) m -= 1;
    return Math.max(0, m);
  }
  // Antigüedad del último seguimiento según el instructivo 4.2: menos de 1 mes, de 1 a 3 meses (sin regla definida) o más de 3 meses.
  function ageKind(last, now) {
    if (!last) return { kind: 'none' };
    const d = new Date(last), n = new Date(now == null ? Date.now() : now);
    if (isNaN(d)) return { kind: 'none' };
    const m = monthsBetween(d, n);
    return { kind: m < 1 ? 'recent' : m < 3 ? 'mid' : 'old', months: m };
  }

  // Semáforo del paso «Buscar contacto»: level = new | free | blocked | undefined | review.
  function traffic(matches, last, now) {
    const n = (matches || []).length;
    if (!n) return { level: 'new', title: 'No existe el contacto', hint: 'Créalo con Contacto comercial marcado (normal o «Pauta ID»).' };
    if (n > 1) return { level: 'review', title: 'Hay ' + n + ' contactos con ese número', hint: 'Revisa cuál corresponde antes de continuar.' };
    const a = ageKind(last, now);
    if (a.kind === 'none') return { level: 'free', title: 'Existe y no tiene seguimientos', hint: 'Puedes continuar el proceso y asignarte como responsable.' };
    if (a.kind === 'recent') return { level: 'blocked', title: 'Seguimiento de hace menos de 1 mes', hint: 'Pásalo al comercial encargado de ese seguimiento con la información del cliente.' };
    if (a.kind === 'mid') return { level: 'undefined', title: 'Último seguimiento de hace ' + a.months + (a.months === 1 ? ' mes' : ' meses'), hint: 'El instructivo no define qué hacer entre 1 y 3 meses: consulta al área comercial.' };
    return { level: 'free', title: 'Último seguimiento de hace más de 3 meses', hint: 'Puedes continuar el proceso y asignarte como responsable.' };
  }

  root.__effiLead = { digits, samePhone, matchContacts, monthsBetween, ageKind, traffic };
})(typeof window !== 'undefined' ? window : globalThis);
