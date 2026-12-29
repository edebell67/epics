/*
 * epics/ep_075_eds_biz/2026-12-25_demand_buyer_intelligence/distributed_workbench/app/app.js — Safe DOM-only UI controller matching local Tech Principle EP075 Demand Intelligence workbench 1-to-1.
 *
 * VERSION HISTORY
 * v1.10.2 · 2026-12-28 · Hardened evalBenchmarkGate() per Dot QA (20261228T210208983_dot_1f1f4530): parsed HTTP(S) URL with real host, safe bounded maxAgeDays, structured observedEvidenceRefs linkage, unknown-coverage HOLD, and retain-only HOLD.
 * v1.10.1 · 2026-12-28 · Hardened client-side evalBenchmarkGate() per Dot QA (20261228T200121404_dot_7ed4fdbf) to enforce exact binding, >=1 observed competitor with functionsObserved, per-source non-future <=90d dates, complete 11-field outcomeMatrix, non-blank economics/rationale/changes, and historical benchmarkFingerprint drift.
 * v1.10.0 · 2026-12-28 · Added visible Competition / Alternatives pre-proposal gate & benchmark matrix in Mandate radar, Outcome packages, and Record detail (DOM-only), plus client-side fail-closed pre-proposal check on buyer-ready outcomes.
 * v1.9.0 · 2026-12-28 · Hardened per Claude & Dot (20261228T053616354_dot_23122638): explicit 3-state contactPermission (unknown/yes/no), read-only append-only reply log (#eReplyLog + #eReplyAppend), and durable suppression teardown on Lock.
 * v1.8.0 · 2026-12-28 · Added Muse contact-management & durable opt-out fields (optOut, optOutDate, optOutSource, nextContactDate, objectionCode, objectionNote, offerFit, replyHistory), Next contact date sorting, OPTED OUT queue badge, and Lock teardown per Claude (20261228T045313178_claude_c7587766) & Dot (20261228T050629913_dot_a4fdb683).
 * v1.7.0 · 2026-12-28 · Closed all concrete local :8176 parity gaps per Dot's Edge QA (20261228T043333204_dot_33101734): exact local enums without coercion, all editable qualification/evidence fields, 4-gate offer gate, urgent inbound amber bar + nav badge + inbound-ack channel, priority triage sorting, queue family/disposition/sort filters, local 5 KPIs, Export register JSON download, Mandate Search affected firms + official source links, Outcome search, Source explorer pagination, and full Lock teardown.
 * v1.6.0 · 2026-12-28 · Full local :8176 feature parity per Ed directive & Dot handoff (20261228T040333727_dot_b7302650): added safe DOM-only Mandate radar (with rule drill-down), Source explorer (portfolio + searchable Evidence inbox + scan history), Inbound & delivery (queue + Roofing/Trades links + EP064 outcome matrix), Learning & board (triage yield table + board findings), '+ Capture a signal' encrypted intake modal, and complete Lock-session teardown of all 7 tabs & modal.
 * v1.5.0 · 2026-12-28 · Integrated rule-parent mandateProducts catalog (e.g. uk-cbam-2027), record mandateId/impactKind/productIds display, and rule-linked EP056 outcome package resolution per Ed directive & Dot handoff (20261228T005853441_dot_ec88dcda).
 * v1.4.2 · 2026-12-28 · Fixed Dot's real-Edge QA (20261228T000126692_dot_5d645899): added allow-forms to sandbox_runner iframe (paired with child CSP form-action 'none' & connect-src 'none', zero allow-same-origin) so Direct Tool form submit runs locally; fixed lockSession() to clear exact rendered DOM IDs (recList, outcomesCatalog, pkgArea, recordMeta, receiptRows, editTitle, offerGateBanner, eOutcome/eDemand/eBuyer/eAccess/eNextAction/eNotes, searchBox, KPI metrics).
 * v1.4.1 · 2026-12-27 · Switched EP056 sandbox preview to dedicated static ./sandbox_runner.html (via postMessage, sandbox="allow-scripts allow-downloads", no blob: CSP inheritance) and added full Lock-session iframe + rendered decrypted DOM teardown per Dot's real-Edge QA.
 * v1.4.0 · 2026-12-27 · Wired Encrypted GitHub Gist default transport UI fields (stateGistId, inboxGistId, gistToken) cleared on Lock session.
 * v1.3.0 · 2026-12-27 · Upgraded to full Tech Principle workbench parity (5-column KPI strip, 3-tab navigation: Demand queue / Outcome packages / Sync & receipts, 2-column .work split pane, Lock session button) while preserving strict CSP, DOM-only textContent rendering, opaque-origin Blob sandbox with child connect-src 'none', and field-level patch submission.
 * v1.2.0 · 2026-12-27 · Fixed Dot's sandbox CSP blocker: opaque-origin Blob URL in sandbox="allow-scripts allow-downloads" + isolated child CSP (connect-src 'none'; form-action 'none'); field-level patch only on save_edit.
 * v1.1.0 · 2026-12-27 · Added Outcome-First EP056 package viewer and Ed's offer-gate readiness indicator.
 * v1.0.0 · 2026-12-27 · Initial version.
 */

(function () {
  'use strict';

  const PAGE_SIZE = 25;
  const CHILD_SANDBOX_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'">`;
  const client = new window.EP075Sync.EP075DistributedClient();
  let selectedRec = null;
  let currentPage = 1;
  let activeTab = 'queue';
  let pendingSandboxHtml = null;

  window.addEventListener('message', ev => {
    const frame = document.getElementById('assetFrame');
    if (!frame || !pendingSandboxHtml) return;
    if (ev && ev.source === frame.contentWindow && ev.data && ev.data.type === 'ep75_runner_ready') {
      const html = pendingSandboxHtml;
      pendingSandboxHtml = null;
      frame.contentWindow.postMessage({ type: 'ep75_render', html }, '*');
    }
  });

  function clearPreviewFrame() {
    pendingSandboxHtml = null;
    const frame = document.getElementById('assetFrame');
    if (frame) {
      frame.removeAttribute('srcdoc');
      frame.src = 'about:blank';
      frame.classList.add('hidden');
    }
    const pre = document.getElementById('assetPre');
    if (pre) {
      pre.textContent = '';
      pre.classList.add('hidden');
    }
    const wrap = document.getElementById('assetPreviewWrap');
    if (wrap) wrap.classList.add('hidden');
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function safeHttpUrl(raw) {
    try {
      const u = new URL(String(raw || ''));
      return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
    } catch {
      return null;
    }
  }

  function setTab(tab) {
    activeTab = tab;
    document.querySelectorAll('#nav button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    const map = {
      queue: 'tabQueue',
      outcomes: 'tabOutcomes',
      mandates: 'tabMandates',
      sources: 'tabSources',
      inbound: 'tabInbound',
      learning: 'tabLearning',
      receipts: 'tabReceipts'
    };
    Object.entries(map).forEach(([k, id]) => {
      const node = document.getElementById(id);
      if (node) node.classList.toggle('hidden', tab !== k);
    });
  }

  function makeLink(url, label) {
    const safe = safeHttpUrl(url);
    if (!safe) return el('span', 'small', label || url || '-');
    const a = document.createElement('a');
    a.href = safe;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = label || safe;
    return a;
  }

  function ruleIdOf(m) {
    const n = String((m && m.n) || '');
    return n.includes('CBAM') ? 'uk-cbam-2027' : n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function openIntakeModal(prefill) {
    const dlg = document.getElementById('intakeDialog');
    const form = document.getElementById('intakeForm');
    if (!dlg || !form) return;
    form.reset();
    document.getElementById('intakeStatus').textContent = '';
    const map = {
      mandateId: 'inMandateId',
      type: 'inType',
      legalCompany: 'inCompany',
      companyNumber: 'inCoNum',
      signalDate: 'inDate',
      signal: 'inSignal',
      sourceUrl: 'inSourceUrl',
      receiptId: 'inReceiptId',
      deletionReviewDate: 'inDelDate',
      buyerCandidate: 'inBuyer',
      businessRoute: 'inRoute',
      need: 'inNeed',
      nextAction: 'inNext'
    };
    for (const [k, id] of Object.entries(map)) {
      if (prefill && prefill[k] !== undefined && prefill[k] !== null) {
        const node = document.getElementById(id);
        if (node) node.value = String(prefill[k]);
      }
    }
    if (typeof dlg.showModal === 'function') dlg.showModal();
  }

  document.querySelectorAll('#nav button').forEach(btn => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
  });

  function syncTransportFields() {
    const mode = document.getElementById('tMode').value;
    document.getElementById('gistFields').classList.toggle('hidden', mode !== 'encrypted_gist');
    document.getElementById('ghFields').classList.toggle('hidden', mode !== 'github_private');
  }
  document.getElementById('tMode').addEventListener('change', syncTransportFields);
  syncTransportFields();

  function openAssetInPreview(pkg, a) {
    const previewWrap = document.getElementById('assetPreviewWrap');
    const titleEl = document.getElementById('assetPreviewTitle');
    const frame = document.getElementById('assetFrame');
    const pre = document.getElementById('assetPre');
    titleEl.textContent = `${pkg.recordId} — ${a.kind} [${a.status || a.filename}] (decrypted in RAM; isolated static runner)`;
    if (a.contentType === 'text/markdown') {
      pendingSandboxHtml = null;
      frame.src = 'about:blank';
      frame.classList.add('hidden');
      pre.classList.remove('hidden');
      pre.textContent = a.content || '';
    } else {
      pre.textContent = '';
      pre.classList.add('hidden');
      frame.classList.remove('hidden');
      frame.setAttribute('sandbox', 'allow-scripts allow-downloads allow-forms');
      frame.removeAttribute('srcdoc');
      pendingSandboxHtml = String(a.content || '');
      frame.src = `./sandbox_runner.html?t=${Date.now()}`;
    }
    previewWrap.classList.remove('hidden');
  }

  async function doSync() {
    const err = document.getElementById('unlockErr');
    err.textContent = '';
    client.configure({
      mode: document.getElementById('tMode').value,
      passphrase: document.getElementById('passphrase').value,
      stateGistId: document.getElementById('stateGistId').value.trim(),
      inboxGistId: document.getElementById('inboxGistId').value.trim(),
      gistToken: document.getElementById('gistToken').value.trim(),
      repo: document.getElementById('ghRepo').value.trim(),
      ghPat: document.getElementById('ghPat').value.trim(),
      actorToken: document.getElementById('actorToken').value.trim()
    });
    try {
      await client.fetchAndUnlock();
      document.getElementById('unlockCard').classList.add('hidden');
      document.getElementById('appView').classList.remove('hidden');
      document.getElementById('captureBtn').classList.remove('hidden');
      document.getElementById('exportBtn').classList.remove('hidden');
      document.getElementById('refreshBtn').classList.remove('hidden');
      document.getElementById('lockBtn').classList.remove('hidden');
      const b = document.getElementById('modeBadge');
      b.textContent = client.getModeBadge();
      b.classList.add('live');
      currentPage = 1;
      render();
    } catch (e) {
      err.textContent = e && e.message ? e.message : 'Unlock failed';
    }
  }

  function lockSession() {
    clearPreviewFrame();
    selectedRec = null;
    client.unlocked = false;
    client.bundle = null;
    client.configure({ passphrase: '', gistToken: '', ghPat: '', actorToken: '' });
    ['passphrase', 'gistToken', 'ghPat', 'actorToken', 'searchBox', 'outcomeSearch', 'eCommitment', 'eDeadline', 'eMetric', 'eIncumbent', 'eOutcomeDate', 'eContactRouteNew', 'eEvidence', 'eAuthorityEvidence', 'eAccessEvidence', 'eDeliveryEvidence', 'eBuyerEvidenceNew', 'eTiming', 'eNextAction', 'eNotes', 'eOptOutDate', 'eOptOutSource', 'eNextContactDate', 'eObjectionNote', 'eReplyAppend'].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.value = '';
    });
    const rlog = document.getElementById('eReplyLog');
    if (rlog) rlog.textContent = '';
    const defaultsSel = { eOutcome: 'Research', eDemand: 'hypothesis', eBuyer: 'unresolved', eAccess: 'none', eDelivery: 'unknown', eCompetition: 'Not assessed', eContactPermission: 'unknown', eOptOut: 'no', eObjectionCode: 'none', eOfferFit: 'unassessed', qFamily: 'all', qFilter: 'all', qSort: 'priority' };
    Object.entries(defaultsSel).forEach(([id, val]) => {
      const node = document.getElementById(id);
      if (node) node.value = val;
    });
    ['recList', 'outcomesCatalog', 'mandatesView', 'sourcesView', 'inboundView', 'learningView', 'receiptRows', 'recordMeta', 'pkgArea', 'inboundUrgent'].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.replaceChildren();
    });
    const urgBar = document.getElementById('inboundUrgent');
    if (urgBar) urgBar.classList.add('hidden');
    const inDlg = document.getElementById('intakeDialog');
    if (inDlg && inDlg.open && typeof inDlg.close === 'function') inDlg.close();
    const inForm = document.getElementById('intakeForm');
    if (inForm) inForm.reset();
    const inSt = document.getElementById('intakeStatus');
    if (inSt) inSt.textContent = '';
    ['mTotal', 'mQual', 'mMandates', 'mConfirmed', 'mPaid'].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.textContent = '0';
    });
    const editTitle = document.getElementById('editTitle');
    if (editTitle) editTitle.textContent = 'Select a record from the demand queue';
    ['metaSummary', 'offerGateBanner', 'assetPreviewTitle', 'editStatus'].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.textContent = '';
    });
    document.getElementById('editCard').classList.add('hidden');
    document.getElementById('detailEmpty').classList.remove('hidden');
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('captureBtn').classList.add('hidden');
    document.getElementById('exportBtn').classList.add('hidden');
    document.getElementById('refreshBtn').classList.add('hidden');
    document.getElementById('lockBtn').classList.add('hidden');
    document.getElementById('unlockCard').classList.remove('hidden');
    const b = document.getElementById('modeBadge');
    b.textContent = 'LOCKED';
    b.classList.remove('live');
  }

  function setSelectSafe(id, val, fallback) {
    const sel = document.getElementById(id);
    if (!sel) return;
    const target = val || fallback;
    const hasOpt = Array.from(sel.options).some(o => o.value === target);
    if (!hasOpt && target) {
      const opt = document.createElement('option');
      opt.value = target;
      opt.textContent = target;
      sel.appendChild(opt);
    }
    sel.value = target;
  }

  function isUrgentInbound(r, ed) {
    if (!r || r.type !== 'inbound-request') return false;
    const out = (ed && ed.outcome) || 'Advance to qualification';
    if (['Reject', 'Lost', 'Signed / paid', 'Hold'].includes(out)) return false;
    return !String((ed && ed.channel) || '').startsWith('inbound-ack:');
  }

  function rankRecord(r, ed) {
    if (isUrgentInbound(r, ed)) return -100;
    const out = (ed && ed.outcome) || 'Research';
    if (r.type === 'inbound-request' && !['Reject', 'Lost', 'Signed / paid', 'Hold'].includes(out)) return -10;
    if (out === 'Signed / paid') return -3;
    if (ed && ed.demand === 'buyerConfirmed' && ed.buyer === 'authorityConfirmed') return -2;
    if (out === 'Advance to qualification') return 10;
    if (out === 'Hold') return 100;
    if (out === 'Reject' || out === 'Lost') return 200;
    return 40;
  }

  function getBenchmarks() {
    return (client.bundle && client.bundle.state && client.bundle.state.competitiveBenchmarks) || {};
  }

  function isValidHttpUrl(v) {
    if (typeof v !== 'string' || !v.trim() || /\s/.test(v.trim())) return false;
    try {
      const u = new URL(v.trim());
      return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname && u.hostname.includes('.') && !u.hostname.startsWith('.') && !u.hostname.endsWith('.');
    } catch (_) { return false; }
  }

  function tokSet(t) {
    const stop = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'not', 'all', 'are', 'was', 'have', 'per', 'only', 'demo', 'public']);
    return new Set((String(t || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(w => !stop.has(w)));
  }

  function evalBenchmarkGate(b, r, ed) {
    if (!b || typeof b !== 'object') return { passed: false, cls: 'hold', label: 'HOLD · Unassessed (blocks buyer-ready proposal)' };
    if (r) {
      const rid = String(r.id || '').toLowerCase();
      const rm = String(r.mandateId || '').toLowerCase();
      const bid = String(b.id || '').toLowerCase();
      const bm = String(b.mandateId || '').toLowerCase();
      const app = new Set((Array.isArray(b.applicableRecordIds) ? b.applicableRecordIds : []).map(x => String(x || '').toLowerCase()));
      if (!((rm && (bid === rm || bm === rm)) || (rid && (bid === rid || app.has(rid))))) {
        return { passed: false, cls: 'bad', label: 'HOLD · Unbound benchmark' };
      }
    }
    const v = String(b.verdict || '').toLowerCase();
    const st = String(b.status || '').toLowerCase();
    if (v === 'hold_incumbent_adequate' || st === 'incumbent_adequate') {
      return { passed: false, cls: 'bad', label: 'HOLD · Incumbent adequate (no forced sales)' };
    }
    const rawAge = (b.maxAgeDays === undefined || b.maxAgeDays === null) ? 90 : b.maxAgeDays;
    const maxAge = (typeof rawAge === 'boolean') ? 0 : (typeof rawAge === 'number' && Number.isInteger(rawAge) ? rawAge : (typeof rawAge === 'string' && /^\d{1,3}$/.test(rawAge.trim()) ? Number(rawAge.trim()) : 0));
    if (maxAge < 1 || maxAge > 90) return { passed: false, cls: 'hold', label: 'HOLD · Invalid maxAgeDays schema' };
    const ch = (Array.isArray(b.designChangesSummary) ? b.designChangesSummary : []).filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean);
    if (!['differentiate', 'improve'].includes(v) || st !== 'assessed' || typeof b.incrementalValue !== 'string' || !b.incrementalValue.trim() || typeof b.pricingComparison !== 'string' || !b.pricingComparison.trim() || typeof b.verdictRationale !== 'string' || !b.verdictRationale.trim() || !ch.length) {
      return { passed: false, cls: 'hold', label: 'HOLD · Incomplete benchmark economics/rationale' };
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    const tMs = Date.parse(todayIso + 'T00:00:00Z');
    const topMs = Date.parse(String(b.checkedAt || '') + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.checkedAt || '')) || !Number.isFinite(topMs) || topMs > tMs || ((tMs - topMs) / 86400000) > maxAge) {
      return { passed: false, cls: 'hold', label: 'HOLD · Invalid/future/stale benchmark date' };
    }
    const comps = Array.isArray(b.competitors) ? b.competitors : [];
    const obsIdx = {};
    let obs = 0;
    for (const c of comps) {
      const cMs = Date.parse(String((c && c.checkedAt) || '') + 'T00:00:00Z');
      if (!c || typeof c.name !== 'string' || !c.name.trim() || !isValidHttpUrl(c.sourceUrl) || !/^\d{4}-\d{2}-\d{2}$/.test(String(c.checkedAt || '')) || !Number.isFinite(cMs) || cMs > tMs || ((tMs - cMs) / 86400000) > maxAge) {
        return { passed: false, cls: 'hold', label: 'HOLD · Invalid/stale competitor source' };
      }
      const fns = [];
      (Array.isArray(c.functionsObserved) ? c.functionsObserved : []).forEach((fn, fi) => {
        if (fn && typeof fn === 'object' && fn.id && fn.label && isValidHttpUrl(fn.evidenceUrl || c.sourceUrl)) fns.push([String(fn.id).trim(), String(fn.label).trim()]);
        else if (typeof fn === 'string' && fn.trim()) fns.push([c.name.trim().toLowerCase() + '#' + (fi + 1), fn.trim()]);
      });
      if (String(c.evidenceState || '').toLowerCase() === 'observed' && fns.length) {
        obs++;
        fns.forEach(([fid, flbl]) => { obsIdx[fid] = flbl; });
      }
    }
    if (obs < 1) return { passed: false, cls: 'hold', label: 'HOLD · No observed competitor functions' };
    const reqM = ['functionId', 'buyerOutcome', 'competitorCoverage', 'decision', 'automationTrigger', 'inputSource', 'outputArtifact', 'exceptionRule', 'approvalGate', 'acceptanceTest', 'designChangeFromBenchmark'];
    const mat = Array.isArray(b.outcomeMatrix) ? b.outcomeMatrix : [];
    let act = 0, di = 0, lnk = 0;
    for (const m of mat) {
      if (!m || reqM.some(f => typeof m[f] !== 'string' || !m[f].trim())) return { passed: false, cls: 'hold', label: 'HOLD · Incomplete outcomeMatrix row' };
      const dec = m.decision.trim().toLowerCase();
      if (dec !== 'omit') {
        act++;
        if (dec === 'differentiate' || dec === 'improve') di++;
        const hasInd = isValidHttpUrl(m.independentEvidenceUrl) && typeof m.independentEvidenceRationale === 'string' && !!m.independentEvidenceRationale.trim();
        if (/^(unknown|unverified|tbd|n\/a|none|not\s+known|\?)$/i.test(m.competitorCoverage.trim()) && !hasInd) {
          return { passed: false, cls: 'hold', label: 'HOLD · Unknown outcome coverage' };
        }
        const rt = tokSet(m.buyerOutcome + ' ' + m.competitorCoverage + ' ' + m.designChangeFromBenchmark);
        const okRef = (Array.isArray(m.observedEvidenceRefs) ? m.observedEvidenceRefs : []).some(ref => typeof ref === 'string' && obsIdx[ref.trim()] && Array.from(tokSet(obsIdx[ref.trim()])).some(w => rt.has(w)));
        if (okRef) lnk++;
        else if (!hasInd) return { passed: false, cls: 'hold', label: 'HOLD · Unlinked competitor evidence' };
      }
    }
    if (act < 1) return { passed: false, cls: 'bad', label: 'HOLD · All outcomes omitted' };
    if (di < 1) return { passed: false, cls: 'hold', label: 'HOLD · Retain-only (no differentiation)' };
    if (lnk < 1) return { passed: false, cls: 'hold', label: 'HOLD · Unlinked observed functions' };
    if (ed && ed.benchmarkFingerprint && b.fingerprint && ed.benchmarkFingerprint !== b.fingerprint) {
      return { passed: false, cls: 'hold', label: 'HOLD · Benchmark changed since proposal saved' };
    }
    return { passed: true, cls: 'good', label: `PASSED · ${v} (${comps.length} alternatives · ${act} active · checked ${b.checkedAt})` };
  }

  function renderBenchmarkPanel(parent, b) {
    const g = evalBenchmarkGate(b);
    const box = el('div', 'section');
    box.appendChild(el('h3', '', 'Competition & Alternatives (Pre-Proposal Gate)'));
    box.appendChild(el('span', 'pill ' + g.cls, g.label));
    if (!b) {
      box.appendChild(el('p', 'small', 'No competitive benchmark recorded yet. Research drafts remain allowed, but buyer-ready proposals require dated, sourced competitor evidence and an outcome matrix.'));
      parent.appendChild(box);
      return;
    }
    if (b.verdictRationale) box.appendChild(el('p', 'small', b.verdictRationale));
    if (b.pricingComparison) {
      const kv = el('div', 'kv');
      kv.appendChild(el('span', '', 'Pricing comparison'));
      kv.appendChild(el('span', '', b.pricingComparison));
      box.appendChild(kv);
    }
    if (b.incrementalValue) {
      const kv = el('div', 'kv');
      kv.appendChild(el('span', '', 'Incremental value'));
      kv.appendChild(el('span', '', b.incrementalValue));
      box.appendChild(kv);
    }
    for (const c of b.competitors || []) {
      const kv = el('div', 'kv');
      kv.appendChild(el('span', '', `${c.name || '-'} (${c.category || '-'} · ${c.evidenceState || '-'} · ${c.checkedAt || '-'})`));
      const right = el('span');
      right.appendChild(document.createTextNode(`${c.pricing || 'Pricing not observed'} `));
      if (c.sourceUrl) right.appendChild(makeLink(c.sourceUrl, 'Source'));
      if (c.uncertainty) right.appendChild(el('div', 'small', `Uncertainty: ${c.uncertainty}`));
      kv.appendChild(right);
      box.appendChild(kv);
    }
    if (Array.isArray(b.designChangesSummary) && b.designChangesSummary.length) {
      const call = el('div', 'callout');
      call.appendChild(el('strong', '', 'Changed in proposed design because of benchmark'));
      for (const ch of b.designChangesSummary) call.appendChild(el('div', 'small', `• ${ch}`));
      box.appendChild(call);
    }
    parent.appendChild(box);
  }

  function openEditor(r, ed, pkg) {
    selectedRec = { r, ed, pkg };
    document.getElementById('detailEmpty').classList.add('hidden');
    document.getElementById('editCard').classList.remove('hidden');
    document.getElementById('editTitle').textContent = `${r.legalCompany || r.company || r.id} [${r.id}] · rev ${ed.revision || 0}`;
    setSelectSafe('eOutcome', ed.outcome, 'Research');
    setSelectSafe('eDemand', ed.demand, 'hypothesis');
    setSelectSafe('eBuyer', ed.buyer, r.buyerCandidate ? 'candidate' : 'unresolved');
    setSelectSafe('eAccess', ed.access, 'none');
    setSelectSafe('eDelivery', ed.delivery, pkg ? 'proved' : 'fit');
    setSelectSafe('eCompetition', ed.competition, 'Not assessed');
    document.getElementById('eCommitment').value = ed.commitment || '';
    document.getElementById('eDeadline').value = ed.deadline || '';
    document.getElementById('eMetric').value = ed.metric || '';
    document.getElementById('eIncumbent').value = ed.incumbent || '';
    document.getElementById('eOutcomeDate').value = ed.outcomeDate || '';
    document.getElementById('eContactRouteNew').value = ed.contactRouteNew || '';
    document.getElementById('eEvidence').value = ed.evidence || '';
    document.getElementById('eAuthorityEvidence').value = ed.authorityEvidence || '';
    document.getElementById('eAccessEvidence').value = ed.accessEvidence || '';
    document.getElementById('eDeliveryEvidence').value = ed.deliveryEvidence || '';
    document.getElementById('eBuyerEvidenceNew').value = ed.buyerEvidenceNew || '';
    document.getElementById('eTiming').value = ed.timing || '';
    document.getElementById('eNextAction').value = ed.nextAction || '';
    document.getElementById('eNotes').value = ed.note || '';
    setSelectSafe('eContactPermission', ed.contactPermission, String(ed.optOut || '').toLowerCase() === 'yes' ? 'no' : 'unknown');
    setSelectSafe('eOptOut', ed.optOut, 'no');
    document.getElementById('eOptOut').disabled = String(ed.optOut || '').toLowerCase() === 'yes';
    document.getElementById('eOptOutDate').value = ed.optOutDate || '';
    document.getElementById('eOptOutSource').value = ed.optOutSource || '';
    document.getElementById('eNextContactDate').value = ed.nextContactDate || '';
    setSelectSafe('eObjectionCode', ed.objectionCode, 'none');
    setSelectSafe('eOfferFit', ed.offerFit, 'unassessed');
    document.getElementById('eObjectionNote').value = ed.objectionNote || '';
    document.getElementById('eReplyLog').textContent = ed.replyHistory || '(No replies recorded yet)';
    document.getElementById('eReplyAppend').value = '';
    document.getElementById('editStatus').textContent = '';
    document.getElementById('saveEditBtn').textContent = isUrgentInbound(r, ed) ? 'Queue encrypted update & acknowledge' : 'Queue encrypted update';

    const gateBanner = document.getElementById('offerGateBanner');
    const benchmarks = getBenchmarks();
    const bench = benchmarks[ed.benchmarkId || r.mandateId || r.id] || null;
    const compGate = evalBenchmarkGate(bench, r, ed);
    const gateReady = ed.demand === 'buyerConfirmed' && ed.buyer === 'authorityConfirmed' && ed.access === 'reached' && (ed.delivery === 'proved' || ed.delivery === 'approved') && compGate.passed;
    gateBanner.className = gateReady ? 'callout' : 'callout warning';
    gateBanner.textContent = gateReady
      ? `OFFER GATE READY (4/4 + Competition ${compGate.label}): Need, buyer authority, reached route, delivery scope, and dated competitive benchmark evidenced.`
      : `OFFER GATE HELD · Competition gate: ${compGate.label}. All 4 buyer gates plus a current sourced competitive benchmark are required before buyer-ready proposal.`;

    const meta = document.getElementById('recordMeta');
    meta.replaceChildren();
    const pairs = [
      ['Record ID', r.id],
      ['Company No.', r.companyNumber || '-'],
      ['Signal', r.signal || r.need || '-'],
      ['Deadline', ed.deadline || r.deadline || '-'],
      ['Buyer / Route', `${r.buyerCandidate || r.buyer || '-'} · ${r.businessRoute || r.contactRoute || '-'}`]
    ];
    if (r.mandateId) {
      pairs.push(['Parent Rule', `${r.mandateId}${r.impactKind ? ' (' + r.impactKind + ')' : ''}`]);
    }
    if (Array.isArray(r.productIds) && r.productIds.length) {
      pairs.push(['Linked Products', r.productIds.join(', ')]);
    }
    pairs.push(['Competition Gate', compGate.label]);
    if (bench && Array.isArray(bench.designChangesSummary) && bench.designChangesSummary.length) {
      pairs.push(['Design Changed (Benchmark)', bench.designChangesSummary.join(' | ')]);
    }
    for (const [k, v] of pairs) {
      const kv = el('div', 'kv');
      kv.appendChild(el('span', '', k));
      kv.appendChild(el('span', '', v));
      meta.appendChild(kv);
    }
    const safeUrl = safeHttpUrl(r.sourceUrl);
    if (safeUrl) {
      const kv = el('div', 'kv');
      kv.appendChild(el('span', '', 'Source'));
      const a = document.createElement('a');
      a.href = safeUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = safeUrl;
      kv.appendChild(a);
      meta.appendChild(kv);
    }

    const pkgArea = document.getElementById('pkgArea');
    const previewWrap = document.getElementById('assetPreviewWrap');
    previewWrap.classList.add('hidden');
    pkgArea.replaceChildren();
    if (pkg && Array.isArray(pkg.assets) && pkg.assets.length) {
      pkgArea.appendChild(el('h3', '', `EP056 Outcome Package (${pkg.ep056.deliverables || 0} deliverables · ${pkg.ep056.plannedNodes || 0} planned nodes)`));
      pkgArea.appendChild(el('div', 'small', `Gate: ${pkg.gate} · Authority: ${pkg.buyerAuthority} · Intent: ${pkg.buyerIntent}`));
      const row = el('div', 'pkg-row');
      for (const a of pkg.assets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = (a.kind === 'operational-application' || a.kind === 'outcome') ? 'primary' : '';
        btn.textContent = `${a.kind} (${a.status || a.filename})`;
        btn.disabled = !a.available;
        btn.addEventListener('click', () => openAssetInPreview(pkg, a));
        row.appendChild(btn);
      }
      pkgArea.appendChild(row);
    } else {
      pkgArea.appendChild(el('div', 'small', 'No EP056 outcome package attached to this record yet.'));
    }

    renderQueueSelection();
  }

  function renderQueueSelection() {
    document.querySelectorAll('#recList .row').forEach(elRow => {
      elRow.classList.toggle('selected', Boolean(selectedRec && elRow.dataset.id === selectedRec.r.id));
    });
  }

  function render() {
    const b = client.bundle;
    if (!b) return;
    const recs = (b.state && b.state.records) || [];
    const edits = (b.state && b.state.edits) || {};
    const mandates = (b.state && b.state.mandates) || [];
    const pkgs = b.outcome_packages || {};
    const receipts = b.receipts || [];

    // Urgent inbound amber banner + nav badge (exact local :8176 parity)
    const urgentList = recs.filter(r => isUrgentInbound(r, edits[r.id] || {}));
    const urgBar = document.getElementById('inboundUrgent');
    if (urgBar) {
      urgBar.replaceChildren();
      urgBar.classList.toggle('hidden', !urgentList.length);
      if (urgentList.length) {
        urgBar.appendChild(el('strong', '', `IMMEDIATE RESPONSE | ${urgentList.length} new inbound ${urgentList.length === 1 ? 'request' : 'requests'} — `));
        urgBar.appendChild(el('span', '', 'Buyer requested help. Review and queue qualification to acknowledge. '));
        for (const ur of urgentList) {
          const ub = el('button', '', `${ur.legalCompany || ur.id} | Review now`);
          ub.type = 'button';
          ub.addEventListener('click', () => {
            setTab('queue');
            openEditor(ur, edits[ur.id] || {}, pkgs[ur.id] || (ur.mandateId ? pkgs[ur.mandateId] : null));
          });
          urgBar.appendChild(ub);
        }
      }
    }
    const inbNav = document.querySelector('#nav button[data-tab="inbound"]');
    if (inbNav) inbNav.textContent = urgentList.length ? `Inbound & delivery (${urgentList.length} urgent)` : 'Inbound & delivery';

    // Exact local 5 KPIs
    const qualCount = recs.filter(r => (edits[r.id] || {}).outcome === 'Advance to qualification').length;
    const confirmedCount = recs.filter(r => { const e = edits[r.id] || {}; return e.demand === 'buyerConfirmed' && e.buyer === 'authorityConfirmed'; }).length;
    const paidCount = recs.filter(r => (edits[r.id] || {}).outcome === 'Signed / paid').length;
    document.getElementById('mTotal').textContent = String(recs.length);
    document.getElementById('mQual').textContent = String(qualCount);
    document.getElementById('mMandates').textContent = String(mandates.length);
    document.getElementById('mConfirmed').textContent = String(confirmedCount);
    document.getElementById('mPaid').textContent = String(paidCount);

    // Populate family filter dynamically
    const famSel = document.getElementById('qFamily');
    if (famSel) {
      const prevFam = famSel.value || 'all';
      const fams = Array.from(new Set(recs.map(r => r.type || 'Other'))).sort();
      famSel.replaceChildren();
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'All signals';
      famSel.appendChild(allOpt);
      for (const f of fams) {
        const o = document.createElement('option');
        o.value = f;
        o.textContent = f;
        famSel.appendChild(o);
      }
      famSel.value = fams.includes(prevFam) ? prevFam : 'all';
    }

    const q = document.getElementById('searchBox').value.trim().toLowerCase();
    const famVal = famSel ? famSel.value : 'all';
    const filtVal = document.getElementById('qFilter') ? document.getElementById('qFilter').value : 'all';
    const sortVal = document.getElementById('qSort') ? document.getElementById('qSort').value : 'priority';
    const filtered = recs.filter(r => {
      const e = edits[r.id] || {};
      const out = e.outcome || 'Research';
      if (famVal !== 'all' && (r.type || 'Other') !== famVal) return false;
      if (filtVal === 'active' && ['Hold', 'Reject', 'Lost'].includes(out)) return false;
      if (filtVal === 'qualify' && out !== 'Advance to qualification') return false;
      if (filtVal === 'hold' && out !== 'Hold') return false;
      if (filtVal === 'reject' && !['Reject', 'Lost'].includes(out)) return false;
      if (filtVal === 'confirmed' && !(e.demand === 'buyerConfirmed' && e.buyer === 'authorityConfirmed')) return false;
      return !q || JSON.stringify(r).toLowerCase().includes(q) || JSON.stringify(e).toLowerCase().includes(q);
    }).sort((a, c) => {
      if (sortVal === 'nextContact') {
        const da = (edits[a.id] || {}).nextContactDate || '9999-12-31';
        const dc = (edits[c.id] || {}).nextContactDate || '9999-12-31';
        return String(da).localeCompare(String(dc));
      }
      if (sortVal === 'name') return String(a.legalCompany || a.id).localeCompare(String(c.legalCompany || c.id));
      if (sortVal === 'date') return String(c.signalDate || c.observedAt || '').localeCompare(String(a.signalDate || a.observedAt || ''));
      return rankRecord(a, edits[a.id] || {}) - rankRecord(c, edits[c.id] || {});
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    document.getElementById('metaSummary').textContent = `${filtered.length} of ${recs.length} records · seq ${b.seq || 0} · Page ${currentPage}/${totalPages} · exported ${b.exported_at}`;
    document.getElementById('prevPageBtn').disabled = currentPage <= 1;
    document.getElementById('nextPageBtn').disabled = currentPage >= totalPages;

    const list = document.getElementById('recList');
    list.replaceChildren();
    const slice = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    for (const r of slice) {
      const ed = edits[r.id] || {};
      const pkg = pkgs[r.id] || (r.mandateId ? pkgs[r.mandateId] : null) || null;
      const row = el('div', 'row');
      row.dataset.id = r.id;
      if (selectedRec && selectedRec.r.id === r.id) row.classList.add('selected');

      const left = el('div');
      left.appendChild(el('strong', '', r.legalCompany || r.company || r.title || r.id));
      left.appendChild(el('div', 'tiny', `${r.id}${r.companyNumber ? ' · Co. ' + r.companyNumber : ''} · rev ${ed.revision || 0}`));
      if (r.signal || r.need) left.appendChild(el('div', 'reason', r.signal || r.need));

      const right = el('div', 'right');
      if (String(ed.optOut || '').toLowerCase() === 'yes') {
        right.appendChild(el('span', 'pill bad', 'OPTED OUT'));
      }
      const pill = el('span', 'pill ' + (ed.outcome === 'Advance to qualification' || ed.outcome === 'Signed / paid' ? 'good' : ed.outcome === 'Hold' ? 'hold' : ''), ed.outcome || 'Research');
      right.appendChild(pill);
      if (pkg) {
        const hasApp = (pkg.assets || []).some(a => a.kind === 'operational-application' && a.available);
        right.appendChild(el('span', 'pill good', hasApp ? 'EP056 App' : 'EP056 Plan'));
      }

      row.appendChild(left);
      row.appendChild(right);
      row.addEventListener('click', () => openEditor(r, ed, pkg));
      list.appendChild(row);
    }

    // Outcome packages & Rule-linked products tab
    const cat = document.getElementById('outcomesCatalog');
    cat.replaceChildren();
    const oq = (document.getElementById('outcomeSearch') ? document.getElementById('outcomeSearch').value : '').trim().toLowerCase();
    const mandateProducts = (b.state && b.state.mandateProducts) || {};
    const ruleEntries = Object.values(mandateProducts).filter(rule => !oq || JSON.stringify(rule).toLowerCase().includes(oq));
    if (ruleEntries.length) {
      for (const rule of ruleEntries) {
        const linkedCount = recs.filter(r => r.mandateId === rule.ruleId).length;
        const sec = el('div', 'section');
        sec.appendChild(el('h3', '', `Rule Parent: ${rule.name || rule.ruleId} [${rule.ruleId}] · ${(rule.products || []).length} products · ${linkedCount} linked records`));
        if (rule.summary) sec.appendChild(el('p', 'small', rule.summary));
        for (const p of rule.products || []) {
          const kv = el('div', 'kv');
          kv.appendChild(el('span', '', `${p.title || p.id} [${p.id}]`));
          kv.appendChild(el('span', '', `${p.buyer || '-'} — ${p.outcome || '-'}`));
          sec.appendChild(kv);
        }
        cat.appendChild(sec);
      }
    }
    const pkgList = Object.values(pkgs).filter(pkg => !oq || JSON.stringify({ id: pkg.recordId, gate: pkg.gate, products: pkg.products }).toLowerCase().includes(oq));
    if (!pkgList.length) {
      cat.appendChild(el('p', 'small', 'No EP056 outcome packages present in this snapshot.'));
    } else {
      for (const pkg of pkgList) {
        const sec = el('div', 'section');
        sec.appendChild(el('h3', '', `${pkg.recordId} (${pkg.ep056.deliverables || 0} deliverables · ${pkg.ep056.plannedNodes || 0} planned nodes)`));
        const bObj = getBenchmarks()[pkg.ruleId || pkg.recordId] || null;
        const bGate = evalBenchmarkGate(bObj);
        sec.appendChild(el('span', 'pill ' + bGate.cls, bGate.label));
        sec.appendChild(el('p', 'small', `Gate: ${pkg.gate} · Authority: ${pkg.buyerAuthority} · ${pkg.acceptance || ''}`));
        if (bObj && Array.isArray(bObj.designChangesSummary) && bObj.designChangesSummary.length) {
          sec.appendChild(el('p', 'small', `Design changed from benchmark: ${bObj.designChangesSummary.join(' | ')}`));
        }
        const btnRow = el('div', 'pkg-row');
        for (const a of pkg.assets || []) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = (a.kind === 'operational-application' || a.kind === 'outcome') ? 'primary' : '';
          btn.textContent = `${a.kind} (${a.status || a.filename})`;
          btn.disabled = !a.available;
          btn.addEventListener('click', () => {
            const matchRec = recs.find(x => x.id === pkg.recordId) || { id: pkg.recordId, legalCompany: pkg.recordId };
            setTab('queue');
            openEditor(matchRec, edits[pkg.recordId] || {}, pkg);
            openAssetInPreview(pkg, a);
          });
          btnRow.appendChild(btn);
        }
        sec.appendChild(btnRow);
        cat.appendChild(sec);
      }
    }

    // Receipts tab
    const tbody = document.getElementById('receiptRows');
    tbody.replaceChildren();
    const recent = receipts.slice().reverse().slice(0, 50);
    if (!recent.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'small', 'No sync receipts yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      for (const x of recent) {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', '', x.action_id || '-'));
        tr.appendChild(el('td', '', x.actor || '-'));
        tr.appendChild(el('td', '', x.type || '-'));
        tr.appendChild(el('td', '', x.record_id || x.receipt_id || '-'));
        tr.appendChild(el('td', '', x.error ? `${x.status} (${x.error})` : (x.status || '-')));
        tr.appendChild(el('td', '', x.at || '-'));
        tbody.appendChild(tr);
      }
    }

    // Mandate radar tab
    renderMandatesTab(recs, edits, pkgs, (b.state && b.state.mandates) || [], (b.state && b.state.mandateProducts) || {});
    // Source explorer tab
    renderSourcesTab((b.state && b.state.inbox) || [], (b.state && b.state.scans) || []);
    // Inbound & delivery tab
    renderInboundTab(recs, edits, pkgs);
    // Learning & board tab
    renderLearningTab(recs, edits, (b.state && b.state.board) || []);
  }

  function renderMandatesTab(recs, edits, pkgs, mandates, mandateProducts) {
    const root = document.getElementById('mandatesView');
    if (!root) return;
    root.replaceChildren();
    const headPane = el('div', 'pane pane-head');
    headPane.appendChild(el('h2', '', `Mandate radar (${mandates.length})`));
    headPane.appendChild(el('p', 'small', 'Legal deadlines create cohorts; company-specific workload and buyer access determine whether there is a sale.'));
    root.appendChild(headPane);

    const wrap = el('div', 'tablewrap');
    const tbl = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Deadline / confidence', 'Who has the work?', 'Commercial opportunity', 'Decision', 'Actions'].forEach(h => hr.appendChild(el('th', '', h)));
    thead.appendChild(hr);
    tbl.appendChild(thead);
    const tb = document.createElement('tbody');
    const sorted = mandates.slice().sort((a, b) => String(a.d || '').localeCompare(String(b.d || '')));
    for (const m of sorted) {
      const rid = ruleIdOf(m);
      const linked = recs.filter(r => r.mandateId === rid);
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.appendChild(el('strong', '', m.n || '-'));
      td1.appendChild(el('div', 'small', `${m.dl || '-'} · ${m.c || '-'}`));
      tr.appendChild(td1);
      const td2 = document.createElement('td');
      td2.appendChild(el('strong', '', m.buyer || '-'));
      td2.appendChild(el('div', 'small', `Obliged: ${m.law || '-'}`));
      tr.appendChild(td2);
      const td3 = document.createElement('td');
      td3.appendChild(el('div', '', m.why || '-'));
      if (Array.isArray(m.src) && m.src.length) {
        const srcRow = el('div', 'pkg-row');
        for (const s of m.src.slice(0, 3)) {
          if (Array.isArray(s) && s[1]) srcRow.appendChild(makeLink(s[1], s[0] || 'Official source'));
        }
        td3.appendChild(srcRow);
      }
      tr.appendChild(td3);
      const td4 = document.createElement('td');
      td4.appendChild(el('span', 'pill', m.v || '-'));
      const mBench = getBenchmarks()[rid] || null;
      const mGate = evalBenchmarkGate(mBench);
      td4.appendChild(el('span', 'pill ' + mGate.cls, mGate.label));
      td4.appendChild(el('div', 'small', m.risk || ''));
      tr.appendChild(td4);
      const td5 = document.createElement('td');
      td5.appendChild(makeLink(`https://www.google.com/search?q=${encodeURIComponent('UK ' + (m.buyer || '') + ' ' + (m.n || ''))}`, 'Search affected firms'));
      const capBtn = el('button', '', 'Capture candidate');
      capBtn.type = 'button';
      capBtn.addEventListener('click', () => openIntakeModal({
        type: 'legal-mandate',
        mandateId: rid,
        signal: m.n || '',
        need: m.why || '',
        sourceUrl: (Array.isArray(m.src) && m.src[0] && m.src[0][1]) ? m.src[0][1] : ''
      }));
      td5.appendChild(capBtn);
      const ruleBtn = el('button', '', `Products & businesses (${linked.length})`);
      ruleBtn.type = 'button';
      ruleBtn.addEventListener('click', () => {
        const rule = mandateProducts[rid];
        root.replaceChildren();
        const top = el('div', 'pane pane-head');
        const backBtn = el('button', '', 'Back to mandate radar');
        backBtn.type = 'button';
        backBtn.addEventListener('click', () => renderMandatesTab(recs, edits, pkgs, mandates, mandateProducts));
        top.appendChild(backBtn);
        top.appendChild(el('h2', '', m.n || rid));
        top.appendChild(el('p', '', (rule && rule.summary) || m.why || ''));
        if (pkgs[rid]) {
          const openPkgBtn = el('button', 'primary', 'Open encrypted outcome package');
          openPkgBtn.type = 'button';
          openPkgBtn.addEventListener('click', () => setTab('outcomes'));
          top.appendChild(openPkgBtn);
        }
        root.appendChild(top);
        renderBenchmarkPanel(root, getBenchmarks()[rid] || null);
        const prodPane = el('div', 'pane pane-body');
        prodPane.appendChild(el('h3', '', `Products attached (${((rule && rule.products) || []).length})`));
        for (const p of (rule && rule.products) || []) {
          const kv = el('div', 'kv');
          kv.appendChild(el('span', '', `${p.title || p.id} [${p.id}]`));
          kv.appendChild(el('span', '', `${p.buyer || '-'} — ${p.outcome || '-'}`));
          prodPane.appendChild(kv);
        }
        prodPane.appendChild(el('h3', '', `Linked businesses (${linked.length})`));
        for (const r of linked) {
          const row = el('div', 'kv');
          row.appendChild(el('span', '', `${r.legalCompany || r.company || r.id} (${r.companyNumber || '-'}) · ${r.impactKind || 'candidate'}`));
          const openBtn = el('button', '', 'Open qualification');
          openBtn.type = 'button';
          openBtn.addEventListener('click', () => {
            setTab('queue');
            openEditor(r, edits[r.id] || {}, pkgs[r.id] || pkgs[rid] || null);
          });
          row.appendChild(openBtn);
          prodPane.appendChild(row);
        }
        root.appendChild(prodPane);
      });
      td5.appendChild(ruleBtn);
      tr.appendChild(td5);
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    wrap.appendChild(tbl);
    root.appendChild(wrap);
  }

  function renderSourcesTab(inbox, scans) {
    const root = document.getElementById('sourcesView');
    if (!root) return;
    root.replaceChildren();
    const head = el('div', 'pane pane-head');
    head.appendChild(el('h2', '', `Source explorer & Evidence inbox (${inbox.length})`));
    head.appendChild(el('p', 'small', 'Snapshot of public source notices captured locally. Use Review to queue an encrypted research signal.'));
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Filter notices by title, company, or family...';
    head.appendChild(search);
    root.appendChild(head);

    const tblWrap = el('div', 'tablewrap');
    root.appendChild(tblWrap);
    let inboxPage = 1;
    const INBOX_PAGE_SIZE = 25;
    function drawInbox(q) {
      tblWrap.replaceChildren();
      const lq = String(q || '').toLowerCase();
      const allRows = inbox.filter(x => !lq || JSON.stringify(x).toLowerCase().includes(lq));
      const totalInboxPages = Math.max(1, Math.ceil(allRows.length / INBOX_PAGE_SIZE));
      if (inboxPage > totalInboxPages) inboxPage = totalInboxPages;
      const rows = allRows.slice((inboxPage - 1) * INBOX_PAGE_SIZE, inboxPage * INBOX_PAGE_SIZE);
      const pager = el('div', 'actions');
      pager.appendChild(el('span', 'small', `${allRows.length} notices · Page ${inboxPage}/${totalInboxPages}`));
      const pPrev = el('button', '', 'Prev');
      pPrev.type = 'button';
      pPrev.disabled = inboxPage <= 1;
      pPrev.addEventListener('click', () => { inboxPage--; drawInbox(search.value); });
      const pNext = el('button', '', 'Next');
      pNext.type = 'button';
      pNext.disabled = inboxPage >= totalInboxPages;
      pNext.addEventListener('click', () => { inboxPage++; drawInbox(search.value); });
      pager.appendChild(pPrev);
      pager.appendChild(pNext);
      tblWrap.appendChild(pager);
      const tbl = document.createElement('table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Signal', 'Company', 'Status', 'Action'].forEach(h => hr.appendChild(el('th', '', h)));
      thead.appendChild(hr);
      tbl.appendChild(thead);
      const tb = document.createElement('tbody');
      if (!rows.length) {
        const tr = document.createElement('tr');
        const td = el('td', 'small', 'No matching inbox notices.');
        td.colSpan = 4;
        tr.appendChild(td);
        tb.appendChild(tr);
      } else {
        for (const x of rows) {
          const tr = document.createElement('tr');
          const td1 = document.createElement('td');
          td1.appendChild(el('strong', '', x.title || '-'));
          td1.appendChild(el('div', 'small', `${x.family || '-'} · ${String(x.date || '').slice(0, 10)}`));
          if (x.source) td1.appendChild(makeLink(x.source, 'Primary source'));
          tr.appendChild(td1);
          tr.appendChild(el('td', '', `${x.company || 'Cohort to identify'} (${x.companyNumber || '-'})`));
          tr.appendChild(el('td', 'small', x.status || x.stage || '-'));
          const td4 = document.createElement('td');
          const revBtn = el('button', '', 'Review');
          revBtn.type = 'button';
          revBtn.addEventListener('click', () => openIntakeModal({
            type: x.family === 'Legislation' ? 'legal-mandate' : x.family === 'Payment performance' ? 'payment-performance' : 'contract-mobilisation',
            legalCompany: x.company || '',
            companyNumber: x.companyNumber || '',
            signal: x.title || '',
            sourceUrl: x.source || '',
            signalDate: String(x.date || '').slice(0, 10),
            need: x.description || x.status || ''
          }));
          td4.appendChild(revBtn);
          tr.appendChild(td4);
          tb.appendChild(tr);
        }
      }
      tbl.appendChild(tb);
      tblWrap.appendChild(tbl);
    }
    search.addEventListener('input', () => drawInbox(search.value));
    drawInbox('');

    const scanPane = el('div', 'pane pane-body');
    scanPane.appendChild(el('h3', '', `Recent local scan history (${scans.length})`));
    for (const sc of scans.slice(-10).reverse()) {
      scanPane.appendChild(el('div', 'small', `${sc.checked || '-'} · ${sc.query || sc.source || '-'} · ${sc.count ?? sc.total ?? 0} results`));
    }
    root.appendChild(scanPane);
  }

  function renderInboundTab(recs, edits, pkgs) {
    const root = document.getElementById('inboundView');
    if (!root) return;
    root.replaceChildren();
    const inb = recs.filter(r => r.type === 'inbound-request');
    const qPane = el('div', 'pane pane-body');
    qPane.appendChild(el('h2', '', `Inbound response queue (${inb.length})`));
    if (!inb.length) {
      qPane.appendChild(el('p', 'small', 'No genuine inbound requests recorded.'));
    } else {
      for (const r of inb) {
        const kv = el('div', 'kv');
        kv.appendChild(el('span', '', `${r.legalCompany || r.id} — ${r.signal || ''}`));
        const btn = el('button', '', 'Review request');
        btn.type = 'button';
        btn.addEventListener('click', () => {
          setTab('queue');
          openEditor(r, edits[r.id] || {}, pkgs[r.id] || (r.mandateId ? pkgs[r.mandateId] : null));
        });
        kv.appendChild(btn);
        qPane.appendChild(kv);
      }
    }
    const addBtn = el('button', 'primary', 'Record a genuine inbound request');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => openIntakeModal({
      type: 'inbound-request',
      need: 'Record only an actual buyer request, what work they asked us to handle, and consent/route.'
    }));
    qPane.appendChild(addBtn);
    root.appendChild(qPane);

    const chPane = el('div', 'pane pane-body');
    chPane.appendChild(el('h3', '', 'Live inbound channels & EP064 outcome-not-tool matrix'));
    const links = el('div', 'pkg-row');
    links.appendChild(makeLink('https://thetechprinciple.com/roofing-2027/', 'Roofing 2027 checker'));
    links.appendChild(makeLink('https://thetechprinciple.com/trades-2027/', 'Trades 2027 checker'));
    links.appendChild(makeLink('https://thetechprinciple.com/ep_064_business_solutions/agents.html', 'EP064 agent demos'));
    chPane.appendChild(links);
    const matrix = [
      ['Missed calls / job coordination · Frontdesk', 'Qualified enquiry and a known next action'],
      ['Quotes and follow-up · Closer', 'Site visit -> structured quote -> follow-up; owner approves'],
      ['Unpaid invoices · Collector', 'Payment reminders, exceptions and receipts'],
      ['Paperwork / records · Bookkeeper', 'Validated inputs, transaction records and exception routing'],
      ['Prospect discovery · Scout', 'Actual signal and identified buyer; no message without authority'],
      ['Retention / repeat work · Keeper', 'Customer follow-up where legitimate and opted in']
    ];
    for (const [k, v] of matrix) {
      const kv = el('div', 'kv');
      kv.appendChild(el('span', '', k));
      kv.appendChild(el('span', '', v));
      chPane.appendChild(kv);
    }
    root.appendChild(chPane);
  }

  function renderLearningTab(recs, edits, board) {
    const root = document.getElementById('learningView');
    if (!root) return;
    root.replaceChildren();
    const groups = {};
    for (const r of recs) {
      const fam = r.type || 'Other';
      const g = groups[fam] || (groups[fam] = { n: 0, qual: 0, hold: 0, rej: 0, confirmed: 0, paid: 0 });
      g.n++;
      const e = edits[r.id] || {};
      if (e.outcome === 'Advance to qualification' || e.outcome === 'In qualification') g.qual++;
      if (e.outcome === 'Hold') g.hold++;
      if (e.outcome === 'Reject' || e.outcome === 'Lost') g.rej++;
      if (e.demand === 'buyerConfirmed' && e.buyer === 'authorityConfirmed') g.confirmed++;
      if (e.outcome === 'Signed / paid') g.paid++;
    }
    const pane = el('div', 'pane pane-head');
    pane.appendChild(el('h2', '', 'Demand engine learning'));
    pane.appendChild(el('p', 'small', 'Measure outcome quality, not record count.'));
    root.appendChild(pane);

    const wrap = el('div', 'tablewrap');
    const tbl = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Source family', 'Records', 'Qualify', 'Hold / Reject', 'Confirmed buyer', 'Signed / paid', 'Triage %'].forEach(h => hr.appendChild(el('th', '', h)));
    thead.appendChild(hr);
    tbl.appendChild(thead);
    const tb = document.createElement('tbody');
    for (const [k, g] of Object.entries(groups)) {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', '', k));
      tr.appendChild(el('td', '', String(g.n)));
      tr.appendChild(el('td', '', String(g.qual)));
      tr.appendChild(el('td', '', `${g.hold} / ${g.rej}`));
      tr.appendChild(el('td', '', String(g.confirmed)));
      tr.appendChild(el('td', '', String(g.paid)));
      tr.appendChild(el('td', '', `${Math.round(100 * g.qual / Math.max(1, g.n))}%`));
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    wrap.appendChild(tbl);
    root.appendChild(wrap);

    const bPane = el('div', 'pane pane-body');
    bPane.appendChild(el('h3', '', `Shared EP075 board findings (${board.length})`));
    for (const x of board.slice().reverse()) {
      const sec = el('div', 'section');
      sec.appendChild(el('div', 'small', `${x.timestamp || '-'} · ${x.agent || '-'}`));
      sec.appendChild(el('strong', '', x.summary || '-'));
      if (x.details) sec.appendChild(el('p', 'small', x.details));
      bPane.appendChild(sec);
    }
    root.appendChild(bPane);
  }

  document.getElementById('captureBtn').addEventListener('click', () => openIntakeModal({}));
  document.getElementById('closeIntakeBtn').addEventListener('click', () => {
    const dlg = document.getElementById('intakeDialog');
    if (dlg && typeof dlg.close === 'function') dlg.close();
  });
  document.getElementById('intakeForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const st = document.getElementById('intakeStatus');
    try {
      const fd = new FormData(ev.target);
      const payload = {};
      for (const [k, v] of fd.entries()) {
        if (String(v).trim() !== '') payload[k] = String(v).trim();
      }
      const res = await client.submitAction('intake', payload);
      st.textContent = `Queued encrypted intake action ${res.action_id}`;
    } catch (e) {
      st.textContent = 'Error: ' + (e && e.message ? e.message : String(e));
    }
  });

  document.getElementById('exportBtn').addEventListener('click', () => {
    if (!client.unlocked || !client.bundle) return;
    const blob = new Blob([JSON.stringify(client.bundle.state || {}, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ep075-minimized-register-seq${client.bundle.seq || 0}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById('unlockBtn').addEventListener('click', doSync);
  document.getElementById('refreshBtn').addEventListener('click', doSync);
  document.getElementById('lockBtn').addEventListener('click', lockSession);
  document.getElementById('searchBox').addEventListener('input', () => { currentPage = 1; render(); });
  document.getElementById('qFamily').addEventListener('change', () => { currentPage = 1; render(); });
  document.getElementById('qFilter').addEventListener('change', () => { currentPage = 1; render(); });
  document.getElementById('qSort').addEventListener('change', () => { currentPage = 1; render(); });
  document.getElementById('outcomeSearch').addEventListener('input', () => render());
  document.getElementById('prevPageBtn').addEventListener('click', () => { if (currentPage > 1) { currentPage--; render(); } });
  document.getElementById('nextPageBtn').addEventListener('click', () => { currentPage++; render(); });
  document.getElementById('cancelEditBtn').addEventListener('click', () => {
    clearPreviewFrame();
    selectedRec = null;
    document.getElementById('editCard').classList.add('hidden');
    document.getElementById('detailEmpty').classList.remove('hidden');
    renderQueueSelection();
  });
  document.getElementById('saveEditBtn').addEventListener('click', async () => {
    if (!selectedRec) return;
    const st = document.getElementById('editStatus');
    try {
      const nextOutcome = document.getElementById('eOutcome').value;
      if (['Proposal prepared', 'Proposal accepted', 'Signed / paid'].includes(nextOutcome)) {
        const bObj = getBenchmarks()[(selectedRec.ed && selectedRec.ed.benchmarkId) || (selectedRec.r && selectedRec.r.mandateId) || (selectedRec.r && selectedRec.r.id)] || null;
        const cg = evalBenchmarkGate(bObj, selectedRec.r, selectedRec.ed);
        if (!cg.passed) {
          st.textContent = `Blocked by Competition Pre-Proposal Gate (${cg.label}). Record dated competitor evidence & outcome matrix first.`;
          return;
        }
      }
      const editPatch = {
        outcome: nextOutcome,
        demand: document.getElementById('eDemand').value,
        buyer: document.getElementById('eBuyer').value,
        access: document.getElementById('eAccess').value,
        delivery: document.getElementById('eDelivery').value,
        competition: document.getElementById('eCompetition').value,
        commitment: document.getElementById('eCommitment').value.trim(),
        deadline: document.getElementById('eDeadline').value,
        metric: document.getElementById('eMetric').value.trim(),
        incumbent: document.getElementById('eIncumbent').value.trim(),
        outcomeDate: document.getElementById('eOutcomeDate').value,
        contactRouteNew: document.getElementById('eContactRouteNew').value.trim(),
        evidence: document.getElementById('eEvidence').value.trim(),
        authorityEvidence: document.getElementById('eAuthorityEvidence').value.trim(),
        accessEvidence: document.getElementById('eAccessEvidence').value.trim(),
        deliveryEvidence: document.getElementById('eDeliveryEvidence').value.trim(),
        buyerEvidenceNew: document.getElementById('eBuyerEvidenceNew').value.trim(),
        timing: document.getElementById('eTiming').value.trim(),
        nextAction: document.getElementById('eNextAction').value.trim(),
        note: document.getElementById('eNotes').value.trim(),
        optOut: document.getElementById('eOptOut').value,
        optOutDate: document.getElementById('eOptOutDate').value,
        optOutSource: document.getElementById('eOptOutSource').value.trim(),
        contactPermission: document.getElementById('eContactPermission').value,
        nextContactDate: document.getElementById('eNextContactDate').value,
        objectionCode: document.getElementById('eObjectionCode').value,
        objectionNote: document.getElementById('eObjectionNote').value.trim(),
        offerFit: document.getElementById('eOfferFit').value,
        replyHistory: (() => {
          const prev = String((selectedRec.ed && selectedRec.ed.replyHistory) || '').trim();
          const add = document.getElementById('eReplyAppend').value.trim();
          if (!add) return prev;
          return prev ? `${prev}\n${add}` : add;
        })()
      };
      if (selectedRec.r && selectedRec.r.type === 'inbound-request') {
        editPatch.channel = `inbound-ack:${new Date().toISOString()}`;
      }
      const res = await client.submitAction('save_edit', {
        id: selectedRec.r.id,
        revision: Number(selectedRec.ed.revision || 0),
        edit: editPatch
      });
      st.textContent = `Queued encrypted action ${res.action_id}`;
    } catch (e) {
      st.textContent = 'Error: ' + (e && e.message ? e.message : String(e));
    }
  });
})();
