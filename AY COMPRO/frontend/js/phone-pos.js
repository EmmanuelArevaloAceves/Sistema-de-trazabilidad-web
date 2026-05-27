import { apiGet, apiPost, apiPatch, apiDelete } from './api.js';
import { $, $$, phoneShell, bottomNav, wireGlobalSearch, esc, money, num, productName, productSku, productImages, productStock, productPrice, productDetailHtml, safeImg, toast, apiGetFast, optimizePhoneImages, clearPhoneApiCache } from './phone-common.js';

function phonePermSet(){ try{return new Set((JSON.parse(localStorage.getItem('AY_AUTH_USER')||'{}').permissions||[]).map(v=>String(v||'').trim().toLowerCase()).filter(Boolean));}catch{return new Set()} }
const PHONE_POS_CORE=['dashboard','pos','orders','products','customers','drivers','billing','movements','users','bordado','costura','email_movements','master_key'];
function phoneFullAccess(){ const p=phonePermSet(); let role=''; try{role=String(JSON.parse(localStorage.getItem('AY_AUTH_USER')||'{}').role||'').toLowerCase()}catch{} return PHONE_POS_CORE.every(k=>p.has(k)) || (!p.size && (role.includes('admin')||role.includes('dueño')||role.includes('owner')||role.includes('super'))); }
function phoneHas(k){ const p=phonePermSet(); return phoneFullAccess() || p.has(k) || p.has('costura'); }
function phoneOrdersOnly(){ const p=phonePermSet(); return p.has('orders') && p.size===1; }
function phoneTabAllowed(tab){
  if(tab==='create') return phoneHas('pos');
  if(tab==='orders') return phoneHas('orders') || phoneHas('pos');
  if(tab==='clients') return phoneHas('customers');
  if(tab==='products') return phoneHas('products');
  return true;
}
function firstPhoneTab(){ return ['create','orders','clients','products'].find(phoneTabAllowed) || 'orders'; }
function initialPhoneTab(){ const qs=new URLSearchParams(location.search); const requested=qs.get('tab') || location.hash.replace('#',''); return phoneTabAllowed(requested) ? requested : firstPhoneTab(); }

const state = {
  tab: initialPhoneTab(),
  orders: [],
  products: [],
  clients: [],
  catalogs: {
    categories: [],
    subcategories: [],
    subsubcategories: [],
    subsubsubcategories: [],
    subsubsubsubcategories: [],
    drivers: [],
    shippingMethods: [],
    paymentAccounts: [],
    branches: [],
    customers: []
  },
  create: {
    customerQuery: '',
    customerId: '',
    driverId: '',
    shippingId: '',
    paymentId: '',
    branchId: '',
    taxMode: '0',
    discountType: 'amount',
    discountValue: '0',
    notes: '',
    productQuery: '',
    categoryId: '',
    subcategoryId: '',
    subsubcategoryId: '',
    subsubsubcategoryId: '',
    subsubsubsubcategoryId: '',
    scannerText: '',
    manualQtyEnabled: false,
    manualQty: 1,
    cart: []
  },
  orderAdd: {
    open: false,
    orderId: '',
    orderLabel: '',
    productQuery: '',
    categoryId: '',
    subcategoryId: '',
    subsubcategoryId: '',
    subsubsubcategoryId: '',
    subsubsubsubcategoryId: '',
    scannerText: '',
    manualQtyEnabled: false,
    manualQty: 1,
    cart: []
  },
  productFilters: {
    q: '',
    categoryId: '',
    subcategoryId: '',
    subsubcategoryId: '',
    subsubsubcategoryId: '',
    subsubsubsubcategoryId: '',
    brand: '',
    size: '',
    stockMin: '',
    stockMax: '',
    priceMin: '',
    priceMax: ''
  }
};

let mobileGroupedProductsCache = null;
let mobileGroupedProductsKey = '';
let productPaintTimer = null;
let createProductFetchTimer = null;
let orderAddProductFetchTimer = null;
let productViewFetchTimer = null;
let productFetchSeq = 0;
const PHONE_PRODUCT_INITIAL_LIMIT = 420;
const PHONE_PRODUCT_SEARCH_LIMIT = 520;

function normalizeText(v=''){
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function asArray(v){ return Array.isArray(v) ? v : []; }
function toId(v){ return v === undefined || v === null || v === '' ? '' : String(v); }

function sessionUser(){
  try{
    const current = JSON.parse(localStorage.getItem('AY_SESSION_USER') || 'null');
    if(current?.name) return current;
    const arr = JSON.parse(localStorage.getItem('AY_HOME_SESSIONS') || '[]');
    if(arr?.[0]) return arr[0];
  }catch{}
  return { name:'Emmanuel Arevalo', photo_url:'assets/logo.png', role:'Administrador' };
}
function userChip(){
  const u = sessionUser();
  const img = safeImg(u.photo_url || u.photo || 'assets/logo.png');
  return `<div class="phone-session-chip"><img src="${esc(img)}" onerror="this.src='assets/logo.png'"><span>${esc(u.name || 'Usuario')}</span></div>`;
}

$('#phoneApp').innerHTML = `${phoneShell('POS móvil','Ventas, clientes, pedidos y productos')}
<main class="phone-main">
<section class="phone-card phone-head-card">
  <div class="phone-head-row"><h2>POS móvil</h2>${userChip()}</div>
  <div class="phone-actions phone-tabs">
    <button class="phone-action active" data-tab="create" data-phone-perm="pos">Crear pedido</button>
    <button class="phone-action" data-tab="orders" data-phone-perm="orders">Pedidos</button>
    <button class="phone-action" data-tab="clients" data-phone-perm="customers">Clientes</button>
    <button class="phone-action" data-tab="products" data-phone-perm="products">Productos</button>
  </div>
</section>
<section id="phonePosContent"></section>
</main>${bottomNav()}`;

$$('[data-tab]').forEach(btn=>{
  if(!phoneTabAllowed(btn.dataset.tab)) btn.style.display='none';
});
if(phoneOrdersOnly()){
  document.body.classList.add('orders-only');
  $$('.phone-tabs [data-tab]').forEach(btn=>{ if(btn.dataset.tab!=='orders') btn.remove(); });
  state.tab='orders';
}

wireGlobalSearch(r=>{
  if(r?.type === 'Pedido'){
    state.tab = 'orders';
    render();
  } else if(r?.type === 'Producto'){
    state.tab = 'products';
    render();
    setTimeout(()=>openReadOnlyProductDetail(r.item), 100);
  }
});
$$('[data-tab]').forEach(btn=>btn.onclick=()=>{ if(!phoneTabAllowed(btn.dataset.tab)) return toast('error','No tienes permiso para abrir este apartado.'); state.tab = btn.dataset.tab; render(); });

async function loadOrders(){
  try{
    const res = await apiGetFast('/orders?limit=180', { ttl: 18000 });
    const data = res.data || res;
    const rows = Array.isArray(data) ? data : (data.items || data.orders || data.data || []);
    state.orders = rows.map(normalizeLoadedOrder);
  }catch{
    state.orders = [];
  }
}

function normalizeLoadedOrder(order){
  const o = { ...(order || {}) };
  // Algunas versiones viejas de API/DB mandaban el estado en otra llave o con espacios.
  // Aquí lo dejamos en una sola forma para que al recargar no vuelva visualmente a PENDIENTE.
  o.status = normalizeStatusValue(o.status || o.order_status || o.current_status || o.estado || 'PENDIENTE');
  return o;
}

function phoneProductQuery(filters = {}, limit = PHONE_PRODUCT_INITIAL_LIMIT){
  const qs = new URLSearchParams();
  qs.set('page', '1');
  qs.set('limit', String(limit));
  qs.set('sort', 'stock_desc');
  if(filters.search) qs.set('search', filters.search);
  if(filters.category_id) qs.set('category_id', filters.category_id);
  if(filters.subcategory_id) qs.set('subcategory_id', filters.subcategory_id);
  if(filters.subsubcategory_id) qs.set('subsubcategory_id', filters.subsubcategory_id);
  if(filters.subsubsubcategory_id) qs.set('subsubsubcategory_id', filters.subsubsubcategory_id);
  if(filters.subsubsubsubcategory_id) qs.set('subsubsubsubcategory_id', filters.subsubsubsubcategory_id);
  if(filters.min_qty !== '' && filters.min_qty !== undefined) qs.set('min_qty', filters.min_qty);
  if(filters.max_qty !== '' && filters.max_qty !== undefined) qs.set('max_qty', filters.max_qty);
  if(filters.min_price !== '' && filters.min_price !== undefined) qs.set('min_price', filters.min_price);
  if(filters.max_price !== '' && filters.max_price !== undefined) qs.set('max_price', filters.max_price);
  return qs.toString();
}

function extractProductsResponse(res){
  const data = res?.data || res;
  return Array.isArray(data) ? data : (data?.items || data?.products || data?.rows || data?.data || []);
}

async function loadProducts(filters = {}, options = {}){
  const limit = Number(options.limit || PHONE_PRODUCT_INITIAL_LIMIT);
  const query = phoneProductQuery(filters, limit);
  try{
    const res = await apiGetFast(`/products?${query}`, { ttl: options.ttl || 25000, force: Boolean(options.force) });
    state.products = extractProductsResponse(res);
    mobileGroupedProductsCache = null;
  }catch{
    try{
      const res = await apiGetFast(`/products?page=1&limit=${Math.min(limit, PHONE_PRODUCT_INITIAL_LIMIT)}`, { ttl: 25000 });
      state.products = extractProductsResponse(res).slice(0, limit);
      mobileGroupedProductsCache = null;
    }catch{
      state.products = [];
    }
  }
}

async function loadCatalogs(){
  try{
    const res = await apiGetFast('/catalogs', { ttl: 120000 });
    const data = res.data || res || {};
    state.catalogs = {
      categories: asArray(data.categories),
      subcategories: asArray(data.subcategories),
      subsubcategories: asArray(data.subsubcategories),
      subsubsubcategories: asArray(data.subsubsubcategories),
      subsubsubsubcategories: asArray(data.subsubsubsubcategories),
      drivers: asArray(data.drivers),
      shippingMethods: asArray(data.shippingMethods),
      paymentAccounts: asArray(data.paymentAccounts),
      branches: asArray(data.branches),
      customers: asArray(data.customers)
    };
    if(!state.catalogs.branches.length){
      try{ state.catalogs.branches = asArray((await apiGetFast('/branches', { ttl: 120000 })).data); }catch(_){ state.catalogs.branches = []; }
    }
  }catch{
    state.catalogs = {
      categories: [], subcategories: [], subsubcategories: [], subsubsubcategories: [], subsubsubsubcategories: [],
      drivers: [], shippingMethods: [], paymentAccounts: [], branches: [], customers: []
    };
  }
}

function groupProducts(){
  const key = `${state.products.length}:${state.products[0]?.id || state.products[0]?.product_id || ''}:${state.products.at?.(-1)?.id || state.products.at?.(-1)?.product_id || ''}`;
  if(mobileGroupedProductsCache && mobileGroupedProductsKey === key) return mobileGroupedProductsCache;
  const map = new Map();
  state.products.forEach(raw=>{
    const productId = raw.product_id || raw.id || raw.parent_id || raw.sku_base || raw.sku || Math.random();
    if(!map.has(productId)){
      map.set(productId, {
        ...raw,
        id: raw.product_id || raw.id,
        product_id: raw.product_id || raw.id,
        variations: []
      });
    }
    const row = map.get(productId);
    const variationId = raw.variation_id || raw.variant_id || raw.id;
    if(raw.variation_id || raw.variant_id || raw.size_name || raw.size || raw.color_name || raw.color || raw.qty !== undefined || raw.stock !== undefined){
      row.variations.push({
        ...raw,
        variation_id: variationId,
        product_id: row.product_id
      });
    }
  });
  mobileGroupedProductsCache = [...map.values()];
  mobileGroupedProductsKey = key;
  return mobileGroupedProductsCache;
}

function inferClients(){
  const map = new Map();
  const putClient = (c={})=>{
    const id = c.id || c.customer_id || c.client_id || '';
    const name = c.name || c.customer_name || c.client_name || c.customer || c.client || 'Cliente sin nombre';
    const phone = c.phone || c.customer_phone || c.telefono || '';
    const email = c.email || c.customer_email || '';
    const address = [c.street, c.address_line, c.address, c.customer_address, c.postal_code ? 'CP '+c.postal_code : ''].filter(Boolean).join(' · ');
    const driverId = c.driver_id || '';
    const key = id ? `id:${id}` : `manual:${name}|${phone}`.toLowerCase();
    if(!map.has(key)) map.set(key, { id, name, phone, email, address, driverId, notes:c.notes||'', orders: [] });
    return map.get(key);
  };
  (state.catalogs.customers || []).forEach(putClient);
  state.orders.forEach(o=>{
    const id = o.customer_id || o.client_id || '';
    const name = o.customer_name || o.client_name || o.customer || o.client || 'Cliente ambulante';
    const phone = o.customer_phone || o.phone || o.telefono || '';
    const email = o.customer_email || o.email || '';
    let target = null;
    if(id) target = map.get(`id:${id}`);
    if(!target && (name || phone)) {
      const n = normalizeText(name), ph = String(phone||'').replace(/\D/g,'');
      target = [...map.values()].find(c => (n && normalizeText(c.name) === n) || (ph && String(c.phone||'').replace(/\D/g,'') === ph));
    }
    if(!target) target = putClient({id, name, phone, email, address:o.address || o.customer_address || o.shipping_address || ''});
    target.orders.push(o);
  });
  state.clients = [...map.values()].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'es'));
}

function catalogLabel(x){
  return x?.name || x?.label || x?.title || x?.category_name || x?.subcategory_name || x?.subsubcategory_name || x?.subsubsubcategory_name || x?.driver_name || x?.bank_name || x?.account_name || 'Sin nombre';
}

function fallbackCatalogFromProducts(level){
  const grouped = groupProducts();
  const bucket = new Map();
  grouped.forEach(p=>{
    const tuple = level === 'category'
      ? [p.category_id, p.category_name]
      : level === 'subcategory'
      ? [p.subcategory_id, p.subcategory_name]
      : level === 'subsubcategory'
      ? [p.subsubcategory_id, p.subsubcategory_name]
      : level === 'subsubsubsubcategory'
      ? [p.subsubsubsubcategory_id, p.subsubsubsubcategory_name]
      : [p.subsubsubcategory_id, p.subsubsubcategory_name];
    const id = tuple[0];
    const name = tuple[1];
    if(id || name) bucket.set(String(id || name), { id: id || name, name: name || `Opción ${bucket.size + 1}`, category_id: p.category_id, subcategory_id: p.subcategory_id, subsubcategory_id: p.subsubcategory_id });
  });
  return [...bucket.values()];
}

function availableCategories(){ return state.catalogs.categories.length ? state.catalogs.categories : fallbackCatalogFromProducts('category'); }
function availableSubcategories(){
  const rows = state.catalogs.subcategories.length ? state.catalogs.subcategories : fallbackCatalogFromProducts('subcategory');
  return rows.filter(x=>!state.create.categoryId || toId(x.category_id || x.parent_id || x.categoryId) === state.create.categoryId);
}
function availableSubsubcategories(){
  const rows = state.catalogs.subsubcategories.length ? state.catalogs.subsubcategories : fallbackCatalogFromProducts('subsubcategory');
  return rows.filter(x=>{
    if(state.create.subcategoryId) return toId(x.subcategory_id || x.parent_id || x.subcategoryId) === state.create.subcategoryId;
    if(state.create.categoryId) return toId(x.category_id || x.categoryId) === state.create.categoryId;
    return true;
  });
}
function availableSubsubsubcategories(){
  const rows = state.catalogs.subsubsubcategories.length ? state.catalogs.subsubsubcategories : fallbackCatalogFromProducts('subsubsubcategory');
  return rows.filter(x=>{
    if(state.create.subsubcategoryId) return toId(x.subsubcategory_id || x.parent_id || x.subsubcategoryId) === state.create.subsubcategoryId;
    if(state.create.subcategoryId) return toId(x.subcategory_id || x.subcategoryId) === state.create.subcategoryId;
    if(state.create.categoryId) return toId(x.category_id || x.categoryId) === state.create.categoryId;
    return true;
  });
}
function availableSubsubsubsubcategories(){
  const rows = state.catalogs.subsubsubsubcategories.length ? state.catalogs.subsubsubsubcategories : fallbackCatalogFromProducts('subsubsubsubcategory');
  return rows.filter(x=>{
    if(state.create.subsubsubcategoryId) return toId(x.subsubsubcategory_id || x.parent_id || x.subsubsubcategoryId) === state.create.subsubsubcategoryId;
    if(state.create.subsubcategoryId) return toId(x.subsubcategory_id || x.subsubcategoryId) === state.create.subsubcategoryId;
    if(state.create.subcategoryId) return toId(x.subcategory_id || x.subcategoryId) === state.create.subcategoryId;
    if(state.create.categoryId) return toId(x.category_id || x.categoryId) === state.create.categoryId;
    return true;
  });
}

function scopedCategories(){ return state.catalogs.categories.length ? state.catalogs.categories : fallbackCatalogFromProducts('category'); }
function scopedSubcategories(scope){
  const rows = state.catalogs.subcategories.length ? state.catalogs.subcategories : fallbackCatalogFromProducts('subcategory');
  return rows.filter(x=>!scope.categoryId || toId(x.category_id || x.parent_id || x.categoryId) === scope.categoryId);
}
function scopedSubsubcategories(scope){
  const rows = state.catalogs.subsubcategories.length ? state.catalogs.subsubcategories : fallbackCatalogFromProducts('subsubcategory');
  return rows.filter(x=>{
    if(scope.subcategoryId) return toId(x.subcategory_id || x.parent_id || x.subcategoryId) === scope.subcategoryId;
    if(scope.categoryId) return toId(x.category_id || x.categoryId) === scope.categoryId;
    return true;
  });
}
function scopedSubsubsubcategories(scope){
  const rows = state.catalogs.subsubsubcategories.length ? state.catalogs.subsubsubcategories : fallbackCatalogFromProducts('subsubsubcategory');
  return rows.filter(x=>{
    if(scope.subsubcategoryId) return toId(x.subsubcategory_id || x.parent_id || x.subsubcategoryId) === scope.subsubcategoryId;
    if(scope.subcategoryId) return toId(x.subcategory_id || x.subcategoryId) === scope.subcategoryId;
    if(scope.categoryId) return toId(x.category_id || x.categoryId) === scope.categoryId;
    return true;
  });
}
function scopedSubsubsubsubcategories(scope){
  const rows = state.catalogs.subsubsubsubcategories.length ? state.catalogs.subsubsubsubcategories : fallbackCatalogFromProducts('subsubsubsubcategory');
  return rows.filter(x=>{
    if(scope.subsubsubcategoryId) return toId(x.subsubsubcategory_id || x.parent_id || x.subsubsubcategoryId) === scope.subsubsubcategoryId;
    if(scope.subsubcategoryId) return toId(x.subsubcategory_id || x.subsubcategoryId) === scope.subsubcategoryId;
    if(scope.subcategoryId) return toId(x.subcategory_id || x.subcategoryId) === scope.subcategoryId;
    if(scope.categoryId) return toId(x.category_id || x.categoryId) === scope.categoryId;
    return true;
  });
}

function selectedCustomer(){
  return state.clients.find(c=>toId(c.id) === state.create.customerId) || null;
}

function selectedDriver(){
  return state.catalogs.drivers.find(d=>toId(d.id) === state.create.driverId) || null;
}

function selectedBranch(){
  return state.catalogs.branches.find(b=>toId(b.id) === state.create.branchId) || null;
}

function shippingCost(){
  const row = state.catalogs.shippingMethods.find(s=>toId(s.id) === state.create.shippingId);
  return Number(row?.default_cost || row?.price || 0);
}

function cartTotals(){
  const isBranchOrder = Boolean(state.create.branchId);
  const rawSubtotal = state.create.cart.reduce((sum, item)=>sum + (Number(item.qty || 0) * Number(item.unit_price || 0)), 0);
  const rawShipping = shippingCost();
  const discountInput = Math.max(0, Number(state.create.discountValue || 0));
  const rawDiscount = state.create.discountType === 'percent'
    ? Math.min(rawSubtotal, rawSubtotal * (discountInput / 100))
    : Math.min(rawSubtotal, discountInput);
  const rawTaxRate = Number(state.create.taxMode || 0);
  const rawTaxable = Math.max(0, rawSubtotal - rawDiscount);
  const rawTax = rawTaxable * (rawTaxRate / 100);
  const rawTotal = rawTaxable + rawTax + rawShipping;
  if(isBranchOrder) return { subtotal:0, shipping:0, discount:0, taxRate:0, tax:0, total:0, discountInput:0, rawSubtotal, rawShipping, rawDiscount, rawTaxRate, rawTax, rawTotal };
  return { subtotal:rawSubtotal, shipping:rawShipping, discount:rawDiscount, taxRate:rawTaxRate, tax:rawTax, total:rawTotal, discountInput };
}

function productColorInfo(p){
  const first = (p.variations || [])[0] || {};
  return {
    name: p.color_name || p.color || first.color_name || first.color || 'N/A',
    hex: p.color_hex || p.hex_color || first.color_hex || first.hex_color || '#dbe7fb'
  };
}

function productVariantLabel(v){
  return [v.size_name || v.size || v.talla || v.name, v.sub_size_name || v.subsize, v.color_name || v.color].filter(Boolean).join(' · ') || v.sku || 'Variación';
}


function productWholesalePrice(p={}){
  const vars = (p.variations || p.variants || []).length ? (p.variations || p.variants || []) : [p];
  const values = vars.map(v=>Number(v.wholesale_price || 0)).filter(v=>v>0);
  return values.length ? Math.min(...values) : 0;
}
function productSizePiecesData(p={}){
  const vars = (p.variations || p.variants || []).length ? (p.variations || p.variants || []) : [p];
  return vars.map(v=>({
    label: [v.size_name || v.size || v.talla || '', v.sub_size_name || v.subsize || ''].filter(Boolean).join(' ') || 'Sin talla',
    qty: Number(v.qty ?? v.stock ?? 0)
  }));
}
function productSizePiecesHtml(p={}){
  const rows = productSizePiecesData(p);
  if(!rows.length) return '';
  return `<div class="phone-size-pill-row">${rows.map(r=>`<span class="phone-size-pill ${Number(r.qty||0)<=0?'zero':''}"><b>${esc(r.label)}</b><em>${Number(r.qty||0)} pzs</em></span>`).join('')}</div>`;
}

function createFilteredProducts(){
  const q = normalizeText(state.create.productQuery);
  return groupProducts().filter(p=>{
    const text = normalizeText(JSON.stringify(p));
    const byText = !q || text.includes(q);
    const byCategory = !state.create.categoryId || toId(p.category_id) === state.create.categoryId;
    const bySub = !state.create.subcategoryId || toId(p.subcategory_id) === state.create.subcategoryId;
    const bySubSub = !state.create.subsubcategoryId || toId(p.subsubcategory_id) === state.create.subsubcategoryId;
    const bySubSubSub = !state.create.subsubsubcategoryId || toId(p.subsubsubcategory_id) === state.create.subsubsubcategoryId;
    const bySubSubSubSub = !state.create.subsubsubsubcategoryId || toId(p.subsubsubsubcategory_id) === state.create.subsubsubsubcategoryId;
    return byText && byCategory && bySub && bySubSub && bySubSubSub && bySubSubSubSub;
  }).sort((a,b)=>productStock(b) - productStock(a));
}

function createProductApiFilters(){
  return {
    search: state.create.productQuery,
    category_id: state.create.categoryId,
    subcategory_id: state.create.subcategoryId,
    subsubcategory_id: state.create.subsubcategoryId,
    subsubsubcategory_id: state.create.subsubsubcategoryId,
    subsubsubsubcategory_id: state.create.subsubsubsubcategoryId
  };
}

function orderAddProductApiFilters(){
  return {
    search: state.orderAdd.productQuery,
    category_id: state.orderAdd.categoryId,
    subcategory_id: state.orderAdd.subcategoryId,
    subsubcategory_id: state.orderAdd.subsubcategoryId,
    subsubsubcategory_id: state.orderAdd.subsubsubcategoryId,
    subsubsubsubcategory_id: state.orderAdd.subsubsubsubcategoryId
  };
}

function productViewApiFilters(){
  return {
    search: state.productFilters.q,
    category_id: state.productFilters.categoryId,
    subcategory_id: state.productFilters.subcategoryId,
    subsubcategory_id: state.productFilters.subsubcategoryId,
    subsubsubcategory_id: state.productFilters.subsubsubcategoryId,
    subsubsubsubcategory_id: state.productFilters.subsubsubsubcategoryId,
    min_qty: state.productFilters.stockMin,
    max_qty: state.productFilters.stockMax,
    min_price: state.productFilters.priceMin,
    max_price: state.productFilters.priceMax
  };
}

async function refreshProductsThen(after, filters, delay = 160){
  const seq = ++productFetchSeq;
  clearTimeout(productViewFetchTimer);
  productViewFetchTimer = setTimeout(async()=>{
    await loadProducts(filters(), { ttl: 10000, limit: PHONE_PRODUCT_SEARCH_LIMIT });
    if(seq === productFetchSeq) after();
  }, delay);
}

function matchingCustomers(){
  const q = normalizeText(state.create.customerQuery);
  if(!q) return state.clients.slice(0, 8);
  return state.clients.filter(c=>normalizeText(`${c.name} ${c.phone} ${c.email} ${c.address}`).includes(q)).slice(0, 8);
}

function createProductCard(p, idx){
  const img = productImages(p)[0] || '';
  const wholesale = productWholesalePrice(p);
  return `<button class="phone-product-card stock-${stockLevel(productStock(p))}" data-create-product="${idx}" type="button">
    ${img ? `<img src="${esc(img)}" alt="${esc(productName(p))}" loading="lazy" decoding="async">` : '<div class="phone-img-empty">📦</div>'}
    <b>${esc(productName(p))}</b>
    <small>${esc(productSku(p)) || 'Sin SKU'}</small>
    <small>${esc([p.category_name, p.subcategory_name].filter(Boolean).join(' · ') || 'Sin categoría')}</small>
    ${productSizePiecesHtml(p)}
    <div class="phone-product-card-prices"><span>${num(productStock(p))} pzs</span><strong>${money(productPrice(p))}</strong></div>
    ${wholesale>0 ? `<div class="phone-wholesale-chip">Mayoreo ${money(wholesale)}</div>` : ''}
  </button>`;
}


function findPhoneCreateVariationById(variationId){
  if(variationId == null || variationId === '') return null;
  for(const product of (state.products || [])){
    const vars = (product.variations || []).length ? product.variations : [{ ...product, variation_id: product.variation_id || product.id }];
    const match = vars.find(v=>String(v.variation_id || v.id || '') === String(variationId));
    if(match) return { product, variant: match };
  }
  return null;
}
function applyWholesalePricesToCreateCart(){
  if(!state.create.cart.length) return toast('warn','El carrito móvil está vacío.');
  let changed = 0, kept = 0;
  state.create.cart.forEach(item=>{
    const source = findPhoneCreateVariationById(item.variation_id);
    const row = source?.variant || item;
    const wholesale = Number(row?.wholesale_price ?? item.wholesale_price ?? 0);
    const base = Number(row?.price ?? row?.base_price ?? item.base_price ?? item.unit_price ?? 0);
    const next = wholesale > 0 ? wholesale : base;
    if(Number(item.unit_price) !== Number(next)) changed++; else kept++;
    item.unit_price = Number(next);
    item.base_price = base;
    item.wholesale_price = wholesale > 0 ? wholesale : null;
  });
  renderCreate();
  toast('success', `Precio de mayoristas aplicado. Cambiados: ${changed} · Sin mayoreo/base: ${kept}`);
}

function createCartRows(){
  if(!state.create.cart.length) return '<div class="phone-empty-state">Aún no seleccionas productos</div>';
  return state.create.cart.map((item, idx)=>`<div class="phone-cart-item">
    <div class="phone-cart-top">
      <div>
        <b>${esc(item.name)}</b>
        <small>${esc(item.sku || 'Sin SKU')}</small>
        <small>${esc(item.variantLabel || 'Sin variación')}</small>
      </div>
      <button class="phone-remove-item" data-remove-cart="${idx}" type="button">✕</button>
    </div>
    <div class="phone-cart-controls">
      <div class="phone-qty-stepper">
        <button type="button" data-cart-step="${idx}" data-delta="-1">−</button>
        <input type="number" min="1" value="${Number(item.qty || 1)}" data-cart-qty="${idx}">
        <button type="button" data-cart-step="${idx}" data-delta="1">+</button>
      </div>
      <label>
        <span>Valor unitario</span>
        <input type="number" min="0" step="0.01" value="${Number(item.unit_price || 0).toFixed(2)}" data-cart-price="${idx}">
      </label>
    </div>
    <div class="phone-cart-foot"><span>Total</span><strong>${money(Number(item.qty || 0) * Number(item.unit_price || 0))}</strong></div>
  </div>`).join('');
}


function phoneEntityInitials(text=''){
  const parts = String(text || '').trim().split(/\s+/).filter(Boolean);
  return (parts.slice(0,2).map(x=>x[0]||'').join('') || '•').toUpperCase();
}
function phoneSelectThumb(kind, item){
  const name = item?.name || item?.customer_name || item?.label || '';
  const paymentImg = item?.logo_url || item?.render_image_url || item?.image_url || item?.thumbnail || item?.icon_url || '';
  const shippingImg = item?.image_url || item?.logo_url || item?.render_image_url || item?.url || item?.thumbnail || item?.icon_url || '';
  const genericImg = item?.photo_url || item?.image_url || item?.thumbnail || item?.icon_url || '';
  const img = kind==='payment' ? paymentImg : kind==='shipping' ? shippingImg : genericImg;
  if(img) return `<span class="phone-visual-thumb ${kind==='payment' ? 'thumb-payment' : kind==='shipping' ? 'thumb-shipping' : ''}"><img src="${esc(safeImg(img))}" alt="${esc(name || 'Elemento')}"></span>`;
  if(kind==='branch') return `<span class="phone-visual-thumb icon-branch emoji-only"><strong>🏬</strong></span>`;
  if(kind==='driver') return `<span class="phone-visual-thumb icon-driver emoji-only"><strong>🚚</strong></span>`;
  if(kind==='shipping') return `<span class="phone-visual-thumb icon-shipping emoji-only"><strong>📦</strong></span>`;
  if(kind==='payment') return `<span class="phone-visual-thumb icon-payment"><b>${esc(phoneEntityInitials(name))}</b><em>💳</em></span>`;
  return `<span class="phone-visual-thumb"><b>${esc(phoneEntityInitials(name))}</b><em>•</em></span>`;
}
function phoneSelectLabel(kind, item){
  if(!item) return '';
  return String(item.name || item.customer_name || item.label || item.bank || item.alias || item.account_name || '').trim();
}
function phoneSelectMeta(kind, item){
  if(!item) return '';
  if(kind==='branch') return [item.location_text || item.address || item.descripcion || item.description, item.code || item.sku].filter(Boolean).join(' · ');
  if(kind==='driver') return [item.bus_name || item.camion || item.truck_name, item.bus_box || item.cajon ? `Cajón ${item.bus_box || item.cajon}` : '', item.phone ? `Tel. ${item.phone}` : ''].filter(Boolean).join(' · ');
  if(kind==='shipping') return [item.description || item.descripcion || item.price ? `Costo ${money(item.price || 0)}` : '', item.eta || item.time].filter(Boolean).join(' · ');
  if(kind==='payment') return [item.bank || item.account_name || item.account_holder || item.alias, item.account_number ? `••${String(item.account_number).slice(-4)}` : '', item.type || item.method].filter(Boolean).join(' · ');
  return [item.description || item.descripcion || item.code || item.sku].filter(Boolean).join(' · ');
}
function phoneVisualSelectHtml(kind, options, selectedId, placeholder, emptyMeta='Selecciona una opción'){
  const selected = (options || []).find(o=>toId(o.id)===toId(selectedId)) || null;
  const currentName = selected ? phoneSelectLabel(kind, selected) : placeholder;
  const currentMeta = selected ? (phoneSelectMeta(kind, selected) || 'Seleccionado') : emptyMeta;
  return `<div class="phone-visual-select" data-visual-select-box="${esc(kind)}">
    <button class="phone-visual-select-btn" type="button" data-open-visual-select="${esc(kind)}">
      ${phoneSelectThumb(kind, selected || { name: placeholder })}
      <span><b>${esc(currentName)}</b><small>${esc(currentMeta)}</small></span>
      <em>⌄</em>
    </button>
    <div class="phone-visual-select-menu">
      <button class="phone-visual-option" type="button" data-pick-visual-select="${esc(kind)}" data-value="">
        ${phoneSelectThumb(kind, { name: placeholder })}
        <span><b>${esc(placeholder)}</b><small>${esc(emptyMeta)}</small></span>
      </button>
      ${(options || []).map(o=>`<button class="phone-visual-option" type="button" data-pick-visual-select="${esc(kind)}" data-value="${esc(toId(o.id))}">${phoneSelectThumb(kind, o)}<span><b>${esc(phoneSelectLabel(kind, o) || placeholder)}</b><small>${esc(phoneSelectMeta(kind, o) || 'Sin detalles')}</small></span></button>`).join('')}
    </div>
  </div>`;
}
function customerSuggestRowHtml(c, idx, attr='data-customer-pick'){
  return `<button class="phone-suggest-row phone-suggest-rich" type="button" ${attr}="${idx}"><span class="phone-visual-thumb icon-customer"><b>${esc(phoneEntityInitials(c.name))}</b><em>👤</em></span><span><b>${esc(c.name)}</b><small>${esc(c.phone || 'Sin teléfono')} ${c.email ? `· ${esc(c.email)}` : ''}</small></span></button>`;
}

function createCustomerSummary(){
  const c = selectedCustomer();
  if(c) return `<div class="phone-inline-note"><b>${esc(c.name)}</b><small>${esc(c.phone || 'Sin teléfono')} ${c.email ? `· ${esc(c.email)}` : ''}</small></div>`;
  if(state.create.customerQuery.trim()) return `<div class="phone-inline-note"><b>Cliente manual</b><small>${esc(state.create.customerQuery.trim())}</small></div>`;
  return '';
}

function createDriverSummary(){
  const d = selectedDriver();
  if(!d) return '';
  const meta = [d.bus_name || d.camion || d.truck_name, d.bus_box || d.cajon ? `Cajón ${d.bus_box || d.cajon}` : '', d.phone ? `Tel. ${d.phone}` : ''].filter(Boolean).join(' · ');
  return meta ? `<div class="phone-inline-note"><small>${esc(meta)}</small></div>` : '';
}

function createBranchSummary(){
  const b = selectedBranch();
  if(!b) return '';
  const meta = [b.location_text || b.address || b.descripcion || b.description, 'Pedido de sucursal: todo el pedido se crea con importes en $0.00'].filter(Boolean).join(' · ');
  return `<div class="phone-inline-note phone-branch-note"><b>🏬 ${esc(b.name || 'Sucursal')}</b><small>${esc(meta)}</small></div>`;
}

function renderCreate(){
  const products = createFilteredProducts().slice(0, 120);
  const customers = matchingCustomers();
  const totals = cartTotals();
  const cats = availableCategories();
  const subs = availableSubcategories();
  const subsubs = availableSubsubcategories();
  const subsubsubs = availableSubsubsubcategories();
  const subsubsubsubs = availableSubsubsubsubcategories();
  const branches = state.catalogs.branches || [];
  const branchActive = Boolean(state.create.branchId);

  $('#phonePosContent').innerHTML = `
  <section class="phone-card">
    <h2>Crear pedido móvil</h2>
    <div class="phone-block">
      <h3>Datos principales del pedido</h3>
      <label><span>Cliente</span><input id="createCustomerQuery" placeholder="Buscar por nombre o teléfono..." value="${esc(state.create.customerQuery)}"></label>
      ${createCustomerSummary()}
      <div id="mobileCustomerMatches" class="phone-list ${customers.length ? '' : 'hidden'}">${customers.map((c, idx)=>customerSuggestRowHtml(c, idx)).join('')}</div>

      <label><span>Sucursal</span>${phoneVisualSelectHtml('branch', branches, state.create.branchId, 'Venta normal / sin sucursal', 'Pedido normal sin sucursal')}</label>
      ${createBranchSummary()}
      ${branchActive ? `<div class="phone-inline-note phone-branch-zero-note"><b>Importes en $0.00</b><small>Al crear con sucursal activa, subtotal, envío, descuento, IVA, total, pagado y partidas del pedido se guardan en cero.</small></div>` : ''}
    </div>

    <div class="phone-block phone-pos-block">
      <h3>Productos rápidos</h3>
      <div class="phone-filter-grid phone-create-grid">
        <label><span>Buscar producto</span><input id="createProdQ" value="${esc(state.create.productQuery)}" placeholder="Nombre, SKU, categoría"></label>
        <label><span>Categoría</span><select id="createCategory"><option value="">Categoría</option>${cats.map(x=>`<option value="${esc(toId(x.id))}" ${state.create.categoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subcategoría</span><select id="createSubcategory"><option value="">Primero categoría</option>${subs.map(x=>`<option value="${esc(toId(x.id))}" ${state.create.subcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subsubcategoría</span><select id="createSubsubcategory"><option value="">Primero subcategoría</option>${subsubs.map(x=>`<option value="${esc(toId(x.id))}" ${state.create.subsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subsubsubcategoría</span><select id="createSubsubsubcategory"><option value="">Primero subsubcategoría</option>${subsubsubs.map(x=>`<option value="${esc(toId(x.id))}" ${state.create.subsubsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Nivel 5</span><select id="createSubsubsubsubcategory"><option value="">Primero nivel 4</option>${subsubsubsubs.map(x=>`<option value="${esc(toId(x.id))}" ${state.create.subsubsubsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <button class="btn wide" type="button" id="createSearchBtn">Buscar</button>
      </div>
      ${phoneVisualSearchPanelHtml('create')}

      <div class="phone-soft-panel phone-scanner-panel">
        <h3>Subir por scanner/QR</h3>
        <div class="phone-scanner-row">
          <label class="phone-check"><input id="manualQtyEnabled" type="checkbox" ${state.create.manualQtyEnabled?'checked':''}> <span>Usar cantidad manual</span></label>
          <input id="manualQtyInput" type="number" min="1" value="${Number(state.create.manualQty || 1)}" ${state.create.manualQtyEnabled ? '' : 'disabled'}>
          <input id="scannerText" placeholder="Escanea SKU/QR; se procesa automáticamente" value="${esc(state.create.scannerText)}">
        </div>
        <div class="phone-scanner-actions">
          <button class="btn" type="button" id="openQrBtn">Abrir cámara QR</button>
          <button class="btn ghost" type="button" id="closeQrBtn">Cerrar cámara</button>
          <label class="btn ghost phone-upload-btn">Subir imagen QR<input id="uploadQrImage" type="file" accept="image/*" hidden></label>
        </div>
        <div class="phone-camera-box hidden" id="createQrCameraBox">
          <video id="createQrVideo" muted playsinline></video>
          <canvas id="createQrCanvas" class="hidden"></canvas>
          <p class="phone-muted-line" id="createQrMsg">Cámara lista. Apunta al QR o código.</p>
        </div>
      </div>

      <div class="phone-product-grid create-product-grid">${products.map((p, idx)=>createProductCard(p, idx)).join('') || '<div class="phone-row">Sin productos con esos filtros</div>'}</div>
    </div>
  </section>

  <section class="phone-card">
    <h2>Carrito</h2>
    <div class="phone-block">
      <label><span>Cliente ambulante / Chofer</span>${phoneVisualSelectHtml('driver', state.catalogs.drivers, state.create.driverId, 'Sin chofer directo', 'No se asignará chofer al pedido')}</label>
      ${createDriverSummary()}

      <label><span>Método de envío</span>${phoneVisualSelectHtml('shipping', state.catalogs.shippingMethods, state.create.shippingId, 'Sin envío', 'No se agregará método de envío')}</label>

      <label><span>Cuenta de pago</span>${phoneVisualSelectHtml('payment', state.catalogs.paymentAccounts, state.create.paymentId, 'Sin cuenta', 'No se ligará cuenta de pago')}</label>

      <div class="phone-cart-note"><b>Carrito guardado:</b><small>${state.create.customerQuery || 'Cliente ambulante'}</small><small>Se conserva mientras sigues en esta vista móvil.</small></div>

      <button class="btn yellow wide" type="button" id="createApplyWholesalePriceBtn">🏷️ Precio de mayoristas</button>
      <div class="phone-cart-list">${createCartRows()}</div>

      <div class="phone-totals-box">
        <div><span>Subtotal</span><b>${money(totals.subtotal)}</b></div>
        <div><span>Descuento</span><b>-${money(totals.discount)}</b></div>
        <div><span>IVA ${totals.taxRate}%</span><b>${money(totals.tax)}</b></div>
        <div><span>Envío</span><b>${money(totals.shipping)}</b></div>
        <div class="grand"><span>Total</span><b>${money(totals.total)}</b></div>
        ${branchActive ? `<small class="phone-muted-line">Referencia original antes de sucursal: ${money(totals.rawTotal || 0)}. Se guardará en $0.00.</small>` : ''}
      </div>

      <div class="phone-filter-grid phone-create-grid compact-controls">
        <label><span>IVA</span><select id="createTaxMode">
          <option value="0" ${state.create.taxMode==='0'?'selected':''}>Sin IVA</option>
          <option value="8" ${state.create.taxMode==='8'?'selected':''}>IVA 8%</option>
          <option value="16" ${state.create.taxMode==='16'?'selected':''}>IVA 16%</option>
        </select></label>
        <label><span>Descuento extra</span><select id="createDiscountType">
          <option value="amount" ${state.create.discountType==='amount'?'selected':''}>$ Cantidad</option>
          <option value="percent" ${state.create.discountType==='percent'?'selected':''}>% Porcentaje</option>
        </select></label>
        <label class="wide"><span>Valor del descuento</span><input id="createDiscountValue" type="number" min="0" step="0.01" value="${esc(state.create.discountValue)}"></label>
      </div>

      <label><span>Notas del pedido</span><textarea id="createNotes" placeholder="Notas del pedido">${esc(state.create.notes)}</textarea></label>

      <div class="phone-action-pair">
        <button class="btn success" type="button" id="createPendingOrder">Crear pedido pendiente</button>
        <button class="btn danger ghost-soft" type="button" id="clearMobileCart">Vaciar carrito</button>
      </div>
    </div>
  </section>`;

  bindCreateView(products, customers);
}

function bindCreateView(products, customers){
  const refreshCreateProducts = (delay=140)=>{
    clearTimeout(createProductFetchTimer);
    createProductFetchTimer = setTimeout(async()=>{
      await loadProducts(createProductApiFilters(), { ttl: 10000, limit: PHONE_PRODUCT_SEARCH_LIMIT });
      renderCreate();
    }, delay);
  };
  $('#createProdQ').oninput = e=>{ state.create.productQuery = e.target.value; refreshCreateProducts(220); };
  $('#createCategory').onchange = e=>{
    state.create.categoryId = e.target.value;
    state.create.subcategoryId = '';
    state.create.subsubcategoryId = '';
    state.create.subsubsubcategoryId = '';
    state.create.subsubsubsubcategoryId = '';
    refreshCreateProducts(40);
  };
  $('#createSubcategory').onchange = e=>{ state.create.subcategoryId = e.target.value; state.create.subsubcategoryId=''; state.create.subsubsubcategoryId=''; state.create.subsubsubsubcategoryId=''; refreshCreateProducts(40); };
  $('#createSubsubcategory').onchange = e=>{ state.create.subsubcategoryId = e.target.value; state.create.subsubsubcategoryId=''; state.create.subsubsubsubcategoryId=''; refreshCreateProducts(40); };
  $('#createSubsubsubcategory').onchange = e=>{ state.create.subsubsubcategoryId = e.target.value; state.create.subsubsubsubcategoryId=''; refreshCreateProducts(40); };
  $('#createSubsubsubsubcategory').onchange = e=>{ state.create.subsubsubsubcategoryId = e.target.value; refreshCreateProducts(40); };
  $('#createSearchBtn').onclick = ()=>refreshCreateProducts(0);
  setupPhoneVisualSearch('create');

  $('#manualQtyEnabled').onchange = e=>{ state.create.manualQtyEnabled = e.target.checked; renderCreate(); };
  $('#manualQtyInput').oninput = e=>{ state.create.manualQty = Math.max(1, Number(e.target.value || 1)); };
  bindPhonePosScannerInput();
  $('#openQrBtn').onclick = startPhoneCreateCamera;
  $('#closeQrBtn').onclick = stopPhoneCreateCamera;
  $('#uploadQrImage').onchange = handlePhoneCreateQrImage;

  $$('.phone-product-card[data-create-product]').forEach((btn, idx)=>btn.onclick=()=>openCreateProductModal(products[idx]));

  const customerInput = $('#createCustomerQuery');
  const customerBox = $('#mobileCustomerMatches');
  const paintCustomerMatches = ()=>{
    state.create.customerQuery = customerInput.value;
    if(state.create.customerId && selectedCustomer()?.name !== customerInput.value) state.create.customerId = '';
    const q = normalizeText(state.create.customerQuery);
    const matches = (q
      ? state.clients.filter(c=>normalizeText(`${c.name} ${c.phone} ${c.email} ${c.address}`).includes(q))
      : state.clients
    ).slice(0, 10);
    if(!customerBox) return;
    customerBox.classList.toggle('hidden', !matches.length);
    customerBox.innerHTML = matches.map((c, idx)=>customerSuggestRowHtml(c, idx, 'data-live-customer-pick')).join('');
    customerBox.querySelectorAll('[data-live-customer-pick]').forEach(btn=>btn.onclick=()=>{
      const c = matches[Number(btn.dataset.liveCustomerPick)];
      if(!c) return;
      state.create.customerId = toId(c.id);
      state.create.customerQuery = c.name;
      renderCreate();
    });
  };
  customerInput.oninput = paintCustomerMatches;
  customerInput.onfocus = paintCustomerMatches;
  $$('[data-customer-pick]').forEach(btn=>btn.onclick=()=>{ const c = customers[Number(btn.dataset.customerPick)]; if(!c) return; state.create.customerId = toId(c.id); state.create.customerQuery = c.name; renderCreate(); });
  $$('[data-open-visual-select]').forEach(btn=>btn.onclick=(ev)=>{
    ev.stopPropagation();
    const box = btn.closest('[data-visual-select-box]');
    $$('[data-visual-select-box].open').forEach(x=>{ if(x!==box) x.classList.remove('open'); });
    box?.classList.toggle('open');
  });
  $$('[data-pick-visual-select]').forEach(btn=>btn.onclick=(ev)=>{
    ev.stopPropagation();
    const kind = btn.dataset.pickVisualSelect;
    const value = btn.dataset.value || '';
    if(kind==='driver') state.create.driverId = value;
    else if(kind==='shipping') state.create.shippingId = value;
    else if(kind==='payment') state.create.paymentId = value;
    else if(kind==='branch') state.create.branchId = value;
    renderCreate();
  });
  $('#createTaxMode').onchange = e=>{ state.create.taxMode = e.target.value; renderCreate(); };
  $('#createDiscountType').onchange = e=>{ state.create.discountType = e.target.value; renderCreate(); };
  $('#createDiscountValue').oninput = e=>{ state.create.discountValue = e.target.value; renderCreate(); };
  $('#createNotes').oninput = e=>{ state.create.notes = e.target.value; };

  $$('[data-remove-cart]').forEach(btn=>btn.onclick=()=>{ state.create.cart.splice(Number(btn.dataset.removeCart), 1); renderCreate(); });
  $$('[data-cart-step]').forEach(btn=>btn.onclick=()=>{
    const idx = Number(btn.dataset.cartStep);
    const delta = Number(btn.dataset.delta || 0);
    const item = state.create.cart[idx];
    if(!item) return;
    item.qty = Math.max(1, Number(item.qty || 1) + delta);
    renderCreate();
  });
  $$('[data-cart-qty]').forEach(inp=>inp.oninput=()=>{ const item = state.create.cart[Number(inp.dataset.cartQty)]; if(!item) return; item.qty = Math.max(1, Number(inp.value || 1)); renderCreate(); });
  $$('[data-cart-price]').forEach(inp=>inp.oninput=()=>{ const item = state.create.cart[Number(inp.dataset.cartPrice)]; if(!item) return; item.unit_price = Math.max(0, Number(inp.value || 0)); renderCreate(); });

  $('#createApplyWholesalePriceBtn').onclick = applyWholesalePricesToCreateCart;
  $('#createPendingOrder').onclick = submitCreateOrder;
  $('#clearMobileCart').onclick = ()=>{
    state.create.cart = [];
    state.create.notes = '';
    state.create.discountValue = '0';
    renderCreate();
    toast('success','Carrito móvil vaciado');
  };
}

let phonePosScannerTimer = null;
function parsePhonePosScanText(raw){
  const text = String(raw || '').trim();
  if(!text) return { product:null, variant:null, qty:1 };
  const candidates = [];
  (state.products || []).forEach(p=>{
    const vars = (p.variations || []).length ? p.variations : [{ ...p, variation_id:p.variation_id || p.id }];
    vars.forEach(v=>candidates.push({ product:p, variant:v, sku:String(v.sku || productSku(p) || '').trim(), qr:String(v.qr_text || p.qr_text || '').trim() }));
  });
  candidates.sort((a,b)=>b.sku.length-a.sku.length);
  for(const c of candidates){
    if(c.sku && text === c.sku) return { product:c.product, variant:c.variant, qty:1 };
    if(c.sku && text.startsWith(c.sku + '-')){
      const rest = text.slice(c.sku.length + 1);
      if(/^\d+$/.test(rest)) return { product:c.product, variant:c.variant, qty:Number(rest) };
    }
  }
  for(const c of candidates){
    if(c.qr && text === c.qr) return { product:c.product, variant:c.variant, qty:1 };
    if(c.qr && text.startsWith(c.qr + '-')){
      const rest = text.slice(c.qr.length + 1);
      if(/^\d+$/.test(rest)) return { product:c.product, variant:c.variant, qty:Number(rest) };
    }
  }
  return { product:null, variant:null, qty:1 };
}
function phonePosFinalScanQty(qtyFromCode){
  if(state.create.manualQtyEnabled) return Math.max(1, Number(state.create.manualQty || 1));
  return Math.max(1, Number(qtyFromCode || 1));
}
function addPhonePosScanToCart(product, variant, qty){
  const finalQty = phonePosFinalScanQty(qty);
  const unitPrice = Number(variant.price || productPrice(product) || 0);
  const key = `${product.product_id || product.id}-${variant.variation_id || variant.id || 'base'}`;
  const existing = state.create.cart.find(x=>x.key === key);
  if(existing){
    existing.qty += finalQty;
    existing.unit_price = unitPrice;
    existing.base_price = Number(variant.price || productPrice(product) || 0);
    existing.wholesale_price = variant.wholesale_price == null ? null : Number(variant.wholesale_price || 0);
  }else{
    state.create.cart.push({
      key,
      product_id: product.product_id || product.id,
      variation_id: variant.variation_id || variant.id || null,
      name: productName(product),
      sku: variant.sku || productSku(product),
      qty: finalQty,
      unit_price: unitPrice,
      base_price: Number(variant.price || productPrice(product) || 0),
      wholesale_price: variant.wholesale_price == null ? null : Number(variant.wholesale_price || 0),
      variantLabel: productVariantLabel(variant),
      thumbnail: productImages(product)[0] || ''
    });
  }
  state.create.scannerText = '';
  renderCreate();
  toast('success', `SKU agregado x${finalQty}`);
}
function processScannerInput(){
  const raw = String($('#scannerText')?.value || state.create.scannerText || '').trim();
  if(!raw) return;
  const parsed = parsePhonePosScanText(raw);
  if(parsed.product && parsed.variant){
    addPhonePosScanToCart(parsed.product, parsed.variant, parsed.qty);
  }else{
    toast('error','No se encontró un producto con ese SKU/QR');
  }
}
function bindPhonePosScannerInput(){
  const input = $('#scannerText');
  if(!input || input.dataset.autoScannerReady) return;
  input.dataset.autoScannerReady = '1';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.oninput = e=>{
    state.create.scannerText = e.target.value;
    clearTimeout(phonePosScannerTimer);
    if(!String(e.target.value || '').trim()) return;
    phonePosScannerTimer = setTimeout(()=>processScannerInput(),55);
  };
  input.onpaste = ()=>setTimeout(()=>{
    clearTimeout(phonePosScannerTimer);
    phonePosScannerTimer = setTimeout(()=>processScannerInput(),55);
  },0);
  input.onkeydown = e=>{ if(e.key === 'Enter') e.preventDefault(); };
}

let phoneCreateQrStream = null;
let phoneOrderAddQrStream = null;
let phoneCreateQrLoopOn = false;
let phoneOrderAddQrLoopOn = false;
let phoneQrUnsupportedWarned = false;

function stopPhoneStream(streamRef){
  streamRef?.getTracks?.().forEach(t=>t.stop());
}
async function detectPhoneQrSource(source){
  if(!('BarcodeDetector' in window)){
    if(!phoneQrUnsupportedWarned){
      phoneQrUnsupportedWarned = true;
      toast('error','Este navegador no soporta lector QR nativo. Usa Chrome/Android o scanner físico.');
    }
    return '';
  }
  const detector = new BarcodeDetector({formats:['qr_code','code_128','code_39','ean_13','ean_8','upc_a','upc_e']});
  const codes = await detector.detect(source);
  return codes?.[0]?.rawValue || '';
}
function addCreateCodeFromCamera(raw){
  const parsed = parsePhonePosScanText(raw);
  if(parsed.product && parsed.variant){
    stopPhoneCreateCamera();
    addPhonePosScanToCart(parsed.product, parsed.variant, parsed.qty);
    return true;
  }
  toast('error','No se encontró un producto con ese SKU/QR');
  return false;
}
function addOrderAddCodeFromCamera(raw){
  const parsed = parsePhonePosScanText(raw);
  if(parsed.product && parsed.variant){
    stopPhoneOrderAddCamera();
    addPhoneOrderAddToCart(parsed.product, parsed.variant, orderAddFinalScanQty(parsed.qty));
    state.orderAdd.scannerText = '';
    renderPhoneOrderAddModal();
    return true;
  }
  toast('error','No se encontró un producto con ese SKU/QR');
  return false;
}
async function startPhoneCreateCamera(){
  try{
    const box = $('#createQrCameraBox'), video = $('#createQrVideo');
    if(!video) return;
    stopPhoneCreateCamera(false);
    box?.classList.remove('hidden');
    phoneQrUnsupportedWarned = false;
    phoneCreateQrStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    video.srcObject = phoneCreateQrStream;
    video.setAttribute('playsinline','true');
    video.muted = true;
    await video.play();
    phoneCreateQrLoopOn = true;
    $('#createQrMsg') && ($('#createQrMsg').textContent='Cámara activa. Apunta al QR/código.');
    loopPhoneCreateCamera();
  }catch(e){ toast('error','No se pudo abrir la cámara: '+(e.message || e)); }
}
function stopPhoneCreateCamera(hide=true){
  phoneCreateQrLoopOn = false;
  stopPhoneStream(phoneCreateQrStream);
  phoneCreateQrStream = null;
  const video = $('#createQrVideo'); if(video){ video.pause?.(); video.srcObject = null; }
  $('#createQrMsg') && ($('#createQrMsg').textContent='Cámara detenida.');
  if(hide) $('#createQrCameraBox')?.classList.add('hidden');
}
async function loopPhoneCreateCamera(){
  if(!phoneCreateQrLoopOn || !phoneCreateQrStream) return;
  const video=$('#createQrVideo'), canvas=$('#createQrCanvas');
  if(video && canvas && video.readyState === video.HAVE_ENOUGH_DATA){
    canvas.width=video.videoWidth; canvas.height=video.videoHeight;
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    try{ const code = await detectPhoneQrSource(canvas); if(code){ addCreateCodeFromCamera(code); return; } }catch(_){ }
  }
  requestAnimationFrame(loopPhoneCreateCamera);
}
async function handlePhoneCreateQrImage(e){
  const file=e.target.files?.[0]; if(!file) return;
  try{ const bmp=await createImageBitmap(file); const code=await detectPhoneQrSource(bmp); if(code) addCreateCodeFromCamera(code); else toast('error','No se detectó QR/código en la imagen.'); }
  catch(err){ toast('error','No se pudo leer la imagen: '+(err.message || err)); }
  finally{ e.target.value=''; }
}
async function startPhoneOrderAddCamera(){
  try{
    const box = $('#orderAddQrCameraBox'), video = $('#orderAddPhoneQrVideo');
    if(!video) return;
    stopPhoneOrderAddCamera(false);
    box?.classList.remove('hidden');
    phoneQrUnsupportedWarned = false;
    phoneOrderAddQrStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    video.srcObject = phoneOrderAddQrStream;
    video.setAttribute('playsinline','true');
    video.muted = true;
    await video.play();
    phoneOrderAddQrLoopOn = true;
    $('#orderAddQrMsg') && ($('#orderAddQrMsg').textContent='Cámara activa. Apunta al QR/código.');
    loopPhoneOrderAddCamera();
  }catch(e){ toast('error','No se pudo abrir la cámara: '+(e.message || e)); }
}
function stopPhoneOrderAddCamera(hide=true){
  phoneOrderAddQrLoopOn = false;
  stopPhoneStream(phoneOrderAddQrStream);
  phoneOrderAddQrStream = null;
  const video = $('#orderAddPhoneQrVideo'); if(video){ video.pause?.(); video.srcObject = null; }
  $('#orderAddQrMsg') && ($('#orderAddQrMsg').textContent='Cámara detenida.');
  if(hide) $('#orderAddQrCameraBox')?.classList.add('hidden');
}
async function loopPhoneOrderAddCamera(){
  if(!phoneOrderAddQrLoopOn || !phoneOrderAddQrStream) return;
  const video=$('#orderAddPhoneQrVideo'), canvas=$('#orderAddPhoneQrCanvas');
  if(video && canvas && video.readyState === video.HAVE_ENOUGH_DATA){
    canvas.width=video.videoWidth; canvas.height=video.videoHeight;
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    try{ const code = await detectPhoneQrSource(canvas); if(code){ addOrderAddCodeFromCamera(code); return; } }catch(_){ }
  }
  requestAnimationFrame(loopPhoneOrderAddCamera);
}
async function handlePhoneOrderAddQrImage(e){
  const file=e.target.files?.[0]; if(!file) return;
  try{ const bmp=await createImageBitmap(file); const code=await detectPhoneQrSource(bmp); if(code) addOrderAddCodeFromCamera(code); else toast('error','No se detectó QR/código en la imagen.'); }
  catch(err){ toast('error','No se pudo leer la imagen: '+(err.message || err)); }
  finally{ e.target.value=''; }
}
window.addEventListener('pagehide',()=>{ stopPhoneCreateCamera(); stopPhoneOrderAddCamera(); });
window.addEventListener('beforeunload',()=>{ stopPhoneCreateCamera(); stopPhoneOrderAddCamera(); });

function openCreateProductModal(p){
  const modal = document.createElement('div');
  modal.className = 'phone-modal show';
  const img = productImages(p)[0] || '';
  const vars = (p.variations || []).length ? p.variations : [{ ...p, variation_id: p.variation_id || p.id }];
  const color = productColorInfo(p);
  const first = vars.find(v=>Number(v.qty ?? v.stock ?? 0) > 0) || vars[0] || p;
  const defaultQty = state.create.manualQtyEnabled ? Math.max(1, Number(state.create.manualQty || 1)) : 1;
  const defaultPrice = Number(first.price || productPrice(p) || 0);

  modal.innerHTML = `
  <div class="phone-modal-panel phone-create-modal">
    <button class="phone-modal-close" type="button">×</button>
    <div class="phone-modal-grid">
      <div class="phone-modal-image">${img ? `<img src="${esc(img)}" alt="${esc(productName(p))}" loading="lazy" decoding="async">` : '<div class="phone-img-empty">📦</div>'}</div>
      <div class="phone-modal-info">
        <h2>${esc(productName(p))}</h2>
        <div class="phone-modal-price">Precio: ${money(defaultPrice)}</div>
        <h3>Descripción</h3>
        <p>${esc(p.description || p.short_description || 'Sin descripción registrada')}</p>
        <div class="phone-color-row"><span>Color</span><b><i style="background:${esc(color.hex)}"></i>${esc(color.name)}</b></div>
        <div class="phone-variant-wrap">
          <span>Talla / variación:</span>
          <div class="phone-variant-list">
            ${vars.map((v, idx)=>`<button class="phone-variant-pill ${idx===0?'active':''}" type="button" data-variant-index="${idx}" data-price="${Number(v.price || defaultPrice)}" data-stock="${Number(v.qty ?? v.stock ?? 0)}">${esc(productVariantLabel(v))} - Stock ${num(v.qty ?? v.stock ?? 0)}</button>`).join('')}
          </div>
        </div>
        <div class="phone-modal-form">
          <label><span>Cantidad</span><div class="phone-qty-stepper"><button type="button" id="modalMinus">−</button><input id="modalQty" type="number" min="1" value="${defaultQty}"><button type="button" id="modalPlus">+</button></div></label>
          <label><span>Precio unitario especial</span><input id="modalPrice" type="number" min="0" step="0.01" value="${defaultPrice.toFixed(2)}"></label>
        </div>
        <div class="phone-cart-foot"><span>Total</span><strong id="modalTotal">${money(defaultQty * defaultPrice)}</strong></div>
        <button class="btn wide" type="button" id="addMobileProduct">Agregar</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(modal);

  let activeIndex = 0;
  const close = ()=>modal.remove();
  const refreshTotal = ()=>{
    const qty = Math.max(1, Number(modal.querySelector('#modalQty').value || 1));
    const price = Math.max(0, Number(modal.querySelector('#modalPrice').value || 0));
    modal.querySelector('#modalTotal').textContent = money(qty * price);
  };

  modal.querySelector('.phone-modal-close').onclick = close;
  modal.onclick = e=>{ if(e.target === modal) close(); };
  modal.querySelector('#modalMinus').onclick = ()=>{ const input = modal.querySelector('#modalQty'); input.value = Math.max(1, Number(input.value || 1) - 1); refreshTotal(); };
  modal.querySelector('#modalPlus').onclick = ()=>{ const input = modal.querySelector('#modalQty'); input.value = Math.max(1, Number(input.value || 1) + 1); refreshTotal(); };
  modal.querySelector('#modalQty').oninput = refreshTotal;
  modal.querySelector('#modalPrice').oninput = refreshTotal;
  $$('[data-variant-index]', modal).forEach(btn=>btn.onclick=()=>{
    activeIndex = Number(btn.dataset.variantIndex || 0);
    $$('[data-variant-index]', modal).forEach(x=>x.classList.toggle('active', x === btn));
    modal.querySelector('#modalPrice').value = Number(btn.dataset.price || defaultPrice).toFixed(2);
    refreshTotal();
  });
  modal.querySelector('#addMobileProduct').onclick = ()=>{
    const variant = vars[activeIndex] || first;
    const qty = Math.max(1, Number(modal.querySelector('#modalQty').value || 1));
    const unitPrice = Math.max(0, Number(modal.querySelector('#modalPrice').value || 0));
    const key = `${p.product_id || p.id}-${variant.variation_id || variant.id || 'base'}`;
    const existing = state.create.cart.find(x=>x.key === key);
    if(existing){
      existing.qty += qty;
      existing.unit_price = unitPrice;
      existing.base_price = Number(variant.price || defaultPrice || 0);
      existing.wholesale_price = variant.wholesale_price == null ? null : Number(variant.wholesale_price || 0);
    }else{
      state.create.cart.push({
        key,
        product_id: p.product_id || p.id,
        variation_id: variant.variation_id || variant.id || null,
        name: productName(p),
        sku: variant.sku || productSku(p),
        qty,
        unit_price: unitPrice,
        base_price: Number(variant.price || defaultPrice || 0),
        wholesale_price: variant.wholesale_price == null ? null : Number(variant.wholesale_price || 0),
        variantLabel: productVariantLabel(variant),
        thumbnail: productImages(p)[0] || ''
      });
    }
    close();
    renderCreate();
    toast('success','Producto agregado al carrito móvil');
  };
}

async function submitCreateOrder(){
  if(!state.create.cart.length) return toast('error','El carrito está vacío.');
  const totals = cartTotals();
  const customer = selectedCustomer();
  const branch = selectedBranch();
  const isBranchOrder = Boolean(state.create.branchId);
  const payload = {
    order_type: isBranchOrder ? 'SUCURSAL' : 'INTERNAL',
    source: 'phone',
    status: isBranchOrder ? 'SUCURSAL' : 'PENDIENTE',
    customer_id: state.create.customerId || null,
    customer_name: customer?.name || state.create.customerQuery || 'Cliente ambulante',
    customer_phone: customer?.phone || '',
    customer_email: customer?.email || '',
    driver_id: state.create.driverId || null,
    shipping_method_id: state.create.shippingId || null,
    payment_account_id: state.create.paymentId || null,
    branch_id: state.create.branchId || null,
    shipping_cost: isBranchOrder ? 0 : totals.shipping,
    subtotal: isBranchOrder ? 0 : totals.subtotal,
    discount_amount: isBranchOrder ? 0 : totals.discount,
    total: isBranchOrder ? 0 : totals.total,
    paid_total: 0,
    notes: `${state.create.notes || ''}\n${isBranchOrder ? `Sucursal: ${branch?.name || state.create.branchId} · Pedido de sucursal creado con importes en $0.00\n` : ''}IVA ${isBranchOrder ? 0 : totals.taxRate}%: ${money(isBranchOrder ? 0 : totals.tax)} · Descuento ${state.create.discountType}: ${isBranchOrder ? 0 : (state.create.discountValue || 0)}`.trim(),
    items: state.create.cart.map(i=>({
      variation_id: i.variation_id,
      qty: Number(i.qty || 1),
      unit_price: isBranchOrder ? 0 : Number(i.unit_price || 0),
      total_price: isBranchOrder ? 0 : (Number(i.qty || 1) * Number(i.unit_price || 0))
    }))
  };
  try{
    await apiPost('/orders', payload);
    toast('success', isBranchOrder ? 'Pedido móvil de sucursal creado en $0.00' : 'Pedido móvil creado');
    state.create.cart = [];
    state.create.notes = '';
    state.create.discountValue = '0';
    state.create.customerQuery = '';
    state.create.customerId = '';
    await loadOrders();
    inferClients();
    state.tab = 'orders';
    render();
  }catch(e){
    toast('error', e.message || 'No se pudo crear el pedido');
  }
}

function render(){
  if(!phoneTabAllowed(state.tab)) state.tab = firstPhoneTab();
  $$('[data-tab]').forEach(b=>b.classList.toggle('active', b.dataset.tab === state.tab));
  if(state.tab === 'create') return renderCreate();
  if(state.tab === 'orders') return renderOrders();
  if(state.tab === 'clients') return renderClients();
  if(state.tab === 'products') return renderProductsFast();
}

function renderOrders(){
  $('#phonePosContent').innerHTML = `<section class="phone-card"><h2>Visualizar pedidos</h2><div class="phone-filter-grid"><input id="orderSearch" placeholder="Filtrar pedido, cliente, teléfono o estado"><select id="orderStatus"><option value="">Todos los estados</option><option value="PENDIENTE">PENDIENTE</option><option value="CONFIRMADO">CONFIRMADO</option><option value="PROCESANDO">PROCESANDO</option><option value="EN_CAMINO">EN CAMINO</option><option value="ENTREGADO">ENTREGADO</option><option value="DEVUELTO">DEVUELTO</option><option value="CANCELADO">CANCELADO</option><option value="SUCURSAL">SUCURSAL</option><option value="INCIDENCIA">INCIDENCIA</option></select></div><div id="ordersBox" class="phone-list"></div></section>`;
  const paint = ()=>{
    const q = $('#orderSearch').value.toLowerCase();
    const st = $('#orderStatus').value.toLowerCase();
    const rows = state.orders.filter(o=>{
      const s = JSON.stringify(o).toLowerCase();
      return (!q || s.includes(q)) && (!st || normalizeStatusValue(o.status).toLowerCase() === st);
    }).slice(0, 80);
    $('#ordersBox').innerHTML = rows.map(o=>orderCard(o)).join('') || '<div class="phone-row">Sin pedidos</div>';
    $$('.phone-order-card').forEach(card=>card.onclick=e=>{ if(e.target.matches('input,button,select,option')) return; card.classList.toggle('open'); });
    $$('.phone-delete-order-item').forEach(btn=>btn.onclick=async e=>{
      e.stopPropagation();
      const orderId = btn.dataset.orderId;
      const itemId = btn.dataset.itemId;
      const productName = btn.dataset.productName || 'este producto';
      if(!orderId || !itemId) return toast('error','No se pudo identificar el producto.');
      if(!confirm(`¿Eliminar ${productName} del pedido #${orderId}? Si ya descontó inventario, se regresará a su variación.`)) return;
      try{
        btn.disabled = true;
        btn.textContent = 'Eliminando...';
        await apiDelete(`/orders/${orderId}/items/${itemId}`);
        toast('success','Producto eliminado e inventario regresado.');
        await loadOrders();
        await loadProducts();
        renderOrders();
      }catch(error){
        toast('error', error.message || 'No se pudo eliminar el producto.');
      }
    });
    $$('.phone-save-order').forEach(btn=>btn.onclick=async e=>{
      e.stopPropagation();
      const id = btn.dataset.id;
      const row = btn.closest('.phone-order-card');
      const payload = { quantity: row.querySelector('[data-edit-qty]')?.value, price: row.querySelector('[data-edit-price]')?.value };
      try{ await apiPost(`/orders/${id}/quick-update`, payload); toast('success','Pedido actualizado'); }catch{ toast('error','No se pudo actualizar en API'); }
    });
    $$('.phone-open-order-add').forEach(btn=>btn.onclick=e=>{
      e.stopPropagation();
      const order = state.orders.find(o=>String(o.id || o.order_id) === String(btn.dataset.id));
      if(order) openPhoneOrderAdd(order);
    });
    $$('[data-order-status-select]').forEach(sel=>sel.onchange=e=>{
      const row = sel.closest('.phone-order-card');
      const tagBox = row?.querySelector('[data-order-status-live-tag]');
      if(tagBox) tagBox.innerHTML = statusTagHtml(sel.value);
    });
    $$('.phone-payment-status-select').forEach(sel=>sel.onchange=e=>{
      const row = sel.closest('.phone-order-card');
      const tagBox = row?.querySelector('[data-payment-live-tag]');
      const debtBox = row?.querySelector('[data-payment-debt-live-tag]');
      const fake = { total: row?.dataset.total || 0, paid_total: sel.value === 'PAGADO' ? row?.dataset.total || 0 : 0 };
      if(tagBox) tagBox.innerHTML = paymentTagHtml(fake);
      if(debtBox) debtBox.innerHTML = balanceTagHtml(fake);
    });
    $$('.phone-change-payment-status').forEach(btn=>btn.onclick=async e=>{
      e.stopPropagation();
      const row = btn.closest('.phone-order-card');
      const value = row?.querySelector('[data-payment-status-select]')?.value || 'NO_PAGADO';
      await applyPhonePaymentStatus(btn.dataset.id, value);
    });
    $$('.phone-change-order-status').forEach(btn=>btn.onclick=async e=>{
      e.stopPropagation();
      const id = btn.dataset.id;
      const row = btn.closest('.phone-order-card');
      const select = row.querySelector('[data-order-status-select]');
      const status = select?.value || '';
      if(!status) return toast('error','Selecciona un estado.');
      const readable = status.replace('_',' ');
      const shouldRestore = ['CANCELADO','DEVUELTO'].includes(status);
      const msg = shouldRestore
        ? `¿Pasar el pedido a ${readable} y regresar sus piezas al inventario?`
        : `¿Pasar el pedido a ${readable}?`;
      if(!confirm(msg)) return;
      try{
        const res = await apiPatch(`/orders/${id}/status`, { status });
        const confirmedStatus = normalizeStatusValue(res?.data?.status || status);
        state.orders = state.orders.map(order => String(order.id || order.order_id) === String(id) ? { ...order, status: confirmedStatus } : order);
        toast('success', shouldRestore ? 'Estado actualizado y piezas regresadas a inventario' : 'Estado actualizado');
        await loadOrders();
        await loadProducts();
        renderOrders();
      }catch(error){
        toast('error', error.message || 'No se pudo cambiar el estado');
      }
    });
  };
  $('#orderSearch').oninput = paint;
  $('#orderStatus').onchange = paint;
  paint();
}

function normalizeOrderArray(value){
  if(Array.isArray(value)) return value;
  if(typeof value === 'string'){
    try{ const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; }catch{}
  }
  return [];
}

function normalizeStatusValue(value){
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '_');
}

function statusLabel(value){
  return normalizeStatusValue(value).replace(/_/g, ' ') || 'N/A';
}

function paymentStatusValue(o={}){
  const total = Number(o.total || o.price || 0);
  const paid = Number(o.paid_total || o.total_paid || 0);
  // Si el total final quedó en $0.00 por descuento/sucursal, $0 pagado cuenta como PAGADO.
  return total <= 0.009 ? 'PAGADO' : (paid + 0.009 >= total ? 'PAGADO' : 'NO_PAGADO');
}

function paymentStatusLabel(o={}){
  return paymentStatusValue(o).replace('_',' ');
}

function phoneOrderStatusClass(status){
  const st = normalizeStatusValue(status || 'PENDIENTE');
  return {
    PENDIENTE:'st-pendiente',
    CONFIRMADO:'st-confirmado',
    PROCESANDO:'st-procesando',
    EN_CAMINO:'st-en_camino',
    ENTREGADO:'st-entregado',
    DEVUELTO:'st-devuelto',
    CANCELADO:'st-cancelado',
    SUCURSAL:'st-sucursal',
    INCIDENCIA:'st-incidencia'
  }[st] || 'st-pendiente';
}
function statusTagHtml(status){
  const st = normalizeStatusValue(status || 'PENDIENTE');
  return `<span class="phone-status-tag phone-status-square ${phoneOrderStatusClass(st)}">${esc(statusLabel(st))}</span>`;
}

function paymentTagHtml(order){
  const paid = paymentStatusValue(order) === 'PAGADO';
  return `<span class="phone-status-tag phone-status-square ${paid ? 'pay-paid' : 'pay-unpaid'}">${paid ? 'PAGADO' : 'NO PAGADO'}</span>`;
}
function balanceTagHtml(order={}){
  const total = Number(order.total || order.price || 0);
  const paid = Number(order.paid_total || order.total_paid || 0);
  const pending = Math.max(0, total - paid);
  const clear = pending <= 0.009;
  return `<span class="phone-status-tag phone-status-square ${clear ? 'balance-clear' : 'balance-due'}">${clear ? '$0.00' : `FALTA ${money(pending)}`}</span>`;
}

function orderAddTotals(){
  const subtotal = state.orderAdd.cart.reduce((sum, item)=>sum + Number(item.qty || 0) * Number(item.unit_price || 0), 0);
  return { subtotal };
}

function orderAddAvailableCategories(){ return availableCategories(); }
function orderAddAvailableSubcategories(){
  const rows = state.catalogs.subcategories.length ? state.catalogs.subcategories : fallbackCatalogFromProducts('subcategory');
  return rows.filter(x=>!state.orderAdd.categoryId || toId(x.category_id || x.parent_id || x.categoryId) === state.orderAdd.categoryId);
}
function orderAddAvailableSubsubcategories(){
  const rows = state.catalogs.subsubcategories.length ? state.catalogs.subsubcategories : fallbackCatalogFromProducts('subsubcategory');
  return rows.filter(x=>{
    if(state.orderAdd.subcategoryId) return toId(x.subcategory_id || x.parent_id || x.subcategoryId) === state.orderAdd.subcategoryId;
    if(state.orderAdd.categoryId) return toId(x.category_id || x.categoryId) === state.orderAdd.categoryId;
    return true;
  });
}
function orderAddAvailableSubsubsubcategories(){
  const rows = state.catalogs.subsubsubcategories.length ? state.catalogs.subsubsubcategories : fallbackCatalogFromProducts('subsubsubcategory');
  return rows.filter(x=>{
    if(state.orderAdd.subsubcategoryId) return toId(x.subsubcategory_id || x.parent_id || x.subsubcategoryId) === state.orderAdd.subsubcategoryId;
    if(state.orderAdd.subcategoryId) return toId(x.subcategory_id || x.subcategoryId) === state.orderAdd.subcategoryId;
    if(state.orderAdd.categoryId) return toId(x.category_id || x.categoryId) === state.orderAdd.categoryId;
    return true;
  });
}
function orderAddAvailableSubsubsubsubcategories(){
  const rows = state.catalogs.subsubsubsubcategories.length ? state.catalogs.subsubsubsubcategories : fallbackCatalogFromProducts('subsubsubsubcategory');
  return rows.filter(x=>{
    if(state.orderAdd.subsubsubcategoryId) return toId(x.subsubsubcategory_id || x.parent_id || x.subsubsubcategoryId) === state.orderAdd.subsubsubcategoryId;
    if(state.orderAdd.subsubcategoryId) return toId(x.subsubcategory_id || x.subsubcategoryId) === state.orderAdd.subsubcategoryId;
    if(state.orderAdd.subcategoryId) return toId(x.subcategory_id || x.subcategoryId) === state.orderAdd.subcategoryId;
    if(state.orderAdd.categoryId) return toId(x.category_id || x.categoryId) === state.orderAdd.categoryId;
    return true;
  });
}

function orderAddFilteredProducts(){
  const q = normalizeText(state.orderAdd.productQuery);
  return groupProducts().filter(p=>{
    const text = normalizeText(JSON.stringify(p));
    const byText = !q || text.includes(q);
    const byCategory = !state.orderAdd.categoryId || toId(p.category_id) === state.orderAdd.categoryId;
    const bySub = !state.orderAdd.subcategoryId || toId(p.subcategory_id) === state.orderAdd.subcategoryId;
    const bySubSub = !state.orderAdd.subsubcategoryId || toId(p.subsubcategory_id) === state.orderAdd.subsubcategoryId;
    const bySubSubSub = !state.orderAdd.subsubsubcategoryId || toId(p.subsubsubcategory_id) === state.orderAdd.subsubsubcategoryId;
    const bySubSubSubSub = !state.orderAdd.subsubsubsubcategoryId || toId(p.subsubsubsubcategory_id) === state.orderAdd.subsubsubsubcategoryId;
    return byText && byCategory && bySub && bySubSub && bySubSubSub && bySubSubSubSub;
  }).sort((a,b)=>productStock(b) - productStock(a));
}

function orderAddProductCard(p, idx){
  const img = productImages(p)[0] || '';
  return `<button class="phone-product-card stock-${stockLevel(productStock(p))}" data-order-add-product="${idx}" type="button">
    ${img ? `<img src="${esc(img)}" alt="${esc(productName(p))}" loading="lazy" decoding="async">` : '<div class="phone-img-empty">📦</div>'}
    <b>${esc(productName(p))}</b>
    <small>${esc(productSku(p)) || 'Sin SKU'}</small>
    <small>${esc([p.category_name, p.subcategory_name].filter(Boolean).join(' · ') || 'Sin categoría')}</small>
    <div><span>${num(productStock(p))} pzs</span><strong>${money(productPrice(p))}</strong></div>
  </button>`;
}

function orderAddCartRows(){
  if(!state.orderAdd.cart.length) return '<div class="phone-empty-state">Aún no seleccionas productos</div>';
  return state.orderAdd.cart.map((item, idx)=>`<div class="phone-cart-item">
    <div class="phone-cart-top">
      <div>
        <b>${esc(item.name)}</b>
        <small>${esc(item.sku || 'Sin SKU')}</small>
        <small>${esc(item.variantLabel || 'Sin variación')}</small>
      </div>
      <button class="phone-remove-item" data-order-add-remove="${idx}" type="button">✕</button>
    </div>
    <div class="phone-cart-controls">
      <div class="phone-qty-stepper">
        <button type="button" data-order-add-step="${idx}" data-delta="-1">−</button>
        <input type="number" min="1" value="${Number(item.qty || 1)}" data-order-add-qty="${idx}">
        <button type="button" data-order-add-step="${idx}" data-delta="1">+</button>
      </div>
      <label><span>Precio</span><input type="number" min="0" step="0.01" value="${Number(item.unit_price || 0).toFixed(2)}" data-order-add-price="${idx}"></label>
    </div>
    <div class="phone-cart-foot"><span>Total</span><strong>${money(Number(item.qty || 0) * Number(item.unit_price || 0))}</strong></div>
  </div>`).join('');
}

function openPhoneOrderAdd(order){
  state.orderAdd.open = true;
  state.orderAdd.orderId = toId(order.id || order.order_id);
  state.orderAdd.orderLabel = `#${state.orderAdd.orderId} ${order.customer_name || order.customer || ''}`.trim();
  state.orderAdd.cart = [];
  state.orderAdd.productQuery = '';
  state.orderAdd.categoryId = '';
  state.orderAdd.subcategoryId = '';
  state.orderAdd.subsubcategoryId = '';
  state.orderAdd.subsubsubcategoryId = '';
  state.orderAdd.subsubsubsubcategoryId = '';
  state.orderAdd.scannerText = '';
  renderPhoneOrderAddModal();
}

function closePhoneOrderAdd(){
  stopPhoneOrderAddCamera();
  state.orderAdd.open = false;
  const modal = document.querySelector('#phoneOrderAddModal');
  if(modal) modal.remove();
}

function renderPhoneOrderAddModal(){
  let modal = document.querySelector('#phoneOrderAddModal');
  if(!modal){
    modal = document.createElement('div');
    modal.id = 'phoneOrderAddModal';
    modal.className = 'phone-modal show phone-order-add-modal';
    document.body.appendChild(modal);
  }
  const products = orderAddFilteredProducts().slice(0, 120);
  const cats = orderAddAvailableCategories();
  const subs = orderAddAvailableSubcategories();
  const subsubs = orderAddAvailableSubsubcategories();
  const subsubsubs = orderAddAvailableSubsubsubcategories();
  const subsubsubsubs = orderAddAvailableSubsubsubsubcategories();
  const totals = orderAddTotals();
  modal.innerHTML = `<div class="phone-modal-panel phone-create-modal phone-order-add-panel">
    <button class="phone-modal-close" type="button">×</button>
    <h2>Carrito temporal</h2>
    <p class="phone-muted-line">Agregando productos al pedido ${esc(state.orderAdd.orderLabel || state.orderAdd.orderId)}</p>
    <div class="phone-block phone-pos-block">
      <h3>Buscar productos</h3>
      <div class="phone-filter-grid phone-create-grid">
        <label><span>Buscar producto</span><input id="orderAddProdQ" value="${esc(state.orderAdd.productQuery)}" placeholder="Nombre, SKU, categoría"></label>
        <label><span>Categoría</span><select id="orderAddCategory"><option value="">Categoría</option>${cats.map(x=>`<option value="${esc(toId(x.id))}" ${state.orderAdd.categoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subcategoría</span><select id="orderAddSubcategory"><option value="">Primero categoría</option>${subs.map(x=>`<option value="${esc(toId(x.id))}" ${state.orderAdd.subcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subsubcategoría</span><select id="orderAddSubsubcategory"><option value="">Primero subcategoría</option>${subsubs.map(x=>`<option value="${esc(toId(x.id))}" ${state.orderAdd.subsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subsubsubcategoría</span><select id="orderAddSubsubsubcategory"><option value="">Primero subsubcategoría</option>${subsubsubs.map(x=>`<option value="${esc(toId(x.id))}" ${state.orderAdd.subsubsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
        <label><span>Subsubsubsubcategoría</span><select id="orderAddSubsubsubsubcategory"><option value="">Primero subsubsubcategoría</option>${subsubsubsubs.map(x=>`<option value="${esc(toId(x.id))}" ${state.orderAdd.subsubsubsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select></label>
      </div>
      <div class="phone-soft-panel phone-scanner-panel">
        <h3>Scanner/QR</h3>
        <div class="phone-scanner-row">
          <label class="phone-check"><input id="orderAddManualQtyEnabled" type="checkbox" ${state.orderAdd.manualQtyEnabled?'checked':''}> <span>Usar cantidad manual</span></label>
          <input id="orderAddManualQtyInput" type="number" min="1" value="${Number(state.orderAdd.manualQty || 1)}" ${state.orderAdd.manualQtyEnabled ? '' : 'disabled'}>
          <input id="orderAddScannerText" placeholder="Escanea SKU/QR; se procesa automáticamente" value="${esc(state.orderAdd.scannerText)}">
        </div>
        <div class="phone-scanner-actions">
          <button class="btn" type="button" id="openOrderAddQrBtn">Abrir cámara QR</button>
          <button class="btn ghost" type="button" id="closeOrderAddQrBtn">Cerrar cámara</button>
          <label class="btn ghost phone-upload-btn">Subir imagen QR<input id="orderAddUploadQrImage" type="file" accept="image/*" hidden></label>
        </div>
        <div class="phone-camera-box hidden" id="orderAddQrCameraBox">
          <video id="orderAddPhoneQrVideo" muted playsinline></video>
          <canvas id="orderAddPhoneQrCanvas" class="hidden"></canvas>
          <p class="phone-muted-line" id="orderAddQrMsg">Cámara lista. Apunta al QR o código.</p>
        </div>
      </div>
      <div class="phone-product-grid create-product-grid">${products.map((p, idx)=>orderAddProductCard(p, idx)).join('') || '<div class="phone-row">Sin productos con esos filtros</div>'}</div>
    </div>
    <div class="phone-block">
      <h3>Carrito temporal del pedido</h3>
      <button class="btn wide" type="button" id="orderAddApplyWholesale">🏷️ Precio de mayoristas</button>
      <div class="phone-cart-list">${orderAddCartRows()}</div>
      <div class="phone-totals-box"><div class="grand"><span>Subtotal a agregar</span><b>${money(totals.subtotal)}</b></div></div>
      <div class="phone-action-pair">
        <button class="btn success" type="button" id="orderAddSaveProducts">Guardar cambios en pedido</button>
        <button class="btn danger ghost-soft" type="button" id="orderAddClearCart">Vaciar carrito</button>
      </div>
    </div>
  </div>`;
  bindPhoneOrderAddModal(products);
}

function bindPhoneOrderAddModal(products){
  const modal = document.querySelector('#phoneOrderAddModal');
  if(!modal) return;
  const refreshOrderAddProducts = (delay=120)=>{
    clearTimeout(orderAddProductFetchTimer);
    orderAddProductFetchTimer = setTimeout(async()=>{
      await loadProducts(orderAddProductApiFilters(), { ttl: 10000, limit: PHONE_PRODUCT_SEARCH_LIMIT });
      if(state.orderAdd.open) renderPhoneOrderAddModal();
    }, delay);
  };
  modal.querySelector('.phone-modal-close').onclick = closePhoneOrderAdd;
  modal.onclick = e=>{ if(e.target === modal) closePhoneOrderAdd(); };
  modal.querySelector('#orderAddProdQ').oninput = e=>{ state.orderAdd.productQuery = e.target.value; refreshOrderAddProducts(220); };
  modal.querySelector('#orderAddCategory').onchange = e=>{ state.orderAdd.categoryId = e.target.value; state.orderAdd.subcategoryId=''; state.orderAdd.subsubcategoryId=''; state.orderAdd.subsubsubcategoryId=''; state.orderAdd.subsubsubsubcategoryId=''; refreshOrderAddProducts(40); };
  modal.querySelector('#orderAddSubcategory').onchange = e=>{ state.orderAdd.subcategoryId = e.target.value; state.orderAdd.subsubcategoryId=''; state.orderAdd.subsubsubcategoryId=''; state.orderAdd.subsubsubsubcategoryId=''; refreshOrderAddProducts(40); };
  modal.querySelector('#orderAddSubsubcategory').onchange = e=>{ state.orderAdd.subsubcategoryId = e.target.value; state.orderAdd.subsubsubcategoryId=''; state.orderAdd.subsubsubsubcategoryId=''; refreshOrderAddProducts(40); };
  modal.querySelector('#orderAddSubsubsubcategory').onchange = e=>{ state.orderAdd.subsubsubcategoryId = e.target.value; state.orderAdd.subsubsubsubcategoryId=''; refreshOrderAddProducts(40); };
  modal.querySelector('#orderAddSubsubsubsubcategory').onchange = e=>{ state.orderAdd.subsubsubsubcategoryId = e.target.value; refreshOrderAddProducts(40); };
  modal.querySelector('#orderAddManualQtyEnabled').onchange = e=>{ state.orderAdd.manualQtyEnabled = e.target.checked; renderPhoneOrderAddModal(); };
  modal.querySelector('#orderAddManualQtyInput').oninput = e=>{ state.orderAdd.manualQty = Math.max(1, Number(e.target.value || 1)); };
  modal.querySelector('#orderAddScannerText').oninput = e=>{
    state.orderAdd.scannerText = e.target.value;
    clearTimeout(phonePosScannerTimer);
    phonePosScannerTimer = setTimeout(()=>processPhoneOrderAddScanner(), 70);
  };
  modal.querySelector('#openOrderAddQrBtn').onclick = startPhoneOrderAddCamera;
  modal.querySelector('#closeOrderAddQrBtn').onclick = stopPhoneOrderAddCamera;
  modal.querySelector('#orderAddUploadQrImage').onchange = handlePhoneOrderAddQrImage;
  modal.querySelectorAll('[data-order-add-product]').forEach((btn, idx)=>btn.onclick=()=>openOrderAddProductModal(products[idx]));
  modal.querySelectorAll('[data-order-add-remove]').forEach(btn=>btn.onclick=()=>{ state.orderAdd.cart.splice(Number(btn.dataset.orderAddRemove), 1); renderPhoneOrderAddModal(); });
  modal.querySelectorAll('[data-order-add-step]').forEach(btn=>btn.onclick=()=>{
    const item = state.orderAdd.cart[Number(btn.dataset.orderAddStep)];
    if(!item) return;
    item.qty = Math.max(1, Number(item.qty || 1) + Number(btn.dataset.delta || 0));
    renderPhoneOrderAddModal();
  });
  modal.querySelectorAll('[data-order-add-qty]').forEach(inp=>inp.oninput=()=>{ const item = state.orderAdd.cart[Number(inp.dataset.orderAddQty)]; if(!item) return; item.qty = Math.max(1, Number(inp.value || 1)); renderPhoneOrderAddModal(); });
  modal.querySelectorAll('[data-order-add-price]').forEach(inp=>inp.oninput=()=>{ const item = state.orderAdd.cart[Number(inp.dataset.orderAddPrice)]; if(!item) return; item.unit_price = Math.max(0, Number(inp.value || 0)); renderPhoneOrderAddModal(); });
  modal.querySelector('#orderAddApplyWholesale').onclick = applyWholesalePricesToPhoneOrderAdd;
  modal.querySelector('#orderAddClearCart').onclick = ()=>{ state.orderAdd.cart = []; renderPhoneOrderAddModal(); };
  modal.querySelector('#orderAddSaveProducts').onclick = savePhoneOrderAddProducts;
}

function orderAddFinalScanQty(qtyFromCode){
  return state.orderAdd.manualQtyEnabled ? Math.max(1, Number(state.orderAdd.manualQty || 1)) : Math.max(1, Number(qtyFromCode || 1));
}

function processPhoneOrderAddScanner(){
  const raw = String(state.orderAdd.scannerText || '').trim();
  if(!raw) return;
  const parsed = parsePhonePosScanText(raw);
  if(parsed.product && parsed.variant){
    addPhoneOrderAddToCart(parsed.product, parsed.variant, orderAddFinalScanQty(parsed.qty));
    state.orderAdd.scannerText = '';
    renderPhoneOrderAddModal();
  }else{
    toast('error','No se encontró un producto con ese SKU/QR');
  }
}

function addPhoneOrderAddToCart(product, variant, qty){
  const unitPrice = Number(variant.price || productPrice(product) || 0);
  const key = `${product.product_id || product.id}-${variant.variation_id || variant.id || 'base'}`;
  const existing = state.orderAdd.cart.find(x=>x.key === key);
  if(existing){
    existing.qty += Math.max(1, Number(qty || 1));
    existing.unit_price = unitPrice;
  }else{
    state.orderAdd.cart.push({
      key,
      product_id: product.product_id || product.id,
      variation_id: variant.variation_id || variant.id || null,
      name: productName(product),
      sku: variant.sku || productSku(product),
      qty: Math.max(1, Number(qty || 1)),
      unit_price: unitPrice,
      base_price: Number(variant.price || productPrice(product) || 0),
      wholesale_price: variant.wholesale_price == null ? null : Number(variant.wholesale_price || 0),
      variantLabel: productVariantLabel(variant),
      thumbnail: productImages(product)[0] || ''
    });
  }
  toast('success','Producto agregado al carrito temporal');
}

function openOrderAddProductModal(p){
  const modal = document.createElement('div');
  modal.className = 'phone-modal show';
  const img = productImages(p)[0] || '';
  const vars = (p.variations || []).length ? p.variations : [{ ...p, variation_id: p.variation_id || p.id }];
  const color = productColorInfo(p);
  const first = vars.find(v=>Number(v.qty ?? v.stock ?? 0) > 0) || vars[0] || p;
  const defaultQty = state.orderAdd.manualQtyEnabled ? Math.max(1, Number(state.orderAdd.manualQty || 1)) : 1;
  const defaultPrice = Number(first.price || productPrice(p) || 0);
  modal.innerHTML = `<div class="phone-modal-panel phone-create-modal">
    <button class="phone-modal-close" type="button">×</button>
    <div class="phone-modal-grid">
      <div class="phone-modal-image">${img ? `<img src="${esc(img)}" alt="${esc(productName(p))}" loading="lazy" decoding="async">` : '<div class="phone-img-empty">📦</div>'}</div>
      <div class="phone-modal-info">
        <h2>${esc(productName(p))}</h2>
        <div class="phone-modal-price">Precio: ${money(defaultPrice)}</div>
        <p>${esc(p.description || p.short_description || 'Sin descripción registrada')}</p>
        <div class="phone-color-row"><span>Color</span><b><i style="background:${esc(color.hex)}"></i>${esc(color.name)}</b></div>
        <div class="phone-variant-wrap"><span>Talla / variación:</span><div class="phone-variant-list">
          ${vars.map((v, idx)=>`<button class="phone-variant-pill ${idx===0?'active':''}" type="button" data-variant-index="${idx}" data-price="${Number(v.price || defaultPrice)}">${esc(productVariantLabel(v))} - Stock ${num(v.qty ?? v.stock ?? 0)}</button>`).join('')}
        </div></div>
        <div class="phone-modal-form">
          <label><span>Cantidad</span><div class="phone-qty-stepper"><button type="button" id="orderAddModalMinus">−</button><input id="orderAddModalQty" type="number" min="1" value="${defaultQty}"><button type="button" id="orderAddModalPlus">+</button></div></label>
          <label><span>Precio unitario especial</span><input id="orderAddModalPrice" type="number" min="0" step="0.01" value="${defaultPrice.toFixed(2)}"></label>
        </div>
        <div class="phone-cart-foot"><span>Total</span><strong id="orderAddModalTotal">${money(defaultQty * defaultPrice)}</strong></div>
        <button class="btn wide" type="button" id="addOrderAddProduct">Agregar</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(modal);
  let activeIndex = 0;
  const close = ()=>modal.remove();
  const refreshTotal = ()=>{
    const qty = Math.max(1, Number(modal.querySelector('#orderAddModalQty').value || 1));
    const price = Math.max(0, Number(modal.querySelector('#orderAddModalPrice').value || 0));
    modal.querySelector('#orderAddModalTotal').textContent = money(qty * price);
  };
  modal.querySelector('.phone-modal-close').onclick = close;
  modal.onclick = e=>{ if(e.target === modal) close(); };
  modal.querySelector('#orderAddModalMinus').onclick = ()=>{ const input = modal.querySelector('#orderAddModalQty'); input.value = Math.max(1, Number(input.value || 1) - 1); refreshTotal(); };
  modal.querySelector('#orderAddModalPlus').onclick = ()=>{ const input = modal.querySelector('#orderAddModalQty'); input.value = Math.max(1, Number(input.value || 1) + 1); refreshTotal(); };
  modal.querySelector('#orderAddModalQty').oninput = refreshTotal;
  modal.querySelector('#orderAddModalPrice').oninput = refreshTotal;
  modal.querySelectorAll('[data-variant-index]').forEach(btn=>btn.onclick=()=>{
    activeIndex = Number(btn.dataset.variantIndex || 0);
    modal.querySelectorAll('[data-variant-index]').forEach(x=>x.classList.toggle('active', x === btn));
    modal.querySelector('#orderAddModalPrice').value = Number(btn.dataset.price || defaultPrice).toFixed(2);
    refreshTotal();
  });
  modal.querySelector('#addOrderAddProduct').onclick = ()=>{
    const variant = vars[activeIndex] || first;
    const qty = Math.max(1, Number(modal.querySelector('#orderAddModalQty').value || 1));
    const unitPrice = Math.max(0, Number(modal.querySelector('#orderAddModalPrice').value || 0));
    addPhoneOrderAddToCart(p, { ...variant, price: unitPrice }, qty);
    close();
    renderPhoneOrderAddModal();
  };
}

function applyWholesalePricesToPhoneOrderAdd(){
  if(!state.orderAdd.cart.length) return toast('error','El carrito temporal está vacío.');
  let changed = 0;
  state.orderAdd.cart.forEach(item=>{
    const source = (state.products || []).flatMap(p=>(p.variations || []).map(v=>({p,v}))).find(x=>toId(x.v.variation_id || x.v.id) === toId(item.variation_id));
    const wholesale = Number(source?.v?.wholesale_price ?? item.wholesale_price ?? 0);
    const base = Number(source?.v?.price ?? item.base_price ?? item.unit_price ?? 0);
    const next = wholesale > 0 ? wholesale : base;
    if(Number(item.unit_price) !== Number(next)) changed++;
    item.unit_price = Number(next);
    item.base_price = base;
    item.wholesale_price = wholesale > 0 ? wholesale : null;
  });
  renderPhoneOrderAddModal();
  toast('success',`Precio de mayoristas aplicado. Cambiados: ${changed}`);
}

async function savePhoneOrderAddProducts(){
  if(!state.orderAdd.orderId) return toast('error','Pedido no seleccionado.');
  if(!state.orderAdd.cart.length) return toast('error','Agrega al menos un producto.');
  const btn = document.querySelector('#orderAddSaveProducts');
  try{
    if(btn){ btn.disabled = true; btn.textContent = 'Guardando...'; }
    await apiPost(`/orders/${state.orderAdd.orderId}/items`, { items: state.orderAdd.cart.map(i=>({ variation_id:i.variation_id, qty:Number(i.qty||1), unit_price:Number(i.unit_price||0), total_price:Number(i.qty||1)*Number(i.unit_price||0) })) });
    toast('success','Productos agregados al pedido.');
    state.orderAdd.cart = [];
    await loadOrders();
    await loadProducts();
    inferClients();
    renderPhoneOrderAddModal();
    renderOrders();
  }catch(e){ toast('error', e.message || 'No se pudo guardar el carrito temporal'); }
  finally{ if(btn){ btn.disabled = false; btn.textContent = 'Guardar cambios en pedido'; } }
}

async function applyPhonePaymentStatus(orderId, value){
  const order = state.orders.find(o=>String(o.id || o.order_id) === String(orderId));
  if(!order) return toast('error','Pedido no encontrado.');
  const total = Math.max(0, Number(order.total || order.price || 0));
  const paid_total = value === 'PAGADO' ? total : 0;
  try{
    await apiPatch(`/orders/${orderId}/status`, { status: normalizeStatusValue(order.status || 'PENDIENTE'), paid_total });
    state.orders = state.orders.map(o=>String(o.id || o.order_id) === String(orderId) ? { ...o, paid_total } : o);
    toast('success', value === 'PAGADO' ? 'Pedido marcado como pagado' : 'Pedido marcado como no pagado');
    renderOrders();
  }catch(e){ toast('error', e.message || 'No se pudo actualizar el estado de pago'); }
}

function orderValue(o, keys, fallback='N/A'){
  for(const key of keys){
    const value = o?.[key];
    if(value !== undefined && value !== null && value !== '') return value;
  }
  return fallback;
}

function orderKv(label, value){
  const finalValue = value === undefined || value === null || value === '' ? 'N/A' : value;
  return `<div class="phone-order-kv"><b>${esc(label)}</b><small>${esc(finalValue)}</small></div>`;
}

function orderTotalsHtml(o){
  const subtotal = Number(o.subtotal || 0);
  const shipping = Number(o.shipping_cost || o.shipping_default_cost || 0);
  const discount = Number(o.discount_amount || 0);
  const total = Number(o.total || o.price || 0);
  const paid = Number(o.paid_total || o.total_paid || 0);
  const pending = Math.max(0, total - paid);
  return `<div class="phone-order-general-card">
    <h3>Totales del pedido</h3>
    <div class="phone-order-grid phone-order-bottom-grid">
      ${orderKv('Subtotal', money(subtotal))}
      ${orderKv('Envío', money(shipping))}
      ${orderKv('Descuento', money(discount))}
      ${orderKv('Total', money(total))}
      ${orderKv('Pagado', money(paid))}
      ${orderKv('Saldo pendiente', money(pending))}
    </div>
  </div>`;
}


function orderSubcategoryBreakdownHtml(o){
  const items = normalizeOrderArray(o.items || o.order_items || o.products);
  if(!items.length) return '';
  const bucket = new Map();
  items.forEach(item=>{
    const subcategory = String(item.subcategory_name || item.subcategory || item.line || 'Sin subcategoría').trim() || 'Sin subcategoría';
    const qty = Number(item.qty || item.quantity || 0);
    const sizeParts = [item.size_name || item.size || item.talla, item.sub_size_name || item.sub_size || item.subtalla]
      .map(v=>String(v || '').trim())
      .filter(Boolean);
    const sizeLabel = sizeParts.join(' ') || 'Sin talla';
    const productLabel = String(item.product_name || item.name || item.title || '').trim();
    const current = bucket.get(subcategory) || { qty:0, sizes:new Map(), products:new Set() };
    current.qty += qty;
    current.sizes.set(sizeLabel, Number(current.sizes.get(sizeLabel) || 0) + qty);
    if(productLabel) current.products.add(productLabel);
    bucket.set(subcategory, current);
  });
  const rows = [...bucket.entries()].sort((a,b)=>Number(b[1].qty||0) - Number(a[1].qty||0));
  if(!rows.length) return '';
  const totalPieces = rows.reduce((sum, [,info])=>sum + Number(info.qty || 0), 0);
  const totalSubcategories = rows.length;
  const renderSizes = (info)=>[...info.sizes.entries()]
    .sort((a,b)=>String(a[0]).localeCompare(String(b[0]), 'es', { numeric:true, sensitivity:'base' }))
    .map(([size, qty])=>`<span class="order-breakdown-size-pill"><b>${esc(size)}</b> ${Number(qty || 0)} pzs</span>`)
    .join('');
  return `<div class="phone-order-general-card phone-order-subcategory-card">
    <h3>Desglose por subcategorías y tallas</h3>
    <div class="phone-order-chip-row phone-order-breakdown-meta">
      <span class="phone-chip-soft">${esc(totalSubcategories)} subcategoría${totalSubcategories===1?'':'s'}</span>
      <span class="phone-chip-soft">${esc(totalPieces)} pzs</span>
    </div>
    <div class="order-breakdown-grid">
      ${rows.map(([name, info])=>`<div class="order-breakdown-chip">
        <div class="order-breakdown-title-row"><b>${esc(name)}</b><span>${Number(info.qty || 0)} pzs</span></div>
        <div class="order-breakdown-sizes">${renderSizes(info)}</div>
        <small>${info.products.size} modelo${info.products.size===1?'':'s'}</small>
      </div>`).join('')}
    </div>
  </div>`;
}

function orderItemsHtml(o){
  const items = normalizeOrderArray(o.items || o.order_items || o.products);
  if(!items.length) return `<div class="phone-order-empty-card">Este pedido no trae productos detallados desde la API.</div>`;
  return `<div class="phone-order-general-card phone-pos-products-card">
    <h3>Productos del pedido</h3>
    <div class="phone-pos-items-list">
      ${items.map((item, index)=>{
        const rawImg = item.thumbnail || item.image_url || item.photo_url || item.image || item.product_image || item.main_image || '';
        const img = safeImg(rawImg);
        const qty = Number(item.qty || item.quantity || 0);
        const unit = Number(item.unit_price || item.price || 0);
        const total = Number(item.total_price || (qty * unit));
        const title = item.product_name || item.name || item.title || `Producto ${index + 1}`;
        const sku = item.sku || item.variation_sku || item.product_sku || 'Sin SKU';
        const attrs = [item.color_name || item.color, item.size_name || item.size, item.sub_size_name || item.sub_size].filter(Boolean).join(' · ');
        return `<div class="phone-pos-item-card">
          <div class="phone-pos-item-media">
            ${img ? `<img src="${esc(img)}" alt="Producto" loading="lazy" decoding="async" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'phone-pos-item-empty',textContent:'Sin foto'}))">` : `<div class="phone-pos-item-empty">Sin foto</div>`}
          </div>
          <div class="phone-pos-item-info">
            <b>${esc(title)}</b>
            <small class="phone-pos-item-sku">${esc(sku)}</small>
            ${attrs ? `<small>${esc(attrs)}</small>` : ''}
            <div class="phone-order-chip-row phone-pos-item-pills">
              <span class="phone-mini-pill">${esc(qty)} pzs</span>
              <span class="phone-mini-pill">Unit. ${money(unit)}</span>
              <span class="phone-mini-pill">Total ${money(total)}</span>
            </div>
            ${item.id ? `<button class="btn small red phone-delete-order-item" type="button" data-order-id="${esc(o.id || o.order_id || '')}" data-item-id="${esc(item.id)}" data-product-name="${esc(title)}">🗑️ Eliminar</button>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function orderStepsHtml(o){
  const steps = normalizeOrderArray(o.steps || o.order_steps || o.color_steps);
  if(!steps.length) return '';
  return `<div class="phone-order-general-card">
    <h3>Pasos / indicaciones</h3>
    <div class="phone-order-steps">
      ${steps.map((step, index)=>`<div class="phone-order-step">
        <span class="phone-step-num">${esc(step.step_order || index + 1)}</span>
        <span class="phone-color-dot" style="background:${esc(step.hex || step.color_hex || '#111827')}"></span>
        <span class="phone-order-step-copy">
          <b>${esc(step.color_name || step.thread_name || step.step_type || 'Paso')}</b>
          <small>${esc([step.step_type, step.thread_name, step.eva_name].filter(Boolean).join(' · ') || 'Sin datos adicionales')}</small>
          ${step.description ? `<small>${esc(step.description)}</small>` : ''}
        </span>
      </div>`).join('')}
    </div>
  </div>`;
}

function orderCard(o){
  const id = o.id || o.order_id || '';
  const qty = o.quantity || o.total_pieces || o.items_count || (normalizeOrderArray(o.items).reduce((sum, item)=>sum + Number(item.qty || item.quantity || 0), 0));
  const price = o.price || o.total || o.total_paid || 0;
  const customer = o.customer_name || o.customer || o.client_name || o.client || 'Pedido';
  const address = [o.customer_street, o.customer_address_line, o.customer_postal_code ? `CP ${o.customer_postal_code}` : '', o.customer_address, o.shipping_address, o.address].filter(Boolean).join(' · ');
  const notes = o.notes || o.comments || o.comment || '';
  const proof = o.payment_proof_url || o.proof_url || '';
  const firstItem = normalizeOrderArray(o.items || o.order_items || o.products)[0] || {};
  const orderThumb = safeImg(o.thumbnail || o.image_url || o.photo_url || firstItem.thumbnail || firstItem.image_url || firstItem.photo_url || '');
  return `<div class="phone-row phone-order-card" data-total="${Number(price||0)}">
    <div class="phone-order-predisplay">
      <div class="phone-order-predisplay-main">
        <b>#${esc(id)} ${esc(customer)}</b>
        <small>${money(price)} · ${esc(qty || 0)} pzs${o.created_at ? ` · ${esc(o.created_at)}` : ''}</small>
      </div>
      <div class="phone-order-predisplay-tags">
        ${statusTagHtml(o.status)}
        ${balanceTagHtml(o)}
        ${paymentTagHtml(o)}
      </div>
    </div>
    <span class="phone-order-caret">⌄</span>
    <div class="phone-expand phone-pos-order-expand">
      <div class="phone-order-topcard">
        <div class="phone-order-topcopy">
          <h4>#${esc(id)} — ${esc(customer)}</h4>
          <div class="phone-order-chip-row">
            ${statusTagHtml(o.status)}
            ${balanceTagHtml(o)}
            ${paymentTagHtml(o)}
            <span class="phone-chip-soft">Piezas: ${esc(qty || 0)}</span>
            <span class="phone-chip-soft">Total: ${money(price)}</span>
          </div>
        </div>
        ${orderThumb ? `<img class="phone-order-thumb" src="${esc(orderThumb)}" alt="Miniatura del pedido" loading="lazy" decoding="async" onerror="this.style.display='none'">` : `<div class="phone-order-thumb phone-order-thumb-empty">Sin foto</div>`}
      </div>

      <div class="phone-order-general-card">
        <h3>Datos completos del cliente y envío</h3>
        <div class="phone-order-grid">
          ${orderKv('Cliente', customer)}
          ${orderKv('Teléfono', orderValue(o, ['customer_phone','phone','telefono']))}
          ${orderKv('Correo', orderValue(o, ['customer_email','email']))}
          ${orderKv('Dirección', address || 'N/A')}
          ${orderKv('Fecha de creación', orderValue(o, ['created_at','date','createdAt']))}
          ${orderKv('Última actualización', orderValue(o, ['updated_at','updatedAt']))}
          ${orderKv('Tipo de pedido', orderValue(o, ['order_type','type']))}
          ${orderKv('Repartidor', orderValue(o, ['driver_name','driver','delivery_driver']))}
          ${orderKv('Teléfono repartidor', orderValue(o, ['driver_phone']))}
          ${orderKv('Camión / caja', [o.bus_name, o.bus_box].filter(Boolean).join(' · ') || 'N/A')}
          ${orderKv('Método de envío', orderValue(o, ['shipping_method_name','shipping_provider_type','shipping_method']))}
          ${orderKv('Cuenta de pago', [o.payment_account_name, o.payment_bank_name, o.payment_account_number, o.payment_clabe].filter(Boolean).join(' · ') || 'N/A')}
          ${orderKv('Referencia de cuenta', orderValue(o, ['account_reference','reference']))}
          ${orderKv('Override master', o.master_override ? 'Sí' : 'No')}
        </div>
        ${notes ? `<div class="phone-order-note-card"><b>Notas</b><small>${esc(notes)}</small></div>` : ''}
        ${proof ? `<div class="phone-order-files-card"><b>Comprobante</b><div class="phone-order-files-wrap"><a class="phone-download-chip" href="${esc(safeImg(proof))}" target="_blank">Ver comprobante</a></div></div>` : ''}
      </div>

      ${orderTotalsHtml(o)}
      ${orderSubcategoryBreakdownHtml(o)}
      ${orderItemsHtml(o)}
      ${orderStepsHtml(o)}

      <div class="phone-order-general-card phone-order-status-card phone-pretty-status-card">
        <h3>Cambiar estado</h3>
        <div class="phone-status-control phone-status-control-with-tag phone-pretty-status-control">
          <div class="phone-pretty-select-wrap">
            <select data-order-status-select>
              ${['PENDIENTE','CONFIRMADO','PROCESANDO','EN_CAMINO','ENTREGADO','DEVUELTO','CANCELADO','SUCURSAL','INCIDENCIA'].map(st=>`<option value="${st}" ${normalizeStatusValue(o.status)===st?'selected':''}>${st.replace('_',' ')}</option>`).join('')}
            </select>
          </div>
          <div class="phone-select-live-tag phone-select-tags-right" data-order-status-live-tag>${statusTagHtml(o.status)}</div>
          <button class="btn small phone-change-order-status" data-id="${esc(id)}" type="button">Aplicar estado</button>
        </div>
        <small class="phone-status-warning">Si eliges CANCELADO o DEVUELTO, el sistema regresa automáticamente las piezas descontadas al inventario.</small>
      </div>

      <div class="phone-order-general-card phone-order-status-card phone-pretty-status-card">
        <h3>Estado de pago</h3>
        <div class="phone-status-control phone-status-control-with-tag phone-pretty-status-control phone-payment-pretty-control">
          <div class="phone-pretty-select-wrap">
            <select data-payment-status-select class="phone-payment-status-select">
              <option value="PAGADO" ${paymentStatusValue(o)==='PAGADO'?'selected':''}>PAGADO</option>
              <option value="NO_PAGADO" ${paymentStatusValue(o)!=='PAGADO'?'selected':''}>NO PAGADO</option>
            </select>
          </div>
          <div class="phone-select-live-tag phone-select-tags-right phone-payment-tags-right">
            <span data-payment-live-tag>${paymentTagHtml(o)}</span>
            <span data-payment-debt-live-tag>${balanceTagHtml(o)}</span>
          </div>
          <button class="btn small phone-change-payment-status" data-id="${esc(id)}" type="button">Aplicar pago</button>
        </div>
      </div>

      <div class="phone-order-general-card phone-order-status-card">
        <h3>Carrito temporal</h3>
        <p class="phone-muted-line">Agrega productos a este pedido desde teléfono con búsqueda, filtros, scanner, precio especial y mayoreo.</p>
        <button class="btn wide phone-open-order-add" data-id="${esc(id)}" type="button">🛒 Abrir carrito temporal</button>
      </div>

      <div class="phone-order-general-card">
        <h3>Edición rápida</h3>
        <label>Piezas editables<input data-edit-qty type="number" value="${esc(qty)}"></label>
        <label>Precio editable<input data-edit-price type="number" step="0.01" value="${esc(price)}"></label>
        <button class="btn small phone-save-order" data-id="${esc(id)}" type="button">Guardar esenciales</button>
      </div>
    </div>
  </div>`;
}

function renderClients(){
  inferClients();
  $('#phonePosContent').innerHTML = `<section class="phone-card"><h2>Clientes</h2><input id="clientSearch" class="phone-mobile-search" placeholder="Buscar cliente, teléfono o correo"><div id="clientsBox" class="phone-list phone-client-list"></div></section>`;
  const paint = ()=>{
    const q = normalizeText($('#clientSearch').value);
    const rows = state.clients.filter(c=>!q || normalizeText(`${c.name} ${c.phone} ${c.email} ${c.address} ${c.notes}`).includes(q)).slice(0, 500);
    $('#clientsBox').innerHTML = rows.map((c,i)=>{
      const orders = c.orders || [];
      return `<div class="phone-row phone-client-card" data-client="${i}">
        <div class="phone-client-main">
          <span class="phone-client-avatar">${esc(String(c.name || '?').trim().slice(0,1).toUpperCase() || 'C')}</span>
          <div>
            <b>${esc(c.name || 'Cliente')}</b>
            <small>${esc(c.phone || 'Sin teléfono')} · ${esc(c.email || 'Sin correo')}</small>
            <small>${esc(c.address || 'Sin dirección registrada')}</small>
          </div>
        </div>
        <span class="phone-order-count">${orders.length} pedido(s)</span>
        <div class="phone-expand">
          <h3>Pedidos de ${esc(c.name || 'cliente')}</h3>
          ${orders.length ? orders.map(o=>`<div class="phone-row phone-client-order"><b>#${esc(o.id)} ${esc(o.status || 'Sin estado')}</b><small>${money(o.total || o.total_paid || 0)} · ${esc(o.created_at || o.updated_at || '')}</small><small>${esc(o.notes || '')}</small></div>`).join('') : '<div class="phone-row">Este cliente todavía no tiene pedidos registrados.</div>'}
        </div>
      </div>`;
    }).join('') || '<div class="phone-row">Sin clientes detectados</div>';
    $$('.phone-client-card').forEach(card=>card.onclick=e=>{ if(e.target.matches('button,input,a,select,textarea')) return; card.classList.toggle('open'); });
  };
  $('#clientSearch').oninput = paint;
  paint();
}


function phoneVisualSearchPanelHtml(context='create'){
  const prefix = context === 'products' ? 'prodVisual' : 'createVisual';
  return `<div class="phone-soft-panel phone-visual-panel" data-phone-visual-context="${context}">
    <h3>📷 Buscar por imagen</h3>
    <label class="btn wide phone-upload-btn">Tomar foto / subir imagen<input id="${prefix}File" type="file" accept="image/*" capture="environment" hidden></label>
    <input id="${prefix}Text" placeholder="Texto opcional: Chicago Bulls, Yankees, G5, placa...">
    <div class="visual-segment-actions phone-visual-segments">
      <button class="btn small" type="button" data-phone-visual-mode="long_sleeve" data-prefix="${prefix}">Manga larga</button>
      <button class="btn small" type="button" data-phone-visual-mode="short_sleeve" data-prefix="${prefix}">Manga corta</button>
      <button class="btn small" type="button" data-phone-visual-mode="cap" data-prefix="${prefix}">Gorra</button>
      <button class="btn small" type="button" data-phone-visual-mode="jersey" data-prefix="${prefix}">Jersey</button>
      <button class="btn small" type="button" data-phone-visual-mode="juvenile" data-prefix="${prefix}">Juvenil</button>
    </div>
    <div class="phone-visual-preview" id="${prefix}Preview">📷</div>
    <p class="phone-muted-line" id="${prefix}Status">Sube foto y elige categoría.</p>
    <div class="phone-product-grid phone-visual-results" id="${prefix}Results"></div>
  </div>`;
}
const phoneVisualCache = new Map();

const phoneVisualPersistentIndex = new Map();
let phoneVisualPersistentIndexPromise = null;
function phoneVisualImageKey(url=''){
  const value=String(url||'').trim(); let hash=2166136261;
  for(let i=0;i<value.length;i++){ hash^=value.charCodeAt(i); hash=Math.imul(hash,16777619); }
  return 'v'+((hash>>>0).toString(16));
}
function phoneVisualStoreIndexedFeature(productId,imageUrl,feature){
  if(!productId||!imageUrl||!feature) return;
  const key=String(productId); const list=phoneVisualPersistentIndex.get(key)||[]; const imageKey=phoneVisualImageKey(imageUrl);
  const ex=list.find(x=>x.imageKey===imageKey); if(ex){ ex.feature=feature; ex.image_url=imageUrl; } else list.push({imageKey,image_url:imageUrl,feature});
  phoneVisualPersistentIndex.set(key,list);
}
function phoneVisualGetIndexedFeature(p){
  const pid=p?.product_id||p?.id; const list=phoneVisualPersistentIndex.get(String(pid))||[];
  if(!list.length) return null;
  const allowed=new Set(productImages(p).concat([p.thumbnail,p.image_url]).filter(Boolean).map(phoneVisualImageKey));
  const first=list.find(x=>!allowed.size||allowed.has(x.imageKey));
  return first?.feature||null;
}
async function phoneVisualSaveIndexBatch(items=[]){ if(items.length) await apiPost('/products/visual-index',{items}, false, { showLoader:false, background:true, skipShopifyGuard:true }); }
async function phoneVisualEnsurePersistentIndex(statusEl=null, { indexMissing = false } = {}){
  if(phoneVisualPersistentIndex.size) return { cached:true };
  if(phoneVisualPersistentIndexPromise) return phoneVisualPersistentIndexPromise;
  phoneVisualPersistentIndexPromise=(async()=>{
    try{
      const res=await apiGet('/products/visual-index?limit=15000', { showLoader:false, background:true, skipShopifyGuard:true }); const data=res.data||{};
      (data.rows||[]).forEach(row=>{ if(!row.feature_json||Number(row.needs_recalc||0)===1||row.status!=='READY') return; try{ phoneVisualStoreIndexedFeature(row.product_id,row.image_url,JSON.parse(row.feature_json)); }catch{} });
      const targets=(data.targets||[]).filter(t=>t?.product_id&&t?.image_url);
      if(!indexMissing){
        if(statusEl) statusEl.textContent='Indice visual disponible. Comparo directo sin bloquear la pantalla.';
        return data;
      }
      if(targets.length && statusEl) statusEl.textContent=`Primera carga: indexando ${targets.length} imágenes para acelerar búsquedas...`;
      const batch=[]; let done=0;
      await phoneVisualMapLimit(targets, 2, async(t)=>{ try{ const feat=await phoneVisualFeature(t.image_url); phoneVisualStoreIndexedFeature(t.product_id,t.image_url,feat); batch.push({product_id:Number(t.product_id),image_url:t.image_url,image_key:t.image_key||phoneVisualImageKey(t.image_url),feature_json:feat}); if(batch.length>=25){ const out=batch.splice(0,batch.length); await phoneVisualSaveIndexBatch(out); } done++; if(statusEl&&done%25===0) statusEl.textContent=`Indexando ${done}/${targets.length} imágenes...`; }catch{ done++; } });
      if(batch.length) await phoneVisualSaveIndexBatch(batch);
      if(statusEl&&targets.length) statusEl.textContent='Índice visual listo. Ahora elige segmento para buscar rápido.';
    }catch(e){ console.warn('Índice visual móvil no disponible',e); }
  })();
  return phoneVisualPersistentIndexPromise;
}

function phoneVisualWords(mode){
  return {
    long_sleeve:['manga larga','long sleeve','sleeve','playera','camiseta','mlb','nba','nfl'],
    short_sleeve:['manga corta','playera','camiseta','t shirt','tshirt','tee'],
    cap:['gorra','gorras','cap','kamel','placa','broche','snapback','vicera','visera','waycap'],
    jersey:['jersey','nba','nfl','mlb','nhl','basket','basquet','futbol','football','baseball','hockey'],
    juvenile:['juvenil','niño','nino','bebe','kids','junior','2 años','4 años','6 años','ch','m','g']
  }[mode] || [];
}
function phoneVisualBlob(p={}){ return normalizeText([productName(p), productSku(p), p.description, p.category_name, p.subcategory_name, p.subsubcategory_name, p.subsubsubcategory_name, p.brand_name, p.color_name, (p.variations||[]).map(v=>[v.sku,v.size_name,v.sub_size_name,v.color_name,v.color].filter(Boolean).join(' ')).join(' ')].filter(Boolean).join(' ')); }
function phoneVisualTextTokens(text=''){ return normalizeText(text).split(/\s+/).filter(t=>t.length>1 && !/^20\d\d$/.test(t)); }
function phoneVisualSegmentScore(p, mode){
  const blob=phoneVisualBlob(p); const words=phoneVisualWords(mode); let score=0;
  words.forEach(w=>{ if(blob.includes(normalizeText(w))) score += mode==='cap'?18:14; });
  if(mode==='short_sleeve' && blob.includes('manga larga')) score -= 45;
  if(mode==='long_sleeve' && blob.includes('manga corta')) score -= 45;
  if(mode==='cap' && /(playera|manga|jersey|sudadera|short)/.test(blob)) score -= 55;
  if(mode==='jersey' && /(gorra|cap|placa)/.test(blob)) score -= 35;
  return score;
}
function phoneVisualImageUrl(p){ return productImages(p)[0] || p.thumbnail || p.image_url || ''; }
function phoneVisualLoad(src){ return new Promise((res,rej)=>{ const im=new Image(); im.crossOrigin='anonymous'; im.onload=()=>res(im); im.onerror=()=>rej(new Error('img')); im.src=src; }); }
async function phoneVisualFeature(srcOrFile){
  const key = typeof srcOrFile === 'string' ? srcOrFile : `${srcOrFile.name}:${srcOrFile.size}:${srcOrFile.lastModified}`;
  if(phoneVisualCache.has(key)) return phoneVisualCache.get(key);
  let img; let temp='';
  if(typeof srcOrFile === 'string') img=await phoneVisualLoad(srcOrFile); else { temp=URL.createObjectURL(srcOrFile); img=await phoneVisualLoad(temp); }
  const c=document.createElement('canvas'); const size=64; c.width=size; c.height=size; const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0,size,size); const d=ctx.getImageData(0,0,size,size).data;
  const hist=new Array(64).fill(0); let r=0,g=0,b=0,n=0, sat=0;
  for(let i=0;i<d.length;i+=4){ const R=d[i],G=d[i+1],B=d[i+2],A=d[i+3]; if(A<20) continue; const max=Math.max(R,G,B), min=Math.min(R,G,B); const s=max-min; if(max>238&&min>220) continue; r+=R; g+=G; b+=B; sat+=s; n++; const ri=R>>6, gi=G>>6, bi=B>>6; hist[ri*16+gi*4+bi]++; }
  if(!n) n=1; const mag=Math.hypot(r/n,g/n,b/n)||1; const feat={rgb:[r/n,g/n,b/n], hist:hist.map(x=>x/n), sat:sat/n, mag};
  if(temp) URL.revokeObjectURL(temp); phoneVisualCache.set(key,feat); return feat;
}
function phoneVisualCompare(a,b){
  const color=100-Math.min(100, Math.hypot(a.rgb[0]-b.rgb[0],a.rgb[1]-b.rgb[1],a.rgb[2]-b.rgb[2])/2.4);
  let inter=0,total=0; for(let i=0;i<a.hist.length;i++){ inter+=Math.min(a.hist[i],b.hist[i]); total+=Math.max(a.hist[i],b.hist[i]); }
  const hist=total?100*inter/total:0;
  return color*.35 + hist*.65;
}
function phoneVisualProductHexes(p={}){
  const out=[];
  const norm=h=>{ h=String(h||'').trim().replace(/^#/,'').toUpperCase(); if(/^[0-9A-F]{3}$/.test(h)) h=h.split('').map(c=>c+c).join(''); return /^[0-9A-F]{6}$/.test(h)?'#'+h:''; };
  const add=v=>{ const h=norm(v); if(h && !out.includes(h)) out.push(h); };
  ['color_hex','hex','primary_color_hex','secondary_color_hex','brim_hex','crown_hex'].forEach(k=>add(p[k]));
  (p.variations||[]).forEach(v=>['color_hex','hex','primary_color_hex','secondary_color_hex'].forEach(k=>add(v[k])));
  return out;
}
function phoneVisualHexRgb(hex){ hex=String(hex||'').replace('#',''); return /^[0-9A-Fa-f]{6}$/.test(hex)?[parseInt(hex.slice(0,2),16),parseInt(hex.slice(2,4),16),parseInt(hex.slice(4,6),16)]:null; }
function phoneVisualColorPreScore(q,p){
  const hexes=phoneVisualProductHexes(p); if(!hexes.length) return 0;
  let best=0;
  for(const h of hexes){ const rgb=phoneVisualHexRgb(h); if(!rgb) continue; const d=Math.hypot(q.rgb[0]-rgb[0],q.rgb[1]-rgb[1],q.rgb[2]-rgb[2]); best=Math.max(best, 24-Math.min(24,d/8)); }
  return best;
}
async function phoneVisualMapLimit(items, limit, iterator){
  const results=[]; let index=0;
  async function worker(){ while(index<items.length){ const i=index++; try{ results[i]=await iterator(items[i],i); }catch{ results[i]=null; } } }
  await Promise.all(Array.from({length:Math.min(limit,items.length)}, worker));
  return results;
}
function phoneVisualFilteredCandidates(mode, text='', context='create', queryFeature=null){
  const tokens=phoneVisualTextTokens(text); const words=phoneVisualWords(mode).map(normalizeText);
  let arr=groupProducts();
  if(context==='create') arr=arr.filter(p=>productStock(p)>0);
  let filtered=arr.map(p=>{
      const blob=phoneVisualBlob(p);
      const textScore=tokens.reduce((acc,t)=>acc+(blob.includes(t)?18:0),0);
      const colorScore=queryFeature?phoneVisualColorPreScore(queryFeature,p):0;
      return {p,seg:phoneVisualSegmentScore(p,mode),blob,textScore,colorScore};
    })
    .filter(x=>x.seg>0 || x.textScore>0 || words.some(w=>x.blob.includes(w)) || x.colorScore>12);
  if(tokens.length){
    const textFiltered=filtered.filter(x=>tokens.every(t=>x.blob.includes(t)) || tokens.some(t=>x.blob.includes(t)));
    if(textFiltered.length) filtered=textFiltered;
  }
  filtered.sort((a,b)=>(b.seg+b.textScore+b.colorScore)-(a.seg+a.textScore+a.colorScore));
  const limit = context==='create' ? (tokens.length?220:320) : (tokens.length?260:380);
  return filtered.slice(0, limit).map(x=>x.p);
}
function setupPhoneVisualSearch(context='create'){
  const prefix = context === 'products' ? 'prodVisual' : 'createVisual';
  const file=$('#'+prefix+'File'), preview=$('#'+prefix+'Preview'), status=$('#'+prefix+'Status'), results=$('#'+prefix+'Results');
  if(!file || file.dataset.visualReady==='1') return; file.dataset.visualReady='1';
  file.addEventListener('change',()=>{ const f=file.files?.[0]; if(!f) return; const url=URL.createObjectURL(f); preview.innerHTML=`<img src="${esc(url)}" alt="foto">`; status.textContent='Imagen cargada. Presiona el segmento donde quieres buscar.'; setTimeout(()=>URL.revokeObjectURL(url),10000); });
  setTimeout(()=>phoneVisualEnsurePersistentIndex(null, { indexMissing:false }).catch(()=>null), 450);
  $$(`[data-phone-visual-mode][data-prefix="${prefix}"]`).forEach(btn=>btn.onclick=async()=>{
    const f=file.files?.[0]; if(!f) return toast('warn','Primero sube o toma una foto.');
    const mode=btn.dataset.phoneVisualMode; const text=$('#'+prefix+'Text')?.value||'';
    status.textContent='Analizando imagen y comparando candidatos...'; results.innerHTML='<div class="phone-row">Buscando coincidencias...</div>';
    try{
      const q=await phoneVisualFeature(f); await phoneVisualEnsurePersistentIndex(status, { indexMissing:false }); const candidates=phoneVisualFilteredCandidates(mode,text,context,q);
      let done=0;
      const concurrency=(navigator.hardwareConcurrency||4)>=6?8:5;
      status.textContent=`Acelerador móvil: comparo ${candidates.length} candidatos prefiltrados...`;
      const scored=await phoneVisualMapLimit(candidates, concurrency, async(p)=>{
        const url=phoneVisualImageUrl(p); if(!url) return null;
        const feat=phoneVisualGetIndexedFeature(p) || await phoneVisualFeature(url);
        const visual=phoneVisualCompare(q,feat);
        const textScore=phoneVisualTextTokens(text).reduce((acc,t)=>acc+(phoneVisualBlob(p).includes(t)?18:0),0);
        const seg=phoneVisualSegmentScore(p,mode);
        const colorScore=phoneVisualColorPreScore(q,p);
        done++; if(done%40===0) status.textContent=`Comparando rápido ${done}/${candidates.length} productos...`;
        return {p,score:Math.max(0,Math.min(99,visual*.72+seg*.55+textScore+colorScore*.15))};
      });
      const top=scored.filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,24);
      status.textContent=`Listo: búsqueda en ${btn.textContent.trim()} · ${top.length} coincidencias.`;
      results.innerHTML=top.map(({p,score},idx)=>`<button class="phone-product-card" type="button" data-phone-visual-result="${idx}"><div class="phone-product-img">${phoneVisualImageUrl(p)?`<img src="${esc(phoneVisualImageUrl(p))}" loading="lazy">`:'📦'}</div><b>${esc(productName(p))}</b><small>${esc([p.category_name,p.subcategory_name,p.subsubcategory_name].filter(Boolean).join(' · '))}</small><span class="visual-score">${Math.round(score)}% parecido</span><small>${num(productStock(p))} pzs</small></button>`).join('') || '<div class="phone-row">Sin coincidencias.</div>';
      $$('[data-phone-visual-result]', results).forEach(el=>el.onclick=()=>{ const p=top[Number(el.dataset.phoneVisualResult)]?.p; if(!p) return; if(context==='create') openCreateProductModal(p); else openReadOnlyProductDetail(p); });
    }catch(err){ console.error(err); status.textContent='Error: '+(err.message||err); toast('error','No se pudo completar la búsqueda visual.'); }
  });
}

function renderProductsFast(){
  const f = state.productFilters;
  const cats = scopedCategories();
  const subs = scopedSubcategories(f);
  const subsubs = scopedSubsubcategories(f);
  const subsubsubs = scopedSubsubsubcategories(f);
  const subsubsubsubs = scopedSubsubsubsubcategories(f);
  $('#phonePosContent').innerHTML = `<section class="phone-card"><h2>Productos</h2><div class="phone-filter-grid">
    <input id="prodQ" value="${esc(f.q)}" placeholder="Nombre, SKU, descripcion">
    <select id="prodCat"><option value="">Todas las categorias</option>${cats.map(x=>`<option value="${esc(toId(x.id))}" ${f.categoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select>
    <select id="prodSubcat"><option value="">Primero categoria</option>${subs.map(x=>`<option value="${esc(toId(x.id))}" ${f.subcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select>
    <select id="prodSubsubcat"><option value="">Primero subcategoria</option>${subsubs.map(x=>`<option value="${esc(toId(x.id))}" ${f.subsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select>
    <select id="prodSubsubsubcat"><option value="">Primero nivel 3</option>${subsubsubs.map(x=>`<option value="${esc(toId(x.id))}" ${f.subsubsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select>
    <select id="prodSubsubsubsubcat"><option value="">Primero nivel 4</option>${subsubsubsubs.map(x=>`<option value="${esc(toId(x.id))}" ${f.subsubsubsubcategoryId===toId(x.id)?'selected':''}>${esc(catalogLabel(x))}</option>`).join('')}</select>
    <input id="prodBrand" value="${esc(f.brand)}" placeholder="Marca">
    <input id="prodSize" value="${esc(f.size)}" placeholder="Talla">
    <input id="stockMin" type="number" value="${esc(f.stockMin)}" placeholder="Stock min">
    <input id="stockMax" type="number" value="${esc(f.stockMax)}" placeholder="Stock max">
    <input id="priceMin" type="number" value="${esc(f.priceMin)}" placeholder="Precio min">
    <input id="priceMax" type="number" value="${esc(f.priceMax)}" placeholder="Precio max">
  </div>${phoneVisualSearchPanelHtml('products')}<div id="productsBox" class="phone-product-grid"></div></section>`;
  const reloadProducts = (delay=120)=>{
    clearTimeout(productPaintTimer);
    productPaintTimer = setTimeout(async()=>{
      await loadProducts(productViewApiFilters(), { ttl: 10000, limit: PHONE_PRODUCT_SEARCH_LIMIT });
      paintProductsFast();
    }, delay);
  };
  $('#prodQ').addEventListener('input', e=>{ f.q = e.target.value; reloadProducts(220); });
  $('#prodCat').addEventListener('change', e=>{ f.categoryId=e.target.value; f.subcategoryId=''; f.subsubcategoryId=''; f.subsubsubcategoryId=''; f.subsubsubsubcategoryId=''; renderProductsFast(); reloadProducts(20); });
  $('#prodSubcat').addEventListener('change', e=>{ f.subcategoryId=e.target.value; f.subsubcategoryId=''; f.subsubsubcategoryId=''; f.subsubsubsubcategoryId=''; renderProductsFast(); reloadProducts(20); });
  $('#prodSubsubcat').addEventListener('change', e=>{ f.subsubcategoryId=e.target.value; f.subsubsubcategoryId=''; f.subsubsubsubcategoryId=''; renderProductsFast(); reloadProducts(20); });
  $('#prodSubsubsubcat').addEventListener('change', e=>{ f.subsubsubcategoryId=e.target.value; f.subsubsubsubcategoryId=''; renderProductsFast(); reloadProducts(20); });
  $('#prodSubsubsubsubcat').addEventListener('change', e=>{ f.subsubsubsubcategoryId=e.target.value; reloadProducts(20); });
  ['prodBrand','prodSize','stockMin','stockMax','priceMin','priceMax'].forEach(id=>$('#'+id).addEventListener('input', e=>{
    const key = ({prodBrand:'brand', prodSize:'size', stockMin:'stockMin', stockMax:'stockMax', priceMin:'priceMin', priceMax:'priceMax'})[id];
    f[key]=e.target.value;
    reloadProducts(160);
  }));
  setupPhoneVisualSearch('products');
  paintProductsFast();
}

function paintProductsFast(){
  const f = state.productFilters;
  const q = normalizeText(f.q);
  const brand = normalizeText(f.brand);
  const size = normalizeText(f.size);
  const smin = f.stockMin === '' ? -Infinity : Number(f.stockMin || 0);
  const smax = f.stockMax === '' ? Infinity : Number(f.stockMax || 0);
  const pmin = f.priceMin === '' ? -Infinity : Number(f.priceMin || 0);
  const pmax = f.priceMax === '' ? Infinity : Number(f.priceMax || 0);
  const rows = groupProducts().filter(p=>{
    const text = mobileProductSearchBlob(p);
    const brandText = normalizeText(p.brand_name || p.brand || '');
    const sizeText = normalizeText((p.variations || []).map(v=>[v.size_name, v.size, v.talla, v.sub_size_name, v.subsize].filter(Boolean).join(' ')).join(' '));
    const st = productStock(p);
    const pr = productPrice(p);
    return (!q || text.includes(q))
      && (!f.categoryId || toId(p.category_id) === f.categoryId)
      && (!f.subcategoryId || toId(p.subcategory_id) === f.subcategoryId)
      && (!f.subsubcategoryId || toId(p.subsubcategory_id) === f.subsubcategoryId)
      && (!f.subsubsubcategoryId || toId(p.subsubsubcategory_id) === f.subsubsubcategoryId)
      && (!f.subsubsubsubcategoryId || toId(p.subsubsubsubcategory_id) === f.subsubsubsubcategoryId)
      && (!brand || brandText.includes(brand) || text.includes(brand))
      && (!size || sizeText.includes(size) || text.includes(size))
      && st >= smin && st <= smax && pr >= pmin && pr <= pmax;
  }).sort((a,b)=>productStock(b) - productStock(a)).slice(0, 220);
  $('#productsBox').innerHTML = rows.map((p,i)=>createProductCard(p, i)).join('') || '<div class="phone-row">Sin productos</div>';
  optimizePhoneImages($('#productsBox'));
  $$('.phone-product-card', $('#productsBox')).forEach((b,i)=>b.onclick=()=>openReadOnlyProductDetail(rows[i]));
}

function renderProducts(){
  $('#phonePosContent').innerHTML = `<section class="phone-card"><h2>Productos</h2><div class="phone-filter-grid"><input id="prodQ" placeholder="Nombre, SKU, descripción"><input id="prodCat" placeholder="Categoría"><input id="prodBrand" placeholder="Marca"><input id="prodSize" placeholder="Talla"><input id="stockMin" type="number" placeholder="Stock min"><input id="stockMax" type="number" placeholder="Stock max"><input id="priceMin" type="number" placeholder="Precio min"><input id="priceMax" type="number" placeholder="Precio max"></div>${phoneVisualSearchPanelHtml('products')}<div id="productsBox" class="phone-product-grid"></div></section>`;
  ['prodQ','prodCat','prodBrand','prodSize','stockMin','stockMax','priceMin','priceMax'].forEach(id=>$('#'+id).addEventListener('input', ()=>{ clearTimeout(productPaintTimer); productPaintTimer = setTimeout(paintProducts, 90); }));
  setupPhoneVisualSearch('products');
  paintProducts();
}

function mobileProductSearchBlob(p={}){
  const vars = p.variations || p.variants || [];
  return normalizeText([
    productName(p), productSku(p), p.description, p.category_name, p.subcategory_name,
    p.subsubcategory_name, p.subsubsubcategory_name, p.brand_name, p.color_name,
    vars.map(v=>[v.sku, v.size_name, v.size, v.talla, v.sub_size_name, v.color_name, v.color].filter(Boolean).join(' ')).join(' ')
  ].filter(Boolean).join(' '));
}

function paintProducts(){
  const q = normalizeText($('#prodQ').value);
  const cat = normalizeText($('#prodCat').value);
  const brand = normalizeText($('#prodBrand').value);
  const size = normalizeText($('#prodSize').value);
  const smin = $('#stockMin').value === '' ? -Infinity : Number($('#stockMin').value || 0);
  const smax = $('#stockMax').value === '' ? Infinity : Number($('#stockMax').value || 0);
  const pmin = $('#priceMin').value === '' ? -Infinity : Number($('#priceMin').value || 0);
  const pmax = $('#priceMax').value === '' ? Infinity : Number($('#priceMax').value || 0);
  const rows = groupProducts().filter(p=>{
    const text = mobileProductSearchBlob(p);
    const catText = normalizeText([p.category_name, p.subcategory_name, p.subsubcategory_name, p.subsubsubcategory_name].filter(Boolean).join(' '));
    const brandText = normalizeText(p.brand_name || p.brand || '');
    const sizeText = normalizeText((p.variations || []).map(v=>[v.size_name, v.size, v.talla, v.sub_size_name, v.subsize].filter(Boolean).join(' ')).join(' '));
    const st = productStock(p);
    const pr = productPrice(p);
    return (!q || text.includes(q))
      && (!cat || catText.includes(cat) || text.includes(cat))
      && (!brand || brandText.includes(brand) || text.includes(brand))
      && (!size || sizeText.includes(size) || text.includes(size))
      && st >= smin && st <= smax && pr >= pmin && pr <= pmax;
  }).sort((a,b)=>productStock(b) - productStock(a)).slice(0, 500);
  $('#productsBox').innerHTML = rows.map((p,i)=>createProductCard(p, i)).join('') || '<div class="phone-row">Sin productos</div>';
  optimizePhoneImages($('#productsBox'));
  $$('.phone-product-card').forEach((b,i)=>b.onclick=()=>openReadOnlyProductDetail(rows[i]));
}

function stockLevel(st){ return st <= 2 ? 'low' : st <= 10 ? 'mid' : 'high'; }

function openReadOnlyProductDetail(p){
  const modal = document.createElement('div');
  modal.className = 'phone-modal show';
  const vars = p.variations || [];
  const wholesale = productWholesalePrice(p);
  modal.innerHTML = `<div class="phone-modal-panel"><button class="phone-modal-close">×</button><h2>${esc(productName(p))}</h2>${productDetailHtml(p)}
  <div class="phone-readonly-product-meta">${productSizePiecesHtml(p)}${wholesale>0 ? `<div class="phone-wholesale-chip inline">Mayoreo ${money(wholesale)}</div>` : ''}</div>
  <h3>Editar esenciales</h3><div class="phone-filter-grid"><input id="editQty" type="number" placeholder="Piezas" value="${productStock(p)}"><input id="editPrice" type="number" step="0.01" placeholder="Precio" value="${productPrice(p)}"></div><div class="phone-list">${vars.map(v=>`<div class="phone-row phone-product-var-row"><b>${esc(productVariantLabel(v))}</b><small>${esc(v.sku || '')} · ${num(v.stock || v.qty || 0)} pzs · ${money(v.price || productPrice(p))}${Number(v.wholesale_price||0)>0 ? ` · Mayoreo ${money(v.wholesale_price)}` : ''}</small></div>`).join('') || '<div class="phone-row">Sin variaciones</div>'}</div><button class="btn wide" id="saveProductEssentials">Guardar esenciales</button></div>`;
  document.body.appendChild(modal);
  modal.querySelector('.phone-modal-close').onclick = ()=>modal.remove();
  modal.onclick = e=>{ if(e.target === modal) modal.remove(); };
  modal.querySelector('#saveProductEssentials').onclick = async()=>{
    const payload = { stock: modal.querySelector('#editQty').value, price: modal.querySelector('#editPrice').value };
    try{ await apiPost(`/products/${p.id}/quick-update`, payload); clearPhoneApiCache('/products'); mobileGroupedProductsCache = null; toast('success','Producto actualizado'); }catch{ toast('error','No se pudo actualizar en API'); }
  };
}

async function init(){
  await Promise.all([loadOrders(), loadProducts(), loadCatalogs()]);
  inferClients();
  render();
}

init();

function closePhoneVisualSelects(ev){ if(!ev.target?.closest?.('[data-visual-select-box]')) $$('[data-visual-select-box].open').forEach(x=>x.classList.remove('open')); }
document.addEventListener('click', closePhoneVisualSelects);
