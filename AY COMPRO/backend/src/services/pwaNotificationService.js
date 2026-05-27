import webPush from 'web-push';
import { pool, query } from '../db.js';

const LOW_CAP_THRESHOLD = Number(process.env.PWA_LOW_CAP_THRESHOLD || 30);
const PUSH_ENABLED = String(process.env.PUSH_NOTIFICATIONS_ENABLED || process.env.PWA_PUSH_ENABLED || 'false').toLowerCase() === 'true';
const VAPID_PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || '').trim();
const VAPID_PRIVATE_KEY = String(process.env.VAPID_PRIVATE_KEY || '').trim();
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || `mailto:${process.env.SMTP_FROM || process.env.SMTP_USER || 'mailer@aycompro.com.mx'}`).trim();
const PUBLIC_URL = String(process.env.APP_PUBLIC_URL || process.env.PUBLIC_URL || '').replace(/\/$/, '');

let webPushReady = false;
if (PUSH_ENABLED && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    webPush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    webPushReady = true;
  } catch (err) {
    console.warn('[PWA Notifications] No se pudo configurar VAPID:', err.message);
  }
}



function money(v){
  return Number(v || 0).toLocaleString('es-MX', { style:'currency', currency:'MXN' });
}
function humanStatus(v=''){
  const raw = String(v || '').trim().toUpperCase().replace(/_/g,' ');
  const map = {
    PENDIENTE:'Pendiente', CONFIRMADO:'Confirmado', PROCESANDO:'Procesando', PROCESO:'Proceso',
    EN_CAMINO:'En camino', ENTREGADO:'Entregado', PAGADO:'Pagado', CANCELADO:'Cancelado',
    DEVUELTO:'Devuelto', TERMINADO:'Terminado', TERMINADA:'Terminada', PAUSADO:'Pausado',
    SHOPIFY:'Shopify'
  };
  return map[String(v||'').trim().toUpperCase()] || raw.toLowerCase().replace(/\b\w/g, c=>c.toUpperCase()) || 'Actualizado';
}
function statusColor(status=''){
  const s=String(status||'').toUpperCase();
  if(['PAGADO','ENTREGADO','TERMINADO','TERMINADA','COMPLETADO','COMPLETADA'].includes(s)) return '#16a34a';
  if(['CANCELADO','DEVUELTO','MERMA','MERMADO'].includes(s)) return '#dc2626';
  if(['PROCESO','PROCESANDO','EN_CAMINO'].includes(s)) return '#2563eb';
  if(['PAUSADO','PENDIENTE','SHOPIFY'].includes(s)) return '#f59e0b';
  return '#0b1c72';
}
function svgDataUri(svg){
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
function statusImage(status=''){
  const label = humanStatus(status).slice(0, 26);
  const color = statusColor(status);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480" viewBox="0 0 900 480"><rect width="900" height="480" rx="54" fill="#ffffff"/><rect x="34" y="34" width="832" height="412" rx="42" fill="${color}"/><text x="450" y="215" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="54" fill="#ffffff" font-weight="900">ESTADO</text><text x="450" y="305" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="76" fill="#ffffff" font-weight="900">${label.replace(/[&<>"]/g,'')}</text></svg>`;
  return svgDataUri(svg);
}
function eventArea(event={}){
  return event.area || event.permission_area || (String(event.type||'').includes('FINANCE') ? 'finance' : String(event.type||'').includes('FACTORY') || String(event.type||'').includes('CAP') || String(event.type||'').includes('WASTE') || String(event.type||'').includes('PRODUCTION') ? 'factory' : 'pos');
}
function permissionAllowedForArea(area, permissions=[], role=''){
  const p = new Set((permissions || []).map(x=>String(x||'').trim().toLowerCase()).filter(Boolean));
  const r = String(role||'').toLowerCase();
  const legacyAdmin = !p.size && /(admin|dueñ|owner|super)/.test(r);
  if(legacyAdmin) return true;
  if(area === 'all') return true;
  if(area === 'finance') return p.has('notifications_finance') || p.has('finance_statistics') || p.has('finanzas') || p.has('finance') || p.has('finance_accounts') || p.has('finanzas_movil') || p.has('finance_mobile');
  if(area === 'factory') return p.has('notifications_factory') || p.has('fabrica_movil') || p.has('factory_mobile') || p.has('factory') || p.has('fabrica') || p.has('bordado') || p.has('costura');
  if(area === 'pos') return p.has('notifications_pos') || p.has('pos_movil') || p.has('pos_mobile') || p.has('pos') || p.has('orders') || p.has('costura');
  return true;
}

function absUrl(url = '') {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:')) return raw;
  if (!PUBLIC_URL) return raw;
  return `${PUBLIC_URL}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function safeJson(value) {
  try { return JSON.stringify(value || {}); } catch { return '{}'; }
}

async function safeQuery(sql, params = {}) {
  try { return await query(sql, params); }
  catch (err) {
    console.warn('[PWA Notifications] Consulta omitida:', err.message);
    return [];
  }
}

export function getPwaNotificationConfig() {
  return {
    enabled: true,
    browser_notifications: true,
    web_push_enabled: Boolean(webPushReady),
    vapid_public_key: webPushReady ? VAPID_PUBLIC_KEY : '',
    low_cap_threshold: LOW_CAP_THRESHOLD,
    poll_interval_ms: Number(process.env.PWA_NOTIFICATION_POLL_MS || 45000)
  };
}

export async function ensurePwaNotificationTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pwa_push_subscriptions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NULL,
      endpoint TEXT NOT NULL,
      endpoint_hash VARCHAR(80) NOT NULL UNIQUE,
      p256dh TEXT NULL,
      auth TEXT NULL,
      user_agent TEXT NULL,
      platform VARCHAR(80) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      last_seen_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_pwa_push_user (user_id),
      INDEX idx_pwa_push_active (is_active)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pwa_notification_sent (
      id INT AUTO_INCREMENT PRIMARY KEY,
      event_key VARCHAR(220) NOT NULL UNIQUE,
      event_type VARCHAR(80) NOT NULL,
      title VARCHAR(220) NOT NULL,
      body TEXT NULL,
      payload_json LONGTEXT NULL,
      sent_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_pwa_notification_type (event_type),
      INDEX idx_pwa_notification_created (created_at)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pwa_notification_attempt_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      event_key VARCHAR(220) NOT NULL,
      event_type VARCHAR(80) NOT NULL,
      title VARCHAR(220) NULL,
      attempted_count INT NOT NULL DEFAULT 0,
      sent_count INT NOT NULL DEFAULT 0,
      failed_count INT NOT NULL DEFAULT 0,
      reason VARCHAR(120) NULL,
      error_text TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_pwa_attempt_event (event_key),
      INDEX idx_pwa_attempt_created (created_at)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pwa_notification_entity_state (
      entity_key VARCHAR(160) NOT NULL PRIMARY KEY,
      entity_type VARCHAR(80) NOT NULL,
      entity_id VARCHAR(80) NOT NULL,
      state_value VARCHAR(160) NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_pwa_entity_type (entity_type)
    )
  `);
}

export async function savePushSubscription({ userId = null, subscription = {}, userAgent = '', platform = '' }) {
  const endpoint = String(subscription?.endpoint || '').trim();
  const p256dh = String(subscription?.keys?.p256dh || '').trim();
  const auth = String(subscription?.keys?.auth || '').trim();
  if (!endpoint) throw new Error('Endpoint de notificación requerido.');

  const crypto = await import('crypto');
  const endpointHash = crypto.createHash('sha256').update(endpoint).digest('hex');

  await pool.query(`
    INSERT INTO pwa_push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth, user_agent, platform, is_active, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW())
    ON DUPLICATE KEY UPDATE
      user_id=VALUES(user_id), p256dh=VALUES(p256dh), auth=VALUES(auth), user_agent=VALUES(user_agent), platform=VALUES(platform), is_active=1, last_seen_at=NOW(), updated_at=CURRENT_TIMESTAMP
  `, [userId || null, endpoint, endpointHash, p256dh || null, auth || null, String(userAgent || '').slice(0, 1000), String(platform || '').slice(0, 80)]);

  return { ok: true, web_push_enabled: Boolean(webPushReady) };
}

export async function removePushSubscription(endpoint = '') {
  const raw = String(endpoint || '').trim();
  if (!raw) return { ok: true };
  const crypto = await import('crypto');
  const endpointHash = crypto.createHash('sha256').update(raw).digest('hex');
  await pool.query(`UPDATE pwa_push_subscriptions SET is_active=0, updated_at=CURRENT_TIMESTAMP WHERE endpoint_hash=?`, [endpointHash]);
  return { ok: true };
}

export async function getNotificationSnapshot() {
  const orders = await safeQuery(`
    SELECT
      o.id,
      o.status,
      o.order_type,
      o.total,
      o.created_at,
      o.updated_at,
      c.name AS customer_name,
      o.shopify_order_id,
      o.shopify_order_number,
      o.shopify_order_name,
      (
        SELECT pi.image_url
        FROM order_items oi
        LEFT JOIN product_variations pv ON pv.id=oi.variation_id
        LEFT JOIN product_images pi ON pi.product_id=pv.product_id
        WHERE oi.order_id=o.id AND pi.image_url IS NOT NULL
        ORDER BY pi.sort_order ASC, pi.id ASC
        LIMIT 1
      ) AS image_url
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    WHERE o.created_at >= DATE_SUB(NOW(), INTERVAL 3 DAY)
       OR o.updated_at >= DATE_SUB(NOW(), INTERVAL 3 DAY)
    ORDER BY GREATEST(COALESCE(o.updated_at,o.created_at), o.created_at) DESC
    LIMIT 80
  `);

  const factoryOrders = await safeQuery(`
    SELECT
      id,
      status,
      customer_name,
      order_sku,
      cap_name,
      global_cap_name,
      global_cap_sku,
      design_name,
      source_product_name,
      total_pieces,
      assigned_qty,
      COALESCE((SELECT fos.section_photo_url FROM factory_order_sections fos WHERE fos.factory_order_id=factory_orders.id AND fos.section_photo_url IS NOT NULL AND fos.section_photo_url<>'' ORDER BY fos.section_order ASC, fos.id ASC LIMIT 1), image_file_url) AS image_file_url,
      created_at,
      updated_at
    FROM factory_orders
    WHERE created_at >= DATE_SUB(NOW(), INTERVAL 3 DAY)
       OR updated_at >= DATE_SUB(NOW(), INTERVAL 3 DAY)
    ORDER BY GREATEST(COALESCE(updated_at,created_at), created_at) DESC
    LIMIT 80
  `);

  const lowCaps = await safeQuery(`
    SELECT id, name, sku, current_qty, photo_url, updated_at
    FROM factory_caps
    WHERE COALESCE(is_active,1)=1 AND COALESCE(current_qty,0) < :threshold
    ORDER BY COALESCE(current_qty,0) ASC, updated_at DESC
    LIMIT 60
  `, { threshold: LOW_CAP_THRESHOLD });

  return {
    server_time: new Date().toISOString(),
    low_cap_threshold: LOW_CAP_THRESHOLD,
    orders: orders.map(row => ({ ...row, image_url: absUrl(row.image_url) })),
    factory_orders: factoryOrders.map(row => ({ ...row, image_file_url: absUrl(row.image_file_url) })),
    low_caps: lowCaps.map(row => ({ ...row, photo_url: absUrl(row.photo_url) }))
  };
}

function orderEvent(row = {}) {
  const isShopify = String(row.status || '').toUpperCase() === 'SHOPIFY' || row.shopify_order_id || row.shopify_order_name;
  const label = isShopify ? 'SHOPIFY' : 'POS';
  const orderName = row.shopify_order_name || row.shopify_order_number || `#${row.id}`;
  return {
    key: `${isShopify ? 'shopify' : 'pos'}-order-new-${row.id}`,
    type: isShopify ? 'SHOPIFY_ORDER_NEW' : 'POS_ORDER_NEW',
    title: `${label} · Pedido ${orderName}`,
    body: `${row.customer_name || 'Cliente sin nombre'} · Total $${Number(row.total || 0).toLocaleString('es-MX')}`,
    icon: absUrl(row.image_url) || absUrl('/assets/app-icon-192.png'),
    image: absUrl(row.image_url),
    url: '/phone-pos.html',
    tag: `${isShopify ? 'shopify' : 'pos'}-order-${row.id}`,
    data: { order_id: row.id, status: row.status, kind: isShopify ? 'shopify' : 'pos' },
    area: 'pos'
  };
}

function factoryOrderEvent(row = {}) {
  const titleName = row.order_sku || row.design_name || `#${row.id}`;
  const cap = row.global_cap_name || row.cap_name || row.source_product_name || 'Sin gorra';
  return {
    key: `factory-order-new-${row.id}`,
    type: 'FACTORY_ORDER_NEW',
    title: 'Fábrica pedidos',
    body: `El pedido ${titleName} de ${cap} fue creado listo para trabajar!`,
    icon: absUrl(row.image_file_url) || absUrl('/assets/app-icon-192.png'),
    image: absUrl(row.image_file_url),
    url: '/phone-factory.html',
    tag: `factory-order-${row.id}`,
    data: { factory_order_id: row.id, status: row.status, kind: 'factory' },
    area: 'factory'
  };
}

function statusEvent(kind, row = {}, previous = '') {
  const isFactory = kind === 'factory';
  const isShopify = !isFactory && (String(row.status || '').toUpperCase() === 'SHOPIFY' || row.shopify_order_id || row.shopify_order_name);
  const prefix = isFactory ? 'FÁBRICA' : (isShopify ? 'SHOPIFY' : 'POS');
  const idLabel = isFactory ? (row.order_sku || `#${row.id}`) : (row.shopify_order_name || row.shopify_order_number || `#${row.id}`);
  const status = String(row.status || '').toUpperCase();
  const customer = row.customer_name || 'Cliente sin nombre';
  const prettyStatus = humanStatus(status);
  const image = statusImage(status);
  return {
    key: `${kind}-status-${row.id}-${String(previous || '').toUpperCase()}-${status}`,
    type: isFactory ? 'FACTORY_STATUS_CHANGED' : 'ORDER_STATUS_CHANGED',
    title: `${prefix} · Estado actualizado`,
    body: `Pedido ${idLabel} del cliente ${customer} está ahora en estado ${prettyStatus}`,
    icon: image,
    image,
    url: isFactory ? '/phone-factory.html' : '/phone-pos.html',
    tag: `${kind}-status-${row.id}`,
    data: { id: row.id, status, previous, kind },
    area: isFactory ? 'factory' : 'pos'
  };
}

function lowCapEvent(row = {}) {
  const qty = Number(row.current_qty || 0);
  return {
    key: `cap-low-${row.id}-${new Date().toISOString().slice(0,10)}`,
    type: 'LOW_CAP_STOCK',
    title: 'INVENTARIO · Gorra baja',
    body: `${row.name || row.sku || 'Gorra'} tiene ${qty} gorras. Mínimo sugerido: ${LOW_CAP_THRESHOLD}.`,
    icon: absUrl(row.photo_url) || absUrl('/assets/app-icon-192.png'),
    image: absUrl(row.photo_url),
    url: '/phone-factory.html',
    tag: `low-cap-${row.id}`,
    data: { cap_id: row.id, qty, kind: 'low_cap' },
    area: 'factory'
  };
}

async function getFactoryOrderForNotification(orderId) {
  const rows = await safeQuery(`
    SELECT
      id, status, customer_name, order_sku, cap_name, global_cap_name,
      global_cap_sku, design_name, source_product_name, total_pieces,
      assigned_qty, COALESCE((SELECT fos.section_photo_url FROM factory_order_sections fos WHERE fos.factory_order_id=factory_orders.id AND fos.section_photo_url IS NOT NULL AND fos.section_photo_url<>'' ORDER BY fos.section_order ASC, fos.id ASC LIMIT 1), image_file_url) AS image_file_url, created_at, updated_at
    FROM factory_orders
    WHERE id=:orderId
    LIMIT 1
  `, { orderId });
  const row = rows[0] || null;
  return row ? { ...row, image_file_url: absUrl(row.image_file_url) } : null;
}


async function getOrderForNotification(orderId) {
  const rows = await safeQuery(`
    SELECT
      o.id,
      o.status,
      o.order_type,
      o.total,
      o.created_at,
      o.updated_at,
      c.name AS customer_name,
      o.shopify_order_id,
      o.shopify_order_number,
      o.shopify_order_name,
      (
        SELECT pi.image_url
        FROM order_items oi
        LEFT JOIN product_variations pv ON pv.id=oi.variation_id
        LEFT JOIN product_images pi ON pi.product_id=pv.product_id
        WHERE oi.order_id=o.id AND pi.image_url IS NOT NULL
        ORDER BY pi.sort_order ASC, pi.id ASC
        LIMIT 1
      ) AS image_url
    FROM orders o
    LEFT JOIN customers c ON c.id=o.customer_id
    WHERE o.id=:orderId
    LIMIT 1
  `, { orderId });
  const row = rows[0] || null;
  return row ? { ...row, image_url: absUrl(row.image_url) } : null;
}

export async function notifyOrderCreated(orderId) {
  await ensurePwaNotificationTables();
  const row = await getOrderForNotification(orderId);
  if (!row) return { ok: false, error: 'Pedido POS no encontrado para notificar.' };

  const result = await sendOnce(orderEvent(row));

  // Guardamos estado inicial para que después sí detecte cambios reales.
  const current = String(row.status || '').toUpperCase();
  if (current) {
    await getPreviousState(`order:${row.id}`, 'order', row.id, current);
  }

  return { ok: true, event: isShopifyOrderForNotify(row) ? 'SHOPIFY_ORDER_NEW' : 'POS_ORDER_NEW', order_id: row.id, ...result };
}

function isShopifyOrderForNotify(row = {}) {
  return String(row.status || '').toUpperCase() === 'SHOPIFY' || row.shopify_order_id || row.shopify_order_name;
}

export async function notifyOrderStatusChanged(orderId, previousStatus = '') {
  await ensurePwaNotificationTables();
  const row = await getOrderForNotification(orderId);
  if (!row) return { ok: false, error: 'Pedido POS no encontrado para notificar cambio de estado.' };

  const current = String(row.status || '').toUpperCase();
  const previous = String(previousStatus || '').toUpperCase();

  // Actualizamos la tabla espejo para que el escaneo posterior no genere duplicado.
  if (current) {
    await getPreviousState(`order:${row.id}`, 'order', row.id, current);
  }

  if (!current || !previous || current === previous) {
    return { ok: true, skipped: true, reason: 'Sin cambio real de estado.', order_id: row.id, status: current, previous };
  }

  // Llave estable: un cambio de estado por pedido/estado. Así no se repite por scans.
  const event = statusEvent('order', row, previous);
  event.key = `order-status-${row.id}-${previous}-${current}`;
  const result = await sendOnce(event);
  return { ok: true, event: 'ORDER_STATUS_CHANGED', order_id: row.id, status: current, previous, ...result };
}

export async function notifyFactoryOrderCreated(orderId) {
  await ensurePwaNotificationTables();
  const row = await getFactoryOrderForNotification(orderId);
  if (!row) return { ok: false, error: 'Pedido de fábrica no encontrado para notificar.' };
  const result = await sendOnce(factoryOrderEvent(row));

  // Guardamos el estado inicial para que después sí detecte cambios de estado,
  // pero sin generar una notificación de cambio al momento de crear.
  const current = String(row.status || '').toUpperCase();
  if (current) {
    await getPreviousState(`factory:${row.id}`, 'factory', row.id, current);
  }

  return { ok: true, event: 'FACTORY_ORDER_NEW', order_id: row.id, ...result };
}


export async function notifyFactoryOrderStatusChanged(orderId, previousStatus = '') {
  await ensurePwaNotificationTables();
  const row = await getFactoryOrderForNotification(orderId);
  if (!row) return { ok: false, error: 'Pedido de fábrica no encontrado para notificar cambio de estado.' };

  const current = String(row.status || '').toUpperCase();
  const previous = String(previousStatus || '').toUpperCase();

  if (current) {
    await getPreviousState(`factory:${row.id}`, 'factory', row.id, current);
  }

  if (!current || !previous || current === previous) {
    return { ok: true, skipped: true, reason: 'Sin cambio real de estado.', order_id: row.id, status: current, previous };
  }

  const event = statusEvent('factory', row, previous);
  event.key = `factory-status-${row.id}-${previous}-${current}`;
  const result = await sendOnce(event);
  return { ok: true, event: 'FACTORY_STATUS_CHANGED', order_id: row.id, status: current, previous, ...result };
}

export async function getPwaNotificationDiagnostics() {
  await ensurePwaNotificationTables();
  const subs = await safeQuery(`SELECT COUNT(*) AS total, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) AS active FROM pwa_push_subscriptions`);
  const sent = await safeQuery(`SELECT COUNT(*) AS total FROM pwa_notification_sent`);
  const recentSubs = await safeQuery(`SELECT id, platform, is_active, last_seen_at, created_at, LEFT(endpoint_hash,12) AS endpoint_hash FROM pwa_push_subscriptions ORDER BY updated_at DESC LIMIT 10`);
  const recentAttempts = await safeQuery(`SELECT event_key, event_type, attempted_count, sent_count, failed_count, reason, error_text, created_at FROM pwa_notification_attempt_log ORDER BY created_at DESC LIMIT 15`);
  return {
    ok: true,
    push_enabled_env: PUSH_ENABLED,
    web_push_ready: Boolean(webPushReady),
    has_vapid_public_key: Boolean(VAPID_PUBLIC_KEY),
    has_vapid_private_key: Boolean(VAPID_PRIVATE_KEY),
    subscriptions_total: Number(subs[0]?.total || 0),
    subscriptions_active: Number(subs[0]?.active || 0),
    recent_subscriptions: recentSubs,
    recent_attempts: recentAttempts,
    sent_events_total: Number(sent[0]?.total || 0),
    low_cap_threshold: LOW_CAP_THRESHOLD,
    public_url: PUBLIC_URL
  };
}

async function hasEventBeenSent(key) {
  const rows = await query(`SELECT id FROM pwa_notification_sent WHERE event_key=:key AND sent_count > 0 LIMIT 1`, { key });
  return Boolean(rows.length);
}

async function markEventSent(event, sentCount = 0) {
  await pool.query(`
    INSERT INTO pwa_notification_sent (event_key, event_type, title, body, payload_json, sent_count)
    VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE sent_count=GREATEST(sent_count, VALUES(sent_count)), payload_json=VALUES(payload_json)
  `, [event.key, event.type, event.title, event.body || '', safeJson(event), sentCount]);
}

async function markEventPending(event) {
  await pool.query(`
    INSERT INTO pwa_notification_sent (event_key, event_type, title, body, payload_json, sent_count)
    VALUES (?, ?, ?, ?, ?, 0)
    ON DUPLICATE KEY UPDATE payload_json=VALUES(payload_json)
  `, [event.key, event.type, event.title, event.body || '', safeJson(event)]);
}

async function logPushAttempt(event, result = {}) {
  try {
    await pool.query(`
      INSERT INTO pwa_notification_attempt_log
        (event_key, event_type, title, attempted_count, sent_count, failed_count, reason, error_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      event.key,
      event.type,
      String(event.title || '').slice(0, 220),
      Number(result.attempted || 0),
      Number(result.sent || 0),
      Number(result.failed || 0),
      String(result.reason || '').slice(0, 120),
      Array.isArray(result.errors) ? result.errors.slice(0, 5).join(' | ').slice(0, 2000) : String(result.error || '').slice(0, 2000)
    ]);
  } catch (err) {
    console.warn('[PWA Notifications] No se pudo registrar intento:', err.message);
  }
}

async function getPreviousState(entityKey, type, id, currentValue) {
  const rows = await query(`SELECT state_value FROM pwa_notification_entity_state WHERE entity_key=:entityKey LIMIT 1`, { entityKey });
  const previous = rows[0]?.state_value || '';
  await pool.query(`
    INSERT INTO pwa_notification_entity_state (entity_key, entity_type, entity_id, state_value)
    VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE state_value=VALUES(state_value), updated_at=CURRENT_TIMESTAMP
  `, [entityKey, type, String(id), currentValue]);
  return previous;
}

async function sendPushEvent(event) {
  if (!webPushReady) return { sent: 0, attempted: 0, failed: 0, reason: 'web_push_not_ready' };
  const allRows = await query(`
    SELECT s.*, u.role, GROUP_CONCAT(p.permission_key) AS permissions
    FROM pwa_push_subscriptions s
    LEFT JOIN app_users u ON u.id=s.user_id
    LEFT JOIN user_permissions p ON p.user_id=s.user_id AND COALESCE(p.can_access,1)=1
    WHERE s.is_active=1
    GROUP BY s.id
  `);
  const area = eventArea(event);
  const rows = allRows.filter(row => permissionAllowedForArea(area, String(row.permissions || '').split(',').filter(Boolean), row.role));
  if (!allRows.length) return { sent: 0, attempted: 0, failed: 0, reason: 'no_active_subscriptions' };
  if (!rows.length) return { sent: 0, attempted: 0, failed: 0, reason: `no_subscriptions_allowed_for_${area}` };
  let sent = 0;
  let failed = 0;
  const errors = [];
  for (const row of rows) {
    const subscription = {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh || '', auth: row.auth || '' }
    };
    try {
      await webPush.sendNotification(subscription, safeJson(event));
      sent += 1;
    } catch (err) {
      failed += 1;
      const status = Number(err?.statusCode || 0);
      const msg = `${status || 'ERR'} ${err?.message || 'push_failed'}`;
      errors.push(msg);
      if ([404, 410].includes(status)) {
        await pool.query(`UPDATE pwa_push_subscriptions SET is_active=0 WHERE id=?`, [row.id]);
      } else {
        console.warn('[PWA Notifications] Error enviando push:', msg);
      }
    }
  }
  return {
    sent,
    attempted: rows.length,
    failed,
    reason: sent > 0 ? 'delivered' : (errors[0] || 'all_failed'),
    errors
  };
}

async function sendOnce(event) {
  if (await hasEventBeenSent(event.key)) return { skipped: true, delivered: true, reason: 'already_delivered' };
  const result = await sendPushEvent(event);

  // Si no se entrega, queda en la tabla como PENDIENTE (sent_count=0).
  // Como hasEventBeenSent solo cuenta sent_count>0, el scanner de Railway lo reintenta.
  if (result.sent > 0) {
    await markEventSent(event, result.sent);
  } else {
    await markEventPending(event);
  }
  await logPushAttempt(event, result);

  return { ...result, delivered: result.sent > 0, kept_pending: result.sent <= 0 };
}


async function getFactoryWeeklyGoal(){
  const rows = await safeQuery(`SELECT meta_value FROM app_meta WHERE meta_key='factory_weekly_goal' LIMIT 1`);
  return Math.max(0, Number(rows[0]?.meta_value || 0));
}
async function getFactoryWeekPieces(){
  const rows = await safeQuery(`SELECT COALESCE(SUM(COALESCE(finished_qty,total_pieces,0)),0) AS qty FROM factory_orders WHERE status='TERMINADO' AND YEARWEEK(COALESCE(finished_at, updated_at),3)=YEARWEEK(CURDATE(),3)`);
  return Number(rows[0]?.qty || 0);
}
function productionGoalEvent(goal, achieved){
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480"><rect width="900" height="480" rx="54" fill="#ffffff"/><rect x="34" y="34" width="832" height="412" rx="42" fill="#16a34a"/><text x="450" y="215" text-anchor="middle" font-family="Arial" font-size="64" fill="#fff" font-weight="900">PRODUCCIÓN</text><text x="450" y="305" text-anchor="middle" font-family="Arial" font-size="80" fill="#fff" font-weight="900">ALCANZADA</text></svg>`;
  return { key:`factory-goal-${new Date().toISOString().slice(0,10)}-${goal}`, type:'FACTORY_PRODUCTION_GOAL_REACHED', title:'Producción alcanzada!', body:`Cantidad alcanzada: ${goal}. Producción actual: ${achieved}.`, icon:svgDataUri(svg), image:svgDataUri(svg), url:'/phone-factory.html', tag:'factory-production-goal', data:{kind:'factory_goal', goal, achieved}, area:'factory' };
}
function wasteEvent(row={}){
  const qty = Number(row.internal_waste_qty || row.waste_qty || row.qty || 0);
  const cap = row.global_cap_name || row.cap_name || row.source_product_name || 'Sin gorra';
  const titleName = row.order_sku || `#${row.id}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480"><rect width="900" height="480" rx="54" fill="#ffffff"/><rect x="34" y="34" width="832" height="412" rx="42" fill="#dc2626"/><text x="450" y="210" text-anchor="middle" font-family="Arial" font-size="62" fill="#fff" font-weight="900">MERMA</text><text x="450" y="305" text-anchor="middle" font-family="Arial" font-size="78" fill="#fff" font-weight="900">${qty} PZS</text></svg>`;
  return { key:`factory-waste-${row.id}-${qty}`, type:'FACTORY_WASTE_EXISTING', title:'Merma existente', body:`Pedido ${titleName} ${cap}. Merma de: ${qty}.`, icon:svgDataUri(svg), image:svgDataUri(svg), url:'/phone-factory.html', tag:`factory-waste-${row.id}`, data:{kind:'factory_waste', factory_order_id:row.id, waste_qty:qty}, area:'factory' };
}
async function getDailyFinanceSummaryEvent(){
  const rows = await safeQuery(`
    SELECT
      COALESCE(SUM(CASE WHEN DATE(COALESCE(updated_at,created_at))=CURDATE() THEN COALESCE(paid_total,total,0) ELSE 0 END),0) AS today_total,
      COALESCE(SUM(CASE WHEN YEARWEEK(COALESCE(updated_at,created_at),3)=YEARWEEK(CURDATE(),3) THEN COALESCE(paid_total,total,0) ELSE 0 END),0) AS week_total
    FROM orders
    WHERE UPPER(COALESCE(status,'')) IN ('PAGADO','ENTREGADO','SHOPIFY')
  `);
  const today = Number(rows[0]?.today_total || 0);
  const week = Number(rows[0]?.week_total || 0);
  const body = `Vendido hoy: ${money(today)}. Vendido por semana: ${money(week)}.`;
  return { key:`finance-nightly-${new Date().toISOString().slice(0,10)}`, type:'FINANCE_DAILY_SUMMARY', title:'Resumen de ventas', body, icon:absUrl('/assets/app-icon-192.png'), image:'', url:'/general-stats.html', tag:'finance-nightly-summary', data:{kind:'finance_summary', today, week}, area:'finance' };
}
async function maybeGoalAndFinanceAndWaste(results){
  const goal = await getFactoryWeeklyGoal();
  if(goal > 0){
    const achieved = await getFactoryWeekPieces();
    if(achieved >= goal) results.push(await sendOnce(productionGoalEvent(goal, achieved)));
  }
  const wastes = await safeQuery(`SELECT id, order_sku, cap_name, global_cap_name, source_product_name, internal_waste_qty, updated_at FROM factory_orders WHERE COALESCE(internal_waste_qty,0)>0 AND updated_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) ORDER BY updated_at DESC LIMIT 40`);
  for(const w of wastes) results.push(await sendOnce(wasteEvent(w)));
  const hour = new Date().getHours();
  if(hour >= Number(process.env.PWA_FINANCE_NIGHT_HOUR || 21)) results.push(await sendOnce(await getDailyFinanceSummaryEvent()));
}

export async function notifyFactoryWaste(orderId, wasteQty = 0){
  await ensurePwaNotificationTables();
  const rows = await safeQuery(`SELECT id, order_sku, cap_name, global_cap_name, source_product_name, internal_waste_qty FROM factory_orders WHERE id=:orderId LIMIT 1`, { orderId });
  const row = rows[0];
  if(!row) return { ok:false, error:'Pedido fábrica no encontrado para notificar merma.' };
  const event = wasteEvent({ ...row, internal_waste_qty: Number(wasteQty || row.internal_waste_qty || 0) });
  const result = await sendOnce(event);
  return { ok:true, event:'FACTORY_WASTE_EXISTING', ...result };
}

export async function updateFactoryWeeklyGoal(value){
  await ensurePwaNotificationTables();
  const goal = Math.max(0, Number(value || 0));
  await pool.query(`INSERT INTO app_meta (meta_key, meta_value) VALUES ('factory_weekly_goal', ?) ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)`, [String(goal)]);
  const achieved = await getFactoryWeekPieces();
  if(goal > 0 && achieved >= goal) await sendOnce(productionGoalEvent(goal, achieved));
  return { goal, achieved };
}


export async function sendTestPushNotification() {
  await ensurePwaNotificationTables();
  const event = {
    key: `manual-test-${Date.now()}`,
    type: 'TEST_PUSH',
    title: 'Ay Compro · Prueba push real',
    body: 'Si ves esto con la app cerrada, las notificaciones en segundo plano ya funcionan.',
    icon: absUrl('/assets/app-icon-192.png'),
    image: '',
    url: '/phone-dashboard.html',
    tag: 'aycompro-test-push',
    data: { kind: 'test_push', at: new Date().toISOString() },
    area: 'all'
  };
  const result = await sendPushEvent(event);
  if (result.sent > 0) await markEventSent(event, result.sent);
  else await markEventPending(event);
  await logPushAttempt(event, result);
  return {
    ok: result.sent > 0,
    ...result,
    delivered: result.sent > 0,
    web_push_ready: Boolean(webPushReady),
    push_enabled_env: PUSH_ENABLED
  };
}

export async function runNotificationScan({ force = false } = {}) {
  await ensurePwaNotificationTables();
  const snap = await getNotificationSnapshot();
  const results = [];

  for (const order of snap.orders || []) {
    const created = new Date(order.created_at || 0).getTime();
    const recentNew = created && (Date.now() - created) < 24 * 60 * 60 * 1000;
    if (force || recentNew) results.push(await sendOnce(orderEvent(order)));

    const current = String(order.status || '').toUpperCase();
    const prev = await getPreviousState(`order:${order.id}`, 'order', order.id, current);
    if (prev && current && prev !== current) results.push(await sendOnce(statusEvent('order', order, prev)));
  }

  for (const order of snap.factory_orders || []) {
    const created = new Date(order.created_at || 0).getTime();
    const recentNew = created && (Date.now() - created) < 24 * 60 * 60 * 1000;
    if (force || recentNew) results.push(await sendOnce(factoryOrderEvent(order)));

    const current = String(order.status || '').toUpperCase();
    const prev = await getPreviousState(`factory:${order.id}`, 'factory', order.id, current);
    if (prev && current && prev !== current) results.push(await sendOnce(statusEvent('factory', order, prev)));
  }

  for (const cap of snap.low_caps || []) {
    results.push(await sendOnce(lowCapEvent(cap)));
  }

  await maybeGoalAndFinanceAndWaste(results);

  return { ok: true, web_push_enabled: Boolean(webPushReady), scanned_at: new Date().toISOString(), results };
}

let schedulerStarted = false;
export function startPwaNotificationScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const interval = Math.max(30000, Number(process.env.PWA_NOTIFICATION_SCAN_MS || 60000));
  setTimeout(() => runNotificationScan().catch(err => console.warn('[PWA Notifications] primer escaneo:', err.message)), 12000);
  setInterval(() => runNotificationScan().catch(err => console.warn('[PWA Notifications] escaneo:', err.message)), interval);
}
