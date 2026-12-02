"use strict";
const $ = id=>document.getElementById(id);
let rows=[], events=[], selected=null, revision=0, clockOffset=0, connected=false, polling=false;
function dateText(value) {
  return new Intl.DateTimeFormat(language==='az'?'az-AZ':'en-GB',{dateStyle:'short',timeStyle:'medium'}).format(new Date(value));
}
function showLogin() {
  revision++;
  rows=[];events=[];selected=null;
  $('runs').replaceChildren(); $('events').replaceChildren(); $('detail-name').textContent='';
  $('details').hidden=true; $('dashboard').hidden=true; $('logout').hidden=true; $('login-panel').hidden=false;
}
function runReference(row) {
  return t('runReference', {id:row.id.slice(0,8)});
}
function display() {
  const activeButton=document.activeElement?.dataset.run;
  const list=document.createDocumentFragment();
  for (const row of rows) {
    const tr=document.createElement('tr');
    tr.dataset.run=row.id;
    const name=document.createElement('button');
    name.className='run-name';name.dataset.run=row.id;name.textContent=row.username;
    name.setAttribute('aria-expanded',String(selected===row.id));name.setAttribute('aria-controls','details');
    const reference=document.createElement('small');
    reference.className='run-reference';
    reference.textContent=runReference(row);
    reference.title=row.id;
    const student=tr.insertCell();
    student.append(name,reference);
    const stale=Date.now()+clockOffset-Date.parse(row.updated_at)>90000;
    const status=row.finished?'finished':!connected||stale?'unknown':row.visibility;
    for (const value of [row.question+'/50',t(status),t(row.visibility),dateText(row.updated_at),row.hidden_count,t(row.finished?'finished':'activeRun')])
      tr.insertCell().textContent=value;
    list.append(tr);
  }
  $('runs').replaceChildren(list);
  if(activeButton) Array.from($('runs').querySelectorAll('button')).find(b=>b.dataset.run===activeButton)?.focus({preventScroll:true});
  $('empty').hidden=rows.length>0;
  const current=rows.find(row=>row.id===selected);
  $('details').hidden=!current;
  if (!current) return;
  $('detail-name').textContent=current.username+' · '+runReference(current);
  $('events').replaceChildren(...events.map(event=>{
    const item=document.createElement('li');
    item.textContent=dateText(event.occurred_at)+' — '+t('question')+' '+event.question+' — '+
      t(event.visibility==='visible'?'visibleAgain':'hidden');
    return item;
  }));
  $('no-events').hidden=events.length>0;
}
async function allPages(action,payload={}) {
  const result=new Map();
  for (let offset=0;;offset+=200) {
    const page=await classroomAPI(action,{...payload,offset});
    clockOffset=page.now-Date.now();
    // New enrollments can move a row across an offset boundary during a poll.
    for (const row of page.rows) result.set(row.id,row);
    if(page.rows.length<200) return Array.from(result.values());
  }
}
async function refresh() {
  const version=revision;
  try {
    const next=await allPages('dashboard');
    if(version!==revision) return;
    rows=next;connected=true;
    $('dashboard').hidden=false;$('logout').hidden=false;$('login-panel').hidden=true;
    const id=selected;
    if(id) {
      const nextEvents=await allPages('timeline',{run:id});
      if(version!==revision || id!==selected) return;
      events=nextEvents;
    }
    showMessage($('dashboard-message'),'');
    display();
  } catch(error) {
    if(version!==revision) return;
    if(error.status===401 || error.status===403) {
      const wasSignedIn=!$('dashboard').hidden;
      showLogin();
      showMessage($('dashboard-message'),wasSignedIn || error.status===403 ? errorKey(error) : '');
    } else {
      connected=false;display();
      showMessage($('dashboard-message'),errorKey(error));
    }
  }
}
$('runs').addEventListener('click',event=>{
  const id=event.target.closest('tr')?.dataset.run;
  if(!id) return;
  selected=id===selected?null:id;
  revision++;events=[]; display();
  if(selected) {showMessage($('dashboard-message'),'loading');void refresh();}
});
$('login-form').addEventListener('submit',async event=>{
  event.preventDefault(); revision++;
  const button=event.currentTarget.querySelector('button');button.disabled=true;
  showMessage($('dashboard-message'),'connecting');
  try {
    await classroomAPI('login',{username:$('login-name').value,password:$('login-password').value});
    $('login-password').value='';
    await refresh();
  } catch(error) {showMessage($('dashboard-message'),errorKey(error));}
  finally {button.disabled=false;}
});
$('logout').addEventListener('click',async ()=>{
  // Clear the displayed records immediately, including when the network is offline.
  showLogin();
  $('login-panel').hidden=true;
  $('logout').hidden=false;
  $('logout').disabled=true;
  showMessage($('dashboard-message'),'connecting');
  try {
    await classroomAPI('logout');
    showLogin();
    showMessage($('dashboard-message'),'');
  } catch {
    showMessage($('dashboard-message'),'retryLogout');
  } finally {
    $('logout').disabled=false;
  }
});
$('language').addEventListener('change',event=>{
  language=event.target.value;try {localStorage.setItem(LANGUAGE_KEY,language);} catch {}
  localizeControls();display();
});
window.addEventListener('storage',event=>{
  if(event.key!==LANGUAGE_KEY) return;
  language=event.newValue==='az'?'az':'en';localizeControls();display();
});
localizeControls();
void refresh();
setInterval(async ()=>{
  if(polling || $('dashboard').hidden) return;
  polling=true;
  try {await refresh();} finally {polling=false;}
},4000);
