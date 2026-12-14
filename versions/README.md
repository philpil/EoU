# Echoes of Unity — Versions & Changelog

Different by nature. United by bond.

This folder is the version record for Echoes of Unity. Every version is a
playable folder in this repo, and the **main game link is always a copy of
the latest version**:

- Main (latest): https://philpil.github.io/EoU/echoes-of-unity.html
- Kinari Field Guide: https://philpil.github.io/EoU/kinari-field-guide.html

## Versioning rules

- **New feature** → new minor version folder (e.g. `V1.1.0/`), copied from the
  previous latest, feature added there, changelog entry added below, and the
  main game link updated to a copy of the new latest.
- **Small fix** → new patch version folder (e.g. `V1.1.1/`), same process.
- **Major overhaul / breaking change** → new major version (e.g. `V2.0.0/`).
- Older version folders are preserved playable and never edited after release,
  except for a fix Phil explicitly asks to backport.
- Saves use browser localStorage per origin, so a journey continues across
  versions; save compatibility is maintained or migrated.

## Versions

### V2.0.0 — 3D visual overhaul (latest, 2026-12-11)
Play: https://philpil.github.io/EoU/V2.0.0/echoes-of-unity.html

The graphics overhaul line, containing all latest features. Overhaul stages landed: foundations, materials & lighting (procedural PBR
textures, per-region fog/palettes, quality presets scaling shadows/env),
plus HUD fixes (quest tracker toggle, cleaned profile HUD, compass hides
under modals, text selection disabled), and vegetation/terrain/water
(region tree types instanced, grass/flowers/ferns/reeds with wind sway,
terrain strata/wet-band detail, water/lava improvements). Remaining:
architecture/props (Sculta adopted for buildings/props), humanoids/
NPCs, all 78 Kinari, animation/performance.
Feature versions continue as V2.1.0, fixes as V2.0.1.

### V1.0.1 — Unity Band radial menu fix (2026-12-11)
Play: https://philpil.github.io/EoU/V1.0.1/echoes-of-unity.html

Normal press of the Unity Band button opens the radial menu (previously
long-press only); tap midway menu removed. Radial expanded to 10 entries
(Sanctuaries, Kinari, Dex, Trials, Bag, Quests, Journal, Map, Help,
Profile) so nothing was lost.

### V1.0.0 — 3D visual overhaul foundations (2026-12-11)
Play: https://philpil.github.io/EoU/V1.0.0/echoes-of-unity.html

Everything in V0, plus the first stage of the complete 3D visual overhaul:

- Sculpting library (`assets/sculpt.js`): SDF/metaball fused-surface meshing,
  vertex-colour painting, tapered tubes, leaf shards, bevelled boxes.
- Minimal GLB loader with asset manifest and procedural fallback (a missing
  model never breaks the game; GLB shipped base64-encoded).
- Environment lighting (PMREM procedural sky), night ambient lift preserved,
  no new point lights.
- Showcase garden plot at Crosshaven south-east plaza: Leafkit GLB
  (5,860 tris, 10-bone rig, Idle/Walk), cottage (5,954 tris), tree
  (4,888 tris).
- Boy/Girl character creation with canon defaults (orange-cap boy,
  teal-ponytail girl), saved and backfilled for old saves.
- Resonance Shift fix: Profile → Companion button now responds; early tap
  shows exact Experience/Bond/Essence have/need numbers.

Next overhaul stages: materials/lighting, vegetation/terrain/water,
architecture/props, humanoids/NPCs, all 78 Kinari, animation/performance.

### V0 — Completed 31-item build (2026-12-11)
Play: https://philpil.github.io/EoU/V0/echoes-of-unity.html

Preserved playable copy of the game before the visual overhaul. The 31-item
programme built from Phil's design docs and prototype images, in six batches:

1. Sanctuary menu/jobs/upgrades; Player, Regional Honour, Achievements.
2. Kinari roster, Inventory and equipment, Quests, Journal, Settings, HUD.
3. Canonical 78-form roster replacing invented species; Resonance Shift
   evolution; companion perks; world talents and mounts.
4. Fog-of-war map; resonance waypoints; flight network; restoration sites;
   settlement growth; airship and sea travel.
5. Eight Unity Trials and sigils; quest spine and named quests; Severance
   and abomination bosses incl. Project Unity; NPC roles and forage crops;
   Kinari Dex (per-region lists, caught status, counts, My Kinari button).
6. Settlement building kits; 29 interiors with quest NPCs inside; Player
   Home, Med Centres, Notice Boards; shops and tavern drinks; brand pass;
   sanctuary Kinari relocation between attuned sanctuaries.

Plus the Resonance Shift button fix (delegated handler).

## Changelog

### 2026-12-11
- V2.0.0 created as the graphics overhaul line containing all latest features; main link copies it.
- V2.0.0 materials & lighting stage + HUD fixes (quest toggle, profile HUD cleanup, no text selection).
- V2.0.0 vegetation/terrain/water stage (region trees, instanced ground vegetation with wind sway, terrain detail, water/lava).
- V2.1.0 guided tutorial (21 steps, home-region tour) + multiple characters (4 slots, save migration) + abomination shade-swarm fix and boss tuning; main link copies V2.1.0.
- V2.1.0 architecture/props stage + map/label fixes.
- V2.2.0 weather, music/SFX toggles, honour items, Research Hub, Codex rename; main link copies V2.2.0.
- V2.2.0 humanoids/NPCs overhaul stage + seated rider pose.
- V2.2.0 Kinari overhaul stage (all 78 forms).
- V2.2.0 final overhaul polish (holes fix, plaza dressing, culling, portraits).
- V2.3.0 Blender V4 player/NPC rollout + tree trunk fix; main link copies V2.3.0.
- V2.4.0 Blender Kinari + town squares/collision/rivers/HUD; main link copies V2.4.0.
- V2.4.1 stallholders + landscape HUD + fullscreen; main link copies V2.4.1.
- V2.4.2 landscape big-map fix; main link copies V2.4.2.
- V2.4.3 vignette + short hair/bandana fixes; main link copies V2.4.3.
- V2.5.0 Blender house rollout; main link copies V2.5.0.
- V2.5.1 Blender market stall rollout; main link copies V2.5.1.
- V2.5.2 Blender tavern rollout; main link copies V2.5.2.
- V2.5.3 Blender sanctuary rollout; main link copies V2.5.3.
- V2.5.4 Blender research centre rollout; main link copies V2.5.4.
- V2.5.5 Blender arena rollout and interior battles; main link copies V2.5.5.
- V2.5.6 Blender town hall rollout; main link copies V2.5.6.
- V2.5.7 Procedural terrain textures; main link copies V2.5.7.
- V2.5.8 Blender Kinari Centre rollout: new Kinari Centre model at all 9 centres (paw-and-leaf crest, hanging paw sign, arched windows, porch); fenced run excluded from the game model due to per-town footprint clashes; interiors, keepers, doors, colliders and labels preserved; main link copies V2.5.8.
- V2.5.9 Blender Med Centre rollout: new Med Centre model at all 9 centres (cross-and-leaf medallion, hanging cross sign, blue slate roof, soft-blue shutters); herb garden kept only in towns where its footprint fits (checked per town against the town plan), dropped where it would clash; interiors, healers, healing, doors, colliders and labels preserved; main link copies V2.5.9.
- V2.5.10 Blender Workshop rollout: new Workshop model at all 9 workshops (external forge chimney with deep-orange ember glow, gold gear crest, gear-and-hammers sign, rust banners); the open work yard (shelter, anvil, workbench, grindstone, brazier) ships as a separate model placed per town only where its footprint fits that town's plan, dropped where it would clash; regional roof/wall/shutter/banner tints; shops, doors, colliders and labels preserved (workshops have no interior); main link copies V2.5.10.
- V2.5.13 Blender Your Home rollout: new Your Home model replaces the cottage at the single Crosshaven home plot only (twin gables, blue slate roofs, red shutters, brick chimney, compass crest, mailbox and bench); the side vegetable garden ships in the same model as a separate prop group and is placed only if its footprint clears the neighbouring Guild Hall plot on a live collider check at load, otherwise it is held back; chimney smoke omitted (Batch E sprite smoke is the later route); interior, bed rest, storage, door, colliders and label preserved; all other houses keep the cottage model; main link copies V2.5.13.
- V2.5.14 Blender waypoint rollout: new resonance waypoint model at all 9 structures (carved obelisk with gold compass inlay, floating affinity crystal in a gold ring, two-tier stone platform, region-tinted banners); crystal/ring/compass glow driven by the existing activation flags with per-region crystal colour from B4_ACCENT, crystal bob/spin animation preserved; waypoint collider grows r 2.2 to r 3.4 for the wider platform; ids, positions, free travel, map reveal, Honour and labels preserved; main link copies V2.5.14.
- V2.5.16 Blender castle rollout: Crosshaven castle rebuilt from the approved modular kit (curtain wall with modelled merlons, round towers with slate spires, gatehouses with raised portcullis and compass crest, keep with glowing crystal) arrayed around the existing ring; WALL_R, all 8 gate openings, cheek walls, collider chain, keep position/collider/label, moat, bridges and __testCastle hooks preserved; portal-arch module not placed (no in-game counterpart); main link copies V2.5.16.
- V2.5.17 Blender ports rollout: new flight roost (9), airship port (6) and sea port (5) models replace the procedural Batch 4 structures — roost keeper huts get regional roof/banner tints, sea-port piers are aimed at the water, airship gangways face the approach; flight (12 silver, express double), airship (18) and sea (8) fares, keepers, ids, labels, interact points and centre colliders preserved, with small added prop colliders for the roost hut, airship tower base and sea hut; main link copies V2.5.17.
- V2.6.2 Batch C people pass: 1024px painted humanoid textures (GPU-mitigation set: jacket/hair/faces at 1024, support zones at 512, ~28 MB shared), clump-hair rebuilds for player Boy/Girl and keeper/apron NPC families, Fresnel rim term in the toon zone materials, and two hero models — Elder Kaen (beard + staff) at the Ashen Plateau and the Chairman at the Unity Trials desk; NPC names/roles/quests unchanged; main link copies V2.6.2.
- V2.6.3 Batch E magic & effects: one pooled particle system (single draw call, 4,096-particle pool, no new lights) drives portal swirls and essence motes, bond and Resonance Shift sparkle bursts, combat hit sparks and gather puffs; sprite flames replace the cone flames at arena braziers, interior fireplaces and watchtower beacons; abominations and Project Unity gain pulsing cracked-glow seams with seam sparks; essence motes drift at attuned sanctuaries and activated waypoints; new Settings → Graphics → Effects option (Full / Reduced / Off — Off restores the cone flames); gameplay, saves and layout unchanged; main link copies V2.6.3. (Built on the V2.6.2 working copy, which itself was based on V2.5.9 — see REPORT-V263.md.)
- V2.6.4 Batch F interiors pass: production dressing kits replace the furniture inside all 29 interiors — taverns get a panelled bar with brass foot rail, beer taps and bottle back-shelves, dressed tables (plates, candles) and ladder-back chairs; Kinari Centres get rimmed nests with cushions and eggs, perches, hay bales and a wall-mounted herb rack above the counter; Med Centres get finial beds and privacy screens; Your Home gets a finial bed, arched-lid storage chest with iron straps and the unchanged dynamic sigil wall; the Guild Hall gets a clerk's desk (parchment, scroll, ink) and a notice board; every room gets a painted motif rug (diamond / paw / cross / star). Interior ids, spawn/exit points, exact-door return, colliders, indoor NPC and quest positions, drink shop, healing and home-rest flows are unchanged, and the Batch E fireplace flame registration is preserved; main link copies V2.6.4.
- V2.6.5 Consolidated B–F release: the five parallel upgrade branches are merged onto the completed Batch A building chain (V2.5.17) as a single release, superseding the un-pushed V2.6.0–V2.6.4 working copies. Batch B Kinari poster pass: all 32 archetypes / 78 forms get layered painted leaf/feather/flame cards (base and evolution zones), the glossy-eye face system, per-form painted markings and per-species poster textures; Breezebeak's folded wing rebuilt as tucked cards; Cinderpup de-blotched. Batch D living world: leaf-card foliage in the instanced vegetation, water shader foam band and distance sparkle (flat foam rings retired), layered waterfalls with plunge-pool foam and mist. Batch C people pass and Batch E magic & effects and Batch F interiors pass as described in the V2.6.2–V2.6.4 entries above. All V2.5.17 building models, ids, gameplay, saves and layout preserved; main link copies V2.6.5.
- V2.6.6 Batch G UI + branding pass: the approved design proof (UI-BRANDING-PROOF.md) implemented as paint only — CSS design tokens (Deep Ocean #0B1F2B, Gold #C9A962, Ivory #F4EFE6, Sand #D6C39F, Earth #5A432E, parchment #F1E5C8→#E7D6AC); an inline SVG sprite with the locked 8-affinity icon set and the compass-star/leaf-wreath emblem replaces the old crest on the title and character screens, the Band menu header and the favicon (plus a chunkier mono emblem variant for small sizes); affinity SVG icons now appear in the Codex region chips and detail, and on the world-talent Interact prompt; the pause/Band suite is reskinned to parchment with a shared torn-edge SVG filter, navy top bar and gold buttons; in-world modals, HUD compass, scan card and quest box get the navy-glass + cyan polish; the full map gets a parchment frame and legend. Structure, buttons, handlers, gameplay and saves unchanged; +2.2 KB gz total, no new scripts; main link copies V2.6.6.
- V2.6.7 Playtest fixes (Phil, 2026-12-14, from playing V2.6.5): Profile > Companion gains a Feed button next to Heal — it runs the same feed action as the Kinari menu Bond tab (one Trail Treat: +20 Kinari Health, +8 bond XP, mood/energy bond activity, now shared as feedCompanionInstance) and is disabled ("Feed — no treats") when the bag holds no Trail Treats; mounts are never blocked by tiredness — the Energy < 15 check is removed from mountEligible, so a Kinari can be mounted and ridden at 0 Energy (mountable species and Bond Level requirements unchanged, as is the 0 HP exhaustion block); built on V2.6.5, Batch G (V2.6.6) paint ports on top; main link copies V2.6.7.
- V2.6.8 Combined Batch G + playtest fixes: the V2.6.6 Batch G UI/branding reskin (as described in the V2.6.6 entry above) merged onto V2.6.7, so the parchment Band suite, affinity SVG icons, new emblem/favicon and navy-glass in-world polish ship together with Phil's Profile > Companion Feed button and the no-tiredness mount fix (as described in the V2.6.7 entry above). Two fixes on top, ported from the V2.6.6 working copy: (1) Batch G had redefined the global CSS --ink token to dark parchment ink, which made the main-menu "ECHOES of" title and the Continue / character-slot button labels render near-black on the dark menu background; the dark ink tokens are no longer defined on :root — instead #bandMenuSheet and #fullMap scope --ink/--ink-soft to the dark parchment values, so parchment surfaces keep dark ink and every dark surface keeps the light global --ink. (2) Phil's real logo replaces the drawn crest: the title and character screens show assets/logo-crest.png (512px) and the favicon is assets/logo-favicon.png (128px). Structure, buttons, handlers, gameplay and saves otherwise unchanged; main link copies V2.6.8.
- V2.6.9 Batch G completion (Phil playtest of V2.6.8, 2026-12-14): (1) Main menu and character creation get the approved mock's scenic backdrop — daytime sky gradient, sun glow, layered mountain ranges with snow caps and a castle silhouette, lake band — replacing the near-black green; the tagline becomes the mock's cream pill, menu buttons become gold-outlined navy glass, character slots become navy-glass cards, and Phil's real logo crest, light title and gold primary are unchanged. (2) Phone portrait menus are full height: the Band sheet is pinned between the safe-area top and bottom (~95% of the viewport; before, it was bottom-anchored with only a max-height, so its top slid off-screen and short sub-pages sat at content height), and the Profile, Kinari detail, Collection, World/Lore, How to Play, Trials/shops (b5) and Band transport cards fill the screen height with internal scrolling; desktop keeps its max-height caps. (3) No missed backgrounds: Profile (Phil's flagged miss), Kinari detail, Collection, pause, World of Kinari, How to Play, Band transport and the menu confirm dialogs join the parchment suite, including their inner components (stat tiles, companion card, collection cards, b2 tabs/stats/moves, region rows); inside the Band sheet the sanctuary cards, quest rows, journal entries, Codex detail, trial rows and Kinari tiles move from dark-teal islands to parchment tints; the full map's quest panel and sanctuary pop-up join its parchment frame; HUD vitals, dialogue, toast, tutorial card, sprint button, bag pills and the quest pill finish the navy-glass conversion; the world-loading backdrop goes navy. (4) Contrast pass (WCAG AA targets): small gold-on-parchment text (gold-deep 2.8–3.2:1, gold2 ~1.4:1) moves to Earth (5.9–7.4:1) — bag values, sanctuary hints and links, journal headings, map legend/header accents; light text left on the parchment map frame (title, waypoint status, hint line) moves to ink/ink-soft; Kinari detail's inline white/gold text moves to ink on parchment. Paint only — structure, buttons, handlers, gameplay and saves unchanged; main link copies V2.6.9.
- V2.6.10 Portrait brightness fix (Phil playtest of V2.6.9, 2026-12-14): the Profile character portrait, companion portrait and all Kinari portraits (Collection tiles, Band Kinari tiles, Kinari detail, sanctuary residents, HUD avatar) rendered dark and murky on the new parchment cards. Root cause: the offscreen portrait stage rendered with no tone mapping and a small light rig (hemisphere with a near-black green ground colour, one key light), while the models are calibrated for the main world's rendering — ACES tone mapping at 1.2 exposure, a hemisphere + ambient + key + fill light sum, PMREM sky bounce, and (for the Blender V4 toon materials) a deliberate 0.52x diffuse darkening against that full sum — so on the portrait stage they came out at roughly half brightness, and the transparent PNGs then sat in dark-green CSS frames. Fix: one shared portrait rig in world.js (_portraitRig) used by captureCharPortrait, captureKinariPortrait, the v6 auto-fit Kinari override and the character-creation 3D preview — ACES tone mapping at the world's 1.2 exposure on the portrait and preview renderers, the same PMREM sky bounce via Sculpt.envLighting, brighter sky/ground hemisphere (1.35), key 1.3, a front fill and the world's warm ambient, a light meadow ground disc (was dark green 0x2c5238), and a soft sky-to-parchment scenic backdrop (Batch G palette) baked into every portrait; the CSS portrait frames (.prof-portrait, .prof-comp-pic, .coll-pic, .kd-pic, Band tiles, sanctuary thumbs, HUD avatar) get the matching light sky-to-parchment gradient for the loading state. Measured on the probe harness: model-centre luminance rises from 103 to 136 (character) and 120 to 168 (Leafkit) on a 0-255 scale, with colours unchanged in hue. No gameplay, saves or structure changes; main link copies V2.6.10.
- V2.6.12 Meshy character proof (NOT pushed; built on V2.6.10 at Phil's request, 2026-12-14): the Meshy-generated explorer (orange jacket, from Phil's reference image; 100,000 tris, remeshed, textured) is rigged in Blender with the game's 16-bone humanoid skeleton and the factory clip set (Idle, Walk, Run, Gather, Attack, Skill, Surge, Mend, Seated) and replaces the player-boy model. Rigging notes: Blender bone-heat weighting failed on this mesh (it is ~1,000 small disconnected surface patches, not one welded shell), so weights are distance-based, welded by vertex position and smoothed across patch seams, with a far-bone guard; deformation is clean for Idle/Walk/Run/Seated, with a moderate stretch of the shirt side at the raised-arm extreme of Attack. Textures slimmed to max 1024px (rigged GLB 7.54 MB; shipped humanoid-player-boy.glb.b64 10.19 MB vs 0.81 MB before — proof only, well over the per-model perf gate). humanoids-v4.js: the player-boy template keeps its baked Meshy material/texture instead of the zone toon materials. The Meshy mesh has no hair/accessory zones, so hair-style/accessory toggles and skin/hair tints no-op for the boy (no errors); the girl model is unchanged. Verified headless: Boy created, world entered, player audit 100,000 tris / 16 bones, Idle + Walk + mounted Seated clips confirmed playing, zero console errors. Merges into the main line only if Phil approves.
- V2.6.13 Live logo fix: V2.6.9/V2.6.10 are live but Phil's logo never reached GitHub — both GitHub write routes are text-only, so assets/logo-crest.png and assets/logo-favicon.png could not be pushed and the live menu crest + favicon 404'd. Fix (built on V2.6.10; V2.6.11 scale and V2.6.12 rig land separately and this fix ports on top): the two PNGs now ship base64-encoded as assets/logo-crest.png.b64 and assets/logo-favicon.png.b64 — the same pattern as the .glb.b64 models — and a tiny inline loader script in echoes-of-unity.html fetches and decodes them at runtime, swaps the crest into both crest <img> elements (main menu + world-loading card, marked data-logo-crest with alt text and a transparent placeholder) and sets the favicon dynamically; a failed fetch is a graceful no-op. The raw .png files are removed from this version's assets (originals preserved in V2.6.10). Verified headless against a local static server: menu and loading crests render Phil's crest, favicon resolves, zero page errors, and no request is made to the raw .png paths. HTML + the two .b64 files only; no gameplay, saves or structure changes; main link copies V2.6.13.
- V2.6.11 Building scale rollout (Phil, 2026-12-14: "the character seems to be taller than doors"): the player stands 2.26 units to the cap, so every loader scale is bumped until its door clears ~2.55 — houses 0.76→0.84, tavern 0.72→0.82, Your Home 0.80→1.00, Kinari Centre / Med Centre / Workshop 0.68→0.72, Town Hall 0.68→0.71, Guild Hall 0.68→0.70; signatures grow too (Smelter 0.78→0.98, Lighthouse 1.00→1.16, Windmill 0.90→1.09, Quarry Office 0.90→1.06, Storm Beacon 0.80→1.09, Aurora Lodge 0.85→1.02), and the Tree Observatory and Swamp Dock — whose doors no sane scale could fix — get a Blender door remodel instead (door leaves enlarged to 1.20×2.62 and 1.28×2.75 GLB units, their cabin/hut walls raised to contain them, triangle counts unchanged) at scales 1.00 and 0.95. Achieved door clearances: house 2.62, tavern 2.62, centres/workshop 2.58, town hall 2.57, guild hall 2.60, signatures 2.54–2.62, Your Home 2.52. Hand-placed colliders in world.js are multiplied by the same factors (loader-derived prop colliders scale automatically); the tavern's front outdoor-table collider keeps a trimmed radius (the V2.5.2 precedent) and the Storm Beacon's collider grows x1.30 rather than x1.3625 so its door point stays outside the wall. Door points, labels, interiors, ids, gameplay and saves unchanged; no town respacing was needed. Verified: all per-type swap audits full with zero fallback, all 64 building door points collider-clear and reachable (the 7 regional town-hall drive-sim notes are pre-existing in V2.6.10 — a sign pole beside those doors — not from this change), zero building-collider overlaps, zero console errors; main link copies V2.6.11.
- V1.0.1: Unity Band press opens radial menu only; midway menu removed.
- V1.0.0 created for the 3D visual overhaul; foundations stage landed
  (sculpting library, GLB loader, environment lighting, Leafkit/cottage/tree
  showcase, Boy/Girl character creation).
- V0 preserved as the completed 31-item build.
- Resonance Shift button fix applied to main, V0 and V1.0.0.
- Kinari Field Guide updated to all 78 canonical forms.
- Versioning policy set: feature = minor version, small fix = patch version,
  main game link always a copy of the latest version.
