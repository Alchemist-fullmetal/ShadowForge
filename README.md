# Shadow Forge V — Shogun

A cinematic 2.5D fighting game built in vanilla JavaScript, WebGL 2 / GLSL, and Web Audio API, featuring real-time skeletal animation, a 120 Hz deterministic combat resolver, anatomical weapon grip fitting, and tactical five-beat clash choreography.

---

## Key Features

- **Four Fighters:** Titan (heavy unarmed combat), Phantom (longsword), Viper (agile kickboxing), and Void (channeling/magic).
- **Four Atmospheric Arenas:** Vesper Mere, Last Platform, The Black Reach, and Winter Abbey—each with parallax depth layers, procedural specular ground maps, lighting, and particle effects.
- **124 Skeletal Animation Clips (31 per fighter):** 26 CC0 Quaternius Universal Animation Library clips plus 5 independently authored procedural martial-arts motions (`fightidle`, `kick`, `roundkick`, `elbow_rise`, `aerial_kick`).
- **Dual Renderer Architecture:** Hardware-accelerated WebGL 2 skinned meshes with light-space depth shadows and GPU particles, plus an automatic 2D Canvas sprite-atlas fallback (`assets/sprites/*.webp`).
- **120 Hz Combat & Tactical Clashes:** Swept segment hit detection, buffered directional combos, adaptive guard stress, contextual evasion (duck / leap / retreat), and five-beat clash sequences with decaying post-clash modifiers.
- **100% Procedural Offline Audio:** 53 synthesized PCM sound effects and seamless stage ambience loops (`assets/sound-bank.js`) played via Web Audio API with stereo panning and a 32-voice cap.
- **Self-Contained Offline Playback:** Runs directly from `file://` via `OPEN-GAME.cmd` or `index.html` with zero npm runtime dependencies or network requests.

---

## Quick Start / Installation

### Play Immediately (No Build Required)
1. Extract the release archive.
2. **Windows:** Double-click `OPEN-GAME.cmd`, **or**
3. **Any OS:** Open `index.html` directly in a modern desktop browser (Chrome, Edge, Firefox).

### Rebuild Assets from Source (Optional Developer Setup)
Requires **Python 3.10+** (`numpy`, `pillow`) and **Node.js 20+**:

```bash
# 1. Build intermediate skeletal rig & clip data (writes source/rig-data.js)
python source/build_rig_data.py source/rig-inputs source/rig-data.js

# 2. Pack runtime joint tracks, fighter geometry, shadow proxies & fitted sword
python source/pack_nextgen.py

# 3. Build weapon socket transforms
python source/build_sockets.py

# 4. Bake 2D Canvas fallback sprite sheets, fighter thumbnails & UI portraits
python source/build_sprites.py .

# 5. Synthesize offline PCM sound bank
python source/build_sound_bank.py

# 6. Rebuild modular 2.5D arena layers & WebGL texture pack
python source/build_arena_layers.py
```

### Run Verification Suites

```bash
node tests/regression.js        # 29 deterministic combat, clash & landmark checks
node tests/sword-grip.js        # 3,352 pose checks comparing rendered vs. collider blade tip
node tests/art-clashes.js       # 256 clash sequences (960/960 beat contacts)
node tests/forge-expansion.js   # 24 expansion tracks, 16 range checks, 8 buffered combos
node tests/audio.js             # 53 PCM decode & Web Audio routing checks
node tests/render-smoke.js      # 4-stage Canvas API execution smoke check
node tests/simulate.js          # 516 seeded AI balance rounds across 5 policies
python tests/rebuild_rigs.py    # Deterministic rig rebuild verification (requires source/rig-data.js or compares rebuilds)
python tests/verify_browser.py  # Live headless Chromium WebGL 2 + keyboard/mouse gameplay test
python tests/verify_browser.py --software  # Canvas fallback browser verification
```

---

## Controls

| Key | Action |
|---|---|
| `A` / `D` | Move left / right |
| `W` | Jump |
| `→` / `←` | Lead / reverse attack (relative to facing) |
| `↑` | Heavy / committed attack |
| `↓` | Kick |
| `Shift` | Adaptive guard (hold) |
| `Space` | Contextual evade (duck / leap / retreat) |
| `F` | Empower next attack (costs 26 energy on attack start) |
| `Esc` | Pause / open field guide |

**Combo chains:** Lead → Reverse (`Hook` / `Sword combo`); Reverse → Up (`Elbow uppercut` / `Reverse sword slash`); Up → Down (`Flying kick` / `Sword cleave`); Down → Up (Heavy).

---

## Project Structure

```text
ShadowForge/
├── index.html                   Entry point (loads offline JS/asset bundles)
├── OPEN-GAME.cmd                Windows one-click launcher
├── LICENSE                      MIT License (code only; see asset notices)
├── THIRD-PARTY-NOTICES.md       Asset provenance, licenses & commercial caveats
├── ASSET-MANIFEST.json          Machine-readable provenance manifest
├── assets/
│   ├── arenas/                  WebP parallax layers, ground & specular maps
│   ├── sprites/                 124 lossless WebP fallback sprite atlases
│   ├── ui/                      Fighter bust portraits
│   ├── fighter-geometry.js      Skinned meshes + shadow proxy buffers
│   ├── joint-tracks.js          Normalized local quaternion tracks
│   ├── forged-sword.js          Fitted sword mesh, finger lock & blade landmarks
│   ├── models.js                Clip metadata, landmarks & sprite atlas index
│   ├── sockets.js               Wrist-space sword socket axes
│   ├── arena-pack.js            Inline data-URI arena pack for file:// WebGL2
│   └── sound-bank.js            53 procedural PCM audio cues
├── js/                          Combat engine, WebGL2 renderer, audio & UI
├── source/                      Python asset & DSP build pipeline + raw CC0 inputs
├── tests/                       Node.js & Chromium verification suites
├── docs/                        Architecture, verification & release documentation
├── licenses/                    Upstream CC0 license texts
└── evidence/                    Freshly generated test reports & live screenshots
```

---

## Licensing Separation

- **Source Code (`LICENSE`):** Original code in `index.html`, `OPEN-GAME.cmd`, `*.css`, `js/`, `source/`, and `tests/` is licensed under the **MIT License**.
- **Third-Party & Generated Assets (`THIRD-PARTY-NOTICES.md`, `ASSET-MANIFEST.json`):**
  - Base characters, outfits, and UAL 1/2 animations are **CC0 1.0** by Quaternius.
  - The crossguard sword hilt (`short-crossguard-sword.glb`) is **CC0 1.0** by Stuffin3D (`noobozkurt`), with scabbard removed and steel blade procedurally rebuilt.
  - All 5 replacement martial-arts motions and all 53 audio cues are **original procedural works** created in this codebase.
  - **Commercial Clearance Caveat:** Arena background sheets in `source/generated/*.jpg` (excluding the procedural `rift-ground.webp` and `*-spec.webp` maps) were produced with Nano Banana AI image generation and carry no separate open-source license; review or replace them before commercial distribution.
  - All Mixamo, MoCap Online / unverified FBX captures, and `source/arena-originals/` plates have been removed and all derived runtime data rebuilt without them.
