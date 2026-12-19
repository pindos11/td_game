# Game Design Document

## 1. Playfield & terrain

- The playfield is a fixed-aspect world (e.g., 1600×900 world units) rendered
  to a canvas that scales/letterboxes to the viewport. Camera is static per
  map (no scrolling for v1; pan/zoom is a stretch goal).
- **Terrain types (exactly two):**
  - **Walkable** — enemies travel here. Defined as one or more polygons
    ("paths"/corridors) per map.
  - **Blocked** — everywhere else. Enemies pathfind around it (it *is* the
    obstacle); the player places towers here.
- Enemy movement: enemies follow per-map waypoint splines/polyline paths
  (precomputed at map load by a simple flow-field or waypoint graph over the
  walkable area — no A* per enemy at runtime). Blocked terrain naturally
  funnels them into corridors.
- **Entry/exit points:** paths start and end *outside* the visible playfield
  rectangle. Enemies spawn off-screen at entry segments and despawn at exit
  segments. A map may have multiple entry points and multiple exits; each
  wave definition says which path(s) are used and how many enemies per path.

## 2. Game phases (state machine)

```
MENU → BUILD → BATTLE → (WIN | LOSE) → UPGRADE → BUILD(next map / retry)
```

| Phase | Input allowed | Spawning | Notes |
|---|---|---|---|
| BUILD | place/move/sell towers, rotate, start wave, open upgrade menu | none | Wave preview: enemy count & types |
| BATTLE | speed toggle (1×/2×), pause, quit-to-build (v2) | per wave schedule | Spectate; towers fire regardless of targets |
| UPGRADE | buy upgrades, continue | none | Full-screen UI, separate from map |

- Transition BUILD→BATTLE is explicit (big "START WAVE" button).
- Battle ends when (all spawned enemies killed or leaked) — then WIN if
  base HP > 0, else LOSE. Either way → UPGRADE menu.

## 3. Towers

### 3.1 Shared tower model

Every tower has:

- **Range** (radius, world units) — enemies outside range are never targeted.
- **Facing angle** — chosen by the player at placement and adjustable later.
- **Arc (spread)** — the cone width the tower can engage (e.g., 90°).
- **Precision** — shots are aimed at the target but deviate by a random
  angle drawn from a spread around the aim line (the "imperfect precision"
  cone). Visualized as a translucent wedge: `arc` (hard limit) with a softer
  inner `precision` band. Precision upgrades tighten deviation.
- **Fire rate** (shots/sec, upgradeable) and **damage**.
- **Fires immediately at wave start** on a fixed cadence, whether or not a
  target is in range (cadence is always running; a shot fires only if a valid
  target exists when the cooldown elapses — otherwise the "wasted" shots are
  cosmetic muzzle flashes only for towers with visible idle fire).

### 3.2 Targeting rules

1. Candidate = enemy within `range` **and** within `arc` of facing.
2. Default targeting mode: **first** (furthest along its path). Alternatives
   unlockable later: closest, strongest, weakest.

### 3.3 Proposed tower roster (v1 — six types)

| # | Tower | Role | Range | Arc | Rate | Damage | Special |
|---|---|---|---|---|---|---|---|
| 1 | **Gun** | Starter DPS | Med | 90° | High | Low | Cheap, reliable, single target |
| 2 | **Mortar** | Splash | Long | 60° | Very low | High | AoE impact (radius ~40); min range (can't hit point-blank) |
| 3 | **Frost Coil** | Control | Med | 120° | Med | Low | Slows enemies in cone by 30–50% for 2s (stacking cap) |
| 4 | **Tesla** | Crowd | Short | 360° (omni) | Med | Med | Chains to 3 nearby enemies; the "no-aim" anchor tower |
| 5 | **Flamer** | Cone denial | Short | 60° | Very high | Tick | Applies burning DoT; shreds slow clumps at corridor choke points |
| 6 | **Railgun** | Sniper | Very long | 30° | Very low | Very high | Pierces all enemies in a line segment; rewards precise facing |

Design intent:
- **Gun/Tesla** are forgiving (wide/omni arc) — good for beginners.
- **Mortar/Railgun** punish bad facing — high skill ceiling.
- **Frost/Flamer** are force multipliers placed at choke points where terrain
  funnels enemies.
- All six are **unlocked from the start** (per spec: "user has an amount of
  towers of each possible type unlocked"). Placement is limited by
  **supply**, not unlock: each tower type has a per-map placement budget
  (e.g., Gun ×8, Mortar ×3). Unused supply returns after the wave.

### 3.4 Placement & orientation UX (touch-first)

1. Tap a tower chip in the bottom tray → tower enters "held" state, follows
   finger with ghost + range/arc preview.
2. Drag onto blocked terrain → ghost snaps to nearest legal spot (not
   overlapping other towers, not on walkable terrain). Illegal = red ghost.
3. Release → tower placed, immediately enters **rotation mode**: a drag
   handle (or dragging anywhere) rotates the facing; the aim wedge follows
   the finger. Tap "✓" to confirm, "↩" to cancel (tower returns to tray).
4. Tap an existing tower (in BUILD phase) → radial menu: rotate / move /
   sell (50% refund of supply, currency refunds are v2).
5. All touch targets ≥ 48×48 px.

## 4. Enemies

### 4.1 Types (v1 — four types, tuned by HP/speed/size)

| Enemy | HP | Speed | Notes |
|---|---|---|---|
| **Runner** | Low | Fast | Baseline swarm filler |
| **Grunt** | Med | Med | Standard |
| **Tank** | High | Slow | Soak damage, big silhouette |
| **Swarmlet** | Very low | Very fast | Spawns in huge counts; flamer/tesla food |

Later (v2+): healer, shielded, flyer (ignores terrain — needs air towers or
a redesign pass), boss.

### 4.2 Wave definition

Each hardcoded map declares waves as data:

```
wave: {
  entries: [ { pathId: 0, type: "runner", count: 120, interval: 0.15 },
             { pathId: 2, type: "tank",   count: 4,   interval: 3.0 } ],
  rewardPerKill: 2
}
```

- Total enemies per map is fixed and shown in BUILD phase.
- Spawn schedule is a simple per-entry timer (staggered streams), not a
  trigger-based script — keeps v1 simple.
- Kill reward = base value per type × map multiplier × upgrade multipliers.

## 5. Economy & progression

- **Reward currency ("scrap"):** earned per kill during battle; kept on loss.
  No income during BUILD (v1).
- **Base HP:** per-map HP pool (e.g., 20). Each leaked enemy costs 1 (tanks
  cost 2–5 later). HP resets per map attempt; upgrades can add HP.
- **Upgrade menu (permanent, global, persisted):**

| Upgrade | Effect | Levels (cost curve) |
|---|---|---|
| Damage | +5% all tower damage / level | 10 × (1.4^lvl) |
| Fire Rate | +4% all tower fire rate / level | 10 |
| Range | +3% all tower range / level | 8 |
| Precision | −6% aim deviation / level | 8 |
| Base HP | +2 starting HP / level | 5 |
| Bounty | +5% scrap per kill / level | 10 |
| Tower Supply | +1 Gun & +1 Tesla placement / level | 5 |

- Per-tower-type upgrades are a v2 candidate; global upgrades keep the menu
  small on a phone screen.
- Costs are defined in one data file so they're trivially rebalanced.

## 6. Maps (v1 — three hardcoded maps)

| Map | Entries | Exits | Terrain idea | Wave size |
|---|---|---|---|---|
| **The Fork** | 2 | 1 | Y-shaped corridor, wide central blocked plateau | ~150 |
| **Serpentine** | 1 | 1 | Long switchback corridor, many choke points | ~250 |
| **Gauntlet** | 3 | 2 | Three parallel lanes, alternating terrain pillars | ~400 |

Maps are plain JS/JSON data (see `03-technical-design.md` §Content).
Difficulty scales via wave composition, not map size, for v1.

## 7. Win / lose / persistence summary

- Win a map → it's marked cleared; replayable; next map unlocks.
- Lose → retry same map; scrap kept.
- Persisted (localStorage): upgrade levels, cleared maps, selected map,
  total scrap, settings (sound, speed). Versioned save blob with migration.