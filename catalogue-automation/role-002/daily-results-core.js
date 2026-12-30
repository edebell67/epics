/* Daily results: shared rules. Status is worked out from the counts, never taken from the process.
   Data for this proposal lives in daily-results-data.js. Sample runs have no dates, so they are
   shown against the last working days. For live use set live:true and give each run a date. */
window.DailyResults=(()=>{
 const D=window.DAILY_RESULTS,num=x=>typeof x=='number'&&isFinite(x);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const work=[];for(let d=new Date();work.length<Math.max(1,D.runs.length);d.setDate(d.getDate()-1))if(d.getDay()%6)work.unshift(iso(d));
 const runs=D.runs.map((r,i)=>D.live?r:{...r,date:work[i]}).sort((a,b)=>a.date<b.date?-1:1);
 function state(l){
  if(!num(l.done)||!num(l.received))return{c:'bad',t:'No result',s:'This task sent no result, so it is treated as not run.'};
  const seen=l.done+(l.rejected||0)+(l.waiting||0),gap=l.received-seen;
  if(gap)return{c:'bad',t:gap>0?gap+' not completed':'Counts disagree',s:`${l.received} came in, but ${seen} are accounted for.`};
  if(l.waiting)return{c:'wait',t:l.waiting+(l.waiting==1?' needs':' need')+' a decision'};
  return{c:'ok',t:l.rejected?'Done, '+l.rejected+' rejected':'Done'};
 }
 const add=(r,k)=>r.lines.reduce((a,l)=>a+(+l[k]||0),0);
 const sum=r=>{const bad=r.lines.filter(l=>state(l).c=='bad').length;return{bad,wait:add(r,'waiting'),rej:add(r,'rejected'),ok:r.lines.length-bad,n:r.lines.length}};
 const verdict=s=>s.bad?`${s.bad} of ${s.n} tasks ${s.bad==1?'needs':'need'} fixing`:s.wait?`Everything ran. ${s.wait} ${s.wait==1?'item needs':'items need'} a decision.`:'Everything ran and the counts add up.';
 const extra=l=>[l.rejected&&l.rejected+' rejected',l.waiting&&l.waiting+' waiting',l.retried&&`${l.retried} ${l.retryWord||'retried'} successfully`].filter(Boolean).join(', ');
 const nice=(d,o={weekday:'long',day:'numeric',month:'long',year:'numeric'})=>new Date(d+'T12:00').toLocaleDateString('en-GB',o);
 const late=D.live&&runs.length&&runs.at(-1).date<work.at(-1);
 const box=document.getElementById('daily-results-panel');
 if(box&&runs.length){const r=runs.at(-1);box.innerHTML=`<p class="dr-v">${esc(late?'No run received since '+nice(r.date):verdict(sum(r)))}</p><ul>${r.lines.map(l=>{const t=state(l),e=extra(l);return`<li><b>${num(l.done)?l.done.toLocaleString('en-GB'):'–'}</b><span>${esc(l.says)}${e?', '+esc(e):''}</span><em class="dr-${t.c}">${esc(t.t)}</em></li>`}).join('')}</ul>`}
 return{D,runs,state,sum,verdict,extra,nice,late,num,esc};
})();
