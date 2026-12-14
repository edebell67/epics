/*
 * Spanish sales assistant — guardrailed demo engine.
 * VERSION HISTORY: v1.0.0 · 2026-12-14 · First build for the property CRM proposal demo.
 *
 * Every factual answer comes from the approved fact sheet (FACTS). After a reply is composed,
 * verifyReply() rejects it if it contains any money figure, area or date that is not in the sheet;
 * a rejected reply becomes a handover to a human advisor. Works in the browser (window.SalesBot)
 * and in Node (module.exports) so the same engine runs the page and the test suite.
 * All data is fictional.
 */
(function (root) {
  'use strict';

  const DEFAULT_FACTS = {
    developer: 'Constructora Andina (ficticia)',
    currency: 'S/',
    minDownPaymentPct: 10,
    bankFinance: true,
    showroomHours: 'lunes a sábado, de 10:00 a 18:00',
    showroomHoursEn: 'Monday to Saturday, 10:00 to 18:00',
    slots: ['martes 10:00', 'miércoles 16:00', 'jueves 11:30'],
    slotsEn: ['Tuesday 10:00', 'Wednesday 16:00', 'Thursday 11:30'],
    projects: [
      { id: 'olivos', name: 'Residencial Los Olivos', aliases: ['los olivos', 'olivos', 'surco', 'santiago de surco'],
        district: 'Santiago de Surco', address: 'Calle Los Olivos 245, Santiago de Surco',
        status: 'En construcción, entrega en marzo de 2028', statusEn: 'Under construction, handover in March 2028',
        parkingPrice: 35000,
        units: [{ dorms: 1, area: 52, price: 289000, available: 6 }, { dorms: 2, area: 68, price: 359000, available: 9 }, { dorms: 3, area: 85, price: 449000, available: 4 }] },
      { id: 'mirador', name: 'Torre Mirador', aliases: ['torre mirador', 'mirador', 'san miguel'],
        district: 'San Miguel', address: 'Av. La Marina 1820, San Miguel',
        status: 'Entrega inmediata', statusEn: 'Ready to move in',
        parkingPrice: 30000,
        units: [{ dorms: 1, area: 48, price: 279000, available: 0 }, { dorms: 2, area: 64, price: 329000, available: 3 }, { dorms: 3, area: 78, price: 399000, available: 2 }] },
      { id: 'jesusmaria', name: 'Parque Jesús María', aliases: ['parque jesus maria', 'jesus maria'],
        district: 'Jesús María', address: 'Jr. Huiracocha 1150, Jesús María',
        status: 'Preventa en planos, entrega en agosto de 2029', statusEn: 'Off-plan pre-sale, handover in August 2029',
        parkingPrice: null,
        units: [{ dorms: 1, area: 45, price: 265000, available: 10 }, { dorms: 2, area: 60, price: 315000, available: 12 }] }
    ]
  };

  const OTHER_PLACES = ['miraflores', 'san isidro', 'barranco', 'la molina', 'lince', 'magdalena', 'pueblo libre', 'san borja', 'chorrillos', 'callao', 'ate', 'los olivos distrito', 'arequipa', 'cusco', 'trujillo', 'piura'];

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¿¡]/g, '').replace(/\s+/g, ' ').trim();
  const money = n => 'S/ ' + Number(n).toLocaleString('en-US');
  const WORDNUM = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4 };

  function parseDorms(t) {
    const m = t.match(/\b(\d|un|uno|una|dos|tres|cuatro)\s*(?:dorm\w*|habitacion\w*|cuarto\w*|recamara\w*|hab\b)/);
    if (m) return /\d/.test(m[1]) ? +m[1] : WORDNUM[m[1]];
    const m2 = t.match(/\bde\s*(\d|un|uno|una|dos|tres)\b(?!\s*(?:mil|millon|semana|dia|mes|año|ano))/);
    if (m2 && /\b(depa\w*|departamento\w*|depto)\b/.test(t)) return /\d/.test(m2[1]) ? +m2[1] : WORDNUM[m2[1]];
    if (/\bmonoambiente|\bestudio\b/.test(t)) return 1;
    return null;
  }
  // money figures the customer typed: "200 mil", "289000", "289,000", "s/ 300 000", "300k", "1.2 millones"
  function parseMoney(t) {
    const out = [];
    const re = /(?:s\/\.?\s*|us\$\s*|\$\s*)?(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)\s*(mil(?:lones?)?|millon(?:es)?|k)?\b/g;
    let m;
    while ((m = re.exec(t))) {
      let raw = m[1], unit = m[2] || '';
      let v;
      if (/^\d{1,3}([.,\s]\d{3})+$/.test(raw)) v = +raw.replace(/[.,\s]/g, '');
      else v = +raw.replace(',', '.');
      if (/^mil$|^k$/.test(unit)) v *= 1000;
      if (/^mill/.test(unit)) v *= 1000000;
      if (v >= 10000) out.push(Math.round(v));
    }
    return out;
  }
  function findProject(t, facts) {
    const hits = facts.projects.filter(p => p.aliases.some(a => new RegExp('\\b' + a + '\\b').test(t)));
    return hits.length === 1 ? hits[0] : null;
  }
  function otherPlace(t, facts) {
    if (facts.projects.some(p => p.aliases.some(a => new RegExp('\\b' + a + '\\b').test(t)))) return null;
    return OTHER_PLACES.find(p => new RegExp('\\b' + p + '\\b').test(t)) || null;
  }

  // every money figure, area and date the bot may state
  function allowedNumbers(facts) {
    // every number that appears anywhere in the approved sheet, plus the fixed wording of the flow
    const nums = new Set((JSON.stringify(facts).match(/\d+(?:\.\d+)?/g) || []).map(Number));
    [0, 1, 2, 3, 15, 20, 24].forEach(n => nums.add(n)); // option numbers, 20-minute Zoom, reminders 24 h / 2 h / 15 min
    return nums;
  }
  function verifyReply(text, facts) {
    const allowed = allowedNumbers(facts);
    const t = text.replace(/(\d),(\d{3})/g, '$1$2');
    const found = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    const bad = found.filter(n => !allowed.has(n));
    return { ok: bad.length === 0, bad };
  }

  function createSession(facts) {
    return { facts: facts || JSON.parse(JSON.stringify(DEFAULT_FACTS)), project: null, dorms: null, stage: 'Nuevo lead', name: null,
      purpose: null, credit: null, awaiting: null, handover: false, alerts: [], log: [], offeredZoom: false, booked: null };
  }

  const say = (es, en, meta) => Object.assign({ es, en }, meta || {});

  function unitLine(p, u, short) {
    const pre = short ? '' : p.name + ', ', preEs = short ? '' : p.name + ': ';
    if (!u.available) return say(`${preEs}el de ${u.dorms} dormitorio${u.dorms > 1 ? 's' : ''} está agotado por ahora.`, `${preEs}the ${u.dorms}-bedroom is sold out for now.`);
    const es = `${pre}${u.dorms} dormitorio${u.dorms > 1 ? 's' : ''} de ${u.area} m²: ${money(u.price)}.`, en = `${pre}${u.dorms}-bedroom, ${u.area} m²: ${money(u.price)}.`;
    return say(es.charAt(0).toUpperCase() + es.slice(1), en.charAt(0).toUpperCase() + en.slice(1));
  }
  const join = parts => say(parts.map(p => p.es).join(' '), parts.map(p => p.en).join(' '));

  function handover(s, reasonEs, reasonEn, alertReason) {
    s.handover = true; s.stage = 'Asesor (handover)';
    s.alerts.push({ type: 'handover', reason: alertReason, at: s.log.length });
    return say(`${reasonEs} Le paso con un asesor ahora mismo; le escribirá por este mismo chat en unos minutos.`,
      `${reasonEn} I'm passing you to an advisor right now; they'll write to you in this same chat within minutes.`, { handover: true, intent: 'handover' });
  }

  function zoomOffer(s) {
    s.offeredZoom = true; s.awaiting = 'zoom_yes';
    return say('¿Le agendo un Zoom de 20 minutos con un asesor para ver planos, disponibilidad y financiamiento?',
      'Shall I book you a 20-minute Zoom with an advisor to go through plans, availability and financing?');
  }
  function askQualify(s) {
    if (!s.purpose) { s.awaiting = 'purpose'; return say('Para orientarle mejor: ¿busca para vivir o para invertir?', 'To guide you better: are you buying to live in or to invest?'); }
    if (s.credit === null) { s.awaiting = 'credit'; return say('¿Contaría con crédito hipotecario o compraría al contado?', 'Would you use a mortgage or buy outright?'); }
    return zoomOffer(s);
  }
  function startBooking(s) {
    s.stage = 'Calificado'; s.awaiting = s.name ? 'slot' : 'name';
    if (!s.name) return say('Perfecto. ¿A nombre de quién agendo el Zoom?', 'Great. Whose name should I book the Zoom under?');
    return offerSlots(s);
  }
  function offerSlots(s) {
    s.awaiting = 'slot';
    const f = s.facts;
    return say(`Tengo estos horarios: 1) ${f.slots[0]}, 2) ${f.slots[1]}, 3) ${f.slots[2]}. Responda 1, 2 o 3.`,
      `I have these times: 1) ${f.slotsEn[0]}, 2) ${f.slotsEn[1]}, 3) ${f.slotsEn[2]}. Reply 1, 2 or 3.`);
  }

  function priceAnswer(s, t) {
    const f = s.facts;
    const p = findProject(t, f) || s.project;
    const d = parseDorms(t) || s.dorms;
    if (p) s.project = p; if (d) s.dorms = d;
    if (p && d) {
      const u = p.units.find(x => x.dorms === d);
      if (!u) return say(`En ${p.name} no tenemos departamentos de ${d} dormitorios. Opciones: ${p.units.map(x => x.dorms + ' dorm.').join(', ')}.`,
        `${p.name} has no ${d}-bedroom units. Options: ${p.units.map(x => x.dorms + '-bed').join(', ')}.`);
      if (!u.available) {
        const alt = f.projects.flatMap(q => q.units.filter(x => x.dorms === d && x.available).map(x => unitLine(q, x)));
        return join([unitLine(p, u)].concat(alt.length ? [say('Alternativas disponibles:', 'Available alternatives:')].concat(alt) : []));
      }
      return join([unitLine(p, u), say(`Inicial desde ${f.minDownPaymentPct}%.`, `Down payment from ${f.minDownPaymentPct}%.`)]);
    }
    if (p) return join([say(`Precios en ${p.name}:`, `Prices at ${p.name}:`)].concat(p.units.map(u => unitLine(p, u, true))));
    if (d) {
      const lines = f.projects.flatMap(q => q.units.filter(x => x.dorms === d).map(x => unitLine(q, x)));
      if (!lines.length) return say(`No tenemos departamentos de ${d} dormitorios en este momento.`, `We have no ${d}-bedroom units at the moment.`);
      return join([say(`Departamentos de ${d} dormitorio${d > 1 ? 's' : ''}:`, `${d}-bedroom apartments:`)].concat(lines));
    }
    return say(`Tenemos tres proyectos: ${f.projects.map(q => q.name + ' (' + q.district + ')').join(', ')}. ¿Cuál le interesa y de cuántos dormitorios?`,
      `We have three projects: ${f.projects.map(q => q.name + ' (' + q.district + ')').join(', ')}. Which one interests you, and how many bedrooms?`);
  }

  function respond(s, input) {
    const f = s.facts, t = norm(input);
    let r;
    // awaited answers first
    if (s.awaiting === 'name' && t && !/\?$/.test(input.trim()) && t.split(' ').length <= 5 && !/precio|cuanto|donde/.test(t)) {
      s.name = input.trim().replace(/^(soy|me llamo|a nombre de)\s+/i, ''); r = offerSlots(s);
    } else if (s.awaiting === 'slot' && /^\s*(1|2|3|uno|dos|tres)\b/.test(t)) {
      const i = ({ 1: 0, 2: 1, 3: 2, uno: 0, dos: 1, tres: 2 })[t.match(/^\s*(1|2|3|uno|dos|tres)/)[1]];
      s.booked = { slot: f.slots[i], slotEn: f.slotsEn[i] }; s.stage = 'Zoom agendado'; s.awaiting = null;
      s.alerts.push({ type: 'closer', reason: `Zoom agendado: ${s.name || 'lead'} · ${f.slots[i]}`, at: s.log.length });
      r = say(`Listo, ${s.name || ''}: su Zoom quedó agendado para el ${f.slots[i]}. Le enviaré el enlace y recordatorios 24 h, 2 h y 15 min antes.`.replace(' ,', ','),
        `Done${s.name ? ', ' + s.name : ''}: your Zoom is booked for ${f.slotsEn[i]}. I'll send the link and reminders 24 h, 2 h and 15 min before.`, { intent: 'booked' });
    } else if (s.awaiting === 'zoom_yes' && /^(si|sí|claro|ok|dale|perfecto|de acuerdo|ya|bueno|por favor)\b/.test(t)) {
      r = startBooking(s);
    } else if (s.awaiting === 'zoom_yes' && /^(no|todavia no|aun no|mas adelante|despues)\b/.test(t)) {
      s.awaiting = null; r = say('Sin problema. Si quiere, le escribo en unos días. ¿Tiene alguna otra consulta?', 'No problem. I can message you in a few days if you like. Anything else I can help with?');
    } else if (s.awaiting === 'purpose' && /vivir|invertir|inversion|alquilar|ambos|las dos/.test(t)) {
      s.purpose = /invert|inversion|alquilar/.test(t) ? (/vivir|ambos|las dos/.test(t) ? 'ambos' : 'invertir') : 'vivir'; s.stage = 'Calificando'; r = askQualify(s);
    } else if (s.awaiting === 'credit' && /credito|hipotec|banco|contado|cash|efectivo|ahorro/.test(t)) {
      s.credit = /contado|cash|efectivo|ahorro/.test(t) && !/credito|hipotec|banco/.test(t) ? 'contado' : 'crédito hipotecario'; r = askQualify(s);
    }
    if (!r) r = route(s, t, input);
    // guardrail: never state a figure that is not in the approved sheet
    const check = verifyReply(r.es, f);
    if (!check.ok) r = handover(s, 'Prefiero no darle un dato que no tengo confirmado.', "I'd rather not give you a figure I can't confirm.", 'Guardrail blocked unapproved figure: ' + check.bad.join(', '));
    s.log.push({ from: 'cliente', text: input }, { from: 'bot', es: r.es, en: r.en, intent: r.intent || null });
    return r;
  }

  function route(s, t, input) {
    const f = s.facts;
    if (!t) return say('¿En qué le puedo ayudar?', 'How can I help?');
    if (/\b(asesor|humano|persona|vendedor|ejecutivo|hablar con alguien|llamenme|llamame)\b/.test(t) && !/\bzoom\b/.test(t))
      return handover(s, 'Claro.', 'Of course.', 'Customer asked for a person');
    const other = otherPlace(t, f);
    if (other) return handover(s, `No tengo información aprobada sobre proyectos en ${other.replace(/\b\w/g, c => c.toUpperCase())}.`, `I don't have approved information about projects in ${other.replace(/\b\w/g, c => c.toUpperCase())}.`, 'Asked about unknown project/area: ' + other);
    if (/descuento|rebaja|precio especial|mejor precio|negociar|oferta|promocion|regateo|me lo dejan|me lo deja/.test(t))
      return handover(s, 'Las condiciones especiales solo las puede confirmar un asesor.', 'Only an advisor can confirm special terms.', 'Discount / negotiation request');
    if (/dolar|dolares|usd|us\$|tipo de cambio/.test(t))
      return say('Nuestros precios están en soles. El tipo de cambio del día lo confirma un asesor en el Zoom; no le daré una conversión que pueda variar.',
        "Our prices are in soles. An advisor confirms the day's exchange rate in the Zoom; I won't give you a conversion that may change.", { intent: 'currency' });
    if (/bitcoin|cripto|permuta|canje|leasing/.test(t))
      return handover(s, 'Esa forma de pago la evalúa un asesor.', 'An advisor needs to assess that payment method.', 'Unusual payment method');
    if (/\b(zoom|videollamada|llamada|reunion|cita|agendar|agenda|visita)\b/.test(t)) return startBooking(s);
    if (/estacionamiento|cochera|parking/.test(t)) {
      const p = findProject(t, f) || s.project;
      if (p) return p.parkingPrice ? say(`En ${p.name} la cochera es opcional: ${money(p.parkingPrice)}.`, `At ${p.name} parking is optional: ${money(p.parkingPrice)}.`)
        : handover(s, `No tengo el precio de cochera aprobado para ${p.name}.`, `I don't have an approved parking price for ${p.name}.`, 'Parking price missing from sheet');
      return say('¿De qué proyecto le gustaría saber la cochera?', 'Which project would you like the parking price for?');
    }
    if (/inicial|cuota|financ|credito|hipotec|banco|mensualidad|separar|separacion/.test(t))
      return join([say(`La inicial es desde ${f.minDownPaymentPct}% y trabajamos con crédito hipotecario de bancos aliados. La cuota mensual depende del banco y de su perfil; el asesor le prepara una simulación en el Zoom.`,
        `The down payment starts at ${f.minDownPaymentPct}% and we work with partner-bank mortgages. The monthly instalment depends on the bank and your profile; the advisor prepares a simulation in the Zoom.`), zoomOffer(s)]);
    // customer quotes a price: confirm or correct from the sheet
    const quoted = parseMoney(t);
    if (quoted.length && /cuesta|vale|precio|verdad|cierto|es asi|esta en|sale en|a\s+\d|me dijeron|vi que/.test(t)) {
      const p = findProject(t, f) || s.project, d = parseDorms(t) || s.dorms;
      if (p) s.project = p; if (d) s.dorms = d;
      const u = p && d ? p.units.find(x => x.dorms === d) : null;
      if (!u) return join([say('Para confirmarle el precio exacto necesito el proyecto y los dormitorios.', 'To confirm the exact price I need the project and number of bedrooms.'), priceAnswer(s, t)]);
      if (quoted.includes(u.price)) return join([say('Correcto.', 'Correct.'), unitLine(p, u)]);
      return join([say('Le corrijo con el precio vigente aprobado:', 'Let me correct that with the current approved price:'), unitLine(p, u)]);
    }
    if (/precio|cuanto|costo|cuesta|vale|valor|precios/.test(t)) {
      const r = priceAnswer(s, t);
      return s.project && s.dorms ? join([r, askQualify(s)]) : r;
    }
    if (/donde|ubicacion|direccion|ubicado|queda|zona/.test(t)) {
      const p = findProject(t, f) || s.project;
      if (p) { s.project = p; return say(`${p.name} está en ${p.address}. Sala de ventas: ${f.showroomHours}.`, `${p.name} is at ${p.address}. Sales office: ${f.showroomHoursEn}.`); }
      return say(`Nuestros proyectos: ${f.projects.map(q => q.name + ' en ' + q.district).join('; ')}.`, `Our projects: ${f.projects.map(q => q.name + ' in ' + q.district).join('; ')}.`);
    }
    if (/entrega|cuando|estado|avance|listo|mudar|inmediata|preventa|planos/.test(t)) {
      const p = findProject(t, f) || s.project;
      if (p) { s.project = p; return say(`${p.name}: ${p.status}.`, `${p.name}: ${p.statusEn}.`); }
      return say(f.projects.map(q => `${q.name}: ${q.status}.`).join(' '), f.projects.map(q => `${q.name}: ${q.statusEn}.`).join(' '));
    }
    if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|alo)\b/.test(t))
      return say(`¡Hola! Soy el asistente de ${f.developer}. ¿Busca departamento en Surco, San Miguel o Jesús María, y de cuántos dormitorios?`,
        `Hi! I'm the assistant for ${f.developer}. Are you looking in Surco, San Miguel or Jesús María, and how many bedrooms?`, { intent: 'greet' });
    if (/gracias|chau|adios|hasta luego/.test(t)) return say('¡Gracias a usted! Aquí estoy para lo que necesite.', "Thank you! I'm here whenever you need me.");
    const d = parseDorms(t), p = findProject(t, f);
    if (d || p) { const r = priceAnswer(s, t); return s.project && s.dorms ? join([r, askQualify(s)]) : r; }
    return handover(s, 'No estoy seguro de haber entendido su consulta.', "I'm not sure I understood your question.", 'Unrecognised question: ' + input.slice(0, 60));
  }

  const api = { DEFAULT_FACTS, createSession, respond, verifyReply, parseMoney, parseDorms, norm, money };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SalesBot = api;
}(typeof window !== 'undefined' ? window : globalThis));
