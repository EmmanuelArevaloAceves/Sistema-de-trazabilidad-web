(function(){
  let activePreview=null;
  let activeTrigger=null;

  function closePreview(){
    if(activePreview){ activePreview.remove(); }
    if(activeTrigger){ activeTrigger.classList.remove('product-img-preview-active'); }
    activePreview=null;
    activeTrigger=null;
  }

  function cleanSrc(src){
    if(!src) return '';
    return String(src).trim();
  }

  function isExcluded(img){
    const src=cleanSrc(img.currentSrc || img.src);
    if(!src) return true;
    const text=[img.className,img.id,img.alt,img.closest('[class]')?.className||''].join(' ').toLowerCase();
    if(src.includes('/assets/logo') || src.endsWith('assets/logo.png')) return true;
    if(/brand-logo|login-logo|mass-loading-logo|ticket-logo|account-logo|shipping-logo|bank|captcha|qr/.test(text)) return true;
    if(img.closest('.phone-user-mini,.phone-session-chip,.pre-brand,.brand,.login-card,.mass-loading-card,.account-logo-library,.shipping-logo-library,.gallery-share-images')) return true;
    return false;
  }

  function isProductImage(img){
    if(isExcluded(img)) return false;
    return Boolean(img.closest([
      '.prodcell',
      '.product-card',
      '.product-row',
      '.product-layout',
      '.product-images',
      '.variation-list',
      '.bulk-preview-table',
      '.orders-preview',
      '.order-card',
      '.order-item',
      '.cart-item-card',
      '.factory-list',
      '.factory-orders',
      '.factory-prod',
      '.factory-order-card',
      '.factory-product-card',
      '.factory-product-row',
      '.factory-product-result',
      '.factory-product-selected',
      '.factory-product-list',
      '.ay-design-image',
      '.ay-cap-image',
      '.phone-product-card',
      '.phone-detail-card',
      '.phone-order-card',
      '.phone-gallery-card',
      '.phone-pos-card',
      '.phone-pos-product',
      '.phone-history-card',
      '.phone-modal-image',
      '.rank-row',
      '.drill-item',
      'table.table'
    ].join(',')));
  }

  function titleFor(img){
    const row=img.closest('tr');
    if(row){
      const b=row.querySelector('b');
      if(b?.textContent?.trim()) return b.textContent.trim();
    }
    const card=img.closest('.product-card,.phone-product-card,.phone-detail-card,.factory-order-card,.cart-item-card,.order-card,.factory-prod,.factory-product-card,.factory-product-result,.phone-order-card,.rank-row,.drill-item');
    const b=card?.querySelector('b');
    return b?.textContent?.trim() || img.alt || 'Imagen del producto';
  }

  function buildPreview(img){
    const src=cleanSrc(img.currentSrc || img.src);
    const title=titleFor(img);
    const wrap=document.createElement('div');
    wrap.className='product-img-preview-dropdown';
    wrap.innerHTML=`<button type="button" class="product-img-preview-close" aria-label="Cerrar imagen">×</button><div class="product-img-preview-shell"><img src="${src.replace(/"/g,'&quot;')}" alt="${String(title).replace(/"/g,'&quot;')}"><div class="product-img-preview-caption">${String(title).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</div></div>`;
    wrap.addEventListener('click',e=>{
      if(e.target.closest('.product-img-preview-close') || e.target.closest('.product-img-preview-shell')) closePreview();
    });
    return wrap;
  }

  function insertPreview(img,preview){
    const tr=img.closest('tr');
    const table=tr?.closest('table');
    if(tr && table){
      const cols=table.querySelectorAll('thead th').length || tr.children.length || 1;
      const previewRow=document.createElement('tr');
      previewRow.className='product-img-preview-row';
      const td=document.createElement('td');
      td.colSpan=cols;
      td.appendChild(preview);
      previewRow.appendChild(td);
      tr.after(previewRow);
      activePreview=previewRow;
      return;
    }
    const host=img.closest('.product-card,.phone-product-card,.phone-detail-card,.factory-order-card,.cart-item-card,.order-card,.factory-prod,.factory-product-card,.factory-product-result,.factory-product-selected,.phone-order-card,.rank-row,.drill-item,.ay-design-image,.ay-cap-image') || img.parentElement;
    host.after(preview);
    activePreview=preview;
  }

  document.addEventListener('click',function(e){
    const img=e.target.closest('img');
    if(!img || !isProductImage(img)) return;
    e.preventDefault();
    e.stopPropagation();
    if(activeTrigger===img && activePreview){ closePreview(); return; }
    closePreview();
    activeTrigger=img;
    img.classList.add('product-img-preview-active');
    insertPreview(img,buildPreview(img));
  },true);

  document.addEventListener('keydown',e=>{ if(e.key==='Escape') closePreview(); });
})();
