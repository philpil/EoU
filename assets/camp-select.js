/* ============================================================
   Echoes of Unity — campsite character select
   (V2.6.29 original; V2.6.47 full-screen layout, 10 slots,
   face-forward Kinari, phone plate rules, flash-fix merge)
   assets/camp-select.js (loaded last, after world.js et al.)

   The main menu's flat slot list becomes a small 3D campsite in
   the spirit of a Warband screen: every saved Explorer stands in
   an arc around a campfire, playing Idle, with their active
   Kinari companion beside them, a name plate overhead (name +
   Level + home region — all real save data), and a gold ring at
   the selected character's feet.

   This is a PRESENTATION change only. Saves, slots and flow are
   untouched: profiles are read through the existing readSlot(),
   selection mirrors the existing #charSlots cards both ways, and
   Enter World calls the existing continueJourney(slot) — the
   same function the Continue buttons have always called.
   Creation still goes through startCreation() (btnNewGame /
   requestNewJourney); deletes through the existing card buttons.

   Lifecycle mirrors the creation preview (initPreview3D): its
   own renderer/canvas/scene and an rAF loop that only runs
   while #menuScreen is active, so entering the world is
   unaffected. Perf: only the shown characters' idle mixers
   advance (via the existing animateHumanoid / updateKinariGait
   drivers), the pixel ratio follows the player's quality
   setting with the V2.6.26 caps, and the environment is
   low-poly primitives in the world's own materials.

   Campsite fixes (Phil, 2026-12-21): (1) the "tree in the camera"
   was the world-objects log-bench swap standing a bench on end in
   front of the camera — the camp logs now bake their lie-flat
   rotation into their geometry, and a clear-zone guard keeps tall
   dressing out of the camera corridor; (2) Explorers hold fixed
   arc spots and the CAMERA slides to centre the selected one —
   swipe, drag, arrow keys, card tap and canvas tap all funnel
   through campSelect() as before.
   ============================================================ */
(function(){
'use strict';
if(typeof THREE === 'undefined') return;

var cv = null, renderer = null, scene = null, camera = null, clock = null;
var animId = null, inited = false, failed = false;
var chars = [];              // one entry per occupied slot, in slot order
var hitProxies = [];
var selectedSlot = null, lastSig = '__none__', lastCentredSlot = null;
var lastPortraitPhone = null, lastPlateSlot = null;
var flameCones = [], fireLight = null, glow = null;
var embers = null, emberVel = null;
var selRing = null;
var CAM = { x:0, y:3.1, z:12.4, lx:0, ly:1.25, lz:-0.4 };
var camFrame = { y:CAM.y, z:CAM.z, ly:CAM.ly }; // reframed for narrow stages in frameForSize()
var _pv = new THREE.Vector3();

function el(id){ return document.getElementById(id); }
function menuActive(){ var m = el('menuScreen'); return !!(m && m.classList.contains('active')); }
function quality(){ try { return (typeof b2Settings === 'function' && b2Settings().quality) || 'balanced'; } catch(e){ return 'balanced'; } }
function campPixelRatio(){
  var q = quality(), narrow = (typeof innerWidth !== 'undefined' && innerWidth < 700);
  if(q === 'performance') return 1;
  if(q === 'quality') return Math.min(window.devicePixelRatio || 1, 2);
  return Math.min(window.devicePixelRatio || 1, narrow ? 1.6 : 1.75); // V2.6.26 P5 caps
}

/* ---------- save reading (existing data, unchanged) ---------- */
function slotDraftOf(sv){
  var d = sv.draft || {};
  return {
    gender: (d.gender === 'girl' || d.gender === 'boy') ? d.gender
          : ((d.hairStyle === 'long' || d.hairStyle === 'ponytail') ? 'girl' : 'boy'), // same backfill as continueJourney
    homeRegion: d.homeRegion, body: d.body || 'standard', face: d.face || 'bright',
    accessory: d.accessory || 'pendant', skin: d.skin, hairColor: d.hairColor,
    hairStyle: d.hairStyle, tunic: d.tunic,
    height: (typeof d.height === 'number' ? d.height : 1),
    build: (typeof d.build === 'number' ? d.build : 1)
  };
}
function slotTunicHex(sv, d){
  try {
    if(sv.player && sv.player.equipment && typeof equipmentDef === 'function'){
      var t = equipmentDef(sv.player.equipment.top);
      if(t && t.color != null) return t.color;
    }
  } catch(e){}
  return new THREE.Color(d.tunic).getHex();
}
function slotOptsOf(sv, d){
  /* hideStandinUntilReady (V2.6.45 flash fix, merged in V2.6.47): the
     campsite is a display screen — never flash the procedural stand-in
     before the real Meshy explorer model lands; the character simply
     appears when its model is ready (and the stand-in still shows if
     the model genuinely fails to load). */
  var o = { face:d.face, height:d.height, build:d.build, gender:d.gender, player:true, hideStandinUntilReady:true };
  try {
    if(sv.player && sv.player.equipment && typeof equipmentDef === 'function'){
      var tr = equipmentDef(sv.player.equipment.trousers),
          bo = equipmentDef(sv.player.equipment.boots),
          gl = equipmentDef(sv.player.equipment.gloves);
      if(tr && tr.color != null) o.trouserColor = tr.color;
      if(bo && bo.color != null) o.bootColor = bo.color;
      if(gl && gl.color != null) o.gloveColor = gl.color;
    }
  } catch(e){}
  return o;
}
function activeInstanceOf(sv){
  try {
    var coll = (sv.player && sv.player.collection) || [], act = null;
    coll.forEach(function(inst){ if(inst && inst.id === sv.player.activeKinariId) act = inst; });
    if(act && typeof KINARI !== 'undefined' && KINARI[act.species]) return act;
  } catch(e){}
  return null;
}
function readProfiles(){
  var out = [];
  if(typeof readSlot !== 'function' || typeof SLOT_COUNT === 'undefined') return out;
  for(var i = 1; i <= SLOT_COUNT; i++){
    var sv = readSlot(i);
    if(sv) out.push({ slot:i, sv:sv });
  }
  return out;
}
function defaultSlot(profiles){
  try {
    var last = (typeof slotMeta === 'function') ? slotMeta().lastSlot : null;
    for(var i = 0; i < profiles.length; i++) if(profiles[i].slot === last) return last;
  } catch(e){}
  return profiles.length ? profiles[0].slot : null;
}
function charBySlot(slot){
  for(var i = 0; i < chars.length; i++) if(chars[i].slot === slot) return chars[i];
  return null;
}
function faceAngle(x, z){ return Math.atan2(CAM.x - x, CAM.z - z); }

/* ---------- scene dressing ---------- */
function skyTexture(){
  var c = document.createElement('canvas'); c.width = 16; c.height = 256;
  var g = c.getContext('2d');
  var gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#6ea8dc'); gr.addColorStop(.38, '#a5d2f0');
  gr.addColorStop(.62, '#dceefb'); gr.addColorStop(.8, '#f6e8c4');
  gr.addColorStop(1, '#eecf92');
  g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  var t = new THREE.CanvasTexture(c);
  if('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function glowTexture(){
  var c = document.createElement('canvas'); c.width = c.height = 128;
  var g = c.getContext('2d');
  var gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,190,90,.85)'); gr.addColorStop(.4, 'rgba(255,150,50,.38)');
  gr.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  var t = new THREE.CanvasTexture(c);
  if('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function campTree(s){
  var g = new THREE.Group();
  var trunk = new THREE.Mesh(new THREE.CylinderGeometry(.17, .3, 2.1, 7),
    ART.std(0x6e4c2e, { rough:.95, map:ART.barkTex }));
  trunk.position.y = 1.05; trunk.castShadow = true; g.add(trunk);
  var mats = [0x2f6b35, 0x3a7d3f, 0x2a5c46];
  [[0, 3.1, 0, 1.5], [.8, 2.6, .3, 1.05], [-.75, 2.7, -.25, 1.0]].forEach(function(b, j){
    var c = new THREE.Mesh(new THREE.IcosahedronGeometry(b[3], 1),
      ART.std(mats[j % 3], { rough:.92, map:ART.leafTex, flat:true }));
    c.position.set(b[0], b[1], b[2]); c.castShadow = true; g.add(c);
  });
  g.scale.setScalar(s);
  return g;
}
function inCamCorridor(x, z){
  /* Camera clear-zone (Phil, 2026-12-21): nothing tall may stand in
     the strip between the camp camera and the character arc. The
     camera sits on the centre line at z 8.9..12.4 and slides along
     x to centre each Explorer (arc spots span |x| <= ~5.3), so the
     strip |x| < 7, 1.2 < z < 13 covers every camera position and
     every camera-to-character sightline. All current placements
     already respect it — the guard keeps it that way. */
  return Math.abs(x) < 7 && z > 1.2 && z < 13;
}
function buildEnvironment(){
  var ground = new THREE.Mesh(new THREE.CircleGeometry(17, 40),
    new THREE.MeshLambertMaterial({ color:0x6f9e52 }));
  ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
  var dirt = new THREE.Mesh(new THREE.CircleGeometry(3.6, 28),
    new THREE.MeshLambertMaterial({ color:0x8a6f4d }));
  dirt.rotation.x = -Math.PI/2; dirt.position.y = .012; dirt.receiveShadow = true; scene.add(dirt);
  var ash = new THREE.Mesh(new THREE.CircleGeometry(1.15, 20),
    new THREE.MeshLambertMaterial({ color:0x5a4a3a }));
  ash.rotation.x = -Math.PI/2; ash.position.y = .024; ash.receiveShadow = true; scene.add(ash);

  // backdrop forest edge — one instanced draw
  var edge = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 5.2, 7),
    new THREE.MeshLambertMaterial({ color:0x3c6b4f }), 16);
  var m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  for(var i = 0; i < 16; i++){
    var a = (i / 16) * Math.PI * 2 + .19, r = 21 + (i % 3) * 1.7;
    p4.set(Math.sin(a) * r, 2.2, Math.cos(a) * r - 4);
    var sc = .85 + ((i * 37) % 10) / 16;
    s4.set(sc, sc * (1 + ((i * 13) % 5) / 9), sc);
    m4.compose(p4, q4, s4); edge.setMatrixAt(i, m4);
  }
  scene.add(edge);

  // trees / rocks / bushes in the world's own idiom
  [[-9, -6, 1.25], [-6, -9.5, 1.45], [0, -11.5, 1.3], [6, -10, 1.5], [9.5, -5.5, 1.15],
   [-11.5, -1, 1.35], [11.5, -.5, 1.2], [-8.5, 2.8, .95], [9, 3, .9]].forEach(function(t){
    if(inCamCorridor(t[0], t[1])) return; // never in the camera's way
    var tr = campTree(t[2]); tr.position.set(t[0], 0, t[1]);
    tr.rotation.y = t[0] * 1.7; scene.add(tr);
  });
  var rockM = ART.stoneMat(0x9c9081, .95);
  [[-4.6, -3.6, .8], [5.4, -3, .65], [-7.2, 3.6, 1.0], [7.6, 4.6, .8], [3.9, -6.4, .55]].forEach(function(r){
    if(inCamCorridor(r[0], r[1])) return; // never in the camera's way
    var rk = new THREE.Mesh(new THREE.DodecahedronGeometry(.95), rockM);
    rk.position.set(r[0], .34 * r[2], r[1]); rk.scale.set(r[2], r[2] * .68, r[2]);
    rk.rotation.set(r[0], r[1] * 2.1, .4); rk.castShadow = true; rk.receiveShadow = true; scene.add(rk);
  });
  [[-3.3, -5.6], [4.5, -5.4], [-6.6, -3.2], [6.9, -3.6]].forEach(function(b, j){
    var bu = new THREE.Mesh(new THREE.IcosahedronGeometry(.85, 1),
      ART.std(j % 2 ? 0x3a7d3f : 0x2f6b35, { rough:.92, map:ART.leafTex, flat:true }));
    bu.position.set(b[0], .42, b[1]); bu.scale.set(1.15, .62, 1); bu.castShadow = true; scene.add(bu);
  });

  // grass tufts — two instanced draws
  var tuftGeo = new THREE.ConeGeometry(.085, .46, 5);
  [0, 1].forEach(function(which){
    var tm = new THREE.MeshLambertMaterial({ color: which ? 0x86bd62 : 0x55803d });
    var n = 46, inst = new THREE.InstancedMesh(tuftGeo, tm, n);
    for(var i = 0; i < n; i++){
      var a = ((i * 97 + which * 53) % 360) * Math.PI / 180;
      var r = 2.6 + ((i * 61 + which * 29) % 100) / 100 * 10.6;
      p4.set(Math.sin(a) * r, .2, Math.cos(a) * r - .6);
      var s5 = .8 + ((i * 31) % 10) / 14;
      s4.set(s5, s5, s5);
      q4.setFromEuler(new THREE.Euler(((i * 17) % 10 - 5) * .02, i, ((i * 23) % 10 - 5) * .02));
      m4.compose(p4, q4, s4); inst.setMatrixAt(i, m4);
    }
    scene.add(inst);
  });

  // log seating around the fire + two stumps
  var barkM = ART.std(0x6e4c2e, { rough:.95, map:ART.barkTex });
  [[2.95, 2.25, -.5], [-2.95, 2.25, .5], [0, 3.55, 0]].forEach(function(L){
    /* The lie-flat rotation is baked into the GEOMETRY, not the mesh
       (Phil's tree-in-the-camera bug, 2026-12-21): the world-objects
       swap copies the mesh's quaternion onto its replacement, so a
       z-rotated log mesh made the swapped-in bench stand on end — a
       ~9 m plank wall right in front of the camp camera. With the
       rotation in the geometry the mesh carries yaw only, and the
       replacement lies flat exactly where the log lies. */
    var logGeo = new THREE.CylinderGeometry(.21, .21, 2.3, 9);
    logGeo.rotateZ(Math.PI/2);
    var log = new THREE.Mesh(logGeo, barkM);
    log.rotation.y = L[2];
    log.position.set(L[0], .21, L[1]); log.castShadow = true; log.receiveShadow = true; log.userData.woType='log-bench'; (window.__woSpots=window.__woSpots||[]).push(log); scene.add(log);
  });
  [[4.6, .8], [-4.7, .4]].forEach(function(st){
    var stump = new THREE.Mesh(new THREE.CylinderGeometry(.27, .31, .52, 9), barkM);
    stump.position.set(st[0], .26, st[1]); stump.castShadow = true; stump.userData.woType='log-bench'; (window.__woSpots=window.__woSpots||[]).push(stump); scene.add(stump);
  });

  buildFire();

  selRing = new THREE.Mesh(new THREE.RingGeometry(.6, .79, 40),
    new THREE.MeshBasicMaterial({ color:0xf2c96b, transparent:true, opacity:.85, side:THREE.DoubleSide, depthWrite:false }));
  selRing.rotation.x = -Math.PI/2; selRing.position.y = .04; selRing.visible = false;
  scene.add(selRing);
}
function buildFire(){
  var g = new THREE.Group(); g.userData.woType='campfire'; (window.__woSpots=window.__woSpots||[]).push(g);
  var stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.17),
    ART.stoneMat(0x8d8272, .95), 11);
  var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
      p = new THREE.Vector3(), s = new THREE.Vector3(1, .72, 1);
  for(var i = 0; i < 11; i++){
    var a = i / 11 * Math.PI * 2;
    p.set(Math.cos(a) * .8, .07, Math.sin(a) * .8);
    e.set(i * 1.31, a, i * .73); q.setFromEuler(e);
    m4.compose(p, q, s); stones.setMatrixAt(i, m4);
  }
  stones.castShadow = true; g.add(stones);

  // crossed logs under the flame
  var logM = ART.std(0x503a24, { rough:.95, map:ART.barkTex });
  [[.42, .2], [-.38, 1.15], [.05, 2.2]].forEach(function(L){
    var log = new THREE.Mesh(new THREE.CylinderGeometry(.085, .095, 1.15, 7), logM);
    log.rotation.z = Math.PI/2 - .18; log.rotation.y = L[1];
    log.position.set(L[0] * .3, .16, L[0] * .2);
    log.castShadow = true; g.add(log);
  });
  // charred teepee sticks
  for(var ti = 0; ti < 4; ti++){
    var ta = ti / 4 * Math.PI * 2 + .4;
    var stick = new THREE.Mesh(new THREE.CylinderGeometry(.028, .04, 1.05, 6), logM);
    stick.position.set(Math.cos(ta) * .2, .48, Math.sin(ta) * .2);
    stick.rotation.set(Math.sin(ta) * .5, 0, -Math.cos(ta) * .5);
    g.add(stick);
  }
  // flame: three nested unlit cones, flicker-scaled in the tick
  flameCones = [];
  [[.34, 1.02, 0xff7a26, .95], [.23, .76, 0xffab2e, .97], [.13, .5, 0xffe9a3, 1]].forEach(function(F, i){
    var cone = new THREE.Mesh(new THREE.ConeGeometry(F[0], F[1], 10),
      new THREE.MeshBasicMaterial({ color:F[2], transparent:true, opacity:F[3] }));
    cone.position.y = .18 + F[1] / 2;
    cone.userData.phase = i * 2.4;
    flameCones.push(cone); cone.userData.woKeep=true; g.add(cone);
  });
  // warm glow sprite + point light
  glow = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTexture(), transparent:true,
    opacity:.55, depthWrite:false, blending:THREE.AdditiveBlending }));
  glow.scale.set(3.4, 2.6, 1); glow.position.y = .85; glow.userData.woKeep=true; g.add(glow);
  fireLight = new THREE.PointLight(0xff9a3c, 1.5, 13, 2);
  fireLight.position.set(0, 1.05, 0); fireLight.userData.woKeep=true; g.add(fireLight);
  // embers: one Points draw, rising and resetting
  var N = 26, pos = new Float32Array(N * 3);
  emberVel = new Float32Array(N);
  for(var ei = 0; ei < N; ei++){
    pos[ei * 3] = (Math.sin(ei * 39.7) * .32);
    pos[ei * 3 + 1] = .3 + ((ei * 29) % 100) / 100 * 2;
    pos[ei * 3 + 2] = (Math.cos(ei * 51.3) * .32);
    emberVel[ei] = .45 + ((ei * 17) % 100) / 100 * .5;
  }
  var eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  embers = new THREE.Points(eg, new THREE.PointsMaterial({ color:0xffc46b, size:.07,
    transparent:true, opacity:.9, depthWrite:false }));
  embers.userData.woKeep=true; g.add(embers);
  scene.add(g);
}

/* ---------- characters ---------- */
/* Camp arc (V2.6.47, Phil's 10-slot spec; arrangement revised
   2026-12-21 at Phil's request): up to 10 Explorers stand around
   the fire on a single arc that widens and steps back as the
   headcount grows. Every Explorer holds a FIXED spot, assigned in
   slot order and spread symmetrically about the centre — selecting
   someone never moves anyone. Instead the CAMERA slides along to
   centre the selected Explorer (see slideCamTo / campSelect).
   layoutCamp() assigns TARGET positions/rotations and the tick
   eases everyone toward them, so a changed roster (a character
   created or deleted) still glides into its new arrangement
   instead of rebuilding the scene. */
function arcSpots(n){
  var step = n <= 2 ? .62 : n === 3 ? .95 : n === 4 ? .62 : n === 5 ? .55
           : n === 6 ? .48 : n === 7 ? .43 : n === 8 ? .39 : n === 9 ? .36 : .33;
  if(n > 2) step = Math.min(step, 2.5 / (n - 1)); // outermost |angle| stays <= 1.25 — beside the fire, never past it
  var R = 4.35 + Math.max(0, n - 4) * .2;
  var out = [];
  for(var i = 0; i < n; i++) out.push({ a:(i - (n - 1) / 2) * step, R:R });
  return out;
}
function kinSpotFor(x, z){
  var inw = Math.hypot(x, z) || 1;
  return { x: x - (x / inw) * .55 - (z / inw) * .95, z: z - (z / inw) * .55 + (x / inw) * .95 };
}
function angDelta(a, b){
  var d = (b - a) % (Math.PI * 2);
  if(d > Math.PI) d -= Math.PI * 2;
  if(d < -Math.PI) d += Math.PI * 2;
  return d;
}
var layoutStart = 0;
function layoutNow(){ return (typeof performance !== 'undefined' ? performance.now() : Date.now()); }
/* Camera slide (Phil, 2026-12-21): the camera's x eases toward the
   selected Explorer's spot over 850 ms of wall-clock time — the
   same ease as the camp layout glide — so selection changes pan
   the view smoothly along the arc instead of rearranging it. */
var camSlide = { from:0, to:0, start:0 };
function camXAt(now){
  var p = Math.min(1, (now - camSlide.start) / 850);
  var e = 1 - Math.pow(1 - p, 3);
  return camSlide.from + (camSlide.to - camSlide.from) * e;
}
function slideCamTo(x, snap){
  camSlide.from = snap ? x : camXAt(layoutNow());
  camSlide.to = x;
  camSlide.start = layoutNow() - (snap ? 850 : 0);
}
function layoutCamp(){
  if(!chars.length) return;
  var n = chars.length, spots = arcSpots(n);
  chars.forEach(function(c, i){
    var s = spots[Math.min(i, spots.length - 1)];
    c.tx = Math.sin(s.a) * s.R; c.tz = -Math.cos(s.a) * s.R + .35;
    /* Explorers face straight down +Z, toward the camera line: the
       camera slides to centre each Explorer in turn, so facing the
       viewer means facing +Z from every spot (the value the centre
       spot has always had). */
    c.tRotY = 0;
    if(c.kinari){
      var ks = kinSpotFor(c.tx, c.tz);
      c.kinTX = ks.x; c.kinTZ = ks.z;
      /* Kinari rigs face +X, humanoids +Z — the −90° offset turns camp
         companions to face the viewer instead of standing in profile
         (Phil, 2026-12-18; same contract for every camp companion). */
      c.kinTRotY = -Math.PI / 2;
    }
  });
  /* The glide is wall-clock based (850 ms ease-out), so it completes
     in real time even where frames are slow: record where everyone
     currently stands and let the tick interpolate from there. */
  layoutStart = layoutNow();
  chars.forEach(function(c){
    c.fx = c.group.position.x; c.fz = c.group.position.z; c.fRotY = c.group.rotation.y;
    if(c.kinari){ c.kinFx = c.kinari.position.x; c.kinFz = c.kinari.position.z; c.kinFRotY = c.kinari.rotation.y; }
  });
}
function snapCampLayout(){
  chars.forEach(function(c){
    if(c.tx === undefined) return;
    c.group.position.set(c.tx, 0, c.tz);
    c.group.rotation.y = c.tRotY;
    c.x = c.tx; c.z = c.tz;
    c.fx = c.tx; c.fz = c.tz; c.fRotY = c.tRotY;
    if(c.proxy) c.proxy.position.set(c.tx, 1.15, c.tz);
    if(c.kinari){
      c.kinari.position.set(c.kinTX, 0, c.kinTZ);
      c.kinari.rotation.y = c.kinTRotY;
      c.kinX = c.kinTX; c.kinZ = c.kinTZ;
      c.kinFx = c.kinTX; c.kinFz = c.kinTZ; c.kinFRotY = c.kinTRotY;
    }
  });
  layoutStart = layoutNow() - 1000; // glide already complete
  var selC = charBySlot(selectedSlot);
  slideCamTo(selC ? selC.tx : 0, true); // camera starts centred on the selected Explorer — no glide on load
}
function disposeGroup(root){
  if(typeof _disposeGroup === 'function'){ _disposeGroup(root); return; }
  root.traverse(function(o){
    if(o.isMesh){
      if(o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
      if(o.material && o.material.dispose && !(o.material.userData && o.material.userData.shared)) o.material.dispose();
    }
  });
}
function clearChars(){
  chars.forEach(function(c){
    scene.remove(c.group); disposeGroup(c.group);
    if(c.kinari){ scene.remove(c.kinari); disposeGroup(c.kinari); }
    if(c.proxy) scene.remove(c.proxy);
  });
  chars = []; hitProxies = [];
  var pl = el('campPlates'); if(pl) pl.innerHTML = '';
}
function buildChars(force){
  var profiles = readProfiles();
  var sig = profiles.map(function(p){
    var act = activeInstanceOf(p.sv);
    return p.slot + ':' + p.sv.player.name + ':' + (p.sv.player.level || 1) + ':' + (act ? act.species : '');
  }).join('|');
  if(!force && sig === lastSig){ updateSelUI(); return; }
  lastSig = sig;
  clearChars();
  profiles.forEach(function(p, idx){
    var sv = p.sv, d = slotDraftOf(sv);
    var x = 0, z = -4; // provisional — layoutCamp() assigns the real spot below
    var grp = null;
    try {
      grp = humanoid(new THREE.Color(d.skin).getHex(), slotTunicHex(sv, d),
        new THREE.Color(d.hairColor).getHex(), d.hairStyle, d.body, d.accessory, slotOptsOf(sv, d));
    } catch(e){ grp = null; }
    if(!grp) return;
    grp.position.set(x, 0, z);
    grp.rotation.y = faceAngle(x, z);
    scene.add(grp);
    try { if(typeof enableShadows === 'function') enableShadows(grp); } catch(e){}
    var bb = new THREE.Box3().setFromObject(grp);
    var regionName = '';
    try { regionName = regionById(d.homeRegion).name; } catch(e){}
    var plate = document.createElement('div');
    plate.className = 'camp-plate';
    plate.innerHTML = '<b>' + escHtml(sv.player.name) + '</b><span>Level ' + (sv.player.level || 1) +
      (regionName ? ' · ' + escHtml(regionName) : '') + '</span>';
    el('campPlates').appendChild(plate);
    var entry = { slot:p.slot, name:sv.player.name, group:grp, kinari:null,
      plateEl:plate, kinPlateEl:null, x:x, z:z, plateY:(isFinite(bb.max.y) ? bb.max.y : 2.05) + .3,
      kinX:0, kinZ:0, kinPlateY:1.2, seed:2.3 + idx * 1.7, proxy:null };
    // active Kinari companion beside its Explorer, fire-side
    var act = activeInstanceOf(sv);
    if(act && typeof makeKinariMesh === 'function'){
      try {
        var kin = makeKinariMesh(KINARI[act.species]);
        var ks0 = kinSpotFor(x, z), kx = ks0.x, kz = ks0.z;
        kin.position.set(kx, 0, kz);
        kin.rotation.y = faceAngle(kx, kz) - Math.PI / 2; // face the viewer, not profile (see layoutCamp)
        scene.add(kin);
        try { if(typeof enableShadows === 'function') enableShadows(kin); } catch(e){}
        var kb = new THREE.Box3().setFromObject(kin);
        var kplate = document.createElement('div');
        kplate.className = 'camp-plate kin';
        kplate.innerHTML = '<b>' + escHtml(KINARI[act.species].name) + '</b><span>Bond Lv ' + (act.bondLevel || 1) + '</span>';
        el('campPlates').appendChild(kplate);
        entry.kinari = kin; entry.kinPlateEl = kplate;
        entry.kinX = kx; entry.kinZ = kz;
        entry.kinPlateY = (isFinite(kb.max.y) ? kb.max.y : 1) + .22;
      } catch(e){ /* companion is a bonus — never break the select screen over it */ }
    }
    // invisible tap proxy (colour-write off, still raycastable)
    var proxy = new THREE.Mesh(new THREE.CylinderGeometry(.58, .58, 2.3, 8),
      new THREE.MeshBasicMaterial({ colorWrite:false, depthWrite:false, transparent:true }));
    proxy.position.set(x, 1.15, z);
    proxy.userData.slot = p.slot;
    scene.add(proxy); hitProxies.push(proxy);
    entry.proxy = proxy;
    chars.push(entry);
  });
  if(!charBySlot(selectedSlot)) selectedSlot = defaultSlot(profiles);
  layoutCamp();
  snapCampLayout();
  measurePlates();
  updateSelUI();
}

/* ---------- selection ---------- */
function campSelect(slot){
  if(typeof readSlot !== 'function' || !readSlot(slot)) return;
  selectedSlot = slot;
  /* The Explorers stay at their fixed spots (Phil, 2026-12-21) —
     the CAMERA slides along to centre the newly selected one. */
  var c = charBySlot(slot);
  if(c) slideCamTo(c.tx !== undefined ? c.tx : c.x, false);
  updateSelUI();
}
function stepSelection(dir){
  if(chars.length < 2 || selectedSlot == null) return;
  var idx = -1;
  for(var i = 0; i < chars.length; i++) if(chars[i].slot === selectedSlot){ idx = i; break; }
  if(idx < 0) return;
  var nidx = idx + dir;
  if(nidx < 0 || nidx >= chars.length) return; // clamp at the ends — no wrap-around
  campSelect(chars[nidx].slot);
}
function updateSelUI(){
  document.querySelectorAll('#charSlots .char-slot').forEach(function(card){
    var n = parseInt(card.getAttribute('data-slot-card'), 10);
    card.classList.toggle('sel', n === selectedSlot);
  });
  chars.forEach(function(c){ c.plateEl.classList.toggle('sel', c.slot === selectedSlot); });
  var sel = charBySlot(selectedSlot);
  // keep the selected card in view in the scrollable Explorers list/strip
  if(sel && sel.slot !== lastCentredSlot){
    lastCentredSlot = sel.slot;
    var card = document.querySelector('#charSlots .char-slot[data-slot-card="' + sel.slot + '"]');
    if(card && card.scrollIntoView){
      try { card.scrollIntoView({ behavior:'smooth', block:'nearest', inline:'center' }); } catch(e){}
    }
  }
  if(selRing) selRing.visible = !!sel;
  var b = el('btnCampEnter');
  if(b){
    if(sel){ b.disabled = false; b.textContent = 'Enter World — ' + sel.name; }
    else { b.disabled = true; b.textContent = 'Enter World'; }
  }
  var has = chars.length > 0;
  var em = el('campEmpty'); if(em) em.hidden = has;
  var hint = el('campHint'); if(hint) hint.style.visibility = has ? 'visible' : 'hidden';
}
function campSyncCards(){
  document.querySelectorAll('#charSlots .char-slot').forEach(function(card){
    var n = parseInt(card.getAttribute('data-slot-card'), 10);
    if(typeof readSlot === 'function' && readSlot(n)){
      card.classList.add('camp-pick');
      if(!card.__campWired){
        card.__campWired = true;
        card.addEventListener('click', function(e){
          if(e.target.closest('button')) return; // the card's own buttons keep their handlers
          campSelect(n);
        });
      }
    }
  });
  measurePlates();
  updateSelUI();
}

/* ---------- renderer / loop ---------- */
function init(){
  cv = el('camp3d');
  if(!cv) { failed = true; return; }
  renderer = new THREE.WebGLRenderer({ canvas:cv, antialias:true });
  renderer.setPixelRatio(campPixelRatio());
  if('toneMapping' in renderer){ renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2; }
  renderer.shadowMap.enabled = quality() !== 'performance';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xd7e6da, 20, 48);
  camera = new THREE.PerspectiveCamera(40, 1.6, .1, 120);
  camera.position.set(CAM.x, CAM.y, CAM.z);
  camera.lookAt(CAM.lx, CAM.ly, CAM.lz);
  if(window.Sculpt && Sculpt.envLighting){ try { Sculpt.envLighting(renderer, scene); } catch(e){} }
  scene.add(new THREE.HemisphereLight(0xf2f8ff, 0x8a9a6a, 1.1));
  var sun = new THREE.DirectionalLight(0xffe3b3, 1.25);
  sun.position.set(6, 10, 7);
  sun.castShadow = renderer.shadowMap.enabled;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -11; sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 11; sun.shadow.camera.bottom = -11;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 32;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0xffe9c4, .3));
  buildEnvironment();
  clock = new THREE.Clock();
  inited = true;
  buildChars(true);
  attachPicking();
  resize();
}
function frameForSize(){
  // V2.6.47: the stage is the full viewport. On a portrait phone it
  // is only ~360 CSS px wide: at the desktop framing the Explorers
  // shrink to figurines and their HTML name plates collide. Move
  // the camera in on narrow stages so the arc spreads across the
  // frame and the plates separate.
  var st = el('campStage');
  var w = (st && st.clientWidth) || 800;
  if(w < 430){ camFrame.y = 3.5; camFrame.z = 8.9; camFrame.ly = 1.08; }
  else if(w < 620){ camFrame.y = 3.3; camFrame.z = 10.4; camFrame.ly = 1.16; }
  else { camFrame.y = CAM.y; camFrame.z = CAM.z; camFrame.ly = CAM.ly; }
}
function resize(){
  if(!renderer || !camera) return;
  var st = el('campStage');
  var w = (st && st.clientWidth) || 640, h = (st && st.clientHeight) || 400;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  frameForSize();
}
function attachPicking(){
  var downX = 0, downY = 0;
  /* The stylesheet gives the canvas touch-action:manipulation, which
     lets the browser claim horizontal drags as scroll gestures —
     claim the gestures for the camp instead so swipes land here. */
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', function(e){ downX = e.clientX; downY = e.clientY; });
  cv.addEventListener('pointerup', function(e){
    var dx = e.clientX - downX, dy = e.clientY - downY;
    /* Swipe / drag between Explorers (Phil, 2026-12-21): a firm
       horizontal swipe — touch, or a mouse drag on desktop — steps
       to the neighbouring Explorer and the camera slides to them.
       Checked before the tap test so a swipe that starts on a
       character never also selects by tap. */
    if(chars.length >= 2 && Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2){
      stepSelection(dx < 0 ? 1 : -1);
      return;
    }
    if(Math.hypot(dx, dy) > 7) return;
    var r = cv.getBoundingClientRect();
    if(!r.width || !r.height) return;
    var nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    var ny = -((e.clientY - r.top) / r.height) * 2 + 1;
    var rc = new THREE.Raycaster();
    rc.setFromCamera({ x:nx, y:ny }, camera);
    var hits = rc.intersectObjects(hitProxies, false);
    if(hits.length) campSelect(hits[0].object.userData.slot);
  });
}
function placePlate(elm, x3, y3, z3, w, h, plateW){
  _pv.set(x3, y3, z3).project(camera);
  var px = (_pv.x * .5 + .5) * w, py = (-_pv.y * .5 + .5) * h;
  var hw = (plateW || 90) / 2;
  px = Math.max(hw + 3, Math.min(w - hw - 3, px)); // never spill past the stage edge
  elm.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px) translate(-50%,-100%)';
}
function measurePlates(){
  chars.forEach(function(c){
    if(c.plateEl.offsetWidth) c.plateW = c.plateEl.offsetWidth;
    if(c.kinPlateEl && c.kinPlateEl.offsetWidth) c.kinPlateW = c.kinPlateEl.offsetWidth;
  });
}
function updatePlates(){
  var w = cv.clientWidth, h = cv.clientHeight;
  if(!w || !h) return;
  /* Phone portrait (V2.6.47, Phil's declutter): ONLY the selected
     Explorer's plate and their Kinari's plate show — the other
     Explorers are off-frame in portrait, so their plates were pure
     noise and could overlap the selected one. Desktop (and landscape)
     keeps a plate for every visible Explorer. */
  var portraitPhone = w < 620 && h > w;
  if(portraitPhone !== lastPortraitPhone || selectedSlot !== lastPlateSlot){
    lastPortraitPhone = portraitPhone; lastPlateSlot = selectedSlot;
    chars.forEach(function(c){
      var show = !portraitPhone || c.slot === selectedSlot;
      c.plateEl.style.display = show ? '' : 'none';
      if(c.kinPlateEl) c.kinPlateEl.style.display = show ? '' : 'none';
    });
  }
  chars.forEach(function(c){
    placePlate(c.plateEl, c.x, c.plateY, c.z, w, h, c.plateW);
    if(c.kinPlateEl) placePlate(c.kinPlateEl, c.kinX, c.kinPlateY, c.kinZ, w, h, c.kinPlateW);
  });
}
function tick(){
  animId = requestAnimationFrame(tick);
  if(!menuActive()){ animId = null; return; }
  var dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  var rm = false;
  try { rm = !!(typeof b2Settings === 'function' && b2Settings().reduceMotion); } catch(e){}
  var camX = camXAt(layoutNow());
  camera.position.set(camX + (rm ? 0 : Math.sin(t * .1) * .35),
                      camFrame.y + (rm ? 0 : Math.sin(t * .073) * .07), camFrame.z);
  camera.lookAt(camX, camFrame.ly, CAM.lz);
  for(var i = 0; i < chars.length; i++){
    var c = chars[i];
    if(c.tx !== undefined){
      // glide toward the layout target over 850 ms of wall-clock time
      // (selection changes rearrange the camp, V2.6.47)
      var p5 = Math.min(1, (layoutNow() - layoutStart) / 850);
      var e5 = 1 - Math.pow(1 - p5, 3), gp = c.group.position;
      gp.x = c.fx + (c.tx - c.fx) * e5; gp.z = c.fz + (c.tz - c.fz) * e5;
      c.group.rotation.y = c.fRotY + angDelta(c.fRotY, c.tRotY) * e5;
      c.x = gp.x; c.z = gp.z;
      if(c.proxy){ c.proxy.position.x = gp.x; c.proxy.position.z = gp.z; }
      if(c.kinari){
        var kp = c.kinari.position;
        kp.x = c.kinFx + (c.kinTX - c.kinFx) * e5; kp.z = c.kinFz + (c.kinTZ - c.kinFz) * e5;
        c.kinari.rotation.y = c.kinFRotY + angDelta(c.kinFRotY, c.kinTRotY) * e5;
        c.kinX = kp.x; c.kinZ = kp.z;
      }
    }
    if(typeof animateHumanoid === 'function')
      animateHumanoid(c.group, dt, { time:t, move:0, phase:0, speed:0, action:null, seed:c.seed });
    if(c.kinari && typeof updateKinariGait === 'function')
      updateKinariGait(c.kinari, dt, t);
  }
  // fire flicker
  var fl = Math.sin(t * 12.7) * .22 + Math.sin(t * 27.3 + 1.7) * .12;
  flameCones.forEach(function(cone){
    var s = 1 + Math.sin(t * 10 + cone.userData.phase) * .13 + Math.sin(t * 23 + cone.userData.phase * 1.7) * .06;
    cone.scale.set(1 - (s - 1) * .6, s, 1 - (s - 1) * .6);
    cone.rotation.y += dt * .7;
  });
  if(fireLight) fireLight.intensity = 1.5 + fl;
  if(glow) glow.material.opacity = .5 + fl * .18;
  if(embers){
    var pos = embers.geometry.attributes.position;
    for(var ei = 0; ei < emberVel.length; ei++){
      var y = pos.getY(ei) + emberVel[ei] * dt;
      if(y > 2.5){ y = .3; pos.setX(ei, Math.sin(ei * 39.7 + t) * .3); pos.setZ(ei, Math.cos(ei * 51.3 + t) * .3); }
      pos.setY(ei, y);
    }
    pos.needsUpdate = true;
  }
  // selection ring: ease to the chosen Explorer and breathe
  var sel = charBySlot(selectedSlot);
  if(selRing){
    if(sel){
      selRing.visible = true;
      selRing.position.x += (sel.x - selRing.position.x) * Math.min(1, dt * 7);
      selRing.position.z += (sel.z - selRing.position.z) * Math.min(1, dt * 7);
      var rp = 1 + Math.sin(t * 3) * .045;
      selRing.scale.set(rp, rp, 1);
      selRing.material.opacity = .68 + Math.sin(t * 3) * .2;
    } else selRing.visible = false;
  }
  updatePlates();
  renderer.render(scene, camera);
}
function campStart(){
  if(failed) return;
  if(!inited){
    try { init(); }
    catch(e){
      failed = true;
      if(window.console) console.warn('[Camp select] 3D unavailable, list select still works: ' + e.message);
      var st = el('campStage'); if(st) st.style.display = 'none';
      var en = el('btnCampEnter'); if(en) en.style.display = 'none';
      var hi = el('campHint'); if(hi) hi.style.display = 'none';
      return;
    }
  }
  if(animId) return;
  resize();
  clock.getDelta();
  animId = requestAnimationFrame(tick);
}
function campStop(){
  if(animId){ cancelAnimationFrame(animId); animId = null; }
}
function campRefresh(){
  if(!menuActive()) return;
  if(!inited){ campStart(); return; }
  buildChars(false);
  campSyncCards();
}

/* ---------- wiring: same funnels the menu already uses ---------- */
var enterBtn = el('btnCampEnter');
if(enterBtn) enterBtn.addEventListener('click', function(){
  if(selectedSlot == null) return;
  if(typeof closeModals === 'function') closeModals();
  if(typeof continueJourney === 'function') continueJourney(selectedSlot);
});
var createBtn = el('btnCampCreate');
if(createBtn) createBtn.addEventListener('click', function(){
  if(typeof closeModals === 'function') closeModals();
  if(typeof requestNewJourney === 'function') requestNewJourney();
});
/* Phone Menu pill (V2.6.47): on phone the tagline, Regions & Lore and
   How to Play live behind this one pill (Phil's decluttered rev 2).
   The popover buttons simply click the real desktop buttons, so the
   modal behaviour stays single-sourced in game.js. */
var menuBtn = el('btnMenuPhone'), menuPop = el('menuPop');
function closeMenuPop(){
  if(menuPop) menuPop.hidden = true;
  if(menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
}
if(menuBtn && menuPop){
  menuBtn.addEventListener('click', function(e){
    e.stopPropagation();
    var open = menuPop.hidden;
    menuPop.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('click', function(e){
    if(!menuPop.hidden && !menuPop.contains(e.target) && !menuBtn.contains(e.target)) closeMenuPop();
  });
  [['btnWorldP', 'btnWorld'], ['btnHowP', 'btnHow']].forEach(function(pair){
    var b = el(pair[0]), src = el(pair[1]);
    if(b && src) b.addEventListener('click', function(){ closeMenuPop(); src.click(); });
  });
}
/* Version line at the foot of the menu popover (V3.2.8, Phil's
   request): sourced from versions/VERSION.txt at boot — the same
   fetch the flight recorder uses for its build stamp — never a
   hardcoded string, so it cannot go stale. If the fetch fails the
   line simply stays hidden rather than showing a wrong version. */
var menuVerEl = el('menuPopVer');
if(menuVerEl){
  try {
    fetch('versions/VERSION.txt', { cache: 'no-store' }).then(function(r){
      return r.ok ? r.text() : null;
    }).then(function(t){
      if(!t) return;
      var v = String(t).trim();
      if(/^[0-9]+\.[0-9]+\.[0-9]+$/.test(v)){ menuVerEl.textContent = 'Version ' + v; menuVerEl.hidden = false; }
    }).catch(function(){});
  } catch(e){}
}
window.addEventListener('resize', function(){ if(inited && menuActive()) resize(); });
/* Arrow keys step between Explorers too (same camera slide), when
   the menu is up and the player isn't typing in a field. */
document.addEventListener('keydown', function(e){
  if(e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if(!inited || failed || !menuActive() || chars.length < 2) return;
  var ae = document.activeElement;
  if(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
  stepSelection(e.key === 'ArrowRight' ? 1 : -1);
});

if(typeof showScreen === 'function'){
  var _showScreen = showScreen;
  showScreen = function(id){
    _showScreen(id);
    if(id === 'menuScreen'){ campRefresh(); campStart(); }
    else { campStop(); closeMenuPop(); }
  };
}
if(typeof refreshMenuSaveUI === 'function'){
  var _refreshMenuSaveUI = refreshMenuSaveUI;
  refreshMenuSaveUI = function(){
    _refreshMenuSaveUI();
    campSyncCards();
    if(menuActive()) campRefresh();
  };
}

window.EoUCamp = {
  select: campSelect,
  refresh: campRefresh,
  project: function(slot){ // harness hook: CSS px of a character's torso, for real tap tests
    var c = charBySlot(slot);
    if(!c || !renderer || !camera) return null;
    _pv.set(c.x, 1.1, c.z).project(camera);
    var r = cv.getBoundingClientRect();
    return { x:r.left + (_pv.x * .5 + .5) * r.width, y:r.top + (-_pv.y * .5 + .5) * r.height };
  },
  state: function(){
    return { chars:chars.length, selected:selectedSlot,
      slots:chars.map(function(c){ return c.slot; }),
      kinari:chars.map(function(c){ return !!c.kinari; }),
      positions:chars.map(function(c){ return { slot:c.slot, x:+c.x.toFixed(2), z:+c.z.toFixed(2),
        rot:+c.group.rotation.y.toFixed(3), kinRot:(c.kinari ? +c.kinari.rotation.y.toFixed(3) : null) }; }),
      calls:(renderer && renderer.info) ? renderer.info.render.calls : 0,
      tris:(renderer && renderer.info) ? renderer.info.render.triangles : 0,
      camSlideX:+camXAt(layoutNow()).toFixed(2), camGoalX:camSlide.to,
      running:!!animId, failed:failed };
  }
};

campSyncCards();
if(menuActive()){ campRefresh(); campStart(); }
})();
