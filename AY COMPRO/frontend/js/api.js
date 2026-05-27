const currentOrigin = window.location.origin;

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

function isLocalDevHost() {
  return ["localhost", "127.0.0.1"].includes(window.location.hostname);
}

function isFrontendDevPort() {
  return ["5500", "5501", "5502", "5173"].includes(window.location.port);
}

const storedApiBase = localStorage.getItem("AYCOMPRO_API_BASE");

export const API_CANDIDATES = isLocalDevHost() && isFrontendDevPort()
  ? unique([
      storedApiBase,
      "http://127.0.0.1:3000/api",
      "http://localhost:3000/api"
    ])
  : ["/api"];

export let API_BASE = API_CANDIDATES[0] || "/api";
export let UPLOAD_BASE = API_BASE.replace(/\/api\/?$/, "") || currentOrigin;


let ayGlobalLoadingCount = 0;
let ayGlobalLoadingOpenedAt = 0;
let ayGlobalLoadingVisibleAt = 0;
let ayGlobalLoadingTimer = null;
const AY_GLOBAL_LOADING_DELAY_MS = 5000;
const AY_GLOBAL_LOADING_MIN_VISIBLE_MS = 500;

function ensureAyToastContainer() {
  let box = document.querySelector('#toastContainer');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'toastContainer';
  box.className = 'toastbox';
  document.body.appendChild(box);
  return box;
}

function ayNotify(type = 'warn', message = '', title = '') {
  const box = ensureAyToastContainer();
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  const finalTitle = title || (type === 'success' ? 'Operación correcta' : type === 'error' ? 'Operación fallida' : 'Aviso');
  item.innerHTML = `<div class="toast-title">${finalTitle}</div><div class="toast-body">${message || ''}</div>`;
  box.appendChild(item);
  setTimeout(() => item.classList.add('show'), 10);
  setTimeout(() => {
    item.classList.remove('show');
    setTimeout(() => item.remove(), 260);
  }, 3800);
}

function ensureAyGlobalLoading() {
  let modal = document.querySelector('#ayGlobalLoading');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'ayGlobalLoading';
  modal.className = 'mass-loading-overlay ay-global-loading-overlay';
  modal.innerHTML = `
    <div class="mass-loading-card ay-global-loading-card">
      <div class="mass-loading-logo-wrap"><img src="assets/logo.png" alt="Ay Compro" class="mass-loading-logo"></div>
      <div class="ay-global-loading-kicker" id="ayGlobalLoadingKicker">CARGANDO INFORMACIÓN</div>
      <h3 id="ayGlobalLoadingTitle">Procesando solicitud</h3>
      <p class="muted" id="ayGlobalLoadingMessage">Espera un momento, estamos trabajando en tu petición.</p>
      <div class="mass-loading-timebox">
        <small id="ayGlobalLoadingMini">Estado actual</small>
        <b id="ayGlobalLoadingProgressText">Procesando...</b>
        <div class="mass-loading-bar ay-global-loading-bar"><span id="ayGlobalLoadingBar" class="indeterminate"></span></div>
        <span id="ayGlobalLoadingStats">Preparando datos...</span>
        <span id="ayGlobalLoadingPath">Por favor espera…</span>
      </div>
    </div>`;
  document.body.appendChild(modal);
  return modal;
}

function capWords(str = '') {
  return String(str || '').replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, s => s.toUpperCase());
}

function guessLoadingSubject(path = '') {
  const p = String(path || '').toLowerCase();
  if (p.includes('/factory/orders')) return 'pedidos de fábrica';
  if (p.includes('/factory/finished')) return 'pedidos terminados';
  if (p.includes('/factory/products')) return 'productos de fábrica';
  if (p.includes('/factory/catalogs')) return 'catálogos de fábrica';
  if (p.includes('/factory/inventory')) return 'inventario de fábrica';
  if (p.includes('/factory/threads')) return 'hilos';
  if (p.includes('/factory/evas')) return 'EVAs';
  if (p.includes('/factory/caps')) return 'gorras';
  if (p.includes('/products')) return 'productos';
  if (p.includes('/catalogs')) return 'catálogos';
  if (p.includes('/orders')) return 'pedidos';
  if (p.includes('/branches')) return 'sucursales';
  if (p.includes('/accounts')) return 'cuentas';
  if (p.includes('/shipping')) return 'envíos';
  if (p.includes('/shopify')) return 'Shopify';
  if (p.includes('/auth')) return 'sesión';
  if (p.includes('/health')) return 'estado del sistema';
  return 'datos';
}

function buildLoadingMeta(path = '', options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const subject = guessLoadingSubject(path);
  const isFile = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const verb = method === 'GET' ? 'Cargando' : method === 'PATCH' ? 'Actualizando' : method === 'DELETE' ? 'Eliminando' : (isFile ? 'Subiendo' : 'Guardando');
  const kicker = method === 'GET' ? 'CARGANDO INFORMACIÓN' : method === 'DELETE' ? 'ELIMINANDO REGISTRO' : method === 'PATCH' ? 'ACTUALIZANDO DATOS' : (isFile ? 'SUBIENDO ARCHIVO' : 'PROCESANDO CAMBIOS');
  const title = `${verb} ${subject}`;
  const message = method === 'GET'
    ? `Estamos consultando ${subject}.`
    : method === 'DELETE'
      ? `Estamos eliminando ${subject}.`
      : isFile
        ? `Estamos subiendo archivos relacionados con ${subject}.`
        : `Estamos procesando cambios en ${subject}.`;
  const stats = method === 'GET' ? 'Consulta en progreso…' : 'Operación en progreso…';
  return { kicker, title, message, stats, progressText: 'Procesando…', pathText: capWords(path.replace(/^\//, '').replace(/\?.*$/, '')) || 'Solicitud activa' };
}

function setAyGlobalLoadingState(meta = {}) {
  const modal = ensureAyGlobalLoading();
  const set = (sel, val) => {
    const el = modal.querySelector(sel);
    if (el && val != null) el.textContent = String(val);
  };
  set('#ayGlobalLoadingKicker', meta.kicker || 'CARGANDO INFORMACIÓN');
  set('#ayGlobalLoadingTitle', meta.title || 'Procesando solicitud');
  set('#ayGlobalLoadingMessage', meta.message || 'Espera un momento, estamos trabajando en tu petición.');
  set('#ayGlobalLoadingMini', meta.mini || 'Estado actual');
  set('#ayGlobalLoadingProgressText', meta.progressText || 'Procesando...');
  set('#ayGlobalLoadingStats', meta.stats || 'Preparando datos...');
  set('#ayGlobalLoadingPath', meta.pathText || 'Por favor espera…');
  const bar = modal.querySelector('#ayGlobalLoadingBar');
  if (bar) {
    const val = Number(meta.progress);
    if (Number.isFinite(val) && val >= 0) {
      bar.classList.remove('indeterminate');
      bar.style.width = `${Math.max(0, Math.min(100, val))}%`;
    } else {
      bar.classList.add('indeterminate');
      bar.style.width = '42%';
    }
  }
}

function showAyGlobalLoading(meta = {}) {
  ayGlobalLoadingCount += 1;
  ayGlobalLoadingOpenedAt = Date.now();
  setAyGlobalLoadingState(meta);

  const modal = ensureAyGlobalLoading();
  if (modal.classList.contains('open')) {
    ayGlobalLoadingVisibleAt = Date.now();
    return;
  }

  if (ayGlobalLoadingTimer) return;

  ayGlobalLoadingTimer = setTimeout(() => {
    ayGlobalLoadingTimer = null;
    if (ayGlobalLoadingCount <= 0) return;
    ayGlobalLoadingVisibleAt = Date.now();
    ensureAyGlobalLoading().classList.add('open');
  }, AY_GLOBAL_LOADING_DELAY_MS);
}

function hideAyGlobalLoading(force = false) {
  ayGlobalLoadingCount = force ? 0 : Math.max(0, ayGlobalLoadingCount - 1);
  if (ayGlobalLoadingCount > 0) return;

  if (ayGlobalLoadingTimer) {
    clearTimeout(ayGlobalLoadingTimer);
    ayGlobalLoadingTimer = null;
  }

  const modal = document.querySelector('#ayGlobalLoading');
  if (!modal?.classList.contains('open')) return;

  const close = () => {
    document.querySelector('#ayGlobalLoading')?.classList.remove('open');
    ayGlobalLoadingVisibleAt = 0;
  };

  const elapsedVisible = Date.now() - (ayGlobalLoadingVisibleAt || Date.now());
  const wait = elapsedVisible < AY_GLOBAL_LOADING_MIN_VISIBLE_MS ? (AY_GLOBAL_LOADING_MIN_VISIBLE_MS - elapsedVisible) : 0;
  setTimeout(close, wait);
}

window.AYLoading = {
  show: showAyGlobalLoading,
  update: setAyGlobalLoadingState,
  hide: hideAyGlobalLoading,
  notify: ayNotify
};
window.showAyToast = ayNotify;

async function parseResponse(response) {
  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.success === false) {
    const error = new Error(data.message || `Error de API ${response.status}`);
    error.status = response.status;
    error.data = data.data || data;
    error.response = data;
    throw error;
  }

  return data;
}

function authHeaders(extra) {
  const token = localStorage.getItem("AY_AUTH_TOKEN") || "";
  return token ? { ...(extra || {}), Authorization: `Bearer ${token}` } : (extra || {});
}


const SHOPIFY_LOCK_STATUSES = new Set(["EJECUTANDO", "RUNNING", "IN_PROGRESS", "PENDIENTE", "QUEUED"]);
let shopifySyncCache = { checkedAt: 0, activeRun: null };

function fmtLockTime(totalSeconds = 0) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(sec / 3600);
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

function parseShopifyPayload(run = {}) {
  try { return JSON.parse(run.payload_json || "{}"); } catch (_) { return {}; }
}

function isShopifyLockedEndpoint(path = "", method = "GET") {
  const m = String(method || "GET").toUpperCase();
  const p = String(path || "");
  if (m === "GET") return false;

  // IMPORTANTE: los endpoints de cancelación NUNCA deben bloquearse por sincronización activa.
  // Estos botones son precisamente la salida de emergencia para jobs manuales u horarios.
  if (p.startsWith("/shopify/sync/cancel") || p === "/shopify/sync/cancel-active") return false;
  // El POS, dashboard, pedidos e inventario deben operar mientras Shopify corre en segundo plano.
  if (p.startsWith("/shopify/sync/start") || p.startsWith("/shopify/products/status")) return true;
  return false;

}

function shopifyRunIsActive(run = {}) {
  return SHOPIFY_LOCK_STATUSES.has(String(run.status || "").toUpperCase());
}

async function getActiveShopifySyncRun(force = false) {
  const now = Date.now();
  if (!force && (now - shopifySyncCache.checkedAt) < 8000) return shopifySyncCache.activeRun;
  shopifySyncCache.checkedAt = now;
  let found = null;

  for (const base of API_CANDIDATES) {
    try {
      const response = await fetch(`${base}/shopify/runs`, { headers: authHeaders({}) });
      const data = await response.json().catch(() => ({}));
      const runs = data?.data || data?.runs || [];
      found = (Array.isArray(runs) ? runs : []).find(shopifyRunIsActive) || null;
      break;
    } catch (_) {}
  }

  shopifySyncCache.activeRun = found;
  try {
    if (found) localStorage.setItem("AY_SHOPIFY_SYNC_ACTIVE", JSON.stringify({ id: found.id, status: found.status, checkedAt: now }));
    else localStorage.removeItem("AY_SHOPIFY_SYNC_ACTIVE");
  } catch (_) {}
  return found;
}

let shopifyLockRefreshTimer = null;
let shopifyLockLastRunId = null;

function parseRunDateSeconds(run = {}, payload = {}) {
  const raw = payload.started_at || run.started_at || run.created_at || run.startedAt || '';
  const ms = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(ms) && ms > 0 ? Math.max(0, Math.floor((Date.now() - ms) / 1000)) : 0;
}

function readShopifyProgress(run = {}) {
  const payload = parseShopifyPayload(run);
  const total = Number(payload.total_products || payload.total || run.total_products || run.total || 0);
  const processed = Number(payload.processed || payload.processed_products || run.processed || run.processed_products || 0);
  const errors = Number(payload.errors_count || payload.errors || run.errors_count || run.errors || 0);
  const missing = total ? Math.max(0, total - processed) : 0;
  const pct = total ? Math.max(0, Math.min(100, Math.round((processed / total) * 100))) : 0;
  const elapsed = parseRunDateSeconds(run, payload);
  const remaining = processed > 0 && missing > 0 ? Math.ceil(missing * (elapsed / processed)) : 0;
  return {
    payload,
    total,
    processed,
    missing,
    pct,
    errors,
    remaining,
    last: payload.last_product || payload.current_product || run.last_product || run.message || 'N/A',
    status: run.status || payload.status || 'EJECUTANDO'
  };
}

function ensureShopifyLockedModal() {
  let modal = document.querySelector("#shopifyLockedModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "shopifyLockedModal";
  modal.className = "mass-loading-overlay shopify-lock-overlay";
  modal.innerHTML = `<div class="mass-loading-card shopify-lock-card">
    <div class="mass-loading-logo-wrap"><img src="assets/logo.png" alt="Ay Compro" class="mass-loading-logo"></div>
    <div class="shopify-lock-big">NO UTILIZABLE POR EL MOMENTO</div>
    <h3>Sincronización Shopify activa</h3>
    <p class="muted" id="shopifyLockMessage">La página está bloqueada temporalmente para evitar cambios de inventario, productos, pedidos o categorías mientras Shopify sincroniza.</p>
    <div class="mass-loading-timebox shopify-sync-box">
      <small>Avance de sincronización</small>
      <b id="shopifyLockProgress">0%</b>
      <div class="mass-loading-bar shopify-lock-bar"><span id="shopifyLockBar"></span></div>
      <div class="shopify-lock-grid">
        <span><b id="shopifyLockProcessed">0</b><small>Procesados</small></span>
        <span><b id="shopifyLockMissing">0</b><small>Faltantes</small></span>
        <span><b id="shopifyLockEta">00:00:00</b><small>Tiempo estimado restante</small></span>
        <span><b id="shopifyLockErrors">0</b><small>Errores</small></span>
      </div>
      <span id="shopifyLockStats">Productos procesados: 0 / Faltantes: 0</span>
      <span id="shopifyLockLast">Último producto: N/A</span>
    </div>
    <div class="shopify-lock-actions">
      <button type="button" class="btn danger wide" id="shopifyLockStop">Detener sincronización</button>
    </div>
  </div>`;
  document.body.appendChild(modal);

  modal.querySelector("#shopifyLockStop")?.addEventListener("click", () => showShopifyCancelConfirm());
  return modal;
}

function ensureShopifyCancelConfirm() {
  let confirm = document.querySelector("#shopifyCancelConfirm");
  if (confirm) return confirm;
  confirm = document.createElement("div");
  confirm.id = "shopifyCancelConfirm";
  confirm.className = "mass-loading-overlay shopify-cancel-confirm";
  confirm.innerHTML = `<div class="mass-loading-card shopify-confirm-card">
    <div class="mass-loading-logo-wrap"><img src="assets/logo.png" alt="Ay Compro" class="mass-loading-logo"></div>
    <div class="shopify-lock-big small">DETENER SINCRONIZACIÓN</div>
    <h3>¿Seguro que deseas detener la sincronización de Shopify?</h3>
    <p class="muted">Si la detienes, los productos pendientes ya no se procesarán hasta que inicies otra sincronización.</p>
    <div class="confirm-actions">
      <button type="button" class="btn danger" id="shopifyCancelYes">Sí, detener</button>
      <button type="button" class="btn soft" id="shopifyCancelNo">No, regresar</button>
    </div>
  </div>`;
  document.body.appendChild(confirm);
  confirm.querySelector("#shopifyCancelNo")?.addEventListener("click", () => confirm.classList.remove("open"));
  confirm.querySelector("#shopifyCancelYes")?.addEventListener("click", cancelShopifySyncFromLock);
  return confirm;
}

function showShopifyCancelConfirm() {
  ensureShopifyCancelConfirm().classList.add("open");
}

async function rawApiPost(path, body = {}) {
  let lastError = null;
  for (const base of API_CANDIDATES) {
    try {
      const response = await fetch(`${base}${path}`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body || {})
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) throw new Error(data.message || `Error de API ${response.status}`);
      API_BASE = base;
      UPLOAD_BASE = base.replace(/\/api\/?$/, "") || currentOrigin;
      return data;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("API no disponible");
}

async function cancelShopifySyncFromLock() {
  const yes = document.querySelector("#shopifyCancelYes");
  if (yes) {
    yes.disabled = true;
    yes.textContent = "Deteniendo...";
  }
  try {
    const runId = shopifyLockLastRunId;
    await rawApiPost(runId ? `/shopify/sync/cancel/${encodeURIComponent(runId)}` : "/shopify/sync/cancel-active", {});
    shopifySyncCache = { checkedAt: 0, activeRun: null };
    localStorage.removeItem("AY_SHOPIFY_SYNC_ACTIVE");
    document.querySelector("#shopifyCancelConfirm")?.classList.remove("open");
    document.querySelector("#shopifyLockedModal")?.classList.remove("open");
    if (shopifyLockRefreshTimer) {
      clearInterval(shopifyLockRefreshTimer);
      shopifyLockRefreshTimer = null;
    }
    ayNotify?.("success", "La sincronización Shopify fue detenida.", "Operación correcta");
  } catch (error) {
    ayNotify?.("error", error.message || "No se pudo detener la sincronización.", "Operación fallida");
  } finally {
    if (yes) {
      yes.disabled = false;
      yes.textContent = "Sí, detener";
    }
  }
}

function updateShopifyLockedModal(run = {}, attemptedPath = "") {
  const modal = ensureShopifyLockedModal();
  const info = readShopifyProgress(run);
  shopifyLockLastRunId = run.id || info.payload.id || shopifyLockLastRunId || null;

  const setText = (sel, value) => {
    const el = modal.querySelector(sel);
    if (el) el.textContent = String(value);
  };

  setText("#shopifyLockProgress", info.total ? `${info.pct}%` : String(info.status || "EJECUTANDO"));
  setText("#shopifyLockProcessed", info.processed);
  setText("#shopifyLockMissing", info.total ? info.missing : "?");
  setText("#shopifyLockEta", fmtLockTime(info.remaining || 0));
  setText("#shopifyLockErrors", info.errors);
  setText("#shopifyLockStats", `Productos procesados: ${info.processed} / Productos faltantes: ${info.total ? info.missing : "?"}`);
  setText("#shopifyLockLast", `Último producto: ${info.last || "N/A"}`);

  const bar = modal.querySelector("#shopifyLockBar");
  if (bar) bar.style.width = `${info.total ? info.pct : 8}%`;

  const msg = modal.querySelector("#shopifyLockMessage");
  if (msg) msg.textContent = attemptedPath
    ? `Intentaste usar una función bloqueada durante la sincronización: ${attemptedPath}. Espera a que termine o detén la sincronización.`
    : "La página está bloqueada temporalmente para evitar cambios de inventario, productos, pedidos o categorías mientras Shopify sincroniza.";
}

function showShopifyLockedModal(run = {}, attemptedPath = "") {
  const modal = ensureShopifyLockedModal();
  updateShopifyLockedModal(run, attemptedPath);
  modal.classList.add("open");

  if (shopifyLockRefreshTimer) clearInterval(shopifyLockRefreshTimer);
  shopifyLockRefreshTimer = setInterval(async () => {
    const latest = await getActiveShopifySyncRun(true);
    if (!latest) {
      modal.classList.remove("open");
      clearInterval(shopifyLockRefreshTimer);
      shopifyLockRefreshTimer = null;
      return;
    }
    updateShopifyLockedModal(latest, attemptedPath);
  }, 3000);
}

async function guardShopifyLockedAction(path, options = {}) {
  if (options?.background || options?.skipShopifyGuard) return;
  const method = String(options.method || "GET").toUpperCase();
  if (!isShopifyLockedEndpoint(path, method)) return;
  const activeRun = await getActiveShopifySyncRun(false);
  if (activeRun) {
    showShopifyLockedModal(activeRun, path);
    throw new Error("No utilizable por el momento: hay una sincronización Shopify activa.");
  }
}

async function apiFetchWithFallback(path, options = {}) {
  await guardShopifyLockedAction(path, options);
  let lastError = null;
  const useLoader = options?.showLoader !== false;
  const loadingMeta = buildLoadingMeta(path, options);

  if (useLoader) showAyGlobalLoading(loadingMeta);

  try {
    for (const base of API_CANDIDATES) {
      try {
        const finalOptions = { ...options };
        delete finalOptions.showLoader;
        delete finalOptions.background;
        delete finalOptions.skipShopifyGuard;
        finalOptions.headers = authHeaders(options.headers);

        const response = await fetch(`${base}${path}`, finalOptions);

        if (response.status === 401 && !String(path).startsWith("/auth/")) {
          localStorage.removeItem("AY_AUTH_TOKEN");
          location.replace("index.html");
          return;
        }

        const data = await parseResponse(response);

        API_BASE = base;
        UPLOAD_BASE = base.replace(/\/api\/?$/, "") || currentOrigin;

        if (isLocalDevHost()) {
          localStorage.setItem("AYCOMPRO_API_BASE", base);
        } else {
          localStorage.removeItem("AYCOMPRO_API_BASE");
        }

        return data;
      } catch (error) {
        lastError = error;
      }
    }

    const message = lastError?.message || "API no disponible";
    throw new Error(message);
  } catch (error) {
    throw error;
  } finally {
    if (useLoader) hideAyGlobalLoading();
  }
}

export async function apiGet(path, options = {}) {
  return apiFetchWithFallback(path, options);
}

export async function apiPost(path, body, isForm = false, options = {}) {
  return apiFetchWithFallback(path, {
    ...options,
    method: "POST",
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    body: isForm ? body : JSON.stringify(body)
  });
}

export async function apiPatch(path, body, isForm = false, options = {}) {
  return apiFetchWithFallback(path, {
    ...options,
    method: "PATCH",
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    body: isForm ? body : JSON.stringify(body)
  });
}

export async function apiDelete(path, body = null, options = {}) {
  return apiFetchWithFallback(path, {
    ...options,
    method: "DELETE",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
}

export function apiGetBackground(path) {
  return apiGet(path, { showLoader: false, background: true, skipShopifyGuard: true });
}

export function getUploadUrl(url) {
  if (!url) return "";
  if (/^https?:/i.test(String(url))) return url;

  const base = UPLOAD_BASE || currentOrigin;
  return `${base}${url}`;
}
