import { config } from "../config.js";
import { pool } from "../db.js";

function ensureEnviaReady() {
  if (!config.envia.enabled) throw new Error("ENVIA_ENABLED no está activo. Actívalo en Railway para usar Envia.com.");
  if (!config.envia.apiToken) throw new Error("Falta ENVIA_API_TOKEN en Railway.");
}

async function fetchOrder(orderId) {
  const [rows] = await pool.query(`
    SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
           c.street AS customer_street, c.address_line AS customer_address_line, c.postal_code AS customer_postal_code,
           s.name AS shipping_method_name, s.provider_type AS shipping_provider_type
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN shipping_methods s ON s.id=o.shipping_method_id
    WHERE o.id=? LIMIT 1
  `, [orderId]);
  if (!rows.length) throw new Error("Pedido no encontrado.");
  return rows[0];
}

function validateOrderForGuide(order) {
  const missing = [];
  if (!order.customer_name) missing.push("cliente");
  if (!order.customer_phone) missing.push("teléfono del cliente");
  if (!order.customer_postal_code) missing.push("código postal del cliente");
  if (!order.customer_street) missing.push("calle del cliente");
  if (missing.length) throw new Error(`Faltan datos para generar guía: ${missing.join(", ")}.`);
}



async function ensureShippingBoxesTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shipping_boxes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL,
      description TEXT NULL,
      length_cm DECIMAL(10,2) NOT NULL DEFAULT 0,
      width_cm DECIMAL(10,2) NOT NULL DEFAULT 0,
      height_cm DECIMAL(10,2) NOT NULL DEFAULT 0,
      empty_weight_kg DECIMAL(10,3) NOT NULL DEFAULT 0,
      max_weight_kg DECIMAL(10,3) NULL,
      package_type VARCHAR(60) NOT NULL DEFAULT 'box',
      is_default TINYINT(1) NOT NULL DEFAULT 0,
      active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_shipping_boxes_active (active),
      INDEX idx_shipping_boxes_default (is_default)
    )
  `);
}

function normalizeBox(row = {}) {
  return {
    id: row.id,
    name: row.name || '',
    description: row.description || '',
    length_cm: Number(row.length_cm || 0),
    width_cm: Number(row.width_cm || 0),
    height_cm: Number(row.height_cm || 0),
    empty_weight_kg: Number(row.empty_weight_kg || 0),
    max_weight_kg: row.max_weight_kg == null ? null : Number(row.max_weight_kg || 0),
    package_type: row.package_type || 'box',
    is_default: Boolean(row.is_default),
    active: Boolean(row.active),
    // aliases para compatibilidad con el modal de guía anterior
    length: Number(row.length_cm || 0),
    width: Number(row.width_cm || 0),
    height: Number(row.height_cm || 0),
    weight: Number(row.empty_weight_kg || 0),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export async function listShippingBoxes({ includeInactive = false } = {}) {
  await ensureShippingBoxesTable();
  const [rows] = await pool.query(`
    SELECT * FROM shipping_boxes
    ${includeInactive ? '' : 'WHERE active=1'}
    ORDER BY is_default DESC, active DESC, name ASC, id DESC
  `);
  return rows.map(normalizeBox);
}

export async function createShippingBox(input = {}) {
  await ensureShippingBoxesTable();
  const name = String(input.name || '').trim();
  if (!name) throw new Error('El nombre de la caja es obligatorio.');
  const length = Number(input.length_cm ?? input.length ?? 0);
  const width = Number(input.width_cm ?? input.width ?? 0);
  const height = Number(input.height_cm ?? input.height ?? 0);
  const weight = Number(input.empty_weight_kg ?? input.weight ?? 0);
  if (!(length > 0) || !(width > 0) || !(height > 0)) throw new Error('Largo, ancho y alto deben ser mayores a 0.');
  if (!(weight >= 0)) throw new Error('El peso vacío debe ser 0 o mayor.');
  const isDefault = input.is_default === true || input.is_default === 1 || input.is_default === '1';
  if (isDefault) await pool.query('UPDATE shipping_boxes SET is_default=0');
  const [result] = await pool.query(`
    INSERT INTO shipping_boxes (name, description, length_cm, width_cm, height_cm, empty_weight_kg, max_weight_kg, package_type, is_default, active)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `, [
    name,
    input.description || null,
    length,
    width,
    height,
    weight,
    input.max_weight_kg === '' || input.max_weight_kg == null ? null : Number(input.max_weight_kg || 0),
    input.package_type || 'box',
    isDefault ? 1 : 0,
    input.active === false || input.active === 0 || input.active === '0' ? 0 : 1
  ]);
  const [rows] = await pool.query('SELECT * FROM shipping_boxes WHERE id=? LIMIT 1', [result.insertId]);
  return normalizeBox(rows[0]);
}

export async function updateShippingBox(id, input = {}) {
  await ensureShippingBoxesTable();
  const boxId = Number(id);
  if (!boxId) throw new Error('Caja inválida.');
  const name = String(input.name || '').trim();
  if (!name) throw new Error('El nombre de la caja es obligatorio.');
  const length = Number(input.length_cm ?? input.length ?? 0);
  const width = Number(input.width_cm ?? input.width ?? 0);
  const height = Number(input.height_cm ?? input.height ?? 0);
  const weight = Number(input.empty_weight_kg ?? input.weight ?? 0);
  if (!(length > 0) || !(width > 0) || !(height > 0)) throw new Error('Largo, ancho y alto deben ser mayores a 0.');
  if (!(weight >= 0)) throw new Error('El peso vacío debe ser 0 o mayor.');
  const isDefault = input.is_default === true || input.is_default === 1 || input.is_default === '1';
  if (isDefault) await pool.query('UPDATE shipping_boxes SET is_default=0 WHERE id<>?', [boxId]);
  await pool.query(`
    UPDATE shipping_boxes
    SET name=?, description=?, length_cm=?, width_cm=?, height_cm=?, empty_weight_kg=?, max_weight_kg=?, package_type=?, is_default=?, active=?
    WHERE id=?
  `, [
    name,
    input.description || null,
    length,
    width,
    height,
    weight,
    input.max_weight_kg === '' || input.max_weight_kg == null ? null : Number(input.max_weight_kg || 0),
    input.package_type || 'box',
    isDefault ? 1 : 0,
    input.active === false || input.active === 0 || input.active === '0' ? 0 : 1,
    boxId
  ]);
  const [rows] = await pool.query('SELECT * FROM shipping_boxes WHERE id=? LIMIT 1', [boxId]);
  if (!rows.length) throw new Error('Caja no encontrada.');
  return normalizeBox(rows[0]);
}

export async function deleteShippingBox(id) {
  await ensureShippingBoxesTable();
  const boxId = Number(id);
  if (!boxId) throw new Error('Caja inválida.');
  await pool.query('DELETE FROM shipping_boxes WHERE id=?', [boxId]);
  return { id: boxId };
}


function plainEnviaText(value, preferredKeys = []) {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') {
    const txt = String(value).trim();
    return txt === '[object Object]' ? '' : txt;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const txt = plainEnviaText(item, preferredKeys);
      if (txt) return txt;
    }
    return '';
  }
  if (typeof value === 'object') {
    const keys = [...preferredKeys, 'name', 'label', 'description', 'settlement', 'colony', 'colonia', 'neighborhood', 'district', 'municipality', 'municipio', 'city', 'stateName', 'state', 'estado', 'code', 'stateCode'];
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const txt = plainEnviaText(value[key], preferredKeys);
        if (txt) return txt;
      }
    }
  }
  return '';
}


function collectEnviaTexts(value, preferredKeys = [], maxDepth = 5) {
  const out = [];
  const seen = new Set();
  const walk = (node, depth = 0) => {
    if (node == null || depth > maxDepth) return;
    if (typeof node === 'string' || typeof node === 'number') {
      const txt = String(node).trim();
      if (txt && txt !== '[object Object]' && !seen.has(txt.toLowerCase())) {
        seen.add(txt.toLowerCase());
        out.push(txt);
      }
      return;
    }
    if (Array.isArray(node)) return node.forEach(x => walk(x, depth + 1));
    if (typeof node === 'object') {
      for (const key of preferredKeys) {
        if (Object.prototype.hasOwnProperty.call(node, key)) walk(node[key], depth + 1);
      }
      for (const [key, val] of Object.entries(node)) {
        if (!preferredKeys.includes(key)) walk(val, depth + 1);
      }
    }
  };
  walk(value, 0);
  return out;
}
function pickFirstText(...values) {
  for (const value of values) {
    const txt = plainEnviaText(value, ['name','value','label','description','text','colony','colonia','settlement','settlementName','asentamiento','neighborhood','neighborhoodName','suburb','suburbName','district','districtName']);
    if (txt) return txt;
  }
  return '';
}

function normalizePostalCandidate(raw = {}, postalCode = '') {
  const data = raw?.data || raw?.result || raw?.results || raw?.items || raw?.response || raw;
  const list = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : [data]);
  const first = list.find(x => x && typeof x === 'object') || {};
  if (!first || typeof first !== 'object') return null;

  const settlementSources = [
    first.settlements,
    first.settlement,
    first.settlementName,
    first.neighborhoods,
    first.neighborhood,
    first.neighborhoodName,
    first.districts,
    first.district,
    first.districtName,
    first.colonies,
    first.colony,
    first.colonyName,
    first.colonias,
    first.colonia,
    first.asentamientos,
    first.asentamiento,
    first.suburbs,
    first.suburb,
    first.suburbName,
    first.municipalities?.[0]?.settlements,
    first.city?.settlements,
    first.zone,
    first.area
  ];

  const districtKeys = ['name','value','label','description','text','settlement','settlementName','asentamiento','neighborhood','neighborhoodName','colony','colonyName','colonia','district','districtName','suburb','suburbName','zone','area'];
  const cityKeys = ['city','cityName','municipality','municipio','municipalityName','delegation','locality','localityName','town','name','value','label'];
  const stateKeys = ['code','stateCode','state_code','abbreviation','abbr','stateName','state','estado','name','value','label'];

  const settlementTexts = [];
  for (const src of settlementSources) {
    for (const txt of collectEnviaTexts(src, districtKeys, 4)) {
      if (txt && !settlementTexts.some(x => x.toLowerCase() === txt.toLowerCase())) settlementTexts.push(txt);
    }
  }

  let district = pickFirstText(
    first.district, first.districtName,
    first.neighborhood, first.neighborhoodName,
    first.colony, first.colonyName, first.colonia,
    first.asentamiento, first.settlement, first.settlementName,
    first.suburb, first.suburbName,
    settlementTexts[0]
  );

  const city = plainEnviaText(first.city || first.cityName || first.municipality || first.municipio || first.municipalityName || first.delegation || first.locality || first.localityName || first.town, cityKeys);
  const state = plainEnviaText(first.state || first.stateCode || first.state_code || first.abbreviation || first.abbr || first.stateName || first.estado, stateKeys);
  const country = plainEnviaText(first.country || first.countryCode || first.country_code, ['code','countryCode','country_code','name']) || 'MX';

  // Evita confundir ciudad/estado con colonia cuando la API no trae asentamientos.
  if (district && [city, state, country].filter(Boolean).some(x => String(x).toLowerCase() === String(district).toLowerCase())) {
    const alt = settlementTexts.find(x => ![city, state, country].filter(Boolean).some(y => String(y).toLowerCase() === String(x).toLowerCase()));
    district = alt || '';
  }

  if (!district && !city && !state) return null;
  return {
    postalCode: String(first.postalCode || first.postal_code || first.zipCode || first.zip || first.cp || postalCode || '').trim(),
    district,
    city,
    state,
    country: country || 'MX',
    settlements: settlementTexts.filter(Boolean)
  };
}

export async function lookupPostalCode(postalCode, country = 'MX') {
  const cp = String(postalCode || '').replace(/\D/g, '').trim();
  if (!cp || cp.length < 4) throw new Error('Código postal inválido.');
  const base = String(config.envia.geocodesBaseUrl || 'https://geocodes.envia.com').replace(/\/$/, '');
  const candidates = [
    `${base}/postal-codes/${encodeURIComponent(country)}/${encodeURIComponent(cp)}`,
    `${base}/postal-codes?country=${encodeURIComponent(country)}&postalCode=${encodeURIComponent(cp)}`,
    `${base}/postal-codes?country=${encodeURIComponent(country)}&zipCode=${encodeURIComponent(cp)}`,
    `${base}/postal-code/${encodeURIComponent(country)}/${encodeURIComponent(cp)}`,
    `${base}/zip-codes/${encodeURIComponent(country)}/${encodeURIComponent(cp)}`,
    `${base}/zipcode/${encodeURIComponent(country)}/${encodeURIComponent(cp)}`
  ];
  let lastError = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
      if (!res.ok) { lastError = new Error(data?.message || data?.error || `Geocodes respondió ${res.status}`); continue; }
      const normalized = normalizePostalCandidate(data, cp);
      if (normalized) return normalized;
    } catch (error) {
      lastError = error;
    }
  }
  return { postalCode: cp, country, district: '', city: '', state: '', settlements: [], warning: lastError?.message || 'No se encontraron datos para el CP.' };
}

async function enviaRequest(path, body = {}) {
  ensureEnviaReady();
  const base = config.envia.shippingBaseUrl.replace(/\/$/, "");
  const url = `${base}${path.startsWith("/") ? path : "/" + path}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${config.envia.apiToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!response.ok) {
    throw new Error(data?.message || data?.error || `Envia respondió ${response.status}`);
  }
  return data;
}


function firstNonEmpty(...values) {
  for (const value of values) {
    const txt = String(value ?? '').trim();
    if (txt) return txt;
  }
  return '';
}

function stripAccents(value = '') {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function normalizePhoneMX(value = '') {
  const raw = String(value || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return raw;
  if (digits.length === 10) return `+52${digits}`;
  if (digits.length === 12 && digits.startsWith('52')) return `+${digits}`;
  if (raw.startsWith('+')) return raw;
  return digits;
}

const MX_STATE_CODE_VARIANTS = {
  'aguascalientes': ['AS','AGS'],
  'baja california': ['BC','BCN'],
  'baja california sur': ['BS','BCS'],
  'campeche': ['CC','CAM'],
  'chiapas': ['CS','CHP'],
  'chihuahua': ['CH','CHH'],
  'ciudad de mexico': ['CX','DF','CMX'],
  'cdmx': ['CX','DF','CMX'],
  'distrito federal': ['CX','DF','CMX'],
  'coahuila': ['CL','COA'],
  'coahuila de zaragoza': ['CL','COA'],
  'colima': ['CM','COL'],
  'durango': ['DG','DUR'],
  'guanajuato': ['GT','GUA'],
  'guerrero': ['GR','GRO'],
  'hidalgo': ['HG','HID'],
  'jalisco': ['JC','JA','JAL'],
  'mexico': ['MC','MX','MEX'],
  'estado de mexico': ['MC','MX','MEX'],
  'michoacan': ['MN','MI','MIC'],
  'michoacan de ocampo': ['MN','MI','MIC'],
  'morelos': ['MS','MOR'],
  'nayarit': ['NT','NAY'],
  'nuevo leon': ['NL','NLE'],
  'oaxaca': ['OC','OAX'],
  'puebla': ['PL','PUE'],
  'queretaro': ['QT','QUE'],
  'quintana roo': ['QR','ROO'],
  'san luis potosi': ['SP','SLP'],
  'sinaloa': ['SL','SIN'],
  'sonora': ['SR','SON'],
  'tabasco': ['TC','TAB'],
  'tamaulipas': ['TS','TAM'],
  'tlaxcala': ['TL','TLA'],
  'veracruz': ['VZ','VER'],
  'veracruz de ignacio de la llave': ['VZ','VER'],
  'yucatan': ['YN','YUC'],
  'zacatecas': ['ZS','ZAC']
};

function normalizeStateKey(value = '') {
  return stripAccents(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function stateCodeCandidatesMX(value = '') {
  const raw = String(value || '').trim();
  const noAccent = stripAccents(raw);
  const key = normalizeStateKey(raw);
  const direct = MX_STATE_CODE_VARIANTS[key] || [];
  const short = /^[A-Za-z]{2,3}$/.test(raw) ? [raw.toUpperCase()] : [];
  const out = [...short, ...direct, noAccent, raw].filter(Boolean);
  return [...new Set(out.map(x => String(x).trim()).filter(Boolean))];
}

function statePreferredMX(value = '') {
  const candidates = stateCodeCandidatesMX(value);
  return candidates[0] || stripAccents(value);
}

function normalizeAddressText(value = '') {
  return stripAccents(value).replace(/\s+/g, ' ').trim();
}

function splitStreetAndNumber(value = '') {
  const clean = normalizeAddressText(value);
  if (!clean) return { street: '', number: '' };
  // Casos comunes: "CURICAVERI 61", "Europa #1738", "Av X No. 25 Int 2".
  const match = clean.match(/^(.*?)(?:\s+(?:#|no\.?|num\.?|numero)?\s*)([0-9]+[A-Za-z0-9\-\/]*)(?:\s+(.*))?$/i);
  if (!match) return { street: clean, number: '' };
  const street = String(match[1] || '').trim() || clean;
  const number = String(match[2] || '').trim();
  const extra = String(match[3] || '').trim();
  return { street: extra ? `${street} ${extra}`.trim() : street, number };
}

function carrierSlugFromText(value = '') {
  const txt = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!txt) return '';
  if (txt.includes('paquetexpress') || txt.includes('paquete express') || txt.includes('paquetexpres')) return 'paquetexpress';
  if (txt.includes('estafeta')) return 'estafeta';
  if (txt.includes('fedex') || txt.includes('federal express')) return 'fedex';
  if (txt.includes('dhl')) return 'dhl';
  if (txt.includes('ups')) return 'ups';
  if (txt.includes('redpack')) return 'redpack';
  if (txt.includes('sendex')) return 'sendex';
  if (txt.includes('jtexpress') || txt.includes('jt express') || txt.includes('j&t') || txt.includes('j & t')) return 'jtexpress';
  return txt.replace(/[^a-z0-9]+/g, '').trim();
}

function defaultCarrierCandidates(order = {}, packageData = {}) {
  const envList = String(process.env.ENVIA_CARRIERS || '').split(',').map(x => x.trim()).filter(Boolean);
  const selected = carrierSlugFromText(firstNonEmpty(packageData.carrier, packageData.shipment?.carrier, order.shipping_provider_type, order.shipping_method_name));
  const base = envList.length ? envList : ['dhl', 'fedex', 'estafeta', 'paquetexpress', 'redpack', 'sendex'];
  return [...new Set([selected, ...base].filter(Boolean))];
}

function cleanPayload(value) {
  if (Array.isArray(value)) return value.map(cleanPayload);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (val === undefined || val === null || val === '') continue;
      out[key] = cleanPayload(val);
    }
    return out;
  }
  return value;
}

function extractEnviaRates(response = {}, carrierFallback = '') {
  const possible = [
    response?.data,
    response?.rates,
    response?.data?.rates,
    response?.data?.data,
    response?.data?.quotations,
    response?.quotations,
    response?.data?.services,
    response?.services,
    response?.result,
    response?.results
  ];
  const arrays = [];
  for (const node of possible) {
    if (Array.isArray(node)) arrays.push(node);
    else if (node && typeof node === 'object') {
      for (const val of Object.values(node)) if (Array.isArray(val)) arrays.push(val);
    }
  }
  const flat = arrays.flat().filter(x => x && typeof x === 'object');
  return flat.map((r, index) => {
    const carrier = firstNonEmpty(r.carrier, r.carrierName, r.provider, r.providerName, r.company, carrierFallback);
    const service = firstNonEmpty(r.service, r.serviceCode, r.service_code, r.product, r.productCode, r.product_code, r.name, r.description);
    const price = Number(r.totalPrice ?? r.total ?? r.amount ?? r.price ?? r.cost ?? r.rate ?? r.shipmentCost ?? 0);
    return {
      id: `${carrier || carrierFallback}-${service || index}`.replace(/\s+/g, '_'),
      carrier: carrierSlugFromText(carrier) || carrierFallback,
      carrier_name: carrier || carrierFallback,
      service,
      service_name: firstNonEmpty(r.serviceDescription, r.serviceName, r.description, r.name, service),
      price,
      currency: firstNonEmpty(r.currency, r.currencyCode) || 'MXN',
      delivery: firstNonEmpty(r.deliveryEstimate, r.deliveryTime, r.days, r.estimatedDelivery),
      raw: r
    };
  }).filter(r => r.carrier || r.service || r.price > 0);
}

function buildDraftPayload(order, packageData = {}, shipmentOverride = {}) {
  const manualDestination = packageData.destination && typeof packageData.destination === 'object' ? packageData.destination : {};
  const typedWeight = Number(packageData.weight_kg || packageData.weight || 0);
  const maxBoxWeight = Number(packageData.max_weight_kg || packageData.maxWeight || 0);
  const emptyBoxWeight = Number(packageData.empty_weight_kg || packageData.emptyWeight || 0);
  const effectiveWeight = typedWeight > 0 ? typedWeight : (maxBoxWeight > 0 ? maxBoxWeight : (emptyBoxWeight > 0 ? emptyBoxWeight : 1));
  const hasManualDestination = Boolean(manualDestination.name || manualDestination.phone || manualDestination.postalCode || manualDestination.street);
  if (!hasManualDestination) validateOrderForGuide(order);
  const carrier = carrierSlugFromText(firstNonEmpty(shipmentOverride.carrier, packageData.carrier, packageData.shipment?.carrier, order.shipping_provider_type, order.shipping_method_name));
  const service = firstNonEmpty(shipmentOverride.service, packageData.service, packageData.shipment?.service);
  const originStateRaw = firstNonEmpty(shipmentOverride.originState, process.env.ENVIA_ORIGIN_STATE);
  const destStateRaw = firstNonEmpty(shipmentOverride.destinationState, manualDestination.state);
  const originStreetParts = splitStreetAndNumber(process.env.ENVIA_ORIGIN_STREET || '');
  const originNumber = normalizeAddressText(process.env.ENVIA_ORIGIN_NUMBER || originStreetParts.number || '');
  const origin = config.envia.defaultOriginId ? { id: config.envia.defaultOriginId } : {
    name: normalizeAddressText(process.env.ENVIA_ORIGIN_NAME || process.env.ENVIA_ORIGIN_CONTACT || 'AY COMPRO'),
    company: normalizeAddressText(process.env.ENVIA_ORIGIN_COMPANY || process.env.ENVIA_ORIGIN_NAME || 'AY COMPRO'),
    phone: normalizePhoneMX(process.env.ENVIA_ORIGIN_PHONE || ''),
    email: process.env.ENVIA_ORIGIN_EMAIL || undefined,
    street: normalizeAddressText(originStreetParts.street || process.env.ENVIA_ORIGIN_STREET || '') || undefined,
    number: originNumber || undefined,
    district: normalizeAddressText(process.env.ENVIA_ORIGIN_DISTRICT || '') || undefined,
    city: normalizeAddressText(process.env.ENVIA_ORIGIN_CITY || '') || undefined,
    state: statePreferredMX(originStateRaw) || undefined,
    country: process.env.ENVIA_ORIGIN_COUNTRY || 'MX',
    postalCode: process.env.ENVIA_ORIGIN_POSTAL_CODE || undefined,
    reference: normalizeAddressText(process.env.ENVIA_ORIGIN_REFERENCE || '') || undefined
  };
  const destinationStreetParts = splitStreetAndNumber(manualDestination.street || order.customer_street || '');
  const destinationNumber = normalizeAddressText(manualDestination.number || manualDestination.street_number || destinationStreetParts.number || '');
  const length = Number(packageData.length_cm || packageData.length || 30);
  const width = Number(packageData.width_cm || packageData.width || 22);
  const height = Number(packageData.height_cm || packageData.height || 16);
  const payload = {
    origin,
    destination: {
      name: normalizeAddressText(manualDestination.name || order.customer_name),
      phone: normalizePhoneMX(manualDestination.phone || order.customer_phone),
      email: manualDestination.email || order.customer_email || undefined,
      street: normalizeAddressText(destinationStreetParts.street || manualDestination.street || order.customer_street || '') || undefined,
      number: destinationNumber || undefined,
      district: shipmentOverride.omitDistrict ? undefined : (normalizeAddressText(manualDestination.district || '') || undefined),
      city: normalizeAddressText(manualDestination.city || '') || undefined,
      state: statePreferredMX(destStateRaw) || undefined,
      postalCode: manualDestination.postalCode || manualDestination.postal_code || order.customer_postal_code,
      country: manualDestination.country || 'MX',
      reference: normalizeAddressText(manualDestination.reference || '') || undefined
    },
    packages: [{
      content: `Pedido AY COMPRO #${order.id}`,
      amount: 1,
      type: packageData.package_type || packageData.type || 'box',
      declaredValue: Math.max(1, Number(order.total || packageData.declaredValue || 1)),
      weight: effectiveWeight,
      weightUnit: 'KG',
      lengthUnit: 'CM',
      dimensions: { length, width, height }
    }],
    shipment: {
      type: Number(packageData.shipment_type || packageData.shipment?.type || 1),
      carrier: carrier || undefined,
      service: service || undefined
    },
    settings: {
      printFormat: process.env.ENVIA_PRINT_FORMAT || 'PDF',
      printSize: process.env.ENVIA_PRINT_SIZE || 'PAPER_4X6',
      currency: 'MXN',
      comments: `Pedido AY COMPRO #${order.id}`
    }
  };
  const cleaned = cleanPayload(payload);
  if (!config.envia.defaultOriginId && !cleaned.origin?.number) {
    throw new Error('Falta ENVIA_ORIGIN_NUMBER en Railway. Envia requiere número exterior del remitente separado de la calle.');
  }
  if (!cleaned.destination?.number) {
    throw new Error('Falta número exterior del destinatario. Captúralo en Calle y número, ejemplo: CURICAVERI 61.');
  }
  return cleaned;
}


function buildQuoteStateVariants(order, packageData = {}) {
  const manualDestination = packageData.destination && typeof packageData.destination === 'object' ? packageData.destination : {};
  const originStates = stateCodeCandidatesMX(process.env.ENVIA_ORIGIN_STATE || '').slice(0, 4);
  const destinationStates = stateCodeCandidatesMX(manualDestination.state || '').slice(0, 4);
  const districtVariants = [false, true]; // primero con colonia, luego sin colonia por si la paquetería valida solo CP/ciudad/estado
  const variants = [];
  for (const originState of originStates.length ? originStates : ['']) {
    for (const destinationState of destinationStates.length ? destinationStates : ['']) {
      for (const omitDistrict of districtVariants) {
        variants.push({ originState, destinationState, omitDistrict });
      }
    }
  }
  return variants.slice(0, Number(process.env.ENVIA_MAX_ADDRESS_VARIANTS || 24));
}

export async function quoteGuide(orderId, packageData = {}) {
  const order = await fetchOrder(orderId);
  const carriers = packageData.carrier ? [carrierSlugFromText(packageData.carrier)] : defaultCarrierCandidates(order, packageData);
  const attempts = [];
  const rates = [];
  let firstPayload = null;
  const variants = buildQuoteStateVariants(order, packageData);
  for (const carrier of carriers) {
    let carrierHadRate = false;
    for (const variant of variants) {
      const payload = buildDraftPayload(order, packageData, { carrier, ...variant });
      if (!firstPayload) firstPayload = payload;
      try {
        const data = await enviaRequest('/ship/rate/', payload);
        const parsed = extractEnviaRates(data, carrier).map(rate => ({
          ...rate,
          origin_state_used: payload.origin?.state || '',
          destination_state_used: payload.destination?.state || '',
          district_used: payload.destination?.district || '',
          quote_request: payload
        }));
        rates.push(...parsed);
        attempts.push({ carrier, ok: true, count: parsed.length, origin_state: payload.origin?.state, destination_state: payload.destination?.state, district: payload.destination?.district || '', request: payload, response: data });
        if (parsed.length) { carrierHadRate = true; break; }
      } catch (error) {
        attempts.push({ carrier, ok: false, error: error.message, origin_state: payload.origin?.state, destination_state: payload.destination?.state, district: payload.destination?.district || '', request: payload });
      }
    }
    if (carrierHadRate && !process.env.ENVIA_KEEP_TESTING_CARRIERS) continue;
  }
  const uniqueRates = [];
  const seen = new Set();
  for (const rate of rates) {
    const key = `${rate.carrier}|${rate.service}|${rate.price}|${rate.currency}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueRates.push(rate);
  }
  if (!uniqueRates.length) {
    const summaryByCarrier = carriers.map(carrier => {
      const relevant = attempts.filter(a => a.carrier === carrier);
      const last = [...relevant].reverse().find(Boolean);
      return `${carrier}: ${last?.ok ? 'sin tarifas disponibles' : (last?.error || 'sin tarifas disponibles')}`;
    }).join(' | ');
    const err = new Error(`Envia no devolvió tarifas disponibles. ${summaryByCarrier}. Se probaron variantes de estado/código y colonia. Revisa el detalle técnico del modal.`);
    err.details = { attempts, request: firstPayload };
    throw err;
  }
  return { order_id: orderId, request: firstPayload, rates: uniqueRates, attempts, response: attempts.find(a => a.ok)?.response || null };
}


async function ensureOrderEnviaExtendedColumns() {
  const columns = [
    ['envia_shipment_id', 'VARCHAR(120) NULL AFTER envia_status'],
    ['envia_folio', 'VARCHAR(120) NULL AFTER envia_shipment_id'],
    ['envia_carrier', 'VARCHAR(120) NULL AFTER envia_folio'],
    ['envia_service', 'VARCHAR(120) NULL AFTER envia_carrier'],
    ['envia_track_url', 'TEXT NULL AFTER envia_label_url'],
    ['envia_cost', 'DECIMAL(10,2) NULL AFTER envia_track_url'],
    ['envia_currency', 'VARCHAR(20) NULL AFTER envia_cost'],
    ['envia_current_balance', 'DECIMAL(10,2) NULL AFTER envia_currency'],
    ['envia_weight_kg', 'DECIMAL(10,3) NULL AFTER envia_current_balance']
  ];
  for (const [column, definition] of columns) {
    try { await pool.query(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`); }
    catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
        console.warn(`No se pudo asegurar columna ${column} en orders:`, error.message);
      }
    }
  }
}

async function ensureEnviaShipmentsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS envia_shipments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      shipment_id VARCHAR(120) NULL,
      tracking_number VARCHAR(120) NULL,
      folio VARCHAR(120) NULL,
      carrier VARCHAR(120) NULL,
      service VARCHAR(120) NULL,
      label_url TEXT NULL,
      track_url TEXT NULL,
      cost DECIMAL(10,2) NULL,
      current_balance DECIMAL(10,2) NULL,
      currency VARCHAR(20) NULL,
      weight_kg DECIMAL(10,3) NULL,
      status VARCHAR(80) NULL,
      request_json LONGTEXT NULL,
      response_json LONGTEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_envia_shipments_order (order_id),
      INDEX idx_envia_shipments_tracking (tracking_number)
    )
  `);
}

function firstEnviaShipment(data = {}) {
  if (Array.isArray(data?.data)) return data.data[0] || {};
  if (data?.data && typeof data.data === 'object') return data.data;
  return data || {};
}

export async function createGuide(orderId, packageData = {}) {
  const order = await fetchOrder(orderId);
  const carrier = carrierSlugFromText(firstNonEmpty(packageData.carrier, packageData.shipment?.carrier, order.shipping_provider_type, order.shipping_method_name));
  const service = firstNonEmpty(packageData.service, packageData.shipment?.service);
  if (!carrier) throw new Error('Selecciona primero una paquetería de la cotización para generar la guía.');
  if (!service) throw new Error('Selecciona primero un servicio de la cotización para generar la guía.');

  const payload = buildDraftPayload(order, packageData, {
    carrier,
    service,
    originState: packageData.origin_state,
    destinationState: packageData.destination_state,
    omitDistrict: packageData.omit_district
  });

  const data = await enviaRequest('/ship/generate/', payload);
  const shipment = firstEnviaShipment(data);
  const pkg = Array.isArray(shipment.packages) ? (shipment.packages[0] || {}) : {};

  const tracking = shipment.trackingNumber || shipment.tracking_number || pkg.trackingNumber || pkg.tracking_number || data?.trackingNumber || null;
  const label = shipment.label || shipment.labelUrl || shipment.label_url || data?.label || data?.labelUrl || null;
  const trackUrl = shipment.trackUrl || shipment.track_url || pkg.trackUrl || pkg.track_url || null;
  const shipmentId = shipment.shipmentId || shipment.shipment_id || data?.shipmentId || null;
  const folio = shipment.folio || data?.folio || null;
  const carrierResp = shipment.carrier || data?.carrier || carrier;
  const serviceResp = shipment.service || data?.service || service;
  const totalPrice = Number(shipment.totalPrice ?? shipment.total_price ?? data?.totalPrice ?? 0) || null;
  const currentBalance = Number(shipment.currentBalance ?? shipment.current_balance ?? data?.currentBalance ?? 0) || null;
  const currency = shipment.currency || data?.currency || 'MXN';
  const weightKg = Number(pkg.weight ?? packageData.weight_kg ?? payload?.packages?.[0]?.weight ?? 0) || null;

  await ensureOrderEnviaExtendedColumns();
  await ensureEnviaShipmentsTable();

  try {
    await pool.query(`
      UPDATE orders
      SET status='EN_CAMINO',
          envia_tracking_number=?, envia_label_url=?, envia_track_url=?, envia_status=?, envia_shipment_id=?, envia_folio=?,
          envia_carrier=?, envia_service=?, envia_cost=?, envia_currency=?, envia_current_balance=?, envia_weight_kg=?, envia_raw_response=?
      WHERE id=?
    `, [
      tracking, label, trackUrl, 'GENERADA', shipmentId, folio,
      carrierResp, serviceResp, totalPrice, currency, currentBalance, weightKg, JSON.stringify(data).slice(0, 65000), orderId
    ]);
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (!msg.includes('unknown column')) throw error;
    await pool.query(`
      UPDATE orders
      SET status='EN_CAMINO', envia_tracking_number=?, envia_label_url=?, envia_status=?, envia_raw_response=?
      WHERE id=?
    `, [tracking, label, 'GENERADA', JSON.stringify(data).slice(0, 65000), orderId]);
  }

  try {
    await pool.query(`
      INSERT INTO envia_shipments (order_id, shipment_id, tracking_number, folio, carrier, service, label_url, track_url, cost, current_balance, currency, weight_kg, status, request_json, response_json)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `, [
      orderId, shipmentId, tracking, folio, carrierResp, serviceResp, label, trackUrl, totalPrice, currentBalance, currency, weightKg, 'GENERADA', JSON.stringify(payload).slice(0, 65000), JSON.stringify(data).slice(0, 65000)
    ]);
  } catch (error) {
    console.warn('No se pudo guardar envia_shipments:', error.message);
  }

  return {
    order_id: orderId,
    shipment_id: shipmentId,
    tracking_number: tracking,
    folio,
    label_url: label,
    track_url: trackUrl,
    carrier: carrierResp,
    service: serviceResp,
    cost: totalPrice,
    current_balance: currentBalance,
    currency,
    weight_kg: weightKg,
    status: 'GENERADA',
    internal_status: 'EN_CAMINO',
    request: payload,
    response: data
  };
}


export async function cancelGuide(orderId, payload = {}) {
  const order = await fetchOrder(orderId);
  const shipmentIdRaw = firstNonEmpty(payload.shipment_id, payload.shipmentId, order.envia_shipment_id);
  const trackingRaw = firstNonEmpty(payload.tracking_number, payload.trackingNumber, order.envia_tracking_number);
  const shipmentId = shipmentIdRaw != null && shipmentIdRaw !== '' ? Number.isFinite(Number(shipmentIdRaw)) ? Number(shipmentIdRaw) : String(shipmentIdRaw) : null;
  if (!shipmentId) {
    throw new Error('No se encontró el shipment_id de Envia para cancelar la guía.');
  }

  const cancelPayload = cleanPayload({ shipment_id: shipmentId, shipmentId: shipmentId });
  const data = await enviaRequest('/ship/cancel/', cancelPayload);

  await ensureOrderEnviaExtendedColumns();
  await ensureEnviaShipmentsTable();

  const internalStatus = String(order.status || '').toUpperCase() === 'EN_CAMINO' ? 'PROCESANDO' : String(order.status || 'PROCESANDO').toUpperCase();

  try {
    await pool.query(`
      UPDATE orders
      SET status=?,
          envia_tracking_number=NULL,
          envia_label_url=NULL,
          envia_track_url=NULL,
          envia_status='CANCELADA',
          envia_raw_response=?
      WHERE id=?
    `, [internalStatus, JSON.stringify(data).slice(0, 65000), orderId]);
  } catch (error) {
    throw error;
  }

  try {
    await pool.query(`
      UPDATE envia_shipments
      SET status='CANCELADA', response_json=?
      WHERE order_id=? AND (shipment_id=? OR tracking_number=?)
      ORDER BY id DESC
      LIMIT 1
    `, [JSON.stringify(data).slice(0, 65000), orderId, String(shipmentId), trackingRaw || '']);
  } catch (error) {
    console.warn('No se pudo actualizar envia_shipments al cancelar:', error.message);
  }

  return {
    order_id: orderId,
    shipment_id: shipmentId,
    tracking_number: trackingRaw || null,
    status: 'CANCELADA',
    internal_status: internalStatus,
    response: data
  };
}

export async function mapEnviaStatusToInternal(enviaStatus = "") {
  const s = String(enviaStatus || "").toLowerCase();
  if (["delivered", "entregado"].includes(s)) return "ENTREGADO";
  if (["cancelled", "canceled", "cancelado"].includes(s)) return "CANCELADO";
  if (["returned", "return", "devuelto"].includes(s)) return "DEVUELTO";
  if (["exception", "failed_delivery", "incident", "incidencia", "delayed"].includes(s)) return "INCIDENCIA";
  if (["picked_up", "in_transit", "out_for_delivery", "transit", "shipped"].includes(s)) return "EN_CAMINO";
  return "PROCESANDO";
}
