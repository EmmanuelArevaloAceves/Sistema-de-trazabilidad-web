import { $, $$, toast, esc, swatch, imgUrl, row, fdToObj, apiGet, apiPost, statusOk, statusBad } from './factory-common.js';
let data={colors:[],evas:[],caps:[],threads:[]};
async function load(){try{data=(await apiGet('/factory/catalogs')).data;statusOk();render();}catch(e){statusBad(e)}}
function render(){
 $('#capColor').innerHTML='<option value="">Sin color</option>'+data.colors.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
 $('#colorsList').innerHTML=data.colors.map(c=>row(`<b>${swatch(c.hex_value)}${esc(c.name)}</b><small>${esc(c.code||'')}</small>`,'')).join('');
 $('#threadsList').innerHTML=data.threads.map(h=>row(`<b>${swatch(h.color_hex)}${esc(h.name)}</b><small>${esc(h.sku)} · ${esc(h.description||'')}</small>`, `${h.current_qty||0} ${h.unit||'conos'}`)).join('');
 $('#evasList').innerHTML=data.evas.map(e=>row(`<b>${swatch(e.hex_value)}${esc(e.name)}</b><small>${esc(e.sku||'')} · EVA</small>`, `${e.current_qty||0} ${e.unit||'hojas A4'}`)).join('');
 $('#capsList').innerHTML=data.caps.map(c=>row(`<div class="factory-prod">${c.photo_url?`<img class="mini-thumb" src="${imgUrl(c.photo_url)}">`:''}<b>${esc(c.name)}</b><small>${esc(c.sku)} · ${esc(c.color_name||'')}</small></div>`, `${c.current_qty||0} pzs`)).join('');
}
$('#colorForm').onsubmit=async e=>{e.preventDefault();try{await apiPost('/factory/colors',fdToObj(new FormData(e.target)));toast('success','Color guardado');e.target.reset();await load();}catch(err){toast('error',err.message)}};
$('#threadForm').onsubmit=async e=>{e.preventDefault();try{await apiPost('/factory/threads',fdToObj(new FormData(e.target)));toast('success','Hilo guardado');e.target.reset();await load();}catch(err){toast('error',err.message)}};
$('#evaForm').onsubmit=async e=>{e.preventDefault();try{await apiPost('/factory/evas',fdToObj(new FormData(e.target)));toast('success','EVA guardada');e.target.reset();await load();}catch(err){toast('error',err.message)}};
$('#capForm').onsubmit=async e=>{e.preventDefault();try{await apiPost('/factory/caps',new FormData(e.target),true);toast('success','Gorra guardada');e.target.reset();await load();}catch(err){toast('error',err.message)}};
load();
