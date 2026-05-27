import { apiGet, apiPost, apiPatch, apiDelete, getUploadUrl } from './api.js';
export const $ = (s) => document.querySelector(s);
export const $$ = (s) => [...document.querySelectorAll(s)];
export function toast(type,msg){ if(window.showAyToast){ window.showAyToast(type, msg, type==='success'?'Operación correcta':type==='error'?'Operación fallida':'Aviso'); return; } const box=$('#toastContainer') || document.body.appendChild(Object.assign(document.createElement('div'),{id:'toastContainer'})); box.classList.add('toastbox'); const b=document.createElement('div'); b.className=`toast ${type}`; b.textContent=(type==='success'?'Exitosamente: ':type==='error'?'Error: ':'Aviso: ')+msg; box.appendChild(b); setTimeout(()=>b.remove(),3600); }
export function esc(v){ return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
export function imgUrl(url){ return getUploadUrl(url); }
export function makeSku(...parts){ return parts.map(p=>String(p||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').toUpperCase()).filter(Boolean).join('-').slice(0,150); }
export function swatch(hex){ return `<span class="color-dot" style="background:${esc(hex||'#ccc')}"></span>`; }
export function row(left,right='',extra=''){ return `<div class="factory-row">${left}<span>${right||''}</span>${extra}</div>`; }
export function fdToObj(fd){ const o={}; for(const [k,v] of fd.entries()) if(!(v instanceof File)) o[k]=v; return o; }
export function statusOk(){ const el=$('#apiStatus'); if(el){el.textContent='API conectada';el.classList.add('ok')} }
export function statusBad(e){ const el=$('#apiStatus'); if(el){el.textContent='API no disponible';el.classList.remove('ok')} toast('error', e.message); }
export { apiGet, apiPost, apiPatch, apiDelete };
