/* ============================================================
   Echoes of Unity — overhaul stage V4: humanoids & NPCs
   assets/humanoids.js (loaded after sculpt.js, before world.js)

   One shared humanoid factory for the player, every NPC and the
   creation preview. Each body segment (hips, torso, head, upper
   arm, forearm+hand, thigh, shin+boot) is a FUSED SDF surface
   (Sculpt.meshSDF smooth-union of ellipsoids/capsules/round
   boxes) — a continuous sculpted form, not primitive assembly.
   Segment geometries are cached by shape key and shared by every
   character with that build/gender/hair/face/outfit, so ~90 NPCs
   cost a handful of geometries. Within a segment, parts merge by
   material, so a whole character is ~18 meshes (was ~120).

   Customisation (creation sliders, Boy/Girl, equipment, NPC role
   palettes) works by material swaps + shape-key selection +
   group scaling — no per-character geometry is ever built, which
   is why this stage ships in-code rather than as GLB files: a
   GLB cannot recolour skin/hair/outfit or swap hair/equipment
   without morph/attachment machinery the vendored loader lacks.
   The rig groups and userData.rig contract are identical to the
   previous humanoid(), so animateHumanoid (idle/walk/run/sprint
   gait, strike/skill/surge/gather/bond/scan/mend/talk overlays),
   creation, slots, tutorial and riding all work unchanged.
   world.js humanoid() delegates here and keeps the old builder
   as fallback if this file fails to load.
   ============================================================ */
(function(){
'use strict';
var S = window.Sculpt;
if(!S || typeof THREE === 'undefined') return;

/* ---------- SDF shorthand ---------- */
function E(cx,cy,cz,rx,ry,rz){ return S.sdEllipsoid(cx,cy,cz,rx,ry,rz); }
function C(ax,ay,az,bx,by,bz,r1,r2){ return S.sdCapsule(ax,ay,az,bx,by,bz,r1,r2===undefined?r1:r2); }
function RB(cx,cy,cz,hx,hy,hz,r){ return S.sdRoundBox(cx,cy,cz,hx,hy,hz,r); }
function U(list,k){ return S.union(list,k||0.045); }
function shadePaint(lo,hi){ // gentle vertical + noise variation, multiplied by material colour
  return function(x,y,z,nx,ny,nz,out){
    var n = S.noise3(x*7+3,y*7,z*7)*0.5 + S.noise3(x*23,y*23+9,z*23)*0.5;
    var v = lo + (hi-lo)*n;
    out.setRGB(v,v,v);
  };
}
var paintSoft = shadePaint(0.93,1.03), paintCloth = shadePaint(0.88,1.04), paintHair = shadePaint(0.80,1.06);
function sdfGeo(f,bounds,res,paint,key){ return S.meshSDF(f,bounds,res,paint,key); }
function primGeo(geo){ // give primitives a white colour attribute for merging
  if(!geo.attributes.color){
    var n=geo.attributes.position.count, c=new Float32Array(n*3);
    for(var i=0;i<n;i++){ c[i*3]=c[i*3+1]=c[i*3+2]=1; }
    geo.setAttribute('color', new THREE.BufferAttribute(c,3));
  }
  return geo;
}
function ballGeo(r,sx,sy,sz){ var g=new THREE.SphereGeometry(r,14,11); g.scale(sx||1,sy||1,sz||1); return primGeo(g); }
function torusGeo(r,t){ return primGeo(new THREE.TorusGeometry(r,t,8,20)); }
function octaGeo(r){ return primGeo(new THREE.OctahedronGeometry(r)); }
function boxGeo(w,h,d){ return primGeo(new THREE.BoxGeometry(w,h,d)); }
function cylGeo(r1,r2,h,seg,open,ts,tl){ return primGeo(new THREE.CylinderGeometry(r1,r2,h,seg||16,1,!!open,ts||0,tl||Math.PI*2)); }
function coneGeo(r,h){ return primGeo(new THREE.ConeGeometry(r,h,14)); }

/* ---------- materials (shared cache, PBR, fabric/skin maps) ---------- */
var matCache = {};
function mat(hex,kind){
  var key = kind+'|'+hex;
  if(matCache[key]) return matCache[key];
  var o = { color:hex, vertexColors:true, roughness:.85, side:THREE.DoubleSide, metalness:0, envMapIntensity:.45 };
  if(kind==='skin'){ o.roughness=.55; o.envMapIntensity=.55; if(window.ART&&ART.skinTex)o.map=ART.skinTex; }
  if(kind==='cloth'){ o.roughness=.94; o.envMapIntensity=.32; if(window.ART&&ART.fabricTex)o.map=ART.fabricTex; }
  if(kind==='leather'){ o.roughness=.66; o.envMapIntensity=.5; if(window.ART&&ART.leatherTex)o.map=ART.leatherTex; }
  if(kind==='hair'){ o.roughness=.5; o.envMapIntensity=.6; if(window.ART&&ART.furTex)o.map=ART.furTex; }
  if(kind==='gold'){ o.roughness=.3; o.metalness=.85; o.envMapIntensity=1.05; }
  if(kind==='gem'){ o.roughness=.2; o.emissive=0x2c7a64; o.emissiveIntensity=.9; o.envMapIntensity=.95; }
  if(kind==='eye'){ o.roughness=.25; o.envMapIntensity=.9; }
  if(kind==='dark'){ o.roughness=.6; }
  if(kind==='cloak'){ o.roughness=.95; o.side=THREE.DoubleSide; if(window.ART&&ART.fabricTex)o.map=ART.fabricTex; }
  var m = new THREE.MeshStandardMaterial(o);
  m.userData.envBase = m.envMapIntensity;
  matCache[key]=m; return m;
}
function dark(hex,f){ return new THREE.Color(hex).multiplyScalar(f).getHex(); }

/* Merge parts [{geo,mat,x,y,z,rx,ry,rz,sx,sy,sz}] into one mesh per material. */
var DETAIL_TINTS={eyeWhite:0xf6f1e7,iris:0x4a3220,dark:0x120d0a,cheek:0xdd8a72,leaf:0x58a83e,tie:0x2e7f86,
  roll:0x9a7a52,bandana:0x7a2e2e,feather:0x63b3ed,feather2:0x8ad9c2,apron:0xe6dcc4,apronDark:0xcbbd9c,
  veil:0xf2ede0,straw:0xd9b96a,severance:0x241d33,sole:0x2a211b};
function segmentMeshes(parts, mats){
  var byMat = {};
  parts.forEach(function(p){
    if(DETAIL_TINTS[p.mat]!==undefined && p.tint===undefined){ p=Object.assign({},p,{tint:DETAIL_TINTS[p.mat],mat:'detail'}); }
    (byMat[p.mat] = byMat[p.mat]||[]).push(p);
  });
  var grp = new THREE.Group();
  Object.keys(byMat).forEach(function(k){
    var geo = S.mergeGeoms(byMat[k]);
    // planar-ish UVs so fabric/skin/leather maps have something to sample
    var pa = geo.attributes.position, uv = new Float32Array(pa.count*2);
    for(var i=0;i<pa.count;i++){ uv[i*2]=(pa.getX(i)+pa.getZ(i))*5.0; uv[i*2+1]=pa.getY(i)*5.0; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv,2));
    var mesh = new THREE.Mesh(geo, mats[k]);
    mesh.userData.part = k;
    grp.add(mesh);
  });
  return grp;
}

/* ---------- segment geometry builders (cached by shape key) ----------
   bf = build factor, shF shoulder, hipF pelvis, jawF jaw.
   Coordinates match the legacy rig exactly. */
function hipsParts(bf,hipF,outfit){
  var key='v4hips|'+bf.toFixed(2)+'|'+hipF+'|'+outfit;
  var skirtLen = outfit==='robe' ? .52 : outfit==='apron' ? .34 : .26;
  var pelvis = sdfGeo(U([
    E(0,0,0,.33*bf*hipF,.22,.26),
    C(0,.10,0,0,-.10,0,.30*bf,.27*bf),                       // waist into pelvis
    E(-.17*bf,-.08,0,.15,.17,.17), E(.17*bf,-.08,0,.15,.17,.17) // hip masses
  ],.05), [[-.48*bf,-.34,-.34],[.48*bf,.34,.34]], 9, paintCloth, key+'|pelvis');
  var skirt = sdfGeo(U([
    C(0,.16,0,0,-skirtLen,0,.335*bf,.40*bf),                 // tunic/robe skirt flare
    E(0,-skirtLen+.02,0,.40*bf,.07,.345*bf)
  ],.04), [[-.5*bf,-skirtLen-.12,-.44],[.5*bf,.3,.44]], 8, paintCloth, key+'|skirt');
  var parts=[
    {geo:pelvis, mat:'cloth'},
    {geo:skirt, mat:'tunicDark', sz:.86},
    {geo:torusGeo(.315*bf,.05), mat:'leather', y:.13, rx:Math.PI/2, sz:.84},
    {geo:ballGeo(.055,1.25,.8,.5), mat:'gold', y:.13, z:.265*bf+.03},
    {geo:ballGeo(.085,.95,1.15,.7), mat:'leatherDark', x:-.27*bf, y:.0, z:.15},
    {geo:ballGeo(.085,.95,1.15,.7), mat:'leatherDark', x:.27*bf, y:.0, z:.15},
    {geo:ballGeo(.07,.95,.5,.6), mat:'leather', x:-.27*bf, y:.085, z:.17},
    {geo:ballGeo(.07,.95,.5,.6), mat:'leather', x:.27*bf, y:.085, z:.17}
  ];
  if(outfit==='apron') parts.push({geo:boxGeo(.42*bf,.5,.035), mat:'apron', y:-.12, z:.30*bf, rx:.06});
  return parts;
}
function torsoParts(bf,shF,outfit,pack){
  var key='v4torso|'+bf.toFixed(2)+'|'+shF+'|'+outfit+'|'+(pack?1:0);
  var chest = sdfGeo(U([
    E(0,.30,0,.35*bf,.34,.28),                               // chest mass
    E(0,.06,0,.30*bf,.20,.245),                              // waist
    C(0,.02,0,0,.52,0,.295*bf,.33*bf),                       // spine column of the torso
    E(-.315*bf*shF,.545,0,.135,.115,.135), E(.315*bf*shF,.545,0,.135,.115,.135), // deltoid caps
    E(0,.60,-.02,.24*bf,.11,.19),                            // shoulder yoke
    E(0,.34,.10,.30*bf,.27,.20)                              // chest front fullness
  ],.055), [[-.55*bf,-.16,-.42],[.55*bf,.78,.42]], 10, paintCloth, key+'|chest');
  var parts=[
    {geo:chest, mat:'tunic', sz:.92},
    {geo:cylGeo(.352*bf,.332*bf,.38,16,true,-.58,1.16), mat:'tunicDark', y:.35, sz:.86}, // front panel
    {geo:torusGeo(.155*bf,.042), mat:'tunicDark', y:.625, rx:Math.PI/2},                  // collar
    {geo:S.taperedTube([[.16,.56,.24*bf],[.05,.36,.275*bf],[-.07,.16,.25*bf]],[.034,.036,.034],8,paintCloth,key+'|strap'), mat:'leather'},
    {geo:ballGeo(.02), mat:'gold', x:-.045, y:.50, z:.285*bf},
    {geo:ballGeo(.02), mat:'gold', x:-.045, y:.38, z:.29*bf},
    {geo:ballGeo(.02), mat:'gold', x:-.045, y:.26, z:.285*bf},
    {geo:ballGeo(.16,1.35*bf,.55,.8), mat:'skin', y:.655},                               // trapezius
    {geo:cylGeo(.082,.108,.16,14), mat:'skin', y:.72}                                    // neck
  ];
  if(pack){
    var packGeo = sdfGeo(U([
      RB(0,.32,-.33,.20*bf,.24,.115,.09),
      E(0,.52,-.34,.19*bf,.09,.10),
      C(-.17*bf,.16,-.40,-.17*bf,.46,-.40,.028), C(.17*bf,.16,-.40,.17*bf,.46,-.40,.028)
    ],.035), [[-.34*bf,-.02,-.52],[.34*bf,.68,-.16]], 8, paintCloth, key+'|pack');
    parts.push({geo:packGeo, mat:'leather'});
    parts.push({geo:S.taperedTube([[-.20*bf,.665,-.30],[0,.685,-.315],[.20*bf,.665,-.30]],[.072,.078,.072],10,paintCloth,key+'|roll'), mat:'roll'});
    parts.push({geo:ballGeo(.032), mat:'gold', x:-.20*bf, y:.585, z:-.245});
    parts.push({geo:ballGeo(.032), mat:'gold', x:.20*bf, y:.585, z:-.245});
  }
  if(outfit==='apron'){
    parts.push({geo:boxGeo(.44*bf,.52,.035), mat:'apron', y:.32, z:.295*bf, rx:-.05});
    parts.push({geo:boxGeo(.30*bf,.16,.045), mat:'apronDark', y:.16, z:.315*bf});
  }
  if(outfit==='severance'){
    parts.push({geo:octaGeo(.085), mat:'severanceGem', y:.42, z:.30*bf, sy:1.5});        // cracked-diamond emblem
    parts.push({geo:boxGeo(.03,.34,.02), mat:'severanceGem', x:-.14*bf, y:.30, z:.29*bf, rz:.5});
    parts.push({geo:boxGeo(.03,.34,.02), mat:'severanceGem', x:.14*bf, y:.30, z:.29*bf, rz:-.5});
  }
  if(outfit==='keeper'){
    parts.push({geo:torusGeo(.20,.028), mat:'gold', y:.60, rx:Math.PI/2.25});             // trial keeper torc
    parts.push({geo:octaGeo(.06), mat:'gem', y:.46, z:.30*bf, sy:1.4});
  }
  return parts;
}
function headParts(face,gender,hairStyle,accessory,outfit){
  var jawF = gender==='girl' ? .92 : 1;
  var key='v4head|'+face+'|'+gender+'|'+hairStyle+'|'+accessory+'|'+outfit;
  var skull = sdfGeo(U([
    E(0,.185,-.01,.274,.302,.268),                           // cranium
    E(0,.045,.045,.191*jawF,.152,.172),                      // jaw
    E(0,-.015,.155,.055,.037,.044),                          // chin
    E(-.175,.115,.145,.07,.053,.056), E(.175,.115,.145,.07,.053,.056), // cheekbones
    E(0,.245,.165,.20,.067,.096),                            // brow ridge
    C(0,.205,.245,0,.125,.278,.020,.034),                    // nose bridge→tip
    E(-.278,.165,0,.024,.058,.039), E(.278,.165,0,.024,.058,.039)      // ears
  ],.035), [[-.36,-.12,-.36],[.36,.56,.40]], 12, paintSoft, key+'|skull');
  var parts=[{geo:skull, mat:'skin'}];
  // eyes: white + iris + pupil + glint + lid, merged per material
  [-1,1].forEach(function(sd){
    parts.push({geo:ballGeo(.037,1,1.05,.62), mat:'eyeWhite', x:sd*.10, y:.20, z:.240});
    parts.push({geo:ballGeo(.0195), mat:'iris', x:sd*.10, y:.202, z:.260});
    parts.push({geo:ballGeo(.0105), mat:'dark', x:sd*.10, y:.202, z:.274});
    parts.push({geo:ballGeo(.007), mat:'eyeWhite', x:sd*.10+.009, y:.214, z:.277});
    parts.push({geo:ballGeo(.047,1.08,face==='calm'?.6:.52,.7), mat:'skinShade', x:sd*.10, y:face==='calm'?.222:.226, z:.238});
    var browAng = face==='bold' ? sd*-.4 : face==='calm' ? sd*.06 : sd*.16;
    parts.push({geo:S.taperedTube([[sd*.045,.292,.250],[sd*.10,.300,.258],[sd*.155,.290,.242]],[.011,.013,.009],6,paintHair,key+'|brow'+sd), mat:'hair', rz:browAng*.4});
    parts.push({geo:ballGeo(.052,1,.68,.42), mat:'cheek', x:sd*.15, y:.082, z:.222});
    if(face!=='calm'||gender==='girl')
      parts.push({geo:boxGeo(.09,.013,.01), mat:'dark', x:sd*.10, y:.246, z:.254, rz:sd*-.12});
  });
  if(face==='bright'){
    parts.push({geo:primGeo(new THREE.TorusGeometry(.052,.010,8,14,Math.PI)), mat:'lip', y:.072, z:.242, rz:Math.PI, rx:.15});
  } else {
    parts.push({geo:S.taperedTube([[-.045,.045,.240],[0,.040,.248],[.045,.045,.240]],[.009,.010,.009],6,paintSoft,key+'|mouth'), mat:'lip'});
  }
  parts.push({geo:ballGeo(.036,1.05,.42,.5), mat:'lip', y:.05, z:.234});
  /* hair: fused SDF masses per style */
  var hairGeos = [];
  function hairSDF(list,bounds,res,suffix){ return sdfGeo(U(list,.04),bounds,res,paintHair,key+'|hair'+suffix); }
  if(hairStyle==='long'){
    hairGeos.push(hairSDF([E(0,.21,-.03,.30,.30,.29),E(0,-.10,-.20,.27,.34,.16),
      C(-.27,.05,.03,-.28,-.30,.0,.05,.04),C(.27,.05,.03,.28,-.30,.0,.05,.04),
      C(0,.34,.20,0,.36,-.05,.075,.09)],[[-.4,-.55,-.45],[.4,.58,.38]],10,'long'));
    for(var bi=0;bi<4;bi++) parts.push({geo:ballGeo(.072,.85,.9,.85), mat:bi%2?'hairDark':'hair', x:.10, y:-.34-bi*.115, z:-.235});
    parts.push({geo:torusGeo(.058,.017), mat:'gold', x:.10, y:-.80, z:-.235, rx:.4});
  } else if(hairStyle==='knot'){
    hairGeos.push(hairSDF([E(0,.215,-.025,.297,.295,.287),E(0,.50,-.05,.125,.115,.125),
      C(-.282,.20,.01,-.285,.02,.0,.036,.03),C(.282,.20,.01,.285,.02,.0,.036,.03),
      C(0,.335,.20,0,.36,-.05,.07,.085)],[[-.4,-.08,-.4],[.4,.68,.38]],10,'knot'));
    parts.push({geo:torusGeo(.082,.02), mat:'gold', y:.425, z:-.04, rx:.5});
    parts.push({geo:S.taperedTube([[-.10,.60,-.04],[.16,.47,-.04]],[.013,.010],6,paintSoft,key+'|stick'), mat:'gold'});
  } else if(hairStyle==='ponytail'){
    hairGeos.push(hairSDF([E(0,.21,-.03,.30,.30,.29),
      C(-.278,.14,.02,-.282,-.08,0,.042,.034),C(.278,.14,.02,.282,-.08,0,.042,.034),
      C(0,.345,.20,0,.37,-.05,.072,.088),
      C(0,.40,-.24,.01,.10,-.345,.085,.070),C(.01,.10,-.345,0,-.28,-.325,.070,.045),C(0,-.28,-.325,0,-.44,-.29,.045,.026)
    ],[[-.4,-.56,-.5],[.4,.58,.38]],11,'pony'));
    parts.push({geo:torusGeo(.075,.022), mat:'tie', y:.40, z:-.235, rx:.7});
  } else if(hairStyle==='cap'){
    hairGeos.push(hairSDF([E(0,.20,-.02,.294,.27,.283),
      C(-.283,.20,0,-.286,.05,0,.038,.03),C(.283,.20,0,.286,.05,0,.038,.03),
      E(0,.06,-.245,.13,.045,.05)],[[-.4,-.06,-.4],[.4,.52,.36]],9,'caphair'));
    var capGeo = sdfGeo(U([E(0,.235,-.02,.307,.24,.30),E(0,.285,.30,.24,.030,.19),E(0,.465,-.02,.032,.032,.032)],.03),
      [[-.4,.16,-.4],[.4,.55,.55]],12,paintCloth,key+'|cap');
    parts.push({geo:capGeo, mat:'tunic'});
    parts.push({geo:ballGeo(.055,.75,1.15,.35), mat:'leaf', y:.345, z:.262, rz:.5});
  } else { // short
    var strands=[E(0,.205,-.02,.294,.275,.284),
      C(-.283,.20,0,-.286,.05,0,.038,.03),C(.283,.20,0,.286,.05,0,.038,.03),
      E(0,.06,-.245,.13,.045,.05)];
    for(var si=0;si<7;si++) strands.push(C(-.162+si*.054,.36,.20,-.162+si*.054+(si-3)*.006,.30-(si%2)*.014,.252,.026,.018));
    for(var sw=0;sw<3;sw++) strands.push(C(-.14+sw*.02,.42,.12-sw*.06,.10,.44,-.02-sw*.05,.028,.022));
    hairGeos.push(hairSDF(strands,[[-.4,-.06,-.4],[.4,.56,.4]],11,'short'));
  }
  hairGeos.forEach(function(g){ parts.push({geo:g, mat:'hair'}); });
  /* accessories + role headgear */
  if(accessory==='bandana'){
    parts.push({geo:sdfGeo(U([E(0,.24,-.01,.302,.24,.292),E(.295,.16,-.09,.05,.065,.04),C(.31,.10,-.10,.325,-.02,-.11,.028,.02)],.03),
      [[-.4,-.08,-.4],[.42,.54,.38]],11,paintCloth,key+'|bandana'), mat:'bandana'});
  }
  if(accessory==='feather'){
    parts.push({geo:ballGeo(.16,.28,1.35,.1), mat:'feather', x:.31, y:.44, rz:-.5});
    parts.push({geo:ballGeo(.12,.26,1.2,.09), mat:'feather2', x:.365, y:.375, z:-.03, rz:-.75});
  }
  if(outfit==='severance'){
    parts.push({geo:primGeo(new THREE.CylinderGeometry(.30,.325,.10,18,1,true)), mat:'severance', y:.30, rx:-.10}); // circlet band
    parts.push({geo:octaGeo(.055), mat:'severanceGem', y:.34, z:.29, sy:1.6});
  }
  if(outfit==='keeper'||outfit==='warden'){
    parts.push({geo:torusGeo(.285,.026), mat:'gold', y:.335, rx:Math.PI/2-.12}); // keeper circlet
  }
  if(outfit==='healer'){
    parts.push({geo:sdfGeo(U([E(0,.30,-.03,.305,.20,.295),C(0,.34,-.26,0,-.05,-.30,.16,.13)],.035),
      [[-.4,-.16,-.48],[.4,.56,.36]],11,paintCloth,key+'|veil'), mat:'veil'});
  }
  if(outfit==='innkeeper'||outfit==='gardener'){
    parts.push({geo:sdfGeo(U([E(0,.33,-.01,.30,.13,.29),E(0,.30,.24,.30,.025,.16)],.03),
      [[-.42,.18,-.4],[.42,.52,.46]],11,paintCloth,key+'|sunhat'), mat:'straw'});
  }
  return parts;
}
function upperArmParts(bf){
  var key='v4uarm|'+bf.toFixed(2);
  var geo=sdfGeo(U([
    E(0,.01,0,.125,.11,.125),
    C(0,.02,0,0,-.40,0,.088,.066),
    E(0,-.20,.01,.085,.16,.085)
  ],.04),[[-.2,-.52,-.2],[.2,.18,.2]],11,paintCloth,key);
  return [{geo:geo, mat:'tunic'}];
}
function forearmParts(side,band){
  var key='v4farm|'+side+'|'+(band?1:0);
  var fingers=[];
  for(var fi=0;fi<4;fi++) fingers.push(C(-.049+fi*.033,-.52,.02,-.052+fi*.034,-.60,.035,.016,.013));
  fingers.push(C(.075,-.47,.03,.105,-.545,.045,.016,.013)); // thumb
  var geo=sdfGeo(U([
    E(0,0,0,.072,.072,.072),
    C(0,.02,0,0,-.40,.005,.068,.052),
    E(0,-.465,.01,.078,.052,.092),                            // palm
    E(0,-.30,.0,.060,.12,.060)
  ].concat(fingers),.028),[[-.18,-.68,-.18],[.20,.12,.20]],13,paintSoft,key+'|arm');
  var parts=[
    {geo:geo, mat:'glove'},
    {geo:torusGeo(.070,.021), mat:'tunicDark', y:-.06, rx:Math.PI/2},
    {geo:torusGeo(.060,.018), mat:'leather', y:-.395, rx:Math.PI/2}
  ];
  if(band){
    parts.push({geo:torusGeo(.072,.026), mat:'gold', y:-.335, rx:Math.PI/2});
    parts.push({geo:octaGeo(.045), mat:'gem', y:-.335, z:.075});
    for(var sgm=0;sgm<8;sgm++){ var a=sgm/8*Math.PI*2;
      parts.push({geo:boxGeo(.028,.02,.028), mat:sgm===0?'gem':'gold', x:Math.sin(a)*.074, y:-.335, z:Math.cos(a)*.074, ry:a});
    }
  }
  return parts;
}
function thighParts(bf,outfit){
  var key='v4thigh|'+bf.toFixed(2)+'|'+outfit;
  var geo=sdfGeo(U([
    C(0,.04,0,0,-.42,0,.125,.088),
    E(0,-.16,.015,.125,.20,.125),
    E(0,-.40,.01,.088,.085,.09)
  ],.045),[[-.22,-.54,-.22],[.22,.16,.22]],11,paintCloth,key);
  return [{geo:geo, mat: outfit==='robe' ? 'tunicDark' : 'cloth'}];
}
function shinParts(){
  var key='v4shin';
  var leg=sdfGeo(U([
    E(0,0,.01,.086,.082,.09),
    C(0,.02,0,0,-.38,0,.088,.062),
    E(0,-.16,-.025,.082,.15,.082)                             // calf
  ],.04),[[-.18,-.48,-.2],[.18,.14,.2]],11,paintCloth,key+'|leg');
  var boot=sdfGeo(U([
    RB(0,-.415,.045,.085,.055,.17,.045),
    E(0,-.445,.175,.078,.042,.085),                           // toe
    E(0,-.45,-.10,.072,.045,.06),                             // heel
    C(0,-.30,0,0,-.42,.01,.082,.078)                          // boot shaft
  ],.03),[[-.16,-.56,-.22],[.16,-.22,.32]],12,paintCloth,key+'|boot');
  return [
    {geo:leg, mat:'clothDark'},
    {geo:boot, mat:'leather'},
    {geo:boxGeo(.185,.032,.38), mat:'sole', y:-.492, z:.05},
    {geo:torusGeo(.092,.027), mat:'leather', y:-.345, rx:Math.PI/2},
    {geo:torusGeo(.082,.014), mat:'leatherDark', y:-.40, rx:Math.PI/2},
    {geo:ballGeo(.02,1,.8,.5), mat:'gold', x:.085, y:-.40, z:.03}
  ];
}
function cloakParts(bf){
  var cg=new THREE.PlaneGeometry(.52*bf,.72,6,5), pos=cg.attributes.position;
  for(var i=0;i<pos.count;i++){ var x=pos.getX(i); pos.setZ(i,-(x*x)*1.15-.015); }
  cg.computeVertexNormals(); primGeo(cg);
  return [
    {geo:cg, mat:'cloak', y:-.35, z:-.015},
    {geo:boxGeo(.52*bf,.035,.02), mat:'gold', y:-.695, z:-.05}
  ];
}

/* ---------- role/outfit derivation for NPC variety ---------- */
function outfitFor(opts){
  if(opts.outfit) return opts.outfit;
  var r=(opts.role||'')+' '+(opts.name||'');
  if(/severance|chairman|researcher|engineer|observer|handler/i.test(r)) return 'severance';
  if(/trial|keeper.*trial|herald/i.test(r)) return 'keeper';
  if(/warden/i.test(r)) return 'warden';
  if(/healer|med|herbalist|alba|sister|brother/i.test(r)) return 'healer';
  if(/innkeeper|tavern|keeper|clerk|shop|trader|stall/i.test(r)) return 'innkeeper';
  if(/gardener|sanctuary/i.test(r)) return 'gardener';
  if(/kaen|elder|guide|pilgrim/i.test(r)) return 'robe';
  if(/flight|smith|mason|forge|scout|courier/i.test(r)) return 'apron';
  return 'explorer';
}
function seedOf(str){ var h=2166136261; str=String(str||'npc'); for(var i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); } return (h>>>0)/4294967295; }

/* ---------- the factory (same contract as legacy humanoid) ---------- */
function buildHumanoid(skin,tunic,hairColor,hairStyle,bodyId,accessory,opts){
  opts=opts||{};
  var isPlayer = !!opts.player;
  var outfit = isPlayer ? 'explorer' : outfitFor(opts);
  var seed = seedOf(opts.name||opts.role||'player');
  var face = opts.face || (isPlayer?'bright':['bright','calm','bold'][Math.floor(seed*3)%3]);
  var gender = opts.gender || (isPlayer?'boy':(seed>.5?'girl':'boy'));
  if(!isPlayer && !opts.hairStyleGiven && hairStyle==='short' && seed>.62) hairStyle = gender==='girl'?'ponytail':'knot';
  var height = typeof opts.height==='number'?opts.height:(isPlayer?1:[.94,.98,1.02,1.06][Math.floor(seed*4)%4]);
  var buildF = typeof opts.build==='number'?opts.build:(isPlayer?1:[.9,1,1.12][Math.floor(seed*7)%3]);
  var bf=(bodyId==='slim'?.84:bodyId==='sturdy'?1.2:1)*buildF;
  bf=Math.round(bf*10)/10; // bucket so geometries stay shared
  var shF=gender==='girl'?.92:1.05, hipF=gender==='girl'?1.07:1;
  var trouser=opts.trouserColor!=null?opts.trouserColor:0x3f342a;
  var mats={
    skin:mat(skin,'skin'), skinShade:mat(dark(skin,.84),'skin'),
    tunic:mat(tunic,'cloth'), tunicDark:mat(dark(tunic,.6),'cloth'),
    cloth:mat(trouser,'cloth'), clothDark:mat(dark(trouser,.68),'cloth'),
    leather:mat(opts.bootColor!=null?opts.bootColor:0x8a5f36,'leather'),
    leatherDark:mat(0x5f4126,'leather'), sole:mat(0xffffff,'cloth'),
    glove:opts.gloveColor!=null?mat(opts.gloveColor,'cloth'):mat(skin,'skin'),
    gold:mat(0xd9a441,'gold'), hair:mat(hairColor,'hair'), hairDark:mat(dark(hairColor,.7),'hair'),
    eyeWhite:mat(0xffffff,'cloth'), iris:mat(0xffffff,'cloth'), dark:mat(0xffffff,'cloth'),
    cheek:mat(0xffffff,'cloth'), lip:mat(gender==='girl'?0xc06a72:0xa85a4c,'skin'),
    gem:mat(0x8ad9c2,'gem'), leaf:mat(0xffffff,'cloth'), tie:mat(0xffffff,'cloth'),
    roll:mat(0xffffff,'cloth'), bandana:mat(0xffffff,'cloth'),
    feather:mat(0xffffff,'cloth'), feather2:mat(0xffffff,'cloth'),
    apron:mat(0xffffff,'cloth'), apronDark:mat(0xffffff,'cloth'),
    veil:mat(0xffffff,'cloth'), straw:mat(0xffffff,'cloth'),
    severance:mat(0xffffff,'cloth'), severanceGem:mat(0x9a6ae0,'gem'),
    cloak:mat(dark(tunic,.6),'cloak'), detail:mat(0xffffff,'cloth')
  };
  var grp=new THREE.Group();
  var hips=new THREE.Group(); hips.position.y=.98; grp.add(hips);
  hips.add(segmentMeshes(hipsParts(bf,hipF,outfit),mats));
  var torso=new THREE.Group(); torso.position.y=.10; hips.add(torso);
  torso.add(segmentMeshes(torsoParts(bf,shF,outfit,isPlayer||outfit==='explorer'),mats));
  if(accessory==='scarf'){
    torso.add(segmentMeshes([
      {geo:torusGeo(.195,.062),mat:'bandana',y:.655,rx:Math.PI/2},
      {geo:S.taperedTube([[.145,.58,.235],[.155,.40,.26]],[.045,.038],8,paintCloth,'v4scarf1'),mat:'bandana'},
      {geo:S.taperedTube([[.20,.58,.22],[.215,.45,.24]],[.038,.032],8,paintCloth,'v4scarf2'),mat:'bandana'}
    ],mats));
  }
  if(accessory==='pendant'){
    torso.add(segmentMeshes([
      {geo:torusGeo(.148,.013),mat:'leatherDark',y:.52,z:.195,rx:.35},
      {geo:octaGeo(.072),mat:'gold',y:.375,z:.295}
    ],mats));
  }
  var cloakG=new THREE.Group(); cloakG.position.set(0,.60,-.27); torso.add(cloakG);
  if(outfit!=='innkeeper'&&outfit!=='gardener') cloakG.add(segmentMeshes(cloakParts(bf),mats));
  var head=new THREE.Group(); head.position.y=.78; torso.add(head);
  head.add(segmentMeshes(headParts(face,gender,hairStyle,accessory,outfit),mats));
  function makeArm(side){
    var sh=new THREE.Group(); sh.position.set(side*.40*bf*shF,.58,0); torso.add(sh);
    sh.add(segmentMeshes(upperArmParts(bf),mats));
    var el=new THREE.Group(); el.position.y=-.42; sh.add(el);
    el.add(segmentMeshes(forearmParts(side,side<0),mats));
    return {sh:sh,el:el};
  }
  var armL=makeArm(-1), armR=makeArm(1);
  // Unity Band handle for the animator's pulse (gem mesh inside forearm segment)
  var bandMesh=null;
  armL.el.traverse(function(o){ if(o.isMesh&&o.userData.part==='gold') bandMesh=o; });
  if(bandMesh){ bandMesh.userData.gem=null; armL.el.traverse(function(o){ if(o.isMesh&&o.userData.part==='gem') bandMesh.userData.gem=o; }); }
  function makeLeg(side){
    var hip=new THREE.Group(); hip.position.set(side*.17*bf,-.06,0); hips.add(hip);
    hip.add(segmentMeshes(thighParts(bf,outfit),mats));
    var knee=new THREE.Group(); knee.position.y=-.42; hip.add(knee);
    knee.add(segmentMeshes(shinParts(),mats));
    var ankle=new THREE.Group(); ankle.position.y=-.40; knee.add(ankle);
    return {hip:hip,knee:knee,foot:ankle};
  }
  var legL=makeLeg(-1), legR=makeLeg(1);
  if(typeof makeBlobShadow==='function'){ var blob=makeBlobShadow(1.3); blob.position.y=.045; grp.add(blob); }
  grp.scale.set(1,height,1);
  grp.userData.rig={hips:hips,torso:torso,head:head,cloak:cloakG,hair:head,
    shoulderL:armL.sh,elbowL:armL.el,shoulderR:armR.sh,elbowR:armR.el,
    hipL:legL.hip,kneeL:legL.knee,hipR:legR.hip,kneeR:legR.knee,
    footL:legL.foot,footR:legR.foot,band:bandMesh,hipsBaseY:.98};
  grp.userData.armL=armL.sh; grp.userData.armR=armR.sh;
  grp.userData.legL=legL.hip; grp.userData.legR=legR.hip;
  grp.userData.v4={outfit:outfit,face:face,gender:gender,hairStyle:hairStyle};
  var meshes=0,tris=0;
  grp.traverse(function(o){ if(o.isMesh){ meshes++; var g=o.geometry; tris+=(g.index?g.index.count:g.attributes.position.count)/3; } });
  grp.userData.v4.meshes=meshes; grp.userData.v4.tris=Math.round(tris);
  return grp;
}

window.EoUHumanoid={ build:buildHumanoid, outfitFor:outfitFor,
  stats:function(){ return {materials:Object.keys(matCache).length, cachedGeometries:Object.keys(S.cache).filter(function(k){return k.indexOf('v4')===0;}).length}; } };
})();
