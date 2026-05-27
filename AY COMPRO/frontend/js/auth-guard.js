import { apiPost } from './api.js';
import { applyTheme, getSavedTheme } from './theme.js';
import { enforceMaintenance, loadPlatformConfig } from './platform-config.js';
import { normPerm, firstLanding, canAccessPage, isMobileRestricted, mobileLanding } from './permission-rules.js';

function publicPage(){
  return /(?:^|\/)(index|reset-password)\.html$/i.test(location.pathname) || /\/$/.test(location.pathname);
}
function pageName(){
  return String(location.pathname.split('/').pop() || 'home.html').toLowerCase();
}
function addWatermark(){
  if(document.querySelector('.ay-watermark')) return;
  const d=document.createElement('div');
  d.className='ay-watermark';
  d.textContent='AY COMPRO.COM.MX';
  document.body.appendChild(d);
}

(async()=>{
  const platform = await loadPlatformConfig();
  if(!localStorage.getItem('AY_THEME') && platform?.defaultTheme) applyTheme(platform.defaultTheme);
  else applyTheme(getSavedTheme());
  addWatermark();
  if(publicPage()) return;

  const token = localStorage.getItem('AY_AUTH_TOKEN') || '';
  if(!token){ location.replace('index.html'); return; }

  try{
    const res = await apiPost('/auth/validate', { token });
    const user = res.data?.user || {};
    const permissions = (res.data?.permissions || []).map(normPerm).filter(Boolean);
    const authUser = { ...user, permissions };

    localStorage.setItem('AY_AUTH_USER', JSON.stringify(authUser));
    localStorage.setItem('AY_SESSION_USER', JSON.stringify({ ...authUser, name:user.full_name || user.username }));
    document.body.dataset.permissions = permissions.join(',');

    if(enforceMaintenance(platform, authUser)) return;

    if(isMobileRestricted(permissions)){
      const current = pageName();
      if(!canAccessPage(current, permissions, user)){
        location.replace(mobileLanding(permissions) || firstLanding(user, permissions));
        return;
      }
    }

    if(!canAccessPage(pageName(), permissions, user)){
      location.replace(firstLanding(user, permissions));
      return;
    }
  }catch(e){
    localStorage.removeItem('AY_AUTH_TOKEN');
    location.replace('index.html');
  }
})();
