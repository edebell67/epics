
(function(){
  'use strict';
  const assetBase = new URL('./', document.currentScript.src);
  const MAX_TEXT = 100000, MAX_PDF = 20 * 1024 * 1024, MAX_PAGES = 100;
  let vendor;
  function loadScript(name) {
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=new URL('vendor/pdfjs-6.5.438/'+name,assetBase).href;
      script.onload=()=>resolve();
      script.onerror=()=>{script.remove();reject(Error('The local PDF reader could not load. Keep the EP056 vendor folder alongside the page.'));};
      document.head.appendChild(script);
    });
  }
  function getPdfJs(){
    if(!vendor) vendor=(async()=>{
      if(!window.pdfjsWorker?.WorkerMessageHandler) await loadScript('pdf.worker.js');
      if(typeof window.pdfjsLib?.getDocument!=='function') await loadScript('pdf.js');
      if(!window.pdfjsWorker?.WorkerMessageHandler || typeof window.pdfjsLib?.getDocument!=='function') throw Error('The local PDF reader could not start.');
      return window.pdfjsLib;
    })().catch(e=>{vendor=null;throw e;});
    return vendor;
  }
  function pageText(items){
    const lines=[];let line='',previous=null;
    function end(){if(line.trim())lines.push(line.trim());line='';previous=null;}
    for(const item of items){
      if(typeof item.str!=='string')continue;
      const text=item.str.replace(/\u0000/g,'');
      const x=item.transform?.[4],y=item.transform?.[5];
      if(previous&&Number.isFinite(y)&&Math.abs(y-previous.y)>Math.max(2,(item.height||8)*0.35))end();
      if(line && text && !/\s$/.test(line) && !/^\s/.test(text) && previous && Number.isFinite(x) &&
          x-previous.endX>Math.max(1,(item.height||8)*0.12))line+=' ';
      line+=text;
      if(Number.isFinite(x)&&Number.isFinite(y))previous={y,endX:x+(item.width||0)};
      if(item.hasEOL)end();
    }
    end();return lines.join('\n');
  }
  async function pdfText(file){
    if(!file.size || file.size>MAX_PDF)throw Error('Choose a non-empty PDF up to 20 MB.');
    const lib=await getPdfJs();
    const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,disableFontFace:true,useSystemFonts:false,useWasm:false});
    let encrypted=false;
    task.onPassword=()=>{encrypted=true;void task.destroy().catch(()=>{});};
    try{
      const doc=await task.promise;
      if(doc.numPages>MAX_PAGES)throw Error('The PDF exceeds 100 pages. Select the pages that contain the brief and try again.');
      const blocks=[];let size=0,skipped=0;
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i);
        try{
          const contents=pageText((await page.getTextContent()).items);
          if(contents){const block='[PDF page '+i+']\n'+contents;size+=block.length+2;
            if(size>MAX_TEXT)throw Error('The extracted PDF text exceeds 100,000 characters. Choose the relevant pages.');
            blocks.push(block);
          }else skipped++;
        }finally{page.cleanup();}
      }
      if(!blocks.length)throw Error('No selectable text was found. This looks like a scan; run OCR or paste the text first.');
      return {text:blocks.join('\n\n'),pdf:true,pages:doc.numPages,skipped};
    }catch(e){
      if(encrypted || e.name==='PasswordException')throw Error('This PDF is password protected. Open and save an unlocked copy, or paste its text.');
      if(e.name==='InvalidPDFException')throw Error('This file could not be read as a PDF. Try a fresh copy.');
      throw e;
    }finally{await task.destroy().catch(()=>{});}
  }
  async function read(file){
    if(/\.pdf$/i.test(file.name))return pdfText(file);
    if(!/\.(txt|md)$/i.test(file.name)||file.size>1000000)throw Error('Choose a PDF (.pdf, up to 20 MB), or a TXT/Markdown file (up to 1 MB).');
    const text=await file.text();
    if(text.length>MAX_TEXT)throw Error('The text exceeds 100,000 characters.');
    return {text,pdf:false,pages:0,skipped:0};
  }
  window.EP056DocumentInput=Object.freeze({read});
}());
