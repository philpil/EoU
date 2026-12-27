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
/* V3.1.3 phone tailoring round 2 (phones only): fallback-as-LOD +
   streamed swaps + far-content unload. On phones a Meshy swap
   only happens within 100 m of the player (the light procedural
   fallback is the distant view), leaving past 140 m reverts to
   the fallback and disposes the model's GPU resources, and a
   species template nobody is near is unloaded entirely. The
   player + active companion are always full Meshy. Desktop:
   flag off, the original swap-on-load path runs unchanged. */
var K4_PHONE = false;
try { K4_PHONE = ('ontouchstart' in window) && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 500; } catch (e) {}
var lodInsts = [];    // phone LOD registry: {group, fallback, k, base, stage, tplKey, tpl, swapped, model}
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
/* V3.2.5: squared proximity-gate radius (600 m on foot, 170 m in
   balloon flight — see sculpt.js __eouGateRadius). */
function __gateR2(){
  var r = (typeof window.__eouGateRadius === 'function') ? window.__eouGateRadius() : 600;
  return r * r;
}
/* V3.2.18: is `base` the active companion species of ANY saved
   character slot? Campsite select has no live player yet
   (getCompanionDef falls back to the boot draft's region starter),
   but it builds every slot's active companion — a companion's
   template must never be gated or dropped, in the menu or in the
   world. Extracted from __speciesNear so the priority path
   (__lodPri) can apply the same exemption. */
function __isSlotCompanion(base){
  try {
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
  return false;
}
function __speciesNear(base){
  var __rp = __refPos();
  if(!__rp) return true;
  try {
    if(typeof getCompanionDef === 'function'){
      var cd = getCompanionDef();
      if(cd && (baseOf(cd) === base || cd.id === base)) return true;
    }
    if(__isSlotCompanion(base)) return true;
  } catch(e){}
  var px = __rp.x, pz = __rp.z, near = false;
  /* V3.2.5: the ring shrinks to 170 m during balloon flight
     (window.__eouGateRadius in sculpt.js) — at flight speed the
     600 m ring requests the whole route (the catch-3 flood). */
  var __gr = (typeof window.__eouGateRadius === 'function') ? window.__eouGateRadius() : 600;
  var __gr2 = __gr * __gr;
  function chk(x, z){ if(x === undefined) return; var dx = x - px, dz = z - pz; if(dx*dx + dz*dz < __gr2) near = true; }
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
/* V3.1.3: build-queue priority for a species template — the
   companion's species goes first, then nearest-instance distance,
   so a town arrival builds what the player is looking at first. */
function __lodPri(base){
  /* V3.2.18: ANY saved slot's active companion is bypass-class,
     not just the live/boot-draft companion. Before this, at the
     campsite `player` was null, getCompanionDef() fell back to
     the boot draft (Cinderpup), and every other slot companion
     loaded at pri 5000 with dropIf permanently true (no world
     instances at the menu → nearest distance is the 5000
     sentinel), so the fetch gate dropped it as stale on every
     gate-watch retry, forever (diag-catch14 issue 2, proven).
     Returning -999999 here also makes dropIf (__lodPri > 800)
     false for those species. In-world behaviour for
     non-companion species is unchanged. */
  if(__isSlotCompanion(base)) return -999999;
  try {
    if(typeof getCompanionDef === 'function'){
      var cd = getCompanionDef();
      if(cd && (baseOf(cd) === base || cd.id === base)) return -999999;
    }
  } catch(e){}
  var rp = __refPos();
  if(!rp) return 0;
  var best = 5000;
  function chk(x, z){ if(x === undefined) return; var d = Math.hypot(x - rp.x, z - rp.z); if(d < best) best = d; }
  (window.wildKinari || []).forEach(function(w){ if(w.species === base) chk(w.ax, w.az); });
  (window.residents || []).forEach(function(r){ if(r.species === base) chk(r.ax, r.az); });
  return best;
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
  /* V3.2.2: pass the priority as a function so the fetch gate and
     the build queue re-evaluate the species' live nearest-instance
     distance as the player moves (a static value went stale the
     moment the player walked toward — or away from — the species).
     The companion's -999999 still bypasses: sculpt.js evaluates
     the function once for its bypass test. */
  /* V3.2.5: dropIf — if the species' live nearest-instance
     distance passes the 800 m unload radius before the fetch/build
     runs, sculpt.js drops the request (payload freed, no build);
     the catch below re-parks it on the gate watch. The companion
     (pri -999999) bypasses the queue entirely and never drops. */
  return Promise.all([EoUGLB.loadGLB(url, K4_PHONE ? (function(){ return __lodPri(base); }) : undefined, K4_PHONE ? { dropIf: (function(){ return __lodPri(base) > 800; }) } : undefined)].concat(texLoads)).then(function(res){
    var tpl = res[0];
    tpl.__govUrl = Array.isArray(url) ? url[0] : url; /* V3.2.4: governor accounting key */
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
    /* V3.2.5: a dropped (stale) request is NOT a failure — clear
       the loading mark and re-park on the gate watch, which will
       start the load again if the player comes back into ring. */
    if(err && err.dropped){
      templates[base] = undefined;
      (waiters[base]||[]).forEach(function(f){ f(null); });
      waiters[base] = [];
      __watchGate(base);
      return null;
    }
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
    o.castShadow = !K4_PHONE; o.receiveShadow = true; // V3.1.3: phones — born non-casting, world.js tailor sweep owns caster flags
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
  group.userData.v4model = model; // V3.1.3: lets the phone LOD sweep find/revert this swap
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
  /* V3.2.18: measured body radius of the swapped model (half the
     longest horizontal bounds extent, at the stage scale applied
     above). world.js reads this off the companion group to size
     its spawn offset, follow stand-off, separation push-out and
     collider radius — the fixed constants they replaced were
     sized for the small procedural fallback, so a ~2.5-unit Meshy
     body spawned and followed inside the player (diag-catch14
     issue 3). Recomputed on every swap (incl. evolution, which
     re-runs applyVariant at the new stage scale). */
  try {
    model.updateMatrixWorld(true);
    var __bb = new THREE.Box3().setFromObject(model);
    var __br = Math.max(__bb.max.x - __bb.min.x, __bb.max.z - __bb.min.z) / 2;
    if(__br > 0.1 && __br < 4) group.userData.bodyR = __br;
  } catch(e){}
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
  if(K4_PHONE){
    /* Phones: register for fallback-as-LOD. Swap now only if the
       template is already here AND this instance is off-scene
       (campsite/portrait) or within 100 m; otherwise the LOD
       sweep swaps it as the player approaches. Failure keeps the
       fallback, exactly as the desktop path. */
    var __entry = { group:group, fallback:fallback, k:k, base:base, stage:stage,
                    tplKey:tplKey, tpl:null, swapped:false, model:null,
                    swapFn:swap, loading:false, born:Date.now() };
    lodInsts.push(__entry);
    group.userData.__lod = __entry;
    if(cached && cached !== 'loading' && cached !== 'failed'){
      __entry.tpl = cached;
      if(__lodShouldSwap(__entry)) __lodSwap(__entry);
    } else {
      __entry.loading = true;
      loadTemplate(tplKey).then(function(tpl){
        __entry.loading = false;
        if(!tpl){ stats.fallback++; return; }
        __entry.tpl = tpl;
        if(__lodShouldSwap(__entry)) __lodSwap(__entry);
      });
    }
  }
  else if(cached && cached !== 'loading' && cached !== 'failed') swap(cached);
  else loadTemplate(tplKey).then(swap);
  return group;
}

/* ---------- V3.1.3 phone fallback-as-LOD + unload (phones only) ---------- */
function __lodInWorld(group){
  var n = group;
  while(n){ if(typeof scene !== 'undefined' && n === scene) return true; n = n.parent; }
  return false;
}
function __lodDist2(group){
  var rp = __refPos();
  if(!rp) return 0;
  var dx = group.position.x - rp.x, dz = group.position.z - rp.z;
  return dx * dx + dz * dz;
}
function __lodIsCompanion(entry){
  return typeof kinariMesh !== 'undefined' && entry.group === kinariMesh;
}
function __lodShouldSwap(entry){
  if(__lodIsCompanion(entry)) return true;
  if(!__lodInWorld(entry.group)) return true; // campsite / portrait: always full model
  return __lodDist2(entry.group) < 100 * 100;
}
function __lodDisposeFallback(entry){
  /* The fallback is detached by now; dispose what it solely owns.
     Fallback builders share cached materials/geometries across
     instances (kinari.js caches) — anything flagged shared is
     left alone; three.js dispose() only evicts GPU copies, CPU
     data is retained and re-uploads if the fallback returns. */
  entry.fallback.traverse(function(o){
    if(!o.isMesh) return;
    if(o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    var mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    mats.forEach(function(m){ if(m && !m.userData.shared) m.dispose(); });
  });
}
function __lodSwap(entry){
  if(entry.swapped || !entry.tpl) return;
  entry.swapFn(entry.tpl);
  if(entry.group.userData.v4kinari && entry.group.userData.v4kinari.blender){
    entry.swapped = true;
    entry.model = entry.group.userData.v4model || null;
    __lodDisposeFallback(entry);
  }
}
function __lodRevert(entry){
  if(!entry.swapped) return;
  var group = entry.group, model = group.userData.v4model;
  if(group.userData.v4anim){
    try { group.userData.v4anim.mixer.stopAllAction(); group.userData.v4anim.mixer.uncacheRoot(model); } catch(e){}
    group.userData.v4anim = null;
  }
  if(model) group.remove(model);
  delete group.userData.v4model;
  delete group.userData.bodyR; /* V3.2.18: fallback again — world.js uses its default radius */
  group.userData.rig = entry.fallback.userData.rig;
  group.userData.v4kinari = { blender:false, base:entry.base, stage:entry.stage, pending:false, lod:true };
  group.add(entry.fallback);
  entry.swapped = false; entry.model = null;
  /* The model's geometries/materials are the template's (shared
     by clone) — they are released by the template unload below
     once no instance of the species is anywhere near. */
}
function __lodSpeciesWithin(key, radius){
  var rp = __refPos();
  if(!rp) return true;
  var r2 = radius * radius, found = false;
  function chk(x, z){ if(x === undefined) return; var dx = x - rp.x, dz = z - rp.z; if(dx * dx + dz * dz < r2) found = true; }
  (window.wildKinari || []).forEach(function(w){ if(w.species === key) chk(w.ax, w.az); });
  (window.residents || []).forEach(function(r){ if(r.species === key) chk(r.ax, r.az); });
  return found;
}
function __lodDisposeTemplate(tpl){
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
/* V3.2.4 governor evictor: free the FARTHEST resident species
   template whose instances are all beyond 170 m and none swapped
   or off-world (companion/preview species can never be chosen),
   through the same dispose path as the far unload, plus the
   governor's cache release. Returns bytes freed (0 = nothing
   eligible). */
function __govEvictKinari(){
  if(typeof b5Runtime !== 'undefined' && b5Runtime && b5Runtime.boss) return 0; /* boss fights keep their models (same rule as the far unload) */
  var bestKey = null, bestD2 = 170 * 170;
  Object.keys(templates).forEach(function(key){
    var tpl = templates[key];
    if(!tpl || tpl === 'loading' || tpl === 'failed') return;
    var minD2 = Infinity, blocked = false;
    lodInsts.forEach(function(e){
      if(e.tplKey !== key) return;
      if(e.swapped || !__lodInWorld(e.group)) blocked = true;
      var d2 = __lodDist2(e.group); if(d2 < minD2) minD2 = d2;
    });
    if(blocked) return;
    if(minD2 === Infinity) minD2 = 1e12; /* no live instances left: freest */
    if(minD2 > bestD2){ bestD2 = minD2; bestKey = key; }
  });
  if(!bestKey) return 0;
  var tpl = templates[bestKey];
  __lodDisposeTemplate(tpl);
  var freed = window.EoUGov ? window.EoUGov.release(tpl.__govUrl) : 0;
  delete templates[bestKey];
  lodInsts.forEach(function(e){ if(e.tplKey === bestKey) e.tpl = null; });
  return freed;
}
if(K4_PHONE && window.EoUGov) window.EoUGov.registerEvictor(__govEvictKinari);
function __lodKickLoad(entry){
  entry.loading = true;
  loadTemplate(entry.tplKey).then(function(tpl){
    entry.loading = false;
    if(tpl){ entry.tpl = tpl; if(__lodShouldSwap(entry)) __lodSwap(entry); }
  });
}
var __lodTick = 0;
function __lodSweep(){
  __lodTick++;
  for(var i = lodInsts.length - 1; i >= 0; i--){
    var e = lodInsts[i];
    if(!e.group.parent && !e.swapped && !__lodIsCompanion(e) && Date.now() - e.born > 10000){ lodInsts.splice(i, 1); continue; }
    if(__lodIsCompanion(e)){
      if(!e.swapped){
        if(e.tpl) __lodSwap(e);
        else if(!e.loading && templates[e.tplKey] !== 'loading' && templates[e.tplKey] !== 'failed') __lodKickLoad(e);
      }
      continue;
    }
    if(!__lodInWorld(e.group)){
      if(!e.swapped && e.tpl) __lodSwap(e);
      continue;
    }
    var d2 = __lodDist2(e.group);
    if(!e.swapped){
      if(e.tpl){ if(d2 < 100 * 100) __lodSwap(e); }
      /* V3.2.2: load-kick out to the 600 m gate radius (was 100 m)
         so a species unloaded by the far sweep preloads again on
         re-approach; loadTemplate's own gate re-checks anchors.
         V3.2.5: the radius comes from __eouGateRadius — 170 m
         during balloon flight, 600 m on foot. */
      else if(!e.loading && d2 < __gateR2() && templates[e.tplKey] !== 'loading' && templates[e.tplKey] !== 'failed') __lodKickLoad(e);
    } else if(d2 > 140 * 140) __lodRevert(e);
  }
  /* Template unload, every 5th sweep: a species whose template is
     loaded but which has no instance within 800 m, is not the
     near/companion species, and has nothing currently swapped is
     evicted — resident memory tracks where the player IS. Boss
     fights keep their models: while b5Runtime.boss is active
     nothing unloads (abomination entries are model-only and are
     built through this same template path by world.js). */
  if(__lodTick % 5 === 0){
    if(typeof b5Runtime !== 'undefined' && b5Runtime && b5Runtime.boss) return;
    /* V3.2.4: under governor pressure (resident GLB textures near
       the ceiling) the unload radius tightens 800 m -> 240 m, so
       the resident set tracks where the player IS instead of
       spanning two regions at once. */
    var __unloadR = (typeof window.__texPressure === 'function' && window.__texPressure() > 0.8) ? 240 : 800;
    Object.keys(templates).forEach(function(key){
      var tpl = templates[key];
      if(!tpl || tpl === 'loading' || tpl === 'failed') return;
      if(__speciesNear(key)) return;
      if(__lodSpeciesWithin(key, __unloadR)) return;
      var inUse = false;
      lodInsts.forEach(function(e){ if(e.tplKey === key && (e.swapped || !__lodInWorld(e.group))) inUse = true; });
      if(inUse) return;
      __lodDisposeTemplate(tpl);
      if(window.EoUGov) window.EoUGov.release(tpl.__govUrl);
      delete templates[key];
      lodInsts.forEach(function(e){ if(e.tplKey === key) e.tpl = null; });
    });
  }
}
if(K4_PHONE) setInterval(function(){ try { __lodSweep(); } catch(e){} }, 1000);
window.__v4KinariLodAudit = function(){
  var sw = 0;
  lodInsts.forEach(function(e){ if(e.swapped) sw++; });
  return { phoneLod: K4_PHONE, instances: lodInsts.length, swapped: sw,
           templatesResident: Object.keys(templates).filter(function(x){ return templates[x] && templates[x] !== 'loading' && templates[x] !== 'failed'; }).length };
};
makeKinariMesh = buildV4;

/* ---------- animation driver (wraps existing gait) ---------- */
var origGait = updateKinariGait;
var ACTION_CLIP = { skill:'Skill', surge:'Surge', bond:'Bond', resonance:'Resonance' };
updateKinariGait = function(mesh, dt, t){
  var va = mesh && mesh.userData && mesh.userData.v4anim;
  if(!va){ origGait(mesh, dt, t); return; }
  /* V3.2.11: desktop distance discipline for wild/resident Kinari,
     mirroring the humanoid driver's block (humanoids-v4.js), which
     Kinari never got — on desktop a Kinari half a map away stayed
     visible, skinned and casting (the mixer throttle below only
     ever froze its pose). Beyond ~105 m it is not rendered at all
     (hide >105 m / show <95 m; only visibility this block set,
     va.__culled, is ever restored, so other systems' hiding is
     never overridden); beyond ~45 m it stops casting shadows
     (off >45 m / on <40 m). Runs BEFORE the visibility early-
     return below so a culled Kinari can be restored, throttled
     to a 2 Hz tick like the humanoid block. The companion
     (kinariMesh) and the player are never culled. Desktop only:
     on phones the LOD sweep and the world.js tailor own Kinari
     visibility and caster flags, so this block stands down
     there and phone behaviour is unchanged. */
  if(!K4_PHONE){
    va.__discT = (va.__discT || 0) - (dt || .016);
    if(va.__discT <= 0){
      va.__discT = .5;
      if(typeof playerMesh !== 'undefined' && playerMesh && mesh !== playerMesh
         && !(typeof kinariMesh !== 'undefined' && mesh === kinariMesh)
         && typeof scene !== 'undefined' && scene){
        var kanc = mesh, kInWorld = false;
        while(kanc){ if(kanc === scene){ kInWorld = true; break; } kanc = kanc.parent; }
        if(kInWorld){
          var kdx = mesh.position.x - playerMesh.position.x;
          var kdz = mesh.position.z - playerMesh.position.z;
          var kd2 = kdx * kdx + kdz * kdz;
          if(va.__culled){ if(kd2 < 9025){ mesh.visible = true; va.__culled = false; } }
          else if(mesh.visible && kd2 > 11025){ mesh.visible = false; va.__culled = true; }
          if(mesh.visible){
            var kWantShadow = (va.__shadowOn === false) ? (kd2 < 1600) : (kd2 < 2025);
            if(va.__shadowOn !== kWantShadow){
              va.__shadowOn = kWantShadow;
              mesh.traverse(function(x){
                if(x.isMesh && !/Outline$/.test(x.name || '')) x.castShadow = kWantShadow;
              });
            }
          }
        }
      }
    }
  }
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
      /* V3.2.18: truthiness check added — a key parked as
         `undefined` (gate watch) used to count as "loaded" and
         misled the catch-14 diagnosis; templatesResident in the
         LOD audit is the reliable count, this now agrees. */
      return !!templates[x] && templates[x] !== 'loading' && templates[x] !== 'failed'; });
    var failed = Object.keys(templates).filter(function(x){ return templates[x] === 'failed'; });
    return { templatesLoaded:loaded, templatesFailed:failed, stats:stats,
             materials:Object.keys(matCache).length,
             textures:Object.keys(textures).length };
  }
};
window.__v4KinariAudit = window.EoUKinariV4.audit;
})();

/* V320-OVERRIDES-BEGIN */
if(window.EoUAssets && EoUAssets.manifest){

  /* V3.2.0 (round 3, KTX2): re-encoded models whose .b64 part count
     changed vs the counts baked into the manifest definitions above.
     Generated from the re-encode record — do not hand-edit. */
  if(EoUAssets.manifest['kinari-acornuff']) EoUAssets.manifest['kinari-acornuff'].parts = [
      'assets/models/kinari-acornuff-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-aeralon']) EoUAssets.manifest['kinari-aeralon'].parts = [
      'assets/models/kinari-aeralon-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-ashmantle']) EoUAssets.manifest['kinari-ashmantle'].parts = [
      'assets/models/kinari-ashmantle-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-ashrunner']) EoUAssets.manifest['kinari-ashrunner'].parts = [
      'assets/models/kinari-ashrunner-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-atollback']) EoUAssets.manifest['kinari-atollback'].parts = [
      'assets/models/kinari-atollback-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-barkbeetle']) EoUAssets.manifest['kinari-barkbeetle'].parts = [
      'assets/models/kinari-barkbeetle-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-basalhorn']) EoUAssets.manifest['kinari-basalhorn'].parts = [
      'assets/models/kinari-basalhorn-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-bastillo']) EoUAssets.manifest['kinari-bastillo'].parts = [
      'assets/models/kinari-bastillo-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-beaconwing']) EoUAssets.manifest['kinari-beaconwing'].parts = [
      'assets/models/kinari-beaconwing-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-berrybandit']) EoUAssets.manifest['kinari-berrybandit'].parts = [
      'assets/models/kinari-berrybandit-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-bloomcrest']) EoUAssets.manifest['kinari-bloomcrest'].parts = [
      'assets/models/kinari-bloomcrest-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-borealynx']) EoUAssets.manifest['kinari-borealynx'].parts = [
      'assets/models/kinari-borealynx-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-bramblefox']) EoUAssets.manifest['kinari-bramblefox'].parts = [
      'assets/models/kinari-bramblefox-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-breakerclaw']) EoUAssets.manifest['kinari-breakerclaw'].parts = [
      'assets/models/kinari-breakerclaw-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-breezebeak']) EoUAssets.manifest['kinari-breezebeak'].parts = [
      'assets/models/kinari-breezebeak-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-budwing']) EoUAssets.manifest['kinari-budwing'].parts = [
      'assets/models/kinari-budwing-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cairnowl']) EoUAssets.manifest['kinari-cairnowl'].parts = [
      'assets/models/kinari-cairnowl-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-calderhorn']) EoUAssets.manifest['kinari-calderhorn'].parts = [
      'assets/models/kinari-calderhorn-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-canopcap']) EoUAssets.manifest['kinari-canopcap'].parts = [
      'assets/models/kinari-canopcap-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-canopystag']) EoUAssets.manifest['kinari-canopystag'].parts = [
      'assets/models/kinari-canopystag-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-capkin']) EoUAssets.manifest['kinari-capkin'].parts = [
      'assets/models/kinari-capkin-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-chargecoil']) EoUAssets.manifest['kinari-chargecoil'].parts = [
      'assets/models/kinari-chargecoil-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-chillchick']) EoUAssets.manifest['kinari-chillchick'].parts = [
      'assets/models/kinari-chillchick-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-chipchirp']) EoUAssets.manifest['kinari-chipchirp'].parts = [
      'assets/models/kinari-chipchirp-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cindercurl']) EoUAssets.manifest['kinari-cindercurl'].parts = [
      'assets/models/kinari-cindercurl-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cindergrub']) EoUAssets.manifest['kinari-cindergrub'].parts = [
      'assets/models/kinari-cindergrub-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cinderpup']) EoUAssets.manifest['kinari-cinderpup'].parts = [
      'assets/models/kinari-cinderpup-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-claycub']) EoUAssets.manifest['kinari-claycub'].parts = [
      'assets/models/kinari-claycub-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cloudsail']) EoUAssets.manifest['kinari-cloudsail'].parts = [
      'assets/models/kinari-cloudsail-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-coalchick']) EoUAssets.manifest['kinari-coalchick'].parts = [
      'assets/models/kinari-coalchick-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-coalnip']) EoUAssets.manifest['kinari-coalnip'].parts = [
      'assets/models/kinari-coalnip-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-coraloom']) EoUAssets.manifest['kinari-coraloom'].parts = [
      'assets/models/kinari-coraloom-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cracklejay']) EoUAssets.manifest['kinari-cracklejay'].parts = [
      'assets/models/kinari-cracklejay-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-craghopper']) EoUAssets.manifest['kinari-craghopper'].parts = [
      'assets/models/kinari-craghopper-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-cragkid']) EoUAssets.manifest['kinari-cragkid'].parts = [
      'assets/models/kinari-cragkid-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-crestwing']) EoUAssets.manifest['kinari-crestwing'].parts = [
      'assets/models/kinari-crestwing-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-crownfloe']) EoUAssets.manifest['kinari-crownfloe'].parts = [
      'assets/models/kinari-crownfloe-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-dewskitter']) EoUAssets.manifest['kinari-dewskitter'].parts = [
      'assets/models/kinari-dewskitter-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-dewsnout']) EoUAssets.manifest['kinari-dewsnout'].parts = [
      'assets/models/kinari-dewsnout-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-driftkit']) EoUAssets.manifest['kinari-driftkit'].parts = [
      'assets/models/kinari-driftkit-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-driftwarden']) EoUAssets.manifest['kinari-driftwarden'].parts = [
      'assets/models/kinari-driftwarden-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-drizzlet']) EoUAssets.manifest['kinari-drizzlet'].parts = [
      'assets/models/kinari-drizzlet-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-dunetail']) EoUAssets.manifest['kinari-dunetail'].parts = [
      'assets/models/kinari-dunetail-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-duskveil']) EoUAssets.manifest['kinari-duskveil'].parts = [
      'assets/models/kinari-duskveil-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-dustillo']) EoUAssets.manifest['kinari-dustillo'].parts = [
      'assets/models/kinari-dustillo-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-ember-abomination']) EoUAssets.manifest['kinari-ember-abomination'].parts = [
      'assets/models/kinari-ember-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-emberburrow']) EoUAssets.manifest['kinari-emberburrow'].parts = [
      'assets/models/kinari-emberburrow-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-fernbun']) EoUAssets.manifest['kinari-fernbun'].parts = [
      'assets/models/kinari-fernbun-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-fernhart']) EoUAssets.manifest['kinari-fernhart'].parts = [
      'assets/models/kinari-fernhart-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-flitfinch']) EoUAssets.manifest['kinari-flitfinch'].parts = [
      'assets/models/kinari-flitfinch-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-floeclaw']) EoUAssets.manifest['kinari-floeclaw'].parts = [
      'assets/models/kinari-floeclaw-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-flurrynx']) EoUAssets.manifest['kinari-flurrynx'].parts = [
      'assets/models/kinari-flurrynx-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-frost-abomination']) EoUAssets.manifest['kinari-frost-abomination'].parts = [
      'assets/models/kinari-frost-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-frostcurl']) EoUAssets.manifest['kinari-frostcurl'].parts = [
      'assets/models/kinari-frostcurl-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-frostfinch']) EoUAssets.manifest['kinari-frostfinch'].parts = [
      'assets/models/kinari-frostfinch-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-furnapaw']) EoUAssets.manifest['kinari-furnapaw'].parts = [
      'assets/models/kinari-furnapaw-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-gale-abomination']) EoUAssets.manifest['kinari-gale-abomination'].parts = [
      'assets/models/kinari-gale-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-galeswift']) EoUAssets.manifest['kinari-galeswift'].parts = [
      'assets/models/kinari-galeswift-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-geodillo']) EoUAssets.manifest['kinari-geodillo'].parts = [
      'assets/models/kinari-geodillo-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-glimbug']) EoUAssets.manifest['kinari-glimbug'].parts = [
      'assets/models/kinari-glimbug-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-gloamlet']) EoUAssets.manifest['kinari-gloamlet'].parts = [
      'assets/models/kinari-gloamlet-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-glowgecko']) EoUAssets.manifest['kinari-glowgecko'].parts = [
      'assets/models/kinari-glowgecko-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-grovecrest']) EoUAssets.manifest['kinari-grovecrest'].parts = [
      'assets/models/kinari-grovecrest-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-groveguard']) EoUAssets.manifest['kinari-groveguard'].parts = [
      'assets/models/kinari-groveguard-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-gustfleece']) EoUAssets.manifest['kinari-gustfleece'].parts = [
      'assets/models/kinari-gustfleece-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-harbourbill']) EoUAssets.manifest['kinari-harbourbill'].parts = [
      'assets/models/kinari-harbourbill-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-hearthfang']) EoUAssets.manifest['kinari-hearthfang'].parts = [
      'assets/models/kinari-hearthfang-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-hearthslug']) EoUAssets.manifest['kinari-hearthslug'].parts = [
      'assets/models/kinari-hearthslug-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-hollowhop']) EoUAssets.manifest['kinari-hollowhop'].parts = [
      'assets/models/kinari-hollowhop-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-hushhare']) EoUAssets.manifest['kinari-hushhare'].parts = [
      'assets/models/kinari-hushhare-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-hushplume']) EoUAssets.manifest['kinari-hushplume'].parts = [
      'assets/models/kinari-hushplume-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-icethicket']) EoUAssets.manifest['kinari-icethicket'].parts = [
      'assets/models/kinari-icethicket-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-icicleaf']) EoUAssets.manifest['kinari-icicleaf'].parts = [
      'assets/models/kinari-icicleaf-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-kilnback']) EoUAssets.manifest['kinari-kilnback'].parts = [
      'assets/models/kinari-kilnback-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-kilncalf']) EoUAssets.manifest['kinari-kilncalf'].parts = [
      'assets/models/kinari-kilncalf-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-kitelet']) EoUAssets.manifest['kinari-kitelet'].parts = [
      'assets/models/kinari-kitelet-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-leafkit']) EoUAssets.manifest['kinari-leafkit'].parts = [
      'assets/models/kinari-leafkit-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-loamole']) EoUAssets.manifest['kinari-loamole'].parts = [
      'assets/models/kinari-loamole-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-lumenwing']) EoUAssets.manifest['kinari-lumenwing'].parts = [
      'assets/models/kinari-lumenwing-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-marlmunk']) EoUAssets.manifest['kinari-marlmunk'].parts = [
      'assets/models/kinari-marlmunk-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-mirebloom']) EoUAssets.manifest['kinari-mirebloom'].parts = [
      'assets/models/kinari-mirebloom-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-mirehaven']) EoUAssets.manifest['kinari-mirehaven'].parts = [
      'assets/models/kinari-mirehaven-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-mistnewt']) EoUAssets.manifest['kinari-mistnewt'].parts = [
      'assets/models/kinari-mistnewt-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-moonmantle']) EoUAssets.manifest['kinari-moonmantle'].parts = [
      'assets/models/kinari-moonmantle-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-moonmoll']) EoUAssets.manifest['kinari-moonmoll'].parts = [
      'assets/models/kinari-moonmoll-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-mosscoil']) EoUAssets.manifest['kinari-mosscoil'].parts = [
      'assets/models/kinari-mosscoil-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-mossfawn']) EoUAssets.manifest['kinari-mossfawn'].parts = [
      'assets/models/kinari-mossfawn-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-murktoad']) EoUAssets.manifest['kinari-murktoad'].parts = [
      'assets/models/kinari-murktoad-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-nibbleclaw']) EoUAssets.manifest['kinari-nibbleclaw'].parts = [
      'assets/models/kinari-nibbleclaw-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-nimbuswool']) EoUAssets.manifest['kinari-nimbuswool'].parts = [
      'assets/models/kinari-nimbuswool-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-pebblepup']) EoUAssets.manifest['kinari-pebblepup'].parts = [
      'assets/models/kinari-pebblepup-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-pebblit']) EoUAssets.manifest['kinari-pebblit'].parts = [
      'assets/models/kinari-pebblit-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-petalbat']) EoUAssets.manifest['kinari-petalbat'].parts = [
      'assets/models/kinari-petalbat-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-pondleap']) EoUAssets.manifest['kinari-pondleap'].parts = [
      'assets/models/kinari-pondleap-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-pufflark']) EoUAssets.manifest['kinari-pufflark'].parts = [
      'assets/models/kinari-pufflark-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-puffpearl']) EoUAssets.manifest['kinari-puffpearl'].parts = [
      'assets/models/kinari-puffpearl-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-puffrost']) EoUAssets.manifest['kinari-puffrost'].parts = [
      'assets/models/kinari-puffrost-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-pumipuff']) EoUAssets.manifest['kinari-pumipuff'].parts = [
      'assets/models/kinari-pumipuff-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-pyreplume']) EoUAssets.manifest['kinari-pyreplume'].parts = [
      'assets/models/kinari-pyreplume-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-quarryback']) EoUAssets.manifest['kinari-quarryback'].parts = [
      'assets/models/kinari-quarryback-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-raintuft']) EoUAssets.manifest['kinari-raintuft'].parts = [
      'assets/models/kinari-raintuft-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-reedling']) EoUAssets.manifest['kinari-reedling'].parts = [
      'assets/models/kinari-reedling-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-reedrift']) EoUAssets.manifest['kinari-reedrift'].parts = [
      'assets/models/kinari-reedrift-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-reedstilt']) EoUAssets.manifest['kinari-reedstilt'].parts = [
      'assets/models/kinari-reedstilt-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-reedwhirl']) EoUAssets.manifest['kinari-reedwhirl'].parts = [
      'assets/models/kinari-reedwhirl-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-reefroam']) EoUAssets.manifest['kinari-reefroam'].parts = [
      'assets/models/kinari-reefroam-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-ridgehorn']) EoUAssets.manifest['kinari-ridgehorn'].parts = [
      'assets/models/kinari-ridgehorn-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-rimehorn']) EoUAssets.manifest['kinari-rimehorn'].parts = [
      'assets/models/kinari-rimehorn-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-rimepounce']) EoUAssets.manifest['kinari-rimepounce'].parts = [
      'assets/models/kinari-rimepounce-meshy-v2633.glb.b64.part1',
      'assets/models/kinari-rimepounce-meshy-v2633.glb.b64.part2'];
  if(EoUAssets.manifest['kinari-rimequill']) EoUAssets.manifest['kinari-rimequill'].parts = [
      'assets/models/kinari-rimequill-meshy-v2633.glb.b64.part1',
      'assets/models/kinari-rimequill-meshy-v2633.glb.b64.part2'];
  if(EoUAssets.manifest['kinari-ripplekin']) EoUAssets.manifest['kinari-ripplekin'].parts = [
      'assets/models/kinari-ripplekin-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-rippleray']) EoUAssets.manifest['kinari-rippleray'].parts = [
      'assets/models/kinari-rippleray-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-rootsnout']) EoUAssets.manifest['kinari-rootsnout'].parts = [
      'assets/models/kinari-rootsnout-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-rumblecalf']) EoUAssets.manifest['kinari-rumblecalf'].parts = [
      'assets/models/kinari-rumblecalf-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-sailfin']) EoUAssets.manifest['kinari-sailfin'].parts = [
      'assets/models/kinari-sailfin-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-sailskip']) EoUAssets.manifest['kinari-sailskip'].parts = [
      'assets/models/kinari-sailskip-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-scoopup']) EoUAssets.manifest['kinari-scoopup'].parts = [
      'assets/models/kinari-scoopup-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-seedbug']) EoUAssets.manifest['kinari-seedbug'].parts = [
      'assets/models/kinari-seedbug-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-shadeprowl']) EoUAssets.manifest['kinari-shadeprowl'].parts = [
      'assets/models/kinari-shadeprowl-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-shalepaw']) EoUAssets.manifest['kinari-shalepaw'].parts = [
      'assets/models/kinari-shalepaw-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-shoalback']) EoUAssets.manifest['kinari-shoalback'].parts = [
      'assets/models/kinari-shoalback-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-shoalwarden']) EoUAssets.manifest['kinari-shoalwarden'].parts = [
      'assets/models/kinari-shoalwarden-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-sleetwaddle']) EoUAssets.manifest['kinari-sleetwaddle'].parts = [
      'assets/models/kinari-sleetwaddle-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-snowbud']) EoUAssets.manifest['kinari-snowbud'].parts = [
      'assets/models/kinari-snowbud-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-snowtusk']) EoUAssets.manifest['kinari-snowtusk'].parts = [
      'assets/models/kinari-snowtusk-meshy-v2633.glb.b64.part1',
      'assets/models/kinari-snowtusk-meshy-v2633.glb.b64.part2'];
  if(EoUAssets.manifest['kinari-sootwing']) EoUAssets.manifest['kinari-sootwing'].parts = [
      'assets/models/kinari-sootwing-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-sparkmew']) EoUAssets.manifest['kinari-sparkmew'].parts = [
      'assets/models/kinari-sparkmew-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-spiralune']) EoUAssets.manifest['kinari-spiralune'].parts = [
      'assets/models/kinari-spiralune-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-starsett']) EoUAssets.manifest['kinari-starsett'].parts = [
      'assets/models/kinari-starsett-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-staticurl']) EoUAssets.manifest['kinari-staticurl'].parts = [
      'assets/models/kinari-staticurl-meshy-v2633.glb.b64.part1',
      'assets/models/kinari-staticurl-meshy-v2633.glb.b64.part2'];
  if(EoUAssets.manifest['kinari-storm-abomination']) EoUAssets.manifest['kinari-storm-abomination'].parts = [
      'assets/models/kinari-storm-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-stormbrow']) EoUAssets.manifest['kinari-stormbrow'].parts = [
      'assets/models/kinari-stormbrow-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-stormslink']) EoUAssets.manifest['kinari-stormslink'].parts = [
      'assets/models/kinari-stormslink-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-stratillo']) EoUAssets.manifest['kinari-stratillo'].parts = [
      'assets/models/kinari-stratillo-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-streamskip']) EoUAssets.manifest['kinari-streamskip'].parts = [
      'assets/models/kinari-streamskip-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-striderock']) EoUAssets.manifest['kinari-striderock'].parts = [
      'assets/models/kinari-striderock-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-summitram']) EoUAssets.manifest['kinari-summitram'].parts = [
      'assets/models/kinari-summitram-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tempestjay']) EoUAssets.manifest['kinari-tempestjay'].parts = [
      'assets/models/kinari-tempestjay-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-terra-abomination']) EoUAssets.manifest['kinari-terra-abomination'].parts = [
      'assets/models/kinari-terra-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-thermaloft']) EoUAssets.manifest['kinari-thermaloft'].parts = [
      'assets/models/kinari-thermaloft-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-thicketlop']) EoUAssets.manifest['kinari-thicketlop'].parts = [
      'assets/models/kinari-thicketlop-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-thundercrest']) EoUAssets.manifest['kinari-thundercrest'].parts = [
      'assets/models/kinari-thundercrest-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tide-abomination']) EoUAssets.manifest['kinari-tide-abomination'].parts = [
      'assets/models/kinari-tide-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tidestrider']) EoUAssets.manifest['kinari-tidestrider'].parts = [
      'assets/models/kinari-tidestrider-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tumbletuft']) EoUAssets.manifest['kinari-tumbletuft'].parts = [
      'assets/models/kinari-tumbletuft-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tuskier']) EoUAssets.manifest['kinari-tuskier'].parts = [
      'assets/models/kinari-tuskier-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tuskledge']) EoUAssets.manifest['kinari-tuskledge'].parts = [
      'assets/models/kinari-tuskledge-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-tusklet']) EoUAssets.manifest['kinari-tusklet'].parts = [
      'assets/models/kinari-tusklet-meshy-v2633.glb.b64.part1',
      'assets/models/kinari-tusklet-meshy-v2633.glb.b64.part2'];
  if(EoUAssets.manifest['kinari-umbral-abomination']) EoUAssets.manifest['kinari-umbral-abomination'].parts = [
      'assets/models/kinari-umbral-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-veilbat']) EoUAssets.manifest['kinari-veilbat'].parts = [
      'assets/models/kinari-veilbat-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-velloon']) EoUAssets.manifest['kinari-velloon'].parts = [
      'assets/models/kinari-velloon-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-velvetide']) EoUAssets.manifest['kinari-velvetide'].parts = [
      'assets/models/kinari-velvetide-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-velvkit']) EoUAssets.manifest['kinari-velvkit'].parts = [
      'assets/models/kinari-velvkit-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-verdant-abomination']) EoUAssets.manifest['kinari-verdant-abomination'].parts = [
      'assets/models/kinari-verdant-abomination-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-voltpounce']) EoUAssets.manifest['kinari-voltpounce'].parts = [
      'assets/models/kinari-voltpounce-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-voltweaver']) EoUAssets.manifest['kinari-voltweaver'].parts = [
      'assets/models/kinari-voltweaver-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-warmole']) EoUAssets.manifest['kinari-warmole'].parts = [
      'assets/models/kinari-warmole-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-whifflet']) EoUAssets.manifest['kinari-whifflet'].parts = [
      'assets/models/kinari-whifflet-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-whistrel']) EoUAssets.manifest['kinari-whistrel'].parts = [
      'assets/models/kinari-whistrel-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-windskein']) EoUAssets.manifest['kinari-windskein'].parts = [
      'assets/models/kinari-windskein-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-wispuff']) EoUAssets.manifest['kinari-wispuff'].parts = [
      'assets/models/kinari-wispuff-meshy-v2633.glb.b64.part1'];
  if(EoUAssets.manifest['kinari-zephyrmoth']) EoUAssets.manifest['kinari-zephyrmoth'].parts = [
      'assets/models/kinari-zephyrmoth-meshy-v2633.glb.b64.part1'];
}
/* V320-OVERRIDES-END */
