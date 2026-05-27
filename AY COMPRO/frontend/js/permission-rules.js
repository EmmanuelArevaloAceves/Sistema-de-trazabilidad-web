// V426 - Reglas centralizadas de permisos AY COMPRO
// Objetivo: evitar que permisos móviles, escritorio, notificaciones y dinero se encimen.

export const MOBILE_MODULES = [
  { key:'pos_movil', aliases:['pos_movil','pos_mobile'], page:'phone-pos.html', label:'🛒 POS', area:'pos' },
  { key:'fabrica_movil', aliases:['fabrica_movil','factory_mobile'], page:'phone-factory.html', label:'🏭 Fábrica', area:'factory' },
  { key:'galeria', aliases:['galeria','gallery_mobile'], page:'phone-gallery.html', label:'🖼️ Galería', area:'gallery' },
  { key:'finanzas_movil', aliases:['finanzas_movil','finance_mobile'], page:'phone-finanzas.html?mode=finanzas_movil', label:'💳 Finanzas', area:'finance' },
  { key:'inventario_match', aliases:['inventario_match','inventory_match','match_inventario'], page:'phone-inventory-match.html', label:'🧩 Match', area:'inventory_match' }
];

export const FULL_CORE_PERMISSIONS = [
  'dashboard','pos','orders','products','customers','drivers','billing','movements',
  'users','bordado','costura','finanzas'
];

export function normPerm(v){ return String(v || '').trim().toLowerCase(); }

export function permissionSet(perms=[]){
  return new Set((perms || []).map(normPerm).filter(Boolean));
}

export function authFromStorage(){
  try { return JSON.parse(localStorage.getItem('AY_AUTH_USER') || '{}') || {}; }
  catch { return {}; }
}

export function permissionsFromStorage(){
  return permissionSet(authFromStorage().permissions || []);
}

export function isLegacyAdmin(user={}, perms=[]){
  const p = Array.isArray(perms) ? perms : [...perms];
  const role = normPerm(user.role);
  return !p.length && /(admin|dueño|dueno|owner|super)/.test(role);
}

export function isFullAccess(user={}, perms=[]){
  const set = permissionSet(perms);
  return isLegacyAdmin(user, [...set]) || FULL_CORE_PERMISSIONS.every(k => set.has(k));
}

export function hasPerm(perms=[], keys=[]){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  return keys.some(k => set.has(normPerm(k)));
}

export function hasMoneyAccess(perms=[], user={}){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  return isLegacyAdmin(user, [...set]) || hasPerm(set, [
    'finance_statistics','finanzas_estadisticas','finance/statistics','finanzas/estadisticas',
    'finanzas','finance','finance_accounts','finanzas_movil','finance_mobile'
  ]);
}

export function hasFinanceAccess(perms=[], user={}){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  return isLegacyAdmin(user, [...set]) || hasPerm(set, ['finanzas','finance','finance_accounts','finanzas_movil','finance_mobile']);
}

export function selectedMobileModules(perms=[]){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  return MOBILE_MODULES.filter(m => m.aliases.some(a => set.has(a)));
}

export function isMobileRestricted(perms=[]){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  const selected = selectedMobileModules(set);
  if(!selected.length) return false;
  const mobileAliases = new Set(MOBILE_MODULES.flatMap(m => m.aliases));
  const nonMobile = [...set].filter(k => !mobileAliases.has(k));
  return nonMobile.length === 0;
}

export function mobileLanding(perms=[]){
  const selected = selectedMobileModules(perms);
  return selected[0]?.page || '';
}

export function mobileNavLinks(perms=[], user={}){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  const restricted = isMobileRestricted(set);
  const selected = selectedMobileModules(set);
  if(restricted) return selected;
  const full = [
    { page:'phone-dashboard.html', label:'🏠 Home', area:'home' },
    { page:'phone-pos.html', label:'🛒 POS', area:'pos' },
    { page:'phone-gallery.html', label:'🖼️ Galería', area:'gallery' }
  ];
  if(hasFinanceAccess(set, user)) full.push({ page:'phone-finanzas.html', label:'💳 Finanzas', area:'finance' });
  if(isLegacyAdmin(user, [...set]) || hasPerm(set, ['pos','products','galeria','gallery_mobile','inventario_match','inventory_match','match_inventario'])) {
    full.push({ page:'phone-inventory-match.html', label:'🧩 Match', area:'inventory_match' });
  }
  return full;
}

export function shouldShowBottomNav(perms=[], user={}){
  const selected = selectedMobileModules(perms);
  return !(isMobileRestricted(perms) && selected.length <= 1);
}

export function canAccessPage(page, perms=[], user={}){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  const p = String(page || '').split('/').pop().split('?')[0].toLowerCase();

  if(isFullAccess(user, [...set])) return true;

  if(isMobileRestricted(set)){
    const allowedPages = selectedMobileModules(set).map(m => m.page.split('?')[0].toLowerCase());
    return allowedPages.includes(p);
  }

  if(p === 'home.html' || p === 'pre-index.html') return true;
  if(p === 'home-sessions.html') return hasPerm(set, ['users','email_movements']);
  if(p === 'finanzas.html') return hasFinanceAccess(set, user);
  if(p === 'pos.html') return hasPerm(set, ['dashboard','pos','orders','products','customers','drivers','billing','movements']);
  if(['add-product.html','product.html','product-qr.html'].includes(p)) return hasPerm(set, ['products']);
  if(['accounts.html','shipping.html','sucursales.html'].includes(p)) return hasPerm(set, ['pos']);
  if(p === 'phone-pos.html') return hasPerm(set, ['pos','orders','customers','products','costura','pos_movil','pos_mobile']);
  if(p === 'phone-factory.html') return hasPerm(set, ['bordado','costura','fabrica_movil','factory_mobile']);
  if(['phone-gallery.html','phone-scanner.html'].includes(p)) return hasPerm(set, ['costura','pos','orders','products','customers','galeria','gallery_mobile']);
  if(p === 'phone-finanzas.html') return hasFinanceAccess(set, user);
  if(p === 'phone-inventory-match.html') return hasPerm(set, ['pos','products','galeria','gallery_mobile','inventario_match','inventory_match','match_inventario']);
  if(p.startsWith('factory-') || p === 'fabrica.html') return hasPerm(set, ['bordado']);
  return true;
}

export function firstLanding(user={}, perms=[]){
  const set = permissionSet(perms);

  if(isMobileRestricted(set)) return mobileLanding(set) || 'phone-dashboard.html';

  if(isFullAccess(user, [...set])) return 'home.html';
  if(hasPerm(set, ['fabrica_movil','factory_mobile'])) return 'phone-factory.html';
  if(hasPerm(set, ['pos_movil','pos_mobile'])) return 'phone-pos.html';
  if(hasPerm(set, ['galeria','gallery_mobile'])) return 'phone-gallery.html';
  if(hasPerm(set, ['finanzas_movil','finance_mobile'])) return 'phone-finanzas.html?mode=finanzas_movil';
  if(hasPerm(set, ['inventario_match','inventory_match','match_inventario'])) return 'phone-inventory-match.html';

  if(set.has('bordado') && set.size === 1) return 'phone-factory.html';
  if(set.has('orders') && set.size === 1) return 'phone-pos.html?tab=orders';
  if(hasPerm(set, ['costura'])) return 'phone-dashboard.html';
  if(hasPerm(set, ['dashboard','pos','products','customers','drivers','billing','movements'])) return 'home.html';
  if(hasPerm(set, ['users','email_movements'])) return 'home-sessions.html';
  return 'home.html';
}

export function notificationAreas(perms=[], user={}){
  const set = perms instanceof Set ? perms : permissionSet(perms);
  const legacy = isLegacyAdmin(user, [...set]);
  return {
    pos: legacy || hasPerm(set, ['notifications_pos','pos','orders','pos_movil','pos_mobile']),
    factory: legacy || hasPerm(set, ['notifications_factory','bordado','costura','fabrica_movil','factory_mobile']),
    finance: legacy || hasPerm(set, ['notifications_finance','finance_statistics','finanzas','finance','finance_accounts','finanzas_movil','finance_mobile'])
  };
}
