import { apiPost } from './api.js';
import { applyTheme, getSavedTheme, initThemeToggle } from './theme.js';
import { loadPlatformConfig } from './platform-config.js';
import { normPerm, firstLanding, isFullAccess, isMobileRestricted } from './permission-rules.js';

const $ = (s)=>document.querySelector(s);
const msg = (text, ok=false)=>{
  const el=$('#loginMessage');
  el.textContent=text||'';
  el.className='login-message '+(ok?'ok':'');
};
const REMEMBER_KEY = 'AY_REMEMBER_IDENTIFIER';
const savedIdentifier = localStorage.getItem(REMEMBER_KEY) || '';

loadPlatformConfig({ force:true });
applyTheme(getSavedTheme());
initThemeToggle('#loginThemeToggle');

if(savedIdentifier){
  const input = document.querySelector('[name="identifier"]');
  if(input) input.value = savedIdentifier;
  const remember = $('#rememberMe');
  if(remember) remember.checked = true;
}

$('#togglePassword')?.addEventListener('click',()=>{
  const p=$('#loginPassword');
  const show=p.type==='password';
  p.type=show?'text':'password';
  $('#togglePassword').textContent=show?'Ocultar':'Mostrar';
});

$('#loginForm')?.addEventListener('submit', async (e)=>{
  e.preventDefault();
  msg('Validando acceso...');

  const fd = new FormData(e.target);
  const identifier = String(fd.get('identifier')||'').trim();
  const rememberMe = Boolean($('#rememberMe')?.checked);

  if(rememberMe) localStorage.setItem(REMEMBER_KEY, identifier);
  else localStorage.removeItem(REMEMBER_KEY);

  const payload = {
    identifier,
    password:String(fd.get('password')||''),
    recaptchaToken: $('#recaptchaCheck')?.checked ? 'local-captcha-ok' : ''
  };

  try{
    const res = await apiPost('/auth/login', payload);
    const data = res.data || {};
    const user = data.user || {};
    const permissions = (data.permissions || []).map(normPerm).filter(Boolean);

    localStorage.setItem('AY_AUTH_TOKEN', data.token || '');
    localStorage.setItem('AY_AUTH_USER', JSON.stringify({ ...user, permissions }));
    localStorage.setItem('AY_SESSION_USER', JSON.stringify({ ...user, permissions, name:user.full_name || user.username || 'Usuario' }));

    msg('Acceso correcto. Redirigiendo...', true);

    const isStandaloneApp = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true || new URLSearchParams(location.search).get('source') === 'pwa';
    const isMobileWidth = Math.min(window.innerWidth || 9999, screen.width || 9999) <= 920;
    const preferMobile = isStandaloneApp || isMobileWidth;

    let next = firstLanding(user, permissions);

    if(preferMobile && !isMobileRestricted(permissions) && isFullAccess(user, permissions)){
      next = 'phone-dashboard.html?source=pwa';
    }

    location.href = next;
  }catch(err){
    msg(err.message || 'No se pudo iniciar sesión');
  }
});

$('#forgotPassword')?.addEventListener('click', async ()=>{
  const identifier = document.querySelector('[name="identifier"]')?.value?.trim();
  if(!identifier) return msg('Escribe primero tu correo o usuario para recuperar la contraseña.');
  if(!$('#recaptchaCheck')?.checked) return msg('Marca “No soy un robot” para solicitar la recuperación.');
  try{
    msg('Generando enlace y enviando correo...');
    const res = await apiPost('/auth/request-reset', { identifier, recaptchaToken: 'local-captcha-ok' });
    const url = res.data?.reset_url;
    msg(url ? `Correo enviado. Enlace temporal: ${url}` : 'Correo enviado. Revisa la bandeja del correo registrado.', true);
  }catch(err){
    msg(err.message || 'No se pudo solicitar recuperación');
  }
});
