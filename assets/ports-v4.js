/* ============================================================
   Echoes of Unity — Blender flight roost / airship port / sea
   port rollout (V2.5.17) — assets/ports-v4.js
   (loaded after kinari-centre-v4.js)

   Phil approved the ports proofs 2026-12-14. Three production
   GLBs (merged by material, painted textures) replace the
   procedural Batch 4 structures: 9 flight roosts, 6 airship
   ports, 5 sea ports. Roost keeper huts get regional roof /
   banner tints from the Kinari Centre palette set. Sea ports
   rotate so the pier reaches toward the water (heading is
   captured by world.js when the port is placed); airship
   gangways face +z. Procedural structures are built first and
   retained as fallback if a GLB fails. All network behaviour
   is untouched: flight 12 silver / express double, airship
   18, sea 8; ids, keepers, labels, interact points and the
   original centre colliders unchanged — the swap only adds
   small prop colliders for the roost hut, airship tower base
   and sea hut, clear of the interact points (range 6.2).
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
var MODELS = {
  roost:  { url:'assets/models/flight-roost.glb.b64',  label:'Blender Flight Roost (V2.5.17)',  scale:0.85 },
  airship:{ url:'assets/models/airship-port.glb.b64',  label:'Blender Airship Port (V2.5.17)',  scale:0.78 },
  sea:    { url:'assets/models/sea-port.glb.b64',      label:'Blender Sea Port (V2.5.17)',      scale:0.90 }
};
if(window.EoUAssets && EoUAssets.manifest){
  Object.keys(MODELS).forEach(function(k){
    EoUAssets.manifest['port-'+k] = { url:MODELS[k].url, label:MODELS[k].label };
  });
}
/* Regional palettes (same set as kinari-centre-v4.js): roof and
   banner are multipliers over the painted textures. */
var PALETTES = {
  crosshaven:{ roof:[1,1,1],          banner:[1,1,1] },
  greenhollow:{ roof:[0.88,1.06,0.78], banner:[0.9,1.05,0.85] },
  azure:{ roof:[0.58,1.0,1.42],       banner:[0.65,0.95,1.35] },
  embercrag:{ roof:[1.45,0.55,0.42],  banner:[1.35,0.62,0.5] },
  frostmere:{ roof:[1.18,1.32,1.72],  banner:[1.1,1.2,1.55] },
  stonefall:{ roof:[1.12,0.86,0.60],  banner:[1.05,0.88,0.68] },
  stormvale:{ roof:[0.70,0.86,1.42],  banner:[0.75,0.88,1.3] },
  skyridge:{ roof:[0.64,1.10,1.32],   banner:[0.7,1.05,1.25] },
  duskmire:{ roof:[0.84,0.96,1.22],   banner:[0.85,0.95,1.15] }
};
var stats = { spots:0, swapped:0, fallback:0, removed:0, byKind:{},
              trisPer:{}, meshesPer:{}, source:{} };
var matCache = {};
function tintedMaterial(src, kind, palKey){
  var key = kind+'|'+palKey+'|'+src.name;
  if(matCache[key]) return matCache[key];
  var pal = PALETTES[palKey] || PALETTES.crosshaven;
  var m = src.clone();
  if(src.name==='roofTeal')
    m.color.setRGB(pal.roof[0], pal.roof[1], pal.roof[2]);
  else if(src.name==='clothTeal' || src.name==='bannerFeather' ||
          src.name==='clothNavy' || src.name==='bannerSail')
    m.color.setRGB(pal.banner[0], pal.banner[1], pal.banner[2]);
  else if(src.name==='windowGlow' || src.name==='lanternGlow'){
    m.emissive = new THREE.Color(0xa86f14);
    m.emissiveIntensity = 0.25;
    (window.__winMats = window.__winMats || []).push(m); // dusk lamplight clock
  }
  if(src.name==='bannerFeather' || src.name==='bannerSail' ||
     src.name==='clothTeal' || src.name==='clothNavy')
    m.side = THREE.DoubleSide; // banner cloth planes are open sheets
  m.userData.shared = true;
  matCache[key] = m;
  return m;
}
var templates = {}, loadFailed = {}, loadStarted = {};
function startLoad(kind){
  if(loadStarted[kind]) return; loadStarted[kind] = true;
  var done = function(res){
    if(res && res.source==='glb' && res.group){
      templates[kind] = res.group;
      stats.source[kind] = 'glb';
      var meshes=0, tris=0;
      templates[kind].traverse(function(o){
        if(o.isMesh){
          meshes++;
          var g=o.geometry;
          tris += g.index ? g.index.count/3 : g.attributes.position.count/3;
          g.userData.shared = true;
        }
      });
      stats.meshesPer[kind] = meshes;
      stats.trisPer[kind] = Math.round(tris);
    } else {
      loadFailed[kind] = true; stats.source[kind] = 'fallback';
    }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('port-'+kind, function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB(MODELS[kind].url)
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function addPropCollider(spot, lx, lz, r, ry){
  if(typeof colliders==='undefined') return;
  var cs = Math.cos(ry), sn = Math.sin(ry);
  colliders.push({ x: spot.group.position.x + lx*cs + lz*sn,
                   z: spot.group.position.z - lx*sn + lz*cs,
                   r: r, kind:'portprop' });
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder || !templates[spot.kind]) return;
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
  var clone = templates[spot.kind].clone(true);
  var palKey = PALETTES[spot.region] ? spot.region : 'crosshaven';
  clone.traverse(function(o){
    if(o.isMesh){
      if(Array.isArray(o.material))
        o.material = o.material.map(function(m){ return tintedMaterial(m, spot.kind, palKey); });
      else
        o.material = tintedMaterial(o.material, spot.kind, palKey);
      o.castShadow = true; o.receiveShadow = true;
      o.userData.noMerge = true; // already merged by material in the GLB
    }
  });
  var S = MODELS[spot.kind].scale;
  clone.scale.setScalar(S);
  var ry = 0;
  if(spot.kind==='airship') ry = -Math.PI/2; // gangway (+x local) faces +z
  else if(spot.kind==='sea' && typeof spot.hx==='number'){
    /* pier runs along local -z; aim it at the water */
    ry = Math.atan2(-spot.hx, -spot.hz);
  }
  clone.rotation.y = ry;
  clone.name = 'port-'+spot.kind+'-v4';
  holder.add(clone);
  /* small prop colliders (local offsets in model units, pre-scale) */
  if(spot.kind==='roost')
    addPropCollider(spot, 3.6*S, -1.5*S, 1.25, ry);      // keeper hut
  else if(spot.kind==='airship')
    addPropCollider(spot, 0, 0, 2.1, ry);                // tower base
  else if(spot.kind==='sea')
    addPropCollider(spot, 0, 0, 1.5, ry);                // pier hut (at origin)
  spot.swapped = true;
  stats.swapped++;
  stats.byKind[spot.kind] = (stats.byKind[spot.kind]||0)+1;
}
function sweep(){
  var spots = window.__portSpots || [];
  stats.spots = spots.length;
  spots.forEach(function(spot){
    if(spot.swapped) return;
    /* V2.6.38: flight roosts are never swapped — the old Blender
       roost exterior is retired; the Meshy flight dock
       (flight-dock-v4.js) is the flight point's structure now.
       Count the spot resolved-as-removed so the sweep timer
       still terminates. */
    if(spot.kind==='roost'){ stats.removed++; spot.swapped='removed'; return; }
    if(loadFailed[spot.kind]){ stats.fallback++; spot.swapped='fallback'; return; }
    if(templates[spot.kind]) swapSpot(spot);
  });
}
window.__portsAudit = function(){
  var spots = window.__portSpots || [];
  var byKind = {}, byRegion = {};
  spots.forEach(function(s){
    byKind[s.kind] = (byKind[s.kind]||0)+1;
    if(s.region) byRegion[s.region] = (byRegion[s.region]||0)+1;
  });
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback, removed:stats.removed,
    source:stats.source, meshesPer:stats.meshesPer, trisPer:stats.trisPer,
    swappedByKind:stats.byKind, spotsByKind:byKind, byRegion:byRegion };
};
Object.keys(MODELS).forEach(startLoad);
/* Ports register as the world streams in; sweep until all swapped. */
var timer = setInterval(function(){
  sweep();
  var resolved = stats.swapped + stats.fallback + stats.removed;
  if(resolved >= 20) clearInterval(timer);
}, 700);
})();
