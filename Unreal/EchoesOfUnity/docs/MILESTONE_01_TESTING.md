# Milestone 01 — Unreal 5.8 smoke test

## Getting started
1. Switch to `feature/milestone-01-foundation` and open `Unreal/EchoesOfUnity/EchoesOfUnity.uproject`.
2. Generate project files and compile using the installed UE 5.8 toolchain.
3. Open Unreal Editor and create an **Empty Level**. Set its GameMode Override to `EoUGameMode` if needed.
4. Save it as `Content/Maps/RegionZero.umap`. Press Play.
5. A procedural blockout floor and rocks are spawned by GameMode at runtime; a player capsule should spawn with the camera behind it.
6. WASD and mouse to move/look, Space to jump, Escape to pause/unpause; controller left/right sticks and bottom face button also mapped.

## Known limitations
- No actual skeletal mesh, animations, UMG menu, or authored map binary yet.
- Pause toggles cursor and gameplay pause but not a graphical menu.
- Input uses legacy axis mappings as a bootstrap, pending Enhanced Input assets.
- The scene has no dedicated lighting setup; use an editor level with lights for visibility.
- The procedural rocks are collision blockout only.
- The code has **not been compiled or tested in an Unreal 5.8 editor** by the assistant.
- Send compiler output if any errors occur; we can patch them directly in GitHub.

## Acceptance criteria
- [ ] Project opens and compiles in UE 5.8
- [ ] Character spawns above a collidable ground
- [ ] Keyboard/gamepad move and jump work
- [ ] Mouse/right-stick camera rotates
- [ ] Escape pauses/unpauses and cursor appears
