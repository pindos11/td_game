# Implementation Roadmap

> Actual implementation status is tracked in [05-progress.md](05-progress.md).

Milestones are ordered so the game is *playable and deployable* as early as
possible; each milestone ends in something you can push to GitHub Pages.

## M0 — Skeleton & deploy pipeline (½ day) ✅ DONE

- `index.html`, `styles.css`, `src/main.js` with canvas, resize/letterbox,
  rAF loop, fixed-timestep accumulator.
- `.nojekyll`, push to Pages, confirm it loads on a phone.
- **Exit criteria:** blank canvas at correct aspect on iOS + Android.

## M1 — Map, terrain, paths (1 day) ✅ DONE (smoke test: `node test/smoke.mjs`)

- Map data format (§ tech doc §11), first map "The Fork".
- Terrain rendering (cached offscreen), buildability grid, path arc-length
  parametrization.
- Debug overlay: draw walkable polygons, buildable cells, path lines.
- **Exit criteria:** terrain + paths render correctly; buildable test works.

## M2 — Build phase & tower placement (1–2 days) ✅ DONE

- Tower defs table; tray UI; pick-up → drag → snap → rotate-mode flow.
- Range/arc/precision wedge preview; placement validation; sell/move menu.
- **Exit criteria:** place & orient all six tower types comfortably by touch.

## M3 — Battle sim: enemies, firing, hits (2 days) ✅ DONE

- Spawn scheduler; enemy pool + movement with lane offsets; leak → base HP.
- Tower cooldowns (fire regardless of targets), targeting (range+arc,
  first), projectiles + hits + splash/pierce/slow/chain behaviors.
- Wave end detection (win/lose), scrap income.
- **Exit criteria:** full loop on "The Fork": build → battle → win/lose.

## M4 — Meta: upgrade menu, persistence, 3 maps (1–2 days) ✅ DONE

- Save blob (load/save/migrate), upgrade defs + effects application,
  full-screen upgrade UI, map select, cleared-map tracking.
- Maps "Serpentine" and "Gauntlet" + wave tuning.
- **Exit criteria:** upgrades persist across reloads and affect all maps;
  all three maps playable start→finish. — met (see 05-progress.md).

## M5 — Polish ✅ DONE

- Effects (muzzle flash, hit sparks, death pops — pooled & capped), speed
  toggle (2×), wave progress bar, sounds (WebAudio blips), balance pass,
  debug hash flags, "reduce effects" setting. — met (see 05-progress.md).

## Backlog (post-v1)

- Per-tower-type upgrades; new enemy types (healer, shielded, flyer, boss);
  targeting modes (closest/strongest/weakest); tower selling refunds scrap;
  endless mode; pan/zoom camera; more maps; leaderboard-free "daily seed"
  challenge via URL parameter.

## Open questions (decide during M2–M3)

1. Should BUILD phase allow *rearranging* towers placed last wave, or is
   placement committed per attempt? (Proposal: free rearrange in BUILD.)
   → **M3: free rearrange in BUILD** (menu Move/Sell active in BUILD only).
2. Do towers persist between waves within a map attempt, or re-place each
   wave? (Proposal: persist for the whole map run.)
   → **M3: persist** — `endAttempt()` clears entities, keeps towers.
3. What exactly does "immediate fire with no enemies" look like — idle
   muzzle flash, or silent cadence? (Affects perceived liveliness; cheap
   either way.)
   → **M3: silent cadence** — cooldowns tick regardless; shots with no
   target are wasted. Muzzle flash is M5.
4. Scrap per kill flat vs. per enemy type? (Proposal: per type × bounty
   upgrades.)
   → **M3: per type** — `ENEMY_TYPES[t].bounty`; leaks award nothing.