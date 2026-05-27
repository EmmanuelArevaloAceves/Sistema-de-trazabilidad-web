import { pool, query } from "../db.js";

function clean(v = "") { return String(v ?? "").trim(); }
function num(v, fallback = 0) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
function asArray(v) { return Array.isArray(v) ? v : []; }
function sqlDate(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 19).replace("T", " ");
  return d.toISOString().slice(0, 19).replace("T", " ");
}
async function tableExists(conn, table) { const [r] = await conn.query(`SHOW TABLES LIKE ?`, [table]); return r.length > 0; }
async function tableColumns(conn, table) { if (!(await tableExists(conn, table))) return []; const [r] = await conn.query(`SHOW COLUMNS FROM \`${table}\``); return r.map(x => x.Field); }
async function hasColumn(table, column) { const cols = await tableColumns(pool, table); return cols.includes(column); }
async function addColumn(table, column, ddl) { if (!(await hasColumn(table, column))) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`); }
async function createIndex(sql) { try { await pool.query(sql); } catch (e) { const m = String(e.message || "").toLowerCase(); if (!m.includes("duplicate") && !m.includes("already exists")) throw e; } }

export async function ensureOfflineBranchSyncTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cash_register_openings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NULL,
      opening_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      notes TEXT NULL,
      opened_by VARCHAR(120) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_cash_openings_branch_created (branch_id, created_at)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cash_register_expenses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NULL,
      name VARCHAR(160) NOT NULL,
      description TEXT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      payment_account_id INT NULL,
      created_by VARCHAR(120) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_cash_expenses_branch_created (branch_id, created_at),
      INDEX idx_cash_expenses_account (payment_account_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cash_register_closures (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NULL,
      closure_type VARCHAR(20) NOT NULL DEFAULT 'TEMPORARY',
      week_start DATE NULL,
      week_end DATE NULL,
      period_start DATETIME NULL,
      period_end DATETIME NULL,
      opening_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      cash_sales DECIMAL(12,2) NOT NULL DEFAULT 0,
      account_sales DECIMAL(12,2) NOT NULL DEFAULT 0,
      combined_sales DECIMAL(12,2) NOT NULL DEFAULT 0,
      expenses_total DECIMAL(12,2) NOT NULL DEFAULT 0,
      total_sales DECIMAL(12,2) NOT NULL DEFAULT 0,
      expected_cash DECIMAL(12,2) NOT NULL DEFAULT 0,
      withdrawn_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      remaining_cash DECIMAL(12,2) NOT NULL DEFAULT 0,
      counted_cash DECIMAL(12,2) NULL,
      difference_amount DECIMAL(12,2) NULL,
      notes TEXT NULL,
      report_json LONGTEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_cash_closures_branch_created (branch_id, created_at),
      INDEX idx_cash_closures_type (closure_type)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS offline_branch_sync_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NOT NULL,
      sync_type VARCHAR(60) NOT NULL DEFAULT 'FULL_BRANCH_EXPORT',
      status VARCHAR(30) NOT NULL DEFAULT 'OK',
      products_updated INT NOT NULL DEFAULT 0,
      variations_updated INT NOT NULL DEFAULT 0,
      branch_inventory_rows INT NOT NULL DEFAULT 0,
      orders_exported INT NOT NULL DEFAULT 0,
      order_items_exported INT NOT NULL DEFAULT 0,
      customers_upserted INT NOT NULL DEFAULT 0,
      cash_openings_exported INT NOT NULL DEFAULT 0,
      cash_expenses_exported INT NOT NULL DEFAULT 0,
      cash_closures_exported INT NOT NULL DEFAULT 0,
      payload_summary JSON NULL,
      error_message TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_offline_branch_sync_logs_branch (branch_id, created_at)
    )
  `);
  if (await tableExists(pool, "orders")) {
    await addColumn("orders", "branch_id", "branch_id INT NULL AFTER payment_account_id");
    await addColumn("orders", "branch_inventory_synced", "branch_inventory_synced TINYINT(1) NOT NULL DEFAULT 0 AFTER master_override");
    await addColumn("orders", "payment_method", "payment_method VARCHAR(30) NULL AFTER account_reference");
    await addColumn("orders", "cash_amount", "cash_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER payment_method");
    await addColumn("orders", "account_amount", "account_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER cash_amount");
    await addColumn("orders", "cash_received", "cash_received DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER account_amount");
    await addColumn("orders", "change_due", "change_due DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER cash_received");
    await addColumn("orders", "offline_local_id", "offline_local_id INT NULL AFTER change_due");
    await createIndex("CREATE INDEX idx_orders_branch_created ON orders (branch_id, created_at)");
    await createIndex("CREATE INDEX idx_orders_offline_local ON orders (branch_id, offline_local_id)");
    try { await pool.query(`ALTER TABLE orders MODIFY order_type ENUM('EXTERNAL','INTERNAL','SUCURSAL') NOT NULL DEFAULT 'EXTERNAL'`); } catch (_) {}
    try { await pool.query(`ALTER TABLE orders MODIFY status ENUM('PENDIENTE','CONFIRMADO','PROCESANDO','SHOPIFY','EN_CAMINO','ENTREGADO','DEVUELTO','CANCELADO','SUCURSAL','INCIDENCIA','PAGADO','TERMINADO') NOT NULL DEFAULT 'PENDIENTE'`); } catch (_) {}
  }
  for (const t of ["cash_register_openings", "cash_register_expenses", "cash_register_closures"]) {
    await addColumn(t, "branch_id", "branch_id INT NULL AFTER id").catch(() => {});
  }
  await createIndex("CREATE INDEX idx_cash_openings_branch_created ON cash_register_openings (branch_id, created_at)");
  await createIndex("CREATE INDEX idx_cash_expenses_branch_created ON cash_register_expenses (branch_id, created_at)");
  await createIndex("CREATE INDEX idx_cash_closures_branch_created ON cash_register_closures (branch_id, created_at)");
}

async function upsertCustomer(c = {}) {
  if (!(await tableExists(pool, "customers"))) return null;
  const cols = await tableColumns(pool, "customers");
  const name = clean(c.name || c.customer_name || "Cliente sucursal");
  const phone = clean(c.phone || c.customer_phone || "");
  const email = clean(c.email || c.customer_email || "");
  const address = clean(c.address_line || c.address || c.customer_address_line || "");
  if (phone) {
    const [found] = await pool.execute(`SELECT id FROM customers WHERE phone=? LIMIT 1`, [phone]);
    if (found.length) {
      const sets = [];
      const vals = [];
      if (cols.includes("name")) { sets.push("name=?"); vals.push(name); }
      if (cols.includes("email")) { sets.push("email=?"); vals.push(email || null); }
      if (cols.includes("address_line")) { sets.push("address_line=?"); vals.push(address || null); }
      if (sets.length) await pool.execute(`UPDATE customers SET ${sets.join(", ")} WHERE id=?`, [...vals, found[0].id]);
      return found[0].id;
    }
  }
  const wanted = { name, phone: phone || null, email: email || null, address_line: address || null };
  const use = Object.keys(wanted).filter(k => cols.includes(k));
  if (!use.length) return null;
  const [r] = await pool.execute(`INSERT INTO customers (${use.map(c=>`\`${c}\``).join(",")}) VALUES (${use.map(()=>"?").join(",")})`, use.map(k => wanted[k]));
  return r.insertId || null;
}

async function deleteBranchScopedRows(branchId) {
  const deleted = { order_items: 0, orders: 0, cash_openings: 0, cash_expenses: 0, cash_closures: 0, branch_inventory: 0 };
  const [orders] = await pool.execute(`SELECT id FROM orders WHERE branch_id=? AND (order_type='SUCURSAL' OR status='SUCURSAL' OR offline_local_id IS NOT NULL OR COALESCE(notes,'') LIKE '%POS_OFFLINE_LOCAL_ID:%')`, [branchId]);
  const ids = orders.map(r => Number(r.id)).filter(Boolean);
  if (ids.length) {
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const [ri] = await pool.query(`DELETE FROM order_items WHERE order_id IN (${chunk.map(()=>"?").join(",")})`, chunk);
      deleted.order_items += Number(ri.affectedRows || 0);
    }
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const [ro] = await pool.query(`DELETE FROM orders WHERE id IN (${chunk.map(()=>"?").join(",")})`, chunk);
      deleted.orders += Number(ro.affectedRows || 0);
    }
  }
  if (await tableExists(pool, "branch_inventory")) {
    const [r] = await pool.execute(`DELETE FROM branch_inventory WHERE branch_id=?`, [branchId]);
    deleted.branch_inventory = Number(r.affectedRows || 0);
  }
  for (const [table, key] of [["cash_register_openings", "cash_openings"], ["cash_register_expenses", "cash_expenses"], ["cash_register_closures", "cash_closures"]]) {
    if (await tableExists(pool, table)) {
      const [r] = await pool.execute(`DELETE FROM \`${table}\` WHERE branch_id=?`, [branchId]);
      deleted[key] = Number(r.affectedRows || 0);
    }
  }
  return deleted;
}

async function exportInventory(branchId, inventory = [], variations = []) {
  const rows = [...asArray(inventory), ...asArray(variations)];
  const seen = new Set();
  let productVariations = 0;
  let branchRows = 0;
  let totalQty = 0;
  for (const item of rows) {
    const sku = clean(item.sku || item.variation_sku || "");
    const variationId = num(item.variation_id || item.id || item.product_variation_id, 0);
    const qty = num(item.qty ?? item.quantity ?? item.stock, 0);
    const key = sku || String(variationId);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    totalQty += qty;
    let remoteId = variationId;
    if (sku) {
      const [found] = await pool.execute(`SELECT id FROM product_variations WHERE sku=? LIMIT 1`, [sku]);
      if (found.length) remoteId = found[0].id;
    }
    if (!remoteId) continue;
    if (await hasColumn("product_variations", "qty")) {
      const [r] = await pool.execute(`UPDATE product_variations SET qty=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [qty, remoteId]);
      productVariations += Number(r.affectedRows || 0) > 0 ? 1 : 0;
    }
    if (await tableExists(pool, "branch_inventory")) {
      await pool.execute(`INSERT INTO branch_inventory (branch_id, variation_id, qty, last_order_id) VALUES (?, ?, ?, NULL) ON DUPLICATE KEY UPDATE qty=VALUES(qty), updated_at=CURRENT_TIMESTAMP`, [branchId, remoteId, qty]);
      branchRows += 1;
    }
  }
  return { variations_seen: seen.size, product_variations_updated: productVariations, branch_inventory_rows: branchRows, total_qty: totalQty };
}

async function insertOrders(branchId, orders = [], orderItems = [], customers = []) {
  const customerMap = new Map();
  let customersUpserted = 0;
  for (const c of asArray(customers)) {
    const localId = c.id ?? c.local_id ?? c.customer_id;
    const id = await upsertCustomer(c);
    if (id) customersUpserted++;
    if (localId != null && id) customerMap.set(String(localId), id);
  }
  const itemsByOrder = new Map();
  for (const item of asArray(orderItems)) {
    const oid = String(item.order_id ?? item.local_order_id ?? item.offline_order_id ?? "");
    if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
    itemsByOrder.get(oid).push(item);
  }
  const orderCols = await tableColumns(pool, "orders");
  const itemCols = await tableColumns(pool, "order_items");
  let ordersCreated = 0;
  let itemsCreated = 0;
  for (const o of asArray(orders)) {
    let customerId = o.customer_id || null;
    if (customerId && customerMap.has(String(customerId))) customerId = customerMap.get(String(customerId));
    else if (!customerId && (o.customer_name || o.customer_phone)) customerId = await upsertCustomer(o);
    const localId = num(o.local_id || o.offline_local_id || o.id, 0) || null;
    const base = {
      order_type: "SUCURSAL",
      customer_id: customerId,
      driver_id: o.driver_id || null,
      shipping_method_id: o.shipping_method_id || null,
      payment_account_id: o.payment_account_id || null,
      branch_id: branchId,
      shipping_cost: num(o.shipping_cost, 0),
      subtotal: num(o.subtotal, 0),
      discount_amount: num(o.discount_amount, 0),
      total: num(o.total, 0),
      paid_total: num(o.paid_total ?? o.total, 0),
      status: clean(o.status || "PAGADO").toUpperCase() === "CANCELADO" ? "CANCELADO" : (clean(o.status || "PAGADO").toUpperCase() || "PAGADO"),
      notes: `${clean(o.notes)} POS_OFFLINE_LOCAL_ID:${localId || "SIN_ID"}`.trim(),
      master_override: num(o.master_override, 0),
      branch_inventory_synced: 1,
      payment_method: clean(o.payment_method || o.payment_type || ""),
      cash_amount: num(o.cash_amount, 0),
      account_amount: num(o.account_amount, 0),
      cash_received: num(o.cash_received, 0),
      change_due: num(o.change_due, 0),
      offline_local_id: localId,
      created_at: sqlDate(o.created_at) || new Date(),
      updated_at: sqlDate(o.updated_at) || sqlDate(o.created_at) || new Date()
    };
    const use = Object.keys(base).filter(k => orderCols.includes(k));
    const [r] = await pool.execute(`INSERT INTO orders (${use.map(c=>`\`${c}\``).join(",")}) VALUES (${use.map(()=>"?").join(",")})`, use.map(k => base[k]));
    const newOrderId = r.insertId;
    ordersCreated++;
    const items = asArray(o.items).length ? asArray(o.items) : (itemsByOrder.get(String(o.id)) || itemsByOrder.get(String(localId)) || []);
    for (const it of items) {
      const sku = clean(it.sku || "");
      let variationId = num(it.variation_id || it.product_variation_id, 0);
      if (sku) {
        const [found] = await pool.execute(`SELECT id FROM product_variations WHERE sku=? LIMIT 1`, [sku]);
        if (found.length) variationId = found[0].id;
      }
      if (!variationId) continue;
      const row = { order_id: newOrderId, variation_id: variationId, sku, qty: num(it.qty ?? it.quantity, 0), unit_price: num(it.unit_price, 0), total_price: num(it.total_price ?? (num(it.qty, 0) * num(it.unit_price, 0)), 0), stock_snapshot: num(it.stock_snapshot, 0), stock_discounted: num(it.stock_discounted, 0), forced_with_master_key: num(it.forced_with_master_key || it.master_override, 0) };
      const cols = Object.keys(row).filter(k => itemCols.includes(k));
      await pool.execute(`INSERT INTO order_items (${cols.map(c=>`\`${c}\``).join(",")}) VALUES (${cols.map(()=>"?").join(",")})`, cols.map(k => row[k]));
      itemsCreated++;
    }
  }
  return { orders_exported: ordersCreated, order_items_exported: itemsCreated, customers_upserted: customersUpserted };
}

async function insertCashRows(branchId, payload = {}) {
  const openingRows = asArray(payload.cash_register_openings || payload.cash_register_starts || payload.inicios_caja);
  const expenseRows = asArray(payload.cash_register_expenses || payload.gastos || payload.expenses);
  const closureRows = asArray(payload.cash_register_closures || payload.cierres || payload.closures);
  let openings = 0, expenses = 0, closures = 0;
  for (const x of openingRows) {
    await pool.execute(`INSERT INTO cash_register_openings (branch_id, opening_amount, notes, opened_by, created_at) VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`, [branchId, num(x.opening_amount ?? x.amount, 0), x.notes || null, x.opened_by || x.created_by || null, sqlDate(x.created_at)]);
    openings++;
  }
  for (const x of expenseRows) {
    await pool.execute(`INSERT INTO cash_register_expenses (branch_id, name, description, amount, payment_account_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`, [branchId, clean(x.name || x.nombre || "Gasto de caja"), x.description || x.descripcion || null, num(x.amount ?? x.cantidad, 0), x.payment_account_id || null, x.created_by || null, sqlDate(x.created_at)]);
    expenses++;
  }
  for (const x of closureRows) {
    const reportJson = typeof x.report_json === "string" ? x.report_json : (x.report_json ? JSON.stringify(x.report_json) : (x.report ? JSON.stringify(x.report) : null));
    await pool.execute(`
      INSERT INTO cash_register_closures
      (branch_id, closure_type, week_start, week_end, period_start, period_end, opening_amount, cash_sales, account_sales, combined_sales, expenses_total, total_sales, expected_cash, withdrawn_amount, remaining_cash, counted_cash, difference_amount, notes, report_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
    `, [branchId, clean(x.closure_type || x.tipo || "TEMPORARY").toUpperCase() === "TOTAL" ? "TOTAL" : "TEMPORARY", x.week_start || null, x.week_end || null, sqlDate(x.period_start), sqlDate(x.period_end), num(x.opening_amount, 0), num(x.cash_sales, 0), num(x.account_sales, 0), num(x.combined_sales, 0), num(x.expenses_total, 0), num(x.total_sales, 0), num(x.expected_cash, 0), num(x.withdrawn_amount, 0), num(x.remaining_cash, 0), x.counted_cash == null ? null : num(x.counted_cash, 0), x.difference_amount == null ? null : num(x.difference_amount, 0), x.notes || null, reportJson, sqlDate(x.created_at)]);
    closures++;
  }
  return { cash_openings_exported: openings, cash_expenses_exported: expenses, cash_closures_exported: closures };
}

export async function receiveFullBranchExport(payload = {}) {
  await ensureOfflineBranchSyncTables();
  const branchId = num(payload.branch_id || payload.sucursal_id, 0);
  if (!branchId) throw new Error("La exportación necesita branch_id/sucursal_id.");
  const [branch] = await pool.execute(`SELECT id, name FROM branches WHERE id=? LIMIT 1`, [branchId]);
  if (!branch.length) throw new Error(`La sucursal ${branchId} no existe en el online.`);
  const conn = await pool.getConnection();
  try {
    await conn.query("START TRANSACTION");
    await conn.query("COMMIT");
  } finally { conn.release(); }
  await pool.query("START TRANSACTION");
  try {
    const deleted = await deleteBranchScopedRows(branchId);
    const inventory = await exportInventory(branchId, payload.inventory || payload.inventario || [], payload.variations || payload.variaciones || []);
    const orders = await insertOrders(branchId, payload.orders || payload.pedidos || [], payload.order_items || payload.partidas || [], payload.customers || payload.clientes || []);
    const cash = await insertCashRows(branchId, payload);
    const summary = { branch_id: branchId, branch_name: branch[0].name, deleted, inventory, orders, cash };
    await pool.execute(`
      INSERT INTO offline_branch_sync_logs
      (branch_id, status, products_updated, variations_updated, branch_inventory_rows, orders_exported, order_items_exported, customers_upserted, cash_openings_exported, cash_expenses_exported, cash_closures_exported, payload_summary)
      VALUES (?, 'OK', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [branchId, 0, inventory.product_variations_updated, inventory.branch_inventory_rows, orders.orders_exported, orders.order_items_exported, orders.customers_upserted, cash.cash_openings_exported, cash.cash_expenses_exported, cash.cash_closures_exported, JSON.stringify(summary)]);
    await pool.query("COMMIT");
    return { export_mode: "FULL_BRANCH_REPLACE_SCOPED", ...summary };
  } catch (error) {
    try { await pool.query("ROLLBACK"); } catch (_) {}
    await pool.execute(`INSERT INTO offline_branch_sync_logs (branch_id, status, error_message) VALUES (?, 'ERROR', ?)`, [branchId, error.message]).catch(() => {});
    throw error;
  }
}

export async function listOfflineBranchSyncLogs({ branch_id = null, limit = 100 } = {}) {
  await ensureOfflineBranchSyncTables();
  const params = [];
  let where = "1=1";
  if (num(branch_id, 0)) { where += " AND branch_id=?"; params.push(num(branch_id, 0)); }
  params.push(Math.max(1, Math.min(300, num(limit, 100))));
  return query(`SELECT * FROM offline_branch_sync_logs WHERE ${where} ORDER BY id DESC LIMIT ?`, params);
}
