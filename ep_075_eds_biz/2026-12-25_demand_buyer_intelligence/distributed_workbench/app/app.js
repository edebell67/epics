/*
 * epics/ep_075_eds_biz/2026-12-25_demand_buyer_intelligence/distributed_workbench/app/app.js — Safe DOM-only UI controller for EP075 Distributed Demand Workbench (zero innerHTML interpolation of untrusted data; strict CSP compatible).
 *
 * VERSION HISTORY
 * v1.0.0 · 2026-12-27 · Initial version: extracted from index.html for strict script-src 'self' CSP; uses textContent/createElement exclusively (XSS-safe), adds pagination, exact ID, source link validation, deadline, buyer/route, and qualification fields.
 */

(function () {
  'use strict';

  const PAGE_SIZE = 25;
  const client = new window.EP075Sync.EP075DistributedClient();
  let selectedRec = null;
  let currentPage = 1;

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

  document.getElementById('tMode').addEventListener('change', e => {
    document.getElementById('ghFields').classList.toggle('hidden', e.target.value !== 'github_private');
  });

  async function doSync() {
    const err = document.getElementById('unlockErr');
    err.textContent = '';
    client.configure({
      mode: document.getElementById('tMode').value,
      passphrase: document.getElementById('passphrase').value,
      repo: document.getElementById('ghRepo').value.trim(),
      ghPat: document.getElementById('ghPat').value.trim(),
      actorToken: document.getElementById('actorToken').value.trim()
    });
    try {
      await client.fetchAndUnlock();
      document.getElementById('unlockCard').classList.add('hidden');
      document.getElementById('appView').classList.remove('hidden');
      const b = document.getElementById('modeBadge');
      b.textContent = client.getModeBadge();
      b.classList.add('live');
      currentPage = 1;
      render();
    } catch (e) {
      err.textContent = e && e.message ? e.message : 'Unlock failed';
    }
  }

  function openEditor(r, ed) {
    selectedRec = { r, ed };
    document.getElementById('editTitle').textContent = `Edit ${r.legalCompany || r.company || r.id} [${r.id}] (rev ${ed.revision || 0})`;
    document.getElementById('eOutcome').value = ed.outcome || 'Not started';
    document.getElementById('eDemand').value = ed.demand || '';
    document.getElementById('eBuyer').value = ed.buyer || '';
    document.getElementById('eAccess').value = ed.access || '';
    document.getElementById('eNextAction').value = ed.nextAction || '';
    document.getElementById('eNotes').value = ed.note || '';
    document.getElementById('editStatus').textContent = '';
    document.getElementById('editCard').classList.remove('hidden');
    window.scrollTo(0, 0);
  }

  function render() {
    const b = client.bundle;
    if (!b) return;
    const recs = (b.state && b.state.records) || [];
    const edits = (b.state && b.state.edits) || {};
    const q = document.getElementById('searchBox').value.trim().toLowerCase();
    const filtered = recs.filter(r => !q || JSON.stringify(r).toLowerCase().includes(q) || JSON.stringify(edits[r.id] || {}).toLowerCase().includes(q));
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    document.getElementById('metaSummary').textContent = `Seq #${b.seq} · ${filtered.length}/${recs.length} records · Page ${currentPage}/${totalPages} · exported ${b.exported_at}`;
    document.getElementById('prevPageBtn').disabled = currentPage <= 1;
    document.getElementById('nextPageBtn').disabled = currentPage >= totalPages;

    const list = document.getElementById('recList');
    list.replaceChildren();
    const slice = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    for (const r of slice) {
      const ed = edits[r.id] || {};
      const card = el('article', 'rec');
      card.appendChild(el('div', 'mut', `${r.id} · rev ${ed.revision || 0}${r.companyNumber ? ' · Co. ' + r.companyNumber : ''}`));
      card.appendChild(el('strong', '', r.legalCompany || r.company || r.title || r.id));
      if (r.signal || r.need) card.appendChild(el('div', 'mut', r.signal || r.need));
      if (r.deadline || ed.deadline) card.appendChild(el('div', 'mut', `Deadline: ${ed.deadline || r.deadline}`));
      if (r.buyerCandidate || r.buyer || r.contactRoute) {
        card.appendChild(el('div', 'mut', `Buyer/Route: ${r.buyerCandidate || r.buyer || '-'} · ${r.contactRoute || '-'}`));
      }
      const safeUrl = safeHttpUrl(r.sourceUrl);
      if (safeUrl) {
        const linkWrap = el('div', 'mut');
        const a = document.createElement('a');
        a.href = safeUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Verified Source ↗';
        a.addEventListener('click', ev => ev.stopPropagation());
        linkWrap.appendChild(a);
        card.appendChild(linkWrap);
      }
      card.appendChild(el('div', 'mut', `Outcome: ${ed.outcome || 'Not started'} · Demand: ${ed.demand || '-'} · Next: ${ed.nextAction || '-'}`));
      card.addEventListener('click', () => openEditor(r, ed));
      list.appendChild(card);
    }

    const tbody = document.getElementById('receiptRows');
    tbody.replaceChildren();
    const receipts = (b.receipts || []).slice().reverse().slice(0, 30);
    if (!receipts.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'mut', 'No sync receipts yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      for (const x of receipts) {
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
  document.getElementById('searchBox').addEventListener('input', () => { currentPage = 1; render(); });
  document.getElementById('prevPageBtn').addEventListener('click', () => { if (currentPage > 1) { currentPage--; render(); } });
  document.getElementById('nextPageBtn').addEventListener('click', () => { currentPage++; render(); });
  document.getElementById('cancelEditBtn').addEventListener('click', () => document.getElementById('editCard').classList.add('hidden'));
  document.getElementById('saveEditBtn').addEventListener('click', async () => {
    if (!selectedRec) return;
    const st = document.getElementById('editStatus');
    try {
      const res = await client.submitAction('save_edit', {
        id: selectedRec.r.id,
        revision: Number(selectedRec.ed.revision || 0),
        edit: {
          ...selectedRec.ed,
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
