/* CBAM sample app: calculation engine. No screens, no network, no storage.
   process(input) reads the inputs and returns everything else. Nothing is edited in place. */
(function (root, make) { const e = make(); if (typeof module === 'object') module.exports = e; else root.CBAM = e; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100, sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const day = s => Date.parse(s + 'T00:00:00Z') / 864e5, iso = d => new Date(d * 864e5).toISOString().slice(0, 10), addDays = (s, n) => iso(day(s) + n);
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v);
  function sha256(text) {
    const K = [], H = []; let n = 2, c = 0; const frac = x => ((x - Math.floor(x)) * 4294967296) | 0;
    while (c < 64) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) { if (c < 8) H[c] = frac(Math.sqrt(n)); K[c++] = frac(Math.cbrt(n)); } n++; }
    const b = Array.from(new TextEncoder().encode(text)), bits = b.length * 8; b.push(128); while (b.length % 64 !== 56) b.push(0); for (let i = 7; i >= 0; i--) b.push(Math.floor(bits / 2 ** (i * 8)) & 255);
    const rot = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < b.length; o += 64) {
      const w = []; for (let i = 0; i < 64; i++) w[i] = i < 16 ? (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3] : ((rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16]) | 0;
      let [a, B, C, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & B) ^ (a & C) ^ (B & C))) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = C; C = B; B = a; a = (t1 + t2) | 0; }
      [a, B, C, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const NEEDED = { item: ['Entry Identifier', 'Item Number', 'Acceptance Date', 'Commodity Code', 'Country of Origin', 'Net Mass', 'Customs Value'], header: ['Entry Identifier', 'Item Count', 'Customs Value'], tax: ['Entry Identifier', 'Item Number', 'Tax Amount'] };
  const REPORTS = ['item', 'header', 'tax'], quarterOf = d => d.slice(0, 4) + '-Q' + (Math.floor((+d.slice(5, 7) - 1) / 3) + 1);

  /* The revision covers every input that can change a figure. The review and the log are left out. */
  function revision(s) { return sha256(canon({ files: s.files.slice().sort((a, b) => a.id < b.id ? -1 : 1), orders: s.orders, tables: s.tables, sameImporter: s.sameImporter, supplierCountry: s.supplierCountry, packing: s.packing, evidence: s.evidence, prices: s.prices, decisions: s.decisions, today: s.today })).slice(0, 12); }

  function intake(s) {
    const issues = [], seen = {}, kept = { item: {}, header: {}, tax: {} }; let duplicates = 0, rowsRead = 0; const amended = [];
    const files = s.files.slice().sort((a, b) => a.receivedAt < b.receivedAt ? -1 : a.receivedAt > b.receivedAt ? 1 : a.id < b.id ? -1 : 1);
    files.forEach(f => {
      const p = s.periods.find(x => x.id === f.period);
      if (!p || !s.eoris.includes(f.eori) || !NEEDED[f.report]) { issues.push({ type: 'file', key: f.id, text: 'File ' + f.id + ' is for an unknown EORI, period or report' }); return; }
      if (f.nil && f.rows.length) { issues.push({ type: 'file', key: f.id, text: 'File ' + f.id + ' is marked empty but has rows' }); return; }
      if (!f.nil && !f.rows.length) { issues.push({ type: 'file', key: f.id, text: 'File ' + f.id + ' has no rows and is not confirmed as nil' }); return; }
      const bad = f.rows.find(r => NEEDED[f.report].some(c => r[c] === undefined || r[c] === '') || r['Importer EORI'] !== f.eori || (r['Acceptance Date'] && (r['Acceptance Date'] < p.from || r['Acceptance Date'] > p.to)));
      if (bad) { issues.push({ type: 'file', key: f.id, text: 'File ' + f.id + ' was rejected: a needed column is empty, or a row is outside its EORI or dates' }); return; }
      const slot = f.eori + '|' + f.period + '|' + f.report; (seen[slot] = seen[slot] || []).push(f);
      f.rows.forEach(r => {
        rowsRead++; const key = f.eori + '|' + r['Entry Identifier'] + (f.report === 'header' ? '' : '/' + r['Item Number']), old = kept[f.report][key], body = canon(r);
        if (!old) kept[f.report][key] = { row: r, body, from: [f.id], history: [], at: f.receivedAt };
        else if (old.body === body) { duplicates++; old.from.push(f.id); }
        else if (old.at === f.receivedAt) { old.conflict = true; old.from.push(f.id); } /* two versions on one day: a person decides, the app does not guess */
        else { const ch = Object.keys(r).filter(k => r[k] !== old.row[k]).map(k => ({ field: k, was: old.row[k], now: r[k] })); old.history.push({ file: f.id, changes: ch }); amended.push({ key, report: f.report, file: f.id, changes: ch }); old.row = r; old.body = body; old.at = f.receivedAt; old.conflict = false; old.from.push(f.id); }
      });
    });
    const coverage = []; s.eoris.forEach(eori => s.periods.forEach(p => { const cells = {}; REPORTS.forEach(rep => { const got = seen[eori + '|' + p.id + '|' + rep]; cells[rep] = !got ? 'missing' : got.every(f => f.nil) ? 'nil' : 'received'; }); coverage.push({ eori, period: p.id, quarter: p.quarter, from: p.from, to: p.to, ...cells }); }));
    return { kept, coverage, duplicates, amended, rowsRead, issues };
  }

  function matchOrders(s, items) {
    const orders = s.orders.map((o, i) => ({ ...o, key: o.id + '|' + o.sku, idx: i, got: [], gotKg: 0, gotValue: 0 })), byLine = {}, suggestions = [];
    items.forEach(l => {
      const chosen = s.decisions.matches[l.key], o = orders.find(x => chosen ? x.key === chosen : x.id === l.ref && x.code8 === l.code8);
      if (o) { if (l.holds.some(h => h.type === 'weight')) o.query = true; o.got.push(l.key); o.gotKg += l.kg; o.gotValue += l.value; byLine[l.key] = o; }
    });
    items.filter(l => !byLine[l.key] && !l.outOfScope).forEach(l => {
      const c = orders.filter(o => !o.got.length && o.supplier === l.supplier && Math.abs(day(o.expected) - day(l.date)) <= 10 && Math.abs(o.kg - l.kg) <= o.kg * 0.02);
      if (c.length === 1) suggestions.push({ line: l.key, order: c[0].key });
    });
    orders.forEach(o => {
      o.openKg = Math.max(0, o.kg - o.gotKg); const small = o.openKg <= o.kg * 0.02; if (o.got.length && (small || o.query)) o.openKg = 0; /* a disputed weight is not a second delivery */
      o.openValue = o.openKg ? r2(o.value * o.openKg / o.kg) : 0; o.due = o.got.length && o.openKg ? (o.balanceExpected || o.expected) : o.expected;
      o.status = !o.got.length ? (o.expected < s.today ? 'overdue' : 'expected') : o.query ? 'weight being checked' : o.openKg ? 'part received' : 'received';
    });
    return { orders, byLine, suggestions };
  }

  function buildLines(s, inn) {
    const T = s.tables, tot = {}; Object.values(inn.kept.item).forEach(k => { const e = k.row['Importer EORI'] + '|' + k.row['Entry Identifier']; tot[e] = tot[e] || { n: 0, v: 0 }; tot[e].n++; tot[e].v += k.row['Customs Value']; });
    return Object.keys(inn.kept.item).sort().map(key => {
      const k = inn.kept.item[key], r = k.row, entry = r['Entry Identifier'], code8 = String(r['Commodity Code']).slice(0, 8), date = r['Acceptance Date'];
      const l = { key, name: entry + '/' + r['Item Number'], entry, item: r['Item Number'], eori: r['Importer EORI'], date, quarter: quarterOf(date), month: date.slice(0, 7), code10: r['Commodity Code'], code8, desc: r['Goods Description'], supplier: r['Consignor'], origin: r['Country of Origin'], dispatch: r['Country of Dispatch'], kg: r['Net Mass'], value: r['Customs Value'], ref: r['Trader Reference'], files: k.from, history: k.history, holds: [], notes: [] };
      const hold = (type, text, action, owner) => l.holds.push({ type, text, action, owner });
      l.outOfScope = T.outOfScope[code8] || '';
      l.sector = T.sector[code8.slice(0, 4)] || '';
      const ek = l.eori + '|' + entry, h = inn.kept.header[ek], t = inn.kept.tax[key]; l.duty = t ? t.row['Tax Amount'] : null;
      if (!h) hold('join', 'No matching header row', 'Get the header report for this period', 'Customs owner');
      else { if (h.row['Item Count'] !== tot[ek].n) hold('join', 'Header says ' + h.row['Item Count'] + ' items, the item report has ' + tot[ek].n, 'Check the declaration with the broker', 'Customs owner'); if (Math.abs(h.row['Customs Value'] - tot[ek].v) > 0.01) hold('join', 'Header value £' + h.row['Customs Value'].toLocaleString('en-GB') + ' does not equal the items, £' + tot[ek].v.toLocaleString('en-GB'), 'Check the declaration with the broker', 'Customs owner'); }
      if (k.conflict || (h && h.conflict) || (t && t.conflict)) hold('conflict', 'Two different versions arrived on the same day', 'Ask the broker which one is right', 'Customs owner');
      if (!t) hold('taxrow', 'No matching tax row', 'Get the tax report for this period', 'Customs owner');
      if (l.outOfScope) return l;
      const pk = s.packing[key]; if (pk !== undefined && Math.abs(pk - l.kg) > 0.5) hold('weight', 'Declared ' + l.kg.toLocaleString('en-GB') + ' kg, packing list ' + pk.toLocaleString('en-GB') + ' kg', 'Check the weight with the broker', 'Customs owner');
      const def = T.defaults[code8]; if (def === undefined) hold('code', 'No emissions value is loaded for code ' + code8, 'Confirm the commodity code with the broker', 'Customs owner');
      const oe = s.evidence.find(e => e.kind === 'origin' && e.supplier === l.supplier);
      if (!oe || oe.status !== 'reviewed') hold('origin', oe && oe.status === 'received' ? 'Origin proof received but not checked' : 'Origin proof missing', oe && oe.status === 'received' ? 'Check the origin proof' : 'Ask the supplier for origin proof', oe && oe.status === 'received' ? 'Import manager' : 'Supplier');
      l.originRef = oe && oe.status === 'reviewed' ? oe.ref : '';
      if (s.euOrigins.includes(l.origin)) { if (s.decisions.euTreatment !== 'charge') hold('law', 'European origin: the planned exemption is not law yet', 'Decide how to treat European goods for now', 'Finance or adviser'); else l.notes.push('European origin, charged until the planned exemption becomes law'); }
      const em = s.evidence.find(e => e.kind === 'emissions' && e.line === key);
      if (em && em.status === 'verified') { l.intensity = em.value; l.basis = 'Verified supplier figure'; l.intensityRef = em.ref; }
      else if (def !== undefined) { l.intensity = def; l.basis = 'Official default'; l.intensityRef = T.defaultsSource; if (em) l.notes.push('The supplier gave ' + em.value + ' but it is not verified, so the default is used'); }
      const rt = (T.rates[l.sector] || {})[l.quarter]; if (!rt) hold('rate', 'No rate is loaded for ' + l.quarter, 'Wait for the official rate', 'Automatic'); else { l.rate = rt.value; if (rt.sample) l.notes.push('Uses a made-up sample rate for ' + l.quarter); }
      if (l.intensity !== undefined && l.rate !== undefined) { l.emissions = Math.round(l.kg / 1000 * l.intensity * 1e6) / 1e6; l.exact = l.kg / 1000 * l.intensity * l.rate; l.estimate = r2(l.exact); }
      l.tax = l.holds.length ? null : l.estimate; return l;
    });
  }

  /* The look back counts from the monthly check date (Finance Act 2026 Sch 17 para 2, HMRC summary of December 2026). `from` is the day the
     running total crossed the line, which HMRC's July guide uses instead. Both are kept so an adviser can decide. */
  /* Two separate tests. "Confirmed" counts goods whose code, origin and value are settled. "Possible" adds the rest.
     A missing rate, weight or tax row does not affect whether goods count, so those stay in "confirmed". */
  const DOUBT = ['code', 'origin', 'law', 'join', 'conflict'];
  function thresholds(s, inn, lines, orders) {
    const T = s.tables.threshold, start = '2027-01-01', inScope = lines.filter(l => !l.outOfScope && l.date >= start).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : 1);
    const sure = l => s.sameImporter && !l.holds.some(h => DOUBT.includes(h.type)), back = [], fwd = [];
    const reach = w => { let run = 0; for (const l of w) { run += l.value; if (r2(run) >= T) return l.date; } return null; };
    const state = (c, p, gap) => c >= T ? 'met' : p >= T ? 'possible' : gap ? 'unknown' : 'not met';
    for (let y = 2027, m = 1; ;) {
      const first = y + '-' + String(m).padStart(2, '0') + '-01'; if (first > s.today) break;
      const lo0 = addDays((y - 1) + first.slice(4), -1), lo = lo0 > start ? lo0 : start, w = inScope.filter(l => l.date >= lo && l.date <= first), c = w.filter(sure), gap = inn.coverage.some(x => x.item === 'missing' && x.from <= first && x.to >= lo);
      const confirmed = r2(sum(c, l => l.value)), possible = r2(sum(w, l => l.value)); back.push({ on: first, from: lo, confirmed, possible, gap, state: state(confirmed, possible, gap), confirmedFrom: reach(c), possibleFrom: reach(w) }); if (++m > 12) { m = 1; y++; }
    }
    const scoped = orders.filter(o => !s.tables.outOfScope[o.code8]).map(o => { const ev = s.evidence.find(e => e.kind === 'origin' && e.supplier === o.supplier), eu = s.euOrigins.includes((s.supplierCountry || {})[o.supplier]); return { o, sure: s.sameImporter && s.tables.defaults[o.code8] !== undefined && !!ev && ev.status === 'reviewed' && (!eu || s.decisions.euTreatment === 'charge'), got: o.got.map(k => lines.find(l => l.key === k)) }; });
    for (let d = day(start); d <= day(s.today); d++) {
      const on = iso(d), end = iso(d + 30); let c = 0, p = 0;
      scoped.forEach(({ o, sure: ok, got }) => {
        if (o.placed > on) return; const before = got.filter(l => l.date < on), left = o.query && before.length ? 0 : Math.max(0, o.kg - sum(before, l => l.kg)); if (left <= o.kg * 0.02 && before.length) return;
        const v = o.value * left / o.kg, due = before.length ? (o.balanceExpected || o.expected) : o.expected; if (due > end) return; p += v; if (ok && due >= on) c += v; /* overdue orders could arrive any day, so they are only "possible" */
      });
      c = r2(c); p = r2(p); fwd.push({ on, to: end, confirmed: c, possible: p, state: state(c, p, false) });
    }
    const f = (a, k, dk) => { const x = a.find(z => z[k] >= T); return x ? { on: x.on, from: dk ? x[dk] : x.on } : null; }, bk = { confirmed: f(back, 'confirmed', 'confirmedFrom'), possible: f(back, 'possible', 'possibleFrom') }, fw = { confirmed: f(fwd, 'confirmed'), possible: f(fwd, 'possible') }, early = k => [bk[k] && bk[k].on, fw[k] && fw[k].on].filter(Boolean).sort()[0] || null;
    const confirmedFrom = early('confirmed'), possibleFrom = early('possible');
    return { limit: T, back: { checks: back, first: bk }, forward: { today: fwd[fwd.length - 1], first: fw }, confirmedFrom, possibleFrom, state: confirmedFrom ? 'met' : possibleFrom ? 'possible' : back.some(x => x.gap) ? 'unknown' : 'not met' };
  }

  function products(s, lines, byLine) {
    const m = {}; lines.filter(l => !l.outOfScope && byLine[l.key]).forEach(l => {
      const o = byLine[l.key], share = l.kg / o.kg, p = m[o.sku] = m[o.sku] || { sku: o.sku, units: 0, base: 0, tax: 0, held: 0, dutyMissing: 0 };
      p.units += o.units * share; p.base += l.value + o.freight * share + (l.duty || 0); if (l.duty === null) p.dutyMissing++; if (l.tax === null) p.held++; else p.tax += l.tax;
    });
    return Object.values(m).sort((a, b) => a.sku < b.sku ? -1 : 1).map(p => {
      const c = p.base / p.units, t = p.tax / p.units, sell = s.prices[p.sku], gm = (sell - c) / sell, ready = !p.held && !p.dutyMissing;
      return { ...p, units: Math.round(p.units), base: r2(p.base), tax: r2(p.tax), costUnit: c, taxUnit: t, newCost: c + t, sell, marginNow: gm, marginAfter: (sell - c - t) / sell, keepProfit: sell + t, keepMargin: (c + t) / (1 - gm), ready };
    });
  }

  function journal(lines) {
    const m = {}; lines.filter(l => !l.outOfScope).forEach(l => { const x = m[l.month] = m[l.month] || { period: l.month, tax: 0, held: 0, heldEstimate: 0 }; if (l.tax === null) { x.held++; x.heldEstimate += l.estimate || 0; } else x.tax += l.tax; });
    const periods = Object.values(m).sort((a, b) => a.period < b.period ? -1 : 1).map(x => ({ ...x, tax: r2(x.tax), heldEstimate: r2(x.heldEstimate) })), rows = [];
    periods.filter(x => x.tax).forEach(x => { rows.push({ period: x.period, account: 'Stock or cost of sales', debit: x.tax, credit: 0 }); rows.push({ period: x.period, account: 'CBAM tax accrued', debit: 0, credit: x.tax }); });
    return { periods, rows, debits: r2(sum(rows, r => r.debit)), credits: r2(sum(rows, r => r.credit)) };
  }

  function supplierRequests(s, lines) {
    const m = {}; const add = (sup, need, key) => { const x = m[sup] = m[sup] || { supplier: sup, needs: {}, lines: new Set() }; x.needs[need] = true; x.lines.add(key); };
    lines.filter(l => !l.outOfScope).forEach(l => { const oe = s.evidence.find(e => e.kind === 'origin' && e.supplier === l.supplier); if (!oe || oe.status === 'missing') add(l.supplier, 'Proof of the country where the goods were made, and the site that made them', l.key); const em = s.evidence.find(e => e.kind === 'emissions' && e.line === l.key); if (em && em.status === 'unverified') add(l.supplier, 'An independent verification report for the emissions figure you sent', l.key); });
    return Object.values(m).map(x => { const ls = [...x.lines].sort(), req = s.requests[x.supplier], items = ls.map(k => { const l = lines.find(y => y.key === k); return l.desc + ', code ' + l.code8 + ', ' + l.kg + ' kg, imported ' + l.date; }); return { supplier: x.supplier, needs: Object.keys(x.needs), lines: ls, required: Object.keys(x.needs).some(n => n.startsWith('Proof')), status: req ? 'sent (simulated)' : 'draft', chase: req ? addDays(req.on, 14) : null, text: 'Hello,\n\nWe need the following to complete our UK import records:\n' + Object.keys(x.needs).map(n => '- ' + n).join('\n') + '\n\nIt is for these goods:\n' + items.map(i => '- ' + i).join('\n') + '\n\nPlease send it within 14 days, or tell us when you can.\n\nThank you' }; });
  }

  function workQueue(s, inn, lines, om, reqs) {
    const q = [], add = (o) => q.push(o);
    inn.issues.forEach(i => add({ rank: 1, title: i.text, action: 'Download the file again', owner: 'Customs owner', by: s.today, ref: i.key, kind: 'file' }));
    inn.coverage.forEach(c => { const miss = REPORTS.filter(r => c[r] === 'missing'); if (miss.length) add({ rank: 1, title: (miss.length === 3 ? 'All three reports' : 'The ' + miss.join(' and ') + ' report') + (miss.length === 3 ? ' are' : ' is') + ' missing for ' + c.eori + ', ' + c.from + ' to ' + c.to, action: 'Download from HMRC. A missing report does not mean no imports', owner: 'Customs owner', by: s.today, ref: c.eori + c.period, kind: 'coverage', quarter: c.quarter }); });
    const missingTax = l => inn.coverage.some(c => c.eori === l.eori && l.date >= c.from && l.date <= c.to && c.tax === 'missing');
    lines.forEach(l => l.holds.forEach(h => { if (h.text === 'No matching tax row' && missingTax(l)) return; if (h.type === 'rate') { if (q.some(x => x.ref === 'rate' + l.quarter)) return; add({ rank: 3, title: h.text, action: h.action, owner: h.owner, by: null, ref: 'rate' + l.quarter, kind: 'rate', line: l.key, quarter: l.quarter }); return; } add({ rank: h.type === 'origin' && h.owner === 'Supplier' ? 2 : 1, title: l.desc + ' (' + l.name + '): ' + h.text, action: h.action, owner: h.owner, by: s.today, ref: l.key + h.type, kind: h.type, line: l.key, quarter: l.quarter }); }));
    om.suggestions.forEach(g => add({ rank: 2, title: g.line.split('|')[1] + ' has no matching order. ' + g.order.split('|')[0] + ' looks like the same goods', action: 'Confirm the match', owner: 'Buyer', by: s.today, ref: 'm' + g.line, kind: 'match', line: g.line, order: g.order, quarter: (lines.find(l => l.key === g.line) || {}).quarter }));
    reqs.filter(r => r.status === 'draft').forEach(r => add({ rank: 2, title: 'Request ready for ' + r.supplier, action: 'Send the request', owner: 'Import manager', by: s.today, ref: 'r' + r.supplier, kind: 'request', supplier: r.supplier, optional: !r.required }));
    return q.sort((a, b) => a.rank - b.rank || (a.ref < b.ref ? -1 : 1));
  }

  const CHECKS = [['complete', 'All reports are in, and every held item for the quarter is settled'], ['scope', 'Commodity codes and countries of origin are right'], ['emissions', 'Emissions values and evidence are right'], ['rate', 'The tax rate and quarter are right'], ['finance', 'I accept the accounting treatment, and that we or our adviser file and pay']];

  function process(s) {
    const inn = intake(s), lines = buildLines(s, inn), om = matchOrders(s, lines), th = thresholds(s, inn, lines, om.orders), prod = products(s, lines, om.byLine), jr = journal(lines), reqs = supplierRequests(s, lines), rev = revision(s), queue = workQueue(s, inn, lines, om, reqs);
    lines.forEach(l => { const o = om.byLine[l.key]; l.order = o ? o.id : ''; l.sku = o ? o.sku : ''; });
    const inS = lines.filter(l => !l.outOfScope), acc = inS.filter(l => l.tax !== null), held = inS.filter(l => l.tax === null), q1 = '2027-Q1';
    const open = om.orders.filter(o => o.openKg), openTax = open.map(o => { const d = s.tables.defaults[o.code8], qr = quarterOf(o.due), rt = (s.tables.rates[s.tables.sector[o.code8.slice(0, 4)]] || {})[qr]; return { id: o.id, sku: o.sku, supplier: o.supplier, due: o.due, kg: o.openKg, value: o.openValue, status: o.status, estimate: d !== undefined && rt ? r2(o.openKg / 1000 * d * rt.value) : null }; });
    const blockers = [...inn.coverage.filter(c => c.quarter === q1 && REPORTS.some(r => c[r] === 'missing')).map(c => c.eori + ' ' + c.period + ' reports'), ...inn.issues.map(i => i.text), ...held.filter(l => l.quarter === q1).map(l => l.name + ': ' + l.holds[0].text), ...lines.filter(l => l.outOfScope && l.holds.length && l.quarter === q1).map(l => l.name + ': ' + l.holds[0].text), ...om.suggestions.filter(g => (lines.find(l => l.key === g.line) || {}).quarter === q1).map(g => g.line.split('|')[1] + ': order match not confirmed')];
    const review = s.review ? { ...s.review, valid: s.review.revision === rev } : null;
    const checks = inn.coverage.length * 3 + inn.rowsRead + lines.length * 3 + inS.length * 6 + om.orders.length + th.back.checks.length + (day(s.today) - day('2027-01-01') + 1);
    return { revision: rev, coverage: inn.coverage, duplicates: inn.duplicates, amended: inn.amended, rowsRead: inn.rowsRead, kept: inn.kept, lines, orders: om.orders, open: openTax, suggestions: om.suggestions, thresholds: th, products: prod, journal: jr, requests: reqs, queue, blockers, review, checks,
      totals: { accepted: r2(sum(acc, l => l.tax)), acceptedQ1RoundedOnce: r2(sum(acc.filter(l => l.quarter === q1), l => l.exact)), acceptedQ1: r2(sum(acc.filter(l => l.quarter === q1), l => l.tax)), heldEstimate: r2(sum(held, l => l.estimate || 0)), heldUnpriced: held.filter(l => l.estimate === undefined).length, acceptedLines: acc.length, heldLines: held.length, value: r2(sum(inS, l => l.value)), openValue: r2(sum(openTax, o => o.value)), openEstimate: r2(sum(openTax, o => o.estimate || 0)), openUnpriced: openTax.filter(o => o.estimate === null).length, filesExpected: inn.coverage.length * 3, filesIn: sum(inn.coverage, c => REPORTS.filter(r => c[r] !== 'missing').length) } };
  }

  function scenario(x) { const t = x.kg / 1000, tax = r2(t * x.intensity * x.rate), duty = r2(x.price * x.dutyPct / 100), before = r2(x.price + x.freight + duty), landed = r2(before + tax), u = landed / x.units; return { tax, duty, before, landed, unit: u, taxUnit: tax / x.units, margin: (x.sell - u) / x.sell, profit: r2(x.sell * x.units - landed), keepProfitPrice: x.sell + tax / x.units }; }

  /* Registration signals are added and never removed. */
  function note(n, p) { const th = p.thresholds; [['past 12 months', th.back.first, 'on'], ['next 30 days', th.forward.first, 'on']].forEach(([test, x, k]) => ['confirmed', 'possible'].forEach(level => { const hit = x[level]; if (hit && !n.signals.some(y => y.test === test && y.level === level && y.date === hit[k])) n.signals.push({ test, level, date: hit[k], seen: n.today, revision: p.revision }); })); }

  /* Every change goes through here. It returns a new state and never alters the old one. */
  function apply(s, act) {
    const n = JSON.parse(JSON.stringify(s)); let text = '', who = 'Automatic';
    if (act.type === 'arrival') { const a = n.arrivals.find(x => x.id === act.id); if (!a || a.done) return s; a.done = true; if (a.files) { n.files.push(...a.files); const last = a.files.map(f => f.receivedAt).sort().pop(); if (last > n.today) n.today = last; } if (a.evidence) Object.assign(n.evidence.find(e => e.id === a.evidence.id), a.evidence); if (a.rate) { n.tables.rates[a.rate.sector][a.rate.quarter] = { value: a.rate.value, sample: a.rate.sample }; } text = a.title; who = a.from; }
    else if (act.type === 'evidence') { const e = n.evidence.find(x => x.id === act.id); if (!e || e.status !== 'received') return s; e.status = act.accept ? 'reviewed' : 'missing'; text = 'Origin proof ' + (act.accept ? 'accepted' : 'rejected') + ' for ' + e.supplier; who = 'Person'; }
    else if (act.type === 'match') { n.decisions.matches[act.line] = act.order; text = 'Order match confirmed: ' + act.line.split('|')[1] + ' to ' + act.order.split('|')[0]; who = 'Person'; }
    else if (act.type === 'eu') { n.decisions.euTreatment = 'charge'; text = 'European goods charged until the exemption becomes law'; who = 'Person'; }
    else if (act.type === 'request') { n.requests[act.supplier] = { on: n.today }; text = 'Request marked as sent to ' + act.supplier + ' (simulated, nothing was sent)'; who = 'Person'; }
    else if (act.type === 'approve') { const p = process(s); if (!s.approvers.includes(act.name) || p.blockers.length || !CHECKS.every(c => act.checks.includes(c[0]))) return s; n.review = { name: act.name, checks: CHECKS.map(c => c[0]), revision: p.revision, on: n.today, total: p.totals.acceptedQ1 }; text = 'Q1 approved by ' + act.name + ', version ' + p.revision; who = 'Person'; }
    else return s;
    const before = process(s), after = process(n); after.today = n.today;
    if (before.review && before.review.valid && after.review && !after.review.valid) text += '. This cancels the approval of version ' + s.review.revision;
    note(n, after);
    n.log.push({ on: n.today, who, text, revision: after.revision, holds: after.totals.heldLines }); return n;
  }
  function init(d) { const n = JSON.parse(JSON.stringify(d)), p = process(n); note(n, p); n.log.push({ on: n.today, who: 'Automatic', text: n.files.length + ' files read and checked', revision: p.revision, holds: p.totals.heldLines }); return n; }
  return { process, apply, init, scenario, revision, sha256, r2, CHECKS, REPORTS, addDays };
});
