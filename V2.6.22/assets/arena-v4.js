/* ============================================================
   Echoes of Unity — Blender abomination arena rollout (V2.5.5)
   assets/arena-v4.js (loaded after research-v4.js)

   Phil approved Arena V2 2026-12-13 and specified the flow:
   gate -> inside -> Practice or Challenge the abomination ->
   battle on the arena floor -> reward popup -> taken out.
   One production GLB (merged by material, decimated, painted
   textures, separate portcullis mesh) replaces the procedural
   trial rings and the Unity Monument marker. Procedural
   fallback is built first in world.js and retained on failure.
   Region variants tint banners + crystals to the region
   accent; Project Unity keeps Severance red/purple. Flame and
   lantern glow join the dusk lamplight clock. The portcullis
   raises/lowers with spot.closed (driven by world.js battle
   state); its collider lives in world.js.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['arena'] = {
    url:'assets/models/arena.glb.b64',
    label:'Blender abomination arena (V2.5.5)' };
}
var GLOW = { flameGlow:1, flameCore:1, lanternGlow:1 };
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
    EoUAssets.load('arena', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/arena.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder || spot.swapped) return;
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite || child.isLight) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  clone.scale.setScalar(spot.scale || 1.9);
  clone.rotation.y = spot.ry || 0;
  clone.traverse(function(o){
    if(!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.userData.noMerge = true;
    var matName = o.material && o.material.name;
    if(o.name==='portcullis' || (o.parent && o.parent.name==='portcullis')){ spot.portcullis = o; spot.portY = o.position.y; }
    if(GLOW[matName] || matName==='bannerRed' || matName==='crystalGlow'){
      var m = o.material.clone();
      if(matName==='bannerRed' && spot.accent){
        /* region banner tint: blend approved red toward accent */
        var acc = new THREE.Color(spot.accent);
        m.color = new THREE.Color(0x9e2b25).lerp(acc, 0.45);
      }
      if(matName==='crystalGlow' && spot.accent){
        m.color = new THREE.Color(spot.accent);
        if(m.emissive) m.emissive = new THREE.Color(spot.accent);
        m.emissiveIntensity = 0.55;
      }
      if(GLOW[matName]){
        if(!m.emissive) m.emissive = new THREE.Color(0xff8a3c);
        m.emissiveIntensity = 0.5;
        (window.__winMats = window.__winMats || []).push(m);
      }
      o.material = m;
      if(!spot.glowMats) spot.glowMats = {};
      spot.glowMats[matName] = m;
    }
  });
  clone.name = 'arena-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__arenaSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = stats.spots; return; }
  if(!template) return;
  spots.forEach(swapSpot);
}
/* portcullis raise/lower animation toward spot.closed state */
var lastT = 0;
function animatePortcullis(t){
  requestAnimationFrame(animatePortcullis);
  var dt = Math.min(0.05, lastT ? (t-lastT)/1000 : 0.016); lastT = t;
  (window.__arenaSpots || []).forEach(function(spot){
    if(!spot.portcullis) return;
    var target = (spot.portY || 0) + (spot.closed ? 0 : 2.45);
    var y = spot.portcullis.position.y;
    var dy = target - y;
    if(Math.abs(dy) > 0.001){
      spot.portcullis.position.y = y + Math.sign(dy) * Math.min(Math.abs(dy), dt*2.2);
    }
  });
}
requestAnimationFrame(animatePortcullis);
window.__arenaAudit = function(){
  var spots = window.__arenaSpots || [];
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshes:stats.meshes, tris:stats.tris,
    drawCalls:stats.meshes,
    ids:spots.map(function(s){ return s.id; }),
    closed:spots.filter(function(s){ return s.closed; }).map(function(s){ return s.id; }),
    portcullis:spots.filter(function(s){ return !!s.portcullis; }).length };
};
startLoad();
var timer = setInterval(function(){
  sweep();
  if(loadFailed || (stats.spots>0 && stats.swapped>=stats.spots)) clearInterval(timer);
}, 700);
})();
