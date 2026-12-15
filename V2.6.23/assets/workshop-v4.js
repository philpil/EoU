/* ============================================================
   Echoes of Unity — Blender Workshop rollout (V2.5.10)
   assets/workshop-v4.js (loaded after med-centre-v4.js)

   Phil approved the Workshop proof 2026-12-14. One production
   GLB (merged by material, painted textures) replaces all 9
   Workshop exteriors, with regional slate/plaster/banner
   tints and absolute rust shutter colours from the same
   base. The proof's ember glow was deepened to deep orange
   at production (it rendered bright yellow in the proof).
   Procedural workshops are built first and retained as
   fallback if the GLB fails. Building ids, doors, labels,
   shop behaviour and town layout are untouched — only the
   exterior mesh inside each existing workshop group swaps.
   (Workshops have no interior; Interact opens the resource
   shop, unchanged.)

   Work yard: the proof's forge yard (shelter, anvil,
   workbench, grindstone, brazier, log/coal piles) extends
   local -X. It is a SEPARATE prop-set GLB
   (workshop-yard.glb.b64) and is placed per town only where
   yardFits() — a check against that town's own plan
   (neighbouring slots, cottages, stalls, lamps, fixed
   obstacles) — shows the footprint is clear. Where the yard
   is kept, its colliders are added at swap time; where it
   would clash, the yard is dropped for that settlement only.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['workshop'] = {
    url:'assets/models/workshop.glb.b64',
    label:'Blender Workshop (V2.5.10)' };
  EoUAssets.manifest['workshopYard'] = {
    url:'assets/models/workshop-yard.glb.b64',
    label:'Blender Workshop Yard (V2.5.10)' };
}
/* Regional palettes: slate/wall/banner are multipliers over
   the painted textures (grey slate / warm plaster / rust
   banner base), shutter absolute (rust family). */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],          wall:[1,1,1],          shutter:0x994a21, banner:[1,1,1] },
  greenhollow:{ roof:[0.85,1.05,0.85], wall:[1,1.02,0.96],   shutter:0x7a5a2a, banner:[0.9,1.05,0.85] },
  azure:{ roof:[0.75,0.95,1.25],      wall:[1.05,1.03,0.98], shutter:0x2a6b8a, banner:[0.7,0.95,1.3] },
  embercrag:{ roof:[1.35,0.62,0.50],  wall:[0.66,0.58,0.54], shutter:0xb05024, banner:[1.3,0.65,0.55] },
  frostmere:{ roof:[1.15,1.25,1.60],  wall:[0.95,1.02,1.14], shutter:0x4a7ab0, banner:[1.1,1.2,1.5] },
  stonefall:{ roof:[1.10,0.90,0.65],  wall:[0.95,0.90,0.82], shutter:0x8a6a3a, banner:[1.05,0.9,0.7] },
  stormvale:{ roof:[0.75,0.85,1.35],  wall:[0.88,0.90,0.98], shutter:0x5a4a7a, banner:[0.8,0.9,1.3] },
  skyridge:{ roof:[0.70,1.05,1.25],   wall:[1.02,1.0,0.96],  shutter:0x3a7a9a, banner:[0.75,1.05,1.25] },
  duskmire:{ roof:[0.85,0.95,1.15],   wall:[0.80,0.78,0.94], shutter:0x6b5a3a, banner:[0.85,0.95,1.15] }
};
var stats = { spots:0, swapped:0, fallback:0, meshesPerWorkshop:0,
              trisPerWorkshop:0, yardMeshes:0, yardTris:0,
              yardKept:0, yardDropped:0, yardBySettlement:{},
              yardSource:'pending', source:'pending' };
var matCache = {};
function tintedMaterial(src, palKey){
  var key = palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(src.name==='slate' || src.name==='roofEdge')
    m.color.setRGB(pal.roof[0], pal.roof[1], pal.roof[2]);
  else if(src.name==='plaster')
    m.color.setRGB(pal.wall[0], pal.wall[1], pal.wall[2]);
  else if(src.name==='rustAccent')
    m.color.setHex(pal.shutter);
  else if(src.name==='bannerRust' || src.name==='bannerCloth')
    m.color.setRGB(pal.banner[0], pal.banner[1], pal.banner[2]);
  else if(src.name==='windowGlow' || src.name==='lanternGlow'){
    m.emissive = new THREE.Color(0xa86f14);
    m.emissiveIntensity = 0.25;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  m.userData.shared = true;
  matCache[key] = m;
  return m;
}
/* ---- work yard per-town placement check ----
   Yard footprint in building-local units (0.68 game scale),
   front is +z. Rect covers shelter, anvil, bench, piles. */
var YARD_RECT = { x0:-7.41, x1:-3.47, z0:-2.38, z1:2.11 };
var YARD_PROPS = [ /* local [px,pz,r]: shelter posts, then props */
  [-6.91,1.59,0.26],[-6.91,-1.87,0.26],[-4.61,1.59,0.26],[-4.61,-1.87,0.26],
  [-5.97,0.65,0.48],[-6.66,0.65,0.37],[-5.61,-1.59,1.11],
  [-4.71,1.15,0.53],[-5.04,2.13,0.42],[-6.59,-2.55,0.58],
  [-4.71,-2.49,0.53],[-4.35,-2.16,0.37] ];
function yardFits(sid, holder){
  try{
    if(typeof townPlan!=='function') return false;
    var plan = townPlan(sid);
    if(!plan || !plan.slots || !plan.slots.workshop) return false;
    var hx = holder.position.x, hz = holder.position.z, ry = holder.rotation.y;
    var cos = Math.cos(ry), sin = Math.sin(ry), obs = [];
    Object.keys(plan.slots).forEach(function(k){
      if(k==='workshop') return;
      var s = plan.slots[k];
      obs.push([s.x, s.z, k==='townhall' ? 4.6 : 4.0]);
    });
    (plan.cottages||[]).forEach(function(c){ obs.push([c.x,c.z,3.0]); });
    (plan.regionHouses||[]).forEach(function(c){ obs.push([c.x,c.z,3.2]); });
    (plan.stalls||[]).forEach(function(s){ obs.push([s.x,s.z,2.2]); });
    if(plan.board) obs.push([plan.board.x, plan.board.z, 1.3]);
    if(plan.well) obs.push([plan.well.x, plan.well.z, 1.7]);
    obs.push([plan.cx, plan.cz, 2.5]); /* fountain */
    (plan.lamps||[]).forEach(function(l){ obs.push([l.x,l.z,0.35]); });
    (plan.signs||[]).forEach(function(s){ obs.push([s.x,s.z,0.6]); });
    if(typeof townFixedObstacles==='function')
      townFixedObstacles(sid).forEach(function(o){ obs.push([o[0],o[1],o[2]]); });
    for(var i=0;i<obs.length;i++){
      var dx = obs[i][0]-hx, dz = obs[i][1]-hz;
      var lx = cos*dx - sin*dz, lz = sin*dx + cos*dz;
      var rx = Math.max(YARD_RECT.x0-lx, 0, lx-YARD_RECT.x1);
      var rz = Math.max(YARD_RECT.z0-lz, 0, lz-YARD_RECT.z1);
      if(Math.hypot(rx,rz) < obs[i][2]) return false;
    }
    return true;
  }catch(e){ return false; }
}
function addYardColliders(holder){
  if(typeof colliders==='undefined') return;
  var hx = holder.position.x, hz = holder.position.z, ry = holder.rotation.y;
  YARD_PROPS.forEach(function(p){
    colliders.push({ x:hx+Math.cos(ry)*p[0]+Math.sin(ry)*p[1],
                     z:hz-Math.sin(ry)*p[0]+Math.cos(ry)*p[1],
                     r:p[2], kind:'workshop-yard' });
  });
}
var template = null, loadFailed = false, loadStarted = false;
var yardTemplate = null, yardFailed = false, yardStarted = false;
function prepareTemplate(group, yard){
  var meshes=0, tris=0;
  group.traverse(function(o){
    if(o.isMesh){
      meshes++;
      var g=o.geometry;
      tris += g.index ? g.index.count/3 : g.attributes.position.count/3;
      g.userData.shared = true;
    }
  });
  if(yard){ stats.yardMeshes = meshes; stats.yardTris = Math.round(tris); }
  else { stats.meshesPerWorkshop = meshes; stats.trisPerWorkshop = Math.round(tris); }
}
function loadKey(key, url, cb){
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load(key, function(){ return new THREE.Group(); }).then(cb)
      .catch(function(){ cb(null); });
  } else {
    EoUGLB.loadGLB(url)
      .then(function(res){ cb({source:'glb', group:res.scene}); })
      .catch(function(){ cb(null); });
  }
}
function startLoad(){
  if(loadStarted) return; loadStarted = true;
  loadKey('workshop', 'assets/models/workshop.glb.b64', function(res){
    if(res && res.source==='glb' && res.group){
      template = res.group; stats.source = 'glb';
      prepareTemplate(template, false);
    } else { loadFailed = true; stats.source = 'fallback'; }
    sweep();
    startYardLoad();
  });
}
function startYardLoad(){
  if(yardStarted) return; yardStarted = true;
  loadKey('workshopYard', 'assets/models/workshop-yard.glb.b64', function(res){
    if(res && res.source==='glb' && res.group){
      yardTemplate = res.group; stats.yardSource = 'glb';
      prepareTemplate(yardTemplate, true);
    } else { yardFailed = true; stats.yardSource = 'fallback'; }
    sweepYard();
  });
}
function applyTints(clone, palKey){
  clone.traverse(function(o){
    if(o.isMesh){
      if(Array.isArray(o.material))
        o.material = o.material.map(function(m){ return tintedMaterial(m, palKey); });
      else
        o.material = tintedMaterial(o.material, palKey);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
  });
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder) return;
  if(typeof ARCH_PROP_SPOTS!=='undefined'){
    for(var i=ARCH_PROP_SPOTS.length-1;i>=0;i--){
      var h=ARCH_PROP_SPOTS[i], p=h;
      while(p){ if(p===holder){ ARCH_PROP_SPOTS.splice(i,1); break; } p=p.parent; }
    }
  }
  /* clear procedural exterior, keep labels (sprites) */
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  var palKey = PALETTES[spot.settlement] ? spot.settlement : 'crosshaven';
  applyTints(clone, palKey);
  clone.scale.setScalar(0.72);
  clone.name = 'workshop-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__workshopSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
  sweepYard();
}
function sweepYard(){
  if(!yardTemplate) return;
  var spots = window.__workshopSpots || [];
  spots.forEach(function(spot){
    if(!spot.swapped || spot.yardDone) return;
    spot.yardDone = true;
    var keep = yardFits(spot.settlement, spot.group);
    stats.yardBySettlement[spot.settlement] = keep;
    if(keep){
      stats.yardKept++;
      var palKey = PALETTES[spot.settlement] ? spot.settlement : 'crosshaven';
      var clone = yardTemplate.clone(true);
      applyTints(clone, palKey);
      clone.scale.setScalar(0.72);
      clone.name = 'workshop-yard-v4';
      spot.group.add(clone);
      addYardColliders(spot.group);
    } else {
      stats.yardDropped++;
    }
  });
}
window.__workshopAudit = function(){
  var spots = window.__workshopSpots || [];
  var bySettlement={};
  spots.forEach(function(s){
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerWorkshop:stats.meshesPerWorkshop,
    trisPerWorkshop:stats.trisPerWorkshop,
    drawCallsPerWorkshop:stats.meshesPerWorkshop,
    yardSource:stats.yardSource, yardMeshes:stats.yardMeshes,
    yardTris:stats.yardTris, yardKept:stats.yardKept,
    yardDropped:stats.yardDropped, yardBySettlement:stats.yardBySettlement,
    bySettlement:bySettlement };
};
startLoad();
/* Workshops register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=9 &&
      (yardFailed || stats.yardKept+stats.yardDropped>=9))) clearInterval(timer);
}, 700);
})();
