/* Screens only. All figures come from engine.js. Nothing is sent or stored. */
(function () {
  'use strict';
  const E = window.CBAM, D = window.CBAM_DATA, $ = id => document.getElementById(id);
  let s = E.init(D), p = E.process(s), filter = 'all', plans = JSON.parse(JSON.stringify(D.scenarios)), ticks = {}, who = '';
  const gbp = (x, d) => x === null || x === undefined ? '\u2013' : x.toLocaleString('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: d === undefined ? 2 : d, maximumFractionDigits: d === undefined ? 2 : d }), kg = x => x.toLocaleString('en-GB') + ' kg', pct = x => (x * 100).toFixed(1) + '%';
  const date = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '\u2013';
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const btn = (x, f, c) => { const b = el('button', c, x); b.type = 'button'; b.onclick = f; return b; };
  const put = (id, ...k) => { const n = typeof id === 'string' ? $(id) : id; n.replaceChildren(...k); return n; };
  const row = cells => { const tr = el('tr'); cells.forEach(c => { const o = c && c.v !== undefined ? c : { v: c }, td = el('td', o.n ? 'n' : ''); td.append(o.v instanceof Node ? o.v : String(o.v)); tr.append(td); }); return tr; };
  const n = v => ({ v, n: 1 }), tag = (x, c) => el('span', 'tag' + (c ? ' ' + c : ''), x), P = (x, c) => el('p', c, x);
  const approved = () => p.review && p.review.valid, label = () => approved() ? 'SAMPLE, APPROVED by ' + p.review.name + ' for January to March 2027' : 'SAMPLE, DRAFT';

  const heldText = () => p.totals.heldEstimate ? ', which could add ' + gbp(p.totals.heldEstimate) + (p.totals.heldUnpriced ? ' or more' : '') : p.totals.heldUnpriced ? ", which can't be priced yet" : '';

  function act(a) { s = E.apply(s, a); p = E.process(s); if (a.type !== 'request' && !approved()) ticks = {}; draw(); }
  function show(t, ...body) { $('dlgT').textContent = t; put('dlgB', ...body); $('dlg').showModal(); }
  function open(id) { const d = $(id); if (d.tagName === 'DETAILS') d.open = true; d.scrollIntoView({ block: 'start' }); }

  function lineDialog(key) {
    const l = p.lines.find(x => x.key === key), dl = el('dl'), add = (a, b) => dl.append(el('dt', '', a), el('dd', '', b)), out = [];
    if (l.holds.length) { const w = el('div', 'warn'); w.append(el('strong', '', 'Held')); l.holds.forEach(h => w.append(P(h.text + '. ' + h.action + '.'))); out.push(w); }
    if (l.outOfScope) out.push(P(l.outOfScope, 'note'));
    add('Commodity code', l.code10 + (l.outOfScope ? '' : ', CBAM code ' + l.code8)); add('Imported', date(l.date) + ', ' + l.eori); add('Supplier', l.supplier); add('Made in', l.origin + (l.dispatch !== l.origin ? ', shipped from ' + l.dispatch : '')); add('Order', l.order || 'Not matched'); add('Read from', 'File ' + l.files.join(' and '));
    out.push(dl);
    if (l.estimate !== undefined) { const f = el('div', 'note'); f.append(el('strong', '', l.holds.length ? 'Estimate if it turns out to be taxable' : 'How the tax is worked out'), P((l.kg / 1000).toLocaleString('en-GB', { maximumFractionDigits: 3 }) + ' tonnes \u00d7 ' + l.intensity + ' tCO2e per tonne \u00d7 ' + gbp(l.rate) + ' = ' + gbp(l.estimate)), P('Emissions: ' + l.basis + '. Rate: ' + l.quarter + '.', 'mut')); out.push(f); }
    l.notes.forEach(x => out.push(P(x)));
    if (l.history.length) { const u = el('ul'); l.history.forEach(h => h.changes.forEach(c => u.append(el('li', '', c.field + ' was ' + c.was + ', now ' + c.now + ' (file ' + h.file + ')')))); out.push(el('h3', '', 'What changed'), u); }
    show(l.desc + ', ' + l.name, ...out);
  }
  function requestDialog(sup) { const r = p.requests.find(x => x.supplier === sup), pre = el('pre', '', r.text), k = [pre]; if (r.status === 'draft') k.push(btn('Mark as sent (simulated)', () => { $('dlg').close(); act({ type: 'request', supplier: sup }); })); else k.push(P('Marked as sent. Chase on ' + date(r.chase) + '.', 'mut')); show('Request to ' + sup, ...k); }

  function drawTop() {
    const t = p.totals, th = p.thresholds, st = $('hState'); $('hTitle').textContent = s.company; $('hSub').textContent = 'As at ' + date(s.today) + '. Version ' + p.revision + '. ' + p.checks + ' checks run automatically on every change.';
    const ready = !p.blockers.length; st.textContent = approved() ? 'January to March approved' : p.review ? 'Approval cancelled by a change' : ready ? 'Ready to approve' : 'Not ready to approve'; st.className = 'pill' + (approved() || (ready && !p.review) ? ' ok' : p.review ? ' bad' : '');
    const k = (a, b, c, to) => { const x = btn('', () => open(to)); x.append(el('small', '', a), el('strong', '', b), el('small', '', c)); return x; };
    put('kpis', k('Tax worked out, January to March', gbp(t.acceptedQ1), 'Payment due 31 May 2028', 'finance'), k('On hold, not in the total', t.heldUnpriced && !t.heldEstimate ? 'Not known yet' : gbp(t.heldEstimate), t.heldLines + (t.heldLines === 1 ? ' import' : ' imports') + (t.heldUnpriced ? ', ' + t.heldUnpriced + " can't be priced yet" : ''), 'imports'), k('Still to arrive', gbp(t.openValue, 0), p.open.length + ' orders', 'imports'), k('Registration trigger', regText(th), th.state === 'possible' ? 'Depends on items on hold' : th.state === 'met' ? (th.possibleFrom < th.confirmedFrom ? 'Could be ' + date(th.possibleFrom) + ' if held items count' : '\u00a350,000 reached on settled goods') : th.state === 'unknown' ? 'Reports are missing' : 'Under \u00a350,000', 'register'));
  }
  function drawQueue() {
    const live = p.queue.filter(q => q.kind !== 'rate'); $('qCount').textContent = live.length; $('qCount').className = 'count' + (live.length ? '' : ' ok');
    $('qNote').textContent = live.length ? 'Everything else has been checked and worked out for you.' : 'Nothing is waiting for you.';
    put('queue', ...p.queue.map(q => {
      const li = el('li'), a = el('div'), b = el('div', 'btns'); a.append(el('b', '', q.title), el('span', 'mut', (q.kind === 'rate' ? 'Updates by itself when HMRC publishes the rate' : q.action + '. ' + q.owner + ', due ' + date(q.by)) + (q.optional ? '. Optional' : '')));
      if (q.kind === 'origin' && q.owner === 'Import manager') { const id = s.evidence.find(e => e.kind === 'origin' && e.supplier === p.lines.find(l => l.key === q.line).supplier).id; b.append(btn('Accept proof', () => act({ type: 'evidence', id, accept: true }), 'pri'), btn('Reject', () => act({ type: 'evidence', id, accept: false }))); }
      if (q.kind === 'law') b.append(btn('Charge until the law changes', () => act({ type: 'eu' }), 'pri'));
      if (q.kind === 'match') b.append(btn('Confirm match', () => act({ type: 'match', line: q.line, order: q.order }), 'pri'));
      if (q.kind === 'request') b.append(btn('Read request', () => requestDialog(q.supplier), 'pri'));
      if (q.line) b.append(btn('Details', () => lineDialog(q.line))); if (q.kind === 'coverage') b.append(btn('Details', () => open('reports')));
      li.append(a, b); return li;
    }));
    put('arrivals', ...s.arrivals.map(a => { const b = btn((a.done ? '\u2713 ' : '') + a.title, () => act({ type: 'arrival', id: a.id })); b.disabled = !!a.done; b.dataset.id = a.id; return b; }));
  }
  function drawImports() {
    const t = p.totals, kinds = { all: ['All', () => true], held: ['On hold', l => l.holds.length && !l.outOfScope], done: ['Worked out', l => l.tax !== null && l.tax !== undefined], out: ['Not covered', l => l.outOfScope] };
    put('filters', ...Object.entries(kinds).map(([k, v]) => { const b = btn(v[0] + ' (' + p.lines.filter(v[1]).length + ')', () => { filter = k; drawImports(); }, filter === k ? 'pri' : ''); b.setAttribute('aria-pressed', filter === k); return b; }));
    $('sImports').textContent = t.acceptedLines + ' worked out, ' + t.heldLines + ' on hold';
    const rows = p.lines.filter(kinds[filter][1]).slice().sort((a, b) => (b.holds.length > 0) - (a.holds.length > 0) || (a.date < b.date ? -1 : 1));
    put('tLines', ...(rows.length ? rows.map(l => row([btn(l.desc, () => lineDialog(l.key), 'link'), l.outOfScope ? tag('Not covered', 'x') : l.holds.length ? tag('On hold', 'h') : tag('Worked out'), n(l.outOfScope ? '\u2013' : l.tax === null ? (l.estimate !== undefined ? 'maybe ' + gbp(l.estimate) : 'Not known') : gbp(l.tax)), date(l.date), n(kg(l.kg)), n(gbp(l.value, 0)), l.origin, l.order || 'Not matched'])) : [row(['Nothing here'])]));
    put('tOpen', ...p.open.map(o => row([o.id + ', ' + o.sku, tag(o.status[0].toUpperCase() + o.status.slice(1), o.status === 'overdue' ? 'h' : 'x'), date(o.due), n(kg(o.kg)), n(gbp(o.value, 0)), n(o.estimate === null ? 'Rate not out yet' : gbp(o.estimate))])));
  }
  function drawRest() {
    const t = p.totals, w = { received: ['Received'], nil: ['Received, no imports', 'x'], missing: ['Missing', 'h'] }, th = p.thresholds;
    $('sReports').textContent = t.filesIn + ' of ' + t.filesExpected + ' in'; put('tCov', ...p.coverage.map(c => row([date(c.from) + ' to ' + date(c.to), c.eori, ...E.REPORTS.map(r => tag(...w[c[r]]))])));
    $('covNote').textContent = p.rowsRead + ' rows read. ' + p.duplicates + ' repeated rows ignored. ' + p.amended.length + ' corrected ' + (p.amended.length === 1 ? 'row' : 'rows') + ' replaced, with the old values kept.';
    $('sReg').textContent = regText(th);
    const say = (x, back) => { const c = x.confirmed, q = x.possible, o = [], one = z => back ? 'The check on ' + date(z.on) + '. The total passed \u00a350,000 on ' + date(z.from) + '.' : date(z.on) + '.'; o.push(P(c ? 'Settled goods: ' + one(c)[0].toLowerCase() + one(c).slice(1) : 'Settled goods: not reached.')); if (q && (!c || q.on < c.on)) o.push(P('If every held item counts: ' + one(q)[0].toLowerCase() + one(q).slice(1), 'mut')); return o; };
    const c1 = el('div', 'card'), c2 = el('div', 'card'), f = th.forward.today; c1.append(el('h3', '', 'Past 12 months'), ...say(th.back.first, true)); c2.append(el('h3', '', 'Next 30 days'), ...say(th.forward.first, false)); c2.append(P('Today, up to ' + date(f.to) + ': ' + gbp(f.confirmed, 0) + ' settled' + (f.possible > f.confirmed ? ', up to ' + gbp(f.possible, 0) + ' with uncertain orders' : '') + '.', 'mut')); put('regBox', c1, c2);
    put('tBack', ...th.back.checks.map(b => row([date(b.on), date(b.from), n(gbp(b.confirmed, 0)), n(gbp(b.possible, 0)), YN[b.state] + (b.state === 'met' ? ', passed on ' + date(b.confirmedFrom) : b.state === 'possible' ? ', passed on ' + date(b.possibleFrom) : '') + (b.gap && b.state !== 'unknown' ? ' (reports missing)' : '')]))); put('signals', ...s.signals.map(x => el('li', '', (x.level === 'confirmed' ? 'Settled' : 'Possible') + ', ' + x.test + ': ' + date(x.date) + ' (seen ' + date(x.seen) + ', version ' + x.revision + ')')));
    $('sSup').textContent = p.requests.length ? p.requests.length + (p.requests.length === 1 ? ' request' : ' requests') + ' open' : 'Nothing to ask for';
    put('supBox', ...Object.keys(s.suppliers).map(x => { const r = p.requests.find(q => q.supplier === x), o = s.evidence.find(e => e.kind === 'origin' && e.supplier === x), c = el('div', 'card'); c.style.marginBottom = '10px'; c.append(el('h3', '', x), P('Origin proof: ' + ({ reviewed: 'checked', received: 'received, not checked', missing: 'missing' }[o.status]) + '. Site: ' + s.suppliers[x].site + '.', 'mut')); if (r) { r.needs.forEach(z => c.append(P('Needed: ' + z))); c.append(btn(r.status === 'draft' ? 'Read request' : 'Sent (simulated), chase ' + date(r.chase), () => requestDialog(x))); } return c; }));
    const bad = p.products.filter(x => !x.ready).length; $('sProd').textContent = bad ? bad + ' of ' + p.products.length + ' waiting on held imports' : 'All up to date';
    put('tProd', ...p.products.map(x => row(x.ready ? [x.sku, n(gbp(x.costUnit, 4)), n(gbp(x.taxUnit, 4)), n(gbp(x.newCost, 4)), n(gbp(x.sell, 3)), n(pct(x.marginNow)), n(pct(x.marginAfter)), n(gbp(x.keepProfit, 3)), n(gbp(x.keepMargin, 3))] : [x.sku, tag('Waiting', 'h'), '', '', n(gbp(x.sell, 3)), '', '', '', ''])));
    put('tJr', ...p.journal.rows.map(j => row([j.period, j.account, n(j.debit ? gbp(j.debit) : ''), n(j.credit ? gbp(j.credit) : '')])), row(['Total', '', n(gbp(p.journal.debits)), n(gbp(p.journal.credits))]));
    $('jrNote').textContent = t.heldLines ? 'Leaves out ' + t.heldLines + ' held ' + (t.heldLines === 1 ? 'import' : 'imports') + heldText() + '.' : 'Includes every import covered by the tax.'; $('jrNote').textContent += ' Your accountant chooses between stock and cost of sales.'; $('sFin').textContent = 'Debits equal credits: ' + (p.journal.debits === p.journal.credits ? 'yes' : 'NO');
    drawApproval(); const L = label(); $('sFiles').textContent = approved() ? 'Approved' : 'Draft'; put('dl', ...Object.entries(FILES).map(([k, f]) => { const b = btn(f[0], () => save(k)); b.dataset.file = k; return b; }));
    $('sLog').textContent = s.log.length + (s.log.length === 1 ? ' entry' : ' entries'); put('log', ...s.log.slice().reverse().map(x => el('li', '', date(x.on) + ', ' + x.who + ': ' + x.text + '. Version ' + x.revision + '.')));
  }
  function drawApproval() {
    const box = $('apBox'); if (approved()) return put(box, P('Approved by ' + p.review.name + ' on ' + date(p.review.on) + ' at ' + gbp(p.review.total) + '. Any change to the figures or evidence cancels this.', 'note'));
    const out = []; if (p.review) out.push(P('The approval of version ' + p.review.revision + ' no longer counts, because something changed. It was ' + gbp(p.review.total) + ' and is now ' + gbp(p.totals.acceptedQ1) + '.', 'warn'));
    if (p.blockers.length) { const w = el('div', 'warn'), u = el('ul'); w.append(el('strong', '', 'Settle these first')); p.blockers.forEach(b => u.append(el('li', '', b))); w.append(u); out.push(w); return put(box, ...out); }
    const sel = el('select'); sel.id = 'apWho'; sel.append(new Option('Choose who is approving', '')); s.approvers.forEach(a => sel.append(new Option(a, a, false, a === who))); const go = btn('Approve ' + gbp(p.totals.acceptedQ1), () => act({ type: 'approve', name: who, checks: E.CHECKS.map(c => c[0]) }), 'pri'); go.id = 'apGo';
    const upd = () => { go.disabled = !who || !E.CHECKS.every(c => ticks[c[0]]); }; sel.onchange = () => { who = sel.value; upd(); }; const lb = el('label', '', 'Approver '); lb.append(sel); out.push(lb);
    E.CHECKS.forEach(c => { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = !!ticks[c[0]]; i.onchange = () => { ticks[c[0]] = i.checked; upd(); }; l.append(i, el('span', '', c[1])); out.push(l); }); upd(); put(box, ...out, go);
  }
  function drawPlans() {
    const F = [['price', 'Goods price \u00a3'], ['freight', 'Freight \u00a3'], ['kg', 'Weight kg'], ['units', 'Units'], ['intensity', 'Emissions, tCO2e per tonne'], ['rate', 'Tax rate \u00a3'], ['sell', 'Selling price each \u00a3']];
    put('cmpBox', ...plans.map(x => { const c = el('div', 'card'); c.append(el('h3', '', x.name), P(x.country + ', code ' + x.code8 + '. Emissions: ' + x.basis + '.', 'mut')); F.forEach(([k, t]) => { const l = el('label', '', t), i = el('input'); i.type = 'number'; i.min = '0'; i.step = 'any'; i.value = x[k]; i.oninput = () => { const v = parseFloat(i.value); x[k] = v; planOut(); }; l.append(i); c.append(l); }); const dl = el('dl'); dl.id = 'out' + x.id; c.append(dl); return c; })); planOut();
  }
  function planOut() {
    const ok = plans.every(x => ['price', 'freight', 'intensity', 'rate'].every(k => x[k] >= 0) && x.kg > 0 && x.units > 0 && x.sell > 0); if (!ok) { plans.forEach(x => put('out' + x.id)); $('cmpOut').textContent = 'Fill in every box with a number above zero to compare.'; $('sCmp').textContent = ''; return; }
    const r = plans.map(E.scenario); plans.forEach((x, i) => { const dl = $('out' + x.id); dl.replaceChildren(); [['Carbon tax', gbp(r[i].tax)], ['Total cost landed', gbp(r[i].landed)], ['Cost each', gbp(r[i].unit, 4)], ['Margin at this price', pct(r[i].margin)]].forEach(([a, b]) => dl.append(el('dt', '', a), el('dd', '', b))); });
    const [a, b] = r, dt = E.r2(Math.abs(a.tax - b.tax)), dc = E.r2(Math.abs(a.landed - b.landed)), low = a.tax <= b.tax ? 0 : 1, cheap = a.landed <= b.landed ? 0 : 1;
    $('cmpOut').textContent = dc === 0 ? 'Both cost the same overall.' : plans[cheap].name + ' is ' + gbp(dc) + ' cheaper overall' + (dt === 0 ? '.' : low === cheap ? ', and its tax is ' + gbp(dt) + ' lower.' : ', even though its tax is ' + gbp(dt) + ' higher.'); $('sCmp').textContent = plans[cheap].name + ' is cheaper';
  }

  /* ---------- downloads ---------- */
  const cell = v => { let x = String(v === null || v === undefined ? '' : v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
  const csv = (h, r) => '\ufeff' + [['status', 'version', ...h], ...r.map(x => [label(), p.revision, ...x])].map(x => x.map(cell).join(',')).join('\r\n');
  const esc = x => String(x === null || x === undefined ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), tbl = (h, r) => '<table><tr>' + h.map(x => '<th>' + esc(x) + '</th>').join('') + '</tr>' + r.map(x => '<tr>' + x.map(y => '<td>' + esc(y) + '</td>').join('') + '</tr>').join('') + '</table>';
  const REG = ['importer_eori', 'entry', 'item', 'sku', 'customs_code_10', 'cbam_code_8', 'goods', 'supplier', 'tax_point_date', 'quarter', 'made_in', 'shipped_from', 'net_kg', 'customs_value_gbp', 'duty_gbp', 'emissions_basis', 'intensity_tco2e_per_t', 'emissions_tco2e', 'rate_gbp', 'tax_gbp', 'estimate_if_taxable_gbp', 'line_status', 'reason_held', 'origin_evidence', 'order', 'source_files'];
  const reg = () => p.lines.map(l => [l.eori, l.entry, l.item, l.sku, l.code10, l.code8, l.desc, l.supplier, l.date, l.quarter, l.origin, l.dispatch, l.kg, l.value, l.duty, l.basis, l.intensity, l.emissions, l.rate, l.outOfScope ? '' : l.tax, l.holds.length ? l.estimate : '', l.outOfScope ? 'not covered' : l.holds.length ? 'held' : 'worked out', l.outOfScope || l.holds.map(h => h.text).join('; '), l.originRef, l.order, l.files.join(' ')]);
  const FILES = {
    register: ['Import register', 'import-register.csv', () => csv(REG, reg())],
    journal: ['Accounts journal', 'accounts-journal.csv', () => csv(['month', 'account', 'debit_gbp', 'credit_gbp', 'payment_due'], p.journal.rows.map(j => [j.period, j.account, j.debit, j.credit, '2028-05-31']))],
    products: ['Product costs', 'product-costs.csv', () => csv(['sku', 'units', 'cost_each_gbp', 'tax_each_gbp', 'new_cost_gbp', 'price_now_gbp', 'price_to_keep_profit_gbp', 'price_to_keep_margin_gbp', 'state'], p.products.map(x => x.ready ? [x.sku, x.units, x.costUnit.toFixed(5), x.taxUnit.toFixed(5), x.newCost.toFixed(5), x.sell, x.keepProfit.toFixed(5), x.keepMargin.toFixed(5), 'ready'] : [x.sku, x.units, '', '', '', x.sell, '', '', 'waiting on held imports']))],
    suppliers: ['Supplier actions', 'supplier-actions.csv', () => csv(['supplier', 'needed', 'imports', 'state', 'chase_on'], p.requests.map(r => [r.supplier, r.needs.join('; '), r.lines.join('; '), r.status, r.chase]))],
    report: ['Management report', 'management-report.html', () => { const t = p.totals, th = p.thresholds; return '<!doctype html><html lang="en-GB"><meta charset="utf-8"><title>CBAM report</title><style>body{font:15px/1.5 Arial;margin:28px;color:#143331;max-width:1000px}table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #ccd8d2;padding:6px;text-align:left}th{background:#edf4ee}</style><p><b>Made-up sample data.</b> ' + esc(label()) + '. Version ' + p.revision + '. As at ' + date(s.today) + '.</p><h1>CBAM position</h1><p>Tax worked out for January to March 2027: <b>' + gbp(t.acceptedQ1) + '</b>, due 31 May 2028. On hold: ' + t.heldLines + (t.heldLines === 1 ? ' import' : ' imports') + (t.heldLines ? heldText() : '') + '. Still to arrive: ' + gbp(t.openValue) + ' of goods, not included in the tax.</p><h2>What needs doing</h2>' + (p.queue.length ? tbl(['Issue', 'Action', 'Owner'], p.queue.map(q => [q.title, q.action, q.owner])) : '<p>Nothing.</p>') + '<h2>Registration</h2><p>' + (regText(th) + '. ' + (th.state === 'possible' ? 'This depends on items still on hold. ' : th.state === 'met' && th.possibleFrom < th.confirmedFrom ? 'Could be as early as ' + date(th.possibleFrom) + ' if every held item counts. ' : '') + 'Confirm this with your adviser.') + '</p>' + tbl(['Test', 'Goods counted', 'Trigger date', 'Day the total passed \u00a350,000'], [['Past 12 months', th.back.first, 1], ['Next 30 days', th.forward.first, 0]].flatMap(([t, x, k]) => ['confirmed', 'possible'].map(l => [t, l === 'confirmed' ? 'Settled only' : 'Including held items', x[l] ? date(x[l].on) : 'Not reached', !k ? 'Does not apply' : x[l] ? date(x[l].from) : 'Not reached']))) + '<p>The law and the December 2026 HMRC summary count the past 12 months test from the monthly check. The earlier HMRC guide counts from the day the total passed \u00a350,000. This is a draft for you and your adviser to check, not a decision on when to register or file.</p><h3>Monthly checks</h3>' + tbl(['Checked on', 'Settled', 'Including uncertain goods', '\u00a350,000 reached'], th.back.checks.map(b => [date(b.on), gbp(b.confirmed), gbp(b.possible), YN[b.state] + (b.gap ? ' (reports missing)' : '')])) + '<h2>Tax by month</h2>' + tbl(['Month', 'Worked out', 'Held imports', 'Held estimate'], p.journal.periods.map(x => [x.period, gbp(x.tax), x.held, gbp(x.heldEstimate)])) + '<h2>Sources</h2><p>' + esc(s.tables.version) + '. Default values: ' + esc(s.tables.defaultsSource) + '. Rates: ' + esc(s.tables.ratesSource) + '.</p><p>The importer or its adviser is responsible for checking, registering, filing and paying.</p></html>'; }, 'text/html'],
    pack: ['Full evidence pack', 'evidence-pack.json', () => JSON.stringify({ sample: true, status: label(), version: p.revision, asAt: s.today, totals: p.totals, coverage: p.coverage, sourceFiles: s.files, corrections: p.amended, imports: p.lines, openOrders: p.open, registration: { ...p.thresholds, signals: s.signals }, products: p.products, journal: p.journal, supplierRequests: p.requests, evidence: s.evidence, decisions: s.decisions, approval: p.review, tables: s.tables, history: s.log }, null, 2), 'application/json']
  };
  function save(k) { const f = FILES[k], a = el('a'); a.href = URL.createObjectURL(new Blob([f[2]()], { type: f[3] || 'text/csv' })); a.download = 'SAMPLE-' + (approved() ? '' : 'DRAFT-') + p.revision + '-' + f[1]; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500); }
  window.CBAM_TEST = { files: FILES, get: () => ({ s, p }) };

  const YN = { met: 'Yes', possible: 'Possibly', unknown: "Can't tell yet", 'not met': 'No' };
  function regText(th) { return th.state === 'met' ? 'From ' + date(th.confirmedFrom) : th.state === 'possible' ? 'Possibly from ' + date(th.possibleFrom) : th.state === 'unknown' ? "Can't tell yet" : 'Not triggered'; }

  function draw() { drawTop(); drawQueue(); drawImports(); drawRest(); }

  /* ---------- guided tour ---------- */
  const A = id => ({ type: 'arrival', id });
  const STEPS = [
    ['todo', 'Start with what needs a person', () => 'The app has already read 20 customs files, removed 2 repeated rows and worked out what it can. Only the unanswered items are listed.', () => {}],
    ['reports', 'Missing is not the same as no imports', () => 'Four February reports are missing. Without this check, February would just look like a quiet month.', () => {}],
    ['reports', 'The missing reports arrive', () => 'Nobody presses anything. February is checked and priced straight away.', () => { act(A('feb_tax')); act(A('feb_nil')); }],
    ['imports', 'A corrected declaration arrives', () => 'The weight and a commodity code were wrong. The new values replace the old ones, the old ones are kept, and the tax changes by itself.', () => act(A('mar_fix'))],
    ['suppliers', 'Supplier requests are written for you', () => 'Each request lists the imports it covers, ready for you to send to your supplier. Here it is marked as sent, but nothing leaves this page.', () => p.requests.filter(r => r.status === 'draft').forEach(r => act({ type: 'request', supplier: r.supplier }))],
    ['todo', 'A reply is not proof', () => 'The supplier answered, but its import stays on hold until a person has checked the document.', () => act(A('origin_reply'))],
    ['todo', 'Three decisions only a person can make', () => 'The proof is accepted, a mistyped order number is matched, and European goods are charged until the law changes.', () => { act({ type: 'evidence', id: 'E3', accept: true }); act({ type: 'match', line: 'DEMO-EORI-A|DEMO-27-0007/1', order: 'PO-107|SCR-4' }); act({ type: 'eu' }); }],
    ['register', 'Two registration tests, kept apart', () => 'With the proof accepted, settled goods pass \u00a350,000 on 18 February, so the monthly check on 1 March picks it up. The 30-day test gets there on 5 April. The earlier trigger counts.', () => {}],
    ['products', 'Prices follow the tax', () => 'Every product shows its new cost, and the price that would protect your profit or your margin.', () => {}],
    ['compare', 'Lower tax is not always cheaper', () => 'The lower-carbon supplier saves tax but costs more overall. Comparing them changes nothing in your records.', () => {}],
    ['finance', 'A named person approves', () => 'The sample finance director approves ' + gbp(p.totals.acceptedQ1) + '. The approval belongs to this exact version.', () => { act({ type: 'approve', name: s.approvers[0], checks: E.CHECKS.map(c => c[0]) }); }],
    ['finance', 'A late change cancels the approval', () => 'A January weight is corrected. The tax becomes ' + gbp(p.totals.acceptedQ1) + ', and the app asks for approval again.', () => act(A('late'))]
  ];
  let step = -1, playing = false, timer = null, hl = null;
  function tourPaint() { $('tProg').textContent = step < 0 ? '12 short steps' : 'Step ' + (step + 1) + ' of ' + STEPS.length; $('tPlay').textContent = step < 0 ? 'Play' : step === STEPS.length - 1 ? 'Play again' : 'Resume'; $('tPlay').disabled = playing; $('tPause').disabled = !playing; $('tNext').disabled = step === STEPS.length - 1; $('tRestart').disabled = step < 0; }
  function stop() { playing = false; clearTimeout(timer); tourPaint(); }
  function fresh() { s = E.init(D); p = E.process(s); ticks = {}; who = ''; filter = 'all'; plans = JSON.parse(JSON.stringify(D.scenarios)); draw(); drawPlans(); }
  function go(i) {
    clearTimeout(timer); if (i === 0) fresh(); step = i; const x = STEPS[i]; x[3](); $('tBox').hidden = false; $('tHead').textContent = x[1]; $('tText').textContent = x[2]();
    if (hl) hl.classList.remove('hl'); hl = $(x[0]); if (hl.tagName === 'DETAILS') hl.open = true; hl.classList.add('hl'); if (i === STEPS.length - 1) playing = false; tourPaint();
    requestAnimationFrame(() => window.scrollTo(0, Math.max(0, hl.getBoundingClientRect().top + window.scrollY - $('tour').offsetHeight - 14))); if (playing) timer = setTimeout(() => go(step + 1), 9000);
  }
  $('tPlay').onclick = () => { playing = true; if (step < 0 || step === STEPS.length - 1) go(0); else { tourPaint(); timer = setTimeout(() => go(step + 1), 1200); } }; $('tPause').onclick = stop; $('tNext').onclick = () => go(step + 1); $('tRestart').onclick = () => { playing = true; go(0); };
  function endTour() { stop(); step = -1; $('tBox').hidden = true; if (hl) hl.classList.remove('hl'); tourPaint(); }
  $('reset').onclick = () => { endTour(); fresh(); window.scrollTo(0, 0); };
  document.addEventListener('click', e => { if (e.isTrusted && playing && !e.target.closest('#tour') && e.target.closest('button,summary,input,select')) stop(); }, true);
  draw(); drawPlans(); tourPaint();
  const jump = () => { const d = location.hash.length > 1 && $(location.hash.slice(1)); if (d && d.tagName === 'DETAILS') open(d.id); }; window.addEventListener('hashchange', jump); jump();
})();
