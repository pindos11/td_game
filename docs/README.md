# Cone Defense — planning docs

A touch-first, incremental, no-grid tower defense for GitHub Pages.
Static HTML/JS, client-side persistence, mass enemies, directional towers.

| Doc | Contents |
|---|---|
| [01-overview.md](01-overview.md) | Concept, pillars, core loop, platforms |
| [02-game-design.md](02-game-design.md) | Phases, terrain, tower roster, enemies, economy, maps |
| [03-technical-design.md](03-technical-design.md) | File layout, sim loop, perf plan, input, save format, data format, Pages deploy |
| [04-roadmap.md](04-roadmap.md) | Milestones M0–M5, backlog, open questions |
| [05-progress.md](05-progress.md) | What is actually implemented + verified (updated per milestone) |

## Quick summary of key decisions

- **Rendering:** one 2D canvas; menus/tray/upgrades as DOM overlays.
- **No visible grid:** terrain is polygons; a hidden coarse grid is used
  only for tower snapping/validation.
- **Enemy movement:** waypoint polylines with arc-length parametrization;
  paths start/end off-screen; spatial hash for targeting queries.
- **Towers:** range + facing arc + precision deviation; fire on a fixed
  cadence from wave start; six types (Gun, Mortar, Frost Coil, Tesla,
  Flamer, Railgun), all unlocked, limited by per-map supply counts.
- **Progression:** scrap from kills (kept on loss), global permanent
  upgrades in localStorage, apply to all maps.
- **Deploy:** repo root = site root, `.nojekyll`, no build step.