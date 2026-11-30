const form=document.getElementById("settings");const status=document.getElementById("status");
const defaults={crmUrl:"https://effi.com.co/app/seguimiento_comercial"};
chrome.storage.local.get(["effiSettings"],({effiSettings={}})=>{for(const [k,v] of Object.entries({...defaults,...effiSettings})){if(form.elements[k])form.elements[k].value=v||"";}});
form.addEventListener("submit",e=>{e.preventDefault();const data={...defaults};for(const el of form.elements){if(el.name)data[el.name]=el.value.trim();}chrome.storage.local.set({effiSettings:data},()=>{status.textContent="Configuración guardada.";});});
