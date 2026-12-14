/* ============================================================
   Echoes of Unity — Blender town hall rollout (V2.5.6)
   assets/townhall-v4.js (loaded after arena-v4.js)

   Phil approved Town Hall V4 2026-12-13 (overlapping roof
   tiles, dormer flashing, tiles continuous behind tower and
   dormers, sign post clear of bench). One production town
   hall GLB (merged by material, painted textures, regional
   crest discs) replaces all 9 town hall exteriors, with
   regional palette tints and the region crest shown above
   the door (gold compass disc in Crosshaven). Procedural
   town halls are built first and retained as fallback if
   the GLB fails. Building ids, doors, labels, notice boards
   in the squares and town layout are untouched — only the
   exterior mesh inside each existing town hall group swaps.
   Town halls have no interiors (enter:false) as before.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['townhall'] = {
    url:'assets/models/townhall.glb.b64',
    label:'Blender town hall (V2.5.6)' };
}
/* Regional palettes: roof/wall are multipliers over the painted
   textures (dark slate / warm cream plaster base), shutter absolute. */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],       wall:[1,1,1],          shutter:0x14737a, crest:'crest_crosshaven' },
  greenhollow:{ roof:[0.85,1.05,0.85], wall:[1,1.02,0.96], shutter:0x2e7a44, crest:'crest_verdant' },
  azure:{ roof:[0.55,1.15,1.45],   wall:[1.05,1.03,0.98], shutter:0x1c6b8a, crest:'crest_tide' },
  embercrag:{ roof:[1.25,0.62,0.50], wall:[0.62,0.54,0.50], shutter:0x8a3c1c, crest:'crest_ember' },
  frostmere:{ roof:[1.15,1.35,1.75], wall:[0.95,1.02,1.14], shutter:0x3a6b9a, crest:'crest_frost' },
  stonefall:{ roof:[1.05,0.88,0.72], wall:[0.95,0.90,0.82], shutter:0x6b4a2a, crest:'crest_terra' },
  stormvale:{ roof:[0.75,0.85,1.45], wall:[0.88,0.90,0.98], shutter:0x3d4a63, crest:'crest_storm' },
  skyridge:{ roof:[0.65,1.10,1.35], wall:[1.02,1.0,0.96],  shutter:0x2e7a9a, crest:'crest_gale' },
  duskmire:{ roof:[0.85,0.95,1.25], wall:[0.78,0.76,0.92], shutter:0x4a5a3a, crest:'crest_umbral' }
};
var stats = { spots:0, swapped:0, fallback:0, meshesPerTownhall:0,
              trisPerTownhall:0, visibleTris:0, source:'pending' };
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
  else if(src.name==='shutterTeal' || src.name==='shutterTeal2')
    m.color.setHex(pal.shutter);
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
      var meshes=0, tris=0, visible=0;
      template.traverse(function(o){
        if(o.isMesh){
          meshes++;
          var g=o.geometry;
          var t=g.index ? g.index.count/3 : g.attributes.position.count/3;
          tris += t;
          var nodeName = (o.parent && o.parent.name) || o.name;
          if(nodeName.indexOf('crest_')!==0 || nodeName==='crest_verdant')
            visible += t;
          g.userData.shared = true;
        }
      });
      stats.meshesPerTownhall = meshes;
      stats.trisPerTownhall = Math.round(tris);
      stats.visibleTris = Math.round(visible);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('townhall', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/townhall.glb.b64')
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
  var wantCrest = PALETTES[palKey].crest;
  clone.traverse(function(o){
    var nodeName = (o.parent && o.parent.name) || o.name;
    if(nodeName.indexOf('crest_')===0 && nodeName!==wantCrest){
      o.visible = false;
    }
    if(o.isMesh){
      if(Array.isArray(o.material))
        o.material = o.material.map(function(m){ return tintedMaterial(m, palKey); });
      else
        o.material = tintedMaterial(o.material, palKey);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
  });
  clone.scale.setScalar(0.71);
  clone.name = 'townhall-v4';
  holder.add(clone);
  spot.swapped = true;
  spot.crest = wantCrest;
  stats.swapped++;
}
function sweep(){
  var spots = window.__townhallSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
window.__townhallAudit = function(){
  var spots = window.__townhallSpots || [];
  var bySettlement={}, crests={};
  spots.forEach(function(s){
    bySettlement[s.settlement]=(bySettlement[s.settlement]||0)+1;
    if(s.crest) crests[s.settlement]=s.crest;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerTownhall:stats.meshesPerTownhall,
    trisPerTownhall:stats.trisPerTownhall, visibleTris:stats.visibleTris,
    drawCallsPerTownhall:stats.meshesPerTownhall-8,
    bySettlement:bySettlement, crests:crests };
};
startLoad();
/* Town halls register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (template && stats.swapped>=9)) clearInterval(timer);
}, 700);
})();
