// Corre en el mundo de la página de Effi para poder usar su jQuery (selectores "chosen" y modales).
(() => {
  if (window.__effiExtMain) return;
  window.__effiExtMain = true;
  const commands = {
    ping: () => typeof window.jQuery === 'function',
    openCreate: () => {
      const trigger = document.querySelector('[data-target="#modalCrear"],[data-bs-target="#modalCrear"],a[href="#modalCrear"]');
      if (trigger) trigger.click(); else window.jQuery('#modalCrear').modal('show');
      return true;
    },
    setSelect: (id, value) => {
      const $el = window.jQuery('#' + id);
      if (!$el.length) throw Error('No existe el campo ' + id);
      $el.val(value).trigger('change').trigger('chosen:updated');
      return $el.val();
    },
    setValue: (id, value) => {
      const $el = window.jQuery('#' + id);
      if (!$el.length) throw Error('No existe el campo ' + id);
      $el.val(value).trigger('input').trigger('keyup').trigger('change');
      return $el.val();
    }
  };
  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window || !data || data.__effiExt !== 'req') return;
    let reply;
    try { reply = { result: commands[data.cmd](...(data.args || [])) }; }
    catch (e) { reply = { error: e.message }; }
    window.postMessage({ __effiExt: 'res', id: data.id, ...reply }, location.origin);
  });
})();
