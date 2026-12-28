/* Made-up sample data. No real company, supplier, EORI, order or declaration. */
(function (root, make) { const d = make(); if (typeof module === 'object') module.exports = d; else root.CBAM_DATA = d; })(typeof self !== 'undefined' ? self : this, function () {
  const A = 'DEMO-EORI-A', B = 'DEMO-EORI-B';
  const periods = [
    { id: '2027-01', from: '2027-01-01', to: '2027-01-31', quarter: '2027-Q1' },
    { id: '2027-02', from: '2027-02-01', to: '2027-02-28', quarter: '2027-Q1' },
    { id: '2027-03', from: '2027-03-01', to: '2027-03-31', quarter: '2027-Q1' },
    { id: '2027-04a', from: '2027-04-01', to: '2027-04-08', quarter: '2027-Q2' }
  ];
  const item = (e, n, date, eori, code, origin, dispatch, kg, value, ref, desc, consignor) => ({ 'Importer EORI': eori, 'Entry Identifier': e, 'Item Number': n, 'Acceptance Date': date, 'Commodity Code': code, 'Country of Origin': origin, 'Country of Dispatch': dispatch, 'Net Mass': kg, 'Customs Value': value, 'Trader Reference': ref, 'Goods Description': desc, 'Consignor': consignor });
  const head = (e, date, eori, count, value) => ({ 'Importer EORI': eori, 'Entry Identifier': e, 'Acceptance Date': date, 'Item Count': count, 'Customs Value': value });
  const tax = (e, n, date, eori, duty) => ({ 'Importer EORI': eori, 'Entry Identifier': e, 'Item Number': n, 'Acceptance Date': date, 'Tax Type': 'A00 (sample duty)', 'Tax Amount': duty });
  const S1 = 'Sample Fastline (CN)', S2 = 'Sample Boltworks (TW)', S3 = 'Sample Threadco (IN)', S4 = 'Sample Schrauben (DE)';
  const e = n => 'DEMO-27-000' + n;
  const f = (id, report, eori, period, receivedAt, rows, nil) => ({ id, report, eori, period, receivedAt, rows, nil: !!nil });
  const feb4 = [item(e(4), 1, '2027-02-18', A, '7318159500', 'CN', 'CN', 6000, 10800, 'PO-104', 'M12 hex bolts', S1), item(e(4), 2, '2027-02-18', A, '8207909100', 'CN', 'CN', 150, 3900, 'PO-104T', 'Drill bits', S1)];
  const files = [
    f('F01', 'item', A, '2027-01', '2027-02-03', [item(e(1), 1, '2027-01-14', A, '7318159500', 'CN', 'CN', 8200, 14760, 'PO-101', 'M12 hex bolts', S1), item(e(1), 2, '2027-01-14', A, '7318169200', 'CN', 'CN', 2400, 5280, 'PO-101', 'M10 nuts', S1)]),
    f('F02', 'header', A, '2027-01', '2027-02-03', [head(e(1), '2027-01-14', A, 2, 20040)]),
    f('F03', 'tax', A, '2027-01', '2027-02-03', [tax(e(1), 1, '2027-01-14', A, 546.12), tax(e(1), 2, '2027-01-14', A, 195.36)]),
    f('F04', 'item', B, '2027-01', '2027-02-03', [item(e(2), 1, '2027-01-26', B, '7318129000', 'TW', 'NL', 3100, 9610, 'PO-102', 'Wood screws', S2)]),
    f('F05', 'header', B, '2027-01', '2027-02-03', [head(e(2), '2027-01-26', B, 1, 9610)]),
    f('F06', 'tax', B, '2027-01', '2027-02-03', [tax(e(2), 1, '2027-01-26', B, 355.57)]),
    f('F07', 'item', A, '2027-02', '2027-03-03', [item(e(3), 1, '2027-02-09', A, '7318154800', 'IN', 'IN', 5600, 12320, 'PO-103', 'M16 studs', S3), ...feb4]),
    f('F08', 'item', A, '2027-02', '2027-03-04', feb4.map(r => ({ ...r }))),
    f('F09', 'header', A, '2027-02', '2027-03-03', [head(e(3), '2027-02-09', A, 1, 12320), head(e(4), '2027-02-18', A, 2, 14700)]),
    f('F10', 'item', A, '2027-03', '2027-04-03', [item(e(6), 1, '2027-03-16', A, '7318159500', 'CN', 'CN', 7050, 13500, 'PO-106', 'M12 hex bolts', S1), item(e(7), 1, '2027-03-25', A, '7318149900', 'TW', 'TW', 900, 3150, 'PO-170', 'Small screws', S2)]),
    f('F11', 'header', A, '2027-03', '2027-04-03', [head(e(6), '2027-03-16', A, 1, 13500), head(e(7), '2027-03-25', A, 1, 3150)]),
    f('F12', 'tax', A, '2027-03', '2027-04-03', [tax(e(6), 1, '2027-03-16', A, 499.5), tax(e(7), 1, '2027-03-25', A, 116.55)]),
    f('F13', 'item', B, '2027-03', '2027-04-03', [item(e(5), 1, '2027-03-04', B, '7318220000', 'DE', 'DE', 1900, 6460, 'PO-105', 'M12 washers', S4)]),
    f('F14', 'header', B, '2027-03', '2027-04-03', [head(e(5), '2027-03-04', B, 1, 6640)]),
    f('F15', 'tax', B, '2027-03', '2027-04-03', [tax(e(5), 1, '2027-03-04', B, 0)]),
    f('F16', 'item', A, '2027-04a', '2027-04-10', [item(e(8), 1, '2027-04-06', A, '7318159500', 'CN', 'CN', 5000, 9250, 'PO-108', 'M12 hex bolts', S1)]),
    f('F17', 'header', A, '2027-04a', '2027-04-10', [head(e(8), '2027-04-06', A, 1, 9250)]),
    f('F18', 'tax', A, '2027-04a', '2027-04-10', [tax(e(8), 1, '2027-04-06', A, 342.25)]),
    f('F19', 'item', B, '2027-04a', '2027-04-10', [], true), f('F20', 'header', B, '2027-04a', '2027-04-10', [], true), f('F21', 'tax', B, '2027-04a', '2027-04-10', [], true)
  ];
  const po = (id, placed, expected, supplier, sku, code8, kg, value, units, freight) => ({ id, placed, expected, supplier, sku, code8, kg, value, units, freight });
  const orders = [
    po('PO-101', '2026-12-10', '2027-01-14', S1, 'HB-M12', '73181595', 8200, 14760, 41000, 820), po('PO-101', '2026-12-10', '2027-01-14', S1, 'NUT-M10', '73181692', 2400, 5280, 120000, 240),
    po('PO-102', '2026-12-18', '2027-01-26', S2, 'WS-5X80', '73181290', 3100, 9610, 62000, 340), po('PO-103', '2027-01-08', '2027-02-09', S3, 'ST-M16', '73181548', 5600, 12320, 11200, 610),
    { ...po('PO-104', '2027-01-20', '2027-02-18', S1, 'HB-M12', '73181595', 8000, 14400, 40000, 800), balanceExpected: '2027-04-20' },
    po('PO-105', '2027-02-01', '2027-03-04', S4, 'WSH-M12', '73182200', 1900, 6460, 95000, 150), po('PO-106', '2027-02-10', '2027-03-16', S1, 'HB-M12', '73181595', 7500, 13500, 37500, 750),
    po('PO-107', '2027-02-15', '2027-03-25', S2, 'SCR-4', '73181595', 900, 3150, 63000, 110), po('PO-108', '2027-03-05', '2027-04-06', S1, 'HB-M12', '73181595', 5000, 9250, 25000, 500),
    po('PO-109', '2027-04-02', '2027-04-28', S1, 'HB-M12', '73181595', 12000, 21600, 60000, 1200), po('PO-110', '2027-03-30', '2027-05-05', S3, 'ST-M16', '73181548', 14000, 30800, 28000, 1500)
  ];
  const D = 'https://www.gov.uk/government/publications/check-the-default-values-for-the-carbon-border-adjustment-mechanism-cbam/iron-and-steel-default-values';
  return {
    company: 'Sample Fixings Ltd (made up)', sameImporter: true, supplierCountry: { [S1]: 'CN', [S2]: 'TW', [S3]: 'IN', [S4]: 'DE' }, today: '2027-04-10', eoris: [A, B], periods, files, orders,
    tables: {
      version: 'HMRC tables read 28 December 2026',
      defaults: { '73181595': 5.584, '73181548': 6.77, '73181290': 2.968, '73181692': 4.431, '73182200': 4.973 },
      defaultsSource: D, sector: { '7318': 'iron and steel' },
      rates: { 'iron and steel': { '2027-Q1': { value: 10.33, sample: false } } }, ratesSource: 'https://www.gov.uk/guidance/rates-for-the-carbon-border-adjustment-mechanism-cbam',
      outOfScope: { '82079091': 'Sample importer confirmed: drill bits are not on the CBAM goods list' }, threshold: 50000
    },
    euOrigins: ['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE','NO','IS','LI','CH'],
    packing: { 'DEMO-EORI-A|DEMO-27-0006/1': 7500 },
    evidence: [
      { id: 'E1', kind: 'origin', supplier: S1, status: 'reviewed', ref: 'Sample mill certificate' }, { id: 'E2', kind: 'origin', supplier: S2, status: 'reviewed', ref: 'Sample origin statement' },
      { id: 'E3', kind: 'origin', supplier: S3, status: 'missing', ref: '' }, { id: 'E4', kind: 'origin', supplier: S4, status: 'reviewed', ref: 'Sample origin statement' },
      { id: 'E5', kind: 'emissions', supplier: S1, line: 'DEMO-EORI-A|DEMO-27-0006/1', status: 'unverified', value: 3.9, ref: 'Sample supplier figure, no verification report' }
    ],
    suppliers: { [S1]: { contact: 'sales contact (sample)', site: 'Sample works 1' }, [S2]: { contact: 'export desk (sample)', site: 'Sample works 2' }, [S3]: { contact: 'quality team (sample)', site: 'Not stated' }, [S4]: { contact: 'sales office (sample)', site: 'Sample works 4' } },
    prices: { 'HB-M12': 0.52, 'NUT-M10': 0.065, 'WS-5X80': 0.24, 'ST-M16': 1.55, 'WSH-M12': 0.1, 'SCR-4': 0.08 },
    approvers: ['Sample Finance Director', 'Sample Import Manager'],
    decisions: { matches: {}, euTreatment: null }, requests: {}, review: null, signals: [], log: [],
    scenarios: [
      { id: 'S1', name: 'Current supplier', supplier: S1, country: 'CN', code8: '73181595', date: '2027-05-20', kg: 12000, units: 60000, price: 21600, freight: 1200, dutyPct: 3.7, sell: 0.52, intensity: 5.584, basis: 'Official default', rate: 10.33 },
      { id: 'S2', name: 'Lower-carbon supplier', supplier: 'Sample alternative', country: 'TR', code8: '73181595', date: '2027-05-20', kg: 12000, units: 60000, price: 22900, freight: 1000, dutyPct: 3.7, sell: 0.52, intensity: 2.4, basis: 'Assumption: only valid with a verified report', rate: 10.33 }
    ],
    /* Things that arrive from outside. In a real app these come from connected sources. */
    arrivals: [
      { id: 'feb_tax', from: 'HMRC download', title: 'February tax report arrives', files: [f('F22', 'tax', A, '2027-02', '2027-04-10', [tax(e(3), 1, '2027-02-09', A, 455.84), tax(e(4), 1, '2027-02-18', A, 399.6), tax(e(4), 2, '2027-02-18', A, 105.3)])] },
      { id: 'feb_nil', from: 'HMRC download', title: 'February reports for the second EORI arrive with no imports', files: ['item', 'header', 'tax'].map((r, i) => f('F2' + (3 + i), r, B, '2027-02', '2027-04-10', [], true)) },
      { id: 'mar_fix', from: 'HMRC download', title: 'Corrected March declarations arrive', files: [
        f('F26', 'item', A, '2027-03', '2027-04-11', [item(e(6), 1, '2027-03-16', A, '7318159500', 'CN', 'CN', 7500, 13500, 'PO-106', 'M12 hex bolts', S1), item(e(7), 1, '2027-03-25', A, '7318159500', 'TW', 'TW', 900, 3150, 'PO-170', 'Small screws', S2)]),
        f('F27', 'header', B, '2027-03', '2027-04-11', [head(e(5), '2027-03-04', B, 1, 6460)])] },
      { id: 'origin_reply', from: 'Supplier', title: 'Sample Threadco sends its origin proof', evidence: { id: 'E3', status: 'received', ref: 'Sample mill certificate, heat no. 0000' } },
      { id: 'q2_rate', from: 'Rate table', title: 'New quarter rate loaded (sample figure)', rate: { sector: 'iron and steel', quarter: '2027-Q2', value: 10.9, sample: true } },
      { id: 'late', from: 'HMRC download', title: 'A January weight is corrected late', files: [f('F28', 'item', B, '2027-01', '2027-04-12', [item(e(2), 1, '2027-01-26', B, '7318129000', 'TW', 'NL', 3300, 9610, 'PO-102', 'Wood screws', S2)])] }
    ]
  };
});
