const STORAGE_KEY = 'FACTORY_SIDEBAR_COLLAPSED';

function applyFactorySidebarState(){
  const collapsed = localStorage.getItem(STORAGE_KEY) === '1';
  document.querySelector('.app')?.classList.toggle('sidebar-collapsed', collapsed);
  document.querySelector('.sidebar')?.classList.toggle('collapsed', collapsed);
}

function toggleFactorySidebar(){
  const app = document.querySelector('.app');
  const next = !app?.classList.contains('sidebar-collapsed');
  localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  applyFactorySidebarState();
}

document.addEventListener('DOMContentLoaded', () => {
  applyFactorySidebarState();
  document.querySelector('#sidebarToggle')?.addEventListener('click', toggleFactorySidebar);
  document.querySelectorAll('.brand').forEach(el => el.addEventListener('click', toggleFactorySidebar));
});

window.applyFactorySidebarState = applyFactorySidebarState;
window.toggleFactorySidebar = toggleFactorySidebar;
