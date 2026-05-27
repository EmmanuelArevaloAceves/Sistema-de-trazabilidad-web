import { UPLOAD_BASE } from './api.js';
function esc(v){
  return String(v ?? '').replace(/[&<>"]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
}

function fileSafe(v='cif'){
  return String(v || 'cif').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w\s-]/g,'').trim().replace(/\s+/g,'-') || 'cif';
}

export function billingProfileForAccount(account={}, profiles=[]){
  return (profiles || []).find(p => String(p.id) === String(account.billing_profile_id || '')) || null;
}

export function billingProfileOptions(profiles=[], selected=''){
  return `<option value="">Sin RFC ligado</option>${(profiles || []).map(p => {
    const label = [p.business_name || p.name || 'RFC', p.rfc].filter(Boolean).join(' - ');
    return `<option value="${esc(p.id)}" ${String(p.id) === String(selected || '') ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('')}`;
}

function value(profile={}, keys=[], fallback='N/A'){
  for(const key of keys){
    const v = profile[key];
    if(v !== undefined && v !== null && String(v).trim()) return String(v).trim();
  }
  return fallback;
}

function cifPdfUrl(profile={}){
  return String(profile?.cif_pdf_url || profile?.cifPdfUrl || profile?.cif_url || '').trim();
}

function resolvedUrl(url=''){
  const s = String(url || '').trim();
  if(!s) return '';
  if(/^https?:\/\//i.test(s) || /^data:/i.test(s) || /^blob:/i.test(s)) return s;
  const base = String(UPLOAD_BASE || '').replace(/\/$/, '');
  return `${base}${s.startsWith('/') ? s : '/' + s}`;
}

function storedCifName(profile={}, account={}){
  const rawName = profile?.cif_pdf_name || profile?.cifPdfName || profile?.business_name || profile?.rfc || account?.name || 'CIF';
  const name = String(rawName || 'CIF.pdf').trim();
  return /\.pdf$/i.test(name) ? name : `CIF-${fileSafe(name)}.pdf`;
}

export function cifLineItems(profile={}, account={}){
  const address = [
    value(profile, ['street'], ''),
    value(profile, ['exterior_number'], ''),
    value(profile, ['interior_number'], ''),
    value(profile, ['neighborhood'], ''),
    value(profile, ['municipality','city'], ''),
    value(profile, ['state'], ''),
    value(profile, ['postal_code','zip'], '')
  ].filter(Boolean).join(', ');
  return [
    ['Razon social', value(profile, ['business_name','name'])],
    ['RFC', value(profile, ['rfc'])],
    ['Regimen fiscal', value(profile, ['fiscal_regime'])],
    ['Uso CFDI', value(profile, ['cfdi_use'])],
    ['Codigo postal', value(profile, ['postal_code','zip'])],
    ['Correo', value(profile, ['email'])],
    ['Telefono', value(profile, ['phone'])],
    ['Direccion', address || 'N/A'],
    ['Cuenta ligada', value(account, ['name'])],
    ['Banco', value(account, ['bank_name'])],
    ['Titular cuenta', value(account, ['account_holder'])]
  ];
}

function escapePdfText(text){
  return String(text ?? '').replace(/[\\()]/g, '\\$&').replace(/\r?\n/g, ' ');
}

function wrapPdfText(text, maxChars=76){
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for(const word of words){
    const next = current ? `${current} ${word}` : word;
    if(next.length > maxChars && current){
      lines.push(current);
      current = word;
    }else{
      current = next;
    }
  }
  if(current) lines.push(current);
  return lines.length ? lines : [''];
}

function buildSimplePdfBlob(lines){
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 54;
  let y = pageHeight - 64;
  const content = ['BT', '/F1 18 Tf', `${margin} ${y} Td`, `(Constancia de Informacion Fiscal) Tj`];
  y -= 30;
  content.push('/F1 10 Tf', `0 -30 Td`, `(Generado desde AY COMPRO) Tj`);
  y -= 28;
  for(const [label, raw] of lines){
    const text = `${label}: ${raw || 'N/A'}`;
    for(const line of wrapPdfText(text)){
      if(y < 70) break;
      content.push(`0 -18 Td`, `(${escapePdfText(line)}) Tj`);
      y -= 18;
    }
    if(y < 70) break;
    content.push(`0 -6 Td`);
    y -= 6;
  }
  content.push('ET');
  const stream = content.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for(const obj of objects){
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for(let i=1;i<offsets.length;i++) pdf += `${String(offsets[i]).padStart(10,'0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return new Blob([pdf], {type:'application/pdf'});
}

export function buildCifPdfFile(profile={}, account={}){
  const name = fileSafe(profile.business_name || profile.rfc || account.name || 'cif');
  const blob = buildSimplePdfBlob(cifLineItems(profile, account));
  return new File([blob], `CIF-${name}.pdf`, {type:'application/pdf'});
}

export function downloadFile(file){
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name || 'CIF.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

export function downloadCifPdf(profile={}, account={}){
  const storedUrl = cifPdfUrl(profile);
  if(!storedUrl) throw new Error('Este RFC no tiene PDF de CIF adjunto. Sube el PDF real desde Facturación.');
  const a = document.createElement('a');
  a.href = resolvedUrl(storedUrl);
  a.download = storedCifName(profile, account);
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return {url: storedUrl};
}

async function fetchStoredCifFile(profile={}, account={}){
  const storedUrl = cifPdfUrl(profile);
  if(!storedUrl) throw new Error('Este RFC no tiene PDF de CIF adjunto. Sube el PDF real desde Facturación.');
  const response = await fetch(resolvedUrl(storedUrl));
  if(!response.ok) throw new Error('No se pudo leer el PDF del CIF guardado.');
  const blob = await response.blob();
  return new File([blob], storedCifName(profile, account), {type: blob.type || 'application/pdf'});
}

export async function shareCifPdf(profile={}, account={}){
  const title = `CIF ${profile.business_name || profile.rfc || account.name || ''}`.trim();
  const text = `Te comparto el CIF ${profile.business_name || profile.rfc || ''}`.trim();
  const storedUrl = cifPdfUrl(profile);
  if(!storedUrl) throw new Error('Este RFC no tiene PDF de CIF adjunto. Sube el PDF real desde Facturación.');
  try{
    const file = await fetchStoredCifFile(profile, account);
    if(navigator.canShare?.({files:[file]})){
      await navigator.share({title, text, files:[file]});
      return {shared:true};
    }
  }catch(error){
    if(!/no tiene PDF|No se pudo leer/i.test(String(error?.message||''))) console.warn('No se pudo compartir como archivo, se usará link:', error.message);
    else throw error;
  }
  const url = resolvedUrl(storedUrl);
  const wa = `https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}`;
  window.open(wa, '_blank', 'noopener');
  return {shared:false, linked:true};
}

export function cifDropdownHtml(account={}, profile=null, key='cif', buttonClass='btn small'){
  const accountId = account.id || '';
  const profileId = profile?.id || '';
  const label = profile ? `${profile.business_name || profile.name || 'RFC'}${profile.rfc ? ` - ${profile.rfc}` : ''}` : 'Sin RFC ligado';
  const hasPdf = !!cifPdfUrl(profile || {});
  const rows = profile ? cifLineItems(profile, account).slice(0, 8).map(([k,v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('') + `<div><small>PDF CIF adjunto</small><b>${hasPdf ? esc(profile.cif_pdf_name || 'PDF guardado') : 'Sin PDF adjunto'}</b></div>` : `<p class="muted cif-empty">Selecciona un RFC en editar/crear cuenta para habilitar el CIF.</p>`;
  const actions = profile ? `<div class="cif-actions"><button class="${buttonClass}" type="button" data-download-cif="${esc(accountId)}" data-profile-id="${esc(profileId)}" ${hasPdf?'':'disabled'}>Descargar CIF PDF</button><button class="${buttonClass}" type="button" data-send-cif="${esc(accountId)}" data-profile-id="${esc(profileId)}" ${hasPdf?'':'disabled'}>Enviar CIF PDF</button></div>` : '';
  return `<div class="cif-dropdown" data-cif-scope="${esc(key)}"><button class="${buttonClass}" type="button" data-toggle-cif="${esc(key)}">RFC / CIF</button><div class="cif-panel" data-cif-panel="${esc(key)}" hidden><div class="cif-panel-head"><b>${esc(label)}</b></div><div class="cif-grid">${rows}</div>${actions}</div></div>`;
}

export function toggleCifPanel(button){
  const key = button?.dataset?.toggleCif;
  if(!key) return;
  const scope = button.closest('[data-cif-scope]') || document;
  const panel = scope.querySelector(`[data-cif-panel="${CSS.escape(key)}"]`);
  if(panel) panel.hidden = !panel.hidden;
}
