"use strict";
async function classroomAPI(action, payload = {}) {
  const response = await fetch('/api/classroom', {
    method:'POST', credentials:'same-origin', cache:'no-store', keepalive:action==='report',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,...payload}),
    signal:AbortSignal.timeout(20000)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), {key:data.error, status:response.status});
  return data;
}
function showMessage(element, key) {
  if (key) {element.dataset.text=key; element.textContent=t(key);}
  else {delete element.dataset.text; element.textContent='';}
}
function localizeControls() {
  document.documentElement.lang=language;
  document.getElementById('language').value=language;
  document.querySelectorAll('[data-text]').forEach(el=>{ el.textContent=t(el.dataset.text,el.dataset); });
  document.querySelectorAll('[data-label]').forEach(el=>el.setAttribute('aria-label',t(el.dataset.label)));
}
function errorKey(error) {
  return Object.hasOwn(UI_TEXT,error.key) ? error.key : 'unavailable';
}
