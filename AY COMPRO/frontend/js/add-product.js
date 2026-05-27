import { apiGet, apiPost, UPLOAD_BASE } from './api.js';

const $ = s => document.querySelector(s);
let catalogs = {}, products = [], variationsDraft = [];

function toast(type, msg){ const b=document.createElement('div'); b.className=`toast ${type}`; b.textContent=(type==='success'?'Exitosamente: ':type==='error'?'Error: ':'Aviso: ')+msg; $('#toastContainer').appendChild(b); setTimeout(()=>b.remove(),3500); }
function img(url){ return url ? `${UPLOAD_BASE}${url}` : ''; }

function v54EnhanceSelectVisual(select){
  if(!select || select.dataset.selectVisualReady) return;
  select.dataset.selectVisualReady='1';
  select.classList.add('select-pro');
}
function v54RenderSelectHelper(select){
  if(!select || !select.parentElement) return;
  const key=select.id||select.name||'select';
  let helper=select.parentElement.querySelector(`.select-helper[data-for="${key}"]`);
  if(!helper){helper=document.createElement('small');helper.className='select-helper';helper.dataset.for=key;select.insertAdjacentElement('afterend',helper);}
  if(key.toLowerCase().includes('color')){
    const c=(catalogs.colors||[]).find(x=>String(x.id)===String(select.value));
    helper.innerHTML=c?`<span class="dot" style="background:${c.hex_value||c.hex_code||'#eef4ff'}"></span><span>${c.name}${c.code?' · '+c.code:''}</span>`:'Selecciona un color.';
  }else if(key.toLowerCase().includes('brand')){
    const b=(catalogs.brands||[]).find(x=>String(x.id)===String(select.value));
    helper.innerHTML=b?`${b.image_url?`<img class="mini-logo" src="${b.image_url.startsWith('http')?b.image_url:UPLOAD_BASE+b.image_url}">`:''}<span>${b.name}</span>`:'Sin marca seleccionada.';
  }else{
    const txt=select.options?.[select.selectedIndex]?.textContent?.trim()||'';
    helper.innerHTML=select.value?`<span>Seleccionado: ${txt}</span>`:'';
  }
}
function v54EnhanceAllSelects(){
  document.querySelectorAll('select').forEach(sel=>{
    v54EnhanceSelectVisual(sel);v54RenderSelectHelper(sel);
    if(!sel.dataset.helperBound){sel.dataset.helperBound='1';sel.addEventListener('change',()=>v54RenderSelectHelper(sel));}
  });
}

function opt(el, items, ph='Selecciona'){ if(!el) return; el.innerHTML = `<option value="">${ph}</option>` + (items||[]).map(i=>`<option value="${i.id}">${i.name || i.driver_name}</option>`).join(''); setTimeout(()=>window.enhanceAllSelects?.(),0); }
function find(arr,id){ return (arr||[]).find(x=>Number(x.id)===Number(id)); }
function subs(cat){ return (catalogs.subcategories||[]).filter(s=>!cat || Number(s.category_id)===Number(cat)); }
function subsubs(sub){ return (catalogs.subsubcategories||[]).filter(s=>!sub || Number(s.subcategory_id)===Number(sub)); }
function subsubsubs(subsub){ return (catalogs.subsubsubcategories||[]).filter(s=>!subsub || Number(s.subsubcategory_id)===Number(subsub)); }
function subsubsubsubs(subsubsub){ return (catalogs.subsubsubsubcategories||[]).filter(s=>!subsubsub || Number(s.subsubsubcategory_id)===Number(subsubsub)); }
function groupedProducts(){ const map=new Map(); products.forEach(p=>{ if(!map.has(p.product_id)) map.set(p.product_id,{...p, variations:[]}); map.get(p.product_id).variations.push(p); }); return [...map.values()]; }
function selectedColor(){ const c=find(catalogs.colors,$('#productColor').value); return c ? { color_id:c.id, color_name:c.name, color_code:c.code, color_hex:c.hex_value || c.hex_code } : null; }
function selectedTag(){ return find(catalogs.sizeTags,$('#variationSizeTag').value) || (catalogs.sizeTags||[])[0] || null; }
function draftKey(v){ return String(v.size_id || ''); }
function existingSizeIdsForSelectedProduct(){
  const id=Number($('#existingProduct').value||0);
  return new Set(products.filter(p=>Number(p.product_id)===id && p.variation_id).map(p=>Number(p.size_id)).filter(Boolean));
}
function duplicateSizeMessage(sizeName){ return `No puedes repetir la talla ${sizeName} en el mismo producto.`; }
function currentBranch(){
  return {
    category_id: $('#productCategory')?.value || '',
    subcategory_id: $('#productSubcategory')?.value || '',
    subsubcategory_id: $('#productSubsubcategory')?.value || '',
    subsubsubcategory_id: $('#productSubsubsubcategory')?.value || '',
    subsubsubsubcategory_id: $('#productSubsubsubsubcategory')?.value || ''
  };
}
function normalizeBranchValue(v){ return v==null || v==='' ? '' : String(v); }
const BRANCH_KEYS = ['category_id','subcategory_id','subsubcategory_id','subsubsubcategory_id','subsubsubsubcategory_id'];
const RULE_LEVELS = [
  ['subsubsubsubcategory_id', 5],
  ['subsubsubcategory_id', 4],
  ['subsubcategory_id', 3],
  ['subcategory_id', 2],
  ['category_id', 1]
];
function branchDepth(obj={}){
  let depth = 0;
  BRANCH_KEYS.forEach((key, idx)=>{ if(normalizeBranchValue(obj[key])) depth = idx + 1; });
  return depth;
}
function branchMatchesAtDepth(rule={}, branch={}, depth=1){
  if(!depth || branchDepth(rule)!==depth || branchDepth(branch)<depth) return false;
  for(let i=0;i<depth;i++){
    const key = BRANCH_KEYS[i];
    const rv = normalizeBranchValue(rule[key]);
    const bv = normalizeBranchValue(branch[key]);
    if(!rv || !bv || Number(rv)!==Number(bv)) return false;
  }
  return true;
}
function sortAutoRulesByLatest(rows=[]){
  return [...rows].sort((a,b)=>{
    const ad = Date.parse(a.updated_at || a.created_at || '') || 0;
    const bd = Date.parse(b.updated_at || b.created_at || '') || 0;
    if(bd !== ad) return bd - ad;
    return Number(b.id||0) - Number(a.id||0);
  });
}
function rulesForBranchBySpecificity(rules=[], branch=currentBranch(), { latestFirst=false }={}){
  const selectedDepth = branchDepth(branch);
  if(!selectedDepth) return [];
  for(let depth=selectedDepth; depth>=1; depth--){
    const matched = rules.filter(r=>branchMatchesAtDepth(r, branch, depth));
    if(matched.length) return latestFirst ? sortAutoRulesByLatest(matched) : matched;
  }
  return [];
}
function allowedRulesForBranch(branch=currentBranch()){
  return rulesForBranchBySpecificity(catalogs.categorySizeRules||[], branch);
}
function allowedSizesForBranch(branch=currentBranch()){
  const rules=allowedRulesForBranch(branch);
  if(!rules.length) return catalogs.sizes||[];
  const ids=new Set(rules.map(r=>Number(r.size_id)));
  return (catalogs.sizes||[]).filter(s=>ids.has(Number(s.id)));
}
function allowedSubSizesForBranchSize(branch=currentBranch(),sizeId){
  const rules=allowedRulesForBranch(branch).filter(r=>Number(r.size_id)===Number(sizeId));
  const ids=new Set(rules.map(r=>Number(r.sub_size_id)).filter(Boolean));
  if(!rules.length || !ids.size) return catalogs.subSizes||[];
  return (catalogs.subSizes||[]).filter(s=>ids.has(Number(s.id)));
}

let activeCategoryAutoRuleId = null;

function autoRulesForBranch(branch=currentBranch()){
  const rules = rulesForBranchBySpecificity(catalogs.categoryAutoRules||[], branch, { latestFirst:false });
  return [...rules].sort((a,b)=>{
    const ai=String(a.identifier||'').localeCompare(String(b.identifier||''), 'es', { sensitivity:'base' });
    if(ai) return ai;
    return Number(a.id||0)-Number(b.id||0);
  });
}
function selectedAutoRuleForBranch(branch=currentBranch()){
  const rules=autoRulesForBranch(branch);
  if(activeCategoryAutoRuleId){
    const selected = rules.find(r=>String(r.id)===String(activeCategoryAutoRuleId));
    if(selected) return selected;
  }
  return rules.length===1 ? rules[0] : null;
}
function setAutoValue(el, value, { force=false }={}){
  if(!el || value===null || value===undefined || value==='') return false;
  const alreadyAuto = el.dataset.autoFilled === '1';
  const emptyLike = el.value === '' || el.value === '0' || el.value === '0.00';
  if(force || alreadyAuto || emptyLike){ el.value = value; el.dataset.autoFilled = '1'; return true; }
  return false;
}
function normalizeAutoValue(value){
  if(value===null || value===undefined || value==='') return '';
  return String(value).trim();
}
function uniqueAutoValues(rules, key){
  const seen=[];
  for(const rule of rules){
    const value=normalizeAutoValue(rule[key]);
    if(!value) continue;
    if(!seen.some(v=>v===value)) seen.push(value);
  }
  return seen;
}
function autoRuleSummary(rule){
  const parts=[];
  if(rule.base_price!==null && rule.base_price!==undefined && rule.base_price!=='') parts.push(`Base $${Number(rule.base_price||0).toFixed(2)}`);
  if(rule.discount_price!==null && rule.discount_price!==undefined && rule.discount_price!=='') parts.push(`Desc. $${Number(rule.discount_price||0).toFixed(2)}`);
  if(rule.wholesale_price!==null && rule.wholesale_price!==undefined && rule.wholesale_price!=='') parts.push(`Mayoreo $${Number(rule.wholesale_price||0).toFixed(2)}`);
  return parts.join(' · ') || 'Sin precios';
}
function applyCategoryAutoRule(rule, { force=false, generate=false }={}){
  if(!rule) return false;
  activeCategoryAutoRuleId = rule.id || null;
  let changed=false;
  changed = setAutoValue($('#productBasePrice'), rule.base_price, {force}) || changed;
  changed = setAutoValue($('#variationPrice'), rule.discount_price ?? rule.base_price, {force}) || changed;
  changed = setAutoValue($('#variationWholesalePrice'), rule.wholesale_price, {force}) || changed;
  changed = setAutoValue($('#productDescription'), rule.description, {force}) || changed;
  const indicator=document.querySelector('#categoryAutoAppliedHint');
  if(indicator) renderCategoryAutoChooser(autoRulesForBranch(currentBranch()), rule);
  if(generate){ clearAutoGeneratedDrafts(); autoGenerateFromCategory(rule); }
  return changed;
}
function applyDescriptionOnly(rule, { force=true }={}){
  if(!rule) return false;
  activeCategoryAutoRuleId = rule.id || null;
  const changed = setAutoValue($('#productDescription'), rule.description, { force });
  renderCategoryAutoChooser(autoRulesForBranch(currentBranch()), rule);
  return changed;
}
function distinctDescriptions(rules=[]){
  const map=new Map();
  for(const rule of rules){
    const desc=normalizeAutoValue(rule.description);
    if(!desc) continue;
    if(!map.has(desc)) map.set(desc, rule);
  }
  return [...map.entries()].map(([description, rule])=>({ description, rule }));
}
function renderCategoryAutoChooser(rules=[], selectedRule=null){
  const indicator=document.querySelector('#categoryAutoAppliedHint');
  if(!indicator) return;
  if(!rules.length){ indicator.textContent='Sin automatización de precio/descripción para esta rama.'; return; }
  const exact = branchDepth(rules[0])===branchDepth(currentBranch()) ? 'rama exacta' : 'rama superior';
  const descOptions=distinctDescriptions(rules);
  const selectedId = selectedRule ? String(selectedRule.id) : String(activeCategoryAutoRuleId||'');
  if(rules.length===1){
    const rule=rules[0];
    indicator.innerHTML=`Automatización aplicada: <b>${rule.identifier||'Sin identificador'}</b> · ${exact}`;
    return;
  }
  if(descOptions.length<=1){
    indicator.innerHTML=`<div class="category-auto-choice-box"><b>${rules.length} automatizaciones de precio activas · ${exact}</b><small>Los precios se aplican por variación. ${descOptions.length===1?'La descripción común se colocó automáticamente.':'Sin descripción automática para elegir.'}</small></div>`;
    return;
  }
  indicator.innerHTML = `<div class="category-auto-choice-box"><b>Descripciones disponibles · ${exact}</b><small>Elige solo la descripción. Los precios se aplican automáticamente por variación.</small><div class="category-auto-choice-list">${descOptions.map(({description, rule})=>{
    const text=description.slice(0,120)+(description.length>120?'…':'');
    const active=String(rule.id)===selectedId;
    return `<button type="button" class="btn small ${active?'green':'blue'}" data-apply-auto-description="${rule.id}"><b>${rule.identifier||'Descripción'}</b><em>${text}</em></button>`;
  }).join('')}</div></div>`;
  indicator.querySelectorAll('[data-apply-auto-description]').forEach(btn=>{
    btn.onclick=()=>{
      const rule=rules.find(r=>String(r.id)===String(btn.dataset.applyAutoDescription));
      if(!rule) return;
      applyDescriptionOnly(rule, { force:true });
      toast('success',`descripción aplicada: ${rule.identifier||'categoría/auto'}`);
    };
  });
}
function applySharedAutoDefaults(rules=[]){
  let changed=false;
  const applyIfUnique=(selector,key)=>{
    const values=uniqueAutoValues(rules,key);
    if(values.length===1) changed = setAutoValue($(selector), values[0]) || changed;
  };
  // Los precios solo se rellenan en los campos base cuando son comunes.
  // Si hay precios distintos, no se fuerza un selector: cada variación recibe su precio propio al generarse.
  applyIfUnique('#productBasePrice','base_price');
  const discountValues=uniqueAutoValues(rules,'discount_price');
  const baseValues=uniqueAutoValues(rules,'base_price');
  if(discountValues.length===1) changed = setAutoValue($('#variationPrice'), discountValues[0]) || changed;
  else if(!discountValues.length && baseValues.length===1) changed = setAutoValue($('#variationPrice'), baseValues[0]) || changed;
  applyIfUnique('#variationWholesalePrice','wholesale_price');
  const descValues=uniqueAutoValues(rules,'description');
  if(descValues.length===1) changed = setAutoValue($('#productDescription'), descValues[0]) || changed;
  return changed;
}
function applyCategoryAutoDefaults(){
  const rules=autoRulesForBranch(currentBranch());
  activeCategoryAutoRuleId = null;
  if(!rules.length){ renderCategoryAutoChooser([]); return []; }
  if(rules.length===1){
    const changed=applyCategoryAutoRule(rules[0], {force:false, generate:false});
    renderCategoryAutoChooser(rules, rules[0]);
    if(changed) toast('success',`valores automáticos aplicados: ${rules[0].identifier||'categoría/auto'}`);
    return rules;
  }
  const sharedChanged=applySharedAutoDefaults(rules);
  renderCategoryAutoChooser(rules, null);
  if(sharedChanged) toast('success','valores automáticos comunes aplicados');
  return rules;
}
function clearAutoGeneratedDrafts(){
  const before=variationsDraft.length;
  variationsDraft=variationsDraft.filter(v=>!v._autoRule);
  if(before!==variationsDraft.length) renderDrafts();
}
function refreshAllowedSizes(){
  const branch=currentBranch();
  opt($('#variationSize'), allowedSizesForBranch(branch), branch.category_id?'Talla permitida por rama':'Talla');
  opt($('#variationSubSize'), catalogs.subSizes, 'Subtalla opcional');
}
function previewColor(){ const c=selectedColor(); $('#productColorPreview').innerHTML = c ? `<span class="colorchip"><span class="swatch" style="background:${c.color_hex || '#fff'}"></span><b>${c.color_name}</b><small class="muted"> ${c.color_code || ''}</small></span>` : 'Selecciona un color.'; }
function fillCatalogs(){
  opt($('#productCategory'), catalogs.categories, 'Categoría');
  opt($('#productSubcategory'), [], 'Primero categoría');
  opt($('#productSubsubcategory'), [], 'Primero subcategoría'); opt($('#productSubsubsubcategory'), [], 'Primero subsubcategoría'); opt($('#productSubsubsubsubcategory'), [], 'Primero subsubsubcategoría');
  opt($('#productColor'), catalogs.colors, 'Color del producto');
  opt($('#productBrand'), catalogs.brands||[], 'Sin marca');
  opt($('#variationSizeTag'), catalogs.sizeTags, 'Tag talla');
  opt($('#variationSize'), catalogs.sizes, 'Talla');
  opt($('#variationSubSize'), catalogs.subSizes, 'Subtalla opcional');
  $('#existingProduct').innerHTML = '<option value="">Selecciona producto</option>' + groupedProducts().map(p=>`<option value="${p.product_id}">${p.name}</option>`).join('');
}
function normalizeForMatch(value=''){
  return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}
function tokensForAutoRule(rule={}){
  return normalizeForMatch([rule.identifier, rule.description].filter(Boolean).join(' ')).split(/\s+/).filter(Boolean);
}
function autoRuleMatchesVariation(rule={}, size={}, sub={}){
  const hay = ` ${normalizeForMatch([rule.identifier, rule.description].filter(Boolean).join(' '))} `;
  const candidates = [size?.name, size?.code, sub?.name, sub?.code].map(normalizeForMatch).filter(Boolean);
  if(!hay.trim() || !candidates.length) return 0;
  let score=0;
  for(const c of candidates){
    if(!c) continue;
    if(hay.trim()===c) score+=100;
    if(hay.includes(` ${c} `)) score+=80;
    const parts=c.split(/\s+/).filter(Boolean);
    for(const part of parts){
      if(part.length>=2 && hay.includes(` ${part} `)) score+=20;
    }
  }
  return score;
}
function commonAutoRuleForPrices(rules=[]){
  if(!rules.length) return null;
  if(rules.length===1) return rules[0];
  const same=(key)=>uniqueAutoValues(rules,key).length<=1;
  if(same('base_price') && same('discount_price') && same('wholesale_price')) return rules.find(r=>r.discount_price!==null&&r.discount_price!==undefined&&r.discount_price!=='') || rules[0];
  return null;
}
function resolveAutoRuleForVariation(autoRules=[], size={}, sub={}){
  const rules=Array.isArray(autoRules) ? autoRules.filter(Boolean) : (autoRules ? [autoRules] : []);
  if(!rules.length) return null;
  if(rules.length===1) return rules[0];
  const scored=rules.map(rule=>({ rule, score:autoRuleMatchesVariation(rule, size, sub) })).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || Number(b.rule.id||0)-Number(a.rule.id||0));
  if(scored.length) return scored[0].rule;
  return commonAutoRuleForPrices(rules);
}
function priceFromAutoRuleOrFields(rule=null){
  const priceValue = rule ? (rule.discount_price ?? rule.base_price) : ($('#variationPrice').value || $('#productBasePrice').value);
  const wholesaleValue = rule ? rule.wholesale_price : $('#variationWholesalePrice')?.value;
  return {
    price: Number(priceValue || 0),
    wholesale_price: wholesaleValue === null || wholesaleValue === undefined || wholesaleValue === '' ? null : Number(wholesaleValue || 0)
  };
}
function autoGenerateFromCategory(autoRules=null){
  const branch = currentBranch();
  const color = selectedColor();
  const tag = selectedTag();
  if(!branch.category_id) return;
  const rules = allowedRulesForBranch(branch);
  if(!rules.length) return;
  if(!color) { toast('warn','Selecciona color para cargar las tallas default de la categoría.'); return; }
  if(!tag) { toast('warn','Crea o selecciona un tag de talla para generar variaciones.'); return; }
  const existingIds = $('#productMode').value==='existing' ? existingSizeIdsForSelectedProduct() : new Set();
  let added = 0;
  for(const rule of rules){
    const size = find(catalogs.sizes, rule.size_id);
    const sub = find(catalogs.subSizes, rule.sub_size_id);
    if(!size) continue;
    if(existingIds.has(Number(size.id))) continue;
    if(variationsDraft.some(v=>Number(v.size_id)===Number(size.id))) continue;
    variationsDraft.push({
      ...color,
      size_tag_id: tag.id,
      size_tag_name: tag.name,
      size_id: size.id,
      size_name: size.name,
      sub_size_id: sub?.id || null,
      sub_size_name: sub?.name || null,
      qty: Number($('#variationQty').value||0),
      ...priceFromAutoRuleOrFields(resolveAutoRuleForVariation(autoRules, size, sub)),
      _autoRule: true
    });
    added++;
  }
  if(added) { renderDrafts(); toast('success',`${added} tallas de la categoría agregadas automáticamente`); }
}
function handleBranchRuleChange(){
  refreshAllowedSizes();
  const autoRules = applyCategoryAutoDefaults();
  clearAutoGeneratedDrafts();
  autoGenerateFromCategory(autoRules);
}
function wireDependent(){
  $('#productCategory').onchange = e => { opt($('#productSubcategory'), subs(e.target.value), 'Subcategoría'); opt($('#productSubsubcategory'), [], 'Primero subcategoría'); opt($('#productSubsubsubcategory'), [], 'Primero subsubcategoría'); opt($('#productSubsubsubsubcategory'), [], 'Primero subsubsubcategoría'); handleBranchRuleChange(); };
  $('#productSubcategory').onchange = e => { opt($('#productSubsubcategory'), subsubs(e.target.value), 'Subsubcategoría'); opt($('#productSubsubsubcategory'), [], 'Primero subsubcategoría'); opt($('#productSubsubsubsubcategory'), [], 'Primero subsubsubcategoría'); handleBranchRuleChange(); };
  $('#productSubsubcategory').onchange = e => { opt($('#productSubsubsubcategory'), subsubsubs(e.target.value), 'Subsubsubcategoría'); opt($('#productSubsubsubsubcategory'), [], 'Primero subsubsubcategoría'); handleBranchRuleChange(); };
  $('#productSubsubsubcategory').onchange = e => { opt($('#productSubsubsubsubcategory'), subsubsubsubs(e.target.value), 'Subsubsubsubcategoría'); handleBranchRuleChange(); };
  $('#productSubsubsubsubcategory').onchange = () => handleBranchRuleChange();
  $('#productColor').onchange = () => { previewColor(); if($('#productCategory').value && !variationsDraft.filter(v=>!v._autoRule).length) { const autoRules=autoRulesForBranch(currentBranch()); clearAutoGeneratedDrafts(); autoGenerateFromCategory(autoRules); } };
  $('#variationSizeTag').onchange = () => { if($('#productCategory').value && !variationsDraft.filter(v=>!v._autoRule).length) { const autoRules=autoRulesForBranch(currentBranch()); clearAutoGeneratedDrafts(); autoGenerateFromCategory(autoRules); } };
  $('#variationSize').onchange = () => opt($('#variationSubSize'), allowedSubSizesForBranchSize(currentBranch(),$('#variationSize').value), 'Subtalla opcional');
}
function toggleMode(){ const existing=$('#productMode').value==='existing'; $('#newProductFields').classList.toggle('hidden', existing); $('#existingProductWrap').classList.toggle('hidden', !existing); variationsDraft=[]; renderDrafts(); renderExistingVariations(); }
function renderDrafts(){
  $('#variationList').innerHTML = variationsDraft.length ? `<table class="table editable-variation-table"><thead><tr><th>Color producto</th><th>Tag</th><th>Talla</th><th>Subtalla</th><th>Cantidad</th><th>Precio</th><th>Mayoreo</th><th></th></tr></thead><tbody>${variationsDraft.map((v,i)=>`<tr><td><span class="colorchip"><span class="swatch" style="background:${v.color_hex||'#fff'}"></span>${v.color_name}</span></td><td>${v.size_tag_name}</td><td><b>${v.size_name}</b></td><td>${v.sub_size_name||''}</td><td><input class="inline-input qty-input" type="number" min="0" value="${Number(v.qty||0)}" data-draft-qty="${i}"></td><td><input class="inline-input price-input" type="number" min="0" step="0.01" value="${Number(v.price||0)}" data-draft-price="${i}"></td><td><input class="inline-input price-input" type="number" min="0" step="0.01" value="${v.wholesale_price==null?'':Number(v.wholesale_price||0)}" data-draft-wholesale-price="${i}"></td><td><button type="button" class="btn red small" data-remove="${i}">Quitar</button></td></tr>`).join('')}</tbody></table><p class="muted mini-help">Puedes ajustar cantidad y precio directo en la tabla antes de guardar.</p>` : '<p class="muted">No has agregado variaciones a la lista.</p>';
  document.querySelectorAll('[data-remove]').forEach(btn=>btn.onclick=()=>{ variationsDraft.splice(Number(btn.dataset.remove),1); renderDrafts(); });
  document.querySelectorAll('[data-draft-qty]').forEach(input=>input.oninput=()=>{ const i=Number(input.dataset.draftQty); variationsDraft[i].qty=Number(input.value||0); });
  document.querySelectorAll('[data-draft-price]').forEach(input=>input.oninput=()=>{ const i=Number(input.dataset.draftPrice); variationsDraft[i].price=Number(input.value||0); });
  document.querySelectorAll('[data-draft-wholesale-price]').forEach(input=>input.oninput=()=>{ const i=Number(input.dataset.draftWholesalePrice); variationsDraft[i].wholesale_price=input.value===''?null:Number(input.value||0); });
}
function addDraft(){
  const color = selectedColor();
  const tag = find(catalogs.sizeTags,$('#variationSizeTag').value);
  const size = find(catalogs.sizes,$('#variationSize').value);
  const sub = find(catalogs.subSizes,$('#variationSubSize').value);
  if(!color) return toast('error','Selecciona el color del producto.');
  if(!tag || !size) return toast('error','Selecciona tag talla y talla.');
  if(variationsDraft.some(v=>Number(v.size_id)===Number(size.id))) return toast('error', duplicateSizeMessage(size.name));
  if($('#productMode').value==='existing' && existingSizeIdsForSelectedProduct().has(Number(size.id))) return toast('error', duplicateSizeMessage(size.name));
  variationsDraft.push({ ...color, size_tag_id:tag.id, size_tag_name:tag.name, size_id:size.id, size_name:size.name, sub_size_id:sub?.id||null, sub_size_name:sub?.name||null, qty:Number($('#variationQty').value||0), price:Number($('#variationPrice').value||$('#productBasePrice').value||0), wholesale_price: $('#variationWholesalePrice')?.value === '' ? null : Number($('#variationWholesalePrice')?.value || 0) });
  renderDrafts();
  toast('success','variación agregada a la lista');
}
function renderExistingVariations(){
  const id=Number($('#existingProduct').value||0);
  const rows=products.filter(p=>Number(p.product_id)===id && p.variation_id);
  $('#existingVariations').innerHTML = rows.length ? `<table class="table"><thead><tr><th>Foto</th><th>SKU</th><th>Color</th><th>Talla</th><th>Stock</th><th>Precio</th><th>Mayoreo</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.thumbnail?`<img class="mini" src="${img(r.thumbnail)}">`:''}</td><td><b>${r.sku}</b></td><td><span class="colorchip"><span class="swatch" style="background:${r.color_hex||r.color_code||'#fff'}"></span>${r.color_name||''}</span></td><td>${r.size_name||''} ${r.sub_size_name||''}</td><td><span class="badge">${r.qty||0} pzs</span></td><td>$${Number(r.price||0).toFixed(2)}</td><td>${r.wholesale_price!=null&&r.wholesale_price!==''?'$'+Number(r.wholesale_price||0).toFixed(2):'<span class="muted">Sin mayoreo</span>'}</td></tr>`).join('')}</tbody></table>` : 'Este producto no tiene variaciones todavía.';
  const first=rows[0];
  if(first){
    if(first.category_id){ $('#productCategory').value=first.category_id; refreshAllowedSizes(); }
    const c=(catalogs.colors||[]).find(x=>x.name===first.color_name || x.code===first.color_code);
    if(c){ $('#productColor').value=c.id; previewColor(); }
  }
}
async function submit(e){
  e.preventDefault();
  if(!variationsDraft.length) return toast('error','Agrega al menos una variación a la lista.');
  try{
    if($('#productMode').value==='existing'){
      const productId=$('#existingProduct').value;
      if(!productId) return toast('error','Selecciona un producto existente.');
      await apiPost(`/products/${productId}/variations`, { variations: variationsDraft });
      toast('success','variaciones guardadas');
    }else{
      if(!$('#productName').value.trim()) return toast('error','El nombre del producto es obligatorio.');
      const payload={ name:$('#productName').value.trim(), description:$('#productDescription').value, base_price:Number($('#productBasePrice').value||0), category_id:$('#productCategory').value||null, subcategory_id:$('#productSubcategory').value||null, subsubcategory_id:$('#productSubsubcategory').value||null, subsubsubcategory_id:$('#productSubsubsubcategory').value||null, subsubsubsubcategory_id:$('#productSubsubsubsubcategory').value||null, brand_id:$('#productBrand')?.value||null, tags:$('#productTags').value.split(',').map(x=>x.trim()).filter(Boolean), variations: variationsDraft };
      const form=new FormData();
      form.append('payload', JSON.stringify(payload));
      [...$('#productGallery').files].forEach((f, idx)=>{
        const ext=(f.name.match(/\.[^.]+$/)?.[0] || '.jpg').toLowerCase();
        const safeName=payload.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[<>:"/\\|?*\x00-\x1F]/g,'').replace(/\s+/g,' ').trim() || 'producto';
        const imageName=`${safeName}${idx>0?' '+(idx+1):''}${ext}`;
        form.append('gallery', new File([f], imageName, { type:f.type || 'image/jpeg' }));
      });
      await apiPost('/products', form, true);
      toast('success','producto guardado');
    }
    variationsDraft=[]; renderDrafts(); e.target.reset(); previewColor(); await loadData(); toggleMode();
  }catch(err){ toast('error', err.message); }
}
async function loadData(){ catalogs=(await apiGet('/catalogs')).data; products=(await apiGet('/products')).data; fillCatalogs(); if(!document.querySelector('#categoryAutoAppliedHint')){ const h=document.createElement('p'); h.id='categoryAutoAppliedHint'; h.className='muted mini-help'; h.textContent='Sin automatización aplicada.'; document.querySelector('#newProductFields')?.appendChild(h); } window.enhanceAllSelects?.(); refreshAllowedSizes(); applyCategoryAutoDefaults(); renderExistingVariations(); }
async function boot(){ try{ await apiGet('/health'); $('#apiStatus').textContent='API conectada'; await loadData(); }catch(e){ $('#apiStatus').textContent='API no disponible'; toast('error',e.message); } wireDependent(); window.enhanceAllSelects?.(); $('#productMode').onchange=toggleMode; $('#existingProduct').onchange=()=>{variationsDraft=[]; renderDrafts(); renderExistingVariations();}; $('#addVariationBtn').onclick=addDraft; $('#productForm').onsubmit=submit; renderDrafts(); }
boot();






setTimeout(()=>window.enhanceAllSelects?.(),300);



/* V57 SMART SELECTS - overlay fijo sin recortes y dependientes actualizables */
(() => {
  const readyAttr = 'smartSelectReadyV57';

  function catalogSafe(){ try { return typeof catalogs !== 'undefined' ? catalogs : {}; } catch(_e){ return {}; } }
  function fallbackStatusClass(value=''){
    const v=String(value||'').toUpperCase();
    return {PENDIENTE:'status-pendiente',CONFIRMADO:'status-confirmado',PROCESANDO:'status-procesando',EN_CAMINO:'status-en-camino',ENTREGADO:'status-entregado',DEVUELTO:'status-devuelto',CANCELADO:'status-cancelado',SUCURSAL:'status-sucursal',INCIDENCIA:'status-incidencia'}[v]||'';
  }
  function fallbackStatusPretty(value=''){
    const v=String(value||'').toUpperCase();
    return {PENDIENTE:'🟠 Pendiente',CONFIRMADO:'🔵 Confirmado',PROCESANDO:'🟣 Procesando',EN_CAMINO:'🛵 En camino',ENTREGADO:'🟢 Entregado',DEVUELTO:'🟤 Devuelto',CANCELADO:'🔴 Cancelado',SUCURSAL:'🏬 Sucursal',INCIDENCIA:'⚠️ Incidencia'}[v]||'Todos los estados';
  }
  function safeImg(path){
    try{
      if(!path) return '';
      if(String(path).startsWith('http')) return path;
      if(typeof img === 'function') return img(path);
      if(typeof UPLOAD_BASE !== 'undefined') return `${UPLOAD_BASE}${path}`;
    }catch(_e){}
    return path || '';
  }
  function getText(sel,opt){
    return opt?.textContent?.trim() || sel?.getAttribute('placeholder') || 'Selecciona';
  }
  function meta(sel,opt){
    const key=((sel.id||'')+' '+(sel.name||'')).toLowerCase();
    const val=opt?.value||'';
    const text=getText(sel,opt);
    const catalog=catalogSafe();
    if(key.includes('color')){
      const c=(catalog.colors||[]).find(x=>String(x.id)===String(val));
      const hex=c?.hex_value||c?.hex_code||'#eef4ff';
      return `<span class="smart-dot" style="background:${hex}"></span><span><b>${text}</b>${c?.code?`<small>${c.code}</small>`:''}</span>`;
    }
    if(key.includes('brand') || key.includes('marca')){
      const b=(catalog.brands||[]).find(x=>String(x.id)===String(val));
      const url=b?.image_url ? safeImg(b.image_url) : '';
      return `${url?`<img class="smart-img" src="${url}" onerror="this.remove()">`:'<span class="smart-avatar">🏷️</span>'}<span><b>${text}</b>${b?.link_url?`<small>${b.link_url}</small>`:''}</span>`;
    }
    if(key.includes('driver') || key.includes('chofer')){
      const d=(catalog.drivers||[]).find(x=>String(x.id)===String(val));
      return `<span class="smart-avatar">🚍</span><span><b>${text}</b>${d?`<small>${[d.bus_name||d.truck_name, d.bus_box?'Cajón '+d.bus_box:'', d.phone||''].filter(Boolean).join(' · ')}</small>`:''}</span>`;
    }
    if(key.includes('shipping') || key.includes('envio')){
      const s=(catalog.shippingMethods||[]).find(x=>String(x.id)===String(val));
      return `<span class="smart-avatar">📦</span><span><b>${text}</b>${s?`<small>${s.provider_type||'Proveedor'} · $${Number(s.default_cost||0).toFixed(2)}</small>`:''}</span>`;
    }
    if(key.includes('payment') || key.includes('cuenta')){
      const a=(catalog.paymentAccounts||[]).find(x=>String(x.id)===String(val));
      return `<span class="smart-avatar">🏦</span><span><b>${text}</b>${a?`<small>${[a.bank_name,a.account_number||a.reference].filter(Boolean).join(' · ')}</small>`:''}</span>`;
    }
    if(key.includes('status') || key.includes('estado')){
      const cls=(typeof statusClass==='function'?statusClass(val):fallbackStatusClass(val));
      const pretty=(typeof statusPretty==='function'?statusPretty(val):fallbackStatusPretty(val));
      return `<span class="smart-status-dot ${cls}"></span><span><b>${pretty||text}</b></span>`;
    }
    if(key.includes('category') || key.includes('categoria')) return `<span class="smart-avatar">🗂️</span><span><b>${text}</b></span>`;
    if(key.includes('size') || key.includes('talla')) return `<span class="smart-avatar">📏</span><span><b>${text}</b></span>`;
    if(key.includes('tax') || key.includes('iva')) return `<span class="smart-avatar">🧾</span><span><b>${text}</b></span>`;
    if(key.includes('discount') || key.includes('descuento')) return `<span class="smart-avatar">🏷️</span><span><b>${text}</b></span>`;
    if(key.includes('user') || key.includes('usuario')) return `<span class="smart-avatar">👤</span><span><b>${text}</b></span>`;
    return `<span class="smart-avatar">▾</span><span><b>${text}</b></span>`;
  }
  function sync(sel){
    const wrap=sel?.closest?.('.smart-select-wrap');
    if(!wrap) return;
    const selected=sel.options[sel.selectedIndex] || sel.options[0] || {value:'',textContent:sel.getAttribute('placeholder')||'Selecciona'};
    const btn=wrap.querySelector('.smart-select-button');
    if(btn) btn.innerHTML=meta(sel,selected);
  }
  function positionPanel(sel){
    const wrap=sel.closest('.smart-select-wrap');
    const btn=wrap?.querySelector('.smart-select-button');
    const panel=wrap?.querySelector('.smart-select-panel');
    if(!btn || !panel) return;
    const r=btn.getBoundingClientRect();
    const vw=window.innerWidth;
    const vh=window.innerHeight;
    const width=Math.min(Math.max(r.width,260), vw-24);
    const left=Math.min(Math.max(12,r.left), vw-width-12);
    const below=vh-r.bottom;
    const above=r.top;
    const openUp=below<320 && above>below;
    panel.style.position='fixed';
    panel.style.left=left+'px';
    panel.style.width=width+'px';
    panel.style.right='auto';
    panel.style.zIndex='99999';
    panel.style.maxHeight=Math.max(220, Math.min(420,(openUp?above:below)-16))+'px';
    if(openUp){
      panel.style.top='auto';
      panel.style.bottom=(vh-r.top+8)+'px';
    }else{
      panel.style.bottom='auto';
      panel.style.top=(r.bottom+8)+'px';
    }
  }
  function renderOptions(sel,term=''){
    const wrap=sel.closest('.smart-select-wrap');
    const list=wrap.querySelector('.smart-select-options');
    const q=String(term||'').trim().toLowerCase();
    const qDigits=q.replace(/\D/g,'');
    const opts=[...sel.options].filter(o=>{
      const t=o.textContent.toLowerCase();
      const v=String(o.value||'').toLowerCase();
      return !q || t.includes(q) || v.includes(q) || (qDigits && t.replace(/\D/g,'').includes(qDigits));
    }).slice(0,160);
    list.innerHTML=opts.map(o=>{
      const active=String(o.value)===String(sel.value)?'active':'';
      return `<button type="button" class="smart-option ${active}" data-value="${String(o.value).replace(/"/g,'&quot;')}">${meta(sel,o)}</button>`;
    }).join('') || `<div class="smart-empty">Sin resultados</div>`;
    list.querySelectorAll('.smart-option').forEach(btn=>btn.onclick=()=>{
      sel.value=btn.dataset.value;
      sel.dispatchEvent(new Event('change',{bubbles:true}));
      sync(sel);
      wrap.querySelector('.smart-select-panel')?.classList.remove('open');
      setTimeout(()=>window.enhanceAllSelects?.(),0);
    });
  }
  function open(sel){
    const wrap=sel.closest('.smart-select-wrap');
    const panel=wrap.querySelector('.smart-select-panel');
    const search=wrap.querySelector('.smart-select-search');
    document.querySelectorAll('.smart-select-panel.open').forEach(p=>{if(p!==panel)p.classList.remove('open')});
    panel.classList.add('open');
    search.value='';
    renderOptions(sel,'');
    positionPanel(sel);
    setTimeout(()=>search.focus(),20);
  }
  function enhance(sel){
    if(!sel || sel.dataset[readyAttr] || sel.type==='hidden') { sync(sel); return; }
    sel.dataset[readyAttr]='1';
    sel.classList.add('select-pro','smart-native-select');
    const wrap=document.createElement('div');
    wrap.className='smart-select-wrap';
    sel.parentNode.insertBefore(wrap,sel);
    wrap.appendChild(sel);
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='smart-select-button';
    const panel=document.createElement('div');
    panel.className='smart-select-panel';
    panel.innerHTML=`<input class="smart-select-search" placeholder="Buscar opción..." autocomplete="off"><div class="smart-select-options"></div>`;
    wrap.appendChild(btn);
    wrap.appendChild(panel);
    btn.onclick=()=>open(sel);
    panel.querySelector('.smart-select-search').addEventListener('input',e=>renderOptions(sel,e.target.value));
    panel.querySelector('.smart-select-search').addEventListener('keydown',e=>{if(e.key==='Escape')panel.classList.remove('open')});
    sel.addEventListener('change',()=>{sync(sel);});
    sync(sel);
  }
  window.enhanceAllSelects = function(){
    document.querySelectorAll('select').forEach(sel=>{enhance(sel);sync(sel);});
  };
  document.addEventListener('click',e=>{
    if(!e.target.closest('.smart-select-wrap')){
      document.querySelectorAll('.smart-select-panel.open').forEach(p=>p.classList.remove('open'));
    }
  });
  window.addEventListener('resize',()=>document.querySelectorAll('.smart-select-panel.open').forEach(p=>{
    const sel=p.closest('.smart-select-wrap')?.querySelector('select');
    if(sel) positionPanel(sel);
  }));
  window.addEventListener('scroll',()=>document.querySelectorAll('.smart-select-panel.open').forEach(p=>{
    const sel=p.closest('.smart-select-wrap')?.querySelector('select');
    if(sel) positionPanel(sel);
  }), true);
})();

