
(function(){
  'use strict';
  const verb=/^(?:inventory|interview|compare|score|rank|audit|turn|clean|connect|load|test|build|run|log|agree|add|recommend|train|link|provide|review|design|deliver|implement|create|produce|collect|document|confirm|validate|prepare|reconcile|capture|publish|check|import|match|export|classify|assess|define|record|measure|flag|separate|prevent|map|set up|hand over|ensure|identify|verify|configure|enforce|block|reject|write|migrate|support|replace|retain|allow|limit|protect|notify|route|stop)\b/i;
  const clean=s=>s.replace(/(?:->|=>|\u2192)/g,' to ').replace(/\s+/g,' ').trim();
  const short=(s,n)=>s.length>n?s.slice(0,n).replace(/\s+\S*$/,'')+'...':s;
  const pin=r=>(r.page?'PDF p'+r.page+' / ':'')+'L'+r.line+(r.end>r.line?'-'+r.end:'');
  function extract(raw) {
    let page=0, group=null, current=null, end=false, outputs=false;
    const rows=[], groups=[], guards=[];
    function flush(){if(current){rows.push(current);current=null;}}
    raw.split(/\r?\n/).forEach((entry,i)=>{
      const line=i+1, marker=entry.trim().match(/^\[PDF page (\d+)\]$/);
      if(marker){page=+marker[1];return;}
      const text=clean(entry.trim().replace(/^(?:[-*\u2022]\s*|#+\s*)/,''));
      if(!text||/^\d+$|^\d{1,2} [A-Za-z]+ \d{4}$/.test(text))return;
      const g=text.match(/^Deliverable\s+(\d+)\s*(\([^)]*\))?\s*[:\-]\s*(.+)$/i);
      if(g&&!end){flush();outputs=false;
        group={title:g[3],optional:/optional/i.test(g[2]||''),line,end:line,page};groups.push(group);return;}
      if(/^(?:requirements\s*:?|qualifications\s*:?|how to apply|summary of deliverables and payment schedule|working conditions\s*$|instructions\s*$)/i.test(text)&&group){flush();end=true;}
      const constraint=/^(?:constraint|exclusion|assumption|never|do not|must not)\b|\b(?:not copied outside|only if .*writing)\b/i.test(text);
      if(constraint) guards.push({text,page,line,end:line});
      if(end)return;
      if(constraint){flush();return;}
      if(/^outputs?\s*:/i.test(text)){flush();outputs=true;return;}
      const labelled=text.match(/^(?:Deliverable|Requirement|Milestone)\s*:\s*(.+)$/i);
      const numbered=text.match(/^\d+[.)]\s+(.+)$/);
      const candidate=labelled?.[1]||numbered?.[1]||text;
      if(labelled||numbered||verb.test(candidate)||(/^\s*[-*\u2022]/.test(entry)&&group)){
        flush();outputs=false;current={text:candidate,group,page,line,end:line};return;
      }
      if(current&&!outputs&&!/^[A-Z ]{12,}:?$|^(?:Goal|Project|Title|Assignment Title):/i.test(text)&&current.text.length<900){
        current.text=clean(current.text+' '+text);current.end=line;
      }
    });
    flush();
    for(const g of groups)if(!rows.some(r=>r.group===g)) {
      for(const clause of g.title.split(/(?<=[.!?])\s+|;\s+(?=[A-Za-z])/))if(clause.trim()) rows.push({text:clause,group:g,page:g.page,line:g.line,end:g.end});
    }
    return {rows,guards,groups};
  }
  const patterns=[
    [/^(?:inventory|audit).*\b(?:recurring|process map|runs per year)/i,'Inventory recurring processes and baseline effort','Consultant and functional leads','Inventory by owner, frequency, handling time and systems','Owner or baseline evidence missing'],
    [/^interview/i,'Interview staff and capture real exceptions','Consultant and process operators','Interview evidence, undocumented rules and accountable owners'],
    [/^compare.*\b(?:sops?|actual practice)\b/i,'Reconcile the SOP with actual practice','Consultant and procedure owners','Confirmed rule and exception gap list','Procedure owner cannot resolve the conflict'],
    [/^score.*\b(?:risk|rules|suitability)\b/i,'Score suitability and the human decision boundary','Consultant and control owners','Suitability matrix: agent-led, draft and approve, or human-led'],
    [/^rank.*\b(?:effort|roadmap|backlog)\b/i,'Rank the delivery backlog against effort','Consultant and sponsor','Roadmap with expected benefit, effort, owner and order'],
    [/^(?:audit|check|assess).*(?:licen[cs]e|connector access|tenant readiness|admin settings)/i,'Check licences, data and connector readiness','Tenant administrator and consultant','Readiness record with access and data checks','Required access, licence or data control unverified'],
    [/(?:playbook|decision rule).*(?:approv|threshold)|^design.*\bplaybook/i,'Approve pilot playbooks and decision thresholds','Consultant and workflow owners','Approved playbooks with decision rules and exceptions','Rule or threshold not approved'],
    [/^clean\b/i,'Clean and validate pilot records','Pilot data owner','Validated records and remaining quality exceptions'],
    [/^connect\b/i,'Configure connectors within permitted access','Tenant administrator and integration owner','Verified source-specific connector permissions','Any connector exceeds approved access'],
    [/^load\b.*(?:template|brand|style)/i,'Approve reusable templates and style inputs','Template owner','Versioned template library and approval record'],
    [/^(?:test|compare).*(?:knowledge layer|onyx|cognee|retrieval)/i,'Benchmark knowledge retrieval on known answers','Knowledge owner and consultant','Question-level results and a justified recommendation','Evidence does not support selecting a knowledge option'],
    [/^(?:test|compare).*(?:orchestrat|power automate)/i,'Compare orchestration on the same pilot','Consultant and platform owner','Side-by-side result and orchestration choice'],
    [/^run.*(?:approv|live)/i,'Approve every supervised pilot output','Named client reviewers','Output-by-output decision, approver and evidence','Named reviewer has not approved the output'],
    [/^log.*(?:time|edit|error|baseline)/i,'Measure time, edits and errors against baseline','Consultant and process owners','Before-and-after measured results and recommendation'],
    [/^(?:agree|record).*autonomy/i,'Agree autonomy by workflow','Sponsor and workflow owners','Autonomy register and human sign-off boundaries'],
    [/^add.*(?:audit trail|access rules)/i,'Verify audit logging and least-privilege access','Control owners and tenant administrator','Trace of actions, reviewer decisions and access tests','Actions are unaudited or access is excessive'],
    [/^recommend.*(?:contract|policies|confidential)/i,'Prepare policy and template changes for review','Client policy and legal owners','Documented recommendations and client decision'],
    [/^build.*(?:reusable|agent kit)/i,'Package the reusable playbook and test kit','Consultant','Playbook template, test checklist, approval log and measures'],
    [/^train\b/i,'Train owners and observe independent use','Receiving process owners','Owner-run exercise and independent operation evidence','Owner cannot repeat the work safely'],
    [/^link.*(?:workflow|agents|end to end)/i,'Test the connected workflow end to end','Process owners and consultant','Cross-workflow test, including exception hand-offs','A hand-off loses evidence or bypasses approval'],
    [/^provide.*handover/i,'Hand over playbooks, configuration and prompts','Consultant and receiving owners','Versioned handover pack with ownership for future changes']
  ];
  const systems=['Microsoft 365','SharePoint','Outlook','Teams','Business Central','Dynamics','Power Automate','Onyx','Cognee'];
  function detail(raw,project){
    const {rows,guards,groups}=extract(raw), steps=[], names=new Set();
    const add=(r,title,owner,out,fail)=>{
      title=clean(title).replace(/[,.]+$/,'');
      if(title&&!names.has(title.toLowerCase())&&steps.length<36){names.add(title.toLowerCase());steps.push({r,title,owner,out,fail});}
    };
    for(const r of rows){
      if(r.group?.optional||/^(?:optional|only if confirmed)/i.test(r.text))continue;
      if(/^build\b/i.test(r.text)&&/pilot|tender triage|bid triage/i.test(r.text)){
        const pilots=[
          [/tender triage|bid triage|go\/no.go/i,'Build tender triage and the go or no-go pack','Bid lead','Triage evidence; go or no-go remains human'],
          [/reforecast|monthly (?:T&M|time.and.materials|project) close/i,'Build monthly close and reforecast','Finance lead','Draft close, reforecast and exceptions for approval'],
          [/contract packs?|contracting/i,'Build contract packs','Contracts lead','Draft documents, review and sign-off route']
        ].filter(x=>x[0].test(r.text));
        if(pilots.length){
          for(const x of pilots)add(r,...x.slice(1));
          const count=r.text.match(/\b(?:checked on|test each on)\s+([\w-]+)\s+(?:past )?cases/i)?.[1]||'the agreed number of';
          add(r,'Run '+count+' known-answer cases per pilot','Pilot owners and acceptance reviewers','Record inputs, expected answers, observed outputs and pass or fail','Required test fails or lacks evidence');continue;
        }
      }
      const specific=patterns.find(x=>x[0].test(r.text));
      if(specific){add(r,...specific.slice(1));continue;}
      const description=short(r.text.split(/[:;]|\bso that\b/)[0],92);
      add(r,description.charAt(0).toUpperCase()+description.slice(1),'Delivery owner to confirm','Reviewable evidence for this requirement; confirm acceptance criteria');
    }
    if(!steps.length)add({text:'Confirm the executable requirements with the sponsor.',line:1,end:1},'Clarify actions and acceptance','Sponsor and delivery lead','Agreed actions, owners and acceptance evidence');
    const live=steps.find(x=>x.title==='Approve every supervised pilot output');
    if(live){
      const controls=steps.filter(x=>['Agree autonomy by workflow','Verify audit logging and least-privilege access'].includes(x.title));
      for(const c of controls)steps.splice(steps.indexOf(c),1);
      steps.splice(steps.indexOf(live),0,...controls);
    }
    const training=steps.find(x=>/^train/i.test(x.title));
    add((training||steps.at(-1)).r,training?'Verify independent handover approval':'Record delivery acceptance decision','Receiving owner and sponsor',
      training?'Owner demonstrates the next workflow without the consultant; sponsor records acceptance':'Sponsor reviews acceptance evidence and records the decision','Required acceptance evidence missing');
    const notes=[
      'Process: '+project+' - delivery workflow',
      'Policy: Draft for review. Proposed owners and acceptance routes are not client approvals.',
      'Source trace: PDF page and L numbers point to the uploaded brief.',
      ...guards.slice(0,12).map(r=>'Constraint '+pin(r)+': '+r.text),
      ...groups.filter(x=>x.optional).map(r=>'Optional, out of baseline scope '+pin(r)+': '+r.title),
      ''
    ];
    steps.forEach((s,i)=>{
      notes.push((i+1)+'. '+s.title,'Owner: '+s.owner+(s.owner.endsWith('confirm')?'':' (proposed)'));
      const sys=systems.filter(x=>s.r.text.includes(x));
      if(sys.length)notes.push('System: '+sys.join('; '));
      notes.push('Input: '+pin(s.r)+' - '+short(s.r.text,860),'Output: '+s.out);
      if(s.r.group)notes.push('Purpose: '+short(s.r.group.title,100));
      if(s.fail){
        const held=i===steps.length-1?'Hold delivery acceptance':'Hold and resolve gate '+(i+1);
        notes.push('If '+s.fail+' -> '+held,'If required evidence is accepted -> '+(steps[i+1]?.title||'Record accepted handover'));
      }
      notes.push('');
    });
    notes.push('Open items: Confirm named approvers and test thresholds not specified in the brief.');
    return {notes:notes.join('\n'),steps};
  }
  window.EP056WorkflowDetail=Object.freeze({detail});
}());
