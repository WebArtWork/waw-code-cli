---
name: unity-3d-engine
description: Working on the IT Kamianets 3D Engine (3d-unity-* Unity packages, 3d-*-schema, 3d-constructor-*), its site, and the Temnorid games and Assetra. Use for any Unity or C# change in the 3d folder.
---

# IT Kamianets 3D Engine (Unity)

Read `3d/3d.itkamianets.com/README.md` (what the engine is) and the package's own `README.md` and
`CHANGELOG.md`. Unity version: 6000.7 for the engine packages,
constructors and new games; 6000.6 for the Temnorid games until each one is upgraded (see its `ProjectVersion.txt`).

## Layers

```text
3d-*-schema        JSON formats shared between engines, no runtime
3d-unity-*         Unity (UPM) packages: core, game kit, specific integrations
3d-constructor-*   the starting point for one camera and gameplay style
game packages      rules, content and assets of one game
```

Each layer uses only the layers above it. Core packages know nothing about any one product;
constructors hold reusable gameplay architecture; game logic stays in the game. Something a second game
needs moves into a `3d-*` package.

- Schemas: scene, asset, network, save, inventory.
- Core: core, scene, input, character, assets, audio.
- Game kit: ui, save, synth, graybox, shell, account, update, net.
- Specific: interaction, spatial, xr, firebase, assetra, network (deprecated, use net), combat,
  feedback, ai, inventory.
- Constructors: character view camera and controls, VR controls, fixed camera, top-down camera.

## Package layout

UPM packages: `package.json`, `Runtime/`, `Editor/`, `Tests/`, `CHANGELOG.md`, each with `.meta` files.
Keep every `.meta` file with its asset (create them through Unity, never by hand when an Editor is
available) and keep assembly definitions (`*.asmdef`) consistent with the folder.

## Games and tools

- Temnorid games (`*.temnorid.com`): Arena, Caravan Guard, Conquest, Craft, Dungeons, Hippodrome,
  Legends, Detective, Escape, Master (Unity); Lords and Intrigue are web games. `3d/models-to-do.md` lists
  the 3D models still to make.
- Assetra (`assetra.itkamianets.com`, `3d-unity-assetra`): the shared library of 3D models; its API is in
  `it.webart.work/server/assetra`.

## Working with Unity

- When a Unity Editor is open for the project, change scenes and assets through it (the Unity CLI:
  `unity status`, `unity command ...`, with the project's `com.unity.pipeline` package), not by editing
  `.unity` / `.prefab` / `.asset` YAML.
- Check compile errors with `unity recompile --project-path <project>` when an Editor is open; run tests
  with `unity test <project> --mode EditMode`. A test run refuses a project open in an Editor.
- Do not commit `Library/`, `Temp/`, `obj/`, `Logs/` or builds.
