/* ============================================================
   Echoes of Unity — Batch E magic & effects rollout (V2.6.3)
   assets/effects.js (loaded after world.js + the v4 modules)

   Phil approved the Batch E proof 2026-12-14. One pooled
   sprite-particle system serves every effect in the game:
   a single THREE.Points, fixed 4,096-particle ring buffer,
   ONE draw call, zero allocation after init, and NO new
   scene lights (the constant-light-count rule is untouched —
   glow is additive sprites + emissive only).

   Presets wired here: portal swirl + essence motes (bond and
   travel portals), bond sparkle burst, Resonance Shift burst
   (bigger), combat hit sparks, gather puffs, sprite flames
   replacing the cone flames (arena braziers, interior
   fireplaces), essence motes at attuned sanctuaries and
   activated waypoints, and abomination / Project Unity
   cracked-glow seams (per-boss emissive crack map, pulsing,
   plus seam sparks).

   Settings → Graphics → Effects: Full / Reduced (half rates)
   / Off. Device-wide setting (player.settings.effects).
   Effects hold NO save state. If this file fails to load the
   game simply runs without particles (world.js guards every
   call with window.EoUEffects checks; cone flames stay as
   the fallback because the sweeps below only hide a cone
   once the pool is live).
   ============================================================ */
(function(){
'use strict';
if(typeof THREE==='undefined') return;

/* ================= particle pool (from the approved proof) ================= */
var VERT = [
  'attribute float aSize;',
  'attribute float aShape;',
  'attribute float aHeat;',
  'attribute float aAlpha;',
  'attribute vec3 aColor;',
  'varying float vShape;',
  'varying float vHeat;',
  'varying float vAlpha;',
  'varying vec3 vColor;',
  'void main(){',
  '  vShape = aShape; vHeat = aHeat; vAlpha = aAlpha; vColor = aColor;',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_PointSize = aSize * (240.0 / -mv.z);',
  '  gl_Position = projectionMatrix * mv;',
  '}'
].join('\n');
var FRAG = [
  'precision mediump float;',
  'varying float vShape;',
  'varying float vHeat;',
  'varying float vAlpha;',
  'varying vec3 vColor;',
  'void main(){',
  '  vec2 uv = gl_PointCoord - 0.5;',
  '  float d = length(uv) * 2.0;',
  '  float a = 0.0;',
  '  vec3 col = vColor;',
  '  if (vShape < 0.5) {',
  '    a = smoothstep(1.0, 0.0, d);',
  '    a *= a;',
  '  } else if (vShape < 1.5) {',
  '    vec2 fuv = vec2(uv.x * (1.6 + uv.y * 1.4), uv.y + 0.12);',
  '    float fd = length(fuv) * 2.0;',
  '    a = smoothstep(1.0, 0.15, fd);',
  '    vec3 hot  = vec3(1.0, 0.92, 0.62);',
  '    vec3 mid  = vec3(1.0, 0.5, 0.08);',
  '    vec3 cool = vec3(0.8, 0.12, 0.01);',
  '    col = mix(cool, mid, smoothstep(0.05, 0.5, vHeat));',
  '    col = mix(col, hot, smoothstep(0.72, 0.98, vHeat) * pow(1.0 - d, 2.0));',
  '    a *= 0.55 + 0.45 * vHeat;',
  '  } else if (vShape < 2.5) {',
  '    float star = pow(abs(uv.x), 0.35) + pow(abs(uv.y), 0.35);',
  '    a = smoothstep(0.9, 0.0, star * 1.6) * smoothstep(1.0, 0.2, d);',
  '  } else {',
  '    vec2 suv = vec2(uv.x * 2.6, uv.y);',
  '    float sd = length(suv) * 2.0;',
  '    a = smoothstep(1.0, 0.0, sd);',
  '    a *= a * 0.9;',
  '  }',
  '  if (a * vAlpha < 0.004) discard;',
  '  gl_FragColor = vec4(col, a * vAlpha);',
  '}'
].join('\n');

function ParticlePool(capacity){
  capacity = capacity || 4096;
  this.capacity = capacity;
  this.pos = new Float32Array(capacity * 3);
  this.vel = new Float32Array(capacity * 3);
  this.col = new Float32Array(capacity * 3);
  this.size = new Float32Array(capacity);
  this.shape = new Float32Array(capacity);
  this.heat = new Float32Array(capacity);
  this.alpha = new Float32Array(capacity);
  this.life = new Float32Array(capacity);
  this.life0 = new Float32Array(capacity);
  this.grav = new Float32Array(capacity);
  this.drag = new Float32Array(capacity);
  this.grow = new Float32Array(capacity);
  this.baseSize = new Float32Array(capacity);
  this.baseAlpha = new Float32Array(capacity);
  this.spin = new Float32Array(capacity * 3);
  this.spinR = new Float32Array(capacity);
  this.spinA = new Float32Array(capacity);
  this.spinV = new Float32Array(capacity);
  this.head = 0;
  this.alive = 0;
  this.peakAlive = 0;
  this.emitters = [];
  this.rateMul = 1;
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aShape', new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aHeat', new THREE.BufferAttribute(this.heat, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  var mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  this.points = new THREE.Points(geo, mat);
  this.points.frustumCulled = false;
  this.points.renderOrder = 20;
  this.points.name = 'effects-pool';
  this.geo = geo;
  for (var i = 0; i < capacity; i++){ this.size[i] = 0; this.alpha[i] = 0; this.pos[i * 3 + 1] = -999; }
}
ParticlePool.prototype.spawn = function(o){
  var i = this.head;
  this.head = (this.head + 1) % this.capacity;
  var i3 = i * 3;
  this.pos[i3] = o.pos[0]; this.pos[i3 + 1] = o.pos[1]; this.pos[i3 + 2] = o.pos[2];
  var v = o.vel || [0, 0, 0];
  this.vel[i3] = v[0]; this.vel[i3 + 1] = v[1]; this.vel[i3 + 2] = v[2];
  var c = o.color || [1, 1, 1];
  this.col[i3] = c[0]; this.col[i3 + 1] = c[1]; this.col[i3 + 2] = c[2];
  this.baseSize[i] = this.size[i] = o.size || 0.5;
  this.shape[i] = o.shape || 0;
  this.life[i] = this.life0[i] = o.life || 1;
  this.grav[i] = o.gravity || 0;
  this.drag[i] = o.drag || 0;
  this.grow[i] = o.grow || 0;
  this.baseAlpha[i] = o.alpha != null ? o.alpha : 1;
  this.alpha[i] = this.baseAlpha[i];
  this.heat[i] = 1;
  if (o.orbit){
    this.spin[i3] = o.orbit.center[0]; this.spin[i3 + 1] = o.orbit.center[1]; this.spin[i3 + 2] = o.orbit.center[2];
    this.spinR[i] = o.orbit.radius; this.spinA[i] = o.orbit.angle || 0; this.spinV[i] = o.orbit.angVel || 0;
  } else this.spinR[i] = 0;
  return i;
};
ParticlePool.prototype.emitter = function(opts){
  var e = {
    pool: this, rate: opts.rate || 10, acc: 0, active: true,
    pos: opts.pos || [0, 0, 0], spawnFn: opts.spawn,
    stop: function(){ this.active = false; }
  };
  this.emitters.push(e);
  return e;
};
ParticlePool.prototype.update = function(dt){
  if (dt > 0.05) dt = 0.05;
  var i, i3;
  for (i = 0; i < this.emitters.length; i++){
    var e = this.emitters[i];
    if (!e.active) continue;
    e.acc += e.rate * this.rateMul * dt;
    while (e.acc >= 1){ e.acc -= 1; e.spawnFn(this, e); }
  }
  var alive = 0;
  for (i = 0; i < this.capacity; i++){
    if (this.life[i] <= 0) continue;
    this.life[i] -= dt;
    i3 = i * 3;
    if (this.life[i] <= 0){ this.size[i] = 0; this.alpha[i] = 0; this.pos[i3 + 1] = -999; continue; }
    alive++;
    var frac = this.life[i] / this.life0[i];
    this.heat[i] = frac;
    this.alpha[i] = this.baseAlpha[i] * Math.min(1, (1 - frac) * 8) * Math.min(1, frac / 0.4);
    this.size[i] = Math.max(0, this.baseSize[i] + this.grow[i] * (this.life0[i] - this.life[i]));
    if (this.spinR[i] > 0){
      this.spinA[i] += this.spinV[i] * dt;
      this.spinR[i] = Math.max(0.05, this.spinR[i] - dt * 0.55);
      this.pos[i3] = this.spin[i3] + Math.cos(this.spinA[i]) * this.spinR[i];
      this.pos[i3 + 2] = this.spin[i3 + 2] + Math.sin(this.spinA[i]) * this.spinR[i];
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
    } else {
      var dr = 1 - this.drag[i] * dt;
      this.vel[i3] *= dr; this.vel[i3 + 2] *= dr;
      this.vel[i3 + 1] = this.vel[i3 + 1] * dr + this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
    }
  }
  this.alive = alive;
  if (alive > this.peakAlive) this.peakAlive = alive;
  var at = this.geo.attributes;
  at.position.needsUpdate = true; at.aColor.needsUpdate = true;
  at.aSize.needsUpdate = true; at.aShape.needsUpdate = true;
  at.aHeat.needsUpdate = true; at.aAlpha.needsUpdate = true;
};

/* ================= game layer ================= */
var pool = null, poolScene = null;
var managed = [];        // {e, getPos:fn->[x,y,z], baseRate} distance-gated emitters
var transients = [];     // {ems:[], until:seconds} portal emitters with a lifetime
var bosses = [];         // {group, mats:[], sparks:e, color:[r,g,b]}
var stats = { flames:0, motes:0, portals:0, bursts:0, hits:0, puffs:0, cracks:0, coneHid:0 };
var startT = performance.now() / 1000;

function nowS(){ return performance.now() / 1000; }
function mode(){
  try {
    var p = window.player;
    var m = p && p.settings && p.settings.effects;
    return (m === 'reduced' || m === 'off') ? m : 'full';
  } catch (e){ return 'full'; }
}
function hexRGB(hex){
  var c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
function playerPos(){
  try {
    if (typeof playerMesh !== 'undefined' && playerMesh && playerMesh.position) return playerMesh.position;
  } catch (e){}
  return null;
}
function ensurePool(){
  if (pool) return true;
  try {
    if (typeof scene === 'undefined' || !scene) return false;
    pool = new ParticlePool(4096);
    scene.add(pool.points);
    poolScene = scene;
    return true;
  } catch (e){ return false; }
}

/* ---- spawn helpers ---- */
function spawnFlame(p, pos, scale){
  var a = Math.random() * Math.PI * 2, r = Math.random() * 0.2 * scale;
  p.spawn({
    pos: [pos[0] + Math.cos(a) * r, pos[1], pos[2] + Math.sin(a) * r],
    vel: [(Math.random() - 0.5) * 0.1, (0.85 + Math.random() * 0.45) * scale, (Math.random() - 0.5) * 0.1],
    color: [1, 0.6, 0.15], size: (0.85 + Math.random() * 0.5) * scale, shape: 1,
    life: 0.6 + Math.random() * 0.4, alpha: 0.85, grow: -0.7 * scale
  });
}
function spawnMote(p, center, radius, color){
  var a = Math.random() * Math.PI * 2, r = Math.random() * radius;
  p.spawn({
    pos: [center[0] + Math.cos(a) * r, center[1] + Math.random() * 0.4, center[2] + Math.sin(a) * r],
    vel: [(Math.random() - 0.5) * 0.1, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 0.1],
    color: color, size: 0.22 + Math.random() * 0.3, shape: 0,
    life: 2.2 + Math.random() * 1.6, alpha: 0.7, drag: 0.2
  });
}
function burstAt(x, y, z, color, scale){
  if (!ensurePool() || mode() === 'off') return;
  var nSpark = Math.round(70 * scale), nMote = Math.round(50 * scale);
  if (mode() === 'reduced'){ nSpark = Math.round(nSpark / 2); nMote = Math.round(nMote / 2); }
  var center = [x, y, z], i, th, ph, sp;
  for (i = 0; i < nSpark; i++){
    th = Math.random() * Math.PI * 2; ph = Math.acos(2 * Math.random() - 1); sp = 0.9 + Math.random() * 1.3;
    pool.spawn({
      pos: center,
      vel: [sp * Math.sin(ph) * Math.cos(th), sp * Math.cos(ph) * 0.8 + 0.5, sp * Math.sin(ph) * Math.sin(th)],
      color: color, size: 0.3 + Math.random() * 0.35, shape: 2,
      life: 0.9 + Math.random() * 0.7, alpha: 1, gravity: -0.6, drag: 1.2
    });
  }
  for (i = 0; i < nMote; i++){
    var a2 = Math.random() * Math.PI * 2;
    pool.spawn({
      pos: [x + Math.cos(a2) * 0.4, y + (Math.random() - 0.5) * 0.6, z + Math.sin(a2) * 0.4],
      vel: [(Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 0.4],
      color: color, size: 0.2 + Math.random() * 0.25, shape: 0,
      life: 1.4 + Math.random() * 0.8, alpha: 0.8, drag: 0.8
    });
  }
  stats.bursts++;
}

/* ---- managed (distance-gated) emitters ---- */
function manage(e, getPos){
  var m = { e: e, getPos: getPos };
  managed.push(m);
  return m;
}
function flameEmitter(x, y, z, scale){
  var pos = [x, y, z];
  var e = pool.emitter({ rate: Math.round(40 * scale), pos: pos, spawn: function(p){ spawnFlame(p, pos, scale); } });
  manage(e, function(){ return pos; });
  stats.flames++;
  return e;
}
function moteEmitter(x, y, z, radius, color, rate){
  var center = [x, y, z];
  var e = pool.emitter({ rate: rate || 14, pos: center, spawn: function(p){ spawnMote(p, center, radius, color); } });
  manage(e, function(){ return center; });
  stats.motes++;
  return e;
}

/* ---- crack-glow (abominations / Project Unity) ---- */
var crackTex = null;
function makeCrackTexture(){
  if (crackTex) return crackTex;
  var cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  var ctx = cv.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
  function branch(x, y, ang, len, w, depth){
    if (depth <= 0 || len < 4) return;
    var nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    var n = 1 + (Math.random() * 2 | 0);
    for (var i = 0; i < n; i++)
      branch(nx, ny, ang + (Math.random() - 0.5) * 1.5, len * (0.45 + Math.random() * 0.3), Math.max(0.6, w * 0.62), depth - 1);
  }
  for (var s = 0; s < 7; s++)
    branch(40 + Math.random() * 176, 40 + Math.random() * 176, Math.random() * Math.PI * 2, 34 + Math.random() * 30, 3.2, 4);
  crackTex = new THREE.CanvasTexture(cv);
  crackTex.wrapS = crackTex.wrapT = THREE.RepeatWrapping;
  return crackTex;
}
function crackify(group, colorHex){
  if (!ensurePool() || !group) return;
  var tex = makeCrackTexture();
  var col = new THREE.Color(colorHex || 0xff5a26);
  var mats = [];
  group.traverse(function(o){
    if (!o.isMesh || o.isSprite) return;
    var ms = Array.isArray(o.material) ? o.material : [o.material];
    var out = ms.map(function(m){
      if (!m || !m.emissive || m.userData.fxCrack) return m;
      /* Only the dark body materials take the seams — skip the ember
         core / labels / the cracked-diamond marker itself. */
      if (!m.color || m.color.r + m.color.g + m.color.b > 0.55) return m;
      var cm = m.clone();
      cm.userData.fxCrack = true;
      cm.emissive = col.clone();
      cm.emissiveMap = tex;
      cm.emissiveIntensity = 0.9;
      mats.push(cm);
      return cm;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  if (!mats.length) return;
  var center = [group.position.x, group.position.y + 1.4, group.position.z];
  var rgb = [col.r, col.g, col.b];
  var sparks = pool.emitter({ rate: 7, pos: center, spawn: function(p){
    var a = Math.random() * Math.PI * 2;
    p.spawn({
      pos: [center[0] + Math.cos(a) * 0.55, center[1] + (Math.random() - 0.5) * 1.4, center[2] + Math.sin(a) * 0.55],
      vel: [Math.cos(a) * 0.5, 0.4 + Math.random() * 0.5, Math.sin(a) * 0.5],
      color: rgb, size: 0.16 + Math.random() * 0.2, shape: 2,
      life: 0.5 + Math.random() * 0.5, alpha: 0.9, gravity: -1.2
    });
  }});
  var boss = { group: group, mats: mats, sparks: sparks, phase: Math.random() * 6 };
  manage(sparks, function(){ return [group.position.x, group.position.y + 1.4, group.position.z]; });
  bosses.push(boss);
  stats.cracks++;
}

/* ---- flame cone replacement sweeps ---- */
var sweptArenas = {};
var hiddenCones = [];   // cone flames retired for sprites; restored if Effects = Off
function syncConeVisibility(){
  var off = mode() === 'off';
  for (var i = 0; i < hiddenCones.length; i++) hiddenCones[i].visible = off;
}
function sweepArenas(){
  (window.__arenaSpots || []).forEach(function(spot){
    if (!spot || !spot.group || spot.swapped !== true || sweptArenas[spot.id]) return;
    var found = [];
    spot.group.traverse(function(o){
      if (!o.isMesh || o.isSprite) return;
      var mn = o.material && o.material.name;
      if (mn === 'flameGlow' || mn === 'flameCore') found.push(o);
    });
    if (!found.length) return;
    sweptArenas[spot.id] = true;
    var v = new THREE.Vector3();
    found.forEach(function(o){
      o.getWorldPosition(v);
      o.visible = false;               // cone flame retired; sprites take over
      hiddenCones.push(o);
      stats.coneHid++;
      flameEmitter(v.x, v.y - 0.1, v.z, 1.3);
    });
  });
}
function sweepFireplaces(){
  var list = window.__fxFlames || [];
  for (var i = 0; i < list.length; i++){
    var f = list[i];
    if (f.done) continue;
    f.done = true;
    if (f.mesh){ f.mesh.visible = false; hiddenCones.push(f.mesh); stats.coneHid++; } // cone retired for sprites
    flameEmitter(f.x, f.y, f.z, f.scale || 0.65);
  }
}
function sweepSanctuaries(){
  (window.__sanctuarySpots || []).forEach(function(s){
    if (!s || s.__fxMotes || !s.group) return;
    var rid = s.regionId, attuned = false, colHex = 0xd9a441;
    try {
      var p = window.player;
      attuned = rid === 'crosshaven' ? true : !!(p && p.band && p.band[rid]);
      if (rid && rid !== 'crosshaven' && typeof regionById === 'function'){
        var r = regionById(rid);
        if (r && typeof KINARI !== 'undefined' && KINARI[r.kinari]) colHex = KINARI[r.kinari].color;
      }
    } catch (e){}
    if (!attuned) return;               // re-checked each sweep until attuned
    s.__fxMotes = true;
    var gp = s.group.position;
    moteEmitter(gp.x, gp.y + 2.6, gp.z, 1.6, hexRGB(colHex), 12);
  });
}
var FX_ACCENT = {greenhollow:0x4caf50, duskmire:0x8e6cc8, azure:0x2196c9, stonefall:0xb07a3c,
  stormvale:0xf2c230, embercrag:0xe4572e, skyridge:0x7fd4e8, frostmere:0xa8d8f0, crosshaven:0xd9a441};
function sweepWaypoints(){
  var list = window.__b4Waypoints || [];
  for (var i = 0; i < list.length; i++){
    var w = list[i];
    if (!w || w.__fxMotes) continue;
    var on = false;
    try { on = !!(window.player && player.batch4 && player.batch4.waypoints && player.batch4.waypoints[w.id]); } catch (e){}
    if (!on) continue;                  // re-checked each sweep until activated
    w.__fxMotes = true;
    var gy = 0;
    try { gy = (typeof groundY === 'function') ? groundY(w.x, w.z) : 0; } catch (e){}
    var acc = (typeof B4_ACCENT !== 'undefined' && B4_ACCENT[w.region || 'crosshaven']) || FX_ACCENT[w.region || 'crosshaven'] || 0x9adfff;
    moteEmitter(w.x, gy + 3.1, w.z, 1.1, hexRGB(acc), 10);
  }
}
function sweepWatchtowers(){
  var list = [];
  try { list = (typeof b6Buildings !== 'undefined' && b6Buildings) || []; } catch (e){}
  for (var i = 0; i < list.length; i++){
    var b = list[i];
    if (!b || b.kind !== 'watchtower' || b.__fxFlame) continue;
    b.__fxFlame = true;
    var gy = 0;
    try { gy = (typeof standY === 'function') ? standY(b.x, b.z) : (typeof groundY === 'function' ? groundY(b.x, b.z) : 0); } catch (e){}
    /* Beacon flame on the lookout gallery (the procedural tower in
       this base has no brazier mesh; the sprite flame IS the beacon). */
    flameEmitter(b.x, gy + 11.55, b.z, 0.9);
  }
}

/* ---- main tick ---- */
var lastT = 0, sweepT = 0;
function tick(t){
  requestAnimationFrame(tick);
  var dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016); lastT = t;
  if (!ensurePool()) return;
  var m = mode();
  pool.rateMul = m === 'reduced' ? 0.5 : 1;
  pool.points.visible = m !== 'off';
  if (m === 'off'){ syncConeVisibility(); return; }
  /* world rebuilt into a fresh scene? re-attach */
  try { if (typeof scene !== 'undefined' && scene && poolScene !== scene){ scene.add(pool.points); poolScene = scene; } } catch (e){}
  var pp = playerPos();
  var i, mg, pos, d;
  for (i = 0; i < managed.length; i++){
    mg = managed[i];
    if (!mg.e.active && mg.dead) continue;
    pos = mg.getPos();
    if (pp){ d = Math.hypot(pp.x - pos[0], pp.z - pos[2]); mg.e.active = d < 30; }
    else mg.e.active = true;
  }
  /* transient portal emitters expire */
  var now = nowS();
  for (i = transients.length - 1; i >= 0; i--){
    if (now > transients[i].until){
      transients[i].ems.forEach(function(e){ e.stop(); });
      transients.splice(i, 1);
    }
  }
  /* boss crack pulse + dead-boss cleanup */
  for (i = bosses.length - 1; i >= 0; i--){
    var b = bosses[i];
    if (!b.group.parent || (b.group.userData && b.group.userData.dead)){
      b.sparks.stop();
      bosses.splice(i, 1);
      continue;
    }
    var pulse = 1.05 + Math.sin(now * 2.4 + b.phase) * 0.35 + Math.sin(now * 13.7 + b.phase) * 0.1;
    b.mats.forEach(function(mt){ mt.emissiveIntensity = pulse; });
  }
  if (t - sweepT > 1000){
    sweepT = t;
    sweepArenas(); sweepFireplaces(); sweepSanctuaries(); sweepWaypoints(); sweepWatchtowers();
    syncConeVisibility();
  }
  pool.update(dt);
}
requestAnimationFrame(tick);

/* ================= public API (world.js / game.js hooks) ================= */
window.EoUEffects = {
  /* Portal opened (bond departure/arrival, sanctuary travel):
     swirl streaks orbit the ring + essence motes for its life. */
  portal: function(x, y, z, colorHex, dur){
    if (!ensurePool() || mode() === 'off') return;
    var center = [x, y, z], col = hexRGB(colorHex || 0xffe9a8);
    var swirl = pool.emitter({ rate: 55, pos: center, spawn: function(p){
      var a = Math.random() * Math.PI * 2;
      p.spawn({
        pos: [center[0] + Math.cos(a) * 1.12, center[1] + (Math.random() - 0.5) * 0.3, center[2] + Math.sin(a) * 1.12],
        vel: [0, 0.15 + Math.random() * 0.2, 0],
        color: col, size: 0.55 + Math.random() * 0.5, shape: 3,
        life: 1.6 + Math.random() * 0.9, alpha: 0.85,
        orbit: { center: center, radius: 1.12, angle: a, angVel: 2.6 + Math.random() * 1.4 }
      });
    }});
    var motes = pool.emitter({ rate: 14, pos: center, spawn: function(p){ spawnMote(p, center, 1.2, col); } });
    transients.push({ ems: [swirl, motes], until: nowS() + (dur || 1.6) });
    stats.portals++;
  },
  /* Bond sparkle burst; scale 1 = bond, ~1.5 = Resonance Shift. */
  burst: function(x, y, z, colorHex, scale){ burstAt(x, y, z, hexRGB(colorHex || 0xffd98a), scale || 1); },
  /* Combat hit sparks. */
  hit: function(x, y, z, colorHex){
    if (!ensurePool() || mode() === 'off') return;
    var col = hexRGB(colorHex || 0xb9a7ff), n = mode() === 'reduced' ? 7 : 14, i;
    for (i = 0; i < n; i++){
      var a = Math.random() * Math.PI * 2;
      pool.spawn({
        pos: [x, y, z],
        vel: [Math.cos(a) * (0.6 + Math.random()), 0.6 + Math.random() * 0.9, Math.sin(a) * (0.6 + Math.random())],
        color: col, size: 0.16 + Math.random() * 0.22, shape: 2,
        life: 0.4 + Math.random() * 0.35, alpha: 0.95, gravity: -1.6, drag: 0.6
      });
    }
    stats.hits++;
  },
  /* Gather puff (leaf/wood/stone tints chosen by the caller). */
  puff: function(x, y, z, colorHex){
    if (!ensurePool() || mode() === 'off') return;
    var col = hexRGB(colorHex || 0x9ab86a), n = mode() === 'reduced' ? 9 : 18, i;
    for (i = 0; i < n; i++){
      var a = Math.random() * Math.PI * 2, r = Math.random() * 0.5;
      pool.spawn({
        pos: [x + Math.cos(a) * r, y + Math.random() * 0.5, z + Math.sin(a) * r],
        vel: [(Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.5],
        color: col, size: 0.2 + Math.random() * 0.3, shape: 0,
        life: 0.8 + Math.random() * 0.6, alpha: 0.75, drag: 1.1
      });
    }
    stats.puffs++;
  },
  crackify: crackify,
  flame: function(x, y, z, scale){ if (ensurePool()) flameEmitter(x, y, z, scale || 1); },
  audit: function(){
    return {
      ready: !!pool, mode: mode(),
      alive: pool ? pool.alive : 0, peakAlive: pool ? pool.peakAlive : 0,
      emitters: pool ? pool.emitters.length : 0, managed: managed.length,
      bosses: bosses.length, stats: stats,
      drawCallsNote: 'pool is a single THREE.Points = 1 draw call'
    };
  }
};
window.__effectsAudit = window.EoUEffects.audit;
})();
