# EoU - Echoes of Unity

**Different by nature. United by bond.**

Game design and development material for Echoes of Unity, featuring the Kinari.

## Playable WebGL prototype

Play the first prototype in your browser, no download needed: [Play Echoes of Unity](https://philpil.github.io/EoU/echoes-of-unity.html) — main menu, character creation (origin, path, appearance and Kinari bond), and an explorable 3D world around Aelara village and the Whisperwood, with NPCs, gathering, combat and the first quest from Elder Mira.

The game file is also in this repo as [`echoes-of-unity.html`](echoes-of-unity.html) — download it and open it in a browser on a PC if you prefer. No build step and no install needed.

Also in this repo: [Kinari Field Guide](https://philpil.github.io/EoU/kinari-field-guide.html) — a browsable reference for the eight canonical starter Kinari, how bonding works, and the Unity Band tracker.

## Gameplay system diagrams

The [diagram guide](docs/gameplay-systems/README.md) explains the current working directions, earlier plans and open decisions. This is a review draft dated 10 October 2026, not a fully locked balance specification.

![Gameplay overview](docs/gameplay-systems/01-gameplay-overview.png)

| Sheet | System | Image | Editable vector |
| --- | --- | --- | --- |
| 01 | Gameplay overview | [PNG](docs/gameplay-systems/01-gameplay-overview.png) | [SVG](docs/gameplay-systems/01-gameplay-overview.svg) |
| 02 | Encounters and Unity Band | [PNG](docs/gameplay-systems/02-encounters-and-unity-band.png) | [SVG](docs/gameplay-systems/02-encounters-and-unity-band.svg) |
| 03 | Kinari progression | [PNG](docs/gameplay-systems/03-kinari-progression.png) | [SVG](docs/gameplay-systems/03-kinari-progression.svg) |
| 04 | Real-time combat | [PNG](docs/gameplay-systems/04-real-time-combat.png) | [SVG](docs/gameplay-systems/04-real-time-combat.svg) |
| 05 | Companions and travel | [PNG](docs/gameplay-systems/05-companions-and-travel.png) | [SVG](docs/gameplay-systems/05-companions-and-travel.svg) |
| 06 | Sanctuaries, jobs and care | [PNG](docs/gameplay-systems/06-sanctuaries-jobs-and-care.png) | [SVG](docs/gameplay-systems/06-sanctuaries-jobs-and-care.svg) |
| 07 | Regions, quests and Honour | [PNG](docs/gameplay-systems/07-regions-quests-and-honour.png) | [SVG](docs/gameplay-systems/07-regions-quests-and-honour.svg) |
| 08 | Unity Trials and Severance | [PNG](docs/gameplay-systems/08-trials-and-severance.png) | [SVG](docs/gameplay-systems/08-trials-and-severance.svg) |
| 09 | Later worlds and Kinari | [PNG](docs/gameplay-systems/09-later-worlds-and-kinari.png) | [SVG](docs/gameplay-systems/09-later-worlds-and-kinari.svg) |
| 10 | Ecology, Mastery and world simulation | [PNG](docs/gameplay-systems/10-ecology-mastery-and-world.png) | [SVG](docs/gameplay-systems/10-ecology-mastery-and-world.svg) |
| 11 | Inventory, crafting and economy | [PNG](docs/gameplay-systems/11-inventory-crafting-and-economy.png) | [SVG](docs/gameplay-systems/11-inventory-crafting-and-economy.svg) |
| 12 | Saving, recovery, tools and mobile | [PNG](docs/gameplay-systems/12-saving-recovery-tools-and-mobile.png) | [SVG](docs/gameplay-systems/12-saving-recovery-tools-and-mobile.svg) |

[Download the combined PDF](docs/gameplay-systems/Echoes_of_Unity_Gameplay_Systems.pdf).

### Rebuild the diagrams

The generator uses Python, ReportLab, PyMuPDF, Pillow and the DejaVu font family. On Debian/Ubuntu, the fonts are supplied by `fonts-dejavu-core`.

```sh
python -m pip install -r requirements-diagrams.txt
python tools/build_gameplay_diagrams.py
```

The default output is `docs/gameplay-systems/`. Use `--output PATH` for a separate review copy. Layout checks are placed in the ignored `output/qa/` directory. The generator also creates a ZIP containing the current diagram set.

## Game source status

Import of the earlier playable Echoes of Unity prototype and Unreal Engine game project is pending retrieval of their original files. The recovered Unreal asset pack is a collection of static models and textures; it contains no `.uproject`, `.umap`, `.uasset` or gameplay source and is not a substitute for the game project.

The existing `todo.txt` is preserved.
