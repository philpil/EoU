/* ============================================================
   Echoes of Unity — Blender Your Home rollout (V2.5.13)
   assets/home-v4.js (loaded after kinari-centre-v4.js)

   Phil approved the Your Home proof 2026-12-14. One
   production GLB (merged by material, painted textures)
   replaces ONLY the Your Home exterior in Crosshaven —
   distinct from house-v4.js, which keeps every cottage /
   region house. The home spot is first swapped by house-v4
   like every other house; this module waits for that swap,
   then re-swaps the same group with the home model, so
   __houseAudit stays 89/89. Procedural kit home / cottage
   are retained as fallback if the GLB fails. Building id,
   interior (bed rest, storage chest, sigil wall), door,
   label and town layout are untouched.

   The proof's static smoke wisp is omitted (Batch E sprite
   smoke comes later). The garden ships as a separate prop
   group (GARDEN node) with a runtime placement check
   against the live collider set: full size if clear,
   scaled 0.82 if that clears, excluded if neither fits —
   the Crosshaven plot sits 9.5 units from the Guild Hall
   slot, so the check is real, not decorative.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['yourHome'] = {
    url:'assets/models/your-home.glb.b64',
    label:'Blender Your Home (V2.5.13)' };
}
var SCALE = 0.80;
var stats = { spots:0, swapped:0, fallback:0, meshesPerHome:0,
              trisPerHome:0, source:'pending', garden:'pending',
              gardenScale:1, mode:'pending' };
var matCache = {};
function tintedMaterial(src){
  if(matCache[src.name]) return matCache[src.name];
  var m = src.clone();
  if(src.name==='windowGlow' || src.name==='lanternGlow'){
    m.emissive = new THREE.Color(0xa86f14);
    m.emissiveIntensity = 0.25;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  m.userData.shared = true;
  matCache[src.name] = m;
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
      stats.meshesPerHome = meshes;
      stats.trisPerHome = Math.round(tris);
    } else {
      loadFailed = true; stats.source = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('yourHome', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/your-home.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
/* Wait until house-v4 has swapped the home spot (so its audit
   still counts 89), unless houses fell back — then swap direct. */
function houseReady(){
  var hs = window.__houseSpots || [];
  for(var i=0;i<hs.length;i++) if(hs[i].kind==='home') return !!hs[i].swapped;
  return true; // no house spot at all: nothing to wait for
}
function houseFellBack(){
  return !!(window.__houseAudit && __houseAudit().source==='fallback');
}
function pointClash(x, z, hx, hz){
  var cols = window.colliders || [];
  for(var i=0;i<cols.length;i++){
    var c = cols[i];
    var dx = x-c.x, dz = z-c.z;
    if(Math.abs(dx)<0.6 && Math.abs(dz)<0.6) continue; // home's own centre OBB
    if(c.obb){
      var cs = Math.cos(c.ry), sn = Math.sin(c.ry);
      var lx = cs*dx - sn*dz, lz = sn*dx + cs*dz;
      if(Math.abs(lx) < c.hw+0.25 && Math.abs(lz) < c.hd+0.25) return c;
    } else {
      if(dx*dx + dz*dz < (c.r+0.25)*(c.r+0.25)) return c;
    }
  }
  return null;
}
function gardenClash(box, hx, hz){
  var pts = [];
  var xs = [box.min.x, (box.min.x+box.max.x)/2, box.max.x];
  var zs = [box.min.z, (box.min.z+box.max.z)/2, box.max.z];
  for(var i=0;i<3;i++) for(var j=0;j<3;j++) pts.push([xs[i], zs[j]]);
  for(var k=0;k<pts.length;k++)
    if(pointClash(pts[k][0], pts[k][1], hx, hz)) return true;
  return false;
}
function localToWorld(clone, lx, lz){
  /* lx/lz are native model units; clone.localToWorld applies
     the clone's world matrix (holder transform + SCALE). */
  var v = new THREE.Vector3(lx, 0, lz);
  clone.localToWorld(v);
  return v;
}
function addPropCollider(clone, lx, lz, r, kind){
  var v = localToWorld(clone, lx, lz);
  (window.colliders = window.colliders || []).push({x:v.x, z:v.z, r:r, kind:kind});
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
  /* clear current exterior (kit or cottage clone), keep labels */
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  var garden = null;
  clone.traverse(function(o){
    if(o.isMesh){
      if(Array.isArray(o.material))
        o.material = o.material.map(function(m){ return tintedMaterial(m); });
      else
        o.material = tintedMaterial(o.material);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
    if(o.name && o.name.indexOf('GARDEN')===0) garden = o;
  });
  clone.scale.setScalar(SCALE);
  clone.name = 'home-v4';
  holder.add(clone);
  holder.updateMatrixWorld(true);
  /* solid props that come with the house itself */
  addPropCollider(clone, 2.85, 4.87, 0.42, 'homeprop');  // mailbox
  addPropCollider(clone, -2.20, 3.35, 0.72, 'homeprop'); // bench
  addPropCollider(clone, -3.95, -2.95, 0.62, 'homeprop');// woodpile
  addPropCollider(clone, 3.95, 1.60, 0.50, 'homeprop');  // barrel
  /* garden: runtime placement check against live colliders */
  if(garden){
    var hp = new THREE.Vector3();
    holder.getWorldPosition(hp);
    var placed = false;
    [1, 0.82].forEach(function(f){
      if(placed) return;
      garden.scale.setScalar(f);
      holder.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(garden);
      if(!gardenClash(box, hp.x, hp.z)){
        placed = true;
        stats.garden = (f===1) ? 'included' : 'included-scaled';
        stats.gardenScale = f;
        /* fence colliders: corners + edge midpoints of the plot
           (garden node sits at the clone origin scaled by f, so
           clone-local fence points are the native points times f) */
        [[4.35,-2.30],[5.90,-2.30],[7.45,-2.30],[7.45,-0.30],[7.45,1.70],
         [5.90,1.70],[4.35,1.70],[4.35,-0.30]].forEach(function(pt){
          var v = localToWorld(clone, pt[0]*f, pt[1]*f);
          (window.colliders = window.colliders || []).push(
            {x:v.x, z:v.z, r:0.34, kind:'homegarden'});
        });
      }
    });
    if(!placed){
      garden.parent.remove(garden);
      stats.garden = 'excluded-clash';
      stats.gardenScale = 0;
    }
  } else {
    stats.garden = 'not-in-model';
  }
  spot.homeSwapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__homeSpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  if(!houseReady() && !houseFellBack()) return; // wait for house-v4
  stats.mode = houseReady() ? 'after-house' : 'direct-fallback';
  spots.forEach(function(spot){ if(!spot.homeSwapped) swapSpot(spot); });
}
window.__homeAudit = function(){
  return { spots:stats.spots, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerHome:stats.meshesPerHome,
    trisPerHome:stats.trisPerHome, drawCallsPerHome:stats.meshesPerHome,
    garden:stats.garden, gardenScale:stats.gardenScale, mode:stats.mode };
};
startLoad();
/* Home registers when Crosshaven streams in; sweep until swapped.
   Give up waiting on house-v4 after ~60s and swap anyway. */
var tries = 0;
var timer = setInterval(function(){
  tries++;
  if(tries>85 && template && !stats.swapped && (window.__homeSpots||[]).length){
    var spots = window.__homeSpots;
    stats.mode = 'timeout-direct';
    spots.forEach(function(spot){ if(!spot.homeSwapped) swapSpot(spot); });
  } else {
    sweep();
  }
  if(loadFailed || stats.swapped>=1) clearInterval(timer);
}, 700);
})();
