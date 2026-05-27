import { permissionsFromStorage, authFromStorage, isFullAccess, hasPerm, hasFinanceAccess, hasMoneyAccess } from './permission-rules.js';

const perms = () => permissionsFromStorage();
const auth = () => authFromStorage();

function hide(el){ if(el) el.style.display='none'; }

function platformConfig(){
  try { return JSON.parse(localStorage.getItem('AY_PLATFORM_CONFIG') || '{}'); } catch { return {}; }
}

function absoluteUrl(url){
  try { return new URL(String(url || '').trim(), location.href); } catch { return null; }
}

function comparableUrl(url){
  const parsed = absoluteUrl(url);
  if(!parsed) return '';
  parsed.hash = '';
  parsed.search = '';
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/,'')}`.toLowerCase();
}

function developerTarget(){
  const cfg = platformConfig();
  const primary = cfg.developerUrlPrimary || 'https://aycompro-pos-web-production.up.railway.app/home.html';
  const secondary = cfg.developerUrlSecondary || 'https://sistema.aycompro.com.mx/home.html';
  const current = comparableUrl(location.href);
  const first = comparableUrl(primary);
  const second = comparableUrl(secondary);
  if(second && current === first) return secondary;
  if(first && current === second) return primary;
  return primary || secondary || 'home.html';
}

function ensureDeveloperButton(){
  const p = perms();
  if(!hasPerm(p, ['developer'])) return;
  const top=document.querySelector('.pre-top');
  if(!top || document.querySelector('#developerModeBtn')) return;
  const cfg = platformConfig();
  const a=document.createElement('a');
  a.id='developerModeBtn';
  a.className='developer-mode-btn';
  a.href=developerTarget();
  a.textContent=cfg.texts?.developerMode || 'Modo desarrollador';
  a.title='Alternar entre los dos homes configurados para desarrollador';
  a.addEventListener('click',()=>{ a.href=developerTarget(); });
  top.appendChild(a);
}

function applyCards(){
  const p = perms();
  const u = auth();
  const full = isFullAccess(u, [...p]);

  const pos=document.querySelector('.dash-card.pos');
  const factory=document.querySelector('.dash-card.factory');
  const phone=document.querySelector('.dash-card.phone');
  const admin=document.querySelector('.dash-card.admin');
  const stats=document.querySelector('.dash-card.stats');
  const finance=document.querySelector('.dash-card.finance');

  if(pos && !(full || hasPerm(p, ['dashboard','pos','orders','products','customers','drivers','billing','movements','pos_movil','pos_mobile']))) hide(pos);
  if(factory && !(full || hasPerm(p, ['bordado','costura','fabrica_movil','factory_mobile']))) hide(factory);
  if(phone && !(full || hasPerm(p, ['orders','pos','products','customers','costura','bordado','pos_movil','pos_mobile','fabrica_movil','factory_mobile','galeria','gallery_mobile','finanzas_movil','finance_mobile']))) hide(phone);
  if(admin && !(full || hasPerm(p, ['users','email_movements']))) hide(admin);
  if(stats && !(full || hasMoneyAccess(p, u))) hide(stats);
  if(finance && !(full || hasFinanceAccess(p, u))) hide(finance);

  ensureDeveloperButton();
}

applyCards();
