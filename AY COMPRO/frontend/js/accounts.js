import { apiGet, apiPost, apiPatch, apiDelete, UPLOAD_BASE } from './api.js';
import { billingProfileForAccount, billingProfileOptions, cifDropdownHtml, downloadCifPdf, shareCifPdf, toggleCifPanel } from './cif-utils.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let accounts=[];
let logoLibrary=[];
let shippingMethods=[];
let shippingLogoLibrary=[];
let billingProfiles=[];
function toast(type,msg){const box=$('#toastContainer'); if(!box){alert(msg); return;} const b=document.createElement('div');b.className=`toast ${type}`;b.textContent=(type==='success'?'Exitosamente: ':type==='error'?'Error: ':'Aviso: ')+msg;box.appendChild(b);setTimeout(()=>b.remove(),3500)}
function esc(v){return String(v??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]))}
function img(url){ if(!url) return ''; const s=String(url); if(/^https?:/i.test(s)||/^data:/i.test(s)||/^blob:/i.test(s)) return s; return UPLOAD_BASE + (s.startsWith('/') ? s : '/' + s); }
function digits(v=''){return String(v||'').replace(/\D/g,'');}
function last4(v=''){const d=digits(v); return d ? d.slice(-4) : '';}
function detectCardBrand(value=''){
  const d=digits(value);
  if(/^4\d{12}(\d{3})?(\d{3})?$/.test(d)) return 'VISA';
  const two=Number(d.slice(0,2)), four=Number(d.slice(0,4));
  if((two>=51&&two<=55)||(four>=2221&&four<=2720)) return 'MASTERCARD';
  if(/^3[47]\d{13}$/.test(d)) return 'AMEX';
  if(/^6(?:011|5)/.test(d)) return 'DISCOVER';
  return d.length>=12 ? 'TARJETA' : 'CUENTA';
}
function formatNumber(value=''){
  const d=digits(value);
  if(!d) return 'SIN DATO';
  if(d.length===15) return d.replace(/(\d{4})(\d{6})(\d{5})/,'$1 $2 $3');
  return d.replace(/(.{4})/g,'$1 ').trim();
}
function bankBadgeFallback(name=''){
  const clean=String(name||'').trim().toUpperCase();
  const letters=(clean.match(/[A-ZÁÉÍÓÚÜÑ0-9]/g)||[]).slice(0,3).join('') || 'BAN';
  return `<div class="account-mini-placeholder">${esc(letters)}</div>`;
}
function accountThumbHtml(account={}){
  const thumb = account.logo_url || account.render_image_url || '';
  return thumb
    ? `<img src="${img(thumb)}" alt="${esc(account.bank_name || account.name || 'Cuenta')}">`
    : bankBadgeFallback(account.bank_name || account.name);
}
function getLogoUrl(row={}){ return row.image_url || row.logo_url || row.url || ''; }
function getShippingLogoUrl(row={}){ return row.image_url || row.logo_url || row.url || ''; }
function getAccountFormData(){
  const f=$('#accountForm');
  return {
    id: $('#accountId').value || '',
    name: f.querySelector('[name="name"]').value.trim(),
    account_holder: f.querySelector('[name="account_holder"]').value.trim(),
    bank_name: f.querySelector('[name="bank_name"]').value.trim(),
    account_number: f.querySelector('[name="account_number"]').value.trim(),
    clabe: f.querySelector('[name="clabe"]').value.trim(),
    account_reference: f.querySelector('[name="account_reference"]').value.trim(),
    billing_profile_id: f.querySelector('[name="billing_profile_id"]')?.value || '',
    logo_url: f.dataset.logoUrl || ''
  };
}
function fillBillingProfileSelect(selected=''){
  const sel=$('#accountBillingProfile');
  if(sel) sel.innerHTML=billingProfileOptions(billingProfiles, selected);
}
function currentFormAccount(){
  return getAccountFormData();
}
function renderAccountCifBox(account=currentFormAccount()){
  const box=$('#accountCifBox');
  if(!box) return;
  const profile=billingProfileForAccount(account,billingProfiles);
  box.innerHTML=cifDropdownHtml(account,profile,'account-form-cif','btn small');
  bindCifActions(box);
}
function findCifAccount(btn){
  const id=btn.dataset.downloadCif || btn.dataset.sendCif || '';
  return accounts.find(a=>String(a.id)===String(id)) || currentFormAccount();
}
function findCifProfile(btn, account){
  const profileId=btn.dataset.profileId || account.billing_profile_id || '';
  return billingProfiles.find(p=>String(p.id)===String(profileId)) || null;
}
function bindCifActions(root=document){
  root.querySelectorAll('[data-toggle-cif]').forEach(btn=>btn.onclick=e=>{ e.stopPropagation(); toggleCifPanel(btn); });
  root.querySelectorAll('[data-download-cif]').forEach(btn=>btn.onclick=e=>{
    e.stopPropagation();
    const account=findCifAccount(btn), profile=findCifProfile(btn,account);
    if(!profile) return toast('warn','Liga un RFC a esta cuenta primero.');
    downloadCifPdf(profile,account);
  });
  root.querySelectorAll('[data-send-cif]').forEach(btn=>btn.onclick=async e=>{
    e.stopPropagation();
    const account=findCifAccount(btn), profile=findCifProfile(btn,account);
    if(!profile) return toast('warn','Liga un RFC a esta cuenta primero.');
    try{
      const result=await shareCifPdf(profile,account);
      toast('success', result.shared ? 'CIF enviado' : 'CIF descargado para adjuntar');
    }catch(err){
      toast('error',err.message || 'No se pudo enviar el CIF');
    }
  });
}
function updateSelectedLogoBox(row=null){
  const box=$('#selectedAccountLogoBox');
  const imgEl=$('#selectedAccountLogoImg');
  const title=$('#selectedAccountLogoTitle');
  const meta=$('#selectedAccountLogoMeta');
  const current=$('#accountForm')?.dataset.logoUrl || '';
  if(!box) return;
  if(!current){
    box.classList.add('hidden');
    if(imgEl) imgEl.removeAttribute('src');
    $$('.account-logo-library-item').forEach(b=>b.classList.remove('selected'));
    return;
  }
  const match = row || logoLibrary.find(x=>img(getLogoUrl(x))===img(current));
  box.classList.remove('hidden');
  if(imgEl) imgEl.src=img(current);
  if(title) title.textContent=match?.name ? `Miniatura: ${match.name}` : 'Miniatura seleccionada';
  if(meta) meta.textContent=match?.bank_name ? `Banco: ${match.bank_name}` : 'Se adjuntará a la cuenta.';
  $$('.account-logo-library-item').forEach(b=>b.classList.toggle('selected', img(b.dataset.logoUrl||'')===img(current)));
}
function selectLogoFromLibrary(row){
  const url=getLogoUrl(row);
  if(!url) return toast('error','Esta miniatura no tiene imagen guardada.');
  $('#accountForm').dataset.logoUrl=img(url);
  $('#accountLogoFile').value='';
  updateSelectedLogoBox(row);
  refreshPreview();
}
function renderLogoLibrary(){
  const box=$('#accountLogoLibraryRows');
  if(!box) return;
  box.innerHTML=(logoLibrary||[]).map(row=>{
    const url=getLogoUrl(row);
    return `<div class="account-logo-library-item" data-logo-id="${esc(row.id)}" data-logo-url="${esc(url)}">
      <button type="button" class="account-logo-push" data-pick-logo="${esc(row.id)}" title="Seleccionar miniatura">
        <span class="account-logo-push-img">${url?`<img src="${img(url)}" alt="${esc(row.name||'Miniatura')}">`:bankBadgeFallback(row.name)}</span>
        <b>${esc(row.name||'Miniatura')}</b>
        <small>${esc(row.bank_name||'Sin banco asignado')}</small>
      </button>
      <div class="account-logo-library-actions">
        <button class="btn small" type="button" data-edit-logo="${esc(row.id)}">✏️ Editar</button>
        <button class="btn small red" type="button" data-delete-logo="${esc(row.id)}">🗑️ Borrar</button>
      </div>
    </div>`;
  }).join('') || '<p class="muted">No hay miniaturas registradas en account_logo_library.</p>';
  $$('[data-pick-logo]').forEach(btn=>btn.onclick=()=>{
    const row=logoLibrary.find(x=>Number(x.id)===Number(btn.dataset.pickLogo));
    if(row) selectLogoFromLibrary(row);
  });
  $$('[data-edit-logo]').forEach(btn=>btn.onclick=()=>{
    const row=logoLibrary.find(x=>Number(x.id)===Number(btn.dataset.editLogo));
    if(!row) return;
    $('#logoLibraryId').value=row.id||'';
    $('#logoLibraryName').value=row.name||'';
    $('#logoLibraryBank').value=row.bank_name||'';
    $('#logoLibraryFile').value='';
    $('#logoLibraryForm').dataset.currentImageUrl=getLogoUrl(row)||'';
    $('#logoLibraryForm').classList.remove('hidden');
    $('#logoLibraryName').focus();
  });
  $$('[data-delete-logo]').forEach(btn=>btn.onclick=async()=>{
    if(!confirm('¿Borrar esta miniatura del banco?')) return;
    try{ await apiDelete('/catalogs/'+btn.dataset.deleteLogo,{table:'account_logo_library'}); toast('success','miniatura borrada'); await load(); }
    catch(err){ toast('error',err.message); }
  });
  updateSelectedLogoBox();
}
function resetLogoLibraryForm(){
  $('#logoLibraryForm')?.reset();
  $('#logoLibraryId').value='';
  $('#logoLibraryForm').dataset.currentImageUrl='';
  $('#logoLibraryForm').classList.add('hidden');
}
function loadImage(src){ return new Promise((resolve,reject)=>{ if(!src) return resolve(null); const i=new Image(); i.crossOrigin='anonymous'; i.onload=()=>resolve(i); i.onerror=()=>resolve(null); i.src=img(src); }); }
function fitCanvasTextSize(ctx, text, maxWidth, startSize=60, minSize=24, weight='700', family='Arial'){
  let size=startSize;
  while(size>minSize){
    ctx.font=`${weight} ${size}px ${family}`;
    if(ctx.measureText(String(text || '')).width<=maxWidth) return size;
    size-=2;
  }
  return minSize;
}
async function renderAccountCardDataUrl(account={}){
  const canvas=document.createElement('canvas');
  canvas.width=1080; canvas.height=1350;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f4f5f7'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.lineWidth=8; ctx.strokeStyle='#0f57b8'; ctx.strokeRect(35,35,canvas.width-70,canvas.height-70);
  ctx.fillStyle='#0f57b8'; ctx.fillRect(40,55,410,10); ctx.fillRect(canvas.width-450,55,410,10);
  let logo=await loadImage('/assets/logo.png');
  if(!logo && account.logo_url) logo=await loadImage(account.logo_url);
  if(logo){
    const scale=Math.min(260/logo.width, 120/logo.height, 1);
    const w=logo.width*scale,h=logo.height*scale;
    ctx.drawImage(logo,(canvas.width-w)/2,72,w,h);
  }
  const holder=(account.account_holder||account.name||'TITULAR NO CAPTURADO').toUpperCase();
  const bank=(account.bank_name||'BANCO NO INDICADO').toUpperCase();
  const number=formatNumber(account.account_number||'');
  const clabe=String(account.clabe || 'SIN CLABE');
  const reference=String(account.account_reference || 'SIN REFERENCIA').toUpperCase();
  ctx.fillStyle='#111';
  ctx.textAlign='center';
  ctx.font='300 46px Arial'; ctx.fillText('UNICAMENTE UTILIZAR LAS', canvas.width/2, 350);
  ctx.fillText('SIGUIENTES CUENTAS', canvas.width/2, 408);
  const bankSize=fitCanvasTextSize(ctx, bank, 860, 62, 32, '700');
  ctx.font=`700 ${bankSize}px Arial`; ctx.fillText(bank, canvas.width/2, 520);
  const numberSize=fitCanvasTextSize(ctx, number, 900, 66, 32, '700');
  ctx.font=`700 ${numberSize}px Arial`; ctx.fillText(number, canvas.width/2, 600);
  ctx.strokeStyle='#d4dbe6'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(110,660); ctx.lineTo(canvas.width-110,660); ctx.stroke();
  const labelX=110;
  ctx.textAlign='left';
  const drawRow=(label, value, y, startSize=48, minSize=24)=>{
    ctx.fillStyle='#0f57b8';
    ctx.font='700 24px Arial';
    ctx.fillText(label, labelX, y);
    const size=fitCanvasTextSize(ctx, value, 860, startSize, minSize, '700');
    ctx.fillStyle='#111';
    ctx.font=`700 ${size}px Arial`;
    ctx.fillText(value, labelX, y+55);
  };
  drawRow('TITULAR', holder, 720, 42, 24);
  drawRow('NUMERO DE TARJETA / CUENTA', number, 845, 46, 26);
  drawRow('CLABE INTERBANCARIA', clabe, 970, 40, 24);
  drawRow('REFERENCIA DE PAGO', reference, 1095, 34, 22);
  return canvas.toDataURL('image/jpeg',0.94);
}
async function refreshPreview(){
  const data=getAccountFormData();
  const preview=$('#accountPreviewImage');
  if(!data.name && !data.account_holder && !data.account_number && !data.bank_name){
    preview.removeAttribute('src');
    $('#accountPreviewMeta').textContent='Captura o llena una cuenta para ver la tarjeta renderizada.';
    return null;
  }
  const url=await renderAccountCardDataUrl(data);
  preview.src=url;
  $('#accountPreviewMeta').textContent=`${data.bank_name||'Banco'} · ${detectCardBrand(data.account_number)}${last4(data.account_number)?` · terminación ${last4(data.account_number)}`:''}`;
  return url;
}
async function uploadAsset(file, folder='generated', filename='archivo.jpg'){
  const fd=new FormData(); fd.append('file', file); fd.append('folder', folder); fd.append('filename', filename);
  const token=localStorage.getItem('AY_AUTH_TOKEN') || '';
  const res=await fetch('/api/assets/upload',{method:'POST',headers: token ? { Authorization:`Bearer ${token}` } : {}, body: fd});
  const json=await res.json().catch(()=>({}));
  if(!res.ok || json.success===false) throw new Error(json.message || json.error || 'No se pudo subir el archivo');
  return json.data || {};
}
function dataURLtoFile(dataUrl, filename){
  const [meta,body]=dataUrl.split(',');
  const mime=(/data:([^;]+)/.exec(meta)||[])[1]||'image/jpeg';
  const bin=atob(body); const arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
  return new File([arr], filename, {type:mime});
}
function cleanFileName(v='archivo'){ return String(v||'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w\s-]/g,'').trim().replace(/\s+/g,'-') || 'archivo'; }
function render(){
  const box=$('#accountRows');
  box.innerHTML=accounts.map(a=>`<div class="tree-item editable-row account-list-item">
    <div class="account-list-main">
      <div class="account-mini-preview">${accountThumbHtml(a)}</div>
      <div>
        <b>${esc(a.name)}</b><br>
        <span>${esc(a.account_holder||'Sin titular')} · ${esc(a.bank_name||'Sin banco')}</span>
        <small>${esc(detectCardBrand(a.account_number))}${last4(a.account_number)?` · terminación ${esc(last4(a.account_number))}`:''}</small>
        <small>Cuenta ${esc(formatNumber(a.account_number||''))} · CLABE ${esc(a.clabe||'N/A')}</small>
        ${a.account_reference?`<small>Referencia: ${esc(a.account_reference)}</small>`:''}
        ${cifDropdownHtml(a,billingProfileForAccount(a,billingProfiles),`account-list-${a.id}`,'btn small')}
      </div>
    </div>
    <div class="row-actions">
      <button class="btn small" type="button" data-view-account="${a.id}">👁️ Ver render</button>
      <button class="btn small" type="button" data-edit-account="${a.id}">✏️ Editar</button>
      <button class="btn small red" type="button" data-delete-account="${a.id}">🗑️ Eliminar</button>
    </div>
  </div>`).join('') || '<p class="muted">Sin cuentas registradas.</p>';

  $$('[data-view-account]').forEach(btn=>btn.onclick=async ()=>{
    const a=accounts.find(x=>Number(x.id)===Number(btn.dataset.viewAccount)); if(!a) return;
    const preview=await renderAccountCardDataUrl(a);
    $('#accountPreviewImage').src = preview;
    $('#accountPreviewMeta').textContent = `${a.name} · ${a.bank_name||'Banco'} · ${detectCardBrand(a.account_number)}${last4(a.account_number)?` · terminación ${last4(a.account_number)}`:''}`;
    window.scrollTo({top:0,behavior:'smooth'});
  });

  $$('[data-edit-account]').forEach(btn=>btn.onclick=()=>{
    const a=accounts.find(x=>Number(x.id)===Number(btn.dataset.editAccount)); if(!a)return;
    $('#accountId').value=a.id;
    const f=$('#accountForm');
    ['name','account_holder','bank_name','account_number','clabe','account_reference','billing_profile_id'].forEach(k=>{const el=f.querySelector(`[name="${k}"]`); if(el)el.value=a[k]||'';});
    f.dataset.logoUrl=a.logo_url||'';
    $('#accountLogoFile').value='';
    $('#accountFormTitle').textContent='Editar cuenta';
    updateSelectedLogoBox();
    renderAccountCifBox(a);
    refreshPreview();
    f.scrollIntoView({behavior:'smooth',block:'center'});
  });

  $$('[data-delete-account]').forEach(btn=>btn.onclick=async()=>{
    if(!confirm('¿Eliminar esta cuenta bancaria?'))return;
    try{await apiDelete('/catalogs/'+btn.dataset.deleteAccount,{table:'payment_accounts'});toast('success','cuenta eliminada');await load();}
    catch(e){toast('error',e.message)}
  });
  bindCifActions(box);
}
async function load(){
  try{
    await apiGet('/health');
    $('#apiStatus').textContent='API conectada';
    const catalogs=(await apiGet('/catalogs')).data;
    accounts=catalogs.paymentAccounts||[];
    logoLibrary=catalogs.accountLogoLibrary||[];
    shippingMethods=catalogs.shippingMethods||[];
    shippingLogoLibrary=catalogs.shippingLogoLibrary||[];
    billingProfiles=catalogs.billingProfiles||[];
    fillBillingProfileSelect($('#accountBillingProfile')?.value || '');
    renderAccountCifBox();
    render();
    renderLogoLibrary();
    renderShippingMethods();
    renderShippingLogoLibrary();
  }catch(e){$('#apiStatus').textContent='API no disponible';toast('error',e.message)}
}

function getShippingFormData(){
  const f=$('#shippingForm');
  return {
    id: $('#shippingId')?.value || '',
    name: f?.querySelector('[name="name"]')?.value.trim() || '',
    description: f?.querySelector('[name="description"]')?.value.trim() || '',
    default_cost: Number(f?.querySelector('[name="default_cost"]')?.value || 0),
    logo_url: f?.dataset.logoUrl || '',
    provider_type: f?.dataset.providerType || ''
  };
}
function updateSelectedShippingLogoBox(row=null){
  const box=$('#selectedShippingLogoBox'); const imgEl=$('#selectedShippingLogoImg'); const title=$('#selectedShippingLogoTitle'); const meta=$('#selectedShippingLogoMeta'); const form=$('#shippingForm');
  if(!box || !form) return; const current=form.dataset.logoUrl||'';
  if(!current){ box.classList.add('hidden'); if(imgEl) imgEl.removeAttribute('src'); $$('.shipping-logo-library-item').forEach(x=>x.classList.remove('selected')); form.dataset.providerType=''; refreshShippingPreview(); return; }
  const match=row || shippingLogoLibrary.find(x=>img(getShippingLogoUrl(x))===img(current));
  box.classList.remove('hidden'); if(imgEl) imgEl.src=img(current);
  if(title) title.textContent=match?.name ? `Miniatura: ${match.name}` : 'Miniatura seleccionada';
  if(meta) meta.textContent=match?.carrier_name ? `Paquetería: ${match.carrier_name}` : 'Se adjuntará al envío.';
  if(match?.carrier_name) form.dataset.providerType=match.carrier_name;
  $$('.shipping-logo-library-item').forEach(x=>x.classList.toggle('selected', img(x.dataset.logoUrl||'')===img(current)));
  refreshShippingPreview();
}
function selectShippingLogoFromLibrary(row){
  const url=getShippingLogoUrl(row); if(!url) return toast('error','Esta miniatura de envío no tiene imagen.');
  const form=$('#shippingForm'); form.dataset.logoUrl=img(url); form.dataset.providerType=row?.carrier_name || '';
  if($('#shippingLogoFile')) $('#shippingLogoFile').value='';
  updateSelectedShippingLogoBox(row);
}
function resetShippingLogoLibraryForm(){
  $('#shippingLogoLibraryForm')?.reset();
  $('#shippingLogoLibraryId').value='';
  $('#shippingLogoLibraryForm').dataset.currentImageUrl='';
  $('#shippingLogoLibraryForm').classList.add('hidden');
}
function renderShippingLogoLibrary(){
  const box=$('#shippingLogoLibraryRows'); if(!box) return;
  box.innerHTML=(shippingLogoLibrary||[]).map(row=>{ const url=getShippingLogoUrl(row); return `<div class="account-logo-library-item shipping-logo-library-item" data-logo-id="${esc(row.id)}" data-logo-url="${esc(url)}">
    <button type="button" class="account-logo-push" data-pick-shipping-logo="${esc(row.id)}" title="Seleccionar miniatura">
      <span class="account-logo-push-img">${url?`<img src="${img(url)}" alt="${esc(row.name||'Miniatura')}">`:'<span class="smart-avatar">📦</span>'}</span>
      <b>${esc(row.name||'Miniatura')}</b>
      <small>${esc(row.carrier_name||'Paquetería')}</small>
    </button>
    <div class="account-logo-library-actions">
      <button class="btn small" type="button" data-edit-shipping-logo="${esc(row.id)}">✏️ Editar</button>
      <button class="btn small red" type="button" data-delete-shipping-logo="${esc(row.id)}">🗑️ Borrar</button>
    </div>
  </div>`; }).join('') || '<p class="muted">No hay miniaturas registradas para envíos.</p>';
  $$('[data-pick-shipping-logo]').forEach(btn=>btn.onclick=()=>{ const row=shippingLogoLibrary.find(x=>Number(x.id)===Number(btn.dataset.pickShippingLogo)); if(row) selectShippingLogoFromLibrary(row); });
  $$('[data-edit-shipping-logo]').forEach(btn=>btn.onclick=()=>{ const row=shippingLogoLibrary.find(x=>Number(x.id)===Number(btn.dataset.editShippingLogo)); if(!row) return; $('#shippingLogoLibraryId').value=row.id||''; $('#shippingLogoLibraryName').value=row.name||''; $('#shippingLogoLibraryCarrier').value=row.carrier_name||''; $('#shippingLogoLibraryFile').value=''; $('#shippingLogoLibraryForm').dataset.currentImageUrl=getShippingLogoUrl(row)||''; $('#shippingLogoLibraryForm').classList.remove('hidden'); $('#shippingLogoLibraryName').focus(); });
  $$('[data-delete-shipping-logo]').forEach(btn=>btn.onclick=async()=>{ if(!confirm('¿Borrar esta miniatura de envío?')) return; try{ await apiDelete('/catalogs/'+btn.dataset.deleteShippingLogo,{table:'shipping_logo_library'}); toast('success','miniatura de envío borrada'); await load(); } catch(err){ toast('error',err.message); } });
  updateSelectedShippingLogoBox();
}
function refreshShippingPreview(){
  const data=getShippingFormData();
  const thumb=$('#shippingPreviewThumb'); const name=$('#shippingPreviewName'); const carrier=$('#shippingPreviewCarrier'); const desc=$('#shippingPreviewDescription'); const price=$('#shippingPreviewPrice');
  if(name) name.textContent=data.name || 'Nuevo envío';
  if(carrier) carrier.textContent=data.provider_type ? `Paquetería: ${data.provider_type}` : 'Selecciona una miniatura de paquetería o sube una imagen.';
  if(desc) desc.textContent=data.description || 'Aquí verás la descripción del envío.';
  if(price) price.textContent=`$${Number(data.default_cost||0).toFixed(2)}`;
  if(thumb){ thumb.innerHTML = data.logo_url ? `<img src="${img(data.logo_url)}" alt="${esc(data.name||'Envío')}">` : '📦'; }
}
function renderShippingMethods(){
  const box=$('#shippingRows'); if(!box) return;
  box.innerHTML=(shippingMethods||[]).map(s=>`<div class="tree-item editable-row account-list-item">
    <div class="account-list-main">
      <div class="account-mini-preview shipping-list-preview">${s.logo_url?`<img src="${img(s.logo_url)}" alt="${esc(s.name||'Envío')}">`:'<div class="account-mini-placeholder">📦</div>'}</div>
      <div>
        <b>${esc(s.name||'Envío')}</b><br>
        <span>${esc(s.provider_type||'Sin paquetería')}</span>
        <small>${esc(s.description||'Sin descripción')}</small>
        <small>Costo: $${Number(s.default_cost||0).toFixed(2)}</small>
      </div>
    </div>
    <div class="row-actions">
      <button class="btn small" type="button" data-edit-shipping="${s.id}">✏️ Editar</button>
      <button class="btn small red" type="button" data-delete-shipping="${s.id}">🗑️ Eliminar</button>
    </div>
  </div>`).join('') || '<p class="muted">Sin envíos registrados.</p>';
  $$('[data-edit-shipping]').forEach(btn=>btn.onclick=()=>{ const s=shippingMethods.find(x=>Number(x.id)===Number(btn.dataset.editShipping)); if(!s) return; $('#shippingId').value=s.id||''; const f=$('#shippingForm'); f.querySelector('[name="name"]').value=s.name||''; f.querySelector('[name="description"]').value=s.description||''; f.querySelector('[name="default_cost"]').value=Number(s.default_cost||0).toFixed(2); f.dataset.logoUrl=s.logo_url||''; f.dataset.providerType=s.provider_type||''; if($('#shippingLogoFile')) $('#shippingLogoFile').value=''; $('#shippingFormTitle').textContent='Editar envío'; updateSelectedShippingLogoBox(); refreshShippingPreview(); f.scrollIntoView({behavior:'smooth', block:'center'}); });
  $$('[data-delete-shipping]').forEach(btn=>btn.onclick=async()=>{ if(!confirm('¿Eliminar este método de envío?')) return; try{ await apiDelete('/catalogs/'+btn.dataset.deleteShipping,{table:'shipping_methods'}); toast('success','envío eliminado'); await load(); } catch(err){ toast('error',err.message); } });
}

$('#accountForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const data=getAccountFormData();
  const logoFile=$('#accountLogoFile').files[0];
  try{
    if(logoFile){
      const upload=await uploadAsset(logoFile,'accounts',`${cleanFileName(data.bank_name||data.name||'logo')}-${Date.now()}.${(logoFile.name.split('.').pop()||'png')}`);
      data.logo_url=upload.url;
    }
    const preview=await renderAccountCardDataUrl(data);
    const renderFile=dataURLtoFile(preview, `${cleanFileName(data.bank_name||data.name||'cuenta')}-${Date.now()}.jpg`);
    const renderUpload=await uploadAsset(renderFile,'generated',renderFile.name);
    const fields={
      name:data.name,
      account_holder:data.account_holder,
      bank_name:data.bank_name,
      account_number:data.account_number,
      clabe:data.clabe,
      account_reference:data.account_reference,
      billing_profile_id:data.billing_profile_id || null,
      logo_url:data.logo_url,
      render_image_url:renderUpload.url,
      card_brand:detectCardBrand(data.account_number),
      card_last4:last4(data.account_number)
    };
    if(data.id) await apiPatch('/catalogs/'+data.id,{table:'payment_accounts',fields});
    else await apiPost('/catalogs',{table:'payment_accounts',fields});
    toast('success',data.id?'cuenta actualizada':'cuenta guardada');
    e.target.reset(); e.target.dataset.logoUrl=''; $('#accountId').value=''; $('#accountFormTitle').textContent='Nueva cuenta';
    updateSelectedLogoBox();
    fillBillingProfileSelect('');
    renderAccountCifBox();
    await refreshPreview();
    await load();
  }catch(err){toast('error',err.message)}
});
$('#clearAccountForm')?.addEventListener('click',()=>{$('#accountForm').reset();$('#accountForm').dataset.logoUrl='';$('#accountId').value='';$('#accountFormTitle').textContent='Nueva cuenta';$('#accountLogoFile').value='';updateSelectedLogoBox();fillBillingProfileSelect('');renderAccountCifBox();refreshPreview();});
['input','change'].forEach(ev=>$('#accountForm')?.addEventListener(ev,()=>{refreshPreview(); if(ev==='change') renderAccountCifBox();}));
$('#accountLogoFile')?.addEventListener('change',async()=>{
  const file=$('#accountLogoFile').files[0];
  if(file){ $('#accountForm').dataset.logoUrl = URL.createObjectURL(file); updateSelectedLogoBox({name:file.name, bank_name:'Archivo temporal'}); }
  await refreshPreview();
});
$('#clearSelectedAccountLogo')?.addEventListener('click',async()=>{ $('#accountForm').dataset.logoUrl=''; $('#accountLogoFile').value=''; updateSelectedLogoBox(); await refreshPreview(); });
$('#newLogoLibraryBtn')?.addEventListener('click',()=>{ resetLogoLibraryForm(); $('#logoLibraryForm').classList.remove('hidden'); $('#logoLibraryName').focus(); });
$('#cancelLogoLibraryEdit')?.addEventListener('click',resetLogoLibraryForm);
$('#logoLibraryForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const id=$('#logoLibraryId').value;
  const file=$('#logoLibraryFile').files[0];
  const current=$('#logoLibraryForm').dataset.currentImageUrl || '';
  const name=$('#logoLibraryName').value.trim();
  const bank=$('#logoLibraryBank').value.trim();
  try{
    let imageUrl=current;
    if(file){
      const upload=await uploadAsset(file,'accounts/library',`${cleanFileName(name||file.name.replace(/\.[^.]+$/,''))}-${Date.now()}.${(file.name.split('.').pop()||'png')}`);
      imageUrl=upload.url;
    }
    if(!imageUrl) throw new Error('Selecciona una imagen para la miniatura.');
    const fields={name, bank_name:bank, image_url:imageUrl};
    if(id) await apiPatch('/catalogs/'+id,{table:'account_logo_library',fields});
    else await apiPost('/catalogs',{table:'account_logo_library',fields});
    toast('success', id?'miniatura actualizada':'miniatura creada');
    resetLogoLibraryForm();
    await load();
  }catch(err){toast('error',err.message)}
});
$('#shippingForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const data=getShippingFormData();
  const file=$('#shippingLogoFile')?.files?.[0];
  try{
    if(file){
      const upload=await uploadAsset(file,'shipping',`${cleanFileName(data.provider_type||data.name||'envio')}-${Date.now()}.${(file.name.split('.').pop()||'png')}`);
      data.logo_url=upload.url;
    }
    const fields={ name:data.name, description:data.description, default_cost:Number(data.default_cost||0), provider_type:data.provider_type||'', logo_url:data.logo_url||'' };
    if(data.id) await apiPatch('/catalogs/'+data.id,{table:'shipping_methods',fields});
    else await apiPost('/catalogs',{table:'shipping_methods',fields});
    toast('success',data.id?'envío actualizado':'envío guardado');
    e.target.reset(); e.target.dataset.logoUrl=''; e.target.dataset.providerType=''; $('#shippingId').value=''; $('#shippingFormTitle').textContent='Nuevo envío'; $('#shippingLogoFile').value=''; updateSelectedShippingLogoBox(); refreshShippingPreview(); await load();
  }catch(err){ toast('error',err.message); }
});
$('#clearShippingForm')?.addEventListener('click',()=>{ const f=$('#shippingForm'); f?.reset(); if(f){ f.dataset.logoUrl=''; f.dataset.providerType=''; } $('#shippingId').value=''; $('#shippingFormTitle').textContent='Nuevo envío'; $('#shippingLogoFile').value=''; updateSelectedShippingLogoBox(); refreshShippingPreview(); });
['input','change'].forEach(ev=>$('#shippingForm')?.addEventListener(ev,()=>refreshShippingPreview()));
$('#shippingLogoFile')?.addEventListener('change',()=>{ const file=$('#shippingLogoFile').files[0]; const f=$('#shippingForm'); if(file && f){ f.dataset.logoUrl=URL.createObjectURL(file); updateSelectedShippingLogoBox({name:file.name, carrier_name:f.dataset.providerType||'Archivo temporal'}); } refreshShippingPreview(); });
$('#clearSelectedShippingLogo')?.addEventListener('click',()=>{ const f=$('#shippingForm'); if(f){ f.dataset.logoUrl=''; f.dataset.providerType=''; } $('#shippingLogoFile').value=''; updateSelectedShippingLogoBox(); refreshShippingPreview(); });
$('#newShippingLogoLibraryBtn')?.addEventListener('click',()=>{ resetShippingLogoLibraryForm(); $('#shippingLogoLibraryForm').classList.remove('hidden'); $('#shippingLogoLibraryName').focus(); });
$('#cancelShippingLogoLibraryEdit')?.addEventListener('click',resetShippingLogoLibraryForm);
$('#shippingLogoLibraryForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const id=$('#shippingLogoLibraryId').value;
  const file=$('#shippingLogoLibraryFile').files[0];
  const current=$('#shippingLogoLibraryForm').dataset.currentImageUrl||'';
  const name=$('#shippingLogoLibraryName').value.trim();
  const carrier_name=$('#shippingLogoLibraryCarrier').value.trim();
  try{
    let imageUrl=current;
    if(file){
      const upload=await uploadAsset(file,'shipping/library',`${cleanFileName(name||file.name.replace(/\.[^.]+$/,''))}-${Date.now()}.${(file.name.split('.').pop()||'png')}`);
      imageUrl=upload.url;
    }
    if(!imageUrl) throw new Error('Selecciona una imagen para la miniatura de envío.');
    const fields={name, carrier_name, image_url:imageUrl};
    if(id) await apiPatch('/catalogs/'+id,{table:'shipping_logo_library',fields});
    else await apiPost('/catalogs',{table:'shipping_logo_library',fields});
    toast('success',id?'miniatura de envío actualizada':'miniatura de envío creada');
    resetShippingLogoLibraryForm();
    await load();
  }catch(err){ toast('error',err.message); }
});

load();
refreshPreview();
refreshShippingPreview();
