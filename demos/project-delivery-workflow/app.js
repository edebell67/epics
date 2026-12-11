/*
  module_01_workflow/app.js — local workflow package generator and editor

  VERSION HISTORY
  v1.0.0 · 2026-09-07 · Initial M01 implementation: labelled-note parser, WorkflowPackage v1, map inspector, edits, persistence and exports.
*/
(function () {
  'use strict';

  const STORAGE_KEY = 'ep056_m01_workflow_package_v1';
  let regularWorkspace = null;
  const MAX_SOURCE_CHARS = 100000;
  const SAMPLE_TEXT = `Process: Enquiry to quotation

1. Receive enquiry
Owner: Sales coordinator
System: CRM
Input: Customer request
Output: New enquiry record

2. Qualify requirement
Owner: Sales coordinator
System: CRM
Input: New enquiry record; customer context
Output: Qualified enquiry

3. Prepare quotation
Owner: Consultant
System: CRM; pricing workbook
Input: Qualified enquiry; scope and pricing rules
Output: Draft quotation
Deliverable: Quotation document

4. Review and approve pricing
Owner: Commercial manager
System: CRM
Input: Draft quotation; margin rules
Output: Approval decision
Deliverable: Approved quotation or review note

If approved -> Send quotation
If rejected -> Revise quotation

5. Send quotation
Owner: Sales coordinator
System: CRM; email
Input: Approved quotation
Output: Quotation sent and follow-up task
Deliverable: Customer quotation

6. Revise quotation
Owner: Consultant
System: CRM; pricing workbook
Input: Review note; rejected quotation
Output: Revised draft quotation
Deliverable: Updated quotation document`;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const escapeHtml = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const textValue = (value) => String(value == null ? '' : value).trim();
  const id = (prefix) => `${prefix}_${(window.crypto && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10))}`;
  const nowIso = () => new Date().toISOString();
  const splitValues = (value) => textValue(value).split(/[;\n,]+/).map(textValue).filter(Boolean);
  const listText = (values) => (Array.isArray(values) ? values : []).join('\n');
  const formatDate = (value) => value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown';
  const statusClass = (status) => `status-${String(status || 'UNKNOWN').toUpperCase()}`;

  const state = {
    pkg: null,
    selected: null,
    input: { businessName: '', processName: '', sourceText: '' },
    lastMessage: 'Ready for process notes.',
    error: ''
  };

  function sourceParagraph(source, lineNumber) {
    return (source.paragraphs || []).find((paragraph) => paragraph.line === lineNumber) || null;
  }

  function sourceRef(source, lineNumber, status = 'VERIFIED') {
    const paragraph = sourceParagraph(source, lineNumber);
    return {
      sourceId: source.id,
      locator: paragraph ? paragraph.locator : `line ${lineNumber}`,
      excerpt: paragraph ? paragraph.text : '',
      status
    };
  }

  function normalizeTitle(value) {
    return textValue(value).replace(/^[-*•]\s*/, '').replace(/[.;]+$/, '').trim();
  }

  function nodeType(title) {
    return /\b(approve|approval|reject|rejection|decision)\b/i.test(title) ? 'decision' : 'activity';
  }

  function normalizeKey(value) {
    return normalizeTitle(value).toLowerCase().replace(/\s+/g, ' ');
  }

  function metadataMatch(line) {
    return line.match(/^\s*(owner|actor|role|team|system|tool|input|inputs|output|outputs|deliverable|document|purpose|trigger|data read|data created)\s*:\s*(.+)$/i);
  }

  function addQuestion(questions, activity, field, wording) {
    questions.push({ id: id('q'), activityId: activity.id, field, question: wording, status: 'OPEN' });
  }

  function parseWorkflow({ processName, businessName, sourceText, sourceTitle = 'Pasted process notes' }) {
    const raw = String(sourceText || '').replace(/\u0000/g, '').trim();
    if (!raw) throw new Error('Add process notes before generating a workflow.');
    if (raw.length > MAX_SOURCE_CHARS) throw new Error(`Process notes exceed the ${MAX_SOURCE_CHARS.toLocaleString()} character limit.`);

    const lines = raw.split(/\r?\n/).map((text, index) => ({ text: text.trim(), line: index + 1 })).filter((item) => item.text);
    const source = {
      id: id('src'), title: sourceTitle || 'Pasted process notes', kind: 'text', content: raw,
      createdAt: nowIso(), paragraphs: lines.map((item, index) => ({ id: `p_${index + 1}`, line: item.line, locator: `line ${item.line}`, text: item.text }))
    };
    const activities = [];
    const primaryOrder = [];
    const branchRules = [];
    const chainEdges = [];
    let current = null;
    let lineHasActivity = false;

    function ensureActivity(title, lineNumber, includePrimary = true) {
      const clean = normalizeTitle(title);
      if (!clean || /^(process|business|owner|actor|role|team|system|tool|input|inputs|output|outputs|deliverable|document|purpose|trigger)\s*:/i.test(clean)) return null;
      const key = normalizeKey(clean);
      let activity = activities.find((item) => normalizeKey(item.title) === key);
      if (!activity) {
        activity = {
          id: id('act'), title: clean, type: nodeType(clean), purpose: '', trigger: '',
          inputs: [], outputs: [], deliverables: [], actor: '', system: '', dataRead: [], dataCreated: [],
          status: 'VERIFIED', confirmed: false, sourceRefs: [sourceRef(source, lineNumber, 'VERIFIED')],
          revision: 1
        };
        activities.push(activity);
      } else if (!activity.sourceRefs.some((ref) => ref.locator === `line ${lineNumber}`)) {
        activity.sourceRefs.push(sourceRef(source, lineNumber, 'VERIFIED'));
      }
      if (includePrimary && !primaryOrder.includes(activity.id)) primaryOrder.push(activity.id);
      return activity;
    }

    function applyMetadata(activity, match, lineNumber) {
      if (!activity || !match) return;
      const field = match[1].toLowerCase().replace(/\s+/g, ' ');
      const value = match[2].trim();
      const values = splitValues(value);
      if (['owner', 'actor', 'role', 'team'].includes(field)) activity.actor = value;
      else if (['system', 'tool'].includes(field)) activity.system = value;
      else if (['input', 'inputs'].includes(field)) { activity.inputs = values; activity.dataRead = values.slice(); }
      else if (['output', 'outputs'].includes(field)) { activity.outputs = values; activity.dataCreated = values.slice(); }
      else if (['deliverable', 'document'].includes(field)) activity.deliverables = values;
      else if (field === 'purpose') activity.purpose = value;
      else if (field === 'trigger') activity.trigger = value;
      if (!activity.sourceRefs.some((ref) => ref.locator === `line ${lineNumber}`)) activity.sourceRefs.push(sourceRef(source, lineNumber, 'VERIFIED'));
    }

    lines.forEach((item) => {
      const numbered = item.text.match(/^\s*(?:step\s*)?(\d+)[.)]\s*(.+)$/i);
      const branch = item.text.match(/^\s*if\s+(.+?)\s*(?:->|→|=>)\s*(.+)$/i);
      const metadata = metadataMatch(item.text);
      if (numbered) {
        current = ensureActivity(numbered[2], item.line, true);
        lineHasActivity = true;
        return;
      }
      if (branch && current) {
        const condition = textValue(branch[1]);
        const target = ensureActivity(branch[2], item.line, false);
        if (target) branchRules.push({ from: current.id, to: target.id, label: condition, line: item.line });
        return;
      }
      if (metadata && current) {
        applyMetadata(current, metadata, item.line);
        return;
      }
      const tokens = item.text.split(/\s*(?:→|->|=>)\s*/).map(normalizeTitle).filter(Boolean);
      if (tokens.length > 1) {
        const chain = tokens.map((token) => ensureActivity(token, item.line, true)).filter(Boolean);
        for (let index = 0; index < chain.length - 1; index += 1) chainEdges.push({ from: chain[index].id, to: chain[index + 1].id, label: '', line: item.line });
        current = chain[chain.length - 1] || current;
        lineHasActivity = true;
        return;
      }
    });

    if (!lineHasActivity) {
      const sentences = raw.split(/(?<=[.!?])\s+|\n+/).map(normalizeTitle).filter((sentence) => sentence.length > 3 && !metadataMatch(sentence));
      sentences.slice(0, 20).forEach((sentence, index) => ensureActivity(sentence, lines[index] ? lines[index].line : 1, true));
    }
    if (!activities.length) throw new Error('I could not find any activities. Add numbered steps, arrow-separated actions, or short sentences describing the work.');

    const activityById = (activityId) => activities.find((activity) => activity.id === activityId);
    const edges = [];
    const addEdge = (from, to, label, status, lineNumber, type = 'control') => {
      if (!from || !to || from === to || edges.some((edge) => edge.from === from && edge.to === to && edge.label === label)) return;
      edges.push({ id: id('edge'), from, to, label: label || '', type, status, sourceRefs: [sourceRef(source, lineNumber, status)] });
    };
    const branchTargetIds = new Set(branchRules.map((rule) => rule.to));
    for (let index = 0; index < primaryOrder.length - 1; index += 1) {
      const fromId = primaryOrder[index];
      const toId = primaryOrder[index + 1];
      // A numbered alternative may appear after the happy path in the notes.
      // Keep the explicit decision branch and avoid inventing a continuation
      // from the happy-path target into the rejected/rework target.
      if (branchTargetIds.has(toId)) continue; // Explicit condition overrides inferred order.
      addEdge(fromId, toId, '', 'INFERRED', 1);
    }
    chainEdges.forEach((edge) => addEdge(edge.from, edge.to, edge.label, 'VERIFIED', edge.line));
    branchRules.forEach((rule) => addEdge(rule.from, rule.to, rule.label, 'VERIFIED', rule.line));

    const questions = [];
    activities.forEach((activity) => {
      if (!activity.actor) addQuestion(questions, activity, 'actor', `Who owns “${activity.title}”?`);
      if (!activity.system) addQuestion(questions, activity, 'system', `Which system or tool is used for “${activity.title}”?`);
      if (!activity.inputs.length) addQuestion(questions, activity, 'inputs', `What information does “${activity.title}” receive?`);
      if (!activity.outputs.length && !activity.deliverables.length) addQuestion(questions, activity, 'outputs', `What does “${activity.title}” produce for the next step?`);
      activity.dataRead = activity.dataRead.length ? activity.dataRead : activity.inputs.slice();
      activity.dataCreated = activity.dataCreated.length ? activity.dataCreated : activity.outputs.slice();
      activity.purpose = activity.purpose || `Move the process through ${activity.title.toLowerCase()}.`;
      activity.trigger = activity.trigger || (activity === activities[0] ? 'Process starts' : `Follows ${activities[Math.max(0, activities.indexOf(activity) - 1)].title}`);
    });

    const processLabel = textValue(processName) || (raw.match(/^process\s*:\s*(.+)$/im) || [])[1] || activities[0].title;
    return {
      schemaVersion: '1.0.0', packageType: 'WorkflowPackage', packageId: id('pkg'), revision: 1, createdAt: nowIso(), updatedAt: nowIso(),
      generator: { name: 'M01 local labelled-note parser', version: '1.0.0', mode: 'deterministic' },
      business: { name: textValue(businessName) || 'Unnamed business' },
      process: { id: id('process'), name: processLabel, purpose: `Current-state map of ${processLabel}.` },
      sources: [source], activities, edges, questions,
      review: { lastAction: 'Generated from supplied notes', decisions: [] }
    };
  }

  function validatePackage(pkg) {
    if (!pkg || pkg.packageType !== 'WorkflowPackage' || pkg.schemaVersion !== '1.0.0') throw new Error('Unsupported package. Expected WorkflowPackage v1.0.0.');
    if (!Array.isArray(pkg.activities) || !pkg.activities.length) throw new Error('Package must contain at least one activity.');
    if (!Array.isArray(pkg.edges) || !Array.isArray(pkg.sources)) throw new Error('Package is missing activities, edges or sources.');
    const ids = new Set(pkg.activities.map((activity) => activity.id));
    const invalid = pkg.edges.find((edge) => !ids.has(edge.from) || !ids.has(edge.to));
    if (invalid) throw new Error(`Package contains a connection with an unknown activity: ${invalid.id}.`);
    pkg.activities.forEach((activity) => {
      activity.inputs = Array.isArray(activity.inputs) ? activity.inputs : [];
      activity.outputs = Array.isArray(activity.outputs) ? activity.outputs : [];
      activity.deliverables = Array.isArray(activity.deliverables) ? activity.deliverables : [];
      activity.sourceRefs = Array.isArray(activity.sourceRefs) ? activity.sourceRefs : [];
      activity.status = activity.status || 'UNKNOWN';
    });
    return pkg;
  }

  function savePackage(message = 'Package saved locally.') {
    if (!state.pkg) return;
    state.pkg.updatedAt = nowIso();
    if (regularWorkspace) { state.lastMessage = message; updateStatus(); return; }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.pkg)); } catch (error) { showError('The browser could not save this package. Use Export JSON to keep a copy.'); }
    state.lastMessage = message;
    updateStatus();
  }

  function loadSavedPackage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      state.pkg = validatePackage(JSON.parse(raw));
      state.lastMessage = 'Saved package reopened from this browser.';
    } catch (error) {
      localStorage.removeItem(STORAGE_KEY);
      state.lastMessage = 'Saved package was invalid; starting with an empty workspace.';
    }
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function markdownFor(pkg) {
    if (!pkg) return '';
    const sourceById = new Map(pkg.sources.map((source) => [source.id, source]));
    const refs = (items) => (items || []).map((ref) => `- ${ref.sourceId} · ${ref.locator}${ref.excerpt ? ` — ${ref.excerpt}` : ''}`).join('\n') || '- None recorded';
    const lines = [`# ${pkg.process.name}`, '', `Business: ${pkg.business.name}`, '', `Generated: ${formatDate(pkg.createdAt)}`, `Generator: ${pkg.generator.name} ${pkg.generator.version} (${pkg.generator.mode})`, '', '> This is a current-state workflow map generated from supplied notes. Statuses are review labels, not independent verification.', '', '## Workflow', ''];
    pkg.activities.forEach((activity, index) => {
      lines.push(`### ${index + 1}. ${activity.title}`, '', `Status: ${activity.status}`, `Type: ${activity.type}`, `Purpose: ${activity.purpose}`, `Trigger: ${activity.trigger}`, `Actor: ${activity.actor || 'Unknown'}`, `System: ${activity.system || 'Unknown'}`, `Inputs: ${activity.inputs.join('; ') || 'Unknown'}`, `Outputs: ${activity.outputs.join('; ') || 'Unknown'}`, `Deliverables: ${activity.deliverables.join('; ') || 'Unknown'}`, `Data read: ${activity.dataRead.join('; ') || 'Unknown'}`, `Data created: ${activity.dataCreated.join('; ') || 'Unknown'}`, '', 'Source references:', refs(activity.sourceRefs), '');
    });
    lines.push('## Connections', '');
    pkg.edges.forEach((edge) => {
      const from = pkg.activities.find((activity) => activity.id === edge.from);
      const to = pkg.activities.find((activity) => activity.id === edge.to);
      lines.push(`- ${from ? from.title : edge.from} → ${to ? to.title : edge.to}${edge.label ? ` (${edge.label})` : ''} · ${edge.status}`);
    });
    lines.push('', '## Open questions', '', ...(pkg.questions.length ? pkg.questions.map((question) => `- ${question.question} · ${question.status}`) : ['- None recorded']), '', '## Source notes', '');
    pkg.sources.forEach((source) => { lines.push(`### ${source.title} (${source.id})`, '', source.content, ''); });
    return lines.join('\n');
  }

  function showError(message) {
    state.error = message;
    const banner = $('#error-banner');
    banner.textContent = message; banner.hidden = !message;
    $('#success-banner').hidden = true;
    $('#status-message').textContent = 'Action needs attention.';
  }

  function showSuccess(message) {
    state.error = '';
    $('#error-banner').hidden = true;
    const banner = $('#success-banner');
    banner.textContent = message; banner.hidden = false;
    window.setTimeout(() => { banner.hidden = true; }, 4000);
  }

  function updateStatus() {
    const pkg = state.pkg;
    $('#status-message').textContent = state.lastMessage;
    $('#package-status').textContent = pkg ? `${pkg.activities.length} activities · ${pkg.edges.length} connections · revision ${pkg.revision}` : 'No package saved';
    $('#save-state').textContent = regularWorkspace ? 'Project session · export to keep' : pkg ? `Saved ${formatDate(pkg.updatedAt)}` : 'Local workspace';
  }

  function renderMap() {
    const pkg = state.pkg;
    const empty = $('#map-empty');
    const canvas = $('#workflow-canvas');
    const connections = $('#connections-panel');
    const questionsPanel = $('#questions-panel');
    if (!pkg) {
      empty.hidden = false; canvas.hidden = true; connections.hidden = true; questionsPanel.hidden = true;
      $('#map-process-label').textContent = 'NO MAP YET'; $('#map-title').textContent = 'Generate a workflow to begin.'; $('#map-subtitle').textContent = 'Your process map will appear here with a linear reading order and inspectable connections.'; $('#map-meta').textContent = '';
      return;
    }
    empty.hidden = true; canvas.hidden = false; connections.hidden = false; questionsPanel.hidden = false;
    $('#map-process-label').textContent = pkg.process.name.toUpperCase();
    $('#map-title').textContent = pkg.process.name;
    $('#map-subtitle').textContent = `${pkg.business.name} · ${pkg.generator.name} · source-linked current-state view`;
    $('#map-meta').textContent = `REV ${pkg.revision} · ${pkg.activities.length} STEPS · ${pkg.questions.length} OPEN QUESTIONS`;
    canvas.innerHTML = pkg.activities.map((activity, index) => `<div class="workflow-node-wrap"><button class="workflow-node ${state.selected && state.selected.kind === 'activity' && state.selected.id === activity.id ? 'selected' : ''}" data-select-activity="${escapeHtml(activity.id)}" aria-label="Inspect ${escapeHtml(activity.title)}" aria-pressed="${String(Boolean(state.selected && state.selected.kind === 'activity' && state.selected.id === activity.id))}"><span class="node-number">${String(index + 1).padStart(2, '0')} / ${escapeHtml(activity.type.toUpperCase())}</span><span class="node-type">${escapeHtml(activity.status)}</span><h3>${escapeHtml(activity.title)}</h3><p class="node-purpose">${escapeHtml(activity.purpose)}</p><div class="node-footer"><span>${escapeHtml(activity.actor || 'Owner unknown')}</span><span class="claim-status ${statusClass(activity.status)}">${escapeHtml(activity.status)}</span></div></button>${index < pkg.activities.length - 1 ? '<span class="workflow-arrow" aria-hidden="true">→</span>' : ''}</div>`).join('');
    $('#connections-list').innerHTML = pkg.edges.length ? pkg.edges.map((edge) => {
      const from = pkg.activities.find((activity) => activity.id === edge.from); const to = pkg.activities.find((activity) => activity.id === edge.to);
      const selected = state.selected && state.selected.kind === 'edge' && state.selected.id === edge.id;
      return `<div class="connection-row ${selected ? 'selected' : ''}"><button data-select-edge="${escapeHtml(edge.id)}" aria-label="Inspect connection from ${escapeHtml(from ? from.title : edge.from)} to ${escapeHtml(to ? to.title : edge.to)}">${escapeHtml(from ? from.title : edge.from)}</button><span class="connection-arrow">→</span><button data-select-edge="${escapeHtml(edge.id)}">${escapeHtml(to ? to.title : edge.to)}</button><span class="connection-label">${escapeHtml(edge.label || edge.type)} · ${escapeHtml(edge.status)}</span></div>`;
    }).join('') : '<div class="empty-state small"><p>No connections were generated.</p></div>';
    $('#questions-list').innerHTML = pkg.questions.length ? pkg.questions.map((question) => `<li>${escapeHtml(question.question)} <span class="tag">${escapeHtml(question.status)}</span></li>`).join('') : '<li>No open questions. Review the map against the original notes before treating it as complete.</li>';
  }

  function renderSources() {
    const list = $('#sources-list'); const empty = $('#sources-empty');
    if (!state.pkg) { list.hidden = true; empty.hidden = false; return; }
    list.hidden = false; empty.hidden = true;
    list.innerHTML = state.pkg.sources.map((source) => `<article class="source-card"><div class="source-card-head"><h3>${escapeHtml(source.title)}</h3><code>${escapeHtml(source.id)} · ${escapeHtml(source.kind)}</code></div>${source.paragraphs.map((paragraph) => `<button class="source-paragraph ${state.selected && state.selected.kind === 'source' && state.selected.id === paragraph.id ? 'selected' : ''}" data-select-source="${escapeHtml(source.id)}" data-paragraph-id="${escapeHtml(paragraph.id)}"><span class="source-locator">${escapeHtml(paragraph.locator)}</span><span class="source-text">${escapeHtml(paragraph.text)}</span></button>`).join('')}</article>`).join('');
  }

  function sourceButtons(refs) {
    return (refs || []).map((ref) => `<button class="source-ref" data-select-source="${escapeHtml(ref.sourceId)}" data-locator="${escapeHtml(ref.locator)}">${escapeHtml(ref.sourceId)} · ${escapeHtml(ref.locator)}</button>`).join('') || '<span class="subtle">No source reference recorded.</span>';
  }

  function renderInspector() {
    const empty = $('#inspector-empty'); const content = $('#inspector-content'); const pkg = state.pkg;
    if (!pkg || !state.selected) { empty.hidden = false; content.hidden = true; $('#inspector-kind').textContent = 'SELECT A STEP'; return; }
    empty.hidden = true; content.hidden = false;
    if (state.selected.kind === 'activity') {
      const activity = pkg.activities.find((item) => item.id === state.selected.id);
      if (!activity) return;
      $('#inspector-kind').textContent = activity.type.toUpperCase();
      content.innerHTML = `<div class="eyebrow">ACTIVITY / ${escapeHtml(activity.id)}</div><h2 class="inspector-title">${escapeHtml(activity.title)}</h2><p class="inspector-subtitle">${escapeHtml(activity.type)} · revision ${activity.revision || 1}</p><div class="inspector-status-line"><span class="tag ${statusClass(activity.status)}">${escapeHtml(activity.status)}</span><span class="subtle">Source-linked claim</span></div><div class="inspector-section"><dl class="detail-list"><div class="detail-item"><dt>Purpose</dt><dd>${escapeHtml(activity.purpose || 'Unknown')}</dd></div><div class="detail-item"><dt>Trigger</dt><dd>${escapeHtml(activity.trigger || 'Unknown')}</dd></div><div class="detail-item"><dt>Inputs</dt><dd>${activity.inputs.length ? `<ul>${activity.inputs.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : 'Unknown'}</dd></div><div class="detail-item"><dt>Outputs & deliverables</dt><dd>${[...activity.outputs, ...activity.deliverables].length ? `<ul>${[...activity.outputs, ...activity.deliverables].map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : 'Unknown'}</dd></div><div class="detail-item"><dt>Actor</dt><dd>${escapeHtml(activity.actor || 'Unknown')}</dd></div><div class="detail-item"><dt>System</dt><dd>${escapeHtml(activity.system || 'Unknown')}</dd></div><div class="detail-item"><dt>Data read / created</dt><dd>${escapeHtml(activity.dataRead.join('; ') || 'Unknown')} / ${escapeHtml(activity.dataCreated.join('; ') || 'Unknown')}</dd></div></dl></div><div class="inspector-section"><div class="subsection-heading" style="padding:0 0 10px;background:none;border:0"><h3>Evidence</h3></div><div>${sourceButtons(activity.sourceRefs)}</div></div><div class="inspector-section"><div class="subsection-heading" style="padding:0 0 10px;background:none;border:0"><h3>Edit claim</h3><span class="subtle">Your corrections are recorded locally.</span></div><form class="edit-form" id="edit-activity-form"><label class="field"><span class="field-label">Title</span><input name="title" required maxlength="200" value="${escapeHtml(activity.title)}"></label><label class="field"><span class="field-label">Purpose</span><textarea name="purpose" maxlength="1000">${escapeHtml(activity.purpose)}</textarea></label><label class="field"><span class="field-label">Trigger</span><input name="trigger" maxlength="500" value="${escapeHtml(activity.trigger)}"></label><label class="field"><span class="field-label">Actor / owner</span><input name="actor" maxlength="200" value="${escapeHtml(activity.actor)}"></label><label class="field"><span class="field-label">System / tool</span><input name="system" maxlength="300" value="${escapeHtml(activity.system)}"></label><label class="field"><span class="field-label">Inputs · one per line</span><textarea name="inputs" maxlength="2000">${escapeHtml(listText(activity.inputs))}</textarea></label><label class="field"><span class="field-label">Outputs · one per line</span><textarea name="outputs" maxlength="2000">${escapeHtml(listText(activity.outputs))}</textarea></label><label class="field"><span class="field-label">Deliverables · one per line</span><textarea name="deliverables" maxlength="2000">${escapeHtml(listText(activity.deliverables))}</textarea></label><label class="field"><span class="field-label">Claim status</span><select name="status"><option ${activity.status === 'VERIFIED' ? 'selected' : ''}>VERIFIED</option><option ${activity.status === 'INFERRED' ? 'selected' : ''}>INFERRED</option><option ${activity.status === 'UNKNOWN' ? 'selected' : ''}>UNKNOWN</option><option ${activity.status === 'REJECTED' ? 'selected' : ''}>REJECTED</option></select></label><div class="edit-actions"><button class="button primary" type="submit">Save correction</button><button class="button ghost" type="button" data-action="confirm-activity">Confirm</button><button class="button ghost" type="button" data-action="reject-activity">Reject</button></div></form></div>`;
      return;
    }
    if (state.selected.kind === 'edge') {
      const edge = pkg.edges.find((item) => item.id === state.selected.id); if (!edge) return;
      const from = pkg.activities.find((item) => item.id === edge.from); const to = pkg.activities.find((item) => item.id === edge.to);
      $('#inspector-kind').textContent = 'CONNECTION';
      content.innerHTML = `<div class="eyebrow">CONNECTION / ${escapeHtml(edge.id)}</div><h2 class="inspector-title">${escapeHtml(from ? from.title : edge.from)} → ${escapeHtml(to ? to.title : edge.to)}</h2><p class="inspector-subtitle">${escapeHtml(edge.type)} flow ${edge.label ? `· condition: ${escapeHtml(edge.label)}` : ''}</p><div class="inspector-status-line"><span class="tag ${statusClass(edge.status)}">${escapeHtml(edge.status)}</span><span class="subtle">A connection is a claim too.</span></div><div class="inspector-section"><p class="connection-detail">This link says the process can move from <b>${escapeHtml(from ? from.title : edge.from)}</b> to <b>${escapeHtml(to ? to.title : edge.to)}</b>${edge.label ? ` when “${escapeHtml(edge.label)}” is true` : ''}. Confirm it against the source notes or reject it while reviewing the map.</p></div><div class="inspector-section"><h3>Evidence</h3>${sourceButtons(edge.sourceRefs)}</div><div class="inspector-section"><div class="inspector-actions"><button class="button primary" data-action="confirm-edge">Confirm connection</button><button class="button ghost" data-action="reject-edge">Reject connection</button></div></div>`;
      return;
    }
    if (state.selected.kind === 'source') {
      const source = pkg.sources.find((item) => item.id === state.selected.id);
      $('#inspector-kind').textContent = 'SOURCE NOTE';
      content.innerHTML = `<div class="eyebrow">SOURCE / ${escapeHtml(source ? source.id : state.selected.id)}</div><h2 class="inspector-title">${escapeHtml(source ? source.title : 'Source unavailable')}</h2><p class="inspector-subtitle">${escapeHtml(source ? source.kind : 'Unknown source')}</p><div class="inspector-section"><h3>Original content</h3><p class="connection-detail">${escapeHtml(source ? source.content : 'The source is missing from this package.')}</p></div><div class="inspector-section"><p class="subtle">Source content is preserved as supplied. It is not independently verified by the mapper.</p></div>`;
    }
  }

  function render() {
    const input = state.input;
    if (document.activeElement !== $('#business-name')) $('#business-name').value = input.businessName;
    if (document.activeElement !== $('#process-name')) $('#process-name').value = input.processName;
    if (document.activeElement !== $('#source-text')) $('#source-text').value = input.sourceText;
    $('#char-count').textContent = input.sourceText.length.toLocaleString();
    renderMap(); renderSources(); renderInspector(); updateStatus();
  }

  function setPackage(pkg, message) {
    state.pkg = validatePackage(pkg); state.selected = null; savePackage(message); render(); showSuccess(message);
  }

  function generate() {
    hideBanners();
    try {
      const pkg = parseWorkflow({ processName: state.input.processName, businessName: state.input.businessName, sourceText: state.input.sourceText });
      setPackage(pkg, `Generated ${pkg.activities.length} activities and ${pkg.edges.length} connections.`);
      window.location.hash = 'map';
    } catch (error) { showError(error.message); }
  }

  function hideBanners() { $('#error-banner').hidden = true; $('#success-banner').hidden = true; }

  function select(kind, selectedId) { state.selected = { kind, id: selectedId }; renderMap(); renderSources(); renderInspector(); }

  function updateInputFromDom() { state.input.businessName = $('#business-name').value; state.input.processName = $('#process-name').value; state.input.sourceText = $('#source-text').value; }

  function mutatePackage(message, mutator) {
    if (!state.pkg) return;
    const next = JSON.parse(JSON.stringify(state.pkg)); mutator(next); next.revision = (next.revision || 1) + 1; next.review = next.review || { decisions: [] }; next.review.lastAction = message; validatePackage(next); state.pkg = next; savePackage(message); render(); showSuccess(message);
  }

  function selectedActivity() { return state.pkg && state.selected && state.selected.kind === 'activity' ? state.pkg.activities.find((item) => item.id === state.selected.id) : null; }
  function selectedEdge() { return state.pkg && state.selected && state.selected.kind === 'edge' ? state.pkg.edges.find((item) => item.id === state.selected.id) : null; }

  function handleActivitySubmit(form) {
    const activity = selectedActivity(); if (!activity) return;
    const values = Object.fromEntries(new FormData(form).entries());
    mutatePackage('Corrected activity claim', (pkg) => {
      const target = pkg.activities.find((item) => item.id === activity.id); Object.assign(target, { title: textValue(values.title), purpose: textValue(values.purpose), trigger: textValue(values.trigger), actor: textValue(values.actor), system: textValue(values.system), inputs: splitValues(values.inputs), outputs: splitValues(values.outputs), deliverables: splitValues(values.deliverables), status: values.status, dataRead: splitValues(values.inputs), dataCreated: splitValues(values.outputs) }); target.revision = (target.revision || 1) + 1; pkg.questions = pkg.questions.filter((question) => question.activityId !== target.id || ((question.field === 'actor' && target.actor) || (question.field === 'system' && target.system) || (question.field === 'inputs' && target.inputs.length) || (question.field === 'outputs' && (target.outputs.length || target.deliverables.length))));
    });
  }

  function handleAction(action) {
    if (action === 'confirm-activity' || action === 'reject-activity') {
      const activity = selectedActivity(); if (!activity) return;
      mutatePackage(action === 'confirm-activity' ? 'Confirmed activity claim' : 'Rejected activity claim', (pkg) => { const target = pkg.activities.find((item) => item.id === activity.id); target.status = action === 'confirm-activity' ? 'VERIFIED' : 'REJECTED'; target.confirmed = action === 'confirm-activity'; pkg.review.decisions.push({ at: nowIso(), subjectId: target.id, subjectType: 'activity', decision: target.status }); });
    }
    if (action === 'confirm-edge' || action === 'reject-edge') {
      const edge = selectedEdge(); if (!edge) return;
      mutatePackage(action === 'confirm-edge' ? 'Confirmed connection' : 'Rejected connection', (pkg) => { const target = pkg.edges.find((item) => item.id === edge.id); target.status = action === 'confirm-edge' ? 'VERIFIED' : 'REJECTED'; pkg.review.decisions.push({ at: nowIso(), subjectId: target.id, subjectType: 'edge', decision: target.status }); });
    }
  }

  function importPackage(file) {
    const reader = new FileReader();
    reader.onload = () => { try { const pkg = validatePackage(JSON.parse(reader.result)); setPackage(pkg, 'Imported package and saved it locally.'); window.location.hash = 'map'; } catch (error) { showError(`Import failed: ${error.message}`); } };
    reader.onerror = () => showError('Import failed: the selected file could not be read.');
    reader.readAsText(file);
  }

  document.addEventListener('input', (event) => {
    if (event.target.id === 'business-name' || event.target.id === 'process-name' || event.target.id === 'source-text') { updateInputFromDom(); if (event.target.id === 'source-text') $('#char-count').textContent = state.input.sourceText.length.toLocaleString(); }
  });
  document.addEventListener('click', (event) => {
    const activityButton = event.target.closest('[data-select-activity]'); if (activityButton) { select('activity', activityButton.dataset.selectActivity); return; }
    const edgeButton = event.target.closest('[data-select-edge]'); if (edgeButton) { select('edge', edgeButton.dataset.selectEdge); return; }
    const sourceButton = event.target.closest('[data-select-source]'); if (sourceButton) { select('source', sourceButton.dataset.selectSource); const locator = sourceButton.dataset.locator; if (locator) { const source = state.pkg && state.pkg.sources.find((item) => item.id === sourceButton.dataset.selectSource); const paragraph = source && source.paragraphs.find((item) => item.locator === locator); state.selected = { kind: 'source', id: sourceButton.dataset.selectSource, paragraphId: paragraph && paragraph.id }; renderSources(); renderInspector(); } return; }
    const actionButton = event.target.closest('[data-action]'); if (actionButton) { handleAction(actionButton.dataset.action); return; }
    if (event.target.id === 'generate' || event.target.id === 'generate-top') { if (event.target.id === 'generate-top') document.querySelector('#input').scrollIntoView({ behavior: 'smooth' }); updateInputFromDom(); generate(); return; }
    if (event.target.id === 'load-sample') { state.input.businessName = 'Northstar Business Services'; state.input.processName = 'Enquiry to quotation'; state.input.sourceText = SAMPLE_TEXT; render(); showSuccess('Sample notes loaded. Review them, then generate.'); return; }
    if (event.target.id === 'clear-input') { state.input = { businessName: '', processName: '', sourceText: '' }; state.pkg = null; state.selected = null; if (!regularWorkspace) localStorage.removeItem(STORAGE_KEY); render(); showSuccess(regularWorkspace ? 'Project map cleared. Your saved workspace is unchanged.' : 'Input and saved package cleared.'); return; }
    if (event.target.id === 'export-json' || event.target.id === 'export-json-top') { if (!state.pkg) { showError('Generate or import a workflow before exporting JSON.'); return; } downloadFile(`${state.pkg.process.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'workflow'}.workflow.json`, JSON.stringify(state.pkg, null, 2), 'application/json'); state.lastMessage = 'WorkflowPackage JSON exported.'; updateStatus(); return; }
    if (event.target.id === 'export-markdown') { if (!state.pkg) { showError('Generate or import a workflow before exporting Markdown.'); return; } downloadFile(`${state.pkg.process.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'workflow'}.md`, markdownFor(state.pkg), 'text/markdown'); state.lastMessage = 'Readable Markdown exported.'; updateStatus(); return; }
  });
  document.addEventListener('submit', (event) => { if (event.target.id === 'edit-activity-form') { event.preventDefault(); handleActivitySubmit(event.target); } });
  let sourceFileVersion = 0;
  $('#source-text').addEventListener('input', () => { sourceFileVersion++; });
  $('#source-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    const version = ++sourceFileVersion;
    try {
      const result = await window.EP056DocumentInput.read(file); if (version !== sourceFileVersion) return;
      state.input.sourceText = result.text;
      if (!state.input.processName) state.input.processName = file.name.replace(/\.(pdf|txt|md)$/i,'').replace(/[_-]+/g,' ');
      if (document.activeElement === $('#source-text')) document.activeElement.blur();
      render();
      showSuccess('Loaded '+file.name+(result.skipped?' ('+result.skipped+' pages without selectable text)':'')+'. Review the notes before generating.');
    } catch (error) { if (version === sourceFileVersion) showError(error.message); }
    finally { if (version === sourceFileVersion) event.target.value = ''; }
  });
  $('#import-json').addEventListener('change', (event) => { const file = event.target.files && event.target.files[0]; if (file) importPackage(file); event.target.value = ''; });

  loadSavedPackage();
  render();
  window.EP056ProjectPresentation.init({
    open(project) {
      const pkg = validatePackage(parseWorkflow({ businessName: project.project, processName: project.project + " - delivery workflow", sourceText: project.notes, sourceTitle: project.project + " - draft delivery policy" }));
      if (!regularWorkspace) regularWorkspace = { ...state, input: { ...state.input } };
      state.input = { businessName: project.project, processName: pkg.process.name, sourceText: project.notes };
      state.pkg = pkg; state.selected = null;
      state.lastMessage = 'Project map opened. Export JSON to keep it; the saved workspace is unchanged.';
      $('#project-map-link').textContent = 'Back to project presentation';
      if (document.activeElement?.blur) document.activeElement.blur();
      render();
      window.location.hash = 'map';
    },
    restore() {
      if (!regularWorkspace) return;
      Object.assign(state, regularWorkspace); regularWorkspace = null;
      $('#project-map-link').textContent = 'View project presentation';
      if (document.activeElement?.blur) document.activeElement.blur();
      render();
      window.location.hash = 'map';
    }
  });
}());
