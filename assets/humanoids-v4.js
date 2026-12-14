/* ============================================================
   Echoes of Unity — Blender V4 humanoids (batch 1 rollout)
   assets/humanoids-v4.js (loaded after world.js)

   Player (Boy/Girl) + nine NPC outfit families as Blender-built
   GLBs: one-piece fused remeshed zones, painted detail via shared
   coordinate-UV textures, MeshToonMaterial cel shading, inverted
   -hull outlines on the player and near NPCs only (phone perf).
   Assets load async via the EoUAssets manifest; the procedural
   EoUHumanoid builder is shown immediately and retained as the
   fallback if a GLB fails. Animation: baked clips (Idle/Walk/
   Run/Gather/Attack/Skill/Surge/Mend/Seated) driven through
   AnimationMixer from the existing animateHumanoid call sites.
   Customisation: zone material tints (skin/hair/jacket/shirt/
   trousers/boots/gloves), hair-style + accessory zone visibility,
   face texture per face style, height/build scaling.
   V2.6.2 (Batch C): 1024px painted textures (mitigation set),
   clump-hair player/keeper/apron GLBs, Fresnel rim in zoneMaterial,
   hero-kaen / hero-chairman variants (opts.hero).
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUHumanoid || !window.EoUGLB) return;
var fallbackBuild = window.EoUHumanoid.build;

var VARIANTS = ['player-boy','player-girl','npc-explorer','npc-innkeeper',
  'npc-gardener','npc-healer','npc-keeper','npc-warden','npc-robe',
  'npc-apron','npc-severance','hero-kaen','hero-chairman'];
if(window.EoUAssets && EoUAssets.manifest){
  VARIANTS.forEach(function(v){
    EoUAssets.manifest['humanoid-'+v] = {
      url:'assets/models/humanoid-'+v+'.glb.b64', label:'Blender V4 humanoid '+v };
  });
}
var TEX_ZONES = ['jacket','shirt','trousers','boots','hair','pack','leather','dark','apron'];
var templates = {};   // variant -> {scene, clips} | 'loading' | 'failed'
var waiters = {};     // variant -> [fn]
var textures = {};    // zone/face -> THREE.Texture (shared)
var texWaiters = [];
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
function loadTemplate(variant){
  if(templates[variant] && templates[variant] !== 'loading')
    return Promise.resolve(templates[variant] === 'failed' ? null : templates[variant]);
  if(templates[variant] === 'loading')
    return new Promise(function(res){ (waiters[variant] = waiters[variant]||[]).push(res); });
  templates[variant] = 'loading';
  var url = (window.EoUAssets && EoUAssets.manifest['humanoid-'+variant] || {}).url
    || ('assets/models/humanoid-'+variant+'.glb.b64');
  var texLoads = TEX_ZONES.concat(['face-bright','face-calm','face-bold']).map(loadTexture);
  return Promise.all([EoUGLB.loadGLB(url)].concat(texLoads)).then(function(res){
    var tpl = res[0];
    tpl.scene.traverse(function(o){
      if(o.isMesh){ o.geometry.userData.shared = true; o.frustumCulled = false; }
    });
    templates[variant] = tpl;
    (waiters[variant]||[]).forEach(function(f){ f(tpl); });
    waiters[variant] = [];
    return tpl;
  }).catch(function(err){
    templates[variant] = 'failed';
    if(window.console) console.warn('[V4 humanoid] '+variant+' GLB failed ('+err.message+') — procedural fallback kept.');
    (waiters[variant]||[]).forEach(function(f){ f(null); });
    waiters[variant] = [];
    return null;
  });
}

/* ---------- toon materials (cached by zone+tint+face) ---------- */
var matCache = {};
function tintRatio(hex, baseHex){
  var c = new THREE.Color(hex), b = new THREE.Color(baseHex);
  return new THREE.Color(
    Math.min(1.25, c.r/Math.max(b.r,.01)),
    Math.min(1.25, c.g/Math.max(b.g,.01)),
    Math.min(1.25, c.b/Math.max(b.b,.01)));
}
function zoneMaterial(zone, pal, face){
  var hex = pal[zone] != null ? pal[zone] : 0xffffff;
  var texName = null;
  if(zone === 'head') texName = 'face-' + (face || 'bright');
  else if(TEX_ZONES.indexOf(zone) >= 0) texName = zone;
  else if(zone.indexOf('hair') === 0) texName = 'hair';
  var key = zone+'|'+hex+'|'+(texName||'');
  if(matCache[key]) return matCache[key];
  var color = new THREE.Color(hex);
  if(zone === 'head' || zone === 'handL' || zone === 'handR')
    color = tintRatio(hex, 0xf7d7b8);
  else if(texName === 'hair')
    color = tintRatio(hex, 0xa8a8ac);
  color.multiplyScalar(0.52); // toon diffuse vs world light sum (hemi+amb+dir+fill) overexposes otherwise
  var o = { color:color, gradientMap:getGradient(), side:THREE.DoubleSide };
  if(texName && textures[texName]) o.map = textures[texName];
  if(zone === 'gem'){ o.emissive = new THREE.Color(0x1a7a96); }
  if(zone === 'severanceGem'){ o.emissive = new THREE.Color(0x5a2a96); }
  var m = new THREE.MeshToonMaterial(o);
  /* Batch C (V2.6.2): Fresnel rim term from PEOPLE-PROOF.md — one extra
     fresnel evaluation per fragment, no new lights or draw calls.
     Strength per zone: 0.12 skin, 0.30 gold, 0.22 cloth/other. */
  var rimStrength = (zone === 'head' || zone === 'handL' || zone === 'handR') ? 0.12
    : (zone === 'gold' ? 0.30 : 0.22);
  m.onBeforeCompile = function(sh){
    sh.uniforms.uRimColor = { value: new THREE.Color(0xfff2d6) };
    sh.uniforms.uRimStrength = { value: rimStrength };
    sh.vertexShader = ('varying vec3 vEouViewPos;\n' + sh.vertexShader)
      .replace('#include <project_vertex>',
        '#include <project_vertex>\n vEouViewPos = -mvPosition.xyz;');
    sh.fragmentShader = ('varying vec3 vEouViewPos;\nuniform vec3 uRimColor;\nuniform float uRimStrength;\n' + sh.fragmentShader)
      .replace('#include <dithering_fragment>',
        ['float rimF = pow(1.0 - saturate(dot(normalize(normal), normalize(vEouViewPos))), 3.0);',
         'gl_FragColor.rgb += uRimColor * rimF * uRimStrength;',
         '#include <dithering_fragment>'].join('\n'));
  };
  m.customProgramCacheKey = function(){ return 'eou-rim1'; };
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
      '#include <begin_vertex>\n transformed += objectNormal * 0.011;');
  };
  outlineMat.userData.shared = true;
  return outlineMat;
}

/* ---------- palettes ---------- */
function seedOf(str){ var h=2166136261; str=String(str||'npc');
  for(var i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); }
  return (h>>>0)/4294967295; }
function derive(hex, dh, ds, dl){
  var c = new THREE.Color(hex); var hsl = {}; c.getHSL(hsl);
  c.setHSL((hsl.h+dh+1)%1, Math.max(0,Math.min(1,hsl.s+ds)), Math.max(.04,Math.min(.92,hsl.l+dl)));
  return c.getHex();
}
var FAMILY_PAL = {
  explorer:{trousers:0x4a4d55, boots:0xd8d2c4, pack:0x3a3f45},
  innkeeper:{trousers:0x5a4632, boots:0x8a5f36, apron:0xe6dcc4, hat:0xd9b96a},
  gardener:{trousers:0x4a5a3a, boots:0x6b4a2f, apron:0xd8e2c4, hat:0xd9b96a},
  healer:{trousers:0x8a94a4, boots:0xd8d2c4, veil:0xf2ede0},
  keeper:{trousers:0x3a3f55, boots:0x8a5f36},
  warden:{trousers:0x3f4a42, boots:0x6b4a2f, pack:0x3a3f45},
  robe:{trousers:0x4a4238, boots:0x8a5f36},
  apron:{trousers:0x4a4d55, boots:0x5f4126, apron:0xcbbd9c},
  severance:{jacket:0x2a2138, shirt:0x4a3566, trousers:0x241d33, boots:0x1d1826, hair:0x2a2438}
};
function palette(skin, tunic, hairColor, opts, family){
  var fam = FAMILY_PAL[family] || {};
  var seed = seedOf(opts.name || opts.role || 'player');
  var jacket = fam.jacket != null ? fam.jacket : tunic;
  if(!opts.player && fam.jacket == null)
    jacket = derive(jacket, (seed-.5)*.04, 0, (seed-.5)*.08);
  var pal = {
    jacket:jacket,
    bandana:derive(jacket, 0, .05, .06),
    robe:jacket,
    shirt: fam.shirt != null ? fam.shirt : derive(jacket, .52, -.08, .10),
    trousers: opts.trouserColor != null ? opts.trouserColor : (fam.trousers || 0x3f342a),
    boots: opts.bootColor != null ? opts.bootColor : (fam.boots || 0x8a5f36),
    dark: opts.gloveColor != null ? opts.gloveColor : 0x2b2b30,
    leather:0x6b4a2f,
    pack: fam.pack || 0x3a3f45,
    hair: fam.hair != null ? fam.hair : hairColor,
    head:skin, handL:skin, handR:skin,
    gold:0xc9a24a, gem:0x35c8e8, severanceGem:0x9a6ae0,
    apron: fam.apron || 0xe6dcc4, veil: fam.veil || 0xf2ede0, hat: fam.hat || 0xd9b96a
  };
  return pal;
}

/* ---------- skinned clone sharing geometry ---------- */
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

function applyVariant(group, tpl, skin, tunic, hairColor, hairStyle, bodyId, accessory, opts, family){
  var model = cloneTemplate(tpl);
  var pal = palette(skin, tunic, hairColor, opts, family);
  var face = opts.face || (opts.player ? 'bright'
    : ['bright','calm','bold'][Math.floor(seedOf(opts.name||opts.role||'npc')*3)%3]);
  var hairZones = {short:['hairShort'], long:['hairLong'], knot:['hairKnot'],
                   ponytail:['hairPonytail','hairPonytailTie'], cap:['hairCap','hairCapFringe']};
  var showHair = hairZones[hairStyle] || hairZones.short;
  var accZones = {pendant:'accPendant', scarf:'accScarf', feather:'accFeather', bandana:'accBandana'};
  var outlineMeshes = [];
  model.traverse(function(o){
    if(!o.isMesh) return;
    var zone = (o.parent && o.parent.name) || o.name; // GLB node name = zone (mesh data name is Blender-internal)
    var matZone = zone;
    if(zone === 'beard') matZone = 'hair'; // hero-kaen beard: hair texture + tint
    if(zone.indexOf('hair') === 0 && zone !== 'hairCap') matZone = 'hair';
    if(zone === 'hairCap') matZone = 'jacket';
    if(zone === 'hairPonytailTie') matZone = 'shirt';
    if(zone === 'accScarf') matZone = 'shirt';
    if(zone === 'accFeather') matZone = 'shirt';
    if(zone === 'accBandana') matZone = 'bandana'; // clean solid cloth, no painted jacket texture (V2.4.3 patches fix)
    if(zone === 'accPendant') matZone = 'gold';
    o.material = zoneMaterial(matZone, pal, face);
    o.castShadow = true; o.receiveShadow = true;
    if(opts.player){
      if(zone.indexOf('hair') === 0 && showHair.indexOf(zone) < 0) o.visible = false;
      if(zone.indexOf('acc') === 0 && accZones[accessory] !== zone) o.visible = false;
    }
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
  var seed = seedOf(opts.name || opts.role || 'player');
  var height = typeof opts.height === 'number' ? opts.height
    : (opts.player ? 1 : [.94,.98,1.02,1.06][Math.floor(seed*4)%4]);
  var buildF = typeof opts.build === 'number' ? opts.build
    : (opts.player ? 1 : [.9,1,1.12][Math.floor(seed*7)%3]);
  var bf = (bodyId === 'slim' ? .88 : bodyId === 'sturdy' ? 1.16 : 1) * buildF;
  var S = 1.14;
  model.scale.set(S*bf, S*height, S*bf);
  group.add(model);
  var mixer = new THREE.AnimationMixer(model);
  var actions = {};
  tpl.clips.forEach(function(c){
    var a = mixer.clipAction(c);
    if(/idle|walk|run|seated/i.test(c.name)){ a.setLoop(THREE.LoopRepeat); }
    else { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    actions[c.name] = a;
  });
  if(actions.Idle) actions.Idle.play();
  group.userData.v4anim = { mixer:mixer, actions:actions, current:'Idle',
    outlines:outlineMeshes, isPlayer:!!opts.player, outlineCheck:0 };
  group.userData.v4 = { blender:true, family:family, outfit:family,
    face:face, gender:opts.gender || (opts.player ? 'boy' : undefined),
    hairStyle:hairStyle, meshes:0, tris:0 };
  model.traverse(function(o){
    if(o.isMesh && o.visible){ group.userData.v4.meshes++;
      var g = o.geometry;
      group.userData.v4.tris += Math.round((g.index ? g.index.count : g.attributes.position.count)/3); }
  });
  if(typeof makeBlobShadow === 'function' && !group.userData.v4blob){
    var blob = makeBlobShadow(1.3); blob.position.y = .045;
    group.add(blob); group.userData.v4blob = blob;
  }
  stats.swapped++;
}

function buildV4(skin, tunic, hairColor, hairStyle, bodyId, accessory, opts){
  opts = opts || {};
  stats.built++;
  var family, variant;
  if(opts.player){
    family = 'explorer';
    variant = (opts.gender === 'girl') ? 'player-girl' : 'player-boy';
  } else if(opts.hero){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    variant = 'hero-' + opts.hero;
  } else {
    family = window.EoUHumanoid.outfitFor(opts);
    variant = 'npc-' + family;
  }
  var group = new THREE.Group();
  var fallback = null;
  try { fallback = fallbackBuild(skin, tunic, hairColor, hairStyle, bodyId, accessory, opts); }
  catch(e){ fallback = new THREE.Group(); }
  group.add(fallback);
  group.userData.rig = fallback.userData.rig;
  group.userData.v4 = { blender:false, family:family, pending:variant };
  function swap(tpl){
    if(!tpl){ stats.fallback++; return; }
    try {
      applyVariant(group, tpl, skin, tunic, hairColor, hairStyle, bodyId, accessory, opts, family);
      group.remove(fallback);
    } catch(e){
      stats.fallback++;
      if(window.console) console.warn('[V4 humanoid] swap failed: '+e.message);
    }
  }
  var cached = templates[variant];
  if(cached && cached !== 'loading' && cached !== 'failed') swap(cached);
  else loadTemplate(variant).then(swap);
  return group;
}

/* ---------- animation driver (wraps existing solver) ---------- */
var origAnimate = window.animateHumanoid;
var ACTION_CLIP = { strike:'Attack', skill:'Skill', surge:'Surge', gather:'Gather',
                    bond:'Mend', scan:'Skill', mend:'Mend', talk:'Idle' };
window.animateHumanoid = function(mesh, dt, o){
  var va = mesh && mesh.userData && mesh.userData.v4anim;
  if(!va){ if(origAnimate) origAnimate(mesh, dt, o); return; }
  o = o || {};
  var move = Math.abs(o.move || 0), speed = Math.abs(o.speed || 0);
  var want = 'Idle';
  if(o.seated) want = 'Seated';
  else if(o.action && o.action.name) want = ACTION_CLIP[o.action.name] || 'Idle';
  else if(move > .05) want = (speed > 7.2 || move > .92) ? 'Run' : 'Walk';
  if(want !== va.current && va.actions[want]){
    var next = va.actions[want], prev = va.actions[va.current];
    next.reset(); next.setEffectiveWeight(1);
    if(want === 'Walk' || want === 'Run')
      next.setEffectiveTimeScale(Math.max(.55, Math.min(1.7, speed/4.6)));
    next.play();
    if(prev && prev !== next) prev.crossFadeTo(next, .18, false);
    va.current = want;
  } else if((want === 'Walk' || want === 'Run') && va.actions[want]){
    va.actions[want].setEffectiveTimeScale(Math.max(.55, Math.min(1.7, speed/4.6)));
  }
  if(mesh.visible !== false) va.mixer.update(Math.min(dt || .016, .05));
  // outlines: player always; NPCs only when near the player
  va.outlineCheck -= dt || .016;
  if(va.outlineCheck <= 0){
    va.outlineCheck = .5;
    var show = va.isPlayer;
    if(!show && typeof playerMesh !== 'undefined' && playerMesh && mesh !== playerMesh){
      var dx = mesh.position.x - playerMesh.position.x;
      var dz = mesh.position.z - playerMesh.position.z;
      show = (dx*dx + dz*dz) < 18*18;
    }
    va.outlines.forEach(function(h){ h.visible = show; });
    if(show) stats.outlines++;
  }
};

window.EoUHumanoid.build = buildV4;
window.EoUHumanoidV4 = {
  build:buildV4, loadTemplate:loadTemplate,
  audit:function(){
    var loaded = Object.keys(templates).filter(function(k){
      return templates[k] !== 'loading' && templates[k] !== 'failed'; });
    return { templatesLoaded:loaded, stats:stats,
             materials:Object.keys(matCache).length,
             textures:Object.keys(textures).length };
  }
};
window.__v4HumanoidAudit = window.EoUHumanoidV4.audit;
})();
