(function(){'use strict';var f=document.getElementById('f'),E=document.getElementById('err'),B=document.getElementById('send'),MAIL='edward.bell@thetechprinciple.com';
f.addEventListener('submit',async function(ev){ev.preventDefault();if(f.elements._honey.value)return;var v=function(k){return f.elements[k].value.trim()},c=v('contact');
if(!v('name')||!v('business')){E.textContent='Add your name and practice name.';return}
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)&&c.replace(/\D/g,'').length<10){E.textContent='Enter a full email address or mobile number.';return}
if(!f.elements.ok.checked){E.textContent='Tick the box so we can contact you.';return}
B.disabled=true;B.textContent='Sending…';E.textContent='';var ac=new AbortController(),tm=setTimeout(function(){ac.abort()},240000),sl=setTimeout(function(){B.textContent='Still sending…';E.textContent='This can take a couple of minutes. Please keep this page open.'},8000);
try{var r=await fetch('https://formsubmit.co/ajax/'+MAIL,{method:'POST',signal:ac.signal,headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({_subject:'Client records page: '+v('business'),_template:'table',_captcha:'false',name:v('name'),practice:v('business'),contact:c,software:v('software_used'),next_step:v('intent')})}),j=await r.json();if(!r.ok||String(j.success)!=='true')throw 0;f.classList.add('hidden');document.getElementById('done').classList.remove('hidden')}
catch(x){B.disabled=false;B.textContent='Send my request';E.textContent=ac.signal.aborted?"This is taking too long, so we can't tell if it sent. Please email "+MAIL+' instead.':"That didn't send. Please try again, or email "+MAIL+'.'}
finally{clearTimeout(tm);clearTimeout(sl)}})})();
