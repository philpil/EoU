# Echoes of Unity — Milestone 1

Unreal Engine 5.8 C++ foundation, on a dedicated feature branch.

## Current implementation
- Native game module and game/editor targets
- Third-person Character with spring-arm camera
- Camera-relative movement, jumping, gamepad/keyboard bindings
- GameMode sets the player character as default pawn

## First run
1. Install Unreal Engine 5.8 and the C++ compiler toolchain for your platform.
2. Open `EchoesOfUnity.uproject`; let Unreal generate/build project files.
3. Create a **Basic** level in the Editor, add a Player Start and save as `Content/Maps/RegionZero.umap`.
4. Add a floor with collision and lighting (the Basic level includes these).
5. Press Play. The character is a collision capsule until a skeletal mesh is assigned in a Blueprint child of `AEoUCharacter`.

## Controls
WASD / left stick: move; mouse / right stick: camera; Space / bottom face button: jump.

## Status / limitations
This is an initial source scaffold, not a compiled or verified build. It does not yet contain a packaged level, visible character mesh, pause menu or Enhanced Input assets. The input mappings are classic UE mappings for a minimal C++ bootstrap; migrate to Enhanced Input as part of the next foundation pass.

## Next tasks
- Create RegionZero map and player Blueprint with placeholder skeletal mesh.
- Implement Enhanced Input mapping contexts and pause UI.
- Verify compilation and gameplay in UE 5.8.
