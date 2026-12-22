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

var VARIANTS = ['npc-explorer','npc-innkeeper',
  'npc-gardener','npc-healer','npc-keeper','npc-warden','npc-robe',
  'npc-apron','npc-severance','hero-kaen','hero-chairman'];
if(window.EoUAssets && EoUAssets.manifest){
  VARIANTS.forEach(function(v){
    EoUAssets.manifest['humanoid-'+v] = {
      url:'assets/models/humanoid-'+v+'.glb.b64', label:'Blender V4 humanoid '+v };
  });
}
/* V2.6.15/16 rig comparison (RETIRED in V2.6.20): the Meshy characters
   shipped on both our 16-bone rig and Meshy's own 24-bone meshyrig
   (Idle/Walk/Run clips only), switchable in Settings -> Graphics ->
   Explorer Model. V2.6.20: Phil picked the Meshy rig — the player is
   ALWAYS the Meshy variant for boy and girl, the Ours player models
   (humanoid-player-boy / humanoid-player-girl) are no longer loaded,
   and the Settings switch is gone. A stored explorerModel value in an
   old save/settings blob is simply ignored. */
/* V2.6.21: the player models ship under VERSIONED filenames. The
   V2.6.20 build re-used the previous generation's filenames, so
   devices that had cached those files kept serving the old models
   (and the pre-load stand-in read as "the old editable-clothes
   model"). New name = no cache anywhere can serve the old bytes.
   V2.6.22: renamed AGAIN (v2622) — the v2621 delivery still reached
   Phil's phone as the stand-in, so no URL from the previous build
   is re-used for the player models or for any game script.
   V2.6.23: the two player models ship CHUNKED — each .b64 is split
   into <=4 MB ordered parts (see EoUGLB.fetchAssetParts in
   sculpt.js) because the GitHub push route rejects single request
   bodies over ~5 MB and both models exceed that (6.7 / 10.2 MB).
   The loader concatenates the parts' base64 text and decodes once,
   so the GLBs are byte-identical to the V2.6.22 single files. */
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['humanoid-player-boy-meshy'] = {
    parts:['assets/models/humanoid-player-boy-meshy-v2646.glb.b64.part1',
           'assets/models/humanoid-player-boy-meshy-v2646.glb.b64.part2',
           'assets/models/humanoid-player-boy-meshy-v2646.glb.b64.part3'],
    label:'Meshy-rigged humanoid player-boy (V2.6.46 redesign, chunked, appearance masks)' };
  EoUAssets.manifest['humanoid-player-girl-meshy'] = {
    parts:['assets/models/humanoid-player-girl-meshy-v2630.glb.b64.part1',
           'assets/models/humanoid-player-girl-meshy-v2630.glb.b64.part2',
           'assets/models/humanoid-player-girl-meshy-v2630.glb.b64.part3',
           'assets/models/humanoid-player-girl-meshy-v2630.glb.b64.part4'],
    label:'Meshy-rigged humanoid player-girl (V2.6.30, chunked, appearance masks + ponytail split)' };
}
/* V2.6.27: three Meshy NPCs join the players — the market stallholder
   boy and girl (Phil's reference art, distinct characters) and Elder
   Kaen. Same delivery pattern as the players: chunked .b64 parts,
   baked Meshy materials kept, procedural/Blender fallback retained
   until the template lands. */
var MESHY_NPC_VARIANTS = ['npc-marketboy-meshy','npc-marketgirl-meshy','hero-kaen-meshy',
  'npc-tila-meshy','npc-sella-meshy','npc-keeper-meshy','npc-herald-meshy',
  'hero-chairman-meshy','npc-fen-meshy','npc-pell-meshy','npc-mira-meshy',
  'npc-joren-meshy','npc-alba-meshy','npc-fenwick-meshy','npc-tamsin-meshy',
  'npc-wren-meshy','npc-rurik-meshy','npc-nia-meshy','npc-cole-meshy',
  'npc-haldor-meshy','npc-petra-meshy',
  /* V2.6.41: the 36 conversion designs — every remaining legacy NPC. */
  'npc-flight-keeper-meshy',
  'npc-rowan-greenhollow-meshy','npc-maren-azure-meshy','npc-bramwell-stonefall-meshy',
  'npc-sable-stormvale-meshy','npc-asha-embercrag-meshy','npc-wrenna-skyridge-meshy',
  'npc-ilya-frostmere-meshy','npc-odette-duskmire-meshy',
  'npc-guide-azure-meshy','npc-guide-stonefall-meshy','npc-guide-stormvale-meshy',
  'npc-guide-skyridge-meshy','npc-guide-frostmere-meshy','npc-guide-duskmire-meshy',
  'npc-innkeeper-meshy','npc-kinari-centre-keeper-meshy','npc-healer-meshy',
  'npc-trials-coordinator-meshy','npc-sanctuary-warden-meshy','npc-keeper-lira-meshy',
  'npc-ranger-bram-meshy',
  'npc-essence-researcher-meshy','npc-construct-engineer-meshy','npc-trial-observer-meshy',
  'npc-containment-handler-meshy',
  'npc-fern-greenhollow-meshy','npc-tomas-azure-meshy','npc-greta-stonefall-meshy',
  'npc-vessa-stormvale-meshy','npc-hollis-embercrag-meshy','npc-sanna-frostmere-meshy',
  'npc-moth-duskmire-meshy',
  'npc-poppy-greenhollow-meshy','npc-bibi-azure-meshy','npc-ivo-stormvale-meshy'];
/* V2.6.31: the 18 named NPCs are Meshy characters too, routed by their
   exact in-game name (opts.name) ahead of the family/hero routing, so
   each named NPC keeps its existing identity, position and dialogue —
   only the body changes. The Chairman arrives via opts.hero='chairman'
   but is caught here by name first. */
var NAMED_MESHY_NPCS = {
  'Warden Tila':'npc-tila-meshy',
  'Sella the Herbalist':'npc-sella-meshy',
  'Crosshaven Keeper':'npc-keeper-meshy',
  'Unity Trials Herald':'npc-herald-meshy',
  'The Chairman':'hero-chairman-meshy',
  'Scout Fen':'npc-fen-meshy',
  'Pell the Cartographer':'npc-pell-meshy',
  'Mira the Trader':'npc-mira-meshy',
  'Joren the Scout':'npc-joren-meshy',
  'Sister Alba':'npc-alba-meshy',
  'Old Fenwick':'npc-fenwick-meshy',
  'Tamsin the Bard':'npc-tamsin-meshy',
  'Wren the Courier':'npc-wren-meshy',
  'Rurik the Smith':'npc-rurik-meshy',
  'Nia the Fisher':'npc-nia-meshy',
  'Brother Cole':'npc-cole-meshy',
  'Haldor the Pilgrim':'npc-haldor-meshy',
  'Petra the Herbalist':'npc-petra-meshy',
  /* V2.6.41: trial keepers (TRIAL_DEFS keeper names), Crosshaven folk,
     Severance agents, regional role NPCs and quest givers — routed by
     their exact in-game name, same as the V2.6.31 batch. The Guild
     Clerk shares the innkeeper model (Phil's interior-staff rule). */
  'Keeper Rowan':'npc-rowan-greenhollow-meshy',
  'Keeper Maren':'npc-maren-azure-meshy',
  'Keeper Bramwell':'npc-bramwell-stonefall-meshy',
  'Keeper Sable':'npc-sable-stormvale-meshy',
  'Keeper Asha':'npc-asha-embercrag-meshy',
  'Keeper Wrenna':'npc-wrenna-skyridge-meshy',
  'Keeper Ilya':'npc-ilya-frostmere-meshy',
  'Keeper Odette':'npc-odette-duskmire-meshy',
  'Trials Coordinator':'npc-trials-coordinator-meshy',
  'Sanctuary Warden':'npc-sanctuary-warden-meshy',
  'Keeper Lira':'npc-keeper-lira-meshy',
  'Ranger Bram':'npc-ranger-bram-meshy',
  'Essence Researcher':'npc-essence-researcher-meshy',
  'Construct Engineer':'npc-construct-engineer-meshy',
  'Trial Observer':'npc-trial-observer-meshy',
  'Containment Handler':'npc-containment-handler-meshy',
  'Fern the Sanctuary Gardener':'npc-fern-greenhollow-meshy',
  'Tomas the Harbour Keeper':'npc-tomas-azure-meshy',
  'Greta the Stonemason':'npc-greta-stonefall-meshy',
  'Vessa the Storm Warden':'npc-vessa-stormvale-meshy',
  'Hollis the Forge Tender':'npc-hollis-embercrag-meshy',
  'Sanna the Trail Guide':'npc-sanna-frostmere-meshy',
  'Moth the Marsh Herbalist':'npc-moth-duskmire-meshy',
  "Warden Tila's Gardener, Poppy":'npc-poppy-greenhollow-meshy',
  'Harbour Cook, Bibi':'npc-bibi-azure-meshy',
  'Stormglass Maker, Ivo':'npc-ivo-stormvale-meshy',
  'Guild Clerk':'npc-innkeeper-meshy'
};
/* V2.6.41: region guides are unnamed in code ('<Region> Guide',
   role 'guide') — one Meshy guide per region, routed by name. */
var GUIDE_MESHY_NPCS = {
  'Azure Reach Guide':'npc-guide-azure-meshy',
  'Stonefall Guide':'npc-guide-stonefall-meshy',
  'Stormvale Guide':'npc-guide-stormvale-meshy',
  'Skyridge Guide':'npc-guide-skyridge-meshy',
  'Frostmere Guide':'npc-guide-frostmere-meshy',
  'Duskmire Guide':'npc-guide-duskmire-meshy'
};
if(window.EoUAssets && EoUAssets.manifest){
  EoUAssets.manifest['humanoid-npc-marketboy-meshy'] = {
    parts:['assets/models/humanoid-npc-marketboy-meshy-v2627.glb.b64.part1',
           'assets/models/humanoid-npc-marketboy-meshy-v2627.glb.b64.part2',
           'assets/models/humanoid-npc-marketboy-meshy-v2627.glb.b64.part3'],
    label:'Meshy-rigged market boy stallholder (V2.6.27, chunked)' };
  EoUAssets.manifest['humanoid-npc-marketgirl-meshy'] = {
    parts:['assets/models/humanoid-npc-marketgirl-meshy-v2627.glb.b64.part1',
           'assets/models/humanoid-npc-marketgirl-meshy-v2627.glb.b64.part2',
           'assets/models/humanoid-npc-marketgirl-meshy-v2627.glb.b64.part3'],
    label:'Meshy-rigged market girl stallholder (V2.6.27, chunked)' };
  EoUAssets.manifest['humanoid-hero-kaen-meshy'] = {
    parts:['assets/models/humanoid-hero-kaen-meshy-v2628.glb.b64.part1',
           'assets/models/humanoid-hero-kaen-meshy-v2628.glb.b64.part2',
           'assets/models/humanoid-hero-kaen-meshy-v2628.glb.b64.part3'],
    label:'Meshy-rigged Elder Kaen (V2.6.28, chunked)' };
  /* V2.6.31: the 18 named NPCs, same chunked delivery pattern. The 7
     caped NPCs (tila/fen/joren/alba/fenwick/wren/haldor) carry their
     cape as a separate spine-weighted mesh inside the same GLB, and
     Haldor's staff is a rigid hand-bone prop inside his GLB. */
  ['tila','sella','keeper','herald','fen','pell','mira','joren','alba',
   'fenwick','tamsin','wren','rurik','nia','cole','haldor','petra'].forEach(function(s){
    EoUAssets.manifest['humanoid-npc-'+s+'-meshy'] = {
      parts:['assets/models/humanoid-npc-'+s+'-meshy-v2631.glb.b64.part1',
             'assets/models/humanoid-npc-'+s+'-meshy-v2631.glb.b64.part2',
             'assets/models/humanoid-npc-'+s+'-meshy-v2631.glb.b64.part3'],
      label:'Meshy-rigged named NPC '+s+' (V2.6.31, chunked)' };
  });
  EoUAssets.manifest['humanoid-hero-chairman-meshy'] = {
    parts:['assets/models/humanoid-hero-chairman-meshy-v2631.glb.b64.part1',
           'assets/models/humanoid-hero-chairman-meshy-v2631.glb.b64.part2',
           'assets/models/humanoid-hero-chairman-meshy-v2631.glb.b64.part3'],
    label:'Meshy-rigged The Chairman (V2.6.31, chunked)' };
  /* V2.6.41: the 36 conversion models, same chunked delivery pattern
     (3 parts each, roundtrip-verified at build time). */
  ['flight-keeper','rowan-greenhollow','maren-azure','bramwell-stonefall',
   'sable-stormvale','asha-embercrag','wrenna-skyridge','ilya-frostmere',
   'odette-duskmire','guide-azure','guide-stonefall','guide-stormvale',
   'guide-skyridge','guide-frostmere','guide-duskmire','innkeeper',
   'kinari-centre-keeper','healer','trials-coordinator','sanctuary-warden',
   'keeper-lira','ranger-bram','essence-researcher','construct-engineer',
   'trial-observer','containment-handler','fern-greenhollow','tomas-azure',
   'greta-stonefall','vessa-stormvale','hollis-embercrag','sanna-frostmere',
   'moth-duskmire','poppy-greenhollow','bibi-azure','ivo-stormvale'].forEach(function(s){
    EoUAssets.manifest['humanoid-npc-'+s+'-meshy'] = {
      parts:['assets/models/humanoid-npc-'+s+'-meshy-v2641.glb.b64.part1',
             'assets/models/humanoid-npc-'+s+'-meshy-v2641.glb.b64.part2',
             'assets/models/humanoid-npc-'+s+'-meshy-v2641.glb.b64.part3'],
      label:'Meshy-rigged NPC '+s+' (V2.6.41, chunked)' };
  });
}
function isMeshyVariant(variant){
  return isPlayerVariant(variant) || MESHY_NPC_VARIANTS.indexOf(variant) >= 0;
}
var TEX_ZONES = ['jacket','shirt','trousers','boots','hair','pack','leather','dark','apron'];
var templates = {};   // variant -> {scene, clips} | 'loading' | 'failed'
/* V3.1.3 phone tailoring round 2 (phones only): fallback-as-LOD +
   streamed swaps + far-content unload, mirroring kinari-v4. On
   phones a non-player Meshy swap only happens within 100 m of
   the player (the procedural stand-in is the distant view),
   leaving past 140 m reverts to the stand-in, and a variant
   template with no instance near is unloaded entirely. Player
   variants are exempt: they always take the original path,
   stand-in hiding and retries included. Desktop: flag off,
   everything below is inert. */
var H4_PHONE = false;
try { H4_PHONE = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
var lodInstsH = [];   // {group, fallback, variant, family, args, tpl, swapped, model, loading, born}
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
function isPlayerVariant(variant){
  return variant === 'player-boy-meshy' || variant === 'player-girl-meshy';
}
function notifyPlayerReady(variant){
  if(!isPlayerVariant(variant)) return;
  var gender = variant === 'player-girl-meshy' ? 'girl' : 'boy';
  if(typeof window.__eouOnPlayerModelReady === 'function'){
    try { window.__eouOnPlayerModelReady(gender); } catch(e){}
  }
}
var bgRetries = {};   // variant -> background retry count (player variants)
/* V3.2.2 (phones): proximity gate + live distance priority for
   non-player variants, mirroring kinari-v4's species gate.
   V3.2.1 shipped with NO gate here: every NPC variant in the
   world — 55 variants, ~570 MB of base64 — started downloading
   at world build, at the build queue's lowest priority, through
   a FIFO fetch gate, so the variant of the NPC standing in front
   of the player queued behind the whole world's downloads and
   encounter swaps effectively never landed. Now a variant only
   loads when one of its instances is within 600 m of the player
   (or on screen in a preview/portrait); otherwise the request
   parks and a 2 s watch starts it as the player approaches, and
   the load carries the variant's live nearest-instance distance
   as its fetch/build priority. Player variants are never gated.
   The gate is evaluated over REGISTERED instances (lodInstsH);
   an instance counts once it has been placed (has a parent) —
   world.js positions each NPC right after building it, and the
   2 s watch re-evaluates with settled positions, so the fact
   that buildV4 runs a moment before placement cannot ungate
   the world. */
function __variantNearDist(variant){
  var best = Infinity, anyPlaced = false;
  for(var i = 0; i < lodInstsH.length; i++){
    var e = lodInstsH[i];
    if(e.variant !== variant) continue;
    if(!e.group.parent) continue;           /* not placed yet */
    anyPlaced = true;
    if(!__lodInWorldH(e.group)) return 0;   /* preview/portrait: on screen */
    var d2 = __lodDist2H(e.group);
    if(d2 < best) best = d2;
  }
  if(!anyPlaced) return Infinity;
  return Math.sqrt(best);
}
function __lodPriH(variant){
  var d = __variantNearDist(variant);
  return d === Infinity ? 5000 : d;
}
/* V3.2.5: proximity-gate radius (600 m on foot, 170 m in balloon
   flight — see sculpt.js __eouGateRadius) and its square. */
function __gateRH(){
  return (typeof window.__eouGateRadius === 'function') ? window.__eouGateRadius() : 600;
}
function __gateR2H(){
  var r = __gateRH();
  return r * r;
}
var __gateSetH = {}, __gateTimerH = null;
function __watchGateH(variant){
  __gateSetH[variant] = true;
  if(__gateTimerH) return;
  __gateTimerH = setInterval(function(){
    var any = false;
    Object.keys(__gateSetH).forEach(function(v){
      any = true;
      if(__variantNearDist(v) < __gateRH()){
        delete __gateSetH[v];
        if(templates[v] === 'loading'){ templates[v] = undefined; loadTemplate(v); }
      }
    });
    if(!any){ clearInterval(__gateTimerH); __gateTimerH = null; }
  }, 2000);
}
function loadTemplate(variant, attempt){
  if(templates[variant] && templates[variant] !== 'loading')
    return Promise.resolve(templates[variant] === 'failed' ? null : templates[variant]);
  if(templates[variant] === 'loading')
    return new Promise(function(res){ (waiters[variant] = waiters[variant]||[]).push(res); });
  /* V3.2.2 gate: park far variants until the player approaches.
     V3.2.5: the radius is __gateRH() — 170 m during balloon
     flight, so a flight only starts loads for the ground below,
     the origin and (on descent) the destination. */
  if(H4_PHONE && !isPlayerVariant(variant) && !attempt && __variantNearDist(variant) >= __gateRH()){
    templates[variant] = 'loading';
    __watchGateH(variant);
    return new Promise(function(res){ (waiters[variant] = waiters[variant]||[]).push(res); });
  }
  templates[variant] = 'loading';
  var entry = (window.EoUAssets && EoUAssets.manifest['humanoid-'+variant]) || {};
  var url = entry.parts || entry.url
    || ('assets/models/humanoid-'+variant+'.glb.b64');
  /* V2.6.22: the Meshy player models keep their own baked material —
     the twelve zone/face textures are NEVER used for them. The old
     code still gated the player swap on all twelve texture fetches
     resolving (Promise.all): on a phone busy building the world, one
     stalled texture fetch left the template 'loading' forever and
     the procedural stand-in on screen permanently, with no error.
     Player variants now wait for their GLB only. */
  var texLoads = isMeshyVariant(variant) ? []
    : TEX_ZONES.concat(['face-bright','face-calm','face-bold']).map(loadTexture);
  /* V3.2.2: non-player variants carry their live nearest-instance
     distance as priority (a function — re-evaluated as the player
     moves); player variants keep the bypass value. */
  var __priH = !H4_PHONE ? undefined
    : (isPlayerVariant(variant) ? -1000000 : (function(){ return __lodPriH(variant); }));
  /* V3.2.5: dropIf for non-player variants — dropped by sculpt.js
     if the variant's live nearest-instance distance passes the
     800 m unload radius before fetch/build; the catch re-parks.
     Player variants bypass the queue and never drop. */
  return Promise.all([EoUGLB.loadGLB(url, __priH, (!isPlayerVariant(variant)) ? { dropIf: (function(){ return __lodPriH(variant) > 800; }) } : undefined)].concat(texLoads)).then(function(res){
    var tpl = res[0];
    tpl.__govUrl = Array.isArray(url) ? url[0] : url; /* V3.2.4: governor accounting key */
    tpl.scene.traverse(function(o){
      if(o.isMesh){ o.geometry.userData.shared = true;
        if(o.isSkinnedMesh){
          if(!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          var __bs = o.geometry.boundingSphere;
          o.boundingSphere = new THREE.Sphere(__bs.center.clone(), __bs.radius*1.45 + 0.35);
        } }
    });
    /* V2.6.12/V2.6.15: Meshy-generated player models keep their own
       baked PBR material/texture instead of the zone toon materials
       (honoured in applyVariant). */
    tpl.meshy = (variant === 'player-boy' || variant === 'player-boy-meshy'
      || variant === 'player-girl' || variant === 'player-girl-meshy'
      || isMeshyVariant(variant));
    /* The Meshy-rig GLBs are authored 1.80 units tall, ours 2.05 — scale
       the Meshy variants up so both stand the same height in game. */
    if(variant === 'player-boy-meshy' || variant === 'player-girl-meshy'
      || isMeshyVariant(variant))
      tpl.heightFix = 2.05/1.80;
    templates[variant] = tpl;
    bgRetries[variant] = 0;
    (waiters[variant]||[]).forEach(function(f){ f(tpl); });
    waiters[variant] = [];
    notifyPlayerReady(variant);
    return tpl;
  }).catch(function(err){
    /* V3.2.5: a dropped (stale) request is NOT a failure — clear
       the loading mark and re-park on the gate watch, which will
       start the load again if the player comes back into ring.
       (Player variants never carry dropIf, so they never land
       here.) */
    if(err && err.dropped){
      /* the gate watch only restarts variants parked in the
         'loading' state (its own parking convention) */
      templates[variant] = 'loading';
      (waiters[variant]||[]).forEach(function(f){ f(null); });
      waiters[variant] = [];
      __watchGateH(variant);
      return null;
    }
    /* V2.6.21: a player model that fails to fetch (slow/flaky
       connection on a phone) used to leave the procedural stand-in
       on screen forever, silently. Retry the player variants once
       before giving up and keeping the fallback. */
    if(isPlayerVariant(variant) && !attempt){
      templates[variant] = undefined;
      if(window.console) console.warn('[V4 humanoid] '+variant+' GLB failed ('+err.message+') — retrying once.');
      return new Promise(function(res){
        setTimeout(function(){ loadTemplate(variant, 1).then(res); }, 2000);
      });
    }
    templates[variant] = 'failed';
    if(window.console) console.warn('[V4 humanoid] '+variant+' GLB failed ('+err.message+') — procedural fallback kept.');
    (waiters[variant]||[]).forEach(function(f){ f(null); });
    waiters[variant] = [];
    notifyPlayerReady(variant);
    /* V2.6.22: 'failed' used to be terminal for the whole session —
       one transient failure on a phone (network stall, memory
       pressure during the world build) meant the stand-in stayed
       forever. Player variants now clear the failed state and retry
       in the background (up to 6 times, 20s apart); when a retry
       lands, notifyPlayerReady fires again and the world/preview
       rebuild hooks swap the real model in wherever the stand-in
       is still standing. */
    if(isPlayerVariant(variant)){
      bgRetries[variant] = (bgRetries[variant]||0) + 1;
      if(bgRetries[variant] <= 6){
        var failedVariant = variant, retryNo = bgRetries[variant];
        setTimeout(function(){
          if(templates[failedVariant] === 'failed'){
            templates[failedVariant] = undefined;
            if(window.console) console.warn('[V4 humanoid] '+failedVariant+' background retry '+retryNo+'/6.');
            loadTemplate(failedVariant);
          }
        }, 20000);
      }
    }
    return null;
  });
}
function templateState(variant){
  var t = templates[variant];
  if(!t) return 'idle';
  if(t === 'loading') return 'loading';
  if(t === 'failed') return 'failed';
  return 'loaded';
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
    if(!tpl.meshy) o.material = zoneMaterial(matZone, pal, face); // Meshy models keep their baked material
    o.castShadow = !H4_PHONE; o.receiveShadow = true; // V3.1.3: phones — born non-casting, world.js tailor sweep owns caster flags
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
  var S = 1.14 * (tpl.heightFix || 1);
  model.scale.set(S*bf, S*height, S*bf);
  group.add(model);
  group.userData.v4model = model; // V3.1.3: lets the phone LOD sweep find/revert this swap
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
  /* V2.6.30: player-only appearance (tints, glasses, hair pieces) on
     the Meshy models; NPC Meshy variants are never touched. */
  if(opts.player && tpl.meshy){
    try { applyMeshyAppearance(group, model, opts, skin, hairColor, hairStyle, pal.jacket); }
    catch(e){ if(window.console) console.warn('[V2.6.30 appearance] ' + e.message); }
  }
  stats.swapped++;
}

/* ---------- V2.6.30: real appearance on the Meshy player models ----------
   The v2630 player GLBs carry a COLOR_0 mask (R skin, G hair, B iris;
   painted face features — brows/mouth/lashes — encoded as a 0.55 band
   in R). The EoUGLB loader maps COLOR_0 to the 'color' attribute and
   sets vertexColors=true, so the stock shader would multiply the mask
   straight into the diffuse. For the PLAYER's Meshy instances only,
   the material is cloned and its colour step replaced with mask-driven
   tints: skin tone by ratio against the model's native skin, hair and
   iris by luminance-preserving colourise, face (bright/calm/bold) by
   strengthening/softening the feature band. Glasses and hair-style
   pieces are small props parented to the Head bone. Calibration values
   were measured from the shipped GLBs' own atlases (offline bake). */
var MESHY_APP = {
  boy:  { skinBase:'#f6ccb4', hairBase:'#532311', irisBase:'#5f2716',
          eye:[0.002,0.109,0.101], eyeSpan:0.050, top:0.353, pony:false },
  girl: { skinBase:'#ecb699', hairBase:'#6f3119', irisBase:'#6c473f',
          eye:[0.000,0.123,0.102], eyeSpan:0.0715, top:0.362, pony:true }
};
function appLum(c){ return 0.299*c.r + 0.587*c.g + 0.114*c.b; }
function patchMeshyMaterial(mat, app, cal){
  var m = mat.clone();
  /* V3.2.1: the mask shader below reads vColor, which three only
     declares when the material has vertexColors=true. The boy's
     material reached this patch with the flag lost (his in-world
     program failed to compile — 'vColor: undeclared identifier' —
     leaving only the dark outline hull visible: the all-black
     character in V3.2.0). The patch's contract requires the flag,
     so the patch now guarantees it on its own clone. */
  m.vertexColors = true;
  var skinBase = new THREE.Color(cal.skinBase), hairBase = new THREE.Color(cal.hairBase), irisBase = new THREE.Color(cal.irisBase);
  var skinT = new THREE.Color(app.skin), hairT = new THREE.Color(app.hairColor), eyeT = new THREE.Color(app.eyeColor);
  function ratio(t, b){ return Math.min(1.7, Math.max(0.3, t / Math.max(b, 0.02))); }
  var U = {
    uSkinRatio: { value: new THREE.Vector3(ratio(skinT.r, skinBase.r), ratio(skinT.g, skinBase.g), ratio(skinT.b, skinBase.b)) },
    uHairColor: { value: hairT },
    uHairBaseLum: { value: Math.max(appLum(hairBase), 0.03) },
    uEyeColor: { value: eyeT },
    uEyeBaseLum: { value: Math.max(appLum(irisBase), 0.05) },
    uFaceAmt: { value: app.face === 'bold' ? 0.38 : (app.face === 'calm' ? -0.55 : 0.10) }
  };
  m.userData.eouApp = U;
  m.onBeforeCompile = function(sh){
    Object.keys(U).forEach(function(k){ sh.uniforms[k] = U[k]; });
    sh.fragmentShader = ('uniform vec3 uSkinRatio;\nuniform vec3 uHairColor;\nuniform float uHairBaseLum;\nuniform vec3 uEyeColor;\nuniform float uEyeBaseLum;\nuniform float uFaceAmt;\n' + sh.fragmentShader)
      .replace('#include <color_fragment>', [
        '{',
        ' vec3 eouTex = diffuseColor.rgb;',
        ' float eouLum = dot(eouTex, vec3(0.299, 0.587, 0.114));',
        ' float skinW = smoothstep(0.78, 0.95, vColor.r);',
        ' float featW = smoothstep(0.34, 0.48, vColor.r) * (1.0 - smoothstep(0.62, 0.78, vColor.r));',
        ' vec3 eouCol = mix(eouTex, eouTex * uSkinRatio, skinW);',
        ' vec3 eouHair = uHairColor * clamp(eouLum / uHairBaseLum, 0.12, 2.8);',
        ' eouCol = mix(eouCol, eouHair, clamp(vColor.g, 0.0, 1.0));',
        ' vec3 eouEye = uEyeColor * clamp(eouLum / uEyeBaseLum, 0.10, 2.2);',
        ' eouCol = mix(eouCol, eouEye, clamp(vColor.b, 0.0, 1.0));',
        ' eouCol *= (1.0 - uFaceAmt * featW * (1.0 - vColor.b));',
        ' diffuseColor.rgb = eouCol;',
        '}'
      ].join('\n'));
  };
  m.customProgramCacheKey = function(){ return 'eou-app2630'; };
  return m;
}
function appPropMat(color, rough){
  return new THREE.MeshStandardMaterial({ color:color, roughness:(rough == null ? 0.55 : rough), metalness:0.05, envMapIntensity:0.55 });
}
function buildGlasses(cal){
  var g = new THREE.Group();
  var frame = appPropMat(0x2e2019, 0.35);
  var lensM = new THREE.MeshStandardMaterial({ color:0xd8eef2, roughness:0.08, metalness:0, transparent:true, opacity:0.14, envMapIntensity:0.8, depthWrite:false });
  [-1, 1].forEach(function(s){
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.0435, 0.0055, 8, 24), frame);
    rim.scale.set(1.12, 0.82, 1);
    rim.position.set(s * (cal.eyeSpan + 0.004), 0, 0.004);
    g.add(rim);
    var lens = new THREE.Mesh(new THREE.CircleGeometry(0.040, 24), lensM);
    lens.scale.set(1.12, 0.82, 1);
    lens.position.copy(rim.position);
    g.add(lens);
    var temple = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.007, 0.19), frame);
    temple.position.set(s * (cal.eyeSpan + 0.046), 0.012, -0.085);
    g.add(temple);
  });
  var bridge = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.006, 0.006), frame);
  bridge.position.set(0, 0.010, 0.004); g.add(bridge);
  g.position.set(cal.eye[0], cal.eye[1], cal.eye[2]);
  return g;
}
function buildHairProps(cal, hairMat, capMat){
  var out = {};
  var cap = new THREE.Group();
  var dome = new THREE.Mesh(new THREE.SphereGeometry(0.150, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
  dome.scale.set(1.0, 0.80, 1.06); dome.position.set(0, cal.top - 0.055, -0.008);
  cap.add(dome);
  var brim = new THREE.Mesh(new THREE.BoxGeometry(0.150, 0.009, 0.088), capMat);
  brim.position.set(0, cal.top - 0.085, 0.128); brim.rotation.x = -0.16;
  cap.add(brim);
  var btn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), capMat);
  btn.position.set(0, cal.top + 0.062, -0.008); cap.add(btn);
  out.cap = cap;
  var knot = new THREE.Group();
  var kb = new THREE.Mesh(new THREE.SphereGeometry(0.053, 14, 10), hairMat);
  kb.position.set(0, cal.top + 0.034, -0.018); kb.scale.set(1, 0.85, 1); knot.add(kb);
  var stub = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 0.030, 10), hairMat);
  stub.position.set(0, cal.top + 0.062, -0.018); knot.add(stub);
  out.knot = knot;
  var pony = new THREE.Group();
  [[0.052, 0.000, -0.118], [0.047, -0.085, -0.148], [0.038, -0.170, -0.162], [0.026, -0.245, -0.160]].forEach(function(sg){
    var s = new THREE.Mesh(new THREE.SphereGeometry(sg[0], 12, 10), hairMat);
    s.position.set(0, cal.top + sg[1], sg[2]); s.scale.set(0.82, 1.35, 0.82); pony.add(s);
  });
  out.ponytail = pony;
  var lng = new THREE.Group();
  [-1, 1].forEach(function(s){
    var p = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), hairMat);
    p.scale.set(0.88, 3.6, 0.36); p.position.set(s * 0.058, cal.top - 0.205, -0.118); p.rotation.x = 0.05;
    lng.add(p);
  });
  var sheet = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), hairMat);
  sheet.scale.set(1.0, 1.85, 0.34); sheet.position.set(0, cal.top - 0.185, -0.128);
  lng.add(sheet);
  out.long = lng;
  return out;
}
function applyMeshyAppearance(group, model, opts, skin, hairColor, hairStyle, tunicHex){
  var app = { skin:skin, hairColor:hairColor, face:(opts && opts.face) || 'bright',
              eyeColor:'#4a3220', glasses:false, hairStyle:hairStyle };
  if(typeof window !== 'undefined' && typeof window.__eouAppearance === 'function'){
    var live = null;
    try { live = window.__eouAppearance(); } catch(e){ live = null; }
    if(live){
      if(live.eyeColor) app.eyeColor = live.eyeColor;
      app.glasses = !!live.glasses;
      if(live.face) app.face = live.face;
      if(live.hairStyle) app.hairStyle = live.hairStyle;
      if(live.skin) app.skin = live.skin;
      if(live.hairColor) app.hairColor = live.hairColor;
    }
  }
  var gender = (opts && opts.gender) || 'boy';
  var cal = MESHY_APP[gender] || MESHY_APP.boy;
  var ponyMesh = null;
  model.traverse(function(o){
    if(o.isMesh){
      if(/Outline$/.test(o.name)) return; // outline hulls keep their basic material
      if(o.name === 'ponytail') ponyMesh = o;
      o.material = patchMeshyMaterial(o.material, app, cal);
    }
  });
  var head = null;
  model.traverse(function(o){ if(o.isBone && o.name === 'Head') head = o; });
  if(head){
    model.updateMatrixWorld(true);
    var hq = new THREE.Quaternion(); head.getWorldQuaternion(hq); hq.invert();
    var wrap = new THREE.Group(); wrap.quaternion.copy(hq);
    head.add(wrap);
    var glasses = buildGlasses(cal); glasses.visible = !!app.glasses; wrap.add(glasses);
    var hairMat = appPropMat(new THREE.Color(app.hairColor).getHex(), 0.5);
    var capMat = appPropMat(tunicHex, 0.8);
    var props = buildHairProps(cal, hairMat, capMat);
    Object.keys(props).forEach(function(k){ props[k].visible = false; props[k].traverse(function(x){ x.castShadow = false; }); wrap.add(props[k]); });
    glasses.traverse(function(x){ x.castShadow = false; });
    var style = app.hairStyle || 'short';
    if(style === 'cap') props.cap.visible = true;
    else if(style === 'knot') props.knot.visible = true;
    else if(style === 'long') props.long.visible = true;
    else if(style === 'ponytail' && !cal.pony) props.ponytail.visible = true;
    if(ponyMesh) ponyMesh.visible = (style === 'ponytail' || style === 'cap');
    group.userData.v4app = { wrap:wrap, glasses:glasses, props:props, ponyMesh:ponyMesh, hairMat:hairMat, app:app };
  }
}

function buildV4(skin, tunic, hairColor, hairStyle, bodyId, accessory, opts){
  opts = opts || {};
  stats.built++;
  var family, variant;
  if(opts.player){
    family = 'explorer';
    if(opts.gender === 'girl')
      variant = 'player-girl-meshy';
    else variant = 'player-boy-meshy';
  } else if(opts.name && NAMED_MESHY_NPCS[opts.name]){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.31: named NPCs are Meshy characters, routed by exact name. */
    variant = NAMED_MESHY_NPCS[opts.name];
  } else if(opts.hero){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.27: Elder Kaen is a Meshy character now; other heroes keep
       their Blender V4 models. */
    variant = opts.hero === 'kaen' ? 'hero-kaen-meshy' : 'hero-' + opts.hero;
  } else if(opts.role && opts.role.indexOf('stallkeeper') === 0){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.27: market stallholders are the two Meshy trader characters,
       assigned deterministically per stall (name includes settlement)
       so each stall keeps the same keeper across visits. */
    variant = seedOf(opts.name || '') < 0.5
      ? 'npc-marketboy-meshy' : 'npc-marketgirl-meshy';
  } else if(opts.role === 'guide' && opts.name && GUIDE_MESHY_NPCS[opts.name]){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.41: region guides are Meshy characters, one per region. */
    variant = GUIDE_MESHY_NPCS[opts.name];
  } else if(opts.name === 'Flight Keeper'){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.41: one shared Meshy flight keeper staffs every dock, so the
       keeper rotation on landing is seamless (Phil's direction). */
    variant = 'npc-flight-keeper-meshy';
  } else if(opts.name && opts.name.indexOf('Innkeeper ') === 0){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.41: one Meshy innkeeper staffs every tavern (b6NPC passes no
       usable role for interior staff, so route on the name pattern). */
    variant = 'npc-innkeeper-meshy';
  } else if(opts.name && opts.name.indexOf('Kinari Keeper') >= 0){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.41: one Meshy keeper staffs every Kinari Centre. */
    variant = 'npc-kinari-centre-keeper-meshy';
  } else if(opts.name && opts.name.indexOf('Healer') >= 0){
    family = window.EoUHumanoid.outfitFor(opts); // palette family only
    /* V2.6.41: one Meshy healer staffs every Med Centre. */
    variant = 'npc-healer-meshy';
  } else {
    family = window.EoUHumanoid.outfitFor(opts);
    variant = 'npc-' + family;
  }
  var group = new THREE.Group();
  var fallback = null;
  try { fallback = fallbackBuild(skin, tunic, hairColor, hairStyle, bodyId, accessory, opts); }
  catch(e){ fallback = new THREE.Group(); }
  group.add(fallback);
  /* V2.6.45: preview displays (campsite character select, creation
     preview) opt in via opts.hideStandinUntilReady — the procedural
     stand-in is still built (rig, proportions, failure fallback) but
     kept invisible until the real Meshy GLB swaps in, so the old
     model never flashes on those screens (Phil, 2026-12-18). If the
     load ultimately fails, swap(null) below reveals the stand-in: a
     visible character beats an empty stage, and the failure stays
     surfaced in the console as before. In-world builds and NPCs do
     not pass the flag and are unchanged. */
  var hideStandin = !!(opts.player && opts.hideStandinUntilReady);
  if(hideStandin) fallback.visible = false;
  group.userData.rig = fallback.userData.rig;
  group.userData.v4 = { blender:false, family:family, pending:variant };
  function swap(tpl){
    if(!tpl){ stats.fallback++; if(hideStandin) fallback.visible = true; return; }
    try {
      applyVariant(group, tpl, skin, tunic, hairColor, hairStyle, bodyId, accessory, opts, family);
      group.remove(fallback);
    } catch(e){
      stats.fallback++;
      if(window.console) console.warn('[V4 humanoid] swap failed: '+e.message);
    }
  }
  var cached = templates[variant];
  if(H4_PHONE && !opts.player){
    /* Phones, non-player variants only: register for
       fallback-as-LOD. Player variants keep the original path
       below (stand-in hiding, retries, ready notifications). */
    var __entryH = { group:group, fallback:fallback, variant:variant, family:family,
                     tpl:null, swapped:false, model:null, swapFn:swap,
                     loading:false, born:Date.now() };
    lodInstsH.push(__entryH);
    group.userData.__lodH = __entryH;
    if(cached && cached !== 'loading' && cached !== 'failed'){
      __entryH.tpl = cached;
      if(__lodShouldSwapH(__entryH)) __lodSwapH(__entryH);
    } else {
      __entryH.loading = true;
      loadTemplate(variant).then(function(tpl){
        __entryH.loading = false;
        if(!tpl){ stats.fallback++; return; }
        __entryH.tpl = tpl;
        if(__lodShouldSwapH(__entryH)) __lodSwapH(__entryH);
      });
    }
  }
  else if(cached && cached !== 'loading' && cached !== 'failed') swap(cached);
  else loadTemplate(variant).then(swap);
  return group;
}

/* ---------- V3.1.3 phone fallback-as-LOD + unload (phones only) ---------- */
function __lodInWorldH(group){
  var n = group;
  while(n){ if(typeof scene !== 'undefined' && n === scene) return true; n = n.parent; }
  return false;
}
function __lodDist2H(group){
  if(typeof playerMesh === 'undefined' || !playerMesh) return 0;
  var dx = group.position.x - playerMesh.position.x, dz = group.position.z - playerMesh.position.z;
  return dx * dx + dz * dz;
}
function __lodShouldSwapH(entry){
  if(!__lodInWorldH(entry.group)) return true; // preview / portrait: always full model
  return __lodDist2H(entry.group) < 100 * 100;
}
function __lodDisposeFallbackH(entry){
  /* Same rule as kinari-v4: dispose only what the fallback solely
     owns (shared-flagged geometries/materials are cache-owned);
     dispose() evicts GPU copies only, so a later revert can
     re-upload from the retained CPU data. */
  entry.fallback.traverse(function(o){
    if(!o.isMesh) return;
    if(o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    var mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    mats.forEach(function(m){ if(m && !m.userData.shared) m.dispose(); });
  });
}
function __lodSwapH(entry){
  if(entry.swapped || !entry.tpl) return;
  entry.swapFn(entry.tpl);
  if(entry.group.userData.v4 && entry.group.userData.v4.blender){
    entry.swapped = true;
    entry.model = entry.group.userData.v4model || null;
    __lodDisposeFallbackH(entry);
  }
}
function __lodRevertH(entry){
  if(!entry.swapped) return;
  var group = entry.group, model = group.userData.v4model;
  if(group.userData.v4anim){
    try { group.userData.v4anim.mixer.stopAllAction(); group.userData.v4anim.mixer.uncacheRoot(model); } catch(e){}
    group.userData.v4anim = null;
  }
  if(model) group.remove(model);
  delete group.userData.v4model;
  if(group.userData.v4blob){ group.remove(group.userData.v4blob); delete group.userData.v4blob; }
  group.userData.v4 = { blender:false, family:entry.family, pending:entry.variant, lodReverted:true };
  group.add(entry.fallback);
  entry.swapped = false; entry.model = null;
  /* Model resources are the template's (shared by clone); the
     template unload below releases them once the variant has no
     instance anywhere near. group.userData.rig still points at
     the fallback's rig — applyVariant never replaced it. */
}
function __lodDisposeTemplateH(tpl){
  var geos = [], mats = [], texs = [];
  tpl.scene.traverse(function(o){
    if(!o.isMesh) return;
    if(o.geometry && geos.indexOf(o.geometry) < 0) geos.push(o.geometry);
    var ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    ms.forEach(function(m){
      if(!m || mats.indexOf(m) >= 0) return;
      mats.push(m);
      for(var p in m){ var v = m[p]; if(v && v.isTexture && texs.indexOf(v) < 0) texs.push(v); }
    });
  });
  geos.forEach(function(g){ g.dispose(); });
  mats.forEach(function(m){ m.dispose(); });
  texs.forEach(function(t){ t.dispose(); });
}
/* V3.2.4 governor evictor: free the FARTHEST resident non-player
   variant whose instances are all beyond 170 m and none swapped
   or off-world, through the same dispose path as the far unload,
   plus the governor's cache release. Returns bytes freed. */
function __govEvictHumanoid(){
  var bestVariant = null, bestD2 = 170 * 170;
  Object.keys(templates).forEach(function(variant){
    if(isPlayerVariant(variant)) return;
    var tpl = templates[variant];
    if(!tpl || tpl === 'loading' || tpl === 'failed') return;
    var minD2 = Infinity, blocked = false;
    lodInstsH.forEach(function(e){
      if(e.variant !== variant) return;
      if(e.swapped || !__lodInWorldH(e.group)) blocked = true;
      var d2 = __lodDist2H(e.group); if(d2 < minD2) minD2 = d2;
    });
    if(blocked) return;
    if(minD2 === Infinity) minD2 = 1e12;
    if(minD2 > bestD2){ bestD2 = minD2; bestVariant = variant; }
  });
  if(!bestVariant) return 0;
  var tpl = templates[bestVariant];
  __lodDisposeTemplateH(tpl);
  var freed = window.EoUGov ? window.EoUGov.release(tpl.__govUrl) : 0;
  delete templates[bestVariant];
  lodInstsH.forEach(function(e){ if(e.variant === bestVariant) e.tpl = null; });
  return freed;
}
if(H4_PHONE && window.EoUGov) window.EoUGov.registerEvictor(__govEvictHumanoid);
function __lodKickLoadH(entry){
  entry.loading = true;
  loadTemplate(entry.variant).then(function(tpl){
    entry.loading = false;
    if(tpl){ entry.tpl = tpl; if(__lodShouldSwapH(entry)) __lodSwapH(entry); }
  });
}
var __lodTickH = 0;
function __lodSweepH(){
  __lodTickH++;
  for(var i = lodInstsH.length - 1; i >= 0; i--){
    var e = lodInstsH[i];
    if(!e.group.parent && !e.swapped && Date.now() - e.born > 10000){ lodInstsH.splice(i, 1); continue; }
    if(!__lodInWorldH(e.group)){
      if(!e.swapped && e.tpl) __lodSwapH(e);
      continue;
    }
    var d2 = __lodDist2H(e.group);
    if(!e.swapped){
      if(e.tpl){ if(d2 < 100 * 100) __lodSwapH(e); }
      /* V3.2.2: load-kick out to the 600 m gate radius (was 100 m)
         so a variant unloaded by the far sweep preloads again on
         re-approach instead of only starting at swap range;
         loadTemplate's gate re-checks the variant distance. */
      else if(!e.loading && d2 < __gateR2H() && templates[e.variant] !== 'loading' && templates[e.variant] !== 'failed') __lodKickLoadH(e);
    } else if(d2 > 140 * 140) __lodRevertH(e);
  }
  if(__lodTickH % 5 === 0){
    /* V3.2.4: under governor pressure the unload radius tightens
       800 m -> 240 m (see kinari-v4 for the rationale). */
    var __unloadRH = (typeof window.__texPressure === 'function' && window.__texPressure() > 0.8) ? 240 : 800;
    Object.keys(templates).forEach(function(variant){
      if(isPlayerVariant(variant)) return;
      var tpl = templates[variant];
      if(!tpl || tpl === 'loading' || tpl === 'failed') return;
      var inUse = false;
      lodInstsH.forEach(function(e){
        if(e.variant !== variant) return;
        if(e.swapped || !__lodInWorldH(e.group) || __lodDist2H(e.group) < __unloadRH * __unloadRH) inUse = true;
      });
      if(inUse) return;
      __lodDisposeTemplateH(tpl);
      if(window.EoUGov) window.EoUGov.release(tpl.__govUrl);
      delete templates[variant];
      lodInstsH.forEach(function(e){ if(e.variant === variant) e.tpl = null; });
    });
  }
}
if(H4_PHONE) setInterval(function(){ try { __lodSweepH(); } catch(e){} }, 1000);
window.__v4HumanoidLodAudit = function(){
  var sw = 0;
  lodInstsH.forEach(function(e){ if(e.swapped) sw++; });
  return { phoneLod: H4_PHONE, instances: lodInstsH.length, swapped: sw,
           templatesResident: Object.keys(templates).filter(function(x){ return templates[x] && templates[x] !== 'loading' && templates[x] !== 'failed'; }).length };
};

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
  /* V2.6.15: a variant without the wanted clip (the Meshy rig ships
     Idle/Walk/Run only — no Seated/Gather/Attack/...) falls back to
     Idle rather than freezing on a finished or missing action. */
  if(!va.actions[want]) want = va.actions.Idle ? 'Idle' : va.current;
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
  var __mdt = Math.min(dt || .016, .05);
  if(mesh.visible !== false){
    if(va.isPlayer || typeof playerMesh === 'undefined' || !playerMesh || mesh === playerMesh){
      va.mixer.update(__mdt);
    } else {
      var __pdx = mesh.position.x - playerMesh.position.x, __pdz = mesh.position.z - playerMesh.position.z;
      var __pd2 = __pdx*__pdx + __pdz*__pdz;
      if(__pd2 < 1600){ va.mixer.update(__mdt); }
      else if(__pd2 < 10000){ /* perf candidate: 10 Hz band now ends at Phil's ~100 m freeze radius (was 120 m) */
        va.__mixAcc = (va.__mixAcc || 0) + __mdt;
        if(va.__mixAcc >= .1){ va.mixer.update(va.__mixAcc); va.__mixAcc = 0; }
      }
    }
  }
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
    /* PERF CANDIDATE (Phil's spec, 2026-12-17) — distance discipline for
       world NPCs, evaluated on this same 2 Hz tick:
       · beyond ~100 m the NPC is not rendered at all (visible=false);
         hysteresis hide >105 m / show <95 m prevents boundary flicker.
         Only visibility this block set (va.__culled) is ever restored, so
         other systems' visibility (stallholder hours, quest states) is
         never overridden.
       · beyond ~45 m the NPC stops casting shadows (shadow-pass LOD);
         hysteresis off >45 m / on <40 m.
       Guards: never the player, never when there is no player (menus /
       creation preview), and only for meshes that live in the main
       world scene (previews/portraits use separate scenes). */
    if(!va.isPlayer && typeof playerMesh !== 'undefined' && playerMesh && mesh !== playerMesh
       && typeof scene !== 'undefined' && scene){
      var anc = mesh, inWorld = false;
      while(anc){ if(anc === scene){ inWorld = true; break; } anc = anc.parent; }
      if(inWorld){
        var cdx = mesh.position.x - playerMesh.position.x;
        var cdz = mesh.position.z - playerMesh.position.z;
        var cd2 = cdx*cdx + cdz*cdz;
        if(va.__culled){ if(cd2 < 9025){ mesh.visible = true; va.__culled = false; } }
        else if(cd2 > 11025){ mesh.visible = false; va.__culled = true; }
        var wantShadow = (va.__shadowOn === false) ? (cd2 < 1600) : (cd2 < 2025);
        /* V3.1.3: on phones the world.js tailor sweep is the single
           owner of caster flags — this block's own shadow LOD would
           fight it in the 45-85 m band, so it stands down there.
           The visibility culling above is untouched. */
        if(!H4_PHONE && va.__shadowOn !== wantShadow){
          va.__shadowOn = wantShadow;
          mesh.traverse(function(x){
            if(x.isMesh && !/Outline$/.test(x.name || '')) x.castShadow = wantShadow;
          });
        }
      }
    }
  }
};

window.EoUHumanoid.build = buildV4;
window.EoUHumanoidV4 = {
  build:buildV4, loadTemplate:loadTemplate,
  templateState:templateState,
  playerTemplateState:function(gender){
    return templateState(gender === 'girl' ? 'player-girl-meshy' : 'player-boy-meshy');
  },
  /* V2.6.22: kick (or re-kick) a player model load and resolve true
     once it is usable, false if the attempt failed. A 'failed' state
     is cleared first so an explicit ensure can always retry — the
     creation gate and Continue both call this. */
  ensurePlayerModel:function(gender){
    var variant = gender === 'girl' ? 'player-girl-meshy' : 'player-boy-meshy';
    if(templates[variant] === 'failed') templates[variant] = undefined;
    return loadTemplate(variant).then(function(tpl){ return !!tpl; });
  },
  audit:function(){
    var loaded = Object.keys(templates).filter(function(k){
      return templates[k] !== 'loading' && templates[k] !== 'failed'; });
    return { templatesLoaded:loaded, stats:stats,
             materials:Object.keys(matCache).length,
             textures:Object.keys(textures).length };
  }
};
window.__v4HumanoidAudit = window.EoUHumanoidV4.audit;
/* V2.6.21: start loading BOTH player models as soon as this file
   has run (just after the menu paints). Previously the fetch only
   began when a character was first built, so the procedural
   stand-in stood in the creation preview and the world for the
   whole download — and read as "the old model". Preloaded, the
   swap lands before or moments after a character appears. */
setTimeout(function(){
  loadTemplate('player-boy-meshy');
  loadTemplate('player-girl-meshy');
}, 600);
})();

/* V320-OVERRIDES-BEGIN */
if(window.EoUAssets && EoUAssets.manifest){

  /* V3.2.0 (round 3, KTX2): re-encoded models whose .b64 part count
     changed vs the counts baked into the manifest definitions above.
     Generated from the re-encode record — do not hand-edit. */
  if(EoUAssets.manifest['humanoid-player-boy-meshy']) EoUAssets.manifest['humanoid-player-boy-meshy'].parts = [
      'assets/models/humanoid-player-boy-meshy-v2624.glb.b64.part1',
      'assets/models/humanoid-player-boy-meshy-v2624.glb.b64.part2',
      'assets/models/humanoid-player-boy-meshy-v2624.glb.b64.part3'];
}
/* V320-OVERRIDES-END */
