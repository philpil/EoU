/* ============================================================
   Echoes of Unity — Blender resonance waypoint rollout (V2.5.14)
   assets/waypoint-v4.js (loaded after home-v4.js)

   Phil approved the waypoint proof 2026-12-14. One production
   GLB (merged by material, painted textures) replaces all 9
   resonance waypoint structures, with per-region crystal
   colour from B4_ACCENT. Procedural structures are built
   first and retained as fallback if the GLB fails. Waypoint
   ids, positions, Interact entries, free travel, map reveal,
   Honour, labels and state flags are untouched — only the
   structure mesh inside each existing waypoint group swaps.
   State wiring: the GLB's crystalGlow / ringGlow / compassGlow
   materials are driven per waypoint from the existing
   player.batch4.waypoints flags — crystal via the existing
   b4CrystalMats entry (so syncBatch4Visuals and the bob/spin
   animation in updateBatch4 keep working unchanged), ring and
   compass via applyState() here. Emissive only — no new point
   lights (constant light count preserved). The new platform
   is r 3.85, so the waypoint collider grows r 2.2 -> r 3.4
   (world.js); the Interact range is 6.2, so the centre socket
   stays reachable.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['waypoint'] = {
    url:'assets/models/waypoint.glb.b64',
    label:'Blender resonance waypoint (V2.5.14)' };
}
/* Same values as B4_ACCENT in world.js (kept local so this file
   works even if loaded before world.js finishes building). */
var ACCENT = {greenhollow:0x4caf50, duskmire:0x8e6cc8, azure:0x2196c9,
  stonefall:0xb07a3c, stormvale:0xf2c230, embercrag:0xe4572e,
  skyridge:0x7fd4e8, frostmere:0xa8d8f0, crosshaven:0xd9a441};
var CRYSTAL_BASE_Y = 3.1;   // updateBatch4 bobs b4CrystalMats mesh around this
var CRYSTAL_NODE_Y = 7.55;  // GLB crystal node height in model space
var LABEL_Y = 9.6;          // GLB top is ~8.5 with bob; procedural label sat at 5.6
var stats = { spots:0, swapped:0, fallback:0, meshesPerWaypoint:0,
              trisPerWaypoint:0, source:'pending' };
var sharedCache = {};
function sharedMaterial(src){
  if(sharedCache[src.name]) return sharedCache[src.name];
  var m = src.clone(); m.userData.shared = true;
  sharedCache[src.name] = m; return m;
}
function accentOf(spot){ return ACCENT[spot.region||'crosshaven']; }
function isOn(spot){
  return !!(window.player && player.batch4 && player.batch4.waypoints &&
            player.batch4.waypoints[spot.id]);
}
function applyState(spot){
  if(!spot.swapped) return;
  var on = isOn(spot), acc = accentOf(spot);
  if(spot.crystalMat){
    spot.crystalMat.emissive.setHex(acc);
    spot.crystalMat.color.setHex(on ? acc : 0x8fa39a);
    spot.crystalMat.emissiveIntensity = on ? 1.15 : 0.12;
  }
  if(spot.ringMat){
    spot.ringMat.emissive.setHex(acc);
    spot.ringMat.emissiveIntensity = on ? 1.25 : 0;
    spot.ringMat.color.setHex(on ? 0xd8b25e : 0x8a7648);
  }
  if(spot.compassMat){
    spot.compassMat.emissive.setHex(0xd9a441);
    spot.compassMat.emissiveIntensity = on ? 1.1 : 0;
  }
  spot.onShown = on;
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
      stats.meshesPerWaypoint = meshes;
      stats.trisPerWaypoint = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('waypoint', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/waypoint.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder) return;
  /* clear procedural structure, keep the label sprite (raised
     clear of the taller GLB) */
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite){ child.position.y = LABEL_Y; continue; }
    holder.remove(child);
  }
  var clone = template.clone(true);
  var acc = accentOf(spot);
  var crystalMesh = null;
  clone.traverse(function(o){
    if(!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.userData.noMerge = true; // already merged by material in the GLB
    var matName = o.material && o.material.name;
    if(matName==='crystalGlow'){
      if(!spot.crystalMat) spot.crystalMat = o.material.clone();
      o.material = spot.crystalMat;
      crystalMesh = o;
    } else if(matName==='ringGlow'){
      if(!spot.ringMat) spot.ringMat = o.material.clone();
      o.material = spot.ringMat;
    } else if(matName==='compassGlow'){
      if(!spot.compassMat) spot.compassMat = o.material.clone();
      o.material = spot.compassMat;
    } else if(matName==='bannerCloth'){
      var bm = o.material.clone();
      bm.color.setHex(0xffffff).lerp(new THREE.Color(acc), 0.45);
      o.material = bm;
    } else if(o.material){
      o.material = sharedMaterial(o.material);
    }
  });
  /* Crystal pivot: updateBatch4 bobs/spins b4CrystalMats[id].mesh
     around y = CRYSTAL_BASE_Y in waypoint-group space, so lift the
     GLB crystal node into a pivot at that height and offset the
     node by the difference. The crystal sits on the group axis,
     so the spin reads as the crystal + shardlets rotating. */
  var pivot = null;
  if(crystalMesh){
    var nodeObj = crystalMesh;
    while(nodeObj.parent && nodeObj.parent !== clone) nodeObj = nodeObj.parent;
    if(nodeObj.parent === clone){
      clone.remove(nodeObj);
      nodeObj.position.set(0, CRYSTAL_NODE_Y - CRYSTAL_BASE_Y, 0);
      pivot = new THREE.Group();
      pivot.position.set(0, CRYSTAL_BASE_Y, 0);
      pivot.name = 'waypoint-crystal-pivot';
      pivot.add(nodeObj);
    }
  }
  clone.name = 'waypoint-v4';
  holder.add(clone);
  if(pivot) holder.add(pivot);
  /* Repoint the existing Batch 4 crystal registry at the GLB
     crystal so syncBatch4Visuals (colour/intensity) and
     updateBatch4 (bob/spin) drive it exactly like the
     procedural crystal they replace. */
  if(pivot && spot.crystalMat && typeof b4CrystalMats !== 'undefined'){
    b4CrystalMats[spot.id] = { mat:spot.crystalMat, mesh:pivot, accent:acc };
  }
  spot.swapped = true;
  stats.swapped++;
  applyState(spot);
}
function sweep(){
  var spots = window.__waypointSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
/* Called on activation paths if wanted; the interval below also
   keeps ring/compass state fresh (cheap: 9 spots). */
window.__waypointRefresh = function(){
  sweep();
  (window.__waypointSpots || []).forEach(function(s){
    if(s.swapped) applyState(s);
  });
};
window.__waypointAudit = function(){
  var spots = window.__waypointSpots || [];
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerWaypoint:stats.meshesPerWaypoint,
    trisPerWaypoint:stats.trisPerWaypoint,
    drawCallsPerWaypoint:stats.meshesPerWaypoint,
    colliderR:3.4,
    states:spots.map(function(s){ return { id:s.id, region:s.region||'crosshaven',
      swapped:!!s.swapped, on:isOn(s), onShown:!!s.onShown }; }) };
};
startLoad();
/* Waypoints register when buildBatch4World runs; sweep until all
   swapped, then keep glow state fresh. */
setInterval(function(){
  sweep();
  (window.__waypointSpots || []).forEach(function(s){
    if(s.swapped && s.onShown !== isOn(s)) applyState(s);
  });
}, 700);
})();
