import { $, $$, toast, esc, imgUrl, apiGet, apiPost, apiPatch, apiDelete, statusOk, statusBad } from './factory-common.js';

let data = [];
let filtered = [];
let catalogs = { threads: [], evas: [], colors: [] };
const finished = Boolean(window.FACTORY_FINISHED);
const filterState = {
  q: '',
  range: finished ? 'week' : 'all',
  dateFrom: '',
  dateTo: ''
};

function pad2(n){ return String(n).padStart(2,'0'); }
function toInputDate(d){ return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; }
function normalizeDate(v){
  if(!v) return '';
  const s = String(v).slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}
function todayDate(){ return toInputDate(new Date()); }
function startOfCurrentWeek(){ const d = new Date(); const day = d.getDay(); const diff = day === 0 ? 6 : day - 1; d.setDate(d.getDate()-diff); return toInputDate(d); }
function shiftMonths(base, months){ const d = new Date(base+'T12:00:00'); d.setMonth(d.getMonth()+months); return toInputDate(d); }
function shiftYears(base, years){ const d = new Date(base+'T12:00:00'); d.setFullYear(d.getFullYear()+years); return toInputDate(d); }
function setRange(range, syncInputs=true){
  filterState.range = range || 'all';
  const end = todayDate();
  if(range === 'week') { filterState.dateFrom = startOfCurrentWeek(); filterState.dateTo = end; }
  else if(range === 'month') { filterState.dateFrom = shiftMonths(end, -1); filterState.dateTo = end; }
  else if(range === '3months') { filterState.dateFrom = shiftMonths(end, -3); filterState.dateTo = end; }
  else if(range === 'year') { filterState.dateFrom = shiftYears(end, -1); filterState.dateTo = end; }
  else { filterState.dateFrom = ''; filterState.dateTo = ''; }
  if(syncInputs){
    if($('#dateFrom')) $('#dateFrom').value = filterState.dateFrom;
    if($('#dateTo')) $('#dateTo').value = filterState.dateTo;
    $$('.quick-range').forEach(btn => btn.classList.toggle('active', btn.dataset.range === filterState.range));
  }
}
function effectiveDateRange(){
  return {
    from: normalizeDate($('#dateFrom')?.value || filterState.dateFrom),
    to: normalizeDate($('#dateTo')?.value || filterState.dateTo)
  };
}
function applyClientFilters(){
  const q = String(filterState.q || '').trim().toLowerCase();
  filtered = data.filter(o => {
    if(q && !JSON.stringify(o).toLowerCase().includes(q)) return false;
    return true;
  });
}
async function load(){
  try{
    const params = new URLSearchParams();
    if(finished){
      const range = effectiveDateRange();
      if(range.from) params.set('finished_from', range.from);
      if(range.to) params.set('finished_to', range.to);
    }
    const qs = params.toString();
    const [r, catResp] = await Promise.all([
      apiGet(`/factory/orders/lists${qs ? `?${qs}` : ''}`),
      apiGet('/factory/catalogs').catch(()=>({ data: catalogs }))
    ]);
    catalogs = catResp.data || catResp || catalogs;
    if(!Array.isArray(catalogs.threads)) catalogs.threads = [];
    if(!Array.isArray(catalogs.evas)) catalogs.evas = [];
    if(!Array.isArray(catalogs.colors)) catalogs.colors = [];
    statusOk();
    data = finished ? (r.data.finished_orders || []) : (r.data.created_orders || []);
    applyClientFilters();
    render();
  }catch(e){ statusBad(e); }
}

function money(n){ return Number(n||0).toLocaleString('es-MX'); }

function embroideryTypeOptions(selected='FRONTAL'){
  const opts=['FRONTAL','TRASERO','TRASERO IZQUIERDO','TRASERO DERECHO','LATERAL DERECHO','LATERAL IZQUIERDO'];
  const current=String(selected||'FRONTAL').trim().toUpperCase();
  const list=opts.includes(current)?opts:[current,...opts];
  return list.map(x=>`<option value="${esc(x)}" ${current===x?'selected':''}>${esc(x)}</option>`).join('');
}
function priorityClass(p){ return String(p || 'MEDIA').toLowerCase(); }
function orderTitle(o){ return o.source_product_name || o.global_cap_name || o.cap_name || o.design_name || o.order_sku || 'Pedido fábrica'; }
function orderSku(o){ return o.source_product_sku || o.global_cap_sku || o.cap_sku || o.order_sku || ''; }
function orderImage(o){ return o.finish_photo_url || o.image_file_url || (o.sections || []).find(s => s.section_photo_url)?.section_photo_url || ''; }
function capImage(o){ return o.cap_photo_url || o.global_cap_photo_url || o.cap_image_url || ''; }
function capModelName(o){ return o.cap_model_name || o.global_cap_name || o.cap_name || 'N/A'; }
function capModelSku(o){ return o.cap_model_sku || o.global_cap_sku || o.cap_sku || ''; }
function val(v){ return v == null ? '' : String(v).replaceAll('"','&quot;'); }
function fileButton(url, label){ return url ? `<a class="download-chip" href="${imgUrl(url)}" download="${esc(label.replace(/^DST:\s*|^DGT:\s*/,'').trim())}" target="_blank">${esc(label)}</a>` : ''; }

function downloadButton(s){
  const files = [
    s.dst_file_url ? { url: imgUrl(s.dst_file_url), name: s.dst_original_name || 'archivo.dst' } : null,
    s.dgt_file_url ? { url: imgUrl(s.dgt_file_url), name: s.dgt_original_name || 'archivo.dgt' } : null
  ].filter(Boolean);
  if(!files.length) return '';
  const encoded = encodeURIComponent(JSON.stringify(files));
  return `<button class="btn factory-download-all" type="button" data-downloads="${encoded}">Descargar</button>
    <div class="factory-download-chips">${fileButton(s.dst_file_url, 'DST: ' + (s.dst_original_name || 'archivo.dst'))}${fileButton(s.dgt_file_url, 'DGT: ' + (s.dgt_original_name || 'archivo.dgt'))}</div>`;
}

function stepEvaText(st){
  if(st.eva_name && st.eva_sku) return `${st.eva_name} · ${st.eva_sku}`;
  return st.eva_name || st.eva_sku || st.eva_code || st.eva_hex || (st.factory_eva_id ? 'EVA capturada' : '');
}
function stepEvaHex(st){
  return st.eva_hex || st.eva_color_hex || st.hex_value || st.color_hex_eva || (st.factory_eva_id ? '#000000' : '');
}
function threadCatalogValue(st={}){
  const direct = st.thread_id || st.factory_thread_id || st.thread_color_id || '';
  if(direct && (catalogs.threads||[]).some(x=>String(x.id)===String(direct))) return String(direct);
  const sku = String(st.thread_sku||'').trim().toLowerCase();
  const name = String(st.thread_name||'').trim().toLowerCase();
  const match = (catalogs.threads||[]).find(x => (sku && String(x.sku||'').trim().toLowerCase()===sku) || (name && String(x.name||'').trim().toLowerCase()===name));
  return match ? String(match.id) : '';
}
function evaCatalogValue(st={}){
  const direct = st.eva_id || st.factory_eva_id || '';
  if(direct && (catalogs.evas||[]).some(x=>String(x.id)===String(direct))) return String(direct);
  const sku = String(st.eva_sku||'').trim().toLowerCase();
  const evaText = String(st.eva_name||'').trim().toLowerCase();
  const match = (catalogs.evas||[]).find(x => (sku && String(x.sku||'').trim().toLowerCase()===sku) || (evaText && String(x.name||'').trim().toLowerCase()===evaText));
  return match ? String(match.id) : '';
}
function threadOptionsHtml(selected){
  const rows = ['<option value="">Sin hilo / conservar manual</option>'];
  (catalogs.threads||[]).forEach(t=>{
    const hex = t.color_hex || t.hex_value || t.hex || '#d1d5db';
    rows.push(`<option value="${esc(t.id)}" data-name="${esc(t.name||'')}" data-sku="${esc(t.sku||'')}" data-hex="${esc(hex)}" ${String(selected)===String(t.id)?'selected':''}>${esc(t.name||'Hilo')} · ${esc(t.sku||'SIN SKU')} · ${esc(hex)}</option>`);
  });
  return rows.join('');
}
function evaOptionsHtml(selected){
  const rows = ['<option value="">Sin EVA</option>'];
  (catalogs.evas||[]).forEach(e=>{
    const hex = e.hex_value || e.color_hex || e.hex || '#d1d5db';
    rows.push(`<option value="${esc(e.id)}" data-name="${esc(e.name||'')}" data-sku="${esc(e.sku||'')}" data-hex="${esc(hex)}" ${String(selected)===String(e.id)?'selected':''}>${esc(e.name||'EVA')} · ${esc(e.sku||'SIN SKU')} · ${esc(hex)}</option>`);
  });
  return rows.join('');
}
function processThreadOptionsHtml(){
  const no = `<button type="button" class="factory-color-option" data-process-thread-value="" data-name="" data-sku="" data-hex=""><span class="thread-color-dot empty"></span><b>Sin hilo</b><small>Quitar selección</small></button>`;
  const rows = (catalogs.threads||[]).map(t=>{
    const hex = t.color_hex || t.hex_value || t.hex || '#d1d5db';
    return `<button type="button" class="factory-color-option" data-process-thread-value="${esc(t.id)}" data-name="${esc(t.name||'')}" data-sku="${esc(t.sku||'')}" data-hex="${esc(hex)}"><span class="thread-color-dot" style="background:${esc(hex)}"></span><b>${esc(t.name||'Hilo')}</b><small>${esc(t.sku||'SIN SKU')} · RGB ${esc(hex||'')}</small></button>`;
  }).join('');
  return no + rows;
}
function processEvaOptionsHtml(){
  const no = `<button type="button" class="factory-color-option" data-process-eva-value="" data-name="Sin EVA" data-sku="" data-hex=""><span class="thread-color-dot empty"></span><b>Sin EVA</b><small>No aplica EVA sobre este hilo</small></button>`;
  const rows = (catalogs.evas||[]).map(e=>{
    const hex = e.hex_value || e.color_hex || e.hex || '#d1d5db';
    return `<button type="button" class="factory-color-option" data-process-eva-value="${esc(e.id)}" data-name="${esc(e.name||'')}" data-sku="${esc(e.sku||'')}" data-hex="${esc(hex)}"><span class="thread-color-dot" style="background:${esc(hex)}"></span><b>${esc(e.name||'EVA')}</b><small>${esc(e.sku||'SIN SKU')} · HEX ${esc(hex||'')}</small></button>`;
  }).join('');
  return no + rows;
}
function stepHiddenInputs(st, oi, si, ti){
  return `
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="thread_id" value="${val(st.thread_id || st.factory_thread_id || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="thread_name" value="${val(st.thread_name || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="thread_sku" value="${val(st.thread_sku || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="color_hex" value="${val(st.color_hex || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="eva_id" value="${val(st.eva_id || st.factory_eva_id || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="factory_eva_id" value="${val(st.factory_eva_id || st.eva_id || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="eva_name" value="${val(st.eva_name || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="eva_sku" value="${val(st.eva_sku || '')}">
    <input type="hidden" data-section-step="${oi}-${si}-${ti}" data-step-key="eva_hex" value="${val(st.eva_hex || '')}">`;
}

function threadSteps(s){
  const steps = s.thread_steps || [];
  if(!steps.length) return '<div class="factory-step-row"><span class="step-num">1</span><span class="color-dot"></span><div><b>Sin hilo capturado</b><small>Sin puntadas</small></div></div>';
  return steps.map((st, i)=>{
    const name = st.thread_name || st.thread_sku || st.notes || 'Color';
    const sku = st.thread_sku ? `<span class="mini-code">${esc(st.thread_sku)}</span>` : '';
    const stitches = Number(st.notes || st.stitches || 0);
    const meters = stitches ? (stitches * 0.006).toFixed(2) : '';
    const evaName = stepEvaText(st);
    const evaHex = stepEvaHex(st);
    const eva = evaName ? `<div class="eva-badge"><span class="color-dot" style="background:${esc(evaHex || '#000')}"></span><b>EVA:</b> ${esc(evaName)}</div>` : '';
    return `<div class="factory-step-row">
      <span class="step-num">${i+1}</span>
      <span class="color-dot" style="background:${esc(st.color_hex || '#000')}"></span>
      <div><b>${esc(name)}</b> ${sku}<small>${stitches ? money(stitches) + ' puntadas · ' + meters + ' m aprox.' : esc(st.notes || '')}</small></div>
      ${eva}
    </div>`;
  }).join('');
}

function sectionView(s, idx){
  const photo = s.section_photo_url || s.image_file_url || '';
  const notes = s.followup_notes || s.special_checks || '';
  const evaText = s.eva_summary || (s.thread_steps||[]).map(stepEvaText).filter(Boolean).join(', ');
  return `<div class="ay-apartado-card">
    <div class="ay-apartado-top">
      <div>
        <span class="pill small">APARTADO ${idx+1}</span>
        <h2>${esc(s.design_name || 'Sin diseño')}</h2>
        <p>${esc(s.embroidery_type || 'FRONTAL')} · ${esc(s.machine_name || '')}</p>
      </div>
      <div class="apartado-actions">
        <span class="metric-pill">PUNTADAS QTY: <b>${money(s.stitch_count)}</b></span>
        <span class="file-icon">📄</span>
      </div>
    </div>
    <div class="ay-apartado-main">
      <div class="ay-design-image">${photo ? `<img src="${imgUrl(photo)}" alt="">` : '<div class="empty-preview">Sin imagen</div>'}</div>
      <div class="ay-design-info">
        <div><b>DISEÑO:</b><strong>${esc(s.design_name || '')}</strong></div>
        <div><b>PUNTADAS QTY:</b><strong>${money(s.stitch_count)}</strong></div>
        <div><b>MEDIDAS:</b><strong>${Number(s.width_mm||0)} × ${Number(s.height_mm||0)} mm</strong></div>
        <div><b>ÁREA DISEÑO:</b><strong>${money(Number(s.area_mm2||0).toFixed(2))} mm²</strong></div>
        <div><b>HILO APROX.:</b><strong>${Number(s.thread_length_m||0).toFixed(2)} m</strong></div>
        <div><b>EVA:</b><strong>${esc(evaText || 'Sin EVA')}</strong></div>
      </div>
    </div>
    <div class="factory-steps-list">${threadSteps(s)}</div>
    <div class="ay-notes-download">
      <div class="note-box big"><b>Notas anteriores</b>${notes ? `<ul>${String(notes).split(/\n|,/).filter(Boolean).map(n=>`<li>${esc(n.trim())}</li>`).join('')}</ul>` : '<p>Sin notas anteriores.</p>'}</div>
      <div class="download-box">${downloadButton(s) || '<p class="muted">Sin archivos DST/DGT.</p>'}</div>
    </div>
  </div>`;
}

function stepEditor(st, oi, si, ti){
  const key = `${oi}-${si}-${ti}`;
  const threadHex = st.color_hex || '';
  const threadTitle = st.thread_name ? `${st.thread_name}${st.thread_sku ? ' · ' + st.thread_sku : ''}` : 'Selecciona hilo';
  const threadSub = st.thread_name ? `RGB ${threadHex || 'N/A'} · Puntadas ${Number(st.notes || st.stitches || 0)}` : 'Elige viendo el color y la cantidad';
  const evaSelected = evaCatalogValue(st);
  const evaHex = st.eva_hex || stepEvaHex(st) || '';
  const evaTitle = stepEvaText(st) || 'Sin EVA';
  const evaSku = st.eva_sku || '';
  const evaSub = evaSelected ? `${evaSku ? evaSku + ' · ' : ''}HEX ${evaHex || 'N/A'}` : 'No aplica EVA sobre este hilo';
  return `<div class="factory-thread-rich-row process-thread-rich-row" data-step-editor="${key}">
    <span class="thread-index-pill">${ti+1}</span>
    <div class="factory-rich-select factory-thread-select" data-process-thread-box="${key}">
      <label class="mini-label">Hilo/color</label>
      <button type="button" class="factory-rich-select-btn" data-process-thread-open="${key}"><span class="thread-color-dot ${threadHex?'':'empty'}" ${threadHex?`style="background:${esc(threadHex)}"`:''}></span><span><b>${esc(threadTitle)}</b><small>${esc(threadSub)}</small></span><em>⌄</em></button>
      <div class="factory-rich-select-menu">${processThreadOptionsHtml()}</div>
    </div>
    <div class="field mini factory-stitches-field"><label>Puntadas</label><input data-section-step="${key}" data-step-key="notes" type="number" min="0" step="1" value="${val(st.notes || st.stitches || '')}" placeholder="0"></div>
    <div class="factory-rich-select factory-eva-select" data-process-eva-box="${key}">
      <label class="mini-label">EVA sobre hilo</label>
      <button type="button" class="factory-rich-select-btn" data-process-eva-open="${key}"><span class="thread-color-dot ${evaHex?'':'empty'}" ${evaHex?`style="background:${esc(evaHex)}"`:''}></span><span><b>${esc(evaTitle)}</b><small>${esc(evaSub)}</small></span><em>⌄</em></button>
      <div class="factory-rich-select-menu">${processEvaOptionsHtml()}</div>
    </div>
    ${stepHiddenInputs(st, oi, si, ti)}
  </div>`;
}

function sectionEditor(s, oi, si){
  const steps = s.thread_steps || [];
  return `<div class="section-edit-card">
    <div class="section-edit-title">Editar apartado ${si+1}</div>
    <div class="factory-form section-edit-form">
      <div class="field"><label>Tipo</label><select data-section-edit="${oi}-${si}" data-section-key="embroidery_type">${embroideryTypeOptions(s.embroidery_type || 'FRONTAL')}</select></div>
      <div class="field"><label>Máquina</label><input data-section-edit="${oi}-${si}" data-section-key="machine_name" value="${val(s.machine_name || '')}"></div>
      <div class="field full"><label>Nombre diseño</label><input data-section-edit="${oi}-${si}" data-section-key="design_name" value="${val(s.design_name || '')}"></div>
      <div class="field"><label>Medida X</label><input data-section-edit="${oi}-${si}" data-section-key="width_mm" type="number" step="0.01" value="${val(s.width_mm || 0)}"></div>
      <div class="field"><label>Medida Y</label><input data-section-edit="${oi}-${si}" data-section-key="height_mm" type="number" step="0.01" value="${val(s.height_mm || 0)}"></div>
      <div class="field"><label>Puntadas</label><input data-section-edit="${oi}-${si}" data-section-key="stitch_count" type="number" value="${val(s.stitch_count || 0)}"></div>
      <div class="field"><label>Hilo aprox.</label><input data-section-edit="${oi}-${si}" data-section-key="thread_length_m" type="number" step="0.01" value="${val(s.thread_length_m || 0)}"></div>
      <div class="field full"><label>EVA resumen</label><div class="read-only-info">${esc(s.eva_summary || 'El EVA se cambia desde los selectores de cada paso.')}</div></div>
      <div class="field full"><label>Características</label><textarea data-section-edit="${oi}-${si}" data-section-key="special_checks">${esc(s.special_checks || '')}</textarea></div>
      <div class="field full"><label>Notas anteriores</label><textarea data-section-edit="${oi}-${si}" data-section-key="followup_notes">${esc(s.followup_notes || '')}</textarea></div>
      <div class="field"><label>Cambiar miniatura/foto</label><input data-section-file="${oi}-${si}" data-file-key="section_photo" type="file" accept="image/*"></div>
      <div class="field"><label>Cambiar DST</label><input data-section-file="${oi}-${si}" data-file-key="dst" type="file" accept=".dst"></div>
      <div class="field"><label>Cambiar DGT</label><input data-section-file="${oi}-${si}" data-file-key="dgt" type="file" accept=".dgt"></div>
    </div>
    <div class="section-edit-title">Pasos hilo / EVA</div>
    <div class="section-edit-steps">${steps.map((st,ti)=>stepEditor(st,oi,si,ti)).join('') || '<p class="muted">Sin pasos capturados.</p>'}</div>
  </div>`;
}

function orderCard(o, oi){
  const img = orderImage(o);
  const sku = orderSku(o);
  const title = orderTitle(o);
  const pr = priorityClass(o.priority_level || o.priority);
  const actionClass = finished ? 'finished' : 'process';
  return `<details class="factory-order-card ay-order priority-${pr} no-edit">
    <summary>
      <div class="ay-order-summary compact-card">
        <div class="order-copy">
          <h3>#${o.id} — ${esc(o.order_sku || title)}</h3>
          <div class="summary-tags">
            <span class="pill small">${o.total_pieces || o.assigned_qty || 0} pzs</span>
            <span class="pill small sku-tag">SKU: ${esc(sku || o.order_sku || '')}</span>
            <span class="priority-note ${pr}">Prioridad: ${esc(o.priority_level || o.priority || 'MEDIA')}</span>
          </div>
        </div>
        <div class="order-actions ${actionClass} ${img ? 'with-thumb' : 'no-thumb'}">
          <button class="btn detail-toggle" data-detail="${o.id}" type="button">Ver detalle</button>
          ${finished ? `<button class="btn" data-prepare-resend="${o.id}">Preparar reenvío</button>` : `<button class="btn" data-open="${o.id}">Editar pedido</button><button class="btn success" data-finish="${o.id}">Terminar</button><button class="btn warn" data-finish-admin="${o.id}">Subir sin foto admin</button><button class="btn danger factory-delete-order-btn" data-delete-order="${o.id}" type="button">Eliminar</button>`}
          ${img ? `<img class="order-thumb" src="${imgUrl(img)}" alt="Miniatura del pedido">` : ''}
        </div>
      </div>
    </summary>

    <div class="order-expanded ay-expanded">
      <div class="ay-order-general">
        ${capImage(o) ? `<div class="ay-cap-image"><img src="${imgUrl(capImage(o))}" alt="Modelo de gorra"></div>` : '<div class="ay-cap-image empty-preview">Sin foto de gorra</div>'}
        <div class="ay-order-fields">
          <div><b>SKU DEL DISEÑO:</b><strong>${esc(sku || o.order_sku || '')}</strong></div>
          <div><b>MODELO DE GORRA:</b><strong>${esc(capModelName(o))}</strong>${capModelSku(o) ? `<small class="cap-sku-line">SKU gorra: ${esc(capModelSku(o))}</small>` : ''}</div>
        </div>
      </div>

      ${(!finished || finished) ? `<div class="editor-panel resend-editor">
        <h3>${finished ? 'Editar contenido antes de reenviar' : 'Editor completo del pedido'}</h3>
        <div class="factory-form edit-form">
          <div class="field"><label>Cliente</label><input data-edit="${o.id}" data-key="customer_name" value="${esc(o.customer_name || '')}"></div>
          <div class="field"><label>Cantidad total</label><input data-edit="${o.id}" data-key="total_pieces" type="number" value="${o.total_pieces || o.assigned_qty || 0}"></div>
          <div class="field"><label>SKU</label><input data-edit="${o.id}" data-key="order_sku" value="${esc(o.order_sku || '')}"></div>
          <div class="field"><label>Prioridad</label><select data-edit="${o.id}" data-key="priority_level"><option ${pr==='baja'?'selected':''}>BAJA</option><option ${pr==='media'?'selected':''}>MEDIA</option><option ${pr==='alta'?'selected':''}>ALTA</option></select></div>
          <div class="field full"><label>Comentarios</label><textarea data-edit="${o.id}" data-key="comments">${esc(o.comments || '')}</textarea></div>
          <div class="field full"><label>Notas extra</label><textarea data-edit="${o.id}" data-key="extra_notes">${esc(o.extra_notes || '')}</textarea></div>
        </div>
        ${(o.sections || []).map((s,si)=>sectionEditor(s,oi,si)).join('')}
        ${finished ? `<button class="btn warn save-full" data-resend-save="${o.id}" data-order-index="${oi}" type="button">Guardar cambios y reenviar pedido</button>` : `<button class="btn success save-full" data-save="${o.id}" data-order-index="${oi}" type="button">Guardar cambios de todo el pedido</button>`}
      </div>` : ''}

      ${(o.sections || []).map(sectionView).join('') || '<p class="muted">Sin apartados.</p>'}

      ${!finished ? `<div class="finish-box ay-finish">
        <div class="field"><label>Cantidad terminada</label><input data-finish-qty="${o.id}" type="number" placeholder="ej. ${o.total_pieces || 0}"></div>
        <div class="field"><label>Foto (obligatoria operador)</label><input type="file" accept="image/*" data-finish-file="${o.id}"></div>
        <label class="admin-check"><input type="checkbox" data-admin-check="${o.id}"> Foto opcional (ADMIN)</label>
        <button class="btn success finish-wide" type="button" data-finish-final="${o.id}">Marcar como TERMINADO</button>
      </div>` : ''}
    </div>
  </details>`;
}

function buildEditFormData(id, oi){
  const original = filtered[oi] || data.find(x=>String(x.id)===String(id));
  const sections = JSON.parse(JSON.stringify(original?.sections || []));
  const fd = new FormData();

  $$(`[data-edit="${id}"]`).forEach(el=>fd.append(el.dataset.key, el.value));

  $$(`[data-section-edit^="${oi}-"]`).forEach(el=>{
    const [,si] = el.dataset.sectionEdit.split('-').map(Number);
    const key = el.dataset.sectionKey;
    if(!sections[si]) sections[si]={};
    sections[si][key] = el.value;
  });

  $$(`[data-section-step^="${oi}-"]`).forEach(el=>{
    const [,si,ti] = el.dataset.sectionStep.split('-').map(Number);
    const key = el.dataset.stepKey;
    if(!sections[si]) sections[si]={};
    if(!Array.isArray(sections[si].thread_steps)) sections[si].thread_steps=[];
    if(!sections[si].thread_steps[ti]) sections[si].thread_steps[ti]={};
    sections[si].thread_steps[ti][key] = el.value;
    if(key === 'notes') sections[si].thread_steps[ti].stitches = Number(el.value || 0);
  });

  $$(`[data-section-file^="${oi}-"]`).forEach(el=>{
    const [,si] = el.dataset.sectionFile.split('-').map(Number);
    const file = el.files?.[0];
    if(!file) return;
    const key = el.dataset.fileKey;
    if(key==='section_photo') fd.append(`section_photo_${si}`, file);
    if(key==='dst') fd.append(`section_dst_${si}`, file);
    if(key==='dgt') fd.append(`section_dgt_${si}`, file);
  });

  fd.append('sections_json', JSON.stringify(sections));
  return fd;
}
function bindMaterialChangeSelectors(){
  $$('[data-process-thread-open]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const box = btn.closest('[data-process-thread-box]');
      $$('.factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); });
      box?.classList.toggle('open');
    };
  });
  $$('[data-process-thread-value]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const row = btn.closest('[data-step-editor]');
      const key = row?.dataset.stepEditor;
      const set = (k,v)=>{ const input = row?.querySelector(`[data-section-step="${key}"][data-step-key="${k}"]`); if(input) input.value = v || ''; };
      set('thread_id', btn.dataset.processThreadValue || '');
      set('thread_name', btn.dataset.name || '');
      set('thread_sku', btn.dataset.sku || '');
      set('color_hex', btn.dataset.hex || '');
      const openBtn = row?.querySelector('[data-process-thread-open]');
      const stitches = row?.querySelector(`[data-section-step="${key}"][data-step-key="notes"]`)?.value || 0;
      if(openBtn){
        const title = btn.dataset.name ? `${btn.dataset.name}${btn.dataset.sku ? ' · ' + btn.dataset.sku : ''}` : 'Selecciona hilo';
        const sub = btn.dataset.name ? `RGB ${btn.dataset.hex || 'N/A'} · Puntadas ${Number(stitches || 0)}` : 'Elige viendo el color y la cantidad';
        openBtn.innerHTML = `<span class="thread-color-dot ${btn.dataset.hex?'':'empty'}" ${btn.dataset.hex?`style="background:${esc(btn.dataset.hex)}"`:''}></span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><em>⌄</em>`;
      }
      btn.closest('[data-process-thread-box]')?.classList.remove('open');
    };
  });
  $$('[data-process-eva-open]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const box = btn.closest('[data-process-eva-box]');
      $$('.factory-rich-select.open').forEach(x=>{ if(x!==box) x.classList.remove('open'); });
      box?.classList.toggle('open');
    };
  });
  $$('[data-process-eva-value]').forEach(btn=>{
    btn.onclick = (ev)=>{
      ev.stopPropagation();
      const row = btn.closest('[data-step-editor]');
      const key = row?.dataset.stepEditor;
      const set = (k,v)=>{ const input = row?.querySelector(`[data-section-step="${key}"][data-step-key="${k}"]`); if(input) input.value = v || ''; };
      set('eva_id', btn.dataset.processEvaValue || '');
      set('factory_eva_id', btn.dataset.processEvaValue || '');
      set('eva_name', btn.dataset.name || '');
      set('eva_sku', btn.dataset.sku || '');
      set('eva_hex', btn.dataset.hex || '');
      const openBtn = row?.querySelector('[data-process-eva-open]');
      if(openBtn){
        const title = btn.dataset.name || 'Sin EVA';
        const sub = btn.dataset.processEvaValue ? `${btn.dataset.sku ? btn.dataset.sku + ' · ' : ''}HEX ${btn.dataset.hex || 'N/A'}` : 'No aplica EVA sobre este hilo';
        openBtn.innerHTML = `<span class="thread-color-dot ${btn.dataset.hex?'':'empty'}" ${btn.dataset.hex?`style="background:${esc(btn.dataset.hex)}"`:''}></span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><em>⌄</em>`;
      }
      btn.closest('[data-process-eva-box]')?.classList.remove('open');
    };
  });
}

function render(){
  $('#resultCount').textContent = `${filtered.length} pedido(s) encontrado(s)`;
  $('#ordersList').innerHTML = filtered.length ? filtered.map(orderCard).join('') : '<div class="card"><p class="muted">Sin pedidos.</p></div>';
  bindMaterialChangeSelectors();

  // Click en la tarjeta o botón Ver detalle: abre/cierra solo el contenido, sin editor.
  $$('details.ay-order > summary').forEach(summary => {
    summary.onclick = (e) => {
      if(e.target.closest('button, a, input, select, textarea')) return;
      const d = summary.closest('details');
      setTimeout(() => {
        if(d && !d.open) d.classList.remove('is-editing');
        if(d) d.classList.add('no-edit');
      }, 0);
    };
  });

  $$('[data-detail]').forEach(btn => btn.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const d = btn.closest('details');
    if(!d) return;
    d.open = !d.open;
    d.classList.remove('is-editing');
    d.classList.add('no-edit');
    if(d.open) setTimeout(()=>d.querySelector('.ay-order-general')?.scrollIntoView({behavior:'smooth', block:'start'}),80);
  });

  // Botón Editar: abre el pedido y muestra el editor completo.
  $$('[data-open]').forEach(btn => btn.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const d = btn.closest('details');
    if(!d) return;
    d.open = true;
    d.classList.add('is-editing');
    d.classList.remove('no-edit');
    setTimeout(()=>d.querySelector('.editor-panel')?.scrollIntoView({behavior:'smooth', block:'start'}),80);
  });

  $$('[data-prepare-resend]').forEach(btn => btn.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const d = btn.closest('details');
    if(!d) return;
    d.open = true;
    d.classList.add('is-editing','resend-mode');
    d.classList.remove('no-edit');
    setTimeout(()=>d.querySelector('.editor-panel')?.scrollIntoView({behavior:'smooth', block:'start'}),80);
  });

  $$('[data-save]').forEach(btn=>btn.onclick=async()=>{
    const id=btn.dataset.save;
    const oi=Number(btn.dataset.orderIndex);
    const fd = buildEditFormData(id, oi);
    try{ await apiPatch(`/factory/orders/${id}`, fd, true); toast('success','Pedido actualizado completo'); await load(); }
    catch(e){ toast('error', e.message); }
  });

  $$('[data-delete-order]').forEach(btn=>btn.onclick=async e=>{
    e.preventDefault(); e.stopPropagation();
    const id = btn.dataset.deleteOrder;
    const order = data.find(x=>String(x.id)===String(id)) || filtered.find(x=>String(x.id)===String(id));
    const label = order?.order_sku || order?.design_name || `#${id}`;
    if(!confirm(`¿Eliminar el pedido ${label}?\n\nSe borrará de En proceso y se regresará a Fábrica el inventario usado por este pedido.`)) return;
    try{
      await apiDelete(`/factory/orders/${id}`);
      toast('success','Pedido eliminado. Inventario regresado a fábrica.');
      await load();
    }catch(err){ toast('error', err.message || 'No se pudo eliminar el pedido'); }
  });

  $$('[data-finish]').forEach(btn=>btn.onclick=e=>{
    e.preventDefault(); e.stopPropagation();
    const d=btn.closest('details');
    if(d){ d.open=true; setTimeout(()=>d.querySelector('.ay-finish')?.scrollIntoView({behavior:'smooth',block:'center'}),100); }
  });

  $$('[data-finish-final]').forEach(btn=>btn.onclick=async()=>{
    const id=btn.dataset.finishFinal;
    const file=$(`[data-finish-file="${id}"]`)?.files?.[0];
    const admin=$(`[data-admin-check="${id}"]`)?.checked;
    if(!file && !admin) return toast('error','Sube foto para terminar o marca foto opcional ADMIN.');
    const fd=new FormData();
    if(file) fd.append('finish_photo',file);
    if(admin) fd.append('admin','1');
    const qty=$(`[data-finish-qty="${id}"]`)?.value;
    if(qty) fd.append('finished_qty', qty);
    try{ await apiPost(`/factory/orders/${id}/finish`,fd,true); toast('success','Pedido terminado'); await load(); }
    catch(e){ toast('error',e.message); }
  });

  $$('[data-finish-admin]').forEach(btn=>btn.onclick=async e=>{
    e.preventDefault(); e.stopPropagation();
    if(!confirm('¿Terminar sin foto usando logo Ay Compro?')) return;
    const fd=new FormData(); fd.append('admin','1');
    try{ await apiPost(`/factory/orders/${btn.dataset.finishAdmin}/finish`,fd,true); toast('success','Terminado como admin'); await load(); }
    catch(e){ toast('error',e.message); }
  });

  

  $$('[data-resend-save]').forEach(btn=>btn.onclick=async e=>{
    e.preventDefault(); e.stopPropagation();
    const id=btn.dataset.resendSave;
    const oi=Number(btn.dataset.orderIndex);
    const fd = buildEditFormData(id, oi);
    try{
      await apiPatch(`/factory/orders/${id}`, fd, true);
      await apiPost(`/factory/orders/${id}/resend`,{});
      toast('success','Pedido actualizado y reenviado a proceso');
      await load();
    }catch(err){ toast('error',err.message); }
  });

  $$('[data-downloads]').forEach(btn=>btn.onclick=()=>{
    try{
      const files = JSON.parse(decodeURIComponent(btn.dataset.downloads || '[]'));
      files.forEach((f, i)=>setTimeout(()=>{
        const a=document.createElement('a');
        a.href=f.url; a.download=f.name || ''; a.target='_blank';
        document.body.appendChild(a); a.click(); a.remove();
      }, i*250));
    }catch(e){ toast('error','No se pudieron descargar los archivos.'); }
  });
}

$('#searchInput').oninput=()=>{
  filterState.q = $('#searchInput').value || '';
  applyClientFilters();
  render();
};
$('#clearSearch').onclick=()=>{
  $('#searchInput').value='';
  filterState.q='';
  applyClientFilters();
  render();
};

if(finished){
  setRange('week');
  $$('.quick-range').forEach(btn=>btn.onclick=()=>{
    setRange(btn.dataset.range || 'all');
    load();
  });
  if($('#applyDateFilter')) $('#applyDateFilter').onclick=()=>{
    filterState.dateFrom = normalizeDate($('#dateFrom')?.value || '');
    filterState.dateTo = normalizeDate($('#dateTo')?.value || '');
    filterState.range = 'custom';
    $$('.quick-range').forEach(btn => btn.classList.remove('active'));
    load();
  };
  if($('#clearDateFilter')) $('#clearDateFilter').onclick=()=>{
    setRange('all');
    load();
  };
}

function closeProcessStepMenus(e){ if(!e.target?.closest?.('.factory-rich-select')) $$('.factory-rich-select.open').forEach(x=>x.classList.remove('open')); }
document.addEventListener('click', closeProcessStepMenus);

load();
