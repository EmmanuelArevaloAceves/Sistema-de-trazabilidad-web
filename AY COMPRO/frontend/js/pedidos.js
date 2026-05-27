import { apiGet, apiPost, apiPatch } from './api.js';
const $=s=>document.querySelector(s);const $$=s=>[...document.querySelectorAll(s)];let catalogs={},products=[],orders=[],items=[],steps=[],master=false;
function toast(type,msg){const b=document.createElement('div');b.className=`toast ${type}`;b.textContent=(type==='success'?'Exitosamente: ':type==='error'?'Error: ':'Aviso: ')+msg;$('#toastContainer').appendChild(b);setTimeout(()=>b.remove(),3500)}
function opt(el,arr,label='name'){if(!el)return;el.innerHTML='<option value="">Selecciona</option>'+(arr||[]).map(i=>`<option value="${i.id}">${i[label]||i.name}</option>`).join('')}
function openView(v){$$('.nav-btn[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$$('.view').forEach(x=>x.classList.remove('active'));$('#'+v)?.classList.add('active')}
function fill(){opt($('#orderCustomer'),catalogs.customers);opt($('#orderDriver'),catalogs.drivers,'driver_name');opt($('#orderShipping'),catalogs.shippingMethods);opt($('#orderAccount'),catalogs.paymentAccounts);$('#orderVariation').innerHTML='<option value="">Selecciona</option>'+products.filter(p=>p.variation_id).map(p=>`<option value="${p.variation_id}">${p.sku} | ${p.name} | stock ${p.qty} | $${p.price}</option>`).join('')}

const orderFilters = { payment:'ALL', start:'', end:'', client:'', debtMin:'', debtMax:'' };
function money(v){return '$'+Number(v||0).toFixed(2)}
function dateValue(v){ if(!v) return null; const d=new Date(v); return Number.isNaN(d.getTime())?null:d; }
function ymd(d){ return d.toISOString().slice(0,10); }
function startOfWeek(d=new Date()){ const x=new Date(d); const day=(x.getDay()+6)%7; x.setHours(0,0,0,0); x.setDate(x.getDate()-day); return x; }
function setOrderPeriod(type){
  const now=new Date(); let start=new Date(now);
  if(type==='week') start=startOfWeek(now);
  else if(type==='month') start=new Date(now.getFullYear(), now.getMonth(), 1);
  else if(type==='six') { start=new Date(now); start.setMonth(start.getMonth()-6); }
  else if(type==='year') start=new Date(now.getFullYear(), 0, 1);
  orderFilters.start=ymd(start); orderFilters.end=ymd(now);
  syncOrderFilterInputs(); renderOrdersDashboard();
}
function orderTotal(o){ return Number(o.total ?? o.total_amount ?? 0); }
function orderPaid(o){ return Number(o.paid_total ?? o.total_paid ?? 0); }
function orderDebt(o){ return Math.max(0, orderTotal(o)-orderPaid(o)); }
function isOrderPaid(o){ const total=orderTotal(o), paid=orderPaid(o); return total<=0.009 ? paid>=0 : paid+0.009>=total; }
function orderSoldAmount(o){ const total=orderTotal(o), debt=orderDebt(o); return debt>0.009 ? Math.max(0,total-debt) : total; }
function matchesOrderFilters(o){
  if(orderFilters.payment==='PAID' && !isOrderPaid(o)) return false;
  if(orderFilters.payment==='UNPAID' && isOrderPaid(o)) return false;
  const d=dateValue(o.created_at || o.updated_at);
  if(orderFilters.start){ const s=new Date(orderFilters.start+'T00:00:00'); if(d && d<s) return false; }
  if(orderFilters.end){ const e=new Date(orderFilters.end+'T23:59:59'); if(d && d>e) return false; }
  const q=String(orderFilters.client||'').trim().toLowerCase();
  if(q && !String(`${o.customer_name||''} ${o.customer_phone||''} ${o.id||''}`).toLowerCase().includes(q)) return false;
  const debt=orderDebt(o);
  if(orderFilters.debtMin!=='' && debt<Number(orderFilters.debtMin||0)) return false;
  if(orderFilters.debtMax!=='' && debt>Number(orderFilters.debtMax||0)) return false;
  return true;
}
function filteredOrders(){ return (orders||[]).filter(matchesOrderFilters); }
function syncOrderFilterInputs(){
  if($('#filterPayment')) $('#filterPayment').value=orderFilters.payment;
  if($('#filterStart')) $('#filterStart').value=orderFilters.start;
  if($('#filterEnd')) $('#filterEnd').value=orderFilters.end;
  if($('#filterClient')) $('#filterClient').value=orderFilters.client;
  if($('#filterDebtMin')) $('#filterDebtMin').value=orderFilters.debtMin;
  if($('#filterDebtMax')) $('#filterDebtMax').value=orderFilters.debtMax;
}
function bindOrderFilters(){
  const map={filterPayment:'payment',filterStart:'start',filterEnd:'end',filterClient:'client',filterDebtMin:'debtMin',filterDebtMax:'debtMax'};
  Object.entries(map).forEach(([id,key])=>{ const el=$('#'+id); if(!el || el.dataset.bound) return; el.dataset.bound='1'; el.addEventListener('input',()=>{orderFilters[key]=el.value; renderOrdersDashboard();}); el.addEventListener('change',()=>{orderFilters[key]=el.value; renderOrdersDashboard();}); });
  $$('[data-order-period]').forEach(btn=>{ if(btn.dataset.bound) return; btn.dataset.bound='1'; btn.onclick=()=>setOrderPeriod(btn.dataset.orderPeriod); });
  $('#clearOrderFilters')?.addEventListener('click',()=>{Object.assign(orderFilters,{payment:'ALL',start:'',end:'',client:'',debtMin:'',debtMax:''});syncOrderFilterInputs();renderOrdersDashboard();});
}
function orderCategorySizeSummary(list){
  const byCat=new Map();
  list.forEach(o=>{
    (o.items||[]).forEach(it=>{
      const qty=Number(it.qty || it.quantity || 0);
      const cat=String(it.category_name || it.subcategory_name || it.product_category_name || 'Sin categoría').trim() || 'Sin categoría';
      const size=[it.size_name || it.size || it.talla, it.sub_size_name || it.sub_size || it.subtalla].filter(Boolean).join(' / ') || 'Sin talla';
      if(!byCat.has(cat)) byCat.set(cat,{qty:0,sizes:new Map()});
      const row=byCat.get(cat); row.qty+=qty; row.sizes.set(size,(row.sizes.get(size)||0)+qty);
    });
  });
  return [...byCat.entries()].sort((a,b)=>b[1].qty-a[1].qty);
}
function renderOrderSummary(list){
  const pieces=list.reduce((a,o)=>a+(o.items||[]).reduce((s,it)=>s+Number(it.qty||it.quantity||0),0),0);
  const sold=list.reduce((a,o)=>a+orderSoldAmount(o),0);
  const debt=list.reduce((a,o)=>a+orderDebt(o),0);
  const rows=orderCategorySizeSummary(list);
  const catsHtml=rows.map(([cat,info])=>`<div class="period-cat-card"><div><b>${cat}</b><strong>${info.qty} pzs</strong></div><p>${[...info.sizes.entries()].map(([s,q])=>`<span>${s}: ${q} pzs</span>`).join('')}</p></div>`).join('') || '<p class="muted">Sin piezas en el periodo seleccionado.</p>';
  const box=$('#ordersPeriodSummary'); if(!box) return;
  box.innerHTML=`<div class="stats kpi-row orders-period-kpis"><div class="stat-box"><span>Pedidos filtrados</span><strong>${list.length}</strong></div><div class="stat-box"><span>Piezas del periodo</span><strong>${pieces}</strong></div><div class="stat-box"><span>Venta cobrada del periodo</span><strong>${money(sold)}</strong></div><div class="stat-box"><span>Deuda pendiente</span><strong>${money(debt)}</strong></div></div><div class="period-breakdown"><h3>Piezas por categoría y talla</h3><div class="period-cat-grid">${catsHtml}</div></div>`;
}
function renderOrdersDashboard(){ const list=filteredOrders(); renderOrderSummary(list); orderAdmin(list); }
function stats(){const pend=orders.filter(o=>o.status==='PENDIENTE').length,del=orders.filter(o=>o.status==='ENTREGADO').length,cancel=orders.filter(o=>o.status==='CANCELADO').length;const unpaid=orders.filter(o=>!isOrderPaid(o)).length;$('#stats').innerHTML=`<div class="stat-box"><span>Total pedidos</span><strong>${orders.length}</strong></div><div class="stat-box"><span>Pendientes</span><strong>${pend}</strong></div><div class="stat-box"><span>Entregados</span><strong>${del}</strong></div><div class="stat-box"><span>No pagados</span><strong>${unpaid}</strong></div><div class="stat-box"><span>Cancelados</span><strong>${cancel}</strong></div>`}
function recent(){const html=(orders||[]).slice(0,8).map(o=>`<div class="list-item"><div class="inline" style="justify-content:space-between"><div><b>Pedido #${o.id}</b><br><span class="small-badge">${o.status}</span></div><b>$${Number(o.total||0).toFixed(2)}</b></div><p>Cliente: ${o.customer_name||'N/A'} | Tipo: ${o.order_type}</p>${o.master_override?'<span class="small-badge">Clave maestra</span>':''}</div>`).join('')||'<p>Sin pedidos.</p>';$('#ordersPreview').innerHTML=html}
function orderAdmin(source=null){const statuses=['PENDIENTE','CONFIRMADO','PROCESANDO','EN_CAMINO','ENTREGADO','DEVUELTO','CANCELADO'];const list=source||orders||[];$('#orderAdminList').innerHTML=(list||[]).map(o=>{const paid=isOrderPaid(o), debt=orderDebt(o); return `<div class="list-item order-admin-card"><div class="inline" style="justify-content:space-between;align-items:center"><div><b>Pedido #${o.id}</b> - ${o.status}<br><span>Cliente: ${o.customer_name||'N/A'} | Cuenta: ${o.payment_account_name||'N/A'}</span><br><small>Total: ${money(orderTotal(o))} · Pagado: ${money(orderPaid(o))} · Deuda: ${money(debt)}</small></div><div class="inline"><span class="small-badge ${paid?'pay-paid':'pay-unpaid'}">${paid?'PAGADO':'NO PAGADO'}</span><select class="status-select" data-id="${o.id}">${statuses.map(s=>`<option ${o.status===s?'selected':''}>${s}</option>`).join('')}</select><input type="file" class="proof-input" data-id="${o.id}" accept="image/*"><button class="primary save-status" data-id="${o.id}">Actualizar</button></div></div></div>`}).join('')||'<p>Sin pedidos con esos filtros.</p>';$$('.save-status').forEach(b=>b.onclick=async()=>{const id=b.dataset.id,fd=new FormData();fd.append('status',$(`.status-select[data-id="${id}"]`).value);const file=$(`.proof-input[data-id="${id}"]`).files[0];if(file)fd.append('payment_proof',file);try{await apiPatch(`/orders/${id}/status`,fd,true);toast('success','estado actualizado');await load()}catch(e){toast('error',e.message)}})}
function renderCart(){$('#cartList').innerHTML=items.map((i,n)=>`<div class="list-item">${i.sku} | Qty ${i.qty} | $${i.total_price}<button class="secondary" data-rm="${n}">Quitar</button></div>`).join('')||'<p>Sin items.</p>';$$('[data-rm]').forEach(b=>b.onclick=()=>{items.splice(Number(b.dataset.rm),1);renderCart()})}
function renderSteps(){$('#stepList').innerHTML=steps.map((s,n)=>`<div class="list-item">${s.color_name||''} | ${s.step_type||''} | ${s.eva_name||''} | ${s.thread_name||''}<button class="secondary" data-srm="${n}">Quitar</button></div>`).join('')||'<p>Sin pasos.</p>';$$('[data-srm]').forEach(b=>b.onclick=()=>{steps.splice(Number(b.dataset.srm),1);renderSteps()})}
async function load(){try{await apiGet('/health');$('#apiStatus').textContent='API conectada';$('#apiStatus').style.borderColor='#16a34a';catalogs=(await apiGet('/catalogs')).data;products=(await apiGet('/products')).data;orders=(await apiGet('/orders')).data;fill();stats();recent();syncOrderFilterInputs();bindOrderFilters();renderOrdersDashboard()}catch(e){$('#apiStatus').textContent='API no disponible';$('#apiStatus').style.borderColor='#dc2626';toast('error',e.message)}}
$$('.nav-btn[data-view]').forEach(b=>b.onclick=()=>openView(b.dataset.view));$$('[data-jump]').forEach(b=>b.onclick=()=>openView(b.dataset.jump));
$('#addOrderItemBtn')?.addEventListener('click',()=>{const id=Number($('#orderVariation').value),p=products.find(x=>Number(x.variation_id)===id),qty=Number($('#orderItemQty').value||0);if(!p||qty<=0)return toast('error','selecciona variación y cantidad válida');items.push({variation_id:id,sku:p.sku,qty,unit_price:Number(p.price||0),total_price:qty*Number(p.price||0)});renderCart()});
$('#addStepBtn')?.addEventListener('click',()=>{steps.push({color_name:$('#stepColor').value,step_order:Number($('#stepOrder').value||1),step_type:$('#stepType').value||'GENERAL',description:$('#stepDescription').value,eva_name:$('#stepEva').value,thread_name:$('#stepThread').value});renderSteps()});
$('#masterKeyBtn')?.addEventListener('click',async()=>{const key=prompt('Clave maestra de planta');if(!key)return;try{await apiPost('/verify-master-key',{key});master=true;$('#masterKeyState').textContent='Activado';toast('success','clave maestra activada')}catch(e){toast('error',e.message)}});
$('#orderForm')?.addEventListener('submit',async e=>{e.preventDefault();if(!items.length)return toast('error','agrega productos al carrito');const subtotal=items.reduce((a,i)=>a+i.total_price,0),shipping=Number($('#orderShippingCost').value||0),discount=Number($('#orderDiscount').value||0);try{await apiPost('/orders',{order_type:$('#orderType').value,customer_id:$('#orderCustomer').value||null,driver_id:$('#orderDriver').value||null,shipping_method_id:$('#orderShipping').value||null,payment_account_id:$('#orderAccount').value||null,shipping_cost:shipping,subtotal,discount_amount:discount,total:subtotal+shipping-discount,status:'PENDIENTE',notes:$('#orderNotes').value,master_override:master,items,steps});toast('success','pedido creado');items=[];steps=[];master=false;$('#masterKeyState').textContent='Desactivado';renderCart();renderSteps();e.target.reset();await load();openView('orders')}catch(err){toast('error',err.message)}});
$$('.catalog-form').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const fields={};new FormData(f).forEach((v,k)=>{if(v!=='')fields[k]=isNaN(v)?v:Number(v)});try{await apiPost('/catalogs',{table:f.dataset.table,fields});toast('success','registro guardado');f.reset();await load()}catch(err){toast('error',err.message)}});
load();
