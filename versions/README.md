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
- V1.0.1: Unity Band press opens radial menu only; midway menu removed.
- V1.0.0 created for the 3D visual overhaul; foundations stage landed
  (sculpting library, GLB loader, environment lighting, Leafkit/cottage/tree
  showcase, Boy/Girl character creation).
- V0 preserved as the completed 31-item build.
- Resonance Shift button fix applied to main, V0 and V1.0.0.
- Kinari Field Guide updated to all 78 canonical forms.
- Versioning policy set: feature = minor version, small fix = patch version,
  main game link always a copy of the latest version.
