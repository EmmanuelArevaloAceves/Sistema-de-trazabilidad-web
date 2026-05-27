import { $, $$, toast, esc, imgUrl, swatch, row, apiGet, apiPost, statusOk, statusBad } from './factory-common.js';

let data = {};
let kind = 'caps';

async function load(){
  try{
    data = (await apiGet('/factory/inventory/processes')).data;
    statusOk();
    render();
  }catch(e){ statusBad(e); }
}

function itemList(){
  if(kind==='caps') return { type:'GORRA', rows:data.caps||[], unit:'pzs', title:'Gorras' };
  if(kind==='threads') return { type:'HILO', rows:data.threads||[], unit:'conos', title:'Hilo' };
  if(kind==='evas') return { type:'EVA', rows:data.evas||[], unit:'hojas A4', title:'EVA' };
  return { type:'MOVES', rows:data.movements||[], unit:'', title:'Historial' };
}

function hasArea(a){ return a && Object.prototype.hasOwnProperty.call(a,'id'); }
function area(a, key){ return Number(a?.[key] || 0); }
function qtyFmt(v){
  const n = Number(v || 0);
  if(Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/\.00$/, '');
}
function areaMap(x){
  const a = x.area_stock || {};
  return {
    almacen_qty: hasArea(a) ? area(a,'almacen_qty') : 0,
    fabrica_qty: hasArea(a) ? area(a,'fabrica_qty') : Number(x.current_qty || 0),
    seguimiento_qty: area(a,'seguimiento_qty'),
    terminado_qty: area(a,'terminado_qty'),
    venta_qty: area(a,'venta_qty'),
    merma_qty: area(a,'merma_qty')
  };
}
function totalQty(areas){
  return Number(areas.almacen_qty||0) + Number(areas.fabrica_qty||0) + Number(areas.seguimiento_qty||0) + Number(areas.terminado_qty||0) + Number(areas.venta_qty||0);
}
function renderAreaBoxes(areas){
  const labels = [
    ['Almacén','almacen_qty'],
    ['Fábrica','fabrica_qty'],
    ['Seguimiento','seguimiento_qty'],
    ['Terminado','terminado_qty'],
    ['Venta','venta_qty'],
    ['Merma','merma_qty']
  ];
  return `<div class="inventory-area-strip">${labels.map(([label,key]) => `
    <div class="inventory-area-box inventory-area-${key.replace('_qty','')}">
      <span>${label}</span>
      <strong>${qtyFmt(areas[key])}</strong>
    </div>`).join('')}</div>`;
}

function renderItem(x, type, unit){
  const areas = areaMap(x);
  const img = type==='GORRA'
    ? (x.photo_url ? `<img src="${imgUrl(x.photo_url)}" alt="${esc(x.name || 'Gorra')}">` : '<div class="logo">🧢</div>')
    : `<div class="inventory-swatch-large">${swatch(type==='HILO' ? x.color_hex : x.hex_value)}</div>`;
  return `<div class="inventory-process-card inventory-card-${type.toLowerCase()}">
    <div class="inventory-process-head">
      ${img}
      <div>
        <h3>${esc(x.name)}</h3>
        <p>${esc(x.sku||'')} ${x.color_name ? '· '+esc(x.color_name) : ''}</p>
      </div>
      <span class="stock-badge ok"><b>${qtyFmt(totalQty(areas))}</b><small>${unit}</small></span>
    </div>
    ${renderAreaBoxes(areas)}
    <form class="process-stock-grid" data-stock-form data-type="${type}" data-id="${x.id}" data-name="${esc(x.name)}">
      <label>Almacén<input name="almacen_qty" type="number" step="0.01" value="${qtyFmt(areas.almacen_qty)}"></label>
      <label>Fábrica<input name="fabrica_qty" type="number" step="0.01" value="${qtyFmt(areas.fabrica_qty)}"></label>
      <label>Seguimiento<input name="seguimiento_qty" type="number" step="0.01" value="${qtyFmt(areas.seguimiento_qty)}"></label>
      <label>Terminado<input name="terminado_qty" type="number" step="0.01" value="${qtyFmt(areas.terminado_qty)}"></label>
      <label>Venta<input name="venta_qty" type="number" step="0.01" value="${qtyFmt(areas.venta_qty)}"></label>
      <label>Merma<input name="merma_qty" type="number" step="0.01" value="${qtyFmt(areas.merma_qty)}"></label>
      <button class="btn" type="submit">Guardar cantidades</button>
    </form>
  </div>`;
}

function render(){
  const target = $('#inventoryList');
  const info = itemList();
  if(kind === 'moves'){
    target.innerHTML = (info.rows||[]).map(x => row(`<b>${esc(x.item_name||'?')}</b><small>${esc(x.from_area||'')} → ${esc(x.to_area||'')} · ${esc(x.movement_type)}</small>`, `Cantidad: ${x.qty||0}`)).join('') || '<p class="muted">Sin historial.</p>';
    return;
  }
  target.innerHTML = `<p class="muted">Procesos de inventario para ${info.title}: aumenta o ajusta stock por Almacén, Fábrica, Seguimiento, Terminado, Venta y Merma.</p>` +
    (info.rows||[]).map(x => renderItem(x, info.type, info.unit)).join('');
  $$('[data-stock-form]').forEach(form => form.onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    payload.item_type = form.dataset.type;
    payload.item_id = form.dataset.id;
    payload.item_name = form.dataset.name;
    try{
      await apiPost('/factory/inventory/processes/save', payload);
      toast('success', 'Stock actualizado');
      await load();
    }catch(err){ toast('error', err.message); }
  });
}

$$('[data-kind]').forEach(b => b.onclick = () => {
  $$('[data-kind]').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');
  kind = b.dataset.kind;
  render();
});

load();
