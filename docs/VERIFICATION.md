# Shadow Forge Verification Report

All checks below were executed cleanly **after** removing the 5 restricted FBX animations, removing `source/arena-originals/`, regenerating all skeletal/sprite/portrait/audio assets, and updating the release files.

## 1. Automated Combat, Skeletal, Audio & Simulation Suites (Node.js)

| Suite | Command | Result | Evidence File |
|---|---|---|---|
| Combat & Clash Regression | `node tests/regression.js` | **29/29 PASS** | `evidence/regression.json` |
| Sword Grip & Blade Alignment | `node tests/sword-grip.js` | **3,352 pose checks**, `0.000029 px` max error, `0` finger rotation error, `scabbardRemoved: true` | `evidence/sword-grip-tests.json` |
| Clash Choreography | `node tests/art-clashes.js` | **256 sequences**, 1,280 beats, **960/960 contacts (0 misses)**, 14 distinct clips (`4.29–4.69 s`) | `evidence/art-clashes.json` |
| Expansion Moves & Combos | `node tests/forge-expansion.js` | **PASS** (24 expansion clips/atlases, 124 total clips, 16 range cases, 8 buffered combos) | `evidence/forge-expansion.json` |
| Audio Bank & Routing | `node tests/audio.js` | **53 PCM cues** decoded, 61 starts / 29 stops, 32-voice cap verified (stubbed Web Audio API) | `evidence/audio-routing.json` |
| Canvas Render Smoke | `node tests/render-smoke.js` | **4 stages**, 72 frames/stage, **227,101 Canvas API calls** (stubbed Canvas API) | `evidence/render-smoke.json` |
| AI Balance Simulation | `node tests/simulate.js` | **516 rounds** across 5 policies (`0` timeouts; 240-round holdout: `121` left / `119` right wins) | `evidence/simulations.json` |

## 2. Deterministic Rig Rebuild (`python tests/rebuild_rigs.py`)

- Rebuilt all 4 fighter rigs (`titan`, `phantom`, `viper`, `void`, `31` clips each) from `source/rig-inputs/` without any restricted FBX files:
  - `max_abs_error` across `points`, `mat`, `v`, `n`, `w`: **`0.0`** on all 4 fighters (`evidence/rig-rebuild.json`).

## 3. Live Headless Chromium Verification (`Chrome/159.0.8154.58` over `file://`)

- **WebGL 2 GPU (`python tests/verify_browser.py`):** **15/15 checks PASS**, `0` JS exceptions, `0` external network requests (`evidence/browser.json`).
  - Verified stage compositor, depth shadows, and GPU particles (`stage: true, shadow: true, particles: true`).
  - Verified all 4 arenas (`mere`, `yard`, `rift`, `abbey`), fighter selection, pause/resume, keyboard movement/jump/guard/evade, empowered attacks, lantern world-space collision, 31-clip Motion Lab with skeleton overlay, collision-triggered 5-beat clash with buffered re-entry, Void projectile, two-round victory, and mobile portrait viewport (`390x844`).
  - **Frame pacing (`1280×800`):** Vesper Mere `46.2 FPS` (`16.8 ms` median), Last Platform `45.1 FPS` (`16.8 ms` median), The Black Reach `48.4 FPS` (`16.9 ms` median), Winter Abbey `44.8 FPS` (`17.1 ms` median), Active Duel `39.0 FPS` (`24.05 ms` median).
- **2D Canvas Fallback (`python tests/verify_browser.py --software`):** **11/11 checks PASS** (`Canvas sprite atlas`), `0` JS exceptions, `0` external requests (`evidence/browser-fallback.json`).
- **Input Latency Probe (`python tests/profile_input.py`):** `12` samples on `ANGLE (Intel(R) UHD Graphics D3D11)` — **23.7 ms median**, **52.6 ms max** (`evidence/input-profile.json`).
- **Live Screenshots Captured (`evidence/`):** `01-match-setup.jpg`, `arena-mere.jpg`, `arena-yard.jpg`, `arena-rift.jpg`, `arena-abbey.jpg`, `combat-impact.jpg`, `motion-lab.jpg`, `clash-selection.jpg`, `clash-cinematic.jpg`, `canvas-fallback.jpg`.
