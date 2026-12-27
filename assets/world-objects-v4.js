/* ============================================================
   Echoes of Unity — Meshy world-objects rollout (Workstream A)
   assets/world-objects-v4.js (loaded LAST, after camp-select.js)

   53 Meshy world-object designs, processed to game grade in
   Blender (decimated to per-class tri budgets, textures <=1024px,
   every GLB <= 4 MB / one .b64 part). This module swaps the
   procedural forms for the processed GLBs following the game's
   established pattern (stall-v4 / waypoint-v4): the procedural
   build happens first and stays as the fallback if a GLB fails
   to load; placements, colliders, labels, gameplay hooks and
   save keys are untouched — only the static form swaps.

   Two swap mechanisms:
   1. INSTANCED systems stay instanced: the existing InstancedMesh
      keeps its matrices/count; only its geometry+material are
      replaced by the processed GLB's (normalised to the old
      geometry's bounding box, so scale/placement are preserved
      and per-instance colour tints still multiply through).
      Covers: 7 tree kinds, boulders, bushes, glow mushrooms,
      crystal clusters, coral. Street lamps: a NEW InstancedMesh
      is built from window.__lampPts and the old base/post/cap
      instanced meshes are hidden — the glass, halo and light-pool
      instanced meshes (the dusk light hook) are NOT touched.
   2. TAGGED discrete spots: builders that tag their group with
      userData.woType (signposts, campsite fire + log benches,
      interior furniture via makeInterior's __woInterior registry)
      get their procedural children replaced by a normalised GLB
      clone inside the same group, preserving the group's
      transform. Campfire flame cones / glow / light are kept
      (children flagged userData.woKeep survive the clear).
   ============================================================ */
(function(){
'use strict';
/* V3.1.2 phone tailoring: on phone-class devices (same predicate as
   the world.js tailor gate) the swapped-in props do not cast shadows -
   this module otherwise forces castShadow on all 556 spots. Desktop
   casts exactly as before. */
var WO_PHONE = false;
try { WO_PHONE = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
/* V3.2.12: tree impostors also run on DESKTOP (Phil approved
   2026-12-23, after the V3.2.11-staged desktop caster build
   landed: casters fell ~94% but rendered triangles barely moved
   — the remaining mass is foliage). Same machinery, wider band:
   distances are to the cell bounding-sphere SURFACE, as since
   V3.2.4. Phone band unchanged (real <110, impostor >140, both
   hidden >520); desktop band: real <200, impostor >240, both
   hidden only past 1600 — beyond the fog end (~1500), so a
   desktop skyline never pops out of existence in clear view.
   The 'far' exit sits at the band midpoint on both platforms
   (125 phone, as shipped; 220 desktop). WO_PHONE itself is NOT
   touched: every other phone gate in this module (prop caster
   flags, template dispose) behaves exactly as before. */
var WO_IMPOSTORS = true;
var IMP_IN   = WO_PHONE ? 110 : 200;
var IMP_OUT  = WO_PHONE ? 140 : 240;
var IMP_HIDE = WO_PHONE ? 520 : 1600;
var IMP_FAR_MID = (IMP_IN + IMP_OUT) / 2;
if(typeof THREE==='undefined' || !window.EoUGLB) return;

var MODELS = {
  'street-lamp':'obj-street-lamp', 'signpost':'obj-signpost',
  'road-lantern':'obj-road-lantern', 'bench':'obj-bench',
  'restoration-stone':'obj-restoration-stone', 'severance-banner':'obj-severance-banner',
  'forage-bush':'obj-forage-bush', 'bloom-shell':'obj-bloom-shell',
  'trial-beacon':'obj-trial-beacon', 'ember-shard':'obj-ember-shard',
  'fernbridge':'obj-fernbridge', 'stonebridge':'obj-stonebridge', 'rope-bridge':'obj-rope-bridge',
  'notice-board':'obj-notice-board', 'well':'obj-well', 'hay-bale':'obj-hay-bale',
  'tree-broadleaf':'obj-tree-broadleaf', 'tree-pine':'obj-tree-pine',
  'tree-palm':'obj-tree-palm', 'tree-twisted':'obj-tree-twisted',
  'tree-charred':'obj-tree-charred', 'tree-scrub':'obj-tree-scrub',
  'tree-windbent':'obj-tree-windbent', 'rock-boulder':'obj-rock-boulder',
  'bush':'obj-bush', 'glow-mushroom':'obj-glow-mushroom',
  'crystal-cluster':'obj-crystal-cluster', 'coral':'obj-coral',
  'campfire':'obj-campfire', 'log-bench':'obj-log-bench',
  'compass-fountain':'obj-compass-fountain', 'compass-monument':'obj-compass-monument',
  'sailboat':'obj-sailboat', 'banner-pole':'obj-banner-pole', 'planter':'obj-planter',
  'interior-table':'obj-interior-table', 'interior-chair':'obj-interior-chair',
  'interior-stool':'obj-interior-stool', 'interior-bed':'obj-interior-bed',
  'interior-counter':'obj-interior-counter', 'interior-shelf':'obj-interior-shelf',
  'interior-fireplace':'obj-interior-fireplace', 'interior-desk':'obj-interior-desk',
  'interior-chest':'obj-interior-chest', 'kinari-nest':'obj-kinari-nest',
  'kinari-perch':'obj-kinari-perch', 'herb-rack':'obj-herb-rack',
  'med-screen':'obj-med-screen'
};
var TREE_BY_TYPE = { greenhollow:'tree-broadleaf', crosshaven:'tree-broadleaf',
  frostmere:'tree-pine', azure:'tree-palm', duskmire:'tree-twisted',
  embercrag:'tree-charred', stonefall:'tree-scrub',
  skyridge:'tree-windbent', stormvale:'tree-windbent' };

var templates = {};   // slug -> {geo, mat, height, minY, cx, cz}
var failed = {};
var stats = { loaded:0, failed:0, imSwapped:0, spotsSwapped:0, lampsBuilt:0 };

function extractTemplate(scene){
  /* V3.2.16: capture the WHOLE model, not just the first mesh.
     The custom GLB loader (sculpt.js) builds one Mesh per primitive,
     so the old first-mesh-only template silently dropped every
     primitive after the first: swapped broadleaf trees kept 62% of
     their vertices, pine 32%, twisted 28%, bush 45%, glow-mushroom
     66% (diag-catch13, proven) — near trees rendered shattered while
     single-primitive types (windbent, palm, charred, scrub, boulder,
     crystal, coral) were complete. Merge every mesh in the loaded
     scene into one geometry, in the FIRST mesh's frame (each other
     mesh's geometry is transformed by its world matrix relative to
     the first mesh's, so single-primitive models — and the first
     primitive of every model — land exactly where they did before),
     preserving per-primitive materials as geometry groups + a
     material array. All primitives of a model share one texture
     image (verified in the diagnosis), so the grouped merge renders
     identically to the source GLB. Consumers (normalisedGeo clones,
     InstancedMesh/Mesh material assignment) accept groups + array
     unchanged; when a model has a single mesh the template is built
     exactly as before (scalar material, no groups). */
  var meshes=[];
  scene.updateMatrixWorld(true);
  scene.traverse(function(o){ if(o.isMesh && o.geometry) meshes.push(o); });
  if(!meshes.length) return null;
  if(meshes.length===1){
    var geo1 = meshes[0].geometry.clone();
    geo1.computeBoundingBox();
    var bb1 = geo1.boundingBox;
    return { geo:geo1, mat:meshes[0].material,
      h:(bb1.max.y-bb1.min.y)||1, minY:bb1.min.y,
      cx:(bb1.min.x+bb1.max.x)/2, cz:(bb1.min.z+bb1.max.z)/2 };
  }
  var invFirst = new THREE.Matrix4().copy(meshes[0].matrixWorld).invert();
  // attribute union across primitives (a prim missing an attribute
  // gets a neutral fill: 0, or 1 for colour so vertex-colour
  // materials don't blacken the filled vertices)
  var attrNames=[], attrSeen={};
  meshes.forEach(function(m){
    Object.keys(m.geometry.attributes).forEach(function(name){
      if(!attrSeen[name]){ attrSeen[name]=1; attrNames.push(name); }
    });
  });
  var totalVerts=0, totalIdx=0;
  var parts = meshes.map(function(m){
    var g = m.geometry.clone();
    var rel = new THREE.Matrix4().multiplyMatrices(invFirst, m.matrixWorld);
    if(!rel.equals(new THREE.Matrix4())) g.applyMatrix4(rel);
    var vc = g.attributes.position.count;
    var ic = g.index ? g.index.count : vc;
    totalVerts += vc; totalIdx += ic;
    return { g:g, mat:m.material, vc:vc, ic:ic };
  });
  var merged = new THREE.BufferGeometry();
  attrNames.forEach(function(name){
    var itemSize = null, Ctor = null;
    parts.forEach(function(p){
      var a = p.g.attributes[name];
      if(a && itemSize===null){ itemSize=a.itemSize; Ctor=a.array.constructor; }
    });
    var arr = new Ctor(totalVerts*itemSize);
    var fill = (name==='color') ? 1 : 0;
    if(fill) arr.fill(fill);
    var off=0;
    parts.forEach(function(p){
      var a = p.g.attributes[name];
      if(a) arr.set(a.array, off);
      off += p.vc*itemSize;
    });
    merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  });
  var idxArr = new Uint32Array(totalIdx);
  var vOff=0, iOff=0;
  parts.forEach(function(p, pi){
    if(p.g.index){ var ia=p.g.index.array; for(var i=0;i<ia.length;i++) idxArr[iOff+i]=ia[i]+vOff; }
    else { for(var j=0;j<p.vc;j++) idxArr[iOff+j]=j+vOff; }
    merged.addGroup(iOff, p.ic, pi);
    vOff += p.vc; iOff += p.ic;
    p.g.dispose && p.g.dispose();
  });
  merged.setIndex(new THREE.BufferAttribute(idxArr,1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  var bb = merged.boundingBox;
  return { geo:merged, mat:parts.map(function(p){ return p.mat; }),
    h:(bb.max.y-bb.min.y)||1, minY:bb.min.y,
    cx:(bb.min.x+bb.max.x)/2, cz:(bb.min.z+bb.max.z)/2 };
}
/* Return a clone of the template geometry normalised so its bbox
   height and base/centre match the reference geometry's bbox. */
function normalisedGeo(tpl, refGeo){
  var rb = refGeo.boundingBox;
  if(!rb){ refGeo.computeBoundingBox(); rb = refGeo.boundingBox; }
  if(!rb || !isFinite(rb.min.x) || !isFinite(rb.max.y)) return null;
  var rh = (rb.max.y-rb.min.y)||1;
  var g = tpl.geo.clone();
  var s = rh / tpl.h;
  g.scale(s, s, s);
  g.computeBoundingBox();
  var nb = g.boundingBox;
  g.translate((rb.min.x+rb.max.x)/2 - (nb.min.x+nb.max.x)/2,
              rb.min.y - nb.min.y,
              (rb.min.z+rb.max.z)/2 - (nb.min.z+nb.max.z)/2);
  g.computeBoundingBox();
  return g;
}

function swapInstanced(im, slug){
  var tpl = templates[slug]; if(!tpl || im.userData.woSwapped) return false;
  var old = im.geometry;
  var ng = normalisedGeo(tpl, old); if(!ng) return false;
  im.geometry = ng;
  im.material = tpl.mat;
  /* V3.2.0 frustum fix (audit F3): the bounding sphere was computed
     from the OLD procedural geometry; the Meshy geometry's per-
     instance union differs (measured: 88 swapped tree cells under-
     covered their instances, worst 4.7 units — visible pop-out at
     frustum edges). Recompute the instance-aware sphere now. */
  if(im.computeBoundingSphere) im.computeBoundingSphere();
  im.userData.woSwapped = slug;
  stats.imSwapped++;
  return true;
}

function findScene(){ return window.scene || null; }

function sweepInstanced(){
  var sc = findScene(); if(!sc) return;
  sc.traverse(function(o){
    if(!o.isInstancedMesh || o.userData.woSwapped) return;
    var n = o.name || '';
    if(n.indexOf('veg-trees-')===0){
      var typeId = n.split('-')[2].split(':')[0];
      if(TREE_BY_TYPE[typeId]) swapInstanced(o, TREE_BY_TYPE[typeId]);
    } else if(n.indexOf('veg-rocks-')===0){ swapInstanced(o, 'rock-boulder'); }
    else if(n.indexOf('veg-bush-')===0){ swapInstanced(o, 'bush'); }
    else if(n==='veg-mushrooms'){ swapInstanced(o, 'glow-mushroom'); }
    else if(n==='wo-planters'){ swapInstanced(o, 'planter'); }
    else if(!n){
      var p = o.geometry && o.geometry.parameters;
      if(p && p.radiusTop===0.09 && p.radiusBottom===0.12 && p.height===2.6 && p.radialSegments===6)
        swapInstanced(o, 'road-lantern');
      else if(p && p.radius===0.5 && p.height===2.0 && p.radialSegments===6)
        swapInstanced(o, 'crystal-cluster');
      else if(p && p.radius===0.45 && p.height===1.3 && p.radialSegments===7)
        swapInstanced(o, 'coral');
    }
  });
}

/* ---- street lamps: one new InstancedMesh from __lampPts ---- */
var lampsDone=false;
function sweepLamps(){
  if(lampsDone) return;
  var pts = window.__lampPts, tpl = templates['street-lamp'];
  var sc = findScene();
  if(!pts || !pts.length || !tpl || !sc) return;
  // identify the old base/post/cap instanced meshes by geometry signature
  // V3.2.0: world.js now builds the lamp parts per 320-unit cell, so
  // there are many IMs per signature and none has count === pts.length;
  // match on signature alone and require all three classes present.
  var victims=[], sigFound={};
  sc.traverse(function(o){
    if(!o.isInstancedMesh) return;
    var p=o.geometry && o.geometry.parameters; if(!p) return;
    var sig = null;
    if(p.radiusTop===0.17 && p.radiusBottom===0.22 && p.height===0.34) sig='base';
    else if(p.radiusTop===0.06 && p.radiusBottom===0.095 && p.height===2.7) sig='post';
    else if(p.radius===0.44 && p.height===0.42 && p.radialSegments===8) sig='cap';
    if(sig){ victims.push(o); sigFound[sig]=true; }
  });
  if(!(sigFound.base && sigFound.post && sigFound.cap)) return; // signatures not all found: leave lamps procedural
  // reference "geometry": a virtual bbox 0..3.4 high, centred on origin
  var ref = new THREE.BufferGeometry();
  ref.boundingBox = new THREE.Box3(new THREE.Vector3(-0.45,0,-0.45), new THREE.Vector3(0.45,3.4,0.45));
  var geo = normalisedGeo(tpl, ref); if(!geo) return;
  /* V3.2.0 frustum fix: the lamps used to be ONE continent-wide
     InstancedMesh (bounding sphere radius ~914 m), so frustum
     culling could never reject it — all ~336 lamps (~1.0M tris at
     ~3,000 tris per lamp) drew whenever any part of the sphere was
     on screen. Bucket the points into the vegetation system's
     320-unit cells and build one InstancedMesh per cell, so each
     cell's sphere culls independently. Same matrices, material,
     shadows and count as before. */
  var cells = {};
  pts.forEach(function(p, i){
    var key = Math.floor(p.x / 320) + ':' + Math.floor(p.z / 320);
    (cells[key] = cells[key] || []).push({ p: p, i: i });
  });
  var dummy = new THREE.Object3D();
  Object.keys(cells).forEach(function(key){
    var bucket = cells[key];
    var im = new THREE.InstancedMesh(geo, tpl.mat, bucket.length);
    bucket.forEach(function(e, j){
      dummy.position.set(e.p.x, e.p.y, e.p.z);
      dummy.rotation.set(0,(e.i*2.399)%6.28,0);
      dummy.scale.set(1,1,1); dummy.updateMatrix();
      im.setMatrixAt(j, dummy.matrix);
    });
    im.castShadow = !WO_PHONE; im.receiveShadow = true; im.name='wo-lamps';
    sc.add(im);
  });
  victims.forEach(function(v){ v.visible=false; });
  stats.lampsBuilt = pts.length;
  lampsDone = true;
}

/* ---- tagged discrete spots ---- */
function swapSpot(group, slug){
  var tpl = templates[slug]; if(!tpl || group.userData.woSwapped) return false;
  // reference bbox: union of existing procedural children (local space)
  var box = new THREE.Box3(); var has=false;
  group.children.slice().forEach(function(c){
    if(c.isSprite || c.userData.woKeep) return;
    var b = new THREE.Box3().setFromObject(c);
    if(isFinite(b.min.x)){ box.union(b); has=true; }
  });
  if(!has) return false;
  // World box -> group-local reference box (centre + base + height),
  // so the clone lands exactly where the procedural piece stood.
  group.updateWorldMatrix(true,false);
  var centreL = group.worldToLocal(box.getCenter(new THREE.Vector3()));
  var baseL = group.worldToLocal(new THREE.Vector3(0, box.min.y, 0));
  var h = box.max.y - box.min.y;
  var w = Math.max(box.max.x-box.min.x, 0.4), d = Math.max(box.max.z-box.min.z, 0.4);
  var ref = new THREE.BufferGeometry();
  ref.boundingBox = new THREE.Box3(
    new THREE.Vector3(centreL.x-w/2, baseL.y, centreL.z-d/2),
    new THREE.Vector3(centreL.x+w/2, baseL.y+h, centreL.z+d/2));
  var g = normalisedGeo(tpl, ref); if(!g) return false;
  for(var i=group.children.length-1;i>=0;i--){
    var c = group.children[i];
    if(c.isSprite || c.userData.woKeep) continue;
    group.remove(c);
  }
  var m = new THREE.Mesh(g, tpl.mat);
  m.castShadow = !WO_PHONE; m.receiveShadow = true; m.name='wo-'+slug;
  group.add(m);
  group.userData.woSwapped = slug;
  stats.spotsSwapped++;
  return true;
}
function swapMeshSpot(mesh, slug){
  var tpl = templates[slug]; if(!tpl || mesh.userData.woSwapped) return false;
  var g = normalisedGeo(tpl, mesh.geometry); if(!g) return false;
  var m = new THREE.Mesh(g, tpl.mat);
  m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion);
  m.castShadow = !WO_PHONE; m.receiveShadow = true; m.name='wo-'+slug;
  mesh.parent.add(m);
  mesh.visible = false;
  mesh.userData.woSwapped = slug;
  stats.spotsSwapped++;
  return true;
}
function sweepSpots(){
  (window.__woSpots||[]).forEach(function(g){
    if(!g.userData.woType) return;
    if(g.isMesh) swapMeshSpot(g, g.userData.woType); else swapSpot(g, g.userData.woType);
  });
  (window.__woInterior||[]).forEach(function(g){ if(g.userData.woType) swapSpot(g, g.userData.woType); });
}

/* Ember Shards: quest-item meshes keep their spin/bob animation
   (world.js drives mesh.position/rotation); only geometry+material
   swap. Identified by their octahedron geometry + ember material. */
function sweepShards(){
  var tpl = templates['ember-shard']; var sc = findScene();
  if(!tpl || !sc) return;
  sc.traverse(function(o){
    if(!o.isMesh || o.userData.woSwapped) return;
    var p = o.geometry && o.geometry.parameters;
    if(p && p.radius===0.65 && o.material && o.material.color && o.material.color.getHex()===0xff8a3c){
      var ng2 = normalisedGeo(tpl, o.geometry); if(!ng2) return;
      o.geometry = ng2;
      o.material = tpl.mat;
      o.userData.woSwapped = 'ember-shard';
      stats.imSwapped++;
    }
  });
}
function sweep(){ sweepInstanced(); sweepLamps(); sweepSpots(); sweepShards(); sweepImpostors(); }

var pending = Object.keys(MODELS).length;
Object.keys(MODELS).forEach(function(slug){
  EoUGLB.loadGLB('assets/models/'+MODELS[slug]+'.glb.b64')
    .then(function(res){
      var tpl = extractTemplate(res.scene);
      if(tpl){ templates[slug]=tpl; stats.loaded++; } else { failed[slug]=1; stats.failed++; }
    })
    .catch(function(){ failed[slug]=1; stats.failed++; })
    .then(function(){ if(--pending===0) sweep(); });
});
var sweepStart = Date.now(), lastProgress = 0, lastTotal = 0;
var timer = setInterval(function(){
  sweep();
  var total = stats.imSwapped + stats.spotsSwapped + stats.lampsBuilt;
  if(total !== lastTotal){ lastTotal = total; lastProgress = Date.now(); }
  var elapsed = Date.now() - sweepStart;
  var allLoaded = stats.loaded + stats.failed >= Object.keys(MODELS).length;
  /* Stop once every model has loaded, the lamps are built, and no
     swap has landed for 45 s (world build finished registering).
     Hard cap 15 min so late-built interiors still get their pass. */
  if((allLoaded && lampsDone && elapsed > 90000 && Date.now() - lastProgress > 45000) || elapsed > 900000){
    clearInterval(timer);
    /* V3.1.3 (phones only): the sweep is finished, so the template
       source geometries are pure clone sources now — every spot
       already cloned its own geometry via normalisedGeo, and the
       swapped spots are static scenery that never reverts. Evict
       the 48 template geometries' GPU copies so they stop counting
       against resident memory. (dispose() evicts GPU only; the CPU
       data stays, so a hypothetical late swap would re-upload.) */
    if(WO_PHONE){
      Object.keys(templates).forEach(function(slug){
        var t = templates[slug];
        if(t && t.geo && t.geo.dispose) t.geo.dispose();
      });
    }
  }
}, 900);

/* ============================================================
   V3.2.0 — tree billboard impostors (PHONES ONLY, WO_PHONE).
   Phil's proposal (2026-12-21): distant trees become flat
   billboards and swap to the real 3D mesh up close — the classic
   impostor trick. For every veg-trees InstancedMesh cell we build
   a companion InstancedMesh holding the SAME instance matrices
   but a cross-quad geometry (2 intersecting planes, 4 tris) sized
   to the tree geometry's bounding box and textured with a render
   of the actual Meshy tree for that region kind (sprites rendered
   offline from the shipped GLBs; assets/impostors/tree-<kind>.png.b64,
   UV-mapped to the sprite's alpha bbox so proportions match the
   swapped 3D tree). A 1 s sweep assigns visibility by XZ distance
   to the cell's bounding-sphere centre, reusing the round-2 LOD
   band with hysteresis: real 3D inside 110 m, impostor beyond
   140 m, both hidden beyond 520 m (the tailor sweep's cell range).
   Desktop is untouched: full 3D trees at every distance.
   If a cell's geometry is swapped (procedural -> Meshy) after its
   impostor was built, the impostor is rebuilt to the new bbox on
   the next sweep. Impostors never cast shadows; per-instance
   colour tints are copied from the real cell so the far forest
   keeps its variation.
   V3.2.12 addendum: enabled on desktop too (Phil, 2026-12-23)
   under the WO_IMPOSTORS gate with the wider 200/240 m band
   defined at the top of this module; the phone band, the
   surface-distance rule and the visibility-only swaps are
   unchanged. Impostor billboards are born castShadow=false on
   every platform and declare userData.noCast (below), so the
   build-time caster pass and both caster sweeps leave them
   dark by their existing rules; pair VISIBILITY stays owned
   by this system alone — the desktop caster sweep in world.js
   writes castShadow only, never visible. */
var IMP_KINDS = ['tree-broadleaf','tree-pine','tree-palm','tree-twisted','tree-charred','tree-scrub','tree-windbent'];
var IMP_UV = { /* each sprite's alpha bbox as [u0, vBottom, u1, vTop] (flipY texture space) */
  'tree-broadleaf':[0.180,0.040,0.823,0.950], 'tree-pine':[0.188,0.034,0.819,0.957],
  'tree-palm':[0.188,0.042,0.782,0.956], 'tree-twisted':[0.253,0.026,0.808,0.949],
  'tree-charred':[0.231,0.027,0.809,0.958], 'tree-scrub':[0.201,0.149,0.802,0.836],
  'tree-windbent':[0.208,0.033,0.787,0.950] };
var impTex = {}, impMat = {}, impPairs = [], impGeoCache = {};
var impStats = { built:0, showing:0, spritesReady:0 };
if(WO_IMPOSTORS){
  IMP_KINDS.forEach(function(kind){
    fetch('assets/impostors/' + kind + '.png.b64?v=3200').then(function(r){
      if(!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function(t){
      var img = new Image();
      img.onload = function(){
        var tex = new THREE.Texture();
        tex.image = img; tex.needsUpdate = true;
        tex.colorSpace = THREE.SRGBColorSpace;
        impTex[kind] = tex; impStats.spritesReady++;
      };
      img.src = 'data:image/png;base64,' + t.replace(/\s+/g, '');
    }).catch(function(){ /* sprite missing: those cells simply stay 3D */ });
  });
}
function impMaterial(kind){
  if(impMat[kind]) return impMat[kind];
  if(!impTex[kind]) return null;
  var m = new THREE.MeshStandardMaterial({ map: impTex[kind], alphaTest: 0.45,
    side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  m.envMapIntensity = 0.35; m.userData.envBase = 0.35;
  impMat[kind] = m;
  return m;
}
function impGeometry(kind, refGeo){
  var rb = refGeo.boundingBox;
  if(!rb){ refGeo.computeBoundingBox(); rb = refGeo.boundingBox; }
  if(!rb || !isFinite(rb.min.x)) return null;
  var key = kind + ':' + rb.min.x.toFixed(2) + ':' + rb.max.y.toFixed(2) + ':' + rb.max.x.toFixed(2) + ':' + rb.max.z.toFixed(2);
  if(impGeoCache[key]) return impGeoCache[key];
  var w = Math.max(rb.max.x - rb.min.x, rb.max.z - rb.min.z);
  var cx = (rb.min.x + rb.max.x) / 2, cz = (rb.min.z + rb.max.z) / 2;
  var y0 = rb.min.y, y1 = rb.max.y, hw = w / 2;
  var uv = IMP_UV[kind] || [0,0,1,1];
  // two vertical planes crossing at the bbox centre; normals up (foliage lighting)
  var pos = [], nor = [], uvs = [], idx = [];
  function plane(alongX){
    var base = pos.length / 3;
    var corners = [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]];
    var uvsPlane = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    corners.forEach(function(c, i){
      if(alongX) pos.push(cx + c[0], c[1], cz); else pos.push(cx, c[1], cz + c[0]);
      nor.push(0, 1, 0);
      uvs.push(uvsPlane[i][0], uvsPlane[i][1]);
    });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  plane(true); plane(false);
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  impGeoCache[key] = g;
  return g;
}
function sweepImpostors(){
  if(!WO_IMPOSTORS) return;
  var sc = findScene(); if(!sc) return;
  sc.traverse(function(o){
    if(!o.isInstancedMesh) return;
    var n = o.name || '';
    if(n.indexOf('veg-trees-') !== 0) return;
    var typeId = n.split('-')[2].split(':')[0];
    var kind = TREE_BY_TYPE[typeId]; if(!kind) return;
    var mat = impMaterial(kind); if(!mat) return; // sprite not loaded yet
    var swappedKey = o.userData.woSwapped || 'proc';
    var pair = o.userData.__impPair;
    if(pair && pair.swappedKey === swappedKey) return;
    if(pair){ // geometry changed under us (procedural -> Meshy): rebuild
      sc.remove(pair.imp);
      impPairs.splice(impPairs.indexOf(pair), 1);
      o.userData.__impPair = null;
    }
    var geo = impGeometry(kind, o.geometry); if(!geo) return;
    var im = new THREE.InstancedMesh(geo, mat, o.count);
    im.instanceMatrix = o.instanceMatrix; // shared: identical placement, zero extra matrix memory
    if(o.instanceColor) im.instanceColor = o.instanceColor;
    im.castShadow = false; im.receiveShadow = false;
    im.frustumCulled = true;
    if(im.computeBoundingSphere) im.computeBoundingSphere(); // instance-aware sphere over the shared matrices
    im.name = 'veg-imp-' + n.slice('veg-trees-'.length);
    im.visible = false;
    im.userData.isImpostor = true;
    /* V3.2.12: declare the billboard non-casting in the game's
       own idiom. It is born castShadow=false (above), but the
       world build's scene-wide caster pass (world.js) re-lights
       every mesh __castFor approves — pairs are built before
       that pass finishes, so billboards ended up lit (harness
       census on desktop: 281/281 casting). noCast makes the
       build-time pass, the phone tailor sweep and the desktop
       caster sweep all leave it dark by their existing rules.
       On phones this changes nothing observable: a visible
       billboard's cell centre is always >140 m away (surface
       rule), outside every sweep's restore band already. */
    im.userData.noCast = true;
    sc.add(im);
    pair = { real: o, imp: im, swappedKey: swappedKey, state: 'real' };
    o.userData.__impPair = pair;
    impPairs.push(pair);
    impStats.built++;
  });
}
var __impV = null;
function impTick(){
  if(!impPairs.length) return;
  if(typeof playerMesh === 'undefined' || !playerMesh) return;
  if(!__impV) __impV = new THREE.Vector3();
  var px = playerMesh.position.x, pz = playerMesh.position.z, showing = 0;
  for(var i = 0; i < impPairs.length; i++){
    var p = impPairs[i], o = p.real;
    var bs = o.boundingSphere;
    if(!bs && o.computeBoundingSphere){ o.computeBoundingSphere(); bs = o.boundingSphere; }
    if(bs) __impV.copy(bs.center).applyMatrix4(o.matrixWorld); else o.getWorldPosition(__impV);
    var dx = __impV.x - px, dz = __impV.z - pz;
    /* V3.2.4: measure to the cell's bounding-sphere SURFACE, not
       its centre. Cells are ~320 units across (sphere radius up
       to ~226 m), so centre distance kept the impostor up for
       trees the player was standing next to at a cell edge —
       the upgrade radius (110 m) was smaller than the cell
       radius, so a band of trees around every cell edge could
       never become 3D (Phil, 2026-12-22: "a lot of trees were
       still billboards when I got close"). Surface distance is
       the distance to the nearest tree the cell contains. */
    var d = Math.max(0, Math.sqrt(dx * dx + dz * dz) - (bs ? bs.radius : 0));
    /* Band constants are platform-chosen at the top of this
       module (IMP_IN / IMP_OUT / IMP_HIDE / IMP_FAR_MID):
       phone 110/140/520/125 as shipped in V3.2.0–V3.2.4;
       desktop 200/240/1600/220 since V3.2.12. */
    if(d > IMP_HIDE){ p.state = 'far'; }
    else if(p.state === 'real' && d > IMP_OUT){ p.state = 'imp'; }
    else if(p.state === 'imp' && d < IMP_IN){ p.state = 'real'; }
    else if(p.state === 'far'){ p.state = (d > IMP_FAR_MID) ? 'imp' : 'real'; }
    if(p.state === 'imp'){ p.imp.visible = true; p.real.visible = false; showing++; }
    else if(p.state === 'real'){ p.imp.visible = false; p.real.visible = true; }
    else { p.imp.visible = false; p.real.visible = false; }
  }
  impStats.showing = showing;
}
if(WO_IMPOSTORS) setInterval(function(){ try { impTick(); } catch (e) {} }, 1000);
window.__impostorAudit = function(){
  return { phone: WO_PHONE, enabled: WO_IMPOSTORS, band: [IMP_IN, IMP_OUT, IMP_HIDE],
           pairs: impPairs.length, built: impStats.built,
           showingImpostors: impStats.showing, spritesReady: impStats.spritesReady };
};

window.__woAudit = function(){
  return { loaded:stats.loaded, failed:Object.keys(failed), imSwapped:stats.imSwapped,
    spotsSwapped:stats.spotsSwapped, lampsBuilt:stats.lampsBuilt,
    templates:Object.keys(templates) };
};
})();
