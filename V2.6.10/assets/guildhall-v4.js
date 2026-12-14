/* ============================================================
   Echoes of Unity — Blender Guild Hall rollout (V2.5.12)
   assets/guildhall-v4.js (loaded after watchtower-v4.js)

   Phil approved the Guild Hall proof 2026-12-14: grander
   Crosshaven hall, stone ground floor, timber upper floor,
   compass-crest gable + porch fascia medallion, two notice
   boards, navy/gold banners, solid arched double door,
   hanging lamp + guild sign. One production GLB (proof
   geometry kept like-for-like — collapse decimation damaged
   the welded topology; normals quantised int8, painted
   textures preserved) replaces the Crosshaven Guild Hall
   exterior at 0.68 scale. The procedural kit hall is built
   first and retained as fallback if the GLB fails.
   The Guild Hall is a single Crosshaven building: id,
   interior (Sanctuary Warden, Ranger Bram, Guild Clerk),
   door, label and town layout are untouched — only the
   exterior mesh inside the existing guild group swaps.
   Window/lantern glow joins the dusk lamplight clock
   (window.__winMats), as with the other Blender buildings.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['guildhall'] = {
    url:'assets/models/guildhall.glb.b64',
    label:'Blender guild hall (V2.5.12)' };
}
var SCALE = 0.68;
var GLOW = { windowGlow:1, lanternGlow:1 };
var stats = { spots:0, swapped:0, fallback:0, meshes:0, tris:0, source:'pending' };
var template = null, loadFailed = false, loadStarted = false;
function startLoad(){
  if(loadStarted) return; loadStarted = true;
  var done = function(res){
    if(res && res.source==='glb' && res.group){
      template = res.group; stats.source = 'glb';
      var meshes=0, tris=0;
      template.traverse(function(o){
        if(o.isMesh){
          meshes++;
          var g=o.geometry;
          tris += g.index ? g.index.count/3 : g.attributes.position.count/3;
          g.userData.shared = true;
        }
      });
      stats.meshes = meshes; stats.tris = Math.round(tris);
    } else { loadFailed = true; stats.source = 'fallback'; }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('guildhall', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/guildhall.glb.b64')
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
    if(child.isSprite || child.isLight) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  clone.scale.setScalar(SCALE);
  clone.traverse(function(o){
    if(!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.userData.noMerge = true;
    var matName = o.material && o.material.name;
    if(GLOW[matName]){
      var m = o.material.clone();
      if(!m.emissive) m.emissive = new THREE.Color(0xa86f14);
      m.emissiveIntensity = 0.25;
      o.material = m;
      (window.__winMats = window.__winMats || []).push(m); // dusk clock
      if(!spot.glowMats) spot.glowMats = {};
      spot.glowMats[matName] = m;
    }
  });
  clone.name = 'guildhall-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__guildhallSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  for(var i=0;i<spots.length;i++)
    if(!spots[i].swapped) swapSpot(spots[i]);
}
window.__guildhallAudit = function(){
  var spot = (window.__guildhallSpots || [])[0];
  return { spots:stats.spots, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshes:stats.meshes, tris:stats.tris,
    drawCalls:stats.meshes, scale:SCALE,
    settlement: spot ? spot.settlement : null,
    x: spot ? spot.x : null, z: spot ? spot.z : null, ry: spot ? spot.ry : null,
    doorX: spot ? spot.doorX : null, doorZ: spot ? spot.doorZ : null,
    glowMats: spot && spot.glowMats ? Object.keys(spot.glowMats) : [],
    glowIntensity: spot && spot.glowMats && spot.glowMats.windowGlow ?
      spot.glowMats.windowGlow.emissiveIntensity : null };
};
startLoad();
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (stats.spots>0 && stats.swapped>=stats.spots)) clearInterval(timer);
}, 700);
})();
