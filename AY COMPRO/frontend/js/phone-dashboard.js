import { apiGet } from './api.js';
import { $, phoneShell, bottomNav, money, esc, wireGlobalSearch, productDetailHtml, apiGetFast, optimizePhoneImages } from './phone-common.js';
import { authFromStorage, permissionsFromStorage, isMobileRestricted, mobileNavLinks, hasFinanceAccess, hasMoneyAccess, hasPerm, isLegacyAdmin } from './permission-rules.js';

function row(a,b){ return `<div class="phone-row">${a}${b?`<br><small class="muted">${b}</small>`:''}</div>`; }

const user = authFromStorage();
const perms = permissionsFromStorage();
const restricted = isMobileRestricted(perms);
const links = mobileNavLinks(perms, user);
const canInventoryMatch = isLegacyAdmin(user, [...perms]) || hasPerm(perms, ['pos','products','galeria','gallery_mobile','inventario_match','inventory_match','match_inventario']);
const actionLinks = restricted
  ? links
  : [
      { page:'phone-pos.html', label:'🛒 POS móvil' },
      { page:'phone-factory.html', label:'🏭 Fábrica' },
      { page:'phone-scanner.html', label:'🔳 Scanner' },
      { page:'phone-gallery.html', label:'🖼️ Galería' },
      ...(hasFinanceAccess(perms, user) ? [{ page:'phone-finanzas.html', label:'💳 Finanzas' }] : [])
    ].concat(canInventoryMatch ? [{ page:'phone-inventory-match.html', label:'Match inventario' }] : []);

$('#phoneApp').innerHTML = `${phoneShell('Ay Compro Teléfono','Operación móvil')}
<main class="phone-main phone-dashboard-main">
  <section class="phone-card"><h2>Vista móvil</h2><p class="muted">Operación móvil desde teléfono.</p></section>
  <section class="phone-actions">
    ${actionLinks.map(m=>`<a class="phone-action" href="${m.page}"><span>${esc(m.label.split(' ')[0])}</span>${esc(m.label.replace(/^\S+\s*/,''))}</a>`).join('')}
  </section>
  <section class="phone-card"><h2>Resumen rápido</h2><div id="phoneStats" class="phone-list"></div></section>
  <section class="phone-card"><h2>Últimos pedidos</h2><div id="phoneOrders" class="phone-list"></div></section>
</main>${bottomNav()}`;

wireGlobalSearch(r=>{
  if(r?.item) localStorage.setItem('PHONE_LAST_PICK', JSON.stringify(r.item));
  location.href='phone-scanner.html?tab=detalles';
});

async function loadPhone(){
  try{
    const [dash, factory] = await Promise.allSettled([
      apiGetFast('/dashboard/analytics', { ttl: 30000 }),
      apiGetFast('/factory/dashboard', { ttl: 30000 })
    ]);
    const a = dash.status==='fulfilled' ? (dash.value.data || {}) : {};
    const f = factory.status==='fulfilled' ? (factory.value.data || {}) : {};
    const lastWeek = (a.order_weeks||[]).at(-1) || {};
    const canMoney = hasMoneyAccess(perms, user);

    $('#phoneStats').innerHTML = [
      row(`📦 Entregados semana: ${lastWeek.delivered_count||0}`, canMoney ? `Venta: ${money(lastWeek.delivered_total||0)}` : 'Venta oculta por permisos'),
      row(`🏭 Piezas fábrica: ${f.kpis?.pieces_week||0}`, `Pedidos fábrica activos: ${f.kpis?.active_orders||0}`),
      canMoney ? row(`💰 Pagado semana`, `${money((a.order_weeks||[]).at(-1)?.paid_total || 0)}`) : row(`💰 Dinero`, 'Oculto por permisos')
    ].join('');

    const orders = (a.latest_orders || a.recent_orders || []).slice(0,5);
    $('#phoneOrders').innerHTML = orders.length
      ? orders.map(o=>productDetailHtml({
          image_url:o.image_url,
          title:`Pedido #${o.id}`,
          subtitle:o.customer_name||'Cliente',
          meta: canMoney ? money(o.total||0) : 'Total oculto',
          badge:o.status||''
        })).join('')
      : '<div class="phone-row">Sin pedidos recientes.</div>';
    optimizePhoneImages(document);
  }catch(e){
    $('#phoneStats').innerHTML = `<div class="phone-row">No se pudo cargar: ${esc(e.message)}</div>`;
  }
}
loadPhone();
