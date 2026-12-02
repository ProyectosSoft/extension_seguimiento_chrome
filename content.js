(() => {
  if (window.__effiFollowupLoaded) return;
  window.__effiFollowupLoaded = true;
  const TYPES = [
    ["3", "SAC | Desconocimiento del software"],
    ["70", "SAC / Verificación"],
    ["116", "SAC | SIM CARD - EFFICHAT LUCID BOT (TODOS LOS PAISES)"],
    ["177", "SAC | Solicitudes desarrollo / Fallas EFFI ERP"],
    ["182", "SAC | Transferencias a otros servicios"],
    ["188", "SAC | Cliente con intención de retiro"]
  ];
  const CONSOLE_PATH = "/app/chat/consola";
  const isConsoleRoute = () => location.origin === "https://effi.com.co" && location.pathname.replace(/\/$/, "") === CONSOLE_PATH;
  const isEffiOrigin = () => location.origin === "https://effi.com.co";
  let suppressIdAutofill=false;
  let settings = {}, detectedId = "", detectedName = "", rootDocument = "", rootName = "";
  let rootPhone = "", statusText = "Esperando conversación…";
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const storageGet = keys => new Promise(resolve => chrome.storage.local.get(keys, resolve));
  const storageSet = data => new Promise(resolve => chrome.storage.local.set(data, resolve));
  const fire = el => { el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); };
  const setValue = (el, value) => { if (!el) return false; el.value = value; fire(el); return true; };
  const digits = s => (s || '').replace(/\D/g,'');
  function visibleText() {
    const selector = settings.messageSelector;
    if (selector) {
      try {
        return [...document.querySelectorAll(selector)]
          .filter(n => n.getClientRects().length && !n.closest('#effi-followup-root'))
          .map(n => n.innerText || n.textContent || '')
          .join('\n');
      } catch(e) {}
    }
    // Mensajes del CLIENTE de la conversación abierta, localizados por posición (no por etiquetas HTML):
    // a la derecha de la lista de chats (desde el avatar/nombre del encabezado) y en la mitad izquierda de esa zona,
    // que es donde Effichat dibuja lo que escribe el cliente. Se excluye el panel propio.
    const nameEl = document.querySelector('span.user-profile-show.name_from.text-reset.cursor-pointer');
    if (nameEl && nameEl.getClientRects().length && document.body) {
      const nr = nameEl.getBoundingClientRect();
      const left = nr.left - 80, mid = nr.left + (window.innerWidth - nr.left) * 0.5;
      const root = document.getElementById('effi-followup-root');
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION|SELECT)$/.test(p.tagName) || (root && root.contains(p))) return NodeFilter.FILTER_REJECT;
        return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }});
      const out = []; const rg = document.createRange(); let n;
      while ((n = walker.nextNode())) {
        rg.selectNodeContents(n);
        const r = rg.getBoundingClientRect();
        if (!r.width || !r.height || r.left < left || r.left > mid) continue;
        out.push(n.nodeValue.trim());
      }
      return out.join('\n');
    }
    // Respaldo: texto de la página sin el panel propio.
    const clone = document.body?.cloneNode(true);
    if (!clone) return '';
    clone.querySelectorAll('#effi-followup-root,script,style,noscript,nav,aside').forEach(n => n.remove());
    return clone.innerText || clone.textContent || '';
  }
  function detectId() {
    const text = visibleText();
    // 1) Con etiqueta, de cualquier forma, en mayúscula o minúscula: «ID 47», «id: 47», «Hola el ID es: 47»,
    //    «mi id de empresa es 47», «ID=47», «ID Effi 47», «Effi: 47».
    const patterns = [
      /\bID[ \t]*(?:DE[ \t]*)?(?:EFFI|EMPRESA)[ \t]*[:#=-]?[ \t]*(\d{1,10})\b/ig,
      /\bID[ \t]*[:#=-]?[ \t]*(\d{1,10})\b/ig,
      /\bEffi[ \t]*[:#=-][ \t]*(\d{1,10})\b/ig,
      // «ID» seguido de hasta 40 caracteres sin cifras ni fin de frase («es», «de mi tienda es», «:»…) y luego el número (máx. 6 cifras).
      /\bID\b[^\d\n.!?]{0,40}?(\d{1,6})(?!\d)/ig
    ];
    const matches = [];
    for (const re of patterns) for (const m of text.matchAll(re)) matches.push({index:m.index,id:m[1]});
    // «código (Effi)», «número de empresa/tienda»: solo si el número existe en el reporte (evita códigos de verificación, etc.).
    if (empresaData()) {
      const codeRe = /\b(?:c[oó]digo|c[oó]d|n[uú]mero\s+de\s+(?:empresa|tienda|cuenta)|nro\s+de\s+(?:empresa|tienda|cuenta))\b[^\d\n.!?]{0,40}?(\d{1,6})(?!\d)/ig;
      for (const m of text.matchAll(codeRe)) { const n = Number(m[1]); if (n >= 1 && n < EMP.bytes.length && EMP.bytes[n] !== 255) matches.push({index:m.index,id:String(n)}); }
    }
    // 2) Sin la palabra «ID»: solo el número («61307») o un mensaje corto de corrección/aclaración con muletillas
    //    («perdón es el 47852», «mi tienda es 365», «ese no, el correcto es 47852»). Siempre debe existir en el reporte de empresas.
    //    Número solo: 4-6 dígitos. Con muletillas: 3-6 dígitos. Cualquier otra palabra (p. ej. «necesito 200 guías») lo descarta.
    if (empresaData()) {
      const FILL = new Set(('es el la los lo era seria perdon perdona perdonen disculpa disculpe disculpas disculpame mejor correcto correcta numero no ese esa este '+
        'sorry ups equivoque equivoco me corrijo correccion tienda empresa cuenta mi mio nuevo nueva otro otra id effi codigo cod de aqui ahi gracias por favor ok vale si '+
        'siento mal escribi puse digite confirmo confirmado nuevamente vez y').split(' '));
      const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(Boolean);
      let pos = 0;
      for (const line of text.split(/\r?\n/)) {
        const t = line.trim(); let cand = '';
        if (/^\d{4,6}$/.test(t)) cand = t;
        else if (t.length <= 80) {
          const w = plain(t), nums = w.filter(x => /^\d{3,6}$/.test(x)), rest = w.filter(x => !/^\d{3,6}$/.test(x));
          if (nums.length === 1 && rest.length <= 7 && rest.every(x => FILL.has(x))) cand = nums[0];
        }
        if (cand) { const n = Number(cand); if (n >= 1 && n < EMP.bytes.length && EMP.bytes[n] !== 255) matches.push({index:pos,id:String(n)}); }
        pos += line.length + 1;
      }
    }
    matches.sort((a,b)=>a.index-b.index);
    return matches.length ? matches[matches.length-1].id : '';
  }
  function detectCustomerName() {
    // Fuente única confirmada por el usuario: nombre del encabezado de la conversación activa.
    // Este selector evita leer mensajes, fechas o elementos que aparecen al hacer scroll.
    const headerName = document.querySelector('span.user-profile-show.name_from.text-reset.cursor-pointer');
    if (!headerName || !headerName.getClientRects().length) return '';
    const name = (headerName.textContent || '').replace(/\s+/g, ' ').trim();
    if (!name || name.length > 120) return '';
    return name;
  }
  function el(tag, attrs={}, text='') { const n=document.createElement(tag); Object.entries(attrs).forEach(([k,v])=>{ if(k==='class') n.className=v; else n.setAttribute(k,v); }); if(text)n.textContent=text; return n; }
  // ---- País de operación y estado de la empresa (reporte de empresas del 2026-11-24, embebido en data.js) ----
  const FLAG_SVG={
    'Colombia':'<rect width="24" height="12" y="0" fill="#FCD116"/><rect width="24" height="6" y="12" fill="#003893"/><rect width="24" height="6" y="18" fill="#CE1126"/>',
    'Ecuador':'<rect width="24" height="12" y="0" fill="#FFD100"/><rect width="24" height="6" y="12" fill="#0A4EA3"/><rect width="24" height="6" y="18" fill="#E21F26"/><ellipse cx="12" cy="12" rx="3.3" ry="4" fill="#8a6a2f" stroke="#2f6bb5" stroke-width="1"/>',
    'República Dominicana':'<rect width="24" height="24" fill="#fff"/><rect width="10" height="10" fill="#002D62"/><rect x="14" width="10" height="10" fill="#CE1126"/><rect y="14" width="10" height="10" fill="#CE1126"/><rect x="14" y="14" width="10" height="10" fill="#002D62"/>',
    'Guatemala':'<rect width="24" height="24" fill="#fff"/><rect width="8" height="24" fill="#4997D0"/><rect x="16" width="8" height="24" fill="#4997D0"/><circle cx="12" cy="12" r="2.6" fill="#5b9a3c"/>',
    'Costa Rica':'<rect width="24" height="24" fill="#fff"/><rect width="24" height="4.8" fill="#002B7F"/><rect y="19.2" width="24" height="4.8" fill="#002B7F"/><rect y="9.6" width="24" height="4.8" fill="#CE1126"/><rect y="7.2" width="24" height="2.4" fill="#fff"/><rect y="14.4" width="24" height="2.4" fill="#fff"/>'
  };
  const EMP={bytes:null,D:null,loading:false};
  // El reporte (empresas.json) se carga una sola vez y solo en la consola de atención.
  function empresaData(){
    if(EMP.D) return EMP.D;
    if(!EMP.loading){
      EMP.loading=true;
      fetch(chrome.runtime.getURL('empresas.json')).then(r=>r.json()).then(D=>{
        const bin=atob(D.b64);const u=new Uint8Array(bin.length);for(let k=0;k<bin.length;k++)u[k]=bin.charCodeAt(k);
        EMP.bytes=u;EMP.D=D;updateEmpresaInfo();scheduleRefresh();
      }).catch(()=>{});
    }
    return null;
  }
  // Asesor logístico por ID de tienda (hojas Colombia, Ecuador, República Dominicana, Guatemala y Costa Rica; columnas B y J).
  const ASE={D:null,loading:false};
  function asesorData(){
    if(ASE.D) return ASE.D;
    if(!ASE.loading){ ASE.loading=true; fetch(chrome.runtime.getURL('asesores.json')).then(r=>r.json()).then(D=>{ASE.D=D;updateEmpresaInfo2();}).catch(()=>{}); }
    return null;
  }
  function lookupAsesor(id){ const D=asesorData(); if(!D||!/^\d{1,10}$/.test(id||'')) return null; const i=D.m[String(Number(id))]; return i===undefined?'':D.names[i]; }
  function lookupEmpresa(id){
    const D=empresaData(); if(!D||!/^\d{1,10}$/.test(id||'')) return null;
    const n=Number(id); if(n<1||n>=EMP.bytes.length||EMP.bytes[n]===255) return {missing:true};
    const b=EMP.bytes[n]; return {country:D.countries[b>>2],state:b&3,name:D.names[n]||''};
  }
  function flagNode(country){
    const wrap=document.createElement('span'); wrap.className='effi-flag'; wrap.title=country;
    if(FLAG_SVG[country]){
      wrap.innerHTML='<svg viewBox="0 0 24 24" width="26" height="26" aria-label="'+country+'"><defs><clipPath id="effi-flag-clip"><circle cx="12" cy="12" r="12"/></clipPath></defs><g clip-path="url(#effi-flag-clip)">'+FLAG_SVG[country]+'</g><circle cx="12" cy="12" r="11.5" fill="none" stroke="#0b2a6b" stroke-opacity=".25"/></svg>';
    } else { wrap.classList.add('effi-flag-other'); wrap.textContent=country; wrap.title='País sin bandera configurada'; }
    return wrap;
  }
  // ---- Motivo más recurrente por cliente (Reporte de Seguimientos comerciales, motivos.json; solo seguimientos de SAC/Soporte/Verificación) ----
  const MOT={D:null,loading:false,key:null};
  function motivoData(){
    if(MOT.D) return MOT.D;
    if(!MOT.loading){MOT.loading=true; fetch(chrome.runtime.getURL('motivos.json')).then(r=>r.json()).then(D=>{MOT.D=D;MOT.key=null;updateMotivo(true);}).catch(()=>{});}
    return null;
  }
  const nameKey=t=>{
    let v=String(t||'').replace(/\d[\d ]{6,}\d/g,'').split(/\s+-\s+/)[0];
    v=v.replace(/[^\p{L}\p{N}_\s]/gu,' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
    return (v.split(' ').length>=2 && v.length>=7) ? v : '';
  };
  const phoneKey=t=>{ for(const m of String(t||'').matchAll(/\d[\d ]{6,18}\d/g)){const d=m[0].replace(/\D/g,''); if(d.length>=8&&d.length<=13) return d.slice(-8);} return ''; };
  // Teléfono visible en el encabezado de la conversación (junto al nombre), si Effichat lo muestra.
  function chatPhoneKey(){
    const nameEl=document.querySelector('span.user-profile-show.name_from.text-reset.cursor-pointer');
    if(!nameEl||!nameEl.getClientRects().length) return '';
    const nr=nameEl.getBoundingClientRect(), root=document.getElementById('effi-followup-root');
    const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentElement;return (!p||/^(SCRIPT|STYLE|TEXTAREA)$/.test(p.tagName)||(root&&root.contains(p)))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
    const rg=document.createRange(); let n,txt=[];
    while((n=w.nextNode())){ if(!/\d{8}/.test(n.nodeValue.replace(/\s/g,''))) continue; rg.selectNodeContents(n); const r=rg.getBoundingClientRect(); if(r.width&&r.top>=nr.top-40&&r.bottom<=nr.bottom+40&&r.left>=nr.left-80) txt.push(n.nodeValue); }
    return phoneKey(txt.join(' '));
  }
  function lookupMotivo(){
    const D=motivoData(); if(!D) return null;
    const id=(document.getElementById('effi-id')?.value||'').trim();
    const person=document.getElementById('effi-person')?.value||detectedName||'';
    const pick=(a,how)=>a?{cat:D.cats[a[0]],n:a[1],t:a[2],how}:null;
    let r=null;
    if(/^\d{1,6}$/.test(id)) r=pick(D.id[id],'ID');
    if(!r){ const ph=chatPhoneKey()||phoneKey(person); if(ph) r=pick(D.ph[ph],'teléfono'); }
    if(!r){ const k=nameKey(person); if(k) r=pick(D.nm[k],'nombre'); }
    return r||{none:true};
  }
  function updateMotivo(force){
    const box=document.getElementById('effi-motivo'); if(!box) return;
    const key=(document.getElementById('effi-id')?.value||'').trim()+'|'+(document.getElementById('effi-person')?.value||detectedName||'');
    if(!force && key===MOT.key) return; MOT.key=key;
    const r=lookupMotivo(); box.textContent='';
    if(!r){ box.textContent='—'; return; }
    const b=document.createElement('span'); b.className='effi-motivo';
    if(r.none){ b.classList.add('effi-motivo-none'); b.textContent='Sin historial'; box.append(b); return; }
    b.textContent=r.cat; box.append(b);
    const sm=document.createElement('small'); sm.className='effi-motivo-sub';
    sm.textContent=r.n+' de '+r.t+' contactos ('+Math.round(100*r.n/r.t)+'%) · por '+r.how;
    sm.title='Seguimientos de soporte del '+MOT.D.from+' al '+MOT.D.to; box.append(sm);
  }
  function updateEmpresaInfo(){ try{updateMotivo(true);}catch(e){} updateEmpresaInfo2(); }
  function updateEmpresaInfo2(){
    const c=document.getElementById('effi-country'), e=document.getElementById('effi-estado'), n=document.getElementById('effi-empresa'), a=document.getElementById('effi-asesor'); if(!c||!e||!n) return;
    c.textContent=''; e.textContent=''; n.textContent=''; if(a){a.textContent='';a.classList.remove('effi-ase-none');}
    const r=lookupEmpresa(document.getElementById('effi-id')?.value.trim());
    if(!r){n.textContent='—'; c.textContent='—'; e.textContent='—'; if(a)a.textContent='—'; return;}
    if(r.missing){n.textContent='—'; c.textContent='—'; const m=document.createElement('span'); m.className='effi-estado effi-st-na'; m.textContent='No está en el reporte'; e.append(m); if(a)a.textContent='—'; return;}
    n.textContent=r.name||'—';
    c.append(flagNode(r.country));
    const names=['Activo','Suspendido','Cancelado'], cls=['effi-st-act','effi-st-sus','effi-st-can'];
    if(a){ const w=lookupAsesor(document.getElementById('effi-id')?.value.trim()); if(w===null) a.textContent='…'; else if(!w){a.textContent='Sin asesor asignado'; a.classList.add('effi-ase-none');} else a.textContent=w; }
    const p=document.createElement('span'); p.className='effi-estado '+cls[r.state]; p.textContent=names[r.state]; e.append(p);
  }
  // ---- Tema claro / oscuro: sigue el modo de la consola de atención ----
  function detectTheme(){
    const lum=c=>{const m=(c||'').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/); if(!m) return null; const a=m[4]===undefined?1:parseFloat(m[4]); if(a<0.5) return null; return (0.2126*m[1]+0.7152*m[2]+0.0722*m[3])/255;};
    const root=document.getElementById('effi-followup-root');
    for(const [fx,fy] of [[0.85,0.5],[0.85,0.3],[0.7,0.75],[0.95,0.5]]){
      let n=document.elementFromPoint(innerWidth*fx,innerHeight*fy);
      if(n&&root&&root.contains(n)) continue;
      while(n&&n.nodeType===1){ const l=lum(getComputedStyle(n).backgroundColor); if(l!==null) return l<0.45?'dark':'light'; n=n.parentElement; }
    }
    const marks=[document.documentElement,document.body].filter(Boolean).map(e=>(e.getAttribute('data-theme')||'')+' '+(e.getAttribute('data-bs-theme')||'')+' '+(typeof e.className==='string'?e.className:'')).join(' ').toLowerCase();
    return /\b(dark|night|oscuro)\b/.test(marks)?'dark':'light';
  }
  function applyTheme(){
    const root=document.getElementById('effi-followup-root'); if(!root) return;
    const t=detectTheme(); if(root.getAttribute('data-effi-theme')!==t) root.setAttribute('data-effi-theme',t);
  }
  // ---- Modo leads (COM_INS_07): buscar el contacto del lead por celular y ver el semáforo. Apagado por defecto. Solo LEE el CRM: no crea ni modifica nada. ----
  const LD=window.__effiLead;
  let leadOn=false, leadBusy=false;
  // Lectura del CRM con la sesión del usuario (misma idea que getDoc de effi.js).
  async function fetchHtml(url){
    const res=await fetch(url,{credentials:'include'});
    if(!res.ok) throw Error('No se pudo consultar el CRM (HTTP '+res.status+').');
    const html=await res.text();
    if(/\/ingreso/.test(res.url)||(/type=["']password["']/i.test(html)&&!/<table/i.test(html))) throw Error('Tu sesión de Effi venció. Inicia sesión y vuelve a intentarlo.');
    return html;
  }
  // 1) Contactos con ese número (por celular y por WhatsApp; el filtro del CRM es parcial, así que se vuelve a comparar exacto). 2) Si hay uno solo, su último seguimiento.
  async function leadSearch(phone){
    if(!LD) throw Error('Falta lead.js en la extensión.');
    const d=LD.digits(phone); if(d.length<8) throw Error('Escribe un número de al menos 8 dígitos.');
    const key=d.slice(-Math.min(10,d.length));
    const [a,b]=await Promise.all([fetchHtml(LD.contactsUrl('celular',key)),fetchHtml(LD.contactsUrl('whatsapp',key)).catch(()=>'')]);
    const seen=new Set(), all=[]; for(const c of [...LD.parseContacts(a),...LD.parseContacts(b)]) if(!seen.has(c.tercero)){seen.add(c.tercero); all.push(c);}
    const matches=LD.matchContacts(all.filter(c=>c.vigente!=='0'),d);
    const f=matches.length===1?LD.followupSummary(await fetchHtml(LD.followupsUrl(matches[0]))):null;
    return {matches,f,t:LD.traffic(matches,f&&f.last&&f.last.fecha,Date.now(),f)};
  }
  // Teléfono completo del chat abierto, si Effichat lo muestra junto al nombre del encabezado (como chatPhoneKey, pero con todos los dígitos).
  function chatPhoneFull(){
    const nameEl=document.querySelector('span.user-profile-show.name_from.text-reset.cursor-pointer');
    if(!nameEl||!nameEl.getClientRects().length) return '';
    const nr=nameEl.getBoundingClientRect(), root=document.getElementById('effi-followup-root');
    const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentElement;return (!p||/^(SCRIPT|STYLE|TEXTAREA)$/.test(p.tagName)||(root&&root.contains(p)))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
    const rg=document.createRange(); let n;
    while((n=w.nextNode())){
      if(!/\d{8}/.test(n.nodeValue.replace(/\s/g,''))) continue; rg.selectNodeContents(n); const r=rg.getBoundingClientRect();
      if(r.width&&r.top>=nr.top-40&&r.bottom<=nr.bottom+40&&r.left>=nr.left-80){ const m=/\d[\d ()+-]{6,18}\d/.exec(n.nodeValue); if(m){ const d=LD.digits(m[0]); if(d.length>=8&&d.length<=15) return d; } }
    }
    return '';
  }
  // Número probable del lead: el del encabezado del chat o, si el contacto no está guardado y Effichat lo nombra por su número, el nombre del chat.
  function leadPhoneGuess(){
    const m=/\d[\d ()+-]{6,18}\d/.exec(document.getElementById('effi-person')?.value||detectedName||''), d=m?LD.digits(m[0]):'';
    return chatPhoneFull()||(d.length>=8&&d.length<=15?d:'');
  }
  function leadPrefill(force){ const f=document.getElementById('effi-lead-phone'); if(f&&(force||!f.value.trim())) f.value=leadPhoneGuess(); }
  function leadOnChatChange(){ const out=document.getElementById('effi-lead-result'); if(out){out.textContent=''; out.className='effi-lead-result';} leadPrefill(true); }
  function renderLead(r){
    const out=document.getElementById('effi-lead-result'); if(!out) return; out.textContent='';
    out.className='effi-lead-result effi-lead-'+r.t.level; out.append(el('div',{class:'effi-lead-title'},r.t.title),el('div',{class:'effi-lead-hint'},r.t.hint));
    if(r.matches.length===1){
      const c=r.matches[0], l=r.f&&r.f.last;
      for(const x of ['Contacto: '+c.nombre+' · Tercero '+c.tercero, c.responsable?'Responsable asignado: '+c.responsable:'', l?'Último seguimiento: '+l.fecha.slice(0,10)+(l.responsable?' · '+l.responsable:''):'', l&&l.alerta?'Alerta de próximo seguimiento: '+l.alerta:'']) if(x) out.append(el('div',{class:'effi-lead-line'},x));
      const open=el('button',{type:'button',class:'effi-secondary'},'Ver seguimientos en el CRM'); open.addEventListener('click',()=>window.open(LD.followupsUrl(c),'_blank','noopener')); out.append(open);
    } else for(const m of r.matches.slice(0,5)) out.append(el('div',{class:'effi-lead-line'},m.nombre+' · Tercero '+m.tercero+(m.responsable?' · '+m.responsable:'')));
  }
  function leadSection(){
    const box=el('div',{id:'effi-lead',class:'effi-lead'});
    const tg=el('button',{type:'button',class:'effi-secondary'},leadOn?'✅ Modo leads activado':'⬜ Modo leads desactivado');
    const area=el('div',{class:'effi-lead-area'}); area.style.display=leadOn?'':'none';
    area.append(el('label',{},'Celular del lead'));
    const phone=el('input',{id:'effi-lead-phone',placeholder:'Número con o sin indicativo',inputmode:'tel'}); area.append(phone);
    const go=el('button',{type:'button',class:'effi-primary'},'Buscar contacto en el CRM'); area.append(go);
    area.append(el('div',{id:'effi-lead-result',class:'effi-lead-result',role:'status'}));
    tg.addEventListener('click',()=>{ leadOn=!leadOn; storageSet({effiLeadMode:leadOn}); tg.textContent=leadOn?'✅ Modo leads activado':'⬜ Modo leads desactivado'; area.style.display=leadOn?'':'none'; if(leadOn) leadPrefill(false); });
    go.addEventListener('click',async()=>{
      if(leadBusy) return; leadPrefill(false); leadBusy=true; go.textContent='Buscando…';
      try{ renderLead(await leadSearch(phone.value)); }
      catch(e){ const out=document.getElementById('effi-lead-result'); out.textContent=''; out.className='effi-lead-result effi-lead-blocked'; out.append(el('div',{class:'effi-lead-hint'},e.message||String(e))); }
      finally{ leadBusy=false; go.textContent='Buscar contacto en el CRM'; }
    });
    box.append(tg,area); if(leadOn) leadPrefill(false); return box;
  }
  function makePanel() {
    if(document.getElementById('effi-followup-root')) return;
    const root=el('div',{id:'effi-followup-root'});
    const launcher=el('button',{id:'effi-followup-launcher',type:'button',title:'Crear seguimiento en el CRM'},'CRM');
    launcher.addEventListener('click',()=>{const p=document.getElementById('effi-followup-panel');p.classList.toggle('effi-hidden');applyTheme();refreshDetected();refreshProgress();});
    const panel=el('section',{id:'effi-followup-panel',class:'effi-hidden'});
    const header=el('div',{class:'effi-header'}); header.append(el('strong',{class:'effi-header-title'},'CREAR SEGUIMIENTO CLIENTE'));
    const close=el('button',{class:'effi-close',type:'button'},'×'); close.addEventListener('click',()=>panel.classList.add('effi-hidden')); header.append(close);
    const body=el('div',{class:'effi-body'});
    const addField=(label,id,placeholder,value='')=>{body.append(el('label',{},label));const n=el('input',{id,placeholder});n.value=value;body.append(n);return n;};
    addField('ID Effi / empresa','effi-id','ID Effi del cliente');
    addField('Nombre del cliente / persona de contacto','effi-person','Nombre del encabezado de la conversación');
    const lookup=el('button',{type:'button',class:'effi-secondary'},'Verificar ID detectado'); lookup.addEventListener('click',verifyDetectedId); body.append(lookup);
    body.append(el('label',{},'Tipo de seguimiento'));
    const select=el('select',{id:'effi-type'}); select.append(el('option',{value:''},'Selecciona el tipo de seguimiento…')); TYPES.forEach(([v,l])=>select.append(el('option',{value:v},`${v} - ${l}`))); body.append(select);
    body.append(el('label',{},'Observación (plantilla editable)'));
    const observation=el('textarea',{id:'effi-observation',rows:'7'}); observation.value=OBS_TEMPLATE; body.append(observation);
    const info=el('div',{id:'effi-info'});
    const r0=el('div',{class:'effi-info-row effi-info-name'}); r0.append(el('span',{class:'effi-info-label'},'Empresa:'),el('span',{id:'effi-empresa',class:'effi-empresa-name'}));
    const r1=el('div',{class:'effi-info-row'}); r1.append(el('span',{class:'effi-info-label'},'País de operación:'),el('span',{id:'effi-country'}));
    const rA=el('div',{class:'effi-info-row'}); rA.append(el('span',{class:'effi-info-label'},'Asesor logístico:'),el('span',{id:'effi-asesor',class:'effi-asesor'}));
    const r2=el('div',{class:'effi-info-row'}); r2.append(el('span',{class:'effi-info-label'},'Estado:'),el('span',{id:'effi-estado'}));
    const r3=el('div',{class:'effi-info-row effi-info-motivo'}); r3.append(el('span',{class:'effi-info-label'},'Motivo frecuente:'),el('span',{id:'effi-motivo'}));
    info.append(r0,r1,rA,r2,r3); body.append(info); updateEmpresaInfo();
    const prepare=el('button',{type:'button',class:'effi-primary'},'Preparar en CRM'); prepare.addEventListener('click',prepareCRM); body.append(prepare);
    const progress=el('div',{id:'effi-progress',role:'status'}); progress.append(el('span',{class:'effi-dot'}),el('div',{id:'effi-progress-text'})); body.append(progress);
    body.append(el('div',{id:'effi-status',role:'status'},statusText));
    body.append(leadSection());
    body.addEventListener('input',onUserInput,true); body.addEventListener('change',onUserInput,true); panel.append(header,body); root.append(launcher,panel); document.documentElement.append(root); applyTheme();
    // Botón iluminado solo mientras el panel está abierto (cualquier forma de abrir/cerrar cambia la clase del panel).
    const syncLauncher=()=>launcher.classList.toggle('effi-open',!panel.classList.contains('effi-hidden'));
    new MutationObserver(syncLauncher).observe(panel,{attributes:true,attributeFilter:['class']}); syncLauncher();
    // Los modales de Effichat (p. ej. «Transferir chat») atrapan el foco y devuelven el cursor al modal; el panel debe seguir editable.
    ['focusin','focusout'].forEach(t=>window.addEventListener(t,e=>{ try{ if(e.composedPath().includes(root)) e.stopImmediatePropagation(); }catch(x){} },true));
    ['keydown','keyup','keypress'].forEach(t=>root.addEventListener(t,e=>e.stopPropagation()));
  }
  // Barra de estado: Pendiente (amarillo) -> Generado (verde). El background la actualiza cuando en la pestaña del CRM se pulsa «Crear seguimiento».
  function renderProgress(seg){
    const bar=document.getElementById('effi-progress'), txt=document.getElementById('effi-progress-text'); if(!bar||!txt) return;
    bar.classList.remove('effi-show','effi-pending','effi-done');
    if(!seg) return;
    const done=seg.status==='generado', draft=seg.status==='borrador';
    bar.classList.add('effi-show',done?'effi-done':'effi-pending');
    txt.textContent=''; const b=document.createElement('span'); b.textContent=done?'Generado':'Pendiente'; const sm=document.createElement('small');
    sm.textContent=done?('Seguimiento creado en el CRM (ID '+seg.empresaId+').'):draft?'Hay datos ingresados: pulsa «Preparar en CRM» y luego «Crear seguimiento» en el CRM.':'Falta pulsar «Crear seguimiento» en la pestaña del CRM.';
    txt.append(b,sm);
  }
  let dirty=false, lastSeg=null, doneInfo=null;
  // Un solo CRM por chat: si el chat ya tiene seguimiento generado se muestra «Generado» siempre que se abra ese chat.
  const OBS_TEMPLATE='ID: \nMODULO REFERENCIA:\nFALLA REPORTADA: \nSOLUCION BRINDADA:';
  const curId=()=>(document.getElementById('effi-id')?.value||'').trim();
  let doneKey='';
  // La clave es chat + ID: un «Generado» solo vale para ese ID en ese chat, nunca para otro cliente u otra interacción.
  async function loadDone(){ const n=detectedName, id=curId(); const key=n&&id?n+'|'+id:''; doneKey=key; if(!key){doneInfo=null;showProgress();return;} const st=await storageGet(['effiDone']); const d=(st.effiDone||{})[key]; if(key===doneKey){doneInfo=d?{status:'generado',empresaId:id}:null; showProgress();} }
  // Pendiente desde que el agente ingresa o cambia cualquier dato en el panel (no solo al pulsar Preparar).
  const showProgress=()=>{ const id=curId(); const own=lastSeg&&(!lastSeg.chat||lastSeg.chat===detectedName)&&String(lastSeg.empresaId)===id?lastSeg:null; renderProgress(own||doneInfo||(dirty?{status:'borrador'}:null)); };
  function onUserInput(e){
    if(!e.isTrusted) return;
    if(e.target&&e.target.id==='effi-observation') scheduleDraft();
    dirty=true; showProgress();
    if(e.target&&e.target.id==='effi-person') updateMotivo();
    if(e.target&&e.target.id==='effi-id'){ idManual=!!e.target.value.trim(); updateEmpresaInfo(); if(!idManual) scheduleRefresh(); }
  }
  function refreshProgress(){
    const panel=document.getElementById('effi-followup-panel'); if(!panel||panel.classList.contains('effi-hidden')) return;
    try{chrome.runtime.sendMessage({type:'segStatus'},r=>{void chrome.runtime.lastError;lastSeg=(r&&r.seg)||null; if(lastSeg&&lastSeg.status==='generado'&&(!lastSeg.chat||lastSeg.chat===detectedName)&&String(lastSeg.empresaId)===curId()) doneInfo={status:'generado',empresaId:lastSeg.empresaId}; showProgress();});}catch(e){}
  }
  setInterval(refreshProgress,2000);
  function setStatus(msg){statusText=msg;const n=document.getElementById('effi-status');if(n)n.textContent=msg;else showBanner(msg);}
  let idManual=false, prevChatId='', prevChatUntil=0, refreshTimer=null;
  // Evita recalcular en cada mutación del DOM de la consola.
  function scheduleRefresh(){ if(refreshTimer) return; refreshTimer=setTimeout(()=>{refreshTimer=null;refreshDetected();},450); }
  // La observación es de una sola interacción: se borra al cambiar de chat o cuando el ID pasa a ser otro.
  let lastObsId='';
  // Borrador de la plantilla por chat: se guarda mientras se edita y se recupera al volver a ese chat (1 día).
  let draftTimer=null;
  async function writeDraft(name,text){
    if(!name) return;
    const st=await storageGet(['effiDrafts']); const d=st.effiDrafts||{}; const lim=Date.now()-86400000;
    for(const k of Object.keys(d)) if((d[k].at||0)<lim) delete d[k];
    if(!text||text===OBS_TEMPLATE) delete d[name]; else d[name]={t:String(text).slice(0,1000),at:Date.now()};
    try{ chrome.storage.local.set({effiDrafts:d}); }catch(e){}
  }
  function scheduleDraft(){ clearTimeout(draftTimer); const n=detectedName; draftTimer=setTimeout(()=>writeDraft(n,document.getElementById('effi-observation')?.value),400); }
  async function loadDraft(){
    const n=detectedName; if(!n) return; const o=document.getElementById('effi-observation'); if(!o) return;
    const st=await storageGet(['effiDrafts']); const d=(st.effiDrafts||{})[n];
    if(n===detectedName&&d&&d.t&&(o.value===OBS_TEMPLATE||!o.value)) o.value=d.t;
  }
  function refreshDetected(){
    applyTheme();
    { const k=(detectedName||'')+'|'+curId(); if(detectedName&&k!==doneKey) loadDone(); else showProgress(); }
    const name=detectCustomerName();
    // Cambio de conversación = cambia el nombre del encabezado.
    const changed=!!(name && detectedName && name!==detectedName);
    if(changed){
      prevChatId=detectedId; prevChatUntil=Date.now()+4000; // el ID de la conversación anterior no se vuelve a traer mientras el chat nuevo termina de cargar
      detectedId=''; idManual=false;
      rootDocument=''; rootName=''; rootPhone='';
      for(const fieldId of ['effi-id','effi-person']){
        const field=document.getElementById(fieldId); if(field) field.value='';
      }
      const typeField=document.getElementById('effi-type'); if(typeField) typeField.value='';
      const obsField=document.getElementById('effi-observation'); if(obsField){ clearTimeout(draftTimer); writeDraft(detectedName,obsField.value); obsField.value=OBS_TEMPLATE; }
      dirty=false; lastSeg=null; doneInfo=null; showProgress(); updateEmpresaInfo(); try{leadOnChatChange();}catch(e){}
    }
    if(name) {
      const firstName=!detectedName; detectedName=name;
      if(changed||firstName){ loadDone(); loadDraft(); }
      const personField=document.getElementById('effi-person');
      if(personField && (changed || !personField.value.trim())) personField.value=name;
    }
    // ID automático: lo escrito por el cliente (con «ID»/«ID:» o solo el número). Si el agente ya escribió uno a mano, no se pisa.
    updateMotivo();
    if(idManual) return; // el agente ya escribió el ID: no se sigue leyendo la pantalla para el ID
    const id=detectId();
    if(id && !(id===prevChatId && Date.now()<prevChatUntil)){
      const field=document.getElementById('effi-id');
      if(id!==detectedId){
        detectedId=id;
        if(field && !idManual){ const prev=field.value.trim(); field.value=id; updateEmpresaInfo(); setStatus(prev&&prev!==id?('ID actualizado a '+id+' (el cliente lo corrigió en el chat; antes '+prev+').'):('ID '+id+' traído automáticamente del chat.')); }
      }
    }
  }
  function verifyDetectedId(){
    const id=detectId();
    if(!/^\d{1,10}$/.test(id||'')){ const L=visibleText().split(/\n/).filter(x=>x.trim()); return setStatus('No se encontró un ID en los mensajes del cliente (leí '+L.length+' líneas; últimas: '+L.slice(-3).map(x=>'«'+x.slice(0,40)+'»').join(' ')+'). Puedes escribir el ID manualmente.'); }
    detectedId=id; idManual=false;
    const field=document.getElementById('effi-id');
    if(field) field.value=id;
    updateEmpresaInfo();
    setStatus('ID Effi detectado en la conversación activa: '+id+'.');
  }
  function showBanner(msg){
    let b=document.getElementById('effi-lookup-banner');
    if(!b){b=document.createElement('div');b.id='effi-lookup-banner';b.title='Clic para cerrar';b.addEventListener('click',()=>b.remove());b.style.cssText='cursor:pointer;position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#0b2a4a;color:#fff;padding:12px 18px;border-radius:8px;font:14px/1.4 Arial,sans-serif;max-width:640px;box-shadow:0 4px 16px rgba(0,0,0,.35);white-space:pre-wrap';document.documentElement.append(b);}
    b.textContent='EFFI Seguimientos: '+msg+'\n(clic para cerrar)';
  }
  // La consulta de la empresa, la apertura de «Crear seguimiento comercial» y el llenado ocurren en la pestaña del CRM
  // (effi.js). Aquí solo se envían los datos del panel al background, sin abrir la pestaña de Empresas.
  async function prepareCRM(){
    const id=(document.getElementById('effi-id')?.value.trim() || '').trim();
    const type=document.getElementById('effi-type')?.value, person=document.getElementById('effi-person')?.value.trim();
    const observation=(document.getElementById('effi-observation')?.value??'').slice(0,1000);
    if(!/^\d{1,10}$/.test(id))return setStatus('No se detectó un ID Effi válido en el chat. Escríbelo en el campo ID Effi / empresa.');
    if(!type)return setStatus('Selecciona uno de los seis tipos de seguimiento antes de preparar CRM.');
    if(!person)return setStatus('No se detectó el nombre del cliente. Completa Persona de contacto antes de continuar.');
    if(doneInfo&&String(doneInfo.empresaId)===id&&!confirm('Este chat ya tiene un seguimiento generado (ID '+doneInfo.empresaId+'). La idea es un solo CRM por chat.\n\n¿Quieres crear otro de todas formas?')) return;
    const tipo={id:type,name:(TYPES.find(t=>t[0]===type)||[])[1]||''};
    setStatus('Enviando al CRM…');
    const r=await new Promise(res=>{try{chrome.runtime.sendMessage({type:'start',task:{empresaId:id,tipo,persona:person,observacion:observation,chat:detectedName||person}},x=>{void chrome.runtime.lastError;res(x);});}catch(e){res(null);}});
    if(!r||r.error) return setStatus('No se pudo abrir el CRM: '+((r&&r.error)||'la extensión no respondió. Recarga Effichat (F5) e inténtalo de nuevo.'));
    lastSeg={status:'pendiente',empresaId:id,chat:detectedName||person}; showProgress();
    setStatus('CRM abierto en otra pestaña: allí se consulta la empresa y se completa el formulario. Nada se guarda automáticamente.');
  }
  async function init(){
    if(!isEffiOrigin()) return;
    const stored=await storageGet(['effiSettings','effiLeadMode']); settings={...(stored.effiSettings||{})}; leadOn=!!stored.effiLeadMode;
    // Solo la consola de atención muestra el botón/panel.
    // Clic fuera del cuadro del CRM (o Escape) lo cierra; clics dentro del panel o en su botón no.
    const closeIfOutside=e=>{
      const panel=document.getElementById('effi-followup-panel'), root=document.getElementById('effi-followup-root');
      if(!panel||!root||panel.classList.contains('effi-hidden')) return;
      if(e.type==='keydown'){ if(e.key==='Escape') panel.classList.add('effi-hidden'); return; }
      if(e.composedPath && e.composedPath().includes(root)) return;
      panel.classList.add('effi-hidden');
    };
    document.addEventListener('pointerdown',closeIfOutside,true);
    document.addEventListener('keydown',closeIfOutside,true);
    if(isConsoleRoute()){makePanel(); refreshDetected();}
    // Lectura constante de la pantalla: al cargar mensajes anteriores (scroll), por cambios en el DOM y cada 2 s de respaldo.
    document.addEventListener('scroll',()=>{if(isConsoleRoute())scheduleRefresh();},true);
    setInterval(()=>{if(isConsoleRoute()&&!document.hidden&&document.getElementById('effi-followup-root'))refreshDetected();},2000);
    new MutationObserver(()=>applyTheme()).observe(document.documentElement,{attributes:true});
    if(document.body) new MutationObserver(()=>applyTheme()).observe(document.body,{attributes:true,attributeFilter:['class','data-theme','data-bs-theme','style']});
    document.addEventListener('click',()=>setTimeout(applyTheme,350),true);
    const observer=new MutationObserver(()=>{
      if(isConsoleRoute()){if(!document.getElementById('effi-followup-root'))makePanel();scheduleRefresh();}
      else {document.getElementById('effi-followup-root')?.remove();}
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true});
    window.addEventListener('popstate',()=>{if(isConsoleRoute()){if(!document.getElementById('effi-followup-root'))makePanel();refreshDetected();}else document.getElementById('effi-followup-root')?.remove();});
    const idField=document.getElementById('effi-id'),personField=document.getElementById('effi-person');
    if(idField && detectedId) idField.value=detectedId;
    if(personField&&!personField.value&&detectedName)personField.value=detectedName;
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
