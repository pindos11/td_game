# Cone Defense — Game Overview

**Working title:** *Cone Defense* (placeholder — pick something fun later)

**Genre:** Incremental tower defense, touch-first, browser-based.

## Elevator pitch

A minimal, mass-enemy incremental tower defense that runs entirely client-side
as static files on GitHub Pages. You place directional towers on blocked-off
terrain, then watch a wave of hundreds of enemies stream through the map while
your towers fire on cadence. Kills pay currency; currency buys permanent
upgrades that carry across every map.

## Design pillars

1. **Touch-first.** Every interaction works with a thumb: big targets,
   drag-to-aim, no hover-dependent UI.
2. **Mass enemies, cheap rendering.** Hundreds of on-screen entities at 60fps
   on a mid-range phone. Simple shapes, pooled objects, no per-frame GC churn.
3. **No grid.** Enemies flow freely along paths; terrain is drawn polygons,
   towers snap to terrain edges, not tiles.
4. **Direction matters.** Towers face a direction with an angular spread and
   imperfect precision — placement *and* orientation are the strategy.
5. **Persistent progression.** Upgrades are permanent, saved locally
   (localStorage), and apply to all maps.
6. **Zero backend.** Pure static HTML/CSS/JS. No build step required to play;
   a trivial build step is optional for dev convenience only.

## Core loop

```
 ┌────────────┐    place towers     ┌────────────┐
 │  BUILD     │ ──────────────────► │  BATTLE    │
 │  (placement│                     │  (watch &  │
 │   mode)    │ ◄────────────────── │   earn $)  │
 └────────────┘   next map/wave     └─────┬──────┘
       ▲                                  │ wave ends (win) or HP = 0 (lose)
       │            ┌────────────┐        ▼
       └────────────│ UPGRADE    │ ◄──────┘
                    │ (meta shop)│
                    └────────────┘
```

- **Build phase:** no enemies spawn or move. Player places/moves/sells towers.
  Wave preview available (enemy count, types).
- **Battle phase:** player is a spectator. Towers fire automatically at their
  (upgradeable) rate from the instant the wave starts — even with no enemies
  in range. Kills grant reward currency. Leaked enemies drain base HP.
- **Outcome:** all enemies eliminated → win → upgrade menu. HP reaches 0 →
  lose → upgrade menu anyway (currency is kept; this is the "incremental"
  grind-back loop).
- **Upgrade menu:** separate full-screen UI (not overlaid on the map). Spend
  currency on permanent upgrades. "Continue" returns to the next map / retry.

## Failure & incremental design

- Losing is not a dead end: you keep all earned currency and go to the
  upgrade menu, then retry. This is what makes it incremental.
- Waves are a **fixed number of enemies per map** (hardcoded), so progress is
  measured by clearing maps and upgrading, not by endless scaling.

## Target platforms

- Mobile browsers (primary — touch), desktop browsers (secondary — mouse maps
  cleanly onto the same Pointer Events code path).
- Landscape orientation assumed; portrait shows a "rotate device" hint.
- No install, no accounts, no network calls after page load.