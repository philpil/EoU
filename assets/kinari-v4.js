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

var BASES = ['acornuff','ashmantle','berrybandit','breezebeak','budwing','cairnowl','capkin','chargecoil','chillchick',
  'cindercurl','cindergrub','cinderpup','craghopper','claycub','coalchick','coalnip','coraloom','cracklejay','cragkid','craghopper','dewsnout','driftkit','drizzlet','dunetail','dustillo',
  'fernbun','flintsnout','flurrynx','geodillo','glimbug','gloamlet','glowgecko','hearthslug','hushhare','kilncalf','kitelet',
  'leafkit','loamole','marlmunk','mirekip','mistnewt','mosscoil','mossfawn','nibbleclaw','pebblit','petalbat',
  'chipchirp','pebblepup','pondleap','puffpearl','puddlepip','pumipuff','raintuft','reedrift','ripplekin','rippleray','rootsnout','rumblecalf','scoopup','seedbug','shoalback','sootwing',
  'sparkmew','spiralune','sporebud','starsett','staticurl','tuftstep','tusklet','velvetide','velvkit','voltweaver','warmole',
  'puffrost','frostcurl','rimequill','snowbud','frostfinch','rimehorn','icicleaf','floeclaw',
  'whifflet','zephyrmoth','pufflark','flitfinch','tumbletuft','windskein','reedwhirl','velloon',
  'wispuff','moonmoll','reedling','veilbat','murktoad','reedstilt','dewskitter','hollowhop'];
if(window.EoUAssets && EoUAssets.manifest){
  BASES.forEach(function(b){
    EoUAssets.manifest['kinari-'+b] = {
      url:'assets/models/kinari-'+b+'.glb.b64', label:'Blender V4 Kinari '+b };
  });
}
/* V2.6.33 PILOT: Leafkit is a Meshy-generated model (Phil's one-at-a-time
   creature run, approved 2026-12-16). Like the Meshy humanoids it keeps
   its own baked PBR material/texture (the zone toon materials + poster
   textures are NOT applied), loads from chunked .b64 parts, and carries
   a per-species facing/grounding fix: Meshy rigs face +Z with a slight
   stance yaw, the game convention is +X with feet at y=-0.106.
   yaw = rotation.y that maps the model's measured body axis onto +X;
   yOff = foot-bottom offset matching the Blender model's grounding. */
var MESHY_KINARI = {
  leafkit:{ yaw:1.3734, yOff:-0.106 },
  /* Bramblefox (creature No. 2, approved run 2026-12-16): own Meshy
     model keyed by SPECIES, not line base — buildV4 loads the template
     under k.id when MESHY_KINARI has a species entry. Rigged at the
     same 1.78 template height as Leafkit (same source GLB extremes);
     yaw from its measured stance (-1.32 deg off +Z); yOff shares the
     line's grounding (Meshy rig feet sit at local y=0, as Leafkit). */
  bramblefox:{ yaw:1.5939, yOff:-0.106 },
  /* Grovecrest (creature No. 3, run 2026-12-17 after Phil approved
     Bramblefox): own Meshy model keyed by species like Bramblefox.
     Rigged at the same 1.78 template height — the old line GLB's
     stage-2 extremes are Y -0.106..1.675 (height 1.78), so the new
     model's 0..1.78 with the shared yOff grounds it identically.
     Yaw from its measured stance (tail_01->head axis 7.33 deg off
     +Z). Idle/Bond authored in-house on chest/spine/head/ear-helper/
     tail bones (this rig has no ear bones — the ears ride head_21-26
     helper chains, keyed for the ear twitches). */
  grovecrest:{ yaw:1.4428, yOff:-0.106 },
  /* V2.6.33 GREENHOLLOW BULK RUN (2026-12-17): the remaining 17
     Greenhollow Kinari + the Verdant Abomination, built in bulk per
     Phil's lifted one-at-a-time gate and staged per region for his
     push approval. All rigged at the same 1.78 template height;
     yaw/yOff are the staged per-species measured values (entries.json
     / frag-*.json in bulk-run/greenhollow/staging). Species-keyed
     entries load under their own id (Bramblefox pattern). The
     abomination entry is MODEL-ONLY: the game has no abomination
     Kinari slot (bosses are built by world.js startAbomination), so
     this only registers the chunked model in the EoUAssets manifest
     under 'kinari-verdant-abomination' for the boss path to load. */
  mossfawn:{ yaw:1.249, yOff:-0.106 },
  fernhart:{ yaw:1.5599, yOff:-0.106 },
  canopystag:{ yaw:1.1807, yOff:-0.106 },
  capkin:{ yaw:1.5708, yOff:-0.106 },
  fernbun:{ yaw:1.5529, yOff:-0.106 },
  thicketlop:{ yaw:1.5215, yOff:-0.106 },
  acornuff:{ yaw:1.5708, yOff:-0.106 },
  rootsnout:{ yaw:1.5708, yOff:-0.106 },
  berrybandit:{ yaw:1.5708, yOff:-0.106 },
  mosscoil:{ yaw:1.5673, yOff:-0.106 },
  pondleap:{ yaw:1.5281, yOff:-0.216 },
  seedbug:{ yaw:1.5462, yOff:-0.217 },
  barkbeetle:{ yaw:1.5491, yOff:-0.217 },
  groveguard:{ yaw:1.5719, yOff:-0.217 },
  budwing:{ yaw:1.5708, yOff:-0.106 },
  bloomcrest:{ yaw:1.5708, yOff:-0.106 },
  petalbat:{ yaw:1.5708, yOff:-0.106 },
  'verdant-abomination':{ yaw:1.5636, yOff:-0.106 },
  /* V2.6.37 EMBERCRAG BULK RUN (2026-12-17): all 20 Embercrag Kinari
     + the Ember Abomination, built in bulk and staged per region for
     Phil's push approval. All rigged at the same 1.78 template height;
     yaw/yOff are the staged per-species measured values (entries.json
     / frag-*.json in bulk-run/embercrag/staging — uniformly
     yaw 1.5708, yOff -0.106 for this region). Species-keyed entries
     load under their own id (Bramblefox pattern). The abomination
     entry is MODEL-ONLY, as for Verdant: bosses are built by world.js
     startAbomination, so this only registers the chunked model in the
     EoUAssets manifest under 'kinari-ember-abomination'. */
  cinderpup:{ yaw:1.5708, yOff:-0.106 },
  ashrunner:{ yaw:1.5708, yOff:-0.106 },
  hearthfang:{ yaw:1.5708, yOff:-0.106 },
  coalnip:{ yaw:1.5708, yOff:-0.106 },
  kilncalf:{ yaw:1.5708, yOff:-0.106 },
  basalhorn:{ yaw:1.5708, yOff:-0.106 },
  calderhorn:{ yaw:1.5708, yOff:-0.106 },
  warmole:{ yaw:1.5708, yOff:-0.106 },
  furnapaw:{ yaw:1.5708, yOff:-0.106 },
  emberburrow:{ yaw:1.5708, yOff:-0.106 },
  ashmantle:{ yaw:1.5708, yOff:-0.106 },
  'ember-abomination':{ yaw:1.5708, yOff:-0.106 },
  glowgecko:{ yaw:1.5708, yOff:-0.106 },
  cindercurl:{ yaw:1.5708, yOff:-0.106 },
  pumipuff:{ yaw:1.5708, yOff:-0.106 },
  hearthslug:{ yaw:1.5708, yOff:-0.106 },
  cindergrub:{ yaw:1.5708, yOff:-0.106 },
  kilnback:{ yaw:1.5708, yOff:-0.106 },
  sootwing:{ yaw:1.5708, yOff:-0.106 },
  coalchick:{ yaw:1.5708, yOff:-0.106 },
  pyreplume:{ yaw:1.5708, yOff:-0.106 },
  /* V2.6.38 AZURE REACH BULK RUN (2026-12-17): all 20 Azure Reach
     Kinari + the Tide Abomination, built in bulk and staged per region
     for Phil's push approval. All rigged at the same 1.78 template
     height; yaw/yOff are the staged per-species measured values
     (entries.json / frag-*.json in bulk-run/azure-reach/staging —
     uniformly yaw 1.5708, yOff -0.106 for this region). Species-keyed
     entries load under their own id (Bramblefox pattern). The
     abomination entry is MODEL-ONLY, as for Verdant/Ember: bosses are
     built by world.js startAbomination, so this only registers the
     chunked model in the EoUAssets manifest under
     'kinari-tide-abomination'. Aquatic-archetype species carry the
     extra Swim and LandBounce clips; the otter line and the Tide
     Abomination carry Swim; Velvetide carries Retract. */
  ripplekin:{ yaw:1.5708, yOff:-0.106 },
  streamskip:{ yaw:1.5708, yOff:-0.106 },
  tidestrider:{ yaw:1.5708, yOff:-0.106 },
  puffpearl:{ yaw:1.5708, yOff:-0.106 },
  shoalback:{ yaw:1.5708, yOff:-0.106 },
  reefroam:{ yaw:1.5708, yOff:-0.106 },
  atollback:{ yaw:1.5708, yOff:-0.106 },
  spiralune:{ yaw:1.5708, yOff:-0.106 },
  nibbleclaw:{ yaw:1.5708, yOff:-0.106 },
  breakerclaw:{ yaw:1.5708, yOff:-0.106 },
  rippleray:{ yaw:1.5708, yOff:-0.106 },
  sailfin:{ yaw:1.5708, yOff:-0.106 },
  scoopup:{ yaw:1.5708, yOff:-0.106 },
  harbourbill:{ yaw:1.5708, yOff:-0.106 },
  pebblepup:{ yaw:1.5708, yOff:-0.106 },
  shoalwarden:{ yaw:1.5708, yOff:-0.106 },
  coraloom:{ yaw:1.5708, yOff:-0.106 },
  reedrift:{ yaw:1.5708, yOff:-0.106 },
  starsett:{ yaw:1.5708, yOff:-0.106 },
  velvetide:{ yaw:1.5708, yOff:-0.106 },
  'tide-abomination':{ yaw:1.5708, yOff:-0.106 },
  /* V2.6.39 STORMVALE BULK RUN (2026-12-17): all 20 Stormvale Kinari
     + the Storm Abomination, built in bulk and staged per region for
     Phil's push approval. All rigged at the same 1.78 template
     height; yaw/yOff are the staged per-species measured values
     (entries.json / frag-*.json in bulk-run/stormvale/staging —
     uniformly yaw 1.5708, yOff -0.106 EXCEPT Drizzlet, whose yOff is
     -0.216, measured from its old model). Species-keyed entries load
     under their own id (Bramblefox pattern). The abomination entry
     is MODEL-ONLY, as for Verdant/Ember/Tide: bosses are built by
     world.js startAbomination, so this only registers the chunked
     model in the EoUAssets manifest under
     'kinari-storm-abomination'. The newt line (Mistnewt/Stormslink)
     carries the extra Turn and Swim clips; Puddlepip is the Floater
     archetype — its hover is baked into the mesh (lowest point 0.25
     above the ground plane at rest) and its staged yOff stays the
     standard -0.106. Part-count exceptions vs the generic 2-part
     manifest loop below: Staticurl ships 3 parts, Puddlepip ships
     1 part — both corrected by manifest overrides after the loop. */
  rumblecalf:{ yaw:1.5708, yOff:-0.106 },
  stormbrow:{ yaw:1.5708, yOff:-0.106 },
  thundercrest:{ yaw:1.5708, yOff:-0.106 },
  drizzlet:{ yaw:1.5708, yOff:-0.216 },
  glimbug:{ yaw:1.5708, yOff:-0.106 },
  lumenwing:{ yaw:1.5708, yOff:-0.106 },
  beaconwing:{ yaw:1.5708, yOff:-0.106 },
  staticurl:{ yaw:1.5708, yOff:-0.106 },
  sparkmew:{ yaw:1.5708, yOff:-0.106 },
  voltpounce:{ yaw:1.5708, yOff:-0.106 },
  mistnewt:{ yaw:1.5708, yOff:-0.106 },
  stormslink:{ yaw:1.5708, yOff:-0.106 },
  raintuft:{ yaw:1.5708, yOff:-0.106 },
  nimbuswool:{ yaw:1.5708, yOff:-0.106 },
  cracklejay:{ yaw:1.5708, yOff:-0.106 },
  tempestjay:{ yaw:1.5708, yOff:-0.106 },
  dewsnout:{ yaw:1.5708, yOff:-0.106 },
  chargecoil:{ yaw:1.5708, yOff:-0.106 },
  voltweaver:{ yaw:1.5708, yOff:-0.106 },
  puddlepip:{ yaw:1.5708, yOff:-0.106 },
  'storm-abomination':{ yaw:1.5708, yOff:-0.106 },
  /* V2.6.40 STONEFALL BULK RUN (2026-12-17): all 20 Stonefall Kinari
     + the Terra Abomination, built in bulk and staged per region for
     Phil's push approval. All rigged at the same 1.78 template
     height; yaw/yOff are the staged per-species measured values
     (entries.json / frag-*.json in bulk-run/stonefall/staging —
     uniformly yaw 1.5708, yOff -0.106 for this region). Species-keyed
     entries load under their own id (Bramblefox pattern). The
     abomination entry is MODEL-ONLY, as for Verdant/Ember/Tide/Storm:
     bosses are built by world.js startAbomination, so this only
     registers the chunked model in the EoUAssets manifest under
     'kinari-terra-abomination'. The armadillo line (Dustillo/
     Stratillo/Bastillo) carries the extra Turn and Curl clips;
     Dunetail and Geodillo carry Turn. Part-count exception vs the
     generic 2-part manifest loop below: Flintsnout ships 1 part —
     corrected by a manifest override after the loop. */
  cragkid:{ yaw:1.5708, yOff:-0.106 },
  ridgehorn:{ yaw:1.5708, yOff:-0.106 },
  summitram:{ yaw:1.5708, yOff:-0.106 },
  pebblit:{ yaw:1.5708, yOff:-0.106 },
  dustillo:{ yaw:1.5708, yOff:-0.106 },
  stratillo:{ yaw:1.5708, yOff:-0.106 },
  bastillo:{ yaw:1.5708, yOff:-0.106 },
  cairnowl:{ yaw:1.5708, yOff:-0.106 },
  claycub:{ yaw:1.5708, yOff:-0.106 },
  shalepaw:{ yaw:1.5708, yOff:-0.106 },
  quarryback:{ yaw:1.5708, yOff:-0.106 },
  dunetail:{ yaw:1.5708, yOff:-0.106 },
  flintsnout:{ yaw:1.5708, yOff:-0.106 },
  tuskledge:{ yaw:1.5708, yOff:-0.106 },
  chipchirp:{ yaw:1.5708, yOff:-0.106 },
  striderock:{ yaw:1.5708, yOff:-0.106 },
  marlmunk:{ yaw:1.5708, yOff:-0.106 },
  geodillo:{ yaw:1.5708, yOff:-0.106 },
  loamole:{ yaw:1.5708, yOff:-0.106 },
  craghopper:{ yaw:1.5708, yOff:-0.106 },
  'terra-abomination':{ yaw:1.5708, yOff:-0.106 },
  /* V2.6.41 FROSTMERE BULK RUN (2026-12-17): all 20 Frostmere Kinari
     + the Frost Abomination, built in bulk and staged per region for
     Phil's push approval. All rigged at the same 1.78 template
     height; yaw/yOff are the staged per-species measured values
     (entries.json / frag-*.json in bulk-run/frostmere/staging —
     uniformly yaw 1.5708, yOff -0.106 for this region). Species-keyed
     entries load under their own id (Bramblefox pattern). The
     abomination entry is MODEL-ONLY, as for Verdant/Ember/Tide/
     Storm/Terra: bosses are built by world.js startAbomination, so
     this only registers the chunked model in the EoUAssets manifest
     under 'kinari-frost-abomination'. The penguin line (Chillchick/
     Sleetwaddle/Crownfloe) carries the extra Swim clip. Part-count
     exceptions vs the generic 2-part manifest loop below:
     Rimepounce, Tusklet, Snowtusk and Rimequill ship 3 parts —
     corrected by manifest overrides after the loop. Note the
     Frost Abomination is 28,568 tris (detached-shard prune at
     staging), not 30,000 — that is correct. */
  flurrynx:{ yaw:1.5708, yOff:-0.106 },
  rimepounce:{ yaw:1.5708, yOff:-0.106 },
  borealynx:{ yaw:1.5708, yOff:-0.106 },
  puffrost:{ yaw:1.5708, yOff:-0.106 },
  tusklet:{ yaw:1.5708, yOff:-0.106 },
  snowtusk:{ yaw:1.5708, yOff:-0.106 },
  tuskier:{ yaw:1.5708, yOff:-0.106 },
  hushhare:{ yaw:1.5708, yOff:-0.106 },
  chillchick:{ yaw:1.5708, yOff:-0.106 },
  sleetwaddle:{ yaw:1.5708, yOff:-0.106 },
  crownfloe:{ yaw:1.5708, yOff:-0.106 },
  frostcurl:{ yaw:1.5708, yOff:-0.106 },
  rimequill:{ yaw:1.5708, yOff:-0.106 },
  icethicket:{ yaw:1.5708, yOff:-0.106 },
  snowbud:{ yaw:1.5708, yOff:-0.106 },
  driftwarden:{ yaw:1.5708, yOff:-0.106 },
  frostfinch:{ yaw:1.5708, yOff:-0.106 },
  rimehorn:{ yaw:1.5708, yOff:-0.106 },
  icicleaf:{ yaw:1.5708, yOff:-0.106 },
  floeclaw:{ yaw:1.5708, yOff:-0.106 },
  'frost-abomination':{ yaw:1.5708, yOff:-0.106 },
  /* V2.6.42 SKYRIDGE BULK RUN (2026-12-18): all 20 Skyridge Kinari
     + the Gale Abomination, built in bulk and staged per region for
     Phil's push approval. All rigged at the same 1.78 template
     height; yaw/yOff are the staged per-species measured values
     (entries.json / frag-*.json in bulk-run/skyridge/staging —
     uniformly yaw 1.5708, yOff -0.106 for this region). Species-keyed
     entries load under their own id (Bramblefox pattern). The
     abomination entry is MODEL-ONLY, as for Verdant/Ember/Tide/
     Storm/Terra/Frost: bosses are built by world.js
     startAbomination, so this only registers the chunked model in
     the EoUAssets manifest under 'kinari-gale-abomination'. The
     glider floaters (Driftkit/Sailskip/Cloudsail) and Flitfinch
     have their hover baked into the mesh and their staged yOff
     stays the standard -0.106. The winged quadrupeds (Aeralon/
     Kitelet/Thermaloft) carry the extra TakeOff/Flight/Land clips.
     Part-count exception vs the generic 2-part manifest loop
     below: Tuftstep ships 1 part — corrected by a manifest
     override after the loop. */
  breezebeak:{ yaw:1.5708, yOff:-0.106 },
  crestwing:{ yaw:1.5708, yOff:-0.106 },
  aeralon:{ yaw:1.5708, yOff:-0.106 },
  whifflet:{ yaw:1.5708, yOff:-0.106 },
  driftkit:{ yaw:1.5708, yOff:-0.106 },
  sailskip:{ yaw:1.5708, yOff:-0.106 },
  cloudsail:{ yaw:1.5708, yOff:-0.106 },
  zephyrmoth:{ yaw:1.5708, yOff:-0.106 },
  tuftstep:{ yaw:1.5708, yOff:-0.106 },
  gustfleece:{ yaw:1.5708, yOff:-0.106 },
  kitelet:{ yaw:1.5708, yOff:-0.106 },
  thermaloft:{ yaw:1.5708, yOff:-0.106 },
  pufflark:{ yaw:1.5708, yOff:-0.106 },
  whistrel:{ yaw:1.5708, yOff:-0.106 },
  flitfinch:{ yaw:1.5708, yOff:-0.106 },
  galeswift:{ yaw:1.5708, yOff:-0.106 },
  tumbletuft:{ yaw:1.5708, yOff:-0.106 },
  windskein:{ yaw:1.5708, yOff:-0.106 },
  reedwhirl:{ yaw:1.5708, yOff:-0.106 },
  velloon:{ yaw:1.5708, yOff:-0.106 },
  'gale-abomination':{ yaw:1.5708, yOff:-0.106 },
  /* V2.6.43 DUSKMIRE BULK RUN (2026-12-18): all 20 Duskmire Kinari
     + the Umbral Abomination, built in bulk and staged per region
     for Phil's push approval — FINAL region of the bulk run. All
     rigged at the same 1.78 template height; yaw/yOff are the staged
     per-species measured values (entries.json / frag-*.json in
     bulk-run/duskmire/staging — uniformly yaw 1.5708, yOff -0.106
     EXCEPT Murktoad, a hopper, at yOff -0.216 per the Drizzlet/
     Pondleap hopper precedent). Species-keyed entries load under
     their own id (Bramblefox pattern). The abomination entry is
     MODEL-ONLY, as for Verdant/Ember/Tide/Storm/Terra/Frost/Gale:
     bosses are built by world.js startAbomination, so this only
     registers the chunked model in the EoUAssets manifest under
     'kinari-umbral-abomination' (hyphenated key QUOTED — an unquoted
     hyphenated key is a SyntaxError). Wispuff is a Floater with its
     hover baked into the mesh; its staged yOff stays -0.106.
     Part-count exception vs the generic 2-part manifest loop below:
     Sporebud ships 1 part — corrected by a manifest override after
     the loop. */
  mirekip:{ yaw:1.5708, yOff:-0.106 },
  bogstride:{ yaw:1.5708, yOff:-0.106 },
  mirehaven:{ yaw:1.5708, yOff:-0.106 },
  velvkit:{ yaw:1.5708, yOff:-0.106 },
  shadeprowl:{ yaw:1.5708, yOff:-0.106 },
  duskveil:{ yaw:1.5708, yOff:-0.106 },
  hollowhop:{ yaw:1.5708, yOff:-0.106 },
  wispuff:{ yaw:1.5708, yOff:-0.106 },
  moonmoll:{ yaw:1.5708, yOff:-0.106 },
  reedling:{ yaw:1.5708, yOff:-0.106 },
  mirebloom:{ yaw:1.5708, yOff:-0.106 },
  murktoad:{ yaw:1.5708, yOff:-0.216 },
  gloamlet:{ yaw:1.5708, yOff:-0.106 },
  hushplume:{ yaw:1.5708, yOff:-0.106 },
  sporebud:{ yaw:1.5708, yOff:-0.106 },
  canopcap:{ yaw:1.5708, yOff:-0.106 },
  veilbat:{ yaw:1.5708, yOff:-0.106 },
  moonmantle:{ yaw:1.5708, yOff:-0.106 },
  reedstilt:{ yaw:1.5708, yOff:-0.106 },
  dewskitter:{ yaw:1.5708, yOff:-0.106 },
  'umbral-abomination':{ yaw:1.5708, yOff:-0.106 }
};
if(window.EoUAssets && EoUAssets.manifest){
  Object.keys(MESHY_KINARI).forEach(function(b){
    EoUAssets.manifest['kinari-'+b] = {
      parts:['assets/models/kinari-'+b+'-meshy-v2633.glb.b64.part1',
             'assets/models/kinari-'+b+'-meshy-v2633.glb.b64.part2'],
      label:'Meshy Kinari '+b+' (V2.6.33 pilot, chunked)', meshy:true };
  });
  /* Stormvale part-count exceptions: the generic loop above assumes
     2 parts for every Meshy Kinari — Staticurl's staged model ships
     3 parts and Puddlepip's ships 1 (bulk-run/stormvale/staging
     entries.json / frag-*.json). */
  EoUAssets.manifest['kinari-staticurl'].parts = [
    'assets/models/kinari-staticurl-meshy-v2633.glb.b64.part1',
    'assets/models/kinari-staticurl-meshy-v2633.glb.b64.part2',
    'assets/models/kinari-staticurl-meshy-v2633.glb.b64.part3'];
  EoUAssets.manifest['kinari-puddlepip'].parts = [
    'assets/models/kinari-puddlepip-meshy-v2633.glb.b64.part1'];
  /* Stonefall part-count exception: Flintsnout's staged model ships
     1 part (bulk-run/stonefall/staging entries.json / frag-flintsnout.json). */
  EoUAssets.manifest['kinari-flintsnout'].parts = [
    'assets/models/kinari-flintsnout-meshy-v2633.glb.b64.part1'];
  /* Frostmere part-count exceptions: the generic loop above assumes
     2 parts for every Meshy Kinari — Rimepounce, Tusklet, Snowtusk
     and Rimequill ship 3 parts (bulk-run/frostmere/staging
     entries.json / frag-*.json). */
  EoUAssets.manifest['kinari-rimepounce'].parts = [
    'assets/models/kinari-rimepounce-meshy-v2633.glb.b64.part1',
    'assets/models/kinari-rimepounce-meshy-v2633.glb.b64.part2',
    'assets/models/kinari-rimepounce-meshy-v2633.glb.b64.part3'];
  EoUAssets.manifest['kinari-tusklet'].parts = [
    'assets/models/kinari-tusklet-meshy-v2633.glb.b64.part1',
    'assets/models/kinari-tusklet-meshy-v2633.glb.b64.part2',
    'assets/models/kinari-tusklet-meshy-v2633.glb.b64.part3'];
  EoUAssets.manifest['kinari-snowtusk'].parts = [
    'assets/models/kinari-snowtusk-meshy-v2633.glb.b64.part1',
    'assets/models/kinari-snowtusk-meshy-v2633.glb.b64.part2',
    'assets/models/kinari-snowtusk-meshy-v2633.glb.b64.part3'];
  EoUAssets.manifest['kinari-rimequill'].parts = [
    'assets/models/kinari-rimequill-meshy-v2633.glb.b64.part1',
    'assets/models/kinari-rimequill-meshy-v2633.glb.b64.part2',
    'assets/models/kinari-rimequill-meshy-v2633.glb.b64.part3'];
  /* Skyridge part-count exception: the generic loop above assumes
     2 parts for every Meshy Kinari — Tuftstep's staged model ships
     1 part (bulk-run/skyridge/staging entries.json /
     frag-tuftstep.json). */
  EoUAssets.manifest['kinari-tuftstep'].parts = [
    'assets/models/kinari-tuftstep-meshy-v2633.glb.b64.part1'];
  /* Duskmire part-count exception: the generic loop above assumes
     2 parts for every Meshy Kinari — Sporebud's staged model ships
     1 part (bulk-run/duskmire/staging entries.json /
     frag-sporebud.json). */
  EoUAssets.manifest['kinari-sporebud'].parts = [
    'assets/models/kinari-sporebud-meshy-v2633.glb.b64.part1'];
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
      if(cd && (baseOf(cd) === base || cd.id === base)) return true;
    }
    /* Campsite select has no live player yet (getCompanionDef falls
       back to the region starter), but it builds every slot's active
       companion — a companion's template must never be gated, in the
       menu or in the world. */
    if(typeof readSlot === 'function'){
      for(var si=1; si<=4; si++){
        var sv = readSlot(si);
        if(!sv || !sv.player || !sv.player.collection) continue;
        for(var ci=0; ci<sv.player.collection.length; ci++){
          if(sv.player.collection[ci].id === sv.player.activeKinariId
             && sv.player.collection[ci].species === base) return true;
        }
      }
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
  var entry = (window.EoUAssets && EoUAssets.manifest['kinari-'+base]) || {};
  var url = entry.parts || entry.url
    || ('assets/models/kinari-'+base+'.glb.b64');
  /* Meshy templates keep their baked texture — never gate them on the
     poster/hard texture fetches (same lesson as the Meshy humanoids). */
  var texLoads = entry.meshy ? [] : ['kinari-poster-'+base,'kinari-hard'].map(loadTexture);
  return Promise.all([EoUGLB.loadGLB(url)].concat(texLoads)).then(function(res){
    var tpl = res[0];
    if(entry.meshy) tpl.meshy = true;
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
    if(!tpl.meshy) // Meshy models keep their baked PBR material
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
  var mk = MESHY_KINARI[k.id] || MESHY_KINARI[base];
  if(tpl.meshy && mk){
    model.rotation.y = mk.yaw;
    model.position.y = mk.yOff;
  }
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
  /* Species-keyed Meshy templates (Bramblefox): a species with its own
     MESHY_KINARI entry loads under its own id, not the line base. */
  var tplKey = MESHY_KINARI[k.id] ? k.id : base;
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
  var cached = templates[tplKey];
  if(cached && cached !== 'loading' && cached !== 'failed') swap(cached);
  else loadTemplate(tplKey).then(swap);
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
