// @ts-nocheck
// Ported unchanged from the published dashboard (single-file build).
// Remove @ts-nocheck and add types when this file is next reworked.
import { IN_STATES, NB_LAND } from './geo';
import { COL, ZONES, NODES, GEO_LABELS, REF_CITIES } from './data';

// ===================== MAP =====================
const MAP=(()=>{
  const PR={ax:20.9343,bx:-1427.244,ay:-1202.272,by:838.028};
  const merc=l=>Math.log(Math.tan(Math.PI/4+l*Math.PI/360));
  const P=(lon,lat)=>[PR.ax*lon+PR.bx,PR.ay*merc(lat)+PR.by];
  const kmPx=(km,lat)=>km*PR.ax/(111.32*Math.cos(lat*Math.PI/180));
  const NS='http://www.w3.org/2000/svg';
  const HOME={x:-130,y:-25,w:770,h:745};
  let vb={...HOME},filter='ALL',sel='delhi',anim=null;
  const svg=()=>document.getElementById('india-map');
  const el=(tag,at,txt)=>{const e=document.createElementNS(NS,tag);for(const k in at)e.setAttribute(k,at[k]);if(txt!=null)e.textContent=txt;return e};
  const k=()=>vb.w/770; // size factor so markers keep a constant on-screen size

  function setVB(){svg().setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);}
  function flyTo(t){
    cancelAnimationFrame(anim);const s={...vb},t0=performance.now(),D=matchMedia('(prefers-reduced-motion:reduce)').matches?1:450;
    const step=now=>{let u=Math.min(1,(now-t0)/D);u=u*u*(3-2*u);vb={x:s.x+(t.x-s.x)*u,y:s.y+(t.y-s.y)*u,w:s.w+(t.w-s.w)*u,h:s.h+(t.h-s.h)*u};setVB();draw();if(u<1)anim=requestAnimationFrame(step)};
    anim=requestAnimationFrame(step);
  }
  function fit(pts,pad){
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;pts.forEach(p=>{x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])});
    let w=Math.max(x1-x0,30)+pad*2,h=Math.max(y1-y0,30)+pad*2;const ar=HOME.w/HOME.h;if(w/h>ar)h=w/ar;else w=h*ar;
    return{x:(x0+x1)/2-w/2,y:(y0+y1)/2-h/2,w,h};
  }
  function zoom(f){const cx=vb.x+vb.w/2,cy=vb.y+vb.h/2,w=Math.max(40,Math.min(1500,vb.w*f)),h=w*HOME.h/HOME.w;flyTo({x:cx-w/2,y:cy-h/2,w,h})}
  function reset(){flyTo(HOME)}

  function staticLayers(){
    document.getElementById('nb-land').setAttribute('d',NB_LAND);
    const gs=document.getElementById('m-states');
    IN_STATES.forEach(s=>{const p=el('path',{d:s.d,class:'st'});p.appendChild(el('title',{},s.n));gs.appendChild(p)});
    const gg=document.getElementById('m-grat');
    for(let lon=60;lon<=100;lon+=5){const a=P(lon,0),b=P(lon,40);gg.appendChild(el('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#11243d','stroke-width':.6,'vector-effect':'non-scaling-stroke'}));}
    for(let lat=5;lat<=40;lat+=5){const a=P(55,lat),b=P(102,lat);gg.appendChild(el('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#11243d','stroke-width':.6,'vector-effect':'non-scaling-stroke'}));}
  }

  function draw(){
    const K=k();
    // graticule + geography labels
    const gl=document.getElementById('m-geo-labels');gl.innerHTML='';
    for(let lon=65;lon<=95;lon+=5){const p=P(lon,0);gl.appendChild(el('text',{x:p[0]+2*K,y:vb.y+vb.h-5*K,'font-size':8.5*K,fill:'#2f4a68'},lon+'°E'))}
    for(let lat=10;lat<=35;lat+=5){const p=P(0,lat);gl.appendChild(el('text',{x:vb.x+4*K,y:p[1]-2*K,'font-size':8.5*K,fill:'#2f4a68'},lat+'°N'))}
    GEO_LABELS.forEach(g=>{const p=P(g[1],g[2]);gl.appendChild(el('text',{x:p[0],y:p[1],'font-size':Math.min(g[3],g[3]*K*1.4),'text-anchor':'middle','letter-spacing':2*K,fill:'#3b526e'},g[0]))});
    REF_CITIES.forEach(c=>{const p=P(c[1],c[2]);gl.appendChild(el('circle',{cx:p[0],cy:p[1],r:1.6*K,fill:'#56708f'}));gl.appendChild(el('text',{x:p[0]+4*K,y:p[1]+3*K,'font-size':8.5*K,fill:'#6884a6'},c[0]))});

    // zone hulls
    const gz=document.getElementById('m-zones');gz.innerHTML='';
    const hull=(ids,c,closed)=>{const pts=ids.map(i=>{const n=NODES.find(n=>n.id===i);return P(n.lon,n.lat).join(',')}).join(' ');
      gz.appendChild(el(closed?'polygon':'polyline',{points:pts,fill:closed?c:'none','fill-opacity':.13,stroke:c,'stroke-width':closed?1.4:5,'stroke-opacity':closed?.9:.35,'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':closed?'5 3':'none','vector-effect':'non-scaling-stroke'}))};
    if(filter==='ALL'||filter==='SOUTH')hull(['bengaluru','hyderabad','amaravati','chennai'],COL.cy,true);
    if(filter==='ALL'||filter==='UP')hull(['aligarh','lucknow','kanpur','jhansi'],COL.ye,true);
    if(filter==='ALL'||filter==='NCR'){hull(['ghaziabad','noida','faridabad','gurugram'],COL.gr,true);if(vb.w>=500){const p=P(77.3,28.5);gz.appendChild(el('text',{x:p[0]-9*K,y:p[1]+3*K,'text-anchor':'end','font-size':9.2*K,'font-family':'Share Tech Mono, ui-monospace, monospace','font-weight':'bold',fill:COL.gr,stroke:'#040b18','stroke-width':2.6*K,'paint-order':'stroke'},'NCR drone belt'))}}
    if(filter==='ALL'||filter==='MC')hull(['mc-pirpanjal','mc-aravalli','mc-kutch'],COL.cr,false);

    // AFNET links
    const glk=document.getElementById('m-links');glk.innerHTML='';
    if(document.getElementById('tg-links').checked){
      const d=NODES.find(n=>n.id==='delhi'),a=P(d.lon,d.lat);
      ['lucknow','bengaluru','hyderabad','chennai','mc-aravalli','mc-pirpanjal','mc-kutch','itr'].forEach(id=>{const n=NODES.find(n=>n.id===id);if(filter!=='ALL'&&filter!=='C4'&&n.zone!==filter)return;const b=P(n.lon,n.lat);
        glk.appendChild(el('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:COL.pu,'stroke-width':1.1,'stroke-dasharray':'4 4',opacity:.7,'vector-effect':'non-scaling-stroke',class:'flow-line'}))});
    }
    // range rings for selected node
    const gr=document.getElementById('m-rings');gr.innerHTML='';
    const sn=NODES.find(n=>n.id===sel);
    if(sn&&sn.rings&&document.getElementById('tg-rings').checked){const c=P(sn.lon,sn.lat);
      sn.rings.forEach((r,i)=>{const R=kmPx(r.km,sn.lat);
        gr.appendChild(el('circle',{cx:c[0],cy:c[1],r:R,fill:r.c,'fill-opacity':.05,stroke:r.c,'stroke-width':1.2,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'}));
        const ax=c[0]+R*Math.cos(.7+i*.28),ay2=c[1]-R*Math.sin(.7+i*.28);gr.appendChild(el('text',{x:ax+4*K,y:ay2-3*K,'font-size':10*K,'text-anchor':'start',fill:r.c,'font-family':'Share Tech Mono, ui-monospace, monospace',stroke:'#040b18','stroke-width':3*K,'paint-order':'stroke'},r.t))});
    }
    // nodes
    const gn=document.getElementById('m-nodes');gn.innerHTML='';
    const vis=NODES.filter(n=>filter==='ALL'||n.zone===filter);
    const placed=[];
    vis.sort((a,b)=>(a.id===sel)-(b.id===sel)).forEach(n=>{
      const [x,y]=P(n.lon,n.lat),c=ZONES[n.zone].c,isSel=n.id===sel;
      const g=el('g',{transform:`translate(${x},${y})`,tabindex:0,role:'button','aria-label':n.name,style:'cursor:pointer'});
      g.addEventListener('click',()=>select(n.id,true));g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(n.id,true)}});
      if(isSel)g.appendChild(el('circle',{r:9*K,fill:'none',stroke:c,'stroke-width':2*K,opacity:.9}));
      const r=(n.minor?3:4.4)*K;
      if(n.zone==='MC')g.appendChild(el('path',{d:`M0 ${-r*1.5} L${r*1.4} ${r} L${-r*1.4} ${r} Z`,fill:isSel?'#fff':c,stroke:'#040b18','stroke-width':K}));
      else if(n.zone==='REAL')g.appendChild(el('rect',{x:-r,y:-r,width:2*r,height:2*r,fill:isSel?'#fff':c,stroke:'#040b18','stroke-width':K,transform:'rotate(45)'}));
      else g.appendChild(el('circle',{r,fill:isSel?'#fff':c,stroke:'#040b18','stroke-width':K}));
      // label with simple collision avoidance (flip left / shift down)
      const short=n.name.split(' — ')[0].split(' (')[0];let lx=7*K,ly=3*K,anchor='start';
      const w=short.length*5.6*K,h=11*K;
      const hit=(ax,ay)=>placed.some(q=>Math.abs((x+ax+(anchor==='start'?w/2:-w/2))-q[0])<(w+q[2])/2&&Math.abs((y+ay)-q[1])<h);
      if(hit(lx,ly)){anchor='end';lx=-7*K;if(hit(lx,ly)){anchor='start';lx=7*K;ly=12*K;if(hit(lx,ly)){ly=-8*K}}}
      placed.push([x+lx+(anchor==='start'?w/2:-w/2),y+ly,w]);
      if(!(n.minor||n.zone==='NCR')||vb.w<500||isSel)g.appendChild(el('text',{x:lx,y:ly,'text-anchor':anchor,'font-size':(isSel?11.5:10)*K,'font-family':'Share Tech Mono, ui-monospace, monospace','font-weight':'bold',fill:isSel?'#fff':c,stroke:'#040b18','stroke-width':2.6*K,'paint-order':'stroke'},short));
      gn.appendChild(g);
    });
    // scale bar
    const midLat=22,pxPerKm=kmPx(1,midLat),bb=svg().getBoundingClientRect(),screenPerKm=pxPerKm*(Math.min(bb.width/vb.w,bb.height/vb.h)||1);
    const nice=[10,20,50,100,200,500,1000].find(v=>v*screenPerKm>=70)||1000;
    document.getElementById('map-scale').innerHTML=`<span style="display:inline-block;width:${(nice*screenPerKm).toFixed(0)}px;border:1px solid #00F0FF;border-top:none;height:5px;vertical-align:middle"></span> ${nice} km <span class="text-slate-500">(at ${midLat}°N)</span>`;
  }

  function dossier(){
    const n=NODES.find(n=>n.id===sel)||NODES[0],z=ZONES[n.zone];
    document.getElementById('map-dossier').innerHTML=`
      <div class="border-b border-slate-800 pb-3">
        <span class="tag" style="color:${z.c};border-color:${z.c};background:${z.c}22">${z.legend.toUpperCase()}</span>
        <h3 class="font-orbitron text-lg font-bold text-white mt-2">${n.name}</h3>
        <p class="font-mono-tech text-xs text-[#00F0FF] mt-1">${n.role}</p>
        <p class="font-mono-tech text-[11px] text-slate-500 mt-1">${n.lat.toFixed(2)}°N, ${n.lon.toFixed(2)}°E</p>
      </div>
      <div class="mt-3"><div class="font-mono-tech text-xs text-slate-400 uppercase mb-1.5">Output</div>
        <ul class="space-y-1.5 text-sm text-slate-200">${n.out.slice(0,3).map(o=>`<li class="flex gap-2"><span style="color:${z.c}">▶</span><span>${o}</span></li>`).join('')}</ul></div>
      <div class="bg-slate-950 border border-slate-800 p-3 mt-3 font-mono-tech text-xs"><span class="text-slate-400 block">C4ISR LINKAGE</span><span class="text-[#05D5AA]">${n.c4}</span></div>
      <div class="bg-slate-950 border-l-4 border-[#FCEE09] p-3 mt-3 text-sm text-slate-300"><span class="font-mono-tech text-xs text-[#FCEE09] block">GROUND TRUTH</span>${n.real}</div>
      ${n.rings?`<div class="font-mono-tech text-[11px] text-slate-400 mt-3">Rings on the map: ${n.rings.map(r=>`<span style="color:${r.c}">${r.t}</span>`).join(' · ')}</div>`:''}`;
  }
  function select(id,scroll){sel=id;draw();dossier();if(scroll&&innerWidth<1024)document.getElementById('map-dossier').scrollIntoView({behavior:'smooth',block:'nearest'})}
  function setFilter(f){
    filter=f;document.querySelectorAll('#map-filters button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===f));
    const vis=NODES.filter(n=>f==='ALL'||n.zone===f);
    if(!vis.some(n=>n.id===sel))sel=vis[0].id;
    dossier();
    flyTo(f==='ALL'?HOME:fit(vis.map(n=>P(n.lon,n.lat)),f==='NCR'?14:f==='C4'?40:55));
  }
  function init(){
    staticLayers();
    const mf=document.getElementById('map-filters');
    mf.innerHTML=`<button class="btn" data-f="ALL" aria-pressed="true">ALL NODES</button>`+Object.entries(ZONES).map(([k,z])=>`<button class="btn" data-f="${k}" aria-pressed="false" style="color:${z.c};border-color:${z.c}77">${z.label}</button>`).join('');
    mf.addEventListener('click',e=>{const b=e.target.closest('button');if(b)setFilter(b.dataset.f)});
    const st=document.createElement('style');st.textContent='#map-filters .btn[aria-pressed="true"]{background:#e2e8f0!important;color:#020617!important}';document.head.appendChild(st);
    document.getElementById('map-legend').innerHTML=Object.values(ZONES).map(z=>`<div class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 shrink-0 inline-block" style="background:${z.c}"></span><span class="truncate text-slate-300">${z.legend}</span></div>`).join('');
    ['tg-rings','tg-links'].forEach(i=>document.getElementById(i).addEventListener('change',draw));
    // drag to pan
    const s=svg();let drag=null;
    s.addEventListener('pointerdown',e=>{if(e.target.closest('#m-nodes'))return;drag={x:e.clientX,y:e.clientY,vx:vb.x,vy:vb.y};s.setPointerCapture(e.pointerId);s.classList.add('drag')});
    s.addEventListener('pointermove',e=>{if(!drag)return;const r=s.getBoundingClientRect(),f=1/(Math.min(r.width/vb.w,r.height/vb.h)||1);vb.x=drag.vx-(e.clientX-drag.x)*f;vb.y=drag.vy-(e.clientY-drag.y)*f;setVB()});
    const end=()=>{if(drag){drag=null;s.classList.remove('drag');draw()}};s.addEventListener('pointerup',end);s.addEventListener('pointercancel',end);
    addEventListener('resize',draw);
    draw();dossier();
  }
  return{init,zoom,reset,draw,P};
})();

export { MAP };
