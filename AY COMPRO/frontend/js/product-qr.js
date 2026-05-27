import { apiGet, UPLOAD_BASE } from './api.js';
const $=s=>document.querySelector(s);
const $$=s=>document.querySelectorAll(s);
const id=new URLSearchParams(location.search).get('id');
let detail={};
function toast(type,msg){const b=document.createElement('div');b.className=`toast ${type}`;b.textContent=(type==='success'?'Exitosamente: ':type==='error'?'Error: ':'Aviso: ')+msg;$('#toastContainer').appendChild(b);setTimeout(()=>b.remove(),3200)}
function esc(v){return String(v??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]))}
function img(path){return path?`${UPLOAD_BASE}${path}`:''}
function qrUrl(value,size=220){return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=10&data=${encodeURIComponent(value)}`}
function variationLabel(v={}){return [v.color_name,v.size_tag_name,v.size_name,v.sub_size_name].filter(Boolean).join(' · ')||'Sin variación definida'}
function qrPreview(value){return `<div class="generated-qr minimal"><img src="${qrUrl(value)}" alt="QR" class="qr-image-only"><div class="row-actions qr-row-actions"><button class="btn small" type="button" data-print-current>🖨️ Imprimir cadena</button></div></div>`}
function render(){
  const p=detail.product||{}; const vars=detail.variations||[];
  $('#editProductLink').href=`product.html?id=${id}`;
  $('#title').textContent=`Códigos QR · ${p.name||'Producto'}`;
  $('#productSummary').innerHTML=`<div class="qr-product-summary">${(detail.images||[])[0]?.image_url?`<img src="${img(detail.images[0].image_url)}" alt="${esc(p.name)}">`:'<div class="thumb empty">📦</div>'}<div><h3>${esc(p.name||'Producto')}</h3><p class="muted">${esc(p.description||'Genera códigos QR individuales o por caja para inventario.')}</p><div class="summary-pills"><span class="badge">${vars.length} variaciones</span><span class="badge">Producto listo para impresión</span></div></div></div>`;
  $('#variationQrRows').innerHTML=vars.map(v=>`<div class="card qr-var-card" data-var-card="${v.id}" data-current-code="${esc(v.sku)}">
    <div class="products-head qr-card-head"><div><h3>${esc(v.sku)}</h3><p class="muted centerish">${esc(variationLabel(v))}</p></div><span class="badge stock-badge">Stock ${Number(v.qty||0)} pzs</span></div>
    <div class="qr-form-grid">
      <div class="field"><label>QR individual</label><button class="btn green fullw" type="button" data-generate-single="${esc(v.sku)}">Generar QR del SKU</button></div>
      <div class="field"><label>QTY de impresión</label><input type="number" min="1" step="1" value="1" data-print-qty="${v.id}"></div>
      <div class="field"><label>Cantidad para caja</label><input type="number" min="1" step="1" value="${Math.max(1,Number(v.qty||1))}" data-box-qty="${v.id}"></div>
      <div class="field"><label>QR de caja</label><button class="btn fullw" type="button" data-generate-box="${v.id}" data-sku="${esc(v.sku)}">Generar caja de variación</button></div>
    </div>
    <div class="qr-output centered-output" id="qrOutput-${v.id}">${qrPreview(v.sku)}</div>
  </div>`).join('')||'<div class="card"><p class="muted">Este producto todavía no tiene variaciones.</p></div>';
}
function openPrintWindow(code, copies=1){
  const qty=Math.max(1, Number(copies||1));
  const labels=Array.from({length:qty},()=>`<div class="qr-label"><img src="${qrUrl(code,220)}" alt="QR"></div>`).join('');
  const html=`<!doctype html><html><head><meta charset="utf-8"><title>QR</title><style>
    @page{size:24mm 16mm;margin:0}
    *{box-sizing:border-box}
    html,body{width:24mm;margin:0;padding:0;font-family:Arial,sans-serif;background:#fff}
    .sheet{width:24mm;margin:0;padding:0}
    .qr-label{width:24mm;height:16mm;display:grid;place-items:center;margin:0;padding:0;overflow:hidden;page-break-inside:avoid;page-break-after:always;background:#fff}
    .qr-label img{width:24mm;height:16mm;object-fit:contain;display:block}
    .qr-label:last-child{page-break-after:auto}
    @media screen{body{background:#f3f4f6}.qr-label{outline:1px dashed #cbd5e1;margin:8px auto}}
    @media print{html,body{background:#fff}.qr-label{outline:0;margin:0}}
  </style></head><body><div class="sheet">${labels}</div><script>window.onload=()=>window.print()<\/script></body></html>`;
  const w=window.open('','_blank','width=360,height=520');
  if(!w) return toast('error','Permite ventanas emergentes para imprimir.');
  w.document.write(html); w.document.close();
}
async function load(){try{if(!id)throw new Error('No se recibió ID de producto.');detail=(await apiGet('/products/'+id)).data;render()}catch(e){$('#apiStatus').textContent='API no disponible';toast('error',e.message)}}
document.addEventListener('click',e=>{
  const card=e.target.closest('[data-var-card]');
  const single=e.target.closest('[data-generate-single]');
  if(single && card){const sku=single.dataset.generateSingle; card.dataset.currentCode=sku; card.querySelector('.qr-output').innerHTML=qrPreview(sku); toast('success','QR individual generado'); return;}
  const box=e.target.closest('[data-generate-box]');
  if(box && card){const sku=box.dataset.sku; const vid=box.dataset.generateBox; const qty=Math.max(1,Number(document.querySelector(`[data-box-qty="${vid}"]`)?.value||1)); const code=`${sku}-${qty}`; card.dataset.currentCode=code; card.querySelector('.qr-output').innerHTML=qrPreview(code); toast('success','QR de caja generado'); return;}
  const print=e.target.closest('[data-print-current]');
  if(print && card){const qty=Math.max(1,Number(card.querySelector('[data-print-qty]')?.value||1)); const code=card.dataset.currentCode||''; if(!code){toast('error','Primero genera un QR.'); return;} openPrintWindow(code, qty); return;}
});
load();
