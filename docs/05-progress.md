# Progress Log

Running record of what is implemented, verified, and decided. Updated after
each milestone. (Plan/design lives in `01`–`04`; this file tracks reality.)

## Status summary

| Milestone | Status |
|---|---|
| M0 — Skeleton & deploy pipeline | ✅ Done |
| M1 — Map, terrain, paths | ✅ Done |
| M2 — Build phase & tower placement | ✅ Done |
| M3 — Battle sim | ⬜ Not started |
| M4 — Meta (upgrades, persistence, 3 maps) | ⬜ Not started |
| M5 — Polish | ⬜ Not started |

---

## M0 — Skeleton & deploy pipeline ✅

**Implemented:**

- `index.html` — canvas + HUD (map name, phase pill) + debug panel;
  touch-locked viewport meta (`user-scalable=no`, `viewport-fit=cover`).
- `styles.css` — fullscreen canvas, `touch-action: none`, no text selection,
  safe-area insets, dark theme.
- `.nojekyll` — GitHub Pages serves the repo root as-is.
- `package.json` — `"type": "module"`, `npm test` → smoke test.
- `src/main.js` — boot; rAF loop with **fixed 60 Hz timestep** + accumulator
  (frame dt clamped at 0.25 s); DPR-aware canvas sizing (capped at 2);
  resize + orientationchange handling; fps tracking.
- `src/camera.js` — static letterboxed camera; world↔screen transforms;
  separate world-space and screen-space canvas transforms.
- `src/state.js` — `Phase` enum (MENU/BUILD/BATTLE/UPGRADE) and
  `createRun(mapId)` which builds terrain + paths for a map.

**Current visible UI (intentionally minimal):** map name + phase label only.
No interactive elements exist yet (except the `#debug` tap probe below).

## M1 — Map, terrain, paths ✅

**Implemented:**

- `src/maps/the-fork.js` — first map in the content data format
  (tech doc §11): 1600×900 world, walkable polygon(s), 2 paths (entries on
  the left edge, exit on the right, both off-screen), `baseHp`, one wave
  definition, per-type supply counts.
- `src/maps/index.js` — map registry (`getMap`, `MAP_IDS`).
- `src/terrain.js` — point-in-polygon (even-odd); hidden **buildability
  grid** (20 px cells): cell is buildable if its center is in blocked
  terrain and ≥ 28 px from any walkable edge (tower radius 22 + margin 6).
  API: `isBuildableAt(x, y)`, `cellCenter`, `nearestBuildable` (for M2
  snapping). Grid is snapping/validation only — no visible grid.
- `src/paths.js` — arc-length parametrized polylines: `posAt(d)`,
  `headingAt(d)` (binary search + lerp). Ready for M3 enemy movement and
  "first" targeting.
- `src/render/terrain-draw.js` — terrain rendered as **clean vectors**
  (blocked background, walkable fill, inner edge rim clipped to the
  walkable region) at device resolution.
- `src/render/renderer.js` — frame orchestration; terrain cache keyed by
  `mapId + px-per-world` (quantized to 0.25 steps) so it re-renders
  crisply on resize/DPR change and not otherwise; `#debug` overlay.
- `test/smoke.mjs` — 15 checks (see Verification).

**Debug tooling (`#debug` URL hash):**

- On-canvas: buildable cells (green), path centerlines (orange), playfield
  bounds, fps/grid/path/wave stats.
- DOM panel (bottom-left): fps, grid size, buildable count, tap probe —
  tapping anywhere prints world coords + walkable? + buildable?.

## M2 — Build phase & tower placement ✅

**Implemented:**

- `src/towers.js` — the six tower definitions (Gun, Mortar, Frost, Tesla,
  Flamer, Railgun) with range/arc/precision/cooldown/damage + special
  fields for M3; placement rules (`canPlaceAt`: buildable terrain + no
  footprint overlap); per-type supply tracking (`remainingSupply`);
  `defaultFacing` (aims at nearest path point); angle helpers.
- `src/input.js` — touch-first input state machine:
  - **Tray**: one chip per type (color dot, name, ×supply count); chip tap
    picks up, re-tap cancels; empty types dimmed, toast when out of supply.
  - **Place**: ghost snaps to nearest buildable cell (green = legal,
    red = illegal); release places; mouse gets live preview without
    holding the button.
  - **Rotate**: placement drops straight into rotation mode — drag to aim,
    ✓ confirm / ↩ cancel (cancel of a fresh placement returns it to tray).
  - **Tower menu**: tap a placed tower → Rotate / Move / Sell popup at its
    screen position; Move returns supply and re-enters held mode.
  - Start Wave button present but toasts "Battle sim arrives in M3".
  - Single Pointer Events path (`setPointerCapture`) for mouse + touch.
- `src/render/entity-draw.js` — tower bodies (color ring + barrel + core
  dot), placement ghost, and the range/arc/precision wedge rendering
  (range circle, engagement arc, brighter precision band; Tesla renders
  as a full disc for its 360° arc).
- `src/render/renderer.js` — draws towers + ghost each frame from
  `input.getVisual()`.
- `index.html` / `styles.css` — tray bar, ✓/↩ action buttons, tower menu,
  toast, Start Wave button; ≥48px touch targets, safe-area aware.
- Smoke test extended: +9 checks (placement legality, overlap, supply
  return, default facing) — 24/24 passing.

**Still stubbed:** no enemies/waves yet; `update()` remains empty; phase
never leaves BUILD.

## Verification

- `node test/smoke.mjs` — **15/15 passing**:
  - buildability: open field buildable; corridor interiors blocked;
    edge-margin band blocked; out-of-bounds blocked; `nearestBuildable`
    returns a legal spot; sane buildable count.
  - paths: expected total length (1930), start/mid/end positions,
    **all on-screen path samples lie inside walkable terrain**, movement
    monotonic along travel.
- All 9 source modules pass `node --check`; run construction and camera
  world↔screen roundtrip verified in Node; terrain renderer exercised with
  a canvas stub (correct output size at various scales).
- Manual: deployed to GitHub Pages; map renders crisp at screen resolution
  on desktop and mobile.

## Design decisions made during implementation

1. **Map polygon is a single non-overlapping outline.** The original draft
   used 4 overlapping rectangles; once terrain got vector edge-stroking,
   overlaps would show internal seams. The Y-union was rewritten as one
   outline — buildability output verified identical (2237 cells).
2. **Terrain cache resolution.** First implementation cached at fixed
   1600×900 (later a per-cell upscale) → blurry on HiDPI/large windows.
   Now rendered at `camera.scale × dpr` (quantized), re-rendered on
   meaningful scale change.
3. **Edge margin constant** = tower radius (22) + 6 px clearance; towers
   will snap to cell centers in M2.
4. **Canvas DPR capped at 2** to bound fill cost on 3× phones.

## Known gaps / next steps

- No enemies, no waves, no economy, no persistence — all M3+.
- `update()` is an empty stub (fixed-timestep plumbing is in place).
- HUD phase label is static ("BUILD"); phase transitions arrive with M2/M3.
- Only one map; "Serpentine" and "Gauntlet" are M4.