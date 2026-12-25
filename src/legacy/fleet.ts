// @ts-nocheck
// Ported unchanged from the published dashboard (single-file build).
// Remove @ts-nocheck and add types when this file is next reworked.
import { COL, W, ROLES } from './data';
import { BP } from './blueprints';
import { ZBTN } from './zoom';

// ===================== FLEET CONFIGURATOR =====================
const FLEET=(()=>{
  const {sty,tx,ln,pg,rc,ci,el,call,A}=BP,C=COL;
  const AC={
    c295:{name:'C-295',L:24.46,span:25.81,h:8.66,col:C.cy,pay:9.25,spd:480,eng:'2 × PW127G turboprop · 6-blade props',tail:'conventional tail'},
    c390:{name:'C-390M',L:35.2,span:35.05,h:11.84,col:C.ye,pay:26,spd:870,eng:'2 × V2500-E5 turbofan · underwing pods',tail:'T-tail'}
  };
  // side view, nose left. x in m from nose, y in m above ground.
  function side(type,role,x0,gy,s){
    const a=AC[type],c=a.col,X=v=>x0+v*s,Y=v=>gy-v*s,P=pts=>pts.map(p=>[X(p[0]),Y(p[1])]);
    let o='';
    if(type==='c295'){
      // fuselage
      o+=`<path d="M${X(0)} ${Y(2.2)} Q${X(.6)} ${Y(3.3)} ${X(2.6)} ${Y(3.95)} L${X(15.5)} ${Y(3.95)} L${X(24.4)} ${Y(4.5)} L${X(24.46)} ${Y(4.0)} L${X(15)} ${Y(1.15)} L${X(3)} ${Y(1.05)} Q${X(.7)} ${Y(1.2)} ${X(0)} ${Y(2.2)} Z" ${sty(c,.1,1.7)}/>`;
      o+=pg(P([[1.3,3.1],[2.2,3.6],[3.2,3.6],[3.2,3.1]]),sty(C.gr,.25,1));                      // cockpit glazing
      o+=pg(P([[19.2,4.15],[22.3,8.66],[24.0,8.66],[24.3,4.5]]),sty(c,.14,1.6));               // fin
      o+=rc(X(21.2),Y(4.75),3.6*s,.22*s,sty(c,.45,1.2),2);                                      // tailplane on the fuselage
      o+=rc(X(9.2),Y(4.3),3.2*s,.36*s,sty(c,.45,1.3),3);                                        // high straight wing (edge-on)
      o+=el(X(9.7),Y(3.45),1.9*s,.48*s,sty(C.gr,.2,1.4));                                       // nacelle
      o+=ln(X(7.75),Y(1.5),X(7.75),Y(5.4),C.ye,2.2)+pg(P([[7.75,3.75],[7.2,3.45],[7.75,3.15]]),sty(C.ye,.5,1)); // 3.9 m propeller disc
      o+=el(X(11.6),Y(1.1),2.1*s,.42*s,sty(c,.2,1.2));                                          // gear sponson
      [[3.1,.42],[11.0,.48],[12.2,.48]].forEach(w=>o+=ci(X(w[0]),Y(w[1]),w[1]*s,`fill="#041126" stroke="${c}" stroke-width="1.5"`));
    }else{
      o+=`<path d="M${X(0)} ${Y(2.9)} Q${X(.8)} ${Y(4.3)} ${X(3.6)} ${Y(5.15)} L${X(24)} ${Y(5.15)} L${X(35)} ${Y(5.9)} L${X(35.2)} ${Y(5.3)} L${X(23)} ${Y(1.5)} L${X(4)} ${Y(1.35)} Q${X(1)} ${Y(1.6)} ${X(0)} ${Y(2.9)} Z" ${sty(c,.1,1.7)}/>`;
      o+=pg(P([[1.7,4.0],[2.9,4.75],[4.3,4.75],[4.3,4.0]]),sty(C.gr,.25,1));
      o+=pg(P([[27.5,5.4],[32.3,11.6],[34.6,11.6],[33.6,5.8]]),sty(c,.14,1.6));                // swept fin
      o+=rc(X(31.4),Y(11.84),5.2*s,.26*s,sty(c,.5,1.2),2);                                      // tailplane on top = T-tail
      o+=pg(P([[13.2,5.3],[13.6,5.62],[19.6,5.62],[19.9,5.3]]),sty(c,.45,1.3));                 // high swept wing root
      o+=ln(X(13.6),Y(5.25),X(13.2),Y(3.95),c,2.5);                                             // pylon
      o+=`<rect x="${X(10.6)}" y="${Y(4.05)}" width="${4.9*s}" height="${2.15*s}" rx="${1.0*s}" ${sty(C.gr,.2,1.5)}/>`+el(X(10.75),Y(2.98),.3*s,.95*s,sty(C.ye,.3,1.2)); // turbofan pod + fan face
      o+=el(X(18),Y(1.45),3.6*s,.55*s,sty(c,.2,1.2));
      [[4.2,.5],[16.6,.55],[18,.55],[19.4,.55]].forEach(w=>o+=ci(X(w[0]),Y(w[1]),w[1]*s,`fill="#041126" stroke="${c}" stroke-width="1.5"`));
    }
    return o+kit(type,role,X,Y,s);
  }
  // role-specific mission kit drawn over the airframe
  function kit(type,role,X,Y,s){
    const b=type==='c390',L=b?35.2:24.46,top=b?5.15:3.95,bot=b?1.4:1.1,wx=b?16:10.6,wy=b?5.2:4.1,K=C.cr,W='#fff';
    const P=pts=>pts.map(p=>[X(p[0]),Y(p[1])]);let o='';
    const lab=(x,y,lx,ly,t,c=W,an='middle')=>call(X(x),Y(y),X(lx),Y(ly),t,c,an);
    const msl=(x,y,l=3)=>rc(X(x),Y(y),l*s,.28*s,sty(K,.5,1),2)+pg(P([[x,y],[x-.4,y-.14],[x,y-.28]]),sty(K,.6,.8));
    if(role==='transport'){
      const rx=b?24:16;o+=ln(X(rx),Y(bot+.1),X(rx+(b?7:5)),Y(.15),W,2.5)+rc(X(rx+1.2),Y(b?2.2:1.7),(b?3.2:2.2)*s,(b?1.5:1.1)*s,sty(C.or,.3,1.3))+rc(X(rx-4.5),Y(b?3.4:2.6),(b?3.2:2.2)*s,(b?1.5:1.1)*s,`fill="${A(C.or,.15)}" stroke="${C.or}" stroke-dasharray="4 2"`);
      o+=lab(rx+3.5,.9,rx+3,b?-1.6:-1.2,'REAR RAMP · PALLETS / VEHICLES',C.or);
    }
    if(role==='mrmr'){
      o+=el(X(b?9:6.5),Y(bot-.25),(b?2:1.5)*s,.5*s,sty(K,.3,1.4))+ci(X(b?2.2:1.6),Y(bot+.25),.38*s,sty(C.ye,.5,1.3))+ci(X(b?21:14),Y(b?3.4:2.7),.5*s,sty(C.gr,.4,1.3))+msl(wx-2,wy-(b?3.0:1.9),b?3.6:3);
      o+=lab(b?9:6.5,bot-.7,b?7:4.5,b?-1.4:-1.2,'360° SEARCH RADAR',K)+lab(b?2.2:1.6,bot+.6,-2.5,top+2.2,'EO/IR TURRET',C.ye)+lab(b?21:14,b?3.9:3.2,b?24:17,b?7.6:6.3,'OBSERVER BUBBLE',C.gr)+lab(wx,wy-(b?3.2:2.1),wx+9,b?-1.4:-1.2,'ANTI-SHIP MISSILE',K);
    }
    if(role==='awacs'){
      if(!b){o+=[9.6,12.6,15.6].map(v=>ln(X(v),Y(top),X(v),Y(top+.8),W,2)).join('')+rc(X(8.3),Y(top+1.5),8.6*s,.7*s,sty(K,.3,1.8),2);
        o+=lab(12.6,top+1.5,6,top+3.7,'FIXED DORSAL AESA · 2 side faces',K)}
      else{o+=ln(X(16.7),Y(top),X(17.5),Y(top+1.7),W,2.5)+ln(X(20.3),Y(top),X(19.5),Y(top+1.7),W,2.5)+el(X(18.5),Y(top+2.3),3.65*s,.62*s,sty(K,.3,1.8))+ln(X(14.9),Y(top+2.3),X(22.1),Y(top+2.3),K,1);
        o+=lab(18.5,top+2.92,11,top+5.4,'ROTODOME · 7 m · turns for 360°',K)}
      o+=[b?5:4.5,b?24.5:18.2].map(v=>ln(X(v),Y(top),X(v),Y(top+.7),C.gr,2)).join('')+lab(b?24.5:18.2,top+.7,b?27.5:21.5,b?8.6:7.6,'DATALINK / IFF',C.gr);
      // plan-view coverage inset: nose up
      const ix=X(46),iy=Y(b?7.4:6.2),r=26,R2=Math.PI/180,pt=a=>[ix+r*Math.sin(a*R2),iy-r*Math.cos(a*R2)];
      const wedge=(a0,a1)=>{const p0=pt(a0),p1=pt(a1);return `<path d="M${ix} ${iy} L${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A${r} ${r} 0 ${a1-a0>180?1:0} 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)} Z" ${sty(K,.22,1.1)}/>`};
      o+=ci(ix,iy,r,`fill="none" stroke="#334155" stroke-dasharray="2 3"`)+(b?ci(ix,iy,r,sty(K,.22,1.1)):wedge(30,150)+wedge(210,330));
      o+=ln(ix,iy-9,ix,iy+9,W,2)+ln(ix-8,iy-1,ix+8,iy-1,W,2)+ln(ix-3.5,iy+8,ix+3.5,iy+8,W,1.5)+pg([[ix,iy-13],[ix-2.5,iy-9],[ix+2.5,iy-9]],`fill="${W}"`);
      o+=tx(ix,iy+r+12,b?'360° coverage':'~240° · blind fore and aft',K,'middle',9.5)+tx(ix,iy-r-5,'TOP VIEW','#94a3b8','middle',8.5);
    }
    if(role==='istar'){
      o+=rc(X(b?6:4.5),Y(bot+.05),(b?10:6.5)*s,.75*s,sty(K,.3,1.6),8)+el(X(b?12:8),Y(top+.35),(b?1.6:1.2)*s,.5*s,sty(C.gr,.35,1.4));
      o+=[.2,.35,.5,.62,.75].map(f=>ln(X(L*f),Y(top),X(L*f),Y(top+.6),C.ye,1.6)+ln(X(L*f+.8),Y(bot),X(L*f+.8),Y(bot-.5),C.ye,1.6)).join('');
      o+=lab(b?11:7.7,bot-.7,b?10:7,b?-1.5:-1.3,'SAR / GMTI CANOE RADAR',K)+lab(b?12:8,top+.85,b?8:5,b?8.4:7.2,'SATCOM',C.gr)+lab(L*.62,top+.6,L*.7,b?8.8:7.4,'SIGINT ANTENNA FARM',C.ye);
    }
    if(role==='testbed'){
      o+=ln(X(0),Y(b?2.9:2.2),X(-3),Y(b?2.9:2.2),W,2)+ci(X(-3),Y(b?2.9:2.2),2.5,`fill="${W}"`);
      if(b){o+=ln(X(7.5),Y(4.2),X(7.5),Y(5.4),W,2.5)+`<rect x="${X(5.4)}" y="${Y(6.6)}" width="${4.4*s}" height="${1.3*s}" rx="${.6*s}" ${sty(K,.35,1.8)}/>`;o+=lab(7.6,6.6,7,9.6,'TEST ENGINE ON FUSELAGE PYLON',K)}
      else{o+=`<path d="M${X(0)} ${Y(2.2)} Q${X(-1.6)} ${Y(2.4)} ${X(-.4)} ${Y(3.2)} Q${X(.6)} ${Y(3.5)} ${X(1.4)} ${Y(3.3)} L${X(1.2)} ${Y(1.5)} Z" ${sty(K,.35,1.6)}/>`;o+=lab(-.3,3.1,3,7.4,'TEST RADAR / SEEKER NOSE',K)}
      o+=rc(X(L*.45),Y(bot+.1),(b?3:2)*s,.5*s,sty(C.ye,.3,1.2),4)+lab(-3,b?2.9:2.2,-1.5,b?-1.3:-1.2,'AIR-DATA BOOM',W)+lab(L*.5,bot-.4,L*.55,b?-1.5:-1.3,'INSTRUMENT PODS',C.ye);
    }
    if(role==='tanker'){
      if(b){o+=rc(X(17.5),Y(4.6),3.2*s,.6*s,sty(K,.4,1.5),6)+`<path d="M${X(20.7)} ${Y(4.3)} Q${X(30)} ${Y(3.2)} ${X(41)} ${Y(2.6)}" fill="none" stroke="${W}" stroke-width="1.6"/>`+pg(P([[41,3.0],[42,3.2],[42,2.0],[41,2.2]]),sty(C.ye,.5,1.2));
        o+=pg(P([[43,2.5],[45,2.9],[49.5,2.9],[50.5,4.3],[51.2,4.3],[51,2.6],[49.6,2.1],[45,2.0]]),sty(C.gr,.25,1.3))+ln(X(43),Y(2.5),X(42.1),Y(2.6),C.gr,1.5);
        o+=lab(19,4.6,17,9.4,'WING HOSE POD (1 OF 2)',K)+lab(41.5,3.2,41,8,'DROGUE',C.ye)+lab(47,2.9,47,7,'FIGHTER ON PROBE',C.gr)}
      else{o+=rc(X(14.5),Y(2.6),2.0*s,1.1*s,sty(K,.35,1.5),3)+`<path d="M${X(20)} ${Y(2.6)} Q${X(26)} ${Y(1.8)} ${X(31)} ${Y(1.5)}" fill="none" stroke="${W}" stroke-width="1.6"/>`+pg(P([[31,1.9],[32,2.1],[32,.9],[31,1.1]]),sty(C.ye,.5,1.2));
        o+=lab(15.5,2.6,4,6.4,'ROLL-ON HOSE DRUM IN CABIN',K)+lab(31.5,2.1,31,6.4,'DROGUE · helicopters / turboprops only',C.ye)}
    }
    if(role==='asw'){
      o+=ln(X(L-.1),Y(b?5.6:4.25),X(L+(b?5:4.5)),Y(b?5.75:4.4),K,3.2)+el(X(b?9:6.5),Y(bot-.25),(b?2:1.5)*s,.5*s,sty(C.ye,.3,1.3));
      o+=[0,1,2,3,4].map(i=>ci(X((b?24:16.5)+i*.55),Y((b?2.0:1.55)+i*.17),.2*s,sty(C.gr,.6,1))).join('')+msl(wx-2,wy-(b?3.0:1.9),2.7);
      o+=lab(L+2.5,b?5.7:4.35,L+1,b?9.4:7.6,'MAD BOOM',K)+lab(b?25:17.4,b?2.2:1.8,b?31:22.5,b?-1.4:-1.2,'SONOBUOY LAUNCHERS',C.gr)+lab(wx-1,wy-(b?3.2:2.1),wx+1,b?-1.4:-1.2,'LIGHTWEIGHT TORPEDO',K)+lab(b?9:6.5,bot-.2,-2.5,top+2.2,'SEARCH RADAR',C.ye);
    }
    if(role==='slv'){
      if(b){// rocket on an inboard wing pylon, just aft of the engine, dropped then ignited
        o+=ln(X(17.6),Y(5.3),X(17.6),Y(3.75),W,3)+ln(X(19.6),Y(5.3),X(19.6),Y(3.75),W,3);
        o+=rc(X(17.2),Y(3.75),10.4*s,1.3*s,sty(K,.32,1.8),5)+pg(P([[17.2,3.75],[15.7,3.1],[17.2,2.45]]),sty(K,.45,1.5))+pg(P([[27.6,3.75],[28.7,4.35],[28.7,1.85],[27.6,2.45]]),sty(K,.4,1.2))+ln(X(22.4),Y(3.75),X(22.4),Y(2.45),K,1);
        o+=lab(23,2.45,19,-1.5,'ROCKET UNDER THE WING · dropped, then ignites',K);
        // spaceplane alternative, carried on top
        o+=`<path d="M${X(7)} ${Y(6.05)} Q${X(8)} ${Y(6.9)} ${X(10)} ${Y(7.0)} L${X(19.5)} ${Y(7.0)} L${X(22.5)} ${Y(9.3)} L${X(24)} ${Y(9.3)} L${X(23.4)} ${Y(6.6)} L${X(23.6)} ${Y(5.9)} L${X(9)} ${Y(5.75)} Z" fill="${A(C.ye,.08)}" stroke="${C.ye}" stroke-width="1.4" stroke-dasharray="5 3"/>`+ln(X(12),Y(5.75),X(12),Y(top),C.ye,1.5,'3 2')+ln(X(20),Y(5.85),X(20),Y(top),C.ye,1.5,'3 2');
        o+=lab(15,7.0,8,9.9,'OR A SPACEPLANE ON TOP (dashed)',C.ye)}
      else{o+=ln(X(11.2),Y(3.95),X(11.2),Y(3.2),W,2.5)+rc(X(10.2),Y(3.2),6.2*s,.62*s,sty(K,.3,1.5),3)+pg(P([[10.2,3.2],[9.3,2.89],[10.2,2.58]]),sty(K,.45,1.2));
        o+=ln(X(9.3),Y(4.6),X(16.8),Y(1.9),K,3)+ln(X(9.3),Y(1.9),X(16.8),Y(4.6),K,3)+lab(13,2.6,1,-1.2,'NOT FEASIBLE — wing pylons carry a few hundred kg',K,'start')}
    }
    return o;
  }
  const dots=(n)=>'●'.repeat(n)+'○'.repeat(3-n);
  function compare(role){
    const s=10.4,g1=132,g2=330,x0=105;let o='';
    o+=side('c295',role,x0,g1,s)+side('c390',role,x0,g2,s);
    o+=ln(20,g1,620,g1,'#1e3a5f',1)+ln(20,g2,620,g2,'#1e3a5f',1);
    o+=tx(22,26,'C-295 · LIGHT · twin turboprop · conventional tail',C.cy,'start',11,1)+tx(22,g1+52,'C-390M · MEDIUM · twin turbofan · T-tail',C.ye,'start',11,1);
    o+=ln(22,g2+44,22+10*s,g2+44,'#fff',1.4)+ln(22,g2+40,22,g2+48,'#fff',1.4)+ln(22+10*s,g2+40,22+10*s,g2+48,'#fff',1.4)+tx(22+10*s+6,g2+48,'10 m · both aircraft at the same scale','#fff','start',10);
    return `<svg viewBox="0 0 674 388" class="w-full h-auto" role="img" aria-label="C-295 and C-390M side views at the same scale with the selected mission fit">${o}</svg>`;
  }
  function single(type){const a=AC[type],s=type==='c390'?14.5:20,g=232,x0=type==='c390'?60:70;
    let o=side(type,'transport',x0,g,s);
    o+=tx(22,28,a.name+' — '+a.L+' m long · '+a.span+' m span · '+a.h+' m high','#fff','start',11,1)+tx(22,42,a.eng+' · '+a.tail,a.col,'start',10);
    o+=BP.human(type==='c390'?600:590,g,s)+ln(18,278,18+10*s,278,'#fff',1.4)+ln(18,274,18,282,'#fff',1.4)+ln(18+10*s,274,18+10*s,282,'#fff',1.4)+tx(24+10*s,282,'10 m','#fff','start',10);
    return `<svg viewBox="0 0 640 300" class="w-full h-auto" role="img" aria-label="${a.name} side view to scale">${o}${tx(624,284,'side view · to scale','#64748b','end',9)}</svg>`;
  }
  let sel=0;
  function render(){
    document.getElementById('fleet-btns').innerHTML=ROLES.map((r,i)=>`<button class="btn" style="color:${C.ye};border-color:${C.ye}77" aria-pressed="${i===sel}" onclick="FLEET.pick(${i})">${r.t}</button>`).join('');
    const r=ROLES[sel],bar=(v,max,c)=>`<div class="h-2 bg-slate-800 mt-1"><div style="width:${(100*v/max).toFixed(0)}%;background:${c};height:100%"></div></div>`;
    const card=(a,k,n,note)=>`<div class="bg-slate-950 border p-3" style="border-color:${a.col}66"><div class="flex justify-between items-baseline"><span class="font-orbitron font-bold text-sm" style="color:${a.col}">${a.name}</span><span class="font-mono-tech text-sm" style="color:${n===0?C.cr:n===1?C.or:a.col}" title="Suitability ${n} of 3">${dots(n)} ${['NOT FEASIBLE','MARGINAL','WORKABLE','GOOD FIT'][n]}</span></div><p class="text-sm text-slate-300 mt-1">${note}</p></div>`;
    document.getElementById('fleet-view').innerHTML=`
      <div class="zoom-host relative lg:col-span-7 blueprint-grid border border-[#FCEE09]/40 p-2 pt-11 sm:pt-2 rounded">${ZBTN}${compare(r.k)}</div>
      <div class="lg:col-span-5 space-y-3">
        <span class="tag" style="color:${C.ye};border-color:${C.ye}88;background:${C.ye}18">CONFIGURATION 0${sel+1} OF 08</span>
        <h4 class="font-orbitron text-lg font-bold text-white">${r.t}</h4><p class="text-base text-slate-300">${r.d}</p>
        ${card(AC.c295,'a',r.a[0],r.na)}${card(AC.c390,'b',r.a[1],r.nb)}
        <div class="grid grid-cols-2 gap-3 font-mono-tech text-xs text-slate-300">
          <div>PAYLOAD · 9.25 t vs 26 t${bar(9.25,26,C.cy)}${bar(26,26,C.ye)}</div>
          <div>CRUISE · 480 vs 870 km/h${bar(480,870,C.cy)}${bar(870,870,C.ye)}</div>
          <div>LENGTH · 24.5 vs 35.2 m${bar(24.46,35.2,C.cy)}${bar(35.2,35.2,C.ye)}</div>
          <div>MAX TAKE-OFF · 23 vs 87 t${bar(23.2,87,C.cy)}${bar(87,87,C.ye)}</div>
        </div>
      </div>`;
    const st=document.getElementById('fleet-style');if(!st){const e=document.createElement('style');e.id='fleet-style';e.textContent='#fleet-btns .btn[aria-pressed="true"]{background:#FCEE09!important;color:#020617!important}';document.head.appendChild(e)}
  }
  return{init:render,single,pick:i=>{sel=i;render()}};
})();

export { FLEET };
