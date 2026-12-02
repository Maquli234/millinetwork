"use strict";
// The quiz save, classroom enrollment and durable outbox have independent lifetimes.
const classroomReporting = (() => {
  const joins='blues-lab.class.join.', pending='blues-lab.class.pending.';
  let active=null, lastQuestion=0, lastVisibility=null, flushing=false;
  let lastTime=0;
  function enrollment(id) {
    try {return JSON.parse(localStorage.getItem(joins+id));} catch {return null;}
  }
  function status(key) {showMessage(document.getElementById('report-status'),key);}
  async function start(run,name) {
    const join=async () => {
      const key=joins+run.id;
      const previous=enrollment(run.id);
      if (previous?.joined) return;
      // Persist the ID before the request so a lost acknowledgement can retry it.
      const entry=previous || {
        id:/^[0-9a-f-]{36}$/i.test(run.id) ? run.id : crypto.randomUUID(), name, joined:false
      };
      entry.name=name;
      localStorage.setItem(key,JSON.stringify(entry));
      await classroomAPI('studentSession');
      await classroomAPI('start',{id:entry.id,name:entry.name,question:Math.min(run.history.length+1,50),visibility:document.visibilityState});
      entry.joined=true;
      localStorage.setItem(key,JSON.stringify(entry));
    };
    if (navigator.locks) await navigator.locks.request('quiz-class-start',join);
    else await join();
  }
  function enqueue(kind,question,visibility) {
    // A separate key per observation allows multiple tabs to append without replacing one another.
    const id=crypto.randomUUID();
    lastTime=Math.max(Date.now(),lastTime+1);
    const event={id,run:active.id,kind,question,visibility,at:new Date(lastTime).toISOString()};
    localStorage.setItem(pending+id,JSON.stringify(event));
    void flush();
  }
  function queued() {
    return Object.keys(localStorage).filter(k=>k.startsWith(pending))
      .map(k=>JSON.parse(localStorage.getItem(k))).filter(Boolean)
      .sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
  }
  async function flush() {
    if (flushing) return;
    flushing=true;
    try {
      const drain=async () => {
        const inaccessible=new Set();
        while (true) {
          const events=queued().filter(event=>!inaccessible.has(event.run));
          if (!events.length) break;
          if (!navigator.onLine) {status('syncPending');return;}
          for (const event of events) {
            if (inaccessible.has(event.run)) continue;
            try {
              await classroomAPI('report',event);
              localStorage.removeItem(pending+event.id);
            } catch (error) {
              // A past run may belong to a session whose cookies were cleared.
              // Keep its observations without holding up a new student's run.
              if (error.status!==403) throw error;
              inaccessible.add(event.run);
            }
          }
        }
        status(inaccessible.has(active?.id) ? 'sessionLost' : '');
      };
      if (navigator.locks) await navigator.locks.request('quiz-class-outbox',drain);
      else await drain();
    } catch (error) {status(error.status===401 ? 'sessionLost' : 'syncPending');}
    finally {flushing=false;}
  }
  function update(run,entry) {
    if (!entry?.joined) {active=null;return;}
    const current=Math.min(run.history.length+1,50);
    const visibility=document.visibilityState;
    if (run.history.length===50 || (run.history.length===49 && finished(run.tries,currentQuestion(run)))) {
      if (!entry.ended) {
        active=entry;
        enqueue('finish',50,visibility);
        localStorage.setItem(joins+run.id,JSON.stringify({...entry,ended:true}));
      }
      active=null;
      return;
    }
    if (entry.ended) {active=null;return;}
    if (active?.id!==entry.id || current!==lastQuestion) {
      if (active?.id!==entry.id) lastVisibility=visibility;
      active=entry; lastQuestion=current;
      enqueue('snapshot',current,visibility);
    }
  }
  document.addEventListener('visibilitychange',()=>{
    const current=document.visibilityState;
    if (!active || current===lastVisibility || !['visible','hidden'].includes(current)) return;
    try {
      enqueue('transition',lastQuestion,current);
      lastVisibility=current;
    } catch {status('outboxFailed');}
  });
  // Heartbeats establish freshness. Only visibilitychange can generate a transition.
  setInterval(()=>{
    try {
      if (active && navigator.onLine && !flushing && !queued().some(event=>event.run===active.id))
        enqueue('snapshot',lastQuestion,document.visibilityState);
      else void flush();
    } catch {status('outboxFailed');}
  },30000);
  window.addEventListener('online',flush);
  window.addEventListener('offline',()=>{if(active) status('syncPending');});
  window.addEventListener('pageshow',flush);
  return {enrollment,start,update};
})();
