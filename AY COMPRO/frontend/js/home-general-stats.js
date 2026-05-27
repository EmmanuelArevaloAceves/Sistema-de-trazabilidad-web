import { apiGet } from './api.js';

const $ = (s, r=document)=>r.querySelector(s);
const $$ = (s, r=document)=>[...r.querySelectorAll(s)];
const money = n => '$' + Number(n||0).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2});
const num = n => Number(n||0).toLocaleString('es-MX');
const esc = s => String(s??'').replace(/[&<>'"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const norm = s => String(s||'').trim().toLowerCase();

function currentUser(){ try{return JSON.parse(localStorage.getItem('AY_AUTH_USER')||'{}')}catch{return {}} }
function permSet(){ return new Set((currentUser().permissions||[]).map(norm)); }
function canSeeMoney(){ const p=permSet(); const role=norm(currentUser().role); const legacy=!p.size && /(admin|dueño|owner|super)/.test(role); return legacy || p.has('finance_statistics') || p.has('finanzas_estadisticas') || p.has('finance/statistics') || p.has('finanzas/estadisticas'); }
function todayISO(){ return new Date().toISOString().slice(0,10); }
function startOfWeekISO(){ const d=new Date(); const day=(d.getDay()+6)%7; d.setDate(d.getDate()-day); return d.toISOString().slice(0,10); }
function addMonthsISO(months){ const d=new Date(); d.setMonth(d.getMonth()+months); return d.toISOString().slice(0,10); }
function startOfYearISO(){ return new Date(new Date().getFullYear(),0,1).toISOString().slice(0,10); }
function toDate(v){ if(!v) return null; if(v instanceof Date) return v; const s=String(v); if(/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s.slice(0,10)+'T00:00:00'); const m=s.match(/(\d{2})\/(\d{2})\/(\d{4})/); if(m) return new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`); const d=new Date(s); return Number.isNaN(d.getTime())?null:d; }
function dateInRange(v, from, to){ const d=toDate(v); if(!d) return true; if(from && d < new Date(from+'T00:00:00')) return false; if(to && d > new Date(to+'T23:59:59')) return false; return true; }
function orderDate(o){ return o.created_at || o.updated_at || o.finished_at; }
function orderTotal(o){ return Number(o.total || 0); }
function orderPaid(o){ const total=orderTotal(o); const paid=Number(o.paid_total ?? 0); const debt=Math.max(0, total-paid); return debt>0 ? Math.max(0,total-debt) : total; }
function orderDebt(o){ return Math.max(0, orderTotal(o)-Number(o.paid_total ?? 0)); }
function itemsOf(o){ return Array.isArray(o.items)?o.items:[]; }
function groupAdd(map, key, qty, extra={}){ const k=key||'Sin dato'; const row=map.get(k)||{label:k,qty:0,...extra}; row.qty+=Number(qty||0); map.set(k,row); return row; }
function pctBars(rows, valueKey='qty', maxRows=12){ const max=Math.max(1,...rows.map(r=>Number(r[valueKey]||0))); return rows.slice(0,maxRows).map(r=>`<div class="hgs-bar-row"><div><b>${esc(r.label)}</b>${r.sub?`<small>${esc(r.sub)}</small>`:''}</div><span>${r.format?r.format(r[valueKey]):num(r[valueKey])}</span><i><em style="width:${Math.max(4,Number(r[valueKey]||0)/max*100)}%"></em></i></div>`).join('') || '<p class="hgs-empty">Sin datos para este periodo.</p>'; }
function metric(title,value,sub='',cls=''){ return `<div class="hgs-kpi ${cls}"><small>${esc(title)}</small><b>${esc(value)}</b>${sub?`<span>${esc(sub)}</span>`:''}</div>`; }
function panel(title,desc,html,cls=''){ return `<section class="hgs-panel ${cls}"><div class="hgs-panel-head"><h4>${esc(title)}</h4><p>${esc(desc)}</p></div>${html}</section>`; }
function statusLabel(s){ const v=String(s||'SIN ESTADO').replace(/_/g,' '); return v.charAt(0).toUpperCase()+v.slice(1).toLowerCase(); }

let hgsChartSeq = 0;
const hgsChartStore = new Map();
function shortAxisLabel(label){
  const s=String(label||'');
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(8,10)+'/'+s.slice(5,7);
  if(/^\d{4}-W/.test(s)) return s.replace(/^\d{4}-/,'');
  return s.length>12 ? s.slice(0,12) : s;
}
function pointDetailHtml(point, opts={}){
  const rows = point?.rows || [];
  const fmt = opts.money ? money : num;
  const title = `${point?.label || 'Punto'} · ${fmt(point?.value || 0)}`;
  const subtitle = opts.kind==='factory'
    ? 'Detalle de pedidos de fábrica incluidos en este punto.'
    : 'Detalle de pedidos POS incluidos en este punto.';
  const body = rows.length ? rows.slice(0,18).map(row=>{
    if(opts.kind==='factory'){
      const id = row.id || row.order_id || row.factory_order_id || 'N/A';
      const pieces = Number(row.total_pieces || row.finished_qty || row.assigned_qty || 0);
      const name = row.product_name || row.cap_name || row.design_name || row.customer_name || 'Pedido fábrica';
      return `<div class="hgs-detail-row"><b>Pedido fábrica #${esc(id)}</b><small>${esc(name)} · ${esc(statusLabel(row.status))} · ${num(pieces)} pzs · ${esc(row.created_at || row.finished_at || row.updated_at || '')}</small></div>`;
    }
    const id = row.id || row.order_id || 'N/A';
    const pieces = itemsOf(row).reduce((s,it)=>s+Number(it.qty||0),0);
    return `<button class="hgs-detail-row clickable" type="button" data-open-pos-order="${esc(id)}"><b>Pedido #${esc(id)}</b><small>${esc(row.customer_name || row.client_name || 'Cliente no asignado')} · ${esc(statusLabel(row.status))} · ${num(pieces)} pzs · total ${money(orderTotal(row))} · deuda ${money(orderDebt(row))}</small></button>`;
  }).join('') : '<p class="hgs-empty">Este punto no tiene movimientos para desglosar.</p>';
  return `<div class="hgs-point-detail-card"><div class="hgs-point-detail-head"><div><h5>${esc(title)}</h5><p>${esc(subtitle)}</p></div><button type="button" data-hgs-close-detail>×</button></div>${body}${rows.length>18?`<small class="hgs-detail-more">Mostrando 18 de ${num(rows.length)} movimientos.</small>`:''}</div>`;
}

function isoDay(v){ const d=toDate(v); return d ? d.toISOString().slice(0,10) : 'Sin fecha'; }
function makeDateSeries(from, to, maxPoints=45){
  const start=from?new Date(from+'T00:00:00'):new Date(startOfWeekISO()+'T00:00:00');
  const end=to?new Date(to+'T00:00:00'):new Date(todayISO()+'T00:00:00');
  const days=Math.max(1, Math.round((end-start)/(24*60*60*1000))+1);
  const step=Math.max(1, Math.ceil(days/maxPoints));
  const out=[];
  for(let d=new Date(start); d<=end; d.setDate(d.getDate()+step)) out.push(d.toISOString().slice(0,10));
  if(out[out.length-1]!==end.toISOString().slice(0,10)) out.push(end.toISOString().slice(0,10));
  return out;
}
function aggregateByDate(rows, dateFn, valueFn, from, to){
  const map=new Map(makeDateSeries(from,to).map(d=>[d,{value:0,rows:[]}]));
  (rows||[]).forEach(row=>{
    const d=isoDay(dateFn(row));
    if(d==='Sin fecha') return;
    let bucket=d;
    if(!map.has(bucket)){
      const keys=[...map.keys()].sort();
      bucket=keys.slice().reverse().find(k=>k<=d) || keys[keys.length-1] || d;
      if(!map.has(bucket)) map.set(bucket,{value:0,rows:[]});
    }
    const current=map.get(bucket) || {value:0,rows:[]};
    current.value += Number(valueFn(row)||0);
    current.rows.push(row);
    map.set(bucket,current);
  });
  return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([label,obj])=>({label,value:Number(obj.value||0),rows:obj.rows||[]}));
}
function pointChart(title, desc, data, opts={}){
  const chartId = `hgsChart${++hgsChartSeq}`;
  const series = Array.isArray(data) ? data : [];
  hgsChartStore.set(chartId,{points:series,opts});
  const w=1000,h=340,padL=82,padR=34,padT=38,padB=62;
  const max=Math.max(1,...series.map(d=>Number(d.value||0)));
  const pts=series.map((d,i)=>{
    const x=padL+(i/Math.max(1,series.length-1))*(w-padL-padR);
    const y=padT+(1-(Number(d.value||0)/max))*(h-padT-padB);
    return {...d,x,y};
  });
  const line=pts.map(p=>`${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area=pts.length?`${padL},${h-padB} ${line} ${w-padR},${h-padB}`:'';
  const fmt=opts.money?money:num;
  const fillId=`${chartId}Fill`;
  const context=opts.context || 'Esta gráfica por puntos permite ver la evolución del indicador dentro del periodo filtrado. Da click en cualquier punto para abrir el desglose detallado.';
  const labelStep=Math.max(1,Math.ceil(pts.length/7));
  const yTicks=[0,.25,.5,.75,1].map(r=>({value:max*r,y:padT+(1-r)*(h-padT-padB)}));
  return panel(title, desc, `<div class="hgs-point-chart v316" data-point-chart="1" data-hgs-chart="${chartId}"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(title)}">
    <defs><linearGradient id="${fillId}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2f6df6" stop-opacity=".22"/><stop offset="1" stop-color="#2f6df6" stop-opacity=".03"/></linearGradient></defs>
    ${yTicks.map(t=>`<line class="hgs-point-grid" x1="${padL}" y1="${t.y.toFixed(1)}" x2="${w-padR}" y2="${t.y.toFixed(1)}"></line><text class="hgs-point-y" x="${padL-12}" y="${(t.y+4).toFixed(1)}" text-anchor="end">${esc(fmt(t.value))}</text>`).join('')}
    ${area?`<polygon class="hgs-point-area" points="${area}" fill="url(#${fillId})"></polygon><polyline class="hgs-point-line" points="${line}"></polyline>`:''}
    ${pts.map((p,i)=>`<g class="hgs-point-dot-wrap" tabindex="0" data-hgs-chart-point="${chartId}:${i}"><circle class="hgs-point-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6"></circle><text class="hgs-point-value" x="${p.x.toFixed(1)}" y="${(p.y-13).toFixed(1)}" text-anchor="middle">${esc(fmt(p.value))}</text><title>${esc(p.label)} · ${esc(fmt(p.value))}</title></g>`).join('')}
    ${pts.filter((_,i)=>i===0||i===pts.length-1||i%labelStep===0).map(p=>`<text class="hgs-point-label" x="${p.x.toFixed(1)}" y="${h-22}" text-anchor="middle">${esc(shortAxisLabel(p.label))}</text>`).join('')}
  </svg><div class="hgs-point-context"><b>Qué muestra:</b> ${esc(context)} <span>Haz clic en un punto para abrir/cerrar el detalle.</span></div><div class="hgs-point-detail" id="detail-${chartId}"></div></div>`, 'wide point-panel');
}
function posPointCharts(orders, f, moneyAllowed){
  const charts=[];
  charts.push(pointChart('POS · Pedidos por día','Cantidad de pedidos creados por punto dentro del periodo filtrado.', aggregateByDate(orders, orderDate, ()=>1, f.from, f.to), {context:'Mide el flujo diario de pedidos POS. Sirve para detectar días de alta demanda y comparar operación contra publicidad o temporadas.'}));
  charts.push(pointChart('POS · Piezas vendidas por día','Suma diaria de piezas vendidas en pedidos POS.', aggregateByDate(orders, orderDate, o=>itemsOf(o).reduce((s,it)=>s+Number(it.qty||0),0), f.from, f.to), {context:'Mide cuántas piezas se movieron diariamente. Ayuda a planear compras, inventario y carga operativa.'}));
  if(moneyAllowed){
    charts.push(pointChart('POS · Venta cobrada por día','Dinero efectivamente vendido/cobrado por día: total menos deuda pendiente.', aggregateByDate(orders, orderDate, orderPaid, f.from, f.to), {money:true,context:'Muestra la venta cobrada diaria. Si un pedido tiene deuda, solo cuenta la parte cubierta; si no tiene deuda, cuenta el total a pagar.'}));
    charts.push(pointChart('POS · Deuda generada por día','Saldo pendiente acumulado por fecha de pedido.', aggregateByDate(orders, orderDate, orderDebt, f.from, f.to), {money:true,context:'Muestra cuánto saldo pendiente se originó por día. Sirve para revisar riesgo de cobranza y clientes con crédito pendiente.'}));
  }
  return charts.join('');
}
function factoryPointCharts(factory, f){
  const all=[...(factory.created_orders||[]),...(factory.finished_orders||[])];
  const finished=factory.finished_orders||[];
  return [
    pointChart('Fábrica · Pedidos ingresados por día','Cantidad de pedidos de fábrica creados dentro del periodo.', aggregateByDate(all, o=>o.created_at||o.updated_at, ()=>1, f.from, f.to), {context:'Mide la carga diaria que entra a producción. Sirve para anticipar saturación y asignar operadores.'}),
    pointChart('Fábrica · Piezas terminadas por día','Piezas cerradas o terminadas por día.', aggregateByDate(finished, o=>o.finished_at||o.updated_at||o.created_at, o=>Number(o.finished_qty||o.total_pieces||o.assigned_qty||0), f.from, f.to), {context:'Mide producción terminada diariamente. Sirve para comparar eficiencia real contra los pedidos ingresados.'})
  ].join('');
}
function filterOrders(orders, f){ return (orders||[]).filter(o=>dateInRange(orderDate(o), f.from, f.to)); }
function filterFactory(factoryLists, f){ const c=(factoryLists.created_orders||[]).filter(o=>dateInRange(o.created_at, f.from, f.to)); const done=(factoryLists.finished_orders||[]).filter(o=>dateInRange(o.finished_at||o.updated_at, f.from, f.to)); return {created_orders:c, finished_orders:done}; }
function categorySizeRows(orders){ const map=new Map(); (orders||[]).forEach(o=>itemsOf(o).forEach(it=>{ const cat=it.subcategory_name||it.category_name||'Sin categoría'; const size=[it.size_name,it.sub_size_name].filter(Boolean).join(' / ')||'Sin talla'; groupAdd(map, `${cat} · ${size}`, Number(it.qty||0), {sub:cat}); })); return [...map.values()].sort((a,b)=>b.qty-a.qty); }
function topClients(orders){ const map=new Map(); (orders||[]).forEach(o=>{ const k=o.customer_name||'Cliente ambulante'; const r=map.get(k)||{label:k,qty:0,total:0,debt:0,orders:[]}; r.qty+=1; r.total+=orderPaid(o); r.debt+=orderDebt(o); r.orders.push(o); map.set(k,r); }); return [...map.values()].sort((a,b)=>b.total-a.total || b.qty-a.qty); }
function topShipping(orders){ const map=new Map(); (orders||[]).forEach(o=>{ const k=o.shipping_method_name||'Sin envío'; const r=groupAdd(map,k,1); r.money=(r.money||0)+orderPaid(o); }); return [...map.values()].sort((a,b)=>b.qty-a.qty); }
function accountRows(orders){ const map=new Map(); (orders||[]).forEach(o=>{ const k=o.payment_account_name||'Sin cuenta'; const r=groupAdd(map,k,1); r.money=(r.money||0)+orderPaid(o); r.debt=(r.debt||0)+orderDebt(o); }); return [...map.values()].sort((a,b)=>(b.money||0)-(a.money||0)); }
function orderStatusRows(orders){ const map=new Map(); (orders||[]).forEach(o=>groupAdd(map,statusLabel(o.status),1)); return [...map.values()].sort((a,b)=>b.qty-a.qty); }
function factoryStatusRows(list){ const map=new Map(); [...(list.created_orders||[]),...(list.finished_orders||[])].forEach(o=>groupAdd(map,statusLabel(o.status),1)); return [...map.values()].sort((a,b)=>b.qty-a.qty); }
function factoryProductRows(list){ const map=new Map(); [...(list.created_orders||[]),...(list.finished_orders||[])].forEach(o=>{ const name=o.product_name||o.cap_name||o.cap_model_name||o.design_name||'Pedido fábrica'; groupAdd(map,name,Number(o.total_pieces||o.assigned_qty||o.finished_qty||0)); }); return [...map.values()].sort((a,b)=>b.qty-a.qty); }
function productionVsStock(factoryDash, products){ const stockByName=new Map(); (products||[]).forEach(p=>{ const name=norm(p.name||p.product_name); if(!name) return; const vars=p.variations||[]; const stock=vars.length?vars.reduce((s,v)=>s+Number(v.qty||v.stock||0),0):Number(p.total_stock||p.stock||p.qty||0); stockByName.set(name,{label:p.name||p.product_name, stock}); }); const rows=[]; (factoryDash.top_products||[]).forEach(fp=>{ const key=norm(fp.product_name); const match=stockByName.get(key); if(match) rows.push({label:match.label, produced:Number(fp.pieces||0), stock:Number(match.stock||0)}); }); return rows.sort((a,b)=>b.produced-a.produced).slice(0,12); }
function dualBars(rows){ const max=Math.max(1,...rows.flatMap(r=>[r.produced,r.stock])); return rows.map(r=>`<div class="hgs-dual-row"><b>${esc(r.label)}</b><div class="hgs-dual-lines"><span>Producción ${num(r.produced)}</span><i><em style="width:${r.produced/max*100}%"></em></i><span>Stock POS ${num(r.stock)}</span><i class="stock"><em style="width:${r.stock/max*100}%"></em></i></div></div>`).join('') || '<p class="hgs-empty">No encontré productos con relación directa entre producción y stock POS.</p>'; }
function clientCards(rows, moneyAllowed){ return rows.slice(0,10).map((r,idx)=>`<button class="hgs-client" data-hgs-client="${idx}" type="button"><span>#${idx+1}</span><b>${esc(r.label)}</b><small>${num(r.qty)} pedidos${moneyAllowed?` · ${money(r.total)} cobrado · deuda ${money(r.debt)}`:''}</small></button>`).join('') || '<p class="hgs-empty">Sin clientes.</p>'; }
function clientOrdersHtml(client){ return `<div class="hgs-client-orders"><h4>Pedidos de ${esc(client.label)}</h4>${client.orders.map(o=>`<button type="button" data-open-pos-order="${esc(o.id)}"><b>Pedido #${esc(o.id)}</b><small>${esc(statusLabel(o.status))} · ${esc(orderDate(o)||'Sin fecha')} · ${money(orderTotal(o))} · deuda ${money(orderDebt(o))}</small></button>`).join('')}</div>`; }

let state={orders:[],factoryDash:null,factoryLists:{created_orders:[],finished_orders:[]},products:[],lastClients:[]};
function ensureGeneralStatsPermission(){
  if(canSeeMoney()) return true;
  const root=$('#homeGeneralStatsCard') || document.body;
  root.innerHTML='<div class="hgs-error"><b>Sin permiso de Finanzas/estadísticas.</b><br>Este módulo solo está disponible para usuarios con permiso Finanzas/estadísticas.</div>';
  return false;
}
function filters(){ return {from:$('#hgsFrom')?.value||startOfWeekISO(), to:$('#hgsTo')?.value||todayISO(), pos:$('#hgsOnlyPos')?.checked!==false, factory:$('#hgsOnlyFactory')?.checked!==false}; }
async function loadData(){ const box=$('#homeGeneralStatsBody'); if(!box) return; box.innerHTML='<div class="hgs-loading">Cargando estadísticas generales…</div>'; const [ordersRes, factoryDashRes, factoryListsRes, productsRes]=await Promise.allSettled([apiGet('/orders'), apiGet('/factory/dashboard'), apiGet('/factory/orders'), apiGet('/products?limit=1000')]); state.orders=ordersRes.value?.data||[]; state.factoryDash=factoryDashRes.value?.data||{}; state.factoryLists=factoryListsRes.value?.data||{created_orders:[],finished_orders:[]}; state.products=productsRes.value?.data||[]; renderStats(); }
function renderStats(){ const box=$('#homeGeneralStatsBody'); if(!box) return; const f=filters(); const moneyAllowed=canSeeMoney(); const posOrders=f.pos?filterOrders(state.orders,f):[]; const factory=f.factory?filterFactory(state.factoryLists,f):{created_orders:[],finished_orders:[]}; const factoryAll=[...factory.created_orders,...factory.finished_orders]; const pieces=posOrders.reduce((s,o)=>s+itemsOf(o).reduce((a,it)=>a+Number(it.qty||0),0),0); const sold=posOrders.reduce((s,o)=>s+orderPaid(o),0); const debt=posOrders.reduce((s,o)=>s+orderDebt(o),0); const factoryPieces=factoryAll.reduce((s,o)=>s+Number(o.total_pieces||o.finished_qty||o.assigned_qty||0),0); const lowMaterials=(state.factoryDash.materials||[]).filter(m=>Number(m.current_qty)<=Number(m.min_qty||0)).length; const clients=topClients(posOrders); state.lastClients=clients;
  const kpis=[metric('Pedidos POS',num(posOrders.length),'en filtro'), metric('Piezas POS',num(pieces),'por categorías y tallas'), metric('Pedidos fábrica',num(factoryAll.length),'activos + terminados'), metric('Piezas fábrica',num(factoryPieces),'en filtro'), metric('Material bajo mínimo',num(lowMaterials),'alertas de fábrica')];
  if(moneyAllowed){ kpis.splice(2,0,metric('Venta cobrada',money(sold),'total - deuda','money'), metric('Deuda pendiente',money(debt),'saldo por cobrar','debt')); }
  box.innerHTML=`<div class="hgs-kpis">${kpis.join('')}</div><div class="hgs-grid">
  ${f.pos?posPointCharts(posOrders,f,moneyAllowed):''}
  ${f.factory?factoryPointCharts(factory,f):''}
  ${f.pos?panel('POS · Piezas por categoría y talla','Cantidad vendida en el periodo agrupada por subcategoría y talla.',pctBars(categorySizeRows(posOrders))):''}
  ${f.pos&&moneyAllowed?panel('POS · Finanzas por cuenta','Suma cobrada y pedidos ligados a cada cuenta de pago.',pctBars(accountRows(posOrders).map(r=>({...r,qty:r.money,format:money,sub:`${num(r.qty)} pedidos · deuda ${money(r.debt||0)}`})),'qty')):''}
  ${f.pos?panel('POS · Paqueterías más usadas','Ranking de métodos de envío usados por pedido.',pctBars(topShipping(posOrders).map(r=>({...r,sub:moneyAllowed?money(r.money||0):`${num(r.qty)} pedidos`})))):''}
  ${f.pos?panel('POS · Estado de pedidos','Distribución de pedidos por estado.',pctBars(orderStatusRows(posOrders))):''}
  ${f.pos?panel('POS · Top clientes','Da click en un cliente para ver todos sus pedidos; al abrir un pedido te mando al pedido real en POS.',clientCards(clients,moneyAllowed)+'<div id="hgsClientOrders"></div>','wide'):''}
  ${f.factory?panel('Fábrica · Estados de producción','Pedidos activos y terminados por estado.',pctBars(factoryStatusRows(factory))):''}
  ${f.factory?panel('Fábrica · Productos más producidos','Piezas fabricadas por producto/modelo.',pctBars(factoryProductRows(factory))):''}
  ${f.factory?panel('Fábrica · Operadores','Cierres y piezas por operador según dashboard de fábrica.',pctBars((state.factoryDash.operators||[]).map(o=>({label:o.full_name,qty:o.pieces_done,sub:`${num(o.orders_done)} pedidos`})))):''}
  ${f.factory?panel('Fábrica · Materiales críticos','Materiales con stock cercano o menor al mínimo configurado.',pctBars((state.factoryDash.materials||[]).map(m=>({label:m.name,qty:Number(m.current_qty||0),sub:`Mínimo ${num(m.min_qty||0)} ${m.unit||''}`})).sort((a,b)=>a.qty-b.qty))):''}
  ${f.pos&&f.factory?panel('Producción vs stock POS','Contrapone piezas mandadas desde producción contra stock actual POS en productos con relación directa por nombre.',dualBars(productionVsStock(state.factoryDash,state.products)),'wide'):''}
  </div>`;
  bindDynamic();
}
function bindDynamic(){
  $$('[data-hgs-client]').forEach(btn=>btn.onclick=()=>{ const idx=Number(btn.dataset.hgsClient); const target=$('#hgsClientOrders'); if(!target) return; target.innerHTML=clientOrdersHtml(state.lastClients[idx]); bindDynamic(); });
  $$('[data-open-pos-order]').forEach(btn=>btn.onclick=()=>{ localStorage.setItem('AY_OPEN_ORDER_ID',btn.dataset.openPosOrder); location.href='pos.html#orders'; });
  $$('[data-hgs-chart-point]').forEach(el=>{
    el.onclick=(ev)=>{
      ev.stopPropagation();
      const [chartId, idxRaw]=String(el.dataset.hgsChartPoint||'').split(':');
      const chart=hgsChartStore.get(chartId);
      const target=$(`#detail-${chartId}`);
      if(!chart || !target) return;
      const idx=Number(idxRaw);
      if(target.dataset.openPoint===String(idx)){ target.innerHTML=''; target.dataset.openPoint=''; return; }
      target.dataset.openPoint=String(idx);
      target.innerHTML=pointDetailHtml(chart.points[idx], chart.opts || {});
      bindDynamic();
    };
    el.onkeydown=(ev)=>{ if(ev.key==='Enter' || ev.key===' '){ ev.preventDefault(); el.click(); } };
  });
  $$('[data-hgs-close-detail]').forEach(btn=>btn.onclick=()=>{ const box=btn.closest('.hgs-point-detail'); if(box){ box.innerHTML=''; box.dataset.openPoint=''; } });
}
function setPeriod(p){ if(p==='week'){$('#hgsFrom').value=startOfWeekISO();$('#hgsTo').value=todayISO();} if(p==='month'){$('#hgsFrom').value=addMonthsISO(-1);$('#hgsTo').value=todayISO();} if(p==='6m'){$('#hgsFrom').value=addMonthsISO(-6);$('#hgsTo').value=todayISO();} if(p==='year'){$('#hgsFrom').value=startOfYearISO();$('#hgsTo').value=todayISO();} renderStats(); }
function downloadAudit(){
  const f=filters();
  const moneyAllowed=canSeeMoney();
  const source=$('#homeGeneralStatsBody');
  const body=source?.innerHTML||'';
  const win=window.open('','_blank');
  if(!win) return alert('El navegador bloqueó la ventana de impresión. Permite popups para descargar la auditoría.');
  const auditCss = `
    @page{size:A4 landscape;margin:10mm;}
    *{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}
    html,body{margin:0;padding:0;background:#eaf2ff;color:#0f172a;font-family:Arial,Helvetica,sans-serif;}
    body{padding:0;}
    .audit-toolbar{position:sticky;top:0;z-index:999;background:#0b1d74;color:#fff;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;gap:10px;box-shadow:0 6px 22px rgba(15,23,42,.18)}
    .audit-toolbar button{border:0;border-radius:999px;background:#2563eb;color:#fff;font-weight:900;padding:10px 16px;cursor:pointer;}
    .audit-doc{width:277mm;margin:0 auto;padding:10mm 0;}
    .audit-page{width:277mm;min-height:190mm;background:#fff;border:1px solid #dbe7fb;border-radius:18px;box-shadow:0 18px 45px rgba(15,23,42,.12);padding:10mm;margin:0 auto 10mm;page-break-after:always;break-after:page;overflow:hidden;}
    .audit-page:last-child{page-break-after:auto;break-after:auto;}
    .audit-cover{display:flex;align-items:center;justify-content:space-between;gap:18px;border-bottom:1px solid #dbe7fb;padding-bottom:12px;margin-bottom:14px;}
    .audit-cover h1{margin:0;font-size:28px;line-height:1.05;letter-spacing:-.03em;}
    .audit-cover p{margin:6px 0 0;color:#52627a;font-size:13px;}
    .audit-badge{background:#eaf2ff;color:#1d4ed8;border:1px solid #cfe0ff;border-radius:999px;padding:10px 14px;font-weight:900;white-space:nowrap;}
    .audit-unit{break-inside:avoid;page-break-inside:avoid;margin-bottom:10mm;}
    .hgs-kpis{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important;margin-bottom:8mm!important;}
    .hgs-kpi{background:#f8fbff!important;border:1px solid #dbe7fb!important;border-radius:16px!important;padding:12px!important;min-height:78px!important;box-shadow:none!important;}
    .hgs-kpi small{display:block;color:#52627a;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;}
    .hgs-kpi b{display:block;margin-top:4px;font-size:22px;line-height:1.1;color:#001438;}
    .hgs-kpi span{display:block;margin-top:3px;font-size:11px;color:#64748b;}
    .hgs-grid{display:block!important;}
    .hgs-panel{width:100%!important;break-inside:avoid!important;page-break-inside:avoid!important;margin:0 0 8mm!important;border:1px solid #dbe7fb!important;border-radius:18px!important;padding:14px!important;background:#fff!important;box-shadow:none!important;overflow:hidden!important;}
    .hgs-panel.wide{grid-column:auto!important;}
    .hgs-panel-head{margin-bottom:10px!important;}
    .hgs-panel-head h4{margin:0 0 4px!important;font-size:18px!important;line-height:1.2!important;color:#001438!important;}
    .hgs-panel-head p{margin:0!important;font-size:12px!important;color:#52627a!important;}
    .hgs-point-chart{height:auto!important;min-height:auto!important;overflow:visible!important;}
    .hgs-point-chart svg{display:block!important;width:100%!important;height:108mm!important;max-height:108mm!important;border:1px solid #dbe7fb!important;border-radius:16px!important;background:#fff!important;overflow:visible!important;}
    .hgs-point-context{display:block!important;margin-top:8px!important;border:1px solid #dbe7fb!important;background:#f8fbff!important;border-radius:12px!important;padding:8px 10px!important;font-size:11px!important;line-height:1.35!important;color:#475569!important;}
    .hgs-point-context span{display:block;margin-top:2px;color:#64748b;}
    .hgs-point-detail{display:none!important;}
    .hgs-point-grid{stroke:#d8e3f5!important;stroke-width:1!important;}
    .hgs-point-area{opacity:1!important;}
    .hgs-point-line{fill:none!important;stroke:#2563eb!important;stroke-width:3!important;stroke-linecap:round!important;stroke-linejoin:round!important;}
    .hgs-point-dot{fill:#2563eb!important;stroke:#fff!important;stroke-width:4!important;}
    .hgs-point-value{font-size:12px!important;font-weight:900!important;fill:#1d4ed8!important;paint-order:stroke!important;stroke:#fff!important;stroke-width:4px!important;stroke-linejoin:round!important;}
    .hgs-point-label,.hgs-point-y{font-size:11px!important;font-weight:800!important;fill:#52627a!important;}
    .hgs-bar-row,.hgs-dual-row{break-inside:avoid!important;page-break-inside:avoid!important;background:#f8fbff!important;border:1px solid #e4ecfb!important;border-radius:14px!important;padding:9px 10px!important;margin-bottom:7px!important;}
    .hgs-bar-row{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;gap:10px!important;align-items:center!important;}
    .hgs-bar-row b,.hgs-dual-row b{font-size:12px!important;color:#0f172a!important;}
    .hgs-bar-row small{display:block;font-size:10px!important;color:#64748b!important;white-space:normal!important;}
    .hgs-bar-row span{font-size:12px!important;font-weight:900!important;color:#1d4ed8!important;}
    .hgs-bar-row i,.hgs-dual-row i{grid-column:1/-1;display:block!important;height:8px!important;background:#eaf2ff!important;border-radius:999px!important;overflow:hidden!important;}
    .hgs-bar-row i em,.hgs-dual-row i em{display:block!important;height:100%!important;background:#2563eb!important;border-radius:999px!important;}
    .hgs-dual-lines{display:grid!important;grid-template-columns:95px minmax(0,1fr)!important;gap:5px 8px!important;align-items:center!important;margin-top:6px!important;}
    .hgs-dual-lines span{font-size:11px!important;color:#52627a!important;}
    .hgs-dual-lines i.stock em{background:#22c55e!important;}
    .hgs-client,.hgs-client-orders button,.hgs-detail-row{break-inside:avoid!important;page-break-inside:avoid!important;}
    .hgs-client{width:100%!important;display:grid!important;grid-template-columns:38px minmax(0,1fr)!important;gap:8px!important;align-items:center!important;text-align:left!important;background:#f8fbff!important;border:1px solid #dbe7fb!important;border-radius:14px!important;padding:9px 10px!important;margin-bottom:7px!important;color:#0f172a!important;}
    .hgs-client span{background:#eaf2ff;color:#1d4ed8;border-radius:999px;padding:6px;text-align:center;font-weight:900;}
    .hgs-client b{font-size:12px!important;}
    .hgs-client small{display:block;font-size:10px!important;color:#64748b!important;}
    button{pointer-events:none;}
    .audit-context{font-size:11px;color:#475569;background:#f8fbff;border:1px solid #dbe7fb;border-radius:12px;padding:8px 10px;margin-top:7px;line-height:1.35;}
    @media print{
      html,body{background:#fff!important;}
      .audit-toolbar{display:none!important;}
      .audit-doc{width:auto;margin:0;padding:0;}
      .audit-page{width:auto;min-height:190mm;margin:0;border:0;border-radius:0;box-shadow:none;padding:0;overflow:hidden;}
      .audit-page:not(:last-child){page-break-after:always;break-after:page;}
      .hgs-panel{border-color:#dbe7fb!important;}
    }
  `;
  const paginationScript = `
    function contextFor(el){
      var title=(el.querySelector('.hgs-panel-head h4')||{}).textContent||'';
      if(/punto|día|semana|producción|POS|Fábrica/i.test(title)) return 'Esta visualización queda plasmada con el mismo contenido de la página y permite auditar el comportamiento del indicador en el periodo filtrado. Si el bloque no cabe completo, se mueve a una hoja A4 nueva para evitar cortes.';
      if(/cliente/i.test(title)) return 'Este bloque permite identificar clientes principales y pedidos relacionados dentro del periodo filtrado.';
      if(/paqueter/i.test(title)) return 'Este bloque muestra la concentración de envíos por paquetería o método de entrega.';
      if(/finanza|cuenta|deuda|cobrad/i.test(title)) return 'Este bloque resume importes, cuentas, cobros y saldos visibles solo con permiso de Finanzas/estadísticas.';
      return 'Este bloque resume información operativa filtrada para auditoría y toma de decisiones.';
    }
    function makePage(doc){ var page=doc.createElement('section'); page.className='audit-page'; return page; }
    function paginate(){
      var doc=document;
      var raw=doc.getElementById('auditRaw');
      var pages=doc.getElementById('auditPages');
      if(!raw||!pages) return;
      pages.innerHTML='';
      var page=makePage(doc);
      page.innerHTML='<div class="audit-cover"><div><h1>Auditoría general Ay Compro</h1><p>Periodo: ${esc(f.from)} a ${esc(f.to)} · POS: ${f.pos?'sí':'no'} · Fábrica: ${f.factory?'sí':'no'} · Finanzas: ${moneyAllowed?'visibles':'ocultas por permiso'}</p></div><div class="audit-badge">A4 · Auditoría</div></div>';
      pages.appendChild(page);
      var maxHeight=Math.floor(page.getBoundingClientRect().height - 18);
      var units=[];
      var kpis=raw.querySelector('.hgs-kpis');
      if(kpis) units.push(kpis.cloneNode(true));
      raw.querySelectorAll('.hgs-panel').forEach(function(panel){ units.push(panel.cloneNode(true)); });
      units.forEach(function(unit){
        unit.classList.add('audit-unit');
        if(unit.classList.contains('hgs-panel') && !unit.querySelector('.audit-context')){
          var c=doc.createElement('div'); c.className='audit-context'; c.textContent=contextFor(unit); unit.appendChild(c);
        }
        page.appendChild(unit);
        if(page.scrollHeight > maxHeight && page.children.length>2){
          page.removeChild(unit);
          page=makePage(doc);
          pages.appendChild(page);
          page.appendChild(unit);
        }
        if(unit.scrollHeight > maxHeight){
          unit.style.transformOrigin='top left';
          unit.style.maxHeight='none';
          var scale=Math.max(.72, Math.min(1, (maxHeight-8)/unit.scrollHeight));
          unit.style.transform='scale('+scale+')';
          unit.style.width=(100/scale)+'%';
          unit.style.marginBottom=(-unit.scrollHeight*(1-scale)+18)+'px';
        }
      });
      raw.remove();
    }
    window.addEventListener('load',function(){ setTimeout(function(){ paginate(); setTimeout(function(){ window.print(); },350); },450); });
  `;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Auditoría Ay Compro</title><link rel="stylesheet" href="css/styles.css"><style>${auditCss}</style></head><body><div class="audit-toolbar"><b>Auditoría general Ay Compro</b><button onclick="window.print()">Imprimir / guardar PDF</button></div><main class="audit-doc"><div id="auditRaw">${body}</div><div id="auditPages"></div></main><script>${paginationScript}<\/script></body></html>`);
  win.document.close();
}
function init(){ const root=$('#homeGeneralStatsCard'); if(!root) return; if(!ensureGeneralStatsPermission()) return; $('#hgsFrom').value=startOfWeekISO(); $('#hgsTo').value=todayISO(); ['hgsFrom','hgsTo','hgsOnlyPos','hgsOnlyFactory'].forEach(id=>$('#'+id)?.addEventListener('change',renderStats)); $$('[data-hgs-period]').forEach(b=>b.onclick=()=>setPeriod(b.dataset.hgsPeriod)); $('#hgsDownloadAudit')?.addEventListener('click',downloadAudit); $('#hgsRefresh')?.addEventListener('click',loadData); loadData().catch(e=>{ $('#homeGeneralStatsBody').innerHTML=`<div class="hgs-error">${esc(e.message||'No se pudieron cargar las estadísticas.')}</div>`; }); }
init();
