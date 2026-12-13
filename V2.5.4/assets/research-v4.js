/* ============================================================
   Echoes of Unity — Blender research centre rollout (V2.5.4)
   assets/research-v4.js (loaded after sanctuary-v4.js)

   Phil approved the Research Centre proof 2026-12-13: stone
   rotunda, ribbed blue glass dome, atom banner, solid arched
   wooden door, hanging lamp. One production GLB (merged by
   material, painted textures) replaces the Crosshaven
   Research Hub tower exterior. The procedural tower is built
   first and retained as fallback if the GLB fails.
   Research UI, topics, ids, interact button (v220.js, near
   72,78), label and town layout are untouched — only the
   exterior mesh inside the hub group swaps. Main collider
   grows r4 -> r4.7 to match the rotunda plinth, with small
   colliders for benches/crates/lamp posts (world.js).
   Dome/window/crystal/lantern glow joins the existing dusk
   lamplight clock (window.__winMats).
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['research-centre'] = {
    url:'assets/models/research-centre.glb.b64',
    label:'Blender research centre (V2.5.4)' };
}
var GLOW = { domeGlass:1, windowGlow:1, crystalGlow:1, lanternGlow:1 };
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
    EoUAssets.load('research-centre', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/research-centre.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder) return;
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite || child.isLight) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  clone.traverse(function(o){
    if(!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.userData.noMerge = true;
    var matName = o.material && o.material.name;
    if(GLOW[matName]){
      var m = o.material.clone();
      if(!m.emissive) m.emissive = new THREE.Color(0x2266aa);
      m.emissiveIntensity = 0.35;
      o.material = m;
      (window.__winMats = window.__winMats || []).push(m); // dusk clock
      if(!spot.glowMats) spot.glowMats = {};
      spot.glowMats[matName] = m;
    }
  });
  /* front (+z local) faces Crosshaven centre from (72,78) */
  clone.rotation.y = Math.atan2(-72, -78);
  clone.name = 'research-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spot = window.__researchSpot;
  stats.spots = spot ? 1 : 0;
  if(loadFailed){ stats.fallback = stats.spots; return; }
  if(!template || !spot || spot.swapped) return;
  swapSpot(spot);
}
window.__researchAudit = function(){
  var spot = window.__researchSpot;
  return { spots:stats.spots, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshes:stats.meshes, tris:stats.tris,
    drawCalls:stats.meshes,
    glowMats: spot && spot.glowMats ? Object.keys(spot.glowMats) : [],
    glowIntensity: spot && spot.glowMats && spot.glowMats.windowGlow ?
      spot.glowMats.windowGlow.emissiveIntensity : null };
};
startLoad();
var timer = setInterval(function(){
  sweep();
  if(loadFailed || stats.swapped>=1) clearInterval(timer);
}, 700);
})();
