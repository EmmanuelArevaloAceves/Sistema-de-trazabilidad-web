import { apiGet, apiPost, apiPatch, apiDelete, UPLOAD_BASE } from './api.js';
import { billingProfileForAccount, billingProfileOptions, cifDropdownHtml, downloadCifPdf, shareCifPdf, toggleCifPanel } from './cif-utils.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let accounts=[]; let details=new Map(); let activeAccountId=null; let logoLibrary=[]; let cardLibrary=[]; let billingProfiles=[];
function isActiveAccount(a={}){return a.is_active===undefined||a.is_active===null||Number(a.is_active)===1;}
function activeAccounts(){return accounts.filter(isActiveAccount);}
function norm(v){return String(v||'').trim().toLowerCase();}
function auth(){try{return JSON.parse(localStorage.getItem('AY_AUTH_USER')||'{}')}catch{return {}}}
function hasFinance(){const a=auth(); const p=new Set((a.permissions||[]).map(norm)); const role=norm(a.role); const legacy=!p.size&&(role.includes('admin')||role.includes('dueño')||role.includes('owner')||role.includes('super')); return legacy||p.has('finanzas')||p.has('finance')||p.has('finance_accounts')||p.has('finanzas_movil')||p.has('finance_mobile');}
function guardFinance(){if(hasFinance())return true; $('#financeApp')?.remove(); $('#financeDenied')?.classList.add('show'); return false;}
function toast(type,msg){const box=$('#toastContainer'); if(!box){alert(msg);return;} const d=document.createElement('div'); d.className=`toast ${type}`; d.textContent=(type==='success'?'Exitosamente: ':type==='error'?'Error: ':'Aviso: ')+msg; box.appendChild(d); setTimeout(()=>d.remove(),3600);}
function esc(v){return String(v??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]||m));}
function money(v){return Number(v||0).toLocaleString('es-MX',{style:'currency',currency:'MXN'});}
const MONTHS_ES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function parseDateParts(v){
  if(!v) return null;
  const s=String(v).trim();
  const m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::\d{2})?)?/);
  if(m) return {y:Number(m[1]), mo:Number(m[2]), d:Number(m[3]), h:m[4]!==undefined?Number(m[4]):null, mi:m[5]!==undefined?Number(m[5]):null};
  const d=new Date(s);
  if(Number.isNaN(d.getTime())) return null;
  return {y:d.getFullYear(), mo:d.getMonth()+1, d:d.getDate(), h:d.getHours(), mi:d.getMinutes()};
}
function formatTimeEs(h,mi){
  if(h===null || h===undefined || mi===null || mi===undefined) return '';
  const suffix=h>=12?'p.m.':'a.m.';
  const hour12=h%12 || 12;
  return `${hour12}:${String(mi).padStart(2,'0')} ${suffix}`;
}
function date(v){
  const p=parseDateParts(v);
  if(!p) return 'Sin fecha';
  return `${p.d} de ${MONTHS_ES[p.mo-1]} del ${p.y}`;
}
function dt(v){
  const p=parseDateParts(v);
  if(!p) return 'Sin fecha';
  const time=formatTimeEs(p.h,p.mi);
  return time ? `${date(v)}, ${time}` : date(v);
}
function inputDateTime(v){ if(!v) return ''; const s=String(v).replace('T',' ').slice(0,16); return s ? s.replace(' ','T') : ''; }

function prevDaySql(dateValue){
  const s=String(dateValue||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d=new Date(s+'T12:00:00');
  d.setDate(d.getDate()-1);
  return d.toISOString().slice(0,10);
}
function defaultAdjustmentCutoff(account={}){
  // Para ajustar el saldo a pagar actual, el corte correcto es el último corte cerrado.
  // Si el ciclo actual inicia el 11, el último corte fue el 10.
  return String(account.last_cutoff_date||account.last_statement_cutoff_date||account.statement_cutoff_date||'').slice(0,10)
    || prevDaySql(account.current_cycle_start)
    || String(account.current_period_end||account.next_cutoff_date||account.current_cycle_end||'').slice(0,10);
}

function img(url){ if(!url) return ''; const s=String(url); if(/^https?:|^data:|^blob:/i.test(s)) return s; return UPLOAD_BASE + (s.startsWith('/')?s:'/'+s); }
function digits(v=''){return String(v||'').replace(/\D/g,'');}
function last4(v=''){const d=digits(v); return d ? d.slice(-4) : '';}
function masked(a={}){const l=a.card_last4||last4(a.account_number); return l?`•••• ${l}`:'••••';}
function detectBrand(value=''){const d=digits(value); if(/^4/.test(d))return'VISA'; const two=Number(d.slice(0,2)), four=Number(d.slice(0,4)); if((two>=51&&two<=55)||(four>=2221&&four<=2720))return'MASTERCARD'; if(/^3[47]/.test(d))return'AMEX'; return d.length>=12?'TARJETA':'CUENTA';}
function cleanFileName(v='archivo'){return String(v||'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w\s-]/g,'').trim().replace(/\s+/g,'-')||'archivo';}
async function uploadFile(file, folder){ if(!file)return''; const fd=new FormData(); fd.append('file',file); fd.append('folder',folder); fd.append('filename',`${cleanFileName(file.name.replace(/\.[^.]+$/,''))}-${Date.now()}.${file.name.split('.').pop()||'png'}`); const res=await apiPost('/assets/upload',fd,true); return res.data?.url||''; }
function setModal(id,open=true){$('#'+id)?.classList.toggle('open',open);}

function ensureAdjustmentModal(){
  if($('#adjustmentForm')) return;
  const wrap=document.createElement('div');
  wrap.className='finance-modal';
  wrap.id='adjustmentModal';
  wrap.innerHTML=`<div class="finance-modal-card">
    <div class="modal-head"><h3 id="adjustmentModalTitle">Agregar ajuste de corte</h3><button class="btn dark" data-close-modal="adjustmentModal" type="button">Cerrar</button></div>
    <form id="adjustmentForm" class="clean-form">
      <input type="hidden" name="payment_account_id">
      <div class="finance-form-grid">
        <label>Nombre<input name="name" placeholder="Ajuste AMEX saldo a pagar" required></label>
        <label>Monto<input name="amount" type="number" step="0.01" placeholder="4509.92" required></label>
        <label>Fecha de corte que ajusta<input name="cycle_cutoff_date" type="date" required></label>
        <label>Fecha/hora del ajuste<input name="adjustment_date" type="datetime-local"></label>
        <label class="full">Descripción<textarea name="description" placeholder="Ajuste para cuadrar saldo a pagar del corte..."></textarea></label>
        <label class="nice-check full"><input type="checkbox" name="affects_statement_balance" checked><span>Afecta saldo al corte / pago para no generar intereses</span></label>
        <label class="nice-check full"><input type="checkbox" name="affects_current_balance"><span>Afecta saldo actual también</span></label>
        <label class="full">Tipo<select name="adjustment_type"><option value="statement_only">Solo corte / saldo a pagar</option><option value="current_and_statement">Corte y saldo actual</option><option value="manual">Manual</option></select></label>
        <p class="muted full">Para AMEX normalmente usa: afecta saldo al corte = Sí, afecta saldo actual = No.</p>
        <div class="form-actions-inline"><button class="btn green" type="submit">Guardar ajuste</button></div>
      </div>
    </form>
  </div>`;
  document.body.appendChild(wrap);
  wrap.querySelector('[data-close-modal]')?.addEventListener('click',()=>setModal('adjustmentModal',false));
  wrap.querySelector('#adjustmentForm')?.addEventListener('submit',saveAdjustment);
}

function thumb(url,label='') { return url ? `<img src="${img(url)}" alt="${esc(label)}">` : `<span>${esc((label||'AY').slice(0,2).toUpperCase())}</span>`; }
function getLogoUrl(row={}){ return row.image_url || row.logo_url || row.url || ''; }
function getCardLibraryUrl(row={}){ return row.image_url || row.card_image_url || row.logo_url || row.url || ''; }
function accountOptions(excludeId=null){return activeAccounts().filter(a=>String(a.id)!==String(excludeId||'')).map(a=>`<option value="${a.id}">${esc(a.name)} · ${esc(masked(a))}</option>`).join('');}

function accountOptionsAll(){return activeAccounts().map(a=>`<option value="${a.id}">${esc(a.name)} · ${esc(masked(a))}</option>`).join('');}
function fillFinanceBillingSelect(selected=''){ const sel=$('#financeBillingProfileSelect'); if(sel) sel.innerHTML=billingProfileOptions(billingProfiles, selected); }
function financeFormAccount(){ const f=$('#financeAccountForm'); if(!f) return {}; return Object.fromEntries(new FormData(f).entries()); }
function renderFinanceCifBox(account=financeFormAccount()){ const box=$('#financeAccountCifBox'); if(!box) return; const profile=billingProfileForAccount(account,billingProfiles); box.innerHTML=cifDropdownHtml(account,profile,'finance-form-cif','btn small'); bindCifActions(box); }
function findCifAccount(btn){ const id=btn.dataset.downloadCif || btn.dataset.sendCif || ''; return accounts.find(a=>String(a.id)===String(id)) || financeFormAccount(); }
function findCifProfile(btn,account){ const id=btn.dataset.profileId || account.billing_profile_id || ''; return billingProfiles.find(p=>String(p.id)===String(id)) || null; }
function bindCifActions(root=document){ root.querySelectorAll('[data-toggle-cif]').forEach(btn=>btn.onclick=e=>{e.stopPropagation(); toggleCifPanel(btn);}); root.querySelectorAll('[data-download-cif]').forEach(btn=>btn.onclick=e=>{e.stopPropagation(); const account=findCifAccount(btn), profile=findCifProfile(btn,account); if(!profile)return toast('warn','Liga un RFC a esta cuenta primero.'); try{downloadCifPdf(profile,account);}catch(err){toast('error',err.message||'No se pudo descargar el CIF');}}); root.querySelectorAll('[data-send-cif]').forEach(btn=>btn.onclick=async e=>{e.stopPropagation(); const account=findCifAccount(btn), profile=findCifProfile(btn,account); if(!profile)return toast('warn','Liga un RFC a esta cuenta primero.'); try{const result=await shareCifPdf(profile,account); toast('success',result.shared?'CIF enviado':'CIF descargado para adjuntar');}catch(err){toast('error',err.message||'No se pudo enviar el CIF');}}); }
function dateOnly(v){ return String(v||'').slice(0,10); }
function inDateRange(value, from, to){
  const d=dateOnly(value);
  if(from && (!d || d < from)) return false;
  if(to && (!d || d > to)) return false;
  return true;
}
function filterValue(id){ return document.getElementById(id)?.value || ''; }
function movementFiltersHtml(prefix, includeInvoice=false){
  return `<div class="finance-filter-box">
    <div class="finance-filter-grid">
      <label>Tarjeta / cuenta<select id="${prefix}Account"><option value="">Todas las cuentas</option>${accountOptionsAll()}</select></label>
      <label>Periodo movimiento desde<input id="${prefix}DateFrom" type="date"></label>
      <label>Periodo movimiento hasta<input id="${prefix}DateTo" type="date"></label>
      <label>Creado desde<input id="${prefix}CreatedFrom" type="date"></label>
      <label>Creado hasta<input id="${prefix}CreatedTo" type="date"></label>
      ${includeInvoice?`<label>Facturación<select id="${prefix}Invoice"><option value="">Todos</option><option value="1">Facturado</option><option value="0">No facturado</option></select></label>`:''}
    </div>
    <div class="form-actions-inline finance-filter-actions">
      <button class="btn small" type="button" id="${prefix}Apply">Aplicar filtros</button>
      <button class="btn small dark" type="button" id="${prefix}Clear">Limpiar</button>
    </div>
  </div>`;
}
function bindFilterButtons(prefix, renderFn){
  document.getElementById(`${prefix}Apply`)?.addEventListener('click',()=>renderFn());
  document.getElementById(`${prefix}Clear`)?.addEventListener('click',()=>{
    [`${prefix}Account`,`${prefix}DateFrom`,`${prefix}DateTo`,`${prefix}CreatedFrom`,`${prefix}CreatedTo`,`${prefix}Invoice`].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
    renderFn();
  });
}
function restoreFilters(prefix, previous={}){
  Object.entries(previous).forEach(([k,v])=>{ const el=document.getElementById(`${prefix}${k}`); if(el) el.value=v||''; });
}
function collectFilters(prefix){
  return {
    Account: filterValue(`${prefix}Account`),
    DateFrom: filterValue(`${prefix}DateFrom`),
    DateTo: filterValue(`${prefix}DateTo`),
    CreatedFrom: filterValue(`${prefix}CreatedFrom`),
    CreatedTo: filterValue(`${prefix}CreatedTo`),
    Invoice: filterValue(`${prefix}Invoice`)
  };
}

function transferLabel(r={}){ if(r.transfer_to_account_name) return `Transferencia a ${r.transfer_to_account_name}${r.transfer_to_account_last4?` · •••• ${r.transfer_to_account_last4}`:''}`; if(r.transfer_from_account_name) return `Transferencia desde ${r.transfer_from_account_name}${r.transfer_from_account_last4?` · •••• ${r.transfer_from_account_last4}`:''}`; return ''; }
function tableEmpty(msg='Sin registros.'){return `<div class="empty-state">${esc(msg)}</div>`;}
function switchTab(tab){$$('.finance-tab').forEach(b=>b.classList.toggle('active',b.dataset.financeTab===tab)); $$('.finance-section').forEach(s=>s.classList.toggle('active',s.id===`tab-${tab}`));}

function placeholderLetters(name=''){ const clean=String(name||'').trim().toUpperCase(); return (clean.match(/[A-Z0-9]/g)||[]).slice(0,3).join('')||'AY'; }
function updateSelectedFinanceLogoBox(row=null){ const box=$('#selectedFinanceLogoBox'), imgEl=$('#selectedFinanceLogoImg'), title=$('#selectedFinanceLogoTitle'), meta=$('#selectedFinanceLogoMeta'); const current=$('#financeAccountForm')?.logo_url||''; if(!box)return; if(!current){ box.classList.add('hidden'); if(imgEl) imgEl.removeAttribute('src'); return; } const match=row||logoLibrary.find(x=>img(getLogoUrl(x))===img(current)); box.classList.remove('hidden'); if(imgEl) imgEl.src=img(current); if(title) title.textContent=match?.name ? `Miniatura: ${match.name}` : 'Miniatura seleccionada'; if(meta) meta.textContent=match?.bank_name ? `Banco: ${match.bank_name}` : 'Se usará en esta cuenta.'; }
function updateSelectedFinanceCardBox(row=null){ const box=$('#selectedFinanceCardBox'), imgEl=$('#selectedFinanceCardImg'), title=$('#selectedFinanceCardTitle'), meta=$('#selectedFinanceCardMeta'); const current=$('#financeAccountForm')?.card_image_url||''; if(!box)return; if(!current){ box.classList.add('hidden'); if(imgEl) imgEl.removeAttribute('src'); return; } const match=row||cardLibrary.find(x=>img(getCardLibraryUrl(x))===img(current)); box.classList.remove('hidden'); if(imgEl) imgEl.src=img(current); if(title) title.textContent=match?.name ? `Tarjeta: ${match.name}` : 'Tarjeta seleccionada'; if(meta) meta.textContent=match?.brand_name ? `Marca: ${match.brand_name}` : 'Se usará en el desplegable visual.'; }
function selectFinanceLogo(row){ const url=getLogoUrl(row); if(!url) return toast('error','Esta miniatura no tiene imagen.'); const f=$('#financeAccountForm'); if(!f) return; f.logo_url=img(url); const input=$('#financeLogoFile'); if(input) input.value=''; $('#financeLogoPreview').src=img(url); $('#financeLogoPreview').style.display='block'; updateSelectedFinanceLogoBox(row); setModal('logoLibraryModal',false); }
function selectFinanceCard(row){ const url=getCardLibraryUrl(row); if(!url) return toast('error','Esta miniatura de tarjeta no tiene imagen.'); const f=$('#financeAccountForm'); if(!f) return; f.card_image_url=img(url); const input=$('#financeCardFile'); if(input) input.value=''; $('#financeCardPreview').src=img(url); $('#financeCardPreview').style.display='block'; updateSelectedFinanceCardBox(row); setModal('cardLibraryModal',false); }
function renderFinanceLogoLibrary(){ const box=$('#financeLogoLibraryRows'); if(!box) return; box.innerHTML=(logoLibrary||[]).map(row=>{ const url=getLogoUrl(row); return `<div class="library-item"><button class="library-pick" data-pick-finance-logo="${esc(row.id)}" type="button"><div class="library-preview">${url?`<img src="${img(url)}" alt="${esc(row.name||'Miniatura')}">`:`<span>${esc(placeholderLetters(row.name))}</span>`}</div><b>${esc(row.name||'Miniatura')}</b><small>${esc(row.bank_name||'Sin banco')}</small></button><div class="library-item-actions"><button class="btn small" type="button" data-edit-finance-logo="${esc(row.id)}">✏️ Editar</button><button class="btn small red" type="button" data-delete-finance-logo="${esc(row.id)}">🗑️ Borrar</button></div></div>`; }).join('') || tableEmpty('No hay miniaturas de cuentas registradas.'); $$('[data-pick-finance-logo]').forEach(btn=>btn.onclick=()=>{ const row=logoLibrary.find(x=>Number(x.id)===Number(btn.dataset.pickFinanceLogo)); if(row) selectFinanceLogo(row); }); $$('[data-edit-finance-logo]').forEach(btn=>btn.onclick=()=>{ const row=logoLibrary.find(x=>Number(x.id)===Number(btn.dataset.editFinanceLogo)); if(!row) return; $('#financeLogoLibraryId').value=row.id||''; $('#financeLogoLibraryName').value=row.name||''; $('#financeLogoLibraryBank').value=row.bank_name||''; $('#financeLogoLibraryFile').value=''; $('#financeLogoLibraryForm').dataset.currentImageUrl=getLogoUrl(row)||''; }); $$('[data-delete-finance-logo]').forEach(btn=>btn.onclick=async()=>{ if(!confirm('¿Borrar esta miniatura de cuenta?')) return; try{ await apiDelete('/catalogs/'+btn.dataset.deleteFinanceLogo,{table:'account_logo_library'}); toast('success','miniatura borrada'); await refreshCatalogLibraries(); renderFinanceLogoLibrary(); updateSelectedFinanceLogoBox(); }catch(err){ toast('error',err.message); } }); }
function renderFinanceCardLibrary(){ const box=$('#financeCardLibraryRows'); if(!box) return; box.innerHTML=(cardLibrary||[]).map(row=>{ const url=getCardLibraryUrl(row); return `<div class="library-item"><button class="library-pick" data-pick-finance-card="${esc(row.id)}" type="button"><div class="library-preview">${url?`<img src="${img(url)}" alt="${esc(row.name||'Tarjeta')}">`:`<span>${esc(placeholderLetters(row.name))}</span>`}</div><b>${esc(row.name||'Tarjeta')}</b><small>${esc(row.brand_name||'Sin marca')}</small></button><div class="library-item-actions"><button class="btn small" type="button" data-edit-finance-card="${esc(row.id)}">✏️ Editar</button><button class="btn small red" type="button" data-delete-finance-card="${esc(row.id)}">🗑️ Borrar</button></div></div>`; }).join('') || tableEmpty('No hay miniaturas de tarjetas registradas.'); $$('[data-pick-finance-card]').forEach(btn=>btn.onclick=()=>{ const row=cardLibrary.find(x=>Number(x.id)===Number(btn.dataset.pickFinanceCard)); if(row) selectFinanceCard(row); }); $$('[data-edit-finance-card]').forEach(btn=>btn.onclick=()=>{ const row=cardLibrary.find(x=>Number(x.id)===Number(btn.dataset.editFinanceCard)); if(!row) return; $('#financeCardLibraryId').value=row.id||''; $('#financeCardLibraryName').value=row.name||''; $('#financeCardLibraryBrand').value=row.brand_name||''; $('#financeCardLibraryNotes').value=row.notes||''; $('#financeCardLibraryFile').value=''; $('#financeCardLibraryForm').dataset.currentImageUrl=getCardLibraryUrl(row)||''; }); $$('[data-delete-finance-card]').forEach(btn=>btn.onclick=async()=>{ if(!confirm('¿Borrar esta miniatura de tarjeta?')) return; try{ await apiDelete('/catalogs/'+btn.dataset.deleteFinanceCard,{table:'finance_card_library'}); toast('success','miniatura de tarjeta borrada'); await refreshCatalogLibraries(); renderFinanceCardLibrary(); updateSelectedFinanceCardBox(); }catch(err){ toast('error',err.message); } }); }
function resetFinanceLogoLibraryForm(){ $('#financeLogoLibraryForm')?.reset(); $('#financeLogoLibraryId').value=''; $('#financeLogoLibraryForm').dataset.currentImageUrl=''; }
function resetFinanceCardLibraryForm(){ $('#financeCardLibraryForm')?.reset(); $('#financeCardLibraryId').value=''; $('#financeCardLibraryForm').dataset.currentImageUrl=''; }
async function refreshCatalogLibraries(){ const catalogs=(await apiGet('/catalogs')).data||{}; logoLibrary=catalogs.accountLogoLibrary||[]; cardLibrary=catalogs.financeCardLibrary||[]; billingProfiles=catalogs.billingProfiles||[]; fillFinanceBillingSelect($('#financeBillingProfileSelect')?.value || ''); renderFinanceCifBox(); }
function renderSummary(){
  const visible=activeAccounts();
  const debt=visible.reduce((s,a)=>s+Number(a.current_debt||0),0);
  const statement=visible.reduce((s,a)=>s+Number(a.statement_balance||0),0);
  const noInterest=visible.reduce((s,a)=>s+Number(a.no_interest_remaining||0),0);
  const unbilled=visible.reduce((s,a)=>s+Number(a.unbilled_purchases||0),0);
  const paid=visible.reduce((s,a)=>s+Number(a.payments_total||0),0);
  const credit=visible.reduce((s,a)=>s+Number(a.credit_limit||0),0);
  const available=visible.reduce((s,a)=>s+Number(a.available_credit||0),0);
  $('#financeSummary').innerHTML=`<div class="summary-row"><span>Saldo actual / deuda real</span><b>${money(debt)}</b></div><div class="summary-row"><span>Saldo al último corte</span><b>${money(statement)}</b></div><div class="summary-row"><span>Pago para no generar intereses pendiente</span><b>${money(noInterest)}</b></div><div class="summary-row"><span>Compras no facturadas</span><b>${money(unbilled)}</b></div><div class="summary-row"><span>Pagos del ciclo</span><b>${money(paid)}</b></div><div class="summary-row"><span>Crédito total</span><b>${money(credit)}</b></div><div class="summary-row"><span>Crédito disponible estimado</span><b>${money(available)}</b></div><p class="muted">La simulación separa ciclo actual, último corte, fecha límite de pago, pago mínimo, pago para no generar intereses y compras no facturadas.</p>`;
}
function statusLabel(s){return s==='paid'?'Pagado':s==='overdue'?'Vencido':s==='cut'?'Cortado':'Abierto';}
function renderAccounts(){const box=$('#financeAccounts'); box.innerHTML=activeAccounts().map(a=>`<div class="finance-card ${Number(a.id)===Number(activeAccountId)?'open':''}" data-account-card="${a.id}"><div class="finance-card-head" data-toggle-account="${a.id}"><div class="finance-thumb-stack"><div class="finance-thumb logo-img">${thumb(a.logo_url,a.bank_name||a.name)}</div><div class="finance-thumb card-img">${thumb(a.card_image_url||a.render_image_url,a.name)}</div></div><div class="finance-title"><b>${esc(a.name)}</b><small>${esc(a.bank_name||'Sin banco')} · ${esc(masked(a))}</small><small>${a.is_credit?'Crédito':'Débito / cuenta'}${a.is_credit?` · corte día ${a.cutoff_day||'--'} · pago +${a.payment_grace_days||20} días`:''}</small></div><div class="finance-total"><small>${a.is_credit?'Saldo actual':'Saldo actual'}</small><b>${money(a.current_balance ?? a.current_debt ?? 0)}</b><small>${a.is_credit?`Sin intereses: ${money(a.no_interest_remaining||0)}`:''}</small></div></div><div class="finance-expanded" id="financeExpanded${a.id}"><div class="empty-state">Cargando detalle...</div></div></div>`).join('') || tableEmpty('No hay payment_accounts activas. Activa una cuenta en Crear / editar tarjetas o crea una nueva.'); $$('[data-toggle-account]').forEach(el=>el.onclick=()=>toggleAccount(el.dataset.toggleAccount));}
async function ensureDetail(id){if(details.has(Number(id)))return details.get(Number(id)); const data=(await apiGet(`/finance/accounts/${id}`)).data; details.set(Number(id),data); return data;}
async function toggleAccount(id){const was=Number(activeAccountId)===Number(id); activeAccountId=was?null:Number(id); renderAccounts(); if(!was) await loadDetail(id);}
function cycleTable(cycles=[]){if(!cycles.length)return '<p class="muted">Sin ciclos todavía.</p>'; const rows=[...cycles].reverse().slice(0,8); return `<table class="finance-table"><thead><tr><th>Ciclo</th><th>Corte</th><th>Pago límite</th><th>Compras</th><th>Fijos</th><th>Saldo al corte</th><th>Pago mínimo</th><th>Sin intereses pendiente</th><th>Estado</th></tr></thead><tbody>${rows.map(c=>`<tr><td>${date(c.cycle_start)} → ${date(c.cycle_end)}</td><td>${date(c.cutoff_date)}</td><td>${date(c.payment_due_date)}</td><td>${money(c.purchases_total)}</td><td>${money(c.fixed_expenses_total)}</td><td>${money(c.statement_balance)}</td><td>${money(c.minimum_payment)}</td><td>${money(c.no_interest_remaining)}</td><td><span class="invoice-badge ${c.status==='overdue'?'no':''}">${statusLabel(c.status)}</span></td></tr>`).join('')}</tbody></table>`;}
async function loadDetail(id){try{const data=await ensureDetail(id); const a=data.account, expenses=data.expenses||[], fixed=data.fixedExpenses||[], payments=data.payments||[], adjustments=data.adjustments||[], cycles=data.cycles||[]; const el=$(`#financeExpanded${id}`); if(!el)return; const bg=a.card_image_url?` style="background-image:url('${img(a.card_image_url)}')"`:''; el.innerHTML=`<div class="finance-card-visual ${a.card_image_url?'has-img':''}"${bg}><h3>${esc(a.name)}</h3><p>${esc(a.bank_name||'Sin banco')} · ${esc(masked(a))}</p><p class="finance-big">${a.is_credit?'Saldo actual':'Saldo disponible'}: ${money(a.current_balance ?? a.current_debt)}</p>${a.is_credit?`<p>Saldo al último corte: ${money(a.statement_balance||0)}</p><p>Pago para no generar intereses pendiente: ${money(a.no_interest_remaining||0)}</p><p>Ajustes al corte: ${money(a.statement_adjustments_total||0)}</p><p>Crédito disponible: ${money(a.available_credit)}</p>`:`<p>Ingresos registrados: ${money(a.payments_total||0)}</p><p>Egresos registrados: ${money(a.total_spent||0)}</p><p>Saldo = ingresos - egresos</p>`}</div><div class="finance-metrics"><div class="finance-metric"><small>Ciclo actual</small><b>${date(a.current_cycle_start)} → ${date(a.current_cycle_end)}</b></div><div class="finance-metric"><small>Próximo corte</small><b>${date(a.next_cutoff_date||a.current_cycle_end)}</b></div><div class="finance-metric"><small>Fecha límite pago</small><b>${date(a.payment_due_date_real||a.current_cycle_due_date)}</b></div><div class="finance-metric"><small>Pago mínimo</small><b>${money(a.minimum_payment||0)}</b></div><div class="finance-metric"><small>Compras no facturadas</small><b>${money(a.unbilled_purchases||0)}</b></div><div class="finance-metric"><small>Estado último corte</small><b>${statusLabel(a.credit_status)}</b></div></div><div class="form-actions-inline"><button class="btn" type="button" data-edit-account="${a.id}">✏️ Editar cuenta</button><button class="btn green" type="button" data-add-expense="${a.id}">+ Gasto</button><button class="btn" type="button" data-add-fixed="${a.id}">+ Gasto fijo</button><button class="btn" type="button" data-add-payment="${a.id}">+ Pago</button><button class="btn" type="button" data-add-adjustment="${a.id}">+ Ajuste corte</button><button class="btn" type="button" data-refresh-cycles="${a.id}">↻ Recalcular ciclos</button></div><div class="finance-panel open"><div class="finance-panel-head" data-panel-toggle><b>Simulación de tarjeta por ciclos reales</b><span>${cycles.length} ciclos</span></div><div class="finance-panel-body">${cycleTable(cycles)}</div></div><div class="finance-panel open"><div class="finance-panel-head" data-panel-toggle><b>Desglosar gastos variables</b><span>${expenses.length} registros</span></div><div class="finance-panel-body">${expenseTable(expenses,'variable')}</div></div><div class="finance-panel open"><div class="finance-panel-head" data-panel-toggle><b>Gastos fijos mensuales</b><span>${fixed.length} registros</span></div><div class="finance-panel-body">${expenseTable(fixed,'fixed')}</div></div><div class="finance-panel open"><div class="finance-panel-head" data-panel-toggle><b>Pagos realizados</b><span>${payments.length} registros</span></div><div class="finance-panel-body">${paymentTable(payments)}</div></div><div class="finance-panel open"><div class="finance-panel-head" data-panel-toggle><b>Ajustes de corte</b><span>${adjustments.length} registros</span></div><div class="finance-panel-body">${adjustmentTable(adjustments)}</div></div><div class="finance-panel open"><div class="finance-panel-head"><b>Agregar rápido desde esta tarjeta</b><button class="finance-plus" type="button" data-add-expense="${a.id}">+</button></div><div class="finance-panel-body" style="display:block"><p class="muted">El gasto se asociará automáticamente a <b>${esc(a.name)}</b> y se colocará en el ciclo que corresponda por fecha.</p></div></div>`; bindDetailActions(el,a);}catch(e){toast('error',e.message)}}
function bindDetailActions(el,a){const actions=el.querySelector('.form-actions-inline'); if(actions&&!el.querySelector('[data-cif-scope^="finance-detail-"]')){actions.insertAdjacentHTML('afterend',cifDropdownHtml(a,billingProfileForAccount(a,billingProfiles),`finance-detail-${a.id}`,'btn'));} bindCifActions(el); el.querySelectorAll('[data-panel-toggle]').forEach(h=>h.onclick=()=>h.closest('.finance-panel').classList.toggle('open')); el.querySelectorAll('[data-add-expense]').forEach(b=>b.onclick=()=>openExpenseModal(a.id,'variable')); el.querySelectorAll('[data-add-fixed]').forEach(b=>b.onclick=()=>openExpenseModal(a.id,'fixed')); el.querySelectorAll('[data-add-payment]').forEach(b=>b.onclick=()=>openPaymentModal(a.id)); el.querySelectorAll('[data-add-adjustment]').forEach(b=>b.onclick=()=>openAdjustmentModal(a.id)); el.querySelectorAll('[data-edit-account]').forEach(b=>b.onclick=()=>openAccountModal(a)); el.querySelectorAll('[data-delete-expense]').forEach(b=>b.onclick=()=>removeItem('expense',b.dataset.deleteExpense,a.id)); el.querySelectorAll('[data-delete-fixed]').forEach(b=>b.onclick=()=>removeItem('fixed',b.dataset.deleteFixed,a.id)); el.querySelectorAll('[data-delete-payment]').forEach(b=>b.onclick=()=>removeItem('payment',b.dataset.deletePayment,a.id)); el.querySelectorAll('[data-delete-adjustment]').forEach(b=>b.onclick=()=>removeItem('adjustment',b.dataset.deleteAdjustment,a.id)); el.querySelectorAll('[data-edit-adjustment]').forEach(b=>{ b.onclick=async()=>{ const d=await ensureDetail(a.id); const found=(d.adjustments||[]).find(x=>String(x.id)===String(b.dataset.editAdjustment)); if(found) openAdjustmentModal(a.id, found); }; }); el.querySelectorAll('[data-refresh-cycles]').forEach(b=>b.onclick=async()=>{try{await apiPost(`/finance/accounts/${a.id}/refresh-cycles`,{}); toast('success','ciclos recalculados'); await reloadAfterMutation(a.id);}catch(e){toast('error',e.message)}});}
function expenseTable(rows,kind){if(!rows.length)return '<p class="muted">Sin registros.</p>'; return `<table class="finance-table"><thead><tr><th>Nombre</th><th>Descripción</th><th>Monto</th><th>Facturado</th><th>${kind==='fixed'?'Día':'Fecha'}</th><th>Movimiento</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.description||'')}</td><td>${money(r.amount)}</td><td><span class="invoice-badge ${r.is_invoiced?'':'no'}">${r.is_invoiced?'Facturado':'No facturado'}</span></td><td>${kind==='fixed'?(r.day_of_month?`Día ${r.day_of_month}`:'Cada mes'):dt(r.expense_date)}</td><td>${transferLabel(r)||esc(r.expense_type||'gasto')}</td><td><button class="btn small red" type="button" ${kind==='fixed'?`data-delete-fixed="${r.id}"`:`data-delete-expense="${r.id}"`}>Borrar</button></td></tr>`).join('')}</tbody></table>`;}
function paymentTable(rows){if(!rows.length)return '<p class="muted">Sin pagos.</p>'; return `<table class="finance-table"><thead><tr><th>Nombre</th><th>Monto</th><th>Fecha</th><th>Método</th><th>Tipo</th><th>Descripción</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.name)}</b></td><td>${money(r.amount)}</td><td>${dt(r.payment_date)}</td><td>${esc(r.payment_method||'')}</td><td>${esc(r.payment_kind||'ordinary')}</td><td>${esc(r.description||'')}</td><td><button class="btn small red" type="button" data-delete-payment="${r.id}">Borrar</button></td></tr>`).join('')}</tbody></table>`;}
function adjustmentTable(rows){if(!rows.length)return '<p class="muted">Sin ajustes de corte.</p>'; return `<table class="finance-table"><thead><tr><th>Nombre</th><th>Monto</th><th>Corte</th><th>Actual</th><th>Saldo actual</th><th>Descripción</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.name)}</b></td><td>${money(r.amount)}</td><td>${date(r.cycle_cutoff_date)}</td><td>${r.affects_statement_balance?'Sí':'No'}</td><td>${r.affects_current_balance?'Sí':'No'}</td><td>${esc(r.description||'')}</td><td><button class="btn small" type="button" data-edit-adjustment="${r.id}">Editar</button> <button class="btn small red" type="button" data-delete-adjustment="${r.id}">Borrar</button></td></tr>`).join('')}</tbody></table>`;}

async function renderTables(){renderAccountsTable(); await renderExpensesScreen(); await renderPaymentsScreen(); await renderAdjustmentsScreen(); renderStats(); await renderSimulationScreen();}
function renderAccountsTable(){const box=$('#accountsTableBox'); if(!accounts.length){box.innerHTML=tableEmpty('Sin tarjetas.');return;} box.innerHTML=`<table class="finance-table"><thead><tr><th>Activa</th><th>Cuenta</th><th>Banco</th><th>Tipo</th><th>Ciclo actual</th><th>Corte/pago</th><th>Crédito</th><th></th></tr></thead><tbody>${accounts.map(a=>`<tr class="${isActiveAccount(a)?'':'finance-row-inactive'}"><td><label class="apple-switch" title="${isActiveAccount(a)?'Activa':'Inactiva'}"><input type="checkbox" data-toggle-active-account="${a.id}" ${isActiveAccount(a)?'checked':''}><span></span></label></td><td><div class="finance-thumb-stack"><div class="finance-thumb">${thumb(a.logo_url,a.name)}</div><div class="finance-thumb card-img">${thumb(a.card_image_url,a.name)}</div></div><b>${esc(a.name)}</b><br><small>${esc(masked(a))}</small><br><small class="${isActiveAccount(a)?'active-text':'inactive-text'}">${isActiveAccount(a)?'Visible en Finanzas':'Oculta del resumen, gastos, pagos y estadísticas'}</small></td><td>${esc(a.bank_name||'')}</td><td>${a.is_credit?'Crédito':'Débito'}</td><td>${date(a.current_cycle_start)} → ${date(a.current_cycle_end)}</td><td>${date(a.next_cutoff_date||a.current_cycle_end)} / ${date(a.payment_due_date_real||a.current_cycle_due_date)}</td><td>${a.is_credit?`${money(a.credit_limit)}<br><small>Disp. ${money(a.available_credit)}</small>`:'No aplica'}</td><td><button class="btn small" data-edit-account-table="${a.id}">Editar</button></td></tr>`).join('')}</tbody></table>`; box.querySelectorAll('[data-edit-account-table]').forEach(b=>b.onclick=()=>openAccountModal(accounts.find(a=>Number(a.id)===Number(b.dataset.editAccountTable)))); box.querySelectorAll('[data-toggle-active-account]').forEach(ch=>ch.onchange=()=>toggleAccountActive(ch.dataset.toggleActiveAccount,ch.checked));}
async function renderExpensesScreen(){
  const prev = collectFilters('expenseFilter');
  const rows=[];
  for(const a of accounts){
    const d=await ensureDetail(a.id);
    (d.expenses||[]).forEach(r=>rows.push({...r, account:a.name, kind:'Variable', kindKey:'variable', payment_account_id:r.payment_account_id||a.id, movement_date:r.expense_date, created_at:r.created_at}));
    (d.fixedExpenses||[]).forEach(r=>rows.push({...r, account:a.name, kind:'Fijo', kindKey:'fixed', payment_account_id:r.payment_account_id||a.id, movement_date:r.starts_on || r.created_at, created_at:r.created_at}));
  }
  const filtered=rows.filter(r=>{
    if(prev.Account && String(r.payment_account_id)!==String(prev.Account)) return false;
    if(prev.Invoice!=='' && String(Number(r.is_invoiced||0))!==String(prev.Invoice)) return false;
    if(!inDateRange(r.movement_date, prev.DateFrom, prev.DateTo)) return false;
    if(!inDateRange(r.created_at, prev.CreatedFrom, prev.CreatedTo)) return false;
    return true;
  });
  $('#expensesTableBox').innerHTML=`${movementFiltersHtml('expenseFilter',true)}<div class="form-actions-inline"><select id="quickExpenseAccount"><option value="">Selecciona tarjeta...</option>${accountOptions()}</select><button class="btn green" id="quickExpenseBtn" type="button">+ Gasto variable</button><button class="btn" id="quickFixedBtn" type="button">+ Gasto fijo</button></div><p class="muted">Mostrando ${filtered.length} de ${rows.length} registros.</p>`+(filtered.length?`<table class="finance-table"><thead><tr><th>Cuenta</th><th>Tipo</th><th>Nombre</th><th>Monto</th><th>Facturado</th><th>Fecha/día</th><th>Creado</th><th>Movimiento</th><th></th></tr></thead><tbody>${filtered.map(r=>`<tr><td>${esc(r.account)}</td><td>${r.kind}</td><td><b>${esc(r.name)}</b><br><small>${esc(r.description||'')}</small></td><td>${money(r.amount)}</td><td><span class="invoice-badge ${r.is_invoiced?'':'no'}">${r.is_invoiced?'Facturado':'No facturado'}</span></td><td>${r.kind==='Fijo'?(r.day_of_month?`Día ${r.day_of_month}`:'Cada mes'):dt(r.expense_date)}</td><td>${dt(r.created_at)}</td><td>${transferLabel(r)||esc(r.expense_type||'')}</td><td><button class="btn small" type="button" data-edit-expense="${esc(r.id)}" data-expense-kind="${esc(r.kindKey)}" data-account-id="${esc(r.payment_account_id)}">Editar</button></td></tr>`).join('')}</tbody></table>`:tableEmpty('Sin gastos con esos filtros.'));
  restoreFilters('expenseFilter',prev); bindFilterButtons('expenseFilter',renderExpensesScreen);
  $('#quickExpenseBtn')?.addEventListener('click',()=>{const id=$('#quickExpenseAccount').value; if(!id)return toast('warn','Selecciona una tarjeta.'); openExpenseModal(id,'variable');});
  $('#quickFixedBtn')?.addEventListener('click',()=>{const id=$('#quickExpenseAccount').value; if(!id)return toast('warn','Selecciona una tarjeta.'); openExpenseModal(id,'fixed');});
  $$('[data-edit-expense]').forEach(btn=>btn.onclick=async()=>{
    const accountId=btn.dataset.accountId;
    const d=await ensureDetail(accountId);
    const kind=btn.dataset.expenseKind;
    const list=kind==='fixed' ? (d.fixedExpenses||[]) : (d.expenses||[]);
    const record=list.find(x=>String(x.id)===String(btn.dataset.editExpense));
    if(record) openExpenseModal(accountId, kind, record);
  });
}

async function renderPaymentsScreen(){
  const prev = collectFilters('paymentFilter');
  const rows=[];
  for(const a of accounts){
    const d=await ensureDetail(a.id);
    (d.payments||[]).forEach(r=>rows.push({...r, account:a.name, payment_account_id:r.payment_account_id||a.id, movement_date:r.payment_date, created_at:r.created_at}));
  }
  const filtered=rows.filter(r=>{
    if(prev.Account && String(r.payment_account_id)!==String(prev.Account)) return false;
    if(!inDateRange(r.movement_date, prev.DateFrom, prev.DateTo)) return false;
    if(!inDateRange(r.created_at, prev.CreatedFrom, prev.CreatedTo)) return false;
    return true;
  });
  $('#paymentsTableBox').innerHTML=`${movementFiltersHtml('paymentFilter',false)}<div class="form-actions-inline"><select id="quickPaymentAccount"><option value="">Selecciona tarjeta...</option>${accountOptions()}</select><button class="btn green" id="quickPaymentBtn" type="button">+ Registrar pago</button></div><p class="muted">Mostrando ${filtered.length} de ${rows.length} registros.</p>`+(filtered.length?`<table class="finance-table"><thead><tr><th>Cuenta</th><th>Nombre</th><th>Monto</th><th>Fecha</th><th>Creado</th><th>Método/origen</th><th>Tipo</th><th>Descripción</th><th></th></tr></thead><tbody>${filtered.map(r=>`<tr><td>${esc(r.account)}</td><td><b>${esc(r.name)}</b></td><td>${money(r.amount)}</td><td>${dt(r.payment_date)}</td><td>${dt(r.created_at)}</td><td>${transferLabel(r)||esc(r.payment_method||'')}</td><td>${esc(r.payment_kind||'ordinary')}</td><td>${esc(r.description||'')}</td><td><button class="btn small" type="button" data-edit-payment="${esc(r.id)}" data-account-id="${esc(r.payment_account_id)}">Editar</button></td></tr>`).join('')}</tbody></table>`:tableEmpty('Sin pagos con esos filtros.'));
  restoreFilters('paymentFilter',prev); bindFilterButtons('paymentFilter',renderPaymentsScreen);
  $('#quickPaymentBtn')?.addEventListener('click',()=>{const id=$('#quickPaymentAccount').value; if(!id)return toast('warn','Selecciona una tarjeta.'); openPaymentModal(id);});
  $$('[data-edit-payment]').forEach(btn=>btn.onclick=async()=>{
    const accountId=btn.dataset.accountId;
    const d=await ensureDetail(accountId);
    const record=(d.payments||[]).find(x=>String(x.id)===String(btn.dataset.editPayment));
    if(record) openPaymentModal(accountId, record);
  });
}

async function renderAdjustmentsScreen(){
  const prev = collectFilters('adjustmentFilter');
  const rows=[];
  for(const a of accounts){
    const d=await ensureDetail(a.id);
    (d.adjustments||[]).forEach(r=>rows.push({...r, account:a.name, payment_account_id:r.payment_account_id||a.id, movement_date:r.cycle_cutoff_date, created_at:r.created_at}));
  }
  const filtered=rows.filter(r=>{
    if(prev.Account && String(r.payment_account_id)!==String(prev.Account)) return false;
    if(!inDateRange(r.movement_date, prev.DateFrom, prev.DateTo)) return false;
    if(!inDateRange(r.created_at, prev.CreatedFrom, prev.CreatedTo)) return false;
    return true;
  });
  const box=$('#adjustmentsTableBox');
  if(!box) return;
  box.innerHTML=`${movementFiltersHtml('adjustmentFilter',false)}<div class="form-actions-inline"><select id="quickAdjustmentAccount"><option value="">Selecciona tarjeta...</option>${accountOptions()}</select><button class="btn green" id="quickAdjustmentBtn" type="button">+ Ajuste de corte</button></div><p class="muted">Mostrando ${filtered.length} de ${rows.length} registros.</p>`+(filtered.length?`<table class="finance-table"><thead><tr><th>Cuenta</th><th>Nombre</th><th>Monto</th><th>Corte</th><th>Creado</th><th>Afecta corte</th><th>Afecta saldo actual</th><th>Descripción</th><th></th></tr></thead><tbody>${filtered.map(r=>`<tr><td>${esc(r.account)}</td><td><b>${esc(r.name)}</b></td><td>${money(r.amount)}</td><td>${date(r.cycle_cutoff_date)}</td><td>${dt(r.created_at)}</td><td>${r.affects_statement_balance?'Sí':'No'}</td><td>${r.affects_current_balance?'Sí':'No'}</td><td>${esc(r.description||'')}</td><td><button class="btn small" type="button" data-edit-adjustment="${esc(r.id)}" data-account-id="${esc(r.payment_account_id)}">Editar</button></td></tr>`).join('')}</tbody></table>`:tableEmpty('Sin ajustes de corte con esos filtros.'));
  restoreFilters('adjustmentFilter',prev); bindFilterButtons('adjustmentFilter',renderAdjustmentsScreen);
  $('#quickAdjustmentBtn')?.addEventListener('click',()=>{const id=$('#quickAdjustmentAccount').value; if(!id)return toast('warn','Selecciona una tarjeta.'); openAdjustmentModal(id);});
  $$('[data-edit-adjustment]').forEach(btn=>btn.onclick=async()=>{ const accountId=btn.dataset.accountId; const d=await ensureDetail(accountId); const record=(d.adjustments||[]).find(x=>String(x.id)===String(btn.dataset.editAdjustment)); if(record) openAdjustmentModal(accountId, record); });
}

function renderStats(){const visible=activeAccounts(); const debt=visible.reduce((s,a)=>s+Number(a.current_debt||0),0); const statement=visible.reduce((s,a)=>s+Number(a.statement_balance||0),0); const paid=visible.reduce((s,a)=>s+Number(a.payments_total||0),0); const available=visible.reduce((s,a)=>s+Number(a.available_credit||0),0); const noInterest=visible.reduce((s,a)=>s+Number(a.no_interest_remaining||0),0); const top=[...visible].sort((a,b)=>Number(b.current_debt||0)-Number(a.current_debt||0)); $('#financeStats').innerHTML=`<div class="stats-grid"><div class="finance-metric"><small>Saldo actual</small><b>${money(debt)}</b></div><div class="finance-metric"><small>Saldo al corte</small><b>${money(statement)}</b></div><div class="finance-metric"><small>Pago sin intereses pendiente</small><b>${money(noInterest)}</b></div><div class="finance-metric"><small>Pagado ciclo</small><b>${money(paid)}</b></div><div class="finance-metric"><small>Crédito disponible</small><b>${money(available)}</b></div><div class="finance-metric"><small>Créditos</small><b>${visible.filter(a=>a.is_credit).length}</b></div></div><table class="finance-table"><thead><tr><th>Cuenta</th><th>Saldo actual</th><th>Saldo al corte</th><th>Sin intereses pendiente</th><th>Disponible</th><th>Próximo corte</th><th>Pago límite</th></tr></thead><tbody>${top.map(a=>`<tr><td><b>${esc(a.name)}</b><br><small>${esc(masked(a))}</small></td><td>${money(a.current_debt)}</td><td>${money(a.statement_balance)}</td><td>${money(a.no_interest_remaining)}</td><td>${a.is_credit?money(a.available_credit):'No aplica'}</td><td>${date(a.next_cutoff_date||a.current_cycle_end)}</td><td>${date(a.payment_due_date_real||a.current_cycle_due_date)}</td></tr>`).join('')}</tbody></table>`;}
async function renderSimulationScreen(){const box=$('#simulationTableBox'); if(!box)return; const rows=[]; for(const a of activeAccounts().filter(x=>Number(x.is_credit))){const d=await ensureDetail(a.id); (d.cycles||[]).slice(-4).forEach(c=>rows.push({...c, account:a.name, last4:masked(a)}));} box.innerHTML=rows.length?`<table class="finance-table"><thead><tr><th>Tarjeta</th><th>Ciclo</th><th>Corte</th><th>Límite pago</th><th>Compras</th><th>Fijos</th><th>Pagos</th><th>Saldo corte</th><th>Pago mínimo</th><th>Sin intereses pendiente</th><th>Estado</th></tr></thead><tbody>${rows.reverse().map(c=>`<tr><td><b>${esc(c.account)}</b><br><small>${esc(c.last4)}</small></td><td>${date(c.cycle_start)} → ${date(c.cycle_end)}</td><td>${date(c.cutoff_date)}</td><td>${date(c.payment_due_date)}</td><td>${money(c.purchases_total)}</td><td>${money(c.fixed_expenses_total)}</td><td>${money(c.payments_total)}</td><td>${money(c.statement_balance)}</td><td>${money(c.minimum_payment)}</td><td>${money(c.no_interest_remaining)}</td><td><span class="invoice-badge ${c.status==='overdue'?'no':''}">${statusLabel(c.status)}</span></td></tr>`).join('')}</tbody></table>`:tableEmpty('No hay tarjetas de crédito con ciclos simulados.');}
async function toggleAccountActive(id,active){try{const current=accounts.find(a=>Number(a.id)===Number(id)); if(!current)return; await apiPatch(`/finance/accounts/${id}`,{...current,is_active:active?1:0}); toast('success',active?'cuenta activada':'cuenta ocultada'); if(!active&&Number(activeAccountId)===Number(id))activeAccountId=null; await reloadAfterMutation(null);}catch(e){toast('error',e.message); await load(false);}}
function resetAccountForm(){const f=$('#financeAccountForm'); f.reset(); f.classList.remove('is-credit'); f.logo_url=''; f.card_image_url=''; f.querySelector('[name="id"]').value=''; $('#financeLogoPreview').style.display='none'; $('#financeCardPreview').style.display='none'; $('#accountModalTitle').textContent='Nueva payment account'; fillFinanceBillingSelect(''); updateSelectedFinanceLogoBox(); updateSelectedFinanceCardBox(); renderFinanceCifBox();}
function openAccountModal(a=null){resetAccountForm(); const f=$('#financeAccountForm'); if(a){$('#accountModalTitle').textContent='Editar payment account'; Object.keys(a).forEach(k=>{const el=f.querySelector(`[name="${k}"]`); if(!el)return; if(el.type==='checkbox')el.checked=!!Number(a[k]); else el.value=a[k] ? String(a[k]).slice(0, el.type==='date'?10:999) : '';}); f.logo_url=a.logo_url||''; f.card_image_url=a.card_image_url||''; if(a.logo_url){$('#financeLogoPreview').src=img(a.logo_url); $('#financeLogoPreview').style.display='block';} if(a.card_image_url){$('#financeCardPreview').src=img(a.card_image_url); $('#financeCardPreview').style.display='block';} updateSelectedFinanceLogoBox(); updateSelectedFinanceCardBox(); f.classList.toggle('is-credit',!!Number(a.is_credit)); renderFinanceCifBox(a); } setModal('accountModal',true);}
function openExpenseModal(accountId,kind='variable',record=null){
  const f=$('#expenseForm');
  f.reset();
  f.dataset.editId=record?.id||'';
  f.querySelector('[name="payment_account_id"]').value=accountId;
  f.querySelector('[name="kind"]').value=kind;
  const isEdit=!!record;
  const isFixed=kind==='fixed';
  $('#expenseModalTitle').textContent=isEdit ? (isFixed?'Editar gasto fijo mensual':'Editar gasto') : (isFixed?'Agregar gasto fijo mensual':'Agregar gasto');
  const submit=f.querySelector('button[type="submit"]'); if(submit) submit.textContent=isEdit?'Guardar cambios':'Guardar';
  f.querySelector('[name="name"]').value=record?.name||'';
  f.querySelector('[name="amount"]').value=record?.amount ?? '';
  f.querySelector('[name="description"]').value=record?.description||'';
  const invoiceVal=Number(record?.is_invoiced||0) ? '1' : '0';
  const invoiceRadio=f.querySelector(`[name="is_invoiced_radio"][value="${invoiceVal}"]`); if(invoiceRadio) invoiceRadio.checked=true;
  const expenseDate=f.querySelector('[name="expense_date"]'); if(expenseDate) expenseDate.value=isEdit?inputDateTime(record?.expense_date):new Date().toISOString().slice(0,16);
  const day=f.querySelector('[name="day_of_month"]'); if(day) day.value=record?.day_of_month||'';
  const active=f.querySelector('[name="active"]'); if(active) active.checked=record?.active==null?true:!!Number(record.active);
  const transferSelect=$('#expenseTransferTo');
  if(transferSelect){
    transferSelect.disabled=isEdit;
    transferSelect.innerHTML=isEdit?`<option value="">No editable al editar</option>`:`<option value="">No, es gasto normal</option>${accountOptions(accountId)}`;
  }
  $$('.fixed-field').forEach(x=>x.style.display=isFixed?'block':'none');
  $$('.variable-field').forEach(x=>x.style.display=isFixed?'none':'block');
  setModal('expenseModal',true);
}
function openPaymentModal(accountId,record=null){
  const f=$('#paymentForm');
  f.reset();
  f.dataset.editId=record?.id||'';
  f.querySelector('[name="payment_account_id"]').value=accountId;
  $('#paymentModalTitle').textContent=record?'Editar pago':'Agregar pago';
  const submit=f.querySelector('button[type="submit"]'); if(submit) submit.textContent=record?'Guardar cambios':'Guardar pago';
  f.querySelector('[name="name"]').value=record?.name||'Pago a tarjeta';
  f.querySelector('[name="amount"]').value=record?.amount ?? '';
  f.querySelector('[name="payment_date"]').value=record?inputDateTime(record?.payment_date):new Date().toISOString().slice(0,16);
  f.querySelector('[name="payment_method"]').value=record?.payment_method||'';
  f.querySelector('[name="payment_kind"]').value=record?.payment_kind||'ordinary';
  f.querySelector('[name="description"]').value=record?.description||'';
  setModal('paymentModal',true);
}
function openAdjustmentModal(accountId,record=null){
  ensureAdjustmentModal();
  const f=$('#adjustmentForm');
  if(!f){ toast('error','No se encontró el formulario de ajuste de corte. Recarga la página.'); return; }
  f.reset();
  f.dataset.editId=record?.id||'';
  f.querySelector('[name="payment_account_id"]').value=accountId;
  $('#adjustmentModalTitle').textContent=record?'Editar ajuste de corte':'Agregar ajuste de corte';
  const submit=f.querySelector('button[type="submit"]'); if(submit) submit.textContent=record?'Guardar cambios':'Guardar ajuste';
  const acc=accounts.find(a=>String(a.id)===String(accountId));
  f.querySelector('[name="name"]').value=record?.name||'Ajuste de corte';
  f.querySelector('[name="amount"]').value=record?.amount ?? '';
  f.querySelector('[name="cycle_cutoff_date"]').value=record?String(record.cycle_cutoff_date||'').slice(0,10):defaultAdjustmentCutoff(acc);
  f.querySelector('[name="adjustment_date"]').value=record?inputDateTime(record.adjustment_date):'';
  f.querySelector('[name="description"]').value=record?.description||'';
  f.querySelector('[name="affects_statement_balance"]').checked=record?.affects_statement_balance==null?true:!!Number(record.affects_statement_balance);
  f.querySelector('[name="affects_current_balance"]').checked=!!Number(record?.affects_current_balance||0);
  f.querySelector('[name="adjustment_type"]').value=record?.adjustment_type||'statement_only';
  setModal('adjustmentModal',true);
}

async function removeItem(kind,id,accountId){if(!confirm('¿Borrar este registro?'))return; try{const path=kind==='fixed'?`/finance/fixed-expenses/${id}`:kind==='payment'?`/finance/payments/${id}`:kind==='adjustment'?`/finance/cycle-adjustments/${id}`:`/finance/expenses/${id}`; await apiDelete(path); toast('success','registro eliminado'); await reloadAfterMutation(accountId);}catch(e){toast('error',e.message)}}
async function reloadAfterMutation(accountId=null){details.clear(); await load(false); if(accountId){activeAccountId=Number(accountId); renderAccounts(); await loadDetail(accountId);} }
async function load(showToast=true){ try{ await apiGet('/health'); $('#apiStatus').textContent='API conectada'; const [accRes] = await Promise.all([apiGet('/finance/accounts'), refreshCatalogLibraries()]); accounts=accRes.data||[]; renderAccounts(); renderSummary(); await renderTables(); }catch(e){$('#apiStatus').textContent='Error API'; toast('error',e.message);} }
function bindStatic(){ ensureAdjustmentModal(); $$('[data-finance-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.financeTab)); $('#newAccountBtn')?.addEventListener('click',()=>openAccountModal()); $('#reloadBtn')?.addEventListener('click',()=>load()); $$('[data-close-modal]').forEach(b=>b.onclick=()=>setModal(b.dataset.closeModal,false)); $('#clearFinanceAccountForm')?.addEventListener('click',resetAccountForm); $('#financeAccountForm')?.addEventListener('change',e=>{ if(e.target.name==='is_credit') $('#financeAccountForm').classList.toggle('is-credit',e.target.checked); if(e.target.name==='billing_profile_id') renderFinanceCifBox(); }); $('#financeLogoFile')?.addEventListener('change',e=>{const f=e.target.files[0]; if(f){const form=$('#financeAccountForm'); form.logo_url=''; updateSelectedFinanceLogoBox(); $('#financeLogoPreview').src=URL.createObjectURL(f); $('#financeLogoPreview').style.display='block';}}); $('#financeCardFile')?.addEventListener('change',e=>{const f=e.target.files[0]; if(f){const form=$('#financeAccountForm'); form.card_image_url=''; updateSelectedFinanceCardBox(); $('#financeCardPreview').src=URL.createObjectURL(f); $('#financeCardPreview').style.display='block';}}); $('#openFinanceLogoLibraryBtn')?.addEventListener('click',async()=>{ await refreshCatalogLibraries(); renderFinanceLogoLibrary(); setModal('logoLibraryModal',true); }); $('#manageFinanceLogoLibraryBtn')?.addEventListener('click',async()=>{ await refreshCatalogLibraries(); renderFinanceLogoLibrary(); setModal('logoLibraryModal',true); }); $('#openFinanceCardLibraryBtn')?.addEventListener('click',async()=>{ await refreshCatalogLibraries(); renderFinanceCardLibrary(); setModal('cardLibraryModal',true); }); $('#manageFinanceCardLibraryBtn')?.addEventListener('click',async()=>{ await refreshCatalogLibraries(); renderFinanceCardLibrary(); setModal('cardLibraryModal',true); }); $('#clearFinanceLogoLibraryForm')?.addEventListener('click',resetFinanceLogoLibraryForm); $('#clearFinanceCardLibraryForm')?.addEventListener('click',resetFinanceCardLibraryForm); $('#financeLogoLibraryForm')?.addEventListener('submit',saveFinanceLogoLibrary); $('#financeCardLibraryForm')?.addEventListener('submit',saveFinanceCardLibrary); $('#financeAccountForm')?.addEventListener('submit',saveAccount); $('#expenseForm')?.addEventListener('submit',saveExpense); $('#paymentForm')?.addEventListener('submit',savePayment); $('#adjustmentForm')?.addEventListener('submit',saveAdjustment);}
async function saveFinanceLogoLibrary(e){ e.preventDefault(); const id=$('#financeLogoLibraryId').value; const name=$('#financeLogoLibraryName').value.trim(); const bank_name=$('#financeLogoLibraryBank').value.trim(); const file=$('#financeLogoLibraryFile').files[0]; try{ let image_url=$('#financeLogoLibraryForm').dataset.currentImageUrl||''; if(file) image_url=await uploadFile(file,'accounts/library/logos'); if(!image_url) throw new Error('Selecciona una imagen para la miniatura.'); const fields={name,bank_name,image_url}; if(id) await apiPatch('/catalogs/'+id,{table:'account_logo_library',fields}); else await apiPost('/catalogs',{table:'account_logo_library',fields}); toast('success', id?'miniatura actualizada':'miniatura creada'); resetFinanceLogoLibraryForm(); await refreshCatalogLibraries(); renderFinanceLogoLibrary(); }catch(err){ toast('error',err.message); } }
async function saveFinanceCardLibrary(e){ e.preventDefault(); const id=$('#financeCardLibraryId').value; const name=$('#financeCardLibraryName').value.trim(); const brand_name=$('#financeCardLibraryBrand').value.trim(); const notes=$('#financeCardLibraryNotes').value.trim(); const file=$('#financeCardLibraryFile').files[0]; try{ let image_url=$('#financeCardLibraryForm').dataset.currentImageUrl||''; if(file) image_url=await uploadFile(file,'accounts/library/cards'); if(!image_url) throw new Error('Selecciona una imagen para la miniatura de tarjeta.'); const fields={name,brand_name,image_url,notes}; if(id) await apiPatch('/catalogs/'+id,{table:'finance_card_library',fields}); else await apiPost('/catalogs',{table:'finance_card_library',fields}); toast('success', id?'miniatura de tarjeta actualizada':'miniatura de tarjeta creada'); resetFinanceCardLibraryForm(); await refreshCatalogLibraries(); renderFinanceCardLibrary(); }catch(err){ toast('error',err.message); } }
async function saveAccount(e){e.preventDefault(); const f=e.target; try{const data=Object.fromEntries(new FormData(f).entries()); data.is_credit=f.querySelector('[name="is_credit"]').checked?1:0; data.is_active=f.querySelector('[name="is_active"]')?.checked?1:0; data.logo_url=f.logo_url||''; data.card_image_url=f.card_image_url||''; const logo=$('#financeLogoFile').files[0]; const card=$('#financeCardFile').files[0]; if(logo)data.logo_url=await uploadFile(logo,'accounts/finance/logos'); if(card)data.card_image_url=await uploadFile(card,'accounts/finance/cards'); data.card_brand=detectBrand(data.account_number); data.card_last4=last4(data.account_number); if(!data.is_credit){data.credit_limit=0; data.payment_due_date='';} if(data.id) await apiPatch(`/finance/accounts/${data.id}`,data); else await apiPost('/finance/accounts',data); toast('success',data.id?'cuenta actualizada':'cuenta creada'); setModal('accountModal',false); await reloadAfterMutation(data.id||null);}catch(err){toast('error',err.message)}}
async function saveExpense(e){
  e.preventDefault();
  const f=e.target;
  const data=Object.fromEntries(new FormData(f).entries());
  data.is_invoiced=Number(f.querySelector('[name="is_invoiced_radio"]:checked')?.value||0);
  data.active=f.querySelector('[name="active"]')?.checked?1:0;
  const editId=f.dataset.editId||'';
  if(data.kind==='fixed') data.transfer_to_payment_account_id='';
  if(!editId && data.transfer_to_payment_account_id&&String(data.transfer_to_payment_account_id)===String(data.payment_account_id)) return toast('warn','La cuenta destino debe ser diferente a la cuenta origen.');
  try{
    if(editId){
      if(data.kind==='fixed') await apiPatch(`/finance/fixed-expenses/${editId}`,data);
      else await apiPatch(`/finance/expenses/${editId}`,data);
      toast('success','gasto actualizado');
    }else{
      if(data.kind==='fixed') await apiPost('/finance/fixed-expenses',data);
      else await apiPost('/finance/expenses',data);
      toast('success',data.transfer_to_payment_account_id?'transferencia entre cuentas guardada':'gasto guardado');
    }
    f.dataset.editId='';
    setModal('expenseModal',false);
    await reloadAfterMutation(data.payment_account_id);
  }catch(err){toast('error',err.message)}
}
async function savePayment(e){
  e.preventDefault();
  const f=e.target;
  const data=Object.fromEntries(new FormData(f).entries());
  const editId=f.dataset.editId||'';
  try{
    if(editId){ await apiPatch(`/finance/payments/${editId}`,data); toast('success','pago actualizado'); }
    else { await apiPost('/finance/payments',data); toast('success','pago guardado'); }
    f.dataset.editId='';
    setModal('paymentModal',false);
    await reloadAfterMutation(data.payment_account_id);
  }catch(err){toast('error',err.message)}
}

async function saveAdjustment(e){
  e.preventDefault();
  const f=e.target;
  const data=Object.fromEntries(new FormData(f).entries());
  data.affects_statement_balance=f.querySelector('[name="affects_statement_balance"]')?.checked?1:0;
  data.affects_current_balance=f.querySelector('[name="affects_current_balance"]')?.checked?1:0;
  const editId=f.dataset.editId||'';
  try{
    if(editId){ await apiPatch(`/finance/cycle-adjustments/${editId}`,data); toast('success','ajuste actualizado'); }
    else { await apiPost('/finance/cycle-adjustments',data); toast('success','ajuste guardado'); }
    f.dataset.editId='';
    setModal('adjustmentModal',false);
    await reloadAfterMutation(data.payment_account_id);
  }catch(err){toast('error',err.message)}
}
if(guardFinance()){bindStatic(); load();}
