/* ============================================================
   Echoes of Unity — overhaul stage V5: all 78 Kinari
   assets/kinari.js (loaded after humanoids.js, before world.js)

   One data-driven sculpted factory for every canonical Kinari
   form (8 starters + 70 roster forms in B3_LINES). Bodies and
   heads are FUSED SDF surfaces (Sculpt.meshSDF smooth-union of
   ellipsoids/capsules) with painted colour zones (belly, back,
   spots, stripes, socks); ears, manes, wings, tails, horns,
   antlers, trunks and claws are leaf shards / tapered tubes /
   bevelled plates merged by material per segment. Segment
   geometries are cached per species and shared by wild spawns,
   the companion, sanctuary residents and Codex portraits, so
   each species is built once. A whole Kinari is ~8-16 meshes
   (was 30-70 primitive assemblies) at a phone budget of
   roughly 3-7k triangles per species.

   The rig contract matches the previous builders exactly:
   userData.rig {bodyG, head, tail, legFL/FR/BL/BR {hip,knee},
   wingL, wingR, hoverH, hop, ampMul}, forward +X, so gait,
   mounting (seated rider, seat from bounding box), portraits
   and the tutorial all work unchanged. world.js makeKinariMesh
   delegates here for canonical species and keeps the old
   builders as fallback (legacy migrated species, load failure).
   Shades/abominations are built elsewhere and stay shadowy.
   ============================================================ */
(function(){
'use strict';
var S = window.Sculpt;
if(!S || typeof THREE === 'undefined') return;

function E(cx,cy,cz,rx,ry,rz){ return S.sdEllipsoid(cx,cy,cz,rx,ry,rz); }
function C(ax,ay,az,bx,by,bz,r1,r2){ return S.sdCapsule(ax,ay,az,bx,by,bz,r1,r2===undefined?r1:r2); }
function U(list,k){ return S.union(list,k||0.05); }
function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function lerpC(a,b,t){ return new THREE.Color(a).lerp(new THREE.Color(b),t); }
function hexOf(c){ return c.getHex(); }

/* ---------- materials: few, shared, vertex-colour driven ---------- */
var matCache = {};
function mat(kind, hex){
  var key = kind+'|'+(hex||0);
  if(matCache[key]) return matCache[key];
  var o = { color:0xffffff, vertexColors:true, roughness:.82, side:THREE.DoubleSide, metalness:0, envMapIntensity:.42 };
  if(kind==='fur'){ o.roughness=.88; } /* painted zones carry the fur; a strand map read as dark blotches at this scale */
  if(kind==='leaf'){ o.roughness=.85; o.side=THREE.DoubleSide; }
  if(kind==='hard'){ o.roughness=.55; o.envMapIntensity=.6; }
  if(kind==='stone'){ o.roughness=.95; o.envMapIntensity=.3; if(window.ART&&ART.rockTex) o.map=ART.rockTex; }
  if(kind==='eye'){ o.roughness=.18; o.envMapIntensity=1.1; }
  if(kind==='glow'){ o.roughness=.35; o.emissive=hex||0xffffff; o.emissiveIntensity=.85; o.envMapIntensity=.7; }
  if(kind==='flame'){ o.roughness=.5; o.emissive=hex||0xe0652f; o.emissiveIntensity=.55; o.side=THREE.DoubleSide; }
  if(kind==='membrane'){ o.roughness=.6; o.transparent=true; o.opacity=.9; o.side=THREE.DoubleSide; o.envMapIntensity=.7; }
  if(kind==='ice'){ o.roughness=.2; o.transparent=true; o.opacity=.92; o.emissive=0x2c5a74; o.emissiveIntensity=.3; o.envMapIntensity=1.0; }
  var m = new THREE.MeshStandardMaterial(o);
  m.userData.envBase = m.envMapIntensity;
  matCache[key]=m; return m;
}

/* ---------- geometry helpers (all cached / merged) ---------- */
function primGeo(geo){
  if(!geo.attributes.color){
    var n=geo.attributes.position.count, c=new Float32Array(n*3);
    for(var i=0;i<n;i++){ c[i*3]=c[i*3+1]=c[i*3+2]=1; }
    geo.setAttribute('color', new THREE.BufferAttribute(c,3));
  }
  return geo;
}
function ballGeo(r,sx,sy,sz){ var g=new THREE.SphereGeometry(r,10,8); g.scale(sx||1,sy||1,sz||1); return primGeo(g); }
function coneGeo(r,h,seg){ return primGeo(new THREE.ConeGeometry(r,h,seg||10)); }
function torusGeo(r,t,arc){ return primGeo(new THREE.TorusGeometry(r,t,6,14,arc||Math.PI*2)); }
function octaGeo(r){ return primGeo(new THREE.OctahedronGeometry(r)); }
function cylGeo(r1,r2,h){ return primGeo(new THREE.CylinderGeometry(r1,r2,h,12)); }

/* Merge parts [{geo,mat,tint,x,y,z,rx,ry,rz,sx,sy,sz}] into one
   mesh per material; merged geometry cached by segKey so every
   instance of a species shares it. */
var segCache = {};
function segmentMeshes(parts, segKey){
  var byMat = {};
  parts.forEach(function(p){ (byMat[p.mat]=byMat[p.mat]||[]).push(p); });
  var grp = new THREE.Group();
  Object.keys(byMat).forEach(function(k){
    var ck = segKey+'|'+k, geo = segCache[ck];
    if(!geo){
      geo = S.mergeGeoms(byMat[k]);
      var pa=geo.attributes.position, uv=new Float32Array(pa.count*2);
      for(var i=0;i<pa.count;i++){ uv[i*2]=(pa.getX(i)+pa.getZ(i))*4.0; uv[i*2+1]=pa.getY(i)*4.0; }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv,2));
      segCache[ck]=geo;
    }
    var mesh = new THREE.Mesh(geo, mat(k.split(':')[0], parseInt(k.split(':')[1]||'0',16)||0));
    mesh.userData.part = k;
    grp.add(mesh);
  });
  return grp;
}
function sdfPart(f,bounds,res,paint,key,matKind,tint){
  return { geo:S.meshSDF(f,bounds,res,paint,key), mat:matKind||'fur', tint:tint };
}
function tubePart(points,radii,paint,key,matKind,tint,radial){
  return { geo:S.taperedTube(points,radii,radial||8,paint,key), mat:matKind||'fur', tint:tint };
}
function leafPart(len,wid,curl,fold,cBase,cTip,key,matKind){
  return { geo:S.leafShard(len,wid,curl,fold,cBase,cTip,key,7,4), mat:matKind||'leaf' };
}
function solidPaint(hex){
  var c=new THREE.Color(hex);
  return function(x,y,z,nx,ny,nz,out){ out.copy(c); };
}

/* ---------- archetype proportions (from the roster builder) ---------- */
var ARCH = {
  fox:{len:1.3,r:.30,y:.58,hx:.55,hy:.76,headR:.19,legR:.06,ear:'point',tail:'big'},
  otter:{len:1.55,r:.27,y:.49,hx:.66,hy:.59,headR:.18,legR:.045,ear:'round',tail:'long',muzzle:.8},
  buffalo:{len:1.15,r:.40,y:.55,hx:.50,hy:.68,headR:.25,legR:.07,ear:'side',tail:'thin',muzzle:1.3},
  goat:{len:1.05,r:.36,y:.58,hx:.50,hy:.74,headR:.21,legR:.06,ear:'side',tail:'short'},
  lynx:{len:1.32,r:.31,y:.56,hx:.54,hy:.72,headR:.20,legR:.052,ear:'tuft',tail:'plume'},
  bird:{len:1.0,r:.30,y:.60,hx:.48,hy:.82,headR:.19,legR:.04,ear:'none',tail:'feathers',muzzle:.45},
  capybara:{len:1.05,r:.38,y:.52,hx:.50,hy:.64,headR:.24,legR:.055,ear:'round',tail:'short',muzzle:1.25},
  mole:{len:.95,r:.40,y:.46,hx:.44,hy:.56,headR:.23,legR:.07,ear:'round',tail:'short',muzzle:1.25},
  turtle:{len:1.3,r:.42,y:.48,hx:.62,hy:.60,headR:.17,legR:.055,ear:'none',tail:'short',muzzle:.8},
  deer:{len:1.2,r:.30,y:.66,hx:.54,hy:.92,headR:.19,legR:.045,legLen:.58,ear:'long',tail:'tuft',muzzle:.9},
  cat:{len:1.25,r:.28,y:.55,hx:.52,hy:.70,headR:.20,legR:.048,ear:'point',tail:'long'},
  armadillo:{len:1.15,r:.38,y:.50,hx:.52,hy:.58,headR:.19,legR:.06,ear:'round',tail:'long',muzzle:1.1},
  penguin:{len:.82,r:.34,y:.58,hx:.34,hy:.88,headR:.21,legR:.05,legLen:.28,ear:'none',tail:'short',muzzle:.5,upright:true},
  glider:{len:1.05,r:.27,y:.58,hx:.50,hy:.70,headR:.20,legR:.045,ear:'big',tail:'fluffy'},
  ferret:{len:1.5,r:.26,y:.50,hx:.62,hy:.62,headR:.19,legR:.045,ear:'round',tail:'big'},
  beetle:{len:1.05,r:.40,y:.48,hx:.48,hy:.56,headR:.20,legR:.055,ear:'none',tail:'short',muzzle:.7},
  frog:{len:.9,r:.36,y:.46,hx:.42,hy:.58,headR:.26,legR:.06,ear:'none',tail:'none',muzzle:.8},
  rhino:{len:1.25,r:.42,y:.58,hx:.56,hy:.68,headR:.25,legR:.075,ear:'side',tail:'thin',muzzle:1.2},
  chinchilla:{len:.9,r:.34,y:.52,hx:.44,hy:.64,headR:.23,legR:.05,ear:'big',tail:'fluffy'},
  crab:{len:.95,r:.36,y:.46,hx:.42,hy:.58,headR:.20,legR:.04,ear:'none',tail:'none',muzzle:.6},
  puffer:{len:.9,r:.42,y:.55,hx:.42,hy:.62,headR:.24,legR:.04,ear:'none',tail:'fin',muzzle:.7},
  firefly:{len:1.0,r:.32,y:.56,hx:.46,hy:.66,headR:.21,legR:.04,ear:'none',tail:'glow',muzzle:.7},
  bear:{len:1.2,r:.40,y:.58,hx:.54,hy:.74,headR:.24,legR:.075,ear:'round',tail:'short',muzzle:1.1},
  pebble:{len:.85,r:.40,y:.52,hx:.40,hy:.64,headR:.24,legR:.06,ear:'none',tail:'short',muzzle:.8},
  mammoth:{len:1.35,r:.46,y:.66,hx:.62,hy:.80,headR:.28,legR:.09,legLen:.52,ear:'side',tail:'thin',muzzle:1.2},
  hare:{len:1.0,r:.29,y:.58,hx:.48,hy:.72,headR:.20,legR:.05,ear:'long',tail:'puff',muzzle:.8},
  dragon:{len:1.25,r:.30,y:.58,hx:.56,hy:.76,headR:.21,legR:.055,ear:'point',tail:'long',muzzle:1.1},
  alpaca:{len:1.1,r:.36,y:.66,hx:.50,hy:1.0,headR:.20,legR:.05,legLen:.58,ear:'long',tail:'puff',muzzle:.9},
  owl:{len:.85,r:.36,y:.62,hx:.36,hy:.86,headR:.27,legR:.045,legLen:.3,ear:'tuft',tail:'feathers',muzzle:.45,upright:true},
  mushroom:{len:.85,r:.34,y:.55,hx:.38,hy:.72,headR:.24,legR:.055,legLen:.34,ear:'none',tail:'short',muzzle:.8,upright:true}
};
/* Starters: arch + traits in the same vocabulary as B3_LINES,
   from the roster posters (FINDINGS.md). Leafkit is a cream/green
   fox-kit with huge leaf ears — no antlers (those were invented). */
var STARTERS = {
  leafkit:{arch:'fox',traits:'leafEars,leafTail,spots,cream',ear:'leaf'},
  cinderpup:{arch:'fox',traits:'flameTail,emberHeart,backSpines'},
  ripplekin:{arch:'otter',traits:'waveStripe,finTail,fins,crest'},
  cragkid:{arch:'goat',traits:'horns,plates,beard'},
  breezebeak:{arch:'bird',traits:'wings,crest,tailFeathers,beak'},
  flurrynx:{arch:'lynx',traits:'iceShards,plumeTail,tufts,ruff'},
  rumblecalf:{arch:'buffalo',traits:'hornNub,brands,noseRing'},
  mirekip:{arch:'capybara',traits:'mantle,glowSpots,wideMouth,mushroomCap'}
};
var AFFINITY_ACCENT = { Verdant:0x3f8a4d, Ember:0xe0652f, Tide:0x2f7ba0, Storm:0x6a5fa8,
  Terra:0x8a6a3d, Frost:0x9fc3d4, Gale:0x5fa8bf, Umbral:0x5f439e };

function specOf(k){
  var st = STARTERS[k.id] || {};
  var arch = k.arch || st.arch || 'fox';
  var P = { len:1.22,r:.33,y:.56,hx:.52,hy:.72,headR:.21,legR:.055,legLen:.42,muzzle:1,ear:'point',tail:'fluffy' };
  var src = ARCH[arch] || ARCH.fox;
  for(var key in src) P[key]=src[key];
  if(st.ear) P.ear = st.ear;
  var traits = (k.traits || st.traits || '').split(',').filter(Boolean);
  var base = new THREE.Color(k.color);
  return {
    k:k, arch:arch, P:P, traits:traits, stage:k.stage||0,
    S:0.88+(k.stage||0)*0.24,
    base:base,
    belly:base.clone().lerp(new THREE.Color(0xffffff),.5),
    cream:new THREE.Color(0xf6ead2),
    dark:base.clone().multiplyScalar(.55),
    accent:new THREE.Color(k.dark||'#666666'),
    aff:AFFINITY_ACCENT[k.element]||k.color,
    has:function(t){ return traits.indexOf(t)>=0; }
  };
}

/* Painted colour zones for the fused body: cream belly, darker
   back, optional spots/stripes/brands, gentle mottling. */
function bodyPaint(sp){
  var P=sp.P, base=sp.base, belly=sp.belly, dark=sp.dark, cream=sp.cream;
  var spots=sp.has('spots'), stripes=sp.has('stripes')||sp.has('glowStripes');
  var wave=sp.has('waveStripe'), darkBack=sp.has('darkBack');
  return function(x,y,z,nx,ny,nz,out){
    var bellyF = S.sstep(P.y+.02, P.y-P.r*.75, y) * clamp(-ny*1.6+.55,0,1);
    out.copy(base).lerp(belly, bellyF*.92);
    var backF = S.sstep(P.y+P.r*.25, P.y+P.r*.95, y);
    out.lerp(darkBack?dark:sp.accent, backF*(darkBack?.75:.38));
    if(spots){
      var n=S.noise3(x*9+7,y*9,z*9);
      if(n>.62 && y>P.y) out.lerp(cream, S.sstep(.62,.8,n)*.8);
    }
    if(stripes){
      var s=Math.sin(x*16)>0.55;
      if(s && y>P.y-.05) out.lerp(dark,.55);
    }
    if(wave && Math.abs(z)>P.r*.55 && Math.abs(y-(P.y+.06+Math.sin(x*7)*.05))<.045) out.lerp(cream,.9);
    var m=S.noise3(x*14,y*14,z*14)*.5+S.noise3(x*34,y*34,z*34)*.5;
    out.multiplyScalar(.93+.12*m);
  };
}
function headPaint(sp){
  var base=sp.base, belly=sp.belly, dark=sp.dark, P=sp.P;
  return function(x,y,z,nx,ny,nz,out){
    out.copy(base);
    var muzzleF=S.sstep(P.headR*.1,P.headR*.95,x)*S.sstep(P.headR*.25,-P.headR*.5,y);
    out.lerp(belly, muzzleF*.9);
    out.lerp(dark, S.sstep(P.headR*.35,P.headR*1.0,y)*.3);
    var m=S.noise3(x*22+3,y*22,z*22);
    out.multiplyScalar(.94+.1*m);
  };
}

/* ---------- body segment (fused SDF + feature parts) ---------- */
function bodyParts(sp){
  var P=sp.P, k=sp.k, parts=[];
  var masses=[
    E(0,P.y,0, P.r*P.len, P.r, P.r*.92),
    E(P.len*.34,P.y+.05,0, P.r*.72, P.r*.72, P.r*.66),          // chest
    E(-P.len*.34,P.y+.04,0, P.r*.74, P.r*.74, P.r*.68),         // haunches
    E(.03,P.y-.10,0, P.r*P.len*.82, P.r*.62, P.r*.72),          // belly mass
    C(P.hx-.16,P.hy-.22,0, P.hx-.02,P.hy-.06,0, P.r*.46, P.r*.38) // neck into head
  ];
  if(sp.arch==='frog'||sp.arch==='crab'||sp.arch==='puffer'||sp.arch==='pebble'||sp.arch==='beetle')
    masses.push(E(0,P.y+.08,0, P.r*P.len*.8, P.r*.8, P.r*.95));
  if(P.upright) masses.push(E(-.02,P.y+.16,0, P.r*.78, P.r*1.05, P.r*.78)); // upright torso
  if(sp.has('wool')||sp.has('layeredWool')||sp.has('fluffy')){
    for(var wi=0;wi<10;wi++){
      var wx=-.42+(wi%5)*.2, wz=(wi%2?.17:-.17);
      masses.push(E(wx,P.y+P.r*.55+Math.floor(wi/5)*.13,wz, .17,.15,.16));
    }
  }
  if(sp.has('glowAbdomen')||sp.has('bigGlow'))
    masses.push(E(-P.len*.52,P.y+.02,0, .3,.24,.24));
  var bx=P.r*P.len+.18;
  parts.push(sdfPart(U(masses,.055),
    [[-bx-.15,P.y-P.r-.22,-P.r-.2],[P.hx+.15,P.hy+.12,P.r+.2]], 20,
    bodyPaint(sp), 'v5body|'+k.id, 'fur'));

  /* shells: fused dome + band rings / spiral */
  if(sp.has('shell')||sp.has('domedShell')||sp.has('spiralShell')||sp.has('leafShell')||
     sp.has('barkShell')||sp.has('leafPlates')||sp.has('bandedShell')||sp.has('layeredShell')||sp.has('heavyShell')){
    var shellHex = (sp.has('leafShell')||sp.has('leafPlates')) ? 0x4d8a44
      : sp.has('barkShell') ? 0x7a5230 : hexOf(sp.dark);
    var shellPaint=function(x,y,z,nx,ny,nz,out){
      out.setHex(shellHex);
      var band=Math.sin(x*18)>.2?1:.82;
      var m=S.noise3(x*16,y*16,z*16);
      out.multiplyScalar(band*(.9+.16*m));
      if(sp.has('spiralShell')){
        var d=Math.hypot(x+.05,z), ring=Math.abs(Math.sin(d*22+y*4));
        if(ring<.25&&ny>.3) out.lerp(sp.cream,.75);
      }
    };
    parts.push(sdfPart(U([
      E(-.03,P.y+.13,0, P.r*P.len*.98, P.r*.78, P.r*1.04),
      E(-.03,P.y+.3,0, P.r*P.len*.7, P.r*.5, P.r*.75)
    ],.05), [[-bx,P.y-.05,-P.r-.15],[bx-.1,P.y+P.r+.35,P.r+.15]] , 15,
      shellPaint, 'v5shell|'+k.id, sp.has('leafShell')||sp.has('leafPlates')?'leaf':'hard'));
    for(var bi=0;bi<4;bi++){
      var band={geo:torusGeo(P.r*.9,.02),mat:'hard',tint:hexOf(sp.accent),
        x:-.36+bi*.24,y:P.y+.12,z:0,ry:Math.PI/2,sx:1,sy:.78,sz:1};
      parts.push(band);
    }
  }
  /* rock plates / slabs */
  if(sp.has('rockPlates')||sp.has('rockArmour')||sp.has('basaltPlates')||sp.has('plates')||
     sp.has('shoulderPlates')||sp.has('backSlabs')||sp.has('stonePlate')){
    for(var pi=0;pi<5;pi++){
      var px=-.42+pi*.21, big=sp.has('backSlabs')?1.35:1;
      parts.push({geo:S.bevelBox(.3*big,.13,.42*big,.05,
          S.mottlePaint(0x8a7f6d,0x5d5346,9,.5),'v5plate|'+pi),
        mat:'stone',x:px,y:P.y+P.r*.92,z:0,rz:(pi-2)*.07,ry:(pi%2?.12:-.1)});
    }
    if(sp.has('lavaSeams')||sp.has('glowCracks'))
      for(var li=0;li<4;li++)
        parts.push({geo:ballGeo(.035,2.6,.4,.6),mat:'glow:'+sp.aff.toString(16),
          tint:0xffa04f,x:-.32+li*.21,y:P.y+P.r*1.02,z:0});
  }
  /* mantle of leaves/feathers over the back */
  if(sp.has('mantle')||sp.has('bigMantle')||sp.has('featherMantle')||sp.has('leafSaddle')){
    var nM=sp.has('bigMantle')?13:9;
    for(var mi=0;mi<nM;mi++){
      var lp=leafPart(sp.has('bigMantle')?.62:.48,.3,.35,.5,
        sp.has('featherMantle')?hexOf(sp.dark):0x3d6b4a,
        sp.has('featherMantle')?hexOf(sp.accent):0x5f9e57,
        'v5mantle|'+(sp.has('bigMantle')?'big':'std')+'|'+(mi%3));
      lp.x=.3-mi*(.62/Math.max(1,nM-1)); lp.y=P.y+P.r*.72; lp.z=(mi%3-1)*.15;
      lp.rz=1.95; lp.rx=(mi%3-1)*.5; parts.push(lp);
    }
  }
  /* dorsal spikes / ice shards / back spines */
  if(sp.has('spikes')||sp.has('iceShards')||sp.has('backSpines')){
    var ice=sp.has('iceShards');
    for(var qi=0;qi<(sp.has('spikes')?12:5);qi++){
      var qx=.3-qi*(sp.has('spikes')?.065:.17), qz=sp.has('spikes')?((qi*37)%5-2)*.11:0;
      parts.push({geo:coneGeo(ice?.05:.04,ice?.3:.2,8),
        mat:ice?'ice':'hard',tint:ice?0xd8f2fb:(sp.has('backSpines')?hexOf(sp.dark):0xf6ead2),
        x:qx,y:P.y+P.r*.95,z:qz,rz:-.35+((qi*13)%5)*.12,rx:qz*1.4});
    }
  }
  /* glow spots / brands / mint marks along the flanks */
  if(sp.has('glowSpots')||sp.has('mintMarks')||sp.has('brands')||sp.has('lightningMark')){
    for(var gi=0;gi<6;gi++){
      var side=gi%2?1:-1;
      parts.push({geo:ballGeo(.042,1,.55,1),mat:'glow:'+sp.aff.toString(16),
        tint:sp.has('mintMarks')?0x9fe8c9:0xffd98a,
        x:-.38+gi*.15,y:P.y+.14,z:side*P.r*.9});
    }
  }
  if(sp.has('emberHeart'))
    parts.push({geo:octaGeo(.085),mat:'glow:e0652f',tint:0xff8a3c,x:P.len*.36,y:P.y-.04,z:0,ry:.6});
  if(sp.has('glowAbdomen')||sp.has('bigGlow'))
    parts.push({geo:ballGeo(sp.has('bigGlow')?.27:.21,1.3,.92,.92),
      mat:'glow:f2d13c',tint:0xffe98a,x:-P.len*.54,y:P.y+.02,z:0});
  if(sp.has('mushroomCap')&&k.id==='mirekip'){
    parts.push({geo:cylGeo(.035,.05,.12),mat:'hard',tint:0xe8dcc2,x:-.14,y:P.y+P.r+.02,z:.1});
    parts.push({geo:ballGeo(.13,1.15,.55,1.15),mat:'glow:8a6fc9',tint:0xa68ae0,x:-.14,y:P.y+P.r+.12,z:.1});
  }
  return parts;
}

/* ---------- head segment ---------- */
function headParts(sp){
  var P=sp.P, k=sp.k, parts=[], hr=P.headR;
  var masses=[
    E(0,0,0, hr*1.05, hr*.95, hr*.92),
    E(hr*.55,-hr*.28,0, hr*.72, hr*.56, hr*.62),                 // cheeks/muzzle base
    E(hr*.2,hr*.32,0, hr*.8, hr*.6, hr*.78)                      // brow dome
  ];
  if(P.muzzle>.6) masses.push(E(hr*1.02,-hr*.34,0, hr*.52, hr*.36, hr*.42));
  if(sp.arch==='capybara'||sp.arch==='buffalo') masses.push(E(hr*.95,-hr*.2,0, hr*.55,hr*.48,hr*.58));
  if(sp.arch==='frog'||sp.arch==='owl') masses.push(E(hr*.3,hr*.15,0, hr*.85,hr*.7,hr*.95));
  parts.push(sdfPart(U(masses,.04),
    [[-hr*1.25,-hr*1.15,-hr*1.2],[hr*1.75,hr*1.2,hr*1.2]] , 17,
    headPaint(sp), 'v5head|'+k.id, 'fur'));

  /* nose / beak / snout / trunk / tusks / beard */
  if(sp.has('beak')){
    parts.push(tubePart([[hr*.8,-hr*.1,0],[hr*1.35,-hr*.16,0],[hr*1.72,-hr*.3,0]],
      [hr*.42,hr*.3,.012], solidPaint(0xe8a33c), 'v5beak|'+k.id, 'hard'));
  } else if(sp.has('snout')||sp.arch==='mole'){
    parts.push({geo:ballGeo(.075,1.25,.78,1.25),mat:'hard',tint:0xe8a0a8,x:hr*1.42,y:-hr*.3,z:0});
  } else {
    parts.push({geo:ballGeo(hr*.24,1.1,.8,1.15),mat:'hard',tint:0x2a1c16,
      x:hr*(P.muzzle>.6?1.45:1.15),y:-hr*.24,z:0});
  }
  if(sp.has('trunk')){
    parts.push(tubePart([[hr*.9,-hr*.2,0],[hr*1.45,-hr*.85,0],[hr*1.3,-hr*1.7,0],[hr*.95,-hr*2.15,0]],
      [hr*.4,hr*.3,hr*.2,hr*.14], solidPaint(hexOf(sp.base)), 'v5trunk|'+k.id, 'fur'));
  }
  if(sp.has('beard'))
    parts.push(tubePart([[hr*.7,-hr*.6,0],[hr*.85,-hr*1.25,0]],[hr*.42,.02],
      solidPaint(0xf6ead2),'v5beard|'+k.id,'fur'));
  if(sp.has('noseRing'))
    parts.push({geo:torusGeo(.055,.014),mat:'hard',tint:0xd9a441,x:hr*1.42,y:-hr*.62,z:0,ry:.3});
  if(sp.has('wideMouth'))
    parts.push({geo:torusGeo(hr*.62,.016,Math.PI),mat:'hard',tint:hexOf(sp.dark),
      x:hr*1.28,y:-hr*.42,z:0,ry:Math.PI/2,rz:Math.PI});

  [-1,1].forEach(function(side){
    /* expressive eyes: white, iris, glint (+ stalk for crab) */
    var eyeR=sp.has('bigEyes')?.078:.054;
    var ex=hr*.72, ey=hr*.3, ez=side*hr*.58;
    if(sp.has('eyeStalks')){
      parts.push(tubePart([[hr*.3,hr*.4,side*hr*.4],[hr*.42,hr*1.05,side*hr*.5]],
        [.026,.02],solidPaint(hexOf(sp.base)),'v5stalk|'+k.id+'|'+side,'fur'));
      ex=hr*.45; ey=hr*1.18; ez=side*hr*.52;
    }
    parts.push({geo:ballGeo(eyeR,.62,1,1),mat:'eye',tint:0xf6f1e7,x:ex,y:ey,z:ez});
    parts.push({geo:ballGeo(eyeR*.58,1,1,1),mat:'eye',tint:sp.element==='Umbral'?0x5f439e:0x2a1a10,
      x:ex+eyeR*.42,y:ey,z:ez});
    parts.push({geo:ballGeo(eyeR*.24,1,1,1),mat:'eye',tint:0xffffff,
      x:ex+eyeR*.62,y:ey+eyeR*.36,z:ez+side*eyeR*.3});
    /* brow tuft */
    parts.push(tubePart([[hr*.5,hr*.62,side*hr*.5],[hr*.78,hr*.52,side*hr*.62]],
      [.02,.008],solidPaint(hexOf(sp.dark)),'v5brow|'+k.id+'|'+side,'fur',null,6));

    /* ears by style */
    if(P.ear==='leaf'){
      var le=leafPart(.52,.3,.3,.55,0x4d9e57,0x8fd67f,'v5leafear');
      le.x=-hr*.3; le.y=hr*.75; le.z=side*hr*.5; le.rx=side*.32; le.rz=.18; parts.push(le);
    } else if(P.ear==='point'||P.ear==='tuft'){
      var earLen=P.ear==='tuft'?.3:.36;
      parts.push(tubePart([[-hr*.3,hr*.55,side*hr*.55],[-hr*.42,hr*.55+earLen,side*hr*.72]],
        [hr*.42,.012],solidPaint(hexOf(sp.base)),'v5ear|'+k.id+'|'+side,'fur'));
      parts.push(tubePart([[-hr*.22,hr*.62,side*hr*.6],[-hr*.32,hr*.55+earLen*.68,side*hr*.74]],
        [hr*.24,.01],solidPaint(0xf2c9c0),'v5earin|'+k.id+'|'+side,'fur',null,7));
      if(P.ear==='tuft'||sp.has('tufts'))
        parts.push(tubePart([[-hr*.42,hr*.55+earLen,side*hr*.72],[-hr*.5,hr*.72+earLen,side*hr*.8]],
          [.018,.004],solidPaint(0xf6f1e7),'v5tuft|'+k.id+'|'+side,'fur',null,6));
    } else if(P.ear==='long'||P.ear==='big'){
      var el=P.ear==='big'?.5:.46;
      var earSdf=sdfPart(U([
        E(0,el*.42,0, hr*.34, el*.55, hr*.2),
        E(0,el*.85,0, hr*.2, el*.3, hr*.13)
      ],.03),[[-hr*.5,-.05,-hr*.4],[hr*.5,el*1.15,hr*.4]],12,
        solidPaint(hexOf(sp.base)),'v5longear|'+k.id,'fur');
      earSdf.x=-hr*.3; earSdf.y=hr*.6; earSdf.z=side*hr*.52; earSdf.rx=side*.3; earSdf.rz=.15;
      parts.push(earSdf);
      parts.push({geo:ballGeo(hr*.3,.7,1.5,.35),mat:'fur',tint:0xf2c9c0,
        x:-hr*.24,y:hr*.6+el*.42,z:side*hr*.66,rx:side*.3});
    } else if(P.ear==='round'||P.ear==='side'){
      parts.push({geo:ballGeo(hr*.44,.55,1.05,.8),mat:'fur',tint:hexOf(sp.base),
        x:-hr*.35,y:hr*(P.ear==='side'?.4:.78),z:side*hr*.88,rx:side*.55});
      parts.push({geo:ballGeo(hr*.26,.4,.8,.55),mat:'fur',tint:0xf2c9c0,
        x:-hr*.3,y:hr*(P.ear==='side'?.42:.8),z:side*hr*1.0,rx:side*.55});
    }
    if(sp.has('earMarks'))
      parts.push({geo:ballGeo(.035,1,.5,1),mat:'glow:f2d13c',tint:0xffe98a,
        x:-hr*.35,y:hr*1.05,z:side*hr*.68});

    /* antlers with optional canopy */
    if(sp.has('antlers')||sp.has('bigAntlers')){
      var bigA=sp.has('bigAntlers'), ah=bigA?.78:.5;
      var pts=[[-hr*.25,hr*.8,side*hr*.45],[-hr*.4,hr*.8+ah*.55,side*hr*.75],[-hr*.3,hr*.8+ah,side*hr*1.0]];
      parts.push(tubePart(pts,[.034,.024,.01],solidPaint(0x8a5a2b),
        'v5antler|'+k.id+'|'+side,'hard'));
      for(var ti=0;ti<(bigA?4:3);ti++){
        var ty=hr*.95+ti*ah*.22;
        parts.push(tubePart([[-hr*.36,ty,side*(hr*.6+ti*.05)],
          [hr*.05,ty+ah*.3,side*(hr*.85+ti*.07)]],[.016,.005],
          solidPaint(0x8a5a2b),'v5tine|'+k.id+'|'+side+'|'+ti,'hard',null,6));
      }
      if(sp.has('canopy'))
        for(var ci=0;ci<5;ci++){
          var cl=leafPart(.34,.26,.4,.5,0x4d9e57,0x7fc97f,'v5canopy|'+ci);
          cl.x=-hr*.35+ci*.06; cl.y=hr*.8+ah*.75; cl.z=side*(hr*.7+ci*.05);
          cl.rz=-.5+ci*.25; cl.rx=side*.6; parts.push(cl);
        }
    }
    /* horns */
    if(sp.has('horns')||sp.has('horn')||sp.has('bigHorn')||sp.has('curledHorns')||sp.has('hornNub')){
      if(sp.arch==='rhino'){
        if(side>0) parts.push(tubePart([[hr*.85,hr*.1,0],[hr*1.15,hr*.85,0],[hr*1.05,hr*(sp.has('bigHorn')?1.9:1.45),0]],
          [.075,.05,.01],solidPaint(0xf6ead2),'v5rhorn|'+k.id,'hard'));
      } else if(sp.has('curledHorns')){
        parts.push({geo:torusGeo(.18,.058,Math.PI*1.5),mat:'hard',tint:0xf6ead2,
          x:-.02,y:hr*.5,z:side*hr*.95,ry:Math.PI/2,rz:.5});
      } else {
        var hl=sp.has('hornNub')?.16:.42;
        parts.push(tubePart([[-hr*.15,hr*.75,side*hr*.6],[-hr*.3,hr*.75+hl,side*hr*1.05]],
          [hr*.3,.01],solidPaint(sp.has('horns')&&sp.element==='Storm'?0xf2c96b:0xf6ead2),
          'v5horn|'+k.id+'|'+side,'hard'));
      }
    }
    if(sp.has('tusks')||sp.has('smallTusks')||sp.has('bigTusks')){
      var tl=sp.has('bigTusks')?.62:.36;
      parts.push(tubePart([[hr*.95,-hr*.75,side*hr*.5],[hr*1.6,-hr*.95,side*hr*.62],[hr*1.95,-hr*.45,side*hr*.66]],
        [.04,.03,.01],solidPaint(0xf6ead2),'v5tusk|'+k.id+'|'+side,'hard'));
    }
    if(sp.has('antennae')){
      parts.push(tubePart([[hr*.3,hr*.8,side*hr*.4],[hr*.55,hr*1.6,side*hr*.62]],
        [.016,.008],solidPaint(hexOf(sp.dark)),'v5ant|'+k.id+'|'+side,'hard',null,6));
      var tip=leafPart(.16,.12,.3,.5,0x4d9e57,0x8fd67f,'v5antleaf');
      tip.x=hr*.55; tip.y=hr*1.6; tip.z=side*hr*.62; tip.rx=side*.5; parts.push(tip);
      parts.push({geo:ballGeo(.04,1,1,1),mat:'glow:'+sp.aff.toString(16),tint:0xffe98a,
        x:hr*.6,y:hr*1.72,z:side*hr*.66});
    }
  });

  /* crest / sprout / ice crown / mushroom cap */
  if(sp.has('sprout')){
    var spr=leafPart(.3,.2,.35,.5,0x4d9e57,0x8fd67f,'v5sprout');
    spr.x=0; spr.y=hr*.95; spr.z=0; spr.rz=-.25; parts.push(spr);
  }
  if(sp.has('crest')||sp.has('iceCrown')){
    var iceC=sp.has('iceCrown');
    for(var cri=0;cri<5;cri++){
      if(iceC){
        parts.push({geo:coneGeo(.05,.34-Math.abs(cri-2)*.05,7),mat:'ice',tint:0xd8f2fb,
          x:-.12+cri*.06,y:hr*1.2,z:(cri-2)*.055,rz:-.2+cri*.08});
      } else {
        var cr=leafPart(.34-Math.abs(cri-2)*.05,.17,.45,.5,
          hexOf(sp.accent),hexOf(sp.base),'v5crest|'+k.id+'|'+cri,
          sp.element==='Ember'?'flame':'leaf');
        cr.x=-.12+cri*.06; cr.y=hr*.92; cr.z=(cri-2)*.05; cr.rz=.45-cri*.12; parts.push(cr);
      }
    }
  }
  if(sp.has('mushroomCap')||sp.has('wideCap')){
    var capR=sp.has('wideCap')?.46:.36;
    parts.push(sdfPart(U([
      E(0,hr*1.05,0, capR, capR*.42, capR),
      E(0,hr*1.22,0, capR*.62, capR*.34, capR*.62)
    ],.04),[[-capR-.08,hr*.75,-capR-.08],[capR+.08,hr*1.05+capR*.6,capR+.08]],15,
      function(x,y,z,nx,ny,nz,out){
        out.setHex(0x8a5fa8);
        var n=S.noise3(x*18,y*18,z*18);
        if(n>.66&&ny>.2) out.lerp(sp.cream,S.sstep(.66,.82,n)*.85);
        out.multiplyScalar(.92+.14*S.noise3(x*30,y*30,z*30));
      },'v5mcap|'+k.id,'hard'));
  }
  return parts;
}

/* ---------- mane / ruff segment (around neck, body space) ---------- */
function maneParts(sp){
  var P=sp.P, parts=[];
  if(!(sp.has('leafMane')||sp.has('bigMane')||sp.has('flameMane')||sp.has('cloudMane')||
       sp.has('ruff')||sp.has('featherMantle'))) return parts;
  var big=sp.has('bigMane'), n=big?16:11;
  var cBase,cTip,mk='leaf';
  if(sp.has('flameMane')){ cBase=0xb8432c; cTip=0xf29a3c; mk='flame'; }
  else if(sp.has('cloudMane')){ cBase=0x4d439e; cTip=0x8a7fd6; }
  else if(sp.has('ruff')&&!big){ cBase=hexOf(sp.belly); cTip=0xffffff; }
  else if(sp.k.element==='Ember'){ cBase=0xb8432c; cTip=0xf29a3c; mk='flame'; }
  else if(sp.k.element==='Storm'){ cBase=0x4d439e; cTip=0x8a7fd6; }
  else if(sp.k.element==='Frost'){ cBase=0x9fc3d4; cTip=0xffffff; }
  else if(sp.k.element==='Umbral'){ cBase=0x4d3870; cTip=0x8a6fc9; }
  else if(sp.k.element==='Tide'){ cBase=0x2f7ba0; cTip=0x7fc7e8; }
  else { cBase=0x2f6b3a; cTip=0x5f9e57; }
  for(var i=0;i<n;i++){
    var ang=i/n*Math.PI*2;
    var lp=leafPart(big?.52:.38,.3,.5,.55,cBase,cTip,'v5mane|'+sp.k.id+'|'+(i%4),mk);
    lp.x=P.hx-.2; lp.y=P.hy-.1+Math.sin(ang)*.26; lp.z=Math.cos(ang)*.26;
    lp.rz=1.25; lp.rx=Math.cos(ang)*.95; lp.ry=-Math.sin(ang)*.4;
    parts.push(lp);
  }
  return parts;
}

/* ---------- wings / membranes / fins (per side, animated) ---------- */
function wingParts(sp,side){
  var P=sp.P, parts=[];
  var membrane=sp.has('membrane')||sp.has('bigMembrane');
  var big=sp.has('bigWings')||sp.has('bigMembrane');
  var nF=membrane?3:5;
  for(var fi=0;fi<nF;fi++){
    var fl=(big?.95:.68)-fi*.09;
    var lp=leafPart(fl,.34,.35,.45,
      membrane?0x9fcbe0:hexOf(sp.accent),
      membrane?0xd8f2fb:hexOf(sp.base),
      'v5wing|'+sp.k.id+'|'+fi, membrane?'membrane':'leaf');
    lp.x=-fi*.1; lp.y=-fi*.03; lp.z=side*.05;
    lp.rx=side*(1.25-fi*.14); lp.rz=.5+fi*.1; lp.ry=side*.25;
    parts.push(lp);
  }
  if(membrane) /* arm spar along the leading edge */
    parts.push(tubePart([[0,0,0],[-.15,.06,side*(big?.95:.7)]],
      [.035,.014],solidPaint(hexOf(sp.dark)),'v5spar|'+sp.k.id+'|'+side,'fur',null,7));
  return parts;
}
function hasWings(sp){
  return sp.has('wings')||sp.has('bigWings')||sp.has('leafWings')||sp.has('smallWings')||
         sp.has('membrane')||sp.has('bigMembrane');
}

/* ---------- legs (hip/knee rig, sculpted tubes + paw) ---------- */
function legSegment(sp,front,upper){
  var P=sp.P, parts=[];
  var sock=sp.has('socks');
  if(upper){
    parts.push(tubePart([[0,.06,0],[front?.03:-.04,-P.legLen*.34,0],[0,-P.legLen*.62,0]],
      [P.legR*1.5,P.legR*1.25,P.legR],solidPaint(hexOf(sp.base)),
      'v5legU|'+sp.k.id+'|'+(front?'f':'b'),'fur'));
    if(sp.arch==='frog'&&!front)
      parts.push({geo:ballGeo(.16,1.25,.9,.8),mat:'fur',tint:hexOf(sp.base),
        x:-.08,y:-P.legLen*.3,z:0});
  } else {
    parts.push(tubePart([[0,.03,0],[.015,-P.legLen*.3,0],[.03,-P.legLen*.56,0]],
      [P.legR,P.legR*.85,P.legR*.95],
      solidPaint(sock?0x7a5230:hexOf(sp.base)),
      'v5legL|'+sp.k.id+'|'+(front?'f':'b'),'fur'));
    var pawS=sp.has('flippers')?[2.2,.42,1.7]:[1.55,.6,1.25];
    parts.push({geo:ballGeo(P.legR*1.5,pawS[0],pawS[1],pawS[2]),mat:'fur',
      tint:sock?0x7a5230:hexOf(sp.dark),x:.07,y:-P.legLen*.6,z:0});
    if(sp.has('claws')||sp.has('bigClaws'))
      for(var ci=-1;ci<=1;ci++)
        parts.push(tubePart([[.12,-P.legLen*.6,ci*.055],[.12+(sp.has('bigClaws')?.3:.2),-P.legLen*.66,ci*.075]],
          [.03,.006],solidPaint(0xf6ead2),'v5claw|'+sp.k.id+'|'+ci,'hard',null,6));
  }
  return parts;
}
function makeLeg(sp,x,z,front){
  var P=sp.P;
  var hip=new THREE.Group(); hip.position.set(x,P.y-.12,z);
  hip.add(segmentMeshes(legSegment(sp,front,true),'v5seg|'+sp.k.id+'|legU'+(front?'f':'b')));
  var knee=new THREE.Group(); knee.position.y=-P.legLen*.62; hip.add(knee);
  knee.add(segmentMeshes(legSegment(sp,front,false),'v5seg|'+sp.k.id+'|legL'+(front?'f':'b')));
  return {hip:hip,knee:knee};
}

/* ---------- tail segment ---------- */
function tailParts(sp){
  var P=sp.P, parts=[], t=P.tail;
  if(sp.has('leafTail')||sp.has('leafFan')||t==='leaf'){
    var n=sp.has('leafFan')?5:1;
    for(var i=0;i<n;i++){
      var lp=leafPart(sp.has('leafFan')?.85:.62,.42,.4,.55,0x3f8a4d,0x7fc97f,'v5leaftail|'+i);
      lp.x=-.05; lp.y=0; lp.z=(i-(n-1)/2)*.1;
      lp.rz=.75; lp.rx=(i-(n-1)/2)*.32; parts.push(lp);
    }
  } else if(sp.has('flameTail')){
    for(var fi=0;fi<4;fi++){
      var fp=leafPart(.62-fi*.07,.3,.55,.5,0xb8432c,0xffc46b,'v5flametail|'+fi,'flame');
      fp.x=-.04-fi*.05; fp.y=fi*.03; fp.z=(fi%2?.07:-.07);
      fp.rz=1.15; fp.rx=(fi%2?.35:-.35); parts.push(fp);
    }
  } else if(sp.has('finTail')||sp.has('waveTail')||t==='fin'){
    [-1,1].forEach(function(side){
      var fp=leafPart(sp.has('waveTail')?.8:.55,.4,.5,.4,0x2f7ba0,0x7fc7e8,'v5fintail|'+side,'membrane');
      fp.x=0; fp.y=.05; fp.z=side*.04; fp.rz=1.5; fp.rx=side*.75; parts.push(fp);
    });
    parts.push(tubePart([[.05,0,0],[-.3,.08,0]],[P.r*.32,P.r*.14],
      solidPaint(hexOf(sp.base)),'v5tailbase|'+sp.k.id,'fur'));
  } else if(t==='feathers'||sp.has('tailFeathers')){
    for(var fe=0;fe<5;fe++){
      var tp=leafPart(.62,.24,.4,.5,hexOf(sp.accent),hexOf(sp.base),'v5tailfeather|'+fe);
      tp.x=0; tp.y=.02; tp.z=(fe-2)*.07; tp.rz=1.45; tp.rx=(fe-2)*.22; parts.push(tp);
    }
  } else if(t==='none'){
    /* frog/crab: no tail */
  } else {
    var len=t==='long'||sp.has('hugeTail')?.85:t==='big'?.62:t==='short'?.3:t==='thin'?.55:.5;
    var rad=t==='big'||sp.has('hugeTail')?.15:t==='plume'?.14:.085;
    var tipHex=sp.has('creamTip')?0xf6ead2:sp.has('goldTip')?0xf2c96b:hexOf(sp.belly);
    parts.push(tubePart([[.06,0,0],[-len*.45,.14,0],[-len*.85,.3,0]],
      [rad*.8,rad,rad*.72],
      function(x,y,z,nx,ny,nz,out){
        out.copy(sp.base).lerp(new THREE.Color(tipHex),S.sstep(-len*.45,-len*.9,x));
        out.multiplyScalar(.94+.1*S.noise3(x*20,y*20,z*20));
      },'v5tail|'+sp.k.id,'fur'));
    if(t==='puff'||t==='plume')
      parts.push({geo:ballGeo(.15,1.15,1,1),mat:'fur',tint:0xf6f1e7,x:-len*.88,y:.32,z:0});
    if(t==='thin')
      parts.push(tubePart([[-len*.85,.3,0],[-len*1.05,.12,0]],[.05,.015],
        solidPaint(hexOf(sp.dark)),'v5tailtuft|'+sp.k.id,'fur',null,7));
    if(t==='glow')
      parts.push({geo:ballGeo(.16,1.3,.9,.9),mat:'glow:f2d13c',tint:0xffe98a,x:-len*.7,y:.18,z:0});
  }
  return parts;
}

/* ---------- assemble one Kinari ---------- */
function buildKinari(k,noGlow){
  var sp=specOf(k), P=sp.P;
  var grp=new THREE.Group(), bodyG=new THREE.Group(); grp.add(bodyG);

  bodyG.add(segmentMeshes(bodyParts(sp).concat(maneParts(sp)),'v5seg|'+k.id+'|body'));

  var head=new THREE.Group(); head.position.set(P.hx,P.hy,0); bodyG.add(head);
  head.add(segmentMeshes(headParts(sp),'v5seg|'+k.id+'|head'));

  var wingL=null,wingR=null;
  if(hasWings(sp)){
    [-1,1].forEach(function(side){
      var wg=new THREE.Group();
      wg.position.set(.05,P.y+P.r*.55,side*P.r*.66); bodyG.add(wg);
      wg.add(segmentMeshes(wingParts(sp,side),'v5seg|'+k.id+'|wing'+side));
      if(side<0) wingL=wg; else wingR=wg;
    });
  }
  if(sp.has('fins')||sp.has('flippers')){
    [-1,1].forEach(function(side){
      var fg=new THREE.Group(); fg.position.set(.18,P.y-.08,side*P.r*.8); bodyG.add(fg);
      var fp=leafPart(.42,.3,.45,.4,0x2f7ba0,0x7fc7e8,'v5fin|'+k.id+'|'+side,'membrane');
      fp.rz=1.1; fp.rx=side*.9; fg.add(segmentMeshes([fp],'v5seg|'+k.id+'|fin'+side));
      if(!wingL&&side<0) wingL=fg; if(!wingR&&side>0) wingR=fg;
    });
  }
  /* crab claws */
  if(sp.arch==='crab'){
    [-1,1].forEach(function(side){
      var big=sp.has('bigClaw')&&side>0, parts=[];
      parts.push(tubePart([[.3,P.y-.15,side*.3],[.55,P.y-.05,side*.44]],
        [.07,.09],solidPaint(hexOf(sp.base)),'v5clawarm|'+k.id+'|'+side,'hard'));
      parts.push({geo:ballGeo(big?.26:.17,1.3,.82,1),mat:'hard',tint:hexOf(sp.base),
        x:.68,y:P.y+.02,z:side*.48});
      parts.push(tubePart([[.82,P.y+.08,side*.5],[1.05,P.y+.16,side*.56]],
        [.07,.012],solidPaint(hexOf(sp.dark)),'v5pincer|'+k.id+'|'+side,'hard'));
      parts.push(tubePart([[.82,P.y-.04,side*.46],[1.0,P.y-.1,side*.5]],
        [.055,.01],solidPaint(hexOf(sp.dark)),'v5pincer2|'+k.id+'|'+side,'hard'));
      bodyG.add(segmentMeshes(parts,'v5seg|'+k.id+'|claw'+side));
    });
  }
  /* upright arms (penguin/owl/mushroom) */
  if(P.upright){
    [-1,1].forEach(function(side){
      var ag=new THREE.Group(); ag.position.set(.1,P.y+.22,side*(P.r*.85)); bodyG.add(ag);
      var ap=leafPart(.46,.26,.4,.5,hexOf(sp.dark),hexOf(sp.base),'v5arm|'+k.id+'|'+side);
      ap.rz=.35; ap.rx=side*2.5;
      ag.add(segmentMeshes([ap],'v5seg|'+k.id+'|arm'+side));
      if(side<0&&!wingL) wingL=ag; if(side>0&&!wingR) wingR=ag;
    });
  }

  var legFL,legFR,legBL,legBR;
  if(sp.arch==='crab'){
    legFL=makeLeg(sp,.26,.36,true); legFR=makeLeg(sp,.26,-.36,true);
    legBL=makeLeg(sp,-.3,.36,false); legBR=makeLeg(sp,-.3,-.36,false);
  } else if(P.upright){
    legFL=makeLeg(sp,.1,.18,true); legFR=makeLeg(sp,.1,-.18,true);
    legBL=makeLeg(sp,-.16,.2,false); legBR=makeLeg(sp,-.16,-.2,false);
    legBL.hip.visible=false; legBR.hip.visible=false;
  } else {
    legFL=makeLeg(sp,P.len*.36,P.r*.62,true); legFR=makeLeg(sp,P.len*.36,-P.r*.62,true);
    legBL=makeLeg(sp,-P.len*.38,P.r*.64,false); legBR=makeLeg(sp,-P.len*.38,-P.r*.64,false);
  }
  [legFL,legFR,legBL,legBR].forEach(function(l){ bodyG.add(l.hip); });

  var tail=new THREE.Group(); tail.position.set(-P.len*.5,P.y+.1,0); bodyG.add(tail);
  tail.add(segmentMeshes(tailParts(sp),'v5seg|'+k.id+'|tail'));

  grp.scale.setScalar(sp.S);
  var rig={bodyG:bodyG,head:head,tail:tail,legFL:legFL,legFR:legFR,legBL:legBL,legBR:legBR,
           wingL:wingL,wingR:wingR,v5:true,arch:sp.arch};
  if(sp.arch==='turtle'||sp.arch==='armadillo'||sp.arch==='beetle'||sp.arch==='mole') rig.ampMul=.55;
  if(sp.arch==='hare'||sp.arch==='frog') rig.hop=true;
  if(sp.arch==='bird'||sp.arch==='dragon'||sp.arch==='glider'||sp.arch==='owl'||sp.arch==='firefly')
    rig.hoverH=.14;
  grp.userData.rig=rig;
  grp.userData.speciesId=k.id;
  grp.userData.artFeatures=sp.traits.concat([sp.arch+' body plan','stage '+(sp.stage+1)+' form','sculpted V5']);
  grp.userData.gSeed=Math.random()*10;
  if(!noGlow){
    var glow=new THREE.PointLight(k.color,.7,5); glow.position.y=.6; grp.add(glow);
  }
  if(typeof makeBlobShadow==='function'){
    var blob=makeBlobShadow(1.5*sp.S); blob.position.y=.03; grp.add(blob);
  }
  var meshes=0,tris=0;
  grp.traverse(function(o){
    if(o.isMesh){ meshes++; var g=o.geometry;
      tris+=(g.index?g.index.count:g.attributes.position.count)/3; }
  });
  grp.userData.v5={species:k.id,arch:sp.arch,stage:sp.stage,meshes:meshes,tris:Math.round(tris)};
  return grp;
}

window.EoUKinari={
  build:buildKinari,
  isCanonical:function(k){ return !!(k&&!k.legacy&&(k.plan==='roster'||STARTERS[k.id])); },
  stats:function(){
    return { materials:Object.keys(matCache).length,
      cachedSegments:Object.keys(segCache).length,
      cachedGeometries:Object.keys(S.cache).filter(function(x){return x.indexOf('v5')===0;}).length };
  }
};
})();
