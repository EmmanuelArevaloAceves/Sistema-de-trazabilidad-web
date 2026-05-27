import { safeImg, esc } from './phone-common.js';
import { initAyAgent } from './ay-agent.js';

function read(key, fallback=null){ try{ return JSON.parse(localStorage.getItem(key)||'') || fallback; }catch{ return fallback; } }
function currentUser(){
  return read('AY_AUTH_USER', null) || read('AY_SESSION_USER', null) || (read('AY_HOME_SESSIONS', []) || [])[0] || {};
}
function imgFor(u){ return safeImg(u.image_url || u.photo_url || u.photo || 'assets/logo.png') || 'assets/logo.png'; }
function nameFor(u){ return u.name || u.full_name || u.username || 'Usuario'; }
export function hydrateSessionChips(){
  const u = currentUser();
  const img = imgFor(u);
  const name = nameFor(u);
  document.querySelectorAll('.topbar').forEach(top=>{
    if(!top.querySelector('.session-chip')){
      const chip = document.createElement('div');
      chip.className = 'session-chip';
      chip.innerHTML = `<img data-session-photo src="${esc(img)}" alt="Usuario"><span data-session-name>${esc(name)}</span>`;
      top.appendChild(chip);
    }
  });
  document.querySelectorAll('[data-session-name]').forEach(x=>{ x.textContent = name; });
  document.querySelectorAll('[data-session-photo]').forEach(x=>{ x.src = img; x.onerror = ()=>{ x.src='assets/logo.png'; }; });
}

if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hydrateSessionChips, { once:true });
else hydrateSessionChips();
setTimeout(hydrateSessionChips, 180);
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAyAgent, { once:true });
else initAyAgent();
