import { apiGet, apiPost, apiPatch } from './api.js';
import { esc, toast } from './phone-common.js';

const asArray = (value) => {
  if(Array.isArray(value)) return value;
  if(!value) return [];
  if(Array.isArray(value.items)) return value.items;
  if(Array.isArray(value.rows)) return value.rows;
  if(Array.isArray(value.data)) return value.data;
  return [];
};

const val = (v) => v === null || v === undefined ? '' : String(v);
const field = (label, name, value='', type='text', attrs='') =>
  `<label>${esc(label)}<input name="${esc(name)}" type="${esc(type)}" value="${esc(val(value))}" ${attrs}></label>`;
const area = (label, name, value='') =>
  `<label>${esc(label)}<textarea name="${esc(name)}">${esc(val(value))}</textarea></label>`;

function orderSku(o={}){ return o.source_product_sku || o.global_cap_sku || o.cap_sku || o.order_sku || ''; }
function priorityText(o={}){ return o.priority_level || o.priority || 'MEDIA'; }
function capName(o={}){ return o.global_cap_name || o.cap_name || o.cap_model_name || 'Sin modelo'; }
function capSku(o={}){ return o.global_cap_sku || o.cap_sku || o.cap_model_sku || ''; }

async function resendOrder(id){
  const routes = [`/factory/orders/${id}/resend`, `/factory/orders/${id}/reenviar`, `/factory/orders/${id}/reopen`];
  let last = null;
  for(const route of routes){
    try{ return await apiPost(route, {}); }
    catch(err){
      last = err;
      const msg = String(err?.message || '').toLowerCase();
      if(!msg.includes('404') && !msg.includes('not found') && !msg.includes('cannot post')) break;
    }
  }
  throw last || new Error('No se pudo reenviar el pedido');
}

async function getFinishedOrder(id){
  const res = await apiGet('/factory/orders/lists');
  const orders = asArray(res?.data?.finished_orders);
  return orders.find(o => String(o.id) === String(id));
}

function stepEditor(step={}, si=0, ti=0){
  const threadName = step.thread_name || step.thread_sku || 'Color sin nombre';
  const threadSku = step.thread_sku || 'Sin SKU';
  const threadHex = step.color_hex || '#000000';
  const stitches = step.stitches || step.notes || '0';
  const evaName = step.eva_name || step.eva_sku || step.eva_code || 'Sin EVA';
  const evaHex = step.eva_hex || '#000000';
  return `<div class="phone-resend-step-editor phone-resend-step-readonly" data-resend-step-row="${si}_${ti}">
    <input type="hidden" name="s${si}_t${ti}_deleted" value="0">
    <div class="phone-resend-step-head">
      <div class="phone-resend-step-title">
        <span class="phone-step-num">${ti+1}</span>
        <b>${esc(threadName)}</b>
      </div>
      <button class="phone-step-delete" type="button" data-resend-delete-step data-si="${si}" data-ti="${ti}">Borrar paso</button>
    </div>
    <div class="phone-resend-step-static-grid">
      <div class="phone-resend-static-card"><small>Hilo</small><b>${esc(threadName)}</b><span>${esc(threadSku)}</span></div>
      <div class="phone-resend-static-card"><small>Color hilo</small><b><span class="phone-resend-color-dot" style="background:${esc(threadHex)}"></span>${esc(threadHex)}</b><span>Se reenvía igual, no editable</span></div>
      <div class="phone-resend-static-card"><small>Puntadas</small><b>${esc(stitches)}</b><span>Dato original del DST</span></div>
      <div class="phone-resend-static-card"><small>EVA</small><b><span class="phone-resend-color-dot" style="background:${esc(evaHex)}"></span>${esc(evaName)}</b><span>${esc(evaHex)}</span></div>
    </div>
  </div>`;
}

function sectionEditor(section={}, si=0){
  const steps = asArray(section.thread_steps);
  return `<div class="phone-resend-section-editor">
    <div class="phone-resend-section-title"><span class="phone-mini-pill">Apartado ${si+1}</span><b>${esc(section.design_name || 'Diseño')}</b></div>
    <div class="phone-resend-grid-2">
      ${field('Diseño', `s${si}_design_name`, section.design_name || '')}
      ${field('Bordado', `s${si}_embroidery_type`, section.embroidery_type || 'FRONTAL')}
      ${field('Máquina', `s${si}_machine_name`, section.machine_name || '')}
      ${field('Cantidad', `s${si}_qty`, section.qty || '', 'number', 'min="0" step="1" inputmode="numeric"')}
      ${field('Ancho mm', `s${si}_width_mm`, section.width_mm || '', 'number', 'step="0.01" inputmode="decimal"')}
      ${field('Alto mm', `s${si}_height_mm`, section.height_mm || '', 'number', 'step="0.01" inputmode="decimal"')}
      ${field('Puntadas', `s${si}_stitch_count`, section.stitch_count || '', 'number', 'step="1" inputmode="numeric"')}
      ${field('EVA resumen', `s${si}_eva_summary`, section.eva_summary || '')}
    </div>
    ${area('Notas anteriores / seguimiento', `s${si}_followup_notes`, section.followup_notes || '')}
    ${area('Revisiones especiales', `s${si}_special_checks`, section.special_checks || '')}
    <div class="phone-resend-files">
      <label>Foto del apartado<input name="section_photo_${si}" type="file" accept="image/*"></label>
      <label>DST del apartado<input name="section_dst_${si}" type="file" accept=".dst,.DST"></label>
      <label>DGT del apartado<input name="section_dgt_${si}" type="file" accept=".dgt,.DGT"></label>
    </div>
    <div class="phone-resend-steps-editor">
      <h5>Pasos de color</h5>
      ${steps.length ? steps.map((st, ti)=>stepEditor(st, si, ti)).join('') : '<small class="muted">Sin pasos de color capturados.</small>'}
    </div>
  </div>`;
}

function openModal(order){
  document.querySelector('.phone-modal-backdrop')?.remove();
  const sections = asArray(order.sections);
  const modal = document.createElement('div');
  modal.className = 'phone-modal-backdrop';
  modal.innerHTML = `<form class="phone-resend-modal" id="phoneResendEditForm" data-order-id="${esc(order.id)}">
    <div class="phone-resend-modal-head">
      <div><small>Reenviar pedido terminado</small><h3>#${esc(order.id)} — editar antes de regresar a proceso</h3></div>
      <button class="phone-modal-close" type="button" data-phone-modal-close>×</button>
    </div>
    <div class="phone-resend-modal-body">
      <div class="phone-resend-general-editor">
        <h4>Datos generales</h4>
        <div class="phone-resend-grid-2">
          ${field('Cliente', 'customer_name', order.customer_name || '')}
          ${field('Cantidad', 'total_pieces', order.total_pieces || order.assigned_qty || '', 'number', 'min="0" step="1" inputmode="numeric"')}
          ${field('SKU pedido', 'order_sku', order.order_sku || orderSku(order) || '')}
          <label>Prioridad<select name="priority">
            <option value="BAJA" ${priorityText(order)==='BAJA'?'selected':''}>BAJA</option>
            <option value="MEDIA" ${priorityText(order)==='MEDIA'?'selected':''}>MEDIA</option>
            <option value="ALTA" ${priorityText(order)==='ALTA'?'selected':''}>ALTA</option>
            <option value="URGENTE" ${priorityText(order)==='URGENTE'?'selected':''}>URGENTE</option>
          </select></label>
          ${field('Diseño principal', 'design_name', order.design_name || order.source_product_name || '')}
          ${field('SKU diseño', 'source_product_sku', order.source_product_sku || orderSku(order) || '')}
          ${field('Producto / diseño', 'source_product_name', order.source_product_name || order.design_name || '')}
          ${field('Modelo gorra', 'cap_name', capName(order))}
          ${field('SKU gorra', 'cap_sku', capSku(order))}
          ${field('Ancho mm', 'width_mm', order.width_mm || '', 'number', 'step="0.01" inputmode="decimal"')}
          ${field('Alto mm', 'height_mm', order.height_mm || '', 'number', 'step="0.01" inputmode="decimal"')}
        </div>
        ${area('Comentarios', 'comments', order.comments || '')}
        ${area('Notas extra', 'extra_notes', order.extra_notes || order.notes || '')}
        <div class="phone-resend-files">
          <label>Foto principal<input name="image" type="file" accept="image/*"></label>
          <label>DST principal<input name="dst" type="file" accept=".dst,.DST"></label>
          <label>DGT principal<input name="dgt" type="file" accept=".dgt,.DGT"></label>
        </div>
      </div>
      <div class="phone-resend-sections-editor">
        <h4>Apartados del pedido</h4>
        ${sections.length ? sections.map(sectionEditor).join('') : '<div class="phone-resend-section-editor"><small>Sin apartados registrados.</small></div>'}
      </div>
    </div>
    <div class="phone-resend-modal-footer">
      <button class="btn ghost" type="button" data-phone-modal-close>Cancelar</button>
      <button class="btn warn" type="submit">Guardar cambios y reenviar</button>
    </div>
  </form>`;
  modal.__order = order;
  document.body.appendChild(modal);
  document.body.classList.add('phone-modal-open');
}

function closeModal(){
  document.querySelector('.phone-modal-backdrop')?.remove();
  document.body.classList.remove('phone-modal-open');
}

function collectForm(form, order){
  const fd = new FormData();
  const get = name => form.elements[name]?.value ?? '';
  const qty = get('total_pieces');
  const fields = ['customer_name','total_pieces','order_sku','priority','design_name','source_product_sku','source_product_name','cap_name','cap_sku','width_mm','height_mm','comments','extra_notes'];
  fields.forEach(name => fd.append(name, get(name)));
  fd.append('assigned_qty', qty);
  fd.append('priority_level', get('priority') || priorityText(order));
  fd.append('global_cap_name', get('cap_name'));
  fd.append('global_cap_sku', get('cap_sku'));
  fd.append('notes', `REENVÍO EDITADO DESDE MÓVIL. ${get('extra_notes') || order.notes || ''}`);
  ['image','dst','dgt'].forEach(name => {
    const file = form.elements[name]?.files?.[0];
    if(file) fd.append(name, file);
  });
  const sections = asArray(order.sections).map((section, si) => {
    const next = { ...(section || {}) };
    const copyFields = ['design_name','embroidery_type','machine_name','qty','width_mm','height_mm','stitch_count','eva_summary','followup_notes','special_checks'];
    copyFields.forEach(key => {
      const v = get(`s${si}_${key}`);
      if(v !== '') next[key] = v;
    });
    next.area_mm2 = Number(next.width_mm || 0) * Number(next.height_mm || 0);
    next.thread_length_m = Number(next.stitch_count || 0) * 0.006;
    // Los pasos de color se reenvían con sus datos originales (hilo, SKU, HEX, EVA, puntadas).
    // En móvil solo permitimos borrar pasos completos para evitar modificar colores/metadata del DST por error.
    next.thread_steps = asArray(section.thread_steps)
      .filter((step, ti) => get(`s${si}_t${ti}_deleted`) !== '1')
      .map(step => ({ ...(step || {}) }));
    ['section_photo','section_dst','section_dgt'].forEach(fieldName => {
      const file = form.elements[`${fieldName}_${si}`]?.files?.[0];
      if(file) fd.append(`${fieldName}_${si}`, file);
    });
    return next;
  });
  fd.append('sections_json', JSON.stringify(sections));
  return fd;
}

// Este listener se carga ANTES de phone-factory.js; por eso detiene el reenvío directo viejo.
document.addEventListener('click', async (e) => {
  const btn = e.target.closest?.('[data-phone-resend]');
  if(!btn) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  const id = btn.dataset.phoneResend;
  if(!id) return toast('error', 'No se detectó el ID del pedido para reenviar.');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Cargando editor...';
  try{
    const order = await getFinishedOrder(id);
    if(!order) throw new Error('No encontré el pedido terminado en la lista actual.');
    openModal(order);
  }catch(err){
    console.error('No se pudo abrir editor de reenvío:', err);
    toast('error', err.message || 'No se pudo abrir el editor de reenvío');
  }finally{
    btn.disabled = false;
    btn.textContent = original || 'Reenviar';
  }
}, true);

document.addEventListener('click', (e) => {
  if(e.target.closest?.('[data-phone-modal-close]')){
    e.preventDefault();
    closeModal();
  }
  if(e.target.classList?.contains('phone-modal-backdrop')) closeModal();
});

document.addEventListener('click', (e) => {
  const del = e.target.closest?.('[data-resend-delete-step]');
  if(!del) return;
  e.preventDefault();
  const row = del.closest('.phone-resend-step-editor');
  if(!row) return;
  const hidden = row.querySelector('input[type="hidden"][name$="_deleted"]');
  if(hidden) hidden.value = '1';
  row.classList.add('is-deleted');
  row.innerHTML = `<div class="phone-resend-step-deleted"><b>Paso de color borrado</b><small>Este paso ya no se reenviará. Cierra sin guardar si quieres conservarlo.</small></div>`;
});

document.addEventListener('submit', async (e) => {
  const form = e.target.closest?.('#phoneResendEditForm');
  if(!form) return;
  e.preventDefault();
  const id = form.dataset.orderId;
  const order = document.querySelector('.phone-modal-backdrop')?.__order;
  if(!id || !order) return toast('error', 'No se encontró la información del pedido.');
  const submit = form.querySelector('button[type="submit"]');
  const original = submit?.textContent || 'Guardar cambios y reenviar';
  if(submit){ submit.disabled = true; submit.textContent = 'Guardando y reenviando...'; }
  try{
    await apiPatch(`/factory/orders/${id}`, collectForm(form, order), true);
    await resendOrder(id);
    closeModal();
    toast('success', `Pedido #${id} editado y reenviado a proceso`);
    const processTab = document.querySelector('[data-tab="proceso"]');
    if(processTab) processTab.click();
    setTimeout(() => window.location.reload(), 850);
  }catch(err){
    console.error('Error editando/reenviando:', err);
    toast('error', err.message || 'No se pudo editar y reenviar el pedido');
    if(submit){ submit.disabled = false; submit.textContent = original; }
  }
});
