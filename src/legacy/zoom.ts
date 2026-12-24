// @ts-nocheck
// Ported unchanged from the published dashboard (single-file build).
// Remove @ts-nocheck and add types when this file is next reworked.
// Tap-to-enlarge overlay for SVG drawings.
const ZBTN='<button data-zoom class="absolute top-1.5 right-1.5 z-[1] btn" style="padding:6px 10px;font-size:11px" aria-label="Enlarge drawing">⤢ ENLARGE</button>';
function zoomInit(){
  const ov=document.createElement('div');ov.id='zoom-ov';ov.className='hidden fixed inset-0 z-[10000] bg-[#030712] overflow-auto';ov.setAttribute('role','dialog');ov.setAttribute('aria-label','Enlarged drawing');
  ov.innerHTML='<div class="sticky top-0 left-0 z-10 flex justify-between items-center gap-2 px-3 py-2 bg-[#030712]/95 border-b border-[#00F0FF]/30 font-mono-tech text-xs"><span class="text-slate-400">Scroll or pinch to explore</span><button id="zoom-x" class="btn">✕ CLOSE</button></div><div id="zoom-body" class="p-3 blueprint-grid"></div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.add('hidden');document.body.style.overflow=''};
  ov.querySelector('#zoom-x').onclick=close;addEventListener('keydown',e=>{if(e.key==='Escape'&&!ov.classList.contains('hidden'))close()});
  document.addEventListener('click',e=>{const b=e.target.closest('[data-zoom]');if(!b)return;const host=b.closest('.zoom-host'),svgs=host?[...host.querySelectorAll('svg')]:[];if(!svgs.length)return;
    const body=ov.querySelector('#zoom-body');body.innerHTML='';
    svgs.forEach(s=>{const c=s.cloneNode(true),vb=(s.getAttribute('viewBox')||'0 0 900 400').split(/\s+/).map(Number);c.removeAttribute('class');c.style.display='block';c.style.marginBottom='18px';c.style.width=Math.max(innerWidth-24,Math.min(2.4*innerWidth,vb[2]*1.5))+'px';c.style.height='auto';body.appendChild(c)});
    ov.classList.remove('hidden');document.body.style.overflow='hidden';ov.scrollTo(0,0);ov.querySelector('#zoom-x').focus()});
}

export { ZBTN, zoomInit };
