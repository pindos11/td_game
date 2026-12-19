# Technical Design

## 1. Stack & constraints

- **Static site only:** `index.html` + CSS + JS modules. No server, no build
  step required, no dependencies (optionally zero-dependency vendored libs).
- **ES modules** (`<script type="module">`) — works on GitHub Pages as-is
  (must be served over http(s), which Pages provides; no `file://` support,
  acceptable).
- **Rendering:** single `<canvas>` (2D context). DOM/HTML overlay only for
  menus, trays, and the upgrade screen (cheap, accessible, easy to make
  touch-friendly).
- **Audio:** optional; WebAudio-generated blips (no asset files) in v1, or
  skip entirely.
- **Persistence:** `localStorage`, single versioned JSON blob.

## 2. File layout

```
/               (repo root — GitHub Pages serves this directly)
├── index.html
├── styles.css
├── src/
│   ├── main.js            boot, canvas setup, main loop, resize
│   ├── state.js           game phase state machine, run state
│   ├── input.js           pointer events → game actions (touch-first)
│   ├── camera.js          world↔screen transform, letterboxing
│   ├── save.js            load/save/migrate localStorage blob
│   ├── economy.js         scrap, upgrade effects application
│   ├── upgrades.js        upgrade definitions + cost curves (data)
│   ├── maps/
│   │   ├── index.js       map registry
│   │   ├── the-fork.js    map data (terrain polys, paths, waves)
│   │   ├── serpentine.js
│   │   └── gauntlet.js
│   ├── terrain.js         terrain load, point-in-polygon, buildable test
│   ├── paths.js           path sampling, arc-length parametrization
│   ├── enemies.js         enemy pool, spawn scheduler, movement, leak logic
│   ├── towers.js          tower defs, placement validation, targeting
│   ├── projectiles.js     projectile pool, hit resolution, splash
│   ├── effects.js         particles/muzzle flashes (pooled, capped)
│   └── render/
│       ├── renderer.js    frame draw orchestration
│       ├── terrain-draw.js  static terrain → offscreen canvas (cached)
│       └── entity-draw.js   enemies/towers/projectiles drawing
└── docs/                  (this planning folder)
```

Small files, one concern each; no framework.

## 3. Main loop & simulation

- `requestAnimationFrame` with **fixed timestep** simulation (e.g., 60 Hz
  logic, accumulator pattern), render every frame. Speed toggle = run 2 logic
  steps per frame (never scale dt unbounded).
- Tick order: spawn scheduler → enemy movement → tower cooldown/targeting →
  projectiles → collisions/hits → deaths/leaks → cleanup (return to pools).

## 4. Performance plan (mass enemies)

- **Object pooling** for enemies, projectiles, particles — zero allocation in
  the hot loop; arrays are pre-sized per map wave total.
- **Spatial hash grid** (cell ~ max tower range) rebuilt each tick for
  enemy lookups; towers query nearby cells instead of scanning all enemies.
  With ≤ ~500 enemies this is already cheap; the grid keeps it O(n).
- **Static terrain cached** to an offscreen canvas once per map load; per
  frame it's a single `drawImage`.
- **Draw with paths, not sprites:** enemies are circles (batched by color —
  set `fillStyle` once per enemy type, draw all of that type in one path if
  possible), towers are simple shapes, projectiles are short lines. No
  per-entity images, no `save/restore` per entity.
- **Culling:** skip drawing anything outside the viewport rect.
- Avoid GC pressure: no closures/allocations per enemy per frame; reuse
  scratch vectors.
- Target: 400+ enemies, 30 towers, 60fps on a mid-range phone; graceful
  degradation = particle cap + optional "reduce effects" setting.

## 5. Terrain & buildability

- Terrain = list of **walkable polygons**; blocked = complement of their
  bounding area within the playfield rect.
- At map load: rasterize nothing; instead precompute a **buildability grid**
  at coarse resolution (e.g., 20px cells): a cell is buildable if its center
  is in blocked terrain and ≥ tower radius away from walkable edges. Towers
  snap to grid cell centers → placement validation is O(1) and consistent.
  (Grid is an *implementation detail* for snapping/validation only; there is
  no visible game grid and enemies never use it.)
- Point-in-polygon: ray casting; polygons are convex-ish and small, fine at
  load time.

## 6. Enemy movement

- Each path is a polyline with **arc-length parametrization** (precomputed
  cumulative distances). Enemy state = `(pathId, distance, speed, hp, ...)`.
  Position = lookup by binary search + lerp. This makes "first" targeting
  trivial (max distance along path) and rendering cheap.
- Slow effects: multiply effective speed; store as timestamped debuff, not a
  per-frame mutation stack.
- Lane offset: each enemy gets a small fixed lateral offset (±corridor half-
  width × random) so masses don't render as a single line.

## 7. Towers & combat

- Tower def (data): `{ range, arc, precisionDeg, cooldown, damage,
  projectileSpeed, splashRadius?, slowFactor?, chainCount?, pierce? }`.
- Targeting: spatial-hash query → filter by range + angle-in-arc → pick by
  mode (default: furthest along path). Angle test via dot product.
- Firing: cooldown timer runs always during battle; on fire, apply random
  deviation `±precisionDeg/2` to the aim angle (Gaussian-ish via sum of two
  uniforms is fine) and spawn a projectile toward the deviated heading
  (hitscan for Railgun/Flamer; projectile for Gun/Mortar/Tesla).
- Hits: projectile vs enemy circle; splash = radial query; pierce = raycast
  segment against enemy circles; chain = nearest-enemy hops.
- Upgrade modifiers applied once per map load into a resolved-stats table
  (`towerStats()`), not per shot.

## 8. Input (touch-first)

- Use **Pointer Events** exclusively (`pointerdown/move/up`,
  `setPointerCapture`). Mouse and touch share one code path.
- `touch-action: none` on canvas; `user-select: none`; prevent double-tap
  zoom via viewport meta (`width=device-width, initial-scale=1,
  user-scalable=no`) and CSS.
- Gesture map:
  - Tap tray chip → pick up tower.
  - Drag ghost → position preview; release → place + enter rotate mode.
  - Drag in rotate mode → set facing; tap ✓/↩ confirm/cancel.
  - Tap placed tower (BUILD) → radial action menu.
- HUD buttons ≥ 48px, safe-area insets respected (`env(safe-area-inset-*)`).

## 9. UI screens

- **HUD (canvas-adjacent DOM):** scrap, base HP, wave progress bar
  (killed/total), START WAVE button (BUILD), speed toggle (BATTLE).
- **Tower tray:** bottom bar, one chip per type with remaining supply count.
- **Upgrade screen:** full-screen DOM overlay; grid of upgrade cards
  (name, level, effect, cost button). Disabled state when unaffordable.
- **Map select / menu:** simple list of maps with cleared status.
- All screens are DOM (not canvas) — easier touch ergonomics and text.

## 10. Persistence

```js
// localStorage key: "cone-defense-save-v1"
{
  version: 1,
  scrap: 1234,
  upgrades: { damage: 3, fireRate: 1, range: 0, precision: 2,
              baseHp: 1, bounty: 0, supply: 0 },
  clearedMaps: ["the-fork"],
  lastMap: "serpentine",
  settings: { sound: true, speed: 1 }
}
```

- Save triggers: upgrade purchase, wave end, settings change (cheap; JSON is
  small). Debounced write, `try/catch` around storage access (private mode).
- `save.js` owns migration: `migrations[version]` functions; unknown future
  versions load read-only rather than corrupting.

## 11. Content data format

Maps are plain JS objects (chosen over fetched JSON so the game works with
zero async loading and type-light tooling):

```js
export const theFork = {
  id: "the-fork",
  name: "The Fork",
  size: { w: 1600, h: 900 },
  terrain: {
    walkable: [ /* array of polygons: [[x,y], ...] */ ],
  },
  paths: [
    { id: 0, points: [[-40, 200], [300, 220], /* ... */ [1640, 450]] },
    { id: 1, points: [[-40, 700], /* ... */ ] },
  ],
  baseHp: 20,
  waves: [
    { entries: [
        { pathId: 0, type: "runner", count: 80, interval: 0.2 },
        { pathId: 1, type: "grunt",  count: 60, interval: 0.3 },
      ],
      rewardPerKill: 2 },
  ],
  supply: { gun: 8, mortar: 3, frost: 3, tesla: 4, flamer: 2, railgun: 2 },
};
```

- Enemy types live in one `enemies.js` table (hp, speed, radius, bounty).
- Tower types live in one `towers.js` table (see §7 def shape).
- Balancing = editing numbers in three data files.

## 12. GitHub Pages deployment

- Repo root = site root (or set Pages source to `/docs`... but simplest:
  root). No Jekyll needed: add empty `.nojekyll` file (important —
  underscores/dirs otherwise get filtered).
- Push to `main` → Pages serves automatically. No CI required.
- Optional later: GitHub Action for minification; deliberately skipped for v1.

## 13. Testing & dev notes

- Manual test matrix: iOS Safari, Android Chrome, desktop Chrome/Firefox.
- Debug helpers (toggled by URL hash, e.g., `#debug`): entity counts, fps,
  spatial grid stats, "kill all", "leak all".
- Deterministic sim not required, but seed the RNG (simple xorshift) so
  precision deviations are reproducible in tests if ever needed.