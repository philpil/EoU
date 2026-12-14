/* ============================================================
   Echoes of Unity — Blender market stall rollout (V2.5.1)
   assets/stall-v4.js (loaded after house-v4.js)

   Phil approved Stall V2 2026-12-13 (canopy roof fixed).
   One production stall GLB (merged by material, painted
   wood/sack textures, geometry canopy stripes) replaces all
   36 market stalls, with food/gear/crafting/resource variants
   from canopy + goods palettes and region accent bunting.
   Procedural stalls are built first and retained as fallback
   if the GLB fails. Stall ids/kinds, shop UI, stallholders,
   labels, market squares and colliders are untouched — only
   the exterior mesh inside each existing stall group swaps.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['stall'] = {
    url:'assets/models/market-stall.glb.b64',
    label:'Blender market stall (V2.5.1)' };
}
/* Kind variants: canopy colour + goods recolour. Food keeps the
   approved red/cream produce stall as authored. */
var KINDS = {
  food:     { canopy:0xb82e26, canopyDark:0x8a1f1a, goods:{} },
  gear:     { canopy:0x8a6a2a, canopyDark:0x664c1c, goods:{
    apple:0x7a4a2a, appleGreen:0x5a6b3a, orange:0xc98a4a, lemon:0xd9b36b,
    leaf:0x4a5a3a, leafDark:0x36422a, berry:0x6b3a5a, pumpkin:0x9a6a3a,
    cheese:0xb8a888, bread:0xa87f52, breadDark:0x7a5a36, carrot:0xb87a3a } },
  crafting: { canopy:0x1f7a6b, canopyDark:0x15594e, goods:{
    apple:0x2e8ad9, appleGreen:0x3ad9a8, orange:0xd98a2e, lemon:0xf2d13c,
    leaf:0x2e9a8a, leafDark:0x1f6b5e, berry:0x8a3ad9, pumpkin:0xd95a8a,
    cheese:0xf2e2a8, bread:0xc9a86b, breadDark:0x9a7a4a, carrot:0xe2547a } },
  resource: { canopy:0x4a7a3a, canopyDark:0x35592a, goods:{
    apple:0x8a8578, appleGreen:0x6b7a4a, orange:0xb07a3c, lemon:0xc9b36b,
    leaf:0x3f7a44, leafDark:0x2e5a34, berry:0x7a6b5a, pumpkin:0xa87f52,
    cheese:0xd8c4a2, bread:0x9a7a52, breadDark:0x6b4a2a, carrot:0xc98a4a } }
};
var REGION_ACCENT = {
  crosshaven:0x14737a, greenhollow:0x2e7a44, azure:0x1c6b8a,
  embercrag:0xb84a1c, frostmere:0x3a6b9a, stonefall:0x8a6a3a,
  stormvale:0x3d4a8a, skyridge:0x2e7a9a, duskmire:0x4a5a7a };
var stats = { spots:0, swapped:0, fallback:0, meshesPerStall:0, trisPerStall:0, source:'pending' };
var matCache = {};
function variantMaterial(src, spot){
  var key = spot.kind+'|'+spot.settlement+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var kind = KINDS[spot.kind] || KINDS.food;
  var m = src.clone();
  if(src.name==='canopyRed') m.color.setHex(kind.canopy);
  else if(src.name==='canopyRedDark') m.color.setHex(kind.canopyDark);
  else if(src.name==='teal') m.color.setHex(REGION_ACCENT[spot.settlement]||0x14737a);
  else if(kind.goods[src.name]) m.color.setHex(kind.goods[src.name]);
  else if(src.name==='lanternGlow'){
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
      stats.meshesPerStall = meshes;
      stats.trisPerStall = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('stall', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/market-stall.glb.b64')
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
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  clone.traverse(function(o){
    if(o.isMesh){
      /* merged canopy mesh carries red/cream/dark as material array */
      if(Array.isArray(o.material))
        o.material = o.material.map(function(m){ return variantMaterial(m, spot); });
      else
        o.material = variantMaterial(o.material, spot);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true;
    }
  });
  clone.scale.setScalar(0.75);
  clone.name = 'stall-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__stallSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__stallAudit = function(){
  var spots = window.__stallSpots || [];
  var byKind={}, bySettlement={};
  spots.forEach(function(s){
    byKind[s.kind]=(byKind[s.kind]||0)+1;
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerStall:stats.meshesPerStall,
    trisPerStall:stats.trisPerStall,
    drawCallsPerStall:stats.meshesPerStall, byKind:byKind, bySettlement:bySettlement };
};
startLoad();
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=36)) clearInterval(timer);
}, 700);
})();
