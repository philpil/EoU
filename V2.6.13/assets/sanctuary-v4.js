/* ============================================================
   Echoes of Unity — Blender sanctuary rollout (V2.5.3)
   assets/sanctuary-v4.js (loaded after tavern-v4.js)

   Phil approved Sanctuary V2 2026-12-13: solid wooden door,
   hanging lamp, lights OFF until attuned, region crest above
   the door, Crosshaven carrying all eight crests lit/dim by
   attunement. One production sanctuary GLB (merged by
   material, painted textures, crest nodes separate) replaces
   all 9 sanctuary exteriors. Procedural temples are built
   first and retained as fallback if the GLB fails.
   Sanctuary ids, jobs, residents, relocation, attunement
   flow, colliders, labels and town layout are untouched —
   only the exterior mesh inside each sanctuary group swaps,
   and the existing point light is kept.
   Attunement state is read from player.band (the existing
   flags); refreshSanctuaryVisuals() in world.js calls
   window.__sanctuaryRefresh() so attuning lights the
   building live.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['sanctuary'] = {
    url:'assets/models/sanctuary.glb.b64',
    label:'Blender sanctuary (V2.5.3)' };
}
/* region id -> crest affinity + emission colour (proof palette) */
var CRESTS = {
  embercrag:{aff:'ember',   emit:0xff731f},
  azure:    {aff:'tide',    emit:0x33a6ff},
  greenhollow:{aff:'verdant',emit:0x59e666},
  stormvale:{aff:'storm',   emit:0xffd940},
  stonefall:{aff:'terra',   emit:0xe6ad66},
  frostmere:{aff:'frost',   emit:0xbfeaff},
  skyridge: {aff:'gale',    emit:0x8cffe6},
  duskmire: {aff:'umbral',  emit:0xb894ff}
};
var AFF_ORDER = ['ember','tide','verdant','storm','terra','frost','gale','umbral'];
var AFF_REGION = {};
Object.keys(CRESTS).forEach(function(r){ AFF_REGION[CRESTS[r].aff]=r; });
/* glow systems: off = dark glass/crystal, on = lit (proof values) */
var GLOW = {
  crystalGlow:{off:0x1a293d, on:0x40a6ff, emit:0x3399ff, str:1.8},
  windowGlow: {off:0x1a2433, on:0x8cccff, emit:0x59a6ff, str:1.4},
  lanternGlow:{off:0x292117, on:0xffbf59, emit:0xff9e38, str:1.7}
};
var stats = { spots:0, swapped:0, fallback:0, meshesPerSanctuary:0,
              trisPerSanctuary:0, source:'pending' };
var sharedCache = {};
function sharedMaterial(src){
  if(sharedCache[src.name]) return sharedCache[src.name];
  var m = src.clone(); m.userData.shared = true;
  sharedCache[src.name] = m; return m;
}
var template = null, loadFailed = false, loadStarted = false;
var crestTexByAff = {};   // affinity -> texture from the xcrest materials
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
          var nodeName = (o.parent && o.parent.name) || o.name;
          if(nodeName.indexOf('xcrest_')===0 && !/Back$/.test(nodeName) &&
             o.material && o.material.map)
            crestTexByAff[nodeName.slice(7)] = o.material.map;
        }
      });
      stats.meshesPerSanctuary = meshes;
      stats.trisPerSanctuary = Math.round(tris);
    } else { loadFailed = true; stats.source = 'fallback'; }
    sweep();
  };
  if(window.EoUAssets && EoUAssets.load){
    EoUAssets.load('sanctuary', function(){ return new THREE.Group(); }).then(done)
      .catch(function(){ done(null); });
  } else {
    EoUGLB.loadGLB('assets/models/sanctuary.glb.b64')
      .then(function(res){ done({source:'glb', group:res.scene}); })
      .catch(function(){ done(null); });
  }
}
function isAttuned(regionId){
  if(regionId==='crosshaven') return true;
  return !!(window.player && player.band && player.band[regionId]);
}
function applyState(spot){
  if(!spot.glowMats) return;
  var attuned = isAttuned(spot.regionId);
  Object.keys(GLOW).forEach(function(name){
    var m = spot.glowMats[name], g = GLOW[name];
    if(!m) return;
    m.color.setHex(attuned ? g.on : g.off);
    if(m.emissive){ m.emissive.setHex(g.emit); m.emissiveIntensity = attuned ? g.str : 0; }
  });
  /* crests: lit = full colour + emission, dim = grey, no emission */
  spot.crestMats.forEach(function(c){
    var lit = isAttuned(c.regionId);
    c.mat.color.setHex(lit ? 0xffffff : 0x4d4d57);
    if(c.mat.emissive){
      c.mat.emissive.setHex(c.emit);
      c.mat.emissiveIntensity = lit ? 0.45 : 0;
    }
  });
  spot.attunedShown = attuned;
}
function swapSpot(spot){
  var holder = spot.group;
  if(!holder) return;
  /* clear procedural exterior, keep label sprite + point light */
  for(var c=holder.children.length-1;c>=0;c--){
    var child=holder.children[c];
    if(child.isSprite || child.isLight) continue;
    holder.remove(child);
  }
  var clone = template.clone(true);
  var isCross = spot.regionId==='crosshaven';
  spot.glowMats = {}; spot.crestMats = [];
  clone.traverse(function(o){
    if(!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.userData.noMerge = true; // already merged by material in the GLB
    /* loader puts the GLB node name on the parent Object3D */
    var name = (o.parent && o.parent.name) || o.name || '';
    var matName = o.material && o.material.name;
    if(name.indexOf('xcrest_')===0 && /Back$/.test(name)){
      o.visible = isCross; o.material = sharedMaterial(o.material); return;
    }
    if(name.indexOf('xcrest_')===0){
      /* Crosshaven eight-crest arc; hidden at regional sanctuaries */
      o.visible = isCross;
      if(isCross){
        var aff = name.slice(7);
        var cm = o.material.clone();
        cm.transparent = true; cm.alphaTest = 0.05;
        o.material = cm;
        var rid = AFF_REGION[aff];
        spot.crestMats.push({mat:cm, regionId:rid,
          emit:CRESTS[rid] ? CRESTS[rid].emit : 0xffffff});
      }
      return;
    }
    if(name==='crestMain'){
      o.visible = !isCross;
      if(!isCross){
        var info = CRESTS[spot.regionId];
        var mm = o.material.clone();
        if(info && crestTexByAff[info.aff]) mm.map = crestTexByAff[info.aff];
        mm.transparent = true; mm.alphaTest = 0.05;
        o.material = mm;
        spot.crestMats.push({mat:mm, regionId:spot.regionId,
          emit:info ? info.emit : 0xffffff});
      }
      return;
    }
    if(name==='crestMainBack'){ o.visible = !isCross; o.material = sharedMaterial(o.material); return; }
    if(GLOW[matName]){
      if(!spot.glowMats[matName]) spot.glowMats[matName] = o.material.clone();
      o.material = spot.glowMats[matName];
      return;
    }
    o.material = sharedMaterial(o.material);
  });
  clone.scale.setScalar(isCross ? 1.02 : 0.88);
  clone.name = 'sanctuary-v4';
  holder.add(clone);
  spot.swapped = true;
  stats.swapped++;
  applyState(spot);
}
function sweep(){
  var spots = window.__sanctuarySpots || [];
  stats.spots = spots.length;
  if(loadFailed){ stats.fallback = spots.length; return; }
  if(!template) return;
  spots.forEach(function(spot){ if(!spot.swapped) swapSpot(spot); });
}
/* Called by refreshSanctuaryVisuals() (world.js) on attune / load,
   so lights and crests toggle live with the existing flags. */
window.__sanctuaryRefresh = function(){
  sweep();
  (window.__sanctuarySpots || []).forEach(function(s){
    if(s.swapped) applyState(s);
  });
};
window.__sanctuaryAudit = function(){
  var spots = window.__sanctuarySpots || [];
  return { spots:spots.length, swapped:stats.swapped, fallback:stats.fallback,
    source:stats.source, meshesPerSanctuary:stats.meshesPerSanctuary,
    trisPerSanctuary:stats.trisPerSanctuary,
    drawCallsPerSanctuary:stats.meshesPerSanctuary,
    states:spots.map(function(s){ return {id:s.regionId, swapped:!!s.swapped,
      attunedShown:!!s.attunedShown,
      crests:s.crestMats ? s.crestMats.length : 0,
      crestsLit:s.crestMats ? s.crestMats.filter(function(c){
        return isAttuned(c.regionId); }).length : 0}; }) };
};
startLoad();
/* Sanctuaries register as the world streams in; sweep until all
   swapped, then keep attunement state fresh (cheap: 9 spots). */
var timer = setInterval(function(){
  sweep();
  if(loadFailed){ clearInterval(timer); return; }
  if(template && stats.swapped>=9){
    (window.__sanctuarySpots || []).forEach(function(s){
      if(s.swapped && s.attunedShown !== isAttuned(s.regionId)) applyState(s);
      else if(s.swapped && s.regionId==='crosshaven') applyState(s);
    });
  }
}, 700);
})();
