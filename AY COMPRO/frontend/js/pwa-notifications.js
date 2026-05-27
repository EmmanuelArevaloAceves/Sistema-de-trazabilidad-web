import { apiGet, apiPost } from './api.js';

const ENABLED_KEY = 'AY_PWA_NOTIFICATIONS_ENABLED_V1';
const STATE_KEY = 'AY_PWA_NOTIFICATIONS_STATE_V1';
const LAST_SNAPSHOT_KEY = 'AY_PWA_NOTIFICATIONS_LAST_SNAPSHOT_V1';

let pollTimer = null;
let configCache = null;
let pollInFlight = false;

function isPhonePage(){
  return /phone-(dashboard|pos|scanner|factory|gallery|settings)\.html$/i.test(location.pathname);
}

function isStandalone(){
  return window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
}

function esc(v=''){
  return String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

function readState(){
  try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}') || {}; }
  catch { return {}; }
}
function writeState(state){
  localStorage.setItem(STATE_KEY, JSON.stringify(state || {}));
}

async function apiGetSilent(path, timeoutMs = 8000){
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try{
    return await apiGet(path, {
      showLoader: false,
      background: true,
      skipShopifyGuard: true,
      signal: controller.signal
    });
  }finally{
    clearTimeout(timer);
  }
}

function dateMs(v){
  const n = new Date(v || 0).getTime();
  return Number.isFinite(n) ? n : 0;
}

function money(v){
  return `$${Number(v || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function isShopifyOrder(row){
  return String(row?.status || '').toUpperCase() === 'SHOPIFY' || row?.shopify_order_id || row?.shopify_order_name;
}

function orderEvent(row){
  const shopify = isShopifyOrder(row);
  const label = shopify ? 'SHOPIFY' : 'POS';
  const name = row.shopify_order_name || row.shopify_order_number || `#${row.id}`;
  return {
    id: `${shopify ? 'shopify' : 'pos'}-new-${row.id}`,
    title: `${label} · Pedido ${name}`,
    body: `${row.customer_name || 'Cliente sin nombre'} · ${money(row.total)}`,
    icon: row.image_url || '/assets/app-icon-192.png',
    image: row.image_url || undefined,
    tag: `${shopify ? 'shopify' : 'pos'}-order-${row.id}`,
    url: shopify ? '/phone-pos.html?filter=shopify' : '/phone-pos.html',
    data: { kind: shopify ? 'shopify' : 'pos', order_id: row.id }
  };
}

function orderStatusEvent(row, prev){
  const shopify = isShopifyOrder(row);
  const label = shopify ? 'SHOPIFY' : 'POS';
  const name = row.shopify_order_name || row.shopify_order_number || `#${row.id}`;
  const status = String(row.status || '').toUpperCase();
  return {
    id: `${shopify ? 'shopify' : 'pos'}-status-${row.id}-${status}`,
    title: `${label} · Estado actualizado`,
    body: `Pedido ${name}: ${prev || 'N/A'} → ${status}`,
    icon: row.image_url || '/assets/app-icon-192.png',
    image: row.image_url || undefined,
    tag: `${shopify ? 'shopify' : 'pos'}-status-${row.id}`,
    url: '/phone-pos.html',
    data: { kind: shopify ? 'shopify' : 'pos', order_id: row.id, status }
  };
}

function factoryEvent(row){
  const name = row.order_sku || row.design_name || `#${row.id}`;
  const cap = row.global_cap_name || row.cap_name || row.source_product_name || 'Sin gorra';
  return {
    id: `factory-new-${row.id}`,
    title: `FÁBRICA · Pedido ${name}`,
    body: `${cap} · ${Number(row.assigned_qty || row.total_pieces || 0)} pzs`,
    icon: row.image_file_url || '/assets/app-icon-192.png',
    image: row.image_file_url || undefined,
    tag: `factory-order-${row.id}`,
    url: '/phone-factory.html',
    data: { kind: 'factory', factory_order_id: row.id }
  };
}

function factoryStatusEvent(row, prev){
  const name = row.order_sku || row.design_name || `#${row.id}`;
  const status = String(row.status || '').toUpperCase();
  return {
    id: `factory-status-${row.id}-${status}`,
    title: 'FÁBRICA · Estado actualizado',
    body: `Pedido ${name}: ${prev || 'N/A'} → ${status}`,
    icon: row.image_file_url || '/assets/app-icon-192.png',
    image: row.image_file_url || undefined,
    tag: `factory-status-${row.id}`,
    url: '/phone-factory.html',
    data: { kind: 'factory', factory_order_id: row.id, status }
  };
}

function lowCapEvent(row, threshold){
  const qty = Number(row.current_qty || 0);
  return {
    id: `low-cap-${row.id}-${qty}`,
    title: 'INVENTARIO · Gorra baja',
    body: `${row.name || row.sku || 'Gorra'} tiene ${qty} gorras. Mínimo: ${threshold}.`,
    icon: row.photo_url || '/assets/app-icon-192.png',
    image: row.photo_url || undefined,
    tag: `low-cap-${row.id}`,
    url: '/phone-factory.html',
    data: { kind: 'low_cap', cap_id: row.id, qty }
  };
}

async function getRegistration(){
  if(!('serviceWorker' in navigator)) return null;
  try{
    let reg = await navigator.serviceWorker.getRegistration('/');
    if(!reg) reg = await navigator.serviceWorker.register('/service-worker.js', { scope: '/' });
    return reg;
  }catch(err){
    console.warn('[AyCompro Notificaciones] No se pudo obtener SW:', err);
    return null;
  }
}

async function showNotification(event){
  if(Notification.permission !== 'granted') return;
  const reg = await getRegistration();
  const options = {
    body: event.body || '',
    icon: event.icon || '/assets/app-icon-192.png',
    badge: '/assets/app-icon-192.png',
    image: event.image || undefined,
    tag: event.tag || event.id,
    renotify: true,
    data: { url: event.url || '/phone-dashboard.html', ...(event.data || {}) }
  };
  if(reg?.showNotification) await reg.showNotification(event.title, options);
  else new Notification(event.title, options);
}

function buildEventsFromSnapshot(snapshot, state){
  const events = [];
  const next = {
    bootstrapped: true,
    orders: { ...(state.orders || {}) },
    factory: { ...(state.factory || {}) },
    lowCaps: { ...(state.lowCaps || {}) }
  };
  const bootstrapped = Boolean(state.bootstrapped);
  const threshold = Number(snapshot.low_cap_threshold || 30);

  for(const row of snapshot.orders || []){
    const id = String(row.id);
    const prev = next.orders[id];
    const status = String(row.status || '').toUpperCase();
    if(bootstrapped && !prev && dateMs(row.created_at) > Date.now() - 24*60*60*1000){
      events.push(orderEvent(row));
    }else if(bootstrapped && prev?.status && status && prev.status !== status){
      events.push(orderStatusEvent(row, prev.status));
    }
    next.orders[id] = { status, updated_at: row.updated_at, created_at: row.created_at };
  }

  for(const row of snapshot.factory_orders || []){
    const id = String(row.id);
    const prev = next.factory[id];
    const status = String(row.status || '').toUpperCase();
    if(bootstrapped && !prev && dateMs(row.created_at) > Date.now() - 24*60*60*1000){
      events.push(factoryEvent(row));
    }else if(bootstrapped && prev?.status && status && prev.status !== status){
      events.push(factoryStatusEvent(row, prev.status));
    }
    next.factory[id] = { status, updated_at: row.updated_at, created_at: row.created_at };
  }

  const today = new Date().toISOString().slice(0,10);
  for(const row of snapshot.low_caps || []){
    const id = String(row.id);
    const qty = Number(row.current_qty || 0);
    const prev = next.lowCaps[id];
    const shouldNotify = bootstrapped && (!prev || prev.qty !== qty || prev.day !== today);
    if(shouldNotify) events.push(lowCapEvent(row, threshold));
    next.lowCaps[id] = { qty, day: today, updated_at: row.updated_at };
  }

  return { events, nextState: next };
}

async function pollNotifications({ silent=false } = {}){
  if(localStorage.getItem(ENABLED_KEY) !== '1') return;
  if(Notification.permission !== 'granted') return;
  if(pollInFlight) return;
  pollInFlight = true;
  try{
    const res = await apiGetSilent('/pwa-notifications/snapshot', 9000);
    const snapshot = res.data || res;
    localStorage.setItem(LAST_SNAPSHOT_KEY, JSON.stringify({ at: Date.now(), snapshot }));
    const state = readState();
    const { events, nextState } = buildEventsFromSnapshot(snapshot, state);
    writeState(nextState);
    if(!silent){
      for(const event of events.slice(0, 8)) await showNotification(event);
    }
  }catch(err){
    console.warn('[AyCompro Notificaciones] Poll falló:', err.message);
  }finally{
    pollInFlight = false;
  }
}

function urlBase64ToUint8Array(base64String){
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for(let i=0;i<rawData.length;++i) outputArray[i]=rawData.charCodeAt(i);
  return outputArray;
}

async function subscribeWebPush(config){
  if(!config?.web_push_enabled || !config?.vapid_public_key) {
    return { ok:false, reason:'web_push_not_ready' };
  }
  const reg = await getRegistration();
  if(!reg?.pushManager) return { ok:false, reason:'push_manager_not_supported' };

  const appKey = urlBase64ToUint8Array(config.vapid_public_key);
  let sub = await reg.pushManager.getSubscription();

  // Si ya existía una suscripción vieja, la reutilizamos; si falla el backend,
  // intentamos recrearla para evitar endpoints muertos o llaves VAPID viejas.
  if(!sub){
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
  }

  try{
    await apiPost('/pwa-notifications/subscribe', {
      subscription: sub.toJSON(),
      platform: navigator.platform || 'mobile-web',
      standalone: isStandalone(),
      user_agent: navigator.userAgent || ''
    });
  }catch(firstErr){
    try{ await sub.unsubscribe(); }catch{}
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
    await apiPost('/pwa-notifications/subscribe', {
      subscription: sub.toJSON(),
      platform: navigator.platform || 'mobile-web',
      standalone: isStandalone(),
      user_agent: navigator.userAgent || ''
    });
  }

  return { ok:true, endpoint: sub.endpoint };
}

async function loadConfig(){
  if(configCache) return configCache;
  try{
    const res = await apiGetSilent('/pwa-notifications/config', 6000);
    configCache = res.data || res;
  }catch{
    configCache = { poll_interval_ms: 45000, web_push_enabled: false };
  }
  return configCache;
}

async function enableNotifications(){
  if(!('Notification' in window)){
    alert('Este teléfono/navegador no soporta notificaciones web.');
    return false;
  }
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if(permission !== 'granted'){
    alert('No se activaron las notificaciones. Debes permitirlas en el navegador.');
    return false;
  }
  const config = await loadConfig();
  let pushResult = { ok:false, reason:'unknown' };
  try{ pushResult = await subscribeWebPush(config); }
  catch(err){
    pushResult = { ok:false, reason: err.message || 'subscribe_error' };
    console.warn('[AyCompro Notificaciones] Push real no activado:', err.message);
  }

  localStorage.setItem(ENABLED_KEY, '1');
  localStorage.setItem('AY_PWA_PUSH_REAL_READY_V1', pushResult?.ok ? '1' : '0');
  await pollNotifications({ silent: true });

  await showNotification({
    id:'aycompro-notif-on',
    title: pushResult?.ok ? 'Ay Compro · Push real activo' : 'Ay Compro · Notificaciones locales activas',
    body: pushResult?.ok
      ? 'Ya puedo avisarte aunque la app esté cerrada.'
      : 'Railway todavía no tiene Push/VAPID listo. Por ahora solo avisa con la app abierta.',
    icon:'/assets/app-icon-192.png',
    tag:'aycompro-notif-on',
    url:'/phone-dashboard.html'
  });

  if(!pushResult?.ok){
    console.warn('[AyCompro Notificaciones] Push real no listo:', pushResult?.reason, config);
    setTimeout(()=>alert('Las notificaciones quedaron en modo local: solo funcionan con la app abierta. Para que lleguen con la app cerrada configura VAPID en Railway y vuelve a tocar Activar notificaciones.'), 600);
  }else{
    // Prueba real desde backend. Si esta llega, también llegarán con la app cerrada.
    apiPost('/pwa-notifications/test', { source:'enable-button' }).catch(()=>null);
  }
  startPolling();
  updateButton();
  return true;
}

function startPolling(){
  if(pollTimer) clearInterval(pollTimer);
  if(localStorage.getItem(ENABLED_KEY) !== '1') return;
  loadConfig().then(config=>{
    const ms = Math.max(30000, Number(config.poll_interval_ms || 45000));
    pollTimer = setInterval(()=>pollNotifications(), ms);
    setTimeout(()=>pollNotifications(), 2500);
  });
}

function updateButton(){
  const btn = document.getElementById('pwaNotifyBtn');
  if(!btn) return;
  const on = localStorage.getItem(ENABLED_KEY) === '1' && ('Notification' in window) && Notification.permission === 'granted';
  const realPush = localStorage.getItem('AY_PWA_PUSH_REAL_READY_V1') === '1';
  btn.classList.toggle('enabled', on);
  btn.classList.toggle('local-only', on && !realPush);
  btn.innerHTML = on ? (realPush ? '🔔 Push activo' : '🔔 Local activa') : '🔕 Activar notificaciones';
}

function createButton(){
  return;
}

function disableNotifications(){
  localStorage.removeItem(ENABLED_KEY);
  if(pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  updateButton();
  return true;
}
function notificationsStatus(){
  return {
    enabled: localStorage.getItem(ENABLED_KEY) === '1',
    permission: ('Notification' in window) ? Notification.permission : 'unsupported'
  };
}
window.AYComproPwaNotifications = { enable: enableNotifications, disable: disableNotifications, poll: pollNotifications, status: notificationsStatus };

window.addEventListener('DOMContentLoaded',()=>{
  createButton();
  if(localStorage.getItem(ENABLED_KEY) === '1') startPolling();
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) pollNotifications(); });
});
