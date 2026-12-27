/*
 * epics/ep_075_eds_biz/2026-12-25_demand_buyer_intelligence/distributed_workbench/app/app.js — Safe DOM-only UI controller matching local Tech Principle EP075 Demand Intelligence workbench 1-to-1.
 *
 * VERSION HISTORY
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
  let activeBlobUrl = null;

  function revokeActiveBlob() {
    if (activeBlobUrl) {
      try { URL.revokeObjectURL(activeBlobUrl); } catch {}
      activeBlobUrl = null;
    }
  }

  function buildIsolatedChildHtml(rawHtml) {
    const s = String(rawHtml || '');
    if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, m => m + CHILD_SANDBOX_CSP);
    return `<!doctype html><html><head>${CHILD_SANDBOX_CSP}</head><body>${s}</body></html>`;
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
    document.getElementById('tabQueue').classList.toggle('hidden', tab !== 'queue');
    document.getElementById('tabOutcomes').classList.toggle('hidden', tab !== 'outcomes');
    document.getElementById('tabReceipts').classList.toggle('hidden', tab !== 'receipts');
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
    titleEl.textContent = `${pkg.recordId} — ${a.kind} [${a.status || a.filename}] (decrypted in RAM; opaque-origin isolated)`;
    if (a.contentType === 'text/markdown') {
      revokeActiveBlob();
      frame.classList.add('hidden');
      pre.classList.remove('hidden');
      pre.textContent = a.content || '';
    } else {
      pre.classList.add('hidden');
      frame.classList.remove('hidden');
      revokeActiveBlob();
      frame.setAttribute('sandbox', 'allow-scripts allow-downloads');
      const blob = new Blob([buildIsolatedChildHtml(a.content || '')], { type: 'text/html;charset=utf-8' });
      activeBlobUrl = URL.createObjectURL(blob);
      frame.removeAttribute('srcdoc');
      frame.src = activeBlobUrl;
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
    revokeActiveBlob();
    client.unlocked = false;
    client.bundle = null;
    client.configure({ passphrase: '', gistToken: '', ghPat: '', actorToken: '' });
    document.getElementById('passphrase').value = '';
    document.getElementById('gistToken').value = '';
    document.getElementById('ghPat').value = '';
    document.getElementById('actorToken').value = '';
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('refreshBtn').classList.add('hidden');
    document.getElementById('lockBtn').classList.add('hidden');
    document.getElementById('unlockCard').classList.remove('hidden');
    const b = document.getElementById('modeBadge');
    b.textContent = 'LOCKED';
    b.classList.remove('live');
  }

  function openEditor(r, ed, pkg) {
    selectedRec = { r, ed, pkg };
    document.getElementById('detailEmpty').classList.add('hidden');
    document.getElementById('editCard').classList.remove('hidden');
    document.getElementById('editTitle').textContent = `${r.legalCompany || r.company || r.id} [${r.id}] · rev ${ed.revision || 0}`;
    document.getElementById('eOutcome').value = ed.outcome || 'Not started';
    document.getElementById('eDemand').value = ed.demand || '';
    document.getElementById('eBuyer').value = ed.buyer || '';
    document.getElementById('eAccess').value = ed.access || '';
    document.getElementById('eNextAction').value = ed.nextAction || '';
    document.getElementById('eNotes').value = ed.note || '';
    document.getElementById('editStatus').textContent = '';

    const gateBanner = document.getElementById('offerGateBanner');
    const gateReady = ed.demand === 'buyerConfirmed' && ed.buyer === 'authorityConfirmed' && ed.access === 'reached';
    gateBanner.className = gateReady ? 'callout' : 'callout warning';
    gateBanner.textContent = gateReady
      ? 'OFFER GATE READY: Need, buyer authority, and reached route evidenced — ready for outcome-first presentation (minimise user action to only necessary).'
      : 'OFFER GATE HELD: Do not present offer until need, consequence, buyer authority, and timing are evidenced.';

    const meta = document.getElementById('recordMeta');
    meta.replaceChildren();
    const pairs = [
      ['Record ID', r.id],
      ['Company No.', r.companyNumber || '-'],
      ['Signal', r.signal || r.need || '-'],
      ['Deadline', ed.deadline || r.deadline || '-'],
      ['Buyer / Route', `${r.buyerCandidate || r.buyer || '-'} · ${r.contactRoute || '-'}`]
    ];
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
    const pkgs = b.outcome_packages || {};
    const receipts = b.receipts || [];

    const activeQual = Object.values(edits).filter(e => e && e.outcome && e.outcome !== 'Not started' && e.outcome !== 'Hold').length;
    document.getElementById('mTotal').textContent = String(recs.length);
    document.getElementById('mPkgs').textContent = String(Object.keys(pkgs).length);
    document.getElementById('mQual').textContent = String(activeQual);
    document.getElementById('mSeq').textContent = String(b.seq || 0);
    document.getElementById('mReceipts').textContent = String(receipts.length);

    const q = document.getElementById('searchBox').value.trim().toLowerCase();
    const filtered = recs.filter(r => !q || JSON.stringify(r).toLowerCase().includes(q) || JSON.stringify(edits[r.id] || {}).toLowerCase().includes(q));
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    document.getElementById('metaSummary').textContent = `${filtered.length} of ${recs.length} records · Page ${currentPage}/${totalPages} · exported ${b.exported_at}`;
    document.getElementById('prevPageBtn').disabled = currentPage <= 1;
    document.getElementById('nextPageBtn').disabled = currentPage >= totalPages;

    const list = document.getElementById('recList');
    list.replaceChildren();
    const slice = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    for (const r of slice) {
      const ed = edits[r.id] || {};
      const pkg = pkgs[r.id] || null;
      const row = el('div', 'row');
      row.dataset.id = r.id;
      if (selectedRec && selectedRec.r.id === r.id) row.classList.add('selected');

      const left = el('div');
      left.appendChild(el('strong', '', r.legalCompany || r.company || r.title || r.id));
      left.appendChild(el('div', 'tiny', `${r.id}${r.companyNumber ? ' · Co. ' + r.companyNumber : ''} · rev ${ed.revision || 0}`));
      if (r.signal || r.need) left.appendChild(el('div', 'reason', r.signal || r.need));

      const right = el('div', 'right');
      const pill = el('span', 'pill ' + (ed.outcome === 'Pilot proposed' ? 'good' : ed.outcome === 'Hold' ? 'hold' : ''), ed.outcome || 'Not started');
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

    // Outcome packages tab
    const cat = document.getElementById('outcomesCatalog');
    cat.replaceChildren();
    const pkgList = Object.values(pkgs);
    if (!pkgList.length) {
      cat.appendChild(el('p', 'small', 'No EP056 outcome packages present in this snapshot.'));
    } else {
      for (const pkg of pkgList) {
        const sec = el('div', 'section');
        sec.appendChild(el('h3', '', `${pkg.recordId} (${pkg.ep056.deliverables || 0} deliverables · ${pkg.ep056.plannedNodes || 0} planned nodes)`));
        sec.appendChild(el('p', 'small', `Gate: ${pkg.gate} · Authority: ${pkg.buyerAuthority} · ${pkg.acceptance || ''}`));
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
        tr.appendChild(el('td', '', x.record_id || '-'));
        tr.appendChild(el('td', '', x.error ? `${x.status} (${x.error})` : (x.status || '-')));
        tr.appendChild(el('td', '', x.at || '-'));
        tbody.appendChild(tr);
      }
    }
  }

  document.getElementById('unlockBtn').addEventListener('click', doSync);
  document.getElementById('refreshBtn').addEventListener('click', doSync);
  document.getElementById('lockBtn').addEventListener('click', lockSession);
  document.getElementById('searchBox').addEventListener('input', () => { currentPage = 1; render(); });
  document.getElementById('prevPageBtn').addEventListener('click', () => { if (currentPage > 1) { currentPage--; render(); } });
  document.getElementById('nextPageBtn').addEventListener('click', () => { currentPage++; render(); });
  document.getElementById('cancelEditBtn').addEventListener('click', () => {
    revokeActiveBlob();
    selectedRec = null;
    document.getElementById('editCard').classList.add('hidden');
    document.getElementById('detailEmpty').classList.remove('hidden');
    renderQueueSelection();
  });
  document.getElementById('saveEditBtn').addEventListener('click', async () => {
    if (!selectedRec) return;
    const st = document.getElementById('editStatus');
    try {
      const res = await client.submitAction('save_edit', {
        id: selectedRec.r.id,
        revision: Number(selectedRec.ed.revision || 0),
        edit: {
          outcome: document.getElementById('eOutcome').value,
          demand: document.getElementById('eDemand').value,
          buyer: document.getElementById('eBuyer').value,
          access: document.getElementById('eAccess').value,
          nextAction: document.getElementById('eNextAction').value.trim(),
          note: document.getElementById('eNotes').value.trim()
        }
      });
      st.textContent = `Queued encrypted action ${res.action_id}`;
    } catch (e) {
      st.textContent = 'Error: ' + (e && e.message ? e.message : String(e));
    }
  });
})();
