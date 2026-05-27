const PWA_DISMISSED_KEY = 'AY_PWA_INSTALL_DISMISSED_V2';
let deferredInstallPrompt = null;
let installButtonRendered = false;

function isStandalone(){
  return window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
}

function isIOS(){
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isAndroid(){
  return /android/i.test(navigator.userAgent || '');
}

function hasSession(){
  return Boolean(localStorage.getItem('AY_AUTH_TOKEN'));
}

function isMobileRender(){
  const w = Math.min(window.innerWidth || 9999, screen.width || 9999);
  const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  return w <= 920 || (touch && (isIOS() || isAndroid())) || document.body?.classList?.contains('phone-body');
}

function isPhonePage(){
  return /phone-(dashboard|pos|scanner|factory|gallery|settings)\.html$/i.test(location.pathname);
}

function isLoginPage(){
  const path = location.pathname || '/';
  return /index\.html$/i.test(path) || path === '/';
}

function redirectStandaloneMobileHome(){
  const path = location.pathname || '/';
  const isReset = /reset-password\.html$/i.test(path);
  const isHome = /home\.html$/i.test(path);

  if(isStandalone() && isMobileRender() && !isPhonePage()){
    if(isReset) return;
    if(isLoginPage() && !hasSession()) return;
    if(isHome || (isLoginPage() && hasSession())){
      location.replace('/phone-dashboard.html?source=pwa&v=378');
    }
  }
}

function canShowInstallCard(mode='android'){
  if(isStandalone()) return false;
  if(installButtonRendered || document.getElementById('pwaInstallBtn')) return false;
  if(!hasSession()) return false; // seguridad: solo después de login
  if(!isMobileRender()) return false; // solo móvil o render móvil
  if(!isPhonePage()) return false; // evita mostrarlo en escritorio/home/login
  if(localStorage.getItem(PWA_DISMISSED_KEY) === '1' && mode !== 'ios') return false;
  return true;
}

function createInstallButton(mode='android'){
  if(!canShowInstallCard(mode)) return null;
  installButtonRendered = true;
  const wrap = document.createElement('div');
  wrap.id = 'pwaInstallBtn';
  wrap.className = 'pwa-install-card pwa-install-mobile-only';
  wrap.innerHTML = `
    <div class="pwa-install-logo"><img src="assets/app-icon-192.png?v=378" alt="Ay Compro"></div>
    <div class="pwa-install-copy">
      <b>${mode === 'ios' ? 'Instalar en iPhone' : 'Instalar app móvil'}</b>
      <small>${mode === 'ios' ? 'Safari: compartir → Agregar a pantalla de inicio.' : 'Ay Compro se abrirá como app del teléfono.'}</small>
    </div>
    <button type="button" class="pwa-install-action">${mode === 'ios' ? 'Ver pasos' : 'Instalar'}</button>
    <button type="button" class="pwa-install-close" aria-label="Cerrar">×</button>
  `;
  document.body.appendChild(wrap);
  wrap.querySelector('.pwa-install-close')?.addEventListener('click',()=>{
    localStorage.setItem(PWA_DISMISSED_KEY,'1');
    installButtonRendered = false;
    wrap.remove();
  });
  wrap.querySelector('.pwa-install-action')?.addEventListener('click', async()=>{
    if(mode === 'ios'){
      alert('Para instalar en iPhone:\n\n1. Abre esta página en Safari.\n2. Toca el botón Compartir.\n3. Elige “Agregar a pantalla de inicio”.\n4. Confirma “Agregar”.\n\nLa app aparecerá con el ícono de Ay Compro en tu pantalla de inicio.');
      return;
    }
    if(!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(()=>null);
    deferredInstallPrompt = null;
    wrap.remove();
    installButtonRendered = false;
  });
  return wrap;
}

async function registerServiceWorker(){
  if(!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:' || ['localhost','127.0.0.1'].includes(location.hostname);
  if(!secure) return;
  try{
    const reg = await navigator.serviceWorker.register('/service-worker.js?v=378', { scope:'/' });
    if(reg.waiting) reg.waiting.postMessage({ type:'SKIP_WAITING' });
  }catch(err){
    console.warn('[AyCompro PWA] No se pudo registrar service worker:', err);
  }
}

window.addEventListener('beforeinstallprompt', event=>{
  event.preventDefault();
  deferredInstallPrompt = event;
  // No se muestra en login. Se muestra ya dentro de phone-dashboard/phone-pos, con sesión activa y render móvil.
  setTimeout(()=>createInstallButton('android'), 700);
});

window.addEventListener('appinstalled',()=>{
  localStorage.setItem(PWA_DISMISSED_KEY,'1');
  document.getElementById('pwaInstallBtn')?.remove();
});

window.addEventListener('DOMContentLoaded',()=>{
  registerServiceWorker();
  redirectStandaloneMobileHome();
  if(isIOS() && isPhonePage() && !isStandalone()){
    // iPhone no lanza beforeinstallprompt; mostramos instrucciones solo con sesión y móvil.
    setTimeout(()=>createInstallButton('ios'), 1200);
  }else if(deferredInstallPrompt){
    setTimeout(()=>createInstallButton('android'), 900);
  }
});

window.addEventListener('resize',()=>{
  if(document.getElementById('pwaInstallBtn') && !isMobileRender()){
    document.getElementById('pwaInstallBtn')?.remove();
    installButtonRendered = false;
  }
});
