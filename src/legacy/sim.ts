// @ts-nocheck
// Ported unchanged from the published dashboard (single-file build).
// Remove @ts-nocheck and add types when this file is next reworked.
import { COL, TIERS, STAGES } from './data';

// ===================== SALVO / COUNTER-STRIKE SIMULATION (probabilistic model) =====================
const SIM=(()=>{
  const Wd=1000,Ht=560,GY=478,BORDER=380,CLOCK=18;
  let AX=760; // x of the defended asset; set per run from ASSET
  const ALT=[[0,GY],[6,398],[15,346],[30,298],[60,258],[150,210],[400,136],[1200,50]];
  const ay=km=>{km=Math.max(0,km);for(let i=1;i<ALT.length;i++)if(km<=ALT[i][0]){const a=ALT[i-1],b=ALT[i];return a[1]+(b[1]-a[1])*(km-a[0])/(b[0]-a[0])}return ALT[ALT.length-1][1]};
  const TC={1:COL.cr,2:COL.cy,3:COL.ye,4:COL.gr,5:COL.pu,C:COL.cy};
  // engagement domes (superellipses centred on the defended asset): an intercept can only happen inside the dome of the tier that fires
  const DOME={1:{rx:760,alt:1000},2:{rx:450,alt:32},3:{rx:190,alt:20},4:{rx:125,alt:12},5:{rx:105,alt:5}};
  const RY={};for(const n in DOME)RY[n]=GY-ay(DOME[n].alt);
  const inDome=(n,x,a,R)=>{const dx=Math.abs(x-AX)/(R||DOME[n].rx),dy=(GY-ay(a))/RY[n];return dx*dx*dx*dx+dy*dy*dy*dy<=1};
  // ---- what is being defended. L = site layout [x, label, label row, show label on phones]; spread = width of the aim area (px);
  // openF scales the share of ballistic missiles predicted to miss the asset; pd scales point-defence (laser, guns, drones, VSHORADS) kill odds; dens = default shield sizing
  const ASSET={
    city:{label:'City (Delhi-class)',short:'CITY',ax:760,spread:110,openF:.7,pd:.8,dens:{bmd:2,sam:2,cuas:3},
      note:'Big footprint: few missiles miss it, and point defences are spread thin across it.',
      L:{bmd:[905,'BMD',0,1],bmr:[955,'BMR',1,1],kusha:[672,'KUSHA',1,1],akash:[722,'AKASH',0,1],qrsam:[812,'QRSAM',0,1],dew:[742,'DEW',1],vsh:[768],gun:[790],sting:[778],c2:[858,'IACCS',1],
        silo:[487],pinaka:[560,'PINAKA',0,1],lacm:[598,'CRUISE',1],uas:[630,'DRONES',0]}},
    base:{label:'Forward airbase',short:'AIRBASE',ax:650,spread:40,openF:1.3,pd:1.15,dens:{bmd:.5,sam:1.5,cuas:2},
      note:'Small and close to the border: point defences bunch up, but leakers burn jets on the ground and crater the runway.',
      L:{bmd:[830,'BMD',0,1],bmr:[872,'BMR',1,1],kusha:[586,'KUSHA',1,1],akash:[612,'AKASH',0,1],qrsam:[700,'QRSAM',0,1],dew:[636,'DEW',1],vsh:[660],gun:[676],sting:[668],c2:[742,'BASE OPS',1],
        silo:[487],pinaka:[556,'PINAKA',0],lacm:[910,'CRUISE',1],uas:[950,'DRONES',0]}}
  };
  let L=ASSET.city.L;
  const BATT={bmr:1,kusha:2,akash:3,qrsam:4},TSITE={1:'bmr',2:'kusha',3:'akash',4:'qrsam'};
  // hostile target set: lr = miss distance (m) inside which a 300 kg-class warhead is effective
  const E0={airbase:{x:40,label:'AIRBASE',sh:'AIRBASE',row:0,lr:25,hp:3,note:'shelters / runway'},telA:{x:95,label:'MRBM TELs',sh:'MRBM',row:1,lr:40,hp:2,mobile:1,note:'mobile launchers'},c2:{x:160,label:'COMMAND',sh:'C2',row:0,lr:6,hp:2,hard:1,note:'hardened bunker'},
    telB:{x:215,label:'SRBM TELs',sh:'SRBM',row:1,lr:40,hp:2,mobile:1,note:'mobile launchers'},radar:{x:275,label:'RADAR/SAM',sh:'RADAR',row:0,lr:30,hp:1,note:'soft emitter'},drone:{x:325,label:'DRONE SITE',sh:'DRONES',row:1,lr:50,hp:3,note:'soft area target'},fwd:{x:358,label:'FWD ARTY',sh:'ARTY',row:0,lr:40,hp:2,note:'dispersed guns'}};

  // ---- defensive weapons. env lists the threat kinds each one can engage: a = altitude band (km), u = share of the threat's flight, R = reach (px from the defended asset)
  const WPN=[
    {id:'pdv',t:1,g:'bmd',from:'bmd',n:'PDV Mk-II ASAT',ft:6,ch:1,env:{sat:{u:[.12,.6]}},pk:{sat:.8}},
    {id:'ad2',t:1,g:'bmd',from:'bmd',n:'AD-2 (exo)',ft:4.5,ch:3,env:{bm:{a:[100,480],u:[.5,1]}},pk:{bm:.40}},
    {id:'ad1',t:1,g:'bmd',from:'bmd',n:'AD-1 (endo)',ft:1.3,ch:3,env:{bm:{a:[35,100],u:[.5,1]},qb:{a:[30,100],u:[.4,1]}},pk:{bm:.35,qb:.45}},
    {id:'kusha',t:2,g:'sam',from:'kusha',n:'Kusha / S-400',ft:3,ch:3,keep:.34,env:{ac:{},st:{},ucav:{},mald:{},cm:{},arm:{},lcm:{R:200},bm:{a:[10,30],u:[.5,1],ft:.8},qb:{a:[8,30],u:[.5,1],ft:.8}},
      pk:{ac:.3,st:.1,ucav:.6,mald:.5,cm:.45,arm:.3,lcm:.35,bm:.15,qb:.45}},
    {id:'akash',t:3,g:'sam',from:'akash',n:'Akash-NG / MRSAM',ft:2.2,ch:3,env:{cm:{},gb:{},arm:{},mald:{},ucav:{},jdr:{},lcm:{R:150}},pk:{cm:.55,gb:.5,arm:.35,mald:.55,ucav:.6,jdr:.45,lcm:.45}},
    {id:'qrsam',t:4,g:'sam',from:'qrsam',n:'QRSAM / VL-SRSAM',ft:1.4,ch:3,env:{cm:{},gb:{},arm:{},mald:{},jdr:{},lcm:{R:100}},pk:{cm:.55,gb:.5,arm:.4,mald:.5,jdr:.5,lcm:.5}},
    {id:'dew',t:4,g:'cuas',from:'dew',n:'Laser DEW',ft:1.1,ch:1,inf:1,R:55,env:{dr:{a:[0,3]},decoy:{a:[0,3]},jdr:{a:[0,3]},fpv:{a:[0,3]}},pk:{dr:.85,decoy:.85,jdr:.6,fpv:.45}},
    {id:'sting',t:5,g:'cuas',from:'sting',n:'Interceptor drone',ft:2.4,ch:5,env:{dr:{a:[0,3.5]},decoy:{a:[0,3.5]},jdr:{a:[0,3.5]}},pk:{dr:.65,decoy:.65,jdr:.25}},
    {id:'vsh',t:5,g:'cuas',from:'vsh',n:'VSHORADS / SAMAR',ft:1.2,ch:2,R:70,env:{dr:{},decoy:{},jdr:{},cm:{},lcm:{},ucav:{}},pk:{dr:.5,decoy:.5,jdr:.5,cm:.35,lcm:.3,ucav:.4}},
    {id:'gun',t:5,g:'cuas',from:'gun',n:'ADGM-SP / AK-630',ft:.6,ch:2,R:45,unit:'bursts',env:{dr:{},decoy:{},jdr:{},fpv:{},cm:{},lcm:{},gb:{}},pk:{dr:.4,decoy:.4,jdr:.3,fpv:.15,cm:.2,lcm:.2,gb:.15}}
  ];
  const WK={},MR={};WPN.forEach(w=>Object.keys(w.env).forEach(k=>{(WK[k]=WK[k]||[]).push(w);MR[k]=Math.max(MR[k]||0,w.env[k].R||w.R||DOME[w.t].rx)}));
  // fighter combat air patrol (player action): air-to-air missiles against anything slow enough to chase
  const FGT={id:'fgt',t:'C',g:'fgt',n:'Su-30MKI CAP',ft:1.4,pk:{cm:.6,lcm:.55,arm:.25,gb:.3,dr:.75,decoy:.75,jdr:.6,mald:.7,ucav:.8,ac:.35}};
  // fine-grained threat kinds roll up into scoreboard rows
  const ROW={bm:'bm',qb:'bm',cm:'cm',lcm:'cm',arm:'cm',gb:'gb',dr:'dr',jdr:'dr',fpv:'dr',decoy:'decoy',mald:'decoy',ac:'ac',st:'ac',ucav:'ac',sat:'sat'};
  const ROWS=['bm','cm','gb','dr','decoy','ac','sat'];
  const POSTURE={
    full:{label:'Layered, full magazines',salvo:{ad2:2,ad1:2},mult:{bm:1},ew:.3,
      mag:{pdv:2,ad2:8,ad1:8,kusha:12,akash:16,qrsam:16,sting:24,vsh:12,gun:40}},
    thin:{label:'Stretched, thin magazines',salvo:{},mult:{bm:.7,dr:.8,decoy:.8,cm:.92,gb:.92},ew:.2,
      mag:{pdv:1,ad2:3,ad1:4,kusha:6,akash:8,qrsam:8,sting:20,vsh:8,gun:34}}
  };
  // ---- attack patterns. atk = attacker traits; red = chance the ENEMY's air defence stops each class of Indian counter-strike weapon; hide = chance mobile launchers have moved
  const RED0={bm:.19,cm:.5,dr:.55,gb:.25,arm:.15,rkt:.05};
  const SCN={
    raid:{label:'Raid (baseline)',opt:'4 ballistic · 3 jets · 14 drones',note:'Small mixed raid.',redL:'moderate',
      atk:{fail:.12,open:.3,ewF:1},red:RED0,hide:.5,off:0,dz:{bm:4,ac:3,dr:14},ref:{}},
    mass:{label:'Saturation (baseline)',opt:'10 ballistic · 5 jets · 40 drones',note:'Two and a half times the raid.',redL:'moderate',
      atk:{fail:.12,open:.3,ewF:1},red:RED0,hide:.5,off:0,dz:{bm:10,ac:5,dr:40},ref:{}},
    ru:{label:'Russia → Ukraine pattern',opt:'120 drones · 8 cruise · 5 ballistic',redL:'dense S-400 / Pantsir and heavy jamming',
      note:'About a fifth of the 13–14 May 2026 night: drone waves for ~20 min, then cruise, Iskander-M and Kinzhal land together. 37% of drones are decoys.',
      atk:{fail:.05,open:.1,ewF:.5},red:{bm:.45,cm:.65,dr:.85,gb:.5,arm:.35,rkt:.3},hide:.5,off:10,dz:{bm:6,ac:3,dr:24},skip:['ac'],
      ref:{bm:'13–14 May 2026: 12 of 18 Iskander-M, 0 of 3 Kinzhal · Jun 2026: 40%',cm:'13–14 May 2026: 29 of 35 (83%)',dr:'13–14 May 2026: 1,362 of 1,567 (87%) · Jul 2026: 88%',
        perBM:'Ukraine 2026: 1 (too few Patriots)',sting:'Ukraine 2026: about a third of all Shahed kills',strike:'Ukrainian long-range drones vs Russia: 10–12% hit (Ukrainian sources, Jun 2026)'}},
    ua:{label:'Ukraine → Russia pattern',opt:'56 AI drones · 14 ATACMS / GMLRS · 10 FPVs',redL:'strong: Patriot-class SAMs and interceptor drones',
      note:'Drones steer by camera, so jamming barely works. ATACMS hit the Tier 2–3 batteries, GMLRS the Pinaka battery, FPVs launch from trucks (Spiderweb).',
      atk:{fail:.05,open:.05,ewF:.05},red:{bm:.4,cm:.82,dr:.88,gb:.15,arm:.3,rkt:.1},hide:.6,off:8,dz:{bm:6,ac:3,dr:24},skip:['cm','ac'],
      ref:{bm:'ATACMS: Russia claimed 7 of 8 at Khalino, ≥2 hit · Oct 2023: ~14 helicopters destroyed',dr:'Russia claims 389–992 drones downed a day (2026); unverifiable',
        fpv:'Spiderweb, 1 Jun 2025: none reported stopped; up to 41 aircraft hit (Ukrainian claim)',strike:'Ukraine stopped 82–90% of Russian drones and missiles, Jan–Mar 2026'}},
    ir:{label:'Iran → Gulf & US bases pattern',opt:'24 ballistic · 30 Shaheds · 4 cruise',redL:'weak after SEAD; launchers sheltered in tunnels',
      note:'Three ballistic waves from missile cities, half with cluster warheads that open near 10 km. Four Shaheds hunt the BMR radar.',
      atk:{fail:.2,open:.35,ewF:1},red:{bm:.05,cm:.2,dr:.35,gb:.1,arm:.1,rkt:.05},hide:0,tunnel:1,off:4,dz:{bm:6,ac:3,dr:24},skip:['ac'],
      ref:{bm:'UAE Mar 2026: 172 of 186 (92%) · Al Udeid Jun 2025: 18 of 19 · Israel Oct 2024: ~79%',dr:'UAE Mar 2026: 755 of 812 (93%)',open:'Israel Jun 2025: about 45% left alone',
        fail:'Iran Apr 2024: about half; lower since',deg:'Mar 2026: THAAD radar destroyed in Jordan; ≥10 radar strikes in 7 countries',
        strike:'Missile cities 2026: 77% of 107 portals hit, many reopened; launches −86% in 4 days'}},
    us:{label:'US–Israel → Iran pattern',opt:'9 jets · 3 MQ-9 · 24 missiles · 18 drones · 8 decoys',redL:'very strong: Arrow, THAAD, Patriot, Iron Dome class',
      note:'Drones launched inside the defences and anti-radiation missiles hit the batteries first, decoys draw fire, then stealth jets, air-launched ballistic missiles, Tomahawks, MQ-9s and LUCAS drones.',
      atk:{fail:.03,open:.02,ewF:.6},red:{bm:.85,cm:.95,dr:.97,gb:.6,arm:.6,rkt:.85},hide:.5,off:6,dz:{bm:6,ac:3,dr:24},
      ref:{ac:'Iran 2025–26: no Israeli jet lost · 1 US F-15E shot down · 24 MQ-9 lost by May 2026',bm:'Israeli air-launched ballistic missiles hit S-300 radars, Oct 2024; none reported stopped',
        cm:'Midnight Hammer, Jun 2025: no shots fired at the strike package',fpv:'Rising Lion, Jun 2025: drones launched inside Iran hit SAM and missile launchers',deg:'Rising Lion: >70 Iranian SAM batteries destroyed in 6 days (IDF)',dr:'Israel Jun 2025: 99% of ~1,000 Iranian drones',
        strike:'Israel Jun 2025: 86% of Iranian ballistic missiles stopped'}}
  };
  // ---- strike weapons: cep in metres (claimed), jam = CEP multiplier when satellite navigation is denied, cls/ev = how the enemy's defence sees it (ev < 1: harder to stop)
  const SW={
    rudram:{n:'Rudram',cep:5,src:'assumed',jam:4,rel:.9,cls:'arm',ev:1,wf:.8,c:COL.cr},
    pinaka:{n:'Guided Pinaka',cep:30,src:'published: tens of m',jam:4,rel:.95,cls:'rkt',ev:1,wf:.8,c:COL.or},
    shell:{n:'155 mm (unguided)',cep:120,src:'typical at 35 km',jam:1,rel:1,cls:'rkt',ev:0,wf:.6,c:COL.sl},
    pralay:{n:'Pralay',cep:10,src:'published: <10 m',jam:1.5,rel:.9,cls:'bm',ev:.8,wf:1.3,hard:1,c:COL.cr},
    brahmos:{n:'BrahMos',cep:5,src:'published: 1 m',jam:1.5,rel:.92,cls:'cm',ev:.2,wf:1,hard:1,c:COL.ye},
    agnip:{n:'Agni-P',cep:10,src:'assumed',jam:1.5,rel:.9,cls:'bm',ev:.6,wf:1.5,hard:1,c:COL.pu},
    lrlacm:{n:'LRLACM',cep:5,src:'assumed',jam:2,rel:.9,cls:'cm',ev:1,wf:1,c:COL.gr},
    shesh:{n:'Sheshnaag-150',cep:10,src:'assumed',jam:4,rel:.9,cls:'dr',ev:1,wf:.5,c:COL.gr},
    saaw:{n:'SAAW',cep:7,src:'published: <7 m',jam:3,rel:.95,cls:'gb',ev:1,wf:.6,c:COL.cy}
  };
  // strike priority (player choice): which targets the heavy weapons go to
  const PRI={
    bal:{label:'Balanced',pralay:['telB','telB'],brahmos:['c2','c2'],agnip:'telA',lrlacm:['airbase','airbase'],shesh:['telA','telB','c2','airbase','drone','radar','telA','airbase','telB','airbase']},
    launch:{label:'Launchers first',pralay:['telB','telA'],brahmos:['telA','telB'],agnip:'telA',lrlacm:['telB','telA'],shesh:['telA','telB','telA','telB','drone','radar','telA','telB','drone','airbase']},
    c2:{label:'Command first',pralay:['c2','telB'],brahmos:['c2','c2'],agnip:'c2',lrlacm:['radar','airbase'],shesh:['c2','radar','telA','airbase','drone','radar','telB','airbase','c2','drone']},
    air:{label:'Air power first',pralay:['airbase','radar'],brahmos:['airbase','airbase'],agnip:'airbase',lrlacm:['airbase','airbase'],shesh:['airbase','airbase','radar','airbase','drone','radar','telA','airbase','telB','airbase']}
  };
  const REF0={bm:'Israel Jun 2025: 85–86% · Ukraine Jun 2026: 40%',cm:'Ukraine 2025–26: about 80–89%',dr:'Ukraine May 2026: 91.7% · Israel Jun 2025: 99%',
    ac:'May 2025: IAF says S-400 and fighters downed 5 fighters + 1 large aircraft (claim)',open:'Israel Jun 2025: 258 of 574, about 45%',fail:'Iran Apr 2024: about half',
    perBM:'Doctrine: 2 or more · Ukraine 2026: 1',sting:'Ukraine: above 60% on average',strike:'No public benchmark — see the CEP table'};
  const REF=[['bm','Ballistic missiles stopped (of those engaged)'],['cm','Cruise missiles, ARMs and glide bombs stopped'],['dr','Drones stopped (shot down or jammed)'],['fpv','Covert drones stopped'],
    ['ac','Aircraft and UCAVs shot down'],['open','Ballistic missiles left alone (open ground)'],['fail','Attacker missiles that fail on their own'],['perBM','Interceptors fired per ballistic target'],
    ['sting','Interceptor-drone single-shot success'],['deg','Indian batteries and radars hit'],['strike','Counter-strike weapons effective on target']];
  const HIST=[
    ['May 2023','RU','Russia → Kyiv','6 Kinzhal · 9 Kalibr · 3 Iskander','Ukraine: all 18 (claim)','A Patriot launcher damaged'],
    ['Apr 2024','IR','Iran → Israel','~120 BM · 30+ cruise · ~170 drones','IDF: 99%; about half the BMs failed on their own','5–9 BMs hit two airbases'],
    ['Oct 2024','IR','Iran → Israel','~180 BM','~79% (estimate)','≥33 craters at Nevatim'],
    ['May 2025','—','Pakistan → India','300–400 drones on 8 May; 800–1,000 in 4 days','India: every armed drone stopped (claim)','Most drones were unarmed probes'],
    ['Mar–Jun 2025','—','Houthis → Israel','~48 BM','IDF: >95%','1 hit Ben Gurion airport (interceptor failed)'],
    ['Jun 2025','UA','Ukraine → Russia (Spiderweb)','117 FPVs from trucks','None reported','Up to 41 aircraft hit (claim)'],
    ['Jun 2025','US','Israel → Iran (Rising Lion)','~200 jets, 330+ munitions on night 1','No Israeli jet lost','>70 SAM batteries destroyed'],
    ['Jun 2025','IR','Iran → Israel (12 days)','525–574 BM · 1,000+ drones','BM ~86% · drones 99%','~50–60 BMs hit'],
    ['Jun 2025','IR','Iran → Al Udeid','19 BM','18','1'],
    ['Jun 2025','US','US → Iran (Midnight Hammer)','7 B-2s, 14 GBU-57, 2 dozen+ Tomahawks','No shots fired at the package','3 nuclear sites hit'],
    ['Dec 2025','RU','Russia → Ukraine','653 drones · 51 missiles','585 drones · 30 missiles','Hits at 29 locations'],
    ['Feb–Mar 2026','IR','Iran → UAE (first days)','186 BM · 812 drones','172 BM (92%) · 755 drones (93%)','1 BM landed · 57 drones fell'],
    ['Feb–Apr 2026','IR','Iran → Israel','~650 BM, half cluster','IDF ~92%; later reports ~65%','≥16 unitary + ~50 cluster hits'],
    ['Feb–May 2026','US','US → Iran (Epic Fury)','~2,000 munitions in 100 h','1 F-15E shot down · 24 MQ-9 lost','~2,000 targets struck'],
    ['May 2026','RU','Russia → Ukraine (record)','1,567 drones · 56 missiles','87% drones · 29/35 cruise · 12/18 BM · 0/3 Kinzhal','~50 drone hits'],
    ['Jun 2026','UA','Ukraine → Russia','Russia claims 992 drones downed in a day','Unverifiable','Ukraine says 10–12% hit']
  ];
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const rngF=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  let cv,cx,raf=null,last=0,speed=1,paused=false,focus=1,seed=11,stars=[],S=null,mcRes=null,mcBusy=false,uiT=0,pickT=0,hud={r:0,b:0};
  let ROE={1:'free',2:'free',3:'free',4:'free',5:'free'},VIEW='auto',fz=1,mob=false,camK=1,camY0=0;const cam={x0:0,x1:1000};
  // ---- game-layer hooks: presentation only, they never change the model or its random draws ----
  let fill=false;const view={x0:0,x1:1000},TOP=30,TOP_SHORT=80,PACE=.5,fxL=new Set(); // TOP: world y kept in view (short screens trim the empty top of space). PACE: sim seconds per real second at 1× (0.5 = room to follow and react)
  const fx=(k,d)=>{if(!S||S.quiet||!fxL.size)return;for(const f of fxL){try{f(k,d)}catch(e){console.error(e)}}};

  // ---- flight paths (x in px, altitude in km) ----
  const bal=(x0,x1,ap)=>u=>[x0+(x1-x0)*u,ap*4*u*(1-u)];
  const lvl=(x0,x1,a0,a1,wig=0)=>u=>[x0+(x1-x0)*u,a0+(a1-a0)*u+wig*Math.sin(u*40+x0)];
  const dive=(x0,x1,a0)=>u=>[x0+(x1-x0)*u,a0*Math.pow(1-u,2.2)+.15];
  const outback=(xt,a)=>u=>u<.55?[xt*(u/.55),a]:[xt-xt*((u-.55)/.45),a+1.5*Math.sin((u-.55)*7)];
  const hilo=(x0,x1,a)=>u=>[x0+(x1-x0)*u,u<.12?a*u/.12:u<.8?a:a*(1-(u-.8)/.2)];
  const quasi=(x0,x1,ap)=>u=>[x0+(x1-x0)*u,ap*Math.pow(Math.sin(Math.PI*Math.min(1,u*1.08)),.7)*(u>.8?.6+2*(1-u):1)];
  const skip=(x0,x1)=>u=>[x0+(x1-x0)*u,u<.2?90*u/.2:45+45*Math.exp(-3*(u-.2))*Math.abs(Math.cos((u-.2)*9))];
  const qbp=(x0,x1,ap,a0=0)=>u=>[x0+(x1-x0)*u,a0*Math.pow(1-u,4)+ap*Math.pow(Math.sin(Math.PI*Math.min(u,1)),.55)*(u>.7?1-.35*(u-.7)/.3:1)];
  const loft=(x0,x1,a0,ap)=>u=>[x0+(x1-x0)*u,u<.4?a0+(ap-a0)*Math.sin(u/.4*Math.PI/2):ap*Math.pow((1-u)/.6,1.6)];
  const low=(x0,x1,a0=0)=>u=>[x0+(x1-x0)*u,(a0&&u<.3?.09+(a0-.09)*Math.pow(1-u/.3,2):.09-.03*u)+.015*Math.sin(u*40+x0)];

  function newState(o,quiet){
    const P=POSTURE[o.posture]||POSTURE.full,Z=SCN[o.size]||SCN.raid,A=ASSET[o.asset]||ASSET.city;AX=A.ax;L=A.L;
    const dens={bmd:+o.bmd||A.dens.bmd,sam:+o.sam||A.dens.sam,cuas:+o.cuas||A.dens.cuas},salvo=o.doc==='2'?{ad2:2,ad1:2}:o.doc==='1'?{}:P.salvo;
    const s={o,P,Z,A,quiet,dens,salvo,aew:o.aew!==false,T:0,threats:[],shots:[],blue:[],fx:[],events:[],flash:[],locks:[],sites:{},mag:{},cap:{},ch:{},busy:{},empty:{},deg:{},pinLoss:0,trucks:[],
      fgt:[],capUsed:0,emcon:0,emconUses:2,ewSurge:0,ewUsed:0,early:0,jets:A===ASSET.base?16:0,dmg:{hits:0,crit:0,jets:0,craters:0},
      stage:-1,autoTier:0,done:false,summary:false,running:false,ids:{},ph:{plot:40.4+Z.off,strike:46+Z.off,ret:66+Z.off,end:84+Z.off},
      st:{cls:{},tier:{1:{s:0,k:0},2:{s:0,k:0},3:{s:0,k:0},4:{s:0,k:0},5:{s:0,k:0},C:{s:0,k:0}},bmShots:0,bmEng:0,stingS:0,stingK:0,fpv:{n:0,stop:0},k:{},strike:{n:0,fail:0,shot:0,arr:0,eff:0},passed:0}};
    s.endT=s.ph.end;
    ROWS.forEach(k=>s.st.cls[k]={n:0,fail:0,skip:0,ew:0,kill:0,leak:0});
    WPN.forEach(w=>{const d=dens[w.g]||1;s.cap[w.id]=s.mag[w.id]=w.inf?Infinity:Math.max(1,Math.round(P.mag[w.id]*d));s.ch[w.id]=Math.max(1,Math.round(w.ch*(w.inf?Math.min(d,2):d)));s.busy[w.id]=0});
    for(const k in E0){const e={...E0[k]};if(Z.tunnel&&e.mobile){e.tunnel=1;e.label=k==='telA'?'MISSILE CITY A':'MISSILE CITY B';e.sh=k==='telA'?'CITY A':'CITY B';e.note='tunnel portals';e.lr=15}
      s.sites[k]={...e,hits:0,state:'intact',bda:false,impacts:[],lost:0,displaced:false}}
    s.rng=rngF(o.seed*7919+13);return s;
  }
  const NAME={bm:'ballistic missile',qb:'quasi-ballistic missile',cm:'air-launched cruise missile',lcm:'low-flying cruise missile',arm:'anti-radiation missile',gb:'glide bomb',dr:'attack drone',jdr:'jet drone',fpv:'covert drone',
    decoy:'decoy drone',mald:'air-launched decoy',ac:'strike aircraft',st:'stealth jet',ucav:'MQ-9-class UCAV',sat:'recon satellite'};
  const ID={bm:'BM',qb:'BM',cm:'CM',lcm:'CM',arm:'ARM',gb:'GB',dr:'D',jdr:'J',fpv:'F',decoy:'D',mald:'X',ac:'AC',st:'AC',ucav:'UAV',sat:'SAT'};
  function spawn(kind,t0,dur,f,x={}){
    const r=ROW[kind],p=ID[kind];S.ids[p]=(S.ids[p]||0)+1;
    const th={kind,row:r,id:p+S.ids[p],t0,dur,f,state:'pending',trail:[],tried:{},eng:null,seen:t0,vx:vmax(f)/dur,...x};
    S.st.cls[r].n++;(S.st.k[kind]=S.st.k[kind]||{n:0,kill:0,ew:0,leak:0,fail:0,skip:0}).n++;if(kind==='fpv')S.st.fpv.n++;S.threats.push(th);return th;
  }
  const vmax=f=>{let m=0,p=f(0)[0];for(let i=1;i<=20;i++){const q=f(i/20)[0];m=Math.max(m,Math.abs(q-p)*20);p=q}return m};
  // an asset nearer the border means shorter flights: the attacker launches later and the weapon still lands at the planned time
  const fit=(t0,dur,x0,x1)=>{const d=x1-x0,r=d>40?d/(d+760-AX):1;return[t0+dur*(1-r),dur*r,r]};
  const aimX=()=>AX+(S.rng()-.42)*S.A.spread;
  const openX=()=>AX+(S.rng()<.5?-1:1)*(S.A.spread*.9+40+S.rng()*50);
  const pOpen=()=>Math.min(.8,S.Z.atk.open*S.A.openF);
  function spawnBM(i,t0,u0=0,o={}){
    const Z=S.Z,mr=o.mr!=null?o.mr:i%2===0,x0=mr?95:215,open=S.rng()<pOpen(),x1=open?openX():aimX(),[ta,da,r]=fit(t0,mr?21:15,x0,x1),ap=(mr?520+S.rng()*120:130+S.rng()*40)*r;
    return spawn('bm',ta-da*u0,da,bal(x0,x1,ap),{label:mr?'MRBM':'SRBM',open,failAt:S.rng()<Z.atk.fail?.08+S.rng()*.25:0,site:mr?'telA':'telB',cl:o.cl||0});
  }
  function spawnQB(x0,t0,o){
    const t=o.tgtL,open=!t&&!o.noOpen&&S.rng()<pOpen(),x1=t?L[t][0]+(S.rng()-.5)*8:open?openX():aimX(),[ta,da,r]=fit(t0,o.dur,x0,x1);
    return spawn('qb',ta,da,qbp(x0,x1,o.ap*(.9+S.rng()*.2)*Math.sqrt(r),o.a0||0),{label:o.label,man:o.man||1,tgtL:t,open,cl:o.cl||0,failAt:S.rng()<S.Z.atk.fail?.1+S.rng()*.3:0});
  }
  function spawnCM(x0,t0,u0=0){const x1=aimX(),[ta,da]=fit(t0,14,x0,x1);return spawn('cm',ta-da*u0,da,dive(x0,x1,11),{label:'ALCM'})}
  function spawnGB(x0,t0,u0=0,o={}){const x1=aimX(),[ta,da]=fit(t0,o.dur||13,x0,x1);return spawn('gb',ta-da*u0,da,lvl(x0,x1,o.alt||11,.1),{label:o.label||'GLIDE BOMB'})}
  function spawnLCM(x0,t0,o={}){const x1=aimX(),[ta,da]=fit(t0,o.dur||22,x0,x1);return spawn('lcm',ta,da,low(x0,x1,o.a0||0),{label:o.label||'CRUISE',man:o.man||1})}
  function spawnARM(x0,a0,t0,t){const x1=L[t][0],[ta,da]=fit(t0,9,x0,x1);return spawn('arm',ta,da,loft(x0,x1,a0,22),{label:'ARM',tgtL:t})}
  function spawnMALD(x0,a0,t0){const x1=AX-60+S.rng()*90,[ta,da]=fit(t0,15,x0,x1);return spawn('mald',ta,da,lvl(x0,x1,a0,5),{label:'MALD'})}
  function spawnDR(i,t0,decoy,u0=0,o={}){
    const x1=o.tgtL?L[o.tgtL][0]:aimX(),[ta,da]=fit(t0,26,325,x1);
    return spawn(decoy?'decoy':'dr',ta-da*u0,da,lvl(325,x1,.7+S.rng()*1.8,.3,.25),{label:decoy?'DECOY':(o.label||'OWA DRONE'),ewAt:.5+S.rng()*.12,ewF:o.ewF??S.Z.atk.ewF,tgtL:o.tgtL});
  }
  function spawnJDR(t0){const x1=aimX(),[ta,da]=fit(t0,13,325,x1);return spawn('jdr',ta,da,lvl(325,x1,1.5+S.rng()*1.5,.3,.1),{label:'GERAN-3',ewAt:.55,ewF:S.Z.atk.ewF})}
  function spawnFPV(x0,x1,t0,o={}){return spawn('fpv',t0,3.5,lvl(x0,x1,.15,.03),{label:o.label||'COVERT FPV',ewAt:.35,ewF:o.ewF??.5,seen:t0+.9,tgtL:o.tgtL})}
  function spawnAC(kind,t0,o){return spawn(kind,t0,o.dur,outback(o.xt,o.alt),{label:o.label,rel:o.rel,relU:o.relU||.52})}
  const ev=(t,fn,tl)=>S.events.push({t,fn,tl});
  const flash=(site,d=4)=>S.flash.push({site,until:S.T+d});
  const relALCM=(th,T)=>{for(let i=0;i<2;i++)spawnCM(th.x,T+i*.35);spawnGB(th.x,T+.5);log(`${th.id} releases 2 cruise missiles and a glide bomb at stand-off range`,'#fff')};

  // ---- attack patterns (full salvo) ----
  const PLAN={
    raid:Z=>base(Z.dz),mass:Z=>base(Z.dz),
    ru:Z=>{
      ev(.3,()=>{setStage(0);log('Russia pattern: drone waves first, then cruise and ballistic missiles timed to land together','#fff')});
      ev(.8,()=>{flash('drone',3);log('ISTAR: first drone wave launched',COL.ye)});
      const n=114,dec=new Set();while(dec.size<44)dec.add(Math.floor(S.rng()*n));
      for(let i=0;i<n;i++)spawnDR(i,[0,7.5,15][i%3]+S.rng()*5.5,dec.has(i),0,{label:'GERAN-2'});
      ev(8,()=>log('ISTAR: second wave — 37% of these drones are decoys',COL.ye));
      ev(22.4,()=>log('AEW&C: 8 cruise missiles at 50 m, routed around the radars',COL.ye));
      for(let i=0;i<8;i++)spawnLCM(40,22.2+i*.28,{dur:22.5,label:'KH-101'});
      ev(27.6,()=>log('Jet drones (Geran-3) inbound at 350 km/h',COL.ye));
      for(let i=0;i<6;i++)spawnJDR(27.5+i*.45);
      ev(33.1,()=>{flash('telB');log('SPACE: Iskander-M / KN-23 launches',COL.ye)});
      for(let i=0;i<4;i++)spawnQB(215,33.2+i*.4,{ap:48,dur:12.5,label:'ISKANDER-M',man:.8});
      ev(39.7,()=>log('MiG-31K: Kinzhal released',COL.ye));
      spawnQB(30,39.8,{ap:36,a0:15,dur:6.4,label:'KINZHAL',man:.25,noOpen:1});
    },
    ua:Z=>{
      ev(.3,()=>{setStage(0);log('Ukraine pattern: camera-guided drones that ignore jamming, ATACMS on the SAM batteries, GMLRS on the guns, FPVs from trucks','#fff')});
      ev(.8,()=>{flash('drone',3);log('ISTAR: long-range drone swarm — no satellite signal to jam',COL.ye)});
      const n=56,dec=new Set();while(dec.size<8)dec.add(Math.floor(S.rng()*n));
      for(let i=0;i<n;i++)spawnDR(i,i*(16/n)+S.rng()*.6,dec.has(i),0,{label:'AI DRONE'});
      ev(29.8,()=>{flash('fwd',3);log('SPACE: HIMARS launches — ATACMS toward the Tier 2 and Tier 3 batteries',COL.ye)});
      ['kusha','kusha','kusha','akash','akash','akash'].forEach((t,i)=>spawnQB(300,30+i*.3,{ap:45,dur:9,label:'ATACMS',man:.9,tgtL:t,cl:1}));
      ev(33,()=>log('GMLRS rockets toward the Pinaka battery',COL.ye));
      for(let i=0;i<8;i++)spawnQB(345,33.2+i*.15,{ap:20,dur:5,label:'GMLRS',man:.6,tgtL:'pinaka'});
      ev(40.2,()=>log('ALERT: drones launched from trucks inside the defended area',COL.cr));
      S.trucks.push({x:AX+48,t:40.2},{x:AX+72,t:40.2});
      for(let i=0;i<10;i++)spawnFPV(i%2?AX+72:AX+48,aimX(),40.3+i*.12,{ewF:.3});
    },
    ir:Z=>{
      ev(.3,()=>{setStage(0);log('Iran pattern: Shaheds first, then three ballistic waves from the missile cities, half with cluster warheads','#fff')});
      ev(.8,()=>{flash('drone',3);log('ISTAR: Shahed-136 launches — four are heading for the BMR',COL.ye)});
      for(let i=0;i<30;i++)spawnDR(i,i*(7/30),false,0,{label:'SHAHED-136',tgtL:i%8===3?'bmr':null});
      for(let i=0;i<4;i++)spawnLCM(120,8+i*.4,{dur:22,label:'PAVEH'});
      [8,14,20].forEach((tw,w)=>{ev(tw+.3,()=>{flash('telA');flash('telB');log(`SPACE: ballistic wave ${w+1} leaves the missile-city portals`,COL.ye)});
        for(let j=0;j<8;j++)spawnBM(w*8+j,tw+j*.25,0,{mr:j%3!==2,cl:j%2})});
    },
    us:Z=>{
      ev(.2,()=>{setStage(0);log('US–Israel pattern: blind the shield, draw its fire with decoys, then strike from stand-off range','#fff')});
      ev(.4,()=>log('ALERT: drones launched from inside the defended area at the SAM launchers',COL.cr));
      S.trucks.push({x:AX-55,t:.4},{x:AX-15,t:.4});
      ['akash','akash','akash','qrsam','qrsam','qrsam'].forEach((t,i)=>spawnFPV(i<3?AX-55:AX-15,L[t][0]+(S.rng()-.5)*6,.5+i*.18,{tgtL:t,ewF:.3,label:'COVERT DRONE'}));
      ev(1,()=>log('AEW&C: 6 Tomahawks at 50 m from the sea',COL.ye));
      for(let i=0;i<6;i++)spawnLCM(40,1+i*.35,{dur:24,label:'TOMAHAWK'});
      for(let i=0;i<2;i++)spawnAC('ac',3+i*.8,{xt:355-i*8,alt:11,dur:24,label:'SEAD JET',rel:(th,T)=>{(i?['bmr','qrsam']:['kusha','akash']).forEach((t,j)=>spawnARM(th.x,th.alt,T+j*.3,t));
        for(let j=0;j<4;j++)spawnMALD(th.x,th.alt,T+.2+j*.25);log(`${th.id}: 2 anti-radiation missiles and 4 MALD decoys`,'#fff')}});
      for(let i=0;i<3;i++)spawnAC('ucav',4+i,{xt:600-i*20,alt:7.5,dur:32,label:'MQ-9',relU:.5,rel:(th,T)=>{for(let j=0;j<2;j++)spawnGB(th.x,T+j*.3,0,{alt:th.alt,dur:9,label:'GBU-38'});log(`${th.id} drops 2 guided bombs`,'#fff')}});
      for(let i=0;i<4;i++)spawnAC('st',8+i*.9,{xt:430-i*6,alt:12,dur:22,label:'F-35 STEALTH',relU:.5,rel:(th,T)=>{for(let j=0;j<2;j++)spawnLCM(th.x,T+j*.3,{dur:14,label:'JASSM-ER',man:.6,a0:th.alt});log(`${th.id}: 2 JASSM-ER released`,'#fff')}});
      ev(9.6,()=>log('AEW&C: stealth tracks fade in and out; F-15Is holding at stand-off range',COL.ye));
      for(let i=0;i<3;i++)spawnAC('ac',9.5+i*.7,{xt:345,alt:11,dur:24,label:'F-15I',rel:(th,T)=>{for(let j=0;j<2;j++)spawnQB(th.x,T+j*.3,{ap:65,a0:th.alt,dur:10,label:'ALBM',man:.7});log(`${th.id}: 2 air-launched ballistic missiles`,'#fff')}});
      for(let i=0;i<12;i++)spawnDR(i,10+i*.45,false,0,{label:'LUCAS'});
    }
  };
  function base(z){
    for(let i=0;i<z.bm;i++)spawnBM(i,1+i*(6/z.bm));
    for(let i=0;i<z.ac;i++)spawnAC('ac',6+i*(3/z.ac),{xt:360-i*9,alt:11,dur:24,label:'STRIKE A/C',rel:relALCM});
    const nd=Math.round(z.dr*.3),dec=new Set();while(dec.size<nd)dec.add(Math.floor(S.rng()*z.dr));
    for(let i=0;i<z.dr;i++)spawnDR(i,9+i*(4.9/z.dr),dec.has(i));
    ev(.3,()=>{setStage(0);log(`Hostile salvo: ${z.bm} ballistic missiles, ${z.ac} strike aircraft, ${z.dr} drones (${nd} decoys)`,'#fff')});
    ev(1.3,()=>{flash('telA');log('SPACE: IR early-warning satellite sees MRBM launches',COL.ye)});
    ev(3.4,()=>log('BMR: impact points predicted — missiles heading for open ground are left alone',COL.ye));
    ev(4.4,()=>flash('telB'));
    ev(6.5,()=>log(`AEW&C: ${z.ac} fast movers inbound at 11 km`,COL.ye));
    ev(9.3,()=>{flash('drone',3);log('ISTAR: drone swarm launched',COL.ye)});
  }
  // the decision timeline (tl) can be pulled forward by STRIKE NOW
  function timeline(P){
    ev(P.plot,()=>{setStage(1);log('MONITOR: tracks fused and launch points back-plotted',COL.ye)},1);
    Object.keys(E0).forEach((k,i)=>ev(P.plot+.6+i*.55,()=>{if(!S.locks.includes(k))S.locks.push(k);log('Target fixed — '+S.sites[k].label,COL.ye)},1));
    ev(P.strike-.7,()=>{log('RELEASE AUTHORITY: human decision — conventional counter-strike approved','#fff');buildStrike()},1);
    tail(P);
  }
  function tail(P){
    ev(P.strike,()=>{setStage(2);log('STRIKE: SEAD first, then the fixed targets',COL.cr)},1);
    ev(P.ret,()=>{setStage(3);log('RETURN: damage assessment',COL.gr)},1);
    ev(P.ret+1,()=>log('SPACE: hyperspectral pass over the strike area',COL.gr),1);
    ev(P.end-2,()=>showSummary(),1);
  }
  function build(){
    const o=S.o,Z=S.Z;
    if(o.mode==='full'){
      spawn('sat',0,44,lvl(430,1010,300,300),{label:'RECON SAT'});
      (PLAN[o.size]||PLAN.raid)(Z);timeline(S.ph);
    }else{
      const n=o.tier,z=Z.dz;S.only=n;
      if(n===1){for(let i=0;i<z.bm;i++)spawnBM(i,1+i*.8,.3);spawn('sat',-3,44,lvl(430,1010,300,300),{label:'RECON SAT'})}
      if(n===2){for(let i=0;i<z.ac;i++)spawnAC('ac',1+i*.9-24*.3,{xt:360-i*9,alt:11,dur:24,label:'STRIKE A/C'});for(let i=0;i<3;i++)spawnCM(320,2+i*.7)}
      if(n===3){for(let i=0;i<6;i++)spawnCM(320,1+i*.6,.22);for(let i=0;i<3;i++)spawnGB(320,1.4+i*.7,.2)}
      if(n===4){for(let i=0;i<4;i++)spawnCM(320,1+i*.6,.55);for(let i=0;i<2;i++)spawnGB(320,1.5+i*.7,.56);for(let i=0;i<8;i++)spawnDR(i,1+i*.45,false,.58)}
      if(n===5){for(let i=0;i<z.dr;i++)spawnDR(i,1+i*(4.9/z.dr),i%4===3,.52);for(let i=0;i<2;i++)spawnCM(320,3+i,.78)}
      S.endT=Math.max(...S.threats.filter(t=>t.kind!=='sat').map(t=>t.t0+t.dur))+2.5;
      ev(.2,()=>{setStage(0);log(`TIER ${n} DRILL — only this tier fires; anything it misses is passed inward`,TC[n])});
      ev(S.endT-.4,()=>showSummary());
    }
    S.events.sort((a,b)=>a.t-b.t);
  }
  function buildStrike(){
    const t=S.ph.strike,Z=S.Z,pr=PRI[S.o.pri]||PRI.bal,ab=S.A===ASSET.base,add=b=>S.blue.push({state:'pending',trail:[],...b}),lab=k=>S.sites[k].label.toLowerCase();
    ['telA','telB'].forEach(k=>{const s=S.sites[k];s.displaced=!s.tunnel&&S.rng()<Z.hide*(S.early?.3:1)});
    const sx=ab?AX:1010,runway=!(ab&&S.dmg.craters>=3);
    if(runway){
      add({label:'Su-30MKI',kind:'ac',t0:t,dur:13,f:u=>u<.36?[sx-(sx-560)*(u/.36),10.5]:[560+(sx-560)*((u-.36)/.64),10.5+2*Math.sin((u-.36)*5)],col:COL.cy,lbl:1,endLog:'Su-30MKI recovered',startLog:ab?'Su-30MKI takes off from the defended airbase':null});
      [0,.4].forEach(d=>add({label:'Rudram',wp:'rudram',kind:'msl',t0:t+4.6+d,dur:3.3,f:u=>[572+(275-572)*u,10.5+26*Math.sin(Math.PI*u)*(1-u*.3)-10.5*u*u],target:'radar',lbl:!d,startLog:d?null:'Su-30MKI: Rudram anti-radiation missiles (SEAD)'}));
    }else log('RUNWAY CLOSED: the Su-30 SEAD sortie and Ghatak are scrubbed — no Rudram, no SAAW',COL.cr);
    const np=Math.max(0,6-2*S.pinLoss),px=L.pinaka[0];
    if(np<6)log(np?`Pinaka battery lost ${6-np} launchers to enemy rockets — ${np} rockets left in the salvo`:'Pinaka battery knocked out by enemy rockets — no rocket salvo',COL.or);
    for(let i=0;i<np;i++)add({label:'Pinaka',wp:'pinaka',kind:'rkt',t0:t+.6+i*.25,dur:4,f:bal(px,318+i*4,26),target:'drone',lbl:!i,tag:'PINAKA ×'+np,startLog:i?null:'Pinaka battery: guided salvo on the drone launch site'});
    for(let i=0;i<12;i++)add({label:'155 mm',wp:'shell',kind:'shell',t0:t+1.2+i*.3,dur:3,f:bal(px+6,350+(i%4)*5,11),target:'fwd',lbl:!i,tag:'155 mm ×12',startLog:i?null:'ATAGS: unguided counter-battery fire (12 rounds)'});
    pr.pralay.forEach((k,j)=>add({label:'Pralay',wp:'pralay',kind:'msl',t0:t+1.6+j*.5,dur:5,f:quasi(452,E0[k].x+j*6,44),target:k,lbl:!j,startLog:j?null:`Pralay from the missile city → ${lab(k)}`}));
    pr.brahmos.forEach((k,j)=>add({label:'BrahMos',wp:'brahmos',kind:'msl',t0:t+2.2+j*.4,dur:5.6,f:hilo(L.lacm[0],E0[k].x+j*8,14),target:k,lbl:!j,startLog:j?null:`BrahMos: supersonic hi-lo profile → ${lab(k)}`}));
    add({label:'Agni-P',wp:'agnip',kind:'msl',t0:t+2.8,dur:9,f:bal(L.silo[0],E0[pr.agnip].x,330),target:pr.agnip,lbl:1,startLog:`Agni-P from a protected silo → ${lab(pr.agnip)} (see Reality Check)`});
    pr.lrlacm.forEach((k,j)=>add({label:'LRLACM',wp:'lrlacm',kind:'cm',t0:t+3.2+j*.6,dur:13,f:lvl(L.lacm[0],E0[k].x+j*8,.4,.2,.25),target:k,lbl:!j,startLog:j?null:`LRLACM: terrain-following cruise missiles → ${lab(k)}`}));
    add({label:'LRAShM',kind:'msl',t0:t+3.6,dur:8,f:skip(520,-30),col:'#fff',lbl:1,startLog:'LRAShM: hypersonic glide toward a ship beyond the frame'});
    pr.shesh.forEach((k,i)=>add({label:'Sheshnaag',wp:'shesh',kind:'dr',t0:t+1+i*.3,dur:16.5,f:lvl(L.uas[0],E0[k].x+(i%3-1)*5,1+(i%3)*.6,.3,.3),target:k,lbl:!i,tag:'SHESHNAAG ×10',startLog:i?null:'Sheshnaag-150 swarm (10)'}));
    if(runway){
      add({label:'Ghatak',kind:'ucav',t0:t+4,dur:28,f:u=>u<.36?[sx-(sx-70)*(u/.36),9]:[70+(sx-70)*((u-.36)/.64),9],col:COL.cy,lbl:1,startLog:'Ghatak UCAV penetrating behind the missiles',endLog:'Ghatak recovered'});
      [0,.3].forEach(d=>add({label:'SAAW',wp:'saaw',kind:'gb',t0:t+13.8+d,dur:1.8,f:u=>[78+(40+d*20-78)*u,9*(1-u*u)],target:'airbase',lbl:!d,startLog:d?null:'Ghatak: SAAW glide bombs on the runway'}));
    }
    add({label:'Archer-NG',kind:'male',t0:S.ph.ret,dur:15,f:u=>u<.5?[L.uas[0]+10-(L.uas[0]-18)*(u/.5),8]:[28+(L.uas[0]-18)*((u-.5)/.5),8],col:COL.gr,lbl:1,bda:1,startLog:'Archer-NG: EO/IR and radar pass over the targets',endLog:'Archer-NG recovered'});
    S.blue.forEach(b=>{if(b.wp&&!b.col){const w=SW[b.wp];b.col=w.c;b.failAt=S.rng()<1-w.rel?.1+S.rng()*.2:0;b.adAt=.8+S.rng()*.12;
      if(S.early)b.tle=E0[b.target].mobile||['drone','fwd','radar'].includes(b.target)?30:8}});
  }

  // ---- UI hooks (silent in Monte Carlo runs) ----
  function setStage(i){S.stage=i;if(i>=1)S.autoTier=0;if(S.quiet)return;fx('stage',{i});document.querySelectorAll('#stages > div').forEach((d,j)=>{const on=j===i;d.style.borderColor=on?STAGES[j].c:'#1E293B';d.style.boxShadow=on?`0 0 12px ${STAGES[j].c}55`:'none';d.querySelector('.st-on').style.visibility=on?'visible':'hidden'})}
  function status(t,c){if(S.quiet)return;const e=document.getElementById('sim-status');e.textContent=t;e.style.color=c}
  const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  const clock=()=>'T+'+String(Math.floor(Math.max(0,S.T*CLOCK)/60)).padStart(2,'0')+':'+String(Math.floor(Math.max(0,S.T*CLOCK)%60)).padStart(2,'0');
  function log(t,c){if(S.quiet)return;const el=document.getElementById('sim-log'),d=document.createElement('div');d.innerHTML=`<span class="text-slate-500">${clock()}</span> <span style="color:${c||'#cbd5e1'}">${t}</span>`;el.appendChild(d);while(el.children.length>260)el.removeChild(el.firstChild);el.scrollTop=el.scrollHeight}
  function boom(x,y,c,r=16){if(!S.quiet)S.fx.push({x,y,c,r,t:S.T})}
  function activate(n){if(S.autoTier!==n){S.autoTier=n;if(!S.quiet){focus=n;selectTier(n,true)}}}
  const fmtAlt=a=>a<1?(a*1000).toFixed(0)+' m':a.toFixed(0)+' km';

  // share of the threat "weight" that was stopped (a ballistic missile counts 10, a drone 1); open-ground, self-failed and decoys don't count
  const WT={bm:10,qb:8,cm:5,lcm:5,arm:4,gb:3,dr:1,jdr:1.5,fpv:2};
  function defScore(s){let tot=0,got=0;for(const th of s.threats){const w=WT[th.kind];if(!w||th.open||th.selfFail||th.state==='pending')continue;tot+=w;if(th.state==='hit')got+=w}return tot?1-got/tot:1}
  const gradeD=v=>v>=.95?'A':v>=.88?'B':v>=.78?'C':v>=.65?'D':'F',gradeS=n=>n>=6?'A':n>=5?'B':n>=4?'C':n>=3?'D':'F';
  function metrics(s){
    const c=s.st.cls,d=(a,b)=>b>0?a/b:null,eng=c.bm.n-c.bm.fail-c.bm.skip;
    return{bm:d(c.bm.kill,eng),cm:d(c.cm.kill+c.cm.ew+c.gb.kill,c.cm.n+c.gb.n),dr:d(c.dr.kill+c.dr.ew,c.dr.n),fpv:d(s.st.fpv.stop,s.st.fpv.n),ac:d(c.ac.kill,c.ac.n),
      open:d(c.bm.skip,c.bm.n-c.bm.fail),fail:d(c.bm.fail,c.bm.n),perBM:d(s.st.bmShots,s.st.bmEng),sting:d(s.st.stingK,s.st.stingS),deg:Object.keys(s.deg).length+(s.pinLoss?1:0),
      strike:d(s.st.strike.eff,s.st.strike.n),leak:c.bm.leak+c.cm.leak+c.gb.leak+c.dr.leak,tgt:Object.values(s.sites).filter(x=>x.state==='destroyed'||x.state==='sealed').length,
      def:defScore(s),jets:s.dmg.jets,craters:s.dmg.craters,hits:s.dmg.hits,crit:s.dmg.crit};
  }
  // a leaker aimed at an Indian battery degrades it: first hit halves that tier's kill odds, a second leaves it nearly blind
  function leakEffect(th){
    const t=th.tgtL;if(!t)return;
    if(t==='pinaka'){S.pinLoss++;log(`  Pinaka battery hit — ${Math.min(6,2*S.pinLoss)} of 6 launchers out`,COL.or);fx('battery',{t:'pinaka'});return}
    const n=BATT[t],d=S.deg[n]||1;S.deg[n]=d>.6?.5:.2;
    log(`  TIER ${n} ${t==='bmr'?'RADAR':'BATTERY'} HIT — ${d>.6?'kill probability halved':'tier nearly blind'}`,COL.or);status(`TIER ${n} DEGRADED — ${L[t][1]} hit`,COL.or);mags();fx('battery',{t:n,blind:S.deg[n]<.3});
  }
  // what a leaker does to the defended asset itself
  function assetHit(th,x){
    if(th.tgtL||Math.abs(x-AX)>S.A.spread*.75+10)return;
    const k=th.kind,cl=th.cl;S.dmg.hits++;
    if(S.A===ASSET.base){
      const pj={bm:cl?.45:.2,qb:cl?.45:.2,cm:.3,lcm:.3,gb:.3,dr:.15,jdr:.2,fpv:.5}[k]||0,pr={bm:cl?.15:.4,qb:cl?.15:.4,cm:.2,lcm:.2,gb:.25,dr:.03,jdr:.05}[k]||0;
      if(S.rng()<pj&&S.dmg.jets<S.jets){S.dmg.jets++;log(`  Airbase: a jet destroyed on the ground (${S.dmg.jets} of ${S.jets})`,COL.cr);fx('damage',{what:'jet'})}
      if(S.rng()<pr){S.dmg.craters++;log(`  Airbase: runway cratered${S.dmg.craters===3?' — RUNWAY CLOSED':''}`,COL.cr);fx('damage',{what:S.dmg.craters===3?'runway':'crater'});if(S.dmg.craters===3){status('RUNWAY CLOSED — no fighter can take off',COL.cr);ui()}}
    }else if(S.rng()<(th.row==='dr'?.08:.3)){S.dmg.crit++;log('  City: a power, water or transport site hit',COL.cr);fx('damage',{what:'crit'})}
  }

  const disc=th=>{if(th.disc==null)th.disc=S.rng()<(th.row==='decoy'?.6:th.row==='dr'||th.row==='cm'?.12:0);return th.disc};
  function tryEngage(th){
    if(th.eng||th.open||S.T<th.seen||AX-th.x>MR[th.kind]+th.vx*5)return;
    const ws=WK[th.kind];if(!ws)return;
    const dark=S.T<S.emcon;
    for(const w of ws){
      if((S.only&&w.t!==S.only)||th.tried[w.id]||S.busy[w.id]>=S.ch[w.id])continue;
      const roe=ROE[w.t];if(roe==='hold'||(roe==='tight'&&disc(th)))continue;
      if(dark&&w.t<=4&&w.id!=='dew')continue;
      const e=w.env[th.kind],ft=e.ft||w.ft,ui=(S.T+ft-th.t0)/th.dur;
      if(ui>=1||(e.u&&(ui<e.u[0]||ui>e.u[1])))continue;
      const p=th.f(ui),a=p[1];
      if((e.a&&(a<e.a[0]||a>e.a[1]))||(th.cl&&a<14)||!inDome(w.t,p[0],a,e.R||w.R))continue;
      if(!S.aew&&w.g==='sam'&&a<1.5&&Math.abs(p[0]-AX)>90)continue;
      if(S.mag[w.id]<1){if(!S.empty[w.id]){S.empty[w.id]=1;log(`MAGAZINE EMPTY — ${w.n}. Targets pass through this layer.`,'#FF2A6D');status(`MAGAZINE EMPTY — ${w.n}`,COL.cr);mags();fx('empty',{t:w.t,w:w.n})}continue}
      if(w.keep&&!S.only&&th.row!=='bm'&&S.mag[w.id]<=S.cap[w.id]*w.keep){if(!S.held){S.held=1;log(`${w.n}: last third of the rounds held back for ballistic missiles`,TC[w.t])}continue}
      const n=Math.min(S.salvo[w.id]||1,S.mag[w.id]);S.mag[w.id]-=n;S.busy[w.id]++;th.tried[w.id]=1;
      const kind=w.id==='dew'?'beam':w.id==='gun'?'gun':w.id==='sting'?'idrone':'msl';
      const sh={th,w,n,from:[L[w.from][0],GY-4],to:[p[0],ay(a)],t0:S.T,t1:S.T+ft,kind,c:TC[w.t]};
      th.eng=sh;S.shots.push(sh);S.st.tier[w.t].s+=n;
      if(th.row==='bm'){S.st.bmShots+=n;if(!th.engaged){th.engaged=1;S.st.bmEng++}}
      if(w.id==='sting')S.st.stingS++;
      if(!S.quiet){activate(w.t);status(`TIER ${w.t} ENGAGING — ${w.n}${n>1?' ×'+n:''} → ${th.label} ${th.id}`,TC[w.t]);log(`T${w.t} ${w.n}${n>1?' ×'+n:''} → ${th.label} ${th.id}`,TC[w.t]);score();mags();fx('launch',{t:w.t,w:w.n,n,kind,row:th.row,id:th.id,x:sh.from[0],tx:sh.to[0]})}
      return;
    }
  }
  // fighters: climb out, patrol west of the asset, shoot at the most advanced eligible track, return when out of time or missiles
  function capStep(dt){
    const T=S.T;
    for(const f of S.fgt){
      if(f.state==='done'||T<f.t0)continue;
      const mv=(tx,v)=>{const d=tx-f.x;f.x+=Math.sign(d)*Math.min(Math.abs(d),v*dt);return Math.abs(d)<3};
      if(f.state==='up'){f.alt+=(9-f.alt)*Math.min(1,dt*1.3);if(mv(f.px,62))f.state='cap'}
      else if(f.state==='cap'){f.x+=f.dir*28*dt;if(f.x<f.px-38)f.dir=1;if(f.x>f.px+38)f.dir=-1;if(T>f.tEnd||(f.mis<1&&T>f.ready)){f.state='rtb';log(`CAP ${f.name}: returning to base`,COL.cy)}}
      else if(f.state==='rtb'){const done=mv(f.home,70);f.alt=Math.max(0,Math.min(9,Math.abs(f.home-f.x)/9));if(done){f.state='done';log(`CAP ${f.name} recovered`,COL.cy)}}
      if(!S.quiet){const tr=f.trail,y=ay(f.alt),lp=tr[tr.length-1];if(!lp||Math.hypot(lp[0]-f.x,lp[1]-y)>3){tr.push([f.x,y]);if(tr.length>30)tr.shift()}}
      if(f.state==='rtb'||f.mis<1||T<f.ready||f.alt<6)continue;
      let best=null;
      for(const th of S.threats){if(th.state!=='live'||th.x==null||th.eng||th.tried.fgt||!FGT.pk[th.kind]||Math.abs(th.x-f.x)>95||Math.abs(th.alt-f.alt)>11||th.x>AX+20)continue;
        if(!S.aew&&th.alt<1.5&&Math.abs(th.x-f.x)>45)continue;if(!best||th.x>best.x)best=th}
      if(!best)continue;const ui=(T+FGT.ft-best.t0)/best.dur;if(ui>=1)continue;const p=best.f(ui);
      f.mis--;f.ready=T+FGT.ft+.2;best.tried.fgt=1;const sh={th:best,w:FGT,n:1,from:[f.x,ay(f.alt)],to:[p[0],ay(p[1])],t0:T,t1:T+FGT.ft,kind:'msl',c:COL.cy};
      best.eng=sh;S.shots.push(sh);S.st.tier.C.s++;log(`CAP ${f.name} → ${best.label} ${best.id} (${f.mis} missiles left)`,COL.cy);fx('launch',{t:'C',w:'CAP',n:1,kind:'msl',row:best.row,id:best.id,x:f.x,tx:best.x});
    }
  }
  function step(dt){
    S.T+=dt;const T=S.T;
    while(S.events.length&&S.events[0].t<=T)S.events.shift().fn();
    const dark=T<S.emcon,surge=T<S.ewSurge;
    for(const th of S.threats){
      if(th.state==='pending'&&T>=th.t0)th.state='live';
      if(th.state!=='live')continue;
      const u=(T-th.t0)/th.dur,c=S.st.cls[th.row],k=th.kind;
      if(k==='arm'&&dark)th.dark=(th.dark||0)+dt;
      if(u>=1){
        if(th.row==='ac'){th.state='gone';c.leak++;log(`${th.label} ${th.id} egressed`,'#94A3B8')}
        else if(k==='sat'){th.state='gone';c.leak++}
        else if(th.row==='decoy'){th.state='gone';c.leak++;const p=th.f(1);boom(p[0],GY,'#64748B',6)}
        else if(th.open){th.state='gone';c.skip++;S.st.k[k].skip++;const p=th.f(1);boom(p[0],GY,'#94A3B8',14);log(`${th.label} ${th.id}: impact in open ground — not engaged, by design`,'#94A3B8');fx('open',{id:th.id,row:th.row,x:p[0]})}
        else if(S.only){th.state='gone';S.st.passed++;log(`${th.label} ${th.id} passed inward to the next tier`,'#FDA4AF')}
        else if(k==='arm'&&th.dark>1&&S.rng()<.65){th.state='gone';c.ew++;S.st.k[k].ew++;const p=th.f(1);boom(p[0],GY,'#94A3B8',10);log(`${th.id}: the radar went dark and the ARM lost it — miss`,COL.gr);fx('armLost',{id:th.id})}
        else{th.state='hit';const p=th.f(1),big=th.row==='bm'||th.row==='cm';boom(p[0],GY,'#fff',th.row==='dr'?14:26);c.leak++;S.st.k[k].leak++;
          if(th.cl&&!S.quiet)for(let i=0;i<5;i++)boom(p[0]+(S.rng()-.5)*44,GY-1,'#FDA4AF',7);
          log(`LEAKER: ${th.label} ${th.id}${th.cl?' — cluster warhead scatters submunitions':''}${th.tgtL?' hits '+L[th.tgtL][1]:' impacts in the '+S.A.short.toLowerCase()}`,'#FF2A6D');
          if(big||!th.tgtL)status('LEAKER IMPACT — no layer is leak-proof',COL.cr);fx('leak',{row:th.row,kind:k,id:th.id,label:th.label,big,cl:!!th.cl,at:th.tgtL?L[th.tgtL][1]:S.A.short,x:p[0]});leakEffect(th);assetHit(th,p[0])}
        if(!S.quiet)score();continue;
      }
      const p=th.f(Math.max(0,u));th.x=p[0];th.y=ay(p[1]);th.alt=p[1];
      if(!S.quiet){const tr=th.trail,lp=tr[tr.length-1];if(!lp||Math.hypot(lp[0]-th.x,lp[1]-th.y)>3){tr.push([th.x,th.y]);if(tr.length>(th.row==='bm'?260:36))tr.shift()}}
      if(u<0)continue;
      if(th.failAt&&u>=th.failAt){th.state='dead';th.selfFail=1;c.fail++;S.st.k[k].fail++;boom(th.x,th.y,'#94A3B8',10);log(`${th.label} ${th.id} failed in flight — no interceptor needed`,'#94A3B8');if(!S.quiet)score();continue}
      if(th.ewAt&&u>=th.ewAt&&!S.only){th.ewAt=0;if(S.rng()<S.P.ew*(th.ewF??1)){th.state='dead';c.ew++;S.st.k[k].ew++;if(k==='fpv')S.st.fpv.stop++;boom(th.x,th.y,'#B829FF',6);fx('ew',{kind:k,id:th.id,x:th.x});if(c.ew%3===1)log(`EW: drone navigation jammed — ${th.id} wanders off and crashes`,COL.pu);if(!S.quiet)score();continue}}
      if(surge&&!th.surged&&th.ewF!=null&&u>.3&&Math.abs(th.x-AX)<300){th.surged=1;if(S.rng()<Math.min(.7,S.P.ew*2.2*th.ewF)){th.state='dead';c.ew++;S.st.k[k].ew++;if(k==='fpv')S.st.fpv.stop++;boom(th.x,th.y,'#B829FF',8);fx('ew',{kind:k,id:th.id,surge:1,x:th.x});log(`EW SURGE: ${th.id} loses its link and falls`,COL.pu);if(!S.quiet)score();continue}}
      if(th.cl&&!th.split&&th.alt<10&&u>.5){th.split=1;if(!S.clLog){S.clLog=1;log(`${th.label} ${th.id}: cluster warhead opens near 10 km — below that nothing can stop it`,'#FDA4AF')}}
      if(th.rel&&!th.released&&u>=th.relU){th.released=1;th.rel(th,T)}
      tryEngage(th);
    }
    if(S.fgt.length)capStep(dt);
    for(const s of S.shots){
      if(s.done||T<s.t1)continue;s.done=true;if(s.w!==FGT)S.busy[s.w.id]--;const th=s.th;th.eng=null;
      if(th.state!=='live')continue;
      const pk=s.w===FGT?Math.min(.95,FGT.pk[th.kind]*(th.man||1)):Math.min(.97,s.w.pk[th.kind]*(S.P.mult[th.row]||1)*(th.man||1)*(S.deg[s.w.t]||1)*(s.w.g==='cuas'?S.A.pd:1)*(surge&&s.w.id==='sting'?.6:1));
      let hit=false;for(let i=0;i<s.n;i++)if(S.rng()<pk)hit=true;
      if(hit){th.state='dead';S.st.cls[th.row].kill++;S.st.k[th.kind].kill++;S.st.tier[s.w.t].k++;if(s.w.id==='sting')S.st.stingK++;if(th.kind==='fpv')S.st.fpv.stop++;boom(th.x,th.y,s.c,th.row==='dr'||th.row==='decoy'?9:18);
        log(`  ✔ kill — ${th.row==='decoy'?'it was a decoy: interceptor spent on ':''}${th.label} ${th.id} at ${fmtAlt(th.alt)}`,th.row==='decoy'?'#94A3B8':s.c);
        fx('kill',{t:s.w.t,w:s.w.n,row:th.row,kind:th.kind,id:th.id,label:th.label,alt:th.alt,decoy:th.row==='decoy',x:th.x})}
      else{if(!S.quiet)S.fx.push({x:th.x,y:th.y,c:'#64748B',r:8,t:T});log(`  ✘ miss — ${th.label} ${th.id}${th.row==='ac'?' evades':' continues'}`,'#FDA4AF');fx('miss',{t:s.w.t,w:s.w.n,row:th.row,id:th.id,label:th.label,x:th.x,alt:th.alt})}
      if(!S.quiet)score();
    }
    S.shots=S.shots.filter(s=>!s.done||T<s.t1+.4);
    for(const b of S.blue){
      if(b.state==='pending'&&T>=b.t0){b.state='live';if(b.wp){S.st.strike.n++;fx('strike',{w:SW[b.wp].n,kind:b.kind,x:b.x})}if(b.startLog)log(b.startLog,b.col);if(!S.quiet)score()}
      if(b.state!=='live')continue;
      const u=(T-b.t0)/b.dur,w=b.wp&&SW[b.wp];
      if(w&&b.failAt&&u>=b.failAt){b.state='dead';S.st.strike.fail++;boom(b.x,b.y,'#94A3B8',8);log(`${w.n}: failed in flight`,'#94A3B8');if(!S.quiet)score();continue}
      if(w&&b.adAt&&u>=b.adAt){b.adAt=0;const kill=Math.min(.97,(S.Z.red[w.cls]||0)*w.ev)*(S.sites.radar.state==='destroyed'?.5:1);
        if(S.rng()<kill){b.state='dead';S.st.strike.shot++;S.sites[b.target].lost++;boom(b.x,b.y,'#FF2A6D',9);log(`Hostile air defence shoots down ${w.n==='Sheshnaag-150'?'a Sheshnaag':'a '+w.n}`,'#FDA4AF');fx('blueLost',{w:w.n,x:b.x});if(!S.quiet){score();plots()}continue}}
      if(u>=1){b.state='done';
        if(w){const s=S.sites[b.target],cep=w.cep*(S.o.acc==='jam'?w.jam:1),ray=()=>Math.sqrt(-Math.log(1-S.rng()*.9999)/Math.LN2),r=Math.hypot(cep*ray(),b.tle?b.tle*ray():0),a=S.rng()*6.283;
          const lr=s.hard?(w.hard?s.lr:0):s.lr*w.wf,eff=r<=lr;S.st.strike.arr++;s.impacts.push({r,a,c:w.c,eff,n:w.n});
          if(eff){S.st.strike.eff++;s.hits++}
          const was=s.state;s.state=s.hits>=s.hp?(s.tunnel?'sealed':s.displaced?'empty':'destroyed'):s.hits?'damaged':'intact';
          boom(s.x+(S.rng()-.5)*16,GY-2,b.col,b.kind==='dr'||b.kind==='shell'?8:20);
          if(b.kind==='msl'||b.kind==='cm'||b.kind==='gb')log(`  ${eff?'✔':'✘'} ${w.n}: impact ${r<10?r.toFixed(1):r.toFixed(0)} m from aim point — ${eff?'effective':s.hard&&!w.hard?'cannot defeat a hardened target':'outside lethal radius'}`,eff?b.col:'#FDA4AF');
          fx('impact',{x:s.x,w:w.n,eff,site:s.label,state:s.state,kill:s.state!==was&&(s.state==='destroyed'||s.state==='sealed')});
          if(s.state!==was&&(s.state==='destroyed'||s.state==='sealed'))status(`TARGET ${s.state==='sealed'?'PORTALS SEALED':'DESTROYED'} — ${s.label}`,COL.cr);
          if(!S.quiet){score();plots()}}
        if(b.endLog)log(b.endLog,b.col);continue}
      const p=b.f(Math.max(0,u));b.x=p[0];b.y=ay(p[1]);
      if(!S.quiet){const tr=b.trail,lp=tr[tr.length-1];if(!lp||Math.hypot(lp[0]-b.x,lp[1]-b.y)>3){tr.push([b.x,b.y]);if(tr.length>(b.kind==='msl'?120:30))tr.shift()}}
      if(b.bda)for(const k in S.sites){const s=S.sites[k];if(!s.bda&&Math.abs(s.x-b.x)<10){s.bda=true;
        log(`BDA: ${s.label} — ${s.state==='destroyed'?'destroyed':s.state==='sealed'?'portals sealed; launchers trapped until they are dug out':s.state==='empty'?'hit, but the launchers had already moved: empty hide':s.state==='damaged'?(s.displaced?'damaged; launchers had moved':'damaged, re-attack recommended'):s.impacts.length?'intact: every weapon fell outside lethal radius':'intact: nothing arrived'}`,s.state==='destroyed'||s.state==='sealed'?COL.gr:COL.ye);status('RETURN RECON — battle damage assessment',COL.gr);plots()}}
    }
    if(!S.quiet)S.fx=S.fx.filter(f=>T-f.t<1.1);
    if(T>=S.endT){S.done=true;S.running=false;if(!S.quiet){fx('end',{mode:S.o.mode});document.getElementById('sim-pause').disabled=true;status(S.o.mode==='full'?'LOOP COMPLETE — defend · monitor · strike · return':'DRILL COMPLETE',COL.gr);bench();ui()}}
  }

  // ---- commander actions (live, full salvo only) ----
  const live=()=>S&&S.running&&S.o.mode==='full';
  const runwayShut=()=>S.A===ASSET.base&&S.dmg.craters>=3;
  const ACT={
    cap:{icon:'✈',name:'SCRAMBLE CAP',sub:()=>!S.capUsed?(runwayShut()?'runway closed':'2 jets · 12 missiles'):S.fgt.some(f=>f.state!=='done')?`airborne · ${S.fgt.reduce((a,f)=>a+f.mis,0)} missiles`:'used',
      ok:()=>live()&&!S.capUsed&&!runwayShut(),
      go:()=>{S.capUsed=1;const home=S.A===ASSET.base?AX:1000,px=AX-(S.A===ASSET.base?215:285);
        S.fgt=[0,1].map(i=>({name:i?'B':'A',t0:S.T+i*.5,home,px:px-i*34,state:'up',mis:6,ready:0,x:home,alt:0,dir:-1,trail:[],tEnd:S.T+26}));
        log(`CAP: two Su-30MKIs scrambled from ${S.A===ASSET.base?'the airbase':'a base to the east'} — 12 air-to-air missiles`,COL.cy)}},
    dark:{icon:'◉',name:'RADARS DARK',sub:()=>S.T<S.emcon?`dark · ${mmss((S.emcon-S.T)*CLOCK)} left`:S.emconUses?`${S.emconUses} left · beats ARMs`:'used',
      ok:()=>live()&&S.emconUses>0&&S.T>=S.emcon,
      go:()=>{S.emconUses--;S.emcon=S.T+6;log('RADARS DARK: Tier 1–4 radars stop emitting for ~2 min. ARMs lose their target, but those tiers cannot fire; lasers, guns and IR missiles still can.',COL.or)}},
    ew:{icon:'⚡',name:'EW SURGE',sub:()=>S.T<S.ewSurge?`jamming · ${mmss((S.ewSurge-S.T)*CLOCK)}`:S.ewUsed?'used':'1 use · jams drones',
      ok:()=>live()&&!S.ewUsed,
      go:()=>{S.ewUsed=1;S.ewSurge=S.T+6;log('EW SURGE: every jammer at full power for ~2 min. Own interceptor drones lose links too (−40%).',COL.pu)}},
    now:{icon:'⇢',name:'STRIKE NOW',sub:()=>S.early?'launched on warning':S.stage>=1?'back-plot done':'launch on warning',
      ok:()=>live()&&!S.early&&S.stage<1&&S.T>1.5,
      go:()=>{S.early=1;const T=S.T;S.events=S.events.filter(e=>!e.tl);
        const lastHit=Math.max(T,...S.threats.filter(t=>t.kind!=='sat'&&t.row!=='ac').map(t=>t.t0+t.dur));
        S.ph={plot:T,strike:T+1,ret:T+21,end:Math.max(T+40,lastHit+4)};S.endT=S.ph.end;
        ['telA','telB','drone','fwd'].forEach(k=>{if(!S.locks.includes(k))S.locks.push(k)});
        log('STRIKE NOW: launch on warning — launchers are caught before they can move, but target fixes are rough (~30 m error)',COL.cr);
        ev(T+.3,()=>{log('RELEASE AUTHORITY: human decision — early counter-strike approved','#fff');buildStrike()},1);tail(S.ph);S.events.sort((a,b)=>a.t-b.t)}}
  };
  function act(k){const a=ACT[k];if(!a||!a.ok())return;a.go();fx('act',{k,name:a.name});ui();score()}
  // update the action buttons in place (replacing them mid-tap would swallow the click)
  function ui(){
    if(!S||S.quiet)return;const el=document.getElementById('sim-actions');if(!el)return;
    if(!el.children.length)el.innerHTML=Object.entries(ACT).map(([k,a])=>`<button class="act-btn" data-act="${k}" aria-label="${a.name}"><span class="act-i">${a.icon}</span><span class="act-n">${a.name}</span><span class="act-s"></span></button>`).join('');
    for(const b of el.children){const k=b.dataset.act,a=ACT[k],on=(k==='dark'&&S.T<S.emcon)||(k==='ew'&&S.T<S.ewSurge)||(k==='cap'&&S.fgt.some(f=>f.state!=='done'));
      b.disabled=!a.ok();b.classList.toggle('act-on',!!on);const t=S.running||S.done?a.sub():'during a full salvo',sp=b.querySelector('.act-s');if(sp.textContent!==t)sp.textContent=t}
  }

  // ---- side panels ----
  const pct=v=>v==null?'—':Math.round(v*100)+'%';
  const SC={destroyed:COL.gr,sealed:COL.gr,damaged:COL.ye,empty:COL.or,intact:COL.cr};
  function score(){
    if(S.quiet)return;const c=S.st.cls,row=(k,l,col)=>{const x=c[k];if(!x.n)return'';
      return `<tr style="color:${col}"><td>${l}</td><td>${x.n}</td><td>${k==='bm'?x.fail:k==='dr'||k==='decoy'||k==='cm'?x.ew:'·'}</td><td>${k==='bm'?x.skip:'·'}</td><td>${x.kill}</td><td style="color:${x.leak&&k!=='decoy'&&k!=='sat'&&k!=='ac'?'#FF2A6D':col}">${k==='ac'||k==='sat'||k==='decoy'?'·':x.leak}</td></tr>`};
    const t=S.st.tier,m=metrics(S),dg=Object.keys(S.deg).map(n=>`T${n} ${S.deg[n]<.3?'blind':'hit'}`).concat(S.pinLoss?[`Pinaka −${Math.min(6,2*S.pinLoss)}`]:[]);
    const asset=S.A===ASSET.base?`JETS LOST ${S.dmg.jets}/${S.jets} · RUNWAY ${S.dmg.craters>=3?'<span class="text-[#FF2A6D]">CLOSED</span>':'OPEN'}`:`IMPACTS IN CITY ${S.dmg.hits} · CRITICAL SITES ${S.dmg.crit}`;
    document.getElementById('sim-score').innerHTML=`<thead><tr class="text-slate-400 border-b border-slate-700"><th>THREAT</th><th title="launched">IN</th><th title="failed on its own, jammed, or lost its target">FAIL/EW</th><th title="not engaged: predicted to land in open ground">OPEN</th><th>KILLED</th><th>LEAKED</th></tr></thead><tbody>
      ${row('bm','Ballistic',COL.cr)}${row('ac','Aircraft',COL.cy)}${row('cm','Cruise / ARM',COL.ye)}${row('gb','Glide bomb',COL.ye)}${row('dr','Drones',COL.pu)}${row('decoy','Decoys','#94A3B8')}${row('sat','Recon sat','#FDA4AF')}
      <tr class="border-t border-slate-700 text-slate-300"><td colspan="6" style="text-align:left">SHOTS / KILLS · ${[1,2,3,4,5].map(n=>`<span style="color:${TC[n]}">T${n} ${t[n].s}/${t[n].k}</span>`).join(' · ')}${t.C.s?` · <span style="color:${COL.cy}">CAP ${t.C.s}/${t.C.k}</span>`:''}</td></tr>
      <tr class="text-slate-200"><td colspan="6" style="text-align:left">${asset}</td></tr>
      ${dg.length?`<tr style="color:${COL.or}"><td colspan="6" style="text-align:left">INDIAN SITES HIT · ${dg.join(' · ')}</td></tr>`:''}
      ${S.o.mode==='full'?`<tr class="text-[#FCEE09]"><td colspan="3" style="text-align:left">STRIKE WEAPONS RELEASED</td><td colspan="3">${S.st.strike.n}</td></tr>
      <tr class="text-slate-300"><td colspan="3" style="text-align:left">failed · shot down · arrived</td><td colspan="3">${S.st.strike.fail} · ${S.st.strike.shot} · ${S.st.strike.arr}</td></tr>
      <tr class="text-[#05D5AA]"><td colspan="3" style="text-align:left">TARGETS DESTROYED${S.Z.tunnel?' / SEALED':''}</td><td colspan="3">${m.tgt} / 7</td></tr>`:`<tr class="text-slate-300"><td colspan="3" style="text-align:left">PASSED INWARD</td><td colspan="3">${S.st.passed}</td></tr>`}</tbody>`;
  }
  function mags(){
    if(S.quiet)return;
    document.getElementById('sim-mags').innerHTML=WPN.map(w=>{const cap=S.cap[w.id],left=S.mag[w.id],f=w.inf?1:left/cap,dg=S.deg[w.t],col=w.inf?TC[w.t]:f>.4?TC[w.t]:f>0?COL.or:COL.cr;
      return `<div><div class="flex justify-between gap-2"><span style="color:${TC[w.t]}">T${w.t} ${w.n}${dg?` <span style="color:${COL.or}">${dg<.3?'BLIND':'HIT'}</span>`:''}${ROE[w.t]!=='free'?` <span class="text-slate-400">${ROE[w.t].toUpperCase()}</span>`:''}</span><span style="color:${col}" class="whitespace-nowrap">${w.inf?'∞':left+'/'+cap}${!w.inf&&left<1?' EMPTY':''} · ${S.ch[w.id]}ch</span></div><div class="h-1.5 bg-slate-800 mt-0.5"><div style="width:${(f*100).toFixed(0)}%;height:100%;background:${col}"></div></div></div>`}).join('');
    const tot=WPN.filter(w=>!w.inf).reduce((a,w)=>a+S.cap[w.id],0),el=document.getElementById('sim-onhand');if(el)el.textContent=`${tot} rounds on hand + laser`;
  }
  function plots(){
    if(S.quiet)return;const R=44;
    document.getElementById('impact-plots').innerHTML=Object.entries(S.sites).map(([k,s])=>{
      const Wm=s.lr*4,sc=R/Wm,stc=s.state==='intact'?(s.impacts.length||s.lost?COL.cr:'#64748B'):SC[s.state];
      const dots=s.impacts.map(i=>{const rr=Math.min(i.r,Wm*1.08)*sc,x=60+rr*Math.cos(i.a),y=56+rr*Math.sin(i.a),off=i.r>Wm;
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${off?2.2:3}" fill="${i.eff?i.c:'none'}" stroke="${i.c}" stroke-width="1.4"${off?' stroke-dasharray="2 1.5"':''}><title>${i.n}: ${i.r.toFixed(0)} m${i.eff?' — effective':''}</title></circle>`}).join('');
      const st=s.state==='empty'?'EMPTY HIDE':s.state.toUpperCase();
      return `<div class="bg-slate-950 border border-slate-800 p-1.5"><div class="flex justify-between font-mono-tech text-[11px]"><span class="text-white truncate">${s.label}</span><span style="color:${stc}">${S.o.mode==='full'&&S.T>S.ph.strike?st:'—'}</span></div>
        <svg viewBox="0 0 120 112" class="w-full h-auto" role="img" aria-label="Impact plot for ${s.label}"><circle cx="60" cy="56" r="${R}" fill="#06101f" stroke="#1e3a5f" stroke-width="1"/><circle cx="60" cy="56" r="${(s.lr*sc).toFixed(1)}" fill="${s.hard?'#FF2A6D':'#05D5AA'}" fill-opacity=".14" stroke="${s.hard?'#FF2A6D':'#05D5AA'}" stroke-width="1" stroke-dasharray="3 2"/><path d="M60 50V62M54 56H66" stroke="#fff" stroke-width="1"/>${dots}
          <text x="60" y="109" text-anchor="middle" font-family="Share Tech Mono,monospace" font-size="8.5" fill="#94a3b8">ring ${s.lr} m · edge ${Wm} m</text></svg>
        <div class="font-mono-tech text-[10.5px] text-slate-400 leading-tight">${s.impacts.length} in · ${s.impacts.filter(i=>i.eff).length} hit · ${s.lost} lost</div></div>`}).join('');
  }
  function bench(){
    const m=S&&S.T>0?metrics(S):{},Z=S?S.Z:SCN.raid,f=(k,v)=>v==null?'—':k==='perBM'?v.toFixed(1):k==='deg'?(+v).toFixed(1).replace('.0',''):pct(v);
    const has=k=>m[k]!=null||(mcRes&&mcRes[k]!=null),ran=(S&&S.T>0)||mcRes;
    const rows=REF.filter(([k])=>!(Z.skip||[]).includes(k)&&(k==='deg'?(m.deg||(mcRes&&mcRes.deg)||Z.ref.deg):k==='fpv'?(has('fpv')||Z.ref.fpv):ran?has(k):(Z.ref[k]||REF0[k])));
    document.getElementById('sim-bench').innerHTML=`<thead><tr class="text-slate-400 border-b border-slate-700"><th style="text-align:left">MEASURE</th><th>THIS RUN</th><th>${mcRes?mcRes.n+'-RUN MEAN':'MEAN'}</th><th style="text-align:left">REAL-WORLD REFERENCE · ${Z.label.toUpperCase()}</th></tr></thead><tbody>${rows.map(([k,l])=>`<tr class="border-b border-slate-800/70"><td style="text-align:left" class="text-slate-200">${l}</td><td class="text-[#00F0FF]">${f(k,m[k])}</td><td class="text-[#FCEE09]">${mcRes?f(k,mcRes[k]):'—'}</td><td style="text-align:left" class="text-slate-400">${Z.ref[k]||(k==='fail'?REF0.fail+' · model: '+Math.round(Z.atk.fail*100)+'%':REF0[k]||'—')}</td></tr>`).join('')}
      ${mcRes?`<tr><td style="text-align:left" class="text-slate-200">Leakers per salvo · targets ${Z.tunnel?'destroyed or sealed':'destroyed'} (of 7) · defence grade</td><td class="text-[#00F0FF]">${m.leak??'—'} · ${m.tgt??'—'} · ${m.def!=null?gradeD(m.def):'—'}</td><td class="text-[#FCEE09]">${mcRes.leak.toFixed(1)} (${mcRes.leakMin}–${mcRes.leakMax}) · ${mcRes.tgt.toFixed(1)} · ${gradeD(mcRes.def)}</td><td style="text-align:left" class="text-slate-400">${mcRes.label}</td></tr>`:''}</tbody>`;
  }
  function hist(){
    const tc={RU:COL.cr,UA:COL.ye,IR:COL.or,US:COL.cy,'—':'#94A3B8'};
    document.getElementById('sim-hist').innerHTML=`<thead><tr class="text-slate-400 border-b border-slate-700"><th style="text-align:left">WHEN</th><th style="text-align:left">ATTACK</th><th style="text-align:left">FIRED</th><th style="text-align:left">STOPPED</th><th style="text-align:left">GOT THROUGH</th></tr></thead><tbody>${HIST.map(h=>`<tr class="border-b border-slate-800/70"><td style="text-align:left" class="text-slate-400 whitespace-nowrap">${h[0]}</td><td style="text-align:left"><span class="text-[10px] px-1 border mr-1" style="color:${tc[h[1]]};border-color:${tc[h[1]]}66">${h[1]}</span><span class="text-white">${h[2]}</span></td><td style="text-align:left" class="text-slate-300">${h[3]}</td><td style="text-align:left" class="text-[#05D5AA]">${h[4]}</td><td style="text-align:left" class="text-[#FF2A6D]">${h[5]}</td></tr>`).join('')}</tbody>`;
  }
  function modelTable(){
    const o=opts(),jam=o.acc==='jam',Z=SCN[o.size]||SCN.raid;
    document.getElementById('sim-model').innerHTML=`<thead><tr class="text-slate-400 border-b border-slate-700"><th style="text-align:left">WEAPON</th><th>CEP USED</th><th style="text-align:left">BASIS</th><th>RELIABLE</th><th title="chance of getting past the enemy's air defence in this pattern">GETS THROUGH</th></tr></thead><tbody>${Object.values(SW).map(w=>`<tr class="border-b border-slate-800/70"><td style="text-align:left;color:${w.c}">${w.n}${w.hard?' ◆':''}</td><td class="text-white">${(w.cep*(jam?w.jam:1)).toFixed(0)} m${jam&&w.jam>1?` <span class="text-[#FF2A6D]">×${w.jam}</span>`:''}</td><td style="text-align:left" class="text-slate-400">${w.src}</td><td>${pct(w.rel)}</td><td>${pct(1-Math.min(.97,(Z.red[w.cls]||0)*w.ev))}</td></tr>`).join('')}</tbody>`;
  }
  function showSummary(){
    if(S.summary||S.quiet)return;S.summary=true;const m=metrics(S),c=S.st.cls,sh=[1,2,3,4,5,'C'].reduce((a,n)=>a+S.st.tier[n].s,0),emp=WPN.filter(w=>S.empty[w.id]).map(w=>w.n),full=S.o.mode==='full';
    const el=document.getElementById('sim-summary');el.classList.remove('hidden');
    const gD=gradeD(m.def),gS=gradeS(m.tgt),gc=g=>({A:COL.gr,B:COL.gr,C:COL.ye,D:COL.or,F:COL.cr})[g];
    const box=(l,v,col='#fff')=>`<div class="border border-slate-800 p-2"><div class="text-slate-400">${l}</div><div class="text-lg" style="color:${col}">${v}</div></div>`;
    const dg=Object.keys(S.deg).map(n=>'Tier '+n).concat(S.pinLoss?['the Pinaka battery']:[]);
    const asset=S.A===ASSET.base?`${S.dmg.jets} of ${S.jets} jets lost on the ground · runway ${S.dmg.craters>=3?'closed':'open'}`:`${S.dmg.hits} impacts in the city · ${S.dmg.crit} critical sites hit`;
    el.innerHTML=`<div class="flex flex-wrap items-center gap-3 mb-2"><div class="font-orbitron text-sm font-bold text-[#05D5AA]">${full?'AFTER-ACTION':'DRILL — TIER '+S.o.tier} · ${S.A.short} · ${S.Z.label}</div>
        <div class="flex gap-2 ml-auto"><div class="text-center border border-slate-700 px-3 py-1"><div class="text-[10px] text-slate-400">DEFENCE</div><div class="font-orbitron text-2xl font-bold" style="color:${gc(gD)}">${gD}</div></div>${full?`<div class="text-center border border-slate-700 px-3 py-1"><div class="text-[10px] text-slate-400">STRIKE</div><div class="font-orbitron text-2xl font-bold" style="color:${gc(gS)}">${gS}</div></div>`:''}</div></div>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-2">${box('BALLISTIC STOPPED',pct(m.bm)+` <span class="text-xs text-slate-400">${c.bm.kill}/${c.bm.n-c.bm.fail-c.bm.skip}</span>`)}${box('CRUISE / ARM / BOMBS',pct(m.cm))}${box('DRONES STOPPED',pct(m.dr)+` <span class="text-xs text-slate-400">${c.dr.ew} by EW</span>`)}${full?box('LEAKERS',m.leak,m.leak?COL.cr:COL.gr):box('PASSED INWARD',S.st.passed,COL.or)}</div>
      <div class="mt-2 text-slate-300">${asset}. ${sh} interceptors and bursts fired${c.decoy.kill?`, ${c.decoy.kill} on decoys`:''}. ${emp.length?`<span class="text-[#FF2A6D]">Ran dry: ${emp.join(', ')}.</span>`:'No magazine ran dry.'}${dg.length?` <span style="color:${COL.or}">Hit: ${dg.join(', ')}.</span>`:''}</div>
      ${full?`<div class="mt-1 text-slate-300">Counter-strike${S.early?' (launched on warning)':''}: ${S.st.strike.n} released, ${S.st.strike.fail} failed, ${S.st.strike.shot} shot down, ${S.st.strike.eff} effective. ${Object.values(S.sites).map(s=>`<span style="color:${SC[s.state]}">${s.label}: ${s.state==='empty'?'empty hide':s.state}</span>`).join(' · ')}.</div>`:''}
      <div class="mt-1 text-slate-500">Defence grade weighs what got through (a ballistic missile counts 10, a drone 1). One run is one random draw; run 100 trials below for the average.</div>`;
    // game hook: lets saves/progression react to a finished run without touching the model
    dispatchEvent(new CustomEvent('sim:complete',{detail:{mode:S.o.mode,tier:S.o.tier,seed:S.o.seed,asset:S.o.asset,size:S.o.size,posture:S.o.posture,metrics:m,defence:gD,strike:full?gS:null,
      info:{asset:S.A.short,pattern:S.Z.label,posture:S.P.label,base:S.A===ASSET.base,shots:sh,empty:emp,early:!!S.early,degraded:dg,passed:S.st.passed,decoys:c.decoy.kill,
        bm:[c.bm.kill,c.bm.n-c.bm.fail-c.bm.skip],drEw:c.dr.ew,down:ROWS.filter(k=>k!=='decoy').reduce((a,k)=>a+c[k].kill+c[k].ew,0),dmg:{...S.dmg},jets:S.jets,strike:{...S.st.strike},sites:Object.values(S.sites).map(s=>({label:s.label,state:s.state}))}}}));
  }

  // ---- drawing (world coordinates through a camera; text sized for the screen) ----
  const FONT='"Share Tech Mono",ui-monospace,monospace';
  const F=(s,b)=>`${b?'bold ':''}${(s*fz).toFixed(1)}px ${FONT}`;
  function tri(x,y,a,s,c){cx.save();cx.translate(x,y);cx.rotate(a);cx.fillStyle=c;cx.beginPath();cx.moveTo(s,0);cx.lineTo(-s*.8,s*.5);cx.lineTo(-s*.4,0);cx.lineTo(-s*.8,-s*.5);cx.closePath();cx.fill();cx.restore()}
  function plane(x,y,a,s,c){cx.save();cx.translate(x,y);cx.rotate(a);cx.fillStyle=c;cx.beginPath();cx.moveTo(s,0);cx.lineTo(-s*.2,s*.22);cx.lineTo(-s*.5,s*.8);cx.lineTo(-s*.75,s*.8);cx.lineTo(-s*.55,s*.2);cx.lineTo(-s,s*.35);cx.lineTo(-s,-s*.35);cx.lineTo(-s*.55,-s*.2);cx.lineTo(-s*.75,-s*.8);cx.lineTo(-s*.5,-s*.8);cx.lineTo(-s*.2,-s*.22);cx.closePath();cx.fill();cx.restore()}
  function sat(x,y,c,name){cx.fillStyle=c;cx.fillRect(x-4,y-3,8,6);cx.fillRect(x-15,y-1.5,9,3);cx.fillRect(x+6,y-1.5,9,3);if(name){cx.font=F(10.5);cx.fillStyle=c;cx.textAlign='center';cx.fillText(name,x,y-9)}}
  function trail(tr,c,w=1.2,a=.6){if(tr.length<2)return;cx.strokeStyle=c;cx.lineWidth=w;cx.globalAlpha=a;cx.beginPath();cx.moveTo(tr[0][0],tr[0][1]);for(const p of tr)cx.lineTo(p[0],p[1]);cx.stroke();cx.globalAlpha=1}
  const ang=(tr,dx=-1)=>tr.length>1?Math.atan2(tr[tr.length-1][1]-tr[tr.length-2][1],tr[tr.length-1][0]-tr[tr.length-2][0]):(dx<0?Math.PI:0);
  function label(t,x,y,c,al='left'){cx.font=F(10.5);cx.textAlign=al;const w=cx.measureText(t).width;x=al==='left'?Math.min(x,view.x1-w-4):al==='right'?Math.max(x,view.x0+w+4):x;cx.fillStyle='#030916';cx.globalAlpha=.8;cx.fillRect(al==='left'?x-2:al==='center'?x-w/2-2:x-w-2,y-9*fz,w+4,12*fz);cx.globalAlpha=1;cx.fillStyle=c;cx.fillText(t,x,y)}
  const q2=(v,a,b,c)=>(1-v)*(1-v)*a+2*(1-v)*v*b+v*v*c;
  function dome(n){const d=DOME[n];cx.beginPath();for(let i=0;i<=72;i++){const t=Math.PI*i/72,c=Math.cos(t),x=AX+d.rx*Math.sign(c)*Math.sqrt(Math.abs(c)),y=GY-RY[n]*Math.sqrt(Math.sin(t));i?cx.lineTo(x,y):cx.moveTo(x,y)}}
  const GL={dr:'DRONES',jdr:'JET DRONES',fpv:'COVERT DRONES',cm:'CRUISE MISSILES',lcm:'LOW CRUISE MSL',arm:'ANTI-RADIATION MSL',gb:'GLIDE BOMBS',ac:'STRIKE A/C',st:'STEALTH JETS',ucav:'MQ-9 UCAV',mald:'AIR TRACKS'};
  const GP={dr:[8,-8,'left'],jdr:[8,-17,'left'],fpv:[6,-15,'left'],cm:[-10,3,'right'],lcm:[-10,-17,'right'],arm:[8,-8,'left'],gb:[8,-12,'left'],ac:[-10,-7,'right'],st:[-10,-10,'right'],ucav:[8,13,'left'],mald:[8,-7,'left']};
  const VIEWS={all:[0,1000],def:[300,1000],str:[0,700]};
  function camTarget(){
    if(VIEW!=='auto')return VIEWS[VIEW];
    if(!mob)return VIEWS.all;
    if(S.o.mode==='full'&&S.stage>=2)return VIEWS.str;
    if(S.o.mode==='full'&&S.stage===1)return VIEWS.all;
    const x0=Math.max(0,Math.min(300,AX-400));return[x0,Math.min(1000,x0+700)];
  }
  const SKY=[10,16,8,22,12,28,14,9,24,11,18,7,20,13,9];
  function drawAsset(wt){
    if(S.A===ASSET.base){
      cx.fillStyle='#334155';cx.fillRect(AX-44,GY-2.5,88,2.5);cx.strokeStyle='#e2e8f0';cx.lineWidth=.8;cx.setLineDash([4,4]);cx.beginPath();cx.moveTo(AX-40,GY-1.2);cx.lineTo(AX+40,GY-1.2);cx.stroke();cx.setLineDash([]);
      [-30,-6,18].forEach(d=>{cx.fillStyle='#1e293b';cx.strokeStyle='#64748b';cx.beginPath();cx.arc(AX+d,GY-2.5,6,Math.PI,0);cx.fill();cx.stroke()});
      const lost=Math.ceil(S.dmg.jets/2);for(let i=0;i<8;i++){const x=AX-37+i*10.5,dead=i<lost;plane(x,GY-8,-Math.PI/2+.0,3.6,dead?'#475569':'#e2e8f0');if(dead){cx.strokeStyle=COL.cr;cx.lineWidth=1;cx.beginPath();cx.moveTo(x-3,GY-11);cx.lineTo(x+3,GY-5);cx.moveTo(x+3,GY-11);cx.lineTo(x-3,GY-5);cx.stroke()}}
      for(let i=0;i<S.dmg.craters;i++){cx.fillStyle='#000';cx.beginPath();cx.arc(AX-20+i*22,GY-1.5,3,0,7);cx.fill()}
      if(S.dmg.craters>=3){cx.globalAlpha=.6+.4*Math.sin(wt*6);label('RUNWAY CLOSED',AX,GY-20,COL.cr,'center');cx.globalAlpha=1}
    }else{
      SKY.forEach((h,i)=>{const x=AX-58+i*8;cx.fillStyle='#16233a';cx.fillRect(x,GY-h,6.5,h);cx.strokeStyle='#4b6382';cx.lineWidth=.8;cx.strokeRect(x,GY-h,6.5,h)});
      for(let i=0;i<Math.min(S.dmg.hits,15);i++){const x=AX-55+((i*37)%110);cx.fillStyle=COL.or;cx.globalAlpha=.5+.3*Math.sin(wt*5+i);cx.beginPath();cx.arc(x,GY-4,2.2,0,7);cx.fill()}cx.globalAlpha=1;
    }
    cx.font=F(10,1);cx.textAlign='center';cx.fillStyle='#e2e8f0';
    if(mob)cx.fillText(S.A.short,AX,GY-34);else cx.fillText(S.A===ASSET.base?'DEFENDED AIRBASE':'DEFENDED CITY',AX+4,GY+38);
  }

  function draw(now){
    const cw=cv.clientWidth||Wd;mob=cw<700;
    let ch;
    if(fill)ch=cv.clientHeight||Math.round(cw*Ht/Wd); // full-screen battle: the layout sets the height
    else{ch=Math.round(mob?cw*.72:cw*Ht/Wd);if(cv.style.height!==ch+'px')cv.style.height=ch+'px'}
    const dpr=Math.min(2,devicePixelRatio||1),PW=Math.round(cw*dpr),PH=Math.round(ch*dpr);
    if(cv.width!==PW||cv.height!==PH){cv.width=PW;cv.height=PH}
    const tg=camTarget(),sm=reduce?1:.12;cam.x0+=(tg[0]-cam.x0)*sm;cam.x1+=(tg[1]-cam.x1)*sm;if(Math.abs(tg[0]-cam.x0)<.5&&Math.abs(tg[1]-cam.x1)<.5){cam.x0=tg[0];cam.x1=tg[1]}
    let k=cw/(cam.x1-cam.x0);view.x0=cam.x0;view.x1=cam.x1;
    // full screen: keep the whole band from orbit to the ground in view, widening the shot rather than cropping space
    if(fill){const kh=ch/(Ht-(ch<420?TOP_SHORT:TOP));if(kh<k){k=kh;const c=(cam.x0+cam.x1)/2,h=cw/k/2;view.x0=c-h;view.x1=c+h}}
    const y0=Ht-ch/k;camK=k;camY0=y0;fz=Math.max(1,Math.min(2.4,.95/k));if(fill&&k>1.35)fz=1.35/k;
    const hs=fill?Math.max(1,Math.min(1.35,cw/1250)):1; // screen HUD scale on big displays
    cx.setTransform(k*dpr,0,0,k*dpr,-view.x0*k*dpr,-y0*k*dpr);
    const X0=view.x0,X1=view.x1,T=S.T,wt=reduce&&!S.running?0:now/1000,full=S.o.mode==='full',idle=S.o.mode==='idle',P=S.ph,dark=T<S.emcon;
    const g=cx.createLinearGradient(0,Math.min(0,y0),0,GY);g.addColorStop(0,'#01030a');g.addColorStop(.45,'#030b1c');g.addColorStop(1,'#071a33');cx.fillStyle=g;cx.fillRect(X0,y0,X1-X0,Ht-y0);
    cx.fillStyle='#fff';for(const s of stars){if(s[0]<X0||s[0]>X1)continue;cx.globalAlpha=s[2];cx.fillRect(s[0],s[1],1,1)}cx.globalAlpha=1;
    cx.font=F(10);cx.textAlign='left';
    [[6,'6 km'],[15,'15 km'],[30,'30 km'],[150,'150 km'],[400,mob?'400 km':'400 km · low earth orbit'],[1200,'1,200 km']].forEach(a=>{const y=ay(a[0]);if(y<y0+4)return;cx.strokeStyle='#17263d';cx.lineWidth=1;cx.setLineDash([3,4]);cx.beginPath();cx.moveTo(X0,y);cx.lineTo(X1,y);cx.stroke();cx.setLineDash([]);cx.fillStyle='#5a7493';if(mob){cx.textAlign='right';cx.fillText(a[1],X1-6,y-3);cx.textAlign='left'}else cx.fillText(a[1],a[0]===1200?Math.max(X0+6,330):X0+6,y-3)});
    // domes = each tier's engagement envelope
    const act=S.running?S.autoTier:focus;
    const hudN=(dark?1:0)+(T<S.ewSurge?1:0)+(S.fgt.some(f=>f.state!=='done')?1:0)+(S.early&&S.stage<3&&full?1:0)+(S.aew?0:1),hudB=((mob?40:50)+hudN*19)*hs,hudR=(mob?200:330)*hs;
    for(let n=1;n<=5;n++){const d=DOME[n],on=act===n,dg=S.deg[n],dk=dark&&n<=4,hold=ROE[n]==='hold';
      dome(n);cx.fillStyle=TC[n];cx.globalAlpha=dk||hold?.01:on?.13:.03;cx.fill();
      cx.globalAlpha=dk||hold?.35:on?1:.4;cx.strokeStyle=dk||hold?'#64748b':dg?COL.or:TC[n];cx.lineWidth=on?2.4:1;cx.setLineDash(dk||hold?[2,6]:dg?[3,5]:n===1?[9,5]:[]);cx.lineWidth/=Math.max(1,fz*.7);cx.stroke();cx.setLineDash([]);
      const lx=AX-d.rx*.757,ly=GY-RY[n]*.905-5;if((lx-X0)*k<hudR&&(ly-y0)*k<hudB+8){cx.globalAlpha=1;continue} // keep tier tags out from under the HUD
      cx.globalAlpha=on?1:.8;cx.font=F(11,1);cx.fillStyle=TC[n];cx.textAlign='center';cx.fillText('T'+n,lx,ly);
      const tag=dk?'DARK':hold?'HOLD':dg?(dg<.3?'BLIND':'HIT'):ROE[n]==='tight'?'TIGHT':'';
      if(tag){cx.globalAlpha=tag==='TIGHT'?.9:.6+.4*Math.sin(wt*5);cx.fillStyle=tag==='TIGHT'?COL.ye:dk||hold?'#94a3b8':COL.or;cx.font=F(9.5,1);cx.fillText(tag,lx,ly+11*fz)}cx.globalAlpha=1}
    // ground
    cx.fillStyle='#07111f';cx.fillRect(X0,GY,X1-X0,Ht-GY);if(X0<BORDER){cx.fillStyle='#1a0a16';cx.fillRect(X0,GY,BORDER-X0,Ht-GY)}
    cx.strokeStyle='#00F0FF';cx.lineWidth=1;cx.beginPath();cx.moveTo(X0,GY);cx.lineTo(X1,GY);cx.stroke();
    cx.strokeStyle='#fff';cx.setLineDash([4,4]);cx.beginPath();cx.moveTo(BORDER,GY-64);cx.lineTo(BORDER,Ht);cx.stroke();cx.setLineDash([]);
    if(!mob){cx.font=F(11,1);cx.textAlign='left';cx.fillStyle='#FF2A6D';if(X0<BORDER)cx.fillText('◀ WEST · HOSTILE TERRITORY',X0+8,Ht-8);cx.textAlign='right';cx.fillStyle='#00F0FF';cx.fillText('INDIA · DEFENDED HEARTLAND ▶',X1-8,Ht-8)}
    cx.textAlign='center';cx.fillStyle='#fff';cx.font=F(10);cx.fillText('BORDER',BORDER,GY-68);
    cx.beginPath();cx.moveTo(398,GY);cx.lineTo(425,GY-34);cx.lineTo(446,GY-22);cx.lineTo(478,GY-62);cx.lineTo(505,GY-36);cx.lineTo(522,GY-44);cx.lineTo(548,GY);cx.closePath();cx.fillStyle='#0d1b2e';cx.fill();cx.strokeStyle='#5b7da6';cx.lineWidth=1;cx.stroke();
    cx.strokeStyle='#FF2A6D';cx.lineWidth=3;cx.beginPath();cx.moveTo(444,GY-5);cx.lineTo(530,GY-5);cx.stroke();cx.lineWidth=2;cx.beginPath();cx.moveTo(487,GY-5);cx.lineTo(487,GY-50);cx.stroke();
    cx.font=F(10);cx.fillStyle='#FF2A6D';cx.textAlign='center';cx.fillText(mob?'M-CITY':'MISSILE CITY',478,GY+13*fz);
    // hostile sites
    for(const k in S.sites){const s=S.sites[k],c={destroyed:'#475569',sealed:'#475569',damaged:COL.or,empty:COL.or,intact:'#FF2A6D'}[s.state];
      cx.fillStyle=c;
      if(s.tunnel){cx.fillStyle='#2a1420';cx.beginPath();cx.moveTo(s.x-26,GY);cx.lineTo(s.x-6,GY-22);cx.lineTo(s.x+4,GY-16);cx.lineTo(s.x+22,GY);cx.closePath();cx.fill();cx.strokeStyle=c;cx.lineWidth=1;cx.stroke();
        cx.fillStyle=s.state==='sealed'?'#94A3B8':'#000';cx.fillRect(s.x-12,GY-7,6,7);cx.fillRect(s.x+6,GY-7,6,7);if(s.state==='sealed'){cx.fillStyle=COL.cr;cx.fillRect(s.x-13,GY-9,8,2);cx.fillRect(s.x+5,GY-9,8,2)}}
      else if(k==='airbase'){cx.fillRect(s.x-16,GY-3,32,3);cx.fillRect(s.x-4,GY-9,8,6)}else if(k==='radar'){cx.fillRect(s.x-5,GY-6,10,6);cx.beginPath();cx.moveTo(s.x-7,GY-16);cx.lineTo(s.x+7,GY-10);cx.lineTo(s.x,GY-6);cx.fill()}else if(k==='c2'){cx.beginPath();cx.arc(s.x,GY,9,Math.PI,0);cx.fill()}else{cx.fillRect(s.x-9,GY-5,18,5);cx.fillRect(s.x-7,GY-9,12,3)}
      if(s.state==='destroyed'){cx.strokeStyle='#fff';cx.lineWidth=1.5;cx.beginPath();cx.moveTo(s.x-8,GY-14);cx.lineTo(s.x+8,GY+2);cx.moveTo(s.x+8,GY-14);cx.lineTo(s.x-8,GY+2);cx.stroke()}
      cx.font=F(10);cx.textAlign='center';cx.fillStyle=c;cx.fillText(mob?s.sh:s.label,Math.max(s.x,s.tunnel?40:26),GY+(13+s.row*12)*fz);
      if(s.bda&&!mob){cx.fillStyle=COL.gr;cx.fillText('BDA ✓',Math.max(s.x,20),GY+38)}
      if(S.locks.includes(k)&&s.state!=='destroyed'&&s.state!=='sealed'){const r=11+2*Math.sin(wt*6);cx.strokeStyle=COL.ye;cx.lineWidth=1.3;cx.strokeRect(s.x-r,GY-6-r,2*r,2*r);cx.beginPath();cx.moveTo(s.x,GY-6-r-5);cx.lineTo(s.x,GY-6+r+5);cx.moveTo(s.x-r-5,GY-6);cx.lineTo(s.x+r+5,GY-6);cx.stroke()}
    }
    // the defended asset and Indian sites
    drawAsset(wt);
    const bs=(x,c,h=7,w=12)=>{cx.fillStyle=c;cx.fillRect(x-w/2,GY-h,w,h)};
    bs(L.bmd[0],COL.cr,10,8);bs(L.kusha[0],COL.cy,9,7);bs(L.akash[0],COL.ye,7,7);bs(L.qrsam[0],COL.gr,6,9);bs(L.pinaka[0],COL.or,6,12);bs(L.lacm[0],COL.ye,5,12);bs(L.uas[0],COL.gr,4,10);
    cx.fillStyle=COL.gr;cx.beginPath();cx.arc(L.dew[0],GY-5,4,0,7);cx.fill();
    cx.fillStyle=COL.pu;cx.beginPath();cx.moveTo(L.bmr[0]-9,GY);cx.lineTo(L.bmr[0]-5,GY-20);cx.lineTo(L.bmr[0]+9,GY-14);cx.lineTo(L.bmr[0]+9,GY);cx.fill();cx.fillRect(L.c2[0]-8,GY-6,16,6);
    cx.font=F(10);cx.textAlign='center';
    [['bmd',COL.cr],['bmr',COL.pu],['kusha',COL.cy],['akash',COL.ye],['qrsam',COL.gr],['dew',COL.gr],['c2',COL.pu],['pinaka',COL.or],['lacm',COL.ye],['uas',COL.gr]].forEach(a=>{const s=L[a[0]];if(mob&&!s[3])return;cx.fillStyle=a[1];cx.fillText(s[1],s[0],GY+(13+s[2]*12)*fz)});
    const xm=x=>{cx.strokeStyle=COL.or;cx.lineWidth=2;cx.beginPath();cx.moveTo(x-7,GY-16);cx.lineTo(x+7,GY-2);cx.moveTo(x+7,GY-16);cx.lineTo(x-7,GY-2);cx.stroke()};
    for(const n in S.deg)xm(L[TSITE[n]][0]);if(S.pinLoss)xm(L.pinaka[0]);
    S.trucks.forEach((tk,i)=>{if(T>=tk.t&&T<tk.t+7){cx.fillStyle=COL.cr;cx.fillRect(tk.x-8,GY-6,12,6);cx.fillRect(tk.x+4,GY-4,5,4);if(!i){cx.font=F(9.5);cx.textAlign='left';cx.fillText('LAUNCH TRUCKS',tk.x-8,GY-26)}}});
    // space layer
    const ewx=240+30*Math.sin(wt*.2),pxx=S.running&&T>P.ret&&full?620-(T-P.ret)*55:540+25*Math.sin(wt*.15);
    sat(ewx,ay(950),COL.ye,mob?null:'IR EARLY-WARNING SAT');sat(pxx,ay(520),COL.gr,mob?null:'HYPERSPECTRAL (PIXXEL)');sat(735,ay(1150),COL.cy,mob?null:'NavIC');
    if(S.running&&T>P.ret&&full&&pxx>0){cx.fillStyle=COL.gr;cx.globalAlpha=.12;cx.beginPath();cx.moveTo(pxx,ay(520));cx.lineTo(pxx-45,GY);cx.lineTo(pxx+25,GY);cx.fill();cx.globalAlpha=1}
    S.flash=S.flash.filter(f=>f.until>T);for(const f of S.flash){const s=S.sites[f.site];cx.strokeStyle=COL.ye;cx.globalAlpha=.35+.35*Math.sin(wt*14);cx.lineWidth=1.2;cx.beginPath();cx.moveTo(ewx,ay(950));cx.lineTo(s.x,GY-8);cx.stroke();cx.globalAlpha=1;cx.fillStyle='#fff';cx.beginPath();cx.arc(s.x,GY-8,4+2*Math.sin(wt*14),0,7);cx.fill()}
    const awx=AX-185+22*Math.sin(wt*.6),awy=ay(13);
    if(S.aew){plane(awx,awy,Math.cos(wt*.6)>0?0:Math.PI,8,'#e2e8f0');label(mob?'AEW&C':'AEW&C · ISTAR',awx+12,awy-7,'#e2e8f0')}
    if(S.running){
      cx.lineWidth=.8;
      for(const th of S.threats){if(th.state!=='live'||th.x==null||th.kind==='st')continue;let sx=null,sy,c;
        if((th.row==='bm'&&T-th.t0>2.2)||th.kind==='sat'){sx=L.bmr[0];sy=GY-18;c=COL.pu}else if(S.aew&&(th.row==='ac'||th.row==='cm'||th.kind==='gb'||th.kind==='mald')){sx=awx;sy=awy;c='#e2e8f0'}else if(th.x>AX-240){sx=L.qrsam[0];sy=GY-8;c=COL.gr}
        if(sx!=null){cx.strokeStyle=c;cx.globalAlpha=dark&&sx!==awx?.04:.13;cx.beginPath();cx.moveTo(sx,sy);cx.lineTo(th.x,th.y);cx.stroke();cx.globalAlpha=1}}
      cx.strokeStyle=COL.pu;cx.globalAlpha=.3;cx.setLineDash([2,3]);[[L.bmr[0],GY-18],S.aew?[awx,awy]:null,[ewx,ay(950)]].forEach(p=>{if(!p)return;cx.beginPath();cx.moveTo(p[0],p[1]);cx.lineTo(L.c2[0],GY-6);cx.stroke()});cx.setLineDash([]);cx.globalAlpha=1;
    }
    if(T<S.ewSurge){cx.strokeStyle=COL.pu;cx.globalAlpha=.35+.25*Math.sin(wt*9);cx.lineWidth=2;cx.setLineDash([5,4]);cx.beginPath();cx.ellipse(AX,GY,300,GY-ay(5),0,Math.PI,2*Math.PI);cx.stroke();cx.setLineDash([]);cx.globalAlpha=1;label('EW SURGE',AX-300+6,GY-24,COL.pu)}
    if(full&&T>P.plot&&T<P.ret&&!S.early){const a=Math.min(1,(T-P.plot)/3);cx.strokeStyle=COL.ye;cx.globalAlpha=.5;cx.setLineDash([3,5]);cx.lineWidth=1;
      [[95,AX+25,580],[215,AX+30,150]].forEach(b=>{cx.beginPath();for(let i=0;i<=40*a;i++){const u=1-i/40,x=b[0]+(b[1]-b[0])*u,y=ay(b[2]*4*u*(1-u));i?cx.lineTo(x,y):cx.moveTo(x,y)}cx.stroke()});
      cx.setLineDash([]);cx.globalAlpha=1;if(T<P.strike)label('BACK-PLOT → LAUNCH ORIGIN',300,ay(330),COL.ye,'center')}
    // threats
    const seen={},cnt={};
    for(const th of S.threats)if(th.state==='live'&&T>=th.t0){const g=th.row==='bm'?'bm:'+th.label:th.kind==='decoy'?'dr':th.kind;cnt[g]=(cnt[g]||0)+1}
    for(const th of S.threats){if(th.state!=='live'||th.x==null||T<th.t0)continue;const k=th.kind,c=k==='sat'?'#FDA4AF':th.open?'#94A3B8':'#FF5A7A';
      if(k==='sat'){sat(th.x,th.y,c,'HOSTILE RECON SAT');continue}
      trail(th.trail,c,th.row==='bm'?1.4:1,k==='fpv'?.85:.55);
      if(th.row==='ac')plane(th.x,th.y,ang(th.trail,1),k==='ucav'?5.5:7,k==='st'?'#FFB3C6':c);
      else if(th.row==='dr'||k==='decoy'){const s=k==='jdr'?3.6:k==='fpv'?2.6:3;cx.fillStyle=c;cx.fillRect(th.x-s/2,th.y-s/2,s,s)}
      else tri(th.x,th.y,ang(th.trail,1),th.row==='bm'?6:k==='gb'||k==='mald'?4:4.5,c);
      if(th.split){cx.fillStyle='#FDA4AF';for(let i=0;i<4;i++)cx.fillRect(th.x-7+i*4.5,th.y+3+(i%2)*3,1.6,1.6)}
      if(S.pick===th){cx.strokeStyle='#fff';cx.lineWidth=1.2;cx.beginPath();cx.arc(th.x,th.y,9,0,7);cx.stroke()}
      if(th.row==='bm'){const g='bm:'+th.label;if(th.open&&!mob)label(th.id+' → OPEN GROUND',th.x+8,th.y-6,c);else if(!seen[g]&&!th.open){seen[g]=1;label(cnt[g]>1?th.label+' ×'+cnt[g]:th.label+' '+th.id,th.x+8,th.y-6,c)}}
      else{const g=k==='decoy'?'dr':k;if(!seen[g]&&GL[g]){seen[g]=1;const gp=GP[g];label(GL[g]+' ×'+cnt[g],th.x+gp[0],th.y+gp[1]*Math.min(fz,1.6),c,gp[2])}}
    }
    // interceptors
    for(const s of S.shots){const u=Math.min(1,(T-s.t0)/(s.t1-s.t0));
      if(s.kind==='beam'){if(s.th.state!=='live'||s.th.x==null)continue;cx.strokeStyle='#fff';cx.lineWidth=1;cx.beginPath();cx.moveTo(L.dew[0],GY-7);cx.lineTo(s.th.x,s.th.y);cx.stroke();cx.strokeStyle=s.c;cx.lineWidth=4;cx.globalAlpha=.35+.25*Math.sin(wt*40);cx.stroke();cx.globalAlpha=1;cx.fillStyle='#fff';cx.beginPath();cx.arc(s.th.x,s.th.y,2+3*u,0,7);cx.fill();continue}
      if(u>=1)continue;
      if(s.kind==='gun'){cx.strokeStyle=COL.ye;cx.lineWidth=1.2;cx.setLineDash([3,6]);cx.lineDashOffset=-wt*120;cx.beginPath();cx.moveTo(s.from[0],s.from[1]);cx.lineTo(s.to[0]+(Math.random()-.5)*4,s.to[1]+(Math.random()-.5)*4);cx.stroke();cx.setLineDash([]);continue}
      const cxp=s.from[0]+(s.to[0]-s.from[0])*.12,cyp=s.to[1]-(s.kind==='idrone'?4:0);
      for(let k=0;k<s.n;k++){const v=Math.max(0,u-k*.09);if(k&&v<=0)continue;const X=q2(v,s.from[0],cxp,s.to[0])+k*3,Y=q2(v,s.from[1],cyp,s.to[1]);
        cx.strokeStyle=s.c;cx.lineWidth=1.3;cx.globalAlpha=.8;cx.beginPath();cx.moveTo(s.from[0]+k*3,s.from[1]);for(let i=1;i<=14;i++){const w=v*i/14;cx.lineTo(q2(w,s.from[0],cxp,s.to[0])+k*3,q2(w,s.from[1],cyp,s.to[1]))}cx.stroke();cx.globalAlpha=1;
        if(s.kind==='idrone'){cx.fillStyle=s.c;cx.fillRect(X-2,Y-2,4,4)}else tri(X,Y,Math.atan2(q2(v+.02,s.from[1],cyp,s.to[1])-Y,q2(v+.02,s.from[0],cxp,s.to[0])+k*3-X),4.5,'#fff')}
    }
    // CAP fighters
    S.fgt.forEach((f,i)=>{if(f.state==='done'||T<f.t0)return;const y=ay(f.alt);trail(f.trail,COL.cy,1.2,.6);plane(f.x,y,ang(f.trail,-1),7.5,COL.cy);if(!i)label(`CAP ×${S.fgt.reduce((a,g)=>a+g.mis,0)}`,f.x+10,y-9,COL.cy)});
    // strike weapons
    for(const b of S.blue){if(b.state!=='live'||b.x==null)continue;trail(b.trail,b.col,b.kind==='msl'?1.5:1,.65);const air=b.kind==='ac'||b.kind==='ucav'||b.kind==='male';
      if(air)plane(b.x,b.y,ang(b.trail,-1),b.kind==='male'?6:7.5,b.col);else if(b.kind==='dr'||b.kind==='shell'){cx.fillStyle=b.col;cx.fillRect(b.x-1.5,b.y-1.5,3,3)}else tri(b.x,b.y,ang(b.trail,-1),b.kind==='msl'?5.5:4,b.col);
      if(b.lbl&&(!mob||air||b.kind==='msl'))label(b.tag||b.label.toUpperCase(),b.x+(air?10:-8),b.y-7,b.col,air?'left':'right');
      if(b.bda){cx.fillStyle=COL.gr;cx.globalAlpha=.16;cx.beginPath();cx.moveTo(b.x,b.y);cx.lineTo(b.x-22,GY);cx.lineTo(b.x+22,GY);cx.fill();cx.globalAlpha=1}
    }
    for(const f of S.fx){const u=(T-f.t)/1.1;cx.strokeStyle=f.c;cx.lineWidth=2*(1-u);cx.globalAlpha=1-u;cx.beginPath();cx.arc(f.x,f.y,f.r*u+2,0,7);cx.stroke();cx.fillStyle='#fff';cx.globalAlpha=Math.max(0,.9-u*3);cx.beginPath();cx.arc(f.x,f.y,f.r*.35,0,7);cx.fill();cx.globalAlpha=1}
    // ---- HUD in screen pixels ----
    cx.setTransform(dpr*hs,0,0,dpr*hs,0,0);
    const fs=(s,b)=>`${b?'bold ':''}${s}px ${FONT}`;
    cx.textAlign='left';cx.font=fs(mob?14:17,1);cx.fillStyle='#fff';cx.fillText(idle?'STANDBY':clock(),8,mob?18:24);
    cx.font=fs(mob?10:11);cx.fillStyle=S.stage>=0?STAGES[S.stage].c:'#7c93b0';
    const l2=idle?(mob?'1 s ≈ '+CLOCK+' s · scales compressed':'notional clock · 1 s ≈ '+CLOCK+' s · scales compressed'):(full?STAGES[Math.max(0,S.stage)].t:'TIER '+S.o.tier+' DRILL')+(mob?'':' · '+S.A.short+' · '+S.Z.label)+(paused?'  ⏸ PAUSED':'');
    cx.fillText(l2,8,mob?32:40);let hr=cx.measureText(l2).width+12;
    let hy=mob?46:56;const chip=(t,c)=>{cx.font=fs(mob?10:11,1);const w=cx.measureText(t).width;hr=Math.max(hr,w+18);cx.fillStyle='#030916';cx.globalAlpha=.85;cx.fillRect(6,hy-11,w+8,15);cx.globalAlpha=1;cx.strokeStyle=c;cx.lineWidth=1;cx.strokeRect(6,hy-11,w+8,15);cx.fillStyle=c;cx.fillText(t,10,hy);hy+=19};
    if(dark)chip(`RADARS DARK ${mmss((S.emcon-T)*CLOCK)}`,COL.or);
    if(T<S.ewSurge)chip(`EW SURGE ${mmss((S.ewSurge-T)*CLOCK)}`,COL.pu);
    if(S.fgt.some(f=>f.state!=='done'))chip(`CAP AIRBORNE · ${S.fgt.reduce((a,f)=>a+f.mis,0)} AAM`,COL.cy);
    if(S.early&&S.stage<3&&full)chip('STRIKE LAUNCHED ON WARNING',COL.cr);
    if(!S.aew)chip('NO AEW&C: LOW FLYERS SEEN LATE','#94a3b8');
    hud.r=hr*hs;hud.b=(hy-12)*hs;
    if(!mob&&!fill){const lx=cw-214,ly=10;cx.font=fs(10.5);cx.fillStyle='#030916';cx.globalAlpha=.85;cx.fillRect(lx-6,ly-2,214,84);cx.globalAlpha=1;cx.strokeStyle='#1e3a5f';cx.lineWidth=1;cx.strokeRect(lx-6,ly-2,214,84);
      for(let n=1;n<=5;n++){const on=act===n,y=ly+12+(n-1)*15.5;cx.textAlign='left';cx.fillStyle=S.deg[n]?COL.or:ROE[n]==='hold'?'#64748b':TC[n];cx.globalAlpha=on?1:.75;cx.font=fs(10.5,on);cx.fillText((on?'▶ ':'  ')+'T'+n+' '+['ABM · ASAT','S-400 → KUSHA','MRSAM → AKASH-NG','QRSAM · VL-SRSAM · DEW','VSHORADS · GUNS · DRONES'][n-1],lx,y);cx.globalAlpha=1}}
    if(idle&&!fill){cx.textAlign='center';cx.font=fs(mob?12:13,1);cx.fillStyle='#FCEE09';cx.fillText('▶ LAUNCH SALVO  or  DRILL A TIER',cw/2,ch*.42);cx.font=fs(mob?10:11);cx.fillStyle='#94a3b8';cx.fillText('tap any track or site during a run to inspect it',cw/2,ch*.42+(mob?16:18))}
  }

  // ---- tap or click a track or site to inspect it ----
  function nextLayer(th){
    for(const w of (WK[th.kind]||[])){if(th.tried[w.id]||ROE[w.t]==='hold'||S.mag[w.id]<1)continue;
      const pk=Math.min(.97,w.pk[th.kind]*(S.P.mult[th.row]||1)*(th.man||1)*(S.deg[w.t]||1)*(w.g==='cuas'?S.A.pd:1));return `T${w.t} ${w.n} · ${Math.round(pk*100)}% a shot`}
    return th.row==='ac'?'nothing left that reaches it':'no layer left — it gets through unless a shot already in the air hits';
  }
  function pick(e){
    if(!S)return;const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,wx=view.x0+px/camK,wy=camY0+py/camK,rad=22/camK;
    let best=null,bd=rad,html=null;
    for(const th of S.threats){if(th.state!=='live'||th.x==null||S.T<th.t0)continue;const d=Math.hypot(th.x-wx,th.y-wy);if(d<bd){bd=d;best=th}}
    const close=`<button class="text-slate-400 px-1" aria-label="Close" onclick="SIM.unpick()">✕</button>`;
    if(best){const th=best,eta=Math.max(0,(th.t0+th.dur-S.T)*CLOCK);
      html=`<div class="flex justify-between gap-3"><b style="color:#FF5A7A">${th.label} ${th.id}</b>${close}</div><div class="text-slate-400">${NAME[th.kind]}${th.cl?' · cluster warhead':''}${th.man&&th.man<1?' · manoeuvres':''}${th.ewF!=null&&th.ewF<.2?' · ignores jamming':''}</div>
        <div>Altitude ${fmtAlt(th.alt)} · ${th.row==='ac'?'leaves in':'lands in'} ${mmss(eta)}</div>
        <div class="${th.eng?'text-[#05D5AA]':'text-[#FCEE09]'}">${th.eng?`Engaged by ${th.eng.w===FGT?'CAP':'T'+th.eng.w.t} ${th.eng.w.n}${th.eng.n>1?' ×'+th.eng.n:''}`:th.open?'Heading for open ground: not engaged':'Next: '+nextLayer(th)}</div>
        ${th.tgtL?`<div style="color:${COL.or}">Aimed at ${L[th.tgtL][1]}</div>`:''}${th.row==='decoy'?'<div class="text-slate-500">A decoy: the radar cannot tell it from the real thing.</div>':''}`}
    else if(wy>GY-34){
      for(const k in S.sites){const s=S.sites[k];if(Math.abs(s.x-wx)<Math.max(12,14/camK))html=`<div class="flex justify-between gap-3"><b style="color:#FF2A6D">${s.label}</b>${close}</div><div class="text-slate-400">${s.note} · ${s.hard?'needs a penetrator':'lethal radius '+s.lr+' m'}</div><div>${s.state==='empty'?'empty hide':s.state} · ${s.impacts.length} weapons arrived, ${s.lost} shot down</div>`}
      if(!html)for(const n of [1,2,3,4]){const key=TSITE[n],x=L[key][0];if(Math.abs(x-wx)<Math.max(9,12/camK))html=`<div class="flex justify-between gap-3"><b style="color:${TC[n]}">Tier ${n} · ${L[key][1]}</b>${close}</div><div>${WPN.filter(w=>w.t===n).map(w=>`${w.n}: ${w.inf?'∞':S.mag[w.id]+'/'+S.cap[w.id]}`).join(' · ')}</div><div>Rules: ${ROE[n].toUpperCase()}${S.deg[n]?` · <span style="color:${COL.or}">${S.deg[n]<.3?'nearly blind':'damaged'}</span>`:''}</div>`}
      if(!html&&Math.abs(wx-AX)<S.A.spread*.6)html=`<div class="flex justify-between gap-3"><b>${S.A.label}</b>${close}</div><div class="text-slate-400">${S.A.note}</div><div>${S.A===ASSET.base?`${S.jets-S.dmg.jets} of ${S.jets} jets intact · runway ${S.dmg.craters>=3?'closed':'open'}`:`${S.dmg.hits} impacts · ${S.dmg.crit} critical sites hit`}</div>`;
    }
    const el=document.getElementById('sim-pick');S.pick=best;
    if(!html){el.classList.add('hidden');return}
    el.innerHTML=html;el.classList.remove('hidden');pickT=performance.now();
    const w=el.offsetWidth,h=el.offsetHeight,lx=Math.max(4,Math.min(r.width-w-4,px+12));let ty=Math.max(4,Math.min(r.height-h-4,py-h-12<4?py+16:py-h-12));
    if(lx<hud.r&&ty<hud.b+4&&hud.b+6+h<=r.height-4)ty=hud.b+6; // never cover the clock or the status chips
    el.style.left=lx+'px';el.style.top=ty+'px';
    if(!S.running&&!raf)draw(performance.now());
  }
  function unpick(){if(S)S.pick=null;document.getElementById('sim-pick').classList.add('hidden')}

  function loop(once){
    cancelAnimationFrame(raf);
    const tick=now=>{
      const vis=fill||!document.getElementById('tab-sim').classList.contains('hidden');
      if(S.running&&!paused&&vis){let dt=Math.min(.05,(now-last)/1000)*speed*PACE;const n=Math.ceil(dt/.02);for(let i=0;i<n&&S.running;i++)step(dt/n)}
      last=now;if(vis){draw(now);if(now-uiT>250){uiT=now;ui()}if(pickT&&now-pickT>7000){pickT=0;unpick()}}
      if(S.running||(!reduce&&vis))raf=requestAnimationFrame(tick);else raf=null;
    };
    if(once===true){draw(performance.now());if(!reduce)raf=requestAnimationFrame(tick)}else raf=requestAnimationFrame(tick);
  }
  const $=id=>document.getElementById(id);
  const opts=()=>({posture:$('sim-posture').value,size:$('sim-size').value,acc:$('sim-acc').value,asset:$('sim-asset').value,doc:$('sim-doc').value,pri:$('sim-pri').value,
    bmd:+$('sim-bmd').value,sam:+$('sim-sam').value,cuas:+$('sim-cuas').value,aew:$('sim-aew').checked});
  function preset(){const A=ASSET[$('sim-asset').value]||ASSET.city;['bmd','sam','cuas'].forEach(k=>$('sim-'+k).value=A.dens[k]);sliders()}
  function sliders(){['bmd','sam','cuas'].forEach(k=>$('v-'+k).textContent='×'+(+$('sim-'+k).value))}
  function notes(){
    const o=opts(),Z=SCN[o.size]||SCN.raid,A=ASSET[o.asset];
    $('sim-posture-note').innerHTML=`<span class="text-slate-300">${Z.note}</span> <span class="text-slate-400">${A.short}: ${A.note}</span> <span class="text-slate-500">Enemy air defence: ${Z.redL}.</span>`;
    $('sim-setup-sum').textContent=`${A.short} · ${Z.label.replace(' pattern','')} · BMD ×${o.bmd} · SAM ×${o.sam} · C-UAS ×${o.cuas}`;
  }
  function reset(){
    cancelAnimationFrame(raf);raf=null;paused=false;S=newState({...opts(),mode:'idle',seed},false);
    $('sim-log').innerHTML='<div class="text-slate-500">Log is empty. Launch the salvo or drill a tier.</div>';
    $('sim-summary').classList.add('hidden');unpick();
    const pb=$('sim-pause');pb.disabled=true;pb.textContent='⏸ PAUSE';
    notes();setStage(-1);status('STANDBY — set up, then launch the salvo',COL.gr);score();mags();plots();bench();modelTable();roeUI();ui();loop(true);
  }
  function start(mode,tier){
    if(mcBusy)return;reset();seed++;S=newState({...opts(),mode,tier,seed},false);
    $('sim-log').innerHTML='';build();S.running=true;
    $('sim-pause').disabled=false;last=performance.now();score();mags();plots();ui();loop();fx('start',{mode,tier});
    if(mob&&!fill){const d=$('sim-setup');if(d)d.open=false;cv.scrollIntoView({behavior:reduce?'auto':'smooth',block:'center'})}
  }
  function monteCarlo(){
    if(mcBusy)return;const N=100,o=opts(),btn=$('sim-mc'),keys=['bm','cm','dr','fpv','ac','open','fail','perBM','sting','deg','strike','leak','tgt','def'],sum={},cnt={};let i=0,lmin=1e9,lmax=0;
    keys.forEach(k=>{sum[k]=0;cnt[k]=0});mcBusy=true;btn.disabled=true;
    const chunk=()=>{const keep=S,t0=performance.now();
      while(i<N&&performance.now()-t0<40){S=newState({...o,mode:'full',seed:5000+i},true);build();while(!S.done)step(.04);const m=metrics(S);keys.forEach(k=>{if(m[k]!=null){sum[k]+=m[k];cnt[k]++}});lmin=Math.min(lmin,m.leak);lmax=Math.max(lmax,m.leak);i++}
      S=keep;AX=S.A.ax;L=S.A.L;btn.textContent=`RUNNING ${i}/${N}…`;
      if(i<N)setTimeout(chunk,0);else{mcRes={n:N,leakMin:lmin,leakMax:lmax,label:`${ASSET[o.asset].short} · ${POSTURE[o.posture].label} · your sizing and rules · no live actions`};keys.forEach(k=>mcRes[k]=cnt[k]?sum[k]/cnt[k]:null);mcBusy=false;btn.disabled=false;btn.textContent='▶ RUN 100 TRIALS';bench()}};
    chunk();
  }
  function setPaused(v){if(!S||!S.running)v=false;if(paused===!!v)return;paused=!!v;const b=$('sim-pause');if(b)b.textContent=paused?'▶ RESUME':'⏸ PAUSE';last=performance.now();fx('pause',{paused})}
  // a light read-out for the battle HUD (polled a few times a second)
  function snap(){
    if(!S)return null;const c=S.st.cls,T=S.T,tiers=[1,2,3,4,5].map(n=>{let left=0,cap=0,inf=false;for(const w of WPN)if(w.t===n){if(w.inf)inf=true;else{left+=S.mag[w.id];cap+=S.cap[w.id]}}
      return{n,left,cap,inf,deg:S.deg[n]||0,roe:ROE[n],dark:T<S.emcon&&n<=4,c:TC[n]}});
    return{running:S.running,done:S.done,paused,mode:S.o.mode,tier:S.o.tier,T,clock:clock(),stage:S.stage,act:S.running?S.autoTier:0,speed,
      def:defScore(S),grade:gradeD(defScore(S)),leak:c.bm.leak+c.cm.leak+c.gb.leak+c.dr.leak,down:['bm','cm','gb','dr','ac'].reduce((a,k)=>a+c[k].kill+c[k].ew,0),
      inbound:S.threats.filter(t=>t.state==='live'&&t.row!=='sat').length,
      passed:S.st.passed,tgt:Object.values(S.sites).filter(x=>x.state==='destroyed'||x.state==='sealed').length,tiers,asset:S.A.short,pattern:S.Z.label,base:S.A===ASSET.base,dmg:{...S.dmg},jets:S.jets,vx0:view.x0,vx1:view.x1,ax:S.A.ax}
  }
  function selectTier(n,fromSim){
    focus=n;const d=TIERS[n];
    document.querySelectorAll('#tier-btns button').forEach((b,i)=>b.setAttribute('aria-pressed',i+1===n));
    $('tier-card').innerHTML=`
      <div class="flex flex-wrap items-center gap-2"><span class="tag" style="color:${d.c};border-color:${d.c};background:${d.c}22">${fromSim?'ENGAGING NOW':'LAYER'} // 0${n}</span><h3 class="font-orbitron text-sm sm:text-base font-bold text-white">${d.name}</h3></div>
      <p class="text-sm text-slate-300 mt-2">${d.desc}</p>
      <div class="grid grid-cols-2 gap-2 font-mono-tech text-xs mt-3">
        <div class="bg-slate-950 p-2 border border-slate-800"><span class="text-slate-400 block">ALTITUDE</span><span class="text-white">${d.alt}</span></div>
        <div class="bg-slate-950 p-2 border border-slate-800"><span class="text-slate-400 block">REACH</span><span class="text-[#00F0FF]">${d.range}</span></div></div>
      <div class="flex flex-wrap gap-1.5 mt-3">${d.systems.map(s=>`<span class="px-2 py-1 bg-slate-950 border border-slate-700 font-mono-tech text-xs text-white">${s}</span>`).join('')}</div>
      <div class="border-l-4 p-2.5 mt-3 font-mono-tech text-xs text-slate-300 bg-slate-950/80 space-y-0.5" style="border-color:${d.c}"><span class="block mb-1" style="color:${d.c}">SINGLE-SHOT KILL PROBABILITY IN THE MODEL</span>${WPN.filter(w=>w.t===n).map(w=>`<div><span class="text-white">${w.n}:</span> ${Object.entries(w.pk).map(([k,v])=>`${NAME[k]} ${Math.round(v*100)}%`).join(' · ')}</div>`).join('')}</div>`;
    if(!fromSim){$('sim-drill').textContent='▶ DRILL T'+n;if(S&&!S.running){S.autoTier=0;if(!raf)draw(performance.now())}}
  }
  const ROEC={free:['FREE','#05D5AA'],tight:['TIGHT','#FCEE09'],hold:['HOLD','#FF2A6D']};
  function roeUI(){
    $('sim-roe').innerHTML=`<span class="text-slate-400 mr-1">RULES OF ENGAGEMENT</span>`+[1,2,3,4,5].map(n=>{const r=ROEC[ROE[n]];return `<button class="roe-btn" data-t="${n}" style="border-color:${TC[n]}88" aria-label="Tier ${n} rules: ${r[0]}, tap to change"><span style="color:${TC[n]}">T${n}</span> <b style="color:${r[1]}">${r[0]}</b></button>`}).join('')+`<span class="text-slate-500 basis-full sm:basis-auto">FREE fires at all · TIGHT skips likely decoys (and ~1 in 8 real tracks) · HOLD saves rounds</span>`;
  }
  function viewUI(){$('view-btns').innerHTML=[['auto','AUTO'],['def','DEFENCE'],['str','STRIKE'],['all','ALL']].map(([k,t])=>`<button class="view-btn" data-v="${k}" aria-pressed="${VIEW===k}">${t}</button>`).join('')}
  function init(){
    cv=$('sim-canvas');cx=cv.getContext('2d');
    const r=rngF(42);for(let i=0;i<110;i++)stars.push([r()*Wd,r()*ay(60),.2+r()*.6]);
    for(let i=0;i<170;i++){const u=r()*1400,y=r();stars.push(i<120?[u<700?u-700:u+300,y*ay(60),.2+r()*.6]:[u/1.4,-260*y,.2+r()*.6])} // sky beyond the frame, seen only full screen
    $('stages').innerHTML=STAGES.map((s,i)=>`<div class="px-2 py-1.5 bg-slate-950 border-2 transition min-w-0" style="border-color:#1E293B"><div class="font-mono-tech text-[10px] flex justify-between gap-1" style="color:${s.c}"><span>0${i+1}</span><span class="st-on" style="visibility:hidden">●</span></div><div class="font-orbitron font-bold text-[10.5px] sm:text-[12px] text-white leading-tight truncate">${s.t.replace(/^\d\. /,'')}</div><p class="hidden lg:block text-[12px] text-slate-400 leading-snug">${s.d}</p></div>`).join('');
    $('tier-btns').innerHTML=[1,2,3,4,5].map(n=>`<button class="btn" style="color:${TC[n]};border-color:${TC[n]}88;padding:5px 8px" aria-pressed="false" aria-label="Tier ${n} details" onclick="SIM.selectTier(${n})">T${n}</button>`).join('');
    $('sim-posture').innerHTML=Object.entries(POSTURE).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('');
    $('sim-size').innerHTML=`<optgroup label="Baseline">${['raid','mass'].map(k=>`<option value="${k}">${SCN[k].label}: ${SCN[k].opt}</option>`).join('')}</optgroup><optgroup label="Real-world patterns">${['ru','ua','ir','us'].map(k=>`<option value="${k}">${SCN[k].label}: ${SCN[k].opt}</option>`).join('')}</optgroup>`;
    $('sim-asset').innerHTML=Object.entries(ASSET).map(([k,a])=>`<option value="${k}">${a.label}</option>`).join('');
    $('sim-pri').innerHTML=Object.entries(PRI).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('');
    preset();
    const st=document.createElement('style');st.textContent=`#tier-btns .btn[aria-pressed="true"],.view-btn[aria-pressed="true"]{background:#e2e8f0!important;color:#020617!important}`;document.head.appendChild(st);
    $('sim-legend').innerHTML=[['#FF5A7A','hostile'],['#94A3B8','left alone / failed'],['#fff','interceptor'],[COL.cy,'CAP / Indian jets'],[COL.ye,'sensor cue'],[COL.or,'Indian site hit']].map(l=>`<span><span style="display:inline-block;width:10px;height:3px;background:${l[0]};vertical-align:middle;margin-right:5px"></span>${l[1]}</span>`).join('');
    hist();viewUI();
    $('sim-go').onclick=()=>start('full');
    $('sim-drill').onclick=()=>start('drill',focus);
    $('sim-reset').onclick=reset;
    $('sim-mc').onclick=monteCarlo;
    $('sim-pause').onclick=()=>setPaused(!paused);
    $('sim-speed').onchange=e=>speed=+e.target.value;
    const changed=()=>{if(mcBusy)return;mcRes=null;reset()};
    ['sim-posture','sim-size','sim-acc','sim-doc','sim-pri','sim-aew'].forEach(id=>$(id).onchange=changed);
    $('sim-asset').onchange=()=>{preset();changed()};
    ['bmd','sam','cuas'].forEach(k=>{$('sim-'+k).oninput=sliders;$('sim-'+k).onchange=changed});
    $('sim-preset').onclick=()=>{preset();changed()};
    $('sim-actions').onclick=e=>{const b=e.target.closest('[data-act]');if(b)act(b.dataset.act)};
    $('sim-roe').onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;const n=+b.dataset.t;ROE[n]={free:'tight',tight:'hold',hold:'free'}[ROE[n]];roeUI();mags();if(!S.running){mcRes=null;bench()}log(`Tier ${n} rules of engagement: ${ROE[n].toUpperCase()}`,TC[n])};
    $('view-btns').onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;VIEW=b.dataset.v;viewUI();if(!raf)loop(true)};
    cv.addEventListener('click',pick);
    addEventListener('resize',()=>{if(!raf)draw(performance.now())});
    reset();selectTier(1);
  }
  return{init,selectTier,start,reset,unpick,act,setPaused,snap,tierFocus:()=>focus,
    setFill:v=>{fill=!!v;if(cv){cv.style.height=fill?'100%':'';draw(performance.now())}},
    onFx:f=>{fxL.add(f);return()=>{fxL.delete(f)}},
    _mc:(o,N=100)=>{const A=ASSET[o.asset||'city'];o={acc:'test',doc:'auto',pri:'bal',aew:true,asset:'city',...A.dens,...o};const keep=S,keys=['bm','cm','dr','fpv','ac','open','fail','perBM','sting','deg','strike','leak','tgt','def','jets','craters','hits','crit'],sum={},cnt={},K={},used={},TS={};keys.forEach(k=>{sum[k]=0;cnt[k]=0});
      for(let i=0;i<N;i++){S=newState({...o,mode:'full',seed:5000+i},true);build();while(!S.done)step(.04);const m=metrics(S);keys.forEach(k=>{if(m[k]!=null){sum[k]+=m[k];cnt[k]++}});
        for(const k in S.st.k){const a=S.st.k[k],b=K[k]=K[k]||{n:0,kill:0,ew:0,leak:0,fail:0,skip:0};for(const f in a)b[f]+=a[f]}for(const w of WPN)used[w.id]=(used[w.id]||0)+(S.cap[w.id]===Infinity?0:S.cap[w.id]-S.mag[w.id])/N;for(const n in S.st.tier){TS[n]=TS[n]||{s:0,k:0};TS[n].s+=S.st.tier[n].s/N;TS[n].k+=S.st.tier[n].k/N}}
      S=keep;if(S){AX=S.A.ax;L=S.A.L}const r={};keys.forEach(k=>r[k]=cnt[k]?sum[k]/cnt[k]:null);r.K=K;r.used=used;r.tier=TS;return r},
    _roe:(n,v)=>{ROE[n]=v;roeUI()},_tap:kind=>{const th=S.threats.find(t=>t.state==='live'&&t.x!=null&&S.T>=t.t0&&(!kind||t.kind===kind)&&t.x>view.x0+20&&t.x<view.x1-20);return th?{x:(th.x-view.x0)*camK,y:(th.y-camY0)*camK,id:th.id}:null},
    wake:()=>{last=performance.now();if(!raf)loop(true)},_adv:sec=>{if(!S)return;const end=S.T+sec;while(S.running&&S.T<end)step(.04)},_dbg:()=>({T:S.T,running:S.running,stats:S.st,sites:S.sites,deg:S.deg,pin:S.pinLoss,m:metrics(S),mc:mcRes,mcBusy,scn:S.o.size,asset:S.o.asset,dmg:S.dmg,fgt:S.fgt.map(f=>({s:f.state,m:f.mis,x:f.x})),emcon:S.emcon,early:S.early,cam:{...cam},view:{...view},fill,fz,mob})};
})();

export { SIM };
