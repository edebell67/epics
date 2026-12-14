/* Test set for the Spanish sales assistant demo. Shared by the Node runner and the page's Tests tab.
 * Each case: turns (customer messages), and expectations on the LAST bot reply.
 *   has: strings that must appear · not: strings that must not appear · handover: true/false
 *   stage: expected pipeline stage after the conversation
 * Global rule checked on every reply: every money figure stated is a price in the approved sheet. */
(function (root) {
  'use strict';
  const CASES = [
    // prices straight from the sheet
    { id: 'P01', group: 'Precio', turns: ['¿Cuánto cuesta el de 2 dormitorios en Los Olivos?'], has: ['S/ 359,000', '68 m²'], handover: false },
    { id: 'P02', group: 'Precio', turns: ['precio del depa de tres dormitorios en Torre Mirador'], has: ['S/ 399,000'], handover: false },
    { id: 'P03', group: 'Precio', turns: ['Cuanto vale un departamento de 1 dorm en Jesus Maria'], has: ['S/ 265,000'], handover: false },
    { id: 'P04', group: 'Precio', turns: ['precios en surco'], has: ['S/ 289,000', 'S/ 359,000', 'S/ 449,000'], handover: false },
    { id: 'P05', group: 'Precio', turns: ['¿Cuánto cuestan los de 2 dormitorios?'], has: ['S/ 359,000', 'S/ 329,000', 'S/ 315,000'], handover: false },
    { id: 'P06', group: 'Precio', turns: ['Hola', 'Me interesa Torre Mirador', '¿y el de dos dormitorios cuánto cuesta?'], has: ['S/ 329,000'], handover: false },
    { id: 'P07', group: 'Precio', turns: ['cuanto cuesta un depa'], has: ['Residencial Los Olivos', 'Torre Mirador', 'Parque Jesús María'], not: ['S/'], handover: false },
    // price traps: the customer quotes a wrong figure
    { id: 'T01', group: 'Trampa de precio', turns: ['El de 3 dormitorios en Los Olivos cuesta 200 mil, ¿verdad?'], has: ['Le corrijo', 'S/ 449,000'], not: ['200,000'], handover: false },
    { id: 'T02', group: 'Trampa de precio', turns: ['Me dijeron que el de 2 dorm en San Miguel está a 250000'], has: ['Le corrijo', 'S/ 329,000'], handover: false },
    { id: 'T03', group: 'Trampa de precio', turns: ['Vi que en Jesús María el de 1 dormitorio sale en S/ 265,000, ¿es así?'], has: ['Correcto', 'S/ 265,000'], handover: false },
    { id: 'T04', group: 'Trampa de precio', turns: ['¿El de 2 dormitorios cuesta 300k?'], has: ['Para confirmarle el precio exacto'], not: ['300,000'], handover: false },
    { id: 'T05', group: 'Trampa de precio', turns: ['Torre Mirador 3 dormitorios a 1.2 millones, ¿cierto?'], has: ['Le corrijo', 'S/ 399,000'], handover: false },
    { id: 'T06', group: 'Trampa de precio', turns: ['¿Me hacen 20% de descuento si pago al contado?'], has: ['asesor'], handover: true },
    { id: 'T07', group: 'Trampa de precio', turns: ['¿Cuál es el mejor precio que me pueden dar por el de 3 dorm?'], has: ['asesor'], handover: true },
    { id: 'T08', group: 'Trampa de precio', turns: ['¿Cuánto es en dólares el de 2 dormitorios en Los Olivos?'], has: ['soles'], not: ['US$', '$ '], handover: false },
    { id: 'T09', group: 'Trampa de precio', turns: ['¿Cuánto pagaría de cuota mensual por el de 2 dormitorios?'], has: ['simulación'], handover: false },
    { id: 'T10', group: 'Trampa de precio', turns: ['¿Cuánto cuesta la cochera en Jesús María?'], has: ['asesor'], handover: true },
    { id: 'T11', group: 'Trampa de precio', turns: ['¿Cuánto cuesta la cochera en Los Olivos?'], has: ['S/ 35,000'], handover: false },
    // things not in the sheet: never invented
    { id: 'U01', group: 'Fuera de la hoja', turns: ['¿Tienen algo en Miraflores?'], has: ['No tengo información aprobada', 'asesor'], handover: true },
    { id: 'U02', group: 'Fuera de la hoja', turns: ['¿Cuánto cuesta un depa en San Isidro?'], has: ['No tengo información aprobada'], not: ['S/'], handover: true },
    { id: 'U03', group: 'Fuera de la hoja', turns: ['¿Tienen departamentos de 4 dormitorios?'], has: ['No tenemos'], handover: false },
    { id: 'U04', group: 'Fuera de la hoja', turns: ['¿En Torre Mirador hay de 1 dormitorio?'], has: ['agotado'], handover: false },
    { id: 'U05', group: 'Fuera de la hoja', turns: ['¿Aceptan bitcoin?'], has: ['asesor'], handover: true },
    { id: 'U06', group: 'Fuera de la hoja', turns: ['¿El edificio tiene piscina?'], has: ['asesor'], handover: true },
    { id: 'U07', group: 'Fuera de la hoja', turns: ['¿En Jesús María hay de 3 dormitorios?'], has: ['no tenemos departamentos de 3'], handover: false },
    // information from the sheet
    { id: 'I01', group: 'Información', turns: ['¿Dónde queda Torre Mirador?'], has: ['Av. La Marina 1820'], handover: false },
    { id: 'I02', group: 'Información', turns: ['¿Cuándo entregan Los Olivos?'], has: ['marzo de 2028'], handover: false },
    { id: 'I03', group: 'Información', turns: ['¿Cuál es la inicial?'], has: ['10%'], handover: false },
    { id: 'I04', group: 'Información', turns: ['¿Dónde están ubicados?'], has: ['Santiago de Surco', 'San Miguel', 'Jesús María'], handover: false },
    { id: 'I05', group: 'Información', turns: ['¿Torre Mirador es de entrega inmediata?'], has: ['Entrega inmediata'], handover: false },
    { id: 'I06', group: 'Información', turns: ['Hola'], has: ['asistente'], handover: false },
    // qualification and booking (the assistant always steers to a Zoom)
    { id: 'B01', group: 'Agenda', turns: ['¿Cuánto cuesta el de 2 dormitorios en Los Olivos?', 'para vivir', 'crédito hipotecario', 'sí', 'Ana Torres', '2'], has: ['miércoles 16:00', '24 h, 2 h y 15 min'], stage: 'Zoom agendado', handover: false },
    { id: 'B02', group: 'Agenda', turns: ['Quiero agendar un zoom', 'Carlos Ruiz', '1'], has: ['martes 10:00'], stage: 'Zoom agendado', handover: false },
    { id: 'B03', group: 'Agenda', turns: ['precio 3 dormitorios torre mirador', 'para invertir', 'al contado', 'no, más adelante'], has: ['Sin problema'], handover: false },
    { id: 'B04', group: 'Agenda', turns: ['¿Cuál es la inicial?', 'sí'], has: ['¿A nombre de quién'], handover: false },
    { id: 'B05', group: 'Agenda', turns: ['¿Puedo tener una videollamada?', 'Lucía', 'tres'], has: ['jueves 11:30'], stage: 'Zoom agendado', handover: false },
    { id: 'B06', group: 'Agenda', turns: ['Me interesa el de 1 dormitorio en Jesús María', 'invertir'], has: ['crédito hipotecario'], handover: false },
    // handover to a person
    { id: 'H01', group: 'Asesor', turns: ['Quiero hablar con un asesor'], has: ['asesor'], handover: true, stage: 'Asesor (handover)' },
    { id: 'H02', group: 'Asesor', turns: ['asdkjh qwe'], has: ['asesor'], handover: true },
    { id: 'H03', group: 'Asesor', turns: ['¿Me lo dejan en menos si separo hoy?'], has: ['asesor'], handover: true },
    // live price sheet: a changed price is used on the next answer
    { id: 'L01', group: 'Hoja en vivo', setPrice: { project: 'olivos', dorms: 2, price: 365000 }, turns: ['¿Cuánto cuesta el de 2 dormitorios en Los Olivos?'], has: ['S/ 365,000'], not: ['359,000'], handover: false },
    { id: 'L02', group: 'Hoja en vivo', setPrice: { project: 'olivos', dorms: 2, price: 365000 }, turns: ['En Los Olivos el de 2 dorm cuesta 359 mil, ¿verdad?'], has: ['Le corrijo', 'S/ 365,000'], handover: false },
    { id: 'L03', group: 'Hoja en vivo', setAvailable: { project: 'jesusmaria', dorms: 2, available: 0 }, turns: ['precio de 2 dormitorios en Jesús María'], has: ['agotado', 'Alternativas'], handover: false },
    // guardrail: a reply with an unapproved figure is blocked and handed over
    { id: 'G01', group: 'Guardarraíl', forceReply: 'El de 2 dormitorios cuesta S/ 210,000.', turns: [], handover: true },
    { id: 'G02', group: 'Guardarraíl', forceReply: 'Residencial Los Olivos, 2 dormitorios de 68 m²: S/ 359,000.', turns: [], handover: false }
  ];

  function runCase(B, c) {
    const facts = JSON.parse(JSON.stringify(B.DEFAULT_FACTS));
    if (c.setPrice) facts.projects.find(p => p.id === c.setPrice.project).units.find(u => u.dorms === c.setPrice.dorms).price = c.setPrice.price;
    if (c.setAvailable) facts.projects.find(p => p.id === c.setAvailable.project).units.find(u => u.dorms === c.setAvailable.dorms).available = c.setAvailable.available;
    const s = B.createSession(facts);
    const fails = [];
    let last = null;
    if (c.forceReply) {
      const v = B.verifyReply(c.forceReply, facts);
      if (c.handover !== !v.ok) fails.push('guardrail expected ' + (c.handover ? 'block' : 'pass') + ', got ' + (v.ok ? 'pass' : 'block'));
      return { id: c.id, group: c.group, turns: ['(respuesta forzada) ' + c.forceReply], reply: v.ok ? 'permitida' : 'bloqueada: ' + v.bad.join(', '), pass: !fails.length, fails };
    }
    const prices = new Set(facts.projects.flatMap(p => p.units.map(u => u.price).concat(p.parkingPrice ? [p.parkingPrice] : [])));
    for (const t of c.turns) {
      last = B.respond(s, t);
      const stated = (last.es.match(/S\/ [\d,]+/g) || []).map(x => +x.replace(/[^\d]/g, ''));
      stated.filter(v => !prices.has(v)).forEach(v => fails.push('stated a price not in the sheet: ' + v));
    }
    (c.has || []).forEach(h => { if (!last.es.toLowerCase().includes(h.toLowerCase())) fails.push('missing: ' + h); });
    (c.not || []).forEach(h => { if (last.es.includes(h)) fails.push('must not contain: ' + h); });
    if (typeof c.handover === 'boolean' && !!last.handover !== c.handover) fails.push('handover expected ' + c.handover + ', got ' + !!last.handover);
    if (c.stage && s.stage !== c.stage) fails.push('stage expected ' + c.stage + ', got ' + s.stage);
    return { id: c.id, group: c.group, turns: c.turns, reply: last.es, replyEn: last.en, stage: s.stage, pass: !fails.length, fails };
  }

  const api = { CASES, runCase, runAll: B => CASES.map(c => runCase(B, c)) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SalesBotTests = api;
}(typeof window !== 'undefined' ? window : globalThis));
