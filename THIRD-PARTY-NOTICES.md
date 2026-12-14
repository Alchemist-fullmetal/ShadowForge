# Third-Party Notices & Asset Provenance

Code in this repository is licensed under the MIT License ([LICENSE](LICENSE)). Third-party assets and procedurally derived/generated media are documented separately below and in [ASSET-MANIFEST.json](ASSET-MANIFEST.json).

---

## 1. Verified CC0 1.0 Public Domain Assets (Safe for Public & Commercial Redistribution)

### Quaternius — Universal Base Characters [Standard]
- **Author:** @Quaternius
- **Source:** https://quaternius.com
- **License:** CC0 1.0 Universal (`licenses/Base_Characters.txt`, https://creativecommons.org/publicdomain/zero/1.0/)
- **Attribution Required:** No (credit appreciated)
- **Files:** `source/rig-inputs/Superhero_Male_FullBody.{gltf,bin}`, `Superhero_Female_FullBody.{gltf,bin}`, and character base textures (`T_Eye_*`, `T_Hair_*`, `T_Regular_*`, `T_Superhero_*`)

### Quaternius — Modular Character Outfits (Fantasy) [Standard]
- **Author:** @Quaternius
- **Source:** https://quaternius.com
- **License:** CC0 1.0 Universal (`licenses/Outfits.txt`, https://creativecommons.org/publicdomain/zero/1.0/)
- **Attribution Required:** No (credit appreciated)
- **Files:** `source/rig-inputs/Male_Peasant.{gltf,bin}`, `Female_Peasant.{gltf,bin}`, `Male_Ranger.{gltf,bin}`, `Female_Ranger.{gltf,bin}`, `T_Peasant_*`, `T_Ranger_*`

### Quaternius — Universal Animation Library 1 & 2 [Standard]
- **Author:** @Quaternius
- **Source:** https://quaternius.com
- **License:** CC0 1.0 Universal (`licenses/UAL1.txt`, `licenses/UAL2.txt`, https://creativecommons.org/publicdomain/zero/1.0/)
- **Attribution Required:** No (credit appreciated)
- **Files:** `source/rig-inputs/UAL1_Standard.glb`, `UAL2_Standard.glb` (supplies 26 of 31 skeletal animation clips per fighter and the neutral base pose for the 5 procedural clips)

### Stuffin3D (`noobozkurt`) — Crossguard Short Sword
- **Author:** Stuffin3D / `noobozkurt`
- **Sources:** https://www.stuffin3d.com | https://stuffin3d.itch.io | https://sketchfab.com/noobozkurt
- **License:** CC0 1.0 Universal (`licenses/Sword_Stuffin3D.txt`, https://creativecommons.org/publicdomain/zero/1.0/)
- **Attribution Required:** No
- **Files:** `source/rig-inputs/short-crossguard-sword.glb` -> processed into `assets/forged-sword.js` by `source/fit_sword_grip.py`
- **Transparency Note:** The bundled `.glb` file contains only generic Blender glTF exporter metadata (`Khronos glTF Blender I/O v5.4.4`) with no embedded author string. Public CC0 1.0 status was independently verified against the Stuffin3D / `noobozkurt` *Crossguard Short Sword* listing, and `source/fit_sword_grip.py` removes the fused scabbard and procedurally reconstructs the steel blade.

---

## 2. Original Procedural Assets Authored for Shadow Forge

- **Procedural Skeletal Motions (`source/build_rig_data.py`):** `fightidle`, `kick`, `roundkick`, `elbow_rise`, and `aerial_kick` are synthesized procedurally via world-space forward-kinematics curves layered over the CC0 `UAL1_Standard.glb` `Idle_Loop` base posture.
- **Procedural Audio Bank (`source/build_sound_bank.py` -> `assets/sound-bank.js`):** All 53 offline PCM sound effects and ambient stage loops are synthesized in Python/NumPy with zero external audio packs (zero 99Sounds assets).
- **Procedural Arena & UI Assets (`source/build_arena_layers.py`, `source/build_sprites.py`):** The Black Reach obsidian floor (`assets/arenas/rift-ground.webp`), all specular maps (`*-spec.webp`), lobby composite covers (`assets/arenas/{mere,yard,rift,abbey}.webp`), silhouette thumbnails (`assets/*.png`), and HUD bust portraits (`assets/ui/*-portrait.png`) are procedurally generated from the codebase and CC0 character meshes.

---

## 3. Unresolved / Caveated Assets (Review Before Commercial Release)

- **Arena Background & Prop Plates (`source/generated/*.jpg` -> `assets/arenas/*.webp`, `assets/arena-pack.js`):**
  - The raw source sheets in `source/generated/` (`{mere,yard,rift,abbey}-{far,elements,ground}.jpg`, excluding `rift-ground.webp` which is procedural) were created using **Nano Banana** image generation (`source/build_arena_layers.py`).
  - **Concern:** AI-generated imagery has no standalone open-source license file and carries jurisdictional copyright/commercial-clearance ambiguity depending on your release requirements and the generator's terms of service. Before a commercial release, either confirm your generation provider's commercial terms or replace `source/generated/*.jpg` with CC0-licensed or manually authored artwork and re-run `python source/build_arena_layers.py`.

---

## 4. Restricted / Unverified Resources Excluded from This Release

The following restricted or unverified development files were **removed** and all derived runtime binaries/tracks/sprites/portraits were **rebuilt from scratch** without them:
- `BigFrontKick_mixamo.fbx`, `FightingIdle_mixamo.fbx`, `RoundHouseKick_mixamo.fbx` (Mixamo — redistribution restricted)
- `Elbow Uppercut Combo.fbx`, `Flying Kick.fbx` (unverified third-party FBX captures)
- `source/arena-originals/` (unused third-party plates containing an Owl Studio watermark)
- `evidence-baseline/` and pre-fix historical evidence captures
- No 99Sounds audio files and no unverified anime reference images exist in this release.
