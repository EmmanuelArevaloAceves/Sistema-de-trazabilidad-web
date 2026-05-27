import QRCode from "qrcode";
import ExcelJS from "exceljs";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { pool, query } from "../db.js";
import { initialsFromName, buildBaseSku, buildVariationSku, buildQrText } from "../utils/sku.js";
import { uploadedFileUrl, deleteStorageByUrl } from "./storageService.js";


function readImageDimensionsFromBuffer(buffer) {
  if (!buffer || buffer.length < 24) return null;
  // PNG
  if (buffer[0] === 0x89 && buffer.toString("ascii", 1, 4) === "PNG") {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) { offset++; continue; }
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      if (length < 2) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      }
      offset += 2 + length;
    }
  }
  // GIF
  if (buffer.toString("ascii", 0, 3) === "GIF") {
    return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  }
  // WEBP VP8X / VP8 / VP8L
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buffer.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buffer.length >= 30) return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
    if (chunk === "VP8 " && buffer.length >= 30) return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L" && buffer.length >= 25) {
      const b0 = buffer[21], b1 = buffer[22], b2 = buffer[23], b3 = buffer[24];
      return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
    }
  }
  return null;
}

function getUploadedFileDimensions(file) {
  try {
    const filePath = file?.path || (file?.destination && file?.filename ? path.join(file.destination, file.filename) : "");
    if (!filePath || !fs.existsSync(filePath)) return null;
    const fd = fs.openSync(filePath, "r");
    const buffer = Buffer.alloc(65536);
    const bytes = fs.readSync(fd, buffer, 0, buffer.length, 0);
    fs.closeSync(fd);
    return readImageDimensionsFromBuffer(buffer.slice(0, bytes));
  } catch (_) {
    return null;
  }
}

function absoluteStorageUrl(url = "") {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const base = String(process.env.PUBLIC_BASE_URL || process.env.APP_URL || process.env.RAILWAY_PUBLIC_DOMAIN || "").trim();
  if (!base) return "";
  const normalizedBase = /^https?:\/\//i.test(base) ? base : `https://${base}`;
  return `${normalizedBase.replace(/\/+$/, "")}/${value.replace(/^\/+/, "")}`;
}

async function readImageDimensionsFromUrl(imageUrl = "") {
  const url = absoluteStorageUrl(imageUrl);
  if (!url || typeof fetch !== "function") return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return readImageDimensionsFromBuffer(Buffer.from(arr).slice(0, 512000));
  } catch (_) {
    return null;
  }
}



// V401 - Índice visual persistente para acelerar búsquedas por imagen.
// La tabla guarda las huellas visuales calculadas desde el navegador y relacionadas con product_id + image_url.
let productVisualIndexEnsured = false;
async function ensureProductVisualIndexTable() {
  if (productVisualIndexEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS product_visual_index (
      id INT AUTO_INCREMENT PRIMARY KEY,
      product_id INT NOT NULL,
      image_url VARCHAR(1024) NOT NULL,
      image_key VARCHAR(80) NOT NULL,
      feature_json LONGTEXT NULL,
      status VARCHAR(24) NOT NULL DEFAULT 'READY',
      needs_recalc TINYINT(1) NOT NULL DEFAULT 0,
      error_text VARCHAR(512) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_product_visual_image (product_id, image_key),
      KEY idx_product_visual_product (product_id),
      KEY idx_product_visual_recalc (needs_recalc),
      KEY idx_product_visual_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  productVisualIndexEnsured = true;
}

function visualImageKeyFromUrl(url = '') {
  const value = String(url || '').trim();
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `v${(hash >>> 0).toString(16)}`;
}

export async function listProductVisualIndex({ limit = 25000 } = {}) {
  await ensureProductVisualIndexTable();
  const safeLimit = Math.min(Math.max(Number(limit || 25000), 100), 60000);
  const rows = await query(`
    SELECT pvi.product_id, pvi.image_url, pvi.image_key, pvi.feature_json, pvi.status, pvi.needs_recalc, pvi.updated_at
    FROM product_visual_index pvi
    INNER JOIN products p ON p.id = pvi.product_id
    WHERE pvi.image_url IS NOT NULL AND pvi.image_url <> ''
    ORDER BY pvi.updated_at DESC
    LIMIT ${safeLimit}
  `);
  const targets = await query(`
    SELECT pi.product_id, pi.image_url, COALESCE(pvi.image_key, '') AS image_key, COALESCE(pvi.needs_recalc, 1) AS needs_recalc, COALESCE(pvi.status, 'MISSING') AS status
    FROM product_images pi
    INNER JOIN products p ON p.id = pi.product_id
    LEFT JOIN product_visual_index pvi
      ON pvi.product_id = pi.product_id AND pvi.image_key = :dummy_key
    WHERE pi.image_url IS NOT NULL AND pi.image_url <> ''
    ORDER BY pi.product_id DESC, COALESCE(pi.sort_order, 0), pi.id
    LIMIT ${safeLimit}
  `, { dummy_key: '__never__' });

  const current = new Map(rows.map(r => [`${Number(r.product_id)}|${visualImageKeyFromUrl(r.image_url)}`, r]));
  const targetRows = [];
  for (const t of targets) {
    const imageKey = visualImageKeyFromUrl(t.image_url);
    const existing = current.get(`${Number(t.product_id)}|${imageKey}`);
    if (!existing || Number(existing.needs_recalc || 0) === 1 || existing.status !== 'READY' || !existing.feature_json) {
      targetRows.push({ product_id: Number(t.product_id), image_url: t.image_url, image_key: imageKey, needs_recalc: existing ? Number(existing.needs_recalc || 0) : 1, status: existing?.status || 'MISSING' });
    }
  }
  return { rows, targets: targetRows, meta: { indexed: rows.length, pending: targetRows.length } };
}

export async function upsertProductVisualIndex(items = []) {
  await ensureProductVisualIndexTable();
  const clean = (items || []).filter(x => x && x.product_id && x.image_url && x.feature_json);
  if (!clean.length) return { saved: 0 };
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let saved = 0;
    for (const item of clean) {
      const productId = Number(item.product_id);
      const imageUrl = String(item.image_url || '').trim();
      const imageKey = String(item.image_key || visualImageKeyFromUrl(imageUrl)).slice(0, 80);
      const featureJson = typeof item.feature_json === 'string' ? item.feature_json : JSON.stringify(item.feature_json || {});
      await connection.execute(`
        INSERT INTO product_visual_index (product_id, image_url, image_key, feature_json, status, needs_recalc, error_text)
        VALUES (?, ?, ?, ?, 'READY', 0, NULL)
        ON DUPLICATE KEY UPDATE
          image_url = VALUES(image_url),
          feature_json = VALUES(feature_json),
          status = 'READY',
          needs_recalc = 0,
          error_text = NULL,
          updated_at = CURRENT_TIMESTAMP
      `, [productId, imageUrl, imageKey, featureJson]);
      saved++;
    }
    await connection.commit();
    return { saved };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function markProductVisualIndexDirty(productId) {
  const id = Number(productId || 0);
  if (!id) return { marked: 0 };
  await ensureProductVisualIndexTable();
  const result = await query(`
    UPDATE product_visual_index
    SET needs_recalc = 1, status = 'DIRTY', updated_at = CURRENT_TIMESTAMP
    WHERE product_id = :id
  `, { id });
  return { marked: result?.affectedRows || 0 };
}

export async function removeProductVisualIndexImage(productId, imageUrl) {
  await ensureProductVisualIndexTable();
  const id = Number(productId || 0);
  const key = visualImageKeyFromUrl(imageUrl || '');
  if (!id || !key) return { removed: 0 };
  const result = await query(`DELETE FROM product_visual_index WHERE product_id = :id AND image_key = :key`, { id, key });
  return { removed: result?.affectedRows || 0 };
}
async function backfillMainImageDimensionsForFilter(limit = 900) {
  await ensureProductImageDimensionColumns();
  const rows = await query(`
    SELECT pi.id, pi.image_url
    FROM product_images pi
    INNER JOIN (
      SELECT product_id, MIN(id) AS id
      FROM product_images
      WHERE COALESCE(sort_order, 0) = (
        SELECT COALESCE(MIN(pi2.sort_order), 0)
        FROM product_images pi2
        WHERE pi2.product_id = product_images.product_id
      )
      GROUP BY product_id
    ) main ON main.id = pi.id
    WHERE (pi.image_width IS NULL OR pi.image_height IS NULL OR pi.image_width = 0 OR pi.image_height = 0)
      AND pi.image_url IS NOT NULL
      AND pi.image_url <> ''
    ORDER BY pi.id DESC
    LIMIT :limit
  `, { limit: Math.max(1, Math.min(Number(limit || 900), 2000)) });

  let updated = 0;
  for (const row of rows) {
    const dims = await readImageDimensionsFromUrl(row.image_url);
    if (!dims?.width || !dims?.height) continue;
    await query(`
      UPDATE product_images
      SET image_width = :width, image_height = :height
      WHERE id = :id
    `, { id: row.id, width: dims.width, height: dims.height });
    updated++;
  }
  return updated;
}

let productImageDimsEnsured = false;
async function ensureProductImageDimensionColumns() {
  if (productImageDimsEnsured) return;
  try {
    const cols = await query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'product_images'
        AND column_name IN ('image_width','image_height')
    `);
    const set = new Set(cols.map(c => String(c.column_name || c.COLUMN_NAME)));
    if (!set.has("image_width")) {
      try { await query(`ALTER TABLE product_images ADD COLUMN image_width INT NULL AFTER image_url`); } catch (err) {
        if (!String(err?.message || '').toLowerCase().includes('duplicate')) throw err;
      }
    }
    if (!set.has("image_height")) {
      try { await query(`ALTER TABLE product_images ADD COLUMN image_height INT NULL AFTER image_width`); } catch (err) {
        if (!String(err?.message || '').toLowerCase().includes('duplicate')) throw err;
      }
    }
    productImageDimsEnsured = true;
  } catch (err) {
    console.error('ensureProductImageDimensionColumns', err);
    throw err;
  }
}


function validateNoDuplicateVariationSizes(variations = []) {
  const seen = new Map();
  for (const item of variations) {
    const sizeId = Number(item.size_id || 0);
    if (!sizeId) throw new Error("Cada variación debe tener talla.");
    if (seen.has(sizeId)) {
      const name = item.size_name || seen.get(sizeId) || sizeId;
      throw new Error(`No puedes repetir la talla ${name} en el mismo producto.`);
    }
    seen.set(sizeId, item.size_name || sizeId);
  }
}

async function validateSizesDoNotExist(connection, productId, variations = []) {
  const sizeIds = variations.map(v => Number(v.size_id || 0)).filter(Boolean);
  if (!sizeIds.length) return;
  const placeholders = sizeIds.map(() => "?").join(",");
  const [rows] = await connection.execute(
    `SELECT size_id, size_name FROM product_variations WHERE product_id = ? AND size_id IN (${placeholders}) LIMIT 1`,
    [Number(productId), ...sizeIds]
  );
  if (rows.length) {
    throw new Error(`No puedes repetir la talla ${rows[0].size_name || rows[0].size_id} en el mismo producto.`);
  }
}

function variationBaseSku(productName, item = {}) {
  return buildBaseSku(
    item.name || productName,
    item.color_name || item.color_code || '',
    item.size_tag_name || ''
  );
}

function uniqueGeneratedBaseSkus(productName, variations = []) {
  return [...new Set(
    variations
      .map(item => variationBaseSku(productName, item))
      .filter(Boolean)
  )];
}

function variationSkuRoot(productName, item = {}) {
  return initialsFromName(item.name || productName);
}

function uniqueGeneratedSkuRoots(productName, variations = []) {
  return [...new Set(
    variations
      .map(item => variationSkuRoot(productName, item))
      .filter(Boolean)
  )];
}

async function validateGeneratedSkuRootsAreAvailable(connection, skuRoots = [], excludeProductId = null) {
  const cleanSkuRoots = [...new Set((skuRoots || []).map(v => String(v || '').trim()).filter(Boolean))];
  if (!cleanSkuRoots.length) return;

  const clauses = cleanSkuRoots.map(() => 'pv.sku LIKE ?').join(' OR ');
  const params = cleanSkuRoots.map(root => `${root}-%`);

  let sql = `
    SELECT pv.sku, pv.product_id, p.name AS product_name
    FROM product_variations pv
    LEFT JOIN products p ON p.id = pv.product_id
    WHERE (${clauses})
  `;

  if (excludeProductId) {
    sql += ' AND pv.product_id <> ?';
    params.push(Number(excludeProductId));
  }

  sql += ' LIMIT 1';

  const [rows] = await connection.execute(sql, params);
  if (rows.length) {
    const found = rows[0];
    const conflictingRoot = cleanSkuRoots.find(root => String(found.sku || '').startsWith(`${root}-`)) || cleanSkuRoots[0];
    throw new Error(
      `No se puede guardar el producto porque las letras base del SKU "${conflictingRoot}" ya existen en el producto "${found.product_name || found.product_id}" con el SKU ${found.sku}. Cambia el nombre del producto para que el scanner no choque.`
    );
  }
}

async function findGeneratedSkuRootConflict(connection, skuRoots = [], excludeProductId = null) {
  const cleanSkuRoots = [...new Set((skuRoots || []).map(v => String(v || '').trim()).filter(Boolean))];
  if (!cleanSkuRoots.length) return null;

  const clauses = cleanSkuRoots.map(() => 'pv.sku LIKE ?').join(' OR ');
  const params = cleanSkuRoots.map(root => `${root}-%`);

  let sql = `
    SELECT pv.sku, pv.product_id, p.name AS product_name
    FROM product_variations pv
    LEFT JOIN products p ON p.id = pv.product_id
    WHERE (${clauses})
  `;

  if (excludeProductId) {
    sql += ' AND pv.product_id <> ?';
    params.push(Number(excludeProductId));
  }

  sql += ' LIMIT 1';

  const [rows] = await connection.execute(sql, params);
  if (!rows.length) return null;

  const found = rows[0];
  const conflictingRoot = cleanSkuRoots.find(root => String(found.sku || '').startsWith(`${root}-`)) || cleanSkuRoots[0];

  return {
    root: conflictingRoot,
    existing_sku: found.sku,
    existing_product_id: found.product_id,
    existing_product_name: found.product_name || '',
    reason: `Coincidencia en siglas SKU: ${conflictingRoot} ya existe en "${found.product_name || found.product_id}" con SKU ${found.sku}.`
  };
}

async function validateGeneratedBaseSkusAreAvailable(connection, baseSkus = [], excludeProductId = null) {
  const cleanBaseSkus = [...new Set((baseSkus || []).map(v => String(v || '').trim()).filter(Boolean))];
  if (!cleanBaseSkus.length) return;

  const clauses = cleanBaseSkus.map(() => 'pv.sku LIKE ?').join(' OR ');
  const params = cleanBaseSkus.map(base => `${base}-%`);
  let sql = `
    SELECT pv.sku, pv.product_id, p.name AS product_name
    FROM product_variations pv
    LEFT JOIN products p ON p.id = pv.product_id
    WHERE (${clauses})
  `;

  if (excludeProductId) {
    sql += ' AND pv.product_id <> ?';
    params.push(Number(excludeProductId));
  }

  sql += ' LIMIT 1';
  const [rows] = await connection.execute(sql, params);
  if (rows.length) {
    const found = rows[0];
    const conflictingBase = cleanBaseSkus.find(base => String(found.sku || '').startsWith(`${base}-`)) || cleanBaseSkus[0];
    throw new Error(
      `No se puede guardar el producto porque el SKU base ${conflictingBase} ya existe en el producto "${found.product_name || found.product_id}" con el SKU ${found.sku}. Cambia nombre, color o talla para evitar choque con el scanner.`
    );
  }
}

async function validateGeneratedFullSkusAreAvailable(connection, productName, variations = [], excludeProductId = null) {
  const skus = [...new Set((variations || []).map(item => buildVariationSku(
    item.name || productName,
    item.color_name || item.color_code || '',
    item.size_tag_name || '',
    item.size_name || ''
  )).filter(Boolean))];
  if (!skus.length) return;

  const placeholders = skus.map(() => '?').join(',');
  const params = [...skus];
  let sql = `
    SELECT pv.sku, pv.product_id, p.name AS product_name
    FROM product_variations pv
    LEFT JOIN products p ON p.id = pv.product_id
    WHERE pv.sku IN (${placeholders})
  `;
  if (excludeProductId) {
    sql += ' AND pv.product_id <> ?';
    params.push(Number(excludeProductId));
  }
  sql += ' LIMIT 1';
  const [rows] = await connection.execute(sql, params);
  if (rows.length) {
    const found = rows[0];
    throw new Error(
      `No se puede guardar el producto porque el SKU ${found.sku} ya existe en el producto "${found.product_name || found.product_id}". Esto puede chocar con el scanner.`
    );
  }
}

const PRODUCT_SEARCH_STOPWORDS = new Set(["a", "al", "algo", "busca", "buscar", "con", "dame", "de", "del", "el", "en", "filtra", "filtrar", "la", "las", "lista", "listado", "los", "me", "por", "producto", "productos", "que", "quiero", "todo", "todos", "toda", "todas", "un", "una", "y"]);
const PRODUCT_SEARCH_SYNONYMS = new Map([
  ["ropjo", ["rojo", "red"]],
  ["rojo", ["red", "roja"]],
  ["roja", ["red", "rojo"]],
  ["azul", ["blue"]],
  ["negro", ["black", "negra"]],
  ["negra", ["black", "negro"]],
  ["blanco", ["white", "blanca"]],
  ["blanca", ["white", "blanco"]],
  ["verde", ["green"]],
  ["amarillo", ["yellow", "amarilla"]],
  ["amarilla", ["yellow", "amarillo"]],
  ["morado", ["purple", "morada"]],
  ["morada", ["purple", "morado"]],
  ["rosa", ["pink"]],
  ["gris", ["gray", "grey"]],
  ["cafe", ["brown", "marron"]],
  ["marron", ["brown", "cafe"]],
  ["naranja", ["orange"]],
  ["playera", ["camiseta", "shirt", "tee"]],
  ["camiseta", ["playera", "shirt", "tee"]],
  ["manga", ["sleeve"]],
  ["corta", ["short", "corto"]],
  ["larga", ["long"]]
]);

function productSearchGroups(search = "") {
  return String(search || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[#?¿!¡.,;:()[\]{}"'`´]/g, " ")
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean)
    .filter(t => t.length > 1 || /^\d+$/.test(t))
    .filter(t => !PRODUCT_SEARCH_STOPWORDS.has(t))
    .slice(0, 8)
    .map(token => [...new Set([token, ...(PRODUCT_SEARCH_SYNONYMS.get(token) || [])])]);
}

export async function buildProductWhere(filters = {}) {
  let where = "WHERE 1=1";
  const params = {};

  if (filters.search) {
    const groups = productSearchGroups(filters.search);
    const fields = ["p.name", "p.description", "pv.sku", "pv.color_name", "pv.size_name", "pv.sub_size_name", "c.name", "sc.name", "ssc.name", "sss.name", "ssss.name"];
    if (groups.length) {
      groups.forEach((group, groupIdx) => {
        const options = group.slice(0, 4).map((token, tokenIdx) => {
          const key = `search_${groupIdx}_${tokenIdx}`;
          params[key] = `%${token}%`;
          return fields.map(field => `${field} LIKE :${key}`).join(" OR ");
        });
        where += ` AND (${options.map(part => `(${part})`).join(" OR ")})`;
      });
    } else {
      where += " AND (p.name LIKE :search OR p.description LIKE :search OR pv.sku LIKE :search OR pv.color_name LIKE :search OR pv.size_name LIKE :search OR pv.sub_size_name LIKE :search OR c.name LIKE :search OR sc.name LIKE :search OR ssc.name LIKE :search OR sss.name LIKE :search OR ssss.name LIKE :search)";
      params.search = `%${filters.search}%`;
    }
  }
  if (Array.isArray(filters.product_ids) && filters.product_ids.length) {
    const ids = [...new Set(filters.product_ids.map(Number).filter(Boolean))];
    if (ids.length) where += ` AND p.id IN (${ids.join(",")})`;
  }
  if (filters.category_id) { where += " AND p.category_id = :category_id"; params.category_id = Number(filters.category_id); }
  if (filters.subcategory_id) { where += " AND p.subcategory_id = :subcategory_id"; params.subcategory_id = Number(filters.subcategory_id); }
  if (filters.subsubcategory_id) { where += " AND p.subsubcategory_id = :subsubcategory_id"; params.subsubcategory_id = Number(filters.subsubcategory_id); }
  if (filters.subsubsubcategory_id) { where += " AND p.subsubsubcategory_id = :subsubsubcategory_id"; params.subsubsubcategory_id = Number(filters.subsubsubcategory_id); }
  if (filters.subsubsubsubcategory_id) { where += " AND p.subsubsubsubcategory_id = :subsubsubsubcategory_id"; params.subsubsubsubcategory_id = Number(filters.subsubsubsubcategory_id); }
  if (filters.min_price) { where += " AND pv.price >= :min_price"; params.min_price = Number(filters.min_price); }
  if (filters.max_price) { where += " AND pv.price <= :max_price"; params.max_price = Number(filters.max_price); }
  if (filters.min_qty) {
    where += " AND p.id IN (SELECT pv_qty.product_id FROM product_variations pv_qty GROUP BY pv_qty.product_id HAVING COALESCE(SUM(pv_qty.qty),0) >= :min_qty)";
    params.min_qty = Number(filters.min_qty);
  }
  if (filters.max_qty) {
    where += " AND p.id IN (SELECT pv_qty.product_id FROM product_variations pv_qty GROUP BY pv_qty.product_id HAVING COALESCE(SUM(pv_qty.qty),0) <= :max_qty)";
    params.max_qty = Number(filters.max_qty);
  }
  if (filters.variation_min_qty !== undefined && filters.variation_min_qty !== null && filters.variation_min_qty !== '') {
    where += " AND pv.qty >= :variation_min_qty";
    params.variation_min_qty = Number(filters.variation_min_qty);
  }
  if (filters.variation_max_qty !== undefined && filters.variation_max_qty !== null && filters.variation_max_qty !== '') {
    where += " AND pv.qty <= :variation_max_qty";
    params.variation_max_qty = Number(filters.variation_max_qty);
  }
  if (filters.date_from) { where += " AND DATE(p.created_at) >= :date_from"; params.date_from = filters.date_from; }
  if (filters.date_to) { where += " AND DATE(p.created_at) <= :date_to"; params.date_to = filters.date_to; }
  if (filters.size_id) { where += " AND pv.size_id = :size_id"; params.size_id = Number(filters.size_id); }
  if (filters.color_id) { where += " AND pv.color_id = :color_id"; params.color_id = Number(filters.color_id); }

  const visualHexRaw = String(filters.visual_hex || filters.color_hex_like || '').trim().replace('#','');
  if (/^[0-9a-fA-F]{6}$/.test(visualHexRaw)) {
    const visualRadius = Math.max(1, Math.min(Number(filters.visual_color_radius || 95), 260));
    const hexExpr = "REPLACE(COALESCE(NULLIF(color_filter.hex_value,''), NULLIF(pv_color.color_code,'')), '#', '')";
    const distanceExpr = `SQRT(
      POW(CONV(SUBSTRING(${hexExpr},1,2),16,10) - :visual_r, 2) +
      POW(CONV(SUBSTRING(${hexExpr},3,2),16,10) - :visual_g, 2) +
      POW(CONV(SUBSTRING(${hexExpr},5,2),16,10) - :visual_b, 2)
    )`;
    where += ` AND p.id IN (
      SELECT DISTINCT pv_color.product_id
      FROM product_variations pv_color
      LEFT JOIN colors color_filter ON color_filter.id = pv_color.color_id
      WHERE ${hexExpr} REGEXP '^[0-9A-Fa-f]{6}$'
        AND ${distanceExpr} <= :visual_color_radius
    )`;
    params.visual_r = parseInt(visualHexRaw.slice(0,2), 16);
    params.visual_g = parseInt(visualHexRaw.slice(2,4), 16);
    params.visual_b = parseInt(visualHexRaw.slice(4,6), 16);
    params.visual_color_radius = visualRadius;
  }

  const imageWidth = filters.image_width !== undefined && filters.image_width !== null && filters.image_width !== '' ? Number(filters.image_width) : null;
  const imageHeight = filters.image_height !== undefined && filters.image_height !== null && filters.image_height !== '' ? Number(filters.image_height) : null;
  const invertImageSize = String(filters.image_size_not || filters.image_not || '').toLowerCase() === '1' || String(filters.image_size_not || '').toLowerCase() === 'true';

  if ((imageWidth && imageWidth > 0) || (imageHeight && imageHeight > 0)) {
    await ensureProductImageDimensionColumns();
    const mainImageSubquery = `SELECT pi_dim.id FROM product_images pi_dim WHERE pi_dim.product_id = p.id ORDER BY COALESCE(pi_dim.sort_order,0), pi_dim.id LIMIT 1`;
    const matchParts = [];
    if (imageWidth && imageWidth > 0) { matchParts.push("pi_main.image_width = :image_width"); params.image_width = imageWidth; }
    if (imageHeight && imageHeight > 0) { matchParts.push("pi_main.image_height = :image_height"); params.image_height = imageHeight; }
    const matchSql = matchParts.join(" AND ");
    if (invertImageSize) {
      where += ` AND (pi_main.id IS NULL OR pi_main.image_width IS NULL OR pi_main.image_height IS NULL OR NOT (${matchSql}))`;
    } else {
      where += ` AND pi_main.id IS NOT NULL AND pi_main.image_width IS NOT NULL AND pi_main.image_height IS NOT NULL AND ${matchSql}`;
    }
  }

  return { where, params };
}


function exportImageFilename(url = '', fallback = 'imagen') {
  const raw = String(url || '').split('?')[0].split('#')[0];
  let name = raw.split('/').filter(Boolean).pop() || fallback;
  try { name = decodeURIComponent(name); } catch (_) {}
  name = name.replace(/[<>:"/\|?*\x00-\x1F]/g, '').trim() || fallback;
  return name;
}

export async function listProductImagesForExport(filters = {}) {
  await ensureProductImageDimensionColumns();
  const normalizedFilters = { ...(filters || {}) };
  // En Acciones masivas, min_qty/max_qty son rango de stock por variación.
  if (normalizedFilters.min_qty !== undefined && normalizedFilters.min_qty !== null && normalizedFilters.min_qty !== "") {
    normalizedFilters.variation_min_qty = normalizedFilters.min_qty;
    delete normalizedFilters.min_qty;
  }
  if (normalizedFilters.max_qty !== undefined && normalizedFilters.max_qty !== null && normalizedFilters.max_qty !== "") {
    normalizedFilters.variation_max_qty = normalizedFilters.max_qty;
    delete normalizedFilters.max_qty;
  }

  const { where, params } = await buildProductWhere(normalizedFilters);

  // Exportar TODAS las imágenes de los productos que entran en el filtro.
  // Primero se filtran productos con sus variaciones/categorías; después se unen todas sus imágenes.
  const rows = await query(`
    SELECT DISTINCT
      pi.id AS image_id,
      pi.image_url,
      pi.sort_order,
      p.id AS product_id,
      p.name AS product_name,
      (SELECT pv2.sku FROM product_variations pv2 WHERE pv2.product_id = p.id ORDER BY pv2.id LIMIT 1) AS sku
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    LEFT JOIN product_images pi_main ON pi_main.id = (
      SELECT pi_filter.id
      FROM product_images pi_filter
      WHERE pi_filter.product_id = p.id
      ORDER BY COALESCE(pi_filter.sort_order, 0), pi_filter.id
      LIMIT 1
    )
    LEFT JOIN product_variations pv ON pv.product_id = p.id
    INNER JOIN product_images pi ON pi.product_id = p.id
    ${where}
    ORDER BY p.id DESC, COALESCE(pi.sort_order,0) ASC, pi.id ASC
  `, params);

  const seenImages = new Set();
  const items = [];
  let duplicated = 0;

  for (const row of rows) {
    const url = String(row.image_url || '').trim();
    if (!url) continue;

    const filename = exportImageFilename(url, `${row.sku || row.product_id || 'imagen'}-${row.image_id || items.length + 1}.jpg`);
    const imageKey = `${String(row.product_id || '')}|${url.toLowerCase()}|${filename.toLowerCase()}`;
    if (seenImages.has(imageKey)) { duplicated += 1; continue; }

    seenImages.add(imageKey);
    items.push({
      image_id: row.image_id,
      product_id: row.product_id,
      product_name: row.product_name || '',
      sku: row.sku || '',
      image_url: url,
      filename
    });
  }

  return {
    total_raw: rows.length,
    total: items.length,
    duplicates_skipped: duplicated,
    dedupe_by: 'product_id_image_url_filename',
    mode: 'all_images_per_filtered_product',
    items
  };
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC32_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function buildZip(entries = []) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = dosDateTime(new Date());

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data || '');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(now.dosTime, 10);
    local.writeUInt16LE(now.dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, nameBuffer, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(now.dosTime, 12);
    central.writeUInt16LE(now.dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const localData = Buffer.concat(localParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(localData.length, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([localData, centralDir, end]);
}

function safeZipPathName(name = 'imagen.jpg') {
  return String(name || 'imagen.jpg')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 160) || 'imagen.jpg';
}

async function readImageBufferForExport(imageUrl = '') {
  const raw = String(imageUrl || '').trim();
  if (!raw) return null;

  if (raw.startsWith('/uploads/')) {
    const relative = raw.replace(/^\/uploads\//, '');
    const candidates = [
      path.resolve(process.cwd(), 'uploads', relative),
      path.resolve(process.cwd(), relative),
      path.resolve('uploads', relative)
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) return fs.readFileSync(filePath);
    }
  }

  const url = absoluteStorageUrl(raw);
  if (!url || typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timeout);
  }
}

export async function exportProductImagesZip(filters = {}) {
  const list = await listProductImagesForExport(filters);
  const entries = [];
  const skipped = [];
  const productImageCounter = new Map();
  const usedNames = new Set();

  for (const item of list.items || []) {
    try {
      const buffer = await readImageBufferForExport(item.image_url);
      if (!buffer?.length) {
        skipped.push({ product_id: item.product_id, filename: item.filename, reason: 'No se pudo leer la imagen' });
        continue;
      }

      const ext = path.extname(item.filename || '').toLowerCase() || '.jpg';
      const productKey = String(item.product_id || item.product_name || 'producto');
      const nextIndex = (productImageCounter.get(productKey) || 0) + 1;
      productImageCounter.set(productKey, nextIndex);

      // Nombre solicitado:
      // Principal: NOMBRE DEL PRODUCTO.jpg
      // Segunda:   NOMBRE DEL PRODUCTO 2.jpg
      // Tercera:   NOMBRE DEL PRODUCTO 3.jpg
      const cleanProductName = safeZipPathName(item.product_name || item.sku || `producto-${item.product_id || ''}`).replace(/\.[a-z0-9]+$/i, '');
      const baseName = nextIndex === 1 ? cleanProductName : `${cleanProductName} ${nextIndex}`;
      let finalName = `${baseName}${ext}`;

      // Si existe otro producto con el mismo nombre o se repite por cualquier razón,
      // no pisamos el archivo: agregamos ID/contador.
      if (usedNames.has(finalName.toLowerCase())) {
        const uniqueBase = safeZipPathName(`${baseName} ${item.product_id || item.image_id || entries.length + 1}`);
        finalName = `${uniqueBase}${ext}`;
        let duplicateCount = 2;
        while (usedNames.has(finalName.toLowerCase())) {
          finalName = `${uniqueBase} ${duplicateCount++}${ext}`;
        }
      }

      usedNames.add(finalName.toLowerCase());
      entries.push({ name: finalName, data: buffer });
    } catch (error) {
      skipped.push({ product_id: item.product_id, filename: item.filename, reason: error.message || 'Error leyendo imagen' });
    }
  }

  if (!entries.length) {
    const message = skipped.length ? `No se pudo leer ninguna imagen. Omitidas: ${skipped.length}` : 'No hay imágenes para exportar con el filtro actual.';
    throw new Error(message);
  }

  return {
    buffer: buildZip(entries),
    total: entries.length,
    skipped,
    filename: `imagenes-filtradas-${new Date().toISOString().slice(0,10)}.zip`
  };
}

export async function getProductsSummary(filters = {}) {
  await ensureProductImageDimensionColumns();
  const { where, params } = await buildProductWhere(filters);
  const rows = await query(`
    SELECT 
      COUNT(DISTINCT p.id) AS total_products,
      COALESCE(SUM(pv.qty),0) AS total_stock,
      COUNT(pv.id) AS total_variations
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    LEFT JOIN product_images pi_main ON pi_main.id = (
      SELECT pi_filter.id
      FROM product_images pi_filter
      WHERE pi_filter.product_id = p.id
      ORDER BY COALESCE(pi_filter.sort_order, 0), pi_filter.id
      LIMIT 1
    )
    LEFT JOIN product_variations pv ON pv.product_id = p.id
    ${where}
  `, params);
  return rows[0] || { total_products: 0, total_stock: 0, total_variations: 0 };
}

export async function listProducts(filters = {}) {
  await ensureProductImageDimensionColumns();
  const wantsImageSizeFilter = (filters.image_width !== undefined && filters.image_width !== null && filters.image_width !== '') || (filters.image_height !== undefined && filters.image_height !== null && filters.image_height !== '');
  if (wantsImageSizeFilter) {
    await backfillMainImageDimensionsForFilter(Number(filters.image_backfill_limit || 1200));
  }
  const { where, params } = await buildProductWhere(filters);
  const safeLimit = Math.min(Math.max(Number(filters.limit || 500), 1), 10000);
  const safePage = Math.max(Number(filters.page || 1), 1);
  const safeOffset = Math.max(Number(filters.offset || ((safePage - 1) * safeLimit)), 0);

  const summary = await getProductsSummary(filters);

  const idRows = await query(`
    SELECT DISTINCT p.id
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    LEFT JOIN product_images pi_main ON pi_main.id = (
      SELECT pi_filter.id
      FROM product_images pi_filter
      WHERE pi_filter.product_id = p.id
      ORDER BY COALESCE(pi_filter.sort_order, 0), pi_filter.id
      LIMIT 1
    )
    LEFT JOIN product_variations pv ON pv.product_id = p.id
    ${where}
    ORDER BY p.id DESC
    LIMIT ${safeLimit} OFFSET ${safeOffset}
  `, params);

  if (!idRows.length) {
    return { rows: [], meta: { page: safePage, limit: safeLimit, offset: safeOffset, total_products: Number(summary.total_products || 0), total_stock: Number(summary.total_stock || 0), total_variations: Number(summary.total_variations || 0), total_pages: Math.max(1, Math.ceil(Number(summary.total_products || 0) / safeLimit)) } };
  }

  const ids = idRows.map(r => Number(r.id));
  const idPlaceholders = ids.map((_, i) => `:id${i}`).join(",");
  const idParams = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]));

  const rows = await query(`
    SELECT 
      p.id AS product_id,
      p.name,
      p.description,
      p.base_price,
      p.category_id,
      p.subcategory_id,
      p.subsubcategory_id,
      p.subsubsubcategory_id,
      p.subsubsubsubcategory_id,
      p.brand_id,
      b.name AS brand_name,
      sps.shopify_status,
      sps.shopify_product_id,
      sps.shopify_handle,
      sps.last_action AS shopify_last_action,
      sps.last_synced_at AS shopify_last_synced_at,
      c.name AS category_name,
      sc.name AS subcategory_name,
      ssc.name AS subsubcategory_name,
      sss.name AS subsubsubcategory_name,
      ssss.name AS subsubsubsubcategory_name,
      pv.id AS variation_id,
      pv.sku,
      pv.qty,
      pv.price,
      pv.wholesale_price,
      pv.color_name,
      pv.color_code,
      col.hex_value AS color_hex,
      pv.size_id,
      pv.size_name,
      pv.sub_size_id,
      pv.sub_size_name,
      pv.qr_text,
      (
        SELECT pi.image_url 
        FROM product_images pi 
        WHERE pi.product_id = p.id 
        ORDER BY pi.sort_order, pi.id 
        LIMIT 1
      ) AS thumbnail,
      (
        SELECT pi.image_width
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.sort_order, pi.id
        LIMIT 1
      ) AS thumbnail_width,
      (
        SELECT pi.image_height
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.sort_order, pi.id
        LIMIT 1
      ) AS thumbnail_height,
      (
        SELECT GROUP_CONCAT(pi.image_url ORDER BY COALESCE(pi.sort_order,0), pi.id SEPARATOR '||')
        FROM product_images pi
        WHERE pi.product_id = p.id
      ) AS visual_images
    FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN shopify_product_sync_state sps ON sps.product_id = p.id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    LEFT JOIN product_images pi_main ON pi_main.id = (
      SELECT pi_filter.id
      FROM product_images pi_filter
      WHERE pi_filter.product_id = p.id
      ORDER BY COALESCE(pi_filter.sort_order, 0), pi_filter.id
      LIMIT 1
    )
    LEFT JOIN product_variations pv ON pv.product_id = p.id
    LEFT JOIN colors col ON col.id = pv.color_id
    WHERE p.id IN (${idPlaceholders})
    ORDER BY p.id DESC, pv.id ASC
  `, idParams);

  return {
    rows,
    meta: {
      page: safePage,
      limit: safeLimit,
      offset: safeOffset,
      total_products: Number(summary.total_products || 0),
      total_stock: Number(summary.total_stock || 0),
      total_variations: Number(summary.total_variations || 0),
      total_pages: Math.max(1, Math.ceil(Number(summary.total_products || 0) / safeLimit))
    }
  };
}


export async function getProductDetail(productId) {
  await ensureProductImageDimensionColumns();
  const rows = await query(`
    SELECT p.*, b.name AS brand_name, c.name AS category_name, sc.name AS subcategory_name, ssc.name AS subsubcategory_name, sss.name AS subsubsubcategory_name, ssss.name AS subsubsubsubcategory_name
    FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN shopify_product_sync_state sps ON sps.product_id = p.id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    WHERE p.id = :id
    LIMIT 1
  `, { id: Number(productId) });
  if (!rows.length) throw new Error("Producto no encontrado.");
  const variations = await query(`SELECT * FROM product_variations WHERE product_id = :id ORDER BY id`, { id: Number(productId) });
  const images = await query(`SELECT * FROM product_images WHERE product_id = :id ORDER BY sort_order, id`, { id: Number(productId) });
  return { product: rows[0], variations, images };
}

export async function updateProductDetail(productId, payload) {
  await query(`
    UPDATE products
    SET name = :name, description = :description, base_price = :base_price,
        category_id = :category_id, subcategory_id = :subcategory_id, subsubcategory_id = :subsubcategory_id, subsubsubcategory_id = :subsubsubcategory_id, subsubsubsubcategory_id = :subsubsubsubcategory_id, brand_id = :brand_id,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = :id
  `, {
    id: Number(productId),
    name: payload.name,
    description: payload.description || null,
    base_price: Number(payload.base_price || 0),
    category_id: payload.category_id || null,
    subcategory_id: payload.subcategory_id || null,
    subsubcategory_id: payload.subsubcategory_id || null,
    subsubsubcategory_id: payload.subsubsubcategory_id || null,
    subsubsubsubcategory_id: payload.subsubsubsubcategory_id || null,
    brand_id: payload.brand_id || null
  });
  await markProductVisualIndexDirty(productId).catch(() => null);
  return getProductDetail(productId);
}

export async function updateProductVariation(productId, variationId, payload) {
  const productRows = await query(`SELECT id FROM products WHERE id = :id LIMIT 1`, { id: Number(productId) });
  if (!productRows.length) throw new Error("Producto no encontrado.");
  const variationRows = await query(`SELECT id, sku, wholesale_price FROM product_variations WHERE id = :variationId AND product_id = :productId LIMIT 1`, { variationId: Number(variationId), productId: Number(productId) });
  if (!variationRows.length) throw new Error("Variación no encontrada para este producto.");
  const qty = Math.max(0, Number(payload.qty || 0));
  const price = Math.max(0, Number(payload.price || 0));
  const wholesalePrice = payload.wholesale_price === undefined ? variationRows[0].wholesale_price : (payload.wholesale_price === '' || payload.wholesale_price === null ? null : Math.max(0, Number(payload.wholesale_price || 0)));
  const sku = variationRows[0].sku;
  const qrText = buildQrText(sku, qty);
  const qrImage = await QRCode.toDataURL(qrText);
  await query(`
    UPDATE product_variations
    SET qty = :qty, price = :price, wholesale_price = :wholesalePrice, qr_text = :qrText, qr_image_base64 = :qrImage, updated_at = CURRENT_TIMESTAMP
    WHERE id = :variationId AND product_id = :productId
  `, { qty, price, wholesalePrice, qrText, qrImage, variationId: Number(variationId), productId: Number(productId) });
  return getProductDetail(productId);
}

export async function masterSearch(term = "") {
  const clean = String(term || "").trim();
  const search = `%${clean}%`;
  if (clean.length < 2) return [];

  const safeSearch = async (sql, params = { search }) => {
    try {
      return await query(sql, params);
    } catch (error) {
      console.warn("Master search parcial omitido:", error.message);
      return [];
    }
  };

  const [products, variations, customers, orders, drivers, paymentAccounts, billingProfiles, categories, subcategories, subsubcategories, subsubsubcategories, subsubsubsubcategories, sizes, categorySizeRules, brands] = await Promise.all([
    safeSearch(`
      SELECT 'Productos' AS source, p.id, p.name AS title, CONCAT_WS(' / ', c.name, sc.name, ssc.name, sss.name) AS subtitle,
      (SELECT image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY sort_order,id LIMIT 1) AS thumbnail,
      CONCAT('product.html?id=', p.id) AS target
      FROM products p
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN subcategories sc ON sc.id=p.subcategory_id
      LEFT JOIN subsubcategories ssc ON ssc.id=p.subsubcategory_id
      LEFT JOIN subsubsubcategories sss ON sss.id=p.subsubsubcategory_id
      LEFT JOIN subsubsubsubcategories ssss ON ssss.id=p.subsubsubsubcategory_id
      WHERE p.name LIKE :search OR p.description LIKE :search
      LIMIT 8
    `),
    safeSearch(`
      SELECT 'Variaciones/SKU' AS source, pv.product_id AS id, pv.sku AS title,
      CONCAT_WS(' · ', p.name, pv.color_name, pv.size_name, CONCAT('Stock ', pv.qty)) AS subtitle,
      (SELECT image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY sort_order,id LIMIT 1) AS thumbnail,
      CONCAT('product.html?id=', pv.product_id) AS target
      FROM product_variations pv
      JOIN products p ON p.id=pv.product_id
      WHERE pv.sku LIKE :search OR pv.color_name LIKE :search OR pv.size_name LIKE :search
      LIMIT 8
    `),
    safeSearch(`
      SELECT 'Clientes' AS source, id, name AS title, CONCAT_WS(' · ', phone, email) AS subtitle, NULL AS thumbnail, '#customers' AS target
      FROM customers
      WHERE name LIKE :search OR phone LIKE :search OR email LIKE :search OR street LIKE :search OR address_line LIKE :search
      LIMIT 5
    `),
    safeSearch(`
      SELECT 'Pedidos' AS source, id, CONCAT('Pedido #', id) AS title, status AS subtitle, NULL AS thumbnail, '#orders' AS target
      FROM orders
      WHERE CAST(id AS CHAR) LIKE :search OR status LIKE :search
      LIMIT 5
    `),
    safeSearch(`
      SELECT 'Choferes' AS source, id, driver_name AS title, CONCAT_WS(' · ', bus_name, truck_box, phone) AS subtitle, NULL AS thumbnail, '#drivers' AS target
      FROM drivers
      WHERE driver_name LIKE :search OR bus_name LIKE :search OR truck_box LIKE :search OR phone LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Cuentas bancarias' AS source, id, name AS title, CONCAT_WS(' · ', bank_name, account_number, clabe) AS subtitle, NULL AS thumbnail, 'accounts.html' AS target
      FROM payment_accounts
      WHERE name LIKE :search OR bank_name LIKE :search OR account_number LIKE :search OR clabe LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'RFC / Facturación' AS source, id, business_name AS title, CONCAT_WS(' · ', rfc, fiscal_regime, cfdi_use, email, phone) AS subtitle, NULL AS thumbnail, '#fiscal' AS target
      FROM billing_profiles
      WHERE business_name LIKE :search OR rfc LIKE :search OR fiscal_regime LIKE :search OR cfdi_use LIKE :search OR email LIKE :search OR phone LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Categorías' AS source, id, name AS title, 'Categoría principal' AS subtitle, NULL AS thumbnail, '#catalogs' AS target
      FROM categories
      WHERE name LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Categorías' AS source, sc.id, sc.name AS title, CONCAT('Subcategoría de ', COALESCE(c.name, 'Sin categoría')) AS subtitle, NULL AS thumbnail, '#catalogs' AS target
      FROM subcategories sc
      LEFT JOIN categories c ON c.id=sc.category_id
      WHERE sc.name LIKE :search OR c.name LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Categorías' AS source, ssc.id, ssc.name AS title, CONCAT_WS(' / ', c.name, sc.name, 'Subsubcategoría') AS subtitle, NULL AS thumbnail, '#catalogs' AS target
      FROM subsubcategories ssc
      LEFT JOIN subcategories sc ON sc.id=ssc.subcategory_id
      LEFT JOIN categories c ON c.id=sc.category_id
      WHERE ssc.name LIKE :search OR sc.name LIKE :search OR c.name LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Categorías' AS source, sss.id, sss.name AS title, CONCAT_WS(' / ', c.name, sc.name, ssc.name, 'Subsubsubcategoría') AS subtitle, NULL AS thumbnail, '#catalogs' AS target
      FROM subsubsubcategories sss
      LEFT JOIN subsubcategories ssc ON ssc.id=sss.subsubcategory_id
      LEFT JOIN subcategories sc ON sc.id=ssc.subcategory_id
      LEFT JOIN categories c ON c.id=sc.category_id
      WHERE sss.name LIKE :search OR ssc.name LIKE :search OR sc.name LIKE :search OR c.name LIKE :search
      LIMIT 6
    `),

    safeSearch(`
      SELECT 'Categorías' AS source, ssss.id, ssss.name AS title, CONCAT_WS(' / ', c.name, sc.name, ssc.name, sss.name, 'Subsubsubsubcategoría') AS subtitle, NULL AS thumbnail, '#catalogs' AS target
      FROM subsubsubsubcategories ssss
      LEFT JOIN subsubsubcategories sss ON sss.id=ssss.subsubsubcategory_id
      LEFT JOIN subsubcategories ssc ON ssc.id=sss.subsubcategory_id
      LEFT JOIN subcategories sc ON sc.id=ssc.subcategory_id
      LEFT JOIN categories c ON c.id=sc.category_id
      WHERE ssss.name LIKE :search OR sss.name LIKE :search OR ssc.name LIKE :search OR sc.name LIKE :search OR c.name LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Categoría / Tallas' AS source, id, name AS title, 'Talla registrada' AS subtitle, NULL AS thumbnail, '#categorySizes' AS target
      FROM sizes
      WHERE name LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Categoría / Tallas' AS source, csr.id, CONCAT(c.name, ' / ', s.name, COALESCE(CONCAT(' / ', ss.name), '')) AS title, 'Regla categoría-talla' AS subtitle, NULL AS thumbnail, '#categorySizes' AS target
      FROM category_size_rules csr
      JOIN categories c ON c.id=csr.category_id
      JOIN sizes s ON s.id=csr.size_id
      LEFT JOIN sub_sizes ss ON ss.id=csr.sub_size_id
      WHERE c.name LIKE :search OR s.name LIKE :search OR ss.name LIKE :search
      LIMIT 6
    `),
    safeSearch(`
      SELECT 'Marcas' AS source, id, name AS title, link_url AS subtitle, image_url AS thumbnail, '#brands' AS target
      FROM brands
      WHERE name LIKE :search OR link_url LIKE :search
      LIMIT 6
    `)
  ]);

  return [
    ...products,
    ...variations,
    ...customers,
    ...orders,
    ...drivers,
    ...paymentAccounts,
    ...billingProfiles,
    ...categories,
    ...subcategories,
    ...subsubcategories,
    ...subsubsubcategories,
    ...subsubsubsubcategories,
    ...sizes,
    ...categorySizeRules,
    ...brands
  ];
}

export async function createProductWithVariations(payload, files = []) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    validateNoDuplicateVariationSizes(payload.variations || []);

    const {
      category_id,
      subcategory_id,
      subsubcategory_id,
      subsubsubcategory_id,
      subsubsubsubcategory_id,
      name,
      description,
      base_price = 0,
      brand_id = null,
      tags = [],
      variations = []
    } = payload;

    const generatedSkuRoots = uniqueGeneratedSkuRoots(name, variations);
    await validateGeneratedSkuRootsAreAvailable(connection, generatedSkuRoots);
    const generatedBaseSkus = uniqueGeneratedBaseSkus(name, variations);
    await validateGeneratedBaseSkusAreAvailable(connection, generatedBaseSkus);
    await validateGeneratedFullSkusAreAvailable(connection, name, variations);

    const [productResult] = await connection.execute(`
      INSERT INTO products
      (category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, brand_id, name, description, base_price)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [category_id || null, subcategory_id || null, subsubcategory_id || null, subsubsubcategory_id || null, subsubsubsubcategory_id || null, brand_id || null, name, description || null, Number(base_price || 0)]);
    const productId = productResult.insertId;

    for (const tag of tags) {
      await connection.execute(`INSERT INTO product_tags (product_id, tag_value) VALUES (?, ?)`, [productId, tag]);
    }

    for (const item of variations) {
      const sku = buildVariationSku(item.name || name, item.color_name || item.color_code, item.size_tag_name, item.size_name);
      const qrText = buildQrText(sku, Number(item.qty || 0));
      const qrImage = await QRCode.toDataURL(qrText);
      await connection.execute(`
        INSERT INTO product_variations
        (product_id, color_id, color_name, color_code, size_tag_id, size_tag_name, size_id, size_name, sub_size_id, sub_size_name, sku, qty, price, wholesale_price, qr_text, qr_image_base64)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        productId,
        item.color_id || null,
        item.color_name,
        item.color_code,
        item.size_tag_id || null,
        item.size_tag_name,
        item.size_id || null,
        item.size_name,
        item.sub_size_id || null,
        item.sub_size_name || null,
        sku,
        Number(item.qty || 0),
        Number(item.price || base_price || 0),
        item.wholesale_price === '' || item.wholesale_price === null || item.wholesale_price === undefined ? null : Number(item.wholesale_price || 0),
        qrText,
        qrImage
      ]);
    }

    await ensureProductImageDimensionColumns();
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const dims = getUploadedFileDimensions(file) || {};
      await connection.execute(`
        INSERT INTO product_images (product_id, image_url, image_width, image_height, sort_order)
        VALUES (?, ?, ?, ?, ?)
      `, [productId, uploadedFileUrl(file, "products"), dims.width || null, dims.height || null, i + 1]);
    }

    await connection.commit();
    await markProductVisualIndexDirty(productId).catch(() => null);
    return { productId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function addVariationsToProduct(productId, variations = []) {
  if (!productId) throw new Error("Producto requerido.");
  if (!variations.length) throw new Error("Agrega al menos una variación.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [products] = await connection.execute(`SELECT id, name, base_price FROM products WHERE id = ? LIMIT 1`, [productId]);
    if (!products.length) throw new Error("Producto no encontrado.");
    const product = products[0];

    validateNoDuplicateVariationSizes(variations);
    await validateSizesDoNotExist(connection, productId, variations);
    const generatedSkuRoots = uniqueGeneratedSkuRoots(product.name, variations);
    await validateGeneratedSkuRootsAreAvailable(connection, generatedSkuRoots, productId);
    const generatedBaseSkus = uniqueGeneratedBaseSkus(product.name, variations);
    await validateGeneratedBaseSkusAreAvailable(connection, generatedBaseSkus, productId);
    await validateGeneratedFullSkusAreAvailable(connection, product.name, variations, productId);

    for (const item of variations) {
      const sku = buildVariationSku(product.name, item.color_name || item.color_code, item.size_tag_name, item.size_name);
      const qrText = buildQrText(sku, Number(item.qty || 0));
      const qrImage = await QRCode.toDataURL(qrText);
      await connection.execute(`
        INSERT INTO product_variations
        (product_id, color_id, color_name, color_code, size_tag_id, size_tag_name, size_id, size_name, sub_size_id, sub_size_name, sku, qty, price, wholesale_price, qr_text, qr_image_base64)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        productId,
        item.color_id || null,
        item.color_name,
        item.color_code,
        item.size_tag_id || null,
        item.size_tag_name,
        item.size_id || null,
        item.size_name,
        item.sub_size_id || null,
        item.sub_size_name || null,
        sku,
        Number(item.qty || 0),
        Number(item.price || product.base_price || 0),
        item.wholesale_price === '' || item.wholesale_price === null || item.wholesale_price === undefined ? null : Number(item.wholesale_price || 0),
        qrText,
        qrImage
      ]);
    }

    await connection.commit();
    return { productId, inserted: variations.length };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function addImagesToProduct(productId, files = []) {
  if (!productId) throw new Error("Producto requerido.");
  if (!files.length) throw new Error("Selecciona al menos una imagen.");
  const productRows = await query(`SELECT id FROM products WHERE id = :id LIMIT 1`, { id: Number(productId) });
  if (!productRows.length) throw new Error("Producto no encontrado.");
  const orderRows = await query(`SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM product_images WHERE product_id = :id`, { id: Number(productId) });
  let sortOrder = Number(orderRows[0]?.max_order || 0);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const file of files) {
      sortOrder += 1;
      await connection.execute(`INSERT INTO product_images (product_id, image_url, sort_order) VALUES (?, ?, ?)`, [Number(productId), uploadedFileUrl(file, "products"), sortOrder]);
    }
    await connection.commit();
    await markProductVisualIndexDirty(productId).catch(() => null);
    return getProductDetail(productId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function removeProductImage(productId, imageId) {
  const rows = await query(`SELECT id, image_url FROM product_images WHERE id = :imageId AND product_id = :productId LIMIT 1`, { imageId: Number(imageId), productId: Number(productId) });
  if (!rows.length) throw new Error("Imagen no encontrada para este producto.");
  await query(`DELETE FROM product_images WHERE id = :imageId AND product_id = :productId`, { imageId: Number(imageId), productId: Number(productId) });
  await removeProductVisualIndexImage(productId, rows[0].image_url).catch(() => null);
  await markProductVisualIndexDirty(productId).catch(() => null);
  await deleteStorageByUrl(rows[0].image_url);
  return getProductDetail(productId);
}

export async function bulkStockAction({ type, amount, size_id, category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, min_qty, max_qty, variation_ids = [], product_ids = [] }) {
  if (!["increase","decrease"].includes(type)) throw new Error("Tipo de ajuste inválido.");
  if (!amount || Number(amount) <= 0) throw new Error("Cantidad inválida.");

  const params = { amount: Number(amount) };
  let join = "";
  let where = "WHERE 1=1";

  if (variation_ids.length) {
    const ids = variation_ids.map(Number).filter(Boolean);
    if (!ids.length) throw new Error("No hay variaciones válidas.");
    where += ` AND pv.id IN (${ids.join(",")})`;
  } else {
    join = "INNER JOIN products p ON p.id = pv.product_id";
    const productIds = [...new Set((product_ids || []).map(Number).filter(Boolean))];
    if (productIds.length) where += ` AND p.id IN (${productIds.join(",")})`;
    if (category_id) { where += " AND p.category_id = :category_id"; params.category_id = Number(category_id); }
    if (subcategory_id) { where += " AND p.subcategory_id = :subcategory_id"; params.subcategory_id = Number(subcategory_id); }
    if (subsubcategory_id) { where += " AND p.subsubcategory_id = :subsubcategory_id"; params.subsubcategory_id = Number(subsubcategory_id); }
    if (subsubsubcategory_id) { where += " AND p.subsubsubcategory_id = :subsubsubcategory_id"; params.subsubsubcategory_id = Number(subsubsubcategory_id); }
    if (subsubsubsubcategory_id) { where += " AND p.subsubsubsubcategory_id = :subsubsubsubcategory_id"; params.subsubsubsubcategory_id = Number(subsubsubsubcategory_id); }
    if (size_id) { where += " AND pv.size_id = :size_id"; params.size_id = Number(size_id); }
    if (min_qty !== undefined && min_qty !== null && min_qty !== '') { where += " AND pv.qty >= :min_qty"; params.min_qty = Number(min_qty); }
    if (max_qty !== undefined && max_qty !== null && max_qty !== '') { where += " AND pv.qty <= :max_qty"; params.max_qty = Number(max_qty); }
    if (params.min_qty !== undefined && params.max_qty !== undefined && params.min_qty > params.max_qty) throw new Error("La cantidad mínima no puede ser mayor que la máxima.");
    if (!productIds.length && !category_id && !subcategory_id && !subsubcategory_id && !subsubsubcategory_id && !subsubsubsubcategory_id && !size_id && params.min_qty === undefined && params.max_qty === undefined) throw new Error("Selecciona al menos categoría, subcategoría, subsubcategoría, subsubsubcategoría, subsubsubsubcategoría, talla, rango de cantidad o productos seleccionados.");
  }

  const operator = type === "increase" ? "+" : "-";
  await query(`
    UPDATE product_variations pv
    ${join}
    SET pv.qty = GREATEST(0, pv.qty ${operator} :amount),
        pv.updated_at = CURRENT_TIMESTAMP
    ${where}
  `, params);

  return true;
}

export async function bulkPriceAction({ amount, size_id, category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, min_qty, max_qty, variation_ids = [], product_ids = [] }) {
  if (amount === undefined || amount === null || Number(amount) < 0) throw new Error("Precio inválido.");

  const params = { amount: Number(amount) };
  let join = "";
  let where = "WHERE 1=1";

  if (variation_ids.length) {
    const ids = variation_ids.map(Number).filter(Boolean);
    if (!ids.length) throw new Error("No hay variaciones válidas.");
    where += ` AND pv.id IN (${ids.join(",")})`;
  } else {
    join = "INNER JOIN products p ON p.id = pv.product_id";
    const productIds = [...new Set((product_ids || []).map(Number).filter(Boolean))];
    if (productIds.length) where += ` AND p.id IN (${productIds.join(",")})`;
    if (category_id) { where += " AND p.category_id = :category_id"; params.category_id = Number(category_id); }
    if (subcategory_id) { where += " AND p.subcategory_id = :subcategory_id"; params.subcategory_id = Number(subcategory_id); }
    if (subsubcategory_id) { where += " AND p.subsubcategory_id = :subsubcategory_id"; params.subsubcategory_id = Number(subsubcategory_id); }
    if (subsubsubcategory_id) { where += " AND p.subsubsubcategory_id = :subsubsubcategory_id"; params.subsubsubcategory_id = Number(subsubsubcategory_id); }
    if (subsubsubsubcategory_id) { where += " AND p.subsubsubsubcategory_id = :subsubsubsubcategory_id"; params.subsubsubsubcategory_id = Number(subsubsubsubcategory_id); }
    if (size_id) { where += " AND pv.size_id = :size_id"; params.size_id = Number(size_id); }
    if (min_qty !== undefined && min_qty !== null && min_qty !== '') { where += " AND pv.qty >= :min_qty"; params.min_qty = Number(min_qty); }
    if (max_qty !== undefined && max_qty !== null && max_qty !== '') { where += " AND pv.qty <= :max_qty"; params.max_qty = Number(max_qty); }
    if (params.min_qty !== undefined && params.max_qty !== undefined && params.min_qty > params.max_qty) throw new Error("La cantidad mínima no puede ser mayor que la máxima.");
    if (!productIds.length && !category_id && !subcategory_id && !subsubcategory_id && !subsubsubcategory_id && !subsubsubsubcategory_id && !size_id && params.min_qty === undefined && params.max_qty === undefined) throw new Error("Selecciona al menos categoría, subcategoría, subsubcategoría, subsubsubcategoría, subsubsubsubcategoría, talla, rango de cantidad o productos seleccionados.");
  }

  await query(`
    UPDATE product_variations pv
    ${join}
    SET pv.price = :amount,
        pv.updated_at = CURRENT_TIMESTAMP
    ${where}
  `, params);
  return true;
}

export async function bulkWholesalePriceAction({ amount, size_id, category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, min_qty, max_qty, variation_ids = [], product_ids = [] }) {
  if (amount === undefined || amount === null || Number(amount) < 0) throw new Error("Precio mayorista inválido.");

  const params = { amount: Number(amount) };
  let join = "";
  let where = "WHERE 1=1";

  if (variation_ids.length) {
    const ids = variation_ids.map(Number).filter(Boolean);
    if (!ids.length) throw new Error("No hay variaciones válidas.");
    where += ` AND pv.id IN (${ids.join(",")})`;
  } else {
    join = "INNER JOIN products p ON p.id = pv.product_id";
    const productIds = [...new Set((product_ids || []).map(Number).filter(Boolean))];
    if (productIds.length) where += ` AND p.id IN (${productIds.join(",")})`;
    if (category_id) { where += " AND p.category_id = :category_id"; params.category_id = Number(category_id); }
    if (subcategory_id) { where += " AND p.subcategory_id = :subcategory_id"; params.subcategory_id = Number(subcategory_id); }
    if (subsubcategory_id) { where += " AND p.subsubcategory_id = :subsubcategory_id"; params.subsubcategory_id = Number(subsubcategory_id); }
    if (subsubsubcategory_id) { where += " AND p.subsubsubcategory_id = :subsubsubcategory_id"; params.subsubsubcategory_id = Number(subsubsubcategory_id); }
    if (subsubsubsubcategory_id) { where += " AND p.subsubsubsubcategory_id = :subsubsubsubcategory_id"; params.subsubsubsubcategory_id = Number(subsubsubsubcategory_id); }
    if (size_id) { where += " AND pv.size_id = :size_id"; params.size_id = Number(size_id); }
    if (min_qty !== undefined && min_qty !== null && min_qty !== '') { where += " AND pv.qty >= :min_qty"; params.min_qty = Number(min_qty); }
    if (max_qty !== undefined && max_qty !== null && max_qty !== '') { where += " AND pv.qty <= :max_qty"; params.max_qty = Number(max_qty); }
    if (params.min_qty !== undefined && params.max_qty !== undefined && params.min_qty > params.max_qty) throw new Error("La cantidad mínima no puede ser mayor que la máxima.");
    if (!productIds.length && !category_id && !subcategory_id && !subsubcategory_id && !subsubsubcategory_id && !subsubsubsubcategory_id && !size_id && params.min_qty === undefined && params.max_qty === undefined) throw new Error("Selecciona al menos categoría, subcategoría, subsubcategoría, subsubsubcategoría, subsubsubsubcategoría, talla, rango de cantidad o productos seleccionados.");
  }

  await query(`
    UPDATE product_variations pv
    ${join}
    SET pv.wholesale_price = :amount,
        pv.updated_at = CURRENT_TIMESTAMP
    ${where}
  `, params);
  return true;
}

export async function bulkClearStockByCategory({ category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, size_id, min_qty, max_qty, product_ids = [] }) {
  const params = {};
  let where = "WHERE 1=1";
  const productIds = [...new Set((product_ids || []).map(Number).filter(Boolean))];
  if (productIds.length) where += ` AND p.id IN (${productIds.join(",")})`;
  if (category_id) { where += " AND p.category_id = :category_id"; params.category_id = Number(category_id); }
  if (subcategory_id) { where += " AND p.subcategory_id = :subcategory_id"; params.subcategory_id = Number(subcategory_id); }
  if (subsubcategory_id) { where += " AND p.subsubcategory_id = :subsubcategory_id"; params.subsubcategory_id = Number(subsubcategory_id); }
  if (subsubsubcategory_id) { where += " AND p.subsubsubcategory_id = :subsubsubcategory_id"; params.subsubsubcategory_id = Number(subsubsubcategory_id); }
    if (subsubsubsubcategory_id) { where += " AND p.subsubsubsubcategory_id = :subsubsubsubcategory_id"; params.subsubsubsubcategory_id = Number(subsubsubsubcategory_id); }
  if (size_id) { where += " AND pv.size_id = :size_id"; params.size_id = Number(size_id); }
  if (min_qty !== undefined && min_qty !== null && min_qty !== '') { where += " AND pv.qty >= :min_qty"; params.min_qty = Number(min_qty); }
  if (max_qty !== undefined && max_qty !== null && max_qty !== '') { where += " AND pv.qty <= :max_qty"; params.max_qty = Number(max_qty); }
  if (params.min_qty !== undefined && params.max_qty !== undefined && params.min_qty > params.max_qty) throw new Error("La cantidad mínima no puede ser mayor que la máxima.");
  if (!productIds.length && !category_id && !subcategory_id && !subsubcategory_id && !subsubsubcategory_id && !subsubsubsubcategory_id && !size_id && params.min_qty === undefined && params.max_qty === undefined) {
    throw new Error("Debes seleccionar al menos un filtro o productos seleccionados.");
  }

  await query(`
    UPDATE product_variations pv
    INNER JOIN products p ON p.id = pv.product_id
    SET pv.qty = 0,
        pv.updated_at = CURRENT_TIMESTAMP
    ${where}
  `, params);
  return true;
}


async function resolveCategoryBranch({ category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id }) {
  const branch = {
    category_id: category_id ? Number(category_id) : null,
    subcategory_id: subcategory_id ? Number(subcategory_id) : null,
    subsubcategory_id: subsubcategory_id ? Number(subsubcategory_id) : null,
    subsubsubcategory_id: subsubsubcategory_id ? Number(subsubsubcategory_id) : null,
    subsubsubsubcategory_id: subsubsubsubcategory_id ? Number(subsubsubsubcategory_id) : null,
  };

  if (branch.subsubsubsubcategory_id) {
    const rows = await query(`
      SELECT ssss.id AS subsubsubsubcategory_id, sss.id AS subsubsubcategory_id, ssc.id AS subsubcategory_id, sc.id AS subcategory_id, c.id AS category_id
      FROM subsubsubsubcategories ssss
      INNER JOIN subsubsubcategories sss ON sss.id = ssss.subsubsubcategory_id
      INNER JOIN subsubcategories ssc ON ssc.id = sss.subsubcategory_id
      INNER JOIN subcategories sc ON sc.id = ssc.subcategory_id
      INNER JOIN categories c ON c.id = sc.category_id
      WHERE ssss.id = :id
      LIMIT 1
    `, { id: branch.subsubsubsubcategory_id });
    if (!rows.length) throw new Error("Subsubsubsubcategoría destino no encontrada.");
    return rows[0];
  }

  if (branch.subsubsubcategory_id) {
    const rows = await query(`
      SELECT NULL AS subsubsubsubcategory_id, sss.id AS subsubsubcategory_id, ssc.id AS subsubcategory_id, sc.id AS subcategory_id, c.id AS category_id
      FROM subsubsubcategories sss
      INNER JOIN subsubcategories ssc ON ssc.id = sss.subsubcategory_id
      INNER JOIN subcategories sc ON sc.id = ssc.subcategory_id
      INNER JOIN categories c ON c.id = sc.category_id
      WHERE sss.id = :id
      LIMIT 1
    `, { id: branch.subsubsubcategory_id });
    if (!rows.length) throw new Error("Subsubsubcategoría destino no encontrada.");
    return rows[0];
  }

  if (branch.subsubcategory_id) {
    const rows = await query(`
      SELECT NULL AS subsubsubsubcategory_id, NULL AS subsubsubcategory_id, ssc.id AS subsubcategory_id, sc.id AS subcategory_id, c.id AS category_id
      FROM subsubcategories ssc
      INNER JOIN subcategories sc ON sc.id = ssc.subcategory_id
      INNER JOIN categories c ON c.id = sc.category_id
      WHERE ssc.id = :id
      LIMIT 1
    `, { id: branch.subsubcategory_id });
    if (!rows.length) throw new Error("Subsubcategoría destino no encontrada.");
    return rows[0];
  }

  if (branch.subcategory_id) {
    const rows = await query(`
      SELECT NULL AS subsubsubsubcategory_id, NULL AS subsubsubcategory_id, NULL AS subsubcategory_id, sc.id AS subcategory_id, c.id AS category_id
      FROM subcategories sc
      INNER JOIN categories c ON c.id = sc.category_id
      WHERE sc.id = :id
      LIMIT 1
    `, { id: branch.subcategory_id });
    if (!rows.length) throw new Error("Subcategoría destino no encontrada.");
    return rows[0];
  }

  if (branch.category_id) {
    const rows = await query(`SELECT id AS category_id FROM categories WHERE id = :id LIMIT 1`, { id: branch.category_id });
    if (!rows.length) throw new Error("Categoría destino no encontrada.");
    return { category_id: branch.category_id, subcategory_id: null, subsubcategory_id: null, subsubsubcategory_id: null, subsubsubsubcategory_id: null };
  }

  throw new Error("Selecciona la nueva categoría o alguno de sus niveles.");
}

export async function bulkUpdateProductCategories({ product_ids = [], category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id }) {
  const ids = [...new Set((product_ids || []).map(Number).filter(Boolean))];
  if (!ids.length) throw new Error("Selecciona al menos un producto.");
  const branch = await resolveCategoryBranch({ category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id });
  const idList = ids.join(",");
  await query(`
    UPDATE products
    SET category_id = :category_id,
        subcategory_id = :subcategory_id,
        subsubcategory_id = :subsubcategory_id,
        subsubsubcategory_id = :subsubsubcategory_id,
        subsubsubsubcategory_id = :subsubsubsubcategory_id,
        updated_at = CURRENT_TIMESTAMP
    WHERE id IN (${idList})
  `, {
    category_id: branch.category_id || null,
    subcategory_id: branch.subcategory_id || null,
    subsubcategory_id: branch.subsubcategory_id || null,
    subsubsubcategory_id: branch.subsubsubcategory_id || null,
    subsubsubsubcategory_id: branch.subsubsubsubcategory_id || null,
  });
  return { updated_products: ids.length, branch };
}



function excelCellToValue(cell) {
  const value = cell?.value;
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map(part => part.text || '').join('');
    if (value.text !== undefined) return value.text;
    if (value.result !== undefined) return value.result;
    if (value.hyperlink !== undefined) return value.text || value.hyperlink;
    if (value.formula !== undefined) return value.result ?? '';
  }
  return value;
}

function normalizeExcelHeader(value = '') {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_');
}

function getExcelImageColumns(worksheet) {
  const headerRow = worksheet.getRow(1);
  const result = { image1: 6, image2: 7 };

  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const value = normalizeExcelHeader(excelCellToValue(cell));
    const index = colNumber - 1;
    if (['imagen_1', 'imagen1', 'foto_1', 'foto1', 'image_1'].includes(value)) result.image1 = index;
    if (['imagen_2', 'imagen2', 'foto_2', 'foto2', 'image_2'].includes(value)) result.image2 = index;
  });

  return result;
}

function worksheetToJsonRows(worksheet) {
  const headerRow = worksheet.getRow(1);
  const headers = [];

  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = String(excelCellToValue(cell) || '').trim();
  });

  const rows = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber++) {
    const row = worksheet.getRow(rowNumber);
    const item = { __rowNum__: rowNumber - 1 };
    let hasValue = false;

    for (let colNumber = 1; colNumber <= headers.length; colNumber++) {
      const header = headers[colNumber];
      if (!header) continue;
      const value = excelCellToValue(row.getCell(colNumber));
      if (String(value ?? '').trim() !== '') hasValue = true;
      item[header] = value;
    }

    if (hasValue) rows.push(item);
  }

  return rows;
}

async function loadWorkbookFromUpload(file, excelBuffer) {
  const workbook = new ExcelJS.Workbook();
  const ext = path.extname(file.originalname || '').toLowerCase();

  if (ext === '.csv') {
    const tmpDir = path.resolve('uploads', 'tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    const tmpPath = path.join(tmpDir, `import-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
    fs.writeFileSync(tmpPath, excelBuffer);
    try {
      await workbook.csv.readFile(tmpPath);
    } finally {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    }
    return workbook;
  }

  if (ext === '.xls') {
    throw new Error('Formato .xls no soportado en esta versión segura. Guarda el archivo como .xlsx o .csv.');
  }

  await workbook.xlsx.load(excelBuffer);
  return workbook;
}

function extractEmbeddedImagesFromExcel(workbook, worksheet, outputDir = path.resolve('uploads', 'products')) {
  const imageColumns = getExcelImageColumns(worksheet);
  const result = new Map();
  if (typeof worksheet.getImages !== 'function') return result;

  fs.mkdirSync(outputDir, { recursive: true });
  let counter = 1;

  for (const image of worksheet.getImages()) {
    const col = Math.floor(image.range?.tl?.nativeCol ?? image.range?.tl?.col ?? 0);
    const row = Math.floor(image.range?.tl?.nativeRow ?? image.range?.tl?.row ?? 0);
    const key = col === imageColumns.image2 ? 'image2'
      : col === imageColumns.image1 ? 'image1'
      : null;
    if (!key) continue;

    const media = workbook.getImage(image.imageId);
    const buffer = media?.buffer || (media?.base64 ? Buffer.from(media.base64, 'base64') : null);
    if (!buffer) continue;

    const ext = String(media.extension || 'png').replace(/^\./, '').toLowerCase();
    const safeExt = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) ? ext : 'png';
    const filename = `excel-img-${Date.now()}-${counter++}.${safeExt}`;
    fs.writeFileSync(path.join(outputDir, filename), buffer);

    const current = result.get(row) || {};
    current[key] = `/uploads/products/${filename}`;
    result.set(row, current);
  }

  return result;
}



export async function importProductsExcel(file, photoFiles = []) {
  if (!file) throw new Error('Selecciona un archivo Excel.');

  const excelBuffer = file.buffer || fs.readFileSync(file.path);
  const workbook = await loadWorkbookFromUpload(file, excelBuffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error('El archivo no tiene hojas para importar.');
  const rows = worksheetToJsonRows(worksheet);
  const embeddedImageMap = extractEmbeddedImagesFromExcel(workbook, worksheet);

  const normalize = (v) => String(v ?? '').trim();
  const lower = (v) => normalize(v).toLowerCase();
  const photoMap = new Map((photoFiles || []).map(f => [lower(f.originalname), f]));

  function rowValue(row, keys) {
    for (const key of keys) {
      if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') return row[key];
    }
    return '';
  }

  function cleanPrice(value) {
    const raw = normalize(value).replace(/[$,\s]/g, '');
    const n = Number(raw || 0);
    return Number.isFinite(n) ? n : 0;
  }

  function inferredSizeTag(categoryName = '') {
    const clean = normalize(categoryName) || 'PRODUCTO';
    if (/player/i.test(clean)) return 'PLAYERA';
    if (/gorra/i.test(clean)) return 'GORRA';
    return clean.replace(/s$/i, '');
  }

  async function findOne(connection, sql, params = []) {
    const [rows] = await connection.execute(sql, params);
    return rows[0] || null;
  }

  async function getOrCreateCategory(connection, name) {
    name = normalize(name);
    if (!name) return null;
    const found = await findOne(connection, 'SELECT id, name FROM categories WHERE LOWER(name)=LOWER(?) LIMIT 1', [name]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO categories (name) VALUES (?)', [name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateSubcategory(connection, name, categoryId = null) {
    name = normalize(name);
    if (!name) return null;
    const found = await findOne(connection, 'SELECT id, name FROM subcategories WHERE LOWER(name)=LOWER(?) AND (category_id <=> ?) LIMIT 1', [name, categoryId || null]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO subcategories (category_id, name) VALUES (?, ?)', [categoryId || null, name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateSubsubcategory(connection, name, subcategoryId = null) {
    name = normalize(name);
    if (!name) return null;
    const found = await findOne(connection, 'SELECT id, name FROM subsubcategories WHERE LOWER(name)=LOWER(?) AND (subcategory_id <=> ?) LIMIT 1', [name, subcategoryId || null]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO subsubcategories (subcategory_id, name) VALUES (?, ?)', [subcategoryId || null, name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateSubsubsubcategory(connection, name, subsubcategoryId = null) {
    name = normalize(name);
    if (!name) return null;
    const found = await findOne(connection, 'SELECT id, name FROM subsubsubcategories WHERE LOWER(name)=LOWER(?) AND (subsubcategory_id <=> ?) LIMIT 1', [name, subsubcategoryId || null]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO subsubsubcategories (subsubcategory_id, name) VALUES (?, ?)', [subsubcategoryId || null, name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateSubsubsubsubcategory(connection, name, subsubsubcategoryId = null) {
    name = normalize(name);
    if (!name) return null;
    const found = await findOne(connection, 'SELECT id, name FROM subsubsubsubcategories WHERE LOWER(name)=LOWER(?) AND (subsubsubcategory_id <=> ?) LIMIT 1', [name, subsubsubcategoryId || null]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO subsubsubsubcategories (subsubsubcategory_id, name) VALUES (?, ?)', [subsubsubcategoryId || null, name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateColor(connection, name = 'GENERAL') {
    name = normalize(name) || 'GENERAL';
    const found = await findOne(connection, 'SELECT id, name, code, hex_value FROM colors WHERE LOWER(name)=LOWER(?) OR LOWER(code)=LOWER(?) LIMIT 1', [name, name]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO colors (name, code, hex_value) VALUES (?, ?, ?)', [name, name, null]);
    return { id: result.insertId, name, code: name, hex_value: null };
  }

  async function getOrCreateSizeTag(connection, name) {
    name = normalize(name) || 'PRODUCTO';
    const found = await findOne(connection, 'SELECT id, name FROM size_tags WHERE LOWER(name)=LOWER(?) LIMIT 1', [name]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO size_tags (name) VALUES (?)', [name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateSize(connection, name) {
    name = normalize(name);
    if (!name) throw new Error('No se pudo crear una talla.');
    const found = await findOne(connection, 'SELECT id, name FROM sizes WHERE LOWER(name)=LOWER(?) LIMIT 1', [name]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO sizes (name) VALUES (?)', [name]);
    return { id: result.insertId, name };
  }

  async function getOrCreateSubSize(connection, name, sizeId = null) {
    name = normalize(name);
    if (!name) return null;
    const found = await findOne(connection, 'SELECT id, name FROM sub_sizes WHERE LOWER(name)=LOWER(?) AND (size_id <=> ?) LIMIT 1', [name, sizeId || null]);
    if (found) return found;
    const [result] = await connection.execute('INSERT INTO sub_sizes (size_id, name) VALUES (?, ?)', [sizeId || null, name]);
    return { id: result.insertId, name };
  }

  async function getDefaultVariationsForCategory(connection, categoryId, categoryName, subsubcategoryName, basePrice) {
    const [rules] = await connection.execute(`
      SELECT s.id AS size_id, s.name AS size_name, ss.id AS sub_size_id, ss.name AS sub_size_name
      FROM category_size_rules csr
      JOIN sizes s ON s.id = csr.size_id
      LEFT JOIN sub_sizes ss ON ss.id = csr.sub_size_id
      WHERE csr.category_id = ?
      ORDER BY s.id, ss.id
    `, [categoryId || 0]);

    const tag = await getOrCreateSizeTag(connection, inferredSizeTag(categoryName));
    const color = await getOrCreateColor(connection, 'GENERAL');
    const sourceRows = rules.length ? rules : [
      { size_name: 'CH', sub_size_name: subsubcategoryName || null },
      { size_name: 'G', sub_size_name: subsubcategoryName || null },
      { size_name: 'M', sub_size_name: subsubcategoryName || null },
      { size_name: 'XL', sub_size_name: subsubcategoryName || null }
    ];

    const prepared = [];
    for (const row of sourceRows) {
      const size = row.size_id ? { id: row.size_id, name: row.size_name } : await getOrCreateSize(connection, row.size_name);
      const subSize = row.sub_size_id ? { id: row.sub_size_id, name: row.sub_size_name } : await getOrCreateSubSize(connection, row.sub_size_name, size.id);

      prepared.push({
        color_id: color.id,
        color_name: color.name,
        color_code: color.code || color.name,
        size_tag_id: tag.id,
        size_tag_name: tag.name,
        size_id: size.id,
        size_name: size.name,
        sub_size_id: subSize?.id || null,
        sub_size_name: subSize?.name || null,
        qty: 0,
        price: Number(basePrice || 0)
      });
    }

    return prepared;
  }

  let created = 0, updated = 0, skipped = 0;
  const skippedItems = [];
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    for (const [rowIndex, r] of rows.entries()) {
      const product = {
        name: normalize(rowValue(r, ['nombre_producto','producto','nombre','name'])),
        description: normalize(rowValue(r, ['descripcion','description'])),
        category: normalize(rowValue(r, ['categoria','category'])),
        subcategory: normalize(rowValue(r, ['subcategoria','subcategory'])),
        subsubcategory: normalize(rowValue(r, ['subsubcategoria','subsubcategory'])),
        subsubsubcategory: normalize(rowValue(r, ['subsubsubcategoria','subsubsubcategory'])),
        subsubsubsubcategory: normalize(rowValue(r, ['subsubsubsubcategoria','subsubsubsubcategory'])),
        base_price: cleanPrice(rowValue(r, ['precio_base','precio','base_price','price'])),
        wholesale_price: cleanPrice(rowValue(r, ['precio_mayorista','precio_mayoreo','mayoreo','wholesale_price','wholesale'])),
        image1: normalize(rowValue(r, ['imagen_1','foto_1','foto_archivo_1','image_1'])),
        image2: normalize(rowValue(r, ['imagen_2','foto_2','foto_archivo_2','image_2']))
      };

      if (!product.name) {
        skipped++;
        skippedItems.push({
          row: rowIndex + 2,
          product_name: '',
          sku_root: '',
          existing_sku: '',
          existing_product_name: '',
          reason: 'Fila omitida: no tiene nombre de producto.'
        });
        continue;
      }

      const existing = await findOne(connection, 'SELECT id, name FROM products WHERE LOWER(name)=LOWER(?) LIMIT 1', [product.name]);
      if (existing) {
        skipped++;
        skippedItems.push({
          row: rowIndex + 2,
          product_name: product.name,
          sku_root: '',
          existing_sku: '',
          existing_product_name: existing.name || product.name,
          reason: 'Producto omitido: ya existe un producto con el mismo nombre.'
        });
        continue;
      }

      const category = await getOrCreateCategory(connection, product.category);
      const subcategory = await getOrCreateSubcategory(connection, product.subcategory, category?.id || null);
      const subsubcategory = await getOrCreateSubsubcategory(connection, product.subsubcategory, subcategory?.id || null);
      const subsubsubcategory = await getOrCreateSubsubsubcategory(connection, product.subsubsubcategory, subsubcategory?.id || null);
      const subsubsubsubcategory = await getOrCreateSubsubsubsubcategory(connection, product.subsubsubsubcategory, subsubsubcategory?.id || null);

      const preparedVariations = await getDefaultVariationsForCategory(
        connection,
        category?.id || null,
        category?.name || product.category,
        subsubcategory?.name || product.subsubcategory,
        product.base_price
      );

      validateNoDuplicateVariationSizes(preparedVariations);

      const generatedSkuRoots = uniqueGeneratedSkuRoots(product.name, preparedVariations);
      const skuRootConflict = await findGeneratedSkuRootConflict(connection, generatedSkuRoots);
      if (skuRootConflict) {
        skipped++;
        skippedItems.push({
          row: rowIndex + 2,
          product_name: product.name,
          sku_root: skuRootConflict.root,
          existing_sku: skuRootConflict.existing_sku,
          existing_product_id: skuRootConflict.existing_product_id,
          existing_product_name: skuRootConflict.existing_product_name,
          reason: skuRootConflict.reason
        });
        continue;
      }
      const generatedBaseSkus = uniqueGeneratedBaseSkus(product.name, preparedVariations);
      await validateGeneratedBaseSkusAreAvailable(connection, generatedBaseSkus);
      await validateGeneratedFullSkusAreAvailable(connection, product.name, preparedVariations);

      const [productResult] = await connection.execute(`
        INSERT INTO products
        (category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, brand_id, name, description, base_price)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        category?.id || null,
        subcategory?.id || null,
        subsubcategory?.id || null,
        subsubsubcategory?.id || null,
        subsubsubsubcategory?.id || null,
        null,
        product.name,
        product.description || null,
        Number(product.base_price || 0)
      ]);

      const productId = productResult.insertId;

      for (const item of preparedVariations) {
        const sku = buildVariationSku(product.name, item.color_name || item.color_code, item.size_tag_name, item.size_name);
        const qrText = buildQrText(sku, Number(item.qty || 0));
        const qrImage = await QRCode.toDataURL(qrText);

        await connection.execute(`
          INSERT INTO product_variations
          (product_id, color_id, color_name, color_code, size_tag_id, size_tag_name, size_id, size_name, sub_size_id, sub_size_name, sku, qty, price, wholesale_price, qr_text, qr_image_base64)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          productId,
          item.color_id || null,
          item.color_name,
          item.color_code,
          item.size_tag_id || null,
          item.size_tag_name,
          item.size_id || null,
          item.size_name,
          item.sub_size_id || null,
          item.sub_size_name || null,
          sku,
          Number(item.qty || 0),
          Number(product.base_price || 0),
          product.wholesale_price === '' || product.wholesale_price === null || product.wholesale_price === undefined ? null : Number(product.wholesale_price || 0),
          qrText,
          qrImage
        ]);
      }

      const excelRowIndex = Number.isFinite(Number(r.__rowNum__)) ? Number(r.__rowNum__) : rowIndex + 1;
      const embeddedImages = embeddedImageMap.get(excelRowIndex) || {};
      const imageUrls = [embeddedImages.image1, embeddedImages.image2].filter(Boolean);

      const imageNames = [product.image1, product.image2].filter(Boolean);
      for (const imageName of imageNames) {
        const matched = photoMap.get(lower(imageName));
        const imageUrl = matched ? uploadedFileUrl(matched, "products") : (/^https?:\/\//i.test(imageName) || imageName.startsWith('/uploads/') ? imageName : '');
        if (imageUrl) imageUrls.push(imageUrl);
      }

      let sort = 1;
      for (const imageUrl of [...new Set(imageUrls)]) {
        await connection.execute(`
          INSERT INTO product_images (product_id, image_url, sort_order)
          VALUES (?, ?, ?)
        `, [productId, imageUrl, sort++]);
      }

      created++;
    }

    await connection.commit();
    return { created, updated, skipped, skipped_items: skippedItems };
  } catch (e) {
    await connection.rollback();
    throw e;
  } finally {
    connection.release();
  }
}



function normalizeProductNameForImage(value = "") {
  return String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseMassImageName(original = "") {
  const parsed = path.parse(original || "");
  let base = String(parsed.name || "").trim().replace(/\s+/g, " ");
  let sortOrder = 1;
  const m = base.match(/^(.*)\s+(\d+)$/);
  if (m) {
    base = m[1].trim();
    sortOrder = Math.max(1, Number(m[2] || 1));
  }
  return { productName: base, sortOrder };
}

export async function bulkAssignProductImages(files = []) {
  if (!files.length) throw new Error("Selecciona al menos una imagen.");
  const products = await query(`SELECT id, name FROM products`, {});
  const byName = new Map(products.map(p => [normalizeProductNameForImage(p.name), p]));
  const summary = { processed: 0, assigned: 0, replaced: 0, not_found: 0, results: [] };
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const file of files) {
      summary.processed += 1;
      const parsed = parseMassImageName(file.originalname || file.filename || "");
      const key = normalizeProductNameForImage(parsed.productName);
      const product = byName.get(key);
      if (!product) {
        summary.not_found += 1;
        summary.results.push({ file: file.originalname || file.filename, product_name: parsed.productName, sort_order: parsed.sortOrder, status: "NO_ENCONTRADO" });
        continue;
      }
      const imageUrl = uploadedFileUrl(file, "products");
      const [existing] = await connection.execute(`SELECT id FROM product_images WHERE product_id = ? AND sort_order = ? LIMIT 1`, [product.id, parsed.sortOrder]);
      if (existing.length) {
        await connection.execute(`UPDATE product_images SET image_url = ? WHERE id = ?`, [imageUrl, existing[0].id]);
        summary.replaced += 1;
      } else {
        await connection.execute(`INSERT INTO product_images (product_id, image_url, sort_order) VALUES (?, ?, ?)`, [product.id, imageUrl, parsed.sortOrder]);
      }
      summary.assigned += 1;
      summary.results.push({ file: file.originalname || file.filename, product_id: product.id, product_name: product.name, sort_order: parsed.sortOrder, image_url: imageUrl, status: existing.length ? "REEMPLAZADA" : "AGREGADA" });
    }
    await connection.commit();
    const dirtyProductIds = [...new Set((summary.results || []).map(r => Number(r.product_id || 0)).filter(Boolean))];
    for (const id of dirtyProductIds) await markProductVisualIndexDirty(id).catch(() => null);
    return summary;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
