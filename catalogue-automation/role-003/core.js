"use strict";
const sample=[
{id:"R1",sku:"ACC-01",variant:"Slate",price:12,basePrice:12,stock:9,media:"image-a",facts:"Slate finish; 20 g",promo:true},
{id:"R2",sku:"ACC-02",variant:"Amber",price:16,basePrice:16,stock:4,media:"image-b",facts:"Amber finish; 30 g",promo:false},
{id:"R3",sku:"ACC-03",variant:"Mint",price:22,basePrice:22,stock:0,media:"image-c",facts:"Mint finish; 45 g",promo:false},
{id:"R4",sku:"ACC-01",variant:"Slate",price:12,basePrice:12,stock:9,media:"image-a",facts:"Slate finish; 20 g",promo:true},
{id:"R5",sku:"ACC-05",variant:"Blue",price:10,basePrice:10,stock:7,media:"",facts:"Blue finish; 15 g",promo:false},
{id:"R6",sku:"ACC-06",variant:"Ivory",price:19,basePrice:15,stock:5,media:"image-f",facts:"Ivory finish; 25 g",promo:false}];
const fresh=()=>({rows:[],packets:[],ledger:{},events:[],approved:false,retried:0,reported:false});
const ev=(s,id,action,info)=>s.events.push({seq:s.events.length+1,id,action,info});
function load(s){if(s.rows.length)return;s.rows=sample.map(x=>({...x,status:"RECEIVED",reason:"",copy:""}));ev(s,"batch","LOAD","Six fictional source records, source version 1");}
function validate(s){let keys=new Set();for(let r of s.rows){if(r.status!=="RECEIVED")continue;let k=r.sku+"|"+r.variant,reason=keys.has(k)?"Duplicate variant":!r.media?"Missing media":r.price!==r.basePrice?"Price mismatch":!Number.isInteger(r.stock)||r.stock<0?"Invalid stock":!r.facts?"Missing facts":"";keys.add(k);r.status=reason?"HELD":"ELIGIBLE";r.reason=reason||"Authoritative sample match";ev(s,r.id,r.status,r.reason);}}
function approve(s){if(!s.rows.some(r=>r.status==="ELIGIBLE")||s.approved)return;s.approved=true;for(let r of s.rows.filter(r=>r.status==="ELIGIBLE"))r.copy=r.sku+" — "+r.facts+".";ev(s,"batch","OWNER_FIXTURE","Synthetic owner approved grounded copy and only pre-approved promo scope. Launch preview only; no live release.");}
function stage(s){if(!s.approved)return;for(let r of s.rows.filter(r=>r.status==="ELIGIBLE"))for(let channel of ["Retail demo","Trade demo"]){let key=r.sku+"|"+r.variant+"|"+channel+"|v1";if(s.packets.some(x=>x.key===key))continue;let p={key,sku:r.sku,variant:r.variant,channel,price:r.basePrice,stock:r.stock,visibility:r.stock>0?"AVAILABLE":"OUT OF STOCK",media:r.media,copy:r.copy,promo:r.promo&&channel==="Retail demo"?"Approved fixture":"None",status:"STAGED"};s.packets.push(p);s.ledger[key]={...p};ev(s,r.id,"STAGE",key);}}
function readback(s,fail){for(let p of s.packets.filter(x=>x.status==="STAGED"||x.status==="ACK_HELD")){if(fail&&p.key.startsWith("ACC-03")&&p.channel==="Trade demo"){p.status="ACK_HELD";ev(s,p.key,"ACK_HELD","Simulated incomplete readback; no success");continue;}const x=s.ledger[p.key],exact=x&&["sku","variant","channel","price","stock","visibility","media","copy","promo"].every(k=>x[k]===p[k]);if(!exact){p.status="ACK_HELD";ev(s,p.key,"ACK_HELD","Readback conflict");continue;}if(p.status==="ACK_HELD")s.retried++;p.status="RECONCILED";ev(s,p.key,"RECONCILED","Exact approved fields returned");}}
function report(s){if(s.packets.length&&!s.packets.some(p=>p.status!=="RECONCILED")){s.reported=true;ev(s,"batch","REPORT","6 received / 3 valid / 3 held; 6 reconciled packets; 0 live writes; synthetic traffic totals only.");}}
const held=s=>s.rows.filter(r=>r.status==="HELD");
const reconciled=s=>s.packets.filter(r=>r.status==="RECONCILED");
const analytics=s=>s.reported?[{channel:"Retail demo",sessions:80,productViews:40,source:"Fictional analytics fixture"},{channel:"Trade demo",sessions:20,productViews:12,source:"Fictional analytics fixture"}]:[];
const csv=rows=>rows.length?[Object.keys(rows[0]),...rows.map(Object.values)].map(a=>a.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n"):"No rows\r\n";
globalThis.Core={fresh,load,validate,approve,stage,readback,report,held,reconciled,analytics,csv};if(typeof module!=="undefined")module.exports=globalThis.Core;