// @ts-nocheck
// Ported unchanged from the published dashboard (single-file build).
// Remove @ts-nocheck and add types when this file is next reworked.
import { wiki, commons, STATUS, CATS, W, RED_FLAGS } from './data';
import { MAP } from './map';
import { BP } from './blueprints';
import { ZBTN } from './zoom';
import { SIM } from './sim';

// ===================== APP SHELL =====================
const TABS=['map','sim','armory','bases','reality','career'];
// tap-to-enlarge for diagrams: opens a copy of the drawing large in a scrollable overlay (pinch-zoom works there too)
function switchTab(t){
  TABS.forEach(id=>{document.getElementById('tab-'+id).classList.toggle('hidden',id!==t);
    const b=document.getElementById('btn-'+id),on=id===t;b.setAttribute('aria-selected',on);
    b.className='nav-tab px-2.5 sm:px-4 py-2 sm:py-2.5 font-orbitron text-[10px] sm:text-[11px] font-bold tracking-wide border-b-2 whitespace-nowrap transition '+(on?'border-[#00F0FF] text-[#00F0FF] bg-[#00F0FF]/10':'border-transparent text-slate-400 hover:text-white')});
  if(t==='sim')SIM.wake();if(t==='map')MAP.draw();
  dispatchEvent(new CustomEvent('tab:change',{detail:t})); // lets newer modules (the Career tab) render on show
  scrollTo({top:0});
}
const ARM=(()=>{
  let sel='kusha';
  function list(){
    const q=document.getElementById('w-search').value.toLowerCase().trim(),cat=document.getElementById('w-cat').value;
    const f=W.filter(w=>(cat==='ALL'||w.cat===cat)&&(!q||(w.name+w.sum+w.badge+w.origin).toLowerCase().includes(q)));
    if(f.length&&!f.some(w=>w.id===sel))sel=f[0].id;
    document.getElementById('w-list').innerHTML=f.length?f.map(w=>{const on=w.id===sel,s=STATUS[w.st];
      return `<button onclick="ARM.pick('${w.id}')" aria-pressed="${on}" class="w-full text-left p-3 border transition block ${on?'bg-[#00F0FF]/15 border-[#00F0FF]':'bg-slate-950/80 border-slate-800 hover:border-slate-600'}">
        <div class="flex justify-between gap-2 font-mono-tech text-[11px]"><span class="${on?'text-[#FCEE09]':'text-[#00F0FF]'}">${w.badge}</span><span style="color:${s.c}">${s.t}</span></div>
        <div class="font-orbitron font-bold text-xs text-white mt-0.5">${w.name}</div><div class="text-[12.5px] text-slate-400 line-clamp-1 mt-0.5">${w.sum}</div></button>`}).join(''):'<div class="p-4 font-mono-tech text-sm text-slate-400">No system matches that search. Clear the box or pick another category.</div>';
    if(f.length)view();
  }
  function view(){
    const w=W.find(x=>x.id===sel)||W[0],s=STATUS[w.st];
    document.getElementById('w-view').innerHTML=`
      <div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div class="min-w-0"><div class="flex flex-wrap gap-1.5"><span class="tag" style="color:#00F0FF;border-color:#00F0FF66;background:#00F0FF18">${w.badge}</span><span class="tag" style="color:${s.c};border-color:${s.c};background:${s.c}18">${s.t}</span></div>
          <h3 class="font-orbitron text-base sm:text-lg font-bold text-white mt-2 leading-snug">${w.name}</h3><p class="font-mono-tech text-xs text-slate-400 mt-1">${w.origin}</p></div>
        <div class="flex gap-1.5"><a class="btn" href="${wiki(w.wk)}" target="_blank" rel="noopener noreferrer">WIKIPEDIA ↗</a><a class="btn" href="${commons(w.img)}" target="_blank" rel="noopener noreferrer">PHOTOS ↗</a></div>
      </div>
      <div class="zoom-host relative blueprint-grid border-2 border-[#00F0FF]/50 rounded p-2 pt-11 sm:pt-2 mt-4">${ZBTN}${BP.draw(w.id)}</div>
      <p class="text-sm text-slate-200 leading-relaxed bg-slate-950/90 p-3 border-l-4 border-[#FCEE09] mt-4">${w.sum}</p>
      <div class="mt-4"><div class="font-orbitron text-xs font-bold text-[#05D5AA] tracking-wider uppercase mb-2">Key specifications (open-source, approximate)</div>
        <table class="w-full text-left border-collapse"><tbody>${Object.entries(w.specs).map(([k,v])=>`<tr class="border-b border-slate-800/80 flex flex-col sm:table-row py-1.5 sm:py-0"><th scope="row" class="pt-1 sm:py-2 pr-4 font-mono-tech text-xs text-slate-400 uppercase sm:whitespace-nowrap font-normal align-top">${k}</th><td class="pb-1 sm:py-2 font-mono-tech text-[13px] text-[#00F0FF] break-words">${v}</td></tr>`).join('')}</tbody></table></div>
      <p class="font-mono-tech text-[11px] text-slate-500 mt-3">Drawn to scale from published dimensions; "indicative" layouts follow public photos. Real imagery: Photos link.</p>`;
  }
  function init(){
    document.getElementById('w-cat').innerHTML=Object.entries(CATS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
    document.getElementById('w-search').addEventListener('input',list);document.getElementById('w-cat').addEventListener('change',list);list();
  }
  return{init,pick:id=>{sel=id;list();if(innerWidth<1024)document.getElementById('w-view').scrollIntoView({behavior:'smooth',block:'start'})}};
})();
function initReality(){
  document.getElementById('status-board').innerHTML=Object.entries(STATUS).map(([k,s])=>{const ws=W.filter(w=>w.st===k);
    return `<div class="cyber-panel p-3"><div class="flex justify-between items-baseline border-b border-slate-800 pb-2 mb-2"><span class="font-orbitron text-sm font-bold" style="color:${s.c}">${s.t}</span><span class="font-mono-tech text-lg text-white">${ws.length}</span></div>
      <ul class="space-y-0.5 text-sm">${ws.map(w=>`<li><button class="text-left text-slate-200 hover:text-[#00F0FF] hover:underline py-1 sm:py-0.5 w-full" onclick="switchTab('armory');ARM.pick('${w.id}')">${w.name}</button></li>`).join('')}</ul></div>`}).join('');
  document.getElementById('red-flags').innerHTML=RED_FLAGS.map((f,i)=>`<div class="bg-slate-950/90 border-l-4 border-[#FF2A6D] p-3"><div class="font-mono-tech text-xs text-[#FF2A6D]">FLAG ${String(i+1).padStart(2,'0')}</div><div class="font-bold text-white">${f[0]}</div><p class="text-sm text-slate-300 mt-1">${f[1]}</p></div>`).join('');
}

export { TABS, switchTab, ARM, initReality };
