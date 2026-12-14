/* ============================================================
   Echoes of Unity — Blender Kinari Centre rollout (V2.5.8)
   assets/kinari-centre-v4.js (loaded after townhall-v4.js)

   Phil approved the Kinari Centre proof 2026-12-13. One
   production GLB (merged by material, painted textures)
   replaces all 9 Kinari Centre exteriors, with regional
   roof/shutter/banner accent tints from the same base.
   Procedural centres are built first and retained as
   fallback if the GLB fails. Building ids, interiors,
   keepers, doors, labels and town layout are untouched —
   only the exterior mesh inside each existing centre group
   swaps. The proof's fenced run/garden is excluded: at
   production scale it would reach 7.7 units sideways from
   the centre, into the neighbouring cottage row (9 units
   away) in every town plan.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['kinariCentre'] = {
    url:'assets/models/kinari-centre.glb.b64',
    label:'Blender Kinari Centre (V2.5.8)' };
}
/* Regional palettes: roof/wall/banner are multipliers over the
   painted textures (green-teal tile / warm plaster / green
   banner base), shutter absolute. */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],          wall:[1,1,1],          shutter:0x14737a, banner:[1,1,1] },
  greenhollow:{ roof:[0.88,1.06,0.78], wall:[1,1.02,0.96],   shutter:0x2e7a44, banner:[0.9,1.05,0.85] },
  azure:{ roof:[0.58,1.0,1.42],       wall:[1.05,1.03,0.98], shutter:0x1c6b8a, banner:[0.65,0.95,1.35] },
  embercrag:{ roof:[1.45,0.55,0.42],  wall:[0.66,0.58,0.54], shutter:0x8a3c1c, banner:[1.35,0.62,0.5] },
  frostmere:{ roof:[1.18,1.32,1.72],  wall:[0.95,1.02,1.14], shutter:0x3a6b9a, banner:[1.1,1.2,1.55] },
  stonefall:{ roof:[1.12,0.86,0.60],  wall:[0.95,0.90,0.82], shutter:0x6b4a2a, banner:[1.05,0.88,0.68] },
  stormvale:{ roof:[0.70,0.86,1.42],  wall:[0.88,0.90,0.98], shutter:0x3d4a63, banner:[0.75,0.88,1.3] },
  skyridge:{ roof:[0.64,1.10,1.32],   wall:[1.02,1.0,0.96],  shutter:0x2e7a9a, banner:[0.7,1.05,1.25] },
  duskmire:{ roof:[0.84,0.96,1.22],   wall:[0.80,0.78,0.94], shutter:0x4a5a3a, banner:[0.85,0.95,1.15] }
};
var stats = { spots:0, swapped:0, fallback:0, meshesPerCentre:0,
              trisPerCentre:0, source:'pending' };
var matCache = {};
function tintedMaterial(src, palKey){
  var key = palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(src.name==='roofGreen' || src.name==='roofEdge')
    m.color.setRGB(pal.roof[0], pal.roof[1], pal.roof[2]);
  else if(src.name==='plaster')
    m.color.setRGB(pal.wall[0], pal.wall[1], pal.wall[2]);
  else if(src.name==='teal')
    m.color.setHex(pal.shutter);
  else if(src.name==='bannerGreen' || src.name==='greenAccent')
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
var template = null, loadFailed = false, loadStarted = false;
function startLoad(){
  if(loadStarted) return; loadStarted = true;
  var done = function(res){
    if(res && res.source==='glb' && res.group){
      template = res.group;
      stats.source = 'glb';
      var meshes=0, tris=0;
      template.traverse(function(o){
        if(o.isMesh){
          meshes++;
          var g=o.geometry;
          tris += g.index ? g.index.count/3 : g.attributes.position.count/3;
          g.userData.shared = true;
        }
      });
      stats.meshesPerCentre = meshes;
      stats.trisPerCentre = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('kinariCentre', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/kinari-centre.glb.b64')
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
  clone.scale.setScalar(0.72);
  clone.name = 'kinari-centre-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__kinariCentreSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__kinariCentreAudit = function(){
  var spots = window.__kinariCentreSpots || [];
  var bySettlement={};
  spots.forEach(function(s){
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerCentre:stats.meshesPerCentre,
    trisPerCentre:stats.trisPerCentre,
    drawCallsPerCentre:stats.meshesPerCentre,
    bySettlement:bySettlement };
};
startLoad();
/* Centres register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=9)) clearInterval(timer);
}, 700);
})();
