import { apiGet, apiPost, UPLOAD_BASE } from './api.js';
import { authFromStorage, permissionsFromStorage, isMobileRestricted, mobileNavLinks, shouldShowBottomNav } from './permission-rules.js';

const PHONE_GET_CACHE = new Map();
const PHONE_GET_INFLIGHT = new Map();
const DEFAULT_PHONE_TTL = 45000;

export function phoneIdle(cb){
  if('requestIdleCallback' in window) return window.requestIdleCallback(cb, { timeout: 600 });
  return setTimeout(cb, 16);
}

export async function apiGetFast(path, { ttl = DEFAULT_PHONE_TTL, force = false } = {}){
  const key = String(path || '');
  const now = Date.now();
  const cached = PHONE_GET_CACHE.get(key);
  if(!force && cached && (now - cached.time) < ttl) return cached.data;
  if(!force && PHONE_GET_INFLIGHT.has(key)) return PHONE_GET_INFLIGHT.get(key);
  const job = apiGet(path, { showLoader: false, background: true, skipShopifyGuard: true }).then(data=>{
    PHONE_GET_CACHE.set(key, { time: Date.now(), data });
    PHONE_GET_INFLIGHT.delete(key);
    return data;
  }).catch(err=>{
    PHONE_GET_INFLIGHT.delete(key);
    if(cached) return cached.data;
    throw err;
  });
  PHONE_GET_INFLIGHT.set(key, job);
  return job;
}

export function clearPhoneApiCache(prefix=''){
  const p = String(prefix || '');
  for(const key of PHONE_GET_CACHE.keys()) if(!p || key.startsWith(p)) PHONE_GET_CACHE.delete(key);
}

export function phoneImgAttrs(priority=false){
  return priority ? 'decoding="async" fetchpriority="high"' : 'loading="lazy" decoding="async"';
}

export function optimizePhoneImages(root=document){
  root.querySelectorAll('img:not([decoding])').forEach((img, idx)=>{
    img.decoding = 'async';
    if(idx > 2 && !img.loading) img.loading = 'lazy';
  });
}

export const $ = (s, r=document)=>r.querySelector(s);
export const $$ = (s, r=document)=>Array.from(r.querySelectorAll(s));
export const esc = (v='') => String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
export const money = (v=0) => `$${Number(v||0).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
export const num = (v=0) => Number(v||0).toLocaleString('es-MX');
export const safeImg = (v) => {
  if(!v) return '';
  const raw = String(v).trim();
  if(!raw) return '';
  if(raw === 'logo.png' || raw === '/logo.png' || raw === '/assets/logo.png') return 'assets/logo.png';
  if(raw.startsWith('/assets/')) return raw.replace(/^\/assets\//, 'assets/');
  if(raw.startsWith('assets/')) return raw;
  if(raw.startsWith('data:') || raw.startsWith('blob:')) return raw;

  const origin = window.location.origin;
  const publicBase = (UPLOAD_BASE && UPLOAD_BASE !== '/api') ? UPLOAD_BASE : origin;

  try{
    if(/^https?:\/\//i.test(raw)){
      const u = new URL(raw);
      const isLocalApi = ['localhost','127.0.0.1','0.0.0.0'].includes(u.hostname) && (u.port === '3000' || !u.port);
      if(isLocalApi && !['localhost','127.0.0.1','0.0.0.0'].includes(window.location.hostname)){
        return `${origin}${u.pathname}${u.search}${u.hash}`;
      }
      if(window.location.protocol === 'https:' && u.protocol === 'http:' && u.hostname === window.location.hostname){
        u.protocol = 'https:';
        return u.toString();
      }
      return raw;
    }
  }catch(_){ }

  if(raw.startsWith('/uploads') || raw.startsWith('/api/storage')) return `${publicBase}${raw}`;
  if(raw.startsWith('uploads/')) return `${publicBase}/${raw}`;
  return raw.startsWith('/') ? `${origin}${raw}` : raw;
};
export function productName(p={}){ return p.name || p.product_name || p.title || p.description || p.sku || 'Producto'; }
export function productSku(p={}){ return p.sku || p.sku_base || p.base_sku || p.code || ''; }
export function productImages(p={}){
  const imgs=[];
  const add=x=>{ if(!x) return; if(typeof x==='string') imgs.push(x); else imgs.push(x.url||x.path||x.image||x.src); };
  [p.thumbnail,p.image,p.image_url,p.photo,p.photo_url,p.main_image].forEach(add);
  (p.images||p.gallery||p.photos||[]).forEach(add);
  return [...new Set(imgs.filter(Boolean).map(safeImg))];
}
export function productStock(p={}){
  const v = p.stock ?? p.total_stock ?? p.stock_total ?? p.qty ?? p.quantity ?? p.total_qty;
  if(v !== undefined && v !== null) return Number(v||0);
  const vars = p.variations || p.variants || p.sizes || [];
  return vars.reduce((a,x)=>a+Number(x.stock ?? x.qty ?? x.quantity ?? 0),0);
}
export function productPrice(p={}){
  const v = p.price ?? p.base_price ?? p.min_price ?? p.sale_price;
  if(v !== undefined && v !== null) return Number(v||0);
  const vars = p.variations || p.variants || [];
  return Math.min(...vars.map(x=>Number(x.price||0)).filter(Boolean), 0) || 0;
}
export function stars(score=0){
  const n = Math.max(1, Math.min(5, Math.round(Number(score||0))));
  return '★'.repeat(n)+'☆'.repeat(5-n);
}
export function toast(type,msg){
  const box=$('#toastContainer') || document.body;
  const el=document.createElement('div');
  el.className=`toast ${type}`;
  el.textContent=(type==='error'?'Error: ':'Aviso: ')+msg;
  box.appendChild(el);
  setTimeout(()=>el.remove(),3500);
}
export async function globalPhoneSearch(q){
  q = String(q||'').trim();
  if(!q) return [];
  const calls = await Promise.allSettled([
    apiGetFast(`/products/search/all?q=${encodeURIComponent(q)}`, { ttl: 20000 }),
    apiGetFast(`/factory/search?q=${encodeURIComponent(q)}`, { ttl: 20000 }),
    apiGetFast(`/orders?q=${encodeURIComponent(q)}`, { ttl: 20000 })
  ]);
  const out=[];
  const push=(type,item)=>out.push({type,item,title: productName(item) || item.title || item.label || `#${item.id}`, sub:item.sku||item.sku_base||item.status||item.phone||item.customer_name||'', img: productImages(item)[0]});
  calls.forEach((r,idx)=>{
    if(r.status!=='fulfilled') return;
    const data = r.value?.data ?? r.value;
    const arr = Array.isArray(data) ? data : (data?.items || data?.products || data?.orders || data?.results || data?.data || []);
    (Array.isArray(arr)?arr:[]).slice(0,12).forEach(x=>push(idx===0?'Producto':idx===1?'Fábrica':'Pedido',x));
  });
  return out.slice(0,18);
}
export function wireGlobalSearch(onPick){
  const input=$('#phoneGlobalSearch'), box=$('#phoneGlobalResults');
  if(!input || !box) return;
  let timer;
  input.addEventListener('input',()=>{
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      const q=input.value.trim();
      if(!q){box.innerHTML='';box.classList.remove('show');return;}
      try{
        const rows=await globalPhoneSearch(q);
        box.innerHTML = rows.map((r,i)=>`<button class="phone-search-row" data-idx="${i}">${r.img?`<img src="${esc(r.img)}" loading="lazy" decoding="async"/>`:'<span>🔎</span>'}<b>${esc(r.title)}</b><small>${esc(r.type)} · ${esc(r.sub||'')}</small></button>`).join('') || '<div class="phone-empty">Sin resultados</div>';
        box.classList.add('show');
        $$('.phone-search-row',box).forEach((b,i)=>b.onclick=()=>{box.classList.remove('show'); input.value=''; onPick?.(rows[i]);});
      }catch(e){ box.innerHTML=`<div class="phone-empty">${esc(e.message)}</div>`; box.classList.add('show'); }
    },250);
  });
  document.addEventListener('click', e=>{ if(!e.target.closest('.phone-search-wrap')) box.classList.remove('show'); });
}
export async function resolveProduct(q){
  if(typeof q === 'object' && q?.id) {
    try { return (await apiGetFast(`/products/${q.id}`, { ttl: 60000 })).data || q; } catch { return q; }
  }
  const rows = await globalPhoneSearch(q);
  const prod = rows.find(r=>r.type==='Producto')?.item || rows[0]?.item;
  if(prod?.id){ try { return (await apiGetFast(`/products/${prod.id}`, { ttl: 60000 })).data || prod; } catch { return prod; } }
  return prod || null;
}
function isInteractiveTouchTarget(el){
  return !!el?.closest?.('input, textarea, select, button, a, video, canvas, [contenteditable], .phone-search-wrap, .phone-bottom, .factory-rich-select, .modal-overlay, .phone-no-swipe');
}


function mobileNavState(){ const p=permissionsFromStorage(); return { p, selected: mobileNavLinks(p, authFromStorage()), restricted: isMobileRestricted(p) }; }
function mobileRestrictedSingle(){ const p=permissionsFromStorage(); return isMobileRestricted(p) && mobileNavLinks(p, authFromStorage()).length===1; }

function phonePageIndex(){
  const file = (location.pathname.split('/').pop() || 'phone-dashboard.html').toLowerCase();
  return ['phone-dashboard.html','phone-pos.html','phone-scanner.html','phone-factory.html','phone-gallery.html','phone-finanzas.html','phone-inventory-match.html','phone-settings.html'].indexOf(file);
}

function initPhoneSwipeNavigation(){
  if(window.__ayPhoneSwipeBound) return;
  window.__ayPhoneSwipeBound = true;
  const pages = ['phone-dashboard.html','phone-pos.html','phone-scanner.html','phone-factory.html','phone-gallery.html','phone-finanzas.html','phone-inventory-match.html','phone-settings.html'];
  let sx=0, sy=0, st=0, active=false, moved=false;
  const getPoint = ev => (ev.touches?.[0] || ev.changedTouches?.[0] || ev);
  const startSwipe = ev=>{
    const p = getPoint(ev);
    if(!p) return;
    if(ev.touches && ev.touches.length !== 1) return;
    if(isInteractiveTouchTarget(ev.target)) return;
    sx = p.clientX; sy = p.clientY; st = Date.now(); active = true; moved = false;
  };
  const moveSwipe = ev=>{
    if(!active) return;
    const p = getPoint(ev);
    if(!p) return;
    const dx = p.clientX - sx;
    const dy = p.clientY - sy;
    if(Math.abs(dy) > 8) moved = true;
    // No se llama preventDefault: así el scroll vertical queda libre.
  };
  const endSwipe = ev=>{
    if(!active) return;
    active = false;
    const p = getPoint(ev);
    if(!p) return;
    const dx = p.clientX - sx;
    const dy = p.clientY - sy;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if(ax < 46 || ax < ay * 1.18 || Date.now()-st > 1200) return;
    const idx = phonePageIndex();
    if(idx < 0) return;
    const next = dx < 0 ? Math.min(idx+1, pages.length-1) : Math.max(idx-1, 0);
    if(next === idx) return;
    document.body.classList.add(dx < 0 ? 'phone-swipe-left' : 'phone-swipe-right');
    setTimeout(()=>{ location.href = pages[next] + '?source=pwa'; }, 80);
  };
  document.addEventListener('touchstart', startSwipe, { passive:true, capture:true });
  document.addEventListener('touchmove', moveSwipe, { passive:true, capture:true });
  document.addEventListener('touchend', endSwipe, { passive:true, capture:true });
  document.addEventListener('touchcancel', ()=>{ active=false; }, { passive:true, capture:true });
}

function initPhoneScrollFix(){
  document.documentElement.classList.add('phone-html');
  document.body.classList.add('phone-scroll-enabled');
  const app = document.getElementById('phoneApp');
  if(app) app.classList.add('phone-scroll-root');
  const force = ()=>{
    try{
      document.documentElement.style.overflowY = 'scroll';
      document.documentElement.style.height = 'auto';
      document.body.style.overflowY = 'scroll';
      document.body.style.height = 'auto';
      document.body.style.maxHeight = 'none';
      document.body.style.position = 'static';
      document.body.style.touchAction = 'auto';
      const shell = document.querySelector('.phone-shell');
      if(shell){
        shell.style.overflow = 'visible';
        shell.style.height = 'auto';
        shell.style.maxHeight = 'none';
        shell.style.touchAction = 'auto';
      }
    }catch{}
  };
  force();
  requestAnimationFrame(force);
  setTimeout(force, 120);
  setTimeout(force, 700);
}

function initPhoneMobileUX(){
  initPhoneScrollFix();
  initPhoneSwipeNavigation();
  setTimeout(()=>{
    const user = document.querySelector('.phone-user-mini');
    if(user && !user.dataset.settingsBound){
      user.dataset.settingsBound='1';
      user.setAttribute('role','button');
      user.setAttribute('tabindex','0');
      user.setAttribute('title','Perfil y notificaciones');
      const go = ()=>{ location.href='phone-settings.html?source=pwa'; };
      user.addEventListener('click', go);
      user.addEventListener('keydown', e=>{ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); go(); }});
    }
  },0);
}

export function phoneShell(title='Ay Compro Teléfono', subtitle='Vista móvil'){
  initPhoneMobileUX();
  let u={name:'Emmanuel Arevalo',photo_url:'assets/logo.png'};
  try{ u=JSON.parse(localStorage.getItem('AY_AUTH_USER')||'null') || JSON.parse(localStorage.getItem('AY_SESSION_USER')||'null') || JSON.parse(localStorage.getItem('AY_HOME_SESSIONS')||'[]')?.[0] || u; }catch{}
let bordadoOnly=false, ordersOnly=false; try{ const a=authFromStorage(); const p=permissionsFromStorage(); bordadoOnly=p.has('bordado') && p.size===1; ordersOnly=p.has('orders') && p.size===1; }catch{}
  const hideHomeGeneral = isMobileRestricted(permissionsFromStorage());
  const profileImg = safeImg(u.image_url || u.photo_url || u.photo || 'assets/logo.png');
  const brandImg = 'assets/logo.png';
  const displayName = u.name || u.full_name || u.username || 'Usuario';
  return `${bordadoOnly ? '<script>document.body.classList.add("bordado-only")</script>' : ''}${ordersOnly ? '<script>document.body.classList.add("orders-only")</script>' : ''}${hideHomeGeneral ? '<script>document.body.classList.add("mobile-restricted")</script>' : ''}<header class="phone-header"><div class="phone-brand"><img class="phone-brand-profile" src="${esc(brandImg)}" alt="Ay Compro" onerror="this.src='assets/logo.png'"><div><h1>${esc(title)}</h1><small>${esc(subtitle)}</small></div></div><div class="phone-header-actions">${hideHomeGeneral ? '' : '<a class="bordado-hide orders-hide" href="home.html">Home general</a>'}<div class="phone-user-mini"><img src="${esc(profileImg)}" decoding="async" onerror="this.src='assets/logo.png'"><span>${esc(displayName)}</span></div></div></header>
  <div class="phone-search-wrap"><input id="phoneGlobalSearch" placeholder="Buscar productos, pedidos, fábrica, SKU o teléfono"><div id="phoneGlobalResults" class="phone-search-results"></div></div>`;
}
export function ensurePhoneBottomFixed(){
  const move = ()=>{
    try{
      const bar = document.querySelector('.phone-bottom');
      if(!bar) return;
      if(bar.parentElement !== document.body) document.body.appendChild(bar);
      bar.style.position = 'fixed';
      bar.style.left = '50%';
      bar.style.right = 'auto';
      bar.style.bottom = 'calc(8px + env(safe-area-inset-bottom, 0px))';
      bar.style.transform = 'translateX(-50%)';
      bar.style.zIndex = '2147483000';
      bar.style.margin = '0';
    }catch{}
  };
  move();
  requestAnimationFrame(move);
  setTimeout(move, 0);
  setTimeout(move, 250);
  setTimeout(move, 900);
}
export function bottomNav(){
  let bordadoOnly=false, ordersOnly=false;
  const user = authFromStorage();
  const p = permissionsFromStorage();
  try{
    bordadoOnly=p.has('bordado') && p.size===1;
    ordersOnly=p.has('orders') && p.size===1;
    document.body.classList.toggle('bordado-only', bordadoOnly);
    document.body.classList.toggle('orders-only', ordersOnly);
    document.body.classList.toggle('mobile-restricted', isMobileRestricted(p));
  }catch{}
  if(bordadoOnly || ordersOnly) return '';
  if(!shouldShowBottomNav(p, user)) return '';
  setTimeout(ensurePhoneBottomFixed, 0);
  requestAnimationFrame(ensurePhoneBottomFixed);
  const links = mobileNavLinks(p, user).map(m=>`<a href="${m.page}">${m.label}</a>`);
  return `<nav class="phone-bottom" id="phoneBottomNav" data-fixed-body-nav="1">${links.join('')}</nav>`;
}
export function productDetailHtml(p={}){
  const imgs = productImages(p); const vars = p.variations || p.variants || p.sizes || [];
  const soldScore = Math.min(5, Math.max(1, Math.ceil((Number(p.sold_count||p.sales||0)+1)/3)));
  return `<details class="phone-detail-card" open><summary><div>${imgs[0]?`<img src="${esc(imgs[0])}" loading="lazy" decoding="async">`:'<span class="phone-photo-empty">📦</span>'}</div><div><b>${esc(productName(p))}</b><small>SKU: ${esc(productSku(p)||'N/A')}</small><span class="stars">${stars(p.rating||soldScore)}</span></div></summary>
  <div class="phone-detail-body">
    <p>${esc(p.description || p.short_description || p.notes || 'Sin descripción registrada.')}</p>
    <div class="phone-kv"><b>Stock total</b><span>${num(productStock(p))} pzs</span></div>
    <div class="phone-kv"><b>Precio base</b><span>${money(productPrice(p))}</span></div>
    <div class="phone-kv"><b>Última vez producido</b><span>${esc(p.last_produced_at || p.last_production || 'Sin registro')}</span></div>
    <h3>Variaciones</h3>
    <div class="phone-list">${vars.length?vars.map(v=>`<div class="phone-row"><b>${esc(v.size||v.talla||v.name||v.sku||'Variación')}</b><small>${esc(v.sku||'')} · ${num(v.stock ?? v.qty ?? 0)} pzs · ${money(v.price||productPrice(p))}</small></div>`).join(''):'<div class="phone-row">Sin variaciones registradas</div>'}</div>
  </div></details>`;
}
