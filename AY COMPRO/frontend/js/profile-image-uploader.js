import { apiPost, apiPatch } from './api.js';
import { safeImg, esc, toast } from './phone-common.js';

export function userImageUrl(u = {}){
  return safeImg(u.image_url || u.photo_url || u.photo || 'assets/logo.png') || 'assets/logo.png';
}

export function syncStoredUserImage(userId, imageUrl){
  const id = Number(userId || 0);
  const updateObj = (obj)=>{
    if(!obj || typeof obj !== 'object') return obj;
    if(id && Number(obj.id || 0) !== id) return obj;
    return { ...obj, image_url:imageUrl, photo_url:imageUrl, photo:imageUrl };
  };
  ['AY_AUTH_USER','AY_SESSION_USER'].forEach(key=>{
    try{
      const obj = JSON.parse(localStorage.getItem(key) || 'null');
      if(obj) localStorage.setItem(key, JSON.stringify(updateObj(obj)));
    }catch{}
  });
  try{
    const arr = JSON.parse(localStorage.getItem('AY_HOME_SESSIONS') || '[]');
    if(Array.isArray(arr)) localStorage.setItem('AY_HOME_SESSIONS', JSON.stringify(arr.map(updateObj)));
  }catch{}
  document.querySelectorAll('[data-session-photo], .phone-user-mini img, .phone-profile-row img').forEach(img=>{
    img.src = userImageUrl({ image_url:imageUrl });
  });
}

function makeModal(){
  const old = document.querySelector('#profileCropModal');
  if(old) old.remove();
  const modal = document.createElement('div');
  modal.id = 'profileCropModal';
  modal.className = 'profile-crop-modal open';
  modal.innerHTML = `
    <div class="profile-crop-card">
      <div class="profile-crop-head">
        <div><b>Foto de perfil</b><small>Sube una imagen, acércala y céntrala.</small></div>
        <button type="button" class="profile-crop-close" data-close-profile-crop>×</button>
      </div>
      <label class="profile-file-picker">Seleccionar imagen<input type="file" accept="image/*" id="profileCropFile"></label>
      <div class="profile-crop-preview" id="profileCropPreview"><span>Selecciona una imagen</span></div>
      <label class="profile-zoom-label">Zoom<input id="profileCropZoom" type="range" min="1" max="3" step="0.01" value="1"></label>
      <div class="profile-crop-actions">
        <button type="button" class="btn dark" data-close-profile-crop>Cancelar</button>
        <button type="button" class="btn" id="profileCropSave">Guardar foto</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e=>{ if(e.target.matches('[data-close-profile-crop]') || e.target === modal) modal.remove(); });
  return modal;
}

function loadImage(file){
  return new Promise((resolve,reject)=>{
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = ()=>resolve({ img, url });
    img.onerror = reject;
    img.src = url;
  });
}

function canvasBlob(canvas){
  return new Promise(resolve=>canvas.toBlob(resolve, 'image/jpeg', .9));
}

export async function openProfileImageUploader(user = {}, options = {}){
  const targetId = Number(options.userId || user.id || 0);
  if(!targetId) return toast('error','Usuario no válido.');
  const modal = makeModal();
  const input = modal.querySelector('#profileCropFile');
  const preview = modal.querySelector('#profileCropPreview');
  const zoomInput = modal.querySelector('#profileCropZoom');
  const save = modal.querySelector('#profileCropSave');
  let source = null;
  let objectUrl = '';
  let zoom = 1;
  let dx = 0;
  let dy = 0;
  let dragging = false;
  let start = null;

  const renderPreview = ()=>{
    if(!source){ preview.innerHTML='<span>Selecciona una imagen</span>'; return; }
    preview.innerHTML = `<img id="profileCropImg" src="${esc(objectUrl)}" alt="Foto">`;
    const imgEl = preview.querySelector('img');
    imgEl.style.transform = `translate(${dx}px, ${dy}px) scale(${zoom})`;
  };
  const updateTransform = ()=>{
    const imgEl = preview.querySelector('img');
    if(imgEl) imgEl.style.transform = `translate(${dx}px, ${dy}px) scale(${zoom})`;
  };

  input.addEventListener('change', async()=>{
    const file = input.files?.[0];
    if(!file) return;
    if(objectUrl) URL.revokeObjectURL(objectUrl);
    const loaded = await loadImage(file);
    source = loaded.img;
    objectUrl = loaded.url;
    zoom = 1; dx = 0; dy = 0;
    zoomInput.value = '1';
    renderPreview();
  });
  zoomInput.addEventListener('input', ()=>{ zoom = Number(zoomInput.value || 1); updateTransform(); });
  preview.addEventListener('pointerdown', e=>{
    if(!source) return;
    dragging = true;
    start = { x:e.clientX, y:e.clientY, dx, dy };
    preview.setPointerCapture?.(e.pointerId);
  });
  preview.addEventListener('pointermove', e=>{
    if(!dragging || !start) return;
    dx = start.dx + (e.clientX - start.x);
    dy = start.dy + (e.clientY - start.y);
    updateTransform();
  });
  preview.addEventListener('pointerup', ()=>{ dragging=false; start=null; });
  preview.addEventListener('pointercancel', ()=>{ dragging=false; start=null; });

  save.addEventListener('click', async()=>{
    if(!source) return toast('error','Selecciona una imagen.');
    try{
      save.disabled = true;
      save.textContent = 'Guardando...';
      const size = 640;
      const previewSize = 280;
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0,0,size,size);
      const baseScale = Math.max(previewSize / source.naturalWidth, previewSize / source.naturalHeight);
      const finalScale = baseScale * zoom * (size / previewSize);
      const drawW = source.naturalWidth * finalScale;
      const drawH = source.naturalHeight * finalScale;
      const drawX = (size - drawW) / 2 + dx * (size / previewSize);
      const drawY = (size - drawH) / 2 + dy * (size / previewSize);
      ctx.drawImage(source, drawX, drawY, drawW, drawH);
      const blob = await canvasBlob(canvas);
      const fd = new FormData();
      fd.append('folder','user-profiles');
      fd.append('filename',`perfil-${targetId}-${Date.now()}.jpg`);
      fd.append('file', blob, `perfil-${targetId}.jpg`);
      const uploaded = await apiPost('/assets/upload', fd, true);
      const imageUrl = uploaded?.data?.url || uploaded?.url;
      if(!imageUrl) throw new Error('No se recibió URL de imagen.');
      await apiPatch(`/users/${targetId}/profile-image`, { image_url:imageUrl });
      syncStoredUserImage(targetId, imageUrl);
      modal.remove();
      toast('success','Foto de perfil actualizada.');
      options.onSaved?.(imageUrl);
    }catch(e){
      save.disabled = false;
      save.textContent = 'Guardar foto';
      toast('error', e.message || 'No se pudo guardar la imagen.');
    }
  });
}
