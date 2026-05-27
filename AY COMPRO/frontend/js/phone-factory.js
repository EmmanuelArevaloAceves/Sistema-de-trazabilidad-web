
import { apiGet, apiPost } from './api.js';
import { $, $$, phoneShell, bottomNav, wireGlobalSearch, esc, num, toast, safeImg, apiGetFast, optimizePhoneImages, clearPhoneApiCache } from './phone-common.js';
const authUser = (()=>{ try{return JSON.parse(localStorage.getItem('AY_AUTH_USER')||'{}')}catch{return {}} })();
const normalizePerm = (v) => String(v || "").trim().toLowerCase();
const authPerms = new Set((authUser.permissions||[]).map(normalizePerm).filter(Boolean));
const BORDADO_ONLY = authPerms.has('bordado') && authPerms.size === 1;
if(BORDADO_ONLY) document.body.classList.add('bordado-only');

$('#phoneApp').innerHTML = `${phoneShell('Fábrica móvil','Dash · Pedidos · Inventario · Catálogos')}
<main class="phone-main"><section class="phone-card"><div class="phone-tabs"><button data-tab="dash">Dash</button><button data-tab="proceso">Proceso</button><button data-tab="terminados">Terminados</button><button data-tab="inventario">Inventario</button>${BORDADO_ONLY ? '' : '<button data-tab="catalogos">Catálogos</button>'}</div></section>
<section class="phone-card phone-panel" id="panel-dash"><h2>Dashboard fábrica</h2><div id="factoryDash" class="phone-list"></div><a class="btn wide" href="factory-dashboard.html">Abrir vista completa</a></section>
<section class="phone-card phone-panel" id="panel-proceso"><h2>Pedidos en proceso</h2><div id="factoryProcess" class="phone-list"></div><a class="btn wide" href="factory-orders.html">Abrir en proceso</a></section>
<section class="phone-card phone-panel" id="panel-terminados"><h2>Terminados</h2><div id="factoryFinished" class="phone-list"></div><a class="btn wide" href="factory-finished.html">Abrir terminados</a></section>
<section class="phone-card phone-panel" id="panel-inventario">
  <h2>Inventario</h2>
  <div class="phone-inventory-tabs" id="phoneInventoryTabs">
    <button class="active" data-inventory-kind="caps">🧢 Gorras</button>
    <button data-inventory-kind="threads">🧵 Hilos</button>
    <button data-inventory-kind="evas">⬛ EVA</button>
    <button data-inventory-kind="all">📦 Todo</button>
  </div>
  <div id="factoryInventorySummary" class="phone-inventory-summary"></div>
  <div id="factoryInventory" class="phone-list"></div>
  <a class="btn wide" href="factory-inventory.html">Abrir inventario</a>
</section>
${BORDADO_ONLY ? '' : '<section class="phone-card phone-panel" id="panel-catalogos"><h2>Catálogos</h2><div id="factoryCatalogs" class="phone-list"></div><a class="btn wide" href="factory-catalogs.html">Abrir catálogos</a></section>'}</main>${bottomNav()}`;

function setTab(t){
  $$('.phone-tabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));
  $$('.phone-panel').forEach(p=>p.classList.toggle('hidden',!p.id.endsWith(t)));
}
$$('.phone-tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
setTab('dash');

wireGlobalSearch(r=>{
  localStorage.setItem('PHONE_LAST_PICK',JSON.stringify(r?.item||{}));
  location.href='phone-scanner.html?tab=trazabilidad';
});

const row = (title, value='', meta='') => `
  <div class="phone-row">
    <b>${esc(title)}</b>
    ${value ? `<small>${esc(value)}</small>` : ''}
    ${meta ? `<small>${esc(meta)}</small>` : ''}
  </div>`;

const stat = (label, value, foot='') => `
  <div class="phone-stat">
    <strong>${esc(String(value))}</strong>
    <span>${esc(label)}</span>
    ${foot ? `<small>${esc(foot)}</small>` : ''}
  </div>`;

const section = (title, rows, extraClass='') => `
  <section class="phone-subsection ${extraClass}">
    <h3>${esc(title)}</h3>
    <div class="phone-list">${rows}</div>
  </section>`;

function asArray(value){
  if(Array.isArray(value)) return value;
  if(!value) return [];
  if(Array.isArray(value.items)) return value.items;
  if(Array.isArray(value.rows)) return value.rows;
  if(Array.isArray(value.data)) return value.data;
  return [];
}



function hasAreaPhone(a){ return a && typeof a === 'object' && Object.prototype.hasOwnProperty.call(a,'id'); }
function areaPhone(x, key){ return Number(x?.area_stock?.[key] || 0); }
function qtyPhone(v){
  const n = Number(v || 0);
  if(Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/\.00$/, '');
}
function areaMapPhone(x={}){
  return {
    almacen_qty: hasAreaPhone(x.area_stock) ? areaPhone(x,'almacen_qty') : 0,
    fabrica_qty: hasAreaPhone(x.area_stock) ? areaPhone(x,'fabrica_qty') : Number(x.current_qty || x.qty || x.stock || 0),
    seguimiento_qty: areaPhone(x,'seguimiento_qty'),
    terminado_qty: areaPhone(x,'terminado_qty'),
    venta_qty: areaPhone(x,'venta_qty'),
    merma_qty: areaPhone(x,'merma_qty')
  };
}
function totalPhoneInventory(a={}){
  return Number(a.almacen_qty||0) + Number(a.fabrica_qty||0) + Number(a.seguimiento_qty||0) + Number(a.terminado_qty||0) + Number(a.venta_qty||0);
}
function inventoryTypeLabel(x={}){
  return x.material_type || x.type || (x.photo_url ? 'GORRA' : x.color_hex || x.hex_value ? 'MATERIAL' : 'INVENTARIO');
}
function inventoryVisual(x={}){
  if(x.photo_url) return `<img src="${esc(safeImg(x.photo_url))}" alt="${esc(x.name || 'Inventario')}">`;
  const bg = x.color_hex || x.hex_value || '#dbeafe';
  return `<span class="phone-inventory-swatch" style="background:${esc(bg)}"></span>`;
}
function phoneInventoryCard(x={}){
  const areas = areaMapPhone(x);
  const chips = [
    ['Almacén', areas.almacen_qty],
    ['Fábrica', areas.fabrica_qty],
    ['Seguimiento', areas.seguimiento_qty],
    ['Terminado', areas.terminado_qty],
    ['Venta', areas.venta_qty],
    ['Merma', areas.merma_qty]
  ];
  const unit = x.material_type === 'HILO' ? 'conos' : (x.material_type === 'EVA' ? 'hojas' : 'pzs');
  return `<article class="phone-inventory-card">
    <div class="phone-inventory-media">${inventoryVisual(x)}</div>
    <div class="phone-inventory-copy">
      <b>${esc(x.name || x.product_name || x.sku || 'Material')}</b>
      <small>${esc(x.sku || '')}</small>
      <small>${esc(inventoryTypeLabel(x))}</small>
    </div>
    <div class="phone-inventory-total">
      <strong>${qtyPhone(totalPhoneInventory(areas))}</strong>
      <span>${esc(unit)}</span>
    </div>
    <div class="phone-inventory-chip-grid">${chips.map(([label,val]) => `
      <div class="phone-inventory-chip">
        <span>${esc(label)}</span>
        <b>${qtyPhone(val)}</b>
      </div>`).join('')}</div>
  </article>`;
}

let phoneInventoryData = { caps: [], threads: [], evas: [], all: [] };
let phoneInventoryKind = 'caps';

function inventoryLabel(kind){
  if(kind === 'caps') return 'Gorras';
  if(kind === 'threads') return 'Hilos';
  if(kind === 'evas') return 'EVA';
  return 'Todo';
}
function inventoryUnitByKind(kind){
  if(kind === 'threads') return 'conos';
  if(kind === 'evas') return 'hojas';
  return 'pzs';
}
function renderPhoneInventory(){
  const list = phoneInventoryData[phoneInventoryKind] || [];
  const box = $('#factoryInventory');
  const summary = $('#factoryInventorySummary');
  $$('#phoneInventoryTabs [data-inventory-kind]').forEach(btn=>{
    btn.classList.toggle('active', btn.dataset.inventoryKind === phoneInventoryKind);
    const count = (phoneInventoryData[btn.dataset.inventoryKind] || []).length;
    const base = btn.textContent.replace(/\s*\(.*\)$/,'');
    btn.textContent = `${base} (${count})`;
  });
  if(summary){
    const total = list.reduce((sum, x)=>sum + totalPhoneInventory(areaMapPhone(x)), 0);
    summary.innerHTML = `<b>${esc(inventoryLabel(phoneInventoryKind))}</b><span>${qtyPhone(total)} ${esc(inventoryUnitByKind(phoneInventoryKind))} en ${list.length} registros</span>`;
  }
  if(!box) return;
  box.className = list.length ? 'phone-inventory-grid' : 'phone-list';
  box.innerHTML = list.length
    ? list.slice(0, 80).map(x => phoneInventoryCard(x)).join('')
    : row(`Sin ${inventoryLabel(phoneInventoryKind).toLowerCase()}`, 'No hay inventario para este apartado.');
  optimizePhoneImages(box);
}

document.addEventListener('click', ev=>{
  const btn = ev.target.closest?.('[data-inventory-kind]');
  if(!btn) return;
  phoneInventoryKind = btn.dataset.inventoryKind || 'caps';
  renderPhoneInventory();
}, true);


function moneyCompact(v){
  const n = Number(v || 0);
  return n.toLocaleString('es-MX');
}

function orderTitle(o={}){ return o.source_product_name || o.global_cap_name || o.cap_name || o.design_name || o.order_sku || 'Pedido fábrica'; }
function orderSku(o={}){ return o.source_product_sku || o.global_cap_sku || o.cap_sku || o.order_sku || ''; }
function orderImage(o={}){ return o.finish_photo_url || o.image_file_url || asArray(o.sections).find(s => s.section_photo_url)?.section_photo_url || ''; }
function capImage(o={}){ return o.cap_photo_url || o.global_cap_photo_url || o.cap_image_url || ''; }
function capModelName(o={}){ return o.cap_model_name || o.global_cap_name || o.cap_name || 'Sin modelo'; }
function capModelSku(o={}){ return o.cap_model_sku || o.global_cap_sku || o.cap_sku || ''; }
function priorityText(o={}){ return o.priority_level || o.priority || 'MEDIA'; }

function fileChip(url, label){
  if(!url) return '';
  return `<a class="phone-download-chip" href="${esc(safeImg(url))}" target="_blank" download>${esc(label)}</a>`;
}

function stepEvaText(st={}){
  return st.eva_name || st.eva_sku || st.eva_code || st.eva_hex || (st.factory_eva_id ? 'EVA capturada' : '');
}

function threadStepsMobile(section={}){
  const steps = Array.isArray(section.thread_steps) ? section.thread_steps : [];
  if(!steps.length) return '<div class="phone-order-step"><div class="phone-order-step-copy"><b>Sin hilo capturado</b><small>No hay pasos de color registrados.</small></div></div>';
  return steps.map((st, i) => {
    const stitches = Number(st.notes || st.stitches || 0);
    const meters = stitches ? `${(stitches * 0.006).toFixed(2)} m aprox.` : '';
    const eva = stepEvaText(st);
    return `<div class="phone-order-step">
      <span class="phone-step-num">${i+1}</span>
      <span class="phone-color-dot" style="background:${esc(st.color_hex || '#000')}"></span>
      <div class="phone-order-step-copy">
        <b>${esc(st.thread_name || st.thread_sku || 'Color')}</b>
        <small>${esc(st.thread_sku || '')}</small>
        <small>${stitches ? `${moneyCompact(stitches)} puntadas · ${esc(meters)}` : esc(st.notes || 'Sin puntadas registradas')}</small>
      </div>
      ${eva ? `<div class="phone-eva-badge"><span class="phone-color-dot" style="background:${esc(st.eva_hex || '#000')}"></span><small><b>EVA:</b> ${esc(eva)}</small></div>` : ''}
    </div>`;
  }).join('');
}

function sectionMobileCard(section={}, idx=0){
  const evaSummary = section.eva_summary || asArray(section.thread_steps).map(stepEvaText).filter(Boolean).join(', ') || 'Sin EVA';
  const notes = String(section.followup_notes || section.special_checks || '').trim();
  return `<article class="phone-order-section-card">
    <div class="phone-order-section-head">
      <div>
        <span class="phone-mini-pill">Apartado ${idx+1}</span>
        <h4>${esc(section.design_name || 'Sin diseño')}</h4>
        <p>${esc(section.embroidery_type || 'FRONTAL')}${section.machine_name ? ` · ${esc(section.machine_name)}` : ''}</p>
      </div>
      <div class="phone-order-metric">${moneyCompact(section.stitch_count || 0)} puntadas</div>
    </div>
    <div class="phone-order-section-image">${section.section_photo_url || section.image_file_url ? `<img src="${esc(safeImg(section.section_photo_url || section.image_file_url))}" alt="Diseño">` : '<div class="phone-order-empty">Sin imagen</div>'}</div>
    <div class="phone-order-grid">
      <div class="phone-order-kv"><b>Diseño</b><small>${esc(section.design_name || 'Sin nombre')}</small></div>
      <div class="phone-order-kv"><b>Puntadas</b><small>${moneyCompact(section.stitch_count || 0)}</small></div>
      <div class="phone-order-kv"><b>Medidas</b><small>${esc(Number(section.width_mm || 0))} × ${esc(Number(section.height_mm || 0))} mm</small></div>
      <div class="phone-order-kv"><b>Área</b><small>${moneyCompact(Number(section.area_mm2 || 0).toFixed(2))} mm²</small></div>
      <div class="phone-order-kv"><b>Hilo aprox.</b><small>${Number(section.thread_length_m || 0).toFixed(2)} m</small></div>
      <div class="phone-order-kv"><b>EVA</b><small>${esc(evaSummary)}</small></div>
    </div>
    <div class="phone-order-steps">${threadStepsMobile(section)}</div>
    <div class="phone-order-grid phone-order-bottom-grid">
      <div class="phone-order-note-card"><b>Notas anteriores</b><small>${esc(notes || 'Sin notas anteriores.')}</small></div>
      <div class="phone-order-files-card"><b>Descargas</b><div class="phone-order-files-wrap">${fileChip(section.dst_file_url, 'DST: ' + (section.dst_original_name || 'archivo.dst'))}${fileChip(section.dgt_file_url, 'DGT: ' + (section.dgt_original_name || 'archivo.dgt')) || ''}</div>${!(section.dst_file_url || section.dgt_file_url) ? '<small>Sin archivos disponibles.</small>' : ''}</div>
    </div>
  </article>`;
}

function phoneOrderMobileActions(order={}, mode='process'){
  const id = esc(order.id);
  if(mode === 'finished'){
    if(BORDADO_ONLY) return '';
    return `<div class="phone-order-mobile-actions phone-resend-box">
      <div class="phone-finish-title">
        <b>Reenviar pedido</b>
        <small>Regresa el pedido a proceso.</small>
      </div>
      <button class="btn warn phone-resend-order" type="button" data-phone-resend="${id}">Reenviar a proceso</button>
    </div>`;
  }
  const defaultQty = Number(order.total_pieces || order.assigned_qty || 0) || '';
  return `<div class="phone-order-mobile-actions phone-finish-box" data-phone-finish-box="${id}">
    <div class="phone-finish-title">
      <b>Marcar como terminado</b>
      <small>${BORDADO_ONLY ? 'Captura la cantidad terminada y sube la foto final.' : 'Captura la cantidad terminada y sube la foto final. ADMIN puede marcar la foto como opcional.'}</small>
    </div>
    <label>Cantidad terminada
      <input data-phone-finish-qty="${id}" type="number" min="0" step="1" inputmode="numeric" value="${esc(defaultQty)}" placeholder="Ej. ${esc(defaultQty || '12')}">
    </label>
    <label>Foto final
      <input data-phone-finish-file="${id}" type="file" accept="image/*" capture="environment">
    </label>
    ${BORDADO_ONLY ? '' : `<label class="phone-admin-check">
      <input data-phone-admin-check="${id}" type="checkbox"> Foto opcional ADMIN
    </label>`}
    <button class="btn success phone-finish-submit" type="button" data-phone-finish-submit="${id}">Marcar como TERMINADO</button>
  </div>`;
}

async function resendFactoryOrderMobile(id){
  const routes = [
    `/factory/orders/${id}/resend`,
    `/factory/orders/${id}/reenviar`,
    `/factory/orders/${id}/reopen`
  ];
  let lastError = null;
  for(const route of routes){
    try{ return await apiPost(route, {}); }
    catch(err){
      lastError = err;
      const msg = String(err?.message || '').toLowerCase();
      if(!msg.includes('404') && !msg.includes('not found') && !msg.includes('cannot post')) break;
    }
  }
  throw lastError || new Error('No se pudo reenviar el pedido');
}

function phoneOrderDetailsCard(order={}, mode='process'){
  const img = orderImage(order);
  const capImg = capImage(order);
  const summaryDate = mode === 'finished' ? (order.finished_at || order.updated_at || 'Terminado') : (order.created_at || order.updated_at || 'En proceso');
  const stateText = mode === 'finished' ? 'TERMINADO' : (order.status || 'EN PROCESO');
  return `<details class="phone-order-details-card">
    <summary>
      <div class="phone-order-summary-head">
        <div class="phone-order-summary-copy">
          <h3>#${esc(order.id)} ${esc(order.customer_name || 'Pedido fábrica')}</h3>
          <div class="phone-order-chip-row">
            <span class="phone-chip-soft">${num(order.total_pieces || order.assigned_qty || 0)} pzs</span>
            ${orderSku(order) ? `<span class="phone-chip-soft">SKU: ${esc(orderSku(order))}</span>` : ''}
          </div>
          <small>${esc(stateText)} · ${esc(summaryDate)}</small>
        </div>
        <div class="phone-summary-actions">
          ${mode === 'finished' ? (BORDADO_ONLY ? '' : `<button class="phone-summary-btn phone-resend-order" type="button" data-phone-resend="${esc(order.id)}">Reenviar</button>`) : `<button class="phone-summary-btn phone-open-finish" type="button" data-phone-open-finish="${esc(order.id)}">Terminar</button>`}
          <span class="phone-expand-indicator">Ver</span>
        </div>
      </div>
    </summary>
    <div class="phone-order-context">
      <div class="phone-order-topcard">
        <div class="phone-order-topcopy">
          <h4>#${esc(order.id)} — ${esc(order.order_sku || orderTitle(order))}</h4>
          <div class="phone-order-chip-row">
            <span class="phone-chip-soft">${num(order.total_pieces || order.assigned_qty || 0)} pzs</span>
            ${orderSku(order) ? `<span class="phone-chip-soft">SKU: ${esc(orderSku(order))}</span>` : ''}
            <span class="phone-chip-soft">Prioridad: ${esc(priorityText(order))}</span>
          </div>
        </div>
        ${img ? `<img class="phone-order-thumb" src="${esc(safeImg(img))}" alt="Miniatura del pedido">` : ''}
      </div>

      <div class="phone-order-general-card">
        <div class="phone-order-cap-image">${capImg ? `<img src="${esc(safeImg(capImg))}" alt="Modelo de gorra">` : '<div class="phone-order-empty">Sin foto de gorra</div>'}</div>
        <div class="phone-order-grid">
          <div class="phone-order-kv"><b>SKU del diseño</b><small>${esc(orderSku(order) || order.order_sku || 'Sin SKU')}</small></div>
          <div class="phone-order-kv"><b>Modelo de gorra</b><small>${esc(capModelName(order))}</small></div>
          ${capModelSku(order) ? `<div class="phone-order-kv"><b>SKU gorra</b><small>${esc(capModelSku(order))}</small></div>` : ''}
          ${order.customer_name ? `<div class="phone-order-kv"><b>Cliente</b><small>${esc(order.customer_name)}</small></div>` : ''}
          ${order.comments ? `<div class="phone-order-kv"><b>Comentarios</b><small>${esc(order.comments)}</small></div>` : ''}
          ${order.extra_notes ? `<div class="phone-order-kv"><b>Notas extra</b><small>${esc(order.extra_notes)}</small></div>` : ''}
        </div>
      </div>

      ${phoneOrderMobileActions(order, mode)}

      <div class="phone-order-sections-wrap">
        ${asArray(order.sections).map((s, idx) => sectionMobileCard(s, idx)).join('') || '<div class="phone-order-empty-card">Sin apartados registrados.</div>'}
      </div>
    </div>
  </details>`;
}

function parseFinishedDate(value){
  if(!value) return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if(m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getSundaySaturdayRange(base = new Date()){
  const start = new Date(base);
  start.setHours(0,0,0,0);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23,59,59,999);
  return { start, end };
}

function formatShortDate(d){
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
}

function currentSundayWeekPieces(finishedOrders=[]){
  const { start, end } = getSundaySaturdayRange();
  return asArray(finishedOrders).reduce((sum, o) => {
    const d = parseFinishedDate(o.finished_at || o.updated_at || o.created_at);
    if(!d || d < start || d > end) return sum;
    return sum + Number(o.total_pieces || o.finished_qty || 0);
  }, 0);
}

function renderFactoryDashboard(d = {}, adv = {}){
  const k = d.kpis || {};
  const goal = Number(localStorage.getItem('FACTORY_WEEKLY_GOAL') || 0);
  const done = currentSundayWeekPieces(asArray(d.finished_orders));
  const { start, end } = getSundaySaturdayRange();
  const percent = goal > 0 ? Math.min(100, Math.round((done / goal) * 100)) : 0;

  const statsHtml = `
    <div class="phone-stats-grid">
      ${stat('Terminados semana', num(k.finished_week || 0), 'pedidos')}
      ${stat('Piezas semana', num(k.pieces_week || 0), 'pzs')}
      ${stat('Pedidos activos', num(k.active_orders || 0), 'pedidos')}
      ${stat('Materiales', num(k.materials || 0), 'items')}
      ${stat('Críticos', num(k.critical_materials || 0), 'materiales')}
      ${stat('API', d && Object.keys(d).length ? 'Conectada' : 'Sin datos', 'backend')}
    </div>`;

  const goalHtml = `
    <section class="phone-subsection phone-goal-card">
      <h3>Meta semanal</h3>
      <div class="phone-goal-copy">
        <div class="phone-goal-pill">${goal ? `${percent}%` : '0%'}</div>
        <div>
          <b>${goal ? `${done}/${goal} pzs` : `${done} pzs`}</b>
          <small>${formatShortDate(start)} al ${formatShortDate(end)}</small>
        </div>
      </div>
      ${BORDADO_ONLY ? '' : `<div class="phone-goal-inputs">
        <input id="phoneWeeklyGoalInput" type="number" min="0" step="1" value="${goal || ''}" placeholder="Meta semanal">
        <button id="phoneSaveWeeklyGoal" class="btn" type="button">Guardar</button>
      </div>`}
    </section>`;

  const statusRows = asArray(d.status_breakdown).map(x =>
    row(x.status || 'Estado', `${num(x.total || 0)} pedidos`)
  ).join('') || row('Sin estados registrados');

  const shortageRows = asArray(adv.shortages).map(x =>
    row(x.sku_scanned || 'SKU', `Faltan ${num(x.missing_qty || 0)}`, `Producido ${num(x.produced_qty || 0)} · Escaneado ${num(x.scanned_qty || 0)}`)
  ).join('') || row('Sin faltantes detectados');

  const designRows = asArray(adv.top_designs).map(x =>
    row(x.name || 'Diseño', `${num(x.qty || 0)} pzs`)
  ).join('') || row('Sin diseños');

  const evaRows = asArray(adv.top_evas).map(x =>
    row(x.name || 'EVA', `${num(x.uses_qty || 0)} usos`)
  ).join('') || row('Sin EVA usada');

  const threadRows = asArray(adv.top_threads).map(x =>
    row(x.name || 'Hilo', `${num(x.uses_qty || 0)} usos`, x.hex || '')
  ).join('') || row('Sin hilos usados');

  const weeklyRows = asArray(d.weekly).map(w =>
    row(w.week_label || 'Semana', `${num(w.pieces || 0)} pzs`, `${num(w.finished_orders || 0)} pedidos terminados`)
  ).join('') || row('Sin producción por semana');

  const operatorRows = asArray(d.operators).map(o =>
    row(o.full_name || 'Operador', `${num(o.orders_done || 0)} pedidos · ${num(o.pieces_done || 0)} pzs`, o.role || 'Operador')
  ).join('') || row('Sin operadores');

  const orderRows = asArray(d.orders).map(o =>
    row(`#${o.id} ${o.customer_name || 'Pedido fábrica'}`, `${num(o.total_pieces || 0)} pzs`, `${o.status || ''} · ${o.created_at || ''}`)
  ).join('') || row('Sin pedidos de fábrica');

  const materialRows = asArray(d.materials).map(m =>
    row(m.name || 'Material', `${num(m.current_qty || 0)} ${m.unit || ''}`, `${m.material_type || ''} · ${m.sku || ''}`)
  ).join('') || row('Sin materiales');

  const wasteRows = asArray(adv.wastes).map(x =>
    row(x.design_name || x.source_product_name || x.order_sku || 'Merma', `Merma ${num(x.internal_waste_qty || 0)}`, `Asignadas ${num(x.assigned_qty || 0)} · Terminadas ${num(x.finished_qty || 0)}`)
  ).join('') || row('Sin mermas internas');

  const productRows = asArray(d.top_products).map(p =>
    row(p.product_name || 'Producto', `${num(p.pieces || 0)} pzs`)
  ).join('') || row('Sin producción por producto');

  $('#factoryDash').innerHTML = [
    statsHtml,
    goalHtml,
    section('Pedidos por estado', statusRows),
    section('Alertas de faltantes', shortageRows),
    section('Diseño más producido', designRows),
    section('Top 3 EVA más usadas', evaRows),
    section('Top 5 colores de hilo', threadRows),
    section('Producción por semana', weeklyRows),
    section('Operadores / empleados', operatorRows),
    section('Pedidos recientes', orderRows),
    section('Materiales', materialRows),
    section('Mermas internas', wasteRows),
    section('Productos con más producción', productRows)
  ].join('');

  $('#phoneSaveWeeklyGoal')?.addEventListener('click', ()=>{
    const next = Math.max(0, Number($('#phoneWeeklyGoalInput')?.value || 0));
    localStorage.setItem('FACTORY_WEEKLY_GOAL', String(next));
    renderFactoryDashboard(d, adv);
    toast('success', 'Meta semanal guardada');
  });
}

function bindPhoneFactoryOrderActions(){
  // Delegado global: funciona aunque la lista se vuelva a renderizar con load().
  // También evita que los botones dentro de <summary> solo abran/cierren el acordeón sin ejecutar acción.
  if(window.__AY_PHONE_FACTORY_ACTIONS_BOUND__) return;
  window.__AY_PHONE_FACTORY_ACTIONS_BOUND__ = true;

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest?.('[data-phone-open-finish],[data-phone-finish-submit],[data-phone-resend]');
    if(!btn) return;

    e.preventDefault();
    e.stopPropagation();

    if(btn.dataset.phoneOpenFinish !== undefined){
      const id = btn.dataset.phoneOpenFinish;
      const card = btn.closest('details');
      if(card) card.open = true;
      setTimeout(() => document.querySelector(`[data-phone-finish-box="${CSS.escape(String(id))}"]`)?.scrollIntoView({ behavior:'smooth', block:'center' }), 80);
      return;
    }

    if(btn.dataset.phoneFinishSubmit !== undefined){
      const id = btn.dataset.phoneFinishSubmit;
      const file = document.querySelector(`[data-phone-finish-file="${CSS.escape(String(id))}"]`)?.files?.[0];
      const admin = Boolean(document.querySelector(`[data-phone-admin-check="${CSS.escape(String(id))}"]`)?.checked);
      if(!file && !admin) return toast('error', 'Sube foto final o activa Foto opcional ADMIN.');

      const fd = new FormData();
      const qty = document.querySelector(`[data-phone-finish-qty="${CSS.escape(String(id))}"]`)?.value;
      if(qty) fd.append('finished_qty', qty);
      if(file) fd.append('finish_photo', file);
      if(admin) fd.append('admin', '1');

      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Guardando...';
      try{
        await apiPost(`/factory/orders/${id}/finish`, fd, true);
        toast('success', `Pedido #${id} terminado`);
        await load().finally(()=>optimizePhoneImages(document));
        setTab('terminados');
      }catch(err){
        toast('error', err.message || 'No se pudo terminar el pedido');
        btn.disabled = false;
        btn.textContent = originalText || 'Marcar como TERMINADO';
      }
      return;
    }

    if(btn.dataset.phoneResend !== undefined){
      const id = btn.dataset.phoneResend;
      if(!id) return toast('error', 'No se detectó el ID del pedido para reenviar.');
      if(!confirm(`¿Reenviar el pedido #${id} a pedidos en proceso?`)) return;

      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Reenviando...';
      try{
        await resendFactoryOrderMobile(id);
        toast('success', `Pedido #${id} reenviado a proceso`);
        await load().finally(()=>optimizePhoneImages(document));
        setTab('proceso');
      }catch(err){
        console.error('Error reenviando pedido mobile:', err);
        toast('error', err.message || 'No se pudo reenviar el pedido');
        btn.disabled = false;
        btn.textContent = originalText || 'Reenviar';
      }
      return;
    }
  }, true);
}

async function load(){
  let dashData = null;

  try{
    const [dashRes, advRes] = await Promise.all([
      apiGetFast('/factory/dashboard', { ttl: 25000 }),
      apiGetFast('/factory/metrics/advanced', { ttl: 25000 }).catch(() => ({ data: {} }))
    ]);
    dashData = dashRes?.data || {};
    const advData = advRes?.data || {};
    renderFactoryDashboard(dashData, advData);

    const listRes = await apiGetFast('/factory/orders/lists', { ttl: 20000 }).catch(() => ({ data: {} }));
    const createdOrders = Array.isArray(listRes?.data?.created_orders) ? listRes.data.created_orders : asArray(dashData.orders).filter(o => (o.status || '').toUpperCase() !== 'TERMINADO');
    const finishedOrders = Array.isArray(listRes?.data?.finished_orders) ? listRes.data.finished_orders : asArray(dashData.orders).filter(o => (o.status || '').toUpperCase() === 'TERMINADO');

    $('#factoryProcess').innerHTML = createdOrders.length
      ? createdOrders.map(o => phoneOrderDetailsCard(o, 'process')).join('')
      : row('Sin pedidos en proceso');

    $('#factoryFinished').innerHTML = finishedOrders.length
      ? finishedOrders.map(o => phoneOrderDetailsCard(o, 'finished')).join('')
      : row('Sin terminados');

    bindPhoneFactoryOrderActions();
  }catch(e){
    $('#factoryDash').innerHTML = row('API no disponible', e.message || 'No se pudo cargar el dashboard');
    $('#factoryProcess').innerHTML = row('Sin pedidos en proceso', e.message || 'Backend no disponible');
    $('#factoryFinished').innerHTML = row('Sin terminados', e.message || 'Backend no disponible');
  }

  try{
    const inv = (await apiGetFast('/factory/inventory/processes', { ttl: 30000 })).data || {};
    const sortInv = rows => rows.sort((a,b) => {
      const ta = totalPhoneInventory(areaMapPhone(a));
      const tb = totalPhoneInventory(areaMapPhone(b));
      if(tb !== ta) return tb - ta;
      return String(a.name || a.sku || '').localeCompare(String(b.name || b.sku || ''), 'es');
    });
    phoneInventoryData = {
      caps: sortInv(Array.isArray(inv.caps) ? inv.caps.map(x => ({ ...x, material_type:'GORRA' })) : []),
      threads: sortInv(Array.isArray(inv.threads) ? inv.threads.map(x => ({ ...x, material_type:'HILO' })) : []),
      evas: sortInv(Array.isArray(inv.evas) ? inv.evas.map(x => ({ ...x, material_type:'EVA' })) : []),
      all: []
    };
    phoneInventoryData.all = sortInv([
      ...phoneInventoryData.caps,
      ...phoneInventoryData.threads,
      ...phoneInventoryData.evas,
      ...(Array.isArray(inv.items) ? inv.items : [])
    ]);
    renderPhoneInventory();
  }catch(e){
    $('#factoryInventory').className = 'phone-list';
    $('#factoryInventory').innerHTML = row('Sin inventario', e.message || 'No disponible');
  }

  try{
    const c = (await apiGetFast('/factory/catalogs', { ttl: 60000 })).data || {};
    const arr = [
      ...(Array.isArray(c.colors) ? c.colors : []),
      ...(Array.isArray(c.evas) ? c.evas : []),
      ...(Array.isArray(c.threads) ? c.threads : []),
      ...(Array.isArray(c.caps) ? c.caps : [])
    ];
    if($('#factoryCatalogs')) $('#factoryCatalogs').innerHTML = arr.slice(0, 40)
      .map(x => row(x.name || x.color_name || x.sku || 'Catálogo', x.description || x.type || x.hex || '', x.sku || ''))
      .join('') || row('Sin catálogos');
  }catch(e){
    $('#factoryCatalogs') && ($('#factoryCatalogs').innerHTML = row('Sin catálogos', e.message || 'No disponible'));
  }
}

load().finally(()=>optimizePhoneImages(document));
