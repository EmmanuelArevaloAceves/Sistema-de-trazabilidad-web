const STORAGE_KEY = 'AY_THEME';

export function getSavedTheme(){
  try{
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'dark' ? 'dark' : 'light';
  }catch{
    return 'light';
  }
}

export function applyTheme(theme='light'){
  const normalized = theme === 'dark' ? 'dark' : 'light';
  try{ localStorage.setItem(STORAGE_KEY, normalized); }catch{}
  document.documentElement.setAttribute('data-theme', normalized);
  if(document.body) document.body.classList.toggle('theme-dark', normalized === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', normalized === 'dark' ? '#0b1220' : '#0b1c72');
  document.querySelectorAll('[data-theme-toggle]').forEach(btn=>{
    const isDark = normalized === 'dark';
    btn.dataset.theme = normalized;
    btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    btn.textContent = isDark ? '☀️ Modo claro' : '🌙 Dark mode';
    btn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a dark mode';
  });
  return normalized;
}

export function toggleTheme(){
  return applyTheme(getSavedTheme() === 'dark' ? 'light' : 'dark');
}

export function initThemeToggle(selector='[data-theme-toggle]'){
  const bind = ()=>{
    document.querySelectorAll(selector).forEach(btn=>{
      if(btn.dataset.themeBound === '1') return;
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', ()=>toggleTheme());
    });
    applyTheme(getSavedTheme());
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once:true });
  else bind();
}
