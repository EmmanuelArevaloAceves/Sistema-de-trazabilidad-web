import { query } from "../db.js";
import { createPayment } from "./financeService.js";

const MAX_TEXT = 900;

function clean(v = "") {
  return String(v || "").replace(/\s+/g, " ").trim();
}

function lower(v = "") {
  return clean(v).toLowerCase();
}

function plain(v = "") {
  return lower(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function money(v = 0) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(v || 0));
}

function dateTime(v) {
  if (!v) return "sin fecha";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
}

function pct(v = 0) {
  return `${Math.round(Number(v || 0) * 100) / 100}%`;
}

const STOPWORDS = new Set([
  "a", "al", "algo", "ay", "ayuda", "busca", "buscar", "con", "cual", "cuales", "cuando", "cuanto", "cuanta", "cuantas", "cuantos",
  "dame", "de", "del", "dime", "el", "en", "es", "esa", "ese", "eso", "esta", "este", "estos", "hay", "la", "las", "le", "lo", "los",
  "me", "mi", "mis", "para", "por", "que", "quiero", "se", "si", "son", "su", "sus", "tengo", "tiene", "tienen", "todo", "todos", "un", "una",
  "unas", "unos", "ver", "y"
]);

const SYNONYMS = new Map([
  ["playera", ["camiseta", "shirt", "tee"]],
  ["camiseta", ["playera", "shirt", "tee"]],
  ["jersey", ["playera", "camiseta"]],
  ["gorra", ["cap"]],
  ["cap", ["gorra"]],
  ["existencia", ["stock", "inventario"]],
  ["existencias", ["stock", "inventario"]],
  ["piezas", ["stock", "inventario", "qty"]],
  ["pieza", ["stock", "inventario", "qty"]],
  ["manga", ["sleeve"]],
  ["corta", ["corto", "short"]],
  ["chicago", ["bulls"]],
  ["bulls", ["chicago"]],
  ["rojo", ["red", "roja"]],
  ["roja", ["red", "rojo"]],
  ["red", ["rojo", "roja"]],
  ["azul", ["blue"]],
  ["blue", ["azul"]],
  ["negro", ["black", "negra"]],
  ["negra", ["black", "negro"]],
  ["black", ["negro", "negra"]],
  ["blanco", ["white", "blanca"]],
  ["blanca", ["white", "blanco"]],
  ["white", ["blanco", "blanca"]],
  ["verde", ["green"]],
  ["green", ["verde"]],
  ["amarillo", ["yellow", "amarilla"]],
  ["amarilla", ["yellow", "amarillo"]],
  ["yellow", ["amarillo", "amarilla"]],
  ["morado", ["purple", "morada"]],
  ["morada", ["purple", "morado"]],
  ["purple", ["morado", "morada"]],
  ["rosa", ["pink"]],
  ["pink", ["rosa"]],
  ["gris", ["gray", "grey"]],
  ["gray", ["gris"]],
  ["grey", ["gris"]],
  ["cafe", ["brown", "marron"]],
  ["marron", ["brown", "cafe"]],
  ["brown", ["cafe", "marron"]],
  ["naranja", ["orange"]],
  ["orange", ["naranja"]],
  ["pendiente", ["pendente", "pendi3ente"]],
  ["camino", ["enviado", "enviada", "envio"]],
  ["enviado", ["camino"]]
]);

const TOKEN_FIXES = new Map([
  ["ropjo", "rojo"],
  ["rojp", "rojo"],
  ["rrojo", "rojo"],
  ["pendente", "pendiente"],
  ["pendi3ente", "pendiente"],
  ["pendietne", "pendiente"],
  ["pendiete", "pendiente"],
  ["enviado", "camino"],
  ["enviada", "camino"],
  ["enviados", "camino"],
  ["enviadas", "camino"]
]);

function normalizeToken(token = "") {
  return TOKEN_FIXES.get(token) || token;
}

function tokenize(text = "") {
  const raw = plain(text)
    .replace(/[#?¿!¡.,;:()[\]{}"'`´]/g, " ")
    .split(/\s+/)
    .map(t => t.trim())
    .map(normalizeToken)
    .filter(Boolean)
    .filter(t => t.length > 1 || /^\d+$/.test(t))
    .filter(t => !STOPWORDS.has(t));

  const out = [];
  for (const token of raw) {
    out.push(token);
    if (token.endsWith("s") && token.length > 4) out.push(token.slice(0, -1));
    for (const syn of SYNONYMS.get(token) || []) out.push(syn);
  }
  return [...new Set(out)].slice(0, 10);
}

function coreTokens(text = "") {
  return tokenize(text).filter(t => !/^(producto|productos|pedido|pedidos|cliente|clientes|cuenta|cuentas|tarjeta|tarjetas|pago|pagos|gasto|gastos|dinero|stock|inventario|total|sku)$/.test(t));
}

function minMatches(tokens = []) {
  if (tokens.length <= 2) return 1;
  if (tokens.length <= 4) return 2;
  return Math.ceil(tokens.length * 0.45);
}

function buildTokenScore(textExpr, tokens = [], prefix = "tk") {
  const params = {};
  const scoreParts = tokens.map((token, idx) => {
    params[`${prefix}${idx}`] = `%${token}%`;
    return `MAX(CASE WHEN ${textExpr} LIKE :${prefix}${idx} THEN 1 ELSE 0 END)`;
  });
  const anyWhere = tokens.map((_, idx) => `${textExpr} LIKE :${prefix}${idx}`).join(" OR ");
  return {
    scoreSql: scoreParts.length ? scoreParts.join(" + ") : "0",
    anyWhere: anyWhere || "1=1",
    params
  };
}

async function safeQuery(sql, params = {}, fallback = []) {
  try {
    return await query(sql, params);
  } catch (error) {
    console.warn("[Ay Agent] consulta omitida:", error.message);
    return fallback;
  }
}

function getMainNumber(text = "") {
  const matches = String(text || "").match(/\b\d{1,10}\b/g) || [];
  return matches.length ? Number(matches[0]) : null;
}

function getSearchTerm(text = "") {
  return plain(text)
    .replace(/[?#]/g, " ")
    .replace(/\b(pedido|pedidos|orden|ordenes|producto|productos|cliente|clientes|cuenta|cuentas|tarjeta|tarjetas|pago|pagos|gasto|gastos|dinero|sku|buscar|busca|dime|cuanto|cuanta|cual|cuales|ayuda|ay)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function card(type, title, subtitle, url, id = null, extra = {}) {
  return { type, title: clean(title), subtitle: clean(subtitle), url, id, ...extra };
}

function itemLine(item = {}) {
  const parts = [
    item.product_name || item.sku || "Producto",
    item.sku ? `SKU ${item.sku}` : "",
    item.color_name || "",
    item.size_name || "",
    `${Number(item.qty || 0)} pzs`,
    money(item.total_price || (Number(item.qty || 0) * Number(item.unit_price || 0)))
  ].filter(Boolean);
  return parts.join(" · ");
}

async function getOrderDetail(orderId) {
  const rows = await safeQuery(`
    SELECT
      o.id, o.status, o.total, o.paid_total, o.subtotal, o.discount_amount, o.shipping_cost,
      o.created_at, o.updated_at, o.notes, o.shopify_order_name, o.account_reference,
      c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
      pa.id AS payment_account_id, pa.name AS payment_account_name, pa.bank_name AS payment_bank_name
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN payment_accounts pa ON pa.id=o.payment_account_id
    WHERE o.id=:orderId
    LIMIT 1
  `, { orderId });

  const order = rows[0] || null;
  if (!order) return null;

  order.items = await safeQuery(`
    SELECT oi.qty, oi.unit_price, oi.total_price, pv.sku, pv.color_name, pv.size_name, p.name AS product_name, p.id AS product_id
    FROM order_items oi
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE oi.order_id=:orderId
    ORDER BY oi.id
    LIMIT 20
  `, { orderId });

  return order;
}

async function searchOrders(term = "", number = null) {
  const tokens = coreTokens(term || String(number || ""));
  const textExpr = `LOWER(CONCAT_WS(' ', o.id, o.status, o.notes, o.shopify_order_name, c.name, c.phone, c.email, pa.name, pa.bank_name))`;
  const scored = buildTokenScore(textExpr, tokens, "ot");
  const like = `%${plain(term || number || "")}%`;
  return await safeQuery(`
    SELECT
      o.id, o.status, o.total, o.paid_total, o.created_at,
      c.name AS customer_name, c.phone AS customer_phone,
      pa.name AS payment_account_name,
      COALESCE(SUM(oi.qty),0) AS pieces,
      ${scored.scoreSql} AS match_score
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN payment_accounts pa ON pa.id=o.payment_account_id
    LEFT JOIN order_items oi ON oi.order_id=o.id
    WHERE (:number IS NOT NULL AND o.id=:number)
       OR (:term <> '' AND (CAST(o.id AS CHAR) LIKE :like OR o.status LIKE :like OR c.name LIKE :like OR c.phone LIKE :like OR ${scored.anyWhere}))
    GROUP BY o.id, o.status, o.total, o.paid_total, o.created_at, c.name, c.phone, pa.name
    HAVING (:number IS NOT NULL AND o.id=:number) OR match_score >= :minScore OR :term = ''
    ORDER BY match_score DESC, o.id DESC
    LIMIT 6
  `, { term: plain(term), like, number, minScore: minMatches(tokens), ...scored.params });
}

async function searchProducts(term = "", number = null) {
  const tokens = coreTokens(term || String(number || ""));
  const textExpr = `LOWER(CONCAT_WS(' ', p.name, p.description, pv.sku, pv.color_name, pv.size_name, pv.sub_size_name, c.name, sc.name, ssc.name, sss.name, ssss.name, b.name))`;
  const scored = buildTokenScore(textExpr, tokens, "pt");
  const like = `%${plain(term || number || "")}%`;
  return await safeQuery(`
    SELECT
      p.id, p.name, p.description, p.base_price,
      c.name AS category_name, sc.name AS subcategory_name, ssc.name AS subsubcategory_name, sss.name AS subsubsubcategory_name, ssss.name AS subsubsubsubcategory_name, b.name AS brand_name,
      COALESCE(SUM(pv.qty),0) AS stock_total,
      MIN(COALESCE(pv.price,p.base_price,0)) AS min_price,
      MAX(COALESCE(pv.price,p.base_price,0)) AS max_price,
      GROUP_CONCAT(DISTINCT pv.sku ORDER BY pv.sku SEPARATOR ', ') AS skus,
      (SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.sort_order, pi.id LIMIT 1) AS thumbnail,
      ${scored.scoreSql} AS match_score
    FROM products p
    LEFT JOIN product_variations pv ON pv.product_id=p.id
    LEFT JOIN brands b ON b.id=p.brand_id
    LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN subcategories sc ON sc.id=p.subcategory_id
    LEFT JOIN subsubcategories ssc ON ssc.id=p.subsubcategory_id
    LEFT JOIN subsubsubcategories sss ON sss.id=p.subsubsubcategory_id
    LEFT JOIN subsubsubsubcategories ssss ON ssss.id=p.subsubsubsubcategory_id
    WHERE (:number IS NOT NULL AND p.id=:number)
       OR (:term <> '' AND (p.name LIKE :like OR p.description LIKE :like OR pv.sku LIKE :like OR c.name LIKE :like OR sc.name LIKE :like OR ssc.name LIKE :like OR sss.name LIKE :like OR ssss.name LIKE :like OR b.name LIKE :like OR ${scored.anyWhere}))
    GROUP BY p.id, p.name, p.description, p.base_price, c.name, sc.name, ssc.name, sss.name, ssss.name, b.name
    HAVING (:number IS NOT NULL AND p.id=:number) OR match_score >= :minScore OR :term = ''
    ORDER BY match_score DESC, stock_total DESC, p.id DESC
    LIMIT 6
  `, { term: plain(term), like, number, minScore: minMatches(tokens), ...scored.params });
}

async function searchCustomers(term = "", number = null) {
  const tokens = coreTokens(term || String(number || ""));
  const textExpr = `LOWER(CONCAT_WS(' ', c.id, c.name, c.phone, c.email, c.street, c.address_line, c.postal_code, c.notes))`;
  const scored = buildTokenScore(textExpr, tokens, "ct");
  const like = `%${plain(term || number || "")}%`;
  return await safeQuery(`
    SELECT
      c.id, c.name, c.phone, c.email, c.street, c.address_line, c.postal_code,
      COUNT(o.id) AS orders_count,
      COALESCE(SUM(o.total),0) AS total_ordered,
      COALESCE(SUM(o.paid_total),0) AS total_paid,
      ${scored.scoreSql} AS match_score
    FROM customers c
    LEFT JOIN orders o ON o.customer_id=c.id
    WHERE (:number IS NOT NULL AND c.id=:number)
       OR (:term <> '' AND (c.name LIKE :like OR c.phone LIKE :like OR c.email LIKE :like OR c.street LIKE :like OR c.address_line LIKE :like OR ${scored.anyWhere}))
    GROUP BY c.id, c.name, c.phone, c.email, c.street, c.address_line, c.postal_code
    HAVING (:number IS NOT NULL AND c.id=:number) OR match_score >= :minScore OR :term = ''
    ORDER BY match_score DESC, c.id DESC
    LIMIT 6
  `, { term: plain(term), like, number, minScore: minMatches(tokens), ...scored.params });
}

async function searchAccounts(term = "", number = null) {
  const tokens = coreTokens(term || String(number || ""));
  const textExpr = `LOWER(CONCAT_WS(' ', id, name, account_holder, bank_name, account_number, clabe, account_reference, finance_notes))`;
  const scored = buildTokenScore(textExpr, tokens, "at");
  const like = `%${plain(term || number || "")}%`;
  return await safeQuery(`
    SELECT id, name, account_holder, bank_name, account_number, clabe, account_reference, is_active, is_credit, credit_limit,
           current_period_start, current_period_end, payment_due_date, cutoff_day, payment_grace_days,
           ${scored.scoreSql} AS match_score
    FROM payment_accounts
    WHERE (:number IS NOT NULL AND id=:number)
       OR (:term <> '' AND (name LIKE :like OR bank_name LIKE :like OR account_holder LIKE :like OR account_number LIKE :like OR clabe LIKE :like OR ${scored.anyWhere}))
    HAVING (:number IS NOT NULL AND id=:number) OR match_score >= :minScore OR :term = ''
    ORDER BY match_score DESC, is_active DESC, name
    LIMIT 6
  `, { term: plain(term), like, number, minScore: minMatches(tokens), ...scored.params });
}

async function recentPayments(term = "") {
  const like = `%${term}%`;
  return await safeQuery(`
    SELECT p.id, p.name, p.amount, p.payment_date, p.payment_method, p.payment_kind, a.name AS account_name
    FROM payment_account_payments p
    LEFT JOIN payment_accounts a ON a.id=p.payment_account_id
    WHERE (:term='' OR p.name LIKE :like OR p.description LIKE :like OR a.name LIKE :like)
    ORDER BY p.payment_date DESC, p.id DESC
    LIMIT 8
  `, { term, like });
}

async function recentExpenses(term = "") {
  const like = `%${term}%`;
  return await safeQuery(`
    SELECT e.id, e.name, e.amount, e.expense_date, e.expense_type, a.name AS account_name
    FROM payment_account_expenses e
    LEFT JOIN payment_accounts a ON a.id=e.payment_account_id
    WHERE (:term='' OR e.name LIKE :like OR e.description LIKE :like OR a.name LIKE :like)
    ORDER BY e.expense_date DESC, e.id DESC
    LIMIT 8
  `, { term, like });
}

async function platformSnapshot() {
  const [orders, products, accounts, payments, expenses] = await Promise.all([
    safeQuery(`
      SELECT
        COUNT(*) AS orders_count,
        COALESCE(SUM(total),0) AS total_ordered,
        COALESCE(SUM(paid_total),0) AS total_paid,
        COALESCE(SUM(GREATEST(COALESCE(total,0)-COALESCE(paid_total,0),0)),0) AS total_pending
      FROM orders
    `),
    safeQuery(`
      SELECT COUNT(DISTINCT p.id) AS products_count, COALESCE(SUM(pv.qty),0) AS stock_total
      FROM products p
      LEFT JOIN product_variations pv ON pv.product_id=p.id
    `),
    safeQuery(`SELECT COUNT(*) AS accounts_count, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) AS active_accounts FROM payment_accounts`),
    safeQuery(`SELECT COALESCE(SUM(amount),0) AS total_payments FROM payment_account_payments`),
    safeQuery(`SELECT COALESCE(SUM(amount),0) AS total_expenses FROM payment_account_expenses`)
  ]);
  return {
    orders: orders[0] || {},
    products: products[0] || {},
    accounts: accounts[0] || {},
    payments: payments[0] || {},
    expenses: expenses[0] || {}
  };
}

async function productStockSummary(term = "") {
  const tokens = coreTokens(term);
  const textExpr = `LOWER(CONCAT_WS(' ', p.name, p.description, pv.sku, pv.color_name, pv.size_name, pv.sub_size_name, c.name, sc.name, ssc.name, sss.name, ssss.name, b.name))`;
  const scored = buildTokenScore(textExpr, tokens, "st");
  const params = { minScore: tokens.length ? minMatches(tokens) : 0, ...scored.params };
  const rows = await safeQuery(`
    SELECT
      COUNT(*) AS products_count,
      COALESCE(SUM(stock_total),0) AS stock_total,
      COALESCE(SUM(variants_count),0) AS variants_count
    FROM (
      SELECT
        p.id,
        COALESCE(SUM(pv.qty),0) AS stock_total,
        COUNT(DISTINCT pv.id) AS variants_count,
        ${scored.scoreSql} AS match_score
      FROM products p
      LEFT JOIN product_variations pv ON pv.product_id=p.id
      LEFT JOIN brands b ON b.id=p.brand_id
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN subcategories sc ON sc.id=p.subcategory_id
      LEFT JOIN subsubcategories ssc ON ssc.id=p.subsubcategory_id
      LEFT JOIN subsubsubcategories sss ON sss.id=p.subsubsubcategory_id
      LEFT JOIN subsubsubsubcategories ssss ON ssss.id=p.subsubsubsubcategory_id
      WHERE ${tokens.length ? scored.anyWhere : "1=1"}
      GROUP BY p.id
      HAVING match_score >= :minScore
    ) stock
  `, params);
  return rows[0] || { products_count: 0, stock_total: 0, variants_count: 0 };
}

async function productStockByCategory(term = "") {
  const tokens = coreTokens(term);
  const textExpr = `LOWER(CONCAT_WS(' ', p.name, p.description, pv.sku, pv.color_name, pv.size_name, pv.sub_size_name, c.name, sc.name, ssc.name, sss.name, ssss.name, b.name))`;
  const scored = buildTokenScore(textExpr, tokens, "sct");
  return await safeQuery(`
    SELECT category_name, subcategory_name, COALESCE(SUM(stock_total),0) AS stock_total, COUNT(*) AS products_count
    FROM (
      SELECT
        p.id,
        COALESCE(c.name,'Sin categoria') AS category_name,
        COALESCE(sc.name,'Sin subcategoria') AS subcategory_name,
        COALESCE(SUM(pv.qty),0) AS stock_total,
        ${scored.scoreSql} AS match_score
      FROM products p
      LEFT JOIN product_variations pv ON pv.product_id=p.id
      LEFT JOIN brands b ON b.id=p.brand_id
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN subcategories sc ON sc.id=p.subcategory_id
      LEFT JOIN subsubcategories ssc ON ssc.id=p.subsubcategory_id
      LEFT JOIN subsubsubcategories sss ON sss.id=p.subsubsubcategory_id
      LEFT JOIN subsubsubsubcategories ssss ON ssss.id=p.subsubsubsubcategory_id
      WHERE ${tokens.length ? scored.anyWhere : "1=1"}
      GROUP BY p.id, c.name, sc.name
      HAVING match_score >= :minScore
    ) stock
    GROUP BY category_name, subcategory_name
    ORDER BY stock_total DESC
    LIMIT 8
  `, { minScore: tokens.length ? minMatches(tokens) : 0, ...scored.params });
}

async function pendingOrdersSummary(term = "") {
  const tokens = coreTokens(term);
  const textExpr = `LOWER(CONCAT_WS(' ', o.id, o.status, o.notes, c.name, c.phone, pa.name, pa.bank_name))`;
  const scored = buildTokenScore(textExpr, tokens, "po");
  const rows = await safeQuery(`
    SELECT
      COUNT(*) AS orders_count,
      COALESCE(SUM(total),0) AS total_ordered,
      COALESCE(SUM(paid_total),0) AS total_paid,
      COALESCE(SUM(pending_amount),0) AS total_pending
    FROM (
      SELECT
        o.id,
        COALESCE(o.total,0) AS total,
        COALESCE(o.paid_total,0) AS paid_total,
        GREATEST(COALESCE(o.total,0)-COALESCE(o.paid_total,0),0) AS pending_amount,
        ${scored.scoreSql} AS match_score
      FROM orders o
      LEFT JOIN customers c ON c.id=o.customer_id
      LEFT JOIN payment_accounts pa ON pa.id=o.payment_account_id
      WHERE GREATEST(COALESCE(o.total,0)-COALESCE(o.paid_total,0),0) > 0
        AND (${tokens.length ? scored.anyWhere : "1=1"})
      GROUP BY o.id, o.total, o.paid_total
      HAVING match_score >= :minScore
    ) pending
  `, { minScore: tokens.length ? minMatches(tokens) : 0, ...scored.params });
  return rows[0] || { orders_count: 0, total_ordered: 0, total_paid: 0, total_pending: 0 };
}

function answerOrder(order) {
  const pending = Math.max(0, Number(order.total || 0) - Number(order.paid_total || 0));
  const lines = [
    `Pedido #${order.id}: ${order.customer_name || "cliente sin nombre"}.`,
    `Estado: ${order.status || "sin estado"}. Total ${money(order.total)}, pagado ${money(order.paid_total)}, pendiente ${money(pending)}.`,
    `Cuenta: ${order.payment_account_name || "sin cuenta"}${order.payment_bank_name ? ` (${order.payment_bank_name})` : ""}. Fecha: ${dateTime(order.created_at)}.`
  ];
  if (order.items?.length) {
    lines.push(`Productos: ${order.items.slice(0, 5).map(itemLine).join(" | ")}${order.items.length > 5 ? "..." : ""}`);
  }
  if (order.notes) lines.push(`Notas: ${clean(order.notes).slice(0, 180)}`);
  return lines.join("\n");
}

function answerProduct(p) {
  const price = Number(p.min_price || 0) === Number(p.max_price || 0)
    ? money(p.min_price || p.base_price)
    : `${money(p.min_price)} - ${money(p.max_price)}`;
  const branch = [p.category_name, p.subcategory_name, p.subsubcategory_name, p.subsubsubcategory_name, p.subsubsubsubcategory_name].filter(Boolean).join(" / ") || "sin categoria";
  const sku = clean(p.skus || "").split(",").slice(0, 2).join(", ");
  return `${p.name || "Producto"}\n  Categoria: ${branch}\n  Stock: ${Number(p.stock_total || 0)} pzs\n  Precio: ${price}${sku ? `\n  SKU: ${sku}` : ""}`;
}

function answerCustomer(c) {
  return `${c.name || "Cliente"}: ${c.phone || "sin telefono"}${c.email ? `, ${c.email}` : ""}. Pedidos ${Number(c.orders_count || 0)}, vendido ${money(c.total_ordered)}, pagado ${money(c.total_paid)}. ${[c.street, c.address_line, c.postal_code ? `CP ${c.postal_code}` : ""].filter(Boolean).join(" · ")}`;
}

function answerAccount(a) {
  return `${a.name || "Cuenta"}: ${a.bank_name || "sin banco"}${a.account_holder ? `, titular ${a.account_holder}` : ""}. Tipo ${Number(a.is_credit) ? "credito" : "debito/cuenta"}. ${Number(a.is_credit) ? `Limite ${money(a.credit_limit)}. Corte dia ${a.cutoff_day || "--"}, pago ${a.payment_due_date || "sin fecha"}.` : ""}`;
}

function intentOf(text) {
  const q = plain(text);
  if (/\b(stock|inventario|existencia|existencias|piezas|sku|producto|productos|precio|talla|color|categoria|subcategoria|manga|jersey|gorra|playera)\b/.test(q)) return "products";
  if (/\b(pedido|pedidos|orden|ordenes|shopify|entregado|pendiente|pendente|pendi3ente|pagado|camino|enviado|envio|deuda|deben|falta)\b/.test(q)) return "orders";
  if (/\b(cliente|telefono|correo|direccion)\b/.test(q)) return "customers";
  if (/\b(cuenta|tarjeta|payment account|banco|clabe)\b/.test(q)) return "accounts";
  if (/\b(dinero|finanza|pago|pagos|gasto|ingreso|egreso|saldo|corte)\b/.test(q)) return "finance";
  if (/\b(resumen|dashboard|general|todo|plataforma|estado)\b/.test(q)) return "snapshot";
  return "mixed";
}

function wantsStock(text = "") {
  return /\b(stock|inventario|existencia|existencias|piezas?|qty|cantidad)\b/i.test(plain(text));
}

function wantsPendingMoney(text = "") {
  return /\b(pendiente|pendente|pendi3ente|deuda|deben|falta|por cobrar|no pagado|saldo)\b/i.test(plain(text));
}

function meaningfulPendingTerm(text = "") {
  return coreTokens(text).filter(t => !/^(dinero|pendiente|deuda|deben|falta|cobrar|pagado|saldo|pedido|pedidos)$/.test(t)).join(" ");
}

async function recentPendingOrders(term = "") {
  const tokens = coreTokens(term);
  const textExpr = `LOWER(CONCAT_WS(' ', o.id, o.status, o.notes, c.name, c.phone, pa.name, pa.bank_name))`;
  const scored = buildTokenScore(textExpr, tokens, "rpo");
  return await safeQuery(`
    SELECT
      o.id, o.status, o.total, o.paid_total, o.created_at,
      c.name AS customer_name, c.phone AS customer_phone,
      pa.name AS payment_account_name,
      ${scored.scoreSql} AS match_score
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    LEFT JOIN payment_accounts pa ON pa.id=o.payment_account_id
    WHERE GREATEST(COALESCE(o.total,0)-COALESCE(o.paid_total,0),0) > 0
      AND (${tokens.length ? scored.anyWhere : "1=1"})
    GROUP BY o.id, o.status, o.total, o.paid_total, o.created_at, c.name, c.phone, pa.name
    HAVING match_score >= :minScore
    ORDER BY match_score DESC, o.id DESC
    LIMIT 6
  `, { minScore: tokens.length ? minMatches(tokens) : 0, ...scored.params });
}

function wantsShippingGuide(text = "") {
  return /\b(envio|envios|paqueteria|shipping|guia)\b/i.test(plain(text)) && /\b(crea|crear|nuevo|nueva|atributo|campos|obligatorio)\b/i.test(plain(text));
}

function wantsCartAction(text = "") {
  return /\b(carrito|venta|punto de venta|pos)\b/i.test(plain(text)) && /\b(abre|abrir|manda|mandame|lleva|llevame|configura|prepara)\b/i.test(plain(text));
}

function wantsDestructiveStock(text = "") {
  return /\b(elimina|eliminar|borra|borrar|quita|quitar|vaciar|descuenta|descontar)\b/i.test(plain(text)) && /\b(stock|inventario|existencias|categoria|productos?)\b/i.test(plain(text));
}

function wantsStats(text = "") {
  return /\b(estadistica|estadisticas|suma|sumar|venta|ventas|top|ranking|semana|sucursal|online|combinado|combinados|pedidos hechos)\b/i.test(plain(text));
}

function meaningfulCustomerTerm(text = "") {
  return coreTokens(text).filter(t => !/^(abre|abrir|carrito|venta|pos|cliente|clienta|configura|prepara)$/.test(t)).join(" ");
}

function shippingGuideAnswer() {
  return {
    answer: [
      "Para crear un envio/paqueteria necesitas estos datos:",
      "",
      "Obligatorios:",
      "- name: nombre del metodo o paqueteria.",
      "",
      "Opcionales:",
      "- description: notas del metodo.",
      "- default_cost: costo por defecto.",
      "- provider_type: proveedor o tipo.",
      "- logo_url: miniatura/logo.",
      "",
      "Ay no crea el registro desde el chat; te manda al modulo para que confirmes manualmente."
    ].join("\n"),
    cards: [
      card("shipping", "Crear envio", "Abrir modulo de envios", "accounts.html"),
      card("pos", "Usarlo en POS", "Abrir punto de venta", "pos.html#pos")
    ].filter(Boolean),
    suggestions: ["Abrir carrito con Zuleyca", "Campos de payment account", "Top ventas semana"]
  };
}

async function cartActionAnswer(question = "") {
  const customers = await searchCustomers(meaningfulCustomerTerm(question) || question);
  const selected = customers[0] || null;
  if (!selected) {
    return {
      answer: `No encontre una clienta clara. Intenta con nombre o telefono, por ejemplo: abre un carrito con Zuleyca.`,
      cards: [card("pos", "Abrir POS", "Seleccionar cliente manualmente", "pos.html#pos")],
      suggestions: ["Abrir carrito con Zuleyca", "Buscar cliente", "Crear cliente nuevo"]
    };
  }
  return {
    answer: [
      `Encontre a ${selected.name}.`,
      `Pedidos previos: ${Number(selected.orders_count || 0)}.`,
      "Toca la tarjeta para abrir POS con esa clienta configurada en el carrito. No se crea pedido hasta que guardes."
    ].join("\n"),
    cards: [card("cart", `Abrir carrito con ${selected.name}`, selected.phone || "Cliente seleccionado", "pos.html#pos", selected.id, { customer_id: selected.id })],
    suggestions: ["Productos Chicago Bulls rojos", "Stock total", "Pedidos pendientes"]
  };
}

async function destructiveStockPreview(question = "") {
  const term = coreTokens(question).filter(t => !/^(elimina|eliminar|borra|borrar|quita|quitar|vaciar|descuenta|descontar|stock|inventario|categoria|categorias)$/.test(t)).join(" ");
  const [stock, products] = await Promise.all([productStockSummary(term), searchProducts(term)]);
  return {
    answer: [
      "No borro stock desde el chat.",
      "",
      `Vista previa para "${term || "todo"}":`,
      `- Productos afectados: ${Number(stock.products_count || 0)}.`,
      `- Variaciones afectadas: ${Number(stock.variants_count || 0)}.`,
      `- Stock dentro del filtro: ${Number(stock.stock_total || 0)} piezas.`,
      products.length ? `- Ejemplos: ${products.slice(0, 5).map(p => `${p.name} (${Number(p.stock_total || 0)} pzs)`).join(" | ")}.` : "",
      "",
      "Para aplicarlo, abre acciones masivas y confirma el filtro manualmente."
    ].filter(Boolean).join("\n"),
    cards: [
      card("products", "Abrir acciones masivas", "Revisar filtro antes de modificar stock", "pos.html#bulk"),
      ...products.slice(0, 3).map(p => card("product", p.name, `${p.category_name || "Producto"} · stock ${Number(p.stock_total || 0)}`, `product.html?id=${encodeURIComponent(p.id)}`, p.id, { image_url: p.thumbnail }))
    ],
    suggestions: ["Stock categoria hombre", "Top productos semana", "Abrir productos filtrados"]
  };
}

async function salesStats(text = "") {
  const branchMatch = plain(text).match(/\bsucursal\s*(\d+)\b/);
  const branchId = branchMatch ? Number(branchMatch[1]) : null;
  const week = /\bsemana\b/i.test(plain(text));
  const dateWhere = week ? " AND YEARWEEK(o.created_at,3)=YEARWEEK(CURDATE(),3)" : "";
  const online = (await safeQuery(`SELECT COUNT(*) orders_count, COALESCE(SUM(COALESCE(paid_total,total,0)),0) total_sales FROM orders o WHERE o.branch_id IS NULL${dateWhere}`))[0] || {};
  const branchWhere = branchId ? `o.branch_id=:branchId${dateWhere}` : `o.branch_id IS NOT NULL${dateWhere}`;
  const branch = (await safeQuery(`SELECT COUNT(*) orders_count, COALESCE(SUM(COALESCE(paid_total,total,0)),0) total_sales FROM orders o WHERE ${branchWhere}`, { branchId }))[0] || {};
  const topProducts = await safeQuery(`
    SELECT p.id product_id, p.name product_name, COALESCE(SUM(oi.qty),0) pieces, COALESCE(SUM(oi.total_price),0) sales_total,
      (SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.sort_order, pi.id LIMIT 1) thumbnail
    FROM order_items oi
    INNER JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variations pv ON pv.id=oi.variation_id
    LEFT JOIN products p ON p.id=pv.product_id
    WHERE 1=1${dateWhere}
    GROUP BY p.id, p.name
    ORDER BY pieces DESC, sales_total DESC
    LIMIT 10
  `);
  return { branchId, week, online, branch, topProducts };
}

function historyText(context = {}) {
  return (Array.isArray(context.history) ? context.history : [])
    .slice(-8)
    .filter(m => String(m?.role || "").toLowerCase() === "user")
    .map(m => clean(m.content || m.text || ""))
    .filter(Boolean)
    .join(" ");
}

function wantsFollowUp(text = "") {
  const q = plain(text);
  return coreTokens(text).length <= 3 || /\b(tambien|tambien quiero|ahora|ese|esa|esos|esas|de esos|de esas|lo mismo|filtra|filtralo|rojo|roja|ropjo|azul|negro|blanco|manga|corta|larga)\b/.test(q);
}

function contextualQuestion(question = "", context = {}) {
  const remembered = historyText(context);
  if (!remembered || !wantsFollowUp(question)) return question;
  return `${remembered} ${question}`.slice(-MAX_TEXT);
}

function isAffirmative(text = "") {
  return /\b(si|sí|confirmo|dale|hazlo|guardar|guarda|ok|va|adelante)\b/i.test(plain(text));
}

function isNegative(text = "") {
  return /\b(no|cancelar|cancela|salir|cerrar|cierra|olvidalo|mejor no)\b/i.test(plain(text));
}

function wantsPaymentCreation(text = "") {
  const q = plain(text);
  return /\b(realiza|registrar|registra|crea|crear|agrega|agregar|hacer|haz|guarda|guardar)\b/.test(q)
    && /\b(pago|abono|ingreso)\b/.test(q);
}

function parseMoneyAmount(text = "") {
  const q = plain(text).replace(/,/g, "");
  const direct = q.match(/\$\s*([0-9]+(?:\.[0-9]{1,2})?)/);
  const labelled = q.match(/\b(?:monto|cantidad|importe|por|de)\s*\$?\s*([0-9]+(?:\.[0-9]{1,2})?)/);
  const match = direct || labelled;
  return match ? Number(match[1]) : 0;
}

function parsePaymentDraft(text = "", base = {}) {
  const original = clean(text);
  const q = plain(original);
  const amount = parseMoneyAmount(original);
  let name = base.name || "";
  const named = original.match(/\b(?:nombre|concepto)\s*[:=]?\s*(.+?)(?:\s+(?:monto|cantidad|importe|por|de)\s*\$?\s*[0-9]|$)/i);
  if (named) name = clean(named[1]);
  if (!name && amount) {
    name = clean(original
      .replace(/\$?\s*[0-9]+(?:[,.][0-9]{1,2})?/g, " ")
      .replace(/\b(realiza|registrar|registra|crea|crear|agrega|agregar|hacer|haz|guarda|guardar|un|una|pago|abono|ingreso|monto|cantidad|importe|por|de)\b/gi, " "));
  }
  const descriptionMatch = original.match(/\b(?:observacion|observaciones|descripcion|nota|notas)\s*[:=]?\s*(.+)$/i);
  const methodMatch = q.match(/\b(transferencia|efectivo|terminal|tarjeta|deposito|spei)\b/);
  return {
    ...base,
    name: clean(name || base.name || ""),
    amount: amount > 0 ? amount : Number(base.amount || 0),
    description: descriptionMatch ? clean(descriptionMatch[1]) : (base.description || null),
    payment_method: methodMatch ? methodMatch[1] : (base.payment_method || "transferencia"),
    payment_kind: base.payment_kind || "ordinary"
  };
}

async function defaultPaymentAccount() {
  const rows = await safeQuery(`
    SELECT id, name, bank_name
    FROM payment_accounts
    WHERE COALESCE(is_active,1)=1
    ORDER BY is_active DESC, id ASC
    LIMIT 1
  `);
  return rows[0] || null;
}

function missingPaymentFields(draft = {}) {
  const missing = [];
  if (!clean(draft.name)) missing.push("nombre");
  if (!(Number(draft.amount) > 0)) missing.push("monto");
  return missing;
}

async function handlePaymentFlow(question = "", context = {}) {
  const pending = context.pending_action || null;
  if (pending?.type === "confirm_create_payment") {
    if (isNegative(question)) {
      return { answer: "Listo, no registre el pago.", cards: [card("finance", "Abrir Finanzas", "Revisar pagos", "finanzas.html")], clear_pending: true };
    }
    if (!isAffirmative(question)) {
      return {
        answer: "Para guardar el pago responde si. Para cancelar responde no.",
        cards: [card("finance", "Abrir Finanzas", "Revisar antes de guardar", "finanzas.html")],
        pending_action: pending,
        suggestions: ["Si, guardar pago", "No, cancelar"]
      };
    }
    const payment = await createPayment(pending.data);
    return {
      answer: [
        "Pago registrado en finanzas.",
        `Nombre: ${payment.name}.`,
        `Monto: ${money(payment.amount)}.`,
        `Metodo: ${payment.payment_method || "transferencia"}.`
      ].join("\n"),
      cards: [card("finance", "Abrir Finanzas", "Ver pagos registrados", "finanzas.html")],
      clear_pending: true,
      suggestions: ["Pagos recientes", "Resumen de dinero", "Pedidos pendientes"]
    };
  }

  if (pending?.type === "payment_collect" || wantsPaymentCreation(question)) {
    if (isNegative(question)) return { answer: "Va, cancele el registro del pago.", clear_pending: true, suggestions: ["Pagos recientes", "Resumen de dinero"] };
    const draft = parsePaymentDraft(question, pending?.data || {});
    const missing = missingPaymentFields(draft);
    if (missing.length) {
      return {
        answer: [
          "Si, puedo preparar un pago en finanzas.",
          "",
          "Obligatorio:",
          "- nombre",
          "- monto",
          "",
          "Opcional: observaciones, metodo, fecha/hora y tipo. Si no los mandas uso transferencia, pago normal y la hora actual.",
          "",
          `Falta: ${missing.join(" y ")}.`
        ].join("\n"),
        pending_action: { type: "payment_collect", data: draft },
        suggestions: ["Nombre Pago normal monto 500", "Cancelar pago"]
      };
    }
    const account = await defaultPaymentAccount();
    if (!account) {
      return {
        answer: "No encontre una payment account activa para registrar el pago. Abre finanzas y crea o activa una cuenta primero.",
        cards: [card("finance", "Abrir Finanzas", "Payment accounts", "finanzas.html")],
        clear_pending: true
      };
    }
    const data = {
      payment_account_id: account.id,
      name: draft.name,
      amount: Number(draft.amount),
      description: draft.description || null,
      payment_method: draft.payment_method || "transferencia",
      payment_kind: draft.payment_kind || "ordinary"
    };
    return {
      answer: [
        "Tengo listo este pago para guardar:",
        `Nombre: ${data.name}.`,
        `Monto: ${money(data.amount)}.`,
        `Cuenta: ${account.name}${account.bank_name ? ` (${account.bank_name})` : ""}.`,
        `Metodo: ${data.payment_method}.`,
        "",
        "Responde si para guardarlo o no para cancelar."
      ].join("\n"),
      cards: [card("finance", "Abrir Finanzas", "Revisar pagos", "finanzas.html")],
      pending_action: { type: "confirm_create_payment", data },
      suggestions: ["Si, guardar pago", "No, cancelar"]
    };
  }

  return null;
}

export async function askAyAgent(message = "", context = {}) {
  const rawQuestion = clean(message).slice(0, MAX_TEXT);
  if (!rawQuestion) throw new Error("Escribe una pregunta para Ay.");

  const paymentFlow = await handlePaymentFlow(rawQuestion, context);
  if (paymentFlow) return paymentFlow;

  const question = contextualQuestion(rawQuestion, context);

  const intent = intentOf(question);
  const number = getMainNumber(question);
  const term = getSearchTerm(question);
  const tokens = coreTokens(question);
  const finalTerm = term || (number ? String(number) : "");

  if (wantsShippingGuide(question)) return shippingGuideAnswer();
  if (wantsCartAction(question)) return await cartActionAnswer(question);
  if (wantsDestructiveStock(question)) return await destructiveStockPreview(question);
  if (wantsStats(question)) {
    const stats = await salesStats(question);
    const onlineTotal = Number(stats.online.total_sales || 0);
    const branchTotal = Number(stats.branch.total_sales || 0);
    return {
      answer: [
        `Estadisticas de venta (${stats.week ? "esta semana" : "periodo completo"}):`,
        "",
        `Online: ${money(onlineTotal)} en ${Number(stats.online.orders_count || 0)} pedidos.`,
        `${stats.branchId ? `Sucursal ${stats.branchId}` : "Sucursales"}: ${money(branchTotal)} en ${Number(stats.branch.orders_count || 0)} pedidos.`,
        `Total combinado: ${money(onlineTotal + branchTotal)}.`,
        "",
        stats.topProducts.length ? `Top productos combinados:\n${stats.topProducts.map((p, i) => `${i + 1}. ${p.product_name || "Producto"} · ${Number(p.pieces || 0)} pzs · ${money(p.sales_total)}`).join("\n")}` : "Sin productos vendidos en ese filtro."
      ].join("\n"),
      cards: [
        card("stats", "Abrir estadisticas", "Dashboard general", "general-stats.html"),
        card("orders", "Pedidos POS", "Ver pedidos", "pos.html#orders"),
        ...stats.topProducts.slice(0, 3).map(p => card("product", p.product_name, `${Number(p.pieces || 0)} pzs · ${money(p.sales_total)}`, `product.html?id=${encodeURIComponent(p.product_id)}`, p.product_id, { image_url: p.thumbnail }))
      ],
      suggestions: ["Top 10 productos esta semana", "Venta sucursal 1 esta semana", "Pedidos sucursal esta semana"]
    };
  }

  if (wantsStock(question)) {
    const [stock, categories, products] = await Promise.all([
      productStockSummary(question),
      productStockByCategory(question),
      searchProducts(finalTerm || tokens.join(" "), intent === "products" ? number : null)
    ]);
    const hasFilter = coreTokens(question).length > 0;
    const scope = hasFilter ? `para "${coreTokens(question).slice(0, 6).join(" ")}"` : "en toda la plataforma";
    const lines = [
      `Stock ${scope}: ${Number(stock.stock_total || 0)} piezas en ${Number(stock.products_count || 0)} productos y ${Number(stock.variants_count || 0)} variaciones.`,
      categories.length ? `Desglose principal: ${categories.slice(0, 5).map(c => `${c.category_name}${c.subcategory_name && c.subcategory_name !== "Sin subcategoria" ? ` / ${c.subcategory_name}` : ""}: ${Number(c.stock_total || 0)} pzs`).join(" | ")}.` : "",
      products.length ? `Productos encontrados: ${products.slice(0, 4).map(p => `${p.name} (${Number(p.stock_total || 0)} pzs)`).join(" | ")}.` : ""
    ].filter(Boolean);
    return {
      answer: lines.join("\n"),
      cards: [
        card("product-list", "Abrir listado filtrado", `${tokens.slice(0, 6).join(" ") || "Productos"} · ${Number(stock.stock_total || 0)} pzs`, "pos.html#products", null, { search: finalTerm || tokens.join(" ") }),
        ...products.slice(0, 4).map(p => card("product", p.name, `${p.category_name || "Producto"} · stock ${Number(p.stock_total || 0)}`, `product.html?id=${encodeURIComponent(p.id)}`, p.id, { image_url: p.thumbnail }))
      ],
      suggestions: ["Stock total", "Productos Chicago Bulls", "Pedidos con saldo pendiente"]
    };
  }

  if (wantsPendingMoney(question)) {
    const pendingTerm = meaningfulPendingTerm(question);
    const [pending, orders] = await Promise.all([
      pendingOrdersSummary(pendingTerm),
      number ? searchOrders(String(number), number) : recentPendingOrders(pendingTerm)
    ]);
    return {
      answer: [
        `Saldo pendiente encontrado: ${money(pending.total_pending)} en ${Number(pending.orders_count || 0)} pedidos.`,
        `Total vendido de esos pedidos: ${money(pending.total_ordered)}; pagado: ${money(pending.total_paid)}.`,
        orders.length ? `Pedidos relevantes: ${orders.slice(0, 5).map(o => `#${o.id} ${o.customer_name || "sin cliente"} · falta ${money(Math.max(0, Number(o.total || 0) - Number(o.paid_total || 0)))}`).join(" | ")}.` : ""
      ].filter(Boolean).join("\n"),
      cards: [
        card("orders", "Abrir pedidos", "Pedidos y saldos", "pos.html#orders"),
        card("finance", "Abrir finanzas", "Pagos, gastos y cuentas", "finanzas.html"),
        ...orders.slice(0, 3).map(o => card("order", `Pedido #${o.id}`, `${o.customer_name || "Cliente"} · ${money(o.total)} · ${o.status || ""}`, "pos.html#orders", o.id))
      ],
      suggestions: ["Dinero cobrado", "Pagos recientes", "Stock total"]
    };
  }

  if (intent === "orders" && number) {
    const order = await getOrderDetail(number);
    if (order) {
      return {
        answer: answerOrder(order),
        cards: [
          card("order", `Pedido #${order.id}`, `${order.customer_name || "Cliente"} · ${money(order.total)} · ${order.status || ""}`, "pos.html#orders", order.id),
          order.customer_id ? card("customer", order.customer_name || "Cliente", order.customer_phone || "Abrir clientes", "pos.html#customers", order.customer_id) : null,
          order.payment_account_id ? card("account", order.payment_account_name || "Cuenta", order.payment_bank_name || "Abrir finanzas", "finanzas.html", order.payment_account_id) : null
        ].filter(Boolean),
        suggestions: ["Ver pagos recientes", "Buscar otro pedido", "Resumen de dinero"]
      };
    }
  }

  if (intent === "finance") {
    const [snap, accounts, payments, expenses] = await Promise.all([
      platformSnapshot(),
      searchAccounts(finalTerm),
      recentPayments(term),
      recentExpenses(term)
    ]);
    const net = Number(snap.payments.total_payments || 0) - Number(snap.expenses.total_expenses || 0);
    const lines = [
      `En finanzas tengo pagos registrados por ${money(snap.payments.total_payments)} y gastos por ${money(snap.expenses.total_expenses)}. Saldo neto estimado: ${money(net)}.`,
      `Pedidos: vendido ${money(snap.orders.total_ordered)}, cobrado ${money(snap.orders.total_paid)}, pendiente ${money(snap.orders.total_pending)}.`,
      accounts.length ? `Cuentas relevantes: ${accounts.slice(0, 3).map(a => a.name).join(", ")}.` : "No encontre cuentas con ese filtro.",
      payments.length ? `Ultimos pagos: ${payments.slice(0, 3).map(p => `${p.name || "Pago"} ${money(p.amount)} en ${p.account_name || "cuenta"}`).join(" | ")}.` : "",
      expenses.length ? `Ultimos gastos: ${expenses.slice(0, 3).map(e => `${e.name || "Gasto"} ${money(e.amount)} en ${e.account_name || "cuenta"}`).join(" | ")}.` : ""
    ].filter(Boolean);
    return {
      answer: lines.join("\n"),
      cards: [
        card("finance", "Abrir Finanzas", "Payment accounts, pagos, gastos y cortes", "finanzas.html"),
        ...accounts.slice(0, 3).map(a => card("account", a.name, `${a.bank_name || "Cuenta"} · ${Number(a.is_credit) ? "Credito" : "Debito"}`, "finanzas.html", a.id))
      ],
      suggestions: ["Cuentas activas", "Pagos recientes", "Pedidos con saldo pendiente"]
    };
  }

  const [orders, products, customers, accounts] = await Promise.all([
    intent === "products" || intent === "customers" || intent === "accounts" ? [] : searchOrders(finalTerm, intent === "orders" ? number : null),
    intent === "orders" || intent === "customers" || intent === "accounts" ? [] : searchProducts(finalTerm, intent === "products" ? number : null),
    intent === "orders" || intent === "products" || intent === "accounts" ? [] : searchCustomers(finalTerm, intent === "customers" ? number : null),
    intent === "orders" || intent === "products" || intent === "customers" ? [] : searchAccounts(finalTerm, intent === "accounts" ? number : null)
  ]);

  if (intent === "snapshot" || (!orders.length && !products.length && !customers.length && !accounts.length && !finalTerm)) {
    const snap = await platformSnapshot();
    return {
      answer: [
        `Resumen actual: ${Number(snap.orders.orders_count || 0)} pedidos, ${Number(snap.products.products_count || 0)} productos y ${Number(snap.products.stock_total || 0)} piezas en stock.`,
        `Ventas totales ${money(snap.orders.total_ordered)}, cobrado ${money(snap.orders.total_paid)}, pendiente ${money(snap.orders.total_pending)}.`,
        `Finanzas: ${Number(snap.accounts.active_accounts || 0)} cuentas activas de ${Number(snap.accounts.accounts_count || 0)} registradas. Pagos ${money(snap.payments.total_payments)}, gastos ${money(snap.expenses.total_expenses)}.`
      ].join("\n"),
      cards: [
        card("orders", "Pedidos", "Abrir vista de pedidos", "pos.html#orders"),
        card("products", "Productos", "Abrir inventario/productos", "pos.html#products"),
        card("finance", "Finanzas", "Abrir cuentas y pagos", "finanzas.html")
      ],
      suggestions: ["Pedido #367", "Dinero pendiente", "Buscar producto por SKU"]
    };
  }

  const chunks = [];
  if (orders.length) chunks.push(`Pedidos encontrados:\n${orders.slice(0, 5).map(o => `- #${o.id} · ${o.customer_name || "sin cliente"} · ${money(o.total)} · ${o.status || "sin estado"}`).join("\n")}`);
  if (products.length) chunks.push(`Productos encontrados:\n${products.slice(0, 5).map(p => {
    const price = Number(p.min_price || 0) === Number(p.max_price || 0) ? money(p.min_price || p.base_price) : `${money(p.min_price)} - ${money(p.max_price)}`;
    return `- ${p.name || "Producto"} · stock ${Number(p.stock_total || 0)} pzs · ${price}`;
  }).join("\n")}`);
  if (customers.length) chunks.push(`Clientes encontrados:\n${customers.slice(0, 5).map(c => `- ${answerCustomer(c)}`).join("\n")}`);
  if (accounts.length) chunks.push(`Cuentas encontradas:\n${accounts.slice(0, 5).map(a => `- ${answerAccount(a)}`).join("\n")}`);

  return {
    answer: chunks.length
      ? chunks.join("\n")
      : `No encontre coincidencias claras para "${question}". Prueba con numero de pedido, SKU, nombre de cliente, cuenta o una pregunta de finanzas.`,
    cards: [
      ...(products.length ? [card("product-list", "Abrir listado filtrado", `${finalTerm || tokens.slice(0, 6).join(" ") || "Productos"}`, "pos.html#products", null, { search: finalTerm || tokens.join(" ") })] : []),
      ...orders.slice(0, 3).map(o => card("order", `Pedido #${o.id}`, `${o.customer_name || "Cliente"} · ${money(o.total)} · ${o.status || ""}`, "pos.html#orders", o.id)),
      ...products.slice(0, 3).map(p => card("product", p.name, `${p.category_name || "Producto"} · stock ${Number(p.stock_total || 0)}`, `product.html?id=${encodeURIComponent(p.id)}`, p.id, { image_url: p.thumbnail })),
      ...customers.slice(0, 3).map(c => card("customer", c.name, `${c.phone || "Sin telefono"} · ${Number(c.orders_count || 0)} pedidos`, "pos.html#customers", c.id)),
      ...accounts.slice(0, 3).map(a => card("account", a.name, `${a.bank_name || "Cuenta"} · ${Number(a.is_credit) ? "Credito" : "Debito"}`, "finanzas.html", a.id))
    ],
    suggestions: ["Resumen de plataforma", "Pagos recientes", "Pedidos pendientes"]
  };
}
