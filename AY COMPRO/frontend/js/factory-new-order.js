import { $, $$, toast, esc, imgUrl, makeSku, apiGet, apiPost, statusOk, statusBad } from './factory-common.js';
let catalogs={colors:[],evas:[],caps:[],threads:[],sourceProducts:[]};
let posCatalogs={categories:[],subcategories:[],subsubcategories:[],subsubsubcategories:[],subsubsubsubcategories:[]};
let factoryPosRows=[];
let factoryPosMeta={ page:1, limit:500, total_products:0, total_pages:1 };
let factoryPosOpenId=null;
let factoryPosOrderModalProductId=null;
const factoryPosCache = new Map();
let factoryPosSearchTimer = null;
let selectedSourceProduct=null;
let sections=[blankSection()];
const factoryPosOrderDrafts = new Map();

function blankSection(){return {cap_id:'',cap_name:'',cap_sku:'',color_id:'',qty:1,embroidery_type:'FRONTAL',machine_name:'SWF',design_name:'',width_mm:0,height_mm:0,area_mm2:0,stitch_count:0,thread_length_m:0,eva_summary:'',special_checks:'',cap_display_name:'',followup_notes:'',thread_steps:[]};}
function embroideryTypeOptions(selected='FRONTAL'){
  const opts=['FRONTAL','TRASERO','TRASERO IZQUIERDO','TRASERO DERECHO','LATERAL DERECHO','LATERAL IZQUIERDO'];
  return opts.map(o=>`<option ${String(selected||'')===o?'selected':''}>${o}</option>`).join('');
}
function calc(s){ const w=Number(s.width_mm||0), h=Number(s.height_mm||0), st=Number(s.stitch_count||0); s.area_mm2=Number((w*h).toFixed(2)); s.thread_length_m=Number((st*0.006).toFixed(2)); return s;}
async function load(){try{
  catalogs=(await apiGet('/factory/catalogs')).data;
  const catResp = await apiGet('/catalogs');
  posCatalogs = normalizePosCatalogs(catResp.data || catResp);
  statusOk();
  renderGlobalCap();
  if (document.querySelector('#factoryPosResults')) {
    renderFactoryPosFilters();
    await loadFactoryPosProducts();
  }
  renderSections();
}catch(e){statusBad(e)}}
function capSelect(s,i){ return `<div class="read-only-info">La gorra se selecciona una sola vez arriba para todo el pedido.</div>`; }
function colorPreview(s){ const capId=document.querySelector('#globalCap')?.value; const cap=catalogs.caps.find(c=>String(c.id)===String(capId)); return cap?.photo_url ? `<img src="${imgUrl(cap.photo_url)}" class="section-cap-img">` : `<div class="empty-preview">Sin gorra general seleccionada</div>`; }
function threadRows(s,i){
  const rows = (s.thread_steps && s.thread_steps.length ? s.thread_steps : []);
  return rows.map((t,j)=>{
    const hex = t.color_hex || '';
    const title = t.thread_name ? `${t.thread_name}${t.thread_sku?' · '+t.thread_sku:''}` : 'Selecciona hilo';
    const sub = t.thread_name ? `RGB ${hex||'N/A'} · Puntadas ${Number(t.stitches||t.notes||0)}` : 'Elige viendo el color y la cantidad';
    const evaFromCatalog = evaCatalogById(t.eva_id);
    const evaHex = t.eva_hex || evaFromCatalog?.hex_value || evaFromCatalog?.color_hex || evaFromCatalog?.hex || '';
    const evaTitle = t.eva_id ? (t.eva_name || evaFromCatalog?.name || 'EVA') : 'Sin EVA';
    const evaSku = t.eva_sku || evaFromCatalog?.sku || '';
    const evaSub = t.eva_id ? `${evaSku ? evaSku + ' · ' : ''}HEX ${evaHex || 'N/A'}` : 'No aplica EVA sobre este hilo';
    return `<div class="factory-thread-rich-row factory-new-order-thread-row" data-thread-row="${i}-${j}">
      <span class="thread-index-pill">${j+1}</span>
      <div class="factory-rich-select factory-thread-select" data-thread-box="${i}-${j}">
        <label class="mini-label">Hilo/color</label>
        <button type="button" class="factory-rich-select-btn" data-thread-open="${i}-${j}"><span class="thread-color-dot ${hex?'':'empty'}" ${hex?`style="background:${esc(hex)}"`:''}></span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><em>⌄</em></button>
        <div class="factory-rich-select-menu">${fpoThreadOptionsHtml().replaceAll('data-fpo-thread-value','data-thread-value')}</div>
      </div>
      <div class="field mini factory-stitches-field"><label>Puntadas</label><input data-thread-stitches="${i}-${j}" type="number" min="0" step="1" value="${esc(t.stitches||t.notes||0)}" placeholder="0"></div>
      <div class="factory-rich-select factory-eva-select" data-eva-box="${i}-${j}" data-eva-id="${esc(t.eva_id||'')}" data-eva-name="${esc(evaTitle||'')}" data-eva-sku="${esc(evaSku||'')}" data-eva-hex="${esc(evaHex||'')}">
        <label class="mini-label">EVA sobre hilo</label>
        <button type="button" class="factory-rich-select-btn" data-eva-open="${i}-${j}"><span class="thread-color-dot ${evaHex?'':'empty'}" ${evaHex?`style="background:${esc(evaHex)}"`:''}></span><span><b>${esc(evaTitle)}</b><small>${esc(evaSub)}</small></span><em>⌄</em></button>
        <div class="factory-rich-select-menu">${fpoEvaOptionsHtml().replaceAll('data-fpo-eva-value','data-eva-value')}</div>
      </div>
      <button type="button" class="btn danger small factory-thread-remove" data-remove-thread="${i}-${j}">Eliminar</button>
    </div>`;
  }).join('') || '<p class="muted">Agrega los hilos en el orden real del diseño.</p>';
}

function bindSectionEvents(){
  $$('[data-field]').forEach(el=>{
    const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(eventName, ()=>{
      const i = Number(el.dataset.i);
      const key = el.dataset.field;
      if(!sections[i] || !key) return;
      sections[i][key] = el.value;
      if(['width_mm','height_mm','stitch_count'].includes(key)) {
        calc(sections[i]);
        renderSections();
      }
    });
  });

  $$('[data-add-thread]').forEach(btn=>{
    btn.onclick = ()=>{
      const i = Number(btn.dataset.addThread);
      if(!sections[i].thread_steps) sections[i].thread_steps = [];
      sections[i].thread_steps.push({ notes:'', stitches:0 });
      renderSections();
    };
  });

  $$('[data-remove-thread]').forEach(btn=>{
    btn.onclick = ()=>{
      const [i,j] = btn.dataset.removeThread.split('-').map(Number);
      if(sections[i]?.thread_steps) sections[i].thread_steps.splice(j,1);
      renderSections();
    };
  });

  $$('[data-remove-section]').forEach(btn=>{
    btn.onclick = ()=>{
      const i = Number(btn.dataset.removeSection);
      sections.splice(i,1);
      if(!sections.length) sections.push(blankSection());
      renderSections();
    };
  });

  $$('[data-thread-open]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const box = btn.closest('[data-thread-box]');
      document.querySelectorAll('#sectionsBox .factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); });
      box?.classList.toggle('open');
    };
  });

  $$('[data-thread-value]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const row = btn.closest('[data-thread-row]');
      const [i,j] = (row?.dataset.threadRow || '0-0').split('-').map(Number);
      if(!sections[i].thread_steps) sections[i].thread_steps = [];
      if(!sections[i].thread_steps[j]) sections[i].thread_steps[j] = {};
      const val = btn.dataset.threadValue || '';
      Object.assign(sections[i].thread_steps[j], {
        thread_name: btn.dataset.name || '',
        thread_sku: btn.dataset.sku || '',
        color_hex: btn.dataset.hex || '',
        color_id: val.startsWith('c') ? val.slice(1) : '',
        thread_id: val && !val.startsWith('c') ? val : ''
      });
      renderSections();
    };
  });

  $$('[data-eva-open]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const box = btn.closest('[data-eva-box]');
      document.querySelectorAll('#sectionsBox .factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); });
      box?.classList.toggle('open');
    };
  });

  $$('[data-eva-value]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const row = btn.closest('[data-thread-row]');
      const [i,j] = (row?.dataset.threadRow || '0-0').split('-').map(Number);
      if(!sections[i].thread_steps) sections[i].thread_steps = [];
      if(!sections[i].thread_steps[j]) sections[i].thread_steps[j] = {};
      Object.assign(sections[i].thread_steps[j], {
        eva_id: btn.dataset.evaValue || '',
        eva_name: btn.dataset.name || '',
        eva_sku: btn.dataset.sku || '',
        eva_hex: btn.dataset.hex || ''
      });
      renderSections();
    };
  });

  $$('[data-thread-stitches]').forEach(el=>{
    el.oninput = ()=>{
      const [i,j] = el.dataset.threadStitches.split('-').map(Number);
      if(!sections[i].thread_steps) sections[i].thread_steps = [];
      if(!sections[i].thread_steps[j]) sections[i].thread_steps[j] = {};
      sections[i].thread_steps[j].notes = el.value;
      sections[i].thread_steps[j].stitches = Number(el.value || 0);
    };
  });

  $$('[data-file]').forEach(el=>{
    el.onchange = async ()=>{
      const i = Number(el.dataset.i);
      const kind = el.dataset.file;
      const file = el.files?.[0];
      if(!file || !sections[i]) return;
      const card = el.closest('.upload-card');
      try{
        card?.classList.add('uploading');
        toast('success', `Subiendo ${file.name}...`);
        const saved = await uploadFactoryPosSectionFile(file, kind);
        if(saved?.url){
          if(kind === 'section_photo'){
            sections[i].section_photo_url = saved.url;
            sections[i].section_photo_name = saved.original_name || saved.name || file.name;
          }
          if(kind === 'dst'){
            sections[i].dst_file_url = saved.url;
            sections[i].dst_original_name = saved.original_name || saved.name || file.name;
          }
          if(kind === 'dgt'){
            sections[i].dgt_file_url = saved.url;
            sections[i].dgt_original_name = saved.original_name || saved.name || file.name;
          }
        }

        if(kind === 'dst'){
          try{
            const meta = await parseDst(file);
            sections[i].width_mm = meta.width;
            sections[i].height_mm = meta.height;
            sections[i].stitch_count = meta.stitches;
            sections[i].design_name = meta.name;
            sections[i].thread_steps = (meta.blocks || []).slice(0,30).map(b => ({
              notes: String(b.stitches || 0),
              stitches: Number(b.stitches || 0)
            }));
            const info = document.querySelector(`[data-dst-info="${i}"]`);
            if(info) info.textContent = `Detectado: ${meta.name} · ${meta.width} x ${meta.height} mm · ${meta.stitches} puntadas · ${meta.blocks?.length || 1} pasos`;
          }catch(err){
            toast('error', 'Se guardó el DST, pero no se pudo leer: ' + err.message);
          }
        }
        toast('success', `Archivo guardado: ${file.name}`);
        renderSections();
      }catch(err){
        toast('error', 'No se pudo guardar el archivo: ' + err.message);
      }finally{
        card?.classList.remove('uploading');
      }
    };
  });
}
function renderSections(){
  const countEl = $('#sectionCount');
  const sectionsEl = $('#sectionsBox');
  if(!countEl || !sectionsEl) return;
  countEl.textContent=sections.length;
  sectionsEl.innerHTML=sections.map((s,i)=>{calc(s); return `<div class="factory-section-card">
    <h4>APARTADO ${i+1}</h4>
    <div class="field"><label>Gorra general del pedido</label>${capSelect(s,i)}<small>Se descuenta una cantidad total del pedido, no por apartado.</small></div>
    <div class="section-preview">${colorPreview(s)}</div>
    <div class="factory-form">
      <div class="field"><label>Tipo</label><select data-field="embroidery_type" data-i="${i}">${embroideryTypeOptions(s.embroidery_type)}</select></div>
      <div class="field"><label>Máquina</label><select data-field="machine_name" data-i="${i}"><option>SWF</option><option>TAJIMA</option><option>MANUAL</option></select></div>
      <div class="field full"><label>Nombre de diseño</label><input data-field="design_name" data-i="${i}" value="${esc(s.design_name)}"></div>
      <div class="field"><label>Medida X (mm)</label><input data-field="width_mm" data-i="${i}" type="number" step="0.01" value="${s.width_mm||''}"></div>
      <div class="field"><label>Medida Y (mm)</label><input data-field="height_mm" data-i="${i}" type="number" step="0.01" value="${s.height_mm||''}"></div>
      <div class="metric-mini"><b>ÁREA DISEÑO</b><strong>${s.area_mm2||0} mm²</strong></div>
      <div class="field"><label>Puntadas QTY</label><input data-field="stitch_count" data-i="${i}" type="number" value="${s.stitch_count||''}"></div>
      <div class="metric-mini"><b>HILO APROX.</b><strong>${s.thread_length_m||0} m</strong></div>
    </div>
    <div class="thread-box"><div class="factory-section-head"><h4>Secuencia de hilo / EVA</h4><button type="button" class="btn small" data-add-thread="${i}">Agregar paso</button></div><div>${threadRows(s,i)}</div></div>
    <div class="field"><label>Características especiales y chequeos</label><textarea data-field="special_checks" data-i="${i}" placeholder="Ej: Revisar orientación, tensión, EVA, centro, estabilizador...">${esc(s.special_checks)}</textarea></div>
    <div class="field"><label>Nombre de la gorra</label><input data-field="cap_display_name" data-i="${i}" value="${esc(s.cap_display_name)}"></div>
    <div class="field"><label>Notas anteriores / seguimiento libre</label><textarea data-field="followup_notes" data-i="${i}">${esc(s.followup_notes)}</textarea></div>
    <div class="factory-upload-grid">
      <div class="upload-card"><label>Foto del apartado</label><input data-file="section_photo" data-i="${i}" type="file" accept="image/*">${fileSavedHtml(s.section_photo_url, s.section_photo_name)}</div>
      <div class="upload-card"><label>Archivo DST</label><input data-file="dst" data-i="${i}" type="file" accept=".dst,application/octet-stream"><small data-dst-info="${i}">Al subirlo se autollenan nombre, medidas y puntadas por bloque.</small>${fileSavedHtml(s.dst_file_url, s.dst_original_name)}</div>
      <div class="upload-card"><label>Archivo DGT</label><input data-file="dgt" data-i="${i}" type="file" accept=".dgt,application/octet-stream">${fileSavedHtml(s.dgt_file_url, s.dgt_original_name)}</div>
    </div>
    <button type="button" class="btn danger small" data-remove-section="${i}">Eliminar apartado</button>
  </div>`}).join('');
  bindSectionEvents();
}
function bitValue(v, mask, amount) {
  return (v & mask) ? amount : 0;
}
function decodeDstDelta(b0, b1, b2) {
  let x = 0;
  let y = 0;
  x += bitValue(b0, 0x01, 1);
  x -= bitValue(b0, 0x02, 1);
  x += bitValue(b0, 0x04, 9);
  x -= bitValue(b0, 0x08, 9);
  y -= bitValue(b0, 0x10, 9);
  y += bitValue(b0, 0x20, 9);
  y -= bitValue(b0, 0x40, 1);
  y += bitValue(b0, 0x80, 1);
  x += bitValue(b1, 0x01, 27);
  x -= bitValue(b1, 0x02, 27);
  y -= bitValue(b1, 0x04, 27);
  y += bitValue(b1, 0x08, 27);
  x += bitValue(b1, 0x10, 3);
  x -= bitValue(b1, 0x20, 3);
  y -= bitValue(b1, 0x40, 3);
  y += bitValue(b1, 0x80, 3);
  x += bitValue(b2, 0x04, 81);
  x -= bitValue(b2, 0x08, 81);
  y -= bitValue(b2, 0x10, 81);
  y += bitValue(b2, 0x20, 81);
  return { x, y };
}
function parseDstHeader(headerText = "") {
  function readNum(tag) {
    const safe = tag.replace(/[+]/g, "\\+");
    const m = headerText.match(new RegExp(safe + "\\s*([\\-\\+]?[0-9]+)"));
    return m ? Number(m[1]) : null;
  }
  const plusX = readNum("+X:");
  const minusX = readNum("-X:");
  const plusY = readNum("+Y:");
  const minusY = readNum("-Y:");
  const stitches = readNum("ST:");
  let widthMm = null;
  let heightMm = null;
  if (typeof plusX === "number" && typeof minusX === "number") widthMm = Number(((Math.abs(plusX) + Math.abs(minusX)) / 10).toFixed(2));
  if (typeof plusY === "number" && typeof minusY === "number") heightMm = Number(((Math.abs(plusY) + Math.abs(minusY)) / 10).toFixed(2));
  return { widthMm, heightMm, headerStitches: stitches };
}
async function parseDst(file){
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const headerText = new TextDecoder("ascii", { fatal: false }).decode(bytes.slice(0, Math.min(512, bytes.length)));
  const headerInfo = parseDstHeader(headerText);
  let x = 0, y = 0, minX = 0, maxX = 0, minY = 0, maxY = 0, totalStitches = 0;
  const blocks = [];
  let currentBlock = 0;
  for (let i = 512; i + 2 < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    if (b0 === 0x00 && b1 === 0x00 && b2 === 0xF3) break;
    if (b0 === 0x00 && b1 === 0x00 && (b2 === 0xC3 || b2 === 0x83 || b2 === 0xA3)) {
      if (currentBlock > 0) {
        blocks.push(currentBlock);
        currentBlock = 0;
      }
      continue;
    }
    const delta = decodeDstDelta(b0, b1, b2);
    x += delta.x;
    y += delta.y;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    totalStitches += 1;
    currentBlock += 1;
  }
  if (currentBlock > 0) blocks.push(currentBlock);
  const widthMm = headerInfo.widthMm != null ? headerInfo.widthMm : Number(((Math.abs(maxX - minX)) / 10).toFixed(2));
  const heightMm = headerInfo.heightMm != null ? headerInfo.heightMm : Number(((Math.abs(maxY - minY)) / 10).toFixed(2));
  const designName = file.name.replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
  return {
    name: designName,
    width: Number(widthMm || 0),
    height: Number(heightMm || 0),
    stitches: Number(headerInfo.headerStitches || totalStitches || 0),
    changes: blocks.length || 1,
    blocks: (blocks.length ? blocks : [Number(headerInfo.headerStitches || totalStitches || 0)]).map((stitches, idx) => ({ step: idx + 1, stitches: Number(stitches || 0) }))
  };
}


function normalizePosCatalogs(raw={}){
  const list = (v)=>Array.isArray(v)?v:(Array.isArray(v?.data)?v.data:[]);
  return {
    categories:list(raw.categories),
    subcategories:list(raw.subcategories),
    subsubcategories:list(raw.subsubcategories),
    subsubsubcategories:list(raw.subsubsubcategories),
    subsubsubsubcategories:list(raw.subsubsubsubcategories)
  };
}
function setOptions(el, rows=[], placeholder='Todas'){
  if(!el) return;
  el.innerHTML = `<option value="">${esc(placeholder)}</option>` + (rows||[]).map(r=>`<option value="${esc(r.id)}" title="${esc(r.name)}">${esc(r.name)}</option>`).join('');
  setTimeout(()=>window.enhanceAllSelects?.(),0);
}
function posSubs(catId){ return (posCatalogs.subcategories||[]).filter(x=>!catId || Number(x.category_id)===Number(catId)); }
function posSubsubs(subId){ return (posCatalogs.subsubcategories||[]).filter(x=>!subId || Number(x.subcategory_id)===Number(subId)); }
function posSubsubsubs(subsubId){ return (posCatalogs.subsubsubcategories||[]).filter(x=>!subsubId || Number(x.subsubcategory_id)===Number(subsubId)); }
function posSubsubsubsubs(subsubsubId){ return (posCatalogs.subsubsubsubcategories||[]).filter(x=>!subsubsubId || Number(x.subsubsubcategory_id)===Number(subsubsubId)); }
function renderFactoryPosFilters(){
  setOptions($('#factoryPosCategory'), posCatalogs.categories, 'Todas');
  setOptions($('#factoryPosSubcategory'), [], 'Primero categoría');
  setOptions($('#factoryPosSubsubcategory'), [], 'Primero subcategoría');
  setOptions($('#factoryPosSubsubsubcategory'), [], 'Primero subsubcategoría');
  setOptions($('#factoryPosSubsubsubsubcategory'), [], 'Primero subsubsubcategoría');
}
function factoryPosQs(){
  const qs = new URLSearchParams();
  qs.set('limit','500');
  qs.set('page', String(factoryPosMeta.page || 1));
  [['category_id','#factoryPosCategory'],['subcategory_id','#factoryPosSubcategory'],['subsubcategory_id','#factoryPosSubsubcategory'],['subsubsubcategory_id','#factoryPosSubsubsubcategory'],['subsubsubsubcategory_id','#factoryPosSubsubsubsubcategory'],['min_qty','#factoryPosQtyMin'],['search','#factoryPosSearch']].forEach(([k,sel])=>{
    const raw=$(sel)?.value;
    const v = raw === undefined || raw === null ? '' : String(raw).trim();
    if(v !== '') qs.set(k,v);
  });
  return qs;
}
function resetFactoryPosPage(){
  factoryPosMeta.page = 1;
}
function normalizeProductRows(res){
  return Array.isArray(res?.data) ? res.data : (Array.isArray(res?.rows) ? res.rows : []);
}
function normalizeProductMeta(res){
  return {
    page: Number(res?.meta?.page || factoryPosMeta.page || 1),
    limit: Number(res?.meta?.limit || 500),
    total_products: Number(res?.meta?.total_products || 0),
    total_stock: Number(res?.meta?.total_stock || 0),
    total_variations: Number(res?.meta?.total_variations || 0),
    total_pages: Math.max(1, Number(res?.meta?.total_pages || 1))
  };
}
function groupFactoryPosRows(rows=[]){
  const map = new Map();
  rows.forEach(r=>{
    const id = Number(r.product_id || r.id || 0);
    if(!id) return;
    if(!map.has(id)) map.set(id,{...r, product_id:id, variations:[]});
    if(r.variation_id) map.get(id).variations.push(r);
  });
  return [...map.values()];
}
function productBaseSku(vars=[]){ return (vars.find(v=>v.sku)?.sku || '').split('-').slice(0,1).join('-'); }
function variationLabel(v={}){ return [v.size_name || v.size || 'Sin talla', v.sub_size_name].filter(Boolean).join(' / '); }
function catPath(p={}){ return [p.category_name,p.subcategory_name,p.subsubcategory_name,p.subsubsubcategory_name,p.subsubsubsubcategory_name].filter(Boolean).join(' / '); }
function firstImg(p={}){ return p.thumbnail ? `<img src="${imgUrl(p.thumbnail)}" alt="${esc(p.name||'Producto')}" loading="lazy">` : '<div class="thumb empty">📦</div>'; }

function defaultFactoryPosDraft(p={}){
  return {
    saved:false,
    sent:false,
    order_id:null,
    general:{
      global_cap_id:'',
      global_cap_name:p.name || '',
      global_cap_sku:'',
      assigned_qty:1,
      priority_level:'MEDIA',
      order_sku:'',
      cap_display_name:p.name || '',
      comments:'',
      extra_notes:''
    },
    sections:[blankSection()]
  };
}
function getFactoryPosDraft(productId, p={}){
  const id = String(productId || p.product_id || '');
  if(!factoryPosOrderDrafts.has(id)){
    factoryPosOrderDrafts.set(id, loadFactoryPosDraftLocal(id) || defaultFactoryPosDraft(p));
  }
  return factoryPosOrderDrafts.get(id);
}
function productDraftStatus(productId, p={}){
  const id = String(productId || p.product_id || '');
  const d = factoryPosOrderDrafts.get(id) || loadFactoryPosDraftLocal(id);
  if(d && !factoryPosOrderDrafts.has(id)) factoryPosOrderDrafts.set(id, d);
  if(d?.sent) return { label:'Enviado', cls:'sent' };
  if(d?.saved) return { label:'Guardado', cls:'saved' };
  return { label:'Crear pedido', cls:'' };
}

const FPO_DRAFT_STORAGE_PREFIX = 'AY_FACTORY_POS_DRAFT_';

function fpoDraftStorageKey(productId){
  return `${FPO_DRAFT_STORAGE_PREFIX}${productId}`;
}
function stripFilesForStorage(draft = {}){
  const clean = JSON.parse(JSON.stringify(draft, (key, value) => {
    if(value instanceof File) return undefined;
    return value;
  }));
  delete clean.files;
  return clean;
}
function saveFactoryPosDraftLocal(productId, draft){
  try{
    localStorage.setItem(fpoDraftStorageKey(productId), JSON.stringify(stripFilesForStorage(draft)));
  }catch(_err){}
}
function removeFactoryPosDraftLocal(productId){
  try{ localStorage.removeItem(fpoDraftStorageKey(productId)); }catch(_err){}
}
function loadFactoryPosDraftLocal(productId){
  try{
    const raw = localStorage.getItem(fpoDraftStorageKey(productId));
    if(!raw) return null;
    const parsed = JSON.parse(raw);
    if(parsed && typeof parsed === 'object'){
      if(!parsed.general) parsed.general = {};
      if(!Array.isArray(parsed.sections) || !parsed.sections.length) parsed.sections = [blankSection()];
      return parsed;
    }
  }catch(_err){}
  return null;
}
function setFactoryPosDraft(productId, draft, persist=false){
  factoryPosOrderDrafts.set(String(productId), draft);
  if(persist) saveFactoryPosDraftLocal(productId, draft);
}
function collectAndStoreFactoryPosDraft(productId, p={}, persist=false){
  const draft = collectFactoryPosDraft(productId, p);
  setFactoryPosDraft(productId, draft, persist);
  return draft;
}
function selectedCapFromValue(value){
  return (catalogs.caps || []).find(c=>String(c.id)===String(value)) || null;
}
function capThumbHtml(cap){
  if(cap?.photo_url) return `<span class="factory-cap-thumb"><img src="${imgUrl(cap.photo_url)}" alt="${esc(cap.name || 'Gorra')}"></span>`;
  return `<span class="factory-cap-thumb empty">🧢</span>`;
}
function capOptionsHtml(valueAttr='data-cap-value'){
  const empty = `<button type="button" class="factory-color-option factory-cap-option" ${valueAttr}="" data-name="" data-sku="" data-photo="">${capThumbHtml(null)}<span><b>Sin gorra</b><small>Quitar selección general</small></span></button>`;
  const rows = (catalogs.caps||[]).map(c=>`<button type="button" class="factory-color-option factory-cap-option" ${valueAttr}="${esc(c.id)}" data-name="${esc(c.name)}" data-sku="${esc(c.sku||'')}" data-photo="${esc(c.photo_url||'')}">${capThumbHtml(c)}<span><b>${esc(c.name||'Gorra')}</b><small>${esc(c.sku||'SIN SKU')} · ${Number(c.current_qty||0)} pzs</small></span></button>`).join('');
  return empty + rows;
}
function capSelectControlHtml({ selectedValue='', boxAttr='data-cap-box', openAttr='data-cap-open', valueAttr='data-cap-value', hiddenInputHtml='', placeholder='Selecciona gorra general', help='Elige el modelo real de gorra para el pedido' }={}){
  const cap = selectedCapFromValue(selectedValue);
  const title = cap?.name || placeholder;
  const sub = cap ? `${cap.sku||'SIN SKU'} · ${Number(cap.current_qty||0)} pzs` : help;
  return `<div class="factory-rich-select factory-cap-select" ${boxAttr}>${hiddenInputHtml}<button type="button" class="factory-rich-select-btn factory-cap-select-btn" ${openAttr}>${capThumbHtml(cap)}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span><em>⌄</em></button><div class="factory-rich-select-menu">${capOptionsHtml(valueAttr)}</div></div>`;
}
function fpoCapSelectControlHtml(selectedValue=''){
  return capSelectControlHtml({
    selectedValue,
    boxAttr:'data-fpo-cap-box',
    openAttr:'data-fpo-cap-open',
    valueAttr:'data-fpo-cap-value',
    hiddenInputHtml:`<input type="hidden" data-fpo-field="global_cap_id" value="${esc(selectedValue||'')}">`
  });
}
function fpoThreadOptionsHtml(){
  const no = `<button type="button" class="factory-color-option" data-fpo-thread-value="" data-name="" data-sku="" data-hex=""><span class="thread-color-dot empty"></span><b>Sin hilo</b><small>Quitar selección</small></button>`;
  const threads = (catalogs.threads||[]).map(h=>`<button type="button" class="factory-color-option" data-fpo-thread-value="${esc(h.id)}" data-name="${esc(h.name)}" data-sku="${esc(h.sku)}" data-hex="${esc(h.color_hex)}"><span class="thread-color-dot" style="background:${esc(h.color_hex||'#d1d5db')}"></span><b>${esc(h.name||'Hilo')}</b><small>${esc(h.sku||'SIN SKU')} · RGB ${esc(h.color_hex||'')}</small></button>`).join('');
  const colors = (catalogs.colors||[]).map(c=>`<button type="button" class="factory-color-option" data-fpo-thread-value="c${esc(c.id)}" data-name="${esc(c.name)}" data-sku="${esc(c.code||c.name)}" data-hex="${esc(c.hex_value)}"><span class="thread-color-dot" style="background:${esc(c.hex_value||'#d1d5db')}"></span><b>${esc(c.name||'Color')}</b><small>${esc(c.code||'')} · RGB ${esc(c.hex_value||'')}</small></button>`).join('');
  return no + threads + colors;
}
function fpoEvaOptionsHtml(){
  const no = `<button type="button" class="factory-color-option" data-fpo-eva-value="" data-name="Sin EVA" data-sku="" data-hex=""><span class="thread-color-dot empty"></span><b>Sin EVA</b><small>No aplica EVA sobre este hilo</small></button>`;
  const evas = (catalogs.evas||[]).map(e=>{
    const hex = e.hex_value || e.color_hex || e.hex || '#d1d5db';
    return `<button type="button" class="factory-color-option" data-fpo-eva-value="${esc(e.id)}" data-name="${esc(e.name)}" data-sku="${esc(e.sku||'')}" data-hex="${esc(hex)}"><span class="thread-color-dot" style="background:${esc(hex)}"></span><b>${esc(e.name||'EVA')}</b><small>${esc(e.sku||'SIN SKU')} · HEX ${esc(hex||'')}</small></button>`;
  }).join('');
  return no + evas;
}
function evaCatalogById(value){
  return (catalogs.evas || []).find(e => String(e.id) === String(value)) || null;
}
function fpoThreadRows(s,i){
  const rows = (s.thread_steps && s.thread_steps.length ? s.thread_steps : [{notes:'',stitches:0}]);
  return rows.map((t,j)=>{
    const hex = t.color_hex || '';
    const title = t.thread_name ? `${t.thread_name}${t.thread_sku?' · '+t.thread_sku:''}` : 'Selecciona hilo';
    const sub = t.thread_name ? `RGB ${hex||'N/A'} · Puntadas ${Number(t.stitches||t.notes||0)}` : 'Elige viendo el color y la cantidad';
    const evaFromCatalog = evaCatalogById(t.eva_id);
    const evaHex = t.eva_hex || evaFromCatalog?.hex_value || evaFromCatalog?.color_hex || evaFromCatalog?.hex || '';
    const evaTitle = t.eva_id ? (t.eva_name || evaFromCatalog?.name || 'EVA') : 'Sin EVA';
    const evaSku = t.eva_sku || evaFromCatalog?.sku || '';
    const evaSub = t.eva_id ? `${evaSku ? evaSku + ' · ' : ''}HEX ${evaHex || 'N/A'}` : 'No aplica EVA sobre este hilo';
    return `<div class="factory-thread-rich-row" data-fpo-thread-row="${i}-${j}">
      <span class="thread-index-pill">${j+1}</span>
      <div class="factory-rich-select factory-thread-select" data-fpo-thread-box="${i}-${j}">
        <label class="mini-label">Hilo/color</label>
        <button type="button" class="factory-rich-select-btn" data-fpo-thread-open="${i}-${j}"><span class="thread-color-dot ${hex?'':'empty'}" ${hex?`style="background:${esc(hex)}"`:''}></span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><em>⌄</em></button>
        <div class="factory-rich-select-menu">${fpoThreadOptionsHtml()}</div>
      </div>
      <div class="field mini factory-stitches-field"><label>Puntadas</label><input data-fpo-thread-stitches="${i}-${j}" type="number" min="0" step="1" value="${esc(t.stitches||t.notes||0)}" placeholder="0"></div>
      <div class="factory-rich-select factory-eva-select" data-fpo-eva-box="${i}-${j}" data-eva-id="${esc(t.eva_id||'')}" data-eva-name="${esc(evaTitle||'')}" data-eva-sku="${esc(evaSku||'')}" data-eva-hex="${esc(evaHex||'')}">
        <label class="mini-label">EVA sobre hilo</label>
        <button type="button" class="factory-rich-select-btn" data-fpo-eva-open="${i}-${j}"><span class="thread-color-dot ${evaHex?'':'empty'}" ${evaHex?`style="background:${esc(evaHex)}"`:''}></span><span><b>${esc(evaTitle)}</b><small>${esc(evaSub)}</small></span><em>⌄</em></button>
        <div class="factory-rich-select-menu">${fpoEvaOptionsHtml()}</div>
      </div>
      <button type="button" class="btn danger small factory-thread-remove" data-fpo-remove-thread="${i}-${j}">Eliminar</button>
    </div>`;
  }).join('');
}
function factoryOrderCreatorHtml(p){
  const draft = getFactoryPosDraft(p.product_id, p);
  const g = draft.general || {};
  if(!g.cap_display_name) g.cap_display_name = p.name || '';
  draft.general = g;
  const status = productDraftStatus(p.product_id, p);
  const sections = draft.sections && draft.sections.length ? draft.sections : [blankSection()];
  const vars = p.variations || [];
  const mainVar = vars.find(v=>Number(v.qty||v.stock||0)>0) || vars[0] || {};
  const sku = productBaseSku(vars) || mainVar.sku || p.sku || '';
  return `<div class="factory-pos-order-modal-backdrop" data-fpo-modal-backdrop>
    <div class="factory-pos-order-modal" data-fpo-card="${esc(p.product_id)}" role="dialog" aria-modal="true">
      <div class="factory-pos-order-modal-head">
        <div><span class="pill">PRODUCTO POS → FÁBRICA</span><h2>${esc(p.name||'Producto')}</h2><p>${esc(catPath(p)||'Sin ruta')} · SKU ${esc(sku||'N/A')}</p></div>
        <button type="button" class="modal-close" data-fpo-close>×</button>
      </div>
      <div class="factory-pos-order-modal-body">
        <section class="factory-pos-modal-product">
          <div class="factory-pos-modal-img">${firstImg(p)}</div>
          <div><h3>Información del producto</h3><p>${esc(p.description||'Sin descripción')}</p><a class="btn soft" href="product.html?id=${esc(p.product_id)}" target="_blank" rel="noopener">✏️ Editor completo</a></div>
          <div class="table-wrap"><table class="table compact-table"><thead><tr><th>SKU</th><th>Color</th><th>Talla</th><th>Stock</th><th>Precio</th></tr></thead><tbody>${vars.map(v=>`<tr><td><b>${esc(v.sku||'')}</b></td><td>${esc(v.color_name||'')}</td><td>${esc(variationLabel(v))}</td><td>${Number(v.qty||v.stock||0)} pzs</td><td>$${Number(v.price||p.base_price||0).toFixed(2)}</td></tr>`).join('')||'<tr><td colspan="5">Sin variaciones.</td></tr>'}</tbody></table></div>
        </section>
        <section class="factory-pos-order-maker overlay-mode">
          <div class="factory-pos-order-head"><div><b>Creador de pedido de fábrica</b><small>El DST autollena nombre, medidas, puntadas y pasos de color.</small></div><span class="factory-pos-save-chip ${status.cls}">${status.label}</span></div>
          <div class="factory-form factory-pos-order-form">
            <div class="field"><label>Gorra general</label>${fpoCapSelectControlHtml(g.global_cap_id)}</div>
            <div class="field"><label>Cantidad general asignada</label><input data-fpo-field="assigned_qty" type="number" min="1" value="${esc(g.assigned_qty||1)}"></div>
            <div class="field"><label>Prioridad</label><select data-fpo-field="priority_level"><option value="BAJA" ${g.priority_level==='BAJA'?'selected':''}>BAJA</option><option value="MEDIA" ${(!g.priority_level||g.priority_level==='MEDIA')?'selected':''}>MEDIA</option><option value="ALTA" ${g.priority_level==='ALTA'?'selected':''}>ALTA</option></select></div>
            <div class="field"><label>SKU pedido</label><input data-fpo-field="order_sku" placeholder="Automático si se deja vacío" value="${esc(g.order_sku||'')}"></div>
            <div class="field"><label>Nombre de la gorra</label><input data-fpo-field="cap_display_name" value="${esc(g.cap_display_name || p.name || '')}"></div>
            <div class="field full"><label>Comentarios generales</label><textarea data-fpo-field="comments">${esc(g.comments||'')}</textarea></div>
            <div class="field full"><label>Notas extra generales</label><textarea data-fpo-field="extra_notes">${esc(g.extra_notes||'')}</textarea></div>
          </div>
          <div class="factory-section-head factory-pos-section-head"><h3>Apartados (<span>${sections.length}</span>)</h3><button type="button" class="btn small" data-fpo-add-section="${esc(p.product_id)}">Agregar apartado</button></div>
          <div class="factory-pos-sections">${sections.map((sec,i)=>factoryPosSectionHtml(p.product_id, sec, i)).join('')}</div>
        </section>
      </div>
      <div class="factory-pos-order-modal-actions"><button type="button" class="btn soft" data-fpo-save="${esc(p.product_id)}">Guardar captura</button><button type="button" class="btn success" data-fpo-send="${esc(p.product_id)}">Enviar a procesando</button></div>
    </div>
  </div>`;
}
function factoryPosSectionHtml(productId, s, i){
  calc(s);
  return `<div class="factory-section-card factory-pos-inline-section" data-fpo-section="${i}">
    <div class="factory-section-head"><h4>Apartado ${i+1}</h4><button type="button" class="btn small" data-fpo-add-thread="${i}">Agregar paso</button></div>
    <div class="factory-form">
      <div class="field"><label>Tipo</label><select data-fpo-section-field="embroidery_type">${embroideryTypeOptions(s.embroidery_type)}</select></div>
      <div class="field"><label>Máquina</label><select data-fpo-section-field="machine_name"><option ${s.machine_name==='SWF'?'selected':''}>SWF</option><option ${s.machine_name==='TAJIMA'?'selected':''}>TAJIMA</option><option ${s.machine_name==='MANUAL'?'selected':''}>MANUAL</option></select></div>
      <div class="field full"><label>Nombre de diseño</label><input data-fpo-section-field="design_name" value="${esc(s.design_name||'')}"></div>
      <div class="field"><label>Medida X (mm)</label><input data-fpo-section-field="width_mm" type="number" step="0.01" value="${esc(s.width_mm||'')}"></div>
      <div class="field"><label>Medida Y (mm)</label><input data-fpo-section-field="height_mm" type="number" step="0.01" value="${esc(s.height_mm||'')}"></div>
      <div class="metric-mini"><b>ÁREA DISEÑO</b><strong>${s.area_mm2||0} mm²</strong></div>
      <div class="field"><label>Puntadas QTY</label><input data-fpo-section-field="stitch_count" type="number" value="${esc(s.stitch_count||'')}"></div>
      <div class="metric-mini"><b>HILO APROX.</b><strong>${s.thread_length_m||0} m</strong></div>
    </div>
    <div class="thread-box modern-thread-box"><div class="factory-section-head"><h4>Secuencia de hilo / EVA</h4><small>Lee los pasos desde el DST o agrégalos manualmente.</small></div>${fpoThreadRows(s,i)}</div>
    <div class="factory-form">
      <div class="field full"><label>Características especiales</label><textarea data-fpo-section-field="special_checks">${esc(s.special_checks||'')}</textarea></div>
      <div class="field full"><label>Notas anteriores / seguimiento</label><textarea data-fpo-section-field="followup_notes">${esc(s.followup_notes||'')}</textarea></div>
    </div>
    <div class="factory-upload-grid">
      <div class="upload-card"><label>Foto del apartado</label><input data-fpo-file="section_photo" data-section-index="${i}" type="file" accept="image/*">${fileSavedHtml(s.section_photo_url, s.section_photo_name)}</div>
      <div class="upload-card"><label>Archivo DST</label><input data-fpo-file="dst" data-section-index="${i}" type="file" accept=".dst,application/octet-stream"><small data-fpo-dst-info="${i}">Al subirlo se autollenan nombre, medidas, puntadas y pasos.</small>${fileSavedHtml(s.dst_file_url, s.dst_original_name)}</div>
      <div class="upload-card"><label>Archivo DGT</label><input data-fpo-file="dgt" data-section-index="${i}" type="file" accept=".dgt,application/octet-stream">${fileSavedHtml(s.dgt_file_url, s.dgt_original_name)}</div>
    </div>
    <button type="button" class="btn danger small" data-fpo-remove-section="${esc(productId)}" data-index="${i}">Eliminar apartado</button>
  </div>`;
}
function collectFactoryPosDraft(productId, p={}){
  const id = String(productId || p.product_id || '');
  const draft = getFactoryPosDraft(id, p);
  const card = document.querySelector(`[data-fpo-card="${CSS.escape(id)}"]`);
  if(!card) return draft;
  const g = draft.general || {};
  card.querySelectorAll('[data-fpo-field]').forEach(el=>{
    g[el.dataset.fpoField] = el.value;
  });
  const cap = selectedCapFromValue(g.global_cap_id);
  g.global_cap_name = cap?.name || p.name || '';
  g.global_cap_sku = cap?.sku || '';
  draft.general = g;
  draft.sections = [...card.querySelectorAll('[data-fpo-section]')].map((sec,idx)=>{
    const row = { ...(draft.sections?.[idx] || blankSection()) };
    sec.querySelectorAll('[data-fpo-section-field]').forEach(el=>{ row[el.dataset.fpoSectionField] = el.value; });
    ['section_photo_url','section_photo_name','dst_file_url','dst_original_name','dgt_file_url','dgt_original_name'].forEach(k=>{
      const v = sec.dataset[k];
      if(v) row[k] = v;
    });
    if(g.cap_display_name) row.cap_display_name = g.cap_display_name;
    row.thread_steps = [...sec.querySelectorAll('[data-fpo-thread-row]')].map((r)=>{
      const [i,j] = (r.dataset.fpoThreadRow || '0-0').split('-').map(Number);
      const prev = draft.sections?.[i]?.thread_steps?.[j] || {};
      const st = r.querySelector('[data-fpo-thread-stitches]')?.value || prev.stitches || prev.notes || 0;
      const evaBox = r.querySelector('[data-fpo-eva-box]');
      const evaId = evaBox?.dataset.evaId || prev.eva_id || '';
      const eva = evaCatalogById(evaId);
      return { ...prev, stitches:Number(st||0), notes:String(st||0), eva_id:evaId||'', eva_name:evaBox?.dataset.evaName || eva?.name || '', eva_sku:evaBox?.dataset.evaSku || eva?.sku || '', eva_hex:evaBox?.dataset.evaHex || eva?.hex_value || eva?.color_hex || eva?.hex || '' };
    });
    return calc(row);
  });
  return draft;
}
function findFactoryPosProduct(productId){
  return groupFactoryPosRows(factoryPosRows).find(x=>Number(x.product_id)===Number(productId));
}
function ensureFactoryPosFiles(draft){
  if(!draft.files) draft.files = {};
  return draft.files;
}
function captureCurrentFactoryPosFiles(productId, draft){
  const id = String(productId || '');
  const modalCard = document.querySelector(`[data-fpo-card="${CSS.escape(id)}"]`);
  if(!modalCard || !draft) return draft;
  const files = ensureFactoryPosFiles(draft);
  modalCard.querySelectorAll('[data-fpo-file]').forEach(input=>{
    const idx = Number(input.dataset.sectionIndex || 0);
    const kind = input.dataset.fpoFile;
    const file = input.files?.[0];
    if(!kind || !file) return;
    if(!files[idx]) files[idx] = {};
    files[idx][kind] = file;
  });
  draft.files = files;
  return draft;
}
function appendFactoryFile(fd, key, file){
  if(file instanceof File) fd.append(key, file, file.name);
}
async function uploadFactoryPosSectionFile(file, kind){
  if(!(file instanceof File)) return null;
  const fd = new FormData();
  fd.append('file', file, file.name);
  fd.set('folder', 'orders');
  fd.set('filename', file.name);
  const res = await apiPost('/assets/upload', fd, true);
  const data = res?.data || res || {};
  return {
    url: data.url || data.location || data.file_url || '',
    name: data.filename || file.name,
    original_name: file.name,
    kind
  };
}
function fileSavedHtml(url, name){
  return url ? `<small class="fpo-file-saved">✅ Guardado: <a href="${esc(imgUrl(url))}" target="_blank" rel="noopener">${esc(name || 'archivo')}</a></small>` : '';
}

function openFactoryPosOrderModal(productId){
  const p = findFactoryPosProduct(productId);
  if(!p) return toast('error','Producto no encontrado.');
  factoryPosOrderModalProductId = Number(productId);
  renderFactoryPosOrderModal();
}
function closeFactoryPosOrderModal(){
  if(factoryPosOrderModalProductId){
    const p = findFactoryPosProduct(factoryPosOrderModalProductId);
    if(p) collectAndStoreFactoryPosDraft(factoryPosOrderModalProductId, p, false);
  }
  factoryPosOrderModalProductId = null;
  document.querySelector('[data-fpo-modal-backdrop]')?.remove();
}
function renderFactoryPosOrderModal(){
  if(!factoryPosOrderModalProductId) return;
  const p = findFactoryPosProduct(factoryPosOrderModalProductId);
  if(!p) return;
  document.querySelector('[data-fpo-modal-backdrop]')?.remove();
  document.body.insertAdjacentHTML('beforeend', factoryOrderCreatorHtml(p));
  bindFactoryPosOrderModalEvents(p.product_id);
  setTimeout(()=>window.enhanceAllSelects?.(),0);
}
function rememberFactoryPosModalPosition(){
  const backdrop = document.querySelector('[data-fpo-modal-backdrop]');
  const panel = backdrop?.querySelector('.factory-pos-order-modal');
  const focused = document.activeElement;
  const focusedSection = focused?.closest?.('[data-fpo-section]');
  const sectionIndex = focusedSection?.dataset?.fpoSection || '';
  const panelRect = panel?.getBoundingClientRect?.();
  const sectionRect = focusedSection?.getBoundingClientRect?.();
  return {
    panelScroll: panel?.scrollTop || 0,
    backdropScroll: backdrop?.scrollTop || 0,
    windowScroll: window.scrollY || 0,
    sectionIndex,
    sectionOffset: panelRect && sectionRect ? (sectionRect.top - panelRect.top) : null
  };
}
function restoreFactoryPosModalPosition(pos = {}){
  const apply = () => {
    const backdrop = document.querySelector('[data-fpo-modal-backdrop]');
    const panel = backdrop?.querySelector('.factory-pos-order-modal');
    if(backdrop) backdrop.scrollTop = Number(pos.backdropScroll || 0);
    if(panel) panel.scrollTop = Number(pos.panelScroll || 0);

    // Respaldo por si el navegador recalcula altura después de renderizar selects/archivos.
    if(panel && pos.sectionIndex !== '' && pos.sectionOffset !== null && pos.sectionOffset !== undefined){
      const sec = panel.querySelector(`[data-fpo-section="${CSS.escape(String(pos.sectionIndex))}"]`);
      if(sec){
        const panelRect = panel.getBoundingClientRect();
        const secRect = sec.getBoundingClientRect();
        const diff = (secRect.top - panelRect.top) - Number(pos.sectionOffset || 0);
        if(Math.abs(diff) > 4) panel.scrollTop += diff;
      }
    }

    if(Number.isFinite(Number(pos.windowScroll))) window.scrollTo({ top:Number(pos.windowScroll || 0), left:0, behavior:'auto' });
  };

  requestAnimationFrame(apply);
  [0, 35, 90, 180, 320].forEach(ms => setTimeout(apply, ms));
}
function refreshFactoryPosOrderModal(productId){
  if(Number(factoryPosOrderModalProductId)!==Number(productId)) return;
  const position = rememberFactoryPosModalPosition();
  renderFactoryPosOrderModal();
  restoreFactoryPosModalPosition(position);
}
function bindFactoryPosOrderModalEvents(productId){
  const modal = document.querySelector('[data-fpo-modal-backdrop]');
  if(!modal) return;
  modal.addEventListener('submit', e=>e.preventDefault());
  modal.querySelector('[data-fpo-close]')?.addEventListener('click', closeFactoryPosOrderModal);
  modal.addEventListener('click', e=>{ if(e.target?.matches?.('[data-fpo-modal-backdrop]')) closeFactoryPosOrderModal(); });
  modal.querySelectorAll('[data-fpo-save]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); saveFactoryPosDraft(Number(btn.dataset.fpoSave)); });
  modal.querySelectorAll('[data-fpo-send]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); sendFactoryPosOrder(Number(btn.dataset.fpoSend)); });
  modal.querySelectorAll('[data-fpo-add-section]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const id=Number(btn.dataset.fpoAddSection); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); d.sections.push(blankSection()); setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-remove-section]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const id=Number(btn.dataset.fpoRemoveSection); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); const idx=Number(btn.dataset.index); d.sections.splice(idx,1); if(!d.sections.length) d.sections.push(blankSection()); setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-add-thread]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const id=Number(productId); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); const i=Number(btn.dataset.fpoAddThread); if(!d.sections[i].thread_steps) d.sections[i].thread_steps=[]; d.sections[i].thread_steps.push({notes:'',stitches:0}); setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-remove-thread]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const id=Number(productId); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); const [i,j]=btn.dataset.fpoRemoveThread.split('-').map(Number); d.sections[i]?.thread_steps?.splice(j,1); setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-cap-open]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const box=btn.closest('[data-fpo-cap-box]'); modal.querySelectorAll('.factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); }); box?.classList.toggle('open'); });
  modal.querySelectorAll('[data-fpo-cap-value]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const id=Number(productId); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); d.general.global_cap_id = btn.dataset.fpoCapValue || ''; d.general.global_cap_name = btn.dataset.name || ''; d.general.global_cap_sku = btn.dataset.sku || ''; if(!String(d.general.cap_display_name||'').trim()) d.general.cap_display_name = btn.dataset.name || p?.name || ''; setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-thread-open]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const box=btn.closest('[data-fpo-thread-box]'); modal.querySelectorAll('.factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); }); box?.classList.toggle('open'); });
  modal.querySelectorAll('[data-fpo-thread-value]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const box=btn.closest('[data-fpo-thread-box]'); const row=btn.closest('[data-fpo-thread-row]'); const [i,j]=(row?.dataset.fpoThreadRow||'0-0').split('-').map(Number); const id=Number(productId); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); if(!d.sections[i].thread_steps) d.sections[i].thread_steps=[]; if(!d.sections[i].thread_steps[j]) d.sections[i].thread_steps[j]={}; const val=btn.dataset.fpoThreadValue||''; Object.assign(d.sections[i].thread_steps[j], { thread_name:btn.dataset.name||'', thread_sku:btn.dataset.sku||'', color_hex:btn.dataset.hex||'', color_id:val.startsWith('c')?val.slice(1):'', thread_id:val && !val.startsWith('c')?val:'' }); setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-eva-open]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const box=btn.closest('[data-fpo-eva-box]'); modal.querySelectorAll('.factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); }); box?.classList.toggle('open'); });
  modal.querySelectorAll('[data-fpo-eva-value]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); const row=btn.closest('[data-fpo-thread-row]'); const [i,j]=(row?.dataset.fpoThreadRow||'0-0').split('-').map(Number); const id=Number(productId); const p=findFactoryPosProduct(id); const d=collectFactoryPosDraft(id,p||{}); if(!d.sections[i].thread_steps) d.sections[i].thread_steps=[]; if(!d.sections[i].thread_steps[j]) d.sections[i].thread_steps[j]={}; Object.assign(d.sections[i].thread_steps[j], { eva_id:btn.dataset.fpoEvaValue||'', eva_name:btn.dataset.name||'', eva_sku:btn.dataset.sku||'', eva_hex:btn.dataset.hex||'' }); setFactoryPosDraft(id, d, Boolean(d.saved)); refreshFactoryPosOrderModal(id); });
  modal.querySelectorAll('[data-fpo-field],[data-fpo-section-field],[data-fpo-thread-stitches]').forEach(el=>{
    const saveLive = ()=>{ const id=Number(productId); const p=findFactoryPosProduct(id); if(p){ const current=getFactoryPosDraft(id,p); collectAndStoreFactoryPosDraft(id, p, Boolean(current?.saved)); } };
    el.addEventListener('input', saveLive);
    el.addEventListener('change', saveLive);
  });
  modal.querySelectorAll('[data-fpo-file]').forEach(input=>{
    input.onchange = async()=>{
      const id = Number(productId);
      const p = findFactoryPosProduct(id);
      const file = input.files?.[0];
      if(!file || !p) return;
      const position = rememberFactoryPosModalPosition();
      const d = collectFactoryPosDraft(id, p || {});
      const idx = Number(input.dataset.sectionIndex || 0);
      const kind = input.dataset.fpoFile;
      if(!d.sections[idx]) d.sections[idx] = blankSection();

      try{
        const inputCard = input.closest('.upload-card');
        inputCard?.classList.add('uploading');
        toast('success', `Subiendo ${file.name}...`);
        const saved = await uploadFactoryPosSectionFile(file, kind);
        if(saved?.url){
          if(kind === 'section_photo'){
            d.sections[idx].section_photo_url = saved.url;
            d.sections[idx].section_photo_name = saved.original_name || saved.name || file.name;
          }
          if(kind === 'dst'){
            d.sections[idx].dst_file_url = saved.url;
            d.sections[idx].dst_original_name = saved.original_name || saved.name || file.name;
          }
          if(kind === 'dgt'){
            d.sections[idx].dgt_file_url = saved.url;
            d.sections[idx].dgt_original_name = saved.original_name || saved.name || file.name;
          }
        }

        if(kind === 'dst'){
          try{
            const meta = await parseDst(file);
            const sec = d.sections[idx] || blankSection();
            sec.width_mm = meta.width;
            sec.height_mm = meta.height;
            sec.stitch_count = meta.stitches;
            sec.design_name = meta.name;
            sec.thread_steps = (meta.blocks || []).slice(0,40).map(b=>({ notes:String(b.stitches||0), stitches:Number(b.stitches||0) }));
            d.sections[idx] = calc(sec);
            toast('success', `DST guardado y leído: ${meta.name} · ${meta.blocks?.length||1} pasos`);
          }catch(err){
            toast('error','Archivo guardado, pero no se pudo leer el DST: '+err.message);
          }
        }else{
          toast('success', `${file.name} guardado en el apartado.`);
        }

        setFactoryPosDraft(id, d, true);
        refreshFactoryPosOrderModal(id);
        restoreFactoryPosModalPosition(position);
      }catch(err){
        toast('error', 'No se pudo guardar el archivo: ' + (err.message || err));
      }
    };
  });
}
function saveFactoryPosDraft(productId){
  const p = groupFactoryPosRows(factoryPosRows).find(x=>Number(x.product_id)===Number(productId));
  if(!p) return toast('error','Producto no encontrado.');
  const draft = captureCurrentFactoryPosFiles(productId, collectFactoryPosDraft(productId, p));
  const g = draft.general || {};
  if(Number(g.assigned_qty||0) <= 0) draft.general.assigned_qty = 1;
  draft.saved = true;
  setFactoryPosDraft(productId, draft, true);
  renderFactoryPosProducts();
  toast('success','Pedido guardado en este producto.');
}
async function sendFactoryPosOrder(productId){
  const p = groupFactoryPosRows(factoryPosRows).find(x=>Number(x.product_id)===Number(productId));
  if(!p) return toast('error','Producto no encontrado.');
  const draft = captureCurrentFactoryPosFiles(productId, collectFactoryPosDraft(productId, p));
  const g = draft.general || {};
  if(!g.global_cap_id) return toast('error','Selecciona la gorra general para descontar con la lógica de fábrica.');
  if(Number(g.assigned_qty||0) <= 0) return toast('error','La cantidad debe ser mayor a 0.');
  const vars = p.variations || [];
  const mainVar = vars.find(v=>Number(v.qty||v.stock||0)>0) || vars[0] || {};
  const sourceSku = productBaseSku(vars) || mainVar.sku || p.sku || '';
  const fd = new FormData();
  fd.set('source_product_id', p.product_id);
  fd.set('source_product_sku', sourceSku);
  fd.set('source_product_name', p.name || '');
  fd.set('global_cap_id', g.global_cap_id || '');
  fd.set('cap_id', g.global_cap_id || '');
  fd.set('global_cap_name', g.global_cap_name || p.name || 'N/A');
  fd.set('cap_name', g.global_cap_name || p.name || 'N/A');
  fd.set('global_cap_sku', g.global_cap_sku || sourceSku || 'N/A');
  fd.set('cap_sku', g.global_cap_sku || sourceSku || 'N/A');
  fd.set('customer_name', p.name || 'Pedido fábrica');
  fd.set('assigned_qty', Number(g.assigned_qty||1));
  fd.set('total_pieces', Number(g.assigned_qty||1));
  const priorityLevel = g.priority_level || 'MEDIA';
  const basePriority = priorityLevel === 'ALTA' ? 'ALTA' : (priorityLevel === 'BAJA' ? 'BAJA' : 'NORMAL');
  fd.set('priority_level', priorityLevel);
  fd.set('priority', basePriority);
  fd.set('status', 'PROCESO');
  fd.set('comments', g.comments || '');
  fd.set('extra_notes', g.extra_notes || '');
  fd.set('order_sku', g.order_sku || makeSku('FAB', sourceSku || p.name, g.global_cap_sku || g.global_cap_name, Date.now()));
  const cleanSections = (draft.sections && draft.sections.length ? draft.sections : [blankSection()]).map(sec => calc({
    ...sec,
    cap_display_name: g.cap_display_name || sec.cap_display_name || p.name || '',
    cap_name: sec.cap_name || g.global_cap_name || '',
    cap_sku: sec.cap_sku || g.global_cap_sku || '',
    cap_id: sec.cap_id || g.global_cap_id || ''
  }));
  const firstSection = cleanSections[0] || {};
  fd.set('design_name', firstSection.design_name || p.name || '');
  fd.set('width_mm', Number(firstSection.width_mm || 0));
  fd.set('height_mm', Number(firstSection.height_mm || 0));
  fd.set('color_steps_json', JSON.stringify((firstSection.thread_steps || []).map((step,idx)=>({
    step_order: idx + 1,
    color_id: step.color_id || '',
    eva_id: step.eva_id || '',
    notes: step.notes || step.stitches || '',
    name: step.thread_name || '',
    stitches: step.stitches || step.notes || 0,
    color_hex: step.color_hex || ''
  }))));
  fd.append('sections_json', JSON.stringify(cleanSections));
  captureCurrentFactoryPosFiles(productId, draft);
  const savedFiles = draft.files || {};
  const sectionCount = (draft.sections && draft.sections.length) ? draft.sections.length : 1;
  for(let i=0;i<sectionCount;i++){
    const sf = savedFiles[i] || {};
    appendFactoryFile(fd, `section_photo_${i}`, sf.section_photo);
    appendFactoryFile(fd, `section_dst_${i}`, sf.dst);
    appendFactoryFile(fd, `section_dgt_${i}`, sf.dgt);

    // También mandamos los archivos del primer apartado como archivos principales del pedido
    // para que se vean en la tarjeta/lista aunque el render busque image/dst/dgt generales.
    if(i === 0){
      appendFactoryFile(fd, 'image', sf.section_photo);
      appendFactoryFile(fd, 'dst', sf.dst);
      appendFactoryFile(fd, 'dgt', sf.dgt);
    }
  }
  try{
    const res = await apiPost('/factory/orders', fd, true);
    draft.saved = true;
    draft.sent = true;
    draft.order_id = res?.data?.id || res?.id || null;
    setFactoryPosDraft(productId, draft, true);
    closeFactoryPosOrderModal();
    renderFactoryPosProducts();
    toast('success','Pedido enviado a procesando. Ya aparece en En proceso.');
  }catch(err){ console.error('Error enviando pedido de fábrica desde Producto POS:', err); toast('error', err.message || 'No se pudo enviar a procesando.'); }
}

function factoryPosPaginationHtml(){
  const page = Number(factoryPosMeta.page || 1);
  const pages = Math.max(1, Number(factoryPosMeta.total_pages || 1));
  const total = Number(factoryPosMeta.total_products || 0);
  if(pages <= 1) return '';
  const nums = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(pages, page + 2);
  if(start > 1) nums.push(1);
  if(start > 2) nums.push('...');
  for(let i=start;i<=end;i++) nums.push(i);
  if(end < pages - 1) nums.push('...');
  if(end < pages) nums.push(pages);
  return `<div class="factory-pos-pagination">
    <button type="button" class="btn soft" data-factory-pos-page="${page-1}" ${page<=1?'disabled':''}>← Anterior</button>
    <div class="factory-pos-page-numbers">
      ${nums.map(n => n === '...' ? `<span>...</span>` : `<button type="button" class="${Number(n)===page?'active':''}" data-factory-pos-page="${n}">${n}</button>`).join('')}
    </div>
    <button type="button" class="btn soft" data-factory-pos-page="${page+1}" ${page>=pages?'disabled':''}>Siguiente →</button>
    <small>${total} productos · 500 por página</small>
  </div>`;
}
function renderFactoryPosProducts(){
  const box = $('#factoryPosResults');
  if(!box) return;
  const group = groupFactoryPosRows(factoryPosRows);
  const hint = $('#factoryPosCountHint');
  if(hint){
    const total = Number(factoryPosMeta.total_products || group.length || 0);
    const page = Number(factoryPosMeta.page || 1);
    const pages = Number(factoryPosMeta.total_pages || 1);
    const minQty = String($('#factoryPosQtyMin')?.value || '').trim();
    hint.textContent = `${total} productos encontrados · página ${page} de ${pages}${minQty ? ` · mínimo ${minQty} pzs` : ' · sin mínimo de stock'}`;
  }
  if(!group.length){ box.innerHTML='<div class="tree-item factory-pos-empty">Sin productos con ese filtro. Prueba borrar categorías o buscar solo por nombre/SKU.</div>'; return; }
  box.innerHTML = group.map(p=>{
    const vars = p.variations || [];
    const stock = vars.reduce((a,v)=>a+Number(v.qty||v.stock||0),0);
    const mainVar = vars.find(v=>Number(v.qty||v.stock||0)>0) || vars[0] || {};
    const open = Number(factoryPosOpenId)===Number(p.product_id);
    const selected = Number(selectedSourceProduct?.product_id)===Number(p.product_id);
    const sku = productBaseSku(vars) || mainVar.sku || p.sku || '';
    const sizes = [...new Set(vars.map(variationLabel).filter(Boolean))].join(', ');
    return `<article class="factory-pos-product modern ${open?'open':''} ${selected?'selected':''}" data-factory-pos-product="${esc(p.product_id)}">
      <button type="button" class="factory-pos-product-head modern" data-factory-pos-toggle="${esc(p.product_id)}">
        <div class="factory-pos-thumb modern">${firstImg(p)}</div>
        <div class="factory-pos-main modern">
          <b>${esc(p.name||'Producto')}</b>
          <small>${esc(catPath(p)||'Sin categoría')}</small>
          <span class="factory-pos-meta"><em>SKU ${esc(sku||'N/A')}</em><em>${vars.length} variación(es)</em><em>${sizes||'Sin talla'}</em></span>
        </div>
        <div class="factory-pos-side modern"><span class="badge">${stock} pzs</span><strong>$${Number(p.base_price||mainVar.price||0).toFixed(2)}</strong><small>${open?'Cerrar':'Ver info'}</small></div>
      </button>
      <div class="factory-pos-card-actions"><button type="button" class="btn soft factory-pos-create-btn ${productDraftStatus(p.product_id,p).cls}" data-fpo-open-order="${esc(p.product_id)}">${productDraftStatus(p.product_id,p).label}</button><button type="button" class="btn success factory-pos-send-product" data-fpo-send="${esc(p.product_id)}">Enviar</button></div>
      ${open?`<div class="factory-pos-detail modern">
        <div class="factory-pos-detail-grid modern">
          <div><h4>Información del producto</h4><p>${esc(p.description||'Sin descripción')}</p><p class="muted">${esc(catPath(p)||'Sin ruta')}</p></div>
          <div class="factory-pos-actions modern"><a class="btn soft" href="product.html?id=${esc(p.product_id)}" target="_blank" rel="noopener">✏️ Editor completo</a></div>
        </div>
        <div class="table-wrap"><table class="table compact-table"><thead><tr><th>SKU</th><th>Color</th><th>Talla</th><th>Stock</th><th>Precio</th></tr></thead><tbody>${vars.map(v=>`<tr><td><b>${esc(v.sku||'')}</b></td><td>${esc(v.color_name||'')}</td><td>${esc(variationLabel(v))}</td><td>${Number(v.qty||v.stock||0)} pzs</td><td>$${Number(v.price||p.base_price||0).toFixed(2)}</td></tr>`).join('')||'<tr><td colspan="5">Sin variaciones.</td></tr>'}</tbody></table></div>
      </div>`:''}
    </article>`;
  }).join('') + factoryPosPaginationHtml();
  $$('[data-factory-pos-page]')?.forEach(btn=>btn.onclick=(ev)=>{
    ev.preventDefault();
    const next = Number(btn.dataset.factoryPosPage || 1);
    if(next < 1 || next > Number(factoryPosMeta.total_pages || 1) || next === Number(factoryPosMeta.page || 1)) return;
    factoryPosMeta.page = next;
    loadFactoryPosProducts();
  });
  $$('[data-factory-pos-toggle]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); factoryPosOpenId = Number(factoryPosOpenId)===Number(btn.dataset.factoryPosToggle) ? null : Number(btn.dataset.factoryPosToggle); renderFactoryPosProducts(); });
  $$('[data-fpo-open-order]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); openFactoryPosOrderModal(Number(btn.dataset.fpoOpenOrder)); });
  $$('[data-fpo-send]').forEach(btn=>btn.onclick=(ev)=>{ ev.stopPropagation(); sendFactoryPosOrder(Number(btn.dataset.fpoSend)); });
}
async function loadFactoryPosProducts(){
  if(!$('#factoryPosResults')) return;
  try{
    const qs = factoryPosQs().toString();
    if(factoryPosCache.has(qs)){
      const cached = factoryPosCache.get(qs);
      factoryPosRows = cached.rows || [];
      factoryPosMeta = cached.meta || factoryPosMeta;
      renderFactoryPosProducts();
      return;
    }
    const res = await apiGet('/products?'+qs);
    factoryPosRows = normalizeProductRows(res);
    factoryPosMeta = normalizeProductMeta(res);
    factoryPosCache.set(qs, { rows: factoryPosRows, meta: factoryPosMeta });
    if(factoryPosCache.size>30) factoryPosCache.delete(factoryPosCache.keys().next().value);
    renderFactoryPosProducts();
  }catch(e){ toast('error', 'No se pudieron cargar productos POS: '+e.message); }
}
function scheduleFactoryPosSearch(delay=180, resetPage=true){
  clearTimeout(factoryPosSearchTimer);
  if(resetPage) resetFactoryPosPage();
  factoryPosSearchTimer = setTimeout(loadFactoryPosProducts, delay);
}
function selectFactoryPosProduct(productId){
  const p = groupFactoryPosRows(factoryPosRows).find(x=>Number(x.product_id)===Number(productId));
  if(!p) return toast('error','Producto no encontrado en la búsqueda actual.');
  const vars = p.variations || [];
  const mainVar = vars.find(v=>Number(v.qty||0)>0) || vars[0] || {};
  selectedSourceProduct = p;
  $('#sourceProductId').value = p.product_id;
  $('#sourceProductSku').value = productBaseSku(vars) || mainVar.sku || p.sku || '';
  $('#sourceProductName').value = p.name || '';
  $('#sourceSelected').innerHTML = `<b>${esc(p.name||'Producto')}</b> · SKU ${esc($('#sourceProductSku').value || 'N/A')} · ${vars.length} variación(es)`;
  const capName=$('#globalCapName');
  if(capName && !capName.value) capName.value=p.name || 'N/A';
  if($('#assignedQty') && Number($('#assignedQty').value||0)<1) $('#assignedQty').value = 1;
  updateOrderSku();
  renderFactoryPosProducts();
  document.querySelector('#factoryOrderForm')?.scrollIntoView({behavior:'smooth', block:'start'});
  toast('success','Producto ligado al pedido de fábrica.');
}

function renderGlobalCap(){
  const el = $('#globalCap');
  if(!el) return;
  const current = String(el.value || '');
  el.innerHTML = '<option value="">Selecciona gorra general</option>' + catalogs.caps.map(c=>`<option value="${c.id}" data-name="${esc(c.name)}" data-sku="${esc(c.sku)}" ${String(current)===String(c.id)?'selected':''}>${esc(c.name)} · ${esc(c.sku)} · ${c.current_qty||0} pzs</option>`).join('');
  const opt = el.selectedOptions?.[0];
  $('#globalCapName').value = opt?.dataset.name || '';
  $('#globalCapSku').value = opt?.dataset.sku || '';
  el.style.display = 'none';
  const field = el.closest('.field');
  if(!field) return;
  const currentVisual = field.querySelector('[data-global-cap-box]');
  const html = capSelectControlHtml({ selectedValue: el.value || '', boxAttr:'data-global-cap-box', openAttr:'data-global-cap-open', valueAttr:'data-global-cap-value' });
  if(currentVisual) currentVisual.outerHTML = html;
  else field.insertAdjacentHTML('beforeend', html);
  const box = field.querySelector('[data-global-cap-box]');
  box?.querySelector('[data-global-cap-open]')?.addEventListener('click', ev=>{
    ev.stopPropagation();
    document.querySelectorAll('.factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); });
    box.classList.toggle('open');
  });
  box?.querySelectorAll('[data-global-cap-value]').forEach(btn=>btn.addEventListener('click', ev=>{
    ev.stopPropagation();
    el.value = btn.dataset.globalCapValue || '';
    $('#globalCapName').value = btn.dataset.name || '';
    $('#globalCapSku').value = btn.dataset.sku || '';
    box.classList.remove('open');
    renderGlobalCap();
    renderSections();
    updateOrderSku();
  }));
}
async function searchSourceProducts(q){
  if(!q || q.length<2){ $('#sourceResults').innerHTML=''; return; }
  try{
    const r = await apiGet('/factory/products/search?q='+encodeURIComponent(q));
    catalogs.sourceProducts = r.data || [];
    $('#sourceResults').innerHTML = catalogs.sourceProducts.map(p=>`<button type="button" class="search-result pos-design-result" data-product="${p.id}" data-sku="${esc(p.sku||'')}" data-name="${esc(p.name)}">
      ${p.thumbnail?`<img src="${imgUrl(p.thumbnail)}">`:'<span>📦</span>'}
      <div><b>${esc(p.name)}</b><small>SKU: ${esc(p.sku||'SIN SKU')} · Stock ${p.stock||0}</small><em>${esc([p.category_name,p.subcategory_name,p.subsubcategory_name].filter(Boolean).join(' · '))}</em><em>Tallas: ${esc(p.sizes||'N/A')} · Colores: ${esc(p.colors||'N/A')}</em></div>
    </button>`).join('');
    document.querySelectorAll('[data-product]').forEach(btn=>btn.onclick=()=>{
      $('#sourceProductId').value=btn.dataset.product;
      $('#sourceProductSku').value=btn.dataset.sku;
      $('#sourceProductName').value=btn.dataset.name;
      $('#sourceSelected').textContent='Diseño ligado: '+btn.dataset.name+' · SKU '+btn.dataset.sku; const capName=$('#globalCapName'); if(capName && !capName.value) capName.value=btn.dataset.name || 'N/A';
      $('#sourceResults').innerHTML='';
      updateOrderSku();
    });
  }catch(e){ toast('error', e.message); const box=$('#sourceResults'); if(box) box.innerHTML = `<div class="search-error">No se pudo buscar en POS: ${esc(e.message)}</div>`; }
}
function updateOrderSku(){
  const src = $('#sourceProductSku')?.value || $('#sourceProductName')?.value;
  const cap = $('#globalCapSku')?.value || $('#globalCapName')?.value;
  const q = $('#assignedQty')?.value || '';
  if(!$('#orderSku')?.value) $('#orderSku').placeholder = makeSku('FAB', src, cap, q);
}

document.addEventListener('click', e=>{ if(!e.target?.closest?.('.factory-rich-select')) document.querySelectorAll('.factory-rich-select.open').forEach(x=>x.classList.remove('open')); });
$('#addSection')?.addEventListener('click', ()=>{sections.push(blankSection());renderSections();});
const factoryOrderForm = $('#factoryOrderForm');
if(factoryOrderForm) factoryOrderForm.onsubmit=async e=>{
  e.preventDefault();
  if(e.target?.dataset?.requireSource==='true' && !$('#sourceProductId')?.value) return toast('error','Selecciona un producto POS antes de enviar el pedido a fábrica.');
  const fd=new FormData(e.target);
  const total=Number($('#assignedQty')?.value||0);
  fd.set('total_pieces', total);
  if(!fd.get('global_cap_name')) fd.set('global_cap_name', $('#sourceProductName')?.value || 'N/A');
  if(!fd.get('global_cap_sku')) fd.set('global_cap_sku', $('#sourceProductSku')?.value || 'N/A');
  if(!fd.get('order_sku')) fd.set('order_sku', makeSku('FAB', $('#sourceProductSku')?.value || $('#sourceProductName')?.value, $('#globalCapSku')?.value || $('#globalCapName')?.value, Date.now()));

  // Subir archivos reales por apartado. Antes solo se guardaba el JSON y por eso no aparecían fotos/DST/DGT.
  sections.forEach((_, i)=>{
    const photo = document.querySelector(`[data-file="section_photo"][data-i="${i}"]`)?.files?.[0];
    const dst = document.querySelector(`[data-file="dst"][data-i="${i}"]`)?.files?.[0];
    const dgt = document.querySelector(`[data-file="dgt"][data-i="${i}"]`)?.files?.[0];
    if(photo) fd.append(`section_photo_${i}`, photo);
    if(dst) fd.append(`section_dst_${i}`, dst);
    if(dgt) fd.append(`section_dgt_${i}`, dgt);
  });

  fd.append('sections_json', JSON.stringify(sections.map(calc)));
  try{
    await apiPost('/factory/orders', fd, true);
    toast('success','Pedido confirmado');
    location.href='factory-orders.html';
  }catch(err){toast('error',err.message)}
};
$('#factoryPosSearchBtn')?.addEventListener('click', ()=>{ resetFactoryPosPage(); loadFactoryPosProducts(); });
$('#factoryPosSearch')?.addEventListener('input', ()=>scheduleFactoryPosSearch(220));
$('#factoryPosSearch')?.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); resetFactoryPosPage(); loadFactoryPosProducts(); } });
$('#factoryPosCategory')?.addEventListener('change', e=>{ setOptions($('#factoryPosSubcategory'), posSubs(e.target.value), 'Todas'); setOptions($('#factoryPosSubsubcategory'), [], 'Primero subcategoría'); setOptions($('#factoryPosSubsubsubcategory'), [], 'Primero subsubcategoría'); setOptions($('#factoryPosSubsubsubsubcategory'), [], 'Primero subsubsubcategoría'); scheduleFactoryPosSearch(80); });
$('#factoryPosSubcategory')?.addEventListener('change', e=>{ setOptions($('#factoryPosSubsubcategory'), posSubsubs(e.target.value), 'Todas'); setOptions($('#factoryPosSubsubsubcategory'), [], 'Primero subsubcategoría'); setOptions($('#factoryPosSubsubsubsubcategory'), [], 'Primero subsubsubcategoría'); scheduleFactoryPosSearch(80); });
$('#factoryPosSubsubcategory')?.addEventListener('change', e=>{ setOptions($('#factoryPosSubsubsubcategory'), posSubsubsubs(e.target.value), 'Todas'); setOptions($('#factoryPosSubsubsubsubcategory'), [], 'Primero subsubsubcategoría'); scheduleFactoryPosSearch(80); });
$('#factoryPosSubsubsubcategory')?.addEventListener('change', e=>{ setOptions($('#factoryPosSubsubsubsubcategory'), posSubsubsubsubs(e.target.value), 'Todas'); scheduleFactoryPosSearch(80); });
$('#factoryPosSubsubsubsubcategory')?.addEventListener('change', ()=>scheduleFactoryPosSearch(80));
$('#factoryPosQtyMin')?.addEventListener('input', ()=>scheduleFactoryPosSearch(180));
$('#sourceProductSearch')?.addEventListener('input', e=>searchSourceProducts(e.target.value));
$('#assignedQty')?.addEventListener('input', updateOrderSku);
load();
