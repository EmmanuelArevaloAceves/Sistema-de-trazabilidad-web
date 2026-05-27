import { query } from '../db.js';
import { notifyFactoryOrderStatusChanged, notifyFactoryWaste } from './pwaNotificationService.js';
import path from 'path';
import { uploadedFileUrl } from './storageService.js';

const weekLabelExpr = (field) => `CONCAT(SUBSTRING(YEARWEEK(${field}, 3), 1, 4), '-W', LPAD(MOD(YEARWEEK(${field}, 3), 100), 2, '0'))`;
const num = (v) => Number(v || 0);
const up = (v) => String(v || '').trim().toUpperCase();

async function getFirebaseOrdersHistoryRows() {
  try {
    const tableRows = await query(`
      SELECT COUNT(*) AS total
      FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = 'firebase_orders_history'
    `);
    if (!Number(tableRows?.[0]?.total || 0)) return [];

    // Formato nuevo/forzado de la tabla:
    // firebase_id, order_number, order_sku, title, cap_name, color_name, status,
    // total_qty, finished_qty, order_date, order_day, order_week, operator_name,
    // operator_email, photo_url, resent_from_id, resent_at, raw_json
    return await query(`
      SELECT
        YEARWEEK(COALESCE(order_date, order_day, created_at), 3) AS week_sort,
        COALESCE(
          NULLIF(order_week, ''),
          ${weekLabelExpr('COALESCE(order_date, order_day, created_at)')}
        ) AS week_label,
        firebase_id,
        order_number AS numero,
        order_sku AS sku,
        title AS titulo_visible,
        cap_name AS gorra_name,
        title AS nombre_diseno,
        color_name,
        status AS estado,
        COALESCE(finished_qty, total_qty, 0) AS total_pieces,
        DATE_FORMAT(COALESCE(order_date, order_day, created_at),'%d/%m/%Y %H:%i') AS finished_at,
        COALESCE(NULLIF(operator_email,''), NULLIF(operator_name,''), 'Firebase histórico') AS operator_name,
        photo_url
      FROM firebase_orders_history
      WHERE UPPER(COALESCE(status,'')) IN ('TERMINADO','TERMINADA','FINISHED','DONE','COMPLETADO','COMPLETADA')
        AND COALESCE(order_date, order_day, created_at) IS NOT NULL
      ORDER BY week_sort ASC, COALESCE(order_date, order_day, created_at) ASC
    `);
  } catch (err) {
    console.error('factory.firebaseOrdersHistoryRows', err);
    return [];
  }
}

function fileUrl(file, folder = 'orders') {
  if (!file) return null;
  return uploadedFileUrl(file, folder);
}


async function ensureAreaStock(item_type, item_id, item_name = '') {
  if (!item_id) return null;
  const rows = await query(`SELECT * FROM factory_inventory_area_stock WHERE item_type=:item_type AND item_id=:item_id LIMIT 1`, { item_type, item_id });
  if (rows.length) return rows[0];

  let current = 0;
  if (item_type === 'GORRA') {
    const r = await query(`SELECT name, current_qty FROM factory_caps WHERE id=:item_id`, { item_id });
    current = Number(r[0]?.current_qty || 0); item_name = item_name || r[0]?.name || '';
  }
  if (item_type === 'HILO') {
    const r = await query(`SELECT name, current_qty FROM factory_threads WHERE id=:item_id`, { item_id });
    current = Number(r[0]?.current_qty || 0); item_name = item_name || r[0]?.name || '';
  }
  if (item_type === 'EVA') {
    const r = await query(`SELECT name, current_qty FROM factory_evas WHERE id=:item_id`, { item_id });
    current = Number(r[0]?.current_qty || 0); item_name = item_name || r[0]?.name || '';
  }

  await query(`
    INSERT INTO factory_inventory_area_stock
    (item_type,item_id,item_name,almacen_qty,fabrica_qty,seguimiento_qty,terminado_qty,venta_qty,merma_qty)
    VALUES (:item_type,:item_id,:item_name,0,:current,0,0,0,0)
    ON DUPLICATE KEY UPDATE item_name=VALUES(item_name)
  `, { item_type, item_id, item_name, current });

  const created = await query(`SELECT * FROM factory_inventory_area_stock WHERE item_type=:item_type AND item_id=:item_id LIMIT 1`, { item_type, item_id });
  return created[0] || null;
}

async function syncCurrentQtyFromAreas(item_type, item_id) {
  const rows = await query(`SELECT * FROM factory_inventory_area_stock WHERE item_type=:item_type AND item_id=:item_id LIMIT 1`, { item_type, item_id });
  if (!rows.length) return;
  const a = rows[0];
  const total = Number(a.almacen_qty||0)+Number(a.fabrica_qty||0)+Number(a.seguimiento_qty||0)+Number(a.terminado_qty||0)+Number(a.venta_qty||0);
  if (item_type === 'GORRA') await query(`UPDATE factory_caps SET current_qty=:total WHERE id=:item_id`, { item_id, total });
  if (item_type === 'HILO') await query(`UPDATE factory_threads SET current_qty=:total WHERE id=:item_id`, { item_id, total });
  if (item_type === 'EVA') await query(`UPDATE factory_evas SET current_qty=:total WHERE id=:item_id`, { item_id, total });
}

async function moveAreaStock(item_type, item_id, qty, fromCol, toCol, notes = '') {
  qty = Number(qty || 0);
  if (!item_id || qty <= 0) return { ok:false };
  await ensureAreaStock(item_type, item_id);
  const rows = await query(`SELECT * FROM factory_inventory_area_stock WHERE item_type=:item_type AND item_id=:item_id LIMIT 1`, { item_type, item_id });
  const a = rows[0] || {};
  let remaining = qty;
  const updates = {};
  const fromList = Array.isArray(fromCol) ? fromCol : [fromCol];
  for (const col of fromList) {
    const available = Number(a[col] || 0);
    const take = Math.min(available, remaining);
    updates[col] = (updates[col] || Number(a[col] || 0)) - take;
    remaining -= take;
    if (remaining <= 0) break;
  }
  if (remaining > 0) {
    const col = fromList[0];
    updates[col] = Math.max(0, Number(updates[col] ?? a[col] ?? 0) - remaining);
  }
  updates[toCol] = Number(a[toCol] || 0) + qty;
  await query(`
    UPDATE factory_inventory_area_stock
    SET almacen_qty=:almacen_qty, fabrica_qty=:fabrica_qty, seguimiento_qty=:seguimiento_qty,
        terminado_qty=:terminado_qty, venta_qty=:venta_qty, merma_qty=:merma_qty
    WHERE item_type=:item_type AND item_id=:item_id
  `, {
    item_type, item_id,
    almacen_qty: updates.almacen_qty ?? a.almacen_qty ?? 0,
    fabrica_qty: updates.fabrica_qty ?? a.fabrica_qty ?? 0,
    seguimiento_qty: updates.seguimiento_qty ?? a.seguimiento_qty ?? 0,
    terminado_qty: updates.terminado_qty ?? a.terminado_qty ?? 0,
    venta_qty: updates.venta_qty ?? a.venta_qty ?? 0,
    merma_qty: updates.merma_qty ?? a.merma_qty ?? 0
  });
  await syncCurrentQtyFromAreas(item_type, item_id);
  await query(`
    INSERT INTO factory_inventory_movements_v2 (item_type,item_id,movement_type,from_area,to_area,qty,notes,created_at)
    VALUES (:item_type,:item_id,'AJUSTE',:from_area,:to_area,:qty,:notes,NOW())
  `, { item_type, item_id, from_area: Array.isArray(fromCol) ? fromCol.join('/') : fromCol, to_area: toCol, qty, notes });
  return { ok:true };
}

async function consumeItemStock(item_type, item_id, qty, notes = '') {
  qty = Number(qty || 0);
  if (!item_id || qty <= 0) return;
  await ensureAreaStock(item_type, item_id);
  const rows = await query(`SELECT * FROM factory_inventory_area_stock WHERE item_type=:item_type AND item_id=:item_id LIMIT 1`, { item_type, item_id });
  const a = rows[0] || {};
  let remaining = qty;
  const cols = ['fabrica_qty','almacen_qty','seguimiento_qty'];
  const next = { ...a };
  for (const col of cols) {
    const take = Math.min(Number(next[col] || 0), remaining);
    next[col] = Number(next[col] || 0) - take;
    remaining -= take;
    if (remaining <= 0) break;
  }
  await query(`
    UPDATE factory_inventory_area_stock
    SET almacen_qty=:almacen_qty, fabrica_qty=:fabrica_qty, seguimiento_qty=:seguimiento_qty,
        terminado_qty=:terminado_qty, venta_qty=:venta_qty, merma_qty=:merma_qty
    WHERE item_type=:item_type AND item_id=:item_id
  `, {
    item_type, item_id,
    almacen_qty: next.almacen_qty || 0,
    fabrica_qty: next.fabrica_qty || 0,
    seguimiento_qty: next.seguimiento_qty || 0,
    terminado_qty: next.terminado_qty || 0,
    venta_qty: next.venta_qty || 0,
    merma_qty: next.merma_qty || 0
  });
  await syncCurrentQtyFromAreas(item_type, item_id);
  await query(`INSERT INTO factory_inventory_movements_v2 (item_type,item_id,movement_type,from_area,to_area,qty,notes,created_at) VALUES (:item_type,:item_id,'SALIDA','FABRICA/ALMACEN','PRODUCCION',:qty,:notes,NOW())`, { item_type,item_id,qty,notes });
}

async function findThreadId(step = {}) {
  if (step.thread_id || step.factory_thread_id) return Number(step.thread_id || step.factory_thread_id);
  const sku = String(step.thread_sku || '').trim();
  const name = String(step.thread_name || '').trim();
  if (!sku && !name) return null;
  const rows = await query(`
    SELECT id FROM factory_threads
    WHERE (:sku<>'' AND sku=:sku) OR (:name<>'' AND name=:name)
    ORDER BY id ASC LIMIT 1
  `, { sku, name });
  return rows[0]?.id || null;
}

async function findEvaId(step = {}) {
  if (step.eva_id || step.factory_eva_id) return Number(step.eva_id || step.factory_eva_id);
  const sku = String(step.eva_sku || '').trim();
  const name = String(step.eva_name || '').trim();
  if (!sku && !name) return null;
  const rows = await query(`
    SELECT id FROM factory_evas
    WHERE (:sku<>'' AND sku=:sku) OR (:name<>'' AND name=:name)
    ORDER BY id ASC LIMIT 1
  `, { sku, name });
  return rows[0]?.id || null;
}

async function consumeMaterialsForOrder(orderId) {
  const orders = await query(`SELECT id, assigned_qty, total_pieces, materials_consumed FROM factory_orders WHERE id=:orderId`, { orderId });
  const o = orders[0];
  if (!o || Number(o.materials_consumed || 0) === 1) return;
  const qtyPieces = Number(o.assigned_qty || o.total_pieces || 0) || 1;
  const sectionsByOrder = await getSectionsForOrders([orderId]);
  const sections = sectionsByOrder[orderId] || [];
  const threadTotals = new Map();
  const evaTotals = new Map();

  for (const s of sections) {
    for (const st of (s.thread_steps || [])) {
      const stitches = Number(st.stitches || st.notes || 0);
      const meters = stitches > 0 ? stitches * 0.006 * qtyPieces : 0;
      const tid = await findThreadId(st);
      if (tid && meters > 0) threadTotals.set(tid, Number(threadTotals.get(tid) || 0) + meters);
      const eid = await findEvaId(st);
      if (eid) evaTotals.set(eid, Number(evaTotals.get(eid) || 0) + qtyPieces);
    }
  }

  for (const [threadId, meters] of threadTotals.entries()) {
    await consumeItemStock('HILO', threadId, Number(meters.toFixed(2)), `Consumo automático de hilo por pedido #${orderId}`);
  }
  for (const [evaId, qty] of evaTotals.entries()) {
    await consumeItemStock('EVA', evaId, qty, `Consumo automático de EVA por pedido #${orderId}`);
  }
  await query(`UPDATE factory_orders SET materials_consumed=1 WHERE id=:orderId`, { orderId });
}


async function restoreConsumedMaterialsForOrder(orderId) {
  const rows = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  const o = rows[0];
  if (!o || Number(o.materials_consumed || 0) !== 1) return { threads: 0, evas: 0 };
  const qtyPieces = Number(o.assigned_qty || o.total_pieces || 0) || 1;
  const sectionsByOrder = await getSectionsForOrders([orderId]);
  const sections = sectionsByOrder[orderId] || [];
  const threadTotals = new Map();
  const evaTotals = new Map();

  for (const s of sections) {
    for (const st of (s.thread_steps || [])) {
      const stitches = Number(st.stitches || st.notes || 0);
      const meters = stitches > 0 ? stitches * 0.006 * qtyPieces : 0;
      const tid = await findThreadId(st);
      if (tid && meters > 0) threadTotals.set(tid, Number(threadTotals.get(tid) || 0) + meters);
      const eid = await findEvaId(st);
      if (eid) evaTotals.set(eid, Number(evaTotals.get(eid) || 0) + qtyPieces);
    }
  }

  for (const [threadId, meters] of threadTotals.entries()) {
    await moveAreaStock('HILO', threadId, Number(meters.toFixed(2)), ['seguimiento_qty','almacen_qty'], 'fabrica_qty', `Pedido #${orderId} eliminado: regreso de hilo a fábrica`);
  }
  for (const [evaId, qty] of evaTotals.entries()) {
    await moveAreaStock('EVA', evaId, qty, ['seguimiento_qty','almacen_qty'], 'fabrica_qty', `Pedido #${orderId} eliminado: regreso de EVA a fábrica`);
  }
  await query(`UPDATE factory_orders SET materials_consumed=0 WHERE id=:orderId`, { orderId });
  return { threads: threadTotals.size, evas: evaTotals.size };
}

async function restoreCapFromProcessForOrder(orderId, order = null) {
  const o = order || (await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId }))[0];
  if (!o) return false;
  const capId = o.global_cap_id || o.cap_id || null;
  const qty = Number(o.assigned_qty || o.total_pieces || 0);
  if (!capId || qty <= 0) return false;
  await moveAreaStock('GORRA', capId, qty, ['seguimiento_qty'], 'fabrica_qty', `Pedido #${orderId} eliminado: regreso de gorra a fábrica`);
  return true;
}

export async function deleteFactoryOrder(id) {
  const orderId = Number(id);
  if (!orderId) throw new Error('ID de pedido inválido.');
  const rows = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  if (!rows.length) throw new Error('Pedido de fábrica no encontrado.');
  const order = rows[0];
  const status = String(order.status || '').toUpperCase();
  if (status === 'TERMINADO') throw new Error('No puedes eliminar desde En proceso un pedido terminado.');

  await restoreConsumedMaterialsForOrder(orderId);
  await restoreCapFromProcessForOrder(orderId, order);

  const sectionRows = await query(`SELECT id FROM factory_order_sections WHERE factory_order_id=:orderId`, { orderId });
  const sectionIds = sectionRows.map(r => Number(r.id)).filter(Boolean);
  if (sectionIds.length) {
    await query(`DELETE FROM factory_section_thread_steps WHERE section_id IN (${sectionIds.map(()=>'?').join(',')})`, sectionIds);
  }

  await query(`DELETE FROM factory_order_color_steps WHERE factory_order_id=:orderId`, { orderId });
  await query(`DELETE FROM factory_order_items WHERE factory_order_id=:orderId`, { orderId });
  await query(`DELETE FROM factory_order_files WHERE factory_order_id=:orderId`, { orderId });
  await query(`DELETE FROM factory_order_sections WHERE factory_order_id=:orderId`, { orderId });
  await query(`DELETE FROM factory_orders WHERE id=:orderId`, { orderId });

  return { id: orderId, restored_to: 'FABRICA', deleted: true };
}

async function moveCapToProcess(orderId, capId, qty) {
  await moveAreaStock('GORRA', capId, qty, ['fabrica_qty','almacen_qty'], 'seguimiento_qty', `Pedido #${orderId} creado/en proceso`);
}

async function moveCapProcessToFinished(orderId, capId, qty) {
  await moveAreaStock('GORRA', capId, qty, ['seguimiento_qty','fabrica_qty'], 'terminado_qty', `Pedido #${orderId} terminado`);
}





function fileFrom(files, name) {
  if (!files) return null;
  if (Array.isArray(files)) return files.find(f => f.fieldname === name) || null;
  return files?.[name]?.[0] || null;
}
function sectionFilesFrom(files, index) {
  return {
    section_photo: fileFrom(files, `section_photo_${index}`) || fileFrom(files, `section_image_${index}`),
    dst: fileFrom(files, `section_dst_${index}`),
    dgt: fileFrom(files, `section_dgt_${index}`)
  };
}
function applySectionFiles(sections = [], files = {}) {
  return (sections || []).map((section, i) => {
    const s = { ...(section || {}) };
    const sf = sectionFilesFrom(files, i);
    if (sf.section_photo) {
      s.section_photo_url = fileUrl(sf.section_photo);
      s.section_photo_name = sf.section_photo.originalname || '';
    }
    if (sf.dst) {
      s.dst_file_url = fileUrl(sf.dst);
      s.dst_original_name = sf.dst.originalname || '';
    }
    if (sf.dgt) {
      s.dgt_file_url = fileUrl(sf.dgt);
      s.dgt_original_name = sf.dgt.originalname || '';
    }
    return s;
  });
}

function parseJsonMaybe(v, fallback = []) {
  if (!v) return fallback;
  try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (_e) { return fallback; }
}

function normalizeFactoryPriority(value = 'NORMAL') {
  const raw = String(value || 'NORMAL').toUpperCase().trim();
  if (raw === 'MEDIA' || raw === 'MEDIO' || raw === 'NORMAL') return 'NORMAL';
  if (raw === 'BAJA') return 'BAJA';
  if (raw === 'ALTA') return 'ALTA';
  if (raw === 'URGENTE') return 'URGENTE';
  return 'NORMAL';
}

function normalizeFactoryPriorityLevel(value = 'MEDIA') {
  const raw = String(value || 'MEDIA').toUpperCase().trim();
  if (['BAJA','MEDIA','ALTA','URGENTE'].includes(raw)) return raw;
  if (raw === 'NORMAL' || raw === 'MEDIO') return 'MEDIA';
  return 'MEDIA';
}

function makeSku(...parts) {
  return parts
    .map(p => String(p || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').toUpperCase())
    .filter(Boolean)
    .join('-')
    .slice(0, 150);
}

// V72_FACTORY_HELPERS_MARKER

function calcSectionDerived(section = {}) {
  const width = Number(section.width_mm || 0);
  const height = Number(section.height_mm || 0);
  return {
    ...section,
    area_mm2: Number(section.area_mm2 || (width * height) || 0),
    thread_length_m: Number(section.thread_length_m || (Number(section.stitch_count || 0) * 0.006) || 0)
  };
}

async function saveFactorySections(orderId, sections = []) {
  await query(`DELETE FROM factory_order_sections WHERE factory_order_id=:orderId`, { orderId });
  const saved = [];
  for (let i = 0; i < sections.length; i++) {
    const s = calcSectionDerived(sections[i] || {});
    const result = await query(`
      INSERT INTO factory_order_sections
      (factory_order_id, section_order, cap_id, cap_name, cap_sku, color_id, qty, embroidery_type, machine_name, design_name, width_mm, height_mm, area_mm2, stitch_count, thread_length_m, eva_summary, special_checks, cap_display_name, followup_notes, section_photo_url, section_photo_name, dst_file_url, dst_original_name, dgt_file_url, dgt_original_name, material_steps_json)
      VALUES
      (:orderId, :section_order, :cap_id, :cap_name, :cap_sku, :color_id, :qty, :embroidery_type, :machine_name, :design_name, :width_mm, :height_mm, :area_mm2, :stitch_count, :thread_length_m, :eva_summary, :special_checks, :cap_display_name, :followup_notes, :section_photo_url, :section_photo_name, :dst_file_url, :dst_original_name, :dgt_file_url, :dgt_original_name, :material_steps_json)
    `, {
      orderId,
      section_order: i + 1,
      cap_id: s.cap_id ? Number(s.cap_id) : null,
      cap_name: s.cap_name || '',
      cap_sku: s.cap_sku || '',
      color_id: s.color_id ? Number(s.color_id) : null,
      qty: Number(s.qty || 0),
      embroidery_type: s.embroidery_type || 'FRONTAL',
      machine_name: s.machine_name || 'SWF',
      design_name: s.design_name || '',
      width_mm: Number(s.width_mm || 0),
      height_mm: Number(s.height_mm || 0),
      area_mm2: Number(s.area_mm2 || 0),
      stitch_count: Number(s.stitch_count || 0),
      thread_length_m: Number(s.thread_length_m || 0),
      eva_summary: s.eva_summary || '',
      special_checks: s.special_checks || '',
      cap_display_name: s.cap_display_name || '',
      followup_notes: s.followup_notes || '',
      section_photo_url: s.section_photo_url || null,
      section_photo_name: s.section_photo_name || null,
      dst_file_url: s.dst_file_url || null,
      dst_original_name: s.dst_original_name || null,
      dgt_file_url: s.dgt_file_url || null,
      dgt_original_name: s.dgt_original_name || null,
      material_steps_json: JSON.stringify(s.thread_steps || [])
    });
    const sectionId = result.insertId;
    saved.push({ id: sectionId, ...s });
    const steps = Array.isArray(s.thread_steps) ? s.thread_steps : [];
    for (let j=0; j<steps.length; j++) {
      const step = steps[j] || {};
      await query(`
        INSERT INTO factory_section_thread_steps
        (section_id, step_order, factory_color_id, factory_eva_id, thread_sku, thread_name, color_hex, notes)
        VALUES (:sectionId,:step_order,:factory_color_id,:factory_eva_id,:thread_sku,:thread_name,:color_hex,:notes)
      `, {
        sectionId,
        step_order: j+1,
        factory_color_id: step.color_id ? Number(step.color_id) : null,
        factory_eva_id: step.eva_id ? Number(step.eva_id) : null,
        thread_sku: step.thread_sku || '',
        thread_name: step.thread_name || '',
        color_hex: step.color_hex || '',
        notes: step.notes || ''
      });
    }
  }
  return saved;
}

function pickEvaHex(row = {}) {
  return row.hex_value || row.color_hex || row.hex || row.eva_hex || row.rgb || row.color || '';
}

async function getSectionsForOrders(orderIds = []) {
  if (!orderIds.length) return {};
  const ids = orderIds.map(Number).filter(Boolean);
  if (!ids.length) return {};
  const sections = await query(`SELECT * FROM factory_order_sections WHERE factory_order_id IN (${ids.map(()=>'?').join(',')}) ORDER BY factory_order_id ASC, section_order ASC`, ids);
  const sectionIds = sections.map(s => s.id);
  let steps = [];
  if (sectionIds.length) {
    steps = await query(`SELECT * FROM factory_section_thread_steps WHERE section_id IN (${sectionIds.map(()=>'?').join(',')}) ORDER BY section_id ASC, step_order ASC`, sectionIds);
  }

  const evaIds = [...new Set(steps.map(st => Number(st.factory_eva_id || 0)).filter(Boolean))];
  const evaById = {};
  if (evaIds.length) {
    try {
      const evas = await query(`SELECT * FROM factory_evas WHERE id IN (${evaIds.map(()=>'?').join(',')})`, evaIds);
      for (const eva of evas) evaById[eva.id] = eva;
    } catch (err) {
      console.error('factory.getSectionsForOrders.evas', err);
    }
  }

  const stepsBySection = {};
  for (const st of steps) {
    const eva = st.factory_eva_id ? evaById[st.factory_eva_id] : null;
    if (eva) {
      st.eva_name = st.eva_name || eva.name || '';
      st.eva_sku = st.eva_sku || eva.sku || '';
      st.eva_hex = st.eva_hex || pickEvaHex(eva);
      st.eva_description = st.eva_description || eva.description || '';
    }
    if (!st.eva_name && st.factory_eva_id) st.eva_name = 'EVA capturada';
    if (!st.eva_hex && st.factory_eva_id) st.eva_hex = '#000000';
    (stepsBySection[st.section_id] ||= []).push(st);
  }

  const byOrder = {};
  for (const s of sections) {
    s.thread_steps = stepsBySection[s.id] || [];
    (byOrder[s.factory_order_id] ||= []).push(s);
  }
  return byOrder;
}

async function attachSections(rows = []) {
  const ids = rows.map(r => r.id);
  const byOrder = await getSectionsForOrders(ids);
  return rows.map(r => ({ ...hydrateOrderRow(r), sections: byOrder[r.id] || parseJsonMaybe(r.sections_json, []) }));
}

export async function getFactoryOrderLists(filters = {}) {
  const baseSelect = `
    SELECT
      fo.*,
      cap.name AS cap_model_name,
      cap.sku AS cap_model_sku,
      cap.photo_url AS cap_photo_url,
      cap.current_qty AS cap_current_qty
    FROM factory_orders fo
    LEFT JOIN factory_caps cap ON cap.id = COALESCE(fo.global_cap_id, fo.cap_id)
  `;

  const createdSql = `${baseSelect} WHERE fo.status IN ('PENDIENTE','PROCESO','PAUSADO') ORDER BY fo.created_at DESC LIMIT 250`;

  const finishedWhere = ["fo.status='TERMINADO'"];
  const finishedParams = {};
  const finishedFrom = String(filters.finished_from || filters.date_from || '').trim();
  const finishedTo = String(filters.finished_to || filters.date_to || '').trim();

  if (finishedFrom) {
    finishedWhere.push(`DATE(COALESCE(fo.finished_at, fo.updated_at)) >= :finishedFrom`);
    finishedParams.finishedFrom = finishedFrom;
  }
  if (finishedTo) {
    finishedWhere.push(`DATE(COALESCE(fo.finished_at, fo.updated_at)) <= :finishedTo`);
    finishedParams.finishedTo = finishedTo;
  }

  const finishedSql = `${baseSelect} WHERE ${finishedWhere.join(' AND ')} ORDER BY COALESCE(fo.finished_at, fo.updated_at) DESC LIMIT 500`;

  const [createdRows, finishedRows] = await Promise.all([
    query(createdSql),
    query(finishedSql, finishedParams)
  ]);
  return {
    created_orders: await attachSections(createdRows),
    finished_orders: await attachSections(finishedRows)
  };
}

export async function getFactoryCatalogs() {
  const [colors, evas, caps, threads, materials] = await Promise.all([
    query(`SELECT * FROM factory_colors WHERE is_active=1 ORDER BY name ASC`),
    query(`SELECT * FROM factory_evas WHERE is_active=1 ORDER BY name ASC`),
    query(`SELECT fcaps.*, c.name AS color_name, c.hex_value AS color_hex FROM factory_caps fcaps LEFT JOIN factory_colors c ON c.id=fcaps.color_id WHERE fcaps.is_active=1 ORDER BY fcaps.name ASC`),
    query(`SELECT * FROM factory_threads WHERE is_active=1 ORDER BY current_qty ASC, name ASC`),
    query(`SELECT * FROM factory_materials WHERE is_active=1 ORDER BY material_type ASC, current_qty ASC, name ASC`)
  ]);
  return { colors, evas, caps, threads, materials };
}

export async function upsertFactoryThread(payload = {}) {
  const id = Number(payload.id || 0);
  const sku = up(payload.sku) || makeSku('HILO', payload.name);
  const name = up(payload.name);
  if (!name) throw new Error('Nombre de hilo requerido.');
  const description = payload.description || '';
  const color_hex = payload.color_hex || payload.hex_value || '#000000';
  const current_qty = Number(payload.current_qty || 0);
  const unit_capacity = Number(payload.unit_capacity || 5000);
  const unit = payload.unit || 'conos';
  if (id) {
    await query(`UPDATE factory_threads SET sku=:sku, name=:name, description=:description, color_hex=:color_hex, current_qty=:current_qty, unit_capacity=:unit_capacity, unit=:unit WHERE id=:id`, { id, sku, name, description, color_hex, current_qty, unit_capacity, unit });
    return { id };
  }
  const result = await query(`INSERT INTO factory_threads (sku,name,description,color_hex,current_qty,unit_capacity,unit) VALUES (:sku,:name,:description,:color_hex,:current_qty,:unit_capacity,:unit)`, { sku, name, description, color_hex, current_qty, unit_capacity, unit });
  return { id: result.insertId };
}

export async function getFactoryInventory() {
  // Inventario general también debe regresar el inventario por áreas.
  // Antes este endpoint solo regresaba current_qty, por eso en teléfono podían no aparecer
  // los materiales/gorras que sí tenían inventario en Fábrica/Seguimiento/Venta/etc.
  return getFactoryProcessInventory();
}

export async function addFactoryInventoryMovement(payload = {}) {
  const item_type = up(payload.item_type || 'OTRO');
  const item_id = payload.item_id ? Number(payload.item_id) : null;
  const item_name = payload.item_name || '';
  const movement_type = up(payload.movement_type || 'AJUSTE');
  const qty = Number(payload.qty || 0);
  const from_area = payload.from_area || null;
  const to_area = payload.to_area || null;
  const notes = payload.notes || '';
  await query(`INSERT INTO factory_inventory_movements_v2 (item_type,item_id,item_name,movement_type,from_area,to_area,qty,notes) VALUES (:item_type,:item_id,:item_name,:movement_type,:from_area,:to_area,:qty,:notes)`, { item_type,item_id,item_name,movement_type,from_area,to_area,qty,notes });
  if (item_type === 'GORRA' && item_id) await query(`UPDATE factory_caps SET current_qty = GREATEST(0, current_qty + :delta) WHERE id=:item_id`, { item_id, delta: movement_type === 'SALIDA' || movement_type === 'VENTA' ? -qty : qty });
  if (item_type === 'HILO' && item_id) await query(`UPDATE factory_threads SET current_qty = GREATEST(0, current_qty + :delta) WHERE id=:item_id`, { item_id, delta: movement_type === 'SALIDA' || movement_type === 'VENTA' ? -qty : qty });
  if (item_type === 'EVA' && item_id) await query(`UPDATE factory_evas SET current_qty = GREATEST(0, current_qty + :delta) WHERE id=:item_id`, { item_id, delta: movement_type === 'SALIDA' || movement_type === 'VENTA' ? -qty : qty });
  return { ok: true };
}

export async function getFactoryDashboard() {
  const operatorRows = await query(`SELECT id, full_name, role FROM factory_operators WHERE is_active=1 ORDER BY (UPPER(full_name) LIKE '%EMMANUEL%') DESC, full_name ASC`);
  const defaultOperatorId = operatorRows[0]?.id || null;
  const goalRows = await query(`SELECT meta_value FROM app_meta WHERE meta_key='factory_weekly_goal' LIMIT 1`);
  const weeklyGoal = Number(goalRows[0]?.meta_value || 0);

  const [kpiRows, weeklyOrdersRaw, finishedOrdersRaw, orders, materials, topProducts, statusRows, colors, evas, caps] = await Promise.all([
    query(`
      SELECT
        (SELECT COUNT(*) FROM factory_orders WHERE status='TERMINADO' AND YEARWEEK(COALESCE(finished_at, updated_at),3)=YEARWEEK(CURDATE(),3)) AS finished_week,
        (SELECT COALESCE(SUM(total_pieces),0) FROM factory_orders WHERE status='TERMINADO' AND YEARWEEK(COALESCE(finished_at, updated_at),3)=YEARWEEK(CURDATE(),3)) AS pieces_week,
        (SELECT COUNT(*) FROM factory_orders WHERE status IN ('PENDIENTE','PROCESO','PAUSADO')) AS active_orders,
        (SELECT COUNT(*) FROM factory_materials WHERE is_active=1) AS materials
    `),
    query(`
      SELECT
        YEARWEEK(COALESCE(fo.finished_at, fo.updated_at),3) AS week_sort,
        ${weekLabelExpr('COALESCE(fo.finished_at, fo.updated_at)')} AS week_label,
        fo.id,
        fo.customer_name,
        fo.order_sku,
        fo.design_name,
        COALESCE(fo.finished_qty, fo.total_pieces, 0) AS total_pieces,
        DATE_FORMAT(COALESCE(fo.finished_at, fo.updated_at),'%d/%m/%Y %H:%i') AS finished_at,
        COALESCE(op.full_name, :defaultOperatorName, 'Sin operador') AS operator_name
      FROM factory_orders fo
      LEFT JOIN factory_operators op ON op.id = COALESCE(fo.closed_by_operator_id, fo.operator_id, :defaultOperatorId)
      WHERE fo.status='TERMINADO'
      ORDER BY week_sort ASC, COALESCE(fo.finished_at, fo.updated_at) ASC
    `, { defaultOperatorId, defaultOperatorName: operatorRows[0]?.full_name || 'Operador principal' }),
    query(`
      SELECT
        fo.id,
        fo.customer_name,
        fo.order_sku,
        fo.design_name,
        COALESCE(fo.finished_qty, fo.total_pieces, 0) AS total_pieces,
        DATE_FORMAT(COALESCE(fo.finished_at, fo.updated_at),'%d/%m/%Y %H:%i') AS finished_at,
        COALESCE(op.id, :defaultOperatorId) AS resolved_operator_id,
        COALESCE(op.full_name, :defaultOperatorName, 'Sin operador') AS operator_name
      FROM factory_orders fo
      LEFT JOIN factory_operators op ON op.id = COALESCE(fo.closed_by_operator_id, fo.operator_id, :defaultOperatorId)
      WHERE fo.status='TERMINADO'
      ORDER BY COALESCE(fo.finished_at, fo.updated_at) DESC
    `, { defaultOperatorId, defaultOperatorName: operatorRows[0]?.full_name || 'Operador principal' }),
    query(`
      SELECT id, customer_name, order_sku, cap_name, design_name, status, total_pieces, DATE_FORMAT(created_at,'%d/%m/%Y %H:%i') AS created_at
      FROM factory_orders
      ORDER BY created_at DESC
      LIMIT 12
    `),
    query(`
      SELECT id, material_type, sku, name, current_qty, unit, min_qty, color_hex
      FROM factory_materials
      WHERE is_active=1
      ORDER BY (current_qty <= min_qty) DESC, material_type ASC, name ASC
      LIMIT 20
    `),
    query(`
      SELECT COALESCE(p.id, 0) AS product_id, COALESCE(p.name, foi.product_name) AS product_name, MIN(pi.image_url) AS thumbnail, SUM(foi.qty) AS pieces
      FROM factory_order_items foi
      LEFT JOIN product_variations pv ON pv.id=foi.variation_id
      LEFT JOIN products p ON p.id=COALESCE(foi.product_id, pv.product_id)
      LEFT JOIN product_images pi ON pi.product_id=p.id
      GROUP BY COALESCE(p.id, 0), COALESCE(p.name, foi.product_name)
      ORDER BY pieces DESC, product_name ASC
      LIMIT 12
    `),
    query(`
      SELECT status, COUNT(*) AS total
      FROM factory_orders
      GROUP BY status
      ORDER BY total DESC, status ASC
    `),
    query(`SELECT * FROM factory_colors WHERE is_active=1 ORDER BY name ASC`),
    query(`SELECT * FROM factory_evas WHERE is_active=1 ORDER BY name ASC`),
    query(`SELECT fcaps.*, c.name AS color_name, c.hex_value AS color_hex FROM factory_caps fcaps LEFT JOIN factory_colors c ON c.id=fcaps.color_id WHERE fcaps.is_active=1 ORDER BY fcaps.name ASC`)
  ]);

  const historicalOrdersRaw = await getFirebaseOrdersHistoryRows();

  const weeklyMap = new Map();
  const addWeeklyOrder = (row, source = 'Sistema actual') => {
    const key = String(row.week_sort);
    if (!weeklyMap.has(key)) weeklyMap.set(key, { week_sort: num(row.week_sort), week_label: row.week_label, finished_orders: 0, pieces: 0, current_pieces: 0, historical_pieces: 0, current_orders: 0, historical_orders: 0, orders: [] });
    const bucket = weeklyMap.get(key);
    const order = {
      id: source === 'Firebase histórico' ? `FB-${row.firebase_id || row.id || row.numero || ''}` : num(row.id),
      customer_name: row.customer_name || row.gorra_name || 'Pedido fábrica',
      order_sku: row.order_sku || row.sku || '',
      design_name: row.design_name || row.nombre_diseno || row.titulo_visible || '',
      total_pieces: num(row.total_pieces),
      finished_at: row.finished_at || '',
      operator_name: row.operator_name || 'Sin operador',
      source
    };
    bucket.finished_orders += 1;
    bucket.pieces += order.total_pieces;
    if (source === 'Firebase histórico') {
      bucket.historical_orders += 1;
      bucket.historical_pieces += order.total_pieces;
    } else {
      bucket.current_orders += 1;
      bucket.current_pieces += order.total_pieces;
    }
    bucket.orders.push(order);
  };
  for (const row of weeklyOrdersRaw) {
    addWeeklyOrder(row, 'Sistema actual');
  }
  for (const row of historicalOrdersRaw) {
    addWeeklyOrder(row, 'Firebase histórico');
  }

  const combinedWeekly = [...weeklyMap.values()].sort((a,b) => a.week_sort - b.week_sort).map(r => ({
    ...r,
    pieces: num(r.pieces),
    finished_orders: num(r.finished_orders),
    current_pieces: num(r.current_pieces),
    historical_pieces: num(r.historical_pieces),
    current_orders: num(r.current_orders),
    historical_orders: num(r.historical_orders)
  }));

  const operatorMap = new Map();
  for (const op of operatorRows) {
    operatorMap.set(String(op.id), { id: num(op.id), full_name: op.full_name, role: op.role || 'Operador', orders_done: 0, pieces_done: 0, orders: [] });
  }
  for (const row of finishedOrdersRaw) {
    const opId = String(row.resolved_operator_id || defaultOperatorId || '0');
    if (!operatorMap.has(opId)) {
      operatorMap.set(opId, { id: num(row.resolved_operator_id), full_name: row.operator_name || 'Sin operador', role: 'Operador', orders_done: 0, pieces_done: 0, orders: [] });
    }
    const bucket = operatorMap.get(opId);
    const order = {
      id: num(row.id),
      customer_name: row.customer_name || 'Pedido fábrica',
      order_sku: row.order_sku || '',
      design_name: row.design_name || '',
      total_pieces: num(row.total_pieces),
      finished_at: row.finished_at || ''
    };
    bucket.orders_done += 1;
    bucket.pieces_done += order.total_pieces;
    bucket.orders.push(order);
  }

  return {
    kpis: {
      weekly_goal: weeklyGoal,
      finished_week: num(kpiRows?.[0]?.finished_week),
      pieces_week: num(kpiRows?.[0]?.pieces_week),
      active_orders: num(kpiRows?.[0]?.active_orders),
      materials: num(kpiRows?.[0]?.materials)
    },
    status_breakdown: statusRows.map(r => ({ status: r.status, total: num(r.total) })),
    weekly: combinedWeekly,
    combined_weekly: combinedWeekly,
    historical_orders_count: historicalOrdersRaw.length,
    operators: [...operatorMap.values()].sort((a,b) => (b.pieces_done - a.pieces_done) || a.full_name.localeCompare(b.full_name)),
    orders: orders.map(r => ({ ...r, total_pieces: num(r.total_pieces) })),
    created_orders: [],
    finished_orders: finishedOrdersRaw.map(r => ({ ...r, total_pieces: num(r.total_pieces) })),
    materials: materials.map(r => ({ ...r, current_qty: Number(r.current_qty || 0), min_qty: Number(r.min_qty || 0) })),
    top_products: topProducts.map(r => ({ ...r, pieces: num(r.pieces) })),
    catalogs: {
      colors: colors.map(r => ({ ...r })),
      evas: evas.map(r => ({ ...r })),
      caps: caps.map(r => ({ ...r }))
    }
  };
}

function hydrateOrderRow(r) {
  return {
    ...r,
    total_pieces: num(r.total_pieces),
    width_mm: Number(r.width_mm || 0),
    height_mm: Number(r.height_mm || 0),
    color_steps: parseJsonMaybe(r.color_steps_json, [])
  };
}

export async function searchFactory(q = '') {
  const like = `%${String(q || '').trim()}%`;
  const [orders, materials, caps] = await Promise.all([
    query(`SELECT id, customer_name, status, total_pieces, order_sku, cap_name, design_name, DATE_FORMAT(created_at,'%d/%m/%Y %H:%i') AS created_at
           FROM factory_orders
           WHERE customer_name LIKE :like OR notes LIKE :like OR external_ref LIKE :like OR order_sku LIKE :like OR cap_name LIKE :like OR design_name LIKE :like
           ORDER BY created_at DESC LIMIT 20`, { like }),
    query(`SELECT id, material_type, sku, name, current_qty, unit, min_qty, color_hex
           FROM factory_materials
           WHERE sku LIKE :like OR name LIKE :like OR material_type LIKE :like
           ORDER BY name ASC LIMIT 20`, { like }),
    query(`SELECT id, name, sku, current_qty, photo_url FROM factory_caps WHERE sku LIKE :like OR name LIKE :like ORDER BY name ASC LIMIT 20`, { like })
  ]);
  return { orders, materials, caps };
}

export async function upsertFactoryColor(payload = {}) {
  const id = Number(payload.id || 0);
  const name = up(payload.name);
  if (!name) throw new Error('Nombre de color requerido.');
  const hex = payload.hex_value || payload.hex || '#000000';
  const code = payload.code || makeSku('COLOR', name);
  if (id) {
    await query(`UPDATE factory_colors SET name=:name, hex_value=:hex, code=:code WHERE id=:id`, { id, name, hex, code });
    return { id };
  }
  const result = await query(`INSERT INTO factory_colors (name, hex_value, code) VALUES (:name,:hex,:code)`, { name, hex, code });
  return { id: result.insertId, name, hex_value: hex, code };
}

export async function upsertFactoryEva(payload = {}) {
  const id = Number(payload.id || 0);
  const name = up(payload.name);
  if (!name) throw new Error('Nombre de EVA requerido.');
  const sku = up(payload.sku) || makeSku('EVA', name);
  const hex = payload.hex_value || payload.hex || '#cccccc';
  const current_qty = Number(payload.current_qty || 0);
  const min_qty = Number(payload.min_qty || 0);
  const unit = payload.unit || 'pzas';
  if (id) {
    await query(`UPDATE factory_evas SET name=:name, sku=:sku, hex_value=:hex, current_qty=:current_qty, min_qty=:min_qty, unit=:unit WHERE id=:id`, { id, name, sku, hex, current_qty, min_qty, unit });
    return { id };
  }
  const result = await query(`INSERT INTO factory_evas (name, sku, hex_value, current_qty, min_qty, unit) VALUES (:name,:sku,:hex,:current_qty,:min_qty,:unit)`, { name, sku, hex, current_qty, min_qty, unit });
  return { id: result.insertId, name, sku };
}

export async function upsertFactoryCap(payload = {}, file = null) {
  const id = Number(payload.id || 0);
  const name = up(payload.name);
  if (!name) throw new Error('Nombre de gorra requerido.');
  const color_id = payload.color_id ? Number(payload.color_id) : null;
  let colorCode = '';
  if (color_id) {
    const colors = await query(`SELECT code, name FROM factory_colors WHERE id=:color_id`, { color_id });
    colorCode = colors[0]?.code || colors[0]?.name || '';
  }
  const sku = up(payload.sku) || makeSku('GORRA', name, colorCode);
  const current_qty = Number(payload.current_qty || 0);
  const photo_url = fileUrl(file) || payload.photo_url || null;
  if (id) {
    await query(`UPDATE factory_caps SET name=:name, sku=:sku, color_id=:color_id, current_qty=:current_qty ${photo_url?', photo_url=:photo_url':''} WHERE id=:id`, { id, name, sku, color_id, current_qty, photo_url });
    return { id };
  }
  const result = await query(`INSERT INTO factory_caps (name, sku, color_id, current_qty, photo_url) VALUES (:name,:sku,:color_id,:current_qty,:photo_url)`, { name, sku, color_id, current_qty, photo_url });
  return { id: result.insertId, name, sku };
}

export async function createFactoryOrder(payload = {}, files = {}) {
  const cap_id = (payload.cap_id || payload.global_cap_id) ? Number(payload.cap_id || payload.global_cap_id) : null;
  let cap = null;
  if (cap_id) {
    const rows = await query(`SELECT * FROM factory_caps WHERE id=:cap_id`, { cap_id });
    cap = rows[0] || null;
  }
  const customer_name = payload.customer_name || 'Pedido fábrica';
  const total_pieces = Number(payload.total_pieces || payload.qty || 0);
  const design_name = payload.design_name || (fileFrom(files, 'dst')?.originalname ? path.basename(files.dst[0].originalname, path.extname(files.dst[0].originalname)) : '');
  const cap_name = payload.cap_name || cap?.name || '';
  const cap_sku = payload.cap_sku || cap?.sku || '';
  const order_sku = payload.order_sku || makeSku('FAB', cap_sku || cap_name, design_name, total_pieces || Date.now());
  const steps = parseJsonMaybe(payload.color_steps_json || payload.color_steps, []);
  const image = fileFrom(files, 'image') || null;
  const dst = fileFrom(files, 'dst') || null;
  const dgt = fileFrom(files, 'dgt') || null;
  const result = await query(`
    INSERT INTO factory_orders
    (external_ref, customer_name, operator_id, status, priority, total_pieces, notes, order_sku, cap_id, cap_sku, cap_name, design_name, width_mm, height_mm, color_steps_json, comments, extra_notes, image_file_url, image_original_name, dst_file_url, dst_original_name, dgt_file_url, dgt_original_name, created_at, updated_at)
    VALUES
    (:external_ref, :customer_name, :operator_id, :status, :priority, :total_pieces, :notes, :order_sku, :cap_id, :cap_sku, :cap_name, :design_name, :width_mm, :height_mm, :color_steps_json, :comments, :extra_notes, :image_file_url, :image_original_name, :dst_file_url, :dst_original_name, :dgt_file_url, :dgt_original_name, NOW(), NOW())
  `, {
    external_ref: payload.external_ref || null,
    customer_name,
    operator_id: payload.operator_id ? Number(payload.operator_id) : null,
    status: payload.status || 'PROCESO',
    priority: normalizeFactoryPriority(payload.priority || payload.priority_level || 'NORMAL'),
    total_pieces,
    notes: payload.notes || payload.comments || '',
    order_sku,
    cap_id,
    cap_sku,
    cap_name,
    design_name,
    width_mm: Number(payload.width_mm || 0),
    height_mm: Number(payload.height_mm || 0),
    color_steps_json: JSON.stringify(steps),
    comments: payload.comments || '',
    extra_notes: payload.extra_notes || '',
    image_file_url: fileUrl(image), image_original_name: image?.originalname || null,
    dst_file_url: fileUrl(dst), dst_original_name: dst?.originalname || null,
    dgt_file_url: fileUrl(dgt), dgt_original_name: dgt?.originalname || null
  });
  const orderId = result.insertId;
  await query(`UPDATE factory_orders SET source_product_id=:source_product_id, source_product_sku=:source_product_sku, source_product_name=:source_product_name, priority_level=:priority_level, assigned_qty=:assigned_qty, factory_qty=:factory_qty, missing_qty=:missing_qty, global_cap_id=:global_cap_id, global_cap_name=:global_cap_name, global_cap_sku=:global_cap_sku WHERE id=:orderId`, {
    orderId,
    source_product_id: payload.source_product_id ? Number(payload.source_product_id) : null,
    source_product_sku: payload.source_product_sku || '',
    source_product_name: payload.source_product_name || '',
    priority_level: normalizeFactoryPriorityLevel(payload.priority_level || payload.priority || 'MEDIA'),
    assigned_qty: Number(payload.assigned_qty || payload.total_pieces || total_pieces || 0),
    factory_qty: Number(payload.assigned_qty || payload.total_pieces || total_pieces || 0),
    missing_qty: Number(payload.assigned_qty || payload.total_pieces || total_pieces || 0),
    global_cap_id: payload.global_cap_id || payload.cap_id || null,
    global_cap_name: payload.global_cap_name || payload.cap_name || cap_name || '',
    global_cap_sku: payload.global_cap_sku || payload.cap_sku || cap_sku || ''
  });
  await saveOrderSteps(orderId, steps);
  let sections = parseJsonMaybe(payload.sections_json || payload.sections, []);
  sections = applySectionFiles(sections, files);
  await saveFactorySections(orderId, sections);

  // Si el flujo Producto POS manda archivos por apartado, también copiamos el primer apartado
  // al nivel general del pedido para que la pantalla "En proceso" los muestre siempre.
  const firstSection = sections[0] || {};
  await query(`
    UPDATE factory_orders SET
      image_file_url=COALESCE(image_file_url, :section_photo_url),
      image_original_name=COALESCE(image_original_name, :section_photo_name),
      dst_file_url=COALESCE(dst_file_url, :section_dst_url),
      dst_original_name=COALESCE(dst_original_name, :section_dst_name),
      dgt_file_url=COALESCE(dgt_file_url, :section_dgt_url),
      dgt_original_name=COALESCE(dgt_original_name, :section_dgt_name),
      sections_json=:sections_json
    WHERE id=:orderId
  `, {
    orderId,
    section_photo_url: firstSection.section_photo_url || null,
    section_photo_name: firstSection.section_photo_name || null,
    section_dst_url: firstSection.dst_file_url || null,
    section_dst_name: firstSection.dst_original_name || null,
    section_dgt_url: firstSection.dgt_file_url || null,
    section_dgt_name: firstSection.dgt_original_name || null,
    sections_json: JSON.stringify(sections)
  });
  await saveFileRows(orderId, { image, dst, dgt }, payload.dst_metadata_json || null);

  const finalCapId = payload.global_cap_id || cap_id;
  const assignedQty = Number(payload.assigned_qty || payload.total_pieces || total_pieces || 0);
  if (finalCapId && assignedQty > 0) await moveCapToProcess(orderId, Number(finalCapId), assignedQty);
  await consumeMaterialsForOrder(orderId);

  return { id: orderId, order_sku };
}

async function saveOrderSteps(orderId, steps = []) {
  await query(`DELETE FROM factory_order_color_steps WHERE factory_order_id=:orderId`, { orderId });
  for (let i=0; i<steps.length; i++) {
    const s = steps[i] || {};
    await query(`INSERT INTO factory_order_color_steps (factory_order_id, step_order, factory_color_id, factory_eva_id, notes) VALUES (:orderId,:step_order,:factory_color_id,:factory_eva_id,:notes)`, {
      orderId,
      step_order: i+1,
      factory_color_id: s.color_id ? Number(s.color_id) : null,
      factory_eva_id: s.eva_id ? Number(s.eva_id) : null,
      notes: s.notes || s.name || ''
    });
  }
}

async function saveFileRows(orderId, files = {}, metadata = null) {
  for (const [key, file] of Object.entries(files)) {
    if (!file) continue;
    const type = key === 'image' ? 'IMAGE' : key.toUpperCase();
    await query(`INSERT INTO factory_order_files (factory_order_id, file_type, file_url, original_name, metadata_json) VALUES (:orderId,:type,:url,:name,:metadata)`, {
      orderId, type, url: fileUrl(file), name: file.originalname || '', metadata
    });
  }
}

export async function updateFactoryOrder(id, payload = {}, files = {}) {
  const orderId = Number(id);
  const rows = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  if (!rows.length) throw new Error('Pedido de fábrica no encontrado.');
  const current = rows[0];
  const image = fileFrom(files, 'image') || null;
  const dst = fileFrom(files, 'dst') || null;
  const dgt = fileFrom(files, 'dgt') || null;
  const finish = fileFrom(files, 'finish_photo') || null;
  const steps = parseJsonMaybe(payload.color_steps_json || payload.color_steps || current.color_steps_json, []);
  await query(`
    UPDATE factory_orders SET
      customer_name=:customer_name, external_ref=:external_ref, priority=:priority, total_pieces=:total_pieces, notes=:notes,
      source_product_sku=:source_product_sku, source_product_name=:source_product_name, priority_level=:priority_level, assigned_qty=:assigned_qty,
      global_cap_name=:global_cap_name, global_cap_sku=:global_cap_sku,
      order_sku=:order_sku, cap_id=:cap_id, cap_sku=:cap_sku, cap_name=:cap_name, design_name=:design_name,
      width_mm=:width_mm, height_mm=:height_mm, color_steps_json=:color_steps_json,
      comments=:comments, extra_notes=:extra_notes,
      image_file_url=COALESCE(:image_file_url, image_file_url), image_original_name=COALESCE(:image_original_name, image_original_name),
      dst_file_url=COALESCE(:dst_file_url, dst_file_url), dst_original_name=COALESCE(:dst_original_name, dst_original_name),
      dgt_file_url=COALESCE(:dgt_file_url, dgt_file_url), dgt_original_name=COALESCE(:dgt_original_name, dgt_original_name),
      finish_photo_url=COALESCE(:finish_photo_url, finish_photo_url),
      updated_at=NOW()
    WHERE id=:orderId
  `, {
    orderId,
    customer_name: payload.customer_name || current.customer_name,
    external_ref: payload.external_ref || current.external_ref,
    priority: normalizeFactoryPriority(payload.priority || current.priority),
    total_pieces: Number(payload.total_pieces ?? current.total_pieces ?? 0),
    notes: payload.notes ?? current.notes,
    order_sku: payload.order_sku || current.order_sku,
    cap_id: payload.cap_id ? Number(payload.cap_id) : current.cap_id,
    cap_sku: payload.cap_sku || current.cap_sku,
    cap_name: payload.cap_name || current.cap_name,
    design_name: payload.design_name || current.design_name,
    width_mm: Number(payload.width_mm ?? current.width_mm ?? 0),
    height_mm: Number(payload.height_mm ?? current.height_mm ?? 0),
    color_steps_json: JSON.stringify(steps),
    source_product_sku: payload.source_product_sku ?? current.source_product_sku,
    source_product_name: payload.source_product_name ?? current.source_product_name,
    priority_level: payload.priority_level || payload.priority || current.priority_level,
    assigned_qty: Number(payload.assigned_qty ?? payload.total_pieces ?? current.assigned_qty ?? current.total_pieces ?? 0),
    global_cap_name: payload.global_cap_name || payload.cap_name || current.global_cap_name,
    global_cap_sku: payload.global_cap_sku || payload.cap_sku || current.global_cap_sku,
    comments: payload.comments ?? current.comments,
    extra_notes: payload.extra_notes ?? current.extra_notes,
    image_file_url: fileUrl(image), image_original_name: image?.originalname || null,
    dst_file_url: fileUrl(dst), dst_original_name: dst?.originalname || null,
    dgt_file_url: fileUrl(dgt), dgt_original_name: dgt?.originalname || null,
    finish_photo_url: fileUrl(finish)
  });
  await saveOrderSteps(orderId, steps);
  let sections = parseJsonMaybe(payload.sections_json || payload.sections || current.sections_json, []);
  sections = applySectionFiles(sections, files);
  await saveFactorySections(orderId, sections);
  await query(`UPDATE factory_orders SET sections_json=:sections_json WHERE id=:orderId`, { orderId, sections_json: JSON.stringify(sections) });
  await saveFileRows(orderId, { image, dst, dgt, finish_photo: finish }, payload.dst_metadata_json || null);
  return { id: orderId };
}

export async function finishFactoryOrder(id, payload = {}, file = null) {
  const orderId = Number(id);
  const rows = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  if (!rows.length) throw new Error('Pedido de fábrica no encontrado.');
  let finish_photo_url = fileUrl(file);
  const admin = Number(payload.admin || payload.is_admin || 0) === 1;
  if (!finish_photo_url && admin) finish_photo_url = '/assets/logo.png';
  if (!finish_photo_url) throw new Error('Para terminar el pedido debes subir una imagen.');
  const finished_qty = Number(payload.finished_qty || rows[0].assigned_qty || rows[0].total_pieces || 0);
  let closed_by_operator_id = payload.closed_by_operator_id || payload.operator_id || rows[0].operator_id || null;
  if (!closed_by_operator_id) {
    const fallbackOperators = await query(`SELECT id FROM factory_operators WHERE is_active=1 ORDER BY (UPPER(full_name) LIKE '%EMMANUEL%') DESC, full_name ASC LIMIT 1`);
    closed_by_operator_id = fallbackOperators[0]?.id || null;
  }
  await query(`
    UPDATE factory_orders
    SET status='TERMINADO',
        finish_photo_url=:finish_photo_url,
        finished_by_admin=:admin,
        finished_qty=:finished_qty,
        in_process_qty=GREATEST(0, COALESCE(in_process_qty,0)-:finished_qty),
        missing_qty=GREATEST(0, COALESCE(assigned_qty,total_pieces,0)-:finished_qty-COALESCE(internal_waste_qty,0)),
        closed_by_operator_id=:closed_by_operator_id,
        finished_at=NOW(),
        updated_at=NOW()
    WHERE id=:orderId
  `, { orderId, finish_photo_url, admin: admin ? 1 : 0, finished_qty, closed_by_operator_id });
  await query(`INSERT INTO factory_order_files (factory_order_id, file_type, file_url, original_name, metadata_json) VALUES (:orderId,'FINISH_PHOTO',:url,:name,:metadata)`, {
    orderId, url: finish_photo_url, name: file?.originalname || (admin ? 'logo.png' : ''), metadata: JSON.stringify({ admin, closed_by_operator_id })
  });
  const capId = rows[0].global_cap_id || rows[0].cap_id || null;
  if (capId && finished_qty > 0) await moveCapProcessToFinished(orderId, capId, finished_qty);
  await query(`INSERT INTO factory_production_processes (factory_order_id, process_type, qty, source, notes) VALUES (:orderId,'TERMINADO',:finished_qty,'CIERRE_PEDIDO',:notes)`, { orderId, finished_qty, notes:'Cierre de pedido de fábrica' });
  const previousStatus = String(rows[0]?.status || '').trim().toUpperCase();
  const notification = previousStatus !== 'TERMINADO'
    ? await notifyFactoryOrderStatusChanged(orderId, previousStatus).catch(err => ({ ok:false, error: err.message }))
    : { skipped:true };
  return { id: orderId, finish_photo_url, finished_qty, notification };
}

export async function resendFactoryOrder(id) {
  const orderId = Number(id);
  const rows = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  if (!rows.length) throw new Error('Pedido de fábrica no encontrado.');
  const o = rows[0];
  const capId = o.global_cap_id || o.cap_id || null;
  const assignedQty = Number(o.total_pieces || o.assigned_qty || 0);
  const result = await query(`
    INSERT INTO factory_orders
    (external_ref, customer_name, operator_id, status, priority, total_pieces, notes, order_sku, cap_id, cap_sku, cap_name, design_name, width_mm, height_mm, color_steps_json, comments, extra_notes, image_file_url, image_original_name, dst_file_url, dst_original_name, dgt_file_url, dgt_original_name, resent_from_order_id, created_at, updated_at)
    VALUES
    (:external_ref, :customer_name, :operator_id, 'PROCESO', :priority, :total_pieces, :notes, :order_sku, :cap_id, :cap_sku, :cap_name, :design_name, :width_mm, :height_mm, :color_steps_json, :comments, :extra_notes, :image_file_url, :image_original_name, :dst_file_url, :dst_original_name, :dgt_file_url, :dgt_original_name, :resent_from_order_id, NOW(), NOW())
  `, {
    external_ref: o.external_ref,
    customer_name: o.customer_name,
    operator_id: o.operator_id,
    priority: o.priority,
    total_pieces: assignedQty || o.total_pieces,
    notes: `REENVIADO DE #${orderId}. ${o.notes || ''}`,
    order_sku: makeSku(o.order_sku || 'REENVIO', 'R', Date.now()),
    cap_id: capId,
    cap_sku: o.global_cap_sku || o.cap_sku,
    cap_name: o.global_cap_name || o.cap_name,
    design_name: o.design_name,
    width_mm: o.width_mm,
    height_mm: o.height_mm,
    color_steps_json: o.color_steps_json,
    comments: o.comments,
    extra_notes: o.extra_notes,
    image_file_url: o.image_file_url,
    image_original_name: o.image_original_name,
    dst_file_url: o.dst_file_url,
    dst_original_name: o.dst_original_name,
    dgt_file_url: o.dgt_file_url,
    dgt_original_name: o.dgt_original_name,
    resent_from_order_id: orderId
  });
  await saveOrderSteps(result.insertId, parseJsonMaybe(o.color_steps_json, []));

  // Copiar también todos los apartados, fotos, DST, DGT y pasos del pedido terminado.
  const sectionsByOrder = await getSectionsForOrders([orderId]);
  const originalSections = (sectionsByOrder[orderId] || []).map(s => ({
    ...s,
    thread_steps: (s.thread_steps || []).map(st => ({
      color_id: st.factory_color_id,
      eva_id: st.factory_eva_id,
      thread_sku: st.thread_sku,
      thread_name: st.thread_name,
      color_hex: st.color_hex,
      notes: st.notes,
      stitches: Number(st.notes || 0)
    }))
  }));
  await saveFactorySections(result.insertId, originalSections);
  await query(`UPDATE factory_orders SET sections_json=:sections_json, source_product_id=:source_product_id, source_product_sku=:source_product_sku, source_product_name=:source_product_name, priority_level=:priority_level, assigned_qty=:assigned_qty, factory_qty=:factory_qty, in_process_qty=:in_process_qty, missing_qty=:missing_qty, global_cap_id=:global_cap_id, global_cap_name=:global_cap_name, global_cap_sku=:global_cap_sku WHERE id=:newId`, {
    newId: result.insertId,
    sections_json: JSON.stringify(originalSections),
    source_product_id: o.source_product_id || null,
    source_product_sku: o.source_product_sku || '',
    source_product_name: o.source_product_name || '',
    priority_level: o.priority_level || o.priority || 'MEDIA',
    assigned_qty: assignedQty,
    factory_qty: 0,
    in_process_qty: assignedQty,
    missing_qty: assignedQty,
    global_cap_id: capId,
    global_cap_name: o.global_cap_name || o.cap_name || '',
    global_cap_sku: o.global_cap_sku || o.cap_sku || ''
  });

  if (capId && assignedQty > 0) await moveCapToProcess(result.insertId, capId, assignedQty);
  await consumeMaterialsForOrder(result.insertId);

  return { id: result.insertId };
}

export async function seedFactoryDemo() {
  const ops = await query(`SELECT id FROM factory_operators LIMIT 1`);
  if (!ops.length) {
    await query(`INSERT INTO factory_operators (full_name, role, phone) VALUES
      ('Emmanuel Arevalo','Administrador',''),
      ('Erika','Producción',''),
      ('Camila','Bordado',''),
      ('Leonardo Cuauhtemoc','Corte','')`);
  }
  const colors = await query(`SELECT id FROM factory_colors LIMIT 1`);
  if (!colors.length) {
    await query(`INSERT INTO factory_colors (name, hex_value, code) VALUES ('BLACK','#000000','BLACK'),('WHITE','#ffffff','WHITE'),('NAVY','#001f5b','NAVY'),('RED','#c1121f','RED')`);
  }
  const evas = await query(`SELECT id FROM factory_evas LIMIT 1`);
  if (!evas.length) {
    await query(`INSERT INTO factory_evas (name, sku, hex_value, current_qty, min_qty, unit) VALUES ('EVA NEGRA','EVA-NEGRA','#111827',80,10,'pzas'),('EVA BLANCA','EVA-BLANCA','#ffffff',60,10,'pzas')`);
  }
  const caps = await query(`SELECT id FROM factory_caps LIMIT 1`);
  if (!caps.length) {
    await query(`INSERT INTO factory_caps (name, sku, color_id, current_qty) VALUES ('GORRA BLACK BROCHE','GORRA-BLACK-BROCHE',1,100),('GORRA NAVY BROCHE','GORRA-NAVY-BROCHE',3,80)`);
  }
  const mats = await query(`SELECT id FROM factory_materials LIMIT 1`);
  if (!mats.length) {
    await query(`INSERT INTO factory_materials (material_type, sku, name, color_hex, current_qty, min_qty, unit) VALUES
      ('HILO','HILO-BLACK','Hilo negro','#000000',1200,200,'m'),
      ('HILO','HILO-WHITE','Hilo blanco','#ffffff',900,200,'m'),
      ('EVA','EVA-NEGRA','Eva negra','#111827',80,10,'pzas'),
      ('DST','DST-DEMO','Archivo ponchado demo','#3b82f6',1,0,'archivo')`);
  }
  const hasOrders = await query(`SELECT id FROM factory_orders LIMIT 1`);
  if (!hasOrders.length) {
    await query(`INSERT INTO factory_orders (external_ref, customer_name, operator_id, status, priority, total_pieces, notes, order_sku, cap_id, cap_sku, cap_name, design_name, color_steps_json, created_at, updated_at)
      VALUES
      ('DEMO-001','Cliente demo fábrica',1,'TERMINADO','NORMAL',42,'Pedido demo terminado','FAB-DEMO-001',1,'GORRA-BLACK-BROCHE','GORRA BLACK BROCHE','LOGO AY COMPRO','[{\"color_id\":1,\"eva_id\":1,\"notes\":\"Contorno\"}]', DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
      ('DEMO-002','Cliente demo fábrica',2,'PROCESO','ALTA',18,'Pedido demo en proceso','FAB-DEMO-002',2,'GORRA-NAVY-BROCHE','GORRA NAVY BROCHE','LOGO CLIENTE','[{\"color_id\":2,\"eva_id\":2,\"notes\":\"Relleno\"}]', DATE_SUB(NOW(), INTERVAL 2 DAY), NOW())`);
    await query(`INSERT INTO factory_order_items (factory_order_id, product_name, color_name, size_name, qty, unit_cost)
      VALUES (1,'Gorra demo bordada','Black','BROCHE',24,0),(1,'Gorra demo placa','Navy','BROCHE',18,0),(2,'Gorra demo piedra','White','BROCHE',18,0)`);
  }
  return getFactoryDashboard();
}


export async function searchSourceProducts(q = '') {
  const like = `%${String(q||'').trim()}%`;

  // V76: búsqueda robusta. Evita error 500 si tu tabla product_variations
  // no tiene columnas como size_name/color_name.
  const cols = await query(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'product_variations'
  `);
  const has = new Set(cols.map(c => c.COLUMN_NAME));

  const sizeExpr = has.has('size_name') ? 'pv.size_name'
    : has.has('size') ? 'pv.size'
    : has.has('size_tag') ? 'pv.size_tag'
    : has.has('tag_size') ? 'pv.tag_size'
    : has.has('talla') ? 'pv.talla'
    : "''";

  const colorExpr = has.has('color_name') ? 'pv.color_name'
    : has.has('color') ? 'pv.color'
    : has.has('color_hex') ? 'pv.color_hex'
    : has.has('hex') ? 'pv.hex'
    : "''";

  const stockExpr = has.has('stock') ? 'pv.stock'
    : has.has('qty') ? 'pv.qty'
    : has.has('quantity') ? 'pv.quantity'
    : has.has('current_qty') ? 'pv.current_qty'
    : '0';

  const skuExpr = has.has('sku') ? 'pv.sku'
    : has.has('sku_base') ? 'pv.sku_base'
    : "''";

  return query(`
    SELECT
      p.id,
      p.name,
      p.description,
      p.base_price,
      MIN(pi.image_url) AS thumbnail,
      MIN(${skuExpr}) AS sku,
      COALESCE(SUM(${stockExpr}),0) AS stock,
      GROUP_CONCAT(DISTINCT ${skuExpr} ORDER BY ${skuExpr} SEPARATOR ' | ') AS skus,
      GROUP_CONCAT(DISTINCT ${sizeExpr} ORDER BY ${sizeExpr} SEPARATOR ', ') AS sizes,
      GROUP_CONCAT(DISTINCT ${colorExpr} ORDER BY ${colorExpr} SEPARATOR ', ') AS colors,
      c.name AS category_name,
      sc.name AS subcategory_name,
      ssc.name AS subsubcategory_name
    FROM products p
    LEFT JOIN product_variations pv ON pv.product_id=p.id
    LEFT JOIN product_images pi ON pi.product_id=p.id
    LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN subcategories sc ON sc.id=p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id=p.subsubcategory_id
    WHERE p.name LIKE :like
       OR p.description LIKE :like
       OR ${skuExpr} LIKE :like
       OR c.name LIKE :like
       OR sc.name LIKE :like
       OR ssc.name LIKE :like
    GROUP BY p.id, p.name, p.description, p.base_price, c.name, sc.name, ssc.name
    ORDER BY p.name ASC
    LIMIT 50
  `, { like });
}

export async function getDesignInfo(sku = '') {
  const rows = await query(`
    SELECT fo.id, fo.order_sku, fo.source_product_sku, fo.source_product_name, fo.assigned_qty, fo.finished_qty, fo.internal_waste_qty, fo.missing_qty,
           fo.design_name, fo.finish_photo_url, fo.image_file_url, fo.created_at, fo.updated_at,
           MIN(sec.section_photo_url) AS section_thumb
    FROM factory_orders fo
    LEFT JOIN factory_order_sections sec ON sec.factory_order_id=fo.id
    WHERE fo.order_sku=:sku OR fo.source_product_sku=:sku OR fo.design_name LIKE :like
    GROUP BY fo.id
    ORDER BY fo.updated_at DESC
    LIMIT 20
  `, { sku, like:`%${sku}%` });
  return rows.map(r => ({
    ...r,
    thumbnail: r.section_thumb || r.finish_photo_url || r.image_file_url,
    assigned_qty: Number(r.assigned_qty||0),
    finished_qty: Number(r.finished_qty||0),
    internal_waste_qty: Number(r.internal_waste_qty||0),
    missing_qty: Number(r.missing_qty||0)
  }));
}

export async function getFactoryAdvancedMetrics() {
  const [topDesigns, topEvas, topThreads, wastes, shortages] = await Promise.all([
    query(`SELECT COALESCE(design_name, source_product_name, order_sku) AS name, SUM(finished_qty) AS qty, MIN(finish_photo_url) AS thumbnail
           FROM factory_orders WHERE finished_qty>0 GROUP BY COALESCE(design_name, source_product_name, order_sku) ORDER BY qty DESC LIMIT 10`),
    query(`SELECT COALESCE(fe.name, st.factory_eva_id, 'Sin EVA') AS name, COUNT(*) AS uses_qty
           FROM factory_section_thread_steps st LEFT JOIN factory_evas fe ON fe.id=st.factory_eva_id
           WHERE st.factory_eva_id IS NOT NULL GROUP BY COALESCE(fe.name, st.factory_eva_id, 'Sin EVA') ORDER BY uses_qty DESC LIMIT 3`),
    query(`SELECT COALESCE(st.thread_name, fc.name, st.thread_sku, 'Sin hilo') AS name, COALESCE(st.color_hex, fc.hex_value) AS hex, COUNT(*) AS uses_qty
           FROM factory_section_thread_steps st LEFT JOIN factory_colors fc ON fc.id=st.factory_color_id
           GROUP BY COALESCE(st.thread_name, fc.name, st.thread_sku, 'Sin hilo'), COALESCE(st.color_hex, fc.hex_value) ORDER BY uses_qty DESC LIMIT 5`),
    query(`SELECT id, order_sku, design_name, source_product_name, assigned_qty, finished_qty, internal_waste_qty, missing_qty
           FROM factory_orders WHERE internal_waste_qty>0 OR missing_qty>0 ORDER BY updated_at DESC LIMIT 20`),
    query(`SELECT * FROM factory_pos_scan_triggers WHERE missing_qty>0 ORDER BY created_at DESC LIMIT 30`)
  ]);
  return {
    top_designs: topDesigns.map(r=>({...r, qty:Number(r.qty||0)})),
    top_evas: topEvas.map(r=>({...r, uses_qty:Number(r.uses_qty||0)})),
    top_threads: topThreads.map(r=>({...r, uses_qty:Number(r.uses_qty||0)})),
    wastes: wastes.map(r=>({...r, assigned_qty:Number(r.assigned_qty||0), finished_qty:Number(r.finished_qty||0), internal_waste_qty:Number(r.internal_waste_qty||0), missing_qty:Number(r.missing_qty||0)})),
    shortages
  };
}

export async function addProductionProcess(payload = {}) {
  const orderId = Number(payload.factory_order_id || payload.order_id || 0);
  if (!orderId) throw new Error('Pedido requerido.');
  const process_type = up(payload.process_type || 'ENTRADA_FABRICA');
  const qty = Number(payload.qty || 0);
  const source = payload.source || 'MANUAL';
  const notes = payload.notes || '';
  if (qty <= 0) throw new Error('Cantidad inválida.');

  const rows = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  if (!rows.length) throw new Error('Pedido no encontrado.');
  const o = rows[0];

  await query(`INSERT INTO factory_production_processes (factory_order_id, process_type, qty, source, notes) VALUES (:orderId,:process_type,:qty,:source,:notes)`, { orderId, process_type, qty, source, notes });

  if (process_type === 'ENTRADA_FABRICA') {
    await query(`UPDATE factory_orders SET factory_qty=COALESCE(factory_qty,0)+:qty, updated_at=NOW() WHERE id=:orderId`, { orderId, qty });
  } else if (process_type === 'EN_PROCESO') {
    await query(`UPDATE factory_orders SET factory_qty=GREATEST(0,COALESCE(factory_qty,0)-:qty), in_process_qty=COALESCE(in_process_qty,0)+:qty, status='PROCESO', updated_at=NOW() WHERE id=:orderId`, { orderId, qty });
    if (o.global_cap_id || o.cap_id) await moveCapToProcess(orderId, o.global_cap_id || o.cap_id, qty);
  } else if (process_type === 'TERMINADO') {
    await query(`UPDATE factory_orders SET in_process_qty=GREATEST(0,COALESCE(in_process_qty,0)-:qty), finished_qty=COALESCE(finished_qty,0)+:qty, missing_qty=GREATEST(0,COALESCE(assigned_qty,total_pieces,0)-COALESCE(finished_qty,0)-:qty-COALESCE(internal_waste_qty,0)), updated_at=NOW() WHERE id=:orderId`, { orderId, qty });
    if (o.global_cap_id || o.cap_id) await moveCapProcessToFinished(orderId, o.global_cap_id || o.cap_id, qty);
    await query(`UPDATE factory_orders SET status='TERMINADO', finished_at=COALESCE(finished_at,NOW()), updated_at=NOW() WHERE id=:orderId AND COALESCE(finished_qty,0) >= COALESCE(assigned_qty,total_pieces,0)`);
  } else if (process_type === 'VENTA') {
    await query(`UPDATE factory_orders SET finished_qty=GREATEST(0,COALESCE(finished_qty,0)-:qty), sale_qty=COALESCE(sale_qty,0)+:qty, updated_at=NOW() WHERE id=:orderId`, { orderId, qty });
  } else if (process_type === 'MERMA') {
    await query(`UPDATE factory_orders SET internal_waste_qty=COALESCE(internal_waste_qty,0)+:qty, missing_qty=GREATEST(0,COALESCE(assigned_qty,total_pieces,0)-COALESCE(finished_qty,0)-COALESCE(internal_waste_qty,0)-:qty), updated_at=NOW() WHERE id=:orderId`, { orderId, qty });
    await notifyFactoryWaste(orderId, qty).catch(err => console.warn('[PWA Notifications] Merma no notificada:', err.message));
  }

  const refreshed = await query(`SELECT * FROM factory_orders WHERE id=:orderId`, { orderId });
  return { ok:true, order: refreshed[0] };
}

export async function processPosScanTrigger(payload = {}) {
  const sku = String(payload.sku || payload.sku_scanned || '').trim();
  const scannedQty = Number(payload.qty || 1);
  if (!sku) throw new Error('SKU requerido.');
  const since = `DATE_SUB(NOW(), INTERVAL 1 MONTH)`;
  const orders = await query(`
    SELECT * FROM factory_orders
    WHERE (source_product_sku=:sku OR order_sku=:sku OR cap_sku=:sku)
      AND status='TERMINADO'
      AND updated_at >= ${since}
    ORDER BY updated_at DESC
    LIMIT 1
  `, { sku });
  if (!orders.length) {
    await query(`INSERT INTO factory_pos_scan_triggers (sku_scanned, scanned_qty, action_taken, notes) VALUES (:sku,:scannedQty,'NO_ENCONTRADO','No se encontró pedido terminado del último mes')`, { sku, scannedQty });
    return { action:'NO_ENCONTRADO' };
  }
  const o = orders[0];
  const produced = Number(o.finished_qty || o.total_pieces || 0);
  const newScanned = Number(o.scanned_qty || 0) + scannedQty;
  let missing = produced - newScanned;
  const day = new Date(o.updated_at).getDay();
  const weekendRule = (day === 5 || day === 6); // viernes/sábado: domingo pasa a venta y omite merma
  let action = 'SIN_ACCION';
  if (missing > 0) action = 'ALERTA_FALTANTE';
  if (missing <= 0 || weekendRule) { action = 'PASADO_A_VENTA'; missing = 0; }
  await query(`UPDATE factory_orders SET scanned_qty=:newScanned, missing_qty=:missing, sale_qty=IF(:action='PASADO_A_VENTA', COALESCE(finished_qty,total_pieces,0), sale_qty), updated_at=NOW() WHERE id=:id`, { id:o.id, newScanned, missing, action });
  await query(`INSERT INTO factory_pos_scan_triggers (sku_scanned, factory_order_id, produced_qty, scanned_qty, missing_qty, action_taken, notes) VALUES (:sku,:id,:produced,:newScanned,:missing,:action,:notes)`, { sku, id:o.id, produced, newScanned, missing, action, notes: weekendRule ? 'Regla viernes/sábado: se omite merma y pasa a venta' : '' });
  return { action, order_id:o.id, produced_qty:produced, scanned_qty:newScanned, missing_qty:missing };
}


export async function getFactoryProcessInventory() {
  const [caps, threads, evas, moves] = await Promise.all([
    query(`SELECT fcaps.*, c.name AS color_name, c.hex_value AS color_hex FROM factory_caps fcaps LEFT JOIN factory_colors c ON c.id=fcaps.color_id WHERE fcaps.is_active=1 ORDER BY fcaps.name ASC LIMIT 500`),
    query(`SELECT * FROM factory_threads WHERE is_active=1 ORDER BY name ASC LIMIT 500`),
    query(`SELECT * FROM factory_evas WHERE is_active=1 ORDER BY name ASC LIMIT 500`),
    query(`SELECT * FROM factory_inventory_movements_v2 ORDER BY created_at DESC LIMIT 200`)
  ]);

  for (const x of caps) await ensureAreaStock('GORRA', x.id, x.name);
  for (const x of threads) await ensureAreaStock('HILO', x.id, x.name);
  for (const x of evas) await ensureAreaStock('EVA', x.id, x.name);

  const area = await query(`SELECT * FROM factory_inventory_area_stock`);
  const areaKey = {};
  for (const a of area) areaKey[`${a.item_type}_${a.item_id}`] = a;
  function attach(list, type) {
    return list.map(x => ({
      ...x,
      area_stock: areaKey[`${type}_${x.id}`] || {
        almacen_qty: 0, fabrica_qty: Number(x.current_qty || 0), seguimiento_qty: 0, terminado_qty: 0, venta_qty: 0, merma_qty: 0
      }
    }));
  }
  return { caps: attach(caps, 'GORRA'), threads: attach(threads, 'HILO'), evas: attach(evas, 'EVA'), movements: moves };
}

export async function updateFactoryAreaStock(payload = {}) {
  const item_type = up(payload.item_type || 'GORRA');
  const item_id = Number(payload.item_id || 0);
  if (!item_id) throw new Error('Selecciona producto de inventario.');
  const item_name = payload.item_name || '';
  const almacen_qty = Number(payload.almacen_qty || 0);
  const fabrica_qty = Number(payload.fabrica_qty || 0);
  const seguimiento_qty = Number(payload.seguimiento_qty || 0);
  const terminado_qty = Number(payload.terminado_qty || 0);
  const venta_qty = Number(payload.venta_qty || 0);
  const merma_qty = Number(payload.merma_qty || 0);

  await query(`
    INSERT INTO factory_inventory_area_stock
    (item_type,item_id,item_name,almacen_qty,fabrica_qty,seguimiento_qty,terminado_qty,venta_qty,merma_qty)
    VALUES (:item_type,:item_id,:item_name,:almacen_qty,:fabrica_qty,:seguimiento_qty,:terminado_qty,:venta_qty,:merma_qty)
    ON DUPLICATE KEY UPDATE
      item_name=VALUES(item_name),
      almacen_qty=VALUES(almacen_qty),
      fabrica_qty=VALUES(fabrica_qty),
      seguimiento_qty=VALUES(seguimiento_qty),
      terminado_qty=VALUES(terminado_qty),
      venta_qty=VALUES(venta_qty),
      merma_qty=VALUES(merma_qty)
  `, { item_type,item_id,item_name,almacen_qty,fabrica_qty,seguimiento_qty,terminado_qty,venta_qty,merma_qty });

  const total = almacen_qty + fabrica_qty + seguimiento_qty + terminado_qty + venta_qty;
  if (item_type === 'GORRA') await query(`UPDATE factory_caps SET current_qty=:total WHERE id=:item_id`, { item_id, total });
  if (item_type === 'HILO') await query(`UPDATE factory_threads SET current_qty=:total WHERE id=:item_id`, { item_id, total });
  if (item_type === 'EVA') await query(`UPDATE factory_evas SET current_qty=:total WHERE id=:item_id`, { item_id, total });

  await query(`INSERT INTO factory_inventory_movements_v2 (item_type,item_id,item_name,movement_type,from_area,to_area,qty,notes) VALUES (:item_type,:item_id,:item_name,'AJUSTE','MANUAL','PROCESOS',:total,:notes)`, {
    item_type,item_id,item_name,total,notes:'Actualización manual de procesos de inventario'
  });
  return { ok: true, total };
}
