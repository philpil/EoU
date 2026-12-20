/* ============================================================
   Echoes of Unity — Stylized Water + Grass (V2.6.49 rollout)

   A port of two rendering systems from "stylized-components"
   by Christian Ortiz (Cortiz) — https://github.com/cortiz2894/stylized-components
   Licensed under the MIT License (see that repo's LICENSE);
   attribution: Christian Ortiz — https://github.com/cortiz2894/stylized-components

   The GLSL was read from that repo and re-implemented for EoU's
   plain Three.js r160 (no React / R3F / build step); no repo
   code files were copied into the game.

   ROLLOUT (V2.6.49, approved by Phil 2026-12-19 after the
   Crosshaven proof): the systems now cover the whole map.
   • WaterFloor cel water on EVERY open water body: the sea,
     Crosshaven's moat + canals, Azure Reach's lagoon discs,
     the Willowmere pond, Greenhollow's stream, Duskmire's bog
     pools (murkier palette), Frostmere's Aurora Lake (pale
     frost palette on a near-frozen clock — it is ice), the
     Compass Fountain discs and the region-town fountain
     inserts. Every surface the game's waterMat() factory built
     is adopted (recognised by the LivingWorld shore record on
     its material) and re-skinned; the old wave-texture /
     normal-scroll / foam-band treatment no longer renders on
     any water body. The Embercrag lava lake is NOT water and
     is deliberately left alone. The PDE wave simulation stays
     out (phone perf, as decided for the proof).
   • WaterDepthIntersection shoreline glow now follows the
     player: a half-res (quarter on performance preset) scene-
     depth pre-pass runs only while the camera is within an
     active radius of a water body, and each body's waterline
     overlay is visible only in that same radius.
   • Ripple rings (rippleStore concept) fire in any water body
     the player / companion / wild Kinari wade through — except
     the frozen Aurora Lake, where nothing ripples.
   • GrassField blades inside Crosshaven's walls now obey a
     REAL roads-and-pavements mask derived from the same data
     that lays those surfaces down: the plaza disc (r114
     pavement mesh), the road strips (ROAD_START centrelines,
     7 wide + feather, via distToRoad), the canals, the town
     plan and the solid grid. Zero blades land on paving or
     roads — window.__stylizedFX.maskAudit() proves it at
     runtime. The shared groundDirt() mask (the source's core
     trick) still feathers blades into dirt off the paving.

   The module stays non-invasive: it polls for the built world,
   adopts water meshes, and runs its own light rAF loop. No
   other game file's logic changes. Test hooks on
   window.__stylizedFX.

   V2.6.51 CRASH FIX (2026-12-20) — Phil's phone (iPhone 17,
   Safari) crashed / reloaded to the campsite every session
   after entering the world on V2.6.50. Harness A/B (module on
   vs blocked, autoReset off, wading circuit) proved the depth
   pre-pass re-rendered the ENTIRE scene on every frame near
   water: 3,909 vs 2,006 draw calls/frame and 8.91M vs 4.43M
   tris/frame — a sustained 2x GPU load that gets the Safari
   GPU process killed (the page reloads to the campsite; no
   game code navigates anywhere). The rollout's own perf check
   missed it because renderer.info.autoReset hid the pre-pass
   from its counters. Fixes, all inside this module:
   • the pre-pass now runs at most every 4th frame and at most
     ~5x/second (the shoreline line barely moves between runs;
     the depth texture persists), and shadow maps are NOT
     re-rendered inside it (the main pass renders them once).
   • the overlay's uResolution now uses the MAIN drawing
     buffer size — gl_FragCoord lives in that space, not in
     render-target space (the glow sampled the wrong depth
     texels at half/quarter res).
   • the render target rebuilds if the drawing buffer size
     changes materially (rotation / adaptive pixel ratio).
   • safe mode: a webglcontextlost, or 3 pre-pass errors,
     disables the depth system for the session and persists
     localStorage 'eou-sfx-safemode' so the next boot starts
     with it off; a clean 5-minute session clears the flag.
     Water and grass are unaffected by safe mode.
   • the ripple entity-state map is capped (it never pruned
     despawned wild Kinari before).

   V2.6.53 CRASH FIX ROUND 2 (2026-12-20) — Phil's playtest of
   V2.6.51: "still crashing, but not as quickly." The throttle
   removed the doubled scene render; what remains is the cel
   water shader's own per-pixel cost, paid on every water pixel
   of every frame (the pre-pass throttle could never touch it),
   plus ~20 MB of dead textures the adoption left behind. Round-2
   harness work (hidden_files/crash-diag/, probe2 + long2 runs)
   quantified both; fixes, all inside this module:
   • the two Voronoi loops (F1 and smooth-F1) are merged into
     one 3x3 loop — identical operations in identical order,
     bit-for-bit the same image, ~half the cel maths.
   • phone-class devices (touch + short screen side < 500 CSS
     px) compile a lite variant: single-octave foam noise and
     2 ripple rings instead of 3. The cel pattern is unchanged;
     deltas are confined to foam grain and the faintest outer
     ripple ring. Desktop and iPad keep the full shader.
   • adoption now disposes the replaced waterMat() materials'
     exclusive cloned textures (~20 MB of GPU memory freed).
   The shoreline-glow system is unchanged from V2.6.51.

   V2.6.56 PHONE/PC SPLIT (2026-12-20) — V2.6.53 still died on
   Phil's iPhone, just more slowly. At Phil's direction the
   module now splits by device class: on phone-class devices
   (the SAME predicate the V2.6.53 lite shader used — touch +
   short screen side < 500 CSS px; Phil's iPhone is 402) the
   module is COMPLETELY INERT: a single gate at the top of this
   file returns before any module state, timer, render hook or
   scene change exists, so the phone runs the game's original
   waterMat() water and original grass exactly as in V2.6.49 —
   the last build Phil played on his phone without these
   crashes. Desktop and iPad (short side >= 500) run the module
   exactly as in V2.6.53. The gate leaves only an inert
   window.__stylizedFX stub behind (stats() reports
   inert/phoneSplit; ripple()/maskAudit() are no-ops) so any
   present or future caller is safe — the game itself never
   calls the module (audit in the candidate notes: the only
   reference in the whole tree is this file's <script> tag).
   The V2.6.53 phone-lite shader trims remain in the code but
   are unreachable on phones now (the gate fires first); they
   stay as defence-in-depth if the gate predicate is ever
   narrowed. Saves and settings are untouched on both paths.
   ============================================================ */
(function(){
'use strict';

/* ---------------- V2.6.56 phone/PC split gate ----------------
   Computed ONCE, with the exact predicate V2.6.53 used for its
   lite shader: a touch device whose physical screen's short
   side is under 500 CSS px is a phone. Detection is by touch +
   physical screen size, NOT viewport width, so a narrow desktop
   window never triggers it and an iPad (768/820) stays full. */
var SFX_PHONE_CLASS = false;
try { SFX_PHONE_CLASS = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
if (SFX_PHONE_CLASS){
  /* Phone: the module does not exist. No state, no boot poll,
     no rAF loop, no renderer hook, no water adoption, no
     pre-pass, no ripples, no grass — the game runs its original
     water and grass untouched. The stub keeps the module's
     public surface safe for any caller and lets diagnostics
     positively confirm the inert state. */
  var SFX_INERT = {
    inert: true,
    phoneSplit: true,
    stats: function(){
      return { inert: true, phoneSplit: true, ready: false,
        bodies: {}, bodiesTotal: 0, activeRadius: 0,
        depthPasses: 0, depthOff: true, depthErrs: 0, ripplesEmitted: 0,
        grassBlades: 0, grassChunks: 0, phoneLite: true, time: 0 };
    },
    ripple: function(){},
    maskAudit: function(){ return { ready: false, inert: true }; },
    state: null
  };
  window.__stylizedFX = SFX_INERT;
  window.StylizedFX = SFX_INERT;
  return;
}

/* ---------------- shared state ---------------- */
var SFX = {
  time: { value: 0 },               // main clock for every shader below
  timeSlow: { value: 0 },           // near-frozen clock (Aurora Lake ice)
  ready: false,
  bodies: [],                       // adopted water bodies {kind,cx,cz,r,ringR,mesh,overlay,overlaySpec}
  counts: {},                       // adopted counts by kind
  ripples: [],                      // {x, z, t}
  ripUniforms: [],                  // Vector4 array shared by water shaders
  depth: null,                      // depth-intersection state
  depthOff: false,                  // V2.6.51: safe mode / error budget tripped
  depthErrs: 0,                     // V2.6.51: consecutive pre-pass errors
  ctxWatched: false,                // V2.6.51: context-loss listener armed
  safeCleared: false,               // V2.6.51: clean-session flag clear done
  grass: null,
  activeR: 300,                     // shoreline-glow active radius (quality-scaled at build)
  stats: { ripplesEmitted: 0, depthPasses: 0, grassBlades: 0, grassChunks: 0 }
};
for (var ri = 0; ri < 8; ri++) SFX.ripUniforms.push(new THREE.Vector4(0, 0, -100, 0));

/* V2.6.53: phone-class devices (touch + small screen — Phil's
   iPhone: 402 CSS px on the short side) get a trimmed fragment
   variant of the water shader: same cel Voronoi pattern, cheaper
   foam noise and one fewer ripple ring. Detection is by touch +
   physical screen size, NOT viewport width, so a narrow desktop
   window never triggers it and an iPad (768) stays full-fat.
   V2.6.56: the predicate is computed once by the split gate at
   the top of this file (SFX_PHONE_CLASS). Phones return at the
   gate, so this flag is only ever read on devices that run the
   full module — the lite trims stay as defence-in-depth. */
var SFX_PHONE_LITE = SFX_PHONE_CLASS;

function sfxRng(seed){ var a = seed >>> 0 || 1; return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function globalsReady(){
  return typeof scene !== 'undefined' && scene && typeof groundY === 'function' &&
         typeof isWet === 'function' && typeof distToRoad === 'function';
}
function rendererRef(){
  return window.renderer || (typeof renderer !== 'undefined' ? renderer : null);
}
function wpOf(o){ o.updateWorldMatrix(true, false); var v = new THREE.Vector3(); o.getWorldPosition(v); return v; }

/* ============================================================
   WATER — Voronoi cel surface (ported WaterFloor GLSL)
   ============================================================ */
var PAL_STD   = { deep: 0x1d6fb4, mid: 0x3fa7dc, high: 0xd8f4ff, base: 0x2b7fc0 };
var PAL_BOG   = { deep: 0x1e4530, mid: 0x477a58, high: 0xd2e8c9, base: 0x3d6b4f };
var PAL_FROST = { deep: 0x5d8fc6, mid: 0x9ec7e8, high: 0xffffff, base: 0x9ec7e8 };

var WATER_GLSL_COMMON = [
  'uniform float uSWTime;',
  'uniform vec3 uSWDeep; uniform vec3 uSWMid; uniform vec3 uSWHigh;',
  'uniform vec4 uRip[8];',           // x, z, startTime, strength
  'uniform float uSWMode; uniform vec2 uSWCenter; uniform vec2 uSWBandA; uniform vec2 uSWBandB; uniform vec4 uSWSeg;',
  'varying vec3 vSWp;',
  'vec2 swHash2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }',
  'float swSmin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * h * k / 6.0; }',
  'vec2 swCellPt(vec2 seed){ return 0.5 + 0.5 * sin(uSWTime * 0.5 + 6.2831 * seed); }',
  /* V2.6.53: F1 and smooth-F1 in ONE 3x3 loop. V2.6.50-52 ran two
     separate loops (swVorF1 + swVorSF1) that recomputed the SAME
     hash and cell point for all 9 cells — half the cel maths was
     duplicate work on every water pixel of every frame. The
     merged loop performs the identical operations in the
     identical order for both accumulators, so the result is
     bit-for-bit the same edge value; only the cost halves. */
  'float swVorEdge(vec2 p){ vec2 i = floor(p), f = fract(p); float md = 8.0; float res = 8.0;',
  '  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){ vec2 n = vec2(float(x), float(y)); vec2 pt = swCellPt(swHash2(i + n)); float d = length(n + pt - f); md = min(md, d); res = swSmin(res, d, 0.46); } return md - res; }',
  'float swNHash(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float swVNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(swNHash(i), swNHash(i + vec2(1.0, 0.0)), f.x), mix(swNHash(i + vec2(0.0, 1.0)), swNHash(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'float swFbm(vec2 p){ float v = 0.0, a = 0.5; for(int i = 0; i < 2; i++){ v += a * swVNoise(p); p *= 2.0; a *= 0.5; } return v; }',
  'float swSegDist(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0); return length(pa - ba * h); }'
].join('\n');

/* mode: 0 none | 1 foam bands around a centre (moat rings, sea
   shoreline) | 2 disc edge foam | 3 canal segment foam */
function stylizedWaterMaterial(o){
  var pal = o.pal || PAL_STD;
  var mat = new THREE.MeshStandardMaterial({
    color: pal.base, roughness: 0.16, metalness: 0.0,
    transparent: o.transparent !== false,
    opacity: o.opacity != null ? o.opacity : 0.94,
    side: o.side || THREE.FrontSide
  });
  mat.envMapIntensity = 1.1;
  /* V2.6.53 phone-lite fragment trims (see SFX_PHONE_LITE): the
     foam breakup drops from 2-octave fbm to a single value-noise
     octave, and ripple rings drop from 3 to 2. The cel pattern
     itself is untouched. Visual deltas are confined to foam
     texture grain and the outermost, faintest ripple ring. */
  var foamNoiseLine = SFX_PHONE_LITE
    ? '  float swFn = swVNoise(vSWp.xz * 0.35 + vec2(uSWTime * 0.05, uSWTime * 0.017));'
    : '  float swFn = swFbm(vSWp.xz * 0.35 + vec2(uSWTime * 0.05, uSWTime * 0.017));';
  var rippleRings = SFX_PHONE_LITE ? 2 : 3;
  mat.onBeforeCompile = function(sh){
    sh.uniforms.uSWTime = o.slow ? SFX.timeSlow : SFX.time;
    sh.uniforms.uSWDeep = { value: new THREE.Color(pal.deep) };
    sh.uniforms.uSWMid  = { value: new THREE.Color(pal.mid) };
    sh.uniforms.uSWHigh = { value: new THREE.Color(pal.high) };
    sh.uniforms.uRip = { value: SFX.ripUniforms };
    sh.uniforms.uSWMode = { value: o.mode || 0 };
    sh.uniforms.uSWCenter = { value: new THREE.Vector2(o.cx || 0, o.cz || 0) };
    sh.uniforms.uSWBandA = { value: new THREE.Vector2(o.rA || 0, o.wA || 0) };
    sh.uniforms.uSWBandB = { value: new THREE.Vector2(o.rB || 0, o.wB || 0) };
    sh.uniforms.uSWSeg = { value: o.seg ? new THREE.Vector4(o.seg.ax, o.seg.az, o.seg.bx, o.seg.bz) : new THREE.Vector4(0, 0, 0, 0) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WATER_GLSL_COMMON)
      .replace('#include <map_fragment>', [
        '#include <map_fragment>',
        '{',
        '  vec2 swNoiseUV = vSWp.xz * 0.08 + vec2(uSWTime * 0.011, 0.0);',
        '  float swNoiseFac = swFbm(swNoiseUV);',
        '  vec2 swDistort = vec2(swNoiseFac - 0.5) * 0.35;',
        '  vec2 swUv = vSWp.xz * 0.16 + vec2(0.07, -0.23) * uSWTime * 0.14 + swDistort;',
        '  float swEdge = swVorEdge(swUv);',
        '  float swT = smoothstep(0.03, 0.15, swEdge);',
        '  vec3 swCel = mix(mix(uSWDeep, uSWMid, clamp(swT / 0.31, 0.0, 1.0)), mix(uSWMid, uSWHigh, clamp((swT - 0.31) / 0.69, 0.0, 1.0)), step(0.31, swT));',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, swCel, 0.88);',
        '}'
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        '{',
        '  float swFoamBand = 0.0;',
        '  if(uSWMode > 0.5 && uSWMode < 1.5){',          // bands around a centre (moat waterlines / sea shoreline)
        '    float swDc = length(vSWp.xz - uSWCenter);',
        '    swFoamBand = 1.0 - smoothstep(uSWBandA.y * 0.2, uSWBandA.y, abs(swDc - uSWBandA.x));',
        '    if(uSWBandB.x > 0.5) swFoamBand = max(swFoamBand, 1.0 - smoothstep(uSWBandB.y * 0.2, uSWBandB.y, abs(swDc - uSWBandB.x)));',
        '  } else if(uSWMode > 1.5 && uSWMode < 2.5){',   // disc edge (lakes, pools, lagoon discs)
        '    float swDd = length(vSWp.xz - uSWCenter);',
        '    swFoamBand = 1.0 - smoothstep(0.0, uSWBandA.y, uSWBandA.x - swDd);',
        '  } else if(uSWMode > 2.5){',                    // canal: foam gathering at both bank edges
        '    float swDs = swSegDist(vSWp.xz, uSWSeg.xy, uSWSeg.zw);',
        '    swFoamBand = smoothstep(0.55, 1.25, swDs) * (1.0 - smoothstep(1.25, 1.7, swDs));',
        '  }',
        foamNoiseLine,
        '  float swFoam = swFoamBand * smoothstep(0.34, 0.72, swFn * 0.7 + swFoamBand * 0.42);',
        '  totalEmissiveRadiance += vec3(0.97, 0.99, 1.0) * swFoam * 0.55;',
        '  float swRipAcc = 0.0;',   // ripple rings (ported rippleStore shading)
        '  for(int i = 0; i < 8; i++){',
        '    float swAge = uSWTime - uRip[i].z;',
        '    if(uRip[i].w > 0.01 && swAge > 0.0 && swAge < 4.5){',
        '      float swD = length(vSWp.xz - uRip[i].xy);',
        '      for(int r = 0; r < ' + rippleRings + '; r++){',
        '        float swRe = max(swAge - float(r) * 0.45, 0.0);',
        '        float swRing = 1.0 - smoothstep(0.0, 0.20, abs(swD - swRe * 2.3));',
        '        swRipAcc += swRing * exp(-swRe * 1.15) * uRip[i].w;',
        '      }',
        '    }',
        '  }',
        '  float swRip = clamp(swRipAcc, 0.0, 1.0);',
        '  totalEmissiveRadiance += vec3(0.92, 0.98, 1.0) * swRip * 0.5;',
        '}'
      ].join('\n'));
  };
  mat.customProgramCacheKey = function(){ return SFX_PHONE_LITE ? 'sfx-water-v3-lite' : 'sfx-water-v3'; };
  return mat;
}

function addRipple(x, z, strength){
  var slot = SFX.ripples.length % 8;
  SFX.ripUniforms[slot].set(x, z, SFX.time.value, strength == null ? 1 : strength);
  SFX.ripples.push({ x: x, z: z, t: SFX.time.value });
  if (SFX.ripples.length > 32) SFX.ripples.shift();
  SFX.stats.ripplesEmitted++;
}

/* ============================================================
   WATER ADOPTION — every water body in the world
   ============================================================ */
var BOG_CENTRES = [[-450, 540], [-567, 447], [-420, 423], [-435, 455], [-565, 555], [-465, 575], [-535, 405]];
var FROST_C = { x: 663, z: -693, r: 78 };

function registerBody(kind, cx, cz, r, mesh, overlaySpec, ringR){
  var b = { kind: kind, cx: cx, cz: cz, r: r, ringR: ringR || 0, mesh: mesh, overlay: null, overlaySpec: overlaySpec || null };
  SFX.bodies.push(b);
  SFX.counts[kind] = (SFX.counts[kind] || 0) + 1;
  materializeOverlay(b);
  return b;
}
function bodyGateDist(b, x, z){
  var d = Math.hypot(x - b.cx, z - b.cz);
  return b.ringR ? Math.abs(d - b.ringR) : d - b.r;
}

/* V2.6.53: the replaced waterMat() material owned per-body
   CLONED textures (wave map + derived bump + LivingWorld normal
   clone — three 256x256 uploads, ~0.75 MB per body, ~20 MB
   across all bodies). V2.6.50-52 left them resident for the
   whole session. They are exclusive to the replaced material
   instance (waterMat() clones fresh per call), so disposing
   them at adoption is safe: the game's WATER_TEXS loop only
   mutates their .offset, a no-op on a texture that is never
   rendered again, and any mesh sharing the material takes the
   same classify path in the same synchronous traverse, before
   any render can occur. Geometry is NOT touched (the mesh
   keeps it). Only the lwShore path uses this — the Frostmere
   ice disc's snow material is shared with terrain and the
   town-fountain arch material is left alone on purpose. */
function retireOldWaterMat(m){
  if (!m) return;
  ['map', 'bumpMap', 'normalMap'].forEach(function(k){ if (m[k] && m[k].dispose) m[k].dispose(); });
  if (m.dispose) m.dispose();
}

/* Classify one mesh whose material came from the game's
   waterMat() factory (it carries the LivingWorld shore record)
   and swap in the cel material for its body type. */
function classifyWater(o, g, mat){
  var op = (mat.opacity != null) ? mat.opacity : 0.9;
  var wp = wpOf(o);
  if (g.type === 'RingGeometry'){
    if (Math.abs(g.parameters.innerRadius - 130) < 0.5){           // Crosshaven moat
      o.material = stylizedWaterMaterial({ mode: 1, cx: 0, cz: 0, rA: 160.5, wA: 6, rB: 196, wB: 6, pal: PAL_STD, opacity: op });
      o.userData.sfxWater = 'moat'; o.renderOrder = 2;
      registerBody('moat', 0, 0, 224, o, { type: 'ring', rIn: 128, rOut: 226, y: 0.10 });
    } else if (g.parameters.outerRadius > 1000){                   // the open sea
      o.material = stylizedWaterMaterial({ mode: 1, cx: 0, cz: 0, rA: 933, wA: 26, pal: PAL_STD, opacity: op });
      o.userData.sfxWater = 'sea'; o.renderOrder = 2;
      registerBody('sea', 0, 0, 60, o, { type: 'ring', rIn: 896, rOut: 974, y: -0.10 }, 933);
    }
    return;
  }
  if (g.type === 'BoxGeometry' && Math.abs(g.parameters.width - 66) < 0.01 && Math.abs(g.parameters.depth - 2.4) < 0.01){
    var best = null, bd = 1e9;                                     // Crosshaven canal strip
    if (typeof CANAL_SEGS !== 'undefined') CANAL_SEGS.forEach(function(s){
      var mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2, d = Math.hypot(wp.x - mx, wp.z - mz);
      if (d < bd){ bd = d; best = s; }
    });
    o.material = stylizedWaterMaterial({ mode: 3, seg: best, pal: PAL_STD, opacity: op });
    o.userData.sfxWater = 'canal'; o.renderOrder = 2;
    registerBody('canal', wp.x, wp.z, 40, o, best ? { type: 'canal', seg: best } : null);
    return;
  }
  if (g.type === 'CircleGeometry'){                                // lagoon discs, pond, bog pools, fountain discs, stream end-pool
    var r = g.parameters.radius;
    var bog = BOG_CENTRES.some(function(c){ return Math.hypot(wp.x - c[0], wp.z - c[1]) < 3; });
    var wA = r <= 2 ? r * 0.4 : Math.min(9, Math.max(1.2, r * 0.22));
    o.material = stylizedWaterMaterial({ mode: 2, cx: wp.x, cz: wp.z, rA: r, wA: wA, pal: bog ? PAL_BOG : PAL_STD, opacity: op });
    o.userData.sfxWater = bog ? 'bog' : 'disc'; o.renderOrder = 2;
    registerBody(bog ? 'bog' : 'disc', wp.x, wp.z, r, o, r >= 6 ? { type: 'disc', cx: wp.x, cz: wp.z, r: r, y: wp.y + 0.06 } : null);
    return;
  }
  // anything else with a waterMat material is the Greenhollow stream ribbon
  o.material = stylizedWaterMaterial({ mode: 0, pal: PAL_STD, opacity: op, side: THREE.DoubleSide });
  o.userData.sfxWater = 'stream'; o.renderOrder = 2;
  registerBody('stream', -360, -12, 170, o, { type: 'clone', geo: g, dy: 0.05 });
}

function adoptPass(){
  if (typeof scene === 'undefined' || !scene) return;
  scene.traverse(function(o){
    if (!o.isMesh || o.userData.sfxWater || o.userData.sfxFoamOff) return;
    var g = o.geometry; if (!g) return;
    var mat = o.material; if (!mat || mat.isShaderMaterial) return;
    // region-town fountain inserts: the b6 kit's two water cylinders
    // per town carry a unique colour + emissive material pair. The
    // architecture merge (mergeArchStatic) bakes each town's pair
    // into one 'arch-merged' mesh with that same material, so the
    // rule matches the material signature on the merged geometry
    // (and on a bare cylinder if one is ever seen pre-merge).
    if (mat.color && mat.emissive &&
        mat.color.getHex() === 0x4aa3c7 && mat.emissive.getHex() === 0x1c4a5c &&
        (g.type === 'BufferGeometry' ||
         (g.type === 'CylinderGeometry' && (Math.abs(g.parameters.radiusTop - 2.25) < 0.01 || Math.abs(g.parameters.radiusTop - 0.9) < 0.01)))){
      var wpf = wpOf(o);
      o.material = stylizedWaterMaterial({ mode: 0, pal: PAL_STD, opacity: 0.92 });
      o.userData.sfxWater = 'townfountain'; o.renderOrder = 2;
      registerBody('townfountain', wpf.x, wpf.z, 3, o, null);
      return;
    }
    // every surface the game's waterMat() built carries lwShore
    if (mat.userData && mat.userData.lwShore !== undefined){ var prevMat = mat; classifyWater(o, g, mat); if (o.material !== prevMat) retireOldWaterMat(prevMat); return; }
    // Frostmere's Aurora Lake: an ice disc (snow material, no
    // lwShore) — same cel system, frost palette, near-frozen clock
    if (g.type === 'CircleGeometry' && Math.abs(g.parameters.radius - FROST_C.r) < 0.5){
      var wp2 = wpOf(o);
      if (Math.hypot(wp2.x - FROST_C.x, wp2.z - FROST_C.z) < 6){
        o.material = stylizedWaterMaterial({ mode: 2, cx: wp2.x, cz: wp2.z, rA: FROST_C.r, wA: 7, pal: PAL_FROST, opacity: 1, transparent: false, slow: true });
        o.userData.sfxWater = 'frost'; o.renderOrder = 2;
        registerBody('frost', wp2.x, wp2.z, FROST_C.r, o, null);
        return;
      }
    }
    // the old foam discs at the moat bridges: the cel shader's own
    // foam bands + the shoreline glow replace them — retire the discs
    if (g.type === 'CircleGeometry' && Math.abs(g.parameters.radius - 6.4) < 0.01 && mat.isMeshBasicMaterial && mat.map){
      o.visible = false; o.userData.sfxFoamOff = true;
      SFX.counts.foamRetired = (SFX.counts.foamRetired || 0) + 1;
      return;
    }
  });
}

/* ============================================================
   DEPTH INTERSECTION — shoreline glow (ported technique),
   following the player from water body to water body
   ============================================================ */
var DI_FRAG = [
  'uniform sampler2D uDepthTex;',
  'uniform vec2 uResolution;',
  'uniform float uNear; uniform float uFar;',
  'varying vec2 vDiWp;',
  'float diLinear(float raw){ float z = raw * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }',
  'void main(){',
  '  vec2 uv = gl_FragCoord.xy / uResolution;',
  '  float rawScene = texture2D(uDepthTex, uv).r;',
  '  if (rawScene > 0.9999) discard;',
  '  float diff = abs(diLinear(rawScene) - diLinear(gl_FragCoord.z));',
  '  float line = 1.0 - smoothstep(0.0, 0.28, diff);',
  '  float glow = exp(-diff / 1.1);',
  '  float a = max(line * 0.95, glow * 0.30);',
  '  if (a < 0.006) discard;',
  '  vec3 col = mix(vec3(0.45, 0.72, 1.0), vec3(1.0), line);',
  '  gl_FragColor = vec4(col, a);',
  '}'
].join('\n');
var DI_VERT = [
  'varying vec2 vDiWp;',
  'void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vDiWp = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }'
].join('\n');

function buildOverlayMesh(spec){
  var mat = SFX.depth.mat;
  var m = null;
  if (spec.type === 'ring'){
    m = new THREE.Mesh(new THREE.RingGeometry(spec.rIn, spec.rOut, 128, 1), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = spec.y;
  } else if (spec.type === 'disc'){
    m = new THREE.Mesh(new THREE.CircleGeometry(spec.r, 28), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(spec.cx, spec.y, spec.cz);
  } else if (spec.type === 'canal'){
    var s = spec.seg;
    var mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
    var len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    m = new THREE.Mesh(new THREE.PlaneGeometry(len + 3, 4.6), mat);
    m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(s.bz - s.az, s.bx - s.ax);
    m.position.set(mx, groundY(mx, mz) + 0.13, mz);
  } else if (spec.type === 'clone'){
    m = new THREE.Mesh(spec.geo, mat);
    m.position.y = spec.dy;
  }
  if (m){ m.renderOrder = 6; m.frustumCulled = false; m.userData.sfxWater = 'overlay'; }
  return m;
}
function materializeOverlay(b){
  if (!SFX.depth || !b.overlaySpec || b.overlay) return;
  var m = buildOverlayMesh(b.overlaySpec);
  if (m){ b.overlay = m; SFX.depth.group.add(m); }
}

/* V2.6.51 safe mode: if the previous session lost its WebGL
   context (the signature of the phone crash), the flag makes
   every later boot start with the depth system off until one
   full clean session clears it. Water + grass never depend on
   the depth system, so safe mode costs only the shoreline glow. */
function sfxSafeMode(){
  try { return localStorage.getItem('eou-sfx-safemode') === '1'; } catch (e) { return false; }
}
function sfxTripSafeMode(){
  SFX.depthOff = true;
  try { localStorage.setItem('eou-sfx-safemode', '1'); } catch (e) {}
  if (SFX.depth && SFX.depth.group) SFX.depth.group.visible = false;
}
function armContextWatch(){
  if (SFX.ctxWatched) return;
  var r = rendererRef();
  if (!r || !r.domElement) return;
  SFX.ctxWatched = true;
  r.domElement.addEventListener('webglcontextlost', function(){ sfxTripSafeMode(); }, false);
}

function buildDepthIntersection(){
  var renderer = rendererRef();
  if (!renderer) return false;
  if (sfxSafeMode()){ SFX.depthOff = true; return false; }
  // cost dial from the game's own quality presets, via the same
  // density() the vegetation system reads
  var dens = 0.75;
  try { if (window.LivingWorld) dens = window.LivingWorld.density(); } catch (e) {}
  SFX.activeR = dens >= 0.99 ? 380 : (dens >= 0.6 ? 300 : 220);
  var size = renderer.getDrawingBufferSize(new THREE.Vector2());
  var div = dens >= 0.6 ? 2 : 4;
  var W = Math.max(256, size.x / div | 0), H = Math.max(256, size.y / div | 0);
  var rt = new THREE.WebGLRenderTarget(W, H);
  rt.depthTexture = new THREE.DepthTexture(W, H);
  var mat = new THREE.ShaderMaterial({
    vertexShader: DI_VERT, fragmentShader: DI_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uDepthTex: { value: rt.depthTexture },
      uResolution: { value: new THREE.Vector2(W, H) },
      uNear: { value: 0.1 }, uFar: { value: 3000 }
    }
  });
  var group = new THREE.Group(); group.name = 'sfx-depth-intersection';
  scene.add(group);
  SFX.depth = {
    rt: rt, mat: mat, group: group, renderer: renderer,
    depthMat: new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking }),
    hidden: [], div: div, frame: 0, lastRun: 0
  };
  SFX.bodies.forEach(materializeOverlay);
  return true;
}

/* Runs inside the wrapped renderer.render, just before the real
   frame — but only while the camera is within the active radius
   of some water body, so the extra scene render is never paid
   for the whole map at once. */
var _bsTmp = null;   // V2.6.51: reused drawing-buffer-size vector
function depthPrePass(camera){
  var D = SFX.depth;
  if (!D || !camera || SFX.depthOff) return;
  var cx = camera.position.x, cz = camera.position.z;
  // only bodies WITH a shoreline overlay consume the pre-pass —
  // overlay-less bodies (frost lake, fountain inserts) must not
  // trigger it (a dry spot near a town fountain kept it running)
  var anyNear = false;
  for (var i = 0; i < SFX.bodies.length; i++){
    if (!SFX.bodies[i].overlay) continue;
    if (bodyGateDist(SFX.bodies[i], cx, cz) < SFX.activeR){ anyNear = true; break; }
  }
  D.group.visible = anyNear;
  if (!anyNear) return;
  /* V2.6.51 THROTTLE — the fix for the phone crash. V2.6.50 ran
     this full-scene render on EVERY frame near water (measured:
     3,909 vs 2,006 draw calls/frame with the module blocked —
     a sustained 2x GPU load; iOS Safari kills the GPU process
     and reloads the page to the campsite). The shoreline line
     only moves when something crosses the waterline, so the
     depth texture is refreshed at most every 4th frame and at
     most ~5x/second; between refreshes the overlay keeps
     sampling the last texture, visually indistinguishable. */
  D.frame++;
  var nowMs = performance.now();
  if ((D.frame % 4) !== 0 || (nowMs - D.lastRun) < 200) return;
  D.lastRun = nowMs;
  var r = D.renderer;
  /* V2.6.51: if the drawing buffer changed size materially
     (rotation, adaptive pixel-ratio steps), rebuild the target
     at the same divisor instead of sampling a stale size. */
  if (!_bsTmp) _bsTmp = new THREE.Vector2();
  r.getDrawingBufferSize(_bsTmp);
  var wantW = Math.max(256, _bsTmp.x / D.div | 0), wantH = Math.max(256, _bsTmp.y / D.div | 0);
  if (Math.abs(wantW - D.rt.width) > Math.max(8, D.rt.width * 0.06) ||
      Math.abs(wantH - D.rt.height) > Math.max(8, D.rt.height * 0.06)){
    var oldRT = D.rt;
    var nrt = new THREE.WebGLRenderTarget(wantW, wantH);
    nrt.depthTexture = new THREE.DepthTexture(wantW, wantH);
    D.rt = nrt;
    D.mat.uniforms.uDepthTex.value = nrt.depthTexture;
    oldRT.dispose(); if (oldRT.depthTexture) oldRT.depthTexture.dispose();
  }
  var prevRT = r.getRenderTarget(), prevOverride = scene.overrideMaterial;
  /* V2.6.51: shadow maps are pure waste inside a depth-only
     override render — and in V2.6.50 they were rendered TWICE
     per frame (once here, once in the main pass). Suppress
     them for this render only; the main pass still renders
     them itself because autoUpdate is restored before it. */
  var prevSM = r.shadowMap.autoUpdate;
  r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
  D.hidden.length = 0;
  SFX.bodies.forEach(function(b){ if (b.mesh){ b.mesh.visible = false; D.hidden.push(b.mesh); } });
  if (SFX.grass){ SFX.grass.group.visible = false; D.hidden.push(SFX.grass.group); }
  D.group.visible = false;
  scene.overrideMaterial = D.depthMat;
  r.setRenderTarget(D.rt);
  r.clear();
  r.render(scene, camera);
  r.setRenderTarget(prevRT);
  scene.overrideMaterial = prevOverride;
  r.shadowMap.autoUpdate = prevSM;
  D.hidden.forEach(function(o){ o.visible = true; });
  D.group.visible = true;
  D.mat.uniforms.uNear.value = camera.near; D.mat.uniforms.uFar.value = camera.far;
  /* V2.6.51: gl_FragCoord is in MAIN drawing-buffer pixels, so
     uResolution must be the main buffer size — V2.6.50 passed
     the render-target size and the overlay sampled the wrong
     depth texels everywhere past the half/quarter point. */
  D.mat.uniforms.uResolution.value.set(_bsTmp.x, _bsTmp.y);
  SFX.stats.depthPasses++;
  SFX.depthErrs = 0;
}

function hookRenderer(){
  var r = rendererRef();
  if (!r || r.__sfxHooked) return !!r;
  var orig = r.render.bind(r);
  r.render = function(sc, cam){
    if (sc === scene && !r.__sfxInPass){ r.__sfxInPass = true; try { depthPrePass(cam); } catch (e) {
      /* V2.6.51: three pre-pass failures disable the depth
         system for the session instead of throwing every frame */
      SFX.depthErrs++;
      if (SFX.depthErrs >= 3) sfxTripSafeMode();
    } r.__sfxInPass = false; }
    return orig(sc, cam);
  };
  r.__sfxHooked = true;
  return true;
}

/* ============================================================
   GRASS — instanced blades + shared dirt mask (ported GrassField)
   ============================================================ */
/* The shared groundDirt() — ported verbatim in substance from the
   source's groundMask.ts. The ground decal and the blade shader
   compile THIS SAME function with THE SAME uniforms, which is the
   source's whole trick: ground and blades agree on the dirt. */
var DIRT_GLSL = [
  'uniform vec3 uDirtColor; uniform float uDirtScale; uniform float uDirtCoverage; uniform float uDirtSoftness; uniform float uDirtWarp;',
  'float gmHash(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }',
  'float gmNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(gmHash(i), gmHash(i + vec2(1.0, 0.0)), u.x), mix(gmHash(i + vec2(0.0, 1.0)), gmHash(i + vec2(1.0, 1.0)), u.x), u.y); }',
  'float gmFbm(vec2 p){ float v = 0.0, a = 0.5, n = 0.0; for(int i = 0; i < 4; i++){ v += a * gmNoise(p); n += a; p = p * 2.03 + vec2(3.1, 7.7); a *= 0.5; } return v / max(n, 0.001); }',
  'float groundDirt(vec2 worldXZ){',
  '  vec2 p = worldXZ * uDirtScale;',
  '  if(uDirtWarp > 0.001){ vec2 w = vec2(gmFbm(p + vec2(11.3, 2.7)), gmFbm(p + vec2(5.9, 17.1))); p += (w - 0.5) * uDirtWarp; }',
  '  float n = gmFbm(p); float th = 1.0 - uDirtCoverage;',
  '  return smoothstep(th - uDirtSoftness, th + uDirtSoftness, n);',
  '}'
].join('\n');
var DIRT_UNIFORMS = function(){
  return {
    uDirtColor: { value: new THREE.Color(0x8a6b48) },
    uDirtScale: { value: 0.045 },       // dirt patches ~20 m across
    uDirtCoverage: { value: 0.38 },
    uDirtSoftness: { value: 0.16 },
    uDirtWarp: { value: 2.2 }
  };
};

/* JS twin of groundDirt() — used at build time to thin the scatter
   itself over dirt (fewer blades planted there), mirroring what the
   shader then does visually. Same constants, same math. */
function gmHashJS(x, y){
  var px = (x * 127.1) % 1, py = (y * 311.7) % 1; if (px < 0) px += 1; if (py < 0) py += 1;
  var sx = px, sy = py; // fract(p * vec2) then p += dot(p, p + 19.19)
  var d = sx * (sx + 19.19) + sy * (sy + 19.19);
  sx += d; sy += d;
  var v = (sx * sy) % 1; if (v < 0) v += 1; return v;
}
function gmNoiseJS(x, y){
  var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  var a = gmHashJS(ix, iy), b = gmHashJS(ix + 1, iy), c = gmHashJS(ix, iy + 1), d = gmHashJS(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function gmFbmJS(x, y){
  var v = 0, amp = 0.5, n = 0, px = x, py = y;
  for (var i = 0; i < 4; i++){ v += amp * gmNoiseJS(px, py); n += amp; px = px * 2.03 + 3.1; py = py * 2.03 + 7.7; amp *= 0.5; }
  return v / Math.max(n, 0.001);
}
function groundDirtJS(x, z){
  var scale = 0.045, warp = 2.2;
  var px = x * scale, py = z * scale;
  var wx = gmFbmJS(px + 11.3, py + 2.7), wy = gmFbmJS(px + 5.9, py + 17.1);
  px += (wx - 0.5) * warp; py += (wy - 0.5) * warp;
  var n = gmFbmJS(px, py), th = 1 - 0.38;
  var t = Math.min(1, Math.max(0, (n - (th - 0.16)) / (2 * 0.16)));
  return t * t * (3 - 2 * t);
}

/* Blade strip: 4 rows (base → tip point), 7 verts, 5 triangles,
   y in [0,1] — the source's blade proportions. */
function bladeGeometry(){
  var rows = [ [0.085, 0.0], [0.062, 0.38], [0.034, 0.72], [0.0, 1.0] ];
  var pos = [], idx = [];
  rows.forEach(function(r, i){
    if (r[0] > 0){ pos.push(-r[0], r[1], 0, r[0], r[1], 0); }
    else pos.push(0, r[1], 0);
  });
  // verts: 0,1 (row0) 2,3 (row1) 4,5 (row2) 6 (tip)
  idx.push(0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6);
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  var nrm = []; for (var i = 0; i < pos.length / 3; i++) nrm.push(0, 1, 0); // flat +Y normals (source trick)
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  g.setIndex(idx);
  return g;
}

function bladeMaterial(){
  var mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  var dirtU = DIRT_UNIFORMS();
  mat.onBeforeCompile = function(sh){
    sh.uniforms.uSWTime = SFX.time;
    for (var k in dirtU) sh.uniforms[k] = dirtU[k];
    sh.uniforms.uDirtCut = { value: 0.88 };
    sh.uniforms.uShadowSampleY = { value: 0.35 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float uSWTime;',
        DIRT_GLSL,
        'attribute float aDirt;',
        'varying float vBH; varying float vDirtF;',
        'uniform float uDirtCut; uniform float uShadowSampleY;'
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vec3 sfxBaseW = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        'float sfxDirt = clamp(max(groundDirt(sfxBaseW.xz), aDirt), 0.0, 1.0);',
        'vDirtF = sfxDirt;',
        'float sfxShrink = 1.0 - uDirtCut * sfxDirt;',
        'transformed.y *= sfxShrink;',
        'vBH = position.y * sfxShrink;',
        '{',   // wind — quadratic height mask, world→local via instance rotation transpose (ported)
        '  float hMask = vBH * vBH;',
        '  vec2 wDir = normalize(vec2(0.83, 0.55));',
        '  float ph = dot(sfxBaseW.xz, wDir) * 0.35 + dot(sfxBaseW.xz, vec2(-wDir.y, wDir.x)) * 0.66;',
        '  float swing = (sin(ph + uSWTime * 1.9) + 0.35 * sin(ph * 2.6 + uSWTime * 3.4 + 1.3)) * 0.055;',
        '  mat3 instRot = mat3(normalize(vec3(instanceMatrix[0])), normalize(vec3(instanceMatrix[1])), normalize(vec3(instanceMatrix[2])));',
        '  vec3 windLocal = transpose(instRot) * vec3(wDir.x, 0.0, wDir.y);',
        '  transformed += windLocal * (swing * hMask + 0.03 * hMask);',
        '}'
      ].join('\n'))
      .replace('#include <shadowmap_vertex>', [
        'vec4 sfxSavedWP = vec4(0.0); bool sfxHasWP = false;',
        '#ifdef USE_SHADOWMAP',
        '  sfxSavedWP = worldPosition; sfxHasWP = true;',
        '  worldPosition = vec4(sfxBaseW + vec3(0.0, uShadowSampleY, 0.0), 1.0);',  // per-blade shadow resolve: one sample at the base
        '#endif',
        '#include <shadowmap_vertex>',
        'if (sfxHasWP) worldPosition = sfxSavedWP;'
      ].join('\n'));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'varying float vBH; varying float vDirtF;',
        'uniform vec3 uDirtColor;'
      ].join('\n'))
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'diffuseColor.rgb *= mix(vec3(0.52, 0.58, 0.42), vec3(1.18, 1.15, 1.05), vBH);',  // root shade → lit tip
        'diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColor * 1.05, vDirtF * 0.6);'        // dirt takes the blade's colour too
      ].join('\n'));
  };
  mat.customProgramCacheKey = function(){ return 'sfx-blades'; };
  return mat;
}

/* THE ROADS-AND-PAVEMENTS MASK — derived from the same data that
   lays those surfaces down, so the scatter can never disagree
   with what is drawn:
   - 'plaza': Crosshaven's plaza is a pavement-textured disc
     mesh of radius 114 centred on the origin (world.js) — the
     whole city floor. Blades keep a 0.6 margin off its edge.
   - 'road': the road strips are 7 units wide with feathered
     edges, laid on the ROAD_START→region centrelines that
     distToRoad() measures — the game's own function, at the
     strip's half width + feather + margin.
   - 'canal': the canal centrelines (CANAL_SEGS via distToCanal).
   - 'townplan': the town-plan rectangles (inTownPlan) — the
     market square, streets and aprons the plan paves.
   Returns the reason string, or null for open ground. */
var PLAZA_R = 114;
function sfxPaved(x, z){
  if (Math.hypot(x, z) < PLAZA_R + 0.6) return 'plaza';
  if (distToRoad(x, z) < 4.6) return 'road';
  if (typeof distToCanal === 'function' && distToCanal(x, z) < 3.4) return 'canal';
  if (typeof inTownPlan === 'function' && inTownPlan(x, z, 1.6)) return 'townplan';
  return null;
}

function grassSpotOK(x, z){
  if (Math.hypot(x, z) > 121) return false;          // inside Crosshaven's walls only
  if (sfxPaved(x, z)) return false;                 // never on roads or pavements
  if (isWet(x, z, 1.2)) return false;
  if (typeof solidClear === 'function' && !solidClear(x, z, 0.7)) return false;
  var gy = groundY(x, z);
  if (gy < 0.15 || gy > 4.5) return false;
  return true;
}

function buildGrass(){
  var group = new THREE.Group(); group.name = 'sfx-grass-crosshaven';
  var geo = bladeGeometry();
  var mat = bladeMaterial();
  var rng = sfxRng(90210);
  var CELL = 30, RANGE = 120;
  var dummy = new THREE.Object3D();
  var colA = new THREE.Color(0x69b455), colB = new THREE.Color(0x3f7a3a), tmpC = new THREE.Color();
  var chunks = [], total = 0;
  var density = 1;
  try { if (window.LivingWorld) density = window.LivingWorld.density(); } catch (e) {}
  for (var cx = -RANGE; cx < RANGE; cx += CELL){
    for (var cz = -RANGE; cz < RANGE; cz += CELL){
      var ccx = cx + CELL / 2, ccz = cz + CELL / 2;
      if (Math.hypot(ccx, ccz) > RANGE + 10) continue;
      // area-weighted sampling: uniform points in the cell, kept by
      // the placement rules — now including the paved mask, so the
      // only survivors are the unpaved verge inside the walls.
      // The cell quota is scaled by the cell's VALID fraction
      // (probed first): a quota-fill in a mostly-paved cell would
      // otherwise pack the surviving verge strip several times
      // denser than open ground.
      var probeN = 160, probeOk = 0;
      for (var pi = 0; pi < probeN; pi++){
        if (grassSpotOK(cx + rng() * CELL, cz + rng() * CELL)) probeOk++;
      }
      var pts = [];
      var target = Math.floor(CELL * CELL * 1.55 * density * (probeOk / probeN));
      var guard = 0;
      while (pts.length < target && guard < target * 14 + 600){
        guard++;
        var x = cx + rng() * CELL, z = cz + rng() * CELL;
        if (!grassSpotOK(x, z)) continue;
        var dirt = groundDirtJS(x, z);
        if (rng() < dirt * 0.75) continue;               // scatter itself thins over dirt
        var wear = Math.max(0, Math.min(1, (7.5 - distToRoad(x, z)) / 3.0));
        pts.push({ x: x, z: z, y: groundY(x, z), dirt: Math.max(dirt, wear * wear * 0.9), rot: rng() * Math.PI * 2, s: 0.75 + rng() * 0.55, h: (0.62 + rng() * 0.6) * 0.58, tint: rng() });
      }
      if (!pts.length) continue;
      var im = new THREE.InstancedMesh(geo, mat, pts.length);
      im.name = 'sfx-grass-' + cx + '_' + cz;
      var dirtArr = new Float32Array(pts.length);
      pts.forEach(function(p, i){
        dummy.position.set(p.x, p.y - 0.03, p.z);
        dummy.rotation.set((rng() - 0.5) * 0.16, p.rot, (rng() - 0.5) * 0.16);
        dummy.scale.set(p.s, p.h / 0.58, p.s);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        tmpC.copy(colB).lerp(colA, p.tint);
        im.setColorAt(i, tmpC);
        dirtArr[i] = p.dirt;
      });
      im.geometry = geo.clone();
      im.geometry.setAttribute('aDirt', new THREE.InstancedBufferAttribute(dirtArr, 1));
      im.receiveShadow = true; im.castShadow = false;
      im.frustumCulled = false;
      group.add(im);
      chunks.push({ im: im, x: ccx, z: ccz, full: pts.length });
      total += pts.length;
      if (typeof VEG_DENSITY_IMS !== 'undefined') VEG_DENSITY_IMS.push({ im: im, full: pts.length });
    }
  }
  /* Ground dirt decal — the SAME groundDirt() the blades sample,
     painted onto a terrain-following sheet, so the earth itself
     turns where the blades thin. aGround (baked per-vertex) now
     obeys the same paved mask: nothing on the plaza disc, a soft
     fade-in past its edge, nothing on roads or in the town plan. */
  var dg = new THREE.PlaneGeometry(248, 248, 108, 108);
  dg.rotateX(-Math.PI / 2);
  var dp = dg.attributes.position;
  var aGround = new Float32Array(dp.count);
  for (var vi = 0; vi < dp.count; vi++){
    var vx = dp.getX(vi), vz = dp.getZ(vi);
    dp.setY(vi, groundY(vx, vz) + 0.045);
    var open = 1;
    var rr = Math.hypot(vx, vz);
    open *= Math.min(1, Math.max(0, (rr - (PLAZA_R + 0.6)) / 3.0));   // fade in beyond the plaza edge
    if (rr > 121) open = 0;
    var dr = distToRoad(vx, vz);
    open *= Math.min(1, Math.max(0, (dr - 4.6) / 3.0));
    if (typeof inTownPlan === 'function' && inTownPlan(vx, vz, 0.5)) open = 0;
    if (isWet(vx, vz, 0.6)) open = 0;
    aGround[vi] = open;
  }
  dg.setAttribute('aGround', new THREE.BufferAttribute(aGround, 1));
  dg.computeVertexNormals();
  var dirtU2 = DIRT_UNIFORMS();
  var decalMat = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uDirtStrength: { value: 0.52 } }, dirtU2),
    vertexShader: [
      'attribute float aGround; varying vec3 vWp; varying float vG;',
      'void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; vG = aGround; gl_Position = projectionMatrix * viewMatrix * wp; }'
    ].join('\n'),
    fragmentShader: [
      'uniform float uDirtStrength;',
      DIRT_GLSL,
      'varying vec3 vWp; varying float vG;',
      'void main(){',
      '  float d = groundDirt(vWp.xz);',
      '  float a = d * vG * uDirtStrength;',
      '  if (a < 0.004) discard;',
      '  gl_FragColor = vec4(uDirtColor, a);',
      '}'
    ].join('\n'),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  var decal = new THREE.Mesh(dg, decalMat);
  decal.renderOrder = 1; decal.frustumCulled = false; decal.name = 'sfx-dirt-decal';
  group.add(decal);
  scene.add(group);
  SFX.grass = { group: group, chunks: chunks, decal: decal };
  SFX.stats.grassBlades = total;
  SFX.stats.grassChunks = chunks.length;
  return total > 0;
}

/* ============================================================
   MAIN LOOP — time, ripple emission, culling
   ============================================================ */
var _lastT = performance.now(), _emitAcc = 0, _cullAcc = 0;
var _entState = new Map();
function entKey(o){ return o.uuid; }
function rippleTick(dt){
  _emitAcc += dt;
  if (_emitAcc < 0.15) return;
  _emitAcc = 0;
  var ents = [];
  if (typeof playerMesh !== 'undefined' && playerMesh) ents.push(playerMesh);
  if (typeof kinariMesh !== 'undefined' && kinariMesh) ents.push(kinariMesh);
  if (typeof wildKinari !== 'undefined' && wildKinari) wildKinari.forEach(function(w){ if (w && w.mesh) ents.push(w.mesh); });
  ents.forEach(function(o){
    var p = o.position; if (!p) return;
    // the Aurora Lake is ice — nothing ripples on it
    if (Math.hypot(p.x - FROST_C.x, p.z - FROST_C.z) < FROST_C.r + 8) return;
    var wet = false;
    try { wet = isWet(p.x, p.z, 0) && p.y < 1.4; } catch (e) {}
    var st = _entState.get(entKey(o));
    if (!st){ st = { wet: false, x: p.x, z: p.z, last: -10 }; _entState.set(entKey(o), st); }
    if (wet){
      var moved = Math.hypot(p.x - st.x, p.z - st.z);
      if ((!st.wet || moved > 1.15) && SFX.time.value - st.last > 0.55){
        addRipple(p.x, p.z, st.wet ? 0.8 : 1.0);
        st.x = p.x; st.z = p.z; st.last = SFX.time.value;
      }
    }
    st.wet = wet;
  });
  /* V2.6.51: wild Kinari despawn as Phil wanders — their state
     entries were never pruned, so the map grew all session.
     Cap it, oldest first (Map keeps insertion order). */
  if (_entState.size > 300){
    var drop = _entState.size - 300, kit = _entState.keys();
    while (drop-- > 0) _entState.delete(kit.next().value);
  }
}
function cullTick(dt){
  _cullAcc += dt;
  if (_cullAcc < 0.2) return;
  _cullAcc = 0;
  var cam = (typeof camera !== 'undefined' && camera) ? camera : null;
  if (!cam) return;
  var cx = cam.position.x, cz = cam.position.z;
  if (SFX.grass) SFX.grass.chunks.forEach(function(c){
    var d2 = (c.x - cx) * (c.x - cx) + (c.z - cz) * (c.z - cz);
    c.im.visible = d2 < 135 * 135;   // the game's ~100 m rule, with margin for chunk size
  });
  if (SFX.depth) SFX.bodies.forEach(function(b){
    if (b.overlay) b.overlay.visible = bodyGateDist(b, cx, cz) < SFX.activeR + 60;
  });
}
function loop(){
  requestAnimationFrame(loop);
  var now = performance.now();
  var dt = Math.min(0.05, (now - _lastT) / 1000); _lastT = now;
  SFX.time.value += dt;
  SFX.timeSlow.value += dt * 0.045;   // the Aurora Lake barely breathes
  /* V2.6.51: one full clean session (5 min in-world, depth
     system live, no context loss) earns the safe-mode flag
     back — a single transient loss must not disable the
     shoreline glow forever. */
  if (!SFX.safeCleared && SFX.ready && !SFX.depthOff && SFX.time.value > 300){
    SFX.safeCleared = true;
    try { localStorage.removeItem('eou-sfx-safemode'); } catch (e) {}
  }
  if (SFX.ready){ rippleTick(dt); cullTick(dt); }
}

/* ---------------- boot ---------------- */
var _bootTries = 0;
var _bootTimer = setInterval(function(){
  _bootTries++;
  if (_bootTries > 450){ clearInterval(_bootTimer); return; }  // ~3 min give-up
  if (!globalsReady()) return;
  adoptPass();
  armContextWatch();
  if (!SFX.depth && !SFX.depthOff && rendererRef()){
    if (buildDepthIntersection()) hookRenderer();
  }
  if (!SFX.grass && typeof SOLIDS_READY !== 'undefined' && SOLIDS_READY){
    if (buildGrass()){ SFX.ready = true; clearInterval(_bootTimer); }
  }
}, 400);
/* late-appearing water (region towns build after the hub) still
   gets adopted: a slow sweep for the first ten minutes */
var _adoptSlow = setInterval(function(){ try { adoptPass(); } catch (e) {} }, 3000);
setTimeout(function(){ clearInterval(_adoptSlow); }, 600000);
requestAnimationFrame(loop);

/* ---------------- test hooks ---------------- */
window.__stylizedFX = {
  stats: function(){
    return {
      ready: SFX.ready,
      bodies: SFX.counts, bodiesTotal: SFX.bodies.length,
      activeRadius: SFX.activeR,
      depthPasses: SFX.stats.depthPasses, depthOff: SFX.depthOff, depthErrs: SFX.depthErrs, ripplesEmitted: SFX.stats.ripplesEmitted,
      grassBlades: SFX.stats.grassBlades, grassChunks: SFX.stats.grassChunks,
      phoneLite: SFX_PHONE_LITE,
      time: +SFX.time.value.toFixed(2)
    };
  },
  ripple: function(x, z){ addRipple(x, z, 1); },
  /* The paved-mask proof: walk every planted blade (full count,
     not the quality-scaled visible count) and test its position
     against the roads-and-pavements mask. violations must be 0. */
  maskAudit: function(){
    if (!SFX.grass) return { ready: false };
    var total = 0, viol = [], byReason = {};
    var m = new THREE.Matrix4(), v = new THREE.Vector3();
    SFX.grass.chunks.forEach(function(c){
      for (var i = 0; i < c.full; i++){
        c.im.getMatrixAt(i, m); v.setFromMatrixPosition(m);
        total++;
        var why = sfxPaved(v.x, v.z);
        if (why){ viol.push({ x: +v.x.toFixed(1), z: +v.z.toFixed(1), why: why }); byReason[why] = (byReason[why] || 0) + 1; }
      }
    });
    return { total: total, violations: viol.length, byReason: byReason, sample: viol.slice(0, 10) };
  },
  state: SFX
};
window.StylizedFX = window.__stylizedFX;
})();
