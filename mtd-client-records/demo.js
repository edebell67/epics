/* Made-up client and records. Nothing leaves this page or is saved. */
(function(){'use strict';var $=function(i){return document.getElementById(i)};
function el(t,a,k){var e=document.createElement(t);Object.keys(a||{}).forEach(function(x){if(x==='text')e.textContent=a[x];else if(x.slice(0,2)==='on')e.addEventListener(x.slice(2),a[x]);else if(a[x]===true)e.setAttribute(x,'');else if(a[x]!==false&&a[x]!=null)e.setAttribute(x,a[x])});(k||[]).forEach(function(c){c&&e.appendChild(c)});return e}
var START='2027-04-06',END='2027-07-05',S,busy=false,clock=[];
var FILES=[{n:'receipt-photo.jpg',t:'Receipt',how:'Photo. This is the only file that would need AI.',img:true},{n:'invoice-1042.pdf',t:'Sales invoice',how:'PDF with text. No AI needed.'},{n:'bank-april.csv',t:'Bank statement',how:'Spreadsheet. No AI needed.'}];
function lines(){return[[0,'receipt','2027-04-09','Example Trade Paints',-8460],[1,'invoice','2027-06-14','Invoice 1042',148000,'sign'],[2,'bank','2027-04-06','CLIENT PAYMENT HALL',64000],[2,'bank','2027-04-09','EXAMPLE TRADE PAINTS',-8460],[2,'bank','2027-04-12','FUEL STATION A20',-5210],[2,'bank','2027-04-16','CLIENT PAYMENT KING',125000],[2,'bank','2027-04-21','PHONE BILL',-2800],[2,'bank','2027-04-21','PHONE BILL',-2800],[2,'bank','31/04/2027','TOOL HIRE',-4500]].map(function(r,i){return{id:i,f:r[0],kind:r[1],date:r[2],what:r[3],p:r[4],sign:!!r[5],ok:false}})}
function fresh(){clock.forEach(clearTimeout);clock=[];busy=false;S={step:'ask',L:[],agree:false,msg:'',tries:0,at:'',imp:'none',ledger:[],already:0,added:0}}
function money(p){return(p<0?'-':'')+'£'+(Math.abs(p)/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})}
function real(d){var m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(d);if(!m)return false;var x=new Date(Date.UTC(+m[1],m[2]-1,+m[3]));return x.getUTCMonth()===m[2]-1&&x.getUTCDate()===+m[3]}
function day(d){return real(d)?+d.slice(8)+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+d.slice(5,7)-1]+' '+d.slice(0,4):d}
function typed(v){var m=/^\s*(\d{1,2})[\/. -](\d{1,2})[\/. -](\d{4})\s*$/.exec(v);return m?m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2):v.trim()}
function check(r){var stop=[],look=[];if(!real(r.date))stop.push('30 April is the last day of April. Check the date');if(!stop.length&&(r.date<START||r.date>END))stop.push('This date is outside the period');if(stop.length&&!/^31\/04\/2027$|^2027-04-31$/.test(r.date)&&!real(r.date))stop[0]='Check the date';
if(S.L.some(function(x){return x!==r&&x.date===r.date&&x.what===r.what&&x.p===r.p}))look.push('This looks like a repeat. Are both real?');
if(r.kind!=='bank'&&S.L.some(function(x){return x.kind==='bank'&&Math.abs(x.p)===Math.abs(r.p)&&real(x.date)&&real(r.date)&&Math.abs(new Date(x.date)-new Date(r.date))<=5*864e5}))look.push("This may be the same payment as a bank line. It's kept as evidence, not added twice");
if(r.sign)look.push('Did you receive this money? If you paid it, tell your accountant');return{stop:stop,look:look}}
function open(){return S.L.filter(function(r){var c=check(r);return c.stop.length||c.look.length&&!r.ok}).length}
function bank(){return S.L.filter(function(r){return r.kind==='bank'})}
function sum(R){return R.reduce(function(a,r){return a+r.p},0)}
function change(){S.agree=false;S.msg='';draw()}
function add(){if(S.step!=='ask')return;S.L=lines();S.step='check';draw()}
function wait(ms,fn){clock.push(setTimeout(fn,ms))}
function send(){if(busy||S.step!=='check'||!S.agree||open())return;busy=true;S.msg='';S.tries++;draw();wait(900,function(){busy=false;
 if($('prob').value==='folder'&&S.tries===1){S.msg="Not sent. Your accountant's folder could not be reached. Your files are still here. Try again.";draw();return}
 S.step='sent';S.at='5 July 2027, 10:15';S.imp='wait';draw();wait(1100,take)})}
function same(a,b){return a.date===b.date&&a.p===b.p&&a.what===b.what}
function take(){if(S.step!=='sent')return;var q=$('prob').value,B=bank();if(q==='feed')S.ledger=[B[0],B[1]].map(function(r){return{date:r.date,what:r.what,p:r.p,by:'Bank feed'}});
 S.already=B.filter(function(r){return S.ledger.some(function(x){return same(x,r)})}).length;if(S.already){S.imp='held';draw();return}load(B);if(q==='reply'){S.imp='unsure';draw();wait(2600,confirm);return}confirm()}
function load(R){S.added=R.length;S.total=sum(R);R.forEach(function(r){S.ledger.push({date:r.date,what:r.what,p:r.p,by:'This delivery'})})}
function confirm(){var M=S.ledger.filter(function(x){return x.by==='This delivery'});S.imp=M.length===S.added&&sum(M)===S.total?'done':'check';draw()}
function onlyNew(){if(S.imp!=='held')return;load(bank().filter(function(r){return!S.ledger.some(function(x){return same(x,r)})}));confirm()}
function lineBox(r){var c=check(r),flag=c.stop.length||c.look.length&&!r.ok,k=[el('div',{class:'line'},[el('span',{text:day(r.date)+' · '+r.what}),el('span',{text:money(r.p)})])];
 c.stop.forEach(function(t){k.push(el('p',{class:'iss',text:t}))});if(!r.ok)c.look.forEach(function(t){k.push(el('p',{class:'iss',text:t}))});
 if(S.step==='check'&&(c.stop.length||r.fixed)){var i=el('input',{type:'text',id:'d'+r.id,inputmode:'numeric',placeholder:'dd/mm/yyyy',onchange:function(e){r.date=typed(e.target.value);r.fixed=true;change()}});i.value=real(r.date)?r.date.split('-').reverse().join('/'):r.date;k.push(el('label',{class:'f',for:'d'+r.id,text:'Date'}),i)}
 if(S.step==='check'&&c.look.length&&!c.stop.length){var b=el('input',{type:'checkbox',id:'k'+r.id,onchange:function(e){r.ok=e.target.checked;change()}});b.checked=r.ok;k.push(el('label',{class:'chk',for:'k'+r.id},[b,el('span',{text:"I've checked. It's right"})]))}
 return el('div',{class:'row'+(flag?' flag':'')},k)}
function client(){var b=$('c');b.textContent='';b.appendChild(el('p',{class:'mut',text:'Example Accounts. For Alex Decorator, 6 April to 5 July 2027'}));
 if(S.step==='ask'){b.appendChild(el('h3',{text:'What we need from you'}));b.appendChild(el('ul',{class:'need'},FILES.map(function(f){return el('li',{text:f.t})})));b.appendChild(el('button',{id:'add',class:'pri',type:'button',text:'Add the three sample files',onclick:add}));b.appendChild(el('p',{class:'mut',text:'In the real page, clients take a photo or choose their own files.'}));return}
 if(S.step==='sent'){b.appendChild(el('div',{class:'goodmsg',id:'rec'},[el('h3',{text:'Delivered to Example Accounts'}),el('p',{text:'Reference C01-DEMO. 3 files and 9 lines arrived on '+S.at+'. Every file was read back and matched.'})]));b.appendChild(el('p',{text:'7 bank lines were prepared for FreeAgent. Your accountant decides how they are treated.'}));return}
 FILES.forEach(function(f,i){b.appendChild(el('h3',{text:f.n}));b.appendChild(el('p',{class:'mut',text:f.how}));if(f.img)b.appendChild(el('img',{class:'photo',src:'sample-receipt.jpg',alt:'Made-up paint shop receipt for £84.60'}));S.L.filter(function(r){return r.f===i}).forEach(function(r){b.appendChild(lineBox(r))})});
 var n=open(),g=el('div',{id:'go',class:'row'},[el('h3',{text:n?n+(n===1?' line needs':' lines need')+' your attention':'Ready to send'})]),a=el('input',{type:'checkbox',id:'agree',disabled:n>0||busy,onchange:function(e){S.agree=e.target.checked;draw()}});a.checked=S.agree;
 g.appendChild(el('label',{class:'chk',for:'agree'},[a,el('span',{text:'I have checked these lines and they match my files.'})]));if(S.msg)g.appendChild(el('p',{class:'badmsg',role:'alert',text:S.msg}));
 g.appendChild(el('button',{id:'send',class:'pri',type:'button',disabled:!S.agree||n>0||busy,text:busy?'Sending…':S.tries?'Try again':'Send to my accountant',onclick:send}));b.appendChild(g)}
function practice(){var b=$('p'),sent=S.step==='sent';b.textContent='';b.appendChild(el('p',{class:'mut',text:'Example Accounts, 6 April to 5 July 2027'}));
 var T={none:'Nothing to import yet',wait:'Checking the delivery…',unsure:"FreeAgent didn't reply. It will look before sending anything again.",held:S.already+' of 7 lines are already there, from a bank feed. Nothing has been added.',done:S.added+' lines, '+money(S.total||0)+', found in FreeAgent. The number and total match.'+(S.already?' '+S.already+' were already there, so not added again.':''),check:'The lines need checking.'};
 var ok=function(x,t){return el('span',{class:'tag'+(x?'':' h'),text:t})};
 b.appendChild(el('ul',{class:'stage'},[el('li',{},[el('b',{text:'1. Records from Alex Decorator'}),ok(sent,sent?'Received':'Not received yet'),sent?null:el('p',{class:'mut',text:'Reminder ready to copy: "Hi Alex, we still need your bank statement, receipts and sales invoices."'})]),
 el('li',{},[el('b',{text:'2. Your folder'}),ok(sent,sent?'3 originals, 9 confirmed lines':'Empty'),sent?el('p',{class:'mut',text:'1 date changed by the client. The original file is unchanged. The receipt and invoice are kept as evidence, not imported as payments.'}):null]),
 el('li',{id:'imp'},[el('b',{text:'3. Your accounting system (FreeAgent, imitated)'}),ok(S.imp==='done',{none:'Waiting',wait:'Checking',unsure:'Not confirmed',held:'Waiting for you',done:'Imported and matched',check:'Check'}[S.imp]),el('p',{text:T[S.imp]}),S.imp==='held'?el('button',{id:'onlynew',type:'button',text:'Import only the new lines',onclick:onlyNew}):null])]));
 if(S.ledger.length&&S.imp!=='unsure'){b.appendChild(el('h3',{text:'Lines now in FreeAgent'}));b.appendChild(el('div',{class:'scroll'},[el('table',{id:'led'},[el('thead',{},[el('tr',{},['Date','Description','Added by'].map(function(h){return el('th',{text:h})}).concat([el('th',{class:'n',text:'Amount'})]))]),el('tbody',{},S.ledger.map(function(x){return el('tr',{},[el('td',{text:day(x.date)}),el('td',{text:x.what}),el('td',{text:x.by}),el('td',{class:'n',text:money(x.p)})])}))])]))}
 b.appendChild(el('p',{class:'mut',text:'You still decide how each line is treated. Nothing is sent to HMRC from here.'}))}
function draw(){var at=document.activeElement&&document.activeElement.id;client();practice();if(at&&$(at)&&document.activeElement!==$(at))$(at).focus({preventScroll:true});
 $('tSum').textContent=$('prob').value?$('prob').selectedOptions[0].textContent:'';$('prob').disabled=busy||S.step==='sent';$('probNote').textContent=S.step==='sent'?'Press Start again to try another one.':''}
$('prob').addEventListener('change',draw);$('reset').addEventListener('click',function(){stop();end();$('prob').value='';fresh();draw();$('client').scrollIntoView({block:'start'})});
/* guided tour: presses the same buttons */
function agreeSend(){S.agree=true;draw();send()}
var T=[['The client opens a link','No password or app. It lists what the practice is waiting for.','client',function(){$('prob').value='';fresh();draw()}],
['They add three files','A photo, a PDF invoice and a bank CSV. Only the photo would need AI.','client',function(){add()}],
['Five lines need a look','A date that does not exist, two that may be a repeat, a receipt that matches a bank line, and an invoice that could be money in or out.','client',function(){}],
['The client settles them','They correct the date and tick each line they have checked. Nothing doubtful can be sent.','go',function(){S.L.forEach(function(r){if(!real(r.date)){r.date='2027-04-30';r.fixed=true}r.ok=true});change()}],
["The first try fails","This time the practice's folder can't be reached. The page says so and keeps the files.",'go',function(){$('prob').value='folder';agreeSend()}],
['The second try works','The client gets a receipt only after every file has been read back and matched.','client',function(){agreeSend()}],
['The lines reach the accounting system','Seven bank lines go in. They are read back, and the number and total match what the client confirmed.','practice',function(){}],
['Nothing is counted twice','The receipt and invoice stay as evidence. If a bank feed had already brought a line in, it would wait for the practice.','practice',function(){}],
['That is the whole job','The client did the checking. The practice typed nothing. Now try a problem yourself, or request a callback.','trouble',function(){$('trouble').open=true}]];
var n=-1,timer=0,on=false;function mark(x){Array.prototype.forEach.call(document.querySelectorAll('.hl'),function(e){e.classList.remove('hl')});if(x){x.classList.add('hl')}}
function buttons(){var last=n>=T.length-1;$('tPlay').disabled=on||last;$('tPause').disabled=!on;$('tNext').disabled=last;$('tRestart').disabled=n<0;$('tPlay').textContent=n<0?'Play':'Continue';$('tProg').textContent=n<0?T.length+' steps, about a minute and a half':'Step '+(n+1)+' of '+T.length}
function go(i){clearTimeout(timer);if(busy){timer=setTimeout(function(){go(i)},300);return}n=i;var s=T[i];$('tBox').hidden=false;$('tHead').textContent=s[0];$('tText').textContent=s[1];s[3]();var x=$(s[2]);mark(x);var r=x.getBoundingClientRect(),h=$('tour').getBoundingClientRect().height+14;window.scrollTo(0,window.scrollY+r.top-h);if(n===T.length-1)on=false;buttons();if(on)timer=setTimeout(function(){go(n+1)},9000)}
function stop(){clearTimeout(timer);on=false;buttons()}function end(){n=-1;$('tBox').hidden=true;mark();buttons()}
$('tPlay').addEventListener('click',function(){on=true;go(n+1)});$('tPause').addEventListener('click',stop);$('tNext').addEventListener('click',function(){var w=on;stop();on=w;go(n+1)});$('tRestart').addEventListener('click',function(){on=true;go(0)});
fresh();draw();buttons()})();
