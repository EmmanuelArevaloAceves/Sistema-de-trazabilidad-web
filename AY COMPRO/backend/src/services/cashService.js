import { pool, query } from "../db.js";
import { logMovement } from "./movementService.js";

function n(v){ return Number(v || 0); }
function branchIdOf(filters={}){ const v = filters.branch_id ?? filters.sucursal_id ?? null; return Number(v||0) || null; }
function branchWhere(alias, filters={}, params=[]){ const bid = branchIdOf(filters); if(bid){ params.push(bid); return ` AND ${alias}.branch_id = ?`; } return ''; }
function nowSql(){ return new Date().toISOString().slice(0,19).replace('T',' '); }
function positiveSaleSql(alias='o'){ return `ROUND(COALESCE(${alias}.total, ${alias}.paid_total, 0),2) > 0`; }
function sqlDateTime(value){
  if(!value) return null;
  const d = new Date(value);
  if(Number.isNaN(d.getTime())) return String(value).slice(0,19).replace('T',' ');
  return d.toISOString().slice(0,19).replace('T',' ');
}
function sqlDateOnly(value){
  if(!value) return '';
  if(value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0,10);
  const raw = String(value).trim();
  if(/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0,10);
  const d = new Date(raw);
  if(!Number.isNaN(d.getTime())) return d.toISOString().slice(0,10);
  return raw.slice(0,10);
}
async function getCurrentCashPeriod(filters={}){
  await ensureCashTables();
  const rows = await query(`
    SELECT
      DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY) AS week_start,
      DATE_ADD(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), INTERVAL 6 DAY) AS week_end,
      TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), '00:00:00') AS week_start_dt
  `);
  const base = rows[0] || {};
  const bid=branchIdOf(filters);
  const totalParams=[];
  const branchTotalSql = bid ? ' AND branch_id=?' : '';
  if(bid) totalParams.push(bid);
  const totals = await query(`SELECT * FROM cash_register_closures WHERE COALESCE(closure_type,'TEMPORARY')='TOTAL'${branchTotalSql} ORDER BY id DESC LIMIT 1`, totalParams);
  const lastTotal = totals[0] || null;
  const segments = await query(`SELECT * FROM cash_register_closures WHERE 1=1${bid ? ' AND branch_id=?' : ''} ORDER BY id DESC LIMIT 1`, bid ? [bid] : []);
  const lastSegment = segments[0] || null;
  const weekStartDt = sqlDateTime(base.week_start_dt);
  const lastTotalDt = sqlDateTime(lastTotal?.created_at);
  const totalStartDt = lastTotalDt && (!weekStartDt || lastTotalDt > weekStartDt) ? lastTotalDt : weekStartDt;
  const lastSegmentDt = sqlDateTime(lastSegment?.created_at);
  const activeStartDt = lastSegmentDt && (!totalStartDt || lastSegmentDt > totalStartDt) ? lastSegmentDt : totalStartDt;
  return {
    week_start: base.week_start,
    week_end: base.week_end,
    week_start_dt: weekStartDt,
    total_start_dt: totalStartDt,
    active_start_dt: activeStartDt,
    start_dt: activeStartDt,
    last_total_closure: lastTotal,
    last_segment_closure: lastSegment,
    last_closure: lastSegment
  };
}
function currentPeriodWhere(alias, period, scope='active'){
  const params=[];
  const where=[];
  const start = scope === 'total' ? period?.total_start_dt : period?.active_start_dt;
  if(start){ where.push(`${alias}.created_at > ?`); params.push(start); }
  where.push(`${alias}.created_at < DATE_ADD(DATE_ADD(DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), INTERVAL 6 DAY), INTERVAL 1 DAY)`);
  return { where, params };
}
function getReportPeriodBounds(filters={}, period=null){
  const scope = filters.scope === 'total' ? 'total' : 'active';
  const start = filters.from_dt ? sqlDateTime(filters.from_dt)
    : (filters.from || filters.date_from ? `${sqlDateOnly(filters.from || filters.date_from)} 00:00:00`
    : (scope === 'total' ? period?.total_start_dt : period?.active_start_dt));
  const end = filters.to_dt ? sqlDateTime(filters.to_dt)
    : (filters.to || filters.date_to ? `${sqlDateOnly(filters.to || filters.date_to)} 23:59:59` : nowSql());
  return { start, end, scope };
}


async function temporaryClosuresBetween(start, end, excludeId=null, branchId=null){
  await ensureCashTables();
  const params=[];
  // Compatibilidad: en algunas versiones el tipo se guardó como TEMPORARY y en otras como TEMPORAL.
  // Para el reporte total, todo cierre que NO sea TOTAL dentro de la semana es cierre temporal.
  const where=[`UPPER(COALESCE(closure_type,'TEMPORARY')) <> 'TOTAL'`];
  const startDt = sqlDateTime(start);
  const endDt = sqlDateTime(end);
  if(startDt){ where.push('created_at >= ?'); params.push(startDt); }
  if(endDt){ where.push('created_at <= ?'); params.push(endDt); }
  if(excludeId){ where.push('id <> ?'); params.push(excludeId); }
  if(branchId){ where.push('branch_id = ?'); params.push(branchId); }
  return await query(`
    SELECT id, closure_type, created_at, period_start, period_end, opening_amount, cash_sales, account_sales, combined_sales,
           expenses_total, total_sales, expected_cash, withdrawn_amount, remaining_cash, counted_cash, difference_amount, notes
    FROM cash_register_closures
    WHERE ${where.join(' AND ')}
    ORDER BY created_at ASC, id ASC
  `, params).catch(()=>[]);
}

async function cashClosureCalendarWeekBounds(createdAt){
  // Semana operativa para reportes finales: lunes 00:00:00 a domingo 23:59:59,
  // calculada con MySQL usando el created_at del cierre final. Así no dependemos de
  // period_start/report_json viejos ni de conversiones raras de JS.
  const rows = await query(`
    SELECT
      TIMESTAMP(DATE_SUB(DATE(?), INTERVAL WEEKDAY(DATE(?)) DAY), '00:00:00') AS week_start_dt,
      TIMESTAMP(DATE_ADD(DATE_SUB(DATE(?), INTERVAL WEEKDAY(DATE(?)) DAY), INTERVAL 6 DAY), '23:59:59') AS week_end_dt
  `, [createdAt, createdAt, createdAt, createdAt]);
  const row = rows[0] || {};
  return {
    start: sqlDateTime(row.week_start_dt),
    end: sqlDateTime(row.week_end_dt)
  };
}

async function temporaryClosuresForFinalWeek(closure){
  const bounds = await cashClosureCalendarWeekBounds(closure.created_at || nowSql());
  const rows = await temporaryClosuresBetween(bounds.start, bounds.end, closure.id, branchIdOf(closure));
  return rows.map(row => ({ ...row, week_lookup_start: bounds.start, week_lookup_end: bounds.end }));
}

async function ensureCashTables(){
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cash_register_openings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NULL,
      opening_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      notes TEXT NULL,
      opened_by VARCHAR(120) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
      INDEX idx_cash_expenses_created_at (created_at),
      INDEX idx_cash_expenses_account (payment_account_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cash_register_closures (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NULL,
      week_start DATE NULL,
      week_end DATE NULL,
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
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  for (const [table, afterCol] of [['cash_register_openings','id'], ['cash_register_expenses','id'], ['cash_register_closures','id']]) {
    try { await pool.query(`ALTER TABLE ${table} ADD COLUMN branch_id INT NULL AFTER ${afterCol}`); } catch(e) { if(!String(e.message||'').includes('Duplicate column')) throw e; }
  }
  try { await pool.query(`ALTER TABLE cash_register_closures ADD COLUMN closure_type VARCHAR(20) NOT NULL DEFAULT 'TEMPORARY' AFTER id`); } catch(e) { if(!String(e.message||'').includes('Duplicate column')) throw e; }
  try { await pool.query(`ALTER TABLE cash_register_closures ADD COLUMN period_start DATETIME NULL AFTER week_end`); } catch(e) { if(!String(e.message||'').includes('Duplicate column')) throw e; }
  try { await pool.query(`ALTER TABLE cash_register_closures ADD COLUMN period_end DATETIME NULL AFTER period_start`); } catch(e) { if(!String(e.message||'').includes('Duplicate column')) throw e; }
  try { await pool.query(`ALTER TABLE cash_register_closures ADD COLUMN expenses_total DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER combined_sales`); } catch(e) { if(!String(e.message||'').includes('Duplicate column')) throw e; }
  try { await pool.query(`ALTER TABLE cash_register_closures ADD COLUMN report_json LONGTEXT NULL AFTER notes`); } catch(e) { if(!String(e.message||'').includes('Duplicate column')) throw e; }
  try { await pool.query(`CREATE INDEX idx_cash_closures_branch_created ON cash_register_closures (branch_id, created_at)`); } catch(e) { if(!String(e.message||'').toLowerCase().includes('duplicate')) throw e; }
  try { await pool.query(`CREATE INDEX idx_cash_openings_branch_created ON cash_register_openings (branch_id, created_at)`); } catch(e) { if(!String(e.message||'').toLowerCase().includes('duplicate')) throw e; }
}

export async function getCashRegisterSummary(options={}){
  await ensureCashTables();
  const scope = options.scope || 'active';
  const period = await getCurrentCashPeriod(options);
  const startDt = scope === 'total' ? period.total_start_dt : period.active_start_dt;
  const [openingRows] = await pool.query(`SELECT * FROM cash_register_openings WHERE created_at > ?${branchIdOf(options) ? ' AND branch_id=?' : ''} ORDER BY id DESC LIMIT 1`, branchIdOf(options) ? [startDt || '1970-01-01 00:00:00', branchIdOf(options)] : [startDt || '1970-01-01 00:00:00']);
  const opening = openingRows[0] || null;
  const cp = currentPeriodWhere('o', period, scope);
  const rows = await query(`
    SELECT
      ROUND(SUM(CASE WHEN COALESCE(payment_method,'')='CASH' THEN IFNULL(cash_amount, IFNULL(paid_total,total)) ELSE 0 END),2) AS cash_sales,
      ROUND(SUM(CASE WHEN COALESCE(payment_method,'') IN ('ACCOUNT','TRANSFER','TERMINAL') THEN IFNULL(account_amount, IFNULL(paid_total,total)) ELSE 0 END),2) AS account_sales,
      ROUND(SUM(CASE WHEN COALESCE(payment_method,'')='COMBINED' THEN IFNULL(account_amount,0) + IFNULL(cash_amount,0) ELSE 0 END),2) AS combined_sales,
      ROUND(SUM(CASE WHEN COALESCE(payment_method,'')='COMBINED' THEN IFNULL(account_amount,0) ELSE 0 END),2) AS combined_account_sales,
      ROUND(SUM(CASE WHEN COALESCE(payment_method,'')='COMBINED' THEN IFNULL(cash_amount,0) ELSE 0 END),2) AS combined_cash_sales,
      ROUND(SUM(IFNULL(paid_total,total)),2) AS total_sales,
      COUNT(*) AS orders_count
    FROM orders o
    WHERE ${cp.where.join(' AND ')}
      AND o.status NOT IN ('CANCELADO','DEVUELTO')
      ${branchWhere('o', options, cp.params)}
      AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
  `, cp.params);
  const s = rows[0] || {};
  const ep = currentPeriodWhere('e', period, scope);
  const expenses = await query(`
    SELECT e.*, pa.name AS payment_account_name, pa.bank_name AS payment_bank_name
    FROM cash_register_expenses e
    LEFT JOIN payment_accounts pa ON pa.id=e.payment_account_id
    WHERE ${ep.where.join(' AND ')}${branchWhere('e', options, ep.params)}
    ORDER BY e.created_at DESC, e.id DESC
  `, ep.params);
  const expensesTotal = expenses.reduce((sum, row)=>sum+n(row.amount),0);
  let openingAmount = n(opening?.opening_amount);
  if(!opening && scope === 'active' && period.last_segment_closure && String(period.last_segment_closure.closure_type||'TEMPORARY').toUpperCase() === 'TEMPORARY'){
    openingAmount = n(period.last_segment_closure.remaining_cash);
  }
  const cashSales = n(s.cash_sales) + n(s.combined_cash_sales);
  const expectedCash = openingAmount + cashSales - expensesTotal;
  return {
    opening,
    week_start: period.week_start,
    week_end: period.week_end,
    period_start: startDt,
    total_period_start: period.total_start_dt,
    last_closure_id: period.last_closure?.id || null,
    last_total_closure_id: period.last_total_closure?.id || null,
    last_segment_closure_id: period.last_segment_closure?.id || null,
    opening_amount: openingAmount,
    cash_sales: cashSales,
    account_sales: n(s.account_sales) + n(s.combined_account_sales),
    combined_sales: n(s.combined_sales),
    expenses_total: expensesTotal,
    expenses,
    total_sales: n(s.total_sales),
    orders_count: n(s.orders_count),
    expected_cash: expectedCash,
    generated_at: nowSql()
  };
}

export async function saveCashOpening(payload={}){
  await ensureCashTables();
  const amount = Math.max(0, n(payload.opening_amount));
  const [r] = await pool.query(`INSERT INTO cash_register_openings (branch_id, opening_amount, notes, opened_by) VALUES (?,?,?,?)`, [branchIdOf(payload), amount, payload.notes || null, payload.opened_by || null]);
  await logMovement({ movement_type:'PAGO', action:'Inicio de caja', entity_table:'cash_register_openings', entity_id:r.insertId, detail:`Inicio: ${amount}` });
  return { id:r.insertId, opening_amount:amount };
}

export async function closeCashRegister(payload={}, options={}){
  await ensureCashTables();
  const closureType = String(options.closure_type || payload.closure_type || 'TEMPORARY').toUpperCase() === 'TOTAL' ? 'TOTAL' : 'TEMPORARY';
  const activeSummary = await getCashRegisterSummary({ scope:'active', branch_id: branchIdOf(payload) });
  const reportScope = closureType === 'TOTAL' ? 'total' : 'active';
  const report = await getCashRegisterReport({ scope: reportScope, branch_id: branchIdOf(payload) });
  const withdrawn = Math.max(0, n(payload.withdrawn_amount));
  const counted = payload.counted_cash === undefined || payload.counted_cash === null || payload.counted_cash === '' ? null : Math.max(0, n(payload.counted_cash));
  const remaining = Math.max(0, activeSummary.expected_cash - withdrawn);
  const diff = counted === null ? null : counted - remaining;
  const reportSummary = report.summary || {};
  const totalSalesForRow = closureType === 'TOTAL' ? n(reportSummary.total_sales) : n(activeSummary.total_sales);
  const closeSnapshot = {
    ...activeSummary,
    closure_type: closureType,
    total_sales: totalSalesForRow,
    report_total_sales: n(reportSummary.total_sales),
    report_orders_count: n(reportSummary.orders_count),
    report_pieces: n(reportSummary.pieces),
    withdrawn_amount: withdrawn,
    remaining_cash: remaining,
    counted_cash: counted,
    difference_amount: diff
  };
  report.summary = { ...(report.summary || {}), ...closeSnapshot };
  const reportJson = JSON.stringify(report);
  const [r] = await pool.query(`
    INSERT INTO cash_register_closures
    (branch_id, closure_type, week_start, week_end, period_start, period_end, opening_amount, cash_sales, account_sales, combined_sales, expenses_total, total_sales, expected_cash, withdrawn_amount, remaining_cash, counted_cash, difference_amount, notes, report_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `, [branchIdOf(payload), closureType, activeSummary.week_start, activeSummary.week_end, report.summary?.period_start || activeSummary.period_start || null, nowSql(), activeSummary.opening_amount, activeSummary.cash_sales, activeSummary.account_sales, activeSummary.combined_sales, activeSummary.expenses_total, totalSalesForRow, activeSummary.expected_cash, withdrawn, remaining, counted, diff, payload.notes || null, reportJson]);
  await logMovement({ movement_type:'PAGO', action: closureType === 'TOTAL' ? 'Cierre total de caja' : 'Cierre temporal de caja', entity_table:'cash_register_closures', entity_id:r.insertId, detail:`${closureType} · Retiro: ${withdrawn}, queda: ${remaining}` });
  return { id:r.insertId, ...closeSnapshot, report };
}

export async function closeCashRegisterTotal(payload={}){
  return closeCashRegister({ ...payload, closure_type:'TOTAL' }, { closure_type:'TOTAL' });
}






async function buildCashReportFilterParts(filters={}){
  const params=[];
  const where=[];
  const from = sqlDateOnly(filters.from || filters.date_from || '');
  const to = sqlDateOnly(filters.to || filters.date_to || '');
  if(filters.from_dt){ where.push('o.created_at > ?'); params.push(sqlDateTime(filters.from_dt)); }
  else if(from) { where.push('DATE(o.created_at) >= ?'); params.push(from); }
  if(filters.to_dt){ where.push('o.created_at <= ?'); params.push(sqlDateTime(filters.to_dt)); }
  else if(to) { where.push('DATE(o.created_at) <= ?'); params.push(to); }
  if(!filters.from_dt && !filters.to_dt && !from && !to){
    const period = await getCurrentCashPeriod(filters);
    const cp = currentPeriodWhere('o', period, filters.scope === 'total' ? 'total' : 'active');
    where.push(...cp.where);
    params.push(...cp.params);
  }
  if(filters.category_id){ where.push('p.category_id = ?'); params.push(filters.category_id); }
  if(filters.subcategory_id){ where.push('p.subcategory_id = ?'); params.push(filters.subcategory_id); }
  if(filters.subsubcategory_id){ where.push('p.subsubcategory_id = ?'); params.push(filters.subsubcategory_id); }
  if(branchIdOf(filters)){ where.push('o.branch_id = ?'); params.push(branchIdOf(filters)); }
  where.push(`o.status NOT IN ('CANCELADO','DEVUELTO')`);
  where.push(positiveSaleSql('o'));
  return { whereSql: where.join(' AND '), params };
}


export async function getCashRegisterReport(filters={}){
  await ensureCashTables();
  const { whereSql, params } = await buildCashReportFilterParts(filters);

  const summaryRows = await query(`
    SELECT
      COALESCE(COUNT(DISTINCT o.id),0) AS orders_count,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS total_sales,
      MIN(DATE(o.created_at)) AS week_start,
      MAX(DATE(o.created_at)) AS week_end
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE ${whereSql}
  `, params);
  const baseSummary = await getCashRegisterSummary({ scope: filters.scope === 'total' ? 'total' : 'active' }).catch(()=>({}));
  const filteredSummary = summaryRows[0] || {};
  const hasCustomFilters = Boolean(filters.from || filters.to || filters.date_from || filters.date_to || filters.category_id || filters.subcategory_id || filters.subsubcategory_id);
  const summary = {
    ...(hasCustomFilters ? {} : baseSummary),
    week_start: filteredSummary.week_start || baseSummary.week_start,
    week_end: filteredSummary.week_end || baseSummary.week_end,
    orders_count: n(filteredSummary.orders_count),
    pieces: n(filteredSummary.pieces),
    total_sales: n(filteredSummary.total_sales),
    generated_at: nowSql()
  };

  const orders = await query(`
    SELECT
      o.id,
      o.created_at,
      COALESCE(NULLIF(c.name,''),'Cliente general') AS customer_name,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS total,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS paid_total,
      COALESCE(o.payment_method,'ACCOUNT') AS payment_method,
      o.status
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE ${whereSql}
    GROUP BY o.id, o.created_at, customer_name, o.payment_method, o.status
    ORDER BY o.created_at ASC, o.id ASC
  `, params);

  const subcategories = await query(`
    SELECT
      COALESCE(NULLIF(sc.name,''),'Sin subcategoría') AS subcategory_name,
      COALESCE(NULLIF(cat.name,''),'Sin categoría') AS category_name,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS sales_total,
      COUNT(DISTINCT o.id) AS orders_count
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    LEFT JOIN subcategories sc ON sc.id=p.subcategory_id
    LEFT JOIN categories cat ON cat.id=p.category_id
    WHERE ${whereSql}
    GROUP BY subcategory_name, category_name
    ORDER BY pieces DESC, sales_total DESC
  `, params);

  const categories = await query(`
    SELECT
      COALESCE(NULLIF(cat.name,''),'Sin categoría') AS category_name,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS sales_total,
      COUNT(DISTINCT o.id) AS orders_count
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    LEFT JOIN categories cat ON cat.id=p.category_id
    WHERE ${whereSql}
    GROUP BY category_name
    ORDER BY pieces DESC, sales_total DESC
  `, params);

  const hourly = await query(`
    SELECT
      DATE_FORMAT(o.created_at,'%Y-%m-%d %H:00') AS hour_label,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS sales_total,
      COUNT(DISTINCT o.id) AS orders_count
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE ${whereSql}
    GROUP BY hour_label
    ORDER BY hour_label ASC
  `, params);

  const topVariantRows = await query(`
    SELECT
      p.id AS product_id,
      p.name AS product_name,
      pv.id AS variation_id,
      COALESCE(NULLIF(oi.sku,''), pv.sku) AS sku,
      pv.color_name,
      pv.size_name,
      pv.sub_size_name,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ROUND(COALESCE(SUM(oi.total_price),0),2) AS sales_total,
      (SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY COALESCE(pi.sort_order,0), pi.id LIMIT 1) AS image_url
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE ${whereSql}
    GROUP BY p.id, p.name, pv.id, sku, pv.color_name, pv.size_name, pv.sub_size_name
    ORDER BY pieces DESC, sales_total DESC
    LIMIT 200
  `, params);
  const productMap = new Map();
  for(const row of topVariantRows){
    const key = String(row.product_id || row.product_name || row.sku || 'producto');
    if(!productMap.has(key)){
      productMap.set(key, {
        product_id: row.product_id,
        product_name: row.product_name || 'Producto sin nombre',
        image_url: row.image_url || '',
        pieces: 0,
        sales_total: 0,
        variations: []
      });
    }
    const item = productMap.get(key);
    item.pieces += n(row.pieces);
    item.sales_total += n(row.sales_total);
    item.variations.push({
      variation_id: row.variation_id,
      sku: row.sku || '',
      color_name: row.color_name || '',
      size_name: row.size_name || '',
      sub_size_name: row.sub_size_name || '',
      pieces: n(row.pieces),
      sales_total: n(row.sales_total)
    });
  }
  const top_products = [...productMap.values()].sort((a,b)=>(b.pieces-a.pieces)||(b.sales_total-a.sales_total)).slice(0,20);

  const expenses = await listCashExpenses(filters);
  summary.expenses_total = expenses.reduce((sum,row)=>sum+n(row.amount),0);
  if(!hasCustomFilters && baseSummary.expenses_total !== undefined) summary.expenses_total = baseSummary.expenses_total;

  const periodForClosures = await getCurrentCashPeriod().catch(()=>null);
  const bounds = getReportPeriodBounds(filters, periodForClosures);
  const temporary_closures = await temporaryClosuresBetween(bounds.start, bounds.end, null, branchIdOf(filters));

  return { summary, orders, subcategories, categories, hourly, expenses, top_products, temporary_closures, generated_at: nowSql() };
}

export async function saveCashExpense(payload={}){
  await ensureCashTables();
  const name = String(payload.name || '').trim();
  const amount = Math.max(0, n(payload.amount));
  if(!name) throw new Error('Escribe el nombre del gasto.');
  if(amount <= 0) throw new Error('La cantidad del gasto debe ser mayor a cero.');
  const description = String(payload.description || '').trim() || null;
  const paymentAccountId = payload.payment_account_id || null;
  const [r] = await pool.query(`
    INSERT INTO cash_register_expenses (branch_id, name, description, amount, payment_account_id, created_by)
    VALUES (?,?,?,?,?,?)
  `, [branchIdOf(payload), name, description, amount, paymentAccountId, payload.created_by || null]);
  await logMovement({ movement_type:'PAGO', action:'Gasto de caja', entity_table:'cash_register_expenses', entity_id:r.insertId, detail:`${name}: ${amount}` });
  const rows = await query(`SELECT * FROM cash_register_expenses WHERE id=?`, [r.insertId]);
  return rows[0] || { id:r.insertId, name, description, amount };
}

export async function listCashExpenses(filters={}){
  await ensureCashTables();
  const params=[];
  const where=[];
  const from = sqlDateOnly(filters.from || filters.date_from || '');
  const to = sqlDateOnly(filters.to || filters.date_to || '');
  if(filters.from_dt){ where.push('e.created_at > ?'); params.push(sqlDateTime(filters.from_dt)); }
  else if(from){ where.push('DATE(e.created_at) >= ?'); params.push(from); }
  if(filters.to_dt){ where.push('e.created_at <= ?'); params.push(sqlDateTime(filters.to_dt)); }
  else if(to){ where.push('DATE(e.created_at) <= ?'); params.push(to); }
  if(!filters.from_dt && !filters.to_dt && !from && !to){
    const period = await getCurrentCashPeriod(filters);
    const cp = currentPeriodWhere('e', period, filters.scope === 'total' ? 'total' : 'active');
    where.push(...cp.where);
    params.push(...cp.params);
  }
  return await query(`
    SELECT e.*, pa.name AS payment_account_name, pa.bank_name AS payment_bank_name
    FROM cash_register_expenses e
    LEFT JOIN payment_accounts pa ON pa.id=e.payment_account_id
    WHERE ${where.length ? where.join(' AND ') : '1=1'}${branchWhere('e', filters, params)}
    ORDER BY e.created_at DESC, e.id DESC
  `, params);
}

export async function listCashClosures(filters={}){
  await ensureCashTables();
  const params=[];
  const where=[];
  if(branchIdOf(filters)){ where.push('branch_id=?'); params.push(branchIdOf(filters)); }
  return await query(`SELECT * FROM cash_register_closures WHERE ${where.length ? where.join(' AND ') : '1=1'} ORDER BY id DESC LIMIT 100`, params);
}


export async function getCashClosureReport(id){
  await ensureCashTables();
  const rows = await query(`SELECT * FROM cash_register_closures WHERE id=? LIMIT 1`, [id]);
  const closure = rows[0];
  if(!closure) throw new Error('No se encontró ese cierre de caja.');
  const closureType = String(closure.closure_type || 'TEMPORARY').toUpperCase();
  const fallbackStart = closure.period_start || (closure.week_start ? `${sqlDateOnly(closure.week_start)} 00:00:00` : null);
  const fallbackEnd = closure.period_end || closure.created_at || nowSql();
  if(closure.report_json){
    try{
      const report = JSON.parse(closure.report_json);
      report.closure = closure;
      report.summary = { ...(report.summary || {}), ...closure };
      // Compatibilidad con cierres viejos: algunos report_json se guardaron antes de agregar
      // la sección de cierres temporales. Siempre se vuelve a calcular desde BD para que
      // el reporte TOTAL semanal muestre los temporales de esa misma semana/periodo.
      if(closureType === 'TOTAL'){
        // Para cierre final NO usamos report_json ni period_start/period_end para buscar temporales.
        // Tomamos la semana del created_at del cierre final: lunes a domingo.
        report.temporary_closures = await temporaryClosuresForFinalWeek(closure);
      }else if(!Array.isArray(report.temporary_closures)){
        report.temporary_closures = [];
      }
      return report;
    }catch(_){ }
  }
  const report = await getCashRegisterReport({ from_dt: fallbackStart, to_dt: fallbackEnd, scope: closureType==='TOTAL'?'total':'active' });
  report.closure = closure;
  report.summary = { ...(report.summary || {}), ...closure };
  if(closureType === 'TOTAL') report.temporary_closures = await temporaryClosuresForFinalWeek(closure);
  return report;
}

export async function listPaymentBreakdown(){
  return await query(`
    SELECT
      COALESCE(NULLIF(pa.name,''),'Pago en efectivo') AS account_name,
      COALESCE(o.payment_method,'ACCOUNT') AS payment_method,
      ROUND(SUM(IFNULL(o.cash_amount,0)),2) AS cash_amount,
      ROUND(SUM(IFNULL(o.account_amount,0)),2) AS account_amount,
      ROUND(SUM(IFNULL(o.paid_total,o.total)),2) AS total_paid,
      COUNT(*) AS orders_count
    FROM orders o
    LEFT JOIN payment_accounts pa ON pa.id=o.payment_account_id
    WHERE o.status NOT IN ('CANCELADO','DEVUELTO')
      AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
    GROUP BY account_name, payment_method
    ORDER BY total_paid DESC
  `);
}
