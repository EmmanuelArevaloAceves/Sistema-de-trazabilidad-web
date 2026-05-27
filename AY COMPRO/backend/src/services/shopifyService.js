import crypto from "crypto";
import { query, pool } from "../db.js";
import { config } from "../config.js";

const VALID_FREQ = new Set(["DAILY", "WEEKLY", "MONTHLY"]);
let tokenCache = { token: "", expiresAt: 0 };
let locationCache = { id: null, expiresAt: 0 };
let collectionCache = new Map();
let lastShopifyCallAt = 0;
const SHOPIFY_MIN_INTERVAL_MS = 650; // Evita 429: Shopify REST permite aprox. 2 llamadas/segundo.
function wait(ms){ return new Promise(resolve => setTimeout(resolve, ms)); }
async function throttleShopifyRequest(){
  const now = Date.now();
  const waitMs = Math.max(0, SHOPIFY_MIN_INTERVAL_MS - (now - lastShopifyCallAt));
  if (waitMs) await wait(waitMs);
  lastShopifyCallAt = Date.now();
}
function parseRetryAfterMs(response, fallbackMs = 1800){
  const raw = response?.headers?.get?.("retry-after");
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return Math.max(1000, n * 1000);
  return fallbackMs;
}

function normalizeTime(value = "02:00") {
  const m = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "02:00";
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
function cleanDomain(value = "") {
  return String(value || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/g, "");
}
function shopifyConfig() {
  const storeDomain = cleanDomain(process.env.SHOPIFY_STORE_DOMAIN || config?.shopify?.storeDomain || "");
  const apiVersion = String(process.env.SHOPIFY_API_VERSION || config?.shopify?.apiVersion || "2026-04").trim();
  const adminToken = String(process.env.SHOPIFY_ADMIN_ACCESS_TOKEN || config?.shopify?.adminAccessToken || "").trim();
  const clientId = String(process.env.SHOPIFY_CLIENT_ID || config?.shopify?.clientId || "").trim();
  const clientSecret = String(process.env.SHOPIFY_CLIENT_SECRET || config?.shopify?.clientSecret || "").trim();
  const enabled = String(process.env.SHOPIFY_SYNC_ENABLED || config?.shopify?.syncEnabled || "false").toLowerCase() === "true" || String(process.env.SHOPIFY_ORDERS_SYNC_ENABLED || "false").toLowerCase() === "true";
  const syncMode = String(process.env.SHOPIFY_SYNC_MODE || config?.shopify?.syncMode || "test").toLowerCase();
  return { storeDomain, apiVersion, adminToken, clientId, clientSecret, enabled, syncMode };
}
function assertShopifyReady() {
  const cfg = shopifyConfig();
  if (!cfg.enabled) throw new Error("Shopify está desactivado. Activa SHOPIFY_SYNC_ENABLED=true o SHOPIFY_ORDERS_SYNC_ENABLED=true en Railway.");
  if (!cfg.storeDomain) throw new Error("Falta SHOPIFY_STORE_DOMAIN en Railway.");
  if (!cfg.adminToken && (!cfg.clientId || !cfg.clientSecret)) {
    throw new Error("Faltan credenciales Shopify. Usa SHOPIFY_ADMIN_ACCESS_TOKEN o SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET.");
  }
  return cfg;
}
async function getShopifyAccessToken() {
  const cfg = assertShopifyReady();
  if (cfg.adminToken) return cfg.adminToken;
  const now = Date.now();
  if (tokenCache.token && tokenCache.expiresAt > now + 60_000) return tokenCache.token;

  const url = `https://${cfg.storeDomain}/admin/oauth/access_token`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret
    })
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { raw: text }; }
  if (!response.ok || !data.access_token) {
    throw new Error(`Shopify no entregó token (${response.status}): ${data.error_description || data.error || data.message || text}`);
  }
  const expiresIn = Number(data.expires_in || 23 * 60 * 60);
  tokenCache = { token: data.access_token, expiresAt: Date.now() + Math.max(300, expiresIn - 60) * 1000 };
  return tokenCache.token;
}
async function shopifyRequest(path, options = {}) {
  const cfg = assertShopifyReady();
  const token = await getShopifyAccessToken();
  const url = `https://${cfg.storeDomain}/admin/api/${cfg.apiVersion}${path}`;
  const maxAttempts = Number(options.maxAttempts || 4);
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await throttleShopifyRequest();
    const response = await fetch(url, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-Shopify-Access-Token": token,
        ...(options.headers || {})
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const text = await response.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { raw: text }; }
    if (response.ok) return data;

    const msg = data?.errors ? JSON.stringify(data.errors) : (data.error_description || data.error || data.message || text);
    lastError = new Error(`Shopify ${response.status} ${path}: ${msg}`);
    lastError.status = response.status;
    lastError.path = path;
    lastError.shopifyErrors = data?.errors || data;
    lastError.raw = text;

    if (response.status === 429 && attempt < maxAttempts) {
      const waitMs = parseRetryAfterMs(response, 1600 * attempt);
      await wait(waitMs);
      continue;
    }
    throw lastError;
  }
  throw lastError;
}
function slugify(value = "") {
  return String(value || "producto")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "producto";
}
function money(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}
function publicBaseUrl() {
  let base = String(config.uploadBaseUrl || "").trim().replace(/\/+$/g, "");
  if (!base || /^localhost(:|\/|$)/i.test(base) || /^127\.0\.0\.1(:|\/|$)/.test(base)) {
    base = String(process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_STATIC_URL || "").trim().replace(/\/+$/g, "");
  }
  if (base && !/^https?:\/\//i.test(base)) base = `https://${base}`;
  return base;
}
function absoluteUrl(url = "") {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return encodePublicUrlForShopify(value);
  const base = publicBaseUrl();
  if (!base) return value;
  const path = value.replace(/^\/+/, "");
  return encodePublicUrlForShopify(`${base}/${path}`);
}
function encodePublicUrlForShopify(url = "") {
  const value = String(url || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    parsed.pathname = parsed.pathname
      .split("/")
      .map(part => part ? encodeURIComponent(decodeURIComponent(part)) : "")
      .join("/");
    return parsed.toString();
  } catch (_) {
    return encodeURI(value);
  }
}
function sanitizeShopifyFilename(value = "imagen.png") {
  const clean = String(value || "imagen.png")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, "-")
    .trim();
  return clean || "imagen.png";
}
function filenameFromUrl(url = "", fallback = "imagen.png") {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
    return sanitizeShopifyFilename(last || fallback);
  } catch (_) {
    return sanitizeShopifyFilename(fallback);
  }
}
function imageAltForProduct(localProduct, imageRow = {}, index = 0) {
  return `AYCOMPRO_IMG_${localProduct.id}_${imageRow.id || imageRow.image_id || index + 1}`;
}
async function fetchPublicImageBuffer(src = "") {
  const url = encodePublicUrlForShopify(src);
  if (!isProbablyValidImageUrl(url)) throw new Error("La URL no tiene formato público http/https.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { method: "GET", signal: controller.signal, redirect: "follow" });
    const contentType = String(response.headers?.get?.("content-type") || "").toLowerCase();
    if (!response.ok) throw new Error(`La URL respondió HTTP ${response.status}.`);
    if (!contentType.startsWith("image/")) throw new Error(`La URL no respondió como imagen. Content-Type: ${contentType || "N/A"}.`);
    if (contentType.includes("svg")) throw new Error("La URL respondió SVG/placeholder, no una foto real para Shopify.");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length) throw new Error("La imagen está vacía.");
    const maxBytes = Number(process.env.SHOPIFY_IMAGE_MAX_BYTES || 18 * 1024 * 1024);
    if (bytes.length > maxBytes) throw new Error(`La imagen pesa ${(bytes.length / 1024 / 1024).toFixed(1)} MB y excede el límite configurado.`);
    return { buffer: bytes, contentType, url };
  } catch (error) {
    throw new Error(`No se pudo leer la imagen pública: ${error.name === "AbortError" ? "timeout" : error.message}`);
  } finally {
    clearTimeout(timer);
  }
}
async function shopifyImagePayloadFromUrl(src = "", alt = "", fallbackFilename = "imagen.png") {
  const { buffer, contentType, url } = await fetchPublicImageBuffer(src);
  let filename = filenameFromUrl(url, fallbackFilename);
  if (!/\.(jpe?g|png|webp|gif)$/i.test(filename)) {
    const ext = contentType.includes("jpeg") ? ".jpg" : contentType.includes("png") ? ".png" : contentType.includes("webp") ? ".webp" : contentType.includes("gif") ? ".gif" : ".jpg";
    filename = `${filename.replace(/\.[a-z0-9]+$/i, "")}${ext}`;
  }
  return {
    attachment: buffer.toString("base64"),
    filename,
    alt: String(alt || filename).slice(0, 255)
  };
}
function shopifyImageDebugName(image = {}) {
  return image.filename || image.src || image.alt || "imagen";
}
function variationLabel(v) {
  return [v.color_name, v.size_name, v.sub_size_name].filter(Boolean).join(" / ") || v.sku || "Única";
}
function variantColorText(v = {}) {
  return String(v.color_name || v.color || v.color_text || "").trim() || "Sin color";
}
function isProbablyValidImageUrl(src = "") {
  const value = String(src || "").trim();
  if (!/^https?:\/\//i.test(value)) return false;
  try { new URL(value); return true; } catch (_) { return false; }
}
function shopifyErrorText(error) {
  return String(error?.message || error || "");
}
function isImageUrlInvalidError(error) {
  const text = shopifyErrorText(error).toLowerCase();
  return text.includes("image url is invalid") || text.includes("image is invalid") || text.includes("invalid image");
}
function isDuplicateVariantError(error) {
  const text = shopifyErrorText(error).toLowerCase();
  return text.includes("variant") && (text.includes("already exists") || text.includes("must be unique") || text.includes("duplicat"));
}
function makeUniqueOptionLabel(base, used, fallback) {
  let label = String(base || fallback || "Única").trim().slice(0, 240) || "Única";
  let key = label.toUpperCase();
  let i = 2;
  while (used.has(key)) {
    const suffix = ` · ${fallback || i}`;
    label = `${String(base || "Única").trim().slice(0, 240 - suffix.length)}${suffix}`;
    key = label.toUpperCase();
    i++;
  }
  used.add(key);
  return label.slice(0, 255);
}
function buildVariantPayloads(localProduct, variations = []) {
  const used = new Set();
  return variations.slice(0, 100).map((v, idx) => {
    const base = variationLabel(v).replace(/\s+\/\s*-\s*$/g, "").trim();
    const fallback = String(v.sku || v.id || idx + 1).slice(0, 40);
    const label = makeUniqueOptionLabel(base, used, fallback);
    return {
      option1: label,
      price: money(v.price || localProduct.base_price || 0),
      sku: String(v.sku || `AY-${localProduct.id}-${v.id || idx + 1}`).slice(0, 255),
      inventory_management: "shopify",
      taxable: false,
      __localVariation: v
    };
  });
}
async function publicImagesForProduct(localProduct, warnings = []) {
  const rows = (localProduct.images || []).slice(0, 20);
  const output = [];
  for (let index = 0; index < rows.length; index++) {
    const img = rows[index];
    const src = absoluteUrl(img.image_url);
    const alt = imageAltForProduct(localProduct, img, index);
    try {
      // Shopify rechaza muchas URLs con espacios/caracteres especiales.
      // Para evitar "Image URL is invalid", mandamos la imagen como attachment base64.
      const payload = await shopifyImagePayloadFromUrl(src, alt, `${slugify(localProduct.name)}-${index + 1}.jpg`);
      output.push(payload);
    } catch (error) {
      warnings.push({
        type: "IMAGE_URL_INVALIDA_LOCAL",
        product_id: localProduct.id,
        name: localProduct.name,
        color: (localProduct.variations || []).map(variantColorText).filter(Boolean).join(", ") || "Sin color",
        image_url: src || img?.image_url || "",
        error: error.message || "La imagen no es pública o no es una foto real accesible para Shopify."
      });
    }
  }
  return output;
}
async function getPrimaryLocationId() {
  const now = Date.now();
  if (locationCache.id && locationCache.expiresAt > now) return locationCache.id;
  const data = await shopifyRequest(`/locations.json?limit=1`);
  const location = (data.locations || [])[0];
  if (!location?.id) throw new Error("Shopify no regresó ubicaciones. Revisa permiso read_locations.");
  locationCache = { id: location.id, expiresAt: Date.now() + 30 * 60 * 1000 };
  return location.id;
}
async function getShopifyProductByHandle(handle) {
  const data = await shopifyRequest(`/products.json?handle=${encodeURIComponent(handle)}&limit=1`);
  return (data.products || [])[0] || null;
}
async function setInventoryLevel(inventoryItemId, qty, locationId) {
  if (!inventoryItemId) return;
  await shopifyRequest(`/inventory_levels/set.json`, {
    method: "POST",
    body: { location_id: locationId, inventory_item_id: inventoryItemId, available: Math.max(0, Number(qty || 0)) }
  });
}
function intOption(options, ...keys) {
  for (const key of keys) {
    const raw = options?.[key];
    if (raw !== undefined && raw !== null && String(raw).trim() !== "") {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) return Math.trunc(n);
    }
  }
  return 0;
}

export async function listShopifyFilterOptions() {
  const [categoryRows] = await pool.execute(`
    SELECT c.id, c.name, COUNT(DISTINCT p.id) AS product_count
    FROM categories c
    INNER JOIN products p ON p.category_id = c.id
    GROUP BY c.id, c.name
    ORDER BY c.name ASC
  `);
  const [subcategoryRows] = await pool.execute(`
    SELECT sc.id, sc.name, sc.category_id, COUNT(DISTINCT p.id) AS product_count
    FROM subcategories sc
    INNER JOIN products p ON p.subcategory_id = sc.id
    GROUP BY sc.id, sc.name, sc.category_id
    ORDER BY sc.name ASC
  `);
  const [subsubcategoryRows] = await pool.execute(`
    SELECT ssc.id, ssc.name, ssc.subcategory_id, COUNT(DISTINCT p.id) AS product_count
    FROM subsubcategories ssc
    INNER JOIN products p ON p.subsubcategory_id = ssc.id
    GROUP BY ssc.id, ssc.name, ssc.subcategory_id
    ORDER BY ssc.name ASC
  `);
  const [subsubsubcategoryRows] = await pool.execute(`
    SELECT sss.id, sss.name, sss.subsubcategory_id, COUNT(DISTINCT p.id) AS product_count
    FROM subsubsubcategories sss
    INNER JOIN products p ON p.subsubsubcategory_id = sss.id
    GROUP BY sss.id, sss.name, sss.subsubcategory_id
    ORDER BY sss.name ASC
  `);
  const [subsubsubsubcategoryRows] = await pool.execute(`
    SELECT ssss.id, ssss.name, ssss.subsubsubcategory_id, COUNT(DISTINCT p.id) AS product_count
    FROM subsubsubsubcategories ssss
    INNER JOIN products p ON p.subsubsubsubcategory_id = ssss.id
    GROUP BY ssss.id, ssss.name, ssss.subsubsubcategory_id
    ORDER BY ssss.name ASC
  `);
  const [totalRows] = await pool.execute(`SELECT COUNT(*) AS total_products FROM products`);
  return {
    total_products: Number(totalRows?.[0]?.total_products || 0),
    categories: (categoryRows || []).map(r => ({ ...r, product_count: Number(r.product_count || 0) })),
    subcategories: (subcategoryRows || []).map(r => ({ ...r, product_count: Number(r.product_count || 0) })),
    subsubcategories: (subsubcategoryRows || []).map(r => ({ ...r, product_count: Number(r.product_count || 0) })),
    subsubsubcategories: (subsubsubcategoryRows || []).map(r => ({ ...r, product_count: Number(r.product_count || 0) })),
    subsubsubsubcategories: (subsubsubsubcategoryRows || []).map(r => ({ ...r, product_count: Number(r.product_count || 0) }))
  };
}
export async function countShopifyProductsForOptions(options = {}) {
  const productId = Number(options.product_id || options.productId || 0);
  const params = {};
  const whereParts = [];
  if (productId) {
    whereParts.push("p.id = :productId");
    params.productId = productId;
  } else {
    const categoryId = intOption(options, "category_id", "categoryId", "categoria_id", "categoriaId");
    const subcategoryId = intOption(options, "subcategory_id", "subcategoryId", "subcategoria_id", "subcategoriaId");
    const subsubcategoryId = intOption(options, "subsubcategory_id", "subsubcategoryId", "subsubcategoria_id", "subsubcategoriaId");
    const subsubsubcategoryId = intOption(options, "subsubsubcategory_id", "subsubsubcategoryId", "subsubsubcategoria_id", "subsubsubcategoriaId");
    const subsubsubsubcategoryId = intOption(options, "subsubsubsubcategory_id", "subsubsubsubcategoryId", "subsubsubsubcategoria_id", "subsubsubsubcategoriaId");
    if (categoryId) { whereParts.push("p.category_id = :categoryId"); params.categoryId = categoryId; }
    if (subcategoryId) { whereParts.push("p.subcategory_id = :subcategoryId"); params.subcategoryId = subcategoryId; }
    if (subsubcategoryId) { whereParts.push("p.subsubcategory_id = :subsubcategoryId"); params.subsubcategoryId = subsubcategoryId; }
    if (subsubsubcategoryId) { whereParts.push("p.subsubsubcategory_id = :subsubsubcategoryId"); params.subsubsubcategoryId = subsubsubcategoryId; }
    if (subsubsubsubcategoryId) { whereParts.push("p.subsubsubsubcategory_id = :subsubsubsubcategoryId"); params.subsubsubsubcategoryId = subsubsubsubcategoryId; }
  }
  const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
  const rows = await query(`SELECT COUNT(*) AS total_products FROM products p ${where}`, params);
  return { total_products: Number(rows?.[0]?.total_products || 0) };
}

async function fetchLocalProductsForShopify(options = {}) {
  const productId = Number(options.product_id || options.productId || 0);
  const rawLimit = String(options.limit ?? options.max ?? "").trim().toLowerCase();
  const limit = rawLimit && rawLimit !== "all" ? Math.max(1, Math.min(10000, Number(rawLimit) || 0)) : 0;
  const params = {};
  const whereParts = [];
  if (productId) {
    whereParts.push("p.id = :productId");
    params.productId = productId;
  } else {
    const categoryId = intOption(options, "category_id", "categoryId", "categoria_id", "categoriaId");
    const subcategoryId = intOption(options, "subcategory_id", "subcategoryId", "subcategoria_id", "subcategoriaId");
    const subsubcategoryId = intOption(options, "subsubcategory_id", "subsubcategoryId", "subsubcategoria_id", "subsubcategoriaId");
    const subsubsubcategoryId = intOption(options, "subsubsubcategory_id", "subsubsubcategoryId", "subsubsubcategoria_id", "subsubsubcategoriaId");
    const subsubsubsubcategoryId = intOption(options, "subsubsubsubcategory_id", "subsubsubsubcategoryId", "subsubsubsubcategoria_id", "subsubsubsubcategoriaId");
    if (categoryId) { whereParts.push("p.category_id = :categoryId"); params.categoryId = categoryId; }
    if (subcategoryId) { whereParts.push("p.subcategory_id = :subcategoryId"); params.subcategoryId = subcategoryId; }
    if (subsubcategoryId) { whereParts.push("p.subsubcategory_id = :subsubcategoryId"); params.subsubcategoryId = subsubcategoryId; }
    if (subsubsubcategoryId) { whereParts.push("p.subsubsubcategory_id = :subsubsubcategoryId"); params.subsubsubcategoryId = subsubsubcategoryId; }
    if (subsubsubsubcategoryId) { whereParts.push("p.subsubsubsubcategory_id = :subsubsubsubcategoryId"); params.subsubsubsubcategoryId = subsubsubsubcategoryId; }
  }
  const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
  const limitSql = limit ? `LIMIT ${limit}` : "";
  const products = await query(`
    SELECT p.*, b.name AS brand_name, c.name AS category_name, sc.name AS subcategory_name,
           ssc.name AS subsubcategory_name, sss.name AS subsubsubcategory_name, ssss.name AS subsubsubsubcategory_name
    FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    ${where}
    ORDER BY p.id ASC
    ${limitSql}
  `, params);
  if (!products.length) return [];
  const ids = products.map(p => Number(p.id)).filter(Boolean);
  const placeholders = ids.map(() => "?").join(",");
  const [variationRows] = await pool.execute(`SELECT * FROM product_variations WHERE product_id IN (${placeholders}) ORDER BY product_id, id`, ids);
  const [imageRows] = await pool.execute(`SELECT * FROM product_images WHERE product_id IN (${placeholders}) ORDER BY product_id, sort_order, id`, ids);
  const variationMap = new Map();
  const imageMap = new Map();
  const sizeFilter = normalizeSizeFilter(options.sizes || options.size || options.tallas || options.talla);
  for (const row of variationRows || []) {
    if (sizeFilter.length && !variationMatchesSize(row, sizeFilter)) continue;
    const key = Number(row.product_id);
    if (!variationMap.has(key)) variationMap.set(key, []);
    variationMap.get(key).push(row);
  }
  for (const row of imageRows || []) {
    const key = Number(row.product_id);
    if (!imageMap.has(key)) imageMap.set(key, []);
    imageMap.get(key).push(row);
  }
  return products.map(p => { const vars = variationMap.get(Number(p.id)) || []; return { ...p, variations: vars, images: imageMap.get(Number(p.id)) || [], __skip_no_variations: sizeFilter.length > 0 && vars.length === 0 }; });
}
function normalizeSizeFilter(value){
  if (Array.isArray(value)) return value.map(x => String(x || "").trim().toUpperCase()).filter(Boolean);
  return String(value || "").split(/[,:|]/).map(x => x.trim().toUpperCase()).filter(Boolean);
}
function variationMatchesSize(row, sizeFilter){
  const candidates = [row.size_name, row.sub_size_name, row.size, row.talla].map(x => String(x || "").trim().toUpperCase()).filter(Boolean);
  return candidates.some(x => sizeFilter.includes(x));
}

function totalLocalProductStock(localProduct = {}, variations = null) {
  const rows = Array.isArray(variations) ? variations : (Array.isArray(localProduct.variations) ? localProduct.variations : []);
  return rows.reduce((sum, row) => sum + Number(row.qty ?? row.stock ?? row.quantity ?? 0), 0);
}
function shopifyStatusByLocalStock(localProduct = {}, variations = null) {
  return totalLocalProductStock(localProduct, variations) >= 1 ? "active" : "draft";
}

function cleanShopifyTag(value = "") {
  // Shopify separa tags por coma. Evitamos comas internas para que no parta una etiqueta en varias.
  return String(value || "").trim().replace(/,/g, " ").replace(/\s+/g, " ").slice(0, 255);
}
function categoryTagsForShopify(localProduct = {}) {
  return [
    localProduct.subcategory_name,
    localProduct.subsubcategory_name,
    localProduct.subsubsubcategory_name,
    localProduct.subsubsubsubcategory_name
  ]
    .map(cleanShopifyTag)
    .filter(Boolean)
    .filter((value, index, arr) => arr.findIndex(v => v.toLowerCase() === value.toLowerCase()) === index);
}

async function buildShopifyProductPayload(localProduct, options = {}) {
  const warnings = options.warnings || [];
  const variations = (localProduct.variations || []).length ? localProduct.variations : [{
    sku: `AY-${localProduct.id}`,
    qty: 0,
    price: localProduct.base_price,
    color_name: "Única",
    size_name: "Única"
  }];
  const handle = `aycompro-${localProduct.id}-${slugify(localProduct.name)}`;
  const categoryText = [localProduct.category_name, localProduct.subcategory_name, localProduct.subsubcategory_name, localProduct.subsubsubcategory_name, localProduct.subsubsubsubcategory_name]
    .filter(Boolean).join(" / ");
  const tags = ["AYCOMPRO_POS", `LOCAL_ID_${localProduct.id}`, ...categoryTagsForShopify(localProduct)];
  if (shopifyConfig().syncMode === "test") tags.push("AYCOMPRO_TEST");
  const variantPayloads = buildVariantPayloads(localProduct, variations);
  const stockStatus = shopifyStatusByLocalStock(localProduct, variations);
  const product = {
    title: localProduct.name,
    handle,
    body_html: localProduct.description || "",
    vendor: localProduct.brand_name || "Ay Compro",
    product_type: localProduct.subcategory_name || localProduct.category_name || "",
    status: stockStatus,
    tags: tags.join(", "),
    options: [{ name: "Presentación" }],
    variants: variantPayloads.map(({ __localVariation, ...v }) => v),
    images: options.includeImages === false ? [] : await publicImagesForProduct(localProduct, warnings)
  };
  if (categoryText) product.body_html += `${product.body_html ? "<br><br>" : ""}<strong>Categoría:</strong> ${categoryText}`;
  return { product, handle, variations, variantPayloads, warnings };
}
function shopifyCollectionNamesForProduct(localProduct = {}) {
  // Se crean colecciones solo para subsubcategoría y subsubsubcategoría.
  // La subcategoría se usa como tipo/categoría principal de Shopify.
  return [localProduct.subsubcategory_name, localProduct.subsubsubcategory_name, localProduct.subsubsubsubcategory_name]
    .map(value => String(value || "").trim())
    .filter(Boolean)
    .filter((value, index, arr) => arr.findIndex(v => v.toLowerCase() === value.toLowerCase()) === index);
}

async function getOrCreateCustomCollection(title = "") {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) return null;
  const handle = `aycompro-${slugify(cleanTitle)}`;
  const cacheKey = handle.toLowerCase();
  if (collectionCache.has(cacheKey)) return collectionCache.get(cacheKey);

  const found = await shopifyRequest(`/custom_collections.json?handle=${encodeURIComponent(handle)}&limit=1`);
  const existing = (found.custom_collections || [])[0];
  if (existing?.id) {
    collectionCache.set(cacheKey, existing);
    return existing;
  }

  try {
    const created = await shopifyRequest(`/custom_collections.json`, {
      method: "POST",
      body: { custom_collection: { title: cleanTitle, handle, published: true } }
    });
    const collection = created.custom_collection;
    if (collection?.id) collectionCache.set(cacheKey, collection);
    return collection;
  } catch (error) {
    const text = shopifyErrorText(error).toLowerCase();
    if (text.includes("taken") || text.includes("already") || text.includes("existe")) {
      const refreshed = await shopifyRequest(`/custom_collections.json?handle=${encodeURIComponent(handle)}&limit=1`);
      const collection = (refreshed.custom_collections || [])[0] || null;
      if (collection?.id) collectionCache.set(cacheKey, collection);
      return collection;
    }
    throw error;
  }
}

async function ensureProductInCollection(productId, collection) {
  if (!productId || !collection?.id) return false;
  const existing = await shopifyRequest(`/collects.json?product_id=${encodeURIComponent(productId)}&collection_id=${encodeURIComponent(collection.id)}&limit=1`);
  if ((existing.collects || []).some(c => String(c.product_id) === String(productId) && String(c.collection_id) === String(collection.id))) {
    return false;
  }
  await shopifyRequest(`/collects.json`, {
    method: "POST",
    body: { collect: { product_id: productId, collection_id: collection.id } }
  });
  return true;
}

async function syncShopifyCollectionsForProduct(shopifyProductId, localProduct, warnings = []) {
  const names = shopifyCollectionNamesForProduct(localProduct);
  const assigned = [];
  for (const title of names) {
    try {
      const collection = await getOrCreateCustomCollection(title);
      if (collection?.id) {
        const added = await ensureProductInCollection(shopifyProductId, collection);
        assigned.push({ id: collection.id, title: collection.title || title, added });
      }
    } catch (error) {
      warnings.push({
        type: "SHOPIFY_COLLECTION_ERROR",
        product_id: localProduct.id,
        name: localProduct.name,
        category: [localProduct.category_name, localProduct.subcategory_name, localProduct.subsubcategory_name, localProduct.subsubsubcategory_name, localProduct.subsubsubsubcategory_name].filter(Boolean).join(" / "),
        error: `No se pudo asignar colección ${title}: ${error.message}`
      });
    }
  }
  return assigned;
}



function stableForHash(value) {
  if (Array.isArray(value)) return value.map(stableForHash);
  if (value && typeof value === "object") {
    return Object.keys(value).sort().reduce((acc, key) => {
      const v = value[key];
      if (v !== undefined) acc[key] = stableForHash(v);
      return acc;
    }, {});
  }
  return value === undefined ? null : value;
}
function hashObject(value) {
  return crypto.createHash("sha256").update(JSON.stringify(stableForHash(value))).digest("hex");
}
function productImageHash(localProduct = {}) {
  return hashObject((localProduct.images || []).map(img => ({ image_url: img.image_url || "", sort_order: img.sort_order || 0 })));
}
function buildShopifyProductHashes(localProduct, product, variantPayloads) {
  const variantPriceRows = (variantPayloads || []).map(v => ({ sku: v.sku || "", option1: v.option1 || "", price: money(v.price || 0) })).sort((a,b) => String(a.sku).localeCompare(String(b.sku)) || String(a.option1).localeCompare(String(b.option1)));
  const stockRows = (variantPayloads || []).map(v => ({ sku: v.sku || "", option1: v.option1 || "", qty: Number(v.__localVariation?.qty || 0) })).sort((a,b) => String(a.sku).localeCompare(String(b.sku)) || String(a.option1).localeCompare(String(b.option1)));
  return {
    details_hash: hashObject({ title: product.title || "", body_html: product.body_html || "", vendor: product.vendor || "", product_type: product.product_type || "", status: product.status || "", tags: product.tags || "" }),
    price_hash: hashObject(variantPriceRows),
    stock_hash: hashObject(stockRows),
    category_hash: hashObject({ product_type: product.product_type || "", collections: shopifyCollectionNamesForProduct(localProduct) }),
    image_hash: productImageHash(localProduct)
  };
}
async function getShopifyProductSyncState(productId) {
  const rows = await query(`SELECT * FROM shopify_product_sync_state WHERE product_id=:productId LIMIT 1`, { productId: Number(productId) });
  return rows?.[0] || null;
}
async function saveShopifyProductSyncState(localProduct, shopifyProduct, handle, hashes, action) {
  const resolvedStatus = String(shopifyProduct?.status || 'active').toLowerCase() === 'draft' ? 'draft' : 'active';
  const params = [
    Number(localProduct.id),
    shopifyProduct?.id || null,
    handle || null,
    resolvedStatus,
    hashes.details_hash || null,
    hashes.price_hash || null,
    hashes.category_hash || null,
    hashes.stock_hash || null,
    hashes.image_hash || null,
    action || null,
    shopifyProduct?.id || null,
    handle || null,
    resolvedStatus,
    hashes.details_hash || null,
    hashes.price_hash || null,
    hashes.category_hash || null,
    hashes.stock_hash || null,
    hashes.image_hash || null,
    action || null
  ];
  await pool.execute(`
    INSERT INTO shopify_product_sync_state
      (product_id, shopify_product_id, shopify_handle, shopify_status, details_hash, price_hash, category_hash, stock_hash, image_hash, last_action, last_synced_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE
      shopify_product_id=?, shopify_handle=?, shopify_status=?, details_hash=?, price_hash=?, category_hash=?, stock_hash=?, image_hash=?, last_action=?, last_synced_at=NOW()
  `, params);
}

async function ensureShopifyOrderImportTables() {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS shopify_order_imports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        shopify_order_id VARCHAR(120) NULL,
        shopify_order_name VARCHAR(120) NULL,
        local_order_id INT NULL,
        status VARCHAR(60) NOT NULL DEFAULT 'PENDIENTE_MAPEO',
        message TEXT NULL,
        payload_json LONGTEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_shopify_order_id (shopify_order_id),
        INDEX idx_shopify_order_imports_local (local_order_id)
      )
    `);
  } catch (_) {}
  const importColumns = [
    ['shopify_order_name', 'VARCHAR(120) NULL AFTER shopify_order_id'],
    ['message', 'TEXT NULL AFTER status'],
    ['updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at']
  ];
  for (const [column, definition] of importColumns) {
    try { await pool.execute(`ALTER TABLE shopify_order_imports ADD COLUMN ${column} ${definition}`); }
    catch (error) { const msg=String(error?.message||'').toLowerCase(); if(!msg.includes('duplicate column')&&!msg.includes('check that column/key exists')) console.warn(`No se pudo asegurar ${column} en shopify_order_imports:`, error.message); }
  }
  try { await pool.execute(`CREATE UNIQUE INDEX uniq_shopify_order_id ON shopify_order_imports (shopify_order_id)`); }
  catch (_) {}

  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS shopify_variant_sync_state (
        variation_id INT NOT NULL PRIMARY KEY,
        product_id INT NULL,
        shopify_product_id BIGINT NULL,
        shopify_variant_id BIGINT NULL,
        shopify_inventory_item_id BIGINT NULL,
        sku VARCHAR(180) NULL,
        option1 VARCHAR(255) NULL,
        last_synced_at DATETIME NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_shopify_variant_id (shopify_variant_id),
        INDEX idx_shopify_variant_sku (sku),
        INDEX idx_shopify_variant_product (shopify_product_id)
      )
    `);
  } catch (_) {}

  const orderColumns = [
    ['shopify_order_id', 'VARCHAR(120) NULL AFTER account_reference'],
    ['shopify_order_number', 'VARCHAR(120) NULL AFTER shopify_order_id'],
    ['shopify_order_name', 'VARCHAR(120) NULL AFTER shopify_order_number'],
    ['shopify_financial_status', 'VARCHAR(80) NULL AFTER shopify_order_name'],
    ['shopify_fulfillment_status', 'VARCHAR(80) NULL AFTER shopify_financial_status'],
    ['shopify_order_url', 'TEXT NULL AFTER shopify_fulfillment_status'],
    ['shopify_gateway', 'VARCHAR(160) NULL AFTER shopify_order_url'],
    ['shopify_raw_order', 'LONGTEXT NULL AFTER shopify_gateway']
  ];
  for (const [column, definition] of orderColumns) {
    try { await pool.execute(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`); }
    catch (error) { const msg=String(error?.message||'').toLowerCase(); if(!msg.includes('duplicate column')&&!msg.includes('check that column/key exists')) console.warn(`No se pudo asegurar ${column} en orders:`, error.message); }
  }
  try { await pool.execute(`CREATE INDEX idx_orders_shopify_order_id ON orders (shopify_order_id)`); }
  catch (_) {}
  try { await pool.execute(`ALTER TABLE orders MODIFY status ENUM('PENDIENTE','CONFIRMADO','PROCESANDO','SHOPIFY','EN_CAMINO','ENTREGADO','DEVUELTO','CANCELADO','SUCURSAL','INCIDENCIA','PAGADO') NOT NULL DEFAULT 'PENDIENTE'`); }
  catch (error) { console.warn('No se pudo asegurar status SHOPIFY en orders:', error.message); }
}

async function saveShopifyVariantSyncState(localVariation = {}, shopifyVariant = {}, shopifyProductId = null) {
  const variationId = Number(localVariation.id || localVariation.variation_id || 0);
  if (!variationId || !shopifyVariant?.id) return;
  await ensureShopifyOrderImportTables();
  await pool.execute(`
    INSERT INTO shopify_variant_sync_state
      (variation_id, product_id, shopify_product_id, shopify_variant_id, shopify_inventory_item_id, sku, option1, last_synced_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE
      product_id=VALUES(product_id), shopify_product_id=VALUES(shopify_product_id), shopify_variant_id=VALUES(shopify_variant_id),
      shopify_inventory_item_id=VALUES(shopify_inventory_item_id), sku=VALUES(sku), option1=VALUES(option1), last_synced_at=NOW()
  `, [
    variationId,
    Number(localVariation.product_id || 0) || null,
    shopifyProductId || null,
    shopifyVariant.id || null,
    shopifyVariant.inventory_item_id || null,
    shopifyVariant.sku || localVariation.sku || null,
    shopifyVariant.option1 || null
  ]);
}

function shopifyStateChanged(state, hashes, key) {
  return !state || String(state[key] || "") !== String(hashes[key] || "");
}
async function syncExistingProductStockOnly(shopifyProduct, variantPayloads, locationId) {
  const existingVariants = shopifyProduct.variants || [];
  const bySku = new Map(existingVariants.filter(v => v.sku).map(v => [String(v.sku).toUpperCase(), v]));
  const byOption = new Map(existingVariants.filter(v => v.option1).map(v => [String(v.option1).toUpperCase(), v]));
  let updated = 0;
  for (const vp of variantPayloads) {
    const skuKey = String(vp.sku || "").toUpperCase();
    const optionKey = String(vp.option1 || "").toUpperCase();
    const existing = (skuKey && bySku.get(skuKey)) || (optionKey && byOption.get(optionKey));
    if (existing?.inventory_item_id) {
      await setInventoryLevel(existing.inventory_item_id, vp.__localVariation?.qty, locationId);
      updated++;
    }
  }
  return updated;
}
async function syncExistingProductImages(shopifyProduct, localProduct, images = [], warnings = []) {
  const existingImages = Array.isArray(shopifyProduct.images) ? shopifyProduct.images : [];
  if (existingImages.length > 0) return { uploaded: 0, skipped: existingImages.length, reason: "existing_images_untouched" };
  if (!images.length) return { uploaded: 0, skipped: 0 };
  const existingAlts = new Set(existingImages.map(img => String(img.alt || "").trim()).filter(Boolean));
  const existingNames = new Set(existingImages.map(img => {
    try { return decodeURIComponent(new URL(img.src || "").pathname.split("/").pop() || "").toLowerCase(); } catch (_) { return ""; }
  }).filter(Boolean));
  let uploaded = 0;
  let skipped = 0;
  for (const image of images) {
    const filename = String(image.filename || "").toLowerCase();
    if ((image.alt && existingAlts.has(image.alt)) || (filename && existingNames.has(filename))) {
      skipped++;
      continue;
    }
    try {
      const created = await shopifyRequest(`/products/${shopifyProduct.id}/images.json`, {
        method: "POST",
        body: { image: { attachment: image.attachment, filename: image.filename, alt: image.alt } }
      });
      if (created?.image?.alt) existingAlts.add(created.image.alt);
      if (filename) existingNames.add(filename);
      uploaded++;
    } catch (error) {
      warnings.push({
        type: "IMAGE_UPLOAD_SHOPIFY",
        product_id: localProduct.id,
        name: localProduct.name,
        color: (localProduct.variations || []).map(variantColorText).filter(Boolean).join(", ") || "Sin color",
        image_url: shopifyImageDebugName(image),
        error: error.message
      });
    }
  }
  return { uploaded, skipped };
}
async function syncExistingProductVariants(shopifyProduct, localProduct, variantPayloads, locationId) {
  const existingVariants = shopifyProduct.variants || [];
  const bySku = new Map(existingVariants.filter(v => v.sku).map(v => [String(v.sku).toUpperCase(), v]));
  const byOption = new Map(existingVariants.filter(v => v.option1).map(v => [String(v.option1).toUpperCase(), v]));
  const savedVariants = [];
  for (const vp of variantPayloads) {
    const skuKey = String(vp.sku || "").toUpperCase();
    const optionKey = String(vp.option1 || "").toUpperCase();
    const existing = (skuKey && bySku.get(skuKey)) || (optionKey && byOption.get(optionKey));
    const cleanPayload = { option1: vp.option1, price: vp.price, sku: vp.sku, inventory_management: "shopify", taxable: false };
    let saved;
    if (existing?.id) {
      saved = (await shopifyRequest(`/variants/${existing.id}.json`, { method: "PUT", body: { variant: { ...cleanPayload, id: existing.id } } })).variant;
    } else {
      try {
        saved = (await shopifyRequest(`/products/${shopifyProduct.id}/variants.json`, { method: "POST", body: { variant: cleanPayload } })).variant;
      } catch (error) {
        if (isDuplicateVariantError(error)) {
          const refreshed = (await shopifyRequest(`/products/${shopifyProduct.id}.json`)).product;
          const match = (refreshed.variants || []).find(v =>
            (vp.sku && String(v.sku || "").toUpperCase() === skuKey) ||
            (vp.option1 && String(v.option1 || "").toUpperCase() === optionKey)
          );
          if (match?.id) {
            saved = (await shopifyRequest(`/variants/${match.id}.json`, { method: "PUT", body: { variant: { ...cleanPayload, id: match.id } } })).variant;
          } else {
            throw error;
          }
        } else {
          throw error;
        }
      }
    }
    savedVariants.push(saved);
    await saveShopifyVariantSyncState(vp.__localVariation || {}, saved, shopifyProduct.id);
    await setInventoryLevel(saved.inventory_item_id, vp.__localVariation?.qty, locationId);
  }
  return savedVariants;
}
async function syncOneProduct(localProduct, locationId) {
  if (localProduct.__skip_no_variations) {
    return { product_id: localProduct.id, title: localProduct.name, action: "skipped", variants: 0, message: "Sin variaciones para las tallas seleccionadas" };
  }
  const warnings = [];
  let { product, handle, variations, variantPayloads } = await buildShopifyProductPayload(localProduct, { warnings, includeImages: false });
  const hashes = buildShopifyProductHashes(localProduct, product, variantPayloads);
  const state = await getShopifyProductSyncState(localProduct.id);
  const existing = await getShopifyProductByHandle(handle);
  let saved;
  let action;

  if (existing?.id) {
    const hasShopifyImages = Array.isArray(existing.images) && existing.images.length > 0;
    const detailsChanged = shopifyStateChanged(state, hashes, "details_hash");
    const statusChanged = String(existing.status || '').toLowerCase() !== String(product.status || '').toLowerCase();
    const priceChanged = shopifyStateChanged(state, hashes, "price_hash");
    const categoryChanged = shopifyStateChanged(state, hashes, "category_hash");
    const stockChanged = shopifyStateChanged(state, hashes, "stock_hash");
    const imageChanged = shopifyStateChanged(state, hashes, "image_hash");

    const changeList = [];
    if (detailsChanged) changeList.push("datos");
    if (statusChanged && !changeList.includes("datos")) changeList.push(product.status === "draft" ? "borrador_por_stock_0" : "activo_por_stock");
    if (priceChanged) changeList.push("precio/variantes");
    if (categoryChanged) changeList.push("categorías/colecciones");
    if (stockChanged) changeList.push("stock");
    if (!hasShopifyImages && imageChanged) changeList.push("imágenes faltantes");

    saved = existing;

    if (detailsChanged || categoryChanged || statusChanged) {
      const updateProduct = { id: existing.id };
      if (detailsChanged || statusChanged) {
        updateProduct.title = product.title;
        updateProduct.body_html = product.body_html;
        updateProduct.vendor = product.vendor;
        updateProduct.product_type = product.product_type;
        updateProduct.status = product.status;
        updateProduct.tags = product.tags;
      }
      if (categoryChanged && !detailsChanged) {
        updateProduct.product_type = product.product_type;
      }
      saved = (await shopifyRequest(`/products/${existing.id}.json`, { method: "PUT", body: { product: updateProduct } })).product;
    }

    let imageResult = { uploaded: 0, skipped: hasShopifyImages ? existing.images.length : 0, reason: hasShopifyImages ? "existing_images_untouched" : "no_images" };
    if (!hasShopifyImages) {
      const images = await publicImagesForProduct(localProduct, warnings);
      imageResult = await syncExistingProductImages(saved, localProduct, images, warnings);
    }

    let variantCount = 0;
    if (priceChanged) {
      const savedVariants = await syncExistingProductVariants(saved, localProduct, variantPayloads, locationId);
      variantCount = savedVariants.length;
    } else {
      variantCount = await syncExistingProductStockOnly(saved, variantPayloads, locationId);
    }

    let collections = [];
    if (categoryChanged) {
      collections = await syncShopifyCollectionsForProduct(saved.id, localProduct, warnings);
    }

    action = changeList.length ? `updated_${changeList.join("+")}` : "stock_only";
    await saveShopifyProductSyncState(localProduct, saved, handle, hashes, action);
    return {
      product_id: localProduct.id,
      title: localProduct.name,
      shopify_id: saved.id,
      handle,
      action,
      changed: changeList,
      variants: variantCount,
      images_uploaded: imageResult.uploaded,
      images_skipped: imageResult.skipped,
      collections: collections.length,
      shopify_status: saved.status || product.status,
      stock_total: totalLocalProductStock(localProduct, variations),
      warnings
    };
  }

  // Producto nuevo: ahora sí preparamos imágenes y lo creamos completo.
  ({ product, handle, variations, variantPayloads } = await buildShopifyProductPayload(localProduct, { warnings, includeImages: true }));
  const newHashes = buildShopifyProductHashes(localProduct, product, variantPayloads);
  try {
    saved = (await shopifyRequest(`/products.json`, { method: "POST", body: { product } })).product;
  } catch (error) {
    if (isImageUrlInvalidError(error) && product.images?.length) {
      warnings.push({
        type: "IMAGE_URL_INVALIDA_SHOPIFY",
        product_id: localProduct.id,
        name: localProduct.name,
        color: (localProduct.variations || []).map(variantColorText).filter(Boolean).join(", ") || "Sin color",
        error: "Shopify rechazó una o más imágenes. Se sincronizó el producto sin imágenes.",
        detail: error.message
      });
      product = { ...product, images: [] };
      saved = (await shopifyRequest(`/products.json`, { method: "POST", body: { product } })).product;
    } else if (isDuplicateVariantError(error)) {
      const used = new Set();
      product.variants = variantPayloads.map((vp, idx) => ({
        option1: makeUniqueOptionLabel(`${vp.option1} · ${vp.sku || idx + 1}`, used, vp.sku || idx + 1),
        price: vp.price,
        sku: vp.sku,
        inventory_management: "shopify",
        taxable: false
      }));
      saved = (await shopifyRequest(`/products.json`, { method: "POST", body: { product } })).product;
    } else {
      throw error;
    }
  }
  action = "created";
  const savedVariants = saved.variants || [];
  for (let i = 0; i < Math.min(savedVariants.length, variations.length); i++) {
    await saveShopifyVariantSyncState(variations[i] || {}, savedVariants[i] || {}, saved.id);
    await setInventoryLevel(savedVariants[i].inventory_item_id, variations[i].qty, locationId);
  }
  const collections = await syncShopifyCollectionsForProduct(saved.id, localProduct, warnings);
  await saveShopifyProductSyncState(localProduct, saved, handle, newHashes, action);
  return { product_id: localProduct.id, title: localProduct.name, shopify_id: saved.id, handle, action, variants: savedVariants.length, collections: collections.length, shopify_status: saved.status || product.status, stock_total: totalLocalProductStock(localProduct, variations), warnings };
}

export async function testShopifyConnection() {
  const cfg = assertShopifyReady();
  const shop = await shopifyRequest(`/shop.json`);
  const locations = await shopifyRequest(`/locations.json?limit=3`);
  return {
    ok: true,
    mode: cfg.syncMode,
    store: cfg.storeDomain,
    shop: shop?.shop?.name || cfg.storeDomain,
    locations: (locations.locations || []).map(l => ({ id: l.id, name: l.name }))
  };
}

export async function listShopifySchedules() { return query(`SELECT * FROM shopify_sync_schedules ORDER BY id DESC`, {}); }
export async function saveShopifySchedule(payload = {}) { const frequency = String(payload.frequency || "DAILY").toUpperCase(); if (!VALID_FREQ.has(frequency)) throw new Error("Frecuencia inválida."); const scheduledTime = normalizeTime(payload.scheduled_time || "02:00"); const weekday = frequency === "WEEKLY" ? Math.max(1, Math.min(7, Number(payload.weekday || 1))) : null; const monthDay = frequency === "MONTHLY" ? Math.max(1, Math.min(31, Number(payload.month_day || 1))) : null; const syncMode = String(payload.sync_mode || "REPLACE_INVENTORY").toUpperCase(); const isActive = payload.is_active === false || payload.is_active === 0 || payload.is_active === "0" ? 0 : 1; if (payload.id) { await query(`UPDATE shopify_sync_schedules SET name=:name, frequency=:frequency, weekday=:weekday, month_day=:month_day, scheduled_time=:scheduled_time, sync_mode=:sync_mode, is_active=:is_active, updated_at=CURRENT_TIMESTAMP WHERE id=:id`, { id:Number(payload.id), name:payload.name || "Sincronización Shopify", frequency, weekday, month_day:monthDay, scheduled_time:scheduledTime, sync_mode:syncMode, is_active:isActive }); return (await query(`SELECT * FROM shopify_sync_schedules WHERE id=:id`, { id:Number(payload.id) }))[0]; } const result = await pool.execute(`INSERT INTO shopify_sync_schedules (name, frequency, weekday, month_day, scheduled_time, sync_mode, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)`, [payload.name || "Sincronización Shopify", frequency, weekday, monthDay, scheduledTime, syncMode, isActive]); const insertId = result[0].insertId; return (await query(`SELECT * FROM shopify_sync_schedules WHERE id=:id`, { id: insertId }))[0]; }
export async function buildInventoryPayload() { const rows = await query(`SELECT p.id AS product_id, p.name, pv.id AS variation_id, pv.sku, pv.qty FROM product_variations pv INNER JOIN products p ON p.id = pv.product_id WHERE COALESCE(pv.qty,0) > 0 ORDER BY p.name, pv.sku`, {}); return { total_variations: rows.length, total_stock: rows.reduce((a,r)=>a+Number(r.qty||0),0), items: rows }; }
export async function registerShopifySyncRun(scheduleId = null, triggeredBy = "MANUAL") {
  const cfg = assertShopifyReady();
  const localProducts = await fetchLocalProductsForShopify();
  const payload = { total_products: localProducts.length, total_variations: localProducts.reduce((a,p)=>a+(p.variations?.length||0),0), mode: cfg.syncMode };
  const [insertResult] = await pool.execute(`INSERT INTO shopify_sync_runs (schedule_id, triggered_by, status, message, payload_json) VALUES (?, ?, ?, ?, ?)`, [scheduleId || null, triggeredBy, "EJECUTANDO", "Sincronización Shopify iniciada.", JSON.stringify(payload)]);
  const runId = insertResult.insertId;
  try {
    const locationId = await getPrimaryLocationId();
    const results = [];
    const errors = [];
    for (let i = 0; i < localProducts.length; i++) {
      if (cancelledShopifyJobs.has(Number(runId))) {
        payload.cancelled_at = new Date().toISOString();
        payload.cancel_reason = "Cancelado manualmente desde el POS.";
        payload.results = results.slice(-50);
        payload.errors = errors.slice(-300);
        await updateShopifyRun(runId, "CANCELADO", `Sincronización Shopify detenida manualmente en ${payload.processed}/${payload.total_products}.`, payload);
        activeShopifyJobs.delete(Number(runId));
        cancelledShopifyJobs.delete(Number(runId));
        return;
      }
      const product = localProducts[i];
      try {
        const result = await syncOneProduct(product, locationId);
        results.push(result);
        if (Array.isArray(result.warnings) && result.warnings.length) errors.push(...result.warnings.map(w => ({ ...w, warning: true, at: new Date().toISOString() })));
      } catch (error) {
        errors.push({ product_id: product.id, name: product.name, sku: product.sku || "", category: [product.category_name, product.subcategory_name, product.subsubcategory_name, product.subsubsubcategory_name].filter(Boolean).join(" / "), error: error.message, at: new Date().toISOString() });
        console.error("Shopify sync product error:", { runId, product_id: product.id, name: product.name, error: error.message });
      }
      if ((i + 1) % 10 === 0) await new Promise(resolve => setTimeout(resolve, 900));
    }
    const status = errors.length ? "COMPLETADO_CON_ERRORES" : "COMPLETADO";
    const message = `Shopify: ${results.length} productos sincronizados${errors.length ? `, ${errors.length} con error` : ""}.`;
    const finalPayload = { ...payload, synced: results.length, errors_count: errors.length, results: results.slice(-50), errors: errors.slice(-300) };
    await pool.execute(`UPDATE shopify_sync_runs SET status=?, message=?, payload_json=? WHERE id=?`, [status, message, JSON.stringify(finalPayload), runId]);
    if (scheduleId) await query(`UPDATE shopify_sync_schedules SET last_run_at=CURRENT_TIMESTAMP WHERE id=:id`, { id:Number(scheduleId) });
    return { id: runId, status, message, payload_summary: { total_products: localProducts.length, synced: results.length, errors: errors.length, mode: cfg.syncMode }, errors: errors.slice(0, 10) };
  } catch (error) {
    await pool.execute(`UPDATE shopify_sync_runs SET status=?, message=? WHERE id=?`, ["ERROR", error.message, runId]);
    throw error;
  }
}

const activeShopifyJobs = new Map();
const cancelledShopifyJobs = new Set();
function shopifyJobPayloadBase(options = {}) {
  return {
    limit: options.limit || "all",
    product_id: options.product_id || options.productId || null,
    category_id: intOption(options, "category_id", "categoryId", "categoria_id", "categoriaId") || null,
    subcategory_id: intOption(options, "subcategory_id", "subcategoryId", "subcategoria_id", "subcategoriaId") || null,
    subsubcategory_id: intOption(options, "subsubcategory_id", "subsubcategoryId", "subsubcategoria_id", "subsubcategoriaId") || null,
    subsubsubcategory_id: intOption(options, "subsubsubcategory_id", "subsubsubcategoryId", "subsubsubcategoria_id", "subsubsubcategoriaId") || null,
    // Se conserva compatibilidad si algún request viejo manda tallas, pero la pantalla nueva filtra por categorías.
    sizes: normalizeSizeFilter(options.sizes || options.size || options.tallas || options.talla),
    mode: shopifyConfig().syncMode,
    started_at: new Date().toISOString(),
    processed: 0,
    synced: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors_count: 0,
    total_products: 0,
    total_variations: 0,
    last_product: ""
  };
}
async function updateShopifyRun(runId, status, message, payload) {
  await pool.execute(`UPDATE shopify_sync_runs SET status=?, message=?, payload_json=? WHERE id=?`, [status, message, JSON.stringify(payload || {}), runId]);
  activeShopifyJobs.set(Number(runId), { id: Number(runId), status, message, payload: payload || {}, updated_at: new Date().toISOString() });
}
async function processShopifySyncJob(runId, options = {}) {
  const cfg = assertShopifyReady();
  const payload = shopifyJobPayloadBase(options);
  try {
    if (cancelledShopifyJobs.has(Number(runId))) {
      payload.cancelled_at = new Date().toISOString();
      payload.cancel_reason = "Cancelado antes de iniciar.";
      await updateShopifyRun(runId, "CANCELADO", "Sincronización Shopify cancelada antes de iniciar.", payload);
      activeShopifyJobs.delete(Number(runId));
      cancelledShopifyJobs.delete(Number(runId));
      return;
    }
    const localProducts = await fetchLocalProductsForShopify(options);
    payload.total_products = localProducts.length;
    payload.total_variations = localProducts.reduce((a,p)=>a+(p.variations?.length||0),0);
    await updateShopifyRun(runId, "EJECUTANDO", "Sincronización Shopify en proceso.", payload);
    const locationId = await getPrimaryLocationId();
    const results = [];
    const errors = [];
    for (let i = 0; i < localProducts.length; i++) {
      if (cancelledShopifyJobs.has(Number(runId))) {
        payload.cancelled_at = new Date().toISOString();
        payload.cancel_reason = "Cancelado manualmente desde el POS.";
        payload.results = results.slice(-50);
        payload.errors = errors.slice(-300);
        await updateShopifyRun(runId, "CANCELADO", `Sincronización Shopify detenida manualmente en ${payload.processed}/${payload.total_products}.`, payload);
        activeShopifyJobs.delete(Number(runId));
        cancelledShopifyJobs.delete(Number(runId));
        return;
      }
      const product = localProducts[i];
      payload.processed = i + 1;
      payload.last_product = product.name || `Producto ${product.id}`;
      try {
        const result = await syncOneProduct(product, locationId);
        results.push(result);
        if (Array.isArray(result.warnings) && result.warnings.length) {
          const warningRows = result.warnings.map(w => ({ ...w, warning: true, at: new Date().toISOString() }));
          errors.push(...warningRows);
          payload.errors_count += warningRows.length;
        }
        if (result.action === "created") payload.created++;
        else if (result.action === "updated") payload.updated++;
        else if (result.action === "skipped") payload.skipped++;
        if (result.action !== "skipped") payload.synced++;
      } catch (error) {
        payload.errors_count++;
        errors.push({ product_id: product.id, name: product.name, sku: product.sku || "", category: [product.category_name, product.subcategory_name, product.subsubcategory_name, product.subsubsubcategory_name].filter(Boolean).join(" / "), error: error.message, at: new Date().toISOString() });
        console.error("Shopify sync product error:", { runId, product_id: product.id, name: product.name, error: error.message });
      }
      if ((i + 1) % 2 === 0 || i === localProducts.length - 1) {
        payload.results = results.slice(-20);
        payload.errors = errors.slice(-100);
        await updateShopifyRun(runId, "EJECUTANDO", `Procesando ${payload.processed}/${payload.total_products}.`, payload);
      }
      await new Promise(resolve => setTimeout(resolve, (i + 1) % 10 === 0 ? 900 : 180));
    }
    const status = errors.length ? "COMPLETADO_CON_ERRORES" : "COMPLETADO";
    const message = `Shopify: ${payload.synced} productos sincronizados${payload.skipped ? `, ${payload.skipped} omitidos` : ""}${errors.length ? `, ${errors.length} con error` : ""}.`;
    payload.completed_at = new Date().toISOString();
    payload.results = results.slice(-50);
    payload.errors = errors.slice(-300);
    await updateShopifyRun(runId, status, message, payload);
    activeShopifyJobs.delete(Number(runId));
    cancelledShopifyJobs.delete(Number(runId));
  } catch (error) {
    const payload = shopifyJobPayloadBase(options);
    payload.error = error.message;
    await updateShopifyRun(runId, "ERROR", error.message, payload);
    activeShopifyJobs.delete(Number(runId));
    cancelledShopifyJobs.delete(Number(runId));
  }
}
export async function cancelShopifySyncJob(runId) {
  const id = Number(runId);
  if (!id) throw new Error("ID de sincronización inválido.");
  const rows = await query(`SELECT id, status, message, payload_json FROM shopify_sync_runs WHERE id=:id`, { id });
  const row = rows[0];
  if (!row) throw new Error("No se encontró la sincronización Shopify.");
  const currentStatus = String(row.status || "");
  const finalStatuses = new Set(["COMPLETADO", "COMPLETADO_CON_ERRORES", "ERROR", "CANCELADO"]);
  let payload = {};
  try { payload = row.payload_json ? JSON.parse(row.payload_json) : {}; } catch (_) { payload = {}; }
  if (finalStatuses.has(currentStatus)) {
    return { id, status: currentStatus, message: row.message || "La sincronización ya no está activa.", payload };
  }
  payload.cancel_requested_at = new Date().toISOString();
  payload.cancel_reason = "Detención solicitada manualmente desde el POS.";
  cancelledShopifyJobs.add(id);
  if (activeShopifyJobs.has(id)) {
    await updateShopifyRun(id, "CANCELANDO", "Deteniendo sincronización Shopify. Terminará al cerrar el producto actual.", payload);
    return { id, status: "CANCELANDO", message: "Deteniendo sincronización Shopify. Terminará al cerrar el producto actual.", payload };
  }
  await updateShopifyRun(id, "CANCELADO", "Sincronización Shopify detenida manualmente.", payload);
  cancelledShopifyJobs.delete(id);
  activeShopifyJobs.delete(id);
  return { id, status: "CANCELADO", message: "Sincronización Shopify detenida manualmente.", payload };
}

export async function cancelActiveShopifySyncJob() {
  // Cancela cualquier sincronización activa, aunque haya sido disparada por el programador horario
  // y aunque el navegador no tenga guardado el ID del job.
  const activeIds = Array.from(activeShopifyJobs.keys()).map(Number).filter(Boolean).sort((a,b)=>b-a);
  if (activeIds.length) {
    // Marcar TODOS los jobs vivos en memoria como cancelados. Regresamos el más reciente,
    // pero dejamos los demás con bandera de cancelación para que también se apaguen.
    for (const activeId of activeIds) cancelledShopifyJobs.add(activeId);
    return cancelShopifySyncJob(activeIds[0]);
  }

  const rows = await query(`
    SELECT id, payload_json
    FROM shopify_sync_runs
    WHERE status IN ('EJECUTANDO','CANCELANDO')
      AND created_at >= DATE_SUB(NOW(), INTERVAL 12 HOUR)
    ORDER BY id DESC
  `, {});

  if (!rows.length) throw new Error("No hay sincronización Shopify activa para detener.");

  const now = new Date().toISOString();
  const ids = rows.map(r => Number(r.id)).filter(Boolean);
  for (const row of rows) {
    let payload = {};
    try { payload = row.payload_json ? JSON.parse(row.payload_json) : {}; } catch (_) { payload = {}; }
    payload.cancel_requested_at = now;
    payload.cancelled_at = now;
    payload.cancel_reason = "Detención forzada solicitada desde el POS para limpiar job horario o pegado.";
    await pool.execute(
      `UPDATE shopify_sync_runs SET status='CANCELADO', message='Sincronización Shopify detenida manualmente desde el POS.', payload_json=? WHERE id=?`,
      [JSON.stringify(payload), row.id]
    );
  }

  for (const id of ids) {
    cancelledShopifyJobs.add(id);
    activeShopifyJobs.delete(id);
  }

  return {
    id: ids[0],
    cancelled_ids: ids,
    status: "CANCELADO",
    message: `Se detuvieron ${ids.length} sincronización(es) Shopify activas o pegadas.`,
    payload: { cancelled_ids: ids, cancelled_at: now }
  };
}

export async function startShopifySyncJob(options = {}, triggeredBy = "MANUAL") {
  assertShopifyReady();
  const initialPayload = shopifyJobPayloadBase(options);
  const [insertResult] = await pool.execute(`INSERT INTO shopify_sync_runs (schedule_id, triggered_by, status, message, payload_json) VALUES (?, ?, ?, ?, ?)`, [options.schedule_id || null, triggeredBy, "EJECUTANDO", "Sincronización Shopify iniciada en segundo plano.", JSON.stringify(initialPayload)]);
  const runId = insertResult.insertId;
  activeShopifyJobs.set(Number(runId), { id: Number(runId), status: "EJECUTANDO", message: "Sincronización Shopify iniciada en segundo plano.", payload: initialPayload, updated_at: new Date().toISOString() });
  setTimeout(() => processShopifySyncJob(runId, options).catch(err => console.error("Shopify job error:", err.message)), 10);
  return { id: runId, status: "EJECUTANDO", message: "Sincronización Shopify iniciada en segundo plano.", payload_summary: initialPayload };
}
export async function getShopifySyncJobStatus(runId) {
  const id = Number(runId);
  const active = activeShopifyJobs.get(id);
  const rows = await query(`SELECT id, status, message, payload_json, created_at FROM shopify_sync_runs WHERE id=:id`, { id });
  const row = rows[0];
  if (!row) throw new Error("No se encontró la sincronización Shopify.");
  let payload = {};
  try { payload = row.payload_json ? JSON.parse(row.payload_json) : {}; } catch (_) { payload = {}; }
  return { id: row.id, status: row.status, message: row.message, payload, active: !!active, created_at: row.created_at };
}
export async function listShopifyRuns() { return query(`SELECT id, schedule_id, triggered_by, status, message, payload_json, created_at FROM shopify_sync_runs ORDER BY id DESC LIMIT 50`, {}); }
export async function registerShopifyOrderImport(payload = {}) { const shopifyOrderId = payload.shopify_order_id || payload.id || null; await ensureShopifyOrderImportTables(); const result = await pool.execute(`INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, status, payload_json) VALUES (?, ?, 'PENDIENTE_MAPEO', ?) ON DUPLICATE KEY UPDATE payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP`, [shopifyOrderId, payload.name || payload.order_number || null, JSON.stringify(payload)]); return { id: result[0].insertId || null, status: "PENDIENTE_MAPEO", message: "Pedido Shopify registrado para mapeo." }; }

function shopifyOrderWindowMinutes() {
  return Math.max(15, Number(process.env.SHOPIFY_ORDERS_LOOKBACK_MINUTES || 60 * 24 * 60));
}
function shopifyOrderAdminUrl(order = {}) {
  const cfg = shopifyConfig();
  return order.admin_graphql_api_id ? `https://${cfg.storeDomain}/admin/orders/${order.id}` : `https://${cfg.storeDomain}/admin/orders/${order.id}`;
}
function cleanPhone(value = '') { return String(value || '').replace(/[^\d+]/g, '').slice(0, 30); }
function firstNonEmpty(...values) { return values.find(v => v !== undefined && v !== null && String(v).trim() !== ''); }
function shopifyAddress(order = {}) {
  return order.shipping_address || order.billing_address || order.customer?.default_address || {};
}
function shopifyCustomerName(order = {}) {
  const a = shopifyAddress(order);
  const parts = [a.first_name, a.last_name].filter(Boolean).join(' ').trim();
  return firstNonEmpty(a.name, parts, `${order.customer?.first_name || ''} ${order.customer?.last_name || ''}`.trim(), order.email, `Cliente Shopify ${order.name || order.id}`);
}
function shopifyShippingCost(order = {}) {
  const lines = Array.isArray(order.shipping_lines) ? order.shipping_lines : [];
  const lineTotal = lines.reduce((sum, line) => sum + Number(line.price || line.discounted_price || 0), 0);
  return Number(order.total_shipping_price_set?.shop_money?.amount ?? lineTotal ?? 0) || 0;
}
function shopifyTrackingInfo(order = {}) {
  const fulfillments = Array.isArray(order.fulfillments) ? order.fulfillments : [];
  for (const f of fulfillments) {
    const url = firstNonEmpty(f.tracking_url, Array.isArray(f.tracking_urls) ? f.tracking_urls[0] : null);
    const num = firstNonEmpty(f.tracking_number, Array.isArray(f.tracking_numbers) ? f.tracking_numbers[0] : null);
    const company = firstNonEmpty(f.tracking_company, f.shipment_status);
    if (url || num || company) return { url, number: num, company };
  }
  return { url: null, number: null, company: null };
}
async function findOrCreateShopifyCustomer(order = {}, connection = pool) {
  const a = shopifyAddress(order);
  const email = String(firstNonEmpty(order.email, order.customer?.email, a.email, '') || '').trim();
  const phone = cleanPhone(firstNonEmpty(a.phone, order.phone, order.customer?.phone, ''));
  const name = shopifyCustomerName(order);
  if (email) {
    const [rows] = await connection.execute(`SELECT id FROM customers WHERE email = ? LIMIT 1`, [email]);
    if (rows.length) return rows[0].id;
  }
  if (phone) {
    const [rows] = await connection.execute(`SELECT id FROM customers WHERE phone = ? LIMIT 1`, [phone]);
    if (rows.length) return rows[0].id;
  }
  const street = [a.address1, a.address2].filter(Boolean).join(' ').trim() || null;
  const addressLine = [a.city, a.province || a.province_code, a.country_code || a.country].filter(Boolean).join(' - ') || null;
  const [result] = await connection.execute(`
    INSERT INTO customers (name, street, address_line, postal_code, phone, email, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [name, street, addressLine, a.zip || null, phone || null, email || null, `Creado automáticamente desde Shopify ${order.name || order.id}`]);
  return result.insertId;
}
async function findOrCreateShopifyShippingMethod(order = {}, connection = pool) {
  const line = Array.isArray(order.shipping_lines) ? order.shipping_lines[0] : null;
  const title = firstNonEmpty(line?.title, line?.code, 'Shopify');
  const name = `Shopify - ${title}`.slice(0, 120);
  const [rows] = await connection.execute(`SELECT id FROM shipping_methods WHERE name = ? LIMIT 1`, [name]);
  if (rows.length) return rows[0].id;
  const [result] = await connection.execute(`INSERT INTO shipping_methods (name, provider_type, default_cost, description) VALUES (?, ?, ?, ?)`, [name, 'shopify', shopifyShippingCost(order), 'Creado automáticamente por pedidos Shopify']);
  return result.insertId;
}
async function findVariationForShopifyLine(line = {}, connection = pool) {
  const sku = String(line.sku || '').trim();
  const variantId = line.variant_id ? String(line.variant_id) : null;
  if (variantId) {
    try {
      const [mapped] = await connection.execute(`
        SELECT pv.*
        FROM shopify_variant_sync_state sv
        INNER JOIN product_variations pv ON pv.id = sv.variation_id
        WHERE sv.shopify_variant_id = ?
        LIMIT 1
      `, [variantId]);
      if (mapped.length) return mapped[0];
    } catch (_) {}
  }
  if (sku) {
    const [rows] = await connection.execute(`SELECT * FROM product_variations WHERE sku = ? LIMIT 1`, [sku]);
    if (rows.length) return rows[0];
    const [rowsUpper] = await connection.execute(`SELECT * FROM product_variations WHERE UPPER(sku) = UPPER(?) LIMIT 1`, [sku]);
    if (rowsUpper.length) return rowsUpper[0];
  }
  return null;
}
function shopifyOrdersProjectOnly(options = {}) {
  return Boolean(options.project_only || options.no_inventory || options.preview_only || String(options.mode || '').toUpperCase() === 'PROJECT_ONLY');
}

function paidTotalFromShopify(order = {}) {
  const financial = String(order.financial_status || '').toLowerCase();
  const total = Number(order.total_price || order.current_total_price || 0) || 0;
  if (['paid','partially_refunded','authorized'].includes(financial)) return total;
  return 0;
}

async function createShopifyOrderShell(order = {}, missing = [], connection = pool) {
  const shopifyOrderId = String(order.id || order.admin_graphql_api_id || '').trim();
  const orderName = String(order.name || order.order_number || shopifyOrderId || '').trim();
  const customerId = await findOrCreateShopifyCustomer(order, connection);
  const shippingMethodId = await findOrCreateShopifyShippingMethod(order, connection);
  const subtotal = Number(order.subtotal_price || order.current_subtotal_price || 0) || 0;
  const shippingCost = shopifyShippingCost(order);
  const discount = Number(order.total_discounts || order.current_total_discounts || 0) || 0;
  const total = Number(order.total_price || order.current_total_price || (subtotal - discount + shippingCost)) || 0;
  const paidTotal = paidTotalFromShopify(order);
  const tracking = shopifyTrackingInfo(order);
  const gateway = firstNonEmpty(order.gateway, Array.isArray(order.payment_gateway_names) ? order.payment_gateway_names.join(', ') : null);
  const notes = [
    `Pedido importado automáticamente desde Shopify ${orderName}`,
    'ALERTA: se creó sin descontar inventario porque no se encontró ningún SKU/variant_id local.',
    missing.length ? `Productos no mapeados: ${missing.map(m => `${m.sku || m.title || 'producto'} x${m.quantity || 0}`).join(', ')}` : '',
    order.note ? `Nota Shopify: ${order.note}` : ''
  ].filter(Boolean).join('\n');

  const [orderResult] = await connection.execute(`
    INSERT INTO orders
      (order_type, customer_id, driver_id, shipping_method_id, payment_account_id, branch_id, shipping_cost, subtotal, discount_amount, total, paid_total, status, notes, master_override, branch_inventory_synced, payment_proof_url, account_reference,
       shopify_order_id, shopify_order_number, shopify_order_name, shopify_financial_status, shopify_fulfillment_status, shopify_order_url, shopify_gateway, shopify_raw_order,
       envia_tracking_number, envia_track_url, envia_status, envia_carrier)
    VALUES (?, ?, NULL, ?, NULL, NULL, ?, ?, ?, ?, ?, 'SHOPIFY', ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    'EXTERNAL', customerId, shippingMethodId, shippingCost, subtotal, discount, total, paidTotal,
    notes, 1, orderName,
    shopifyOrderId, String(order.order_number || ''), orderName, order.financial_status || null, order.fulfillment_status || null, shopifyOrderAdminUrl(order), gateway || null, JSON.stringify(order).slice(0, 65000),
    tracking.number || null, tracking.url || null, tracking.url ? 'SHOPIFY_GUIA' : null, tracking.company || null
  ]);
  return orderResult.insertId;
}

async function importOneShopifyOrder(order = {}, options = {}) {
  await ensureShopifyOrderImportTables();
  const shopifyOrderId = String(order.id || order.admin_graphql_api_id || '').trim();
  const orderName = String(order.name || order.order_number || shopifyOrderId || '').trim();
  if (!shopifyOrderId) return { status: 'SKIPPED', message: 'Pedido Shopify sin id.' };
  const connection = await pool.getConnection();
  const projectOnly = shopifyOrdersProjectOnly(options);
  const isCancelledInShopify = Boolean(order.cancelled_at || String(order.cancel_reason || '').trim());
  try {
    await connection.beginTransaction();
    const [existingOrders] = await connection.execute(`SELECT id, status, notes FROM orders WHERE shopify_order_id = ? LIMIT 1 FOR UPDATE`, [shopifyOrderId]);
    if (existingOrders.length) {
      const localOrder = existingOrders[0];
      if (isCancelledInShopify) {
        const previousStatus = String(localOrder.status || '').toUpperCase();
        if (previousStatus !== 'CANCELADO') {
          const [existingItems] = await connection.execute(`SELECT * FROM order_items WHERE order_id = ? FOR UPDATE`, [localOrder.id]);
          for (const item of existingItems) {
            if (Number(item.stock_discounted || 0) === 1) {
              await connection.execute(`UPDATE product_variations SET qty = qty + ? WHERE id = ?`, [Number(item.qty || 0), item.variation_id]);
              await connection.execute(`UPDATE order_items SET stock_discounted = 0 WHERE id = ?`, [item.id]);
            }
          }
          const cancelNote = `Cancelado automáticamente por Shopify ${orderName}${order.cancel_reason ? ` · Motivo: ${order.cancel_reason}` : ''}`;
          await connection.execute(`
            UPDATE orders
            SET status='CANCELADO',
                notes=TRIM(CONCAT(COALESCE(notes,''), CASE WHEN COALESCE(notes,'')='' THEN '' ELSE '\n' END, ?)),
                shopify_financial_status=?,
                shopify_fulfillment_status=?,
                shopify_raw_order=?,
                updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, [cancelNote, order.financial_status || null, order.fulfillment_status || null, JSON.stringify(order).slice(0, 65000), localOrder.id]);
        } else {
          await connection.execute(`
            UPDATE orders
            SET shopify_financial_status=?, shopify_fulfillment_status=?, shopify_raw_order=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=?
          `, [order.financial_status || null, order.fulfillment_status || null, JSON.stringify(order).slice(0, 65000), localOrder.id]);
        }
        await connection.execute(`
          INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, local_order_id, status, message, payload_json)
          VALUES (?, ?, ?, 'CANCELADO_ACTUALIZADO', 'Pedido existente marcado como CANCELADO por cancelación en Shopify. Si tenía inventario descontado, se regresó.', ?)
          ON DUPLICATE KEY UPDATE local_order_id=VALUES(local_order_id), status='CANCELADO_ACTUALIZADO', message=VALUES(message), payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP
        `, [shopifyOrderId, orderName, localOrder.id, JSON.stringify(order).slice(0, 65000)]);
        await connection.commit();
        await logShopifyOrderMovement(localOrder.id, orderName, [{ reason: 'Cancelado en Shopify' }]);
        return { status: 'CANCELADO_ACTUALIZADO', shopify_order_id: shopifyOrderId, local_order_id: localOrder.id, name: orderName, previous_status: previousStatus };
      }
      // Si ya existe y NO viene cancelado, no tocamos el status local.
      // Esto conserva el estado SHOPIFY o cualquier avance manual que ya tenga el pedido.
      await connection.execute(`
        INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, local_order_id, status, message, payload_json)
        VALUES (?, ?, ?, 'YA_IMPORTADO', 'Pedido ya existía en POS; no se reemplazó el status local.', ?)
        ON DUPLICATE KEY UPDATE local_order_id=VALUES(local_order_id), status='YA_IMPORTADO', message=VALUES(message), payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP
      `, [shopifyOrderId, orderName, localOrder.id, JSON.stringify(order).slice(0, 65000)]);
      await connection.commit();
      return { status: 'YA_IMPORTADO', shopify_order_id: shopifyOrderId, local_order_id: localOrder.id, name: orderName, preserved_status: localOrder.status };
    }
    if (isCancelledInShopify) {
      await connection.execute(`
        INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, status, message, payload_json)
        VALUES (?, ?, 'CANCELADO_SHOPIFY', 'Pedido cancelado en Shopify; no se importó porque no existía en POS.', ?)
        ON DUPLICATE KEY UPDATE status='CANCELADO_SHOPIFY', message=VALUES(message), payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP
      `, [shopifyOrderId, orderName, JSON.stringify(order).slice(0, 65000)]);
      await connection.commit();
      return { status: 'CANCELADO_SHOPIFY', shopify_order_id: shopifyOrderId, name: orderName };
    }

    const lineItems = Array.isArray(order.line_items) ? order.line_items : [];
    const items = [];
    const missing = [];
    for (const line of lineItems) {
      const variation = await findVariationForShopifyLine(line, connection);
      const qty = Number(line.quantity || 0);
      if (!variation || qty <= 0) {
        missing.push({ title: line.title, sku: line.sku || '', variant_id: line.variant_id || null, quantity: qty, reason: !variation ? 'No se encontró SKU/variant en POS' : 'Cantidad inválida' });
        continue;
      }
      items.push({ line, variation, qty, unit_price: Number(line.price || 0) || Number(variation.price || 0) });
    }

    if (!items.length) {
      const localOrderId = await createShopifyOrderShell(order, missing, connection);
      await connection.execute(`
        INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, local_order_id, status, message, payload_json)
        VALUES (?, ?, ?, 'IMPORTADO_SIN_MAPEO', ?, ?)
        ON DUPLICATE KEY UPDATE local_order_id=VALUES(local_order_id), status='IMPORTADO_SIN_MAPEO', message=VALUES(message), payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP
      `, [shopifyOrderId, orderName, localOrderId, 'Pedido importado al POS sin descontar inventario porque no se encontró SKU/variant_id local.', JSON.stringify({ order, missing }).slice(0, 65000)]);
      await connection.commit();
      await logShopifyOrderMovement(localOrderId, orderName, missing);
      return { status: 'IMPORTADO_SIN_MAPEO', shopify_order_id: shopifyOrderId, name: orderName, local_order_id: localOrderId, items: 0, missing };
    }

    const customerId = await findOrCreateShopifyCustomer(order, connection);
    const shippingMethodId = await findOrCreateShopifyShippingMethod(order, connection);
    const subtotal = Number(order.subtotal_price || order.current_subtotal_price || items.reduce((s, it) => s + it.qty * it.unit_price, 0)) || 0;
    const shippingCost = shopifyShippingCost(order);
    const discount = Number(order.total_discounts || order.current_total_discounts || 0) || 0;
    const total = Number(order.total_price || order.current_total_price || (subtotal - discount + shippingCost)) || 0;
    const paidTotal = paidTotalFromShopify(order);
    const tracking = shopifyTrackingInfo(order);
    const gateway = firstNonEmpty(order.gateway, Array.isArray(order.payment_gateway_names) ? order.payment_gateway_names.join(', ') : null);
    const notes = [
      `Pedido importado automáticamente desde Shopify ${orderName}`,
      missing.length ? `Productos no mapeados: ${missing.map(m => `${m.sku || m.title} x${m.quantity}`).join(', ')}` : '',
      order.note ? `Nota Shopify: ${order.note}` : ''
    ].filter(Boolean).join('\n');

    const [orderResult] = await connection.execute(`
      INSERT INTO orders
        (order_type, customer_id, driver_id, shipping_method_id, payment_account_id, branch_id, shipping_cost, subtotal, discount_amount, total, paid_total, status, notes, master_override, branch_inventory_synced, payment_proof_url, account_reference,
         shopify_order_id, shopify_order_number, shopify_order_name, shopify_financial_status, shopify_fulfillment_status, shopify_order_url, shopify_gateway, shopify_raw_order,
         envia_tracking_number, envia_track_url, envia_status, envia_carrier)
      VALUES (?, ?, NULL, ?, NULL, NULL, ?, ?, ?, ?, ?, 'SHOPIFY', ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      'EXTERNAL', customerId, shippingMethodId, shippingCost, subtotal, discount, total, paidTotal,
      notes, missing.length ? 1 : 0, orderName,
      shopifyOrderId, String(order.order_number || ''), orderName, order.financial_status || null, order.fulfillment_status || null, shopifyOrderAdminUrl(order), gateway || null, JSON.stringify(order).slice(0, 65000),
      tracking.number || null, tracking.url || null, tracking.url ? 'SHOPIFY_GUIA' : null, tracking.company || null
    ]);
    const localOrderId = orderResult.insertId;

    for (const item of items) {
      const variation = item.variation;
      const stockEnough = Number(variation.qty || 0) >= item.qty;
      if (!projectOnly && stockEnough) {
        await connection.execute(`UPDATE product_variations SET qty = qty - ? WHERE id = ?`, [item.qty, variation.id]);
      }
      await connection.execute(`
        INSERT INTO order_items (order_id, variation_id, sku, qty, unit_price, total_price, stock_snapshot, stock_discounted, forced_with_master_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [localOrderId, variation.id, variation.sku, item.qty, item.unit_price, item.qty * item.unit_price, Number(variation.qty || 0), (!projectOnly && stockEnough) ? 1 : 0, (!projectOnly && !stockEnough) ? 1 : 0]);
      if (projectOnly) missing.push({ title: item.line.title, sku: variation.sku, quantity: item.qty, reason: 'Solo proyectado desde Shopify; no descontó inventario.' });
      else if (!stockEnough) missing.push({ title: item.line.title, sku: variation.sku, quantity: item.qty, reason: `Stock insuficiente. Disponible: ${variation.qty}` });
    }

    await connection.execute(`
      INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, local_order_id, status, message, payload_json)
      VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE local_order_id=VALUES(local_order_id), status=VALUES(status), message=VALUES(message), payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP
    `, [shopifyOrderId, orderName, localOrderId, projectOnly ? 'IMPORTADO_PROYECTADO' : (missing.length ? 'IMPORTADO_CON_ALERTAS' : 'IMPORTADO'), projectOnly ? 'Pedido proyectado en POS sin descontar inventario.' : (missing.length ? JSON.stringify(missing).slice(0, 4000) : 'Pedido importado a POS con status SHOPIFY.'), JSON.stringify({ order, missing, project_only: projectOnly }).slice(0, 65000)]);

    await connection.commit();
    await logShopifyOrderMovement(localOrderId, orderName, missing);
    return { status: projectOnly ? 'IMPORTADO_PROYECTADO' : (missing.length ? 'IMPORTADO_CON_ALERTAS' : 'IMPORTADO'), shopify_order_id: shopifyOrderId, name: orderName, local_order_id: localOrderId, items: items.length, missing, project_only: projectOnly };
  } catch (error) {
    await connection.rollback();
    try {
      await pool.execute(`
        INSERT INTO shopify_order_imports (shopify_order_id, shopify_order_name, status, message, payload_json)
        VALUES (?, ?, 'ERROR', ?, ?)
        ON DUPLICATE KEY UPDATE status='ERROR', message=VALUES(message), payload_json=VALUES(payload_json), updated_at=CURRENT_TIMESTAMP
      `, [shopifyOrderId, orderName, error.message, JSON.stringify({ order, error: error.message }).slice(0, 65000)]);
    } catch (_) {}
    throw error;
  } finally {
    connection.release();
  }
}
async function logShopifyOrderMovement(localOrderId, orderName, alerts = []) {
  try {
    const { logMovement } = await import('./movementService.js');
    await logMovement({ movement_type: 'PEDIDO', action: 'Pedido Shopify importado', entity_table: 'orders', entity_id: localOrderId, detail: `${orderName}${alerts.length ? ` · alertas: ${alerts.length}` : ''}` });
  } catch (_) {}
}
export async function syncShopifyOrdersNow(options = {}) {
  assertShopifyReady();
  await ensureShopifyOrderImportTables();
  const minutes = Number(options.lookback_minutes || shopifyOrderWindowMinutes());
  const limit = Math.max(1, Math.min(250, Number(options.limit || process.env.SHOPIFY_ORDERS_SYNC_LIMIT || 250)));
  const createdAtMin = new Date(Date.now() - minutes * 60_000).toISOString();
  const checkedQueries = [];

  async function fetchOrdersWithParams(paramsObj = {}) {
    const queryParams = new URLSearchParams({ status: 'any', limit: String(limit), order: 'created_at desc', ...paramsObj });
    const path = `/orders.json?${queryParams.toString()}`;
    checkedQueries.push(path);
    const data = await shopifyRequest(path);
    return Array.isArray(data.orders) ? data.orders : [];
  }

  let incoming = [];
  if (options.full_scan || options.force_full_scan) {
    incoming = await fetchOrdersWithParams({});
  } else {
    incoming = await fetchOrdersWithParams({ created_at_min: createdAtMin });
    // Si no hay nada en la ventana, hacemos un fallback a los pedidos más recientes accesibles.
    // Con read_orders Shopify normalmente solo expone últimos 60 días; sin read_all_orders no veremos pedidos más antiguos.
    if (!incoming.length) incoming = await fetchOrdersWithParams({});
  }

  const results = [];
  for (const order of incoming) {
    try { results.push(await importOneShopifyOrder(order, options)); }
    catch (error) { results.push({ status: 'ERROR', shopify_order_id: order.id, name: order.name, error: error.message }); }
  }
  const importedStatuses = ['IMPORTADO','IMPORTADO_CON_ALERTAS','IMPORTADO_SIN_MAPEO','IMPORTADO_PROYECTADO'];
  const imported = results.filter(r => importedStatuses.includes(r.status)).length;
  const already_imported = results.filter(r => r.status === 'YA_IMPORTADO').length;
  const cancelled_updated = results.filter(r => r.status === 'CANCELADO_ACTUALIZADO').length;
  const cancelled_skipped = results.filter(r => r.status === 'CANCELADO_SHOPIFY').length;
  const with_alerts = results.filter(r => ['IMPORTADO_CON_ALERTAS','IMPORTADO_SIN_MAPEO','IMPORTADO_PROYECTADO'].includes(r.status)).length;
  const projected_only = results.filter(r => r.status === 'IMPORTADO_PROYECTADO').length;
  const errors = results.filter(r => r.status === 'ERROR').length;
  return {
    checked: incoming.length,
    imported,
    already_imported,
    cancelled_updated,
    cancelled_skipped,
    with_alerts,
    errors,
    projected_only,
    project_only: shopifyOrdersProjectOnly(options),
    results,
    lookback_minutes: minutes,
    limit,
    checked_queries: checkedQueries,
    note: incoming.length ? '' : 'Shopify no devolvió pedidos. Con read_orders solo se pueden leer pedidos dentro de la ventana accesible por Shopify; para históricos antiguos se requiere read_all_orders.'
  };
}

let shopifyOrderSchedulerStarted = false;
const SHOPIFY_ORDERS_INTERVAL_MS = Math.max(60_000, Number(process.env.SHOPIFY_ORDERS_INTERVAL_MS || 15 * 60_000));
export function startShopifyOrderScheduler() {
  if (shopifyOrderSchedulerStarted) return;
  shopifyOrderSchedulerStarted = true;
  const enabled = String(process.env.SHOPIFY_ORDERS_SYNC_ENABLED ?? 'true').toLowerCase() !== 'false';
  if (!enabled) {
    console.log('Shopify orders scheduler desactivado por SHOPIFY_ORDERS_SYNC_ENABLED=false');
    return;
  }
  const run = () => syncShopifyOrdersNow({ triggered_by: 'TIMER' }).catch(err => console.error('Shopify orders scheduler error:', err.message));
  console.log(`Shopify orders scheduler activo cada ${SHOPIFY_ORDERS_INTERVAL_MS}ms`);
  setTimeout(run, 20_000);
  setInterval(run, SHOPIFY_ORDERS_INTERVAL_MS);
}

const SHOPIFY_SCHEDULER_INTERVAL_MS = Math.max(30_000, Number(process.env.SHOPIFY_SCHEDULER_INTERVAL_MS || 60_000));
function schedulerTimeZone(){ return String(process.env.SHOPIFY_SCHEDULER_TZ || process.env.TZ || "America/Mexico_City").trim() || "America/Mexico_City"; }
function zonedParts(date = new Date(), timeZone = schedulerTimeZone()){
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(p => [p.type, p.value]));
  const hour = Number(parts.hour === "24" ? 0 : parts.hour);
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`
  };
}
function localIsoDay(parts){
  // ISO weekday without depender del huso horario del servidor.
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() || 7;
}
function scheduleLocalNow(){
  const tz = schedulerTimeZone();
  const parts = zonedParts(new Date(), tz);
  return { timeZone: tz, ...parts, iso_weekday: localIsoDay(parts) };
}
function lastRunRecently(schedule, now = new Date()){
  const last = schedule.last_run_at ? new Date(schedule.last_run_at) : null;
  if (!last || Number.isNaN(last.getTime())) return false;
  const diff = now - last;
  if (diff < 55 * 60 * 1000) return true; // evita doble ejecución dentro de la misma hora/minuto.
  const freq = String(schedule.frequency || "DAILY").toUpperCase();
  if (freq === "WEEKLY") return diff < 6 * 24 * 60 * 60 * 1000;
  if (freq === "MONTHLY") return diff < 26 * 24 * 60 * 60 * 1000;
  return diff < 20 * 60 * 60 * 1000;
}
function isDue(schedule, now = new Date()) {
  const [hRaw, mRaw] = String(schedule.scheduled_time || "00:00").slice(0,5).split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 2;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const parts = zonedParts(now, schedulerTimeZone());
  if (parts.hour !== h || parts.minute !== m) return false;
  if (lastRunRecently(schedule, now)) return false;
  const frequency = String(schedule.frequency || "DAILY").toUpperCase();
  if (frequency === "WEEKLY") return Number(schedule.weekday || 1) === localIsoDay(parts);
  if (frequency === "MONTHLY") return Number(schedule.month_day || 1) === parts.day;
  return true;
}
async function hasRunningShopifyJob(){
  if (activeShopifyJobs.size) return true;
  const rows = await query(`
    SELECT COUNT(*) AS total
    FROM shopify_sync_runs
    WHERE status IN ('EJECUTANDO','CANCELANDO')
      AND created_at >= DATE_SUB(NOW(), INTERVAL 6 HOUR)
  `, {});
  return Number(rows?.[0]?.total || 0) > 0;
}
async function markStaleShopifyJobs(){
  await pool.execute(`
    UPDATE shopify_sync_runs
    SET status='ERROR', message=CONCAT(COALESCE(message,''), ' | Job marcado como stale por el programador automático.')
    WHERE status IN ('EJECUTANDO','CANCELANDO')
      AND created_at < DATE_SUB(NOW(), INTERVAL 6 HOUR)
  `);
}
export async function runDueShopifySchedules() {
  await markStaleShopifyJobs();
  const schedules = await query(`SELECT * FROM shopify_sync_schedules WHERE is_active=1`, {});
  const ran = [];
  if (!schedules.length) return ran;
  if (await hasRunningShopifyJob()) return ran;
  for (const schedule of schedules) {
    if (isDue(schedule)) {
      const job = await startShopifySyncJob({ schedule_id: schedule.id, limit: "all" }, "TIMER");
      ran.push(job);
      await query(`UPDATE shopify_sync_schedules SET last_run_at=CURRENT_TIMESTAMP WHERE id=:id`, { id:Number(schedule.id) });
      break; // un job automático a la vez para no cruzar datos ni saturar Shopify.
    }
  }
  return ran;
}
export async function getShopifySchedulerStatus(){
  const schedules = await query(`SELECT * FROM shopify_sync_schedules ORDER BY id DESC`, {});
  const recentRuns = await query(`SELECT id, schedule_id, triggered_by, status, message, created_at FROM shopify_sync_runs ORDER BY id DESC LIMIT 10`, {});
  return {
    enabled: timerStarted,
    interval_ms: SHOPIFY_SCHEDULER_INTERVAL_MS,
    time_zone: schedulerTimeZone(),
    now: scheduleLocalNow(),
    active_jobs: activeShopifyJobs.size,
    schedules,
    recent_runs: recentRuns
  };
}
let timerStarted = false;
export function startShopifyScheduler() {
  if (timerStarted) return;
  timerStarted = true;
  console.log(`Shopify scheduler activo cada ${SHOPIFY_SCHEDULER_INTERVAL_MS}ms en zona ${schedulerTimeZone()}`);
  setTimeout(() => { runDueShopifySchedules().catch(err => console.error("Shopify scheduler error:", err.message)); }, 5000);
  setInterval(() => { runDueShopifySchedules().catch(err => console.error("Shopify scheduler error:", err.message)); }, SHOPIFY_SCHEDULER_INTERVAL_MS);
}


function normalizeShopifyStatusV177(status = "active") {
  return String(status || "active").toLowerCase() === "draft" ? "draft" : "active";
}
async function saveShopifyStatusOnlyV177(productId, shopifyProduct = {}, action = "status_changed") {
  await pool.execute(`
    INSERT INTO shopify_product_sync_state (product_id, shopify_product_id, shopify_handle, shopify_status, last_action, last_synced_at)
    VALUES (?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE
      shopify_product_id=VALUES(shopify_product_id),
      shopify_handle=VALUES(shopify_handle),
      shopify_status=VALUES(shopify_status),
      last_action=VALUES(last_action),
      last_synced_at=NOW()
  `, [Number(productId), shopifyProduct?.id || null, shopifyProduct?.handle || null, normalizeShopifyStatusV177(shopifyProduct?.status || 'active'), action]);
}
export async function updateShopifyProductsStatus(payload = {}) {
  assertShopifyReady();
  const desiredStatus = normalizeShopifyStatusV177(payload.status || 'active');
  const productIds = [...new Set((payload.product_ids || payload.productIds || []).map(v => Number(v)).filter(Boolean))];
  if (!productIds.length) throw new Error('No se recibieron productos para cambiar estado en Shopify.');
  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await pool.execute(`SELECT p.id, p.name, s.shopify_product_id, s.shopify_handle FROM products p LEFT JOIN shopify_product_sync_state s ON s.product_id=p.id WHERE p.id IN (${placeholders})`, productIds);
  let changed = 0, skipped = 0, errors = 0, local_state_errors = 0;
  const items = [];
  const errorSamples = [];

  for (const row of rows || []) {
    try {
      let shopifyId = row.shopify_product_id ? Number(row.shopify_product_id) : null;
      let found = null;
      if (!shopifyId) {
        const handle = row.shopify_handle || `aycompro-${row.id}-${slugify(row.name)}`;
        found = await getShopifyProductByHandle(handle);
        if (found?.id) shopifyId = Number(found.id);
      }
      if (!shopifyId) {
        skipped++;
        items.push({ product_id: row.id, title: row.name, status:'NO_SINCRONIZADO', message:'No existe aún en Shopify.' });
        continue;
      }

      const updated = (await shopifyRequest(`/products/${shopifyId}.json`, {
        method:'PUT',
        body:{ product:{ id: shopifyId, status: desiredStatus } }
      })).product;

      changed++;

      try {
        await saveShopifyStatusOnlyV177(row.id, updated, desiredStatus === 'draft' ? 'set_draft' : 'set_active');
        items.push({ product_id: row.id, title: row.name, status: updated?.status || desiredStatus, shopify_id: updated?.id });
      } catch (localError) {
        local_state_errors++;
        console.error('shopify.status.local_state', { product_id: row.id, error: localError });
        items.push({
          product_id: row.id,
          title: row.name,
          status: updated?.status || desiredStatus,
          shopify_id: updated?.id,
          local_state_warning: localError.message
        });
      }
    } catch (error) {
      errors++;
      const message = error.message || String(error);
      if (errorSamples.length < 5) errorSamples.push({ product_id: row.id, title: row.name, message });
      items.push({ product_id: row.id, title: row.name, status:'ERROR', message });
    }
  }

  return {
    requested: productIds.length,
    found: (rows || []).length,
    changed,
    skipped,
    errors,
    local_state_errors,
    target_status: desiredStatus,
    first_error: errorSamples[0]?.message || '',
    error_samples: errorSamples,
    items
  };
}
