import { apiPost } from './api.js';
import { applyTheme, getSavedTheme, initThemeToggle } from './theme.js';
import { loadPlatformConfig } from './platform-config.js';

const $=(s)=>document.querySelector(s);
const params=new URLSearchParams(location.search);
const token=params.get('token')||'';
const msg=(t,ok=false)=>{ const el=$('#resetMessage'); el.textContent=t; el.className='login-message '+(ok?'ok':''); };

loadPlatformConfig({ force:true });
applyTheme(getSavedTheme());
initThemeToggle('#resetThemeToggle');

$('#toggleNewPassword')?.addEventListener('click',()=>{
  const p=$('#newPassword');
  const c=$('#confirmPassword');
  const show=p.type==='password';
  p.type=show?'text':'password';
  if(c) c.type=show?'text':'password';
  $('#toggleNewPassword').textContent=show?'Ocultar':'Mostrar';
});

if(!token) msg('Enlace inválido o sin token. Solicita uno nuevo desde el login.');

$('#resetForm')?.addEventListener('submit', async e=>{
  e.preventDefault();
  if(!token) return;
  const password=$('#newPassword')?.value || '';
  const confirm=$('#confirmPassword')?.value || '';
  if(password.length < 4) return msg('La contraseña debe tener al menos 4 caracteres.');
  if(password !== confirm) return msg('Las contraseñas no coinciden.');
  try{
    msg('Guardando contraseña...');
    await apiPost('/auth/reset-password',{token,password});
    msg('Contraseña actualizada. Redirigiendo al login...', true);
    setTimeout(()=>location.href='index.html',1200);
  }catch(err){ msg(err.message||'No se pudo cambiar la contraseña'); }
});
