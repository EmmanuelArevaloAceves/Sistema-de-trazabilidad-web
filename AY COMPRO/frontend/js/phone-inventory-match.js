import { apiGet } from './api.js';
import { $, $$, phoneShell, bottomNav, wireGlobalSearch, esc, money, num, safeImg, apiGetFast, optimizePhoneImages } from './phone-common.js';

let branches = [];
let catalogs = { categories: [], subcategories: [], subsubcategories: [], subsubsubcategories: [], subsubsubsubcategories: [] };
let products = [];
const state = {
  branchId: '',
  q: '',
  category: '',
  subcategory: '',
  subsubcategory: '',
  subsubsubcategory: '',
  subsubsubsubcategory: '',
  minPrice: '',
  maxPrice: '',
  minQty: '',
  maxQty: '',
  missingBranch: false
};

$('#phoneApp').innerHTML = `${phoneShell('Match de inventario','Sucursal contra POS en linea')}
<main class="phone-main">
  <section class="phone-card phone-gallery-filter-card">
    <h2>Match de inventario</h2>
    <p class="muted">Compara lo que tiene la sucursal contra el inventario en linea.</p>
    <div class="phone-match-branch-strip" id="matchBranchStrip"></div>
    <div class="phone-gallery-filters">
      <select id="matchBranch"><option value="">Sucursal para comparar</option></select>
      <input id="matchFilter" placeholder="Filtrar nombre, SKU, color o categoria">
      <select id="matchCategory"><option value="">Todas las categorias</option></select>
      <select id="matchSubcategory"><option value="">Primero elige categoria</option></select>
      <select id="matchSubsubcategory"><option value="">Primero elige subcategoria</option></select>
      <select id="matchSubsubsubcategory"><option value="">Primero elige nivel anterior</option></select>
      <select id="matchSubsubsubsubcategory"><option value="">Primero elige nivel anterior</option></select>
      <input id="matchMinPrice" type="number" min="0" step="0.01" placeholder="Precio min">
      <input id="matchMaxPrice" type="number" min="0" step="0.01" placeholder="Precio max">
      <input id="matchMinQty" type="number" min="0" step="1" placeholder="Piezas min en linea">
      <input id="matchMaxQty" type="number" min="0" step="1" placeholder="Piezas max en linea">
      <label class="phone-check phone-match-toggle"><input id="matchMissingBranch" type="checkbox"> Productos que no hay en sucursal</label>
      <button class="btn" id="reloadMatch">Cargar match</button>
    </div>
  </section>
  <section id="matchGrid" class="phone-gallery-grid phone-match-grid"></section>
</main>${bottomNav()}`;

wireGlobalSearch(r => {
  if(r?.type === 'Producto'){
    $('#matchFilter').value = r.title || r.item?.name || '';
    readState();
    loadMatch();
  }
});

function plain(v){ return String(v ?? '').trim(); }
function lower(v){ return plain(v).toLowerCase(); }
function sameId(a,b){ return String(a ?? '') === String(b ?? ''); }
function productName(p={}){ return p.product_name || p.name || p.sku || 'Producto'; }
function productImage(p={}){ return safeImg(p.thumbnail || p.image_url || p.image || ''); }
function variationLabel(v={}){
  return [v.size_name, v.sub_size_name, v.color_name].filter(Boolean).join(' / ') || v.sku || 'Variacion';
}
function productStock(p={}, key='online_qty'){
  return (p.variations || []).reduce((acc,v)=>acc+Number(v[key] || 0),0);
}
function priceFromProduct(p={}){
  const prices = (p.variations || []).map(v=>Number(v.price || 0)).filter(Boolean);
  return prices.length ? Math.min(...prices) : Number(p.base_price || 0);
}
function categoryTrail(p={}){
  return [p.category_name, p.subcategory_name, p.subsubcategory_name, p.subsubsubcategory_name, p.subsubsubsubcategory_name].filter(Boolean).join(' / ');
}

function groupRows(rows=[]){
  const map = new Map();
  for(const r of rows){
    const id = r.product_id || r.id;
    if(!id) continue;
    if(!map.has(String(id))){
      map.set(String(id), {
        ...r,
        id,
        product_id:id,
        variations: [],
        online_total: 0,
        branch_total: 0
      });
    }
    const p = map.get(String(id));
    const variation = {
      variation_id: r.variation_id,
      sku: r.sku || '',
      color_name: r.color_name || '',
      color_code: r.color_code || '',
      size_name: r.size_name || '',
      sub_size_name: r.sub_size_name || '',
      price: Number(r.price || r.base_price || 0),
      online_qty: Number(r.online_qty || 0),
      branch_qty: Number(r.branch_qty || 0),
      last_order_id: r.last_order_id || ''
    };
    p.variations.push(variation);
    p.online_total += variation.online_qty;
    p.branch_total += variation.branch_qty;
  }
  return [...map.values()].sort((a,b)=>productName(a).localeCompare(productName(b),'es'));
}

function fillSelect(selector, placeholder, rows=[], selected=''){
  const el = $(selector);
  if(!el) return;
  const clean = (rows || []).filter(x=>x && x.id != null && plain(x.name)).slice().sort((a,b)=>plain(a.name).localeCompare(plain(b.name),'es'));
  el.innerHTML = `<option value="">${esc(placeholder)}</option>` + clean.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  if(selected && clean.some(x=>sameId(x.id, selected))) el.value = String(selected);
}

function fillBranches(){
  fillSelect('#matchBranch', 'Sucursal para comparar', branches, state.branchId);
  const active = branches.filter(b=>Number(b.is_active)!==0);
  $('#matchBranchStrip').innerHTML = active.length
    ? active.map(b=>`<button type="button" class="${sameId(b.id,state.branchId)?'active':''}" data-branch="${esc(b.id)}">${esc(b.name)}<small>Sucursal</small></button>`).join('')
    : '<p class="muted">No hay sucursales activas.</p>';
  $$('[data-branch]').forEach(btn=>btn.onclick=()=>{
    state.branchId = btn.dataset.branch || '';
    $('#matchBranch').value = state.branchId;
    fillBranches();
    loadMatch();
  });
}

function fillCatalogs(){
  fillSelect('#matchCategory', 'Todas las categorias', catalogs.categories, state.category);
  fillDependentCatalogs();
}

function fillDependentCatalogs(){
  const subcats = state.category ? (catalogs.subcategories || []).filter(x=>sameId(x.category_id, state.category)) : [];
  fillSelect('#matchSubcategory', state.category ? 'Todas las subcategorias' : 'Primero elige categoria', subcats, state.subcategory);
  const subsubs = state.subcategory ? (catalogs.subsubcategories || []).filter(x=>sameId(x.subcategory_id, state.subcategory)) : [];
  fillSelect('#matchSubsubcategory', state.subcategory ? 'Todas las subsubcategorias' : 'Primero elige subcategoria', subsubs, state.subsubcategory);
  const subsubsubs = state.subsubcategory ? (catalogs.subsubsubcategories || []).filter(x=>sameId(x.subsubcategory_id, state.subsubcategory)) : [];
  fillSelect('#matchSubsubsubcategory', state.subsubcategory ? 'Todos los niveles 4' : 'Primero elige subsubcategoria', subsubsubs, state.subsubsubcategory);
  const subsubsubsubs = state.subsubsubcategory ? (catalogs.subsubsubsubcategories || []).filter(x=>sameId(x.subsubsubcategory_id, state.subsubsubcategory)) : [];
  fillSelect('#matchSubsubsubsubcategory', state.subsubsubcategory ? 'Todos los niveles 5' : 'Primero elige nivel 4', subsubsubsubs, state.subsubsubsubcategory);
}

function buildQuery(){
  const qs = new URLSearchParams();
  if(state.q) qs.set('search', state.q);
  if(state.category) qs.set('category_id', state.category);
  if(state.subcategory) qs.set('subcategory_id', state.subcategory);
  if(state.subsubcategory) qs.set('subsubcategory_id', state.subsubcategory);
  if(state.subsubsubcategory) qs.set('subsubsubcategory_id', state.subsubsubcategory);
  if(state.subsubsubsubcategory) qs.set('subsubsubsubcategory_id', state.subsubsubsubcategory);
  if(state.minPrice !== '') qs.set('min_price', state.minPrice);
  if(state.maxPrice !== '') qs.set('max_price', state.maxPrice);
  if(state.minQty !== '') qs.set('min_qty', state.minQty);
  if(state.maxQty !== '') qs.set('max_qty', state.maxQty);
  if(state.missingBranch) qs.set('missing_branch', '1');
  return qs.toString();
}

function readState(){
  state.branchId = $('#matchBranch')?.value || state.branchId || '';
  state.q = lower($('#matchFilter')?.value || '');
  state.category = $('#matchCategory')?.value || '';
  state.subcategory = $('#matchSubcategory')?.value || '';
  state.subsubcategory = $('#matchSubsubcategory')?.value || '';
  state.subsubsubcategory = $('#matchSubsubsubcategory')?.value || '';
  state.subsubsubsubcategory = $('#matchSubsubsubsubcategory')?.value || '';
  state.minPrice = $('#matchMinPrice')?.value || '';
  state.maxPrice = $('#matchMaxPrice')?.value || '';
  state.minQty = $('#matchMinQty')?.value || '';
  state.maxQty = $('#matchMaxQty')?.value || '';
  state.missingBranch = Boolean($('#matchMissingBranch')?.checked);
}

function level(p){
  const branch = productStock(p, 'branch_qty');
  const online = productStock(p, 'online_qty');
  if(!branch && online) return 'high';
  if(online > branch) return 'mid';
  return 'low';
}

function card(p){
  const img = productImage(p);
  const online = productStock(p, 'online_qty');
  const branch = productStock(p, 'branch_qty');
  return `<article class="phone-product-card phone-match-card stock-${level(p)}" data-id="${esc(p.id)}">
    <div class="phone-product-img">${img?`<img src="${esc(img)}" loading="lazy" decoding="async">`:'📦'}</div>
    <b>${esc(productName(p))}</b>
    <small>${esc(categoryTrail(p) || 'Producto')}</small>
    <small>${num(p.variations.length)} variaciones</small>
    <div class="phone-card-foot"><span>Linea ${num(online)}</span><span>Sucursal ${num(branch)}</span></div>
    <div class="phone-actions-row"><button class="btn ghost detail" type="button">Detalles</button></div>
  </article>`;
}

function variationRow(v={}, key='online_qty'){
  const qty = Number(v[key] || 0);
  return `<div class="phone-row phone-match-variation">
    <b>${esc(variationLabel(v))}</b>
    <small>${esc(v.sku || 'Sin SKU')}</small>
    <span>${num(qty)} pzs</span>
  </div>`;
}

function detailHtml(p={}){
  const online = (p.variations || []).filter(v=>Number(v.online_qty || 0) > 0);
  const branch = (p.variations || []).filter(v=>Number(v.branch_qty || 0) > 0);
  return `<div class="phone-detail-card phone-match-detail">
    <div class="phone-match-detail-head">
      <div>${productImage(p)?`<img src="${esc(productImage(p))}" loading="lazy" decoding="async">`:'<span class="phone-photo-empty">📦</span>'}</div>
      <div><b>${esc(productName(p))}</b><small>${esc(categoryTrail(p) || 'Producto')} · ${money(priceFromProduct(p))}</small></div>
    </div>
    <div class="phone-detail-body">
      <div class="phone-match-columns">
        <section>
          <h3>Inventario en linea</h3>
          <div class="phone-match-total">${num(productStock(p,'online_qty'))} pzs</div>
          ${online.length ? online.map(v=>variationRow(v,'online_qty')).join('') : '<div class="phone-row">Sin inventario en linea.</div>'}
        </section>
        <section>
          <h3>Inventario de sucursal</h3>
          <div class="phone-match-total">${num(productStock(p,'branch_qty'))} pzs</div>
          ${branch.length ? branch.map(v=>variationRow(v,'branch_qty')).join('') : '<div class="phone-row">No existe en esta sucursal.</div>'}
        </section>
      </div>
    </div>
  </div>`;
}

function closeMatchDetail(modal){
  if(!modal) return;
  document.body.classList.remove('phone-modal-open');
  modal.remove();
}

function openMatchDetail(p={}){
  document.querySelector('#phoneMatchDetailModal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'phoneMatchDetailModal';
  modal.className = 'phone-modal show phone-match-modal';
  modal.innerHTML = `<div class="phone-modal-panel phone-match-panel">
    <button class="phone-modal-close" type="button" aria-label="Cerrar">x</button>
    ${detailHtml(p)}
  </div>`;
  document.body.appendChild(modal);
  document.body.classList.add('phone-modal-open');
  let onKey = null;
  const close = ()=>{
    if(onKey) document.removeEventListener('keydown', onKey);
    closeMatchDetail(modal);
  };
  modal.querySelector('.phone-modal-close').onclick = close;
  modal.onclick = e=>{ if(e.target === modal) close(); };
  onKey = e=>{
    if(e.key === 'Escape'){
      close();
    }
  };
  document.addEventListener('keydown', onKey);
}

function render(){
  const grid = $('#matchGrid');
  if(!state.branchId){
    grid.innerHTML = '<div class="phone-card">Elige una sucursal para ver el match.</div>';
    return;
  }
  if(!products.length){
    grid.innerHTML = `<div class="phone-card">${state.missingBranch ? 'No hay productos faltantes con estos filtros.' : 'Sin productos para comparar en esta sucursal.'}</div>`;
    return;
  }
  grid.innerHTML = products.map(card).join('');
  $$('.phone-match-card').forEach(el=>{
    const p = products.find(x=>sameId(x.id, el.dataset.id));
    el.addEventListener('click', e=>{ if(!e.target.closest('button')) openMatchDetail(p); });
    $('.detail', el).onclick = e=>{ e.stopPropagation(); openMatchDetail(p); };
  });
  optimizePhoneImages(grid);
}

async function loadMatch(){
  readState();
  fillBranches();
  if(!state.branchId){ render(); return; }
  $('#matchGrid').innerHTML = '<div class="phone-card">Cargando match...</div>';
  try{
    const res = await apiGet(`/branches/${encodeURIComponent(state.branchId)}/inventory-match?${buildQuery()}`);
    products = groupRows(res.data || []);
    render();
  }catch(e){
    $('#matchGrid').innerHTML = `<div class="phone-card">Error: ${esc(e.message)}</div>`;
  }
}

async function loadBase(){
  $('#matchGrid').innerHTML = '<div class="phone-card">Cargando sucursales...</div>';
  try{
    const [branchRes, catalogRes] = await Promise.all([
      apiGetFast('/branches?include_inactive=1', { ttl: 45000, force: true }),
      apiGetFast('/catalogs', { ttl: 120000 })
    ]);
    branches = (branchRes.data || []).filter(b=>Number(b.is_active)!==0);
    const c = catalogRes.data || {};
    catalogs = {
      categories: Array.isArray(c.categories) ? c.categories : [],
      subcategories: Array.isArray(c.subcategories) ? c.subcategories : [],
      subsubcategories: Array.isArray(c.subsubcategories) ? c.subsubcategories : [],
      subsubsubcategories: Array.isArray(c.subsubsubcategories) ? c.subsubsubcategories : [],
      subsubsubsubcategories: Array.isArray(c.subsubsubsubcategories) ? c.subsubsubsubcategories : []
    };
    state.branchId = branches[0]?.id ? String(branches[0].id) : '';
    fillBranches();
    fillCatalogs();
    if(state.branchId) $('#matchBranch').value = state.branchId;
    await loadMatch();
  }catch(e){
    $('#matchGrid').innerHTML = `<div class="phone-card">Error: ${esc(e.message)}</div>`;
  }
}

let searchTimer = null;
$('#reloadMatch').onclick = loadMatch;
$('#matchBranch').addEventListener('change', e=>{ state.branchId = e.target.value; loadMatch(); });
$('#matchFilter').addEventListener('input', e=>{
  state.q = lower(e.target.value);
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadMatch, 240);
});
$('#matchCategory').addEventListener('change', e=>{
  state.category = e.target.value;
  state.subcategory = '';
  state.subsubcategory = '';
  state.subsubsubcategory = '';
  state.subsubsubsubcategory = '';
  $('#matchSubcategory').value = '';
  $('#matchSubsubcategory').value = '';
  $('#matchSubsubsubcategory').value = '';
  $('#matchSubsubsubsubcategory').value = '';
  fillDependentCatalogs();
  loadMatch();
});
$('#matchSubcategory').addEventListener('change', e=>{
  state.subcategory = e.target.value;
  state.subsubcategory = '';
  state.subsubsubcategory = '';
  state.subsubsubsubcategory = '';
  $('#matchSubsubcategory').value = '';
  $('#matchSubsubsubcategory').value = '';
  $('#matchSubsubsubsubcategory').value = '';
  fillDependentCatalogs();
  loadMatch();
});
$('#matchSubsubcategory').addEventListener('change', e=>{
  state.subsubcategory = e.target.value;
  state.subsubsubcategory = '';
  state.subsubsubsubcategory = '';
  $('#matchSubsubsubcategory').value = '';
  $('#matchSubsubsubsubcategory').value = '';
  fillDependentCatalogs();
  loadMatch();
});
$('#matchSubsubsubcategory').addEventListener('change', e=>{
  state.subsubsubcategory = e.target.value;
  state.subsubsubsubcategory = '';
  $('#matchSubsubsubsubcategory').value = '';
  fillDependentCatalogs();
  loadMatch();
});
$('#matchSubsubsubsubcategory').addEventListener('change', e=>{ state.subsubsubsubcategory = e.target.value; loadMatch(); });
$('#matchMinPrice').addEventListener('input', e=>{ state.minPrice = e.target.value; clearTimeout(searchTimer); searchTimer=setTimeout(loadMatch,240); });
$('#matchMaxPrice').addEventListener('input', e=>{ state.maxPrice = e.target.value; clearTimeout(searchTimer); searchTimer=setTimeout(loadMatch,240); });
$('#matchMinQty').addEventListener('input', e=>{ state.minQty = e.target.value; clearTimeout(searchTimer); searchTimer=setTimeout(loadMatch,240); });
$('#matchMaxQty').addEventListener('input', e=>{ state.maxQty = e.target.value; clearTimeout(searchTimer); searchTimer=setTimeout(loadMatch,240); });
$('#matchMissingBranch').addEventListener('change', e=>{ state.missingBranch = e.target.checked; loadMatch(); });
loadBase();
