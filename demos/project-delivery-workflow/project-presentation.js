
(function () {
  'use strict';
  const LIMIT = 100000;
  const EXAMPLE = "Project: Service desk intake and approval\nGoal: Turn incoming service requests into an auditable queue with a clear hand-off.\nDeliverable 1: Intake and baseline\nInventory recurring request types, their owners and weekly volume.\nInterview service desk staff and log missing-approval exceptions.\nDeliverable 2: Review and controls\nDocument the evidence each request needs before it can be assigned.\nAgree an autonomy level for each workflow. Assignment approval stays with the service desk lead.\nDeliverable 3: Handover and evidence\nTrain service desk owners to maintain the checklist and test a request with missing approval.\nProvide full handover documentation covering the checklist, exception queue and decision log.\nConstraint: Never assign a request without recorded human approval.";
  const stages = [
    ['Workshops and interviews', /interview|stakeholder|workshop|staff|owner/i, 'Agree the decisions needed, who can make them and which exceptions need evidence.', 'Stakeholder map, agenda and decision log'],
    ['Discovery and current state', /audit|current|baseline|inventor|reconcil|manual|as.is|existing/i, 'Follow one real case, compare the documented process with actual practice and record the baseline.', 'Current-state map and baseline evidence'],
    ['Requirements', /must|required|deliverable|output|constraint|acceptance/i, 'Translate each requirement into an observable outcome with a named reviewer.', 'Requirements list with source and acceptance route'],
    ['AS-IS and TO-BE mapping', /process|workflow|handoff|triage|close|rollout/i, 'Show how the current work changes and where the human or system hand-offs sit.', 'Before and after maps with exception paths'],
    ['Options and gaps', /compar|option|score|gap|priorit|alternative|tool/i, 'Compare feasible choices against the brief, documenting what would rule each out.', 'Options appraisal and decision rationale'],
    ['Stories and acceptance', /pilot|build|workflow|deliverable|user|support/i, 'Write the normal path and the error or missing-evidence path before building.', 'Backlog tied to brief line and test'],
    ['UAT and evidence', /test|case|baseline|accuracy|success|verif|validat/i, 'Run known-answer cases and measure actual results against the acceptance rule.', 'Case records with expected, observed and pass/hold'],
    ['Delivery and governance', /risk|governance|access|approval|permission|constraint|audit/i, 'Name the owner, stop conditions, evidence gate and escalation path before release.', 'Decision gates, owners and risk log'],
    ['Implementation and adoption', /train|adoption|handover|extend|rollout|live/i, 'Have a named owner follow the runbook and demonstrate the next task independently.', 'Training plan and observed handover exercise'],
    ['Data and governance', /data|tenant|quality|access|file|record|audit/i, 'Identify sources, required fields, permitted access and what happens when records are missing.', 'Data inventory and quality checks'],
    ['Architecture and controls', /system|integrat|connect|platform|microsoft|tool|api|software/i, 'Define system boundaries and check whether required tools and permissions are available.', 'Proposed design with confirmed and unverified dependencies'],
    ['AI suitability and design', /\bai\b|agent|model|retriev|automat/i, 'Use an agent only if the work needs it; keep judgement and sign-off with the responsible person.', 'Suitability decision and evaluation evidence']
  ];
  const short = (s, max=260) => s.length<=max ? s : s.slice(0,max-1).replace(/\s+\S*$/,'')+'…';
  const clean = s => s.trim().replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/^#+\s*/,'');
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const noteText = s => String(s).replace(/[\r\n]+/g,' ').replace(/(?:->|=>|→)/g,' to ').trim();
  function analyse(input, name='') {
    const raw=String(input??'').replace(/\u0000/g,'');
    if(raw.length>LIMIT) throw Error('Use a brief of up to 100,000 characters.');
    const lines=raw.split(/\r?\n/).map((s,i)=>({line:i+1,text:clean(s)})).filter(x=>x.text && !/^\[PDF page \d+\]$/.test(x.text));
    if(lines.map(x=>x.text).join(' ').length<70) throw Error('Add the project scope and at least one concrete deliverable before generating.');
    const explicit=lines.find(x=>/^(?:project|title|assignment title)\s*:/i.test(x.text));
    const project=short(noteText(name || (explicit ? explicit.text.replace(/^[^:]+:\s*/,'') : lines[0].text)),110);
    const body=lines.filter(x=>x!==explicit);
    const go=body.find(x=>/^(?:goal|objective|background|summary|problem|scope)\b/i.test(x.text))||body[0]||lines[0];
    const ranked=regex=>body.filter(x=>regex.test(x.text));
    const deliverables=ranked(/^(?:deliverable|outputs?|milestone|requirement)\b/i);
    const constraints=ranked(/^(?:constraint|limit|exclusion|assumption)\b|\b(?:must not|only if|no live|needs written approval|shall not)\b/i);
    const scope=(deliverables.length?deliverables:body.filter(x=>x!==go&&!constraints.includes(x))).slice(0,8);
    const facets=stages.map(([title,regex,task,evidence],i)=>{
      const matches=ranked(regex), applicable=i!==11||matches.length>0;
      return {title, task:applicable?task:'The brief does not call for AI. Do not add it without a justified need.', evidence:applicable?evidence:'No AI-specific deliverable proposed', sources:matches.slice(0,3)};
    });
    const detail=window.EP056WorkflowDetail.detail(raw,project);
    return {project, go, scope, constraints, facets, notes:detail.notes, steps:detail.steps};
  }
  function renderDeck(x) {
    const list = xs => xs.length ? '<ul>'+xs.map(s=>'<li><small>L'+s.line+'</small> '+esc(short(s.text,300))+'</li>').join('')+'</ul>' : '<p class="muted">Not explicit in the brief. Confirm with the project owner.</p>';
    const arc=x.facets.map((s,i)=>'<a href="#stage-'+(i+1)+'">'+String(i+1).padStart(2,'0')+' '+esc(s.title)+'</a>').join('');
    const steps=x.facets.map((s,i)=>'<section id="stage-'+(i+1)+'"><small>STAGE '+String(i+1).padStart(2,'0')+'</small><h2>'+esc(s.title)+'</h2><p>'+esc(s.task)+'</p><p><b>Evidence to produce:</b> '+esc(s.evidence)+'</p>'+list(s.sources)+'</section>').join('');
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; base-uri &apos;none&apos;; form-action &apos;none&apos;"><title>'+esc(x.project)+'</title>'+
      '<style>html{background:#19221e;color:#f2eee1;font:16px/1.55 system-ui,sans-serif;scroll-behavior:smooth}body{max-width:910px;margin:auto;padding:36px clamp(18px,5vw,54px)}header,section{border-bottom:1px solid #546457;padding:20px 0 26px}h1{font:clamp(35px,7vw,66px)/1.06 Georgia,serif;margin:10px 0 20px}h2{font:28px Georgia,serif;margin:10px 0}a,small{color:#d8e8a2}small{letter-spacing:.1em;font-weight:700}nav{display:flex;flex-wrap:wrap;gap:8px 16px}.muted{color:#bdc9ba}ul{padding-left:1.2em;max-width:75ch}li{margin:.35em 0}p{max-width:70ch}</style>'+
      '<header><small>PROJECT BRIEF / DELIVERY PRESENTATION</small><h1>'+esc(x.project)+'</h1><p>'+esc(short(x.go.text,400))+'</p><p class="muted">Draft generated from the supplied brief. Proposed activities and acceptance checks are not delivery results.</p></header>'+
      '<section><h2>What the project must deliver</h2>'+list(x.scope)+'<h2>Constraints</h2>'+list(x.constraints)+'</section>'+
      '<section><h2>How we would deliver it</h2><nav aria-label="Presentation stages">'+arc+'</nav></section>'+steps+'</html>';
  }
  function init(bridge) {
    const el=id=>document.getElementById(id);
    const brief=el('project-brief'), name=el('project-name'), preview=el('project-preview'), status=el('project-status');
    const actions=['project-map','project-html','project-notes'].map(el);
    const normal=el('project-regular'), policy=el('project-policy'), panel=el('project-policy-panel');
    let ready=null, opened=null, fileVersion=0;
    function reset(message) {
      ready=null; for(const b of actions)b.disabled=true;
      preview.hidden=true;preview.style.display='none';preview.removeAttribute('srcdoc');
      panel.hidden=true;panel.open=false;policy.value='';status.textContent=message||'';
    }
    function generate() {
      reset();
      try {
        ready=analyse(brief.value,name.value);ready.html=renderDeck(ready);
        preview.srcdoc=ready.html;preview.hidden=false;preview.style.display='block';
        policy.value=ready.notes;panel.hidden=false;
        for(const b of actions)b.disabled=false;
        status.textContent=ready.steps.length+' detailed activities drafted. Review the policy below, then open the delivery map.';
      } catch(e){reset(e.message);}
    }
    function download(extension,type,value) {
      if(!ready) return;
      const a=document.createElement('a'), url=URL.createObjectURL(new Blob([value],{type}));
      a.href=url;a.download=(ready.project.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'project')+extension;
      a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    el('project-example').onclick=()=>{fileVersion++;el('project-file').value='';name.value='';brief.value=EXAMPLE;reset('Synthetic service desk brief loaded. No live client data.');};
    el('project-generate').onclick=generate;
    for(const field of [name,brief]) field.addEventListener('input',()=>{fileVersion++;reset('Brief changed. Generate a fresh presentation.');});
    el('project-file').onchange=async event=>{
      const file=event.target.files?.[0];
      if(!file)return;const ver=++fileVersion;reset('Reading brief…');
      try {
        const result=await window.EP056DocumentInput.read(file); if(ver!==fileVersion)return;
        brief.value=result.text;
        name.value=result.pdf && !/^\s*(?:project|title|assignment title)\s*:/im.test(result.text) ? file.name.replace(/\.pdf$/i,'').replace(/[_-]+/g,' ') : '';
        const message=result.pdf ? 'PDF text loaded ('+result.pages+' pages'+(result.skipped?', '+result.skipped+' without selectable text':'')+'). Review it before generating.' : 'Brief loaded. Generate its presentation when ready.';
        reset(message);
      }catch(e){if(ver===fileVersion)reset(e.message);}
    };
    el('project-map').onclick=()=>{if(!ready)return;try {
      const policyText=policy.value.trim();
      if(!policyText)throw Error('Add a delivery policy before opening the map.');
      if(opened?.output!==ready || opened?.policy!==policyText){bridge.open({...ready,notes:policyText});opened={output:ready,policy:policyText};normal.hidden=false;}
      else window.location.hash='map';
    }catch(e){status.textContent=e.message;}};
    normal.onclick=()=>{bridge.restore();normal.hidden=true;opened=null;};
    el('project-html').onclick=()=>download('.html','text/html;charset=utf-8',ready?.html);
    el('project-notes').onclick=()=>download('-delivery-policy.txt','text/plain;charset=utf-8',policy.value.trim()+'\n');
  }
  window.EP056ProjectPresentation = Object.freeze({analyse, renderDeck, init, EXAMPLE});
}());
