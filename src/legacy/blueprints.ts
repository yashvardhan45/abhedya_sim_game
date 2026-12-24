// @ts-nocheck
// Ported unchanged from the published dashboard (single-file build).
// Remove @ts-nocheck and add types when this file is next reworked.
import { COL } from './data';

// ===================== ARMORY SCALE SCHEMATICS =====================
// Every figure is generated from dimensions in metres and drawn at one scale per sheet.
const BP=(()=>{
  const C=COL,VW=640,VH=300,GY=248;
  const A=(c,o)=>c+Math.round(o*255).toString(16).padStart(2,'0');
  const sty=(c=C.cy,f=.09,w=1.5)=>`stroke="${c}" stroke-width="${w}" fill="${A(c,f)}" stroke-linejoin="round" stroke-linecap="round"`;
  const tx=(x,y,t,c='#9bd8f5',an='middle',s=10,b=0)=>`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${c}" font-family="Share Tech Mono,monospace" font-size="${s}" text-anchor="${an}"${b?' font-weight="bold"':''}>${t}</text>`;
  const ln=(x1,y1,x2,y2,c=C.cy,w=1,d='')=>`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${c}" stroke-width="${w}"${d?` stroke-dasharray="${d}"`:''}/>`;
  const pg=(pts,st)=>`<polygon points="${pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')}" ${st}/>`;
  const rc=(x,y,w,h,st,rx=0)=>`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" ${st}/>`;
  const ci=(x,y,r,st)=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" ${st}/>`;
  const el=(x,y,rx,ry,st)=>`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" ${st}/>`;
  const call=(x,y,lx,ly,t,c='#9bd8f5',an='middle')=>ln(x,y,lx,ly+(ly<y?3:-9),c,.7,'2 2')+ci(x,y,1.6,`fill="${c}"`)+tx(lx,ly,t,c,an,9.5);

  // ---- missile side profile; tail at x0, nose to the right ----
  function mis(x0,cy,s,m){
    const col=m.col||C.cy,pts=[];let x=0;
    m.st.forEach((g,i)=>{const r=g[1];if(i===0){pts.push([0,r*(m.boat??.82)],[Math.min(.18,g[0]*.08),r])}else{pts.push([x+Math.abs(r-m.st[i-1][1])*1.6+.02,r])}x+=g[0];pts.push([x,r])});
    const nl=m.nose[0],nt=m.nose[1]||'og',r=m.st[m.st.length-1][1];
    if(nt==='spike'){pts.push([x,r*.5],[x+nl,0])}
    else for(let i=1;i<=8;i++){const u=i/8;pts.push([x+nl*u,nt==='cone'?r*(1-u):nt==='blunt'?r*Math.sqrt(Math.max(0,1-u*u)):nt==='bi'?(u<.5?r*(1-.5*u):r*.75*(1-(u-.5)*2)**.8):r*(1-Math.pow(u,1.9))])}
    const Lm=x+nl,rad=xm=>{for(let i=1;i<pts.length;i++)if(xm<=pts[i][0]){const a=pts[i-1],b=pts[i];return b[0]===a[0]?b[1]:a[1]+(b[1]-a[1])*(xm-a[0])/(b[0]-a[0])}return 0};
    const X=v=>x0+v*s,Y=v=>cy-v*s;
    let o='';
    (m.fins||[]).forEach(f=>{const r1=rad(f.x),r2=rad(f.x+f.c),fc=f.col||col;
      [1,-1].forEach(k=>o+=pg([[X(f.x),Y(k*r1)],[X(f.x+f.sw),Y(k*(r1+f.sp))],[X(f.x+f.sw+f.tc),Y(k*(r1+f.sp))],[X(f.x+f.c),Y(k*r2)]],sty(fc,.16,1.2)));});
    o+=pg(pts.map(p=>[X(p[0]),Y(p[1])]).concat(pts.slice().reverse().map(p=>[X(p[0]),Y(-p[1])])),sty(col,.1,1.6));
    (m.fins||[]).forEach(f=>o+=rc(X(f.x+f.sw*.3),cy-1.1,(f.c-f.sw*.3)*s,2.2,`fill="${A(f.col||col,.55)}"`));
    let xx=0;m.st.forEach((g,i)=>{xx+=g[0];if(i<m.st.length-1||nt!=='spike')o+=ln(X(xx),Y(rad(xx-.001)),X(xx),Y(-rad(xx-.001)),col,1)});
    (m.bands||[]).forEach(b=>o+=ln(X(b),Y(rad(b)),X(b),Y(-rad(b)),A(col,.6),.8,'3 2'));
    if(m.fill)m.fill.forEach(f=>{const ra=Math.min(rad(f[0]),rad(f[1]))*.78;o+=rc(X(f[0]),Y(ra),(f[1]-f[0])*s,2*ra*s,`fill="${A(f[2],.22)}" stroke="${A(f[2],.7)}" stroke-width=".7" stroke-dasharray="3 2"`,2)});
    if(m.tube)m.tube.forEach(t=>[1,-1].forEach(k=>o+=rc(X(t[0]),Y(k*(rad(t[0])+t[2]*(k>0?1:0)))-(k>0?0:0),(t[1]-t[0])*s,t[2]*s,sty(C.ye,.15,1))));
    (m.co||[]).forEach((c,i)=>{const up=c.up??(i%2===0),rr=rad(c.x),ly=up?cy-rr*s-(c.d||22):cy+rr*s+(c.d||22)+8;o+=call(X(c.x),up?Y(rr):Y(-rr),X(c.lx??c.x),ly,c.t,c.c||'#9bd8f5',c.an||'middle')});
    if(m.name)o+=tx(x0,cy-m.st[0][1]*s-(m.nd||30),m.name,m.nc||'#fff','start',10.5,1);
    return{svg:o,L:Lm,X,Y,rad};
  }
  // ---- ground vehicles ----
  function human(x,gy,s,c='#e2e8f0'){const h=1.75*s;return `<g stroke="${c}" stroke-width="${Math.max(1,s*.07).toFixed(1)}" fill="none" stroke-linecap="round">${ci(x,gy-h+h*.07,h*.07,`fill="${c}"`)}<path d="M${x} ${gy-h*.84} V${gy-h*.42} M${x} ${gy-h*.42} L${x-h*.1} ${gy} M${x} ${gy-h*.42} L${x+h*.1} ${gy} M${x-h*.13} ${gy-h*.55} L${x} ${gy-h*.78} L${x+h*.13} ${gy-h*.55}"/></g>`+tx(x,gy+11,'1.75 m','#94a3b8','middle',8.5)}
  const wheel=(x,gy,s,r=.62)=>ci(x,gy-r*s,r*s,`fill="#041126" stroke="${C.cy}" stroke-width="2"`)+ci(x,gy-r*s,r*s*.38,`fill="none" stroke="${C.cy}" stroke-width="1"`);
  // truck: front (cab) at left. ax = axle positions in m from front bumper
  function truck(x0,gy,s,o){
    const X=v=>x0+v*s,Y=v=>gy-v*s,c=o.col||C.cy,cl=o.cab||2.4,ch=o.cabH||3.0,bh=o.bed||1.45;
    let g=rc(X(0),Y(bh),o.L*s,(bh-.85)*s,sty(c,.1,1.4));
    g+=pg([[X(0),Y(.9)],[X(0),Y(ch*.55)],[X(.35),Y(ch)],[X(cl),Y(ch)],[X(cl),Y(.9)]],sty(c,.12,1.5));
    g+=pg([[X(.25),Y(ch*.6)],[X(.5),Y(ch-.2)],[X(cl*.62),Y(ch-.2)],[X(cl*.62),Y(ch*.6)]],sty(C.ye,.18,1));
    o.ax.forEach(a=>g+=wheel(X(a),gy,s,o.wr||.62));
    return{svg:g,X,Y,bh};
  }
  const rot=(inner,deg,px,py)=>`<g transform="rotate(${deg} ${px.toFixed(1)} ${py.toFixed(1)})">${inner}</g>`;
  function tracked(x0,gy,s,o){
    const X=v=>x0+v*s,Y=v=>gy-v*s,c=o.col||C.cy,L=o.L,h=o.h||1.5;
    let g=`<rect x="${X(.1)}" y="${Y(.95)}" width="${(L-.2)*s}" height="${.95*s}" rx="${.45*s}" ${sty(c,.06,1.6)}/>`;
    for(let i=0;i<(o.n||6);i++)g+=ci(X(.75+i*(L-1.5)/((o.n||6)-1)),Y(.42),.34*s,`fill="#041126" stroke="${c}" stroke-width="1.4"`);
    g+=pg([[X(0),Y(.95)],[X(.5),Y(h)],[X(L-.2),Y(h)],[X(L),Y(1.05)],[X(L),Y(.95)]],sty(c,.12,1.5));
    return{svg:g,X,Y,h};
  }
  function sheet(inner,s,note){
    const nice=[.1,.25,.5,1,2,5,10].find(v=>v*s>=60)||10,bw=nice*s;
    return `<svg viewBox="0 0 ${VW} ${VH}" class="w-full h-auto" role="img" aria-label="Scale schematic">
      <g stroke="${C.cy}" stroke-width=".8" opacity=".5" fill="none"><path d="M8 26V8H26M${VW-26} 8H${VW-8}V26M8 ${VH-26}V${VH-8}H26M${VW-26} ${VH-8}H${VW-8}V${VH-26}"/></g>
      ${inner}
      <g>${ln(18,VH-22,18+bw,VH-22,'#fff',1.4)}${ln(18,VH-26,18,VH-18,'#fff',1.4)}${ln(18+bw,VH-26,18+bw,VH-18,'#fff',1.4)}${tx(18+bw+6,VH-18.5,(nice<1?nice*100+' cm':nice+' m'),'#fff','start',10)}</g>
      ${tx(VW-16,VH-16,note||'side view · drawn to scale from published dimensions','#64748b','end',9)}
    </svg>`;
  }
  // nose-up plan view helper: pts are [lateral, longitudinal-from-nose] half outline, mirrored
  const plan=(half,cx,y0,s,st)=>pg(half.map(p=>[cx+p[0]*s,y0+p[1]*s]).concat(half.slice().reverse().map(p=>[cx-p[0]*s,y0+p[1]*s])),st);

  const D={
  bmd(){const s=34;let o='';
    o+=mis(60,62,s,{name:'PDV Mk-II (ASAT) — 13 m × 1.4 m',st:[[5.2,.7],[4.0,.7],[1.5,.5]],nose:[2.3,'og'],fins:[{x:.1,c:1.1,sp:.45,sw:.55,tc:.35}],col:C.cr,fill:[[.5,4.9,C.or],[5.5,8.9,C.or]],co:[{x:2.6,t:'STAGE 1 · SOLID',up:false,d:6},{x:7.2,t:'STAGE 2 · SOLID',up:false,d:6},{x:10.3,t:'KILL VEHICLE + DIVERT THRUSTERS',up:true,d:14,lx:10.6},{x:12.4,t:'IIR SEEKER',up:false,d:10}]}).svg;
    o+=mis(60,158,s,{name:'AD-1 — indicative (dimensions unpublished)',nd:14,st:[[4.6,.5],[3.3,.4]],nose:[1.5,'og'],fins:[{x:.1,c:.9,sp:.35,sw:.45,tc:.3}],col:C.cy,fill:[[.4,4.3,C.or]],co:[{x:6.2,t:'STAGE 2 + KV',up:true,d:10,lx:8.4}]}).svg;
    o+=mis(60,226,s,{name:'AAD (endo-atmospheric) — 7.5 m',nd:16,st:[[6.2,.25]],nose:[1.3,'og'],fins:[{x:.08,c:.7,sp:.3,sw:.35,tc:.3},{x:2.6,c:1.7,sp:.11,sw:.3,tc:1.2}],col:C.ye,co:[{x:6.9,t:'RF SEEKER',up:false,d:10}]}).svg;
    return sheet(o+human(590,GY,s),s)},
  s400(){const s=22,t=truck(60,GY,s,{L:13.2,ax:[1.3,4.4,5.8,10.6,12],cab:2.7,cabH:3.1,bed:1.5});let o=t.svg;
    o+=rc(t.X(3.1),t.Y(2.4),1.6*s,.9*s,sty(C.cy,.12,1.2));
    [0,1].forEach(i=>o+=rc(t.X(10.9+i*1.15),t.Y(1.6+7.8),1.0*s,7.8*s,sty(C.ye,.12,1.5),3)+ln(t.X(10.9+i*1.15),t.Y(8.6),t.X(11.9+i*1.15),t.Y(8.6),C.ye,.8));
    o+=ln(t.X(8.2),t.Y(1.5),t.X(11),t.Y(5.2),C.cy,3)+rc(t.X(10.6),t.Y(1.6),2.9*s,.35*s,sty(C.cy,.3,1));
    o+=call(t.X(11.4),t.Y(6.5),t.X(7.2),t.Y(8.6),'4 CANISTERS ERECTED (2 SHOWN)',C.ye)+call(t.X(1.3),t.Y(2.6),t.X(2.2),t.Y(4.6),'BAZ TRACTOR')+call(t.X(9.2),t.Y(2.8),t.X(6.6),t.Y(5.4),'ERECTOR RAM');
    o+=mis(385,58,s*1.35,{name:'48N6E3 — 7.5 m × 0.52 m, 250 km',nd:20,st:[[6.3,.26]],nose:[1.2,'og'],fins:[{x:.05,c:.55,sp:.3,sw:.25,tc:.25}],col:C.cr,fill:[[.4,3.6,C.or]],co:[{x:4.6,t:'180 kg WARHEAD',up:false,d:14},{x:6.9,t:'SEMI-ACTIVE SEEKER',up:false,d:30,lx:6.2}]}).svg;
    return sheet(o+human(440,GY,s),s,'5P85TE2 launcher · side view · to scale')},
  kusha(){const s=44;let o='';const kv=[3.0,.125];
    [['M1 — ≈150 km',1.9,.19,62,C.gr],['M2 — ≈250 km',3.0,.25,140,C.cy],['M3 — 350–400 km',4.2,.31,218,C.cr]].forEach((v,i)=>{
      o+=mis(70,v[3],s,{name:'KUSHA '+v[0],nd:i?26:22,st:[[v[1],v[2]],kv],nose:[.85,'og'],fins:[{x:.05,c:.6,sp:.22,sw:.3,tc:.22},{x:v[1]+.25,c:.5,sp:.1,sw:.2,tc:.25,col:C.ye}],col:v[4],fill:[[.25,v[1]-.2,C.or]],co:i===2?[{x:2,t:'LARGEST BOOSTER',up:false,d:12},{x:5.8,t:'COMMON 250 mm KILL VEHICLE (DUAL-PULSE)',up:false,d:12},{x:7.8,t:'RF SEEKER',up:true,d:14}]:[]}).svg});
    return sheet(o+human(590,GY,s),s,'indicative · dimensions unpublished · one kill vehicle, three boosters')},
  mrsam(){const s=104;const m=mis(70,120,s,{name:'BARAK-8 / MRSAM — 4.5 m, 275 kg',nd:60,st:[[1.55,.2],[2.35,.1125]],nose:[.6,'og'],fins:[{x:.05,c:.5,sp:.26,sw:.25,tc:.2},{x:1.75,c:1.5,sp:.09,sw:.35,tc:1.0,col:C.ye},{x:3.5,c:.28,sp:.14,sw:.14,tc:.1,col:C.gr}],fill:[[.2,1.4,C.or],[1.8,2.9,C.or],[3.05,3.5,C.cr]],
      co:[{x:.8,t:'BOOSTER + THRUST-VECTOR CONTROL',up:false,d:40},{x:2.3,t:'DUAL-PULSE MOTOR',up:true,d:36},{x:3.25,t:'60 kg WARHEAD',up:false,d:34},{x:4.2,t:'ACTIVE RF SEEKER',up:true,d:36}]});
    return sheet(m.svg+human(590,GY,s*.5)+tx(590,GY-104,'½ scale','#64748b','middle',8.5),s)},
  akash(){const s=84;let o='';
    o+=mis(70,84,s,{name:'AKASH Mk-1 — 5.78 m × 0.35 m, 720 kg, ramjet',nd:52,st:[[5.0,.175]],nose:[.78,'og'],fins:[{x:.1,c:.6,sp:.33,sw:.35,tc:.2},{x:2.3,c:1.0,sp:.38,sw:.6,tc:.3,col:C.ye}],tube:[[1.3,3.5,.09]],fill:[[.3,2.1,C.or],[3.7,4.5,C.cr]],
      co:[{x:1.2,t:'INTEGRAL ROCKET-RAMJET',up:false,d:34},{x:2.9,t:'4 AIR-INTAKE DUCTS',up:false,d:46,lx:3.3},{x:4.1,t:'60 kg WARHEAD',up:true,d:38},{x:5.4,t:'COMMAND GUIDED (Prime: RF seeker)',up:false,d:20,lx:5.2}]}).svg;
    o+=mis(70,210,s,{name:'AKASH-NG — ≈350 kg, canisterised, dual-pulse solid',nd:30,st:[[4.95,.11]],nose:[.65,'og'],fins:[{x:.05,c:.4,sp:.2,sw:.2,tc:.15},{x:1.7,c:1.6,sp:.07,sw:.3,tc:1.1,col:C.ye}],col:C.gr,fill:[[.2,2.6,C.or]],co:[{x:5.3,t:'Ku-BAND ACTIVE SEEKER',up:false,d:12}]}).svg;
    return sheet(o,s,'side view · to scale · NG length approximate')},
  qrsam(){const s=36,t=truck(50,GY,s,{L:10.6,ax:[1.3,2.8,7.6,9.1],cab:2.5,cabH:3.0});let o=t.svg;
    o+=rc(t.X(2.9),t.Y(2.9),2.0*s,1.45*s,sty(C.cy,.12,1.2));
    let cans='';for(let i=0;i<3;i++)cans+=rc(t.X(5.2),t.Y(1.8+i*.42+.4),4.7*s,.4*s,sty([C.ye,C.cy,C.gr][i],.14,1.3),2);
    o+=rot(cans,40,t.X(9.6),t.Y(1.6))+ci(t.X(9.6),t.Y(1.6),.3*s,sty(C.cy,.4,1.5));
    o+=call(t.X(6.6),t.Y(4.6),t.X(3.6),t.Y(6.0),'6 CANISTERS (2 × 3)',C.ye)+call(t.X(3.9),t.Y(2.6),t.X(3.4),t.Y(4.4),'CONTROL CABIN');
    o+=mis(372,46,s*1.6,{name:'QRSAM — ≈4.4 m × 0.22 m, 270 kg',nd:18,st:[[3.8,.11]],nose:[.6,'og'],fins:[{x:.04,c:.35,sp:.17,sw:.18,tc:.12},{x:1.6,c:1.1,sp:.06,sw:.25,tc:.7,col:C.ye}],col:C.gr,co:[{x:4.1,t:'ACTIVE RF SEEKER',up:false,d:12,lx:3.6}]}).svg;
    return sheet(o+human(510,GY,s),s,'8×8 launcher · side view · to scale')},
  vlsrsam(){const s=122;const m=mis(80,125,s,{name:'VL-SRSAM — ≈3.9 m × 0.178 m, 170 kg (Astra-derived)',nd:62,st:[[3.3,.089]],nose:[.62,'og'],fins:[{x:.02,c:.3,sp:.18,sw:.15,tc:.12},{x:1.25,c:1.25,sp:.085,sw:.28,tc:.8,col:C.ye}],fill:[[.25,1.9,C.or],[2.5,2.95,C.cr]],bands:[.22],
      co:[{x:.12,t:'JET-VANE TVC',up:false,d:40},{x:1.0,t:'SMOKELESS SOLID MOTOR',up:true,d:42},{x:1.9,t:'CRUCIFORM WINGS',up:false,d:36},{x:2.7,t:'WARHEAD + PROX FUZE',up:true,d:42},{x:3.6,t:'ACTIVE RF SEEKER',up:false,d:36}]});
    return sheet(m.svg,s)},
  dew(){const s=36,t=truck(40,GY,s,{L:10.4,ax:[1.3,2.8,7.4,8.9],cab:2.5,cabH:3.0});let o=t.svg;
    o+=rc(t.X(2.9),t.Y(3.5),4.6*s,2.05*s,sty(C.cy,.1,1.3))+tx(t.X(5.2),t.Y(2.4),'LASER + COOLING + POWER',C.cy,'middle',9);
    o+=rc(t.X(8.2),t.Y(2.5),1.3*s,1.05*s,sty(C.gr,.15,1.3))+ci(t.X(8.85),t.Y(3.15),.62*s,sty(C.gr,.25,2))+ci(t.X(9.15),t.Y(3.3),.25*s,`fill="${C.ye}"`);
    const bx=t.X(9.3),by=t.Y(3.4),ex=560,ey=58;
    o+=ln(bx,by,ex,ey,C.cr,4)+`<line x1="${bx}" y1="${by}" x2="${ex}" y2="${ey}" stroke="${C.ye}" stroke-width="1.4" stroke-dasharray="6 4" class="flow-line"/>`;
    o+=ci(ex,ey,13,sty(C.cr,.3,1.4))+ln(ex-12,ey-8,ex+12,ey+8,'#fff',1.5)+ln(ex-12,ey+8,ex+12,ey-8,'#fff',1.5)+[[-12,-8],[12,8],[-12,8],[12,-8]].map(p=>ci(ex+p[0],ey+p[1],5,`fill="none" stroke="#fff" stroke-width="1"`)).join('');
    o+=tx(ex,ey-22,'DRONE AT ≈3.5–5 km','#fff','middle',9.5)+call(t.X(8.85),t.Y(3.8),t.X(8.2),t.Y(6.4),'BEAM DIRECTOR · EO/IR TRACKER',C.gr)+tx(430,150,'30 kW BEAM (Mk-II(A))',C.cr,'middle',10);
    return sheet(o+human(480,GY,s),s,'vehicle to scale · beam path not to scale')},
  vshorads(){const s=215;let o=mis(90,74,s,{name:'VSHORADS MISSILE — ≈2.0 m × 90 mm, 20.5 kg',nd:40,st:[[1.82,.045]],nose:[.18,'blunt'],fins:[{x:.02,c:.16,sp:.1,sw:.1,tc:.05},{x:1.55,c:.1,sp:.06,sw:.06,tc:.03,col:C.ye}],fill:[[.1,.9,C.or],[1.15,1.45,C.cr]],
      co:[{x:.5,t:'DUAL-THRUST SOLID MOTOR',up:false,d:14},{x:1.3,t:'WARHEAD',up:true,d:18},{x:1.62,t:'REACTION-CONTROL THRUSTERS',up:false,d:14},{x:1.95,t:'IIR SEEKER',up:true,d:18}]}).svg;
    const s2=52,gx=250,g=GY;
    o+=rot(rc(gx-60,g-80,2.1*s2,.13*s2,sty(C.cy,.2,1.5),3),-28,gx,g-76)+ln(gx,g-74,gx-22,g,C.cy,2)+ln(gx,g-74,gx+22,g,C.cy,2)+ln(gx,g-74,gx+4,g,C.cy,2)+rc(gx-8,g-92,16,12,sty(C.ye,.2,1.2));
    o+=tx(gx+110,g-50,'TRIPOD LAUNCHER','#9bd8f5','start',9.5)+tx(gx+110,g-38,'(inset, different scale)','#64748b','start',9)+human(gx+70,g,s2);
    return sheet(o,s,'missile to scale; launcher inset at 1 m = 52 px')},
  samar(){const s=44,t=truck(50,GY,s,{L:7.6,ax:[1.3,4.9,6.2],cab:2.3,cabH:2.9});let o=t.svg;
    o+=rc(t.X(4.6),t.Y(2.3),1.5*s,.85*s,sty(C.cy,.14,1.3))+ln(t.X(5.35),t.Y(2.3),t.X(5.35),t.Y(3.0),C.cy,4);
    let r='';[0,.42].forEach(d=>{r+=rc(t.X(3.2),t.Y(3.15+d),3.4*s,.08*s,sty(C.cy,.5,1));r+=mis(t.X(3.4),t.Y(3.32+d),s,{st:[[2.55,.085]],nose:[.35,'blunt'],fins:[{x:.02,c:.4,sp:.2,sw:.22,tc:.12},{x:2.2,c:.22,sp:.12,sw:.12,tc:.06,col:C.ye}],col:C.cr}).svg});
    o+=rot(r,26,t.X(5.35),t.Y(3.0));
    o+=call(t.X(6.6),t.Y(4.3),t.X(8.6),t.Y(5.4),'2 × R-73E ON TWIN RAILS',C.cr,'start')+call(t.X(5.35),t.Y(2.6),t.X(8.6),t.Y(2.9),'TRAINABLE TURRET','#9bd8f5','start');
    o+=tx(470,60,'SAMAR-2: same turret, 2 × R-27 (≈4.1 m)','#9bd8f5','middle',9.5);
    return sheet(o+human(560,GY,s),s,'SAMAR-1 · side view · to scale')},
  adgm(){const s=50,v=tracked(40,GY,s,{L:6.8,h:1.6,n:6});let o=v.svg;
    o+=pg([[v.X(2.2),v.Y(1.6)],[v.X(2.6),v.Y(2.6)],[v.X(4.7),v.Y(2.6)],[v.X(5.1),v.Y(1.6)]],sty(C.ye,.12,1.5));
    o+=rot(ln(v.X(3.0),v.Y(2.25),v.X(0.2),v.Y(2.25),C.cy,3)+ln(v.X(3.0),v.Y(2.05),v.X(0.2),v.Y(2.05),C.cy,3)+rc(v.X(.1),v.Y(2.32),.25*s,.36*s,sty(C.cr,.3,1)),28,v.X(3.2),v.Y(2.15));
    o+=rot(rc(v.X(3.6),v.Y(3.25),1.9*s,.5*s,sty(C.gr,.18,1.3),2)+ln(v.X(3.6),v.Y(3.0),v.X(5.5),v.Y(3.0),C.gr,.8),20,v.X(4.5),v.Y(2.7));
    o+=ln(v.X(4.6),v.Y(2.6),v.X(4.6),v.Y(3.9),C.pu,2)+rc(v.X(4.2),v.Y(4.25),.8*s,.4*s,sty(C.pu,.3,1.3),2);
    o+=call(v.X(1.0),v.Y(3.4),v.X(1.4),v.Y(4.7),'TWIN 30 mm CANNON',C.cy)+call(v.X(3.8),v.Y(3.5),v.X(2.9),v.Y(4.4),'VSHORADS POD',C.gr,'end')+call(v.X(4.6),v.Y(4.25),v.X(5.6),v.Y(4.7),'SEARCH RADAR',C.pu,'start')+call(v.X(6.2),v.Y(1.2),v.X(7.3),v.Y(2.2),'ZORAWAR CHASSIS (25 t)','#9bd8f5','start');
    const rx=455,ry=64;
    o+=rc(rx,ry-3,2.0*s*.55,5,sty(C.cy,.4,1.2))+rc(rx+52,ry-6,46,12,sty(C.cy,.2,1.2))+pg([[rx+98,ry-5],[rx+124,ry-3],[rx+124,ry+10],[rx+98,ry+6]],sty(C.cy,.2,1.2))+ln(rx+30,ry+3,rx+22,ry+22,C.cy,1.5)+ln(rx+30,ry+3,rx+38,ry+22,C.cy,1.5)+rc(rx+60,ry-16,26,8,sty(C.ye,.3,1));
    o+=tx(rx+62,ry-26,'ANTI-MATERIEL RIFLE 14.5 / 20 mm','#9bd8f5','middle',9.5)+tx(rx+62,ry+38,'≈1.7–2.0 m · smart sight','#64748b','middle',9);
    return sheet(o+human(600,GY,s),s,'ADGM-SP is a proposal · layout indicative')},
  sting(){const s=330;let o='';const cx=110,by=GY-30;
    o+=`<path d="M${cx-.07*s} ${by} V${by-.34*s} Q${cx-.07*s} ${by-.52*s} ${cx} ${by-.56*s} Q${cx+.07*s} ${by-.52*s} ${cx+.07*s} ${by-.34*s} V${by} Z" ${sty(C.pu,.14,1.8)}/>`;
    o+=ci(cx,by-.5*s,.035*s,sty(C.ye,.5,1.2))+ln(cx-.07*s,by-.3*s,cx+.07*s,by-.3*s,C.pu,1);
    [[-1,0],[1,0]].forEach(p=>{const ax=cx+p[0]*.2*s;o+=ln(cx+p[0]*.06*s,by-.06*s,ax,by-.02*s,C.pu,3)+rc(ax-5,by-.1*s,10,.1*s,sty(C.cy,.3,1.2))+el(ax,by-.11*s,.13*s,4,sty(C.ye,.1,1))});
    [[-1],[1]].forEach(p=>{const ax=cx+p[0]*.1*s;o+=rc(ax-4,by-.14*s,8,.1*s,sty(C.cy,.15,.9))+el(ax,by-.15*s,.1*s,3,`fill="none" stroke="${A(C.ye,.5)}" stroke-width=".8"`)});
    o+=tx(cx,30,'STING PATTERN','#fff','middle',11,1)+call(cx,by-.5*s,cx+95,by-.56*s,'CAMERA / THERMAL SEEKER',C.ye,'start')+call(cx+.07*s,by-.2*s,cx+95,by-.3*s,'BATTERY + CHARGE','#9bd8f5','start')+call(cx+.2*s,by-.11*s,cx+95,by-.02*s-4,'4 MOTORS, PROPS BELOW BODY',C.cy,'start')+tx(cx,by+16,'≈0.55 m tall (indicative)','#64748b','middle',9);
    const ox=500,oy=by-10;
    o+=rc(ox-9,oy-.9*s*.5,18,.9*s*.5,sty(C.gr,.14,1.6),8)+pg([[ox-9,oy-.6*s*.5],[ox-70,oy-.42*s*.5],[ox-70,oy-.34*s*.5],[ox-9,oy-.4*s*.5]],sty(C.gr,.18,1.2))+pg([[ox+9,oy-.6*s*.5],[ox+70,oy-.42*s*.5],[ox+70,oy-.34*s*.5],[ox+9,oy-.4*s*.5]],sty(C.gr,.18,1.2))+pg([[ox-9,oy-14],[ox-30,oy],[ox+30,oy],[ox+9,oy-14]],sty(C.gr,.18,1.2))+el(ox,oy+3,22,3,sty(C.ye,.1,1));
    o+=tx(ox,30,'WINGED INTERCEPTOR (OCTOPUS CLASS)','#fff','middle',11,1)+tx(ox,by+16,'indicative layout only','#64748b','middle',9);
    return sheet(o,s,'both figures indicative · no official drawings')},
  agnip(){const s=46,m=mis(60,120,s,{name:'AGNI-P — ≈10.5 m × 1.15 m, ≈11 t',nd:44,st:[[5.1,.575],[3.0,.575]],nose:[2.4,'bi'],fins:[{x:8.5,c:.7,sp:.2,sw:.4,tc:.2,col:C.ye}],col:C.pu,fill:[[.5,4.8,C.or],[5.4,7.8,C.or]],
      co:[{x:2.6,t:'STAGE 1 · COMPOSITE CASE',up:true,d:14},{x:6.6,t:'STAGE 2 · COMPOSITE CASE',up:false,d:20},{x:8.9,t:'MaRV CONTROL FINS',up:false,d:34,lx:9.4},{x:9.7,t:'MANOEUVRING RE-ENTRY VEHICLE',up:true,d:30,lx:9.0}]});
    return sheet(m.svg+human(590,GY,s)+tx(320,225,'stored and cold-launched from a sealed canister on a road or rail launcher','#64748b','middle',9.5),s)},
  pralay(){const s=52,m=mis(70,120,s,{name:'PRALAY — indicative ≈9 m, ≈5 t',nd:40,st:[[6.9,.375]],nose:[2.1,'bi'],fins:[{x:.05,c:.7,sp:.3,sw:.4,tc:.25},{x:7.2,c:.5,sp:.14,sw:.3,tc:.15,col:C.ye}],col:C.cr,fill:[[.5,4.6,C.or],[5.4,6.7,C.cr]],
      co:[{x:.3,t:'JET VANES + FINS',up:false,d:26},{x:2.6,t:'SOLID MOTOR',up:true,d:20},{x:6.0,t:'350–700 kg WARHEAD',up:false,d:22},{x:7.5,t:'TERMINAL MANOEUVRE FINS',up:true,d:30},{x:8.6,t:'RF / MMW SEEKER',up:false,d:28}]});
    return sheet(m.svg+human(590,GY,s),s,'indicative · reported length 7.5–11 m by variant')},
  prahaar(){const s=68,m=mis(70,118,s,{name:'PRAHAAR — 7.32 m × 0.42 m, 1.28 t',nd:40,st:[[6.2,.21]],nose:[1.12,'og'],fins:[{x:.05,c:.55,sp:.25,sw:.3,tc:.2},{x:5.2,c:.4,sp:.1,sw:.2,tc:.15,col:C.ye}],col:C.or,fill:[[.4,4.2,C.or],[5.0,5.9,C.cr]],
      co:[{x:2.3,t:'SINGLE-STAGE SOLID MOTOR',up:false,d:24},{x:5.45,t:'200 kg WARHEAD',up:true,d:26},{x:6.8,t:'GUIDANCE',up:false,d:24}]});
    let o=m.svg;for(let i=0;i<6;i++)o+=rc(430+(i%3)*34,196+Math.floor(i/3)*20,30,16,sty(C.or,.15,1.1),2);
    return sheet(o+tx(480,188,'6 MISSILES PER LAUNCHER','#9bd8f5','middle',9.5)+human(590,GY,s),s)},
  brahmos(){const s=58;let o='';
    o+=mis(60,82,s,{name:'BRAHMOS — 8.4 m × 0.6 m, ≈3 t',nd:44,st:[[1.9,.3],[5.9,.3]],nose:[.6,'spike'],fins:[{x:.08,c:.5,sp:.28,sw:.3,tc:.18},{x:2.1,c:.6,sp:.3,sw:.4,tc:.15,col:C.ye},{x:4.6,c:.9,sp:.22,sw:.6,tc:.2,col:C.ye}],col:C.ye,fill:[[.2,1.75,C.or],[2.6,5.4,C.cy],[5.9,7.2,C.cr]],
      co:[{x:1,t:'SOLID BOOSTER (jettisoned)',up:false,d:26},{x:4,t:'KEROSENE RAMJET SUSTAINER',up:true,d:24},{x:6.5,t:'200–300 kg WARHEAD',up:false,d:26},{x:8.1,t:'NOSE INTAKE + SEEKER SPIKE',up:true,d:24,lx:7.6}]}).svg;
    o+=mis(60,206,s,{name:'BRAHMOS-NG (planned) — ≈6 m × 0.5 m',nd:30,st:[[1.2,.25],[4.3,.25]],nose:[.5,'spike'],fins:[{x:.05,c:.4,sp:.22,sw:.25,tc:.12},{x:3.2,c:.7,sp:.18,sw:.45,tc:.15,col:C.ye}],col:C.gr}).svg;
    return sheet(o+human(590,GY,s),s)},
  lrlacm(){const s=78,cy=128,x0=60;let o='';
    o+=pg([[x0+3.0*s,cy],[x0+2.75*s,cy-1.35*s],[x0+3.1*s,cy-1.35*s],[x0+3.55*s,cy]],sty(C.gr,.16,1.3))+pg([[x0+3.0*s,cy],[x0+2.75*s,cy+1.35*s],[x0+3.1*s,cy+1.35*s],[x0+3.55*s,cy]],sty(C.gr,.16,1.3));
    const m=mis(x0,cy,s,{name:'LRLACM / NIRBHAY — ≈6 m × 0.52 m, span ≈2.7 m',nd:112,st:[[.95,.26],[4.3,.26]],nose:[.75,'og'],fins:[{x:.05,c:.35,sp:.22,sw:.2,tc:.12},{x:1.15,c:.4,sp:.42,sw:.25,tc:.2,col:C.ye}],col:C.gr,fill:[[.1,.85,C.or],[1.4,2.3,C.cy],[3.9,4.9,C.cr]],
      co:[{x:.5,t:'DROP-OFF BOOSTER',up:false,d:52},{x:1.85,t:'MANIK TURBOFAN',up:true,d:16,lx:1.5},{x:4.4,t:'WARHEAD',up:true,d:20},{x:5.7,t:'RF SEEKER',up:false,d:22}]});
    o+=m.svg+tx(x0+3.2*s,cy-1.35*s-6,'FOLD-OUT WING',C.gr,'middle',9.5);
    return sheet(o+human(600,GY,s),s,'plan view (wings deployed) · to scale')},
  lrashm(){const s=36,cy=120,x0=50;const m=mis(x0,cy,s,{name:'LRAShM — ≈13 m × 1.4 m, ≈12 t',nd:50,st:[[5.6,.7],[3.2,.55]],nose:[.1,'cone'],col:C.cr,fins:[{x:.1,c:.9,sp:.4,sw:.5,tc:.3}],fill:[[.5,5.3,C.or],[5.9,8.6,C.or]],co:[{x:2.8,t:'STAGE 1 · SOLID',up:false,d:20},{x:7.3,t:'STAGE 2 · SOLID',up:false,d:24}]});
    let o=m.svg;const hx=x0+8.9*s;
    o+=pg([[hx,cy-.5*s],[hx+1.2*s,cy-.95*s],[hx+2.0*s,cy-.5*s],[hx+4.1*s,cy],[hx+2.0*s,cy+.5*s],[hx+1.2*s,cy+.95*s],[hx,cy+.5*s]],sty('#FFFFFF',.14,1.7))+ln(hx,cy,hx+4.1*s,cy,'#fff',.7,'3 3');
    o+=call(hx+1.2*s,cy-.95*s,hx+1.0*s,cy-62,'DELTA-WING HYPERSONIC GLIDE VEHICLE','#fff')+call(hx+3.6*s,cy+.12*s,hx+2.6*s,cy+62,'ACTIVE RADAR SEEKER','#fff');
    return sheet(o+human(600,GY,s)+tx(320,226,'glide vehicle shown in plan; boosters in side view','#64748b','middle',9.5),s,'indicative · from parade display and published dimensions')},
  rudram(){const s=74;let o='';
    o+=mis(70,84,s,{name:'RUDRAM-3 — indicative two-stage, ≈550 km',nd:44,st:[[2.5,.21],[2.5,.17]],nose:[.9,'og'],fins:[{x:.05,c:.5,sp:.22,sw:.28,tc:.18},{x:2.7,c:1.5,sp:.08,sw:.35,tc:1.0,col:C.ye},{x:4.9,c:.25,sp:.1,sw:.12,tc:.08,col:C.gr}],col:C.cr,fill:[[.3,2.3,C.or],[2.8,4.0,C.or],[4.2,4.9,C.cr]],
      co:[{x:1.2,t:'BOOSTER',up:false,d:26},{x:3.4,t:'SUSTAINER',up:true,d:26},{x:4.5,t:'≈200 kg WARHEAD',up:false,d:28},{x:5.6,t:'PASSIVE HOMING HEAD',up:true,d:26}]}).svg;
    o+=mis(70,206,s,{name:'RUDRAM-1 (for comparison) — ≈5.5 m, ≈600 kg',nd:30,st:[[4.7,.14]],nose:[.8,'og'],fins:[{x:.05,c:.4,sp:.2,sw:.22,tc:.15},{x:1.9,c:1.2,sp:.09,sw:.3,tc:.8,col:C.ye}],col:C.gr}).svg;
    return sheet(o+human(590,GY,s*.6)+tx(590,GY-90,'(0.6 scale)','#64748b','middle',8.5),s,'Rudram-3 / -4 dimensions unpublished · indicative')},
  pinaka(){const s=36,t=truck(50,GY,s,{L:10.4,ax:[1.3,2.8,7.3,8.8],cab:2.5,cabH:3.0});let o=t.svg;
    let p='';[0,1].forEach(r=>{p+=rc(t.X(4.6),t.Y(2.0+r*.82+.76),5.1*s,.76*s,sty(C.or,.14,1.4),2);[0,1,2].forEach(i=>p+=ln(t.X(4.6),t.Y(2.0+r*.82+.19+i*.25),t.X(9.7),t.Y(2.0+r*.82+.19+i*.25),A(C.or,.5),.7))});
    o+=rot(p,40,t.X(9.0),t.Y(1.7))+ln(t.X(6.6),t.Y(1.5),t.X(7.6),t.Y(3.4),C.cy,3)+ci(t.X(9.0),t.Y(1.7),.28*s,sty(C.cy,.4,1.4));
    o+=call(t.X(6.5),t.Y(5.2),t.X(3.6),t.Y(6.3),'2 PODS × 6 TUBES, 214 mm',C.or);
    o+=mis(392,96,s*1.3,{name:'PINAKA Mk-I — ≈4.9 m, ≈280 kg',nd:18,st:[[4.2,.107]],nose:[.7,'og'],fins:[{x:.02,c:.35,sp:.12,sw:.12,tc:.2}],col:C.or,fill:[[.2,2.8,C.or],[3.0,4.1,C.cr]],co:[{x:3.5,t:'100 kg WARHEAD',up:false,d:12},{x:4.5,t:'GUIDED: CANARD KIT',up:false,d:26,lx:3.9}]}).svg;
    return sheet(o+human(560,GY,s),s,'8×8 launcher · side view · to scale')},
  saaw(){const s=150,cy=150,x0=150;let o='';
    [1,-1].forEach(k=>o+=pg([[x0+.95*s,cy],[x0+.55*s,cy-k*.62*s],[x0+.72*s,cy-k*.62*s],[x0+1.2*s,cy]],sty(C.cy,.16,1.4)));
    o+=rc(x0,cy-.1*s,1.6*s,.2*s,sty(C.cy,.12,1.7),4)+pg([[x0+1.6*s,cy-.1*s],[x0+1.85*s,cy-.03*s],[x0+1.85*s,cy+.03*s],[x0+1.6*s,cy+.1*s]],sty(C.ye,.2,1.5));
    [1,-1].forEach(k=>o+=pg([[x0+.02*s,cy-k*.1*s],[x0-.02*s,cy-k*.26*s],[x0+.12*s,cy-k*.26*s],[x0+.22*s,cy-k*.1*s]],sty(C.cy,.2,1.2)));
    o+=rc(x0+.75*s,cy-.07*s,.6*s,.14*s,`fill="${A(C.cr,.25)}" stroke="${A(C.cr,.7)}" stroke-dasharray="3 2"`,2);
    o+=tx(24,34,'SAAW — ≈1.85 m, ≈125 kg','#fff','start',10.5,1)+call(x0+.68*s,cy-.6*s,x0+1.5*s,cy-.74*s,'FOLD-OUT WINGS (≈100 km glide)',C.cy)+call(x0+1.05*s,cy+.05*s,x0+1.05*s,cy+.5*s,'≈80 kg WARHEAD',C.cr)+call(x0+1.78*s,cy,x0+2.3*s,cy-.3*s,'EO / IIR SEEKER (variant)',C.ye)+call(x0+.05*s,cy+.2*s,x0-.3*s,cy+.5*s,'TAIL CONTROLS');
    return sheet(o,s,'plan view · span indicative')},
  atags(){const s=36,t=truck(50,GY,s,{L:10.6,ax:[1.3,2.8,7.5,9.0],cab:2.6,cabH:3.0});let o=t.svg;
    o+=rc(t.X(3.0),t.Y(2.7),2.6*s,1.25*s,sty(C.cy,.1,1.2))+tx(t.X(4.3),t.Y(1.9),'AMMO',C.cy,'middle',9);
    o+=pg([[t.X(7.4),t.Y(1.45)],[t.X(7.8),t.Y(2.5)],[t.X(9.6),t.Y(2.5)],[t.X(10.0),t.Y(1.45)]],sty(C.ye,.14,1.4));
    o+=rot(rc(t.X(8.6)-8.06*s,t.Y(2.42),8.06*s,.2*s,sty(C.cy,.5,1.2),2)+rc(t.X(8.6)-8.06*s-4,t.Y(2.5),.55*s,.36*s,sty(C.cr,.3,1.2))+rc(t.X(8.6)-2.6*s,t.Y(2.56),2.6*s,.48*s,sty(C.cy,.2,1.2)),24,t.X(8.6),t.Y(2.3));
    o+=ln(t.X(10.4),t.Y(1.2),t.X(11.6),GY,C.cy,3)+rc(t.X(11.2),GY-4,.9*s,4,sty(C.cy,.5,1));
    o+=call(227,104,330,58,'155 mm / 52 cal BARREL — 8.06 m',C.cy)+call(94,44,130,26,'MUZZLE BRAKE',C.cr,'start')+call(t.X(11.4),GY-6,t.X(12.6),GY-50,'RECOIL SPADE','#9bd8f5','start');
    return sheet(o+human(560,GY,s),s,'mounted gun system · side view · to scale')},
  als50(){const s=78;let o='';const cx=170,y0=70;
    o+=plan([[.09,0],[.11,.5],[.08,1.7],[0,1.8]],cx,y0,s,sty(C.gr,.14,1.6));
    o+=rc(cx-1.5*s,y0+.6*s,3.0*s,.3*s,sty(C.gr,.16,1.4),4);
    [-1,1].forEach(k=>{o+=rc(cx+k*.62*s-3,y0+.1*s,6,1.75*s,sty(C.cy,.25,1));[.1,1.42].forEach(yy=>o+=ci(cx+k*.62*s,y0+yy*s,.27*s,`fill="none" stroke="${C.ye}" stroke-width="1" stroke-dasharray="3 2"`))});
    o+=rc(cx-.62*s,y0+1.78*s,1.24*s,.14*s,sty(C.gr,.2,1.2),2);
    o+=tx(cx,36,'ALS-50 — VTOL QUAD-PLANE','#fff','middle',11,1)+call(cx+.62*s,y0+.1*s,cx+1.4*s,y0-.05*s,'4 LIFT ROTORS',C.ye,'start')+call(cx+1.2*s,y0+.75*s,cx+1.5*s,y0+1.3*s,'WING FOR CRUISE',C.gr,'start')+tx(cx,y0+2.25*s,'≈3 m span (indicative)','#64748b','middle',9);
    const nx=450,ny=100;
    o+=plan([[.06,0],[.07,.3],[.05,1.05],[0,1.12]],nx,ny,s,sty(C.cy,.14,1.6))+rc(nx-.85*s,ny+.3*s,1.7*s,.2*s,sty(C.cy,.16,1.4),4)+rc(nx-.3*s,ny+.98*s,.6*s,.1*s,sty(C.cy,.2,1.2),2)+ln(nx-.14*s,ny-2,nx+.14*s,ny-2,C.ye,2);
    o+=tx(nx,36,'NAGASTRA-1 — MAN-PORTABLE','#fff','middle',11,1)+call(nx,ny+.15*s,nx+.7*s,ny-12,'EO/IR + 1 kg WARHEAD',C.cr,'start')+tx(nx,ny+1.55*s,'≈9 kg system · parachute recovery','#64748b','middle',9);
    return sheet(o,s,'plan views · both indicative')},
  sheshnaag(){const s=68;let o='';
    const one=(cx,y0,L,sp,name,c,tips)=>{let g=plan([[0,0],[.16,.35],[.2,.9],[sp,L-.25],[sp,L-.05],[.2,L-.05],[.14,L],[0,L]],cx,y0,s,sty(c,.13,1.7));
      g+=el(cx,y0+L*.45*s,.17*s,L*.42*s,`fill="${A(c,.12)}" stroke="${A(c,.6)}" stroke-width="1"`)+ln(cx,y0+L*.55*s,cx,y0+(L-.05)*s,c,2.2)+ln(cx-.38*s,y0+(L+.06)*s,cx+.38*s,y0+(L+.06)*s,C.ye,2);
      if(tips)[-1,1].forEach(k=>g+=rc(cx+k*sp*s-2,y0+(L-.5)*s,4,.55*s,sty(c,.5,1)));
      return g+tx(cx,34,name,'#fff','middle',11,1)};
    o+=one(170,52,2.7,1.1,'SHESHNAAG-150 — ≈150 kg',C.gr,0)+one(470,52,2.9,1.2,'KAL — 1,000 km CLASS',C.or,1);
    o+=call(170,52+.35*s,170+1.4*s,52+.2*s,'25–40 kg WARHEAD',C.cr,'start')+call(170,52+2.0*s,170+1.5*s,52+1.5*s,'DORSAL FIN',C.gr,'start')+call(170+.2*s,52+2.76*s,170+1.5*s,52+2.9*s,'PUSHER PROPELLER',C.ye,'start')+call(470+1.2*s,52+2.5*s,470+1.35*s,52+1.7*s,'TIP FINS',C.or,'start');
    return sheet(o,s,'plan views · both indicative (Shahed-class deltas)')},
  ghatak(){const s=27,cx=320,y0=40;let o='';
    o+=plan([[0,0],[6,5.3],[6,6.3],[3.4,5.0],[1.6,7.6],[0,6.9]],cx,y0,s,sty(C.cy,.12,1.9));
    o+=plan([[0,.7],[.9,1.9],[.9,5.6],[0,6.2]],cx,y0,s,`fill="${A(C.cy,.08)}" stroke="${A(C.cy,.5)}" stroke-width="1"`);
    [-1,1].forEach(k=>o+=rc(cx+k*1.55*s-.65*s,y0+2.7*s,1.3*s,2.4*s,`fill="${A(C.cr,.18)}" stroke="${C.cr}" stroke-width="1.2" stroke-dasharray="4 2"`,2));
    o+=`<path d="M${cx-.55*s} ${y0+1.5*s} Q${cx} ${y0+2.1*s} ${cx+.55*s} ${y0+1.5*s}" fill="none" stroke="${C.ye}" stroke-width="2"/>`+rc(cx-.45*s,y0+6.4*s,.9*s,.35*s,sty(C.or,.4,1.2));
    o+=tx(60,40,'GHATAK — FLYING-WING UCAV','#fff','start',11,1)+tx(60,54,'span ≈12 m (indicative, full-scale target)','#64748b','start',9)+call(cx,y0+1.75*s,cx+5.6*s,y0+1.2*s,'DORSAL SERPENTINE INTAKE',C.ye,'start')+call(cx-1.55*s,y0+3.9*s,cx-6.4*s,y0+3.2*s,'INTERNAL WEAPONS BAYS',C.cr,'end')+call(cx,y0+6.6*s,cx+5.2*s,y0+7.6*s,'SHIELDED EXHAUST · DRY KAVERI',C.or,'start')+call(cx-5*s,y0+5.4*s,cx-7*s,y0+6.6*s,'ELEVONS, NO TAIL','#9bd8f5','end');
    return sheet(o,s,'plan view · indicative')},
  archer(){const s=40,gy=GY-8,x0=70;let o='';const Y=v=>gy-v*s,X=v=>x0+v*s;
    o+=`<path d="M${X(0)} ${Y(1.5)} Q${X(.3)} ${Y(2.1)} ${X(1.4)} ${Y(2.25)} L${X(4.6)} ${Y(2.2)} L${X(5.4)} ${Y(1.9)} L${X(5.4)} ${Y(1.3)} L${X(4.4)} ${Y(1.05)} L${X(.9)} ${Y(1.0)} Q${X(.2)} ${Y(1.1)} ${X(0)} ${Y(1.5)} Z" ${sty(C.gr,.13,1.7)}/>`;
    o+=rc(X(2.2),Y(2.5),1.9*s,.18*s,sty(C.gr,.4,1.3),3)+rc(X(3.4),Y(2.42),5.6*s,.16*s,sty(C.cy,.2,1.2),2);
    o+=pg([[X(8.3),Y(2.4)],[X(8.9),Y(3.5)],[X(9.3),Y(3.5)],[X(9.1),Y(2.4)]],sty(C.gr,.2,1.3))+ln(X(5.45),Y(.85),X(5.45),Y(2.45),C.ye,2)+ci(X(5.45),Y(1.6),.13*s,`fill="${C.ye}"`);
    o+=ci(X(.9),Y(.85),.26*s,sty(C.ye,.3,1.3))+ln(X(1.3),Y(1.0),X(1.2),Y(.3),C.cy,1.5)+ci(X(1.2),Y(.2),.2*s,`fill="#041126" stroke="${C.cy}" stroke-width="1.5"`)+ln(X(3.6),Y(1.05),X(3.8),Y(.3),C.cy,1.5)+ci(X(3.8),Y(.24),.24*s,`fill="#041126" stroke="${C.cy}" stroke-width="1.5"`);
    [2.5,3.1].forEach(v=>o+=mis(X(v-.6),Y(2.1+0)+.42*s,s,{st:[[1.2,.07]],nose:[.25,'og'],fins:[{x:0,c:.2,sp:.1,sw:.1,tc:.06}],col:C.cr}).svg);
    o+=tx(x0,40,'ARCHER-NG — TWIN-BOOM ARMED MALE UAV','#fff','start',11,1)+call(X(.9),Y(.85),X(.4),Y(.0)+2,'EO/IR TURRET',C.ye)+call(X(5.45),Y(2.3),X(6.3),Y(3.6),'PUSHER PROPELLER',C.ye,'start')+call(X(7),Y(2.36),X(7.3),Y(1.4),'TAIL BOOM (1 OF 2)',C.cy)+call(X(2.6),Y(1.72),X(.2),Y(3.3),'GUIDED MUNITIONS UNDER WING',C.cr,'start')+call(X(3.1),Y(2.55),X(3.6),Y(4.4),'HIGH-ASPECT WING (edge-on)',C.gr);
    const fx=540,fy=110;o+=ln(fx-22,fy-22,fx+22,fy+22,C.pu,2.5)+ln(fx-22,fy+22,fx+22,fy-22,C.pu,2.5)+rc(fx-9,fy-6,18,12,sty(C.pu,.3,1.4),2)+[[-22,-22],[22,22],[-22,22],[22,-22]].map(p=>ci(fx+p[0],fy+p[1],13,`fill="none" stroke="${C.ye}" stroke-width="1" stroke-dasharray="3 2"`)).join('')+tx(fx,fy+52,'FPV · ≈0.3 m frame','#9bd8f5','middle',9.5)+tx(fx,fy+64,'(not to scale)','#64748b','middle',8.5);
    return sheet(o+human(480,gy,s),s,'side view · indicative')},
  c295(){return FLEET.single('c295')},
  c390(){return FLEET.single('c390')},
  radars(){const s=19,g=GY;let o='';
    o+=rc(40,g-4*s,11*s,4*s,sty(C.cy,.08,1.4))+pg([[52,g-4*s],[66,g-10.6*s],[40+10.4*s,g-10.6*s],[40+10.9*s,g-4*s]],sty(C.pu,.16,1.8));
    for(let i=0;i<9;i++)for(let j=0;j<6;j++)o+=ci(80+i*17,g-9.9*s+j*20,1.5,`fill="${A(C.pu,.8)}"`);
    o+=tx(40+5.5*s,g-11.2*s,'BMR · SWORDFISH LRTR','#fff','middle',10.5,1)+tx(40+5.5*s,g-1.8*s,'L-band active array',C.cy,'middle',9);
    const t=truck(282,g,s,{L:9.6,ax:[1.3,2.8,7,8.4],cab:2.4,cabH:3});o+=t.svg+rot(rc(t.X(4.2),t.Y(1.5+3.6),.35*s,3.6*s,sty(C.ye,.25,1.6))+rc(t.X(4.2)-4,t.Y(1.5+3.4),4,3.2*s,sty(C.ye,.6,.5)),-20,t.X(4.4),t.Y(1.5))+ln(t.X(5.4),t.Y(1.5),t.X(4.9),t.Y(3.4),C.cy,2.5);
    o+=tx(t.X(4.6),t.Y(6.6),'MFCR','#fff','middle',10.5,1)+tx(t.X(4.6),t.Y(5.9),'fire-control array',C.ye,'middle',9);
    const u=truck(492,g,s,{L:7.4,ax:[1.3,4.9,6.1],cab:2.3,cabH:2.9});o+=u.svg+ln(u.X(4.5),u.Y(1.5),u.X(4.5),u.Y(7.2),C.cy,3)+rc(u.X(2.1),u.Y(8.7),4.8*s,1.5*s,sty(C.gr,.2,1.6),2)+ln(u.X(2.1),u.Y(7.95),u.X(6.9),u.Y(7.95),C.gr,.8);
    o+=tx(u.X(4.5),u.Y(9.6),'LOW-LEVEL RADAR ON MAST','#fff','middle',10.5,1)+tx(u.X(4.5),u.Y(9.0)+2,'Ashwini class · rotating',C.gr,'middle',9);
    return sheet(o+human(264,g,s),s,'three radars at one scale · layouts indicative')}
  };
  return{draw:id=>D[id]?D[id]():'',mis,sty,tx,ln,pg,rc,ci,el,call,human,sheet,A};
})();

export { BP };
