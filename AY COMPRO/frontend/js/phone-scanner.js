import { apiGet, apiPost } from './api.js';
import {
  $,
  $$,
  phoneShell,
  bottomNav,
  wireGlobalSearch,
  resolveProduct,
  productDetailHtml,
  esc,
  toast,
  num,
  apiGetFast,
  optimizePhoneImages,
  clearPhoneApiCache
} from './phone-common.js';

const params = new URLSearchParams(location.search);
const active = params.get('tab') || 'detalles';

$('#phoneApp').innerHTML = `${phoneShell('Scanner móvil','Detalles · Subir · Trazabilidad')}
<main class="phone-main">
  <section class="phone-card">
    <h2>Scanner</h2>
    <div class="phone-tabs">
      <button data-tab="detalles">Detalles</button>
      <button data-tab="subir">Subir</button>
      <button data-tab="trazabilidad">Trazabilidad</button>
    </div>
  </section>

  <section class="phone-card phone-panel" id="panel-detalles">
    <h2>Detalles de producto</h2>
    <div class="scan-box"><video id="detailVideo" playsinline muted></video></div>

    <div class="phone-scan-line phone-scan-main-actions">
      <button class="btn wide" id="openDetailCamera">📷 Escanear</button>
      <button class="btn ghost" id="toggleDetailCameraOptions">⚙️ Opciones de cámara</button>
    </div>

    <div class="phone-camera-options hidden" id="detailCameraOptions">
      <button class="btn" id="focusDetailCamera">🎯 Enfocar</button>
      <button class="btn" id="zoomDetail1">1x</button>
      <button class="btn" id="zoomDetail15">1.5x</button>
      <button class="btn" id="zoomDetail2">2x</button>
      <button class="btn" id="switchDetailCamera">🔄 Cambiar cámara</button>
      <small class="phone-camera-selected" id="detailCameraSelected">Cámara automática</small>
    </div>

    <div class="phone-scan-line">
      <input id="detailCode" placeholder="Escanea o escribe SKU / QR">
      <button class="btn" id="detailSearch">Buscar</button>
    </div>

    <div id="detailResult"></div>
  </section>

  <section class="phone-card phone-panel" id="panel-subir">
    <h2>Subir por scanner</h2>
    <p class="muted">Escanea con cámara, scanner físico o escribe el SKU/QR. Al leerlo se sube automáticamente al inventario.</p>

    <div class="phone-scan-options">
      <label class="phone-check phone-check-card">
        <input type="checkbox" id="uploadQtyMode">
        <span>Agregar cantidad manual</span>
      </label>

      <label class="phone-mini-field">
        <span>Cantidad</span>
        <input id="uploadQty" type="number" min="1" step="1" value="1" disabled>
      </label>

      <label class="phone-check phone-check-card phone-postscan-check">
        <input type="checkbox" id="uploadPostScanQtyMode">
        <span>Agregar cantidad post escaneo</span>
        <small>Al escanear con cámara te pedirá la cantidad antes de subir.</small>
      </label>
    </div>

    <div class="scan-box"><video id="uploadVideo" playsinline muted></video></div>

    <div class="phone-scan-line phone-scan-main-actions">
      <button class="btn wide" id="openUploadCamera">📷 Escanear y subir</button>
      <button class="btn ghost" id="toggleUploadCameraOptions">⚙️ Opciones de cámara</button>
    </div>

    <div class="phone-camera-options hidden" id="uploadCameraOptions">
      <button class="btn" id="focusUploadCamera">🎯 Enfocar</button>
      <button class="btn" id="zoomUpload1">1x</button>
      <button class="btn" id="zoomUpload15">1.5x</button>
      <button class="btn" id="zoomUpload2">2x</button>
      <button class="btn" id="switchUploadCamera">🔄 Cambiar cámara</button>
      <small class="phone-camera-selected" id="uploadCameraSelected">Cámara automática</small>
    </div>

    <div class="phone-scan-line">
      <input id="uploadCode" placeholder="Escanea o escribe SKU / QR">
      <button class="btn" id="uploadScan">Agregar</button>
    </div>

    <div id="uploadLastResult"></div>
    <div id="uploadHistory" class="phone-list"></div>

    <h3>Errores</h3>
    <div id="scanErrors" class="phone-list"></div>
  </section>

  <section class="phone-card phone-panel" id="panel-trazabilidad">
    <h2>Trazabilidad</h2>
    <p class="muted">Escanea el producto, SKU, QR, diseño o pedido para consultar su historial.</p>

    <div class="scan-box"><video id="traceVideo" playsinline muted></video></div>

    <div class="phone-scan-line phone-scan-main-actions">
      <button class="btn wide" id="openTraceCamera">📷 Escanear trazabilidad</button>
      <button class="btn ghost" id="toggleTraceCameraOptions">⚙️ Opciones de cámara</button>
    </div>

    <div class="phone-camera-options hidden" id="traceCameraOptions">
      <button class="btn" id="focusTraceCamera">🎯 Enfocar</button>
      <button class="btn" id="zoomTrace1">1x</button>
      <button class="btn" id="zoomTrace15">1.5x</button>
      <button class="btn" id="zoomTrace2">2x</button>
      <button class="btn" id="switchTraceCamera">🔄 Cambiar cámara</button>
      <small class="phone-camera-selected" id="traceCameraSelected">Cámara automática</small>
    </div>

    <div class="phone-scan-line">
      <input id="traceCode" placeholder="SKU, diseño o pedido">
      <button class="btn" id="traceSearch">Consultar</button>
    </div>

    <div id="traceResult"></div>
  </section>
</main>${bottomNav()}`;

let activeScanner = null;
let lastScan = { value: '', at: 0 };
let uploadBusy = false;
let cameraList = [];
let cameraIndex = 0;
let lastCameraMode = null;
let cameraSwitching = false;
let cameraScanPaused = false;
let scannerResumeTimer = null;
const PHONE_BEST_CAMERA_KEY = 'PHONE_SCANNER_BEST_CAMERA_ID';

let uploadInputTimer = null;
let detailInputTimer = null;
let traceInputTimer = null;
let lastAutoUploadValue = '';
let lastAutoUploadAt = 0;
let suppressNextUploadInputAuto = false;
let cameraHardLockUntil = 0;
let cameraLastAcceptedValue = '';
let cameraLastAcceptedAt = 0;
const CAMERA_SAME_CODE_COOLDOWN_MS = 4500;

function setTab(t) {
  $$('.phone-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $$('.phone-panel').forEach(p => p.classList.toggle('hidden', !p.id.endsWith(t)));
}

$$('.phone-tabs button').forEach(b => {
  b.onclick = () => setTab(b.dataset.tab);
});

setTab(active);

wireGlobalSearch(async r => {
  if (r?.item) {
    localStorage.setItem('PHONE_LAST_PICK', JSON.stringify(r.item));
    await showDetails(r.item);
    setTab('detalles');
  }
});

function normalizeScanText(value) {
  return String(value || '').trim();
}

function codeForDisplay(code) {
  return normalizeScanText(code);
}

function parseScanPayload(rawCode, manualQtyEnabled = false, manualQtyValue = 1) {
  let text = String(rawCode || '').trim();

  if (!text) {
    return { code: '', qty: 0 };
  }

  let qtyFromCode = null;

  const patterns = [
    /^(.*?)[-\s]x(\d+)$/i,   // SKU x5 / SKU-x5
    /^(.*?)\*(\d+)$/i,       // SKU*5
    /^(.*?)\|(\d+)$/i,       // SKU|5
    /^(.*?),(\d+)$/i,        // SKU,5
    /^(.*?)-(\d+)$/i         // SKU-5
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (match) {
      const possibleSku = String(match[1] || '').trim();
      const possibleQty = Number(match[2] || 0);

      if (possibleSku && possibleQty > 0) {
        text = possibleSku;
        qtyFromCode = possibleQty;
        break;
      }
    }
  }

  const manualQty = Math.max(1, Number(manualQtyValue || 1));

  return {
    code: text,
    qty: manualQtyEnabled ? manualQty : qtyFromCode || 1
  };
}

function selectedUploadPayload(rawCode, forcedQty = null) {
  if (forcedQty !== null && forcedQty !== undefined) {
    const parsed = parseScanPayload(rawCode, false, 1);
    return {
      ...parsed,
      qty: Math.max(1, Number(forcedQty || 1))
    };
  }

  const manualEnabled = $('#uploadQtyMode')?.checked;
  const manualQty = $('#uploadQty')?.value || 1;

  return parseScanPayload(rawCode, manualEnabled, manualQty);
}

function isPostScanQtyModeActive() {
  return Boolean($('#uploadPostScanQtyMode')?.checked);
}

function setUploadCodeSilently(value = '') {
  const input = $('#uploadCode');
  if (!input) return;
  suppressNextUploadInputAuto = true;
  input.value = value;
  setTimeout(() => { suppressNextUploadInputAuto = false; }, 250);
}


async function showDetails(q) {
  const code = normalizeScanText(q);
  if (!code) return;

  $('#detailResult').innerHTML = '<div class="phone-loading">Buscando...</div>';

  try {
    const p = await resolveProduct(code);

    if (!p) {
      $('#detailResult').innerHTML = '<div class="phone-empty">No encontrado</div>';
      return;
    }

    $('#detailResult').innerHTML = productDetailHtml(p);
    optimizePhoneImages($('#detailResult'));
  } catch (e) {
    $('#detailResult').innerHTML = `
      <div class="phone-row error">
        <b>Error</b>
        <small>${esc(e.message)}</small>
      </div>`;
  }
}

async function showTrace(q) {
  q = normalizeScanText(q);
  if (!q) return;

  $('#traceResult').innerHTML = '<div class="phone-loading">Consultando trazabilidad...</div>';

  const [prod, factory, advanced] = await Promise.allSettled([
    resolveProduct(q),
    apiGetFast(`/factory/search?q=${encodeURIComponent(q)}`, { ttl: 20000 }),
    apiGetFast('/factory/metrics/advanced', { ttl: 30000 })
  ]);

  const p = prod.status === 'fulfilled' ? prod.value : null;
  const f = factory.status === 'fulfilled' ? factory.value.data : {};
  const adv = advanced.status === 'fulfilled' ? advanced.value.data : {};
  const orders = f.orders || f.results || f.items || [];
  const shortages = adv.shortages || adv.alerts || [];
  const wastes = adv.wastes || adv.mermas || adv.internal_waste || [];

  $('#traceResult').innerHTML = `${p ? productDetailHtml(p) : ''}
    <div class="phone-trace-grid">
      <div class="phone-row">
        <b>Última producción</b>
        <small>${esc(orders[0]?.finished_at || orders[0]?.created_at || p?.last_produced_at || 'Sin registro')}</small>
      </div>

      <div class="phone-row">
        <b>Faltantes</b>
        <small>${shortages.length ? shortages.slice(0, 3).map(x => esc(x.name || x.product_name || x.design_name || 'Faltante')).join(', ') : 'Sin faltantes detectados'}</small>
      </div>

      <div class="phone-row">
        <b>Merma</b>
        <small>${wastes.length ? `${wastes.length} registro(s) con merma` : 'Sin merma registrada'}</small>
      </div>

      <div class="phone-row">
        <b>Producciones último mes</b>
        <small>${num(orders.length)} coincidencia(s)</small>
      </div>
    </div>`;
  optimizePhoneImages($('#traceResult'));
}

$('#detailSearch').onclick = () => showDetails($('#detailCode').value);
$('#traceSearch').onclick = () => showTrace($('#traceCode').value);

function history() {
  try {
    return JSON.parse(localStorage.getItem('PHONE_SCAN_HISTORY') || '[]');
  } catch {
    return [];
  }
}

function saveHistory(arr) {
  localStorage.setItem('PHONE_SCAN_HISTORY', JSON.stringify(arr.slice(0, 60)));
  renderHistory();
}

function historyThumbHtml(item) {
  const src = item?.thumbnail || item?.image || '';

  if (!src) {
    return '<div class="phone-history-thumb-empty">📦</div>';
  }

  return `<img class="phone-history-thumb-img" src="${esc(src)}" alt="${esc(item?.name || item?.code || 'Producto')}" loading="lazy">`;
}

function renderHistory() {
  $('#uploadHistory').innerHTML = history().map(h => `
    <div class="phone-row phone-history-item">
      <div class="phone-history-thumb">${historyThumbHtml(h)}</div>
      <div class="phone-history-content">
        <b>${esc(h.name || h.code || 'Producto')}</b>
        <small>
          SKU: ${esc(h.sku || h.code || '-')}
          · ${esc(h.date || '-')}
        </small>
        <small>
          ${esc(h.status || '-')}
          ${h.qty ? ` · Cantidad: ${esc(h.qty)}` : ''}
          ${h.after != null ? ` · Stock final: ${esc(h.after)}` : ''}
        </small>
      </div>
    </div>
  `).join('') || '<div class="phone-row">Sin escaneos todavía</div>';
}

function addError(msg) {
  const arr = JSON.parse(localStorage.getItem('PHONE_SCAN_ERRORS') || '[]');

  arr.unshift({
    msg,
    date: new Date().toLocaleString('es-MX')
  });

  localStorage.setItem('PHONE_SCAN_ERRORS', JSON.stringify(arr.slice(0, 30)));
  renderErrors();
}

function renderErrors() {
  const arr = JSON.parse(localStorage.getItem('PHONE_SCAN_ERRORS') || '[]');

  $('#scanErrors').innerHTML = arr.map(e => `
    <div class="phone-row error">
      <b>${esc(e.msg)}</b>
      <small>${esc(e.date)}</small>
    </div>
  `).join('') || '<div class="phone-row">Sin errores</div>';
}


function updateCameraOptionLabel() {
  const label = cameraList[cameraIndex]?.label || 'Cámara automática';
  ['detailCameraSelected','uploadCameraSelected','traceCameraSelected'].forEach(id => {
    const el = $(`#${id}`);
    if (el) el.textContent = label;
  });
}

function pauseCameraDetection(alsoPauseVideo = true) {
  cameraScanPaused = true;
  clearTimeout(scannerResumeTimer);
  const video = activeScanner?.video;
  if (alsoPauseVideo && video && !video.paused) {
    try { video.pause(); } catch (_) {}
  }
}

async function resumeCameraDetection() {
  cameraScanPaused = false;
  const video = activeScanner?.video;
  if (video && video.srcObject) {
    try { await video.play(); } catch (_) {}
  }
}

function productOverlayThumb(data = {}) {
  const src = data.thumbnail || data.image || '';
  if (src) return `<img src="${esc(src)}" alt="${esc(data.name || 'Producto')}" loading="lazy">`;
  return '<div class="phone-scan-overlay-empty">📦</div>';
}

function showPhoneScanSuccessOverlay(data = {}, fallbackQty = 1, fallbackCode = '', durationMs = 2000) {
  document.querySelector('#phoneScanSuccessOverlay')?.remove();
  pauseCameraDetection(true);

  const qtyBefore = data.qty_before ?? '—';
  const qtyAdded = data.qty_added ?? fallbackQty ?? '—';
  const qtyAfter = data.qty_after ?? '—';
  const name = data.name || fallbackCode || 'Producto escaneado';
  const sku = data.sku || fallbackCode || '';

  const overlay = document.createElement('div');
  overlay.id = 'phoneScanSuccessOverlay';
  overlay.className = 'phone-scan-success-overlay';
  overlay.innerHTML = `
    <div class="phone-scan-success-card">
      <div class="phone-scan-success-thumb">${productOverlayThumb(data)}</div>
      <div class="phone-scan-success-info">
        <span class="phone-scan-ok-pill">✅ Producto escaneado</span>
        <h3>${esc(name)}</h3>
        <p>${esc(sku)}</p>
        <div class="phone-scan-success-kpis">
          <div><small>Había</small><b>${esc(qtyBefore)}</b></div>
          <div><small>Escaneaste</small><b>${esc(qtyAdded)}</b></div>
          <div><small>Ahora hay</small><b>${esc(qtyAfter)}</b></div>
        </div>
      </div>
    </div>`;

  document.body.appendChild(overlay);

  scannerResumeTimer = setTimeout(async () => {
    overlay.classList.add('leaving');
    setTimeout(() => overlay.remove(), 180);
    await resumeCameraDetection();
  }, Math.max(600, Number(durationMs || 2000)));
}

function showPhoneScanErrorPause(message = 'Error de lectura') {
  pauseCameraDetection(false);
  scannerResumeTimer = setTimeout(resumeCameraDetection, 1200);
  toast('error', message);
}


function closePhoneKeyboard(el){
  try { el?.blur?.(); } catch (_) {}
  try { document.activeElement?.blur?.(); } catch (_) {}
}

function askPostScanQuantity(code = '') {
  return new Promise(resolve => {
    document.querySelector('#phonePostScanQtyOverlay')?.remove();
    pauseCameraDetection(true);

    const overlay = document.createElement('div');
    overlay.id = 'phonePostScanQtyOverlay';
    overlay.className = 'phone-postscan-qty-overlay';
    overlay.innerHTML = `
      <div class="phone-postscan-qty-card">
        <div class="phone-postscan-icon">🔢</div>
        <h3>Cantidad a subir</h3>
        <p>SKU detectado: <b>${esc(code)}</b></p>
        <input id="phonePostScanQtyInput" type="number" inputmode="numeric" pattern="[0-9]*" min="1" step="1" placeholder="Cantidad" autocomplete="off">
        <div class="phone-postscan-actions">
          <button class="btn ghost" type="button" id="phonePostScanCancel">Cancelar</button>
          <button class="btn" type="button" id="phonePostScanConfirm">Subir</button>
        </div>
        <small>El teclado se abrirá automáticamente. Presiona Enter o Subir.</small>
      </div>`;
    document.body.appendChild(overlay);

    const input = $('#phonePostScanQtyInput');
    const cleanup = (qty = null) => {
      closePhoneKeyboard(input);
      overlay.classList.add('leaving');
      setTimeout(() => overlay.remove(), 160);
      resolve(qty);
    };

    const submit = () => {
      const qty = Math.floor(Number(input?.value || 0));
      if (!(qty > 0)) {
        input?.focus();
        toast('warn', 'Captura una cantidad mayor a 0.');
        return;
      }
      cleanup(qty);
    };

    $('#phonePostScanConfirm')?.addEventListener('click', submit);
    $('#phonePostScanCancel')?.addEventListener('click', () => cleanup(null));
    overlay.addEventListener('click', ev => {
      if (ev.target === overlay) cleanup(null);
    });
    input?.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        submit();
      }
    });

    setTimeout(() => {
      input?.focus();
      input?.click();
    }, 120);
  });
}

async function processUploadCode(rawCode, source = 'manual', options = {}) {
  if (source === 'camera') pauseCameraDetection(true);

  // Si está activo "Agregar cantidad post escaneo", la cámara NO debe ejecutar el +1 automático.
  // Solo permite subir inventario cuando ya viene la cantidad capturada en el modal.
  if (source === 'camera' && isPostScanQtyModeActive() && (options.forcedQty === null || options.forcedQty === undefined)) {
    resumeCameraAfterPlainScan(900);
    return;
  }

  const parsed = selectedUploadPayload(rawCode, options.forcedQty ?? null);
  const code = normalizeScanText(parsed.code);
  const qty = Math.max(1, Number(parsed.qty || 1));

  if (!code || uploadBusy) {
    if (source === 'camera') {
      clearTimeout(scannerResumeTimer);
      scannerResumeTimer = setTimeout(resumeCameraDetection, 900);
    }
    return;
  }

  uploadBusy = true;

  $('#uploadLastResult').innerHTML = '<div class="phone-loading">Subiendo inventario...</div>';

  try {
    const payload = {
      text: code,
      code,
      sku: code,
      qty
    };

    const res = await apiPost('/orders/scan-sku', payload);
    clearPhoneApiCache('/products');
    clearPhoneApiCache('/orders');
    const data = res?.data || res || {};

    const arr = history();

    arr.unshift({
      code: codeForDisplay(code),
      sku: data.sku || code,
      name: data.name || codeForDisplay(code),
      thumbnail: data.thumbnail || '',
      qty: data.qty_added || qty,
      after: data.qty_after,
      date: new Date().toLocaleString('es-MX'),
      status: `Subido correctamente${source === 'camera' ? ' con cámara' : ''}`
    });

    saveHistory(arr);

    $('#uploadCode').value = '';

    $('#uploadLastResult').innerHTML = `
      <div class="phone-row success">
        <b>${esc(data.name || 'Producto actualizado')}</b>
        <small>
          SKU: ${esc(data.sku || code)}
          · Agregado: ${esc(data.qty_added ?? qty)}
          · Final: ${esc(data.qty_after ?? '-')}
        </small>
      </div>`;

    if (source === 'camera') {
      showPhoneScanSuccessOverlay(data, qty, code, options.overlayMs || 2000);
    } else {
      toast('success', `Inventario actualizado: +${qty}`);
    }
  } catch (e) {
    addError(`${code}: ${e.message}`);

    const arr = history();

    arr.unshift({
      code: codeForDisplay(code),
      sku: code,
      name: codeForDisplay(code),
      qty,
      date: new Date().toLocaleString('es-MX'),
      status: 'Error'
    });

    saveHistory(arr);

    $('#uploadLastResult').innerHTML = `
      <div class="phone-row error">
        <b>No se pudo subir</b>
        <small>${esc(e.message)}</small>
      </div>`;

    if (source === 'camera') {
      showPhoneScanErrorPause(e.message);
    } else {
      toast('error', e.message);
    }
  } finally {
    setTimeout(() => {
      uploadBusy = false;
    }, 650);
  }
}

function scheduleUploadAutoProcess() {
  if (suppressNextUploadInputAuto || isPostScanQtyModeActive()) {
    clearTimeout(uploadInputTimer);
    return;
  }

  const input = $('#uploadCode');
  const value = normalizeScanText(input?.value);

  if (!value) return;

  clearTimeout(uploadInputTimer);

  uploadInputTimer = setTimeout(() => {
    const finalValue = normalizeScanText(input.value);

    if (!finalValue) return;

    const now = Date.now();

    if (finalValue === lastAutoUploadValue && now - lastAutoUploadAt < 1200) {
      return;
    }

    lastAutoUploadValue = finalValue;
    lastAutoUploadAt = now;
    lastScan = { value: finalValue, at: now };

    processUploadCode(finalValue, 'scanner');
  }, 55);
}

function scheduleDetailAutoSearch() {
  clearTimeout(detailInputTimer);

  detailInputTimer = setTimeout(() => {
    const code = normalizeScanText($('#detailCode').value);
    if (code) showDetails(code);
  }, 350);
}

function scheduleTraceAutoSearch() {
  clearTimeout(traceInputTimer);

  traceInputTimer = setTimeout(() => {
    const code = normalizeScanText($('#traceCode').value);
    if (code) showTrace(code);
  }, 350);
}

$('#uploadScan').onclick = () => processUploadCode($('#uploadCode').value, 'manual');

$('#uploadCode').addEventListener('input', scheduleUploadAutoProcess);

$('#uploadCode').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
  }
});

$('#detailCode').addEventListener('input', scheduleDetailAutoSearch);

$('#detailCode').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    showDetails($('#detailCode').value);
  }
});

$('#traceCode').addEventListener('input', scheduleTraceAutoSearch);

$('#traceCode').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    showTrace($('#traceCode').value);
  }
});

$('#uploadQtyMode').addEventListener('change', () => {
  $('#uploadQty').disabled = !$('#uploadQtyMode').checked;
  if ($('#uploadQtyMode').checked) $('#uploadQty').focus();
});

$('#uploadPostScanQtyMode')?.addEventListener('change', () => {
  if ($('#uploadPostScanQtyMode')?.checked) {
    toast('success', 'Post escaneo activo: al leer con cámara se pedirá cantidad.');
  }
});

function stopActiveScanner() {
  if (activeScanner?.stream) {
    activeScanner.stream.getTracks().forEach(t => t.stop());
  }

  activeScanner = null;
}

function cameraScore(cam = {}) {
  const label = String(cam.label || '').toLowerCase();
  let score = 0;
  if (/back|rear|environment|trasera|principal|main|cámara posterior|camara posterior/.test(label)) score += 120;
  if (/wide|gran angular|ultra|0\.5/.test(label)) score += 15;
  if (/tele|telephoto|2x|3x/.test(label)) score += 8;
  if (/front|selfie|frontal/.test(label)) score -= 220;
  if (/virtual|obs|screen|pantalla/.test(label)) score -= 80;
  if (cam.deviceId && cam.deviceId === localStorage.getItem(PHONE_BEST_CAMERA_KEY)) score += 500;
  return score;
}

async function loadCameraList() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videos = devices.filter(d => d.kind === 'videoinput');
    const sorted = [...videos].sort((a, b) => cameraScore(b) - cameraScore(a));
    cameraList = sorted;

    const savedId = localStorage.getItem(PHONE_BEST_CAMERA_KEY);
    const savedIndex = savedId ? cameraList.findIndex(cam => cam.deviceId === savedId) : -1;
    if (savedIndex >= 0) cameraIndex = savedIndex;
    else cameraIndex = 0;

    updateCameraOptionLabel();
    return cameraList;
  } catch {
    cameraList = [];
    updateCameraOptionLabel();
    return [];
  }
}

function getActiveTrack() {
  return activeScanner?.stream?.getVideoTracks?.()[0] || null;
}

async function applyCameraTuning(track, zoomValue = null) {
  if (!track) return;

  try {
    const caps = track.getCapabilities?.() || {};
    const advanced = [];

    if (caps.focusMode?.includes('continuous')) {
      advanced.push({ focusMode: 'continuous' });
    } else if (caps.focusMode?.includes('single-shot')) {
      advanced.push({ focusMode: 'single-shot' });
    }

    if (caps.zoom) {
      const min = Number(caps.zoom.min || 1);
      const max = Number(caps.zoom.max || 1);
      const idealZoom = zoomValue || 1.5;
      const zoom = Math.min(Math.max(idealZoom, min), max);

      advanced.push({ zoom });
    }

    if (advanced.length) {
      await track.applyConstraints({ advanced });
    }
  } catch (e) {
    console.warn('La cámara no permitió ajustar enfoque/zoom:', e.message);
  }
}

async function focusActiveCamera() {
  const track = getActiveTrack();

  if (!track) {
    toast('warn', 'Primero abre la cámara');
    return;
  }

  try {
    const caps = track.getCapabilities?.() || {};

    if (caps.focusMode?.includes('single-shot')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] });
      toast('success', 'Enfoque aplicado');
      return;
    }

    if (caps.focusMode?.includes('continuous')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
      toast('success', 'Autoenfoque activo');
      return;
    }

    toast('warn', 'Este teléfono no permite enfocar desde navegador');
  } catch {
    toast('error', 'No se pudo enfocar');
  }
}

async function setActiveZoom(value) {
  const track = getActiveTrack();

  if (!track) {
    toast('warn', 'Primero abre la cámara');
    return;
  }

  try {
    await applyCameraTuning(track, Number(value));
    toast('success', `Zoom ${value}x aplicado`);
  } catch {
    toast('warn', 'Este teléfono no permite controlar zoom');
  }
}

const waitCameraRelease = ms => new Promise(resolve => setTimeout(resolve, ms));

function buildCameraConstraints({ deviceId = null, exactDevice = false, preferBack = true } = {}) {
  const video = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 }
  };

  if (deviceId) {
    video.deviceId = exactDevice ? { exact: deviceId } : { ideal: deviceId };
  }

  if (preferBack && !exactDevice) {
    video.facingMode = { ideal: 'environment' };
  }

  return { video, audio: false };
}

async function safeGetUserMedia(constraints) {
  return navigator.mediaDevices.getUserMedia(constraints);
}

async function getCameraStream(forcedDeviceId = null) {
  await loadCameraList();

  // Cuando el usuario presiona "cambiar cámara" sí intentamos abrir esa cámara exacta.
  // Si el teléfono todavía no liberó la cámara anterior, damos una segunda oportunidad.
  if (forcedDeviceId) {
    try {
      return await safeGetUserMedia(buildCameraConstraints({ deviceId: forcedDeviceId, exactDevice: true, preferBack: false }));
    } catch (_) {
      await waitCameraRelease(250);
      try {
        return await safeGetUserMedia(buildCameraConstraints({ deviceId: forcedDeviceId, exactDevice: true, preferBack: false }));
      } catch (_) {}
    }

    // Fallback permisivo: si exact falla en iPhone/Android, pedimos el deviceId como ideal.
    try {
      return await safeGetUserMedia(buildCameraConstraints({ deviceId: forcedDeviceId, exactDevice: false, preferBack: false }));
    } catch (_) {}
  }

  // Al abrir la cámara por primera vez NO forzamos deviceId exact.
  // Esto evita el error de permisos/cámara bloqueada cuando el navegador trae un ID viejo guardado.
  const savedId = localStorage.getItem(PHONE_BEST_CAMERA_KEY);
  if (savedId) {
    try {
      return await safeGetUserMedia(buildCameraConstraints({ deviceId: savedId, exactDevice: false, preferBack: true }));
    } catch (_) {
      localStorage.removeItem(PHONE_BEST_CAMERA_KEY);
    }
  }

  if (cameraList.length) {
    const selected = cameraList[cameraIndex % cameraList.length];
    if (selected?.deviceId) {
      try {
        return await safeGetUserMedia(buildCameraConstraints({ deviceId: selected.deviceId, exactDevice: false, preferBack: true }));
      } catch (_) {}
    }
  }

  try {
    return await safeGetUserMedia(buildCameraConstraints({ preferBack: true }));
  } catch (_) {}

  // Último recurso: deja que el navegador elija cualquier cámara disponible.
  return await navigator.mediaDevices.getUserMedia({
    video: true,
    audio: false
  });
}


function shouldAcceptCameraCode(raw) {
  const code = normalizeScanText(raw);
  if (!code) return false;

  const now = Date.now();

  if (cameraScanPaused || now < cameraHardLockUntil) return false;

  if (code === cameraLastAcceptedValue && now - cameraLastAcceptedAt < CAMERA_SAME_CODE_COOLDOWN_MS) {
    return false;
  }

  if (code === lastScan.value && now - lastScan.at < CAMERA_SAME_CODE_COOLDOWN_MS) {
    return false;
  }

  cameraLastAcceptedValue = code;
  cameraLastAcceptedAt = now;
  lastScan = { value: code, at: now };
  cameraHardLockUntil = now + 2100;
  pauseCameraDetection(true);
  return true;
}

function resumeCameraAfterPlainScan(delay = 1400) {
  clearTimeout(scannerResumeTimer);
  scannerResumeTimer = setTimeout(async () => {
    await resumeCameraDetection();
  }, delay);
}

async function startCamera({ videoId, onCode, mode, forcedDeviceId = null }) {
  const hadActiveStream = Boolean(activeScanner?.stream);
  stopActiveScanner();
  if (hadActiveStream) {
    await waitCameraRelease(180);
  }
  cameraScanPaused = false;
  cameraHardLockUntil = 0;

  const video = $(`#${videoId}`);
  lastCameraMode = { videoId, onCode, mode };

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Tu navegador no permite usar cámara.');
    }

    const stream = await getCameraStream(forcedDeviceId);
    const track = stream.getVideoTracks()[0];
    const settings = track.getSettings?.() || {};
    if (settings.deviceId) {
      localStorage.setItem(PHONE_BEST_CAMERA_KEY, settings.deviceId);
      const idx = cameraList.findIndex(cam => cam.deviceId === settings.deviceId);
      if (idx >= 0) cameraIndex = idx;
      updateCameraOptionLabel();
    }

    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;

    await video.play();

    activeScanner = { stream, video, onCode, mode };

    await applyCameraTuning(track, 1.5);

    if ('BarcodeDetector' in window) {
      const det = new BarcodeDetector({
        formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e']
      });

      let busy = false;

      const loop = async () => {
        if (!activeScanner || activeScanner.video !== video) return;

        if (!cameraScanPaused && !busy && video.readyState >= 2) {
          busy = true;

          try {
            const codes = await det.detect(video);
            const raw = normalizeScanText(codes[0]?.rawValue);
            const now = Date.now();

            if (raw && shouldAcceptCameraCode(raw)) {
              await onCode(raw);
              if (mode !== 'upload') {
                resumeCameraAfterPlainScan(1400);
              }
            }
          } catch (_) {}

          busy = false;
        }

        requestAnimationFrame(loop);
      };

      loop();
    } else {
      addError('Tu navegador no soporta lector QR nativo. Usa Chrome/Android o scanner físico.');
      toast('warn', 'Este navegador no soporta BarcodeDetector');
    }
  } catch (e) {
    const rawMessage = e?.message || 'No se pudo abrir la cámara.';
    const friendlyMessage = /permission|denied|notallowed/i.test(rawMessage)
      ? 'No se pudo abrir la cámara. Verifica permiso de cámara y usa HTTPS o localhost.'
      : rawMessage;
    addError(friendlyMessage);
    toast('error', friendlyMessage);
  }
}

async function switchCamera() {
  if (cameraSwitching) return;

  if (!lastCameraMode) {
    toast('warn', 'Primero abre la cámara');
    return;
  }

  cameraSwitching = true;

  try {
    await loadCameraList();

    if (cameraList.length <= 1) {
      toast('warn', 'No se detectaron más cámaras disponibles');
      return;
    }

    const currentTrack = getActiveTrack();
    const currentDeviceId = currentTrack?.getSettings?.().deviceId || localStorage.getItem(PHONE_BEST_CAMERA_KEY) || '';
    const currentIndex = currentDeviceId ? cameraList.findIndex(cam => cam.deviceId === currentDeviceId) : cameraIndex;
    cameraIndex = ((currentIndex >= 0 ? currentIndex : cameraIndex) + 1) % cameraList.length;

    const selected = cameraList[cameraIndex];
    if (!selected?.deviceId) {
      toast('warn', 'No se pudo identificar la siguiente cámara');
      return;
    }

    localStorage.setItem(PHONE_BEST_CAMERA_KEY, selected.deviceId);
    updateCameraOptionLabel();

    await startCamera({ ...lastCameraMode, forcedDeviceId: selected.deviceId });

    const activeDeviceId = getActiveTrack()?.getSettings?.().deviceId || '';
    const activeIndex = activeDeviceId ? cameraList.findIndex(cam => cam.deviceId === activeDeviceId) : -1;
    if (activeIndex >= 0) cameraIndex = activeIndex;

    const label = cameraList[cameraIndex]?.label || selected.label || `Cámara ${cameraIndex + 1}`;
    updateCameraOptionLabel();
    toast('success', `Cámara cambiada a ${label}`);
  } finally {
    cameraSwitching = false;
  }
}


function toggleCameraOptions(panelId, buttonId) {
  const panel = $(`#${panelId}`);
  const btn = $(`#${buttonId}`);
  if (!panel) return;
  panel.classList.toggle('hidden');
  if (btn) btn.textContent = panel.classList.contains('hidden') ? '⚙️ Opciones de cámara' : '✖ Ocultar opciones';
}

$('#toggleDetailCameraOptions').onclick = () => toggleCameraOptions('detailCameraOptions', 'toggleDetailCameraOptions');
$('#toggleUploadCameraOptions').onclick = () => toggleCameraOptions('uploadCameraOptions', 'toggleUploadCameraOptions');
$('#toggleTraceCameraOptions').onclick = () => toggleCameraOptions('traceCameraOptions', 'toggleTraceCameraOptions');

$('#openDetailCamera').onclick = () => startCamera({
  videoId: 'detailVideo',
  mode: 'detail',
  onCode: async code => {
    $('#detailCode').value = code;
    await showDetails(code);
  }
});

$('#openUploadCamera').onclick = () => startCamera({
  videoId: 'uploadVideo',
  mode: 'upload',
  onCode: async code => {
    setUploadCodeSilently(code);

    if (isPostScanQtyModeActive()) {
      const qty = await askPostScanQuantity(code);
      if (!(qty > 0)) {
        resumeCameraAfterPlainScan(900);
        return;
      }
      await processUploadCode(code, 'camera', { forcedQty: qty, overlayMs: 1000 });
      return;
    }

    await processUploadCode(code, 'camera');
  }
});

$('#openTraceCamera').onclick = () => startCamera({
  videoId: 'traceVideo',
  mode: 'trace',
  onCode: async code => {
    $('#traceCode').value = code;
    await showTrace(code);
  }
});

$('#focusDetailCamera').onclick = focusActiveCamera;
$('#focusUploadCamera').onclick = focusActiveCamera;
$('#focusTraceCamera').onclick = focusActiveCamera;

$('#zoomDetail1').onclick = () => setActiveZoom(1);
$('#zoomDetail15').onclick = () => setActiveZoom(1.5);
$('#zoomDetail2').onclick = () => setActiveZoom(2);

$('#zoomUpload1').onclick = () => setActiveZoom(1);
$('#zoomUpload15').onclick = () => setActiveZoom(1.5);
$('#zoomUpload2').onclick = () => setActiveZoom(2);

$('#zoomTrace1').onclick = () => setActiveZoom(1);
$('#zoomTrace15').onclick = () => setActiveZoom(1.5);
$('#zoomTrace2').onclick = () => setActiveZoom(2);

$('#switchDetailCamera').onclick = switchCamera;
$('#switchUploadCamera').onclick = switchCamera;
$('#switchTraceCamera').onclick = switchCamera;

window.addEventListener('pagehide', stopActiveScanner);
window.addEventListener('beforeunload', stopActiveScanner);

renderHistory();
renderErrors();

try {
  const pick = JSON.parse(localStorage.getItem('PHONE_LAST_PICK') || 'null');
  if (pick) showDetails(pick);
} catch {}