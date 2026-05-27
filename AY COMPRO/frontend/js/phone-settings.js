import { $, phoneShell, bottomNav, esc, safeImg, toast } from './phone-common.js';
import { initThemeToggle } from './theme.js';
import { openProfileImageUploader, userImageUrl } from './profile-image-uploader.js';

function readJson(key, fallback){
  try{ return JSON.parse(localStorage.getItem(key)||'') || fallback; }catch{ return fallback; }
}
function user(){
  return readJson('AY_AUTH_USER', null) || readJson('AY_SESSION_USER', null) || readJson('AY_HOME_SESSIONS', [])[0] || {};
}
function notifStatus(){
  const api = window.AYComproPwaNotifications;
  if(api?.status) return api.status();
  return { enabled: localStorage.getItem('AY_PWA_NOTIFICATIONS_ENABLED_V1') === '1', permission: ('Notification' in window) ? Notification.permission : 'unsupported' };
}
function renderStatus(){
  const s = notifStatus();
  const label = s.permission === 'unsupported' ? 'No soportadas' : s.enabled && s.permission === 'granted' ? 'Activas' : s.permission === 'denied' ? 'Bloqueadas' : 'Pendientes';
  const cls = s.enabled && s.permission === 'granted' ? 'ok' : s.permission === 'denied' ? 'bad' : 'warn';
  const el = $('#notifStatus');
  if(el) el.innerHTML = `<span class="phone-status-dot ${cls}"></span><b>${esc(label)}</b><small>Permiso: ${esc(s.permission)}</small>`;
}
function render(){
  const u = user();
  const name = u.name || u.full_name || u.username || 'Usuario';
  const email = u.email || u.mail || 'Sin correo registrado';
  const role = u.role || u.type || 'Usuario';
  const img = userImageUrl(u);
  $('#phoneApp').innerHTML = `${phoneShell('Configuración','Perfil y notificaciones')}
  <main class="phone-main phone-settings-main">
    <section class="phone-card phone-settings-hero">
      <div class="phone-profile-row">
        <img src="${esc(img)}" alt="Perfil" onerror="this.src='assets/logo.png'">
        <div><h2>${esc(name)}</h2><p class="muted">${esc(email)}</p><span class="phone-profile-pill">${esc(role)}</span></div>
      </div>
      <button class="btn phone-profile-photo-btn" id="changeProfilePhotoBtn" type="button">📷 Cambiar foto de perfil</button>
    </section>
    <section class="phone-card">
      <h2>Configuración de perfil</h2>
      <div class="phone-list">
        <div class="phone-kv"><b>Nombre</b><span>${esc(name)}</span></div>
        <div class="phone-kv"><b>Correo</b><span>${esc(email)}</span></div>
        <div class="phone-kv"><b>Rol</b><span>${esc(role)}</span></div>
      </div>
      <p class="muted">Los cambios de nombre, correo o permisos se hacen desde Administrador de usuarios.</p>
      <div class="phone-settings-actions compact">
        <button class="btn ghost" id="goUsersBtn" type="button">Abrir usuarios</button>
        <button class="btn ghost" id="phoneThemeToggle" data-theme-toggle type="button">🌙 Dark mode</button>
      </div>
    </section>
    <section class="phone-card">
      <h2>Configuración de notificaciones</h2>
      <div id="notifStatus" class="phone-notif-status"></div>
      <div class="phone-list phone-notif-list">
        <div class="phone-row"><b>Pedidos nuevos</b><small>POS, Shopify y Fábrica.</small></div>
        <div class="phone-row"><b>Cambios de estado</b><small>Te avisa cuando un pedido cambia de estado.</small></div>
        <div class="phone-row"><b>Inventario bajo</b><small>Gorras con menos de 30 piezas.</small></div>
      </div>
      <div class="phone-settings-actions">
        <button class="btn" id="enableNotifBtn" type="button">🔔 Activar notificaciones</button>
        <button class="btn ghost" id="testNotifBtn" type="button">Probar notificación</button>
        <button class="btn red" id="disableNotifBtn" type="button">Desactivar</button>
      </div>
    </section>
  </main>${bottomNav()}`;
  renderStatus();
  initThemeToggle('#phoneThemeToggle');
  $('#changeProfilePhotoBtn')?.addEventListener('click', ()=>openProfileImageUploader(u, { userId:u.id, onSaved:()=>render() }));
  $('#goUsersBtn')?.addEventListener('click', ()=>{ location.href='home-sessions.html'; });
  $('#enableNotifBtn')?.addEventListener('click', async()=>{
    try{ await window.AYComproPwaNotifications?.enable?.(); renderStatus(); toast('success','Notificaciones activadas'); }
    catch(e){ toast('error', e.message || 'No se pudieron activar'); }
  });
  $('#disableNotifBtn')?.addEventListener('click', ()=>{
    window.AYComproPwaNotifications?.disable?.(); renderStatus(); toast('warn','Notificaciones desactivadas en esta app');
  });
  $('#testNotifBtn')?.addEventListener('click', async()=>{
    try{
      if(Notification.permission !== 'granted') await window.AYComproPwaNotifications?.enable?.();
      const reg = await navigator.serviceWorker?.getRegistration?.('/');
      if(reg?.showNotification) await reg.showNotification('Ay Compro · Prueba', { body:'Las notificaciones móviles funcionan.', icon:'/assets/app-icon-192.png', badge:'/assets/app-icon-192.png', tag:'aycompro-test', data:{url:'/phone-settings.html'} });
      else if('Notification' in window) new Notification('Ay Compro · Prueba', { body:'Las notificaciones móviles funcionan.', icon:'/assets/app-icon-192.png' });
    }catch(e){ toast('error', e.message || 'No se pudo probar'); }
  });
}
window.addEventListener('DOMContentLoaded',()=>setTimeout(render,80));
