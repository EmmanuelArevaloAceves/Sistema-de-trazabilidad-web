import { query } from '../db.js';

const weekLabelExpr = (field) => `CONCAT(SUBSTRING(YEARWEEK(${field}, 3), 1, 4), '-W', LPAD(MOD(YEARWEEK(${field}, 3), 100), 2, '0'))`;

function num(v, digits = 0) {
  const n = Number(v || 0);
  return digits > 0 ? Number(n.toFixed(digits)) : n;
}

export async function getDashboardAnalytics() {
  const [orderWeeksRaw, employeeWeeksRawBase, topProductsRaw, shopifyTopProductsRaw, topColorsRaw, inventoryWeeksRaw, inventoryBreakdownRaw, financeWeeksRaw, accountTotalsRaw] = await Promise.all([
    query(`
      SELECT
        YEARWEEK(o.updated_at, 3) AS week_sort,
        ${weekLabelExpr('o.updated_at')} AS week_label,
        SUM(CASE WHEN o.status = 'ENTREGADO' THEN 1 ELSE 0 END) AS delivered_count,
        ROUND(SUM(CASE WHEN o.status = 'ENTREGADO' THEN IFNULL(o.total, 0) ELSE 0 END), 2) AS delivered_total,
        SUM(CASE WHEN o.status = 'CANCELADO' THEN 1 ELSE 0 END) AS canceled_count,
        SUM(CASE WHEN o.status = 'DEVUELTO' THEN 1 ELSE 0 END) AS returned_count,
        SUM(CASE WHEN o.status = 'SHOPIFY' THEN 1 ELSE 0 END) AS shopify_count,
        ROUND(SUM(CASE WHEN o.status = 'SHOPIFY' THEN IFNULL(o.total, 0) ELSE 0 END), 2) AS shopify_total
      FROM orders o
      GROUP BY week_sort, week_label
      ORDER BY week_sort ASC
    `),
    query(`
      SELECT
        YEARWEEK(m.created_at, 3) AS week_sort,
        ${weekLabelExpr('m.created_at')} AS week_label,
        COALESCE(NULLIF(TRIM(m.user_name), ''), 'Sin usuario') AS employee_name,
        COUNT(*) AS orders_count
      FROM movements m
      WHERE m.entity_table = 'orders'
        AND (m.action = 'Pedido creado' OR m.action LIKE 'Pedido creado%')
      GROUP BY week_sort, week_label, employee_name
      ORDER BY employee_name ASC, week_sort ASC
    `),
    query(`
      SELECT
        p.id AS product_id,
        p.name AS product_name,
        MIN(pi.image_url) AS thumbnail,
        SUM(oi.qty) AS qty_sold,
        ROUND(SUM(oi.total_price), 2) AS revenue
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      INNER JOIN product_variations pv ON pv.id = oi.variation_id
      INNER JOIN products p ON p.id = pv.product_id
      LEFT JOIN product_images pi ON pi.product_id = p.id
      WHERE o.status = 'ENTREGADO'
      GROUP BY p.id, p.name
      ORDER BY qty_sold DESC, revenue DESC, p.name ASC
      LIMIT 50
    `),
    query(`
      SELECT
        COALESCE(p.id, 0) AS product_id,
        COALESCE(NULLIF(p.name, ''), 'Producto Shopify') AS product_name,
        MIN(pi.image_url) AS thumbnail,
        SUM(oi.qty) AS qty_sold,
        ROUND(SUM(oi.total_price), 2) AS revenue
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      LEFT JOIN product_variations pv ON pv.id = oi.variation_id
      LEFT JOIN products p ON p.id = pv.product_id
      LEFT JOIN product_images pi ON pi.product_id = p.id
      WHERE o.status = 'SHOPIFY'
      GROUP BY COALESCE(p.id, 0), COALESCE(NULLIF(p.name, ''), 'Producto Shopify')
      ORDER BY qty_sold DESC, revenue DESC, product_name ASC
      LIMIT 50
    `),
    query(`
     SELECT
      MIN(COALESCE(NULLIF(c.hex_value, ''), NULLIF(pv.color_code, ''), '#CBD5E1')) AS color_hex,
      MIN(COALESCE(NULLIF(c.name, ''), NULLIF(pv.color_name, ''), 'Sin color')) AS color_name,
      SUM(oi.qty) AS qty_sold
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      INNER JOIN product_variations pv ON pv.id = oi.variation_id
      LEFT JOIN colors c ON c.id = pv.color_id
      WHERE o.status = 'ENTREGADO'
      GROUP BY COALESCE(NULLIF(c.hex_value, ''), NULLIF(pv.color_code, ''), '#CBD5E1'),
              COALESCE(NULLIF(c.name, ''), NULLIF(pv.color_name, ''), 'Sin color')
      ORDER BY qty_sold DESC, color_name ASC
      LIMIT 20
   `),
    query(`
      SELECT
        YEARWEEK(s.created_at, 3) AS week_sort,
        ${weekLabelExpr('s.created_at')} AS week_label,
        SUM(s.qty_added) AS pieces_added
      FROM inventory_scans s
      GROUP BY week_sort, week_label
      ORDER BY week_sort ASC
    `),
    query(`
      SELECT
        YEARWEEK(s.created_at, 3) AS week_sort,
        ${weekLabelExpr('s.created_at')} AS week_label,
        p.id AS product_id,
        p.name AS product_name,
        MIN(pi.image_url) AS thumbnail,
        SUM(s.qty_added) AS pieces_added
      FROM inventory_scans s
      INNER JOIN product_variations pv ON pv.id = s.variation_id
      INNER JOIN products p ON p.id = pv.product_id
      LEFT JOIN product_images pi ON pi.product_id = p.id
      GROUP BY week_sort, week_label, p.id, p.name
      ORDER BY week_sort ASC, pieces_added DESC, p.name ASC
    `),
    query(`
      SELECT
        YEARWEEK(o.updated_at, 3) AS week_sort,
        ${weekLabelExpr('o.updated_at')} AS week_label,
        COALESCE(NULLIF(pa.name, ''), 'Sin cuenta') AS account_name,
        ROUND(SUM(IFNULL(o.paid_total, 0)), 2) AS paid_total,
        SUM(CASE WHEN o.status = 'ENTREGADO' THEN 1 ELSE 0 END) AS delivered_orders,
        SUM(CASE WHEN o.status = 'EN_CAMINO' THEN 1 ELSE 0 END) AS in_transit_orders
      FROM orders o
      LEFT JOIN payment_accounts pa ON pa.id = o.payment_account_id
      WHERE o.status IN ('ENTREGADO', 'EN_CAMINO')
      GROUP BY week_sort, week_label, account_name
      ORDER BY week_sort ASC, account_name ASC
    `),
    query(`
      SELECT
        COALESCE(NULLIF(pa.name, ''), 'Sin cuenta') AS account_name,
        ROUND(SUM(IFNULL(o.paid_total, 0)), 2) AS total_paid,
        ROUND(SUM(CASE WHEN o.status = 'ENTREGADO' THEN IFNULL(o.paid_total, 0) ELSE 0 END), 2) AS delivered_paid,
        ROUND(SUM(CASE WHEN o.status = 'EN_CAMINO' THEN IFNULL(o.paid_total, 0) ELSE 0 END), 2) AS in_transit_paid,
        SUM(CASE WHEN o.status = 'ENTREGADO' THEN 1 ELSE 0 END) AS delivered_orders,
        SUM(CASE WHEN o.status = 'EN_CAMINO' THEN 1 ELSE 0 END) AS in_transit_orders
      FROM orders o
      LEFT JOIN payment_accounts pa ON pa.id = o.payment_account_id
      WHERE o.status IN ('ENTREGADO', 'EN_CAMINO')
      GROUP BY account_name
      ORDER BY total_paid DESC, account_name ASC
    `)
  ]);

  let employeeWeeksRaw = employeeWeeksRawBase;
  if (!employeeWeeksRaw.length) {
    employeeWeeksRaw = await query(`
      SELECT
        YEARWEEK(o.created_at, 3) AS week_sort,
        ${weekLabelExpr('o.created_at')} AS week_label,
        'Sistema' AS employee_name,
        COUNT(*) AS orders_count
      FROM orders o
      GROUP BY week_sort, week_label
      ORDER BY week_sort ASC
    `);
  }

  const inventoryMap = new Map();
  for (const row of inventoryWeeksRaw) {
    inventoryMap.set(String(row.week_sort), {
      week_sort: num(row.week_sort),
      week_label: row.week_label,
      pieces_added: num(row.pieces_added),
      products: []
    });
  }
  for (const row of inventoryBreakdownRaw) {
    const key = String(row.week_sort);
    if (!inventoryMap.has(key)) {
      inventoryMap.set(key, {
        week_sort: num(row.week_sort),
        week_label: row.week_label,
        pieces_added: 0,
        products: []
      });
    }
    inventoryMap.get(key).products.push({
      product_id: num(row.product_id),
      product_name: row.product_name,
      thumbnail: row.thumbnail || '',
      pieces_added: num(row.pieces_added)
    });
  }

  const financeMap = new Map();
  for (const row of financeWeeksRaw) {
    const key = String(row.week_sort);
    if (!financeMap.has(key)) {
      financeMap.set(key, {
        week_sort: num(row.week_sort),
        week_label: row.week_label,
        total_paid: 0,
        delivered_orders: 0,
        in_transit_orders: 0,
        accounts: []
      });
    }
    const bucket = financeMap.get(key);
    bucket.total_paid += Number(row.paid_total || 0);
    bucket.delivered_orders += num(row.delivered_orders);
    bucket.in_transit_orders += num(row.in_transit_orders);
    bucket.accounts.push({
      account_name: row.account_name,
      paid_total: num(row.paid_total, 2)
    });
  }

  return {
    order_weeks: orderWeeksRaw.map((row) => ({
      week_sort: num(row.week_sort),
      week_label: row.week_label,
      delivered_count: num(row.delivered_count),
      delivered_total: num(row.delivered_total, 2),
      canceled_count: num(row.canceled_count),
      returned_count: num(row.returned_count),
      shopify_count: num(row.shopify_count),
      shopify_total: num(row.shopify_total, 2)
    })),
    employee_weeks: employeeWeeksRaw.map((row) => ({
      week_sort: num(row.week_sort),
      week_label: row.week_label,
      employee_name: row.employee_name,
      orders_count: num(row.orders_count)
    })),
    top_products: topProductsRaw.map((row) => ({
      product_id: num(row.product_id),
      product_name: row.product_name,
      thumbnail: row.thumbnail || '',
      qty_sold: num(row.qty_sold),
      revenue: num(row.revenue, 2)
    })),
    shopify_top_products: shopifyTopProductsRaw.map((row) => ({
      product_id: num(row.product_id),
      product_name: row.product_name,
      thumbnail: row.thumbnail || '',
      qty_sold: num(row.qty_sold),
      revenue: num(row.revenue, 2)
    })),
    top_colors: topColorsRaw.map((row) => ({
      color_hex: row.color_hex || '#CBD5E1',
      color_name: row.color_name || 'Sin color',
      qty_sold: num(row.qty_sold)
    })),
    inventory_weeks: [...inventoryMap.values()].sort((a, b) => a.week_sort - b.week_sort),
    finance_weeks: [...financeMap.values()].sort((a, b) => a.week_sort - b.week_sort).map((row) => ({
      ...row,
      total_paid: num(row.total_paid, 2)
    })),
    account_totals: accountTotalsRaw.map((row) => ({
      account_name: row.account_name,
      total_paid: num(row.total_paid, 2),
      delivered_paid: num(row.delivered_paid, 2),
      in_transit_paid: num(row.in_transit_paid, 2),
      delivered_orders: num(row.delivered_orders),
      in_transit_orders: num(row.in_transit_orders)
    }))
  };
}
