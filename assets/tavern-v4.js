/* ============================================================
   Echoes of Unity — Blender tavern rollout (V2.5.2)
   assets/tavern-v4.js (loaded after stall-v4.js)

   Phil approved Tavern V2 2026-12-13 (window clipping and
   stretched stonework fixed). One production tavern GLB
   (merged by material, painted textures, world-space stone/
   plaster UVs) replaces all 9 tavern exteriors, with regional
   palette tints from the same base. Procedural taverns are
   built first and retained as fallback if the GLB fails.
   Building ids, interiors, innkeepers/quest NPCs, drink shop,
   doors, labels and town layout are untouched — only the
   exterior mesh inside each existing tavern group swaps.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['tavern'] = {
    url:'assets/models/tavern.glb.b64',
    label:'Blender tavern (V2.5.2)' };
}
/* Regional palettes: roof/wall are multipliers over the painted
   textures (dark slate / warm plaster base), shutter absolute. */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],       wall:[1,1,1],          shutter:0x14737a },
  greenhollow:{ roof:[0.85,1.05,0.85], wall:[1,1.02,0.96], shutter:0x2e7a44 },
  azure:{ roof:[0.55,1.15,1.45],   wall:[1.05,1.03,0.98], shutter:0x1c6b8a },
  embercrag:{ roof:[1.25,0.62,0.50], wall:[0.55,0.48,0.45], shutter:0x8a3c1c },
  frostmere:{ roof:[1.15,1.35,1.75], wall:[0.95,1.02,1.14], shutter:0x3a6b9a },
  stonefall:{ roof:[1.05,0.88,0.72], wall:[0.95,0.90,0.82], shutter:0x6b4a2a },
  stormvale:{ roof:[0.75,0.85,1.45], wall:[0.88,0.90,0.98], shutter:0x3d4a63 },
  skyridge:{ roof:[0.65,1.10,1.35], wall:[1.02,1.0,0.96],  shutter:0x2e7a9a },
  duskmire:{ roof:[0.85,0.95,1.25], wall:[0.78,0.76,0.92], shutter:0x4a5a3a }
};
var ROOF_MATS = { slate:1, slatePorch:1, slateDormer:1, roofEdge:1 };
var stats = { spots:0, swapped:0, fallback:0, meshesPerTavern:0, trisPerTavern:0, source:'pending' };
var matCache = {};
function tintedMaterial(src, palKey){
  var key = palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(ROOF_MATS[src.name]) m.color.setRGB(pal.roof[0], pal.roof[1], pal.roof[2]);
  else if(src.name==='plaster') m.color.setRGB(pal.wall[0], pal.wall[1], pal.wall[2]);
  else if(src.name==='teal' || src.name==='tealDark') m.color.setHex(pal.shutter);
  else if(src.name==='glassWarm'){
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
      stats.meshesPerTavern = meshes;
      stats.trisPerTavern = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('tavern', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/tavern.glb.b64')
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
  clone.name = 'tavern-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__tavernSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__tavernAudit = function(){
  var spots = window.__tavernSpots || [];
  var bySettlement={};
  spots.forEach(function(s){
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerTavern:stats.meshesPerTavern,
    trisPerTavern:stats.trisPerTavern,
    drawCallsPerTavern:stats.meshesPerTavern, bySettlement:bySettlement };
};
startLoad();
/* Taverns register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=9)) clearInterval(timer);
}, 700);
})();
