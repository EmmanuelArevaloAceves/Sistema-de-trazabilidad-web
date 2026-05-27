import { apiGet, apiPatch, apiPost, apiDelete, UPLOAD_BASE, getUploadUrl } from './api.js';

const $ = (s) => document.querySelector(s);
let catalogs = {};
let detail = { product: {}, variations: [], images: [] };
const id = new URLSearchParams(location.search).get('id');

function toast(type, msg) {
  const box = $('#toastContainer');
  if (!box) return alert(msg);
  const b = document.createElement('div');
  b.className = `toast ${type}`;
  b.textContent = (type === 'success' ? 'Exitosamente: ' : type === 'error' ? 'Error: ' : 'Aviso: ') + msg;
  box.appendChild(b);
  setTimeout(() => b.remove(), 3500);
}

function esc(value = '') {
  return String(value ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
}

function normList(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

function normalizeCatalogs(raw = {}) {
  const data = raw.data || raw;
  return {
    categories: normList(data.categories),
    subcategories: normList(data.subcategories),
    subsubcategories: normList(data.subsubcategories),
    subsubsubcategories: normList(data.subsubsubcategories),
    subsubsubsubcategories: normList(data.subsubsubsubcategories),
    colors: normList(data.colors),
    sizeTags: normList(data.sizeTags || data.size_tags),
    sizes: normList(data.sizes),
    subSizes: normList(data.subSizes || data.sub_sizes),
    categorySizeRules: normList(data.categorySizeRules || data.category_size_rules)
  };
}

function find(arr, idValue) {
  return (arr || []).find(x => Number(x.id) === Number(idValue));
}
function subs(cat) {
  return (catalogs.subcategories || []).filter(s => !cat || Number(s.category_id) === Number(cat));
}
function subsubs(sub) {
  return (catalogs.subsubcategories || []).filter(s => !sub || Number(s.subcategory_id) === Number(sub));
}
function subsubsubs(subsub) {
  return (catalogs.subsubsubcategories || []).filter(s => !subsub || Number(s.subsubcategory_id) === Number(subsub));
}
function subsubsubsubs(subsubsub) {
  return (catalogs.subsubsubsubcategories || []).filter(s => !subsubsub || Number(s.subsubsubcategory_id) === Number(subsubsub));
}
function catalogName(arr, idValue) {
  return find(arr, idValue)?.name || '';
}

function opt(el, items, ph = 'Selecciona') {
  if (!el) return;
  el.innerHTML = `<option value="">${esc(ph)}</option>` + (items || []).map(i => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('');
  setTimeout(() => window.enhanceAllSelects?.(), 0);
}

function selectedColor() {
  const c = find(catalogs.colors, $('#productColor')?.value);
  return c ? { color_id: c.id, color_name: c.name, color_code: c.code, color_hex: c.hex_value } : null;
}

function previewColor() {
  const box = $('#productColorPreview');
  if (!box) return;
  const c = selectedColor();
  box.innerHTML = c
    ? `<span class="colorchip"><span class="swatch" style="background:${esc(c.color_hex || '#fff')}"></span><b>${esc(c.color_name)}</b><small class="muted"> ${esc(c.color_code || '')}</small></span>`
    : 'Selecciona un color.';
}

function currentProductColor() {
  const first = (detail.variations || []).find(v => v.color_id || v.color_name || v.color_code);
  if (!first) return null;
  return (catalogs.colors || []).find(c =>
    Number(c.id) === Number(first.color_id) ||
    c.name === first.color_name ||
    c.code === first.color_code ||
    c.hex_value === first.color_code
  ) || null;
}

function currentProductBranch() {
  const p = detail.product || {};
  return {
    category_id: $('#category')?.value || p.category_id || '',
    subcategory_id: $('#subcategory')?.value || p.subcategory_id || '',
    subsubcategory_id: $('#subsubcategory')?.value || p.subsubcategory_id || '',
    subsubsubcategory_id: $('#subsubsubcategory')?.value || p.subsubsubcategory_id || '',
    subsubsubsubcategory_id: $('#subsubsubsubcategory')?.value || p.subsubsubsubcategory_id || ''
  };
}
function emptyValue(v) { return v == null || v === '' ? '' : String(v); }
function productRuleMatches(rule, branch, levelKey) {
  if (!branch.category_id || Number(rule.category_id) !== Number(branch.category_id)) return false;
  const keys = ['subcategory_id','subsubcategory_id','subsubsubcategory_id','subsubsubsubcategory_id'];
  for (const key of keys) {
    const bv = emptyValue(branch[key]);
    const rv = emptyValue(rule[key]);
    if (key === levelKey) return bv && rv && Number(rv) === Number(bv);
    if (rv && (!bv || Number(rv) !== Number(bv))) return false;
  }
  return levelKey === 'category_id' && !emptyValue(rule.subcategory_id) && !emptyValue(rule.subsubcategory_id) && !emptyValue(rule.subsubsubcategory_id) && !emptyValue(rule.subsubsubsubcategory_id);
}
function rulesForProductBranch() {
  const branch = currentProductBranch();
  const levels = ['subsubsubsubcategory_id','subsubsubcategory_id','subsubcategory_id','subcategory_id','category_id'];
  for (const level of levels) {
    if (level !== 'category_id' && !branch[level]) continue;
    const rows = (catalogs.categorySizeRules || []).filter(r => productRuleMatches(r, branch, level));
    if (rows.length) return rows;
  }
  return [];
}
function allowedSizesForProduct() {
  const rules = rulesForProductBranch();
  if (!rules.length) return catalogs.sizes || [];
  const ids = new Set(rules.map(r => Number(r.size_id)));
  return (catalogs.sizes || []).filter(s => ids.has(Number(s.id)));
}

function existingVariationSizeIds() {
  return new Set((detail.variations || []).map(v => Number(v.size_id)).filter(Boolean));
}

function refreshVariationSizes() {
  opt($('#vSize'), allowedSizesForProduct(), 'Talla permitida por categoría');
}

function setSelectValue(el, value) {
  if (el) el.value = value == null ? '' : String(value);
}

function setSelects() {
  const p = detail.product || {};
  opt($('#category'), catalogs.categories, 'Categoría');
  opt($('#subcategory'), subs(p.category_id), 'Subcategoría');
  opt($('#subsubcategory'), subsubs(p.subcategory_id), 'Subsubcategoría');
  opt($('#subsubsubcategory'), subsubsubs(p.subsubcategory_id), 'Subsubsubcategoría');
  opt($('#subsubsubsubcategory'), subsubsubsubs(p.subsubsubcategory_id), 'Subsubsubsubcategoría');

  setSelectValue($('#category'), p.category_id);
  setSelectValue($('#subcategory'), p.subcategory_id);
  setSelectValue($('#subsubcategory'), p.subsubcategory_id);
  setSelectValue($('#subsubsubcategory'), p.subsubsubcategory_id);
  setSelectValue($('#subsubsubsubcategory'), p.subsubsubsubcategory_id);

  opt($('#productColor'), catalogs.colors, 'Color del producto');
  const pc = currentProductColor();
  if (pc) setSelectValue($('#productColor'), pc.id);
  previewColor();

  opt($('#vSizeTag'), catalogs.sizeTags, 'Tag talla');
  refreshVariationSizes();
  opt($('#vSubSize'), catalogs.subSizes, 'Subtalla opcional');
}

function productImageUrl(i) {
  const raw = i?.image_url || i?.url || '';
  if (!raw) return '';
  if (typeof getUploadUrl === 'function') return getUploadUrl(raw);
  if (/^https?:/i.test(raw)) return raw;
  return `${UPLOAD_BASE}${raw}`;
}

function renderGallery() {
  const gallery = $('#gallery');
  if (!gallery) return;
  const images = detail.images || [];
  gallery.innerHTML = images.length ? images.map((i, idx) => `
    <div class="gallery-item">
      <img src="${esc(productImageUrl(i))}" alt="Imagen ${idx + 1}">
      <div class="gallery-actions">
        <span>${idx === 0 ? 'Principal' : 'Imagen ' + (idx + 1)}</span>
        <button type="button" class="btn danger small" data-delete-image="${esc(i.id)}">Eliminar</button>
      </div>
    </div>`).join('') : '<p class="muted">Sin imágenes.</p>';
}

function variationColorHex(v) {
  if (v.color_hex) return v.color_hex;
  if (v.color_code && String(v.color_code).startsWith('#')) return v.color_code;
  return (catalogs.colors || []).find(c => c.code === v.color_code || c.name === v.color_name || Number(c.id) === Number(v.color_id))?.hex_value || '#fff';
}

function renderVariations() {
  const body = $('#variationRows');
  if (!body) return;
  const vars = detail.variations || [];
  body.innerHTML = vars.length ? vars.map(v => `
    <tr>
      <td><b>${esc(v.sku)}</b></td>
      <td><span class="colorchip"><span class="swatch" style="background:${esc(variationColorHex(v))}"></span>${esc(v.color_name || '')}</span></td>
      <td>${esc(v.size_tag_name || '')}</td>
      <td>${esc(v.size_name || '')}</td>
      <td>${esc(v.sub_size_name || '')}</td>
      <td><input class="inline-input qty-input" type="number" min="0" value="${Number(v.qty || 0)}" data-var-qty="${esc(v.id)}"></td>
      <td><input class="inline-input price-input" type="number" min="0" step="0.01" value="${Number(v.price || 0)}" data-var-price="${esc(v.id)}"></td>
      <td><input class="inline-input price-input" type="number" min="0" step="0.01" value="${v.wholesale_price==null||v.wholesale_price===''?'':Number(v.wholesale_price||0)}" data-var-wholesale-price="${esc(v.id)}" placeholder="Sin mayoreo"></td>
      <td><div class="row-actions"><small>${esc(v.qr_text || `${v.sku}-${v.qty}`)}</small><button type="button" class="btn green small" data-save-var="${esc(v.id)}">Guardar</button></div></td>
    </tr>`).join('') : '<tr><td colspan="9">Sin variaciones.</td></tr>';
}

function render() {
  const p = detail.product || {};
  $('#title').textContent = p.name || 'Producto';
  const f = $('#productForm');
  if (f) {
    f.name.value = p.name || '';
    f.description.value = p.description || '';
    f.base_price.value = Number(p.base_price || 0);
  }
  setSelects();
  renderGallery();
  renderVariations();
  setTimeout(() => window.enhanceAllSelects?.(), 50);
}

async function load() {
  if (!id) return toast('error', 'Falta el ID del producto en la URL.');
  try {
    const catalogResp = await apiGet('/catalogs');
    catalogs = normalizeCatalogs(catalogResp);
    const productResp = await apiGet(`/products/${encodeURIComponent(id)}?t=${Date.now()}`);
    detail = productResp.data || productResp;
    if (!detail.product) throw new Error('La API no devolvió el producto.');
    detail.variations = detail.variations || [];
    detail.images = detail.images || [];
    render();
  } catch (e) {
    console.error(e);
    toast('error', e.message);
  }
}

$('#category')?.addEventListener('change', e => {
  opt($('#subcategory'), subs(e.target.value), 'Subcategoría');
  opt($('#subsubcategory'), [], 'Subsubcategoría');
  opt($('#subsubsubcategory'), [], 'Subsubsubcategoría');
  opt($('#subsubsubsubcategory'), [], 'Subsubsubsubcategoría');
  if (detail.product) detail.product.category_id = e.target.value;
  refreshVariationSizes();
});
$('#subcategory')?.addEventListener('change', e => {
  opt($('#subsubcategory'), subsubs(e.target.value), 'Subsubcategoría');
  opt($('#subsubsubcategory'), [], 'Subsubsubcategoría');
  opt($('#subsubsubsubcategory'), [], 'Subsubsubsubcategoría');
  if (detail.product) detail.product.subcategory_id = e.target.value;
  refreshVariationSizes();
});
$('#subsubcategory')?.addEventListener('change', e => { opt($('#subsubsubcategory'), subsubsubs(e.target.value), 'Subsubsubcategoría'); opt($('#subsubsubsubcategory'), [], 'Subsubsubsubcategoría'); if (detail.product) detail.product.subsubcategory_id = e.target.value; refreshVariationSizes(); });
$('#subsubsubcategory')?.addEventListener('change', e => { opt($('#subsubsubsubcategory'), subsubsubsubs(e.target.value), 'Subsubsubsubcategoría'); if (detail.product) detail.product.subsubsubcategory_id = e.target.value; refreshVariationSizes(); });
$('#subsubsubsubcategory')?.addEventListener('change', e => { if (detail.product) detail.product.subsubsubsubcategory_id = e.target.value; refreshVariationSizes(); });
$('#productColor')?.addEventListener('change', previewColor);

$('#productForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target).entries());
  try {
    const resp = await apiPatch(`/products/${id}`, data);
    detail = resp.data || resp;
    toast('success', 'producto actualizado');
    render();
  } catch (err) {
    toast('error', err.message);
  }
});

$('#imageForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const files = $('#imageInput')?.files || [];
  if (!files.length) return toast('error', 'Selecciona al menos una imagen.');
  const fd = new FormData();
  Array.from(files).forEach(file => fd.append('gallery', file));
  try {
    const resp = await apiPost(`/products/${id}/images`, fd, true);
    detail = resp.data || resp;
    toast('success', 'imágenes agregadas');
    $('#imageInput').value = '';
    render();
  } catch (err) {
    toast('error', err.message);
  }
});

document.addEventListener('click', async e => {
  const del = e.target.closest('[data-delete-image]');
  if (del) {
    if (!confirm('¿Eliminar esta imagen del producto?')) return;
    try {
      const resp = await apiDelete(`/products/${id}/images/${del.dataset.deleteImage}`);
      detail = resp.data || resp;
      toast('success', 'imagen eliminada');
      render();
    } catch (err) { toast('error', err.message); }
    return;
  }

  const save = e.target.closest('[data-save-var]');
  if (save) {
    const variationId = save.dataset.saveVar;
    const qty = document.querySelector(`[data-var-qty="${variationId}"]`)?.value || 0;
    const price = document.querySelector(`[data-var-price="${variationId}"]`)?.value || 0;
    const wholesale_price = document.querySelector(`[data-var-wholesale-price="${variationId}"]`)?.value ?? '';
    try {
      const resp = await apiPatch(`/products/${id}/variations/${variationId}`, { qty, price, wholesale_price });
      detail = resp.data || resp;
      toast('success', 'cantidad y precio de la variación actualizados');
      render();
    } catch (err) { toast('error', err.message); }
  }
});

$('#toggleVarForm')?.addEventListener('click', () => $('#variationForm')?.classList.toggle('hidden'));

$('#variationForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target).entries());
  const color = selectedColor();
  if (!color) return toast('error', 'Selecciona el color del producto antes de crear variación.');
  if (existingVariationSizeIds().has(Number(fd.size_id))) return toast('error', 'No puedes repetir esa talla en el mismo producto.');
  const variation = {
    ...fd,
    ...color,
    size_tag_name: catalogName(catalogs.sizeTags, fd.size_tag_id),
    size_name: catalogName(catalogs.sizes, fd.size_id),
    sub_size_name: catalogName(catalogs.subSizes, fd.sub_size_id),
    qty: Number(fd.qty || 0),
    price: Number(fd.price || detail.product?.base_price || 0),
    wholesale_price: fd.wholesale_price === '' ? null : Number(fd.wholesale_price || 0)
  };
  try {
    await apiPost(`/products/${id}/variations`, { variations: [variation] });
    toast('success', 'variación agregada');
    e.target.reset();
    $('#variationForm')?.classList.add('hidden');
    const resp = await apiGet(`/products/${id}?t=${Date.now()}`);
    detail = resp.data || resp;
    render();
  } catch (err) { toast('error', err.message); }
});

load();

setTimeout(() => window.enhanceAllSelects?.(), 300);

/* V57 SMART SELECTS - overlay fijo sin recortes y dependientes actualizables */
(() => {
  const readyAttr = 'smartSelectReadyV57';

  function catalogSafe(){ try { return typeof catalogs !== 'undefined' ? catalogs : {}; } catch(_e){ return {}; } }
  function fallbackStatusClass(value=''){
    const v=String(value||'').toUpperCase();
    return {PENDIENTE:'status-pendiente',CONFIRMADO:'status-confirmado',PROCESANDO:'status-procesando',EN_CAMINO:'status-en-camino',ENTREGADO:'status-entregado',DEVUELTO:'status-devuelto',CANCELADO:'status-cancelado'}[v]||'';
  }
  function fallbackStatusPretty(value=''){
    const v=String(value||'').toUpperCase();
    return {PENDIENTE:'🟠 Pendiente',CONFIRMADO:'🔵 Confirmado',PROCESANDO:'🟣 Procesando',EN_CAMINO:'🛵 En camino',ENTREGADO:'🟢 Entregado',DEVUELTO:'🟤 Devuelto',CANCELADO:'🔴 Cancelado'}[v]||'Todos los estados';
  }
  function safeImg(path){
    try{
      if(!path) return '';
      if(String(path).startsWith('http')) return path;
      if(typeof img === 'function') return img(path);
      if(typeof UPLOAD_BASE !== 'undefined') return `${UPLOAD_BASE}${path}`;
    }catch(_e){}
    return path || '';
  }
  function getText(sel,opt){
    return opt?.textContent?.trim() || sel?.getAttribute('placeholder') || 'Selecciona';
  }
  function meta(sel,opt){
    const key=((sel.id||'')+' '+(sel.name||'')).toLowerCase();
    const val=opt?.value||'';
    const text=getText(sel,opt);
    const catalog=catalogSafe();
    if(key.includes('color')){
      const c=(catalog.colors||[]).find(x=>String(x.id)===String(val));
      const hex=c?.hex_value||c?.hex_code||'#eef4ff';
      return `<span class="smart-dot" style="background:${hex}"></span><span><b>${text}</b>${c?.code?`<small>${c.code}</small>`:''}</span>`;
    }
    if(key.includes('brand') || key.includes('marca')){
      const b=(catalog.brands||[]).find(x=>String(x.id)===String(val));
      const url=b?.image_url ? safeImg(b.image_url) : '';
      return `${url?`<img class="smart-img" src="${url}" onerror="this.remove()">`:'<span class="smart-avatar">🏷️</span>'}<span><b>${text}</b>${b?.link_url?`<small>${b.link_url}</small>`:''}</span>`;
    }
    if(key.includes('driver') || key.includes('chofer')){
      const d=(catalog.drivers||[]).find(x=>String(x.id)===String(val));
      return `<span class="smart-avatar">🚍</span><span><b>${text}</b>${d?`<small>${[d.bus_name||d.truck_name, d.bus_box?'Cajón '+d.bus_box:'', d.phone||''].filter(Boolean).join(' · ')}</small>`:''}</span>`;
    }
    if(key.includes('shipping') || key.includes('envio')){
      const s=(catalog.shippingMethods||[]).find(x=>String(x.id)===String(val));
      return `<span class="smart-avatar">📦</span><span><b>${text}</b>${s?`<small>${s.provider_type||'Proveedor'} · $${Number(s.default_cost||0).toFixed(2)}</small>`:''}</span>`;
    }
    if(key.includes('payment') || key.includes('cuenta')){
      const a=(catalog.paymentAccounts||[]).find(x=>String(x.id)===String(val));
      return `<span class="smart-avatar">🏦</span><span><b>${text}</b>${a?`<small>${[a.bank_name,a.account_number||a.reference].filter(Boolean).join(' · ')}</small>`:''}</span>`;
    }
    if(key.includes('status') || key.includes('estado')){
      const cls=(typeof statusClass==='function'?statusClass(val):fallbackStatusClass(val));
      const pretty=(typeof statusPretty==='function'?statusPretty(val):fallbackStatusPretty(val));
      return `<span class="smart-status-dot ${cls}"></span><span><b>${pretty||text}</b></span>`;
    }
    if(key.includes('category') || key.includes('categoria')) return `<span class="smart-avatar">🗂️</span><span><b>${text}</b></span>`;
    if(key.includes('size') || key.includes('talla')) return `<span class="smart-avatar">📏</span><span><b>${text}</b></span>`;
    if(key.includes('tax') || key.includes('iva')) return `<span class="smart-avatar">🧾</span><span><b>${text}</b></span>`;
    if(key.includes('discount') || key.includes('descuento')) return `<span class="smart-avatar">🏷️</span><span><b>${text}</b></span>`;
    if(key.includes('user') || key.includes('usuario')) return `<span class="smart-avatar">👤</span><span><b>${text}</b></span>`;
    return `<span class="smart-avatar">▾</span><span><b>${text}</b></span>`;
  }
  function sync(sel){
    const wrap=sel?.closest?.('.smart-select-wrap');
    if(!wrap) return;
    const selected=sel.options[sel.selectedIndex] || sel.options[0] || {value:'',textContent:sel.getAttribute('placeholder')||'Selecciona'};
    const btn=wrap.querySelector('.smart-select-button');
    if(btn) btn.innerHTML=meta(sel,selected);
  }
  function positionPanel(sel){
    const wrap=sel.closest('.smart-select-wrap');
    const btn=wrap?.querySelector('.smart-select-button');
    const panel=wrap?.querySelector('.smart-select-panel');
    if(!btn || !panel) return;
    const r=btn.getBoundingClientRect();
    const vw=window.innerWidth;
    const vh=window.innerHeight;
    const width=Math.min(Math.max(r.width,260), vw-24);
    const left=Math.min(Math.max(12,r.left), vw-width-12);
    const below=vh-r.bottom;
    const above=r.top;
    const openUp=below<320 && above>below;
    panel.style.position='fixed';
    panel.style.left=left+'px';
    panel.style.width=width+'px';
    panel.style.right='auto';
    panel.style.zIndex='99999';
    panel.style.maxHeight=Math.max(220, Math.min(420,(openUp?above:below)-16))+'px';
    if(openUp){
      panel.style.top='auto';
      panel.style.bottom=(vh-r.top+8)+'px';
    }else{
      panel.style.bottom='auto';
      panel.style.top=(r.bottom+8)+'px';
    }
  }
  function renderOptions(sel,term=''){
    const wrap=sel.closest('.smart-select-wrap');
    const list=wrap.querySelector('.smart-select-options');
    const q=String(term||'').trim().toLowerCase();
    const qDigits=q.replace(/\D/g,'');
    const opts=[...sel.options].filter(o=>{
      const t=o.textContent.toLowerCase();
      const v=String(o.value||'').toLowerCase();
      return !q || t.includes(q) || v.includes(q) || (qDigits && t.replace(/\D/g,'').includes(qDigits));
    }).slice(0,160);
    list.innerHTML=opts.map(o=>{
      const active=String(o.value)===String(sel.value)?'active':'';
      return `<button type="button" class="smart-option ${active}" data-value="${String(o.value).replace(/"/g,'&quot;')}">${meta(sel,o)}</button>`;
    }).join('') || `<div class="smart-empty">Sin resultados</div>`;
    list.querySelectorAll('.smart-option').forEach(btn=>btn.onclick=()=>{
      sel.value=btn.dataset.value;
      sel.dispatchEvent(new Event('change',{bubbles:true}));
      sync(sel);
      wrap.querySelector('.smart-select-panel')?.classList.remove('open');
      setTimeout(()=>window.enhanceAllSelects?.(),0);
    });
  }
  function open(sel){
    const wrap=sel.closest('.smart-select-wrap');
    const panel=wrap.querySelector('.smart-select-panel');
    const search=wrap.querySelector('.smart-select-search');
    document.querySelectorAll('.smart-select-panel.open').forEach(p=>{if(p!==panel)p.classList.remove('open')});
    panel.classList.add('open');
    search.value='';
    renderOptions(sel,'');
    positionPanel(sel);
    setTimeout(()=>search.focus(),20);
  }
  function enhance(sel){
    if(!sel || sel.dataset[readyAttr] || sel.type==='hidden') { sync(sel); return; }
    sel.dataset[readyAttr]='1';
    sel.classList.add('select-pro','smart-native-select');
    const wrap=document.createElement('div');
    wrap.className='smart-select-wrap';
    sel.parentNode.insertBefore(wrap,sel);
    wrap.appendChild(sel);
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='smart-select-button';
    const panel=document.createElement('div');
    panel.className='smart-select-panel';
    panel.innerHTML=`<input class="smart-select-search" placeholder="Buscar opción..." autocomplete="off"><div class="smart-select-options"></div>`;
    wrap.appendChild(btn);
    wrap.appendChild(panel);
    btn.onclick=()=>open(sel);
    panel.querySelector('.smart-select-search').addEventListener('input',e=>renderOptions(sel,e.target.value));
    panel.querySelector('.smart-select-search').addEventListener('keydown',e=>{if(e.key==='Escape')panel.classList.remove('open')});
    sel.addEventListener('change',()=>{sync(sel);});
    sync(sel);
  }
  window.enhanceAllSelects = function(){
    document.querySelectorAll('select').forEach(sel=>{enhance(sel);sync(sel);});
  };
  document.addEventListener('click',e=>{
    if(!e.target.closest('.smart-select-wrap')){
      document.querySelectorAll('.smart-select-panel.open').forEach(p=>p.classList.remove('open'));
    }
  });
  window.addEventListener('resize',()=>document.querySelectorAll('.smart-select-panel.open').forEach(p=>{
    const sel=p.closest('.smart-select-wrap')?.querySelector('select');
    if(sel) positionPanel(sel);
  }));
  window.addEventListener('scroll',()=>document.querySelectorAll('.smart-select-panel.open').forEach(p=>{
    const sel=p.closest('.smart-select-wrap')?.querySelector('select');
    if(sel) positionPanel(sel);
  }), true);
})();

