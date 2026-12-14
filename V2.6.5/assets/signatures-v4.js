/* ============================================================
   Echoes of Unity — Blender signature buildings rollout (V2.5.15)
   assets/signatures-v4.js (loaded after kinari-centre-v4.js)

   Phil approved all 8 signature proofs 2026-12-14. One
   production GLB per region replaces that region's procedural
   signature building (kind 'signature' in buildBatch6World):
     Embercrag  Smelter          Azure Reach  Lighthouse
     Greenhollow Tree Observatory Skyridge    Windmill
     Stonefall  Quarry Office    Stormvale    Storm Beacon
     Duskmire   Swamp Dock       Frostmere    Aurora Lodge
   Crosshaven's signature slot is the Guild Hall (separate
   rollout) and is NOT touched. Procedural buildings are built
   first and retained as fallback if a GLB fails. Building ids,
   labels (B6_SIGNATURE), doors, colliders and town layout are
   untouched — only the exterior mesh inside each existing
   signature group swaps.

   Production notes:
   - Swamp Dock thatch is re-tinted murkier (swamp green-brown)
     in the loader; the proof's pale cream thatch is unchanged
     for the Tree Observatory (different material instance).
   - Named glow materials (emberGlow, orbGlow, lanternGlow,
     windowGlow, windowIce) join window.__winMats so the dusk
     lamplight clock drives them like the other buildings.
   - The Windmill GLB keeps its sails (plus hub) as a separate
     'sails' node, origin on the hub axis; a small rAF loop
     (same pattern as the arena portcullis) turns it slowly.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
var MODELS = {
  embercrag:  { slug:'smelter',          key:'sigSmelter',    scale:0.78, label:'Blender Smelter (V2.5.15)' },
  azure:      { slug:'lighthouse',       key:'sigLighthouse', scale:1.00, label:'Blender Lighthouse (V2.5.15)' },
  greenhollow:{ slug:'tree-observatory', key:'sigTreeObs',    scale:0.90, label:'Blender Tree Observatory (V2.5.15)' },
  skyridge:   { slug:'windmill',         key:'sigWindmill',   scale:0.90, label:'Blender Windmill (V2.5.15)' },
  stonefall:  { slug:'quarry-office',    key:'sigQuarry',     scale:0.90, label:'Blender Quarry Office (V2.5.15)' },
  stormvale:  { slug:'storm-beacon',     key:'sigStormBeacon',scale:0.80, label:'Blender Storm Beacon (V2.5.15)' },
  duskmire:   { slug:'swamp-dock',       key:'sigSwampDock',  scale:0.80, label:'Blender Swamp Dock (V2.5.15)' },
  frostmere:  { slug:'aurora-lodge',     key:'sigAuroraLodge',scale:0.85, label:'Blender Aurora Lodge (V2.5.15)' }
};
if(window.EoUAssets && EoUAssets.manifest){
  Object.keys(MODELS).forEach(function(sid){
    var m = MODELS[sid];
    EoUAssets.manifest[m.key] = { url:'assets/models/'+m.slug+'.glb.b64', label:m.label };
  });
}
var GLOW_MATS = { emberGlow:0xff5a14, orbGlow:0x7fd4ff, lanternGlow:0xa86f14,
                  windowGlow:0xa86f14, windowIce:0x9fd8ff };
var stats = { spots:0, swapped:0, fallback:0,
              perModel:{} };
var templates = {}, loadFailed = {}, loadsStarted = {};
var sailsNodes = [];
function tintClone(src, sid){
  var m = src.clone();
  if(sid==='duskmire' && src.name==='thatch'){
    /* murkier swamp green-brown, per Phil's proof review */
    m.color.setRGB(0.40,0.38,0.19);
  }
  if(GLOW_MATS[src.name] !== undefined){
    m.emissive = new THREE.Color(GLOW_MATS[src.name]);
    m.emissiveIntensity = 0.25;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  m.userData.shared = true;
  return m;
}
function startLoad(sid){
  if(loadsStarted[sid]) return; loadsStarted[sid] = true;
  var m = MODELS[sid];
  var done = function(res){
    if(res && res.source==='glb' && res.group){
      templates[sid] = res.group;
      var meshes=0, tris=0;
      res.group.traverse(function(o){
        if(o.isMesh){
          meshes++;
          var g=o.geometry;
          tris += g.index ? g.index.count/3 : g.attributes.position.count/3;
          g.userData.shared = true;
        }
      });
      stats.perModel[sid] = { meshes:meshes, tris:Math.round(tris), source:'glb' };
    } else {
      loadFailed[sid] = true;
      stats.perModel[sid] = { meshes:0, tris:0, source:'fallback' };
      stats.fallback++;
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load(m.key, function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/'+m.slug+'.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function swapSpot(spot){
  var holder = spot.group, sid = spot.settlement;
  if(!holder || !templates[sid]) return;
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
  var clone = templates[sid].clone(true);
  clone.traverse(function(o){
    if(o.isMesh){
      if(Array.isArray(o.material))
        o.material = o.material.map(function(mm){ return tintClone(mm, sid); });
      else
        o.material = tintClone(o.material, sid);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
    if(o.name==='sails') sailsNodes.push(o);
  });
  clone.scale.setScalar(MODELS[sid].scale);
  clone.name = 'signature-v4-'+MODELS[sid].slug;
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
}
function sweep(){
  var spots = window.__signatureSpots || [];
  stats.spots = spots.length;
  spots.forEach(function(spot){
    if(spot.swapped) return;
    var sid = spot.settlement;
    if(!MODELS[sid]) return; // crosshaven guild hall: not ours
    if(loadFailed[sid]) return;
    if(templates[sid]){
      try{ swapSpot(spot); }
      catch(e){ stats.lastError = String(e && e.message || e); spot.swapped = true; stats.fallback++; }
    }
    else startLoad(sid);
  });
}
window.__signatureAudit = function(){
  var spots = window.__signatureSpots || [];
  var bySettlement = {};
  spots.forEach(function(s){
    bySettlement[s.settlement] = s.swapped ? 'glb' : (loadFailed[s.settlement] ? 'fallback' : 'pending');
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    perModel:stats.perModel, bySettlement:bySettlement,
    sails:sailsNodes.length, lastError:stats.lastError || null };
};
/* Windmill sails: slow rotation, arena-portcullis rAF pattern. */
var lastT = 0;
function animateSails(t){
  requestAnimationFrame(animateSails);
  var dt = Math.min(0.05, lastT ? (t-lastT)/1000 : 0.016); lastT = t;
  for(var i=0;i<sailsNodes.length;i++){
    if(sailsNodes[i].parent) sailsNodes[i].rotation.z -= dt*0.35; // ~20s per turn
  }
}
requestAnimationFrame(animateSails);
/* Start all 8 fetches eagerly at parse time (same pattern as
   the other building loaders): templates are then ready the
   moment buildBatch6World registers the spots, instead of
   starting 8 decodes late in the world stream. */
Object.keys(MODELS).forEach(function(sid){ startLoad(sid); });
sweep();
var timer = setInterval(function(){
  sweep();
  var spots = window.__signatureSpots || [];
  if(spots.length>=8 && stats.swapped + stats.fallback >= 8) clearInterval(timer);
}, 700);
})();
