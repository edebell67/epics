const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class E{
 constructor(){this.children=[];this.value='';this.textContent='';}
 replaceChildren(...c){this.children=c;} append(e){this.children.push(e);}
 insertRow(){const e=new E;this.children.push(e);return e;}
 insertCell(){return this.insertRow();}setAttribute(){}focus(){}click(){this.onclick?.();}
}
const ids=Object.fromEntries('rows counts filter detail detailTitle evidence review decision note message try reset download'.split(' ').map(id=>[id,new E]));
ids.filter.value='All';let blob;
vm.runInNewContext(fs.readFileSync('demo.html','utf8').split('<script>')[1].split('</script>')[0],{
 document:{getElementById:id=>ids[id],createElement:()=>new E},structuredClone,Blob,
 URL:{createObjectURL:b=>(blob=b,'test-url'),revokeObjectURL:()=>{}},setTimeout:()=>{}
});
(async()=>{
 assert.equal(ids.rows.children.length,16);
 ids.try.click(); assert.equal(ids.rows.children.length,1);
 assert.match(ids.evidence.textContent,/Riverside services/);
 ids.note.value='Matched to receipt';ids.review.onsubmit({preventDefault(){}});
 assert.equal(ids.message.textContent,'Decision saved: Confirmed');
 ids.download.click();assert.match(await blob.text(),/"Confirmed","Matched to receipt"/);
 ids.reset.click();assert.equal(ids.rows.children.length,16);
 assert.equal(ids.detail.hidden,true);assert.equal(ids.counts.children.at(-1).textContent,'Reviewed: 0');
 console.log('PASS: demo JavaScript review, export and reset with a simulated DOM; no visual/browser claim.');
})().catch(e=>{console.error(e);process.exitCode=1;});
