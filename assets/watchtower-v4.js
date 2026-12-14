/* ============================================================
   Echoes of Unity — Blender Watchtower rollout (V2.5.11)
   assets/watchtower-v4.js (loaded after kinari-centre-v4.js)

   Phil approved the Watchtower proof 2026-12-14. One
   production GLB (merged by material, painted textures)
   replaces all 9 watchtower exteriors, with regional
   banner/shutter/slate accent tints from the same base.
   Procedural towers are built first and retained as
   fallback if the GLB fails. Building ids, labels and
   town layout are untouched — only the exterior mesh
   inside each existing tower group swaps. Watchtowers
   are non-enterable and stay that way. The brazier's
   emberGlow, the window glass and the lantern glass join
   the dusk lamplight clock (window.__winMats), like the
   sanctuary lamps.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['watchtower'] = {
    url:'assets/models/watchtower.glb.b64',
    label:'Blender Watchtower (V2.5.11)' };
}
/* Regional palettes: slate/banner are multipliers over the
   painted textures (blue-grey slate / navy banner base),
   shutter absolute. */
var PALETTES = {
  crosshaven:{ slate:[1,1,1],          shutter:0x33547a, banner:[1,1,1] },
  greenhollow:{ slate:[0.92,1.05,0.85], shutter:0x2e7a44, banner:[0.85,1.1,0.8] },
  azure:{ slate:[0.62,0.95,1.35],       shutter:0x1c6b8a, banner:[0.6,0.95,1.4] },
  embercrag:{ slate:[1.4,0.62,0.48],    shutter:0x8a3c1c, banner:[1.4,0.6,0.45] },
  frostmere:{ slate:[1.15,1.3,1.7],     shutter:0x3a6b9a, banner:[1.05,1.2,1.55] },
  stonefall:{ slate:[1.1,0.88,0.62],    shutter:0x6b4a2a, banner:[1.05,0.85,0.6] },
  stormvale:{ slate:[0.72,0.88,1.4],    shutter:0x3d4a63, banner:[0.7,0.85,1.35] },
  skyridge:{ slate:[0.66,1.08,1.3],     shutter:0x2e7a9a, banner:[0.65,1.05,1.3] },
  duskmire:{ slate:[0.85,0.98,1.2],     shutter:0x4a5a3a, banner:[0.8,0.95,1.2] }
};
var stats = { spots:0, swapped:0, fallback:0, meshesPerTower:0,
              trisPerTower:0, source:'pending' };
var matCache = {};
function tintedMaterial(src, palKey){
  var key = palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(src.name==='slate')
    m.color.setRGB(pal.slate[0], pal.slate[1], pal.slate[2]);
  else if(src.name==='shutterBlue')
    m.color.setHex(pal.shutter);
  else if(src.name==='bannerCloth' || src.name==='bannerTower')
    m.color.setRGB(pal.banner[0], pal.banner[1], pal.banner[2]);
  else if(src.name==='windowGlow'){
    m.emissive = new THREE.Color(0xa86f14);
    m.emissiveIntensity = 0.25;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  else if(src.name==='lanternGlow'){
    m.emissive = new THREE.Color(0xa86f14);
    m.emissiveIntensity = 0.25;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  else if(src.name==='emberGlow'){
    /* beacon brazier coals: warm ember on the dusk clock */
    m.emissive = new THREE.Color(0xff5a00);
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
      stats.meshesPerTower = meshes;
      stats.trisPerTower = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('watchtower', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/watchtower.glb.b64')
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
  clone.scale.setScalar(0.9);
  clone.name = 'watchtower-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__watchtowerSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__watchtowerAudit = function(){
  var spots = window.__watchtowerSpots || [];
  var bySettlement={};
  spots.forEach(function(s){
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerTower:stats.meshesPerTower,
    trisPerTower:stats.trisPerTower,
    drawCallsPerTower:stats.meshesPerTower,
    bySettlement:bySettlement };
};
startLoad();
/* Towers register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=9)) clearInterval(timer);
}, 700);
})();
