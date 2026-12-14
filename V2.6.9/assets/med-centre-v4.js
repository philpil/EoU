/* ============================================================
   Echoes of Unity — Blender Med Centre rollout (V2.5.9)
   assets/med-centre-v4.js (loaded after kinari-centre-v4.js)

   Phil approved the Med Centre proof 2026-12-14. One
   production GLB (merged by material, painted textures)
   replaces all 9 Med Centre exteriors, with regional
   roof/shutter/banner accent tints from the same base.
   Procedural centres are built first and retained as
   fallback if the GLB fails. Building ids, interiors,
   healers, healing, doors, labels and town layout are
   untouched — only the exterior mesh inside each existing
   centre group swaps.

   Herb garden: the proof's planters/pots sit on the +X side
   (local x 4.0..6.35). They are merged into separate
   garden_* meshes in the GLB and kept per town only where
   gardenFits() — a check against that town's own plan
   (neighbouring slots, cottages, stalls, lamps, fixed
   obstacles) — shows the footprint is clear. Where the
   garden is kept, its colliders are added at swap time;
   where it would clash, the garden meshes are dropped for
   that settlement only.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['medCentre'] = {
    url:'assets/models/med-centre.glb.b64',
    label:'Blender Med Centre (V2.5.9)' };
}
/* Regional palettes: roof/wall/banner are multipliers over the
   painted textures (blue-grey slate / warm plaster / blue
   banner base), shutter absolute. */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],          wall:[1,1,1],          shutter:0x5294d6, banner:[1,1,1] },
  greenhollow:{ roof:[0.85,1.05,0.85], wall:[1,1.02,0.96],   shutter:0x3a7a5a, banner:[0.9,1.05,0.85] },
  azure:{ roof:[0.75,0.95,1.25],      wall:[1.05,1.03,0.98], shutter:0x2a6b9a, banner:[0.7,0.95,1.3] },
  embercrag:{ roof:[1.35,0.62,0.50],  wall:[0.66,0.58,0.54], shutter:0x9a5a2a, banner:[1.3,0.65,0.55] },
  frostmere:{ roof:[1.15,1.25,1.60],  wall:[0.95,1.02,1.14], shutter:0x4a7ab0, banner:[1.1,1.2,1.5] },
  stonefall:{ roof:[1.10,0.90,0.65],  wall:[0.95,0.90,0.82], shutter:0x7a6248, banner:[1.05,0.9,0.7] },
  stormvale:{ roof:[0.75,0.85,1.35],  wall:[0.88,0.90,0.98], shutter:0x46557f, banner:[0.8,0.9,1.3] },
  skyridge:{ roof:[0.70,1.05,1.25],   wall:[1.02,1.0,0.96],  shutter:0x3a7a9a, banner:[0.75,1.05,1.25] },
  duskmire:{ roof:[0.85,0.95,1.15],   wall:[0.80,0.78,0.94], shutter:0x54684a, banner:[0.85,0.95,1.15] }
};
var stats = { spots:0, swapped:0, fallback:0, meshesPerCentre:0,
              trisPerCentre:0, gardenMeshes:0, gardenKept:0,
              gardenDropped:0, gardenBySettlement:{}, source:'pending' };
var matCache = {};
function tintedMaterial(src, palKey){
  var key = palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(src.name==='roofBlue' || src.name==='roofEdge')
    m.color.setRGB(pal.roof[0], pal.roof[1], pal.roof[2]);
  else if(src.name==='plaster')
    m.color.setRGB(pal.wall[0], pal.wall[1], pal.wall[2]);
  else if(src.name==='softBlue')
    m.color.setHex(pal.shutter);
  else if(src.name==='bannerBlue' || src.name==='blueAccent')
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
/* ---- herb garden per-town placement check ----
   Garden prop points in building-local units (0.68 game scale),
   front is +z: three planters (r covers the planter box) and
   three herb pots. A town keeps the garden only if every prop
   point clears every obstacle's footprint radius — neighbouring
   buildings/cottages/stalls from that town's own plan, fixed
   obstacles, and the centre's own front props. Footprint radii
   are the models' real half-extents, not the wider scatter-
   exclusion radii, so a genuinely clear side passes. */
var GARDEN_PROPS = [ /* local [px,pz,r]: planters, then pots */
  [5.17,1.63,1.00],[5.17,-0.14,1.00],[5.17,-1.90,1.00],
  [4.22,2.92,0.25],[6.26,2.92,0.25],[6.26,-2.92,0.25] ];
var OWN_PROPS = [ /* the centre's own solid props, local frame */
  [-0.99,3.04,0.18],[0.99,3.04,0.18],[-3.98,3.54,0.30],[3.98,3.54,0.30],
  [-2.31,4.35,0.30],[2.31,4.35,0.30],[-3.09,3.09,0.70],[3.09,3.09,0.70],
  [-4.01,1.50,0.40],[-4.01,0.85,0.40],[-3.98,-0.07,0.45],
  [-4.18,2.65,0.55],[-2.14,2.62,0.45],[2.14,2.62,0.45] ];
function gardenFits(sid, holder){
  try{
    if(typeof townPlan!=='function') return false;
    var plan = townPlan(sid);
    if(!plan || !plan.slots || !plan.slots.med) return false;
    var hx = holder.position.x, hz = holder.position.z, ry = holder.rotation.y;
    var cos = Math.cos(ry), sin = Math.sin(ry), obs = [];
    Object.keys(plan.slots).forEach(function(k){
      if(k==='med') return;
      var s = plan.slots[k];
      obs.push([s.x, s.z, k==='townhall' ? 4.6 : (k==='signature' ? 4.0 : 3.9)]);
    });
    (plan.cottages||[]).forEach(function(c){ obs.push([c.x,c.z,3.1]); });
    (plan.regionHouses||[]).forEach(function(c){ obs.push([c.x,c.z,3.3]); });
    (plan.stalls||[]).forEach(function(s){ obs.push([s.x,s.z,1.9]); });
    if(plan.board) obs.push([plan.board.x, plan.board.z, 1.3]);
    if(plan.well) obs.push([plan.well.x, plan.well.z, 1.7]);
    obs.push([plan.cx, plan.cz, 2.55]); /* fountain */
    (plan.lamps||[]).forEach(function(l){ obs.push([l.x,l.z,0.35]); });
    (plan.signs||[]).forEach(function(s){ obs.push([s.x,s.z,0.6]); });
    if(typeof townFixedObstacles==='function')
      townFixedObstacles(sid).forEach(function(o){ obs.push([o[0],o[1],Math.min(o[2],8)]); });
    var local = obs.map(function(o){
      var dx = o[0]-hx, dz = o[1]-hz;
      return [cos*dx - sin*dz, sin*dx + cos*dz, o[2]];
    }).concat(OWN_PROPS);
    for(var i=0;i<local.length;i++){
      for(var j=0;j<GARDEN_PROPS.length;j++){
        var p = GARDEN_PROPS[j];
        if(Math.hypot(local[i][0]-p[0], local[i][1]-p[1]) < local[i][2] + p[2]) return false;
      }
    }
    return true;
  }catch(e){ return false; }
}
function addGardenColliders(holder){
  if(typeof colliders==='undefined') return;
  var hx = holder.position.x, hz = holder.position.z, ry = holder.rotation.y;
  GARDEN_PROPS.forEach(function(p){
    colliders.push({ x:hx+Math.cos(ry)*p[0]+Math.sin(ry)*p[1],
                     z:hz-Math.sin(ry)*p[0]+Math.cos(ry)*p[1],
                     r:p[2], kind:'medgarden' });
  });
}
/* The GLB loader names meshes from mesh data, but each mesh sits
   inside a node group carrying the Blender object name — garden
   pieces are the ones whose node (or mesh) name starts garden_. */
function isGardenMesh(o){
  return o.isMesh && (o.name.indexOf('garden_')===0 ||
    (o.parent && o.parent.name.indexOf('garden_')===0));
}
function removeGardenMesh(o){
  var node = (o.parent && o.parent.name.indexOf('garden_')===0) ? o.parent : o;
  if(node.parent) node.parent.remove(node);
}
var template = null, loadFailed = false, loadStarted = false;
function startLoad(){
  if(loadStarted) return; loadStarted = true;
  var done = function(res){
    if(res && res.source==='glb' && res.group){
      template = res.group;
      stats.source = 'glb';
      var meshes=0, tris=0, garden=0;
      template.traverse(function(o){
        if(o.isMesh){
          meshes++;
          if(isGardenMesh(o)) garden++;
          var g=o.geometry;
          tris += g.index ? g.index.count/3 : g.attributes.position.count/3;
          g.userData.shared = true;
        }
      });
      stats.meshesPerCentre = meshes;
      stats.trisPerCentre = Math.round(tris);
      stats.gardenMeshes = garden;
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('medCentre', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/med-centre.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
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
  var gardenMeshes = [];
  clone.traverse(function(o){
    if(o.isMesh){
      if(isGardenMesh(o)) gardenMeshes.push(o);
      if(Array.isArray(o.material))
        o.material = o.material.map(function(m){ return tintedMaterial(m, palKey); });
      else
        o.material = tintedMaterial(o.material, palKey);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
  });
  /* herb garden: keep only where this town's plan leaves room */
  var keep = gardenFits(spot.settlement, holder);
  stats.gardenBySettlement[spot.settlement] = keep;
  if(keep){
    stats.gardenKept++;
    addGardenColliders(holder);
  } else {
    stats.gardenDropped++;
    gardenMeshes.forEach(removeGardenMesh);
  }
  clone.scale.setScalar(0.68);
  clone.name = 'med-centre-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__medCentreSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__medCentreAudit = function(){
  var spots = window.__medCentreSpots || [];
  var bySettlement={};
  spots.forEach(function(s){
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerCentre:stats.meshesPerCentre,
    trisPerCentre:stats.trisPerCentre,
    drawCallsPerCentre:stats.meshesPerCentre,
    gardenMeshes:stats.gardenMeshes, gardenKept:stats.gardenKept,
    gardenDropped:stats.gardenDropped,
    gardenBySettlement:stats.gardenBySettlement,
    bySettlement:bySettlement };
};
startLoad();
/* Centres register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=9)) clearInterval(timer);
}, 700);
})();
