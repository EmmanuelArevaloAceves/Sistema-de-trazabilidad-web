
import { apiGet, apiPost, getUploadUrl } from './api.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const state = {
  dashboard: null,
  advanced: null,
  apiConnected: false,
  productionRange: 'all',
  drilldowns: new Map(),
  drillSeq: 0
};

function esc(v){ return String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
function imgUrl(url){ return getUploadUrl(url); }
function num(v){ return Number(v || 0); }

function parseFinishedDate(value){
  if(!value) return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if(m) return new Date(Number(m[3]), Number(m[2])-1, Number(m[1]), Number(m[4]||0), Number(m[5]||0));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
function getSundaySaturdayRange(base = new Date()){
  const start = new Date(base);
  start.setHours(0,0,0,0);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(start);
  end.setDate(start.getDate()+6);
  end.setHours(23,59,59,999);
  return { start, end };
}
function formatShortDate(d){
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
}
function currentSundayWeekPieces(){
  const { start, end } = getSundaySaturdayRange();
  const orders = state.dashboard?.finished_orders || [];
  return orders.reduce((sum,o)=>{
    const d = parseFinishedDate(o.finished_at || o.updated_at || o.created_at);
    if(!d || d < start || d > end) return sum;
    return sum + num(o.total_pieces || o.finished_qty);
  },0);
}
function renderMetaCard(){
  const box = $('#weeklyGoalBox');
  const card = $('#factoryMetaCard');
  if(!box || !card) return;
  const goal = Number(state.dashboard?.kpis?.weekly_goal || localStorage.getItem('FACTORY_WEEKLY_GOAL') || 0);
  const done = currentSundayWeekPieces();
  const { start, end } = getSundaySaturdayRange();
  const percent = goal > 0 ? Math.min(100, (done / goal) * 100) : 0;
  const reached = goal > 0 && done >= goal;
  card.classList.toggle('goal-reached', reached);
  card.classList.toggle('goal-empty', !goal);
  const triggerKey = `FACTORY_GOAL_TRIGGER_${start.toISOString().slice(0,10)}`;
  if(reached && localStorage.getItem(triggerKey) !== '1'){
    localStorage.setItem(triggerKey, '1');
    setTimeout(()=>toast('success', `Meta semanal alcanzada: ${done}/${goal} piezas`), 300);
  }
  const drillId = registerDrilldown({
    title: reached ? 'Meta semanal alcanzada' : 'Avance de meta semanal',
    subtitle: `Semana ${formatShortDate(start)} al ${formatShortDate(end)}`,
    stats: [
      { label:'Meta', value: goal ? `${goal} pzs` : 'Sin meta' },
      { label:'Producido', value: `${done} pzs` },
      { label:'Avance', value: goal ? `${Math.round(percent)}%` : '0%' },
      { label:'Faltan', value: goal ? `${Math.max(0, goal-done)} pzs` : 'Define una meta' }
    ],
    items: (state.dashboard?.finished_orders || []).filter(o => {
      const d = parseFinishedDate(o.finished_at || o.updated_at || o.created_at);
      return d && d >= start && d <= end;
    }).map(o => ({
      label: `#${o.id} ${o.order_sku || ''}`.trim(),
      meta: `${o.customer_name || 'Pedido fábrica'} · ${o.design_name || ''} · ${o.finished_at || ''}`,
      value: `${num(o.total_pieces || o.finished_qty)} pzs`
    }))
  });
  box.innerHTML = `
    <div class="goal-grid">
      <button class="goal-main" type="button" data-drill-id="${drillId}">
        <div class="goal-ring" style="--goal:${percent}"><span>${goal ? Math.round(percent) : 0}%</span></div>
        <div>
          <b>${reached ? 'Meta alcanzada' : 'Avance semanal'}</b>
          <p>${done} de ${goal || 0} piezas · ${formatShortDate(start)} al ${formatShortDate(end)}</p>
          <div class="goal-track"><span style="width:${percent}%"></span></div>
        </div>
      </button>
      <div class="goal-form">
        <label>Meta semanal</label>
        <div class="goal-input-row">
          <input id="weeklyGoalInput" type="number" min="0" step="1" value="${goal || ''}" placeholder="Ej. 300">
          <button id="saveWeeklyGoal" class="btn" type="button">Guardar meta</button>
        </div>
      </div>
    </div>
  `;
  $('#saveWeeklyGoal')?.addEventListener('click', async ()=>{
    const next = Math.max(0, Number($('#weeklyGoalInput')?.value || 0));
    localStorage.setItem('FACTORY_WEEKLY_GOAL', String(next));
    try{
      const res = await apiPost('/pwa-notifications/factory-weekly-goal', { goal: next });
      if(state.dashboard?.kpis) state.dashboard.kpis.weekly_goal = Number(res.data?.goal || next);
    }catch(err){ console.warn('weekly goal backend', err); }
    localStorage.removeItem(`FACTORY_GOAL_TRIGGER_${start.toISOString().slice(0,10)}`);
    renderMetaCard();
    wireDrilldowns();
    toast('success', 'Meta semanal guardada');
  });
}
function applySidebarState(){
  const collapsed = localStorage.getItem('FACTORY_SIDEBAR_COLLAPSED') === '1';
  document.querySelector('.app')?.classList.toggle('sidebar-collapsed', collapsed);
  document.querySelector('.sidebar')?.classList.toggle('collapsed', collapsed);
}
function toggleSidebar(){
  const app = document.querySelector('.app');
  const next = !app?.classList.contains('sidebar-collapsed');
  localStorage.setItem('FACTORY_SIDEBAR_COLLAPSED', next ? '1' : '0');
  applySidebarState();
}
function toast(type,msg){
  const box=$('#toastContainer');
  if(!box) return alert(msg);
  const el=document.createElement('div');
  el.className=`toast ${type}`;
  el.textContent=(type==='error'?'Error: ':'Aviso: ')+msg;
  box.appendChild(el);
  setTimeout(()=>el.remove(),3200);
}
function registerDrilldown(payload){
  const id = `dr-${++state.drillSeq}`;
  state.drilldowns.set(id, payload);
  return id;
}
function cardEmpty(msg){ return `<p class="muted">${esc(msg)}</p>`; }

function openDrilldown(id){
  const data = state.drilldowns.get(id);
  if(!data) return;
  const modal = $('#chartDrilldown');
  const body = $('#chartDrilldownBody');
  $('#chartDrilldownTitle').textContent = data.title || 'Desglose';
  $('#chartDrilldownSubtitle').textContent = data.subtitle || '';

  const stats = (data.stats || []).map(s => `<div class="drill-stat"><span>${esc(s.label)}</span><strong>${esc(s.value)}</strong></div>`).join('');
  const items = (data.items || []).map(item => {
    const thumb = item.thumbnail ? `<img class="mini-thumb" src="${imgUrl(item.thumbnail)}" alt="">` : '';
    const right = item.value ? `<span>${esc(item.value)}</span>` : '';
    const meta = item.meta ? `<small class="muted">${esc(item.meta)}</small>` : '';
    return `<div class="factory-row drill-item">${thumb}<div><b>${esc(item.label)}</b>${meta}</div>${right}</div>`;
  }).join('') || '<p class="muted">Sin detalles.</p>';

  body.innerHTML = `${stats ? `<div class="drill-stats">${stats}</div>`:''}<div class="drill-list">${items}</div>`;
  modal.classList.add('show');
}
function closeDrilldown(){ $('#chartDrilldown')?.classList.remove('show'); }


function sectionBlock(title, subtitle, body, extra=''){
  return `
    <div class="dashboard-list-block">
      <div class="chart-card-head">
        <div>
          <h3>${esc(title)}</h3>
          ${subtitle ? `<p class="muted">${esc(subtitle)}</p>` : ''}
        </div>
        ${extra || ''}
      </div>
      <div class="dashboard-list-stack">${body}</div>
    </div>`;
}

function renderOverviewStrip(){
  const target = $('#factoryOverviewStrip');
  if(!target) return;
  const d = state.dashboard || {};
  const k = d.kpis || {};
  const statuses = d.status_breakdown || [];
  const totalOrders = statuses.reduce((sum, row) => sum + num(row.total), 0) || (d.orders || []).length || (d.finished_orders || []).length;
  const active = num(k.active_orders);
  const finished = num(k.finished_week);
  const pieces = num(k.pieces_week);
  const materials = num(k.materials) || (d.materials || []).length;
  const shortages = (state.advanced?.shortages || []).length;
  const rows = [
    { icon:'📦', label:'Pedidos totales', value: totalOrders, note:'registrados' },
    { icon:'⚙️', label:'Activos', value: active, note:'en proceso' },
    { icon:'✅', label:'Terminados', value: finished, note:'esta semana' },
    { icon:'🧵', label:'Piezas', value: pieces, note:'semana actual' },
    { icon:'🎨', label:'Materiales', value: materials, note:'catálogo activo' },
    { icon: state.apiConnected ? '🟢' : '🟠', label:'API', value: state.apiConnected ? 'OK' : 'OFF', note: shortages ? `${shortages} alertas` : 'sin alertas' }
  ];
  target.innerHTML = rows.map(item => `
    <div class="overview-chip ${item.label === 'API' ? (state.apiConnected ? 'is-ok' : 'is-warn') : ''}">
      <span class="overview-icon">${item.icon}</span>
      <div class="overview-copy">
        <small>${esc(item.label)}</small>
        <strong>${esc(item.value)}</strong>
        <em>${esc(item.note)}</em>
      </div>
    </div>`).join('');
}

function wireDrilldowns(){
  $$('[data-drill-id]').forEach(el => el.onclick = () => openDrilldown(el.dataset.drillId));
}

function renderStatusChart(){
  const target = $('#factoryKpis');
  if(!target) return;
  const d = state.dashboard || {};
  const k = d.kpis || {};
  const statuses = (d.status_breakdown || []).map(x => ({
    label: x.status,
    value: num(x.total),
    detailId: registerDrilldown({
      title: `Pedidos en estado ${x.status}`,
      subtitle: 'Resumen de pedidos de fábrica',
      stats: [{ label:'Cantidad', value: num(x.total) }],
      items: (d.orders || []).filter(o => o.status === x.status).map(o => ({
        label: `#${o.id} ${o.order_sku || ''}`.trim(),
        meta: `${o.customer_name || ''} · ${o.design_name || ''}`,
        value: `${num(o.total_pieces)} pzs`
      }))
    })
  }));
  const max = Math.max(1, ...statuses.map(x => x.value));

  const goal = Number(state.dashboard?.kpis?.weekly_goal || localStorage.getItem('FACTORY_WEEKLY_GOAL') || 0);
  const done = currentSundayWeekPieces();
  const { start, end } = getSundaySaturdayRange();
  const percent = goal > 0 ? Math.min(100, (done / goal) * 100) : 0;
  const reached = goal > 0 && done >= goal;
  const triggerKey = `FACTORY_GOAL_TRIGGER_${start.toISOString().slice(0,10)}`;
  if(reached && localStorage.getItem(triggerKey) !== '1'){
    localStorage.setItem(triggerKey, '1');
    setTimeout(()=>toast('success', `Meta semanal alcanzada: ${done}/${goal} piezas`), 300);
  }

  const metaDrillId = registerDrilldown({
    title: reached ? 'Meta semanal alcanzada' : 'Avance de meta semanal',
    subtitle: `Semana ${formatShortDate(start)} al ${formatShortDate(end)}`,
    stats: [
      { label:'Meta', value: goal ? `${goal} pzs` : 'Sin meta' },
      { label:'Producido', value: `${done} pzs` },
      { label:'Avance', value: goal ? `${Math.round(percent)}%` : '0%' },
      { label:'Faltan', value: goal ? `${Math.max(0, goal-done)} pzs` : 'Define una meta' }
    ],
    items: (state.dashboard?.finished_orders || []).filter(o => {
      const d = parseFinishedDate(o.finished_at || o.updated_at || o.created_at);
      return d && d >= start && d <= end;
    }).map(o => ({
      label: `#${o.id} ${o.order_sku || ''}`.trim(),
      meta: `${o.customer_name || 'Pedido fábrica'} · ${o.design_name || ''} · ${o.finished_at || ''}`,
      value: `${num(o.total_pieces || o.finished_qty)} pzs`
    }))
  });

  const apiDrillId = registerDrilldown({
    title: 'Estado de conexión del backend',
    subtitle: 'Disponibilidad de la API de fábrica',
    stats: [
      { label: 'API', value: state.apiConnected ? 'Conectada' : 'No disponible' },
      { label: 'Pedidos activos', value: num(k.active_orders) },
      { label: 'Materiales activos', value: num(k.materials) },
      { label: 'Última carga visible', value: state.dashboard ? 'Correcta' : 'Sin datos' }
    ],
    items: [
      { label: 'Estado del backend', value: state.apiConnected ? 'Backend activo' : 'No hay comunicación con el backend' },
      { label: 'Terminados esta semana', value: `${num(k.finished_week)} pedidos` },
      { label: 'Piezas producidas', value: `${num(k.pieces_week)} pzs` },
      { label: 'Pedidos activos', value: `${num(k.active_orders)} pedidos` }
    ]
  });

  const weekId = registerDrilldown({
    title: 'Resumen visual de la semana',
    subtitle: 'Pedidos terminados, piezas, activos y materiales',
    stats: [
      { label: 'Terminados esta semana', value: num(k.finished_week) },
      { label: 'Piezas producidas', value: num(k.pieces_week) },
      { label: 'Pedidos activos', value: num(k.active_orders) },
      { label: 'Materiales activos', value: num(k.materials) }
    ],
    items: [
      { label: 'Terminados esta semana', value: `${num(k.finished_week)} pedidos` },
      { label: 'Piezas producidas esta semana', value: `${num(k.pieces_week)} pzs` },
      { label: 'Pedidos activos', value: `${num(k.active_orders)} pedidos` },
      { label: 'Materiales activos', value: `${num(k.materials)} materiales` }
    ]
  });

  const localMax = Math.max(1, num(k.pieces_week), num(k.finished_week), num(k.active_orders), num(k.materials));
  const summaryItems = [
    { label:'Terminados', value:num(k.finished_week), foot:'pedidos', drillId:weekId },
    { label:'Piezas', value:num(k.pieces_week), foot:'pzs', drillId:weekId },
    { label:'Activos', value:num(k.active_orders), foot:'pedidos', drillId:weekId },
    { label:'Materiales', value:num(k.materials), foot:'items', drillId:weekId }
  ];

  target.innerHTML = `
    <div class="factory-chart-card kpi-card kpi-status">
      <div class="chart-card-head"><h3>Pedidos por estado</h3><button class="chart-more" data-drill-id="${weekId}" type="button">Ver resumen</button></div>
      <div class="rank-chart">
        ${statuses.map(row => `
          <button class="rank-row" type="button" data-drill-id="${row.detailId}">
            <div class="rank-labels"><b>${esc(row.label)}</b><span>${row.value}</span></div>
            <div class="rank-track"><span style="width:${(row.value/max)*100}%"></span></div>
          </button>
        `).join('') || cardEmpty('Sin estados registrados.')}
      </div>
    </div>

    <div class="factory-chart-card kpi-card kpi-summary">
      <div class="chart-card-head"><h3>Resumen semanal</h3><span class="muted">Visual</span></div>
      <div class="summary-bars summary-bars-mainonly">
        ${summaryItems.map(item => `
          <button class="summary-bar" type="button" data-drill-id="${item.drillId}">
            <span class="summary-bar-fill" style="height:${(item.value/localMax)*100}%"></span>
            <strong>${item.value}</strong>
            <small>${esc(item.label)}</small>
            <em>${esc(item.foot)}</em>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="factory-chart-card kpi-card kpi-goal ${reached ? 'goal-reached' : ''}">
      <div class="chart-card-head"><h3>Meta</h3><button class="chart-more" data-drill-id="${metaDrillId}" type="button">Ver detalle</button></div>
      <button class="kpi-side-main goal-side-main" type="button" data-drill-id="${metaDrillId}">
        <div class="goal-ring large" style="--goal:${goal ? percent : 0}"><span>${goal ? Math.round(percent) : 0}%</span></div>
        <div class="kpi-side-copy">
          <strong>${goal ? `${done}/${goal}` : `${done}`}</strong>
          <small>${reached ? 'Meta alcanzada' : 'Piezas de la semana'}</small>
          <em>${formatShortDate(start)} al ${formatShortDate(end)}</em>
        </div>
      </button>
      <div class="kpi-side-form">
        <label for="weeklyGoalInput">Meta semanal</label>
        <input id="weeklyGoalInput" type="number" min="0" step="1" value="${goal || ''}" placeholder="Ej. 300">
        <button id="saveWeeklyGoal" class="mini-btn" type="button">Guardar</button>
      </div>
    </div>

    <div class="factory-chart-card kpi-card kpi-api ${state.apiConnected ? 'api-ok' : 'api-off'}">
      <div class="chart-card-head"><h3>API</h3><span class="muted">Estado</span></div>
      <button class="kpi-side-main api-side-main" type="button" data-drill-id="${apiDrillId}">
        <span class="api-dot large"></span>
        <div class="kpi-side-copy api-copy">
          <strong>${state.apiConnected ? 'Conectada' : 'No disponible'}</strong>
          <small>${state.apiConnected ? 'Backend activo' : 'Sin conexión al backend'}</small>
          <em>${state.apiConnected ? 'La API responde correctamente' : 'Revisa el servidor o la URL del backend'}</em>
        </div>
        <div class="api-health-grid">
          <span><b>${num(k.active_orders)}</b><small>Activos</small></span>
          <span><b>${num(k.materials)}</b><small>Materiales</small></span>
          <span><b>${num(k.finished_week)}</b><small>Terminados</small></span>
          <span><b>${state.dashboard ? 'OK' : '--'}</b><small>Última carga</small></span>
        </div>
      </button>
    </div>`;

  $('#saveWeeklyGoal')?.addEventListener('click', (e)=>{
    e.stopPropagation();
    const next = Math.max(0, Number($('#weeklyGoalInput')?.value || 0));
    localStorage.setItem('FACTORY_WEEKLY_GOAL', String(next));
    localStorage.removeItem(`FACTORY_GOAL_TRIGGER_${start.toISOString().slice(0,10)}`);
    renderOverviewStrip();
  renderStatusChart();
    wireDrilldowns();
    toast('success', 'Meta semanal guardada');
  });
}

function renderWeeklyChart(){
  const target = $('#weeklyProduction');
  const weekly = state.dashboard?.weekly || [];
  if(!target) return;
  if(!weekly.length){ target.innerHTML = cardEmpty('Sin producción registrada.'); return; }

  const width = 780, height = 240, padX = 32, padY = 24;
  const maxPieces = Math.max(1, ...weekly.map(w => num(w.pieces)));
  const stepX = weekly.length === 1 ? 0 : (width - padX*2) / (weekly.length - 1);
  const points = weekly.map((w,i)=>{
    const x = padX + (stepX * i);
    const y = height - padY - ((num(w.pieces) / maxPieces) * (height - padY*2));
    return { x, y, row:w, id: registerDrilldown({
      title:`Producción ${w.week_label}`,
      subtitle:'Desglose por semana',
      stats:[
        { label:'Semana', value:w.week_label },
        { label:'Pedidos terminados', value:num(w.finished_orders) },
        { label:'Piezas', value:num(w.pieces) }
      ],
      items:(w.orders || []).map(o => ({ label:`#${o.id} ${o.order_sku || ''}`.trim(), meta:`${o.customer_name || ''} · ${o.design_name || ''} · ${o.operator_name || ''}`, value:`${num(o.total_pieces)} pzs` }))
    }) };
  });
  const poly = points.map(p => `${p.x},${p.y}`).join(' ');

  target.innerHTML = `
    <div class="chart-card-head"><h3>Producción por semana</h3><span class="muted">Haz clic en un punto</span></div>
    <div class="line-chart-wrap">
      <svg class="line-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <line x1="${padX}" y1="${height-padY}" x2="${width-padX}" y2="${height-padY}" class="axis"></line>
        <polyline fill="none" points="${poly}" class="line-path"></polyline>
        ${points.map(p => `<circle cx="${p.x}" cy="${p.y}" r="6" class="line-point" data-drill-id="${p.id}"></circle>`).join('')}
      </svg>
      <div class="line-labels">${weekly.map(w => `<span>${esc(w.week_label)}</span>`).join('')}</div>
    </div>`;
}


function isoWeekStartDate(weekLabel){
  const raw = String(weekLabel || '').trim();
  const match = raw.match(/^(\d{4})-W(\d{2})$/i);
  if(!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if(!year || !week) return null;
  const simple = new Date(Date.UTC(year, 0, 4));
  const day = simple.getUTCDay() || 7;
  simple.setUTCDate(simple.getUTCDate() - day + 1 + ((week - 1) * 7));
  return simple;
}
function formatDateLabelLong(dateLike){
  if(!dateLike) return '';
  try{
    return new Intl.DateTimeFormat('es-MX', { day:'numeric', month:'long' }).format(dateLike);
  }catch(_){
    return '';
  }
}
function formatDateLabelShort(dateLike){
  if(!dateLike) return '';
  try{
    return new Intl.DateTimeFormat('es-MX', { day:'numeric', month:'short' }).format(dateLike).replace('.', '');
  }catch(_){
    return '';
  }
}
function productionDateMeta(row){
  const start = isoWeekStartDate(row?.week_label);
  const longLabel = formatDateLabelLong(start);
  const shortLabel = formatDateLabelShort(start);
  return {
    start,
    longLabel: longLabel || String(row?.week_label || ''),
    shortLabel: shortLabel || String(row?.week_label || '')
  };
}

function filteredCombinedWeekly(){
  const rows = [...(state.dashboard?.combined_weekly || state.dashboard?.weekly || [])].sort((a,b)=>num(a.week_sort)-num(b.week_sort));
  const range = state.productionRange || 'all';
  if(range === 'week') return rows.slice(-1);
  if(range === 'month') return rows.slice(-5);
  if(range === 'year') return rows.slice(-53);
  return rows;
}
function formatProductionRangeLabel(){
  const range = state.productionRange || 'all';
  if(range === 'week') return 'Última semana';
  if(range === 'month') return 'Último mes';
  if(range === 'year') return 'Último año';
  return 'Todo';
}
function renderCombinedProductionChart(){
  const target = $('#combinedProduction');
  if(!target) return;
  const weekly = filteredCombinedWeekly();
  const totalRows = state.dashboard?.combined_weekly?.length || state.dashboard?.weekly?.length || 0;
  const historicalCount = num(state.dashboard?.historical_orders_count);
  const buttons = [
    ['week','Última semana'],
    ['month','Último mes'],
    ['year','Último año'],
    ['all','Todo']
  ].map(([key,label]) => `<button class="production-range-btn ${state.productionRange===key?'active':''}" data-production-range="${key}" type="button">${label}</button>`).join('');

  if(!weekly.length){
    target.innerHTML = `<div class="chart-card-head"><h3>Producción histórica por semana</h3><div class="production-range-actions">${buttons}</div></div>${cardEmpty('Sin producción histórica registrada. Ejecuta primero el import de firebase_orders_history.')}`;
    return;
  }

  const enrichedWeekly = weekly.map((row) => ({ ...row, _dateMeta: productionDateMeta(row) }));
  const width = 1180, height = 330, padL = 42, padR = 26, padT = 28, padB = 58;
  const maxPieces = Math.max(1, ...enrichedWeekly.map(w => num(w.pieces)));
  const niceMax = Math.ceil(maxPieces / 50) * 50 || maxPieces;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const stepX = enrichedWeekly.length === 1 ? 0 : plotW / (enrichedWeekly.length - 1);
  const labelEvery = enrichedWeekly.length > 24 ? Math.ceil(enrichedWeekly.length / 12) : 1;
  const points = enrichedWeekly.map((w,i)=>{
    const x = padL + (stepX * i);
    const y = padT + plotH - ((num(w.pieces) / niceMax) * plotH);
    return { x, y, row:w, id: registerDrilldown({
      title:`Producción ${w._dateMeta.longLabel}`,
      subtitle:'Sistema actual + histórico Firebase',
      stats:[
        { label:'Fecha', value:w._dateMeta.longLabel },
        { label:'Piezas totales', value:`${num(w.pieces)} pzs` },
        { label:'Pedidos', value:num(w.finished_orders) },
        { label:'Histórico Firebase', value:`${num(w.historical_pieces)} pzs` },
        { label:'Sistema actual', value:`${num(w.current_pieces)} pzs` }
      ],
      items:(w.orders || []).map(o => ({
        label:`${o.source === 'Firebase histórico' ? 'Firebase' : 'Actual'} · #${o.id} ${o.order_sku || ''}`.trim(),
        meta:`${o.customer_name || ''} · ${o.design_name || ''} · ${o.operator_name || ''} · ${o.finished_at || ''}`,
        value:`${num(o.total_pieces)} pzs`
      }))
    })};
  });
  const area = points.length ? `${padL},${height-padB} ` + points.map(p=>`${p.x},${p.y}`).join(' ') + ` ${points[points.length-1].x},${height-padB}` : '';
  const poly = points.map(p=>`${p.x},${p.y}`).join(' ');
  const grid = [0,.25,.5,.75,1].map(fr=>{
    const y = padT + plotH - (fr * plotH);
    const val = Math.round(niceMax * fr);
    return `<line x1="${padL}" y1="${y}" x2="${width-padR}" y2="${y}" class="production-grid-line"></line><text x="${padL-10}" y="${y+4}" text-anchor="end" class="production-axis-label">${val}</text>`;
  }).join('');
  const labels = points.map((p,i)=> i % labelEvery === 0 || i === points.length-1 ? `<text x="${p.x}" y="${height-18}" text-anchor="end" transform="rotate(-45 ${p.x} ${height-18})" class="production-week-label">${esc(p.row._dateMeta.shortLabel)}</text>` : '').join('');
  const valueLabels = points.map((p,i)=>{
    const pieces = num(p.row.pieces);
    const prev = i > 0 ? num(points[i-1].row.pieces) : null;
    const next = i < points.length-1 ? num(points[i+1].row.pieces) : null;
    const isPeak = pieces > 0 && ((prev !== null && pieces > prev) || (next !== null && pieces > next));
    const shouldShow = pieces > 0 && (i % labelEvery === 0 || i === points.length-1 || isPeak || pieces === maxPieces);
    return shouldShow ? `<text x="${p.x}" y="${p.y-10}" text-anchor="middle" class="production-value-label">${pieces}</text>` : '';
  }).join('');

  const totalPiecesVisible = enrichedWeekly.reduce((acc, row) => acc + num(row.pieces), 0);
  const totalHistoricalPiecesVisible = enrichedWeekly.reduce((acc, row) => acc + num(row.historical_pieces), 0);
  const totalCurrentPiecesVisible = enrichedWeekly.reduce((acc, row) => acc + num(row.current_pieces), 0);
  const totalOrdersVisible = enrichedWeekly.reduce((acc, row) => acc + num(row.finished_orders), 0);

  target.innerHTML = `
    <div class="chart-card-head production-head">
      <div>
        <h3>Producción histórica por semana</h3>
        <div class="production-inline-stats">
          <div class="production-inline-stat"><b>${num(totalPiecesVisible)}</b><span>Piezas visibles</span></div>
          <div class="production-inline-stat"><b>${num(totalOrdersVisible)}</b><span>Pedidos visibles</span></div>
          <div class="production-inline-stat"><b>${num(totalHistoricalPiecesVisible)}</b><span>Piezas históricas</span></div>
          <div class="production-inline-stat"><b>${num(totalCurrentPiecesVisible)}</b><span>Piezas actuales</span></div>
          <div class="production-inline-stat"><b>${historicalCount}</b><span>Pedidos importados</span></div>
        </div>
      </div>
      <div class="production-range-actions">${buttons}</div>
    </div>
    <div class="production-history-chart">
      <svg class="production-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        ${grid}
        <path d="M ${area}" class="production-area"></path>
        <polyline fill="none" points="${poly}" class="production-line"></polyline>
        ${points.map(p => `<g class="production-point-group" data-drill-id="${p.id}"><circle cx="${p.x}" cy="${p.y}" r="6" class="production-point"></circle></g>`).join('')}
        ${valueLabels}
        ${labels}
      </svg>
    </div>`;
  $$('[data-production-range]').forEach(btn=>btn.onclick=()=>{
    state.productionRange = btn.dataset.productionRange || 'all';
    renderCombinedProductionChart();
    wireDrilldowns();
  });
}

function renderRankChart(targetId, title, items, buildDrilldown, opts={}){
  const target = $('#'+targetId);
  if(!target) return;
  if(!items.length){ target.innerHTML = cardEmpty(opts.empty || 'Sin datos.'); return; }
  const max = Math.max(1, ...items.map(x => num(opts.value(x))));
  target.innerHTML = `
    <div class="chart-card-head"><h3>${esc(title)}</h3><span class="muted">Haz clic para ver detalle</span></div>
    <div class="rank-chart">
      ${items.map(item => {
        const value = num(opts.value(item));
        const label = opts.label(item);
        const meta = opts.meta ? opts.meta(item) : '';
        const leftThumb = opts.thumb && opts.thumb(item) ? `<img class="mini-thumb" src="${imgUrl(opts.thumb(item))}" alt="">` : '';
        const id = registerDrilldown(buildDrilldown(item));
        return `
          <button class="rank-row" type="button" data-drill-id="${id}">
            <div class="rank-labels rank-with-thumb">${leftThumb}<div><b>${esc(label)}</b>${meta?`<small class="muted">${esc(meta)}</small>`:''}</div><span>${esc(opts.valueLabel ? opts.valueLabel(item) : value)}</span></div>
            <div class="rank-track"><span style="width:${(value/max)*100}%"></span></div>
          </button>`;
      }).join('')}
    </div>`;
}

function renderOperatorsChart(){
  renderRankChart(
    'operatorList',
    'Operadores / empleados',
    state.dashboard?.operators || [],
    (o) => ({
      title: o.full_name,
      subtitle: o.role || 'Operador',
      stats:[
        { label:'Pedidos cerrados', value:num(o.orders_done) },
        { label:'Piezas cerradas', value:num(o.pieces_done) }
      ],
      items:(o.orders || []).map(ord => ({ label:`#${ord.id} ${ord.order_sku || ''}`.trim(), meta:`${ord.customer_name || ''} · ${ord.design_name || ''} · ${ord.finished_at || ''}`, value:`${num(ord.total_pieces)} pzs` }))
    }),
    {
      value: (o) => num(o.pieces_done),
      label: (o) => o.full_name,
      meta: (o) => `${o.role || 'Operador'} · ${num(o.orders_done)} pedidos`,
      valueLabel: (o) => `${num(o.orders_done)} pedidos · ${num(o.pieces_done)} pzs`,
      empty: 'Sin operadores.'
    }
  );
}

function renderAdvancedCharts(){
  const adv = state.advanced || {};
  renderRankChart('topDesigns', 'Diseño más producido', adv.top_designs || [], (x) => ({
    title: x.name || 'Diseño',
    subtitle: 'Diseño más producido',
    stats:[{ label:'Piezas', value:num(x.qty) }],
    items:[{ label:x.name || 'Diseño', meta:'Total producido', value:`${num(x.qty)} pzs`, thumbnail:x.thumbnail || '' }]
  }), {
    value:(x)=>num(x.qty), label:(x)=>x.name || 'Diseño', thumb:(x)=>x.thumbnail || '', valueLabel:(x)=>`${num(x.qty)} pzs`, empty:'Sin diseños.'
  });

  renderRankChart('topEvas', 'Top 3 EVA más usadas', adv.top_evas || [], (x) => ({
    title: x.name,
    subtitle:'Uso de EVA',
    stats:[{ label:'Usos', value:num(x.uses_qty) }],
    items:[{ label:x.name, value:`${num(x.uses_qty)} usos` }]
  }), {
    value:(x)=>num(x.uses_qty), label:(x)=>x.name, valueLabel:(x)=>`${num(x.uses_qty)} usos`, empty:'Sin EVA usada.'
  });

  renderRankChart('topThreads', 'Top 5 colores de hilo', adv.top_threads || [], (x) => ({
    title: x.name,
    subtitle:'Uso de color de hilo',
    stats:[{ label:'Usos', value:num(x.uses_qty) }],
    items:[{ label:x.name, meta:x.hex || '', value:`${num(x.uses_qty)} usos` }]
  }), {
    value:(x)=>num(x.uses_qty), label:(x)=>x.name, meta:(x)=>x.hex || '', valueLabel:(x)=>`${num(x.uses_qty)} usos`, empty:'Sin hilos usados.'
  });

  renderRankChart('topFactoryProducts', 'Productos con más producción', state.dashboard?.top_products || [], (p) => ({
    title: p.product_name || 'Producto',
    subtitle:'Producción por producto',
    stats:[{ label:'Piezas', value:num(p.pieces) }],
    items:[{ label:p.product_name || 'Producto', value:`${num(p.pieces)} pzs`, thumbnail:p.thumbnail || '' }]
  }), {
    value:(p)=>num(p.pieces), label:(p)=>p.product_name || 'Producto', thumb:(p)=>p.thumbnail || '', valueLabel:(p)=>`${num(p.pieces)} pzs`, empty:'Sin producción por producto.'
  });
}

function renderSimpleLists(){
  const adv = state.advanced || {};
  const dashboard = state.dashboard || {};
  const short = $('#shortageAlerts');
  if(short) short.innerHTML = sectionBlock('Alertas de faltantes', 'Detecta diferencias entre producido y escaneado.', (adv.shortages || []).map(x => {
    const id = registerDrilldown({
      title: x.sku_scanned || 'Faltante',
      subtitle: 'Alertas de faltantes',
      stats:[
        { label:'Producido', value:num(x.produced_qty) },
        { label:'Escaneado', value:num(x.scanned_qty) },
        { label:'Faltan', value:num(x.missing_qty) }
      ],
      items:[{ label:x.sku_scanned || 'SKU', meta:'Control de faltantes', value:`Faltan ${num(x.missing_qty)}` }]
    });
    return `<button class="rank-row rank-row-plain" type="button" data-drill-id="${id}"><div class="rank-labels"><b>${esc(x.sku_scanned || 'SKU')}</b><small class="muted">Producido ${num(x.produced_qty)} · Escaneado ${num(x.scanned_qty)}</small></div><span>Faltan ${num(x.missing_qty)}</span></button>`;
  }).join('') || cardEmpty('Sin faltantes detectados.'));

  const waste = $('#wasteList');
  if(waste) waste.innerHTML = sectionBlock('Mermas internas', 'Seguimiento de pérdidas y diferencias por pedido.', (adv.wastes || []).map(x => {
    const id = registerDrilldown({
      title: x.design_name || x.source_product_name || x.order_sku || 'Merma',
      subtitle: 'Merma interna',
      stats:[
        { label:'Asignadas', value:num(x.assigned_qty) },
        { label:'Terminadas', value:num(x.finished_qty) },
        { label:'Merma interna', value:num(x.internal_waste_qty) },
        { label:'Faltantes', value:num(x.missing_qty) }
      ]
    });
    return `<button class="rank-row rank-row-plain" type="button" data-drill-id="${id}"><div class="rank-labels"><b>${esc(x.design_name || x.source_product_name || x.order_sku)}</b><small class="muted">Asignadas ${num(x.assigned_qty)} · Terminadas ${num(x.finished_qty)}</small></div><span>Merma ${num(x.internal_waste_qty)}</span></button>`;
  }).join('') || cardEmpty('Sin mermas internas.'));

  const orders = $('#factoryOrders');
  if(orders) orders.innerHTML = (dashboard.orders || []).map(o => {
    const id = registerDrilldown({
      title:`#${o.id} ${o.order_sku || ''}`.trim(),
      subtitle:o.customer_name || 'Pedido fábrica',
      stats:[
        { label:'Estado', value:o.status || '' },
        { label:'Piezas', value:num(o.total_pieces) },
        { label:'Fecha', value:o.created_at || '' }
      ],
      items:[{ label:o.design_name || 'Diseño', meta:o.cap_name || '', value:`${num(o.total_pieces)} pzs` }]
    });
    return `<button class="rank-row rank-row-plain" type="button" data-drill-id="${id}"><div class="rank-labels"><b>#${o.id} ${esc(o.customer_name || 'Pedido fábrica')}</b><small class="muted">${esc(o.status || '')} · ${esc(o.created_at || '')}</small></div><span>${num(o.total_pieces)} pzs</span></button>`;
  }).join('') || cardEmpty('Sin pedidos de fábrica.');

  const materials = $('#materialList');
  if(materials) materials.innerHTML = sectionBlock('Materiales activos', 'Inventario principal de materiales y consumibles.', (dashboard.materials || []).map(m => {
    const id = registerDrilldown({
      title:m.name,
      subtitle:`${m.material_type} · ${m.sku || ''}`,
      stats:[
        { label:'Disponible', value:`${m.current_qty || 0} ${m.unit || ''}` },
        { label:'Mínimo', value:`${m.min_qty || 0} ${m.unit || ''}` }
      ]
    });
    return `<button class="rank-row rank-row-plain" type="button" data-drill-id="${id}"><div class="rank-labels"><b>${esc(m.name)}</b><small class="muted">${esc(m.material_type)} · ${esc(m.sku || '')}</small></div><span>${esc(m.current_qty)} ${esc(m.unit || '')}</span></button>`;
  }).join('') || cardEmpty('Sin materiales.'));
}

function renderAll(){
  state.drilldowns.clear();
  state.drillSeq = 0;
  renderStatusChart();
  renderWeeklyChart();
  renderCombinedProductionChart();
  renderOperatorsChart();
  renderAdvancedCharts();
  renderSimpleLists();
  wireDrilldowns();
}

async function loadFactory(){
  try{
    const [dash, adv] = await Promise.all([
      apiGet('/factory/dashboard'),
      apiGet('/factory/metrics/advanced').catch(() => ({ data: {} }))
    ]);
    state.dashboard = dash.data || {};
    state.advanced = adv.data || {};
    state.apiConnected = true;
    renderAll();
  }catch(e){
    state.apiConnected = false;
    toast('error', e.message || 'No se pudo cargar el dashboard');
    renderOverviewStrip();
    ['factoryKpis','combinedProduction','weeklyProduction','operatorList','factoryOrders','materialList','topFactoryProducts','shortageAlerts','topDesigns','topEvas','topThreads','wasteList'].forEach(id=>{
      const el = $('#'+id);
      if(el) el.innerHTML = `<div class="factory-row"><b>No se pudo conectar con el backend</b><span>Revisa servidor</span></div>`;
    });
  }
}

function wire(){
  applySidebarState();
  $('#sidebarToggle')?.addEventListener('click', toggleSidebar);
  document.querySelector('.brand')?.addEventListener('click', toggleSidebar);
  $('#seedFactoryDemo')?.addEventListener('click', async ()=>{
    try{ await apiPost('/factory/seed-demo', {}); toast('success','Demo creado'); await loadFactory(); }
    catch(e){ toast('error', e.message || 'No se pudo crear el demo'); }
  });

  $('#factorySearch')?.addEventListener('keydown', async (e)=>{
    if(e.key !== 'Enter') return;
    try{
      const r = await apiGet('/factory/search?q=' + encodeURIComponent(e.target.value || ''));
      const s = r.data || {};
      const total = (s.orders?.length || 0) + (s.materials?.length || 0) + (s.caps?.length || 0);
      toast('success', `Búsqueda lista: ${total} resultado(s)`);
    }catch(err){ toast('error', err.message || 'No se pudo buscar'); }
  });

  $('#chartDrilldownClose')?.addEventListener('click', closeDrilldown);
  $('#chartDrilldown')?.addEventListener('click', (e)=>{ if(e.target.id === 'chartDrilldown') closeDrilldown(); });
  document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape') closeDrilldown(); });
}

wire();
loadFactory();

// V95: filtro rápido por estado en dashboard de fábrica
async function initFactoryStatusFilter(){
  const select = document.getElementById('factoryStatusFilter');
  const box = document.getElementById('factoryStatusResults');
  if(!select || !box) return;
  async function load(){
    const status = select.value;
    box.innerHTML = '<div class="factory-row"><b>Cargando pedidos...</b></div>';
    let orders = [];
    try{
      const res = await apiGet(`/factory/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`);
      const data = res?.data || res;
      orders = Array.isArray(data) ? data : (data.orders || data.items || data.data || []);
    }catch(e){
      orders = state.dashboard?.orders || state.dashboard?.finished_orders || [];
    }
    if(status) orders = orders.filter(o => String(o.status || '').toUpperCase() === status.toUpperCase());
    box.innerHTML = orders.slice(0,60).map(o => `<div class="factory-row"><div><b>#${esc(o.id || '')} ${esc(o.order_sku || o.name || 'Pedido fábrica')}</b><small class="muted">${esc(o.status || 'Sin estado')} · ${esc(o.customer_name || o.design_name || '')}</small></div><span>${num(o.total_pieces || o.finished_qty || o.quantity || 0)} pzs</span></div>`).join('') || '<p class="muted">Sin pedidos para este estado.</p>';
  }
  select.addEventListener('change', load);
  setTimeout(load, 700);
}
document.addEventListener('DOMContentLoaded', initFactoryStatusFilter);
