import { apiGet } from './api.js';
import { $, $$, phoneShell, bottomNav, wireGlobalSearch, esc, toast, money, num, productName, productSku, productStock, productImages, productPrice, apiGetFast, optimizePhoneImages } from './phone-common.js';

let products = [];
let filteredProducts = [];
let catalogData = { categories: [], subcategories: [], subsubcategories: [] };
const state = { q: '', color: '', category: '', subcategory: '', subsubcategory: '', minPrice: '', maxPrice: '' };
const RENDER_BATCH = 80;
let renderCursor = 0;
let currentRenderList = [];
let filterTimer = null;

$('#phoneApp').innerHTML = `${phoneShell('Galería móvil','Productos por stock')}
<main class="phone-main">
  <section class="phone-card phone-gallery-filter-card">
    <h2>Galería de productos</h2>
    <p class="muted">Productos ordenados por stock.</p>
    <div class="phone-gallery-filters">
      <input id="galleryFilter" placeholder="Filtrar nombre, SKU, color o categoría">
      <select id="galleryCategory"><option value="">Todas las categorías</option></select>
      <select id="gallerySubcategory"><option value="">Primero elige categoría</option></select>
      <select id="gallerySubsubcategory"><option value="">Primero elige subcategoría</option></select>
      <select id="galleryColor"><option value="">Todos los colores</option></select>
      <input id="galleryMinPrice" type="number" min="0" step="0.01" placeholder="Precio min">
      <input id="galleryMaxPrice" type="number" min="0" step="0.01" placeholder="Precio max">
      <button class="btn" id="reloadGallery">Cargar</button>
    </div>
  </section>
  <section id="galleryGrid" class="phone-gallery-grid"></section>
</main>${bottomNav()}`;

wireGlobalSearch(r=>{ if(r?.type==='Producto') renderDetail(r.item); });

function normalizeProductDetailPayload(payload, fallback={}){
  const data = payload?.data ?? payload ?? {};
  if(data.product){
    const base = { ...fallback, ...data.product };
    const variations = Array.isArray(data.variations) ? data.variations : [];
    const images = Array.isArray(data.images) ? data.images : [];
    return {
      ...base,
      id: base.id || fallback.id || fallback.product_id,
      product_id: base.id || fallback.product_id || fallback.id,
      thumbnail: base.thumbnail || fallback.thumbnail || images[0]?.image_url || images[0]?.url || images[0]?.path,
      images: images.map(x=>x.image_url || x.url || x.path || x.src).filter(Boolean),
      variations: variations.map(v=>({
        ...v,
        stock: v.stock ?? v.qty ?? v.quantity ?? 0,
        qty: v.qty ?? v.stock ?? v.quantity ?? 0,
        size: v.size || v.talla || v.size_name || v.sub_size_name || v.name,
        color: v.color || v.color_name || v.color_code || '',
        color_hex: v.color_hex || v.hex_value || v.color_code || '',
        price: v.price ?? base.base_price ?? fallback.price ?? 0
      }))
    };
  }
  return groupOne(data || fallback);
}

function groupProducts(rows=[]){
  const map = new Map();
  for(const r of rows){
    const id = r.product_id ?? r.id;
    if(!id) continue;
    if(!map.has(String(id))){
      map.set(String(id), {
        ...r,
        id,
        product_id:id,
        sku: r.sku_base || r.base_sku || '',
        thumbnail: r.thumbnail || r.image_url || r.image || '',
        images: [r.thumbnail || r.image_url || r.image].filter(Boolean),
        variations: [],
        total_stock: 0,
        min_price: Number(r.price ?? r.base_price ?? 0) || 0
      });
    }
    const p = map.get(String(id));
    const qty = Number(r.qty ?? r.stock ?? r.quantity ?? 0) || 0;
    const price = Number(r.price ?? r.base_price ?? 0) || 0;
    if(r.variation_id || r.sku || r.size_name || r.color_name){
      p.variations.push({
        id: r.variation_id,
        sku: r.sku || '',
        size: r.size_name || r.sub_size_name || r.talla || r.size || '',
        sub_size: r.sub_size_name || '',
        color: r.color_name || r.color || '',
        color_hex: r.color_hex || r.color_code || '',
        qty,
        stock: qty,
        price
      });
    }
    p.total_stock += qty;
    p.color_name = [...new Set([p.color_name, r.color_name || r.color].filter(Boolean))].join(' · ');
    p.stock_total = p.total_stock;
    p.stock = p.total_stock;
    if(!p.min_price || (price && price < p.min_price)) p.min_price = price;
    if(!p.price || (price && price < Number(p.price||0))) p.price = price;
  }
  return [...map.values()].map(groupOne);
}

function groupOne(p={}){
  const vars = Array.isArray(p.variations || p.variants) ? (p.variations || p.variants) : [];
  const total = vars.length ? vars.reduce((a,v)=>a+Number(v.qty ?? v.stock ?? v.quantity ?? 0),0) : Number(p.total_stock ?? p.stock_total ?? p.stock ?? p.qty ?? 0);
  const prices = vars.map(v=>Number(v.price||0)).filter(Boolean);
  return {
    ...p,
    id: p.id || p.product_id,
    product_id: p.product_id || p.id,
    variations: vars,
    total_stock: total,
    stock_total: total,
    stock: total,
    price: Number(p.min_price || p.price || p.base_price || (prices.length ? Math.min(...prices) : 0) || 0)
  };
}

function variationName(v){
  return [v.size || v.talla || v.size_name, v.sub_size || v.sub_size_name, v.color || v.color_name].filter(Boolean).join(' · ') || v.sku || 'Variación';
}

function galleryDetailHtml(p={}){
  p = groupOne(p);
  const imgs = productImages(p);
  const vars = p.variations || [];
  const soldScore = Math.min(5, Math.max(1, Math.ceil((Number(p.sold_count||p.sales||0)+1)/3)));
  return `<details class="phone-detail-card gallery-product-detail" open>
    <summary>
      <div>${imgs[0]?`<img src="${esc(imgs[0])}" loading="lazy" decoding="async">`:'<span class="phone-photo-empty">📦</span>'}</div>
      <div><b>${esc(productName(p))}</b><small>SKU base: ${esc(productSku(p)||'N/A')}</small><span class="stars">${'★'.repeat(soldScore)}${'☆'.repeat(5-soldScore)}</span></div>
    </summary>
    <div class="phone-detail-body">
      <p>${esc(p.description || p.short_description || p.notes || 'Sin descripción registrada.')}</p>
      <div class="phone-kv"><b>Stock total</b><span>${num(productStock(p))} pzs</span></div>
      <div class="phone-kv"><b>Precio desde</b><span>${money(productPrice(p))}</span></div>
      <div class="phone-kv"><b>Última vez producido</b><span>${esc(p.last_produced_at || p.last_production || 'Sin registro')}</span></div>
      <h3>Variaciones y cantidad</h3>
      <div class="phone-variation-list">${vars.length ? vars.map(v=>{
        const pieces = [];
        const size = [v.size || v.talla || v.size_name, v.sub_size || v.sub_size_name].filter(Boolean).join(' · ');
        if(size) pieces.push(`Talla: ${size}`);
        const colorText = v.color || v.color_name || '';
        if(colorText) pieces.push(`Color: ${colorText}`);
        return `<div class="phone-variation-row">
          <div class="phone-variation-head">
            <b>${esc(variationName(v))}</b>
            <small>${esc(v.sku ? `SKU: ${v.sku}` : 'Sin SKU')}</small>
            ${pieces.length ? `<small>${esc(pieces.join(' · '))}</small>` : ''}
          </div>
          <div class="phone-variation-badges">
            ${v.color_hex ? `<span class="phone-variation-color"><i style="background:${esc(v.color_hex)}"></i>${esc(colorText || v.color_hex)}</span>` : ''}
            <strong>Cantidad: ${num(v.qty ?? v.stock ?? 0)} pzs</strong>
            <span class="phone-price-badge">Precio: ${money(v.price || productPrice(p))}</span>
          </div>
        </div>`;
      }).join('') : '<div class="phone-row">Sin variaciones registradas</div>'}</div>
    </div>
  </details>`;
}


function plain(v){ return String(v ?? '').trim(); }
function lower(v){ return plain(v).toLowerCase(); }
function sameId(a,b){ return String(a ?? '') === String(b ?? ''); }
function getCategory(p){ return p.category || p.category_name || p.categoria || p.department || ''; }
function getSubcategory(p){ return p.subcategory || p.subcategory_name || p.subcategoria || p.line || ''; }
function getSubsubcategory(p){ return p.subsubcategory || p.subsubcategory_name || p.subsubcategoria || p.subline || ''; }
function getCategoryId(p){ return p.category_id ?? p.categoryId ?? p.id_category ?? ''; }
function getSubcategoryId(p){ return p.subcategory_id ?? p.subcategoryId ?? p.id_subcategory ?? ''; }
function getSubsubcategoryId(p){ return p.subsubcategory_id ?? p.subsubcategoryId ?? p.id_subsubcategory ?? ''; }
function catalogName(list, id, fallback=''){
  const found = (list || []).find(x => sameId(x.id, id));
  return found?.name || fallback || '';
}
function getColor(p){ return p.color_es || p.color_spanish || p.color_name_es || p.color || p.color_name || p.hex_name || ((p.variations||[]).map(v=>v.color||v.color_name).filter(Boolean).join(' · ')) || ''; }
function getSearchBlob(p){
  const vars = Array.isArray(p.variations || p.variants) ? (p.variations || p.variants) : [];
  const cat = catalogName(catalogData.categories, getCategoryId(p), getCategory(p));
  const sub = catalogName(catalogData.subcategories, getSubcategoryId(p), getSubcategory(p));
  const subsub = catalogName(catalogData.subsubcategories, getSubsubcategoryId(p), getSubsubcategory(p));
  return `${productName(p)} ${productSku(p)} ${cat} ${sub} ${subsub} ${p.subsubsubcategory||p.subsubsubcategory_name||''} ${getColor(p)} ${p.color_hex||''} ${vars.map(v=>`${v.sku||''} ${v.size||v.talla||''} ${v.color||''}`).join(' ')}`.toLowerCase();
}
function level(p){ const s=productStock(p); return s>=20?'high':s>=6?'mid':'low'; }

function fillSelectOptions(selector, placeholder, values, selected=''){
  const el = $(selector);
  if(!el) return;
  const clean = [...new Set((values || []).map(v=>plain(v)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  el.innerHTML = `<option value="">${esc(placeholder)}</option>` + clean.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
  if(selected && clean.some(x=>lower(x) === lower(selected))){
    el.value = clean.find(x=>lower(x) === lower(selected));
  }
}

function fillCatalogSelect(selector, placeholder, rows=[], selected=''){
  const el = $(selector);
  if(!el) return;
  const clean = (rows || [])
    .filter(x => x && x.id != null && plain(x.name))
    .slice()
    .sort((a,b)=>plain(a.name).localeCompare(plain(b.name),'es'));
  el.innerHTML = `<option value="">${esc(placeholder)}</option>` + clean.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  if(selected && clean.some(x=>sameId(x.id, selected))) el.value = String(selected);
}

function buildFallbackCatalogsFromProducts(){
  const catMap = new Map();
  const subMap = new Map();
  const subsubMap = new Map();
  for(const p of products){
    const cid = getCategoryId(p) || getCategory(p);
    const sid = getSubcategoryId(p) || getSubcategory(p);
    const ssid = getSubsubcategoryId(p) || getSubsubcategory(p);
    if(cid && getCategory(p)) catMap.set(String(cid), { id: cid, name: getCategory(p) });
    if(sid && getSubcategory(p)) subMap.set(String(sid), { id: sid, name: getSubcategory(p), category_id: cid || null });
    if(ssid && getSubsubcategory(p)) subsubMap.set(String(ssid), { id: ssid, name: getSubsubcategory(p), subcategory_id: sid || null });
  }
  if(!catalogData.categories?.length) catalogData.categories = [...catMap.values()];
  if(!catalogData.subcategories?.length) catalogData.subcategories = [...subMap.values()];
  if(!catalogData.subsubcategories?.length) catalogData.subsubcategories = [...subsubMap.values()];
}

async function loadCatalogs(){
  try{
    const res = await apiGetFast('/catalogs', { ttl: 120000 });
    const data = res.data || res || {};
    catalogData = {
      categories: Array.isArray(data.categories) ? data.categories : [],
      subcategories: Array.isArray(data.subcategories) ? data.subcategories : [],
      subsubcategories: Array.isArray(data.subsubcategories) ? data.subsubcategories : []
    };
  }catch(_){
    catalogData = { categories: [], subcategories: [], subsubcategories: [] };
  }
}

function productMatchesCatalogSelection(p){
  if(state.category){
    const pid = getCategoryId(p);
    const selectedName = catalogName(catalogData.categories, state.category, '');
    if(pid ? !sameId(pid, state.category) : lower(getCategory(p)) !== lower(selectedName)) return false;
  }
  if(state.subcategory){
    const pid = getSubcategoryId(p);
    const selectedName = catalogName(catalogData.subcategories, state.subcategory, '');
    if(pid ? !sameId(pid, state.subcategory) : lower(getSubcategory(p)) !== lower(selectedName)) return false;
  }
  if(state.subsubcategory){
    const pid = getSubsubcategoryId(p);
    const selectedName = catalogName(catalogData.subsubcategories, state.subsubcategory, '');
    if(pid ? !sameId(pid, state.subsubcategory) : lower(getSubsubcategory(p)) !== lower(selectedName)) return false;
  }
  return true;
}

function fillFilters({ keep=false }={}){
  buildFallbackCatalogsFromProducts();
  fillCatalogSelect('#galleryCategory', 'Todas las categorías', catalogData.categories, keep ? $('#galleryCategory')?.value : '');
  fillDependentFilters();

  const colors = [...new Set(products.flatMap(p=>{
    const vs=(p.variations||[]).map(v=>v.color||v.color_name).filter(Boolean);
    return vs.length?vs:[getColor(p)].filter(Boolean);
  }))].sort((a,b)=>a.localeCompare(b,'es'));
  fillSelectOptions('#galleryColor', 'Todos los colores', colors, keep ? $('#galleryColor')?.value : '');
}

function fillDependentFilters(){
  const categorySelected = !!state.category;
  const subcats = categorySelected
    ? (catalogData.subcategories || []).filter(x => sameId(x.category_id, state.category))
    : [];
  fillCatalogSelect('#gallerySubcategory', categorySelected ? 'Todas las subcategorías' : 'Primero elige categoría', subcats, $('#gallerySubcategory')?.value || '');

  const subcatSelected = !!state.subcategory;
  const subsubs = (categorySelected && subcatSelected)
    ? (catalogData.subsubcategories || []).filter(x => sameId(x.subcategory_id, state.subcategory))
    : [];
  fillCatalogSelect('#gallerySubsubcategory', subcatSelected ? 'Todas las subsubcategorías' : 'Primero elige subcategoría', subsubs, $('#gallerySubsubcategory')?.value || '');
}

function card(p){
  const imgs=productImages(p);
  const color = getColor(p);
  const cat = getCategory(p);
  const subcat = getSubcategory(p);
  const subsub = getSubsubcategory(p);
  return `<article class="phone-product-card stock-${level(p)}" data-id="${esc(p.id)}">
    <div class="phone-product-main">
      <div class="phone-product-img">${imgs[0]?`<img src="${esc(imgs[0])}" loading="lazy" decoding="async">`:'📦'}</div>
      <div class="phone-product-info">
        <b>${esc(productName(p))}</b>
        <small>${esc(productSku(p)||'PRODUCTO')}</small>
        <small>${esc([cat,subcat,subsub,color].filter(Boolean).join(' · '))}</small>
        <small>${num((p.variations||[]).length)} variaciones</small>
        <div class="phone-card-foot"><span>${num(productStock(p))} pzs</span><span>${money(productPrice(p))}</span></div>
      </div>
    </div>
    <div class="phone-actions-row hidden"><button class="btn share">Compartir</button><button class="btn ghost detail">Detalles</button></div>
    <div class="phone-detail-slot"></div>
  </article>`;
}

function applyFilters(){
  const min = state.minPrice === '' ? null : Number(state.minPrice);
  const max = state.maxPrice === '' ? null : Number(state.maxPrice);
  filteredProducts = products.filter(p=>{
    const price = Number(productPrice(p) || 0);
    if(state.q && !getSearchBlob(p).includes(state.q)) return false;
    if(!productMatchesCatalogSelection(p)) return false;
    if(state.color && !((p.variations||[]).some(v=>lower(v.color||v.color_name) === state.color) || lower(getColor(p)) === state.color)) return false;
    if(min !== null && price < min) return false;
    if(max !== null && price > max) return false;
    return true;
  });
  render(filteredProducts);
}

function render(list=filteredProducts){
  currentRenderList = Array.isArray(list) ? list : [];
  renderCursor = 0;
  const grid = $('#galleryGrid');
  if(!currentRenderList.length){
    grid.innerHTML = '<div class="phone-card">Sin productos</div>';
    return;
  }
  grid.innerHTML = '';
  appendGalleryBatch();
}

function appendGalleryBatch(){
  const grid = $('#galleryGrid');
  if(!grid) return;
  const start = renderCursor;
  const end = Math.min(start + RENDER_BATCH, currentRenderList.length);
  const html = currentRenderList.slice(start, end).map(card).join('');
  grid.insertAdjacentHTML('beforeend', html);
  renderCursor = end;
  wireCards(grid, start);
  optimizePhoneImages(grid);
  let more = $('#galleryLoadMore');
  if(more) more.remove();
  if(renderCursor < currentRenderList.length){
    more = document.createElement('button');
    more.id = 'galleryLoadMore';
    more.className = 'btn wide phone-load-more';
    more.type = 'button';
    more.textContent = `Cargar más (${renderCursor}/${currentRenderList.length})`;
    more.onclick = appendGalleryBatch;
    grid.insertAdjacentElement('afterend', more);
  }
}

function closeDetailsExcept(current){
  $$('.phone-product-card.expanded').forEach(card=>{
    if(card !== current){
      card.classList.remove('expanded');
      const row = $('.phone-actions-row', card); if(row) row.classList.add('hidden');
      const slot = $('.phone-detail-slot', card); if(slot) slot.innerHTML = '';
    }
  });
}

function wireCards(root=document){
  $$('.phone-product-card:not([data-wired="1"])', root).forEach(el=>{
    el.dataset.wired = '1';
    const p=products.find(x=>String(x.id)===String(el.dataset.id));
    el.onclick=e=>{
      if(e.target.closest('button') || e.target.closest('.phone-detail-slot')) return;
      const actions = $('.phone-actions-row',el);
      actions.classList.toggle('hidden');
      if(actions.classList.contains('hidden')){
        el.classList.remove('expanded');
        $('.phone-detail-slot',el).innerHTML='';
      } else {
        closeDetailsExcept(el);
      }
    };
    $('.detail',el).onclick=()=>renderDetail(p,el);
    $('.share',el).onclick=()=>shareProduct(p);
  });
}

async function renderDetail(p, el){
  try{ if(p?.id) p=normalizeProductDetailPayload(await apiGetFast(`/products/${p.id}`, { ttl: 60000 }), p); }catch{ p=groupOne(p); }
  const html=galleryDetailHtml(p);
  if(el){
    closeDetailsExcept(el);
    el.classList.add('expanded');
    $('.phone-actions-row',el).classList.remove('hidden');
    $('.phone-detail-slot',el).innerHTML=html;
    setTimeout(()=>el.scrollIntoView({behavior:'smooth', block:'nearest'}), 20);
  } else {
    localStorage.setItem('PHONE_LAST_PICK',JSON.stringify(p));
    location.href='phone-scanner.html?tab=detalles';
  }
}

function fileNameFromImageUrl(url, name, index){
  let ext = 'jpg';
  try{
    const path = new URL(url, window.location.href).pathname;
    const found = path.split('/').pop()?.split('.').pop()?.toLowerCase();
    if(found && /^[a-z0-9]{2,5}$/.test(found)) ext = found === 'jpeg' ? 'jpg' : found;
  }catch(_){}
  const cleanName = String(name || 'producto').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,55) || 'producto';
  return `${cleanName}-${index + 1}.${ext}`;
}

async function imagesToShareFiles(imgs, name){
  const files = [];
  for(let i = 0; i < imgs.length; i++){
    const url = imgs[i];
    try{
      const res = await fetch(url, { cache: 'no-store' });
      if(!res.ok) continue;
      const blob = await res.blob();
      if(!blob.type.startsWith('image/')) continue;
      files.push(new File([blob], fileNameFromImageUrl(url, name, i), { type: blob.type || 'image/jpeg' }));
    }catch(_){}
  }
  return files;
}

function showImageShareFallback(p, imgs, text){
  let panel = $('#galleryShareFallback');
  if(!panel){
    panel = document.createElement('div');
    panel.id = 'galleryShareFallback';
    panel.className = 'gallery-share-fallback';
    document.body.appendChild(panel);
  }
  panel.innerHTML = `<div class="gallery-share-box">
    <button class="gallery-share-close" type="button">×</button>
    <h3>Imágenes de ${esc(productName(p))}</h3>
    <p>Copia o abre las imágenes para compartirlas. Se cargaron ${num(imgs.length)} imágenes del producto.</p>
    <button class="btn gallery-copy-images" type="button">Copiar texto y links</button>
    <div class="gallery-share-images">${imgs.map((src,i)=>`<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" loading="lazy" decoding="async"><span>Imagen ${i+1}</span></a>`).join('')}</div>
  </div>`;
  panel.classList.add('show');
  $('.gallery-share-close', panel).onclick = () => panel.classList.remove('show');
  $('.gallery-copy-images', panel).onclick = async () => {
    try{ await navigator.clipboard.writeText(`${text}\n\n${imgs.join('\n')}`); toast('success','Texto y links copiados'); }catch(e){ toast('error', e.message); }
  };
}

async function shareProduct(p){
  try{
    if(p?.id) p = normalizeProductDetailPayload(await apiGetFast(`/products/${p.id}`, { ttl: 60000 }), p);
  }catch(_){ p = groupOne(p); }

  const imgs = productImages(p);
  const text = `${productName(p)}\nSKU: ${productSku(p)||'N/A'}\nStock: ${productStock(p)} pzs`;

  try{
    if(!imgs.length){
      if(navigator.share) await navigator.share({ title: productName(p), text });
      else await navigator.clipboard.writeText(text);
      toast('success','Producto listo para compartir');
      return;
    }

    const files = await imagesToShareFiles(imgs, productName(p));
    if(files.length && navigator.canShare?.({ files }) && navigator.share){
      await navigator.share({ title: productName(p), text, files });
      toast('success',`Compartiendo ${num(files.length)} imágenes del producto`);
      return;
    }

    if(navigator.share){
      await navigator.share({ title: productName(p), text: `${text}\n\nImágenes:\n${imgs.join('\n')}` });
      toast('success','Links de imágenes listos para compartir');
      return;
    }

    showImageShareFallback(p, imgs, text);
  }catch(e){
    if(String(e?.name || '').toLowerCase().includes('abort')) return;
    showImageShareFallback(p, imgs, text);
  }
}

function buildProductsQuery(){
  const params = new URLSearchParams();
  params.set('page','1');
  params.set('limit','10000');
  params.set('sort','stock_desc');
  if(state.q) params.set('search', state.q);
  if(state.category) params.set('category_id', state.category);
  if(state.subcategory) params.set('subcategory_id', state.subcategory);
  if(state.subsubcategory) params.set('subsubcategory_id', state.subsubcategory);
  if(state.minPrice !== '') params.set('min_price', state.minPrice);
  if(state.maxPrice !== '') params.set('max_price', state.maxPrice);
  return params.toString();
}

function readFilterStateFromDom(){
  state.q = ($('#galleryFilter')?.value || '').toLowerCase().trim();
  state.category = ($('#galleryCategory')?.value || '').trim();
  state.subcategory = ($('#gallerySubcategory')?.value || '').trim();
  state.subsubcategory = ($('#gallerySubsubcategory')?.value || '').trim();
  state.color = ($('#galleryColor')?.value || '').toLowerCase().trim();
  state.minPrice = $('#galleryMinPrice')?.value || '';
  state.maxPrice = $('#galleryMaxPrice')?.value || '';
}

async function loadProductsFromServer({ keepFilters=true }={}){
  $('#galleryGrid').innerHTML='<div class="phone-card">Cargando productos...</div>';
  try{
    const res = await apiGetFast(`/products?${buildProductsQuery()}`, { ttl: 30000 });
    const data = res.data || res;
    const raw = (data.items || data.products || data.rows || data.data || data || []);
    products = groupProducts(raw).sort((a,b)=>productStock(b)-productStock(a));
    fillFilters({ keep: keepFilters });
    applyFilters();
  }catch(e){
    $('#galleryGrid').innerHTML=`<div class="phone-card">Error: ${esc(e.message)}</div>`;
  }
}

async function load(){
  $('#galleryGrid').innerHTML='<div class="phone-card">Cargando productos...</div>';
  try{
    await loadCatalogs();
    fillFilters({ keep:true });
    await loadProductsFromServer({ keepFilters:true });
  }catch(e){ $('#galleryGrid').innerHTML=`<div class="phone-card">Error: ${esc(e.message)}</div>`; }
}

let searchTimer = null;
$('#reloadGallery').onclick=()=>{ readFilterStateFromDom(); loadProductsFromServer({ keepFilters:true }); };
$('#galleryFilter').addEventListener('input',e=>{
  state.q = e.target.value.toLowerCase().trim();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(()=>applyFilters(), 120);
});
$('#galleryCategory').addEventListener('change',async e=>{
  state.category = e.target.value.trim();
  state.subcategory = '';
  state.subsubcategory = '';
  $('#gallerySubcategory').value = '';
  $('#gallerySubsubcategory').value = '';
  fillDependentFilters();
  await loadProductsFromServer({ keepFilters:true });
});
$('#gallerySubcategory').addEventListener('change',async e=>{
  state.subcategory = e.target.value.trim();
  state.subsubcategory = '';
  $('#gallerySubsubcategory').value = '';
  fillDependentFilters();
  await loadProductsFromServer({ keepFilters:true });
});
$('#gallerySubsubcategory').addEventListener('change',async e=>{
  state.subsubcategory = e.target.value.trim();
  await loadProductsFromServer({ keepFilters:true });
});
$('#galleryColor').addEventListener('change',e=>{ state.color = e.target.value.toLowerCase().trim(); applyFilters(); });
$('#galleryMinPrice').addEventListener('input',e=>{ state.minPrice = e.target.value; clearTimeout(filterTimer); filterTimer=setTimeout(()=>applyFilters(),120); });
$('#galleryMaxPrice').addEventListener('input',e=>{ state.maxPrice = e.target.value; clearTimeout(filterTimer); filterTimer=setTimeout(()=>applyFilters(),120); });
load();
