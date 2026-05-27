import { $, $$, esc, toast } from './phone-common.js';
import { apiGet, apiPost, apiPatch } from './api.js';
import { openProfileImageUploader, userImageUrl, syncStoredUserImage } from './profile-image-uploader.js';

function currentAuthUser(){ try{return JSON.parse(localStorage.getItem('AY_AUTH_USER')||'{}')}catch{return {}} }
function currentPermissionSet(){
  try{ return new Set((currentAuthUser().permissions||[]).map(v=>String(v||'').trim().toLowerCase()).filter(Boolean)); }catch{return new Set()}
}
function legacyAdminNoPerms(){ const p=currentPermissionSet(); const role=String(currentAuthUser().role||'').toLowerCase(); return !p.size && (role.includes('admin')||role.includes('dueño')||role.includes('owner')||role.includes('super')); }
function canManageUsers(){ const p=currentPermissionSet(); return legacyAdminNoPerms() || p.has('users'); }
function canViewMovementEmails(){ const p=currentPermissionSet(); return legacyAdminNoPerms() || p.has('users') || p.has('email_movements'); }

let homeUsersData = { users: [], permissions: [], emails: [], permissionCatalog: [] };
function ensurePermissionCatalogWithProduction(data){
  const base = Array.isArray(data?.permissionCatalog) ? data.permissionCatalog.slice() : [];
  [
    { key: 'users', label: 'Usuarios y permisos', description:'Administra usuarios, permisos y correos.' },
    { key: 'developer', label: 'Desarrollador', description:'Muestra herramientas de desarrollador.' },
    { key: 'dashboard', label: 'Dashboard POS', description:'Permite ver dashboard general del POS.' },
    { key: 'pos', label: 'POS ventas', description:'Permite levantar pedidos, cobrar y operar POS web.' },
    { key: 'orders', label: 'Pedidos', description:'Permite ver y mover pedidos.' },
    { key: 'products', label: 'Productos', description:'Permite crear y editar productos.' },
    { key: 'customers', label: 'Clientes', description:'Permite ver y usar clientes.' },
    { key: 'drivers', label: 'Choferes', description:'Permite ver y usar choferes.' },
    { key: 'billing', label: 'Facturación', description:'Permite datos fiscales/RFC.' },
    { key: 'movements', label: 'Movimientos', description:'Permite ver movimientos operativos.' },
    { key: 'bordado', label: 'Fábrica/Bordado web', description:'Permite fábrica y bordado en web/móvil completo.' },
    { key: 'costura', label: 'Teléfono completo', description:'Permite ver versión teléfono completa.' },
    { key: 'finanzas', label: 'Finanzas web', description:'Permite administrar tarjetas, gastos, pagos y simulación financiera.' },
    { key: 'finance_statistics', label: 'Ver dinero y estadísticas', description:'Permite ver montos, ventas, deuda, cobros y estadísticas financieras.' },
    { key: 'pos_movil', label: 'POS móvil aislado', description:'Entra directo a POS móvil; si es único permiso móvil no muestra navegación.' },
    { key: 'fabrica_movil', label: 'Fábrica móvil aislada', description:'Entra directo a Fábrica móvil; si es único permiso móvil no muestra navegación.' },
    { key: 'galeria', label: 'Galería móvil aislada', description:'Entra directo a Galería; si es único permiso móvil no muestra navegación.' },
    { key: 'finanzas_movil', label: 'Finanzas móvil aislada', description:'Entra directo a Finanzas móvil limpia.' },
    { key: 'notifications_pos', label: 'Notificaciones POS', description:'Recibe notificaciones de POS/Shopify.' },
    { key: 'notifications_factory', label: 'Notificaciones fábrica', description:'Recibe notificaciones de fábrica.' },
    { key: 'notifications_finance', label: 'Notificaciones finanzas', description:'Recibe notificaciones con dinero/resúmenes financieros.' },
    { key: 'email_movements', label: 'Correos por movimientos', description:'Permite ver correos registrados por movimientos.' },
    { key: 'master_key', label: 'Clave maestra', description:'Permiso especial heredado.' }
  ].forEach(item=>{
    if(!base.some(p=>p && p.key===item.key)) base.push(item);
  });
  if(data) data.permissionCatalog = base;
  return data;
}

let bound = false;

function userPermissions(userId){
  return (homeUsersData.permissions||[]).filter(p=>Number(p.user_id)===Number(userId) && Number(p.can_access)!==0).map(p=>p.permission_key);
}
function selectedPermissionUser(){
  const id=$('#permissionUser')?.value;
  return (homeUsersData.users||[]).find(u=>Number(u.id)===Number(id));
}
function sessionName(){
  try{
    const u=JSON.parse(localStorage.getItem('AY_SESSION_USER')||'{}');
    return u.full_name || u.name || u.username || 'Administrador';
  }catch{return 'Administrador'}
}
function layout(){
  $('#homeAdminApp').innerHTML = `
  <div class="home-admin-shell">
    <aside class="home-admin-sidebar">
      <div class="home-admin-brand"><img src="assets/logo.png" alt="Ay Compro"><div><h1>Ay Compro</h1><p>Home administrador</p></div></div>
      <nav class="home-admin-nav">
        <a href="home.html">🏠 Home general</a>
        <a href="pos.html#dashboard">🛒 Home POS</a>
        <a href="factory-dashboard.html">🏭 Home fábrica</a>
        <a href="phone-dashboard.html">📱 Home teléfono</a>
      </nav>
      <div class="home-admin-tip"><b>Usuarios centralizados</b><span>Las funciones de usuarios, permisos y correos ahora viven aquí, no en el POS de ventas.</span></div>
    </aside>
    <main class="home-admin-main">
      <section class="hero home-admin-hero"><span class="pill">HOME · ADMINISTRADOR</span><h2>Usuarios, permisos y correos</h2><p class="muted">Registra operadores, edita accesos, otorga permisos por módulo y registra correos para movimientos del sistema.</p><div class="home-admin-active">Sesión activa: <b>${esc(sessionName())}</b></div></section>
      <section class="home-admin-grid">
        <div class="card home-admin-card form-card" data-users-section>
          <div class="home-card-head"><h3>Registrar / editar usuario</h3><span id="homeUserMode" class="badge">Nuevo</span></div>
          <form class="clean-form home-user-form" id="userForm">
            <input type="hidden" name="id" id="appUserId"><input type="hidden" name="image_url" id="appUserImageUrl">
            <div class="field"><label>Nombre completo</label><input name="full_name" placeholder="Ej. Leonardo Arevalo" required></div>
            <div class="field"><label>Usuario de acceso</label><input name="username" placeholder="Ej. leo" required></div>
            <div class="field"><label>Correo</label><input name="email" type="email" placeholder="correo@ejemplo.com"></div>
            <div class="field"><label>Teléfono</label><input name="phone" placeholder="Número de contacto"></div>
            <div class="field"><label>Foto de perfil</label><button class="btn ghost" id="adminProfilePhotoBtn" type="button">📷 Subir / centrar foto</button><small class="muted" id="adminProfilePhotoHint">Primero guarda o selecciona un usuario.</small></div>
            <div class="field"><label>Rol</label><select name="role"><option>Administrador</option><option>Gerente</option><option>Vendedor</option><option>Producción</option><option>Invitado</option></select></div>
            <div class="field"><label>Contraseña temporal</label><input name="password_text" placeholder="Contraseña inicial"></div>\n            <div class="field"><label>Clave maestra</label><input name="master_key" placeholder="Clave para llave maestra"></div>
            <div class="field"><label>Estado</label><select name="is_active"><option value="1">Activo</option><option value="0">Inactivo</option></select></div>
            <div class="field"><label>Correo por movimientos</label><select name="email_on_movement"><option value="0">No enviar automático</option><option value="1">Enviar cuando haya movimientos</option></select></div>
            <div class="field full-row"><label>Notas internas</label><textarea name="notes" placeholder="Notas del usuario"></textarea></div>
            <div class="home-form-actions"><button class="btn green">💾 Guardar usuario</button><button class="btn dark" id="clearUserForm" type="button">Limpiar</button></div>
          </form>
        </div>
        <div class="card home-admin-card permission-card" data-users-section>
          <h3>Otorgar permisos</h3><div class="field"><label>Usuario</label><select id="permissionUser"></select></div><div id="permissionChecks" class="permission-grid home-permission-grid"></div><button class="btn" id="savePermissions" type="button">🔐 Guardar permisos</button>
          <hr class="sep"><h3>Enviar correo a usuario</h3><div class="field"><label>Usuario destinatario</label><select id="emailUser"></select></div><div class="field"><label>Asunto</label><input id="emailSubject" placeholder="Asunto del correo"></div><div class="field"><label>Mensaje</label><textarea id="emailMessage" rows="5" placeholder="Escribe el mensaje que se registrará para envío"></textarea></div><button class="btn green" id="sendUserEmail" type="button">📧 Enviar / registrar correo</button><p class="muted small-note">Esta versión registra el correo en historial. El envío SMTP real se puede conectar después.</p>
        </div>
      </section>
      <section class="card home-admin-card users-list-card" data-users-section><div class="products-head"><h3>Usuarios registrados</h3><span class="badge" id="userCountBadge">0 usuarios</span></div><div id="userRows" class="user-grid home-user-grid"></div></section>
      <section class="card home-admin-card email-history-card" data-email-section><div class="products-head"><h3>Historial de correos</h3><span class="badge">Registro</span></div><div id="emailRows" class="home-email-list"></div></section>
    </main>
  </div>`;
}
function renderUserSelects(){
  const options='<option value="">Selecciona usuario</option>'+(homeUsersData.users||[]).map(u=>`<option value="${esc(u.id)}">${esc(u.full_name||'Sin nombre')} · ${esc(u.role||'Sin rol')}${u.email?' · '+esc(u.email):''}</option>`).join('');
  $('#permissionUser') && ($('#permissionUser').innerHTML=options);
  $('#emailUser') && ($('#emailUser').innerHTML=options);
}
function renderPermissionChecks(){
  const user=selectedPermissionUser();
  const active=new Set(user ? userPermissions(user.id) : []);
  const catalog=ensurePermissionCatalogWithProduction(homeUsersData).permissionCatalog||[];
  $('#permissionChecks') && ($('#permissionChecks').innerHTML=catalog.map(p=>`<label class="permission-check"><input type="checkbox" value="${esc(p.key)}" ${active.has(p.key)?'checked':''}><span>${esc(p.label)}</span>${p.description?`<small>${esc(p.description)}</small>`:''}</label>`).join('') || '<p class="muted">Sin catálogo de permisos.</p>');
}
function renderUsers(){
  $('#userCountBadge') && ($('#userCountBadge').textContent=`${(homeUsersData.users||[]).length} usuarios`);
  $('#userRows') && ($('#userRows').innerHTML=(homeUsersData.users||[]).map(u=>{
    const perms=userPermissions(u.id);
    const active=Number(u.is_active)!==0;
    const visiblePerms=perms.slice(0,6);
    const extraPerms=Math.max(0,perms.length-visiblePerms.length);
    const fullName=u.full_name||'Sin nombre';
    const username=u.username||'sin_usuario';
    const role=u.role||'Sin rol';
    const contact=[u.email||'Sin correo', u.phone||'Sin teléfono'].filter(Boolean).join(' · ');
    return `<div class="home-user-card ${active?'':'inactive'}" data-user-card="${esc(u.id)}">
      <div class="home-user-topline">
        <div class="home-user-avatar home-user-photo">${u.image_url||u.photo_url?`<img src="${esc(userImageUrl(u))}" alt="Perfil" onerror="this.parentElement.textContent='👤'">`:'👤'}</div>
        <div class="home-user-maininfo">
          <h4 title="${esc(fullName)}">${esc(fullName)}</h4>
          <small>@${esc(username)} · ${esc(role)}</small>
          <small>${esc(contact)}</small>
        </div>
        <span class="badge home-status-badge ${active?'':'redsoft'}">${active?'Activo':'Inactivo'}</span>
      </div>
      <div class="permission-chips home-user-perms">
        ${visiblePerms.map(p=>`<span>${esc(p)}</span>`).join('') || '<span>Sin permisos</span>'}
        ${extraPerms?`<span class="more">+${extraPerms}</span>`:''}
      </div>
      <div class="home-user-actions">
        <button class="btn small" type="button" data-edit-app-user="${esc(u.id)}">Editar</button>
        <button class="btn small dark" type="button" data-select-permission-user="${esc(u.id)}">Permisos</button>
        <button class="btn small ghost" type="button" data-use-session-user="${esc(u.id)}">Usar sesión</button>
        <button class="btn small" type="button" data-photo-app-user="${esc(u.id)}">Foto</button>
      </div>
    </div>`;
  }).join('') || '<p class="muted">No hay usuarios registrados.</p>');
  $('#emailRows') && ($('#emailRows').innerHTML=(homeUsersData.emails||[]).map(e=>`<div class="email-row home-email-row"><div><b>${esc(e.subject||'Sin asunto')}</b><small>Para: ${esc(e.to_email||'Sin correo')} · ${e.created_at?esc(new Date(e.created_at).toLocaleString('es-MX')):''}</small><p>${esc(e.message||'')}</p></div><span class="badge">${esc(e.status||'REGISTRADO')}</span></div>`).join('') || '<p class="muted">Sin correos registrados.</p>');
  renderUserSelects(); renderPermissionChecks();
}
async function loadUsers(){
  try{ const res=await apiGet('/users'); homeUsersData=ensurePermissionCatalogWithProduction(res.data||homeUsersData); renderUsers(); }
  catch(e){ $('#userRows') && ($('#userRows').innerHTML=`<p class="muted">No se pudieron cargar usuarios: ${esc(e.message)}</p>`); toast('error','No se pudieron cargar usuarios'); }
}
function fillUserForm(u){
  const f=$('#userForm'); if(!f||!u)return;
  $('#appUserId').value=u.id||'';
  ['full_name','username','email','phone','image_url','role','password_text','master_key','is_active','email_on_movement','notes'].forEach(k=>{const el=f.querySelector(`[name="${k}"]`); if(el) el.value = u[k] ?? '';});
  $('#homeUserMode') && ($('#homeUserMode').textContent='Editando'); window.scrollTo({top:0,behavior:'smooth'});
}
function saveSessionFromUser(u){
  if(!u) return;
  const item={id:u.id,full_name:u.full_name,name:u.full_name,username:u.username,role:u.role,phone:u.phone,email:u.email,temp_key:u.password_text||'',image_url:u.image_url||u.photo_url||'',photo_url:u.image_url||u.photo_url||'',created_at:new Date().toLocaleString('es-MX')};
  localStorage.setItem('AY_SESSION_USER',JSON.stringify(item)); toast('success','Sesión activa: '+(u.full_name||u.username)); layout(); bound=false; bind(); renderUsers();
}
function bind(){
  if(bound) return; bound=true;
  $('#permissionUser')?.addEventListener('change',renderPermissionChecks);
  $('#clearUserForm')?.addEventListener('click',()=>{ $('#userForm')?.reset(); $('#appUserId') && ($('#appUserId').value=''); $('#appUserImageUrl') && ($('#appUserImageUrl').value=''); $('#homeUserMode') && ($('#homeUserMode').textContent='Nuevo'); });
  $('#adminProfilePhotoBtn')?.addEventListener('click',()=>{
    const id = $('#appUserId')?.value;
    const u = (homeUsersData.users||[]).find(x=>Number(x.id)===Number(id));
    if(!u) return toast('error','Selecciona un usuario registrado para subir foto.');
    openProfileImageUploader(u,{ userId:u.id, onSaved:async(url)=>{ $('#appUserImageUrl') && ($('#appUserImageUrl').value=url); await loadUsers(); } });
  });
  $('#userForm')?.addEventListener('submit',async e=>{ e.preventDefault(); const payload={}; new FormData(e.target).forEach((v,k)=>{ if(k!=='id') payload[k]=String(v).trim(); }); const id=$('#appUserId')?.value; try{ if(id) await apiPatch(`/users/${id}`,payload); else await apiPost('/users',payload); toast('success',id?'Usuario actualizado':'Usuario registrado'); e.target.reset(); $('#appUserId') && ($('#appUserId').value=''); $('#appUserImageUrl') && ($('#appUserImageUrl').value=''); $('#homeUserMode') && ($('#homeUserMode').textContent='Nuevo'); await loadUsers(); }catch(err){toast('error',err.message)} });
  $('#savePermissions')?.addEventListener('click',async ()=>{ const id=$('#permissionUser')?.value; if(!id) return toast('error','Selecciona un usuario.'); const permissions=$$('#permissionChecks input:checked').map(x=>x.value); try{await apiPost(`/users/${id}/permissions`,{permissions});toast('success','Permisos actualizados');await loadUsers(); $('#permissionUser') && ($('#permissionUser').value=id); renderPermissionChecks();}catch(err){toast('error',err.message)} });
  $('#sendUserEmail')?.addEventListener('click',async ()=>{ const id=$('#emailUser')?.value; if(!id) return toast('error','Selecciona un usuario destinatario.'); const subject=$('#emailSubject')?.value||'Movimiento realizado en Ay Compro'; const message=$('#emailMessage')?.value||'Se registró un movimiento en la plataforma.'; try{await apiPost(`/users/${id}/email`,{subject,message});toast('success','Correo registrado');$('#emailSubject').value='';$('#emailMessage').value='';await loadUsers();}catch(err){toast('error',err.message)} });
  document.addEventListener('click',e=>{ const edit=e.target.closest('[data-edit-app-user]'); if(edit){ fillUserForm((homeUsersData.users||[]).find(x=>Number(x.id)===Number(edit.dataset.editAppUser))); return; } const photo=e.target.closest('[data-photo-app-user]'); if(photo){ const u=(homeUsersData.users||[]).find(x=>Number(x.id)===Number(photo.dataset.photoAppUser)); if(u) openProfileImageUploader(u,{ userId:u.id, onSaved:async()=>{ await loadUsers(); } }); return; } const perm=e.target.closest('[data-select-permission-user]'); if(perm){ $('#permissionUser') && ($('#permissionUser').value=perm.dataset.selectPermissionUser); renderPermissionChecks(); window.scrollTo({top:0,behavior:'smooth'}); return; } const sess=e.target.closest('[data-use-session-user]'); if(sess){ saveSessionFromUser((homeUsersData.users||[]).find(x=>Number(x.id)===Number(sess.dataset.useSessionUser))); } });
}

function applyAdminAccess(){
  const manage = canManageUsers();
  const emails = canViewMovementEmails();
  $$('[data-users-section]').forEach(el=>{ el.style.display = manage ? '' : 'none'; });
  $$('[data-email-section]').forEach(el=>{ el.style.display = emails ? '' : 'none'; });
  const title = document.querySelector('.home-admin-hero h2');
  const desc = document.querySelector('.home-admin-hero p');
  if(!manage && emails){
    if(title) title.textContent = 'Correos por movimientos';
    if(desc) desc.textContent = 'Consulta los correos que se han registrado por movimientos del sistema.';
  }
}
layout(); bind(); applyAdminAccess(); loadUsers();
