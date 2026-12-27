/* ============================================================
   Echoes of Unity — contact grounding (SHIPPED in V3.2.17)
   assets/grounding.js (loaded LAST, after flight-recorder.js)

   Phil approved trying this as a proof on 2026-12-26, approved
   the grounding AS-IS on 2026-12-27 and approved shipping it
   the same day: characters, trees and buildings looked pasted
   ON the world
   rather than sitting IN it. This module adds a soft, dark,
   soft-edged contact shadow under the player, the companion,
   NPCs, wild Kinari, Hollow Shades, trees, rocks, bushes and
   town buildings/props, so everything reads as grounded.

   Mechanism (cheapest robust route, deliberately):
   - ONE shared 128px radial-gradient blob texture.
   - TWO InstancedMeshes total (one static, one dynamic) with a
     tiny ShaderMaterial — 2 draw calls for the whole system,
     no extra shadow-map pass, no raycasts.
   - Statics are harvested from the systems that already know
     the placements: vegetation InstancedMeshes (instance
     matrices are the ground truth; the Meshy swap normalises
     to the same bbox, so radii stay valid), __woSpots groups,
     and the town planner's b6Buildings registry. Matrices are
     written once; only a per-instance alpha attribute is
     refreshed (4 Hz) for the camera-distance fade.
   - Dynamics (player / companion / NPCs / wilds / shades) are
     tracked from the game's own registries and followed every
     frame; the blob sits at groundY(x,z)+0.06 and fades out
     when the actor is airborne (>~1.2 m above ground — balloon
     flights, hops) or outside the continent (building
     interiors live 2,600+ units out and are excluded).
   - Distance discipline: alpha fades 26 m -> 68 m from the
     camera, so the system adds no visible cost for far
     objects. It complements the real shadow map (which is
     directional and, at Performance quality / on phones, can
     be small or off entirely); the blob is the contact term
     the shadow map never provides at noon sun angles.

   Known limits: blobs are horizontal —
   on a steep slope the downhill edge can float a few cm and
   the uphill edge can clip into the hill; alpha is constant
   across the day/night cycle, so at night the contact term is
   relatively stronger than by day; interiors get no blobs.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined') return;

var FADE_NEAR = 26, FADE_FAR = 68;
/* Capacities right-sized for ship (proof used 24576/384):
   harvested counts measured on the live world are ~5,124
   statics and ~214 dynamics (~224 once every wild registers),
   so 6400/320 leaves ~25% / ~43% headroom. Instance buffers
   (matrix + alpha + JS-side arrays) total ~0.56 MB, down from
   ~2.1 MB in the proof. Overflow is still counted, never
   silent: see __groundAudit(). */
var MAX_STATIC = 6400, MAX_DYN = 320;
var CONTINENT = 1250; // |x|,|z| beyond this = interior space: no blobs

var tex = null;
function blobTexture(){
  if(tex) return tex;
  var S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  var g = c.getContext('2d');
  var gr = g.createRadialGradient(S/2, S/2, 1, S/2, S/2, S/2);
  gr.addColorStop(0.00, 'rgba(0,0,0,0.92)');
  gr.addColorStop(0.45, 'rgba(0,0,0,0.62)');
  gr.addColorStop(0.72, 'rgba(0,0,0,0.28)');
  gr.addColorStop(1.00, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  return tex;
}
function blobMaterial(){
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: blobTexture() },
      fogColor: { value: new THREE.Color(0x000000) },
      fogNear: { value: 1 }, fogFar: { value: 1000 }
    },
    vertexShader: [
      '#include <common>',
      '#include <fog_pars_vertex>',
      'attribute float aAlpha;',
      'varying vec2 vGuv; varying float vGa;',
      'void main(){',
      '  vGuv = uv; vGa = aAlpha;',
      '  vec4 mvPosition = vec4(0.0);',
      '  #ifdef USE_INSTANCING',
      '    mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
      '  #else',
      '    mvPosition = modelViewMatrix * vec4(position, 1.0);',
      '  #endif',
      '  gl_Position = projectionMatrix * mvPosition;',
      '  #include <fog_vertex>',
      '}'
    ].join('\n'),
    fragmentShader: [
      '#include <common>',
      '#include <fog_pars_fragment>',
      'uniform sampler2D uMap;',
      'varying vec2 vGuv; varying float vGa;',
      'void main(){',
      '  float a = texture2D(uMap, vGuv).a * vGa;',
      '  if(a < 0.004) discard;',
      '  gl_FragColor = vec4(0.0, 0.0, 0.0, a);',
      '  #include <fog_fragment>',
      '}'
    ].join('\n'),
    transparent: true, depthWrite: false, depthTest: true, fog: true
  });
}
function makeBlobIM(cap){
  var geo = new THREE.PlaneGeometry(2, 2);
  geo.rotateX(-Math.PI / 2);
  var alphas = new Float32Array(cap);
  var attr = new THREE.InstancedBufferAttribute(alphas, 1);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', attr);
  var im = new THREE.InstancedMesh(geo, blobMaterial(), cap);
  im.count = 0;
  im.frustumCulled = false;
  im.renderOrder = 4;
  im.castShadow = false; im.receiveShadow = false;
  im.name = 'grounding-blobs';
  im.userData.noCast = true;
  // park every slot at zero scale until registered
  var m = new THREE.Matrix4().makeScale(0, 0, 0);
  for(var i = 0; i < cap; i++) im.setMatrixAt(i, m);
  im.instanceMatrix.needsUpdate = true;
  return { im: im, alphas: alphas, attr: attr };
}

var S = makeBlobIM(MAX_STATIC), D = makeBlobIM(MAX_DYN);
var statBase = new Float32Array(MAX_STATIC);
var statMul = new Float32Array(MAX_STATIC);
/* Bright-ground factor: snow (and to a lesser degree sand)
   bounces far more ambient light than grass, so a contact
   shadow there is physically weaker — the first proof pass
   read as a grey disc on Frostmere snow at full strength.
   Frostmere x0.55, Azure Reach (sand/pale stone) x0.8. */
function brightMul(x, z){
  try {
    if(typeof regionAt === 'function'){
      var id = regionAt(x, z).id;
      if(id === 'frostmere') return 0.55;
      if(id === 'azure') return 0.80;
    }
  } catch (e) {}
  return 1;
}
var statXZ = new Float32Array(MAX_STATIC * 2);
var statCount = 0, statOverflow = 0;
var statKinds = {};
var seenStatic = {};
var dyn = [], dynSeen = {};
var dynKinds = {};
var dummy = new THREE.Object3D();
var tmpV = new THREE.Vector3();
var ready = false;

function sstep(a, b, x){ var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }

function addStatic(kind, x, y, z, rx, rz, ry, alpha){
  if(statCount >= MAX_STATIC){ statOverflow++; return; }
  var i = statCount++;
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, ry || 0, 0);
  dummy.scale.set(rx, 1, rz);
  dummy.updateMatrix();
  S.im.setMatrixAt(i, dummy.matrix);
  S.im.count = statCount;
  S.im.instanceMatrix.needsUpdate = true;
  statBase[i] = alpha;
  statMul[i] = brightMul(x, z);
  statXZ[i * 2] = x; statXZ[i * 2 + 1] = z;
  statKinds[kind] = (statKinds[kind] || 0) + 1;
}

/* ---------- static harvesters ---------- */
var VEG_KINDS = [
  { pre: 'veg-trees-',     alpha: 0.34 },
  { pre: 'veg-rocks-',     alpha: 0.38 },
  { pre: 'veg-bush-',      alpha: 0.30 },
  { pre: 'veg-mushrooms',  alpha: 0.30 },
  { pre: 'wo-planters',    alpha: 0.32 },
  { pre: 'wo-lamps',       alpha: 0.30 }
];
function harvestVeg(sc){
  sc.traverse(function(o){
    if(!o.isInstancedMesh || o.userData.isImpostor) return;
    var n = o.name || '', kind = null;
    for(var k = 0; k < VEG_KINDS.length; k++)
      if(n.indexOf(VEG_KINDS[k].pre) === 0){ kind = VEG_KINDS[k]; break; }
    if(!kind || seenStatic['im:' + o.uuid]) return;
    seenStatic['im:' + o.uuid] = 1;
    var g = o.geometry;
    if(!g.boundingBox) g.computeBoundingBox();
    var bb = g.boundingBox; if(!bb || !isFinite(bb.min.x)) return;
    var bw = bb.max.x - bb.min.x, bd = bb.max.z - bb.min.z;
    var m = new THREE.Matrix4(), p = new THREE.Vector3(),
        q = new THREE.Quaternion(), s = new THREE.Vector3();
    for(var i = 0; i < o.count; i++){
      o.getMatrixAt(i, m);
      m.decompose(p, q, s);
      if(Math.abs(p.x) > CONTINENT || Math.abs(p.z) > CONTINENT) continue;
      var r = clamp(0.30 * Math.max(bw * Math.abs(s.x), bd * Math.abs(s.z)), 0.45, 6.5);
      addStatic(n.split(':')[0], p.x, p.y + 0.05, p.z, r, r, 0, kind.alpha);
    }
  });
}
var SPOT_SKIP = { 'fernbridge': 1, 'stonebridge': 1, 'rope-bridge': 1, 'sailboat': 1 };
function harvestSpots(){
  (window.__woSpots || []).forEach(function(g){
    if(!g || seenStatic['spot:' + g.uuid]) return;
    if(g.userData && SPOT_SKIP[g.userData.woType]) { seenStatic['spot:' + g.uuid] = 1; return; }
    g.getWorldPosition(tmpV);
    if(Math.abs(tmpV.x) > CONTINENT || Math.abs(tmpV.z) > CONTINENT) return;
    var box = new THREE.Box3().setFromObject(g);
    if(!isFinite(box.min.x)) return;
    seenStatic['spot:' + g.uuid] = 1;
    var hw = (box.max.x - box.min.x) / 2, hd = (box.max.z - box.min.z) / 2;
    var r = clamp(Math.max(hw, hd) * 1.05, 0.5, 7);
    addStatic('spot:' + (g.userData.woType || 'prop'), tmpV.x, box.min.y + 0.04, tmpV.z, r, r, 0, 0.34);
  });
}
function harvestBuildings(){
  if(typeof b6Buildings === 'undefined' || !b6Buildings) return;
  b6Buildings.forEach(function(b){
    if(!b || !b.mesh || seenStatic['bld:' + b.mesh.uuid]) return;
    if(Math.abs(b.x) > CONTINENT || Math.abs(b.z) > CONTINENT) return;
    var box = new THREE.Box3().setFromObject(b.mesh);
    if(!isFinite(box.min.x)) return;
    seenStatic['bld:' + b.mesh.uuid] = 1;
    var hw = (box.max.x - box.min.x) / 2, hd = (box.max.z - box.min.z) / 2;
    addStatic('building:' + (b.slotKind || b.kind || '?'), b.x, box.min.y + 0.04, b.z,
              clamp(hw * 1.08, 1, 10), clamp(hd * 1.08, 1, 10), b.ry || 0, 0.40);
  });
}

/* ---------- dynamics ---------- */
function trackDyn(obj, kind, base, rMin, rMax, rMul){
  if(!obj || !obj.isObject3D || dynSeen[obj.uuid] || dyn.length >= MAX_DYN) return;
  dynSeen[obj.uuid] = 1;
  var r = rMin;
  try {
    var box = new THREE.Box3().setFromObject(obj);
    if(isFinite(box.min.x)){
      var h = Math.max((box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2);
      r = clamp(h * rMul, rMin, rMax);
    }
  } catch (e) {}
  dyn.push({ obj: obj, kind: kind, base: base, r: r, slot: dyn.length });
  dynKinds[kind] = (dynKinds[kind] || 0) + 1;
  D.im.count = dyn.length;
}
function scanDynamics(){
  if(typeof playerMesh !== 'undefined' && playerMesh) trackDyn(playerMesh, 'player', 0.46, 0.65, 1.50, 1.7);
  if(typeof kinariMesh !== 'undefined' && kinariMesh) trackDyn(kinariMesh, 'companion', 0.44, 0.55, 2.60, 1.9);
  if(typeof npcs !== 'undefined' && npcs) npcs.forEach(function(n){ if(n && n.mesh) trackDyn(n.mesh, 'npc', 0.42, 0.65, 1.50, 1.7); });
  if(typeof wildKinari !== 'undefined' && wildKinari) wildKinari.forEach(function(w){ if(w && w.mesh) trackDyn(w.mesh, 'wild', 0.40, 0.55, 2.60, 1.9); });
  if(typeof shades !== 'undefined' && shades) shades.forEach(function(sh){
    var o = sh && sh.isObject3D ? sh : (sh && sh.mesh);
    if(o) trackDyn(o, 'shade', 0.40, 0.70, 2.20, 1.9);
  });
}
var lastStatRefresh = 0;
function tick(now){
  requestAnimationFrame(tick);
  if(!ready) return;
  var cam = (typeof camera !== 'undefined') ? camera : null;
  var gy = (typeof groundY === 'function') ? groundY : (window.__groundY || null);
  if(!cam || !gy) return;
  var cx = cam.position.x, cz = cam.position.z;
  for(var i = 0; i < dyn.length; i++){
    var e = dyn[i];
    e.obj.getWorldPosition(tmpV);
    var a = 0;
    if(Math.abs(tmpV.x) <= CONTINENT && Math.abs(tmpV.z) <= CONTINENT){
      var g = gy(tmpV.x, tmpV.z);
      var dy = tmpV.y - g;
      var air = dy < 1.2 ? 1 : clamp(1 - (dy - 1.2) / 2.5, 0, 1);
      var dist = Math.hypot(tmpV.x - cx, tmpV.z - cz);
      var fade = 1 - sstep(FADE_NEAR, FADE_FAR, dist);
      a = e.base * fade * air * brightMul(tmpV.x, tmpV.z);
      dummy.position.set(tmpV.x, g + 0.06, tmpV.z);
    } else {
      dummy.position.set(tmpV.x, tmpV.y - 1000, tmpV.z); // parked: interior
    }
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(e.r, 1, e.r);
    dummy.updateMatrix();
    D.im.setMatrixAt(e.slot, dummy.matrix);
    D.alphas[e.slot] = a;
  }
  if(dyn.length){ D.im.instanceMatrix.needsUpdate = true; D.attr.needsUpdate = true; }
  if(now - lastStatRefresh > 350 && statCount){
    lastStatRefresh = now;
    for(var j = 0; j < statCount; j++){
      var d = Math.hypot(statXZ[j * 2] - cx, statXZ[j * 2 + 1] - cz);
      S.alphas[j] = statBase[j] * statMul[j] * (1 - sstep(FADE_NEAR, FADE_FAR, d));
    }
    S.attr.needsUpdate = true;
  }
}

/* ---------- boot ---------- */
var bootTimer = setInterval(function(){
  var sc = (typeof scene !== 'undefined') ? scene : (window.scene || null);
  if(!sc || typeof THREE === 'undefined') return;
  clearInterval(bootTimer);
  sc.add(S.im); sc.add(D.im);
  ready = true;
  requestAnimationFrame(tick);
  var sweeps = 0;
  var sw = setInterval(function(){
    sweeps++;
    try { harvestVeg(sc); } catch (e) {}
    try { harvestSpots(); } catch (e) {}
    try { harvestBuildings(); } catch (e) {}
    try { scanDynamics(); } catch (e) {}
    if(sweeps >= 300) clearInterval(sw); // ~10 min of late-build catch-up (lamps etc.)
  }, 2000);
}, 500);

window.__groundAudit = function(){
  return {
    proof: 'contact-grounding V3.2.17',
    capacity: { statics: MAX_STATIC, dynamics: MAX_DYN },
    statics: statCount, staticOverflow: statOverflow, statKinds: statKinds,
    dynamics: dyn.length, dynKinds: dynKinds,
    drawCallsAdded: 2, fadeBand: [FADE_NEAR, FADE_FAR],
    texMB: 0.09
  };
};
})();
