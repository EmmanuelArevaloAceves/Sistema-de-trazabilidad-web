import { apiGet, apiPost, apiPatch, apiDelete, getUploadUrl } from './api.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let branches = [];
let selectedBranchId = null;
const IMG_PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22300%22 viewBox=%220 0 300 300%22%3E%3Crect width=%22300%22 height=%22300%22 rx=%2226%22 fill=%22%23eef4ff%22/%3E%3Ctext x=%22150%22 y=%22164%22 font-size=%2264%22 text-anchor=%22middle%22%3E%F0%9F%8F%AC%3C/text%3E%3C/svg%3E";

function esc(v=''){return String(v??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]))}
function money(v){return `$${Number(v||0).toFixed(2)}`}
function img(url){return url?getUploadUrl(url):IMG_PLACEHOLDER}
function toast(type,msg){
  let box=$('#toastBox');
  if(!box){box=document.createElement('div');box.id='toastBox';box.className='toast-box';document.body.appendChild(box)}
  const el=document.createElement('div');el.className=`toast ${type}`;el.textContent=msg;box.appendChild(el);setTimeout(()=>el.remove(),3200);
}
function clearForm(){
  $('#branchFormTitle').textContent='Agregar sucursal';
  $('#branchId').value=''; $('#branchName').value=''; $('#branchDescription').value=''; $('#branchLocation').value=''; $('#branchActive').checked=true;
}
function editBranch(id){
  const b=branches.find(x=>Number(x.id)===Number(id)); if(!b)return;
  $('#branchFormTitle').textContent=`Editar ${b.name}`;
  $('#branchId').value=b.id; $('#branchName').value=b.name||''; $('#branchDescription').value=b.description||''; $('#branchLocation').value=b.location_text||''; $('#branchActive').checked=Number(b.is_active)!==0;
  window.scrollTo({top:0,behavior:'smooth'});
}
async function selectBranch(id){selectedBranchId=Number(id); renderBranches(); await loadBranchInventory(id); await loadBranchCash(id); await loadSyncLogs(id)}
function renderStats(){
  const active=branches.filter(b=>Number(b.is_active)!==0).length;
  const inv=branches.reduce((a,b)=>a+Number(b.inventory_qty||0),0);
  $('#branchStats').innerHTML=`<div class="stat"><span class="muted">Sucursales activas</span><h2>${active}</h2></div><div class="stat"><span class="muted">Piezas en sucursales</span><h2>${inv}</h2></div>`;
}
function renderBranches(){
  $('#branchesHint').textContent=`${branches.length} sucursal(es)`;
  $('#branchesBox').innerHTML=branches.length?`<div class="orders-list branch-list">${branches.map(b=>`<div class="order-card branch-card ${Number(b.id)===Number(selectedBranchId)?'selected':''}">
    <summary><div><b>🏬 ${esc(b.name)}</b><small>${esc(b.location_text||'Sin ubicación escrita')}</small></div><span class="badge ${Number(b.is_active)!==0?'green':'redsoft'}">${Number(b.is_active)!==0?'Activa':'Inactiva'}</span><b>${Number(b.inventory_qty||0)} pzs</b></summary>
    <div class="order-detail-grid"><section class="detail-box"><h3>Descripción</h3><p>${esc(b.description||'Sin descripción')}</p></section><section class="detail-box"><h3>Ubicación</h3><p>${esc(b.location_text||'Sin ubicación')}</p></section><section class="detail-box"><h3>Actividad</h3><p>Pedidos ligados: <b>${Number(b.orders_count||0)}</b></p><p>Inventario acumulado: <b>${Number(b.inventory_qty||0)} pzs</b></p></section></div>
    <div class="bulkbar"><button class="btn small" data-view-inventory="${b.id}">Ver inventario</button><button class="btn small dark" data-edit-branch="${b.id}">Editar</button><button class="btn small red" data-delete-branch="${b.id}">Desactivar</button></div>
  </div>`).join('')}</div>`:'<p class="muted">Aún no hay sucursales registradas.</p>';
  $$('[data-edit-branch]').forEach(btn=>btn.onclick=()=>editBranch(btn.dataset.editBranch));
  $$('[data-view-inventory]').forEach(btn=>btn.onclick=()=>selectBranch(btn.dataset.viewInventory));
  $$('[data-delete-branch]').forEach(btn=>btn.onclick=async()=>{try{await apiDelete(`/branches/${btn.dataset.deleteBranch}`);toast('success','Sucursal desactivada');await load()}catch(e){toast('error',e.message)}});
}
async function loadBranchInventory(id){
  const box=$('#branchInventoryBox'); box.innerHTML='<p class="muted">Cargando inventario...</p>';
  try{
    const rows=(await apiGet(`/branches/${id}/inventory`)).data||[];
    if(!rows.length){box.innerHTML='<p class="muted">Esta sucursal todavía no tiene inventario acumulado.</p>';return;}
    box.innerHTML=`<div class="table-wrap"><table class="table"><thead><tr><th>Producto</th><th>SKU</th><th>Color</th><th>Talla</th><th>Cantidad</th><th>Último pedido</th></tr></thead><tbody>${rows.map(r=>`<tr><td><div class="prodcell">${r.thumbnail?`<img class="mini square" src="${img(r.thumbnail)}" onerror="this.src='${IMG_PLACEHOLDER}'">`:''}<b>${esc(r.product_name||'Producto')}</b></div></td><td><small>${esc(r.sku||'')}</small></td><td>${esc(r.color_name||'')}</td><td>${esc([r.size_name,r.sub_size_name].filter(Boolean).join(' / '))}</td><td><b>${Number(r.qty||0)}</b></td><td>${r.last_order_id?`#${r.last_order_id}`:'N/A'}</td></tr>`).join('')}</tbody></table></div>`;
  }catch(e){box.innerHTML=`<p class="muted">${esc(e.message)}</p>`}
}

async function clearSelectedBranchInventory(){
  if(!selectedBranchId){toast('error','Selecciona una sucursal primero.');return;}
  const branch=branches.find(b=>Number(b.id)===Number(selectedBranchId));
  const label=branch?.name || `Sucursal #${selectedBranchId}`;
  if(!confirm(`¿Limpiar completamente el inventario de ${label}? Esta acción deja en cero/elimina todo el inventario acumulado de esa sucursal.`)) return;
  try{
    await apiDelete(`/branches/${selectedBranchId}/inventory`);
    toast('success','Inventario de sucursal limpiado');
    await load();
    await loadBranchInventory(selectedBranchId);
  }catch(e){toast('error',e.message)}
}
async function loadBranchCash(id=selectedBranchId){
  const box=$('#branchCashBox'); if(!box)return;
  if(!id){box.innerHTML='<p class="muted">Selecciona una sucursal para ver caja y cierres.</p>';return;}
  box.innerHTML='<p class="muted">Cargando cierres y gastos...</p>';
  try{
    const [closuresRes, expensesRes, paymentsRes] = await Promise.all([
      apiGet(`/cash/closures?branch_id=${encodeURIComponent(id)}`),
      apiGet(`/cash/expenses?branch_id=${encodeURIComponent(id)}&scope=total`),
      apiGet('/cash/payments').catch(()=>({data:[]}))
    ]);
    const closures=closuresRes.data||[];
    const expenses=expensesRes.data||[];
    const payments=paymentsRes.data||[];
    box.innerHTML=`<div class="grid grid3">
      ${renderMetricCard('Cierres guardados', closures.length)}
      ${renderMetricCard('Gastos exportados', money(expenses.reduce((a,x)=>a+Number(x.amount||0),0)), `${expenses.length} registros`)}
      ${renderMetricCard('Pagos registrados', payments.length)}
    </div>
    <details open><summary>Historial de cierres</summary>${closures.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Tipo</th><th>Periodo</th><th>Total ventas</th><th>Esperado efectivo</th><th>Retirado</th><th>Reporte</th></tr></thead><tbody>${closures.map(c=>`<tr><td><span class="badge ${String(c.closure_type).toUpperCase()==='TOTAL'?'green':'yellow'}">${esc(c.closure_type||'TEMPORARY')}</span></td><td><small>${esc(c.period_start||'')}</small><br><small>${esc(c.period_end||c.created_at||'')}</small></td><td>${money(c.total_sales)}</td><td>${money(c.expected_cash)}</td><td>${money(c.withdrawn_amount)}</td><td><button class="btn small" data-print-closure="${c.id}">Imprimir/ver</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Sin cierres exportados.</p>'}</details>
    <details><summary>Gastos registrados</summary>${expenses.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Fecha</th><th>Nombre</th><th>Descripción</th><th>Cantidad</th></tr></thead><tbody>${expenses.map(e=>`<tr><td>${esc(e.created_at||'')}</td><td><b>${esc(e.name||'')}</b></td><td>${esc(e.description||'')}</td><td>${money(e.amount)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Sin gastos.</p>'}</details>`;
    $$('[data-print-closure]').forEach(btn=>btn.onclick=()=>openClosureReport(btn.dataset.printClosure));
  }catch(e){box.innerHTML=`<p class="muted">${esc(e.message)}</p>`;}
}
async function openClosureReport(id){
  try{
    const report=(await apiGet(`/cash/closures/${id}/report`)).data||{};
    const s=report.summary||{};
    const clos=report.temporary_closures||[];
    const tops=report.top_products||[];
    const w=window.open('', '_blank');
    w.document.write(`<!doctype html><html><head><title>Reporte cierre ${id}</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#0f172a}.brand{color:#2563eb}table{width:100%;border-collapse:collapse;margin:14px 0}td,th{border:1px solid #dbe3f0;padding:8px;text-align:left}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.card{border:1px solid #dbe3f0;border-radius:14px;padding:12px}.badge{display:inline-block;padding:4px 8px;border-radius:999px;background:#e0f2fe}@media print{button{display:none}}</style></head><body><button onclick="print()">Imprimir</button><h1 class="brand">AY COMPRO · Reporte de cierre</h1><p>Tipo: <b>${esc(s.closure_type||'')}</b> · Generado: ${esc(report.generated_at||'')}</p><div class="grid"><div class="card"><small>Ventas</small><h2>${money(s.total_sales)}</h2></div><div class="card"><small>Piezas</small><h2>${Number(s.pieces||0)}</h2></div><div class="card"><small>Gastos</small><h2>${money(s.expenses_total)}</h2></div><div class="card"><small>Efectivo esperado</small><h2>${money(s.expected_cash)}</h2></div></div><h2>Cierres temporales de la semana</h2>${clos.length?`<table><thead><tr><th>Tipo</th><th>Fecha</th><th>Retirado</th><th>Quedó</th></tr></thead><tbody>${clos.map(c=>`<tr><td>${esc(c.closure_type||'TEMPORARY')}</td><td>${esc(c.created_at||'')}</td><td>${money(c.withdrawn_amount)}</td><td>${money(c.remaining_cash)}</td></tr>`).join('')}</tbody></table>`:'<p>Sin cierres temporales en esa semana.</p>'}<h2>Top 20 productos</h2>${tops.length?`<table><thead><tr><th>Producto</th><th>SKU</th><th>Piezas</th><th>Venta</th></tr></thead><tbody>${tops.map(p=>`<tr><td>${esc(p.product_name||'')}</td><td>${esc(p.sku||'')}</td><td>${Number(p.pieces||0)}</td><td>${money(p.sales_total)}</td></tr>`).join('')}</tbody></table>`:'<p>Sin productos.</p>'}</body></html>`);
    w.document.close();
  }catch(e){toast('error', e.message)}
}
async function loadSyncLogs(id=selectedBranchId){
  const box=$('#branchSyncLogsBox'); if(!box)return;
  try{
    const q=id?`?branch_id=${encodeURIComponent(id)}`:'';
    const rows=(await apiGet(`/offline/sync-logs${q}`)).data||[];
    box.innerHTML=rows.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Fecha</th><th>Sucursal</th><th>Estado</th><th>Inventario</th><th>Pedidos</th><th>Caja</th><th>Error</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.created_at||'')}</td><td>#${Number(r.branch_id||0)}</td><td><span class="badge ${r.status==='OK'?'green':'redsoft'}">${esc(r.status||'')}</span></td><td>${Number(r.variations_updated||0)} var · ${Number(r.branch_inventory_rows||0)} suc.</td><td>${Number(r.orders_exported||0)} pedidos · ${Number(r.order_items_exported||0)} partidas</td><td>${Number(r.cash_closures_exported||0)} cierres · ${Number(r.cash_expenses_exported||0)} gastos</td><td>${esc(r.error_message||'')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Sin sincronizaciones registradas por API todavía.</p>';
  }catch(e){box.innerHTML=`<p class="muted">${esc(e.message)}</p>`;}
}

async function saveBranch(e){
  e.preventDefault();
  const id=$('#branchId').value;
  const payload={name:$('#branchName').value,description:$('#branchDescription').value,location_text:$('#branchLocation').value,is_active:$('#branchActive').checked};
  try{ if(id) await apiPatch(`/branches/${id}`,payload); else await apiPost('/branches',payload); toast('success','Sucursal guardada'); clearForm(); await load(); }
  catch(err){toast('error',err.message)}
}

function renderMetricCard(label, value, helper=''){
  return `<div class="stat"><span class="muted">${esc(label)}</span><h2>${esc(value)}</h2>${helper?`<small class="muted">${esc(helper)}</small>`:''}</div>`;
}
function pctBar(value, max){
  const w=max>0?Math.max(3,Math.min(100,Math.round((Number(value||0)/max)*100))):0;
  return `<div class="mini-progress"><span style="width:${w}%"></span></div>`;
}
function renderWeeklyMetrics(rows=[]){
  const box=$('#weeklyMetricsBox');
  if(!box)return;
  if(!rows.length){box.innerHTML='<p class="muted">Aún no hay ventas exportadas para graficar.</p>';return;}
  const max=Math.max(...rows.map(r=>Number(r.combined_total||0)),1);
  box.innerHTML=`<div class="table-wrap"><table class="table"><thead><tr><th>Semana</th><th>POS en línea</th><th>Sucursales</th><th>Total unificado</th><th>Piezas</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.week_label||'')}</b></td><td>${money(r.online_total)}<br><small>${Number(r.online_orders||0)} pedidos</small></td><td>${money(r.branch_total)}<br><small>${Number(r.branch_orders||0)} pedidos</small></td><td><b>${money(r.combined_total)}</b>${pctBar(r.combined_total,max)}</td><td>${Number(r.combined_qty||0)}</td></tr>`).join('')}</tbody></table></div>`;
}
function renderBranchMetrics(data={}){
  const unified=data.unified||{};
  const unifiedBox=$('#unifiedMetricsBox');
  if(unifiedBox){
    unifiedBox.innerHTML=[
      renderMetricCard('Venta unificada', money(unified.combined_total), `${Number(unified.combined_orders||0)} pedidos`),
      renderMetricCard('POS en línea', money(unified.online_total), `${Number(unified.online_qty||0)} piezas`),
      renderMetricCard('Sucursales', money(unified.branch_total), `${Number(unified.branch_qty||0)} piezas vendidas`),
      renderMetricCard('Inventario en sucursales', `${Number(unified.branch_inventory_qty||0)} pzs`, `${Number(unified.branch_cancelled_orders||0)} cancelados`)
    ].join('');
  }
  renderWeeklyMetrics(data.weekly||[]);
  const branchBox=$('#branchMetricsBox');
  const branchRows=data.branches||[];
  if(branchBox){
    if(!branchRows.length){branchBox.innerHTML='<p class="muted">No hay sucursales para mostrar.</p>';}
    else branchBox.innerHTML=`<div class="table-wrap"><table class="table"><thead><tr><th>Sucursal</th><th>Ventas pagadas</th><th>Cancelados</th><th>Piezas vendidas</th><th>Inventario actual</th><th>Última venta</th></tr></thead><tbody>${branchRows.map(b=>`<tr><td><b>🏬 ${esc(b.name||'')}</b><br><small>${esc(b.location_text||'')}</small></td><td><b>${money(b.paid_total)}</b><br><small>${Number(b.paid_orders||0)} pedidos</small></td><td>${Number(b.cancelled_orders||0)}<br><small>${money(b.cancelled_total)}</small></td><td>${Number(b.qty_sold||0)}</td><td><b>${Number(b.inventory_qty||0)}</b></td><td>${b.last_sale_at?new Date(b.last_sale_at).toLocaleString('es-MX'):'N/A'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  const topBox=$('#branchTopProductsBox');
  const tops=data.top_branch_products||[];
  if(topBox){
    if(!tops.length){topBox.innerHTML='<p class="muted">Todavía no hay productos vendidos en sucursales.</p>';}
    else topBox.innerHTML=`<div class="table-wrap"><table class="table"><thead><tr><th>Producto</th><th>Sucursal</th><th>Piezas</th><th>Venta</th></tr></thead><tbody>${tops.map(r=>`<tr><td><div class="prodcell">${r.thumbnail?`<img class="mini square" src="${img(r.thumbnail)}" onerror="this.src='${IMG_PLACEHOLDER}'">`:''}<b>${esc(r.product_name||'Producto')}</b></div></td><td>${esc(r.branch_name||'')}</td><td><b>${Number(r.qty_sold||0)}</b></td><td>${money(r.revenue)}</td></tr>`).join('')}</tbody></table></div>`;
  }
}
async function loadMetrics(){
  try{
    const data=(await apiGet('/branches/metrics/summary?days=180')).data||{};
    renderBranchMetrics(data);
  }catch(e){
    const box=$('#branchMetricsBox'); if(box) box.innerHTML=`<p class="muted">${esc(e.message)}</p>`;
    toast('error',`No se pudieron cargar métricas: ${e.message}`);
  }
}

async function load(){
  try{await apiGet('/health'); $('#apiStatus').textContent='API conectada'; branches=(await apiGet('/branches?include_inactive=1')).data||[]; renderStats(); renderBranches(); await loadMetrics(); await loadSyncLogs(selectedBranchId); if(selectedBranchId){ await loadBranchInventory(selectedBranchId); await loadBranchCash(selectedBranchId); }}catch(e){$('#apiStatus').textContent='API no disponible'; toast('error',e.message)}
}
$('#branchForm').addEventListener('submit',saveBranch);
$('#branchClearBtn').addEventListener('click',clearForm);
$('#refreshMetricsBtn')?.addEventListener('click',loadMetrics);
$('#refreshCashBtn')?.addEventListener('click',()=>loadBranchCash(selectedBranchId));
$('#refreshSyncLogsBtn')?.addEventListener('click',()=>loadSyncLogs(selectedBranchId));
$('#clearBranchInventoryBtn')?.addEventListener('click',clearSelectedBranchInventory);
load();
