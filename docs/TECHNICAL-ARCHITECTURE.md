# Shadow Forge Technical Architecture

## 1. Skeletal Animation & Rig Pipeline

- **Offline Builder (`source/build_rig_data.py`):**
  - Loads CC0 Quaternius base characters (`Superhero_{Male,Female}_FullBody.gltf/.bin`), outfits (`{Male,Female}_{Peasant,Ranger}.gltf/.bin`), and 26 animations from `UAL1_Standard.glb` & `UAL2_Standard.glb`.
  - Synthesizes 5 procedural martial-arts motions (`fightidle`, `kick`, `roundkick`, `elbow_rise`, `aerial_kick`) via world-space forward-kinematics curves built over the CC0 `Idle_Loop` base posture.
- **Packer & Weapon Fitter (`source/pack_nextgen.py`, `source/fit_sword_grip.py`):**
  - Extracts parent-local quaternion (`q`) and translation (`t`) tracks into `assets/joint-tracks.js`.
  - Builds unified skinned meshes + low-triangle shadow proxies into `assets/fighter-geometry.js`.
  - Reads Phantom's `Sword_Idle` right-hand finger landmarks, maps the Stuffin3D CC0 sword hilt/crossguard/pommel into bind space, strips the loose scabbard (`y < 0.546`), and procedurally constructs a beveled steel blade into `assets/forged-sword.js`.
- **Runtime Skeleton (`js/skeleton.js`, `js/motion.js`):**
  - Decodes quaternion tracks on demand, performs short-hemisphere SLERP/NLERP with bounded velocity carry-over across transitions, locks Phantom's right-hand finger rotations to the sword grip, runs a two-bone analytic foot-lock solver during grounded stances/walks, and computes the exact world-space blade tip & guard landmarks shared by rendering and hit detection.

## 2. Combat Resolver & Clash Choreography

- **120 Hz Fixed-Step Engine (`js/resolver.js`, `js/roster.js`):**
  - Swept-segment collision between animated skeletal landmarks (`Head`, `pelvis`, `hand_l/r`, `foot_l/r`, `lowerarm_r`, `spine_03`, `upperarm_l/r`, `calf_l/r`, `thigh_l/r`) and Phantom's blade segment.
  - Buffered directional combo chains (`right -> left`, `left -> up`, `up -> down`, `down -> up`), repetition decay, stamina effort scaling, guard stress, and range-aware evasion (`duck`, `leap`, `retreat`).
  - **Tactical Clashes:** Triggered on simultaneous attack collision. Each fighter selects 5 ordered actions (`Strike`, `Critical Strike`, `Guard`, `Recover`) within 10 seconds (`4^5 = 1,024` per side). A contact planner aligns animated capsule intersections per beat and applies decaying post-clash modifiers (8–12 s or 3 exchanges, non-KO floor enforced).

## 3. Dual Renderer & Procedural Audio

- **WebGL 2 Renderer (`js/scenery.js`, `js/fighters.js`, `js/shadows.js`, `js/atmosphere-fx.js`):**
  - Multi-layer 2.5D parallax arenas with dynamic framebuffer pacing, light-space depth shadow pass using dominant-bone proxies, toon/rim lighting, and GPU instanced atmosphere motes/cinders/ash/snow.
- **2D Canvas Fallback (`source/build_sprites.py`, `assets/models.js`, `assets/sprites/*.webp`):**
  - Pre-baked lossless WebP sprite atlases automatically engaged when WebGL 2 is unavailable.
- **Offline Audio (`source/build_sound_bank.py`, `js/audio.js`):**
  - 53 procedural PCM effects and seamless ambient loops (`24 kHz`, 16-bit mono) routed through Web Audio API stereo panning, compressor, and a 32-voice cap.
