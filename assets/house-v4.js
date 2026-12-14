/* ============================================================
   Echoes of Unity — Blender house rollout (V2.5.0)
   assets/house-v4.js (loaded after kinari-v4.js)

   Phil approved the V3 timber-frame cottage proof 2026-12-13
   ("apart from clipping through material on the roof window,
   this is perfect"); the dormer clipping is fixed in the
   production model. One base cottage GLB (merged by material,
   painted textures) replaces every cottage / region house /
   Your Home exterior, with regional palette variants from the
   same base (red clay tile default). Procedural houses are
   built first and retained as fallback if the GLB fails.
   Building ids, interiors, doors, colliders, town layout,
   labels, lamps and stallholders are untouched — only the
   exterior mesh inside each existing house group is swapped.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['house'] = {
    url:'assets/models/house-cottage.glb.b64',
    label:'Blender V4 timber-frame cottage (V2.5.0)' };
}
/* Regional palettes: roof/wall are multipliers over the painted
   textures (red tile / warm plaster base), shutter is absolute. */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],       wall:[1,1,1],          shutter:0x14737a },
  greenhollow:{ roof:[1,1,1],      wall:[1,1.02,0.96],   shutter:0x2e7a44 },
  greenhollowThatch:{ roof:[1.35,1.55,1.15], wall:[1,1.02,0.96], shutter:0x2e7a44 },
  azure:{ roof:[0.30,1.55,1.85],   wall:[1.05,1.03,0.98], shutter:0x1c6b8a },
  embercrag:{ roof:[0.38,0.32,0.32], wall:[0.42,0.38,0.36], shutter:0x8a3c1c },
  frostmere:{ roof:[1.25,1.55,1.95], wall:[0.92,1.0,1.12], shutter:0x3a6b9a },
  stonefall:{ roof:[0.72,0.62,0.55], wall:[0.95,0.90,0.82], shutter:0x6b4a2a },
  stormvale:{ roof:[0.42,0.55,0.95], wall:[0.88,0.90,0.98], shutter:0x3d4a63 },
  skyridge:{ roof:[0.45,1.25,1.55], wall:[1.02,1.0,0.96],  shutter:0x2e7a9a },
  duskmire:{ roof:[1.25,1.35,0.95], wall:[0.78,0.76,0.92], shutter:0x4a5a3a }
};
var ROOF_MATS = { roofTiles:1, porchTiles:1, dormerTiles:1 };
var stats = { spots:0, swapped:0, fallback:0, meshesPerHouse:0, trisPerHouse:0, source:'pending' };
var matCache = {};
function tintedMaterial(src, palKey){
  var key = palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(ROOF_MATS[src.name]) m.color.setRGB(pal.roof[0], pal.roof[1], pal.roof[2]);
  else if(src.name==='plaster') m.color.setRGB(pal.wall[0], pal.wall[1], pal.wall[2]);
  else if(src.name==='teal') m.color.setHex(pal.shutter);
  else if(src.name==='glassWarm'){
    m.emissive = new THREE.Color(0xa86f14);
    m.emissiveIntensity = 0.04;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  m.userData.shared = true;
  matCache[key] = m;
  return m;
}
function paletteKey(spot){
  if(spot.region==='greenhollow' && spot.mi%3===0) return 'greenhollowThatch';
  return PALETTES[spot.region] ? spot.region : 'crosshaven';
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
      stats.meshesPerHouse = meshes;
      stats.trisPerHouse = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('house', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/house-cottage.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder) return;
  /* drop any Sculta props holders inside (their instancing would
     otherwise leave a cluster floating by the new porch) */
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
  var palKey = paletteKey(spot);
  clone.traverse(function(o){
    if(o.isMesh){
      o.material = tintedMaterial(o.material, palKey);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
  });
  clone.scale.setScalar(spot.scale||0.84);
  clone.name = 'house-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__houseSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__houseAudit = function(){
  var spots = window.__houseSpots || [];
  var byKind={}, byRegion={};
  spots.forEach(function(s){
    byKind[s.kind]=(byKind[s.kind]||0)+1;
    byRegion[s.region]=(byRegion[s.region]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerHouse:stats.meshesPerHouse,
    trisPerHouse:stats.trisPerHouse,
    drawCallsPerHouse:stats.meshesPerHouse, byKind:byKind, byRegion:byRegion };
};
startLoad();
/* Houses register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=89)) clearInterval(timer);
}, 700);
})();
