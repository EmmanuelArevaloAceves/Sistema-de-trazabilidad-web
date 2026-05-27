import { apiGet, apiPost, apiPatch, apiDelete } from './api.js';
import { $, $$, phoneShell, wireGlobalSearch, esc, money, safeImg, toast, clearPhoneApiCache, optimizePhoneImages, ensurePhoneBottomFixed } from './phone-common.js';
import { authFromStorage, permissionsFromStorage, isMobileRestricted, mobileNavLinks, shouldShowBottomNav, hasFinanceAccess } from './permission-rules.js';
import { billingProfileForAccount, billingProfileOptions, cifDropdownHtml, downloadCifPdf, shareCifPdf, toggleCifPanel } from './cif-utils.js';

let accounts = [];
let billingProfiles = [];
const details = new Map();
let activeTab = 'resumen';
let activeAccountId = null;
const isActiveAccount = a => a?.is_active === undefined || a?.is_active === null || Number(a.is_active) === 1;
const activeAccounts = () => accounts.filter(isActiveAccount);

const financePermSet = () => permissionsFromStorage();
function mobileNavState(){
  const p = permissionsFromStorage();
  return { p, selected: mobileNavLinks(p, authFromStorage()), restricted: isMobileRestricted(p) };
}
const hasFinanceMobileOnly = () => {
  const s = mobileNavState();
  return s.restricted && s.selected.some(m => m.page.startsWith('phone-finanzas.html'));
};
const hasFinance = () => hasFinanceAccess(permissionsFromStorage(), authFromStorage());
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
  if(!p) return 'N/A';
  return `${p.d} de ${MONTHS_ES[p.mo-1]} del ${p.y}`;
}

function prevDaySql(dateValue){
  const s=String(dateValue||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d=new Date(s+'T12:00:00');
  d.setDate(d.getDate()-1);
  return d.toISOString().slice(0,10);
}
function defaultAdjustmentCutoff(account={}){
  return String(account.last_cutoff_date||account.last_statement_cutoff_date||account.statement_cutoff_date||'').slice(0,10)
    || prevDaySql(account.current_cycle_start)
    || String(account.current_period_end||account.next_cutoff_date||account.current_cycle_end||'').slice(0,10);
}

function dt(v){
  const p=parseDateParts(v);
  if(!p) return 'N/A';
  const time=formatTimeEs(p.h,p.mi);
  return time ? `${date(v)}, ${time}` : date(v);
}
const num = v => Number(v || 0);
const img = v => safeImg(v || '');
const mask = a => a.card_last4 || (a.account_number ? String(a.account_number).replace(/\D/g, '').slice(-4) : '');
const masked = a => mask(a) ? `•••• ${mask(a)}` : 'Sin últimos 4';
const brand = n => { const s = String(n || '').replace(/\D/g, ''); if(/^3[47]/.test(s)) return 'AMEX'; if(/^4/.test(s)) return 'VISA'; if(/^5[1-5]/.test(s)||/^2[2-7]/.test(s)) return 'MASTERCARD'; return ''; };
const cleanName = s => String(s || 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/-+/g,'-').slice(0,80);
const last4 = s => String(s || '').replace(/\D/g,'').slice(-4);

function uploadFile(file, folder){
  if(!file) return Promise.resolve('');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  fd.append('filename', `${cleanName(file.name.replace(/\.[^.]+$/,''))}-${Date.now()}.${file.name.split('.').pop() || 'png'}`);
  return apiPost('/assets/upload', fd, true).then(r => r.data?.url || '');
}
function accountOptions(exclude=''){
  return activeAccounts().filter(a => String(a.id) !== String(exclude)).map(a => `<option value="${esc(a.id)}">${esc(a.name)} · ${esc(masked(a))}</option>`).join('');
}
function fillPhoneBillingSelect(selected=''){
  const sel = $('#phoneBillingProfileSelect');
  if(sel) sel.innerHTML = billingProfileOptions(billingProfiles, selected);
}
function phoneFormAccount(){
  const f = $('#phoneAccountForm');
  return f ? Object.fromEntries(new FormData(f).entries()) : {};
}
function renderPhoneCifBox(account=phoneFormAccount()){
  const box = $('#phoneAccountCifBox');
  if(!box) return;
  const profile = billingProfileForAccount(account, billingProfiles);
  box.innerHTML = cifDropdownHtml(account, profile, 'phone-form-cif', 'phone-finance-btn ghost');
  bindCifActions(box);
}
function findCifAccount(btn){
  const id = btn.dataset.downloadCif || btn.dataset.sendCif || '';
  return accounts.find(a => String(a.id) === String(id)) || phoneFormAccount();
}
function findCifProfile(btn, account){
  const id = btn.dataset.profileId || account.billing_profile_id || '';
  return billingProfiles.find(p => String(p.id) === String(id)) || null;
}
function bindCifActions(root=document){
  root.querySelectorAll('[data-toggle-cif]').forEach(btn => btn.onclick = e => { e.stopPropagation(); toggleCifPanel(btn); });
  root.querySelectorAll('[data-download-cif]').forEach(btn => btn.onclick = e => { e.stopPropagation(); const account=findCifAccount(btn), profile=findCifProfile(btn, account); if(!profile) return toast('warn','Liga un RFC a esta cuenta primero.'); try{downloadCifPdf(profile, account);}catch(err){toast('error',err.message||'No se pudo descargar el CIF');} });
  root.querySelectorAll('[data-send-cif]').forEach(btn => btn.onclick = async e => { e.stopPropagation(); const account=findCifAccount(btn), profile=findCifProfile(btn, account); if(!profile) return toast('warn','Liga un RFC a esta cuenta primero.'); try{ const result=await shareCifPdf(profile, account); toast('success', result.shared ? 'CIF enviado' : 'CIF descargado para adjuntar'); }catch(err){ toast('error', err.message || 'No se pudo enviar el CIF'); } });
}
function statusLabel(s){ return ({open:'Abierto',cut:'Cortado',paid:'Pagado',overdue:'Vencido'}[String(s||'').toLowerCase()] || s || 'N/A'); }
function transferLabel(r){
  if(!Number(r?.is_internal_transfer)) return '';
  const to = accounts.find(a => String(a.id) === String(r.transfer_to_payment_account_id || r.transfer_payment_account_id));
  return `Transferencia interna${to ? ` → ${to.name}` : ''}`;
}

function dayTitle(v){
  if(!v) return 'Sin fecha';
  const d = new Date(v);
  if(Number.isNaN(d.getTime())) return 'Sin fecha';
  return d.toLocaleDateString('es-MX', { weekday:'long', day:'2-digit', month:'long', year:'numeric' });
}
function groupByDay(rows, getDate){
  const map = new Map();
  rows.forEach(r => {
    const key = dayTitle(getDate(r));
    if(!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  });
  return [...map.entries()];
}
function paymentsLedgerHtml(payments=[]){
  const rows = [...payments].sort((a,b)=>new Date(b.payment_date||0)-new Date(a.payment_date||0));
  if(!rows.length) return '<div class="phone-finance-row"><small>Sin ingresos / pagos.</small></div>';
  return groupByDay(rows, r => r.payment_date).map(([day, items]) => `<div class="phone-ledger-day">${esc(day)}</div>${items.map(p => `<div class="phone-ledger-entry in"><div><b>${esc(p.name || 'Ingreso / pago')}</b><small>${dt(p.payment_date)} · ${esc(p.payment_kind || 'ordinary')} · ${esc(p.payment_method || '')}</small><small>${esc(p.description || '')}</small></div><strong>${money(p.amount)}</strong></div>`).join('')}`).join('');
}
function expensesLedgerHtml(expenses=[], fixed=[]){
  const variableRows = [...expenses].map(x => ({...x, fixed:false}));
  const fixedRows = [...fixed].map(x => ({...x, fixed:true, expense_date: x.expense_date || x.created_at || new Date().toISOString()}));
  const rows = [...variableRows, ...fixedRows].sort((a,b)=>new Date(b.expense_date||b.created_at||0)-new Date(a.expense_date||a.created_at||0));
  if(!rows.length) return '<div class="phone-finance-row"><small>Sin egresos.</small></div>';
  return groupByDay(rows, r => r.expense_date || r.created_at).map(([day, items]) => `<div class="phone-ledger-day">${esc(day)}</div>${items.map(e => `<div class="phone-ledger-entry out"><div><b>${esc(e.name || 'Egreso')}</b><small>${e.fixed ? `Fijo mensual · día ${esc(e.day_of_month || 'N/A')}` : dt(e.expense_date)} · ${Number(e.is_invoiced)?'Facturado':'No facturado'} ${transferLabel(e)?`· ${esc(transferLabel(e))}`:''}</small><small>${esc(e.description || '')}</small></div><strong>${money(e.amount)}</strong></div>`).join('')}`).join('');
}

function cardThumbs(a){
  const logoUrl = a.logo_url || a.logo || a.logoUrl || '';
  const cardUrl = accountCardImageUrl(a);
  const logo = logoUrl ? `<img src="${esc(img(logoUrl))}" onerror="this.remove()">` : '🏦';
  const card = cardUrl ? `<img src="${esc(img(cardUrl))}" onerror="this.remove()">` : '💳';
  return `<div class="phone-finance-thumbs"><div class="phone-finance-thumb">${logo}</div><div class="phone-finance-thumb card-img">${card}</div></div>`;
}
function accountCardImageUrl(a={}){
  return a.card_image_url || a.render_image_url || a.card_url || a.cardImageUrl || '';
}
function visual(a){
  const cardUrl = accountCardImageUrl(a);
  const src = cardUrl ? img(cardUrl) : '';
  return `<div class="phone-card-visual ${src?'has-img':''}">
    ${src ? `<img class="phone-card-bg-img" src="${esc(src)}" alt="Tarjeta" onerror="this.remove();this.closest('.phone-card-visual')?.classList.remove('has-img')">` : ''}
    <div class="phone-card-last4">${esc(masked(a))}</div>
    <div class="phone-card-balance">${money(a.current_balance ?? a.current_debt ?? 0)}</div>
  </div>`;
}
function kpi(label, value){ return `<div class="phone-finance-kpi"><small>${esc(label)}</small><b>${value}</b></div>`; }
function mini(label, value){ return `<div class="phone-finance-mini"><small>${esc(label)}</small><b>${value}</b></div>`; }
function empty(text){ return `<div class="phone-card"><div class="phone-finance-row"><b>${esc(text)}</b></div></div>`; }
function financeBottomNav(){
  const p = permissionsFromStorage();
  const user = authFromStorage();
  if(!shouldShowBottomNav(p, user)) return '';
  setTimeout(ensurePhoneBottomFixed, 0);
  requestAnimationFrame(ensurePhoneBottomFixed);
  const links = mobileNavLinks(p, user).map(m=>`<a href="${m.page}">${m.label}</a>`);
  return `<nav class="phone-bottom finance-bottom" id="phoneBottomNav" data-fixed-body-nav="1">${links.join('')}</nav>`;
}
function setTab(t){
  activeTab = t;
  $$('.phone-finance-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $$('.phone-finance-panel').forEach(p => p.classList.toggle('active', p.id === `pfin-${t}`));
  if(t === 'gastos') renderExpensesPanel();
  if(t === 'pagos') renderPaymentsPanel();
  if(t === 'estadistica') renderStatsPanel();
  if(t === 'simulacion') renderSimulationPanel();
}

function shell(){
  if(hasFinanceMobileOnly()){
    document.body.classList.add('phone-finance-only-mode');
    $('#phoneApp').innerHTML = `${phoneCleanShell('Finanzas móvil','Ingresos, egresos y detalles')}
    <main class="phone-main phone-finance-only-main">
      <section class="phone-finance-panel active" id="pfin-resumen"><div id="financeCardsMobile"></div></section>
      <div id="financeSummaryMobile" style="display:none"></div>
    </main>${financeBottomNav()}${modals()}`;
    return;
  }
  $('#phoneApp').innerHTML = `${phoneShell('Finanzas móvil','Tarjetas, gastos, pagos y ciclos reales')}
  <main class="phone-main">
    <section class="phone-card"><div class="phone-finance-tabs">
      <button class="active" data-tab="resumen">🏠 Resumen</button><button data-tab="tarjetas">💳 Tarjetas</button><button data-tab="gastos">🧾 Gastos</button><button data-tab="pagos">💸 Pagos</button><button data-tab="estadistica">📊 Estadística</button><button data-tab="simulacion">🧮 Simulación</button>
    </div></section>
    <section class="phone-finance-panel active" id="pfin-resumen"><div id="financeSummaryMobile"></div><div id="financeCardsMobile"></div></section>
    <section class="phone-finance-panel" id="pfin-tarjetas"><section class="phone-card"><div class="phone-finance-actions"><button class="phone-finance-btn green wide" id="newPhoneAccount">+ Crear payment account</button></div></section><div id="financeAccountsMobile"></div></section>
    <section class="phone-finance-panel" id="pfin-gastos"><section class="phone-card"><div class="phone-finance-actions"><select id="quickExpenseAccount" class="phone-no-swipe"><option value="">Selecciona cuenta...</option></select><button class="phone-finance-btn green" id="quickExpenseBtn">+ Gasto</button><button class="phone-finance-btn ghost" id="quickFixedBtn">+ Fijo mensual</button></div></section><div id="financeExpensesMobile"></div></section>
    <section class="phone-finance-panel" id="pfin-pagos"><section class="phone-card"><div class="phone-finance-actions"><select id="quickPaymentAccount" class="phone-no-swipe"><option value="">Selecciona cuenta...</option></select><button class="phone-finance-btn green" id="quickPaymentBtn">+ Ingreso / pago</button></div></section><div id="financePaymentsMobile"></div></section>
    <section class="phone-finance-panel" id="pfin-estadistica"><div id="financeStatsMobile"></div></section>
    <section class="phone-finance-panel" id="pfin-simulacion"><div id="financeSimulationMobile"></div></section>
  </main>${financeBottomNav()}
  ${modals()}`;
}
function phoneCleanShell(title='Finanzas móvil', subtitle='Ingresos y egresos'){
  return `<header class="phone-header phone-finance-clean-header"><div class="phone-brand"><img src="assets/logo.png" alt="Ay Compro"><div><h1>${esc(title)}</h1><small>${esc(subtitle)}</small></div></div></header>`;
}
function denied(){
  $('#phoneApp').innerHTML = `${phoneShell('Finanzas móvil','Permiso requerido')}<main class="phone-main"><section class="phone-card phone-finance-denied"><h2>Sin permiso de finanzas</h2><p class="phone-small-muted">Este apartado solo se renderiza con permiso <b>finanzas</b>.</p><a class="phone-finance-btn" style="display:block;text-decoration:none" href="phone-dashboard.html">Volver</a></section></main>${financeBottomNav()}`;
}

function modals(){ return `
<div class="phone-finance-modal" id="phoneAccountModal"><div class="phone-finance-sheet"><div class="phone-finance-sheet-head"><h3 id="phoneAccountTitle">Nueva payment account</h3><button class="phone-finance-btn dark" data-close="phoneAccountModal">Cerrar</button></div><form id="phoneAccountForm" class="phone-finance-form"><input type="hidden" name="id"><div class="phone-form-grid-2">
<label class="phone-form-full phone-nice-check phone-apple-row"><span>Mostrar esta cuenta en Finanzas</span><span class="phone-apple-switch"><input name="is_active" type="checkbox" checked><span></span></span></label>
<label>Nombre / alias<input name="name" required placeholder="BBVA Crédito"></label><label>Banco<input name="bank_name" placeholder="BBVA, AMEX..."></label><label>Titular<input name="account_holder"></label><label>Número tarjeta/cuenta<input name="account_number" inputmode="numeric"></label><label>CLABE<input name="clabe" inputmode="numeric"></label><label>Referencia<input name="account_reference"></label>
<label class="phone-form-full">RFC / CIF ligado<select id="phoneBillingProfileSelect" name="billing_profile_id"><option value="">Sin RFC ligado</option></select></label><div class="phone-form-full" id="phoneAccountCifBox"></div>
<label>Miniatura / logo<input id="phoneLogoFile" type="file" accept="image/*"><img id="phoneLogoPreview" class="phone-file-preview"></label><label>Imagen de tarjeta<input id="phoneCardFile" type="file" accept="image/*"><img id="phoneCardPreview" class="phone-file-preview"></label>
<label>Inicio periodo<input name="current_period_start" type="date"></label><label>Final / corte manual<input name="current_period_end" type="date"></label><label class="phone-form-full phone-nice-check"><input name="is_credit" type="checkbox"> Es tarjeta de crédito</label>
<label class="phone-credit-only">Monto crédito<input name="credit_limit" type="number" step="0.01" min="0"></label><label class="phone-credit-only">Día corte mensual<input name="cutoff_day" type="number" min="1" max="31"></label><label class="phone-credit-only">Días para pagar<input name="payment_grace_days" type="number" min="1" max="60"></label><label class="phone-credit-only">Pago mínimo %<input name="minimum_payment_rate" type="number" step="0.01" min="0"></label><label class="phone-credit-only">Pago mínimo fijo<input name="minimum_payment_fixed" type="number" step="0.01" min="0"></label><label class="phone-credit-only">Fecha pago referencia<input name="payment_due_date" type="date"></label><label class="phone-form-full">Notas<textarea name="finance_notes"></textarea></label></div><button class="phone-finance-btn green" type="submit">Guardar tarjeta/cuenta</button></form></div></div>
<div class="phone-finance-modal" id="phoneExpenseModal"><div class="phone-finance-sheet"><div class="phone-finance-sheet-head"><h3 id="phoneExpenseTitle">Agregar gasto</h3><button class="phone-finance-btn dark" data-close="phoneExpenseModal">Cerrar</button></div><form id="phoneExpenseForm" class="phone-finance-form"><input type="hidden" name="payment_account_id"><input type="hidden" name="kind" value="variable"><div class="phone-form-grid-2"><label>Nombre<input name="name" required placeholder="Gasolina, publicidad..."></label><label>Monto<input name="amount" type="number" step="0.01" min="0" required></label><label class="variable-field phone-form-full">Pagar / transferir a otra cuenta<select name="transfer_to_payment_account_id" id="phoneTransferTo"><option value="">No, gasto normal</option></select><span class="phone-small-muted">Resta de esta cuenta y suma/paga en la destino.</span></label><label class="variable-field phone-form-full">Fecha/hora<input name="expense_date" type="datetime-local"></label><label class="fixed-field phone-form-full" style="display:none">Día del mes<input name="day_of_month" type="number" min="1" max="31"></label><label class="phone-form-full">Descripción<textarea name="description"></textarea></label><div class="phone-form-full"><label>Facturado:</label><div class="phone-nice-checks"><label class="phone-nice-check"><input type="radio" name="is_invoiced_radio" value="1"> Sí</label><label class="phone-nice-check"><input type="radio" name="is_invoiced_radio" value="0" checked> No</label></div></div><label class="fixed-field phone-form-full phone-nice-check" style="display:none"><input name="active" type="checkbox" checked> Gasto fijo activo</label></div><button class="phone-finance-btn green" type="submit">Guardar gasto</button></form></div></div>
<div class="phone-finance-modal" id="phonePaymentModal"><div class="phone-finance-sheet"><div class="phone-finance-sheet-head"><h3>Agregar pago</h3><button class="phone-finance-btn dark" data-close="phonePaymentModal">Cerrar</button></div><form id="phonePaymentForm" class="phone-finance-form"><input type="hidden" name="payment_account_id"><div class="phone-form-grid-2"><label>Nombre<input name="name" value="Pago a tarjeta" required></label><label>Monto<input name="amount" type="number" step="0.01" min="0" required></label><label>Fecha/hora<input name="payment_date" type="datetime-local"></label><label>Método<input name="payment_method" placeholder="transferencia, efectivo..."></label><label class="phone-form-full">Tipo<select name="payment_kind"><option value="ordinary">Pago normal</option><option value="no_interest">Pago para no generar intereses</option><option value="minimum">Pago mínimo</option><option value="extra">Pago extra</option></select></label><label class="phone-form-full">Descripción<textarea name="description"></textarea></label></div><button class="phone-finance-btn green" type="submit">Guardar pago</button></form></div></div>
<div class="phone-finance-modal" id="phoneAdjustmentModal"><div class="phone-finance-sheet"><div class="phone-finance-sheet-head"><h3>Agregar ajuste de corte</h3><button class="phone-finance-btn dark" data-close="phoneAdjustmentModal">Cerrar</button></div><form id="phoneAdjustmentForm" class="phone-finance-form"><input type="hidden" name="payment_account_id"><div class="phone-form-grid-2"><label>Nombre<input name="name" value="Ajuste de corte" required></label><label>Monto<input name="amount" type="number" step="0.01" required></label><label>Fecha de corte<input name="cycle_cutoff_date" type="date" required></label><label>Fecha/hora ajuste<input name="adjustment_date" type="datetime-local"></label><label class="phone-form-full">Descripción<textarea name="description" placeholder="Ajuste para cuadrar saldo a pagar del corte..."></textarea></label><label class="phone-form-full phone-nice-check"><input name="affects_statement_balance" type="checkbox" checked> Afecta saldo al corte / pago sin intereses</label><label class="phone-form-full phone-nice-check"><input name="affects_current_balance" type="checkbox"> Afecta saldo actual también</label><label class="phone-form-full">Tipo<select name="adjustment_type"><option value="statement_only">Solo corte / saldo a pagar</option><option value="current_and_statement">Corte y saldo actual</option><option value="manual">Manual</option></select></label><p class="phone-small-muted phone-form-full">Para AMEX normalmente: afecta corte Sí y saldo actual No.</p></div><button class="phone-finance-btn green" type="submit">Guardar ajuste</button></form></div></div>`; }

function renderSummary(){
  const visible = activeAccounts();
  const debt = visible.reduce((s,a)=>s+num(a.current_debt),0);
  const statement = visible.reduce((s,a)=>s+num(a.statement_balance),0);
  const noInterest = visible.reduce((s,a)=>s+num(a.no_interest_remaining),0);
  const available = visible.reduce((s,a)=>s+num(a.available_credit),0);
  const summaryBox = $('#financeSummaryMobile');
  if(summaryBox) summaryBox.innerHTML = hasFinanceMobileOnly() ? '' : `<section class="phone-card"><h2>Resumen financiero</h2><div class="phone-finance-kpis">${kpi('Saldo actual',money(debt))}${kpi('Saldo al corte',money(statement))}${kpi('Pago sin intereses',money(noInterest))}${kpi('Crédito disponible',money(available))}</div></section>`;
  const quickExpense=$('#quickExpenseAccount'); if(quickExpense) quickExpense.innerHTML = `<option value="">Selecciona cuenta...</option>${accountOptions()}`;
  const quickPayment=$('#quickPaymentAccount'); if(quickPayment) quickPayment.innerHTML = `<option value="">Selecciona cuenta...</option>${accountOptions()}`;
}
function accountCard(a){
  return `<article class="phone-finance-card phone-finance-full-card ${String(activeAccountId)===String(a.id)?'open':''}" data-account-card="${esc(a.id)}">
    <div data-toggle-account="${esc(a.id)}">${visual(a)}</div>
    <div class="phone-finance-card-summary">
      <div><small>${esc(a.bank_name || a.card_brand || 'Payment account')}</small><b>${esc(a.name)}</b></div>
      <div style="text-align:right"><small>${Number(a.is_credit)?'Disponible':'Saldo actual'}</small><b>${Number(a.is_credit)?money(a.available_credit || 0):money(a.current_balance ?? a.current_debt ?? 0)}</b></div>
    </div>
    <div class="phone-finance-launcher"><button class="phone-finance-btn" data-add-payment="${esc(a.id)}">＋ Ingreso</button><button class="phone-finance-btn green" data-add-expense="${esc(a.id)}">＋ Egreso</button></div>
    <button class="phone-finance-detail-link" data-toggle-account="${esc(a.id)}"><span>ℹ️</span><b>Detalles</b></button>
    <div class="phone-finance-expand" id="phoneAccountDetail_${esc(a.id)}">${detailSkeleton(a)}</div>
  </article>`;
}
function detailSkeleton(a){
  return `<div class="phone-finance-mini-grid">${Number(a.is_credit)?mini('Deuda actual',money(a.current_debt)):mini('Saldo actual',money(a.current_balance ?? a.current_debt ?? 0))}${Number(a.is_credit)?mini('Saldo al corte',money(a.statement_balance)):mini('Ingresos',money(a.payments_total||0))}${Number(a.is_credit)?mini('Fecha límite de pago',date(a.payment_due_date_real || a.current_cycle_due_date || a.payment_due_date)):mini('Egresos',money(a.total_spent||0))}${Number(a.is_credit)?mini('Fecha corte',date(a.next_cutoff_date || a.current_cycle_end || a.current_period_end)):mini('Tipo','Débito / cuenta')}${Number(a.is_credit)?mini('Pago para no generar intereses',money(a.no_interest_remaining ?? a.no_interest_payment ?? 0)):mini('Fórmula','Ingresos - egresos')}${Number(a.is_credit)?mini('Crédito libre',money(a.available_credit)):mini('Saldo libre',money(a.current_balance ?? a.current_debt ?? 0))}</div>
  <div class="phone-detail-panel-actions"><button class="phone-finance-btn" data-toggle-ledger="payments" data-ledger-account="${esc(a.id)}">Ingresos</button><button class="phone-finance-btn green" data-toggle-ledger="expenses" data-ledger-account="${esc(a.id)}">Egresos</button></div>
  <div class="phone-ledger-panel" data-ledger-panel="${esc(a.id)}-payments"><div class="phone-finance-row"><b>Cargando ingresos...</b></div></div>
  <div class="phone-ledger-panel" data-ledger-panel="${esc(a.id)}-expenses"><div class="phone-finance-row"><b>Cargando egresos...</b></div></div>
  <div class="phone-finance-list" data-detail-list="${esc(a.id)}"><div class="phone-finance-row"><b>Cargando resumen...</b></div></div>`;
}
function manageAccountCard(a){
  return `<article class="phone-finance-card ${isActiveAccount(a)?'':'inactive'}"><div class="phone-finance-card-head">${cardThumbs(a)}<div class="phone-finance-title"><b>${esc(a.name)}</b><small>${esc(masked(a))} · ${isActiveAccount(a)?'Visible':'Oculta'}</small></div><label class="phone-apple-switch" onclick="event.stopPropagation()"><input type="checkbox" data-toggle-active-account="${esc(a.id)}" ${isActiveAccount(a)?'checked':''}><span></span></label></div><div class="phone-finance-actions" style="padding:0 14px 14px"><button class="phone-finance-btn ghost wide" data-edit-account="${esc(a.id)}">Editar</button></div></article>`;
}
function renderAccounts(){
  const visible = activeAccounts();
  const cardsBox = $('#financeCardsMobile');
  if(cardsBox) cardsBox.innerHTML = visible.length ? visible.map(a => accountCard(a)).join('') : empty('No hay cuentas activas. Pide que activen una tarjeta en Finanzas.');
  const accountsBox = $('#financeAccountsMobile');
  if(accountsBox) accountsBox.innerHTML = accounts.length ? accounts.map(a => manageAccountCard(a)).join('') : empty('No hay payment accounts.');
  bindDynamic();
}
async function ensureDetail(id){
  if(details.has(String(id))) return details.get(String(id));
  const d = (await apiGet(`/finance/accounts/${id}`)).data || {};
  details.set(String(id), d);
  return d;
}
async function loadDetail(id){
  const targets = $$(`[data-detail-list="${CSS.escape(String(id))}"]`);
  const paymentPanels = $$(`[data-ledger-panel="${CSS.escape(String(id))}-payments"]`);
  const expensePanels = $$(`[data-ledger-panel="${CSS.escape(String(id))}-expenses"]`);
  if(!targets.length && !paymentPanels.length && !expensePanels.length) return;
  try{
    const d = await ensureDetail(id);
    const expenses = [...(d.expenses || []).slice(-3).reverse(), ...(d.fixed_expenses || []).slice(-2).map(x=>({...x, fixed:true}))];
    const pays = (d.payments || []).slice(-3).reverse();
    const summaryHtml = `<div class="phone-finance-row"><b>Gastos recientes</b></div>${expenses.map(e=>`<div class="phone-finance-row"><b>${esc(e.name)}</b><small>${e.fixed?'Fijo mensual':dt(e.expense_date)} · ${money(e.amount)} · ${Number(e.is_invoiced)?'<span class="phone-badge">Facturado</span>':'<span class="phone-badge no">No facturado</span>'} ${transferLabel(e)?`· <span class="phone-badge blue">${esc(transferLabel(e))}</span>`:''}</small></div>`).join('') || '<div class="phone-finance-row"><small>Sin gastos.</small></div>'}<div class="phone-finance-row"><b>Pagos recientes</b></div>${pays.map(p=>`<div class="phone-finance-row"><b>${esc(p.name)}</b><small>${dt(p.payment_date)} · ${money(p.amount)} · ${esc(p.payment_kind || 'ordinary')}</small></div>`).join('') || '<div class="phone-finance-row"><small>Sin pagos.</small></div>'}`;
    targets.forEach(target => target.innerHTML = summaryHtml);
    paymentPanels.forEach(target => target.innerHTML = paymentsLedgerHtml(d.payments || []));
    expensePanels.forEach(target => target.innerHTML = expensesLedgerHtml(d.expenses || [], d.fixed_expenses || []));
  }catch(e){
    const err = `<div class="phone-finance-row"><b>Error</b><small>${esc(e.message)}</small></div>`;
    targets.forEach(target => target.innerHTML = err);
    paymentPanels.forEach(target => target.innerHTML = err);
    expensePanels.forEach(target => target.innerHTML = err);
  }
}
async function toggleAccount(id){
  activeAccountId = String(activeAccountId) === String(id) ? null : id;
  $$('.phone-finance-card').forEach(c => c.classList.toggle('open', c.dataset.accountCard === String(activeAccountId)));
  if(activeAccountId) await loadDetail(activeAccountId);
}
async function toggleAccountActive(id, active){
  try{
    const current = accounts.find(a => String(a.id) === String(id));
    if(!current) return;
    await apiPatch(`/finance/accounts/${id}`, {...current, is_active: active ? 1 : 0});
    toast('success', active ? 'Cuenta activada' : 'Cuenta ocultada');
    if(!active && String(activeAccountId) === String(id)) activeAccountId = null;
    await reload();
  }catch(e){ toast('error', e.message); await reload(); }
}
async function toggleLedger(accountId, kind){
  const panel = $(`[data-ledger-panel="${CSS.escape(String(accountId))}-${kind}"]`);
  if(!panel) return;
  const wasOpen = panel.classList.contains('open');
  $$(`[data-ledger-panel^="${CSS.escape(String(accountId))}-"]`).forEach(x => x.classList.remove('open'));
  if(!wasOpen){
    panel.classList.add('open');
    await loadDetail(accountId);
  }
}
function bindDynamic(){
  $$('.phone-finance-expand').forEach(panel => {
    const id = String(panel.id || '').replace('phoneAccountDetail_', '');
    if(!id || panel.querySelector('[data-cif-scope^="phone-detail-"]')) return;
    const account = accounts.find(a => String(a.id) === id);
    const grid = panel.querySelector('.phone-finance-mini-grid');
    if(account && grid) grid.insertAdjacentHTML('afterend', cifDropdownHtml(account, billingProfileForAccount(account, billingProfiles), `phone-detail-${account.id}`, 'phone-finance-btn ghost'));
  });
  bindCifActions(document);
  $$('[data-toggle-account]').forEach(b => b.onclick = () => toggleAccount(b.dataset.toggleAccount));
  $$('[data-edit-account]').forEach(b => b.onclick = e => { e.stopPropagation(); openAccount(accounts.find(a => String(a.id) === String(b.dataset.editAccount))); });
  $$('[data-add-expense]').forEach(b => b.onclick = e => { e.stopPropagation(); openExpense(b.dataset.addExpense, 'variable'); });
  $$('[data-add-payment]').forEach(b => b.onclick = e => { e.stopPropagation(); openPayment(b.dataset.addPayment); });
  $$('[data-toggle-ledger]').forEach(b => b.onclick = async e => { e.stopPropagation(); await toggleLedger(b.dataset.ledgerAccount, b.dataset.toggleLedger); });
  $$('[data-toggle-active-account]').forEach(b => b.onchange = e => { e.stopPropagation(); toggleAccountActive(b.dataset.toggleActiveAccount, b.checked); });
}

async function renderExpensesPanel(){
  const box = $('#financeExpensesMobile'); if(!box) return;
  const rows = [];
  for(const a of activeAccounts()){ const d = await ensureDetail(a.id); (d.expenses||[]).forEach(r=>rows.push({...r, account:a.name, fixed:false})); (d.fixed_expenses||[]).forEach(r=>rows.push({...r, account:a.name, fixed:true})); }
  rows.sort((a,b)=>new Date(b.expense_date||0)-new Date(a.expense_date||0));
  box.innerHTML = rows.length ? `<div class="phone-finance-list">${rows.map(r=>`<div class="phone-finance-row"><b>${esc(r.account)} · ${esc(r.name)}</b><small>${r.fixed ? `Fijo · día ${esc(r.day_of_month || 'N/A')}` : dt(r.expense_date)} · ${money(r.amount)} · ${Number(r.is_invoiced)?'<span class="phone-badge">Facturado</span>':'<span class="phone-badge no">No facturado</span>'} ${transferLabel(r)?`<span class="phone-badge blue">${esc(transferLabel(r))}</span>`:''}</small><small>${esc(r.description || '')}</small></div>`).join('')}</div>` : empty('Sin gastos registrados.');
}
async function renderPaymentsPanel(){
  const box = $('#financePaymentsMobile'); if(!box) return;
  const rows = [];
  for(const a of activeAccounts()){ const d = await ensureDetail(a.id); (d.payments||[]).forEach(r=>rows.push({...r, account:a.name})); }
  rows.sort((a,b)=>new Date(b.payment_date||0)-new Date(a.payment_date||0));
  box.innerHTML = rows.length ? `<div class="phone-finance-list">${rows.map(r=>`<div class="phone-finance-row"><b>${esc(r.account)} · ${esc(r.name)}</b><small>${dt(r.payment_date)} · ${money(r.amount)} · ${esc(r.payment_kind || 'ordinary')} · ${esc(r.payment_method || '')}</small><small>${esc(r.description || '')}</small></div>`).join('')}</div>` : empty('Sin pagos registrados.');
}
function renderStatsPanel(){
  const visible=activeAccounts(); const sorted = [...visible].sort((a,b)=>num(b.current_debt)-num(a.current_debt));
  $('#financeStatsMobile').innerHTML = `<section class="phone-card"><h2>Estadística financiera</h2><div class="phone-finance-kpis">${kpi('Cuentas activas',visible.length)}${kpi('Créditos activos',visible.filter(a=>Number(a.is_credit)).length)}${kpi('Mayor deuda',money(sorted[0]?.current_debt || 0))}${kpi('Sin intereses total',money(visible.reduce((s,a)=>s+num(a.no_interest_remaining),0)))}</div></section><div class="phone-finance-list">${sorted.map(a=>`<div class="phone-finance-row"><b>${esc(a.name)} · ${esc(masked(a))}</b><small>Saldo: ${money(a.current_debt)} · Corte: ${date(a.next_cutoff_date || a.current_cycle_end)} · Pago: ${date(a.payment_due_date_real || a.current_cycle_due_date)}</small></div>`).join('')}</div>`;
}
async function renderSimulationPanel(){
  const box = $('#financeSimulationMobile'); if(!box) return;
  const cards = [];
  for(const a of activeAccounts().filter(x=>Number(x.is_credit))){
    const d = await ensureDetail(a.id);
    (d.cycles || []).slice(-4).reverse().forEach(c => cards.push(`<div class="phone-cycle-card"><b>${esc(a.name)} · ${esc(masked(a))}</b><div class="line"><span>Ciclo</span><b>${date(c.cycle_start)} → ${date(c.cycle_end)}</b></div><div class="line"><span>Corte</span><b>${date(c.cutoff_date)}</b></div><div class="line"><span>Límite pago</span><b>${date(c.payment_due_date)}</b></div><div class="line"><span>Compras</span><b>${money(c.purchases_total)}</b></div><div class="line"><span>Fijos</span><b>${money(c.fixed_expenses_total)}</b></div><div class="line"><span>Pagos</span><b>${money(c.payments_total)}</b></div><div class="line"><span>Saldo corte</span><b>${money(c.statement_balance)}</b></div><div class="line"><span>Pago mínimo</span><b>${money(c.minimum_payment)}</b></div><div class="line"><span>Sin intereses pendiente</span><b>${money(c.no_interest_remaining)}</b></div><div class="line"><span>Estado</span><b><span class="phone-badge ${c.status==='overdue'?'no':''}">${esc(statusLabel(c.status))}</span></b></div></div>`));
  }
  box.innerHTML = cards.length ? cards.join('') : empty('No hay tarjetas de crédito con ciclos simulados.');
}

function setModal(id, show){
  const modal = $(`#${id}`);
  if(!modal) return;
  if(show && modal.parentElement !== document.body){
    document.body.appendChild(modal);
  }
  modal.classList.toggle('open', !!show);
  const hasOpen = !!document.querySelector('.phone-finance-modal.open');
  document.body.classList.toggle('phone-modal-open', hasOpen);
  if(show){
    try{
      modal.scrollTop = 0;
      const sheet = modal.querySelector('.phone-finance-sheet');
      if(sheet) sheet.scrollTop = 0;
      modal.style.position = 'fixed';
      modal.style.inset = '0';
      modal.style.width = '100vw';
      modal.style.height = '100dvh';
      modal.style.zIndex = '2147483600';
    }catch(_){}
  }
}
function resetAccountForm(){ const f = $('#phoneAccountForm'); f.reset(); f.classList.remove('is-credit'); f.logo_url=''; f.card_image_url=''; f.querySelector('[name="id"]').value=''; $('#phoneLogoPreview').style.display='none'; $('#phoneCardPreview').style.display='none'; $('#phoneAccountTitle').textContent='Nueva payment account'; fillPhoneBillingSelect(''); renderPhoneCifBox(); }
function openAccount(a=null){
  resetAccountForm(); const f = $('#phoneAccountForm');
  if(a){ $('#phoneAccountTitle').textContent='Editar payment account'; Object.keys(a).forEach(k => { const el = f.querySelector(`[name="${CSS.escape(k)}"]`); if(!el) return; if(el.type === 'checkbox') el.checked = !!Number(a[k]); else el.value = a[k] ? String(a[k]).slice(0, el.type==='date' ? 10 : 999) : ''; }); f.logo_url=a.logo_url||''; f.card_image_url=a.card_image_url||''; if(a.logo_url){ $('#phoneLogoPreview').src=img(a.logo_url); $('#phoneLogoPreview').style.display='block'; } if(a.card_image_url){ $('#phoneCardPreview').src=img(a.card_image_url); $('#phoneCardPreview').style.display='block'; } f.classList.toggle('is-credit', !!Number(a.is_credit)); renderPhoneCifBox(a); }
  setModal('phoneAccountModal', true);
}
function openExpense(accountId, kind='variable'){
  const f = $('#phoneExpenseForm'); f.reset(); f.querySelector('[name="payment_account_id"]').value = accountId; f.querySelector('[name="kind"]').value = kind; f.querySelector('[name="expense_date"]').value = ''; $('#phoneTransferTo').innerHTML = `<option value="">No, gasto normal</option>${accountOptions(accountId)}`; $('#phoneExpenseTitle').textContent = kind === 'fixed' ? 'Agregar gasto fijo mensual' : 'Agregar gasto'; $$('.fixed-field').forEach(x => x.style.display = kind === 'fixed' ? 'block' : 'none'); $$('.variable-field').forEach(x => x.style.display = kind === 'fixed' ? 'none' : 'block'); setModal('phoneExpenseModal', true);
}
function openPayment(accountId){ const f=$('#phonePaymentForm'); f.reset(); f.querySelector('[name="payment_account_id"]').value=accountId; f.querySelector('[name="payment_date"]').value=''; setModal('phonePaymentModal', true); }
function openAdjustment(accountId){
  const f=$('#phoneAdjustmentForm'); f.reset(); f.querySelector('[name="payment_account_id"]').value=accountId;
  const acc=accounts.find(a=>String(a.id)===String(accountId));
  f.querySelector('[name="name"]').value='Ajuste de corte';
  f.querySelector('[name="cycle_cutoff_date"]').value=defaultAdjustmentCutoff(acc);
  f.querySelector('[name="adjustment_date"]').value='';
  f.querySelector('[name="affects_statement_balance"]').checked=true;
  f.querySelector('[name="affects_current_balance"]').checked=false;
  f.querySelector('[name="adjustment_type"]').value='statement_only';
  setModal('phoneAdjustmentModal', true);
}
async function saveAccount(e){
  e.preventDefault(); const f = e.target; const data = Object.fromEntries(new FormData(f).entries()); data.is_credit = f.querySelector('[name="is_credit"]').checked ? 1 : 0; data.is_active = f.querySelector('[name="is_active"]')?.checked ? 1 : 0; data.logo_url=f.logo_url||''; data.card_image_url=f.card_image_url||'';
  try{ const logo=$('#phoneLogoFile').files[0], card=$('#phoneCardFile').files[0]; if(logo) data.logo_url = await uploadFile(logo,'accounts/finance/logos'); if(card) data.card_image_url = await uploadFile(card,'accounts/finance/cards'); data.card_brand = brand(data.account_number); data.card_last4 = last4(data.account_number); if(!data.is_credit){ data.credit_limit = 0; data.payment_due_date = ''; } if(data.id) await apiPatch(`/finance/accounts/${data.id}`, data); else await apiPost('/finance/accounts', data); toast('success', data.id ? 'Cuenta actualizada' : 'Cuenta creada'); setModal('phoneAccountModal', false); await reload(); }catch(err){ toast('error', err.message); }
}
async function saveExpense(e){
  e.preventDefault(); const f=e.target; const data=Object.fromEntries(new FormData(f).entries()); data.is_invoiced=Number(f.querySelector('[name="is_invoiced_radio"]:checked')?.value||0); data.active=f.querySelector('[name="active"]')?.checked?1:0; if(data.kind==='fixed') data.transfer_to_payment_account_id=''; if(data.transfer_to_payment_account_id && String(data.transfer_to_payment_account_id) === String(data.payment_account_id)) return toast('warn','La cuenta destino debe ser diferente.');
  try{ if(data.kind==='fixed') await apiPost('/finance/fixed-expenses', data); else await apiPost('/finance/expenses', data); toast('success', data.transfer_to_payment_account_id ? 'Transferencia guardada' : 'Gasto guardado'); setModal('phoneExpenseModal', false); await reload(data.payment_account_id); }catch(err){ toast('error', err.message); }
}
async function savePayment(e){ e.preventDefault(); const data=Object.fromEntries(new FormData(e.target).entries()); try{ await apiPost('/finance/payments', data); toast('success','Pago guardado'); setModal('phonePaymentModal', false); await reload(data.payment_account_id); }catch(err){ toast('error', err.message); } }
async function saveAdjustment(e){ e.preventDefault(); const f=e.target; const data=Object.fromEntries(new FormData(f).entries()); data.affects_statement_balance=f.querySelector('[name="affects_statement_balance"]')?.checked?1:0; data.affects_current_balance=f.querySelector('[name="affects_current_balance"]')?.checked?1:0; try{ await apiPost('/finance/cycle-adjustments', data); toast('success','Ajuste guardado'); setModal('phoneAdjustmentModal', false); await reload(data.payment_account_id); }catch(err){ toast('error', err.message); } }
async function refreshCycles(id){ try{ await apiPost(`/finance/accounts/${id}/refresh-cycles`, {}); toast('success','Ciclos recalculados'); await reload(id); }catch(e){ toast('error', e.message); } }
async function reload(reopenId=null){
  clearPhoneApiCache('/finance'); details.clear(); const [accRes, catalogRes] = await Promise.all([apiGet('/finance/accounts'), apiGet('/catalogs')]); accounts = accRes.data || []; billingProfiles = catalogRes.data?.billingProfiles || []; fillPhoneBillingSelect($('#phoneBillingProfileSelect')?.value || ''); renderPhoneCifBox(); if(reopenId) activeAccountId = reopenId; renderSummary(); renderAccounts(); if(activeAccountId) setTimeout(()=>loadDetail(activeAccountId), 80); if(activeTab !== 'resumen') setTab(activeTab); optimizePhoneImages(document);
}
function bindStatic(){
  $$('.phone-finance-tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  const newAccountBtn=$('#newPhoneAccount'); if(newAccountBtn) newAccountBtn.onclick = () => openAccount();
  const quickExpenseBtn=$('#quickExpenseBtn'); if(quickExpenseBtn) quickExpenseBtn.onclick = () => { const id=$('#quickExpenseAccount')?.value; if(!id) return toast('warn','Selecciona cuenta.'); openExpense(id,'variable'); };
  const quickFixedBtn=$('#quickFixedBtn'); if(quickFixedBtn) quickFixedBtn.onclick = () => { const id=$('#quickExpenseAccount')?.value; if(!id) return toast('warn','Selecciona cuenta.'); openExpense(id,'fixed'); };
  const quickPaymentBtn=$('#quickPaymentBtn'); if(quickPaymentBtn) quickPaymentBtn.onclick = () => { const id=$('#quickPaymentAccount')?.value; if(!id) return toast('warn','Selecciona cuenta.'); openPayment(id); };
  $$('[data-close]').forEach(b => b.onclick = () => setModal(b.dataset.close, false));
  $('#phoneAccountForm')?.addEventListener('change', e => { if(e.target.name === 'is_credit') $('#phoneAccountForm').classList.toggle('is-credit', e.target.checked); if(e.target.name === 'billing_profile_id') renderPhoneCifBox(); });
  $('#phoneLogoFile')?.addEventListener('change', e => { const f=e.target.files[0]; if(f){ $('#phoneLogoPreview').src=URL.createObjectURL(f); $('#phoneLogoPreview').style.display='block'; }});
  $('#phoneCardFile')?.addEventListener('change', e => { const f=e.target.files[0]; if(f){ $('#phoneCardPreview').src=URL.createObjectURL(f); $('#phoneCardPreview').style.display='block'; }});
  $('#phoneAccountForm')?.addEventListener('submit', saveAccount); $('#phoneExpenseForm')?.addEventListener('submit', saveExpense); $('#phonePaymentForm')?.addEventListener('submit', savePayment); $('#phoneAdjustmentForm')?.addEventListener('submit', saveAdjustment);
  document.addEventListener('click', e => { if(e.target.classList?.contains('phone-finance-modal')) setModal(e.target.id, false); });
}

if(!hasFinance()) denied(); else { shell(); if(!hasFinanceMobileOnly()) wireGlobalSearch(r=>{ if(r?.item) localStorage.setItem('PHONE_LAST_PICK', JSON.stringify(r.item)); location.href='phone-scanner.html?tab=detalles'; }); bindStatic(); reload().catch(e => toast('error', e.message)); }
