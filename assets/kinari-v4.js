/* ============================================================
   Echoes of Unity — Blender V4 Kinari (V2.4.0 rollout)
   V2.6.0: Batch B poster pass — layered painted card features
   (cards / cards1 / cards2 zones, stage-toggled like evo1/evo2),
   glossy-eye face system, per-form painted markings and a
   per-species painted texture (tex-kinari-poster-<base>) that
   replaces the shared detail textures on fur/tail/feature/wings.
   assets/kinari-v4.js (loaded last, after v6.js)

   All 78 canonical forms from 32 Blender archetype GLBs (one per
   evolution line): one-piece fused remeshed zones, painted vertex
   colour zones + shared detail textures, MeshToonMaterial cel
   shading, inverted-hull outlines on the companion / near Kinari
   only (phone perf). Evolution = stage scale (0.88+0.24*stage,
   as kinari.js) + evo1/evo2 feature zones shown by stage.
   Assets lazy-load per species via the EoUAssets manifest; the
   procedural EoUKinari builder is shown immediately and retained
   as fallback if a GLB fails. Baked clips Idle/Walk/Run/Skill/
   Surge/Bond/Resonance driven through AnimationMixer from the
   existing updateKinariGait call sites (speed from travelled
   distance, actions from userData.action/actionT).
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB || typeof makeKinariMesh!=='function') return;
var fallbackMake = makeKinariMesh;

var BASES = ['breezebeak','chillchick','cinderpup','claycub','coalnip','cragkid',
  'driftkit','drizzlet','dustillo','flurrynx','glimbug','gloamlet','hushhare',
  'kilncalf','kitelet','leafkit','mirekip','mossfawn','nibbleclaw','pebblit',
  'pondleap','puffpearl','ripplekin','rumblecalf','seedbug','shoalback',
  'sparkmew','sporebud','tuftstep','tusklet','velvkit','warmole'];
if(window.EoUAssets && EoUAssets.manifest){
  BASES.forEach(function(b){
    EoUAssets.manifest['kinari-'+b] = {
      url:'assets/models/kinari-'+b+'.glb.b64', label:'Blender V4 Kinari '+b };
  });
}
/* V2.6.0 poster pass: fur/tail/feature/wings multiply a per-species
   painted texture; hard keeps the shared stone/metal detail texture;
   eye/glow/cards materials carry no map (cards use 'feature'). */
function texNameFor(name, base){
  if(name === 'hard') return 'kinari-hard';
  if(name === 'fur' || name === 'tail' || name === 'feature' ||
     name === 'wings') return 'kinari-poster-' + base;
  return null;
}
var templates = {}, waiters = {}, textures = {};
var stats = {built:0, swapped:0, fallback:0, outlines:0};
var gradientMap = null;
function getGradient(){
  if(gradientMap) return gradientMap;
  var data = new Uint8Array([90,150,205,255]);
  gradientMap = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}
function loadTexture(name){
  if(textures[name]) return Promise.resolve(textures[name]);
  return fetch('assets/models/tex-'+name+'.jpg.b64').then(function(r){
    if(!r.ok) throw new Error('HTTP '+r.status);
    return r.text();
  }).then(function(t){
    var bin = atob(t.replace(/\s+/g,'')), buf = new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) buf[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([buf], {type:'image/jpeg'}));
    var tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    var img = new Image();
    img.onload = function(){ tex.image = img; tex.needsUpdate = true; };
    img.src = url;
    textures[name] = tex;
    return tex;
  }).catch(function(){ return null; });
}
/* V2.6.26 P4: species proximity gate (600 m preload ring). */
function __refPos(){
  if(typeof playerMesh !== 'undefined' && playerMesh) return playerMesh.position;
  if(typeof SPAWN !== 'undefined' && SPAWN && SPAWN.x !== undefined) return SPAWN;
  try {
    var r = REGIONS.find(function(x){ return x.id === draft.homeRegion; });
    if(r) return r;
  } catch(e){}
  return null;
}
function __speciesNear(base){
  var __rp = __refPos();
  if(!__rp) return true;
  try {
    if(typeof getCompanionDef === 'function'){
      var cd = getCompanionDef();
      if(cd && baseOf(cd) === base) return true;
    }
  } catch(e){}
  var px = __rp.x, pz = __rp.z, near = false;
  function chk(x, z){ if(x === undefined) return; var dx = x - px, dz = z - pz; if(dx*dx + dz*dz < 360000) near = true; }
  (window.wildKinari || []).forEach(function(w){ if(w.species === base) chk(w.ax, w.az); });
  (window.residents || []).forEach(function(r){ if(r.species === base) chk(r.ax, r.az); });
  return near;
}
var __gateSet = {}, __gateTimer = null;
function __watchGate(base){
  __gateSet[base] = true;
  if(__gateTimer) return;
  __gateTimer = setInterval(function(){
    var any = false;
    Object.keys(__gateSet).forEach(function(b){
      any = true;
      if(__speciesNear(b)){
        delete __gateSet[b];
        templates[b] = undefined;
        loadTemplate(b);
      }
    });
    if(!any){ clearInterval(__gateTimer); __gateTimer = null; }
  }, 2000);
}
function loadTemplate(base){
  if(templates[base] && templates[base] !== 'loading')
    return Promise.resolve(templates[base] === 'failed' ? null : templates[base]);
  if(templates[base] === 'loading')
    return new Promise(function(res){ (waiters[base] = waiters[base]||[]).push(res); });
  if(!__speciesNear(base)){
    templates[base] = 'loading';
    return new Promise(function(res){ (waiters[base] = waiters[base]||[]).push(res); __watchGate(base); });
  }
  templates[base] = 'loading';
  var url = (window.EoUAssets && EoUAssets.manifest['kinari-'+base] || {}).url
    || ('assets/models/kinari-'+base+'.glb.b64');
  var texLoads = ['kinari-poster-'+base,'kinari-hard'].map(loadTexture);
  return Promise.all([EoUGLB.loadGLB(url)].concat(texLoads)).then(function(res){
    var tpl = res[0];
    tpl.scene.traverse(function(o){
      if(o.isMesh){ o.geometry.userData.shared = true;
        if(o.isSkinnedMesh){
          if(!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          var __bs = o.geometry.boundingSphere;
          o.boundingSphere = new THREE.Sphere(__bs.center.clone(), __bs.radius*1.45 + 0.35);
        } }
    });
    templates[base] = tpl;
    (waiters[base]||[]).forEach(function(f){ f(tpl); });
    waiters[base] = [];
    return tpl;
  }).catch(function(err){
    templates[base] = 'failed';
    if(window.console) console.warn('[V4 Kinari] '+base+' GLB failed ('+err.message+') — procedural fallback kept.');
    (waiters[base]||[]).forEach(function(f){ f(null); });
    waiters[base] = [];
    return null;
  });
}

/* ---------- toon materials (cached by material name + tint) ---------- */
var matCache = {};
function zoneMaterial(name, tint, base){
  var texName = texNameFor(name, base);
  var key = name+'|'+(tint ? tint.join(',') : '')+'|'+(texName || '');
  if(matCache[key]) return matCache[key];
  var color = new THREE.Color(0xffffff);
  if(tint) color.setRGB(tint[0], tint[1], tint[2]);
  color.multiplyScalar(0.52); // toon diffuse vs world light sum, as humanoids-v4
  var o = { color:color, gradientMap:getGradient(), vertexColors:true,
            side:THREE.DoubleSide };
  if(texName && textures[texName]) o.map = textures[texName];
  if(name === 'glow') o.emissive = new THREE.Color(0x665522);
  if(name === 'eye'){ o.vertexColors = true; }
  var m = new THREE.MeshToonMaterial(o);
  m.userData.shared = true;
  matCache[key] = m;
  return m;
}
var outlineMat = null;
function getOutlineMat(){
  if(outlineMat) return outlineMat;
  outlineMat = new THREE.MeshBasicMaterial({ color:0x2b1d12, side:THREE.BackSide });
  outlineMat.onBeforeCompile = function(sh){
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n transformed += objectNormal * 0.009;');
  };
  outlineMat.userData.shared = true;
  return outlineMat;
}

/* Rumblecalf line: yellow calf baked, purple buffalo from stage 1
   (evo_tint multiplier from blender-kinari stats.json). */
var EVO_TINT = { rumblecalf:[0.57,0.608,3.567] };

function cloneTemplate(tpl){
  var src = tpl.scene;
  var clone = src.clone(true);
  var srcMeshes = [], cloneMeshes = [], cloneBones = {};
  src.traverse(function(o){ if(o.isSkinnedMesh) srcMeshes.push(o); });
  clone.traverse(function(o){
    if(o.isSkinnedMesh) cloneMeshes.push(o);
    if(o.isBone) cloneBones[o.name] = o;
  });
  cloneMeshes.forEach(function(m, i){
    var sm = srcMeshes[i];
    if(sm && sm.skeleton){
      var bones = sm.skeleton.bones.map(function(b){ return cloneBones[b.name]; });
      m.skeleton = new THREE.Skeleton(bones, sm.skeleton.boneInverses);
      m.bind(m.skeleton, m.matrixWorld);
    }
  });
  return clone;
}

function applyVariant(group, tpl, k, base, stage){
  var model = cloneTemplate(tpl);
  var tint = (stage >= 1 && EVO_TINT[base]) ? EVO_TINT[base] : null;
  var outlineMeshes = [];
  model.traverse(function(o){
    if(!o.isMesh) return;
    var zone = (o.parent && o.parent.name) || o.name;
    if(zone === 'evo1') o.visible = stage >= 1;
    if(zone === 'evo2') o.visible = stage >= 2;
    if(zone === 'cards1') o.visible = stage >= 1;
    if(zone === 'cards2') o.visible = stage >= 2;
    o.material = zoneMaterial((o.material && o.material.name) || 'fur', tint, base);
    o.castShadow = true; o.receiveShadow = true;
    if(o.visible){
      var hull = new THREE.SkinnedMesh(o.geometry, getOutlineMat());
      hull.skeleton = o.skeleton; hull.bindMatrix.copy(o.bindMatrix);
      hull.bindMatrixInverse.copy(o.bindMatrixInverse);
      hull.frustumCulled = false; hull.castShadow = false; hull.receiveShadow = false;
      hull.name = zone + 'Outline';
      hull.position.copy(o.position); hull.quaternion.copy(o.quaternion); hull.scale.copy(o.scale);
      hull.visible = false;
      if(o.parent) o.parent.add(hull);
      outlineMeshes.push(hull);
    }
  });
  var S = 0.88 + stage * 0.24;
  model.scale.setScalar(S);
  group.add(model);
  var mixer = new THREE.AnimationMixer(model);
  var actions = {};
  tpl.clips.forEach(function(c){
    var a = mixer.clipAction(c);
    if(/idle|walk|run|bond/i.test(c.name)) a.setLoop(THREE.LoopRepeat);
    else { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    actions[c.name] = a;
  });
  if(actions.Idle) actions.Idle.play();
  var hoverH = group.userData.rig && group.userData.rig.hoverH;
  group.userData.v4anim = { mixer:mixer, actions:actions, current:'Idle',
    outlines:outlineMeshes, outlineCheck:0, hoverH:hoverH || 0 };
  group.userData.rig = { v4:true, bodyG:model, head:new THREE.Group(),
    tail:new THREE.Group(), wingL:null, wingR:null, hoverH:hoverH };
  group.userData.v4kinari = { blender:true, base:base, stage:stage, meshes:0, tris:0 };
  model.traverse(function(o){
    if(o.isMesh && o.visible && o.name.indexOf('Outline') < 0){
      group.userData.v4kinari.meshes++;
      var g = o.geometry;
      group.userData.v4kinari.tris += Math.round((g.index ? g.index.count : g.attributes.position.count)/3);
    }
  });
  stats.swapped++;
  /* Portraits rendered from the fallback must not stay cached. */
  try{
    if(typeof _kinariPortraitCache !== 'undefined' && _kinariPortraitCache[k.id])
      delete _kinariPortraitCache[k.id];
  }catch(e){}
}

function baseOf(k){
  if(k.lineBase) return k.lineBase;
  if(typeof SPECIES_LINE !== 'undefined' && SPECIES_LINE[k.id]) return SPECIES_LINE[k.id][0];
  return k.id;
}
function buildV4(k, noGlow){
  if(!k || !window.EoUKinari || !EoUKinari.isCanonical(k))
    return fallbackMake(k, noGlow);
  var base = baseOf(k);
  if(BASES.indexOf(base) < 0) return fallbackMake(k, noGlow);
  stats.built++;
  var stage = k.stage || 0;
  var group = new THREE.Group();
  var fallback = null;
  try { fallback = fallbackMake(k, noGlow); }
  catch(e){ fallback = new THREE.Group(); }
  group.add(fallback);
  group.userData.rig = fallback.userData.rig;
  group.userData.speciesId = k.id;
  group.userData.gSeed = fallback.userData.gSeed || Math.random()*10;
  group.userData.v5 = fallback.userData.v5;
  group.userData.v4kinari = { blender:false, base:base, stage:stage, pending:true };
  function swap(tpl){
    if(!tpl){ stats.fallback++; return; }
    try {
      applyVariant(group, tpl, k, base, stage);
      group.remove(fallback);
      /* Glow light + blob shadow lived on the fallback group. */
      fallback.children.slice().forEach(function(c){
        if(c.isPointLight || (c.isMesh && c.geometry && c.geometry.type === 'CircleGeometry')){
          group.add(c);
        }
      });
    } catch(e){
      stats.fallback++;
      if(window.console) console.warn('[V4 Kinari] swap failed: '+e.message);
    }
  }
  var cached = templates[base];
  if(cached && cached !== 'loading' && cached !== 'failed') swap(cached);
  else loadTemplate(base).then(swap);
  return group;
}
makeKinariMesh = buildV4;

/* ---------- animation driver (wraps existing gait) ---------- */
var origGait = updateKinariGait;
var ACTION_CLIP = { skill:'Skill', surge:'Surge', bond:'Bond', resonance:'Resonance' };
updateKinariGait = function(mesh, dt, t){
  var va = mesh && mesh.userData && mesh.userData.v4anim;
  if(!va){ origGait(mesh, dt, t); return; }
  if(!mesh.visible) return;
  var u = mesh.userData;
  if(u.v4Lx === undefined){ u.v4Lx = mesh.position.x; u.v4Lz = mesh.position.z; u.v4Spd = 0; }
  var dx = mesh.position.x - u.v4Lx, dz = mesh.position.z - u.v4Lz;
  u.v4Lx = mesh.position.x; u.v4Lz = mesh.position.z;
  var dist = Math.min(Math.hypot(dx, dz), Math.max(8*dt, .002));
  var inst = dt > 0 ? dist/dt : 0;
  u.v4Spd += (inst - u.v4Spd) * Math.min(1, dt*8);
  var spd = u.v4Spd;
  var want = 'Idle';
  if(u.actionT > 0 && ACTION_CLIP[u.action]){
    want = ACTION_CLIP[u.action];
    u.actionT = Math.max(0, u.actionT - dt);
  } else if(spd > 3.4) want = 'Run';
  else if(spd > .35) want = 'Walk';
  if(want !== va.current && va.actions[want]){
    var next = va.actions[want], prev = va.actions[va.current];
    next.reset(); next.setEffectiveWeight(1);
    if(want === 'Walk' || want === 'Run')
      next.setEffectiveTimeScale(Math.max(.55, Math.min(1.7, spd/3.2)));
    next.play();
    if(prev && prev !== next) prev.crossFadeTo(next, .18, false);
    va.current = want;
  } else if((want === 'Walk' || want === 'Run') && va.actions[want]){
    va.actions[want].setEffectiveTimeScale(Math.max(.55, Math.min(1.7, spd/3.2)));
  }
  var __kdt = Math.min(dt || .016, .05);
  if((typeof kinariMesh !== 'undefined' && mesh === kinariMesh) || typeof playerMesh === 'undefined' || !playerMesh){
    va.mixer.update(__kdt);
  } else {
    var __kdx = mesh.position.x - playerMesh.position.x, __kdz = mesh.position.z - playerMesh.position.z;
    var __kd2 = __kdx*__kdx + __kdz*__kdz;
    if(__kd2 < 1600){ va.mixer.update(__kdt); }
    else if(__kd2 < 10000){ /* perf candidate: freeze radius aligned to Phil's ~100 m (was 120 m) */
      va.__mixAcc = (va.__mixAcc || 0) + __kdt;
      if(va.__mixAcc >= .1){ va.mixer.update(va.__mixAcc); va.__mixAcc = 0; }
    }
  }
  if(va.hoverH) mesh.position.y += va.hoverH * (0.65 + 0.35*Math.sin(t*2.4 + (u.gSeed||0)));
  /* Outlines: companion always; others only near the player. */
  va.outlineCheck -= dt || .016;
  if(va.outlineCheck <= 0){
    va.outlineCheck = .5;
    var show = (typeof kinariMesh !== 'undefined' && mesh === kinariMesh);
    if(!show && typeof playerMesh !== 'undefined' && playerMesh){
      var px = mesh.position.x - playerMesh.position.x;
      var pz = mesh.position.z - playerMesh.position.z;
      show = (px*px + pz*pz) < 18*18;
    }
    va.outlines.forEach(function(h){ h.visible = show; });
    if(show) stats.outlines++;
  }
};

window.EoUKinariV4 = {
  build:buildV4, loadTemplate:loadTemplate, bases:BASES,
  audit:function(){
    var loaded = Object.keys(templates).filter(function(x){
      return templates[x] !== 'loading' && templates[x] !== 'failed'; });
    var failed = Object.keys(templates).filter(function(x){ return templates[x] === 'failed'; });
    return { templatesLoaded:loaded, templatesFailed:failed, stats:stats,
             materials:Object.keys(matCache).length,
             textures:Object.keys(textures).length };
  }
};
window.__v4KinariAudit = window.EoUKinariV4.audit;
})();
