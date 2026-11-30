# 🏎️ Neon Drives — Procedural City & Multi-Vehicle Sandbox

## 📋 1. Project Overview

* **Concept:** Web-based 3D cyberpunk driving, flight, and procedural city sandbox inspired by Tron aesthetics (`neon-drives.vercel.app`).
* **Core Experience:** Seamless real-time switching (`F`) between an on-foot operative and 6 physics-driven vehicles (**4 Sports Cars**, **Aerobatic Plane**, **Tactical Helicopter**) inside a deterministic **2.56km × 2.56km** (`5 × 5` chunk) procedural track and city island, paired with an interactive **3D Garage Showroom** (`/garage`).
* **Architecture:** Built on React 19, TypeScript, React Three Fiber (`@react-three/fiber`), `@react-three/rapier` (WASM physics), Zustand state management, and Web Worker Wave Function Collapse (`chunk.worker.ts`) in a monolithic bundle to preserve the WebGL context across navigation.

---

## 🛠️ 2. Technology Stack & Key Systems

| Domain | Technology | Implementation Highlights |
| :--- | :--- | :--- |
| **Core & Routing** | React 19, TypeScript, React Router 7, Vite 8 | Monolithic build (`/` welcome menu, `/drive` sandbox, `/garage` showroom, `/copyright` notice) preventing WebGL context churn. |
| **3D & Rendering** | Three.js, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing` | Single WebGL context, chunk-level `<instancedMesh>` batching for plazas/fence posts/towers/props, camera rig with dynamic FOV warp, and active-only HDRI loading (`BackgroundLight`). |
| **Procedural World** | Custom WFC Solver + Web Worker (`chunk.worker.ts`) | Macro-graph spine + AC-3 / Shannon-entropy solver across a bounded `5 × 5` world (`[-1280m, +1280m]`) solved off-thread with seed-scoped chunk caching. |
| **Physics Engine** | `@react-three/rapier` (`@dimforge/rapier3d-compat`) | Fixed trimesh/cuboid track & building colliders, `48m` perimeter world-edge walls, and simulation pause syncing (`<Physics paused={isPaused}>`). |
| **Shaders** | `vite-plugin-glsl`, GLSL | Custom shaders for offscreen FBO minimap rendering, analytical SDF rounded-corner screen-quad blitting, speed lines, engine trails, volumetric/point stars, and rain. |
| **State Management** | `zustand` | Isolated stores for app lifecycle, seeded city streaming (`useCityStore`), UI/audio settings (`useUIStore`), garage mods (`useCustomizationStore`), and high-frequency telemetry (`useVehicleStore`). |
| **Minimap System** | Offscreen FBO (`WebGLRenderTarget`) + `DataTexture` | Single-context GPU radar rasterizing all `5 × 5` WFC track chunks into a `640 × 640` world map (`wfcMinimapTexture.ts`) with GSAP map expansion (`M`). |
| **Input & Focus Gate** | Native DOM + Pointer Lock | Vehicle controls require active `document.pointerLockElement`; unlocking immediately zeroes controls cleanly. |
| **Audio & UI** | `use-sound`, Howler.js, Tailwind CSS v4, Lucide React, GSAP | Synthwave multi-station `RadioHUD`, mechanical UI SFX (`useUISounds`), telemetry HUD, pause menu (`PauseUI`), and dev-only Tweakpane inspector panels. |

---

## ⚙️ 3. Core Mechanics & Architecture

### 3.1 Bounded WFC Procedural City & Track Pipeline
* **2.56km × 2.56km World Limits:** Configured in `worldConstants.ts` (`chunkSize: 512m`, `maxChunkRadius: 2` → `5 × 5` chunks spanning `[-1280m, +1280m]`). Outer world edges seal cleanly to `"EMPTY"` with `48m` physical perimeter barriers, horizontal velocity dome clamping for aircraft, and bounded/void-safe respawn clamping (`respawnVehicle.ts`).
* **11 Modular Track Pieces (`64m` Grid):** `empty`, `straight`, `corner`, `tJunction`, `crossroad`, `deadEnd`, `rampUp`, `rampDown`, `overpassBridge`, `2×2` sweeping `curve2x2`, and `1×2` `chicane`.
* **Instanced Urban Props & Plazas:** `ProceduralTrackChunks.tsx` batches `empty` plazas, procedural cyberpunk towers, and grounded `propSet` models (`shrine`, `lampPost`, `busStop`, foliage, signs) cleanly outside kerb corridors and spawn pads (`(0, 0)` origin kept clear), with an invisible `ProceduralGround` safety collider underneath (`Y = -0.45m`).
* **Bounded Render Distance:** `PauseUI` exposes `LOW` (`0` → `1×1`), `MEDIUM` (`1` → `3×3`), and `HIGH` (`2` → `5×5`) streaming presets alongside the active `WORLD SEED` readout.

### 3.2 Multi-Vehicle Physics Simulation
* **4 Sports Cars (`car01`–`car04`):** Raycast vehicle suspension, drift/slip-angle handling, glowing tires, and boost trails.
* **Aerobatic Plane (`plane01`):** Pitch, roll, yaw banking aerodynamics with ceiling and horizontal world-bound clamping.
* **Tactical Helicopter (`helicopter01`):** VTOL collective lift, dual-rotor physics, strafe/yaw smoothing, and flight telemetry.
* **On-Foot Operative (`player`):** Capsule collider movement with walk/sprint, jump, and proximity vehicle mounting (`F`).

### 3.3 Garage Showroom & Live Customization (`/garage`)
* **Interactive Inspection:** Orbit camera (`GarageCanvas`) with per-vehicle zoom framing and directional showroom lighting (`GarageLights`).
* **Material & Trail Editing:** Customize **color**, **metalness**, **roughness**, **emission**, and **trail color** across vehicle material zones (`base`, `neon`, `chrome`, `interior`, `rubber`, `glass`) via `CustomizationUI` and `ColorPickerSlab`.

### 3.4 Single-Context FBO WFC Minimap
* **Synced WFC Radar Texture:** `createWfcMinimapTexture` rasterizes all `25` bounded chunks (`640 × 640`, `4m/px`) once per seed/regeneration, highlighting drivable roads in cyan, elevated ramps/overpasses in amber, plaza borders, and the outer island perimeter.
* **Zero Multi-Context Overhead:** Rendered offscreen at `renderPriority={2}` inside the main WebGL canvas and blitted via `screenQuadFrag.glsl` with heading-aligned rotation and edge-clamped entity markers (`Player`, `Car 1–4`, `Plane`, `Heli`).

### 3.5 Telemetry Engine, Pause Lifecycle & Dev Controls
* **0-Allocation Telemetry Loop:** Physics hooks reuse module-level Three.js vectors/quaternions and push HUD readouts directly via DOM text nodes without triggering React re-renders.
* **Strict Pause & Pointer Lock Gate:** Pressing `Escape` freezes Rapier physics stepping and flushes inputs; clicking `[ PLAY ]` handles browser pointer-lock acquisition cleanly.
* **Dev-Only Tweakpane:** `useTweakpane` mounts live tuning panels strictly when `import.meta.env.DEV` is true and strips them automatically in production builds.

---

## 🎮 4. Controls Quick Reference

| Action | Ground / Car | Plane / Helicopter |
| :--- | :--- | :--- |
| **Throttle / Pitch** | `W` / `S` (or Arrow Up/Down) | `W` (Pitch Down) / `S` (Pitch Up) |
| **Steer / Roll** | `A` / `D` (or Arrow Left/Right) | `A` (Roll Left) / `D` (Roll Right) |
| **Brake / Descend** | `Spacebar` (Handbrake) | `Spacebar` (Descend / Airbrake) |
| **Boost / Ascend** | `Left Shift` / `Right Shift` | `Shift` (Ascend / Jet Boost) |
| **Rudder / Yaw** | — | `Q` (Yaw Left) / `E` (Yaw Right) |
| **Mount / Unmount** | `F` | `F` |
| **Respawn Vehicle** | `R` | `R` |
| **Toggle Radar Map** | `M` (Expand / Minimize) | `M` (Expand / Minimize) |
| **Pause / Settings** | `Escape` | `Escape` |

---

## 🚀 5. Development & Scripts

```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# Run strict ESLint checks
npm run lint

# Production TypeScript check & Vite build
npm run build

# Preview production build locally
npm run preview
```
