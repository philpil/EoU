/* ============================================================
   Echoes of Unity — Blender castle rollout (V2.5.16)
   assets/castle-v4.js (loaded after kinari-centre-v4.js)

   Phil approved the castle kit proof 2026-12-14. The proof's
   modular kit (curtain wall, round tower, gatehouse, keep —
   merged by material in Blender, production GLBs) replaces
   Crosshaven's procedural castle: the kit is arrayed around
   the existing ring at WALL_R=121, preserving the eight gate
   openings (Grand Gate/Azure at 1.25 scale in-game, so its
   module ships at authored scale 1.0 and standard gates at
   0.8), the gate cheek walls, the collider chain, the wall
   towers at the wedge midpoints, the keep at (27,-27) with
   its collider and label, the moat, revetments and bridges,
   and the __testCastle / __wallStats hooks (the registered
   wall-piece data is unchanged — only the visible meshes
   swap). The procedural castle is built first and retained
   as fallback: if any kit GLB fails, nothing is hidden.
   The proof's portal-arch module is NOT placed: no in-game
   portal arch exists to swap (decorative Grand Gate portal
   is parked scope).
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined' || !window.EoUGLB) return;
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['castle-wall'] = { url:'assets/models/castle-wall.glb.b64', label:'Blender castle wall (V2.5.16)' };
  EoUAssets.manifest['castle-tower'] = { url:'assets/models/castle-tower.glb.b64', label:'Blender castle tower (V2.5.16)' };
  EoUAssets.manifest['castle-gatehouse'] = { url:'assets/models/castle-gatehouse.glb.b64', label:'Blender castle gatehouse (V2.5.16)' };
  EoUAssets.manifest['castle-keep'] = { url:'assets/models/castle-keep.glb.b64', label:'Blender castle keep (V2.5.16)' };
}
var WALL_R = 121; // matches world.js WALL_R / window.__wallR
var stats = { swapped:false, source:'pending', wallPieces:0, wallSegs:0, cheeks:0,
              towersPlaced:0, gateTowersHidden:0, gates:0, keep:false,
              ringMeshes:0, ringTris:0, keepMeshes:0, keepTris:0, totalTris:0 };
var templates = {}, loadFailed = false, loadStarted = false;
var glowRegistered = {};
function registerGlow(mat){
  if(!mat || glowRegistered[mat.uuid]) return;
  var n = mat.name || '';
  if(n==='windowGlow' || n==='lanternGlow'){
    mat.emissive = new THREE.Color(0xa86f14);
    mat.emissiveIntensity = 0.04;
    (window.__winMats = window.__winMats || []).push(mat); // dusk lamplight clock
    glowRegistered[mat.uuid] = true;
  } else if(n==='crystalGlow'){
    mat.emissive = new THREE.Color(0x2c7a64);
    mat.emissiveIntensity = 1.0;
    glowRegistered[mat.uuid] = true;
  }
}
function loadOne(name){
  return EoUAssets.load(name, function(){ return new THREE.Group(); })
    .then(function(res){
      if(res && res.source==='glb' && res.group) templates[name]=res.group;
      else loadFailed = true;
    })
    .catch(function(){ loadFailed = true; });
}
function startLoad(){
  if(loadStarted) return; loadStarted = true;
  if(!(window.EoUAssets && EoUAssets.load)){ loadFailed = true; stats.source='fallback'; return; }
  Promise.all([loadOne('castle-wall'), loadOne('castle-tower'),
               loadOne('castle-gatehouse'), loadOne('castle-keep')])
    .then(function(){
      stats.source = loadFailed ? 'fallback' : 'glb';
      trySwap();
    });
}
/* Merge one module template's meshes by material under a list of
   placement matrices, using the game's own archMergeGeometry.
   Returns {group, meshes, tris}. skipName: mesh/node name to
   exclude (the keep crystal is placed separately). */
function mergeModule(template, placements, skipName){
  template.updateMatrixWorld(true);
  var buckets = {}, order = [];
  template.traverse(function(o){
    if(!o.isMesh) return;
    if(skipName && (o.name===skipName || (o.parent && o.parent.name===skipName))) return;
    var mat = o.material;
    if(!mat || Array.isArray(mat)) return;
    registerGlow(mat);
    var key = mat.name || mat.uuid;
    if(!buckets[key]){ buckets[key] = { mat:mat, items:[] }; order.push(key); }
    for(var i=0;i<placements.length;i++){
      buckets[key].items.push({ geo:o.geometry,
        matrix:new THREE.Matrix4().multiplyMatrices(placements[i], o.matrixWorld) });
    }
  });
  var group = new THREE.Group(), meshes = 0, tris = 0;
  order.forEach(function(key){
    var b = buckets[key];
    var geo = archMergeGeometry(b.items);
    tris += geo.attributes.position.count/3;
    var mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'castle-v4-merged';
    mesh.userData.noMerge = true;
    group.add(mesh); meshes++;
  });
  return { group:group, meshes:meshes, tris:Math.round(tris) };
}
function mat4(px,py,pz, rotY, sx,sy,sz){
  var m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(px,py,pz),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0,rotY,0)),
            new THREE.Vector3(sx,sy,sz));
  return m;
}
function trySwap(){
  if(stats.swapped || loadFailed) return;
  if(!templates['castle-wall'] || !templates['castle-tower'] ||
     !templates['castle-gatehouse'] || !templates['castle-keep']) return;
  var pieces = window.__castleWallPieces || [];
  var towers = window.__castleTowers || [];
  var gates = window.__castleGates || [];
  var keep = window.__castleKeep;
  if(!pieces.length || !towers.length || !gates.length || !keep) return; // world not built yet
  var gatePts = window.__gatePts || [];
  /* ---- curtain wall + cheeks ---- */
  var wallPlacements = [];
  pieces.forEach(function(p){
    if(p.kind==='cheek') stats.cheeks++; else stats.wallSegs++;
    // procedural rotation faces the box's +Z inward; the kit's
    // parapet/merlon face is +Z, so add PI to face it outward.
    wallPlacements.push(mat4(p.x, p.y, p.z, p.rot + Math.PI, p.len/12, 1, 1));
  });
  stats.wallPieces = pieces.length;
  var wallMerged = mergeModule(templates['castle-wall'], wallPlacements, null);
  /* ---- wedge towers (gate flank towers hide; the gatehouse
         module carries its own towers) ---- */
  var flank = [];
  gates.forEach(function(gt){
    var ux = gt.x/WALL_R, uz = gt.z/WALL_R, tx = -uz, tz = ux;
    flank.push({ x:gt.x + tx*7.8*gt.s, z:gt.z + tz*7.8*gt.s });
    flank.push({ x:gt.x - tx*7.8*gt.s, z:gt.z - tz*7.8*gt.s });
  });
  var towerPlacements = [];
  towers.forEach(function(t){
    var isFlank = false;
    for(var i=0;i<flank.length;i++)
      if(Math.hypot(t.x-flank[i].x, t.z-flank[i].z) < 1.0){ isFlank = true; break; }
    if(isFlank){ t.g.visible = false; stats.gateTowersHidden++; return; }
    towerPlacements.push(mat4(t.x, groundY(t.x, t.z) - 0.4, t.z,
                               Math.atan2(t.x, t.z), t.rr/2.7, t.h/10, t.rr/2.7));
    t.g.visible = false;
    stats.towersPlaced++;
  });
  var towerMerged = mergeModule(templates['castle-tower'], towerPlacements, null);
  /* ---- gatehouses ---- */
  var gatePlacements = [];
  gates.forEach(function(gt){
    var ux = gt.x/WALL_R, uz = gt.z/WALL_R;
    var s = gt.grand ? 1.0 : 0.8; // kit authored at Grand Gate scale
    gatePlacements.push(mat4(gt.x, gt.g.position.y - 0.3, gt.z,
                             Math.atan2(ux, uz), s, s, s));
    gt.g.visible = false;
    stats.gates++;
  });
  var gateMerged = mergeModule(templates['castle-gatehouse'], gatePlacements, null);
  /* ---- keep ---- */
  var keepMerged = mergeModule(templates['castle-keep'], [new THREE.Matrix4()], 'keepCrystal');
  var keepGroup = new THREE.Group();
  keepGroup.name = 'castle-v4-keep';
  keepGroup.add(keepMerged.group);
  // the crystal stays its own mesh so it keeps bobbing/rotating
  // with sanctuaryCrystals, exactly like the procedural one.
  var cryNode = null, cryMesh = null;
  templates['castle-keep'].traverse(function(o){
    if(o.name==='keepCrystal' && !cryNode) cryNode = o;
    if(!cryMesh && o.isMesh && (o.name==='keepCrystal' || (o.parent && o.parent.name==='keepCrystal'))) cryMesh = o;
  });
  if(cryMesh && cryNode){
    registerGlow(cryMesh.material);
    var cry = new THREE.Mesh(cryMesh.geometry, cryMesh.material);
    cry.position.copy(cryNode.position);
    cry.quaternion.copy(cryNode.quaternion);
    cry.scale.copy(cryNode.scale);
    cry.userData.baseY = cry.position.y;
    keepGroup.add(cry);
    if(typeof sanctuaryCrystals !== 'undefined') sanctuaryCrystals.push(cry);
  }
  keepGroup.position.copy(keep.position);
  keepGroup.rotation.y = -Math.PI/4;
  scene.add(keepGroup);
  stats.keep = true; stats.keepMeshes = keepMerged.meshes + (cryMesh?1:0); stats.keepTris = keepMerged.tris;
  /* ---- assemble the ring group and hide the procedural castle ---- */
  var ring = new THREE.Group();
  ring.name = 'castle-v4';
  ring.add(wallMerged.group); ring.add(towerMerged.group); ring.add(gateMerged.group);
  scene.add(ring);
  stats.ringMeshes = wallMerged.meshes + towerMerged.meshes + gateMerged.meshes;
  stats.ringTris = wallMerged.tris + towerMerged.tris + gateMerged.tris;
  stats.totalTris = stats.ringTris + stats.keepTris;
  if(window.__castleWallGroup) window.__castleWallGroup.visible = false;
  if(window.__castleMerlonIM) window.__castleMerlonIM.visible = false;
  keep.visible = false;
  stats.swapped = true;
}
window.__castleAudit = function(){
  return { swapped:stats.swapped, source:stats.source,
    wallPieces:stats.wallPieces, wallSegs:stats.wallSegs, cheeks:stats.cheeks,
    towersPlaced:stats.towersPlaced, gateTowersHidden:stats.gateTowersHidden,
    gates:stats.gates, keep:stats.keep,
    ringMeshes:stats.ringMeshes, ringTris:stats.ringTris,
    keepMeshes:stats.keepMeshes, keepTris:stats.keepTris, totalTris:stats.totalTris,
    wallStats:window.__wallStats||null, testCastle:(window.__testCastle?window.__testCastle():null) };
};
startLoad();
/* The castle registers as the world builds; sweep until swapped. */
var timer = setInterval(function(){
  trySwap();
  if(stats.swapped || loadFailed) clearInterval(timer);
}, 700);
})();
