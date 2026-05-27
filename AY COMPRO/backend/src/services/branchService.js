import { query, execute } from "../db.js";

function cleanText(value = "") {
  return String(value || "").trim();
}

function normalizeBranchPayload(payload = {}) {
  const name = cleanText(payload.name);
  if (!name) throw new Error("El nombre de la sucursal es requerido.");
  return {
    name,
    description: cleanText(payload.description) || null,
    location_text: cleanText(payload.location_text || payload.location || payload.address) || null,
    is_active: payload.is_active === undefined ? 1 : (payload.is_active ? 1 : 0)
  };
}

export async function listBranches({ includeInactive = false } = {}) {
  const branches = await query(`
    SELECT
      b.*,
      COUNT(DISTINCT o.id) AS orders_count,
      COALESCE(SUM(bi.qty), 0) AS inventory_qty
    FROM branches b
    LEFT JOIN orders o ON o.branch_id = b.id
    LEFT JOIN branch_inventory bi ON bi.branch_id = b.id
    ${includeInactive ? "" : "WHERE b.is_active = 1"}
    GROUP BY b.id
    ORDER BY b.name ASC
  `);
  return branches;
}

export async function listBranchInventory(branchId) {
  if (!Number(branchId)) throw new Error("Sucursal inválida.");
  return query(`
    SELECT
      bi.*,
      pv.sku,
      pv.color_name,
      pv.size_name,
      pv.sub_size_name,
      p.name AS product_name,
      (
        SELECT pi.image_url
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.sort_order, pi.id
        LIMIT 1
      ) AS thumbnail
    FROM branch_inventory bi
    LEFT JOIN product_variations pv ON pv.id = bi.variation_id
    LEFT JOIN products p ON p.id = pv.product_id
    WHERE bi.branch_id = :branchId AND bi.qty <> 0
    ORDER BY p.name ASC, pv.sku ASC
  `, { branchId: Number(branchId) });
}

const MATCH_SEARCH_STOPWORDS = new Set(["a", "al", "algo", "busca", "buscar", "con", "dame", "de", "del", "el", "en", "filtra", "filtrar", "la", "las", "lista", "listado", "los", "me", "por", "producto", "productos", "que", "quiero", "todo", "todos", "toda", "todas", "un", "una", "y"]);
const MATCH_SEARCH_SYNONYMS = new Map([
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

function searchGroups(search = "") {
  return cleanText(search)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[#?¿!¡.,;:()[\]{}"'`´]/g, " ")
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean)
    .filter(t => t.length > 1 || /^\d+$/.test(t))
    .filter(t => !MATCH_SEARCH_STOPWORDS.has(t))
    .slice(0, 8)
    .map(token => [...new Set([token, ...(MATCH_SEARCH_SYNONYMS.get(token) || [])])]);
}

function buildMatchWhere(filters = {}) {
  let where = "WHERE 1=1";
  const params = {};
  if (filters.search) {
    const groups = searchGroups(filters.search);
    const fields = ["p.name", "p.description", "pv.sku", "pv.color_name", "pv.size_name", "pv.sub_size_name", "c.name", "sc.name", "ssc.name", "sss.name", "ssss.name"];
    groups.forEach((group, groupIdx) => {
      const options = group.slice(0, 4).map((token, tokenIdx) => {
        const key = `search_${groupIdx}_${tokenIdx}`;
        params[key] = `%${token}%`;
        return fields.map(field => `${field} LIKE :${key}`).join(" OR ");
      });
      if (options.length) where += ` AND (${options.map(part => `(${part})`).join(" OR ")})`;
    });
  }
  if (filters.category_id) { where += " AND p.category_id = :category_id"; params.category_id = Number(filters.category_id); }
  if (filters.subcategory_id) { where += " AND p.subcategory_id = :subcategory_id"; params.subcategory_id = Number(filters.subcategory_id); }
  if (filters.subsubcategory_id) { where += " AND p.subsubcategory_id = :subsubcategory_id"; params.subsubcategory_id = Number(filters.subsubcategory_id); }
  if (filters.subsubsubcategory_id) { where += " AND p.subsubsubcategory_id = :subsubsubcategory_id"; params.subsubsubcategory_id = Number(filters.subsubsubcategory_id); }
  if (filters.subsubsubsubcategory_id) { where += " AND p.subsubsubsubcategory_id = :subsubsubsubcategory_id"; params.subsubsubsubcategory_id = Number(filters.subsubsubsubcategory_id); }
  if (filters.min_price) { where += " AND COALESCE(pv.price,p.base_price,0) >= :min_price"; params.min_price = Number(filters.min_price); }
  if (filters.max_price) { where += " AND COALESCE(pv.price,p.base_price,0) <= :max_price"; params.max_price = Number(filters.max_price); }
  if (filters.min_qty) {
    where += " AND p.id IN (SELECT pv_qty.product_id FROM product_variations pv_qty GROUP BY pv_qty.product_id HAVING COALESCE(SUM(pv_qty.qty),0) >= :min_qty)";
    params.min_qty = Number(filters.min_qty);
  }
  if (filters.max_qty) {
    where += " AND p.id IN (SELECT pv_qty.product_id FROM product_variations pv_qty GROUP BY pv_qty.product_id HAVING COALESCE(SUM(pv_qty.qty),0) <= :max_qty)";
    params.max_qty = Number(filters.max_qty);
  }
  return { where, params };
}

export async function listBranchInventoryMatch(branchId, filters = {}) {
  if (!Number(branchId)) throw new Error("Sucursal inválida.");
  const missingBranch = String(filters.missing_branch || filters.only_missing || "") === "1";
  const { where, params } = buildMatchWhere(filters);
  const scope = missingBranch
    ? `COALESCE(pv.qty,0) > 0 AND p.id NOT IN (
        SELECT DISTINCT pv2.product_id
        FROM branch_inventory bi2
        INNER JOIN product_variations pv2 ON pv2.id = bi2.variation_id
        WHERE bi2.branch_id = :branchId AND COALESCE(bi2.qty,0) <> 0
      )`
    : `p.id IN (
        SELECT DISTINCT pv2.product_id
        FROM branch_inventory bi2
        INNER JOIN product_variations pv2 ON pv2.id = bi2.variation_id
        WHERE bi2.branch_id = :branchId AND COALESCE(bi2.qty,0) <> 0
      )`;
  return query(`
    SELECT
      p.id AS product_id,
      p.name AS product_name,
      p.description,
      p.base_price,
      p.category_id,
      p.subcategory_id,
      p.subsubcategory_id,
      p.subsubsubcategory_id,
      p.subsubsubsubcategory_id,
      c.name AS category_name,
      sc.name AS subcategory_name,
      ssc.name AS subsubcategory_name,
      sss.name AS subsubsubcategory_name,
      ssss.name AS subsubsubsubcategory_name,
      pv.id AS variation_id,
      pv.sku,
      pv.color_name,
      pv.color_code,
      pv.size_name,
      pv.sub_size_name,
      COALESCE(pv.price,p.base_price,0) AS price,
      COALESCE(pv.qty,0) AS online_qty,
      COALESCE(bi.qty,0) AS branch_qty,
      bi.last_order_id,
      (
        SELECT pi.image_url
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.sort_order, pi.id
        LIMIT 1
      ) AS thumbnail
    FROM products p
    LEFT JOIN product_variations pv ON pv.product_id = p.id
    LEFT JOIN branch_inventory bi ON bi.variation_id = pv.id AND bi.branch_id = :branchId
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id = p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id = p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id = p.subsubsubsubcategory_id
    ${where}
      AND (${scope})
    ORDER BY p.name ASC, pv.sku ASC
    LIMIT 6000
  `, { branchId: Number(branchId), ...params });
}

export async function clearBranchInventory(branchId) {
  if (!Number(branchId)) throw new Error("Sucursal inválida.");
  await execute(`DELETE FROM branch_inventory WHERE branch_id = :branchId`, { branchId: Number(branchId) });
  return { branch_id: Number(branchId), cleared: true };
}

export async function createBranch(payload) {
  const data = normalizeBranchPayload(payload);
  const result = await execute(`
    INSERT INTO branches (name, description, location_text, is_active)
    VALUES (:name, :description, :location_text, :is_active)
  `, data);
  return { id: result.insertId, ...data };
}

export async function updateBranch(id, payload) {
  if (!Number(id)) throw new Error("Sucursal inválida.");
  const data = normalizeBranchPayload(payload);
  await execute(`
    UPDATE branches
    SET name = :name, description = :description, location_text = :location_text, is_active = :is_active, updated_at = CURRENT_TIMESTAMP
    WHERE id = :id
  `, { ...data, id: Number(id) });
  return { id: Number(id), ...data };
}

export async function deleteBranch(id) {
  if (!Number(id)) throw new Error("Sucursal inválida.");
  await execute(`UPDATE branches SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = :id`, { id: Number(id) });
  return { id: Number(id), is_active: 0 };
}

function weekLabelExpr(field) {
  return `CONCAT(SUBSTRING(YEARWEEK(${field}, 3), 1, 4), '-W', LPAD(MOD(YEARWEEK(${field}, 3), 100), 2, '0'))`;
}

function num(value, digits = 0) {
  const n = Number(value || 0);
  return digits > 0 ? Number(n.toFixed(digits)) : n;
}

export async function getBranchMetrics({ days = 90 } = {}) {
  const d = Math.max(7, Math.min(730, Number(days || 90)));
  const branchRows = await query(`
    SELECT
      b.id,
      b.name,
      b.description,
      b.location_text,
      b.is_active,
      COALESCE(inv.inventory_qty, 0) AS inventory_qty,
      COALESCE(s.paid_orders, 0) AS paid_orders,
      COALESCE(s.cancelled_orders, 0) AS cancelled_orders,
      COALESCE(s.paid_total, 0) AS paid_total,
      COALESCE(s.cancelled_total, 0) AS cancelled_total,
      COALESCE(q.qty_sold, 0) AS qty_sold,
      s.last_sale_at
    FROM branches b
    LEFT JOIN (
      SELECT branch_id, SUM(qty) AS inventory_qty
      FROM branch_inventory
      GROUP BY branch_id
    ) inv ON inv.branch_id = b.id
    LEFT JOIN (
      SELECT
        o.branch_id,
        SUM(CASE WHEN o.status='PAGADO' THEN 1 ELSE 0 END) AS paid_orders,
        SUM(CASE WHEN o.status='CANCELADO' THEN 1 ELSE 0 END) AS cancelled_orders,
        ROUND(SUM(CASE WHEN o.status='PAGADO' THEN COALESCE(o.paid_total, o.total, 0) ELSE 0 END), 2) AS paid_total,
        ROUND(SUM(CASE WHEN o.status='CANCELADO' THEN COALESCE(o.paid_total, o.total, 0) ELSE 0 END), 2) AS cancelled_total,
        MAX(o.created_at) AS last_sale_at
      FROM orders o
      WHERE o.order_type='SUCURSAL'
        AND o.branch_id IS NOT NULL
        AND o.created_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
      GROUP BY o.branch_id
    ) s ON s.branch_id = b.id
    LEFT JOIN (
      SELECT o.branch_id, SUM(oi.qty) AS qty_sold
      FROM orders o
      INNER JOIN order_items oi ON oi.order_id=o.id
      WHERE o.order_type='SUCURSAL'
        AND o.status='PAGADO'
        AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
        AND o.created_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
      GROUP BY o.branch_id
    ) q ON q.branch_id = b.id
    ORDER BY b.name ASC
  `, { days: d });

  const weeklyRows = await query(`
    SELECT
      week_sort,
      week_label,
      source,
      SUM(orders_count) AS orders_count,
      ROUND(SUM(paid_total), 2) AS paid_total,
      SUM(qty_sold) AS qty_sold
    FROM (
      SELECT
        YEARWEEK(o.created_at, 3) AS week_sort,
        ${weekLabelExpr('o.created_at')} AS week_label,
        'SUCURSALES' AS source,
        COUNT(*) AS orders_count,
        SUM(COALESCE(o.paid_total, o.total, 0)) AS paid_total,
        0 AS qty_sold
      FROM orders o
      WHERE o.order_type='SUCURSAL'
        AND o.status='PAGADO'
        AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
        AND o.created_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
      GROUP BY week_sort, week_label
      UNION ALL
      SELECT
        YEARWEEK(o.created_at, 3) AS week_sort,
        ${weekLabelExpr('o.created_at')} AS week_label,
        'SUCURSALES' AS source,
        0 AS orders_count,
        0 AS paid_total,
        SUM(oi.qty) AS qty_sold
      FROM orders o
      INNER JOIN order_items oi ON oi.order_id=o.id
      WHERE o.order_type='SUCURSAL'
        AND o.status='PAGADO'
        AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
        AND o.created_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
      GROUP BY week_sort, week_label
      UNION ALL
      SELECT
        YEARWEEK(o.updated_at, 3) AS week_sort,
        ${weekLabelExpr('o.updated_at')} AS week_label,
        'POS_EN_LINEA' AS source,
        COUNT(*) AS orders_count,
        SUM(COALESCE(o.paid_total, o.total, 0)) AS paid_total,
        0 AS qty_sold
      FROM orders o
      WHERE COALESCE(o.order_type,'EXTERNAL') <> 'SUCURSAL'
        AND o.status IN ('ENTREGADO','PAGADO')
        AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
        AND o.updated_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
      GROUP BY week_sort, week_label
      UNION ALL
      SELECT
        YEARWEEK(o.updated_at, 3) AS week_sort,
        ${weekLabelExpr('o.updated_at')} AS week_label,
        'POS_EN_LINEA' AS source,
        0 AS orders_count,
        0 AS paid_total,
        SUM(oi.qty) AS qty_sold
      FROM orders o
      INNER JOIN order_items oi ON oi.order_id=o.id
      WHERE COALESCE(o.order_type,'EXTERNAL') <> 'SUCURSAL'
        AND o.status IN ('ENTREGADO','PAGADO')
        AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
        AND o.updated_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
      GROUP BY week_sort, week_label
    ) x
    GROUP BY week_sort, week_label, source
    ORDER BY week_sort ASC, source ASC
  `, { days: d });

  const byWeek = new Map();
  for (const row of weeklyRows) {
    const key = String(row.week_sort || row.week_label || '');
    if (!byWeek.has(key)) {
      byWeek.set(key, {
        week_sort: num(row.week_sort),
        week_label: row.week_label,
        online_total: 0,
        branch_total: 0,
        combined_total: 0,
        online_orders: 0,
        branch_orders: 0,
        combined_orders: 0,
        online_qty: 0,
        branch_qty: 0,
        combined_qty: 0
      });
    }
    const bucket = byWeek.get(key);
    const isBranch = row.source === 'SUCURSALES';
    if (isBranch) {
      bucket.branch_total += Number(row.paid_total || 0);
      bucket.branch_orders += Number(row.orders_count || 0);
      bucket.branch_qty += Number(row.qty_sold || 0);
    } else {
      bucket.online_total += Number(row.paid_total || 0);
      bucket.online_orders += Number(row.orders_count || 0);
      bucket.online_qty += Number(row.qty_sold || 0);
    }
    bucket.combined_total = bucket.online_total + bucket.branch_total;
    bucket.combined_orders = bucket.online_orders + bucket.branch_orders;
    bucket.combined_qty = bucket.online_qty + bucket.branch_qty;
  }

  const topProducts = await query(`
    SELECT
      o.branch_id,
      COALESCE(b.name, 'Sin sucursal') AS branch_name,
      p.id AS product_id,
      p.name AS product_name,
      (
        SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.sort_order, pi.id LIMIT 1
      ) AS thumbnail,
      SUM(oi.qty) AS qty_sold,
      ROUND(SUM(oi.total_price), 2) AS revenue
    FROM orders o
    INNER JOIN order_items oi ON oi.order_id=o.id
    LEFT JOIN branches b ON b.id=o.branch_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE o.order_type='SUCURSAL'
      AND o.status='PAGADO'
      AND ROUND(COALESCE(o.total, o.paid_total, 0),2) > 0
      AND o.created_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
    GROUP BY o.branch_id, branch_name, p.id, p.name
    ORDER BY qty_sold DESC, revenue DESC
    LIMIT 30
  `, { days: d });

  const onlineTotals = await query(`
    SELECT
      COALESCE(o.orders_count, 0) AS orders_count,
      COALESCE(o.paid_total, 0) AS paid_total,
      COALESCE(q.qty_sold, 0) AS qty_sold
    FROM (
      SELECT COUNT(*) AS orders_count, ROUND(SUM(COALESCE(paid_total, total, 0)), 2) AS paid_total
      FROM orders
      WHERE COALESCE(order_type,'EXTERNAL') <> 'SUCURSAL'
        AND status IN ('ENTREGADO','PAGADO')
        AND ROUND(COALESCE(total, paid_total, 0),2) > 0
        AND updated_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
    ) o
    CROSS JOIN (
      SELECT SUM(oi.qty) AS qty_sold
      FROM orders oo
      INNER JOIN order_items oi ON oi.order_id=oo.id
      WHERE COALESCE(oo.order_type,'EXTERNAL') <> 'SUCURSAL'
        AND oo.status IN ('ENTREGADO','PAGADO')
        AND ROUND(COALESCE(oo.total, oo.paid_total, 0),2) > 0
        AND oo.updated_at >= DATE_SUB(NOW(), INTERVAL :days DAY)
    ) q
  `, { days: d });

  const branchesTotal = branchRows.reduce((acc, row) => {
    acc.orders_count += Number(row.paid_orders || 0);
    acc.cancelled_orders += Number(row.cancelled_orders || 0);
    acc.paid_total += Number(row.paid_total || 0);
    acc.cancelled_total += Number(row.cancelled_total || 0);
    acc.qty_sold += Number(row.qty_sold || 0);
    acc.inventory_qty += Number(row.inventory_qty || 0);
    return acc;
  }, { orders_count: 0, cancelled_orders: 0, paid_total: 0, cancelled_total: 0, qty_sold: 0, inventory_qty: 0 });

  const online = onlineTotals[0] || {};
  return {
    days: d,
    unified: {
      online_orders: num(online.orders_count),
      online_total: num(online.paid_total, 2),
      online_qty: num(online.qty_sold),
      branch_orders: num(branchesTotal.orders_count),
      branch_cancelled_orders: num(branchesTotal.cancelled_orders),
      branch_total: num(branchesTotal.paid_total, 2),
      branch_qty: num(branchesTotal.qty_sold),
      branch_inventory_qty: num(branchesTotal.inventory_qty),
      combined_orders: num(Number(online.orders_count || 0) + branchesTotal.orders_count),
      combined_total: num(Number(online.paid_total || 0) + branchesTotal.paid_total, 2),
      combined_qty: num(Number(online.qty_sold || 0) + branchesTotal.qty_sold)
    },
    branches: branchRows.map(row => ({
      ...row,
      inventory_qty: num(row.inventory_qty),
      paid_orders: num(row.paid_orders),
      cancelled_orders: num(row.cancelled_orders),
      paid_total: num(row.paid_total, 2),
      cancelled_total: num(row.cancelled_total, 2),
      qty_sold: num(row.qty_sold)
    })),
    weekly: [...byWeek.values()].sort((a, b) => a.week_sort - b.week_sort).map(row => ({
      ...row,
      online_total: num(row.online_total, 2),
      branch_total: num(row.branch_total, 2),
      combined_total: num(row.combined_total, 2)
    })),
    top_branch_products: topProducts.map(row => ({
      ...row,
      qty_sold: num(row.qty_sold),
      revenue: num(row.revenue, 2),
      thumbnail: row.thumbnail || ''
    }))
  };
}
