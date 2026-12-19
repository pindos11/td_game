// Projectile pool + hit resolution: single target, splash, slow, chain.
// Railgun/Flamer are hitscan and never appear here (handled in battle.js).
// Pure simulation — no DOM access.

import { damageEnemy, applySlow } from "./enemies.js";
import { emitSparks, pushSfx } from "./effects.js";

const HIT_COLORS = {
  gun: "#7fb3ff", mortar: "#ffb454", frost: "#7fe3ff", tesla: "#c99bff",
};

const PROJ_RADIUS = 4;      // collision radius
const CHAIN_RADIUS = 150;   // tesla hop distance
const MORTAR_SPEED = 280;

const SPEEDS = { gun: 520, frost: 380, tesla: 640, mortar: MORTAR_SPEED };

export function projectileSpeed(kind) {
  return SPEEDS[kind] ?? 500;
}

// Scratch for chain queries.
const _chainSeen = [];

/** Spawn (or reuse) a projectile. Returns it for caller setup. */
export function spawnProjectile(run, kind, x, y, angle, damage) {
  let p = run.projectilePool.length > 0 ? run.projectilePool.pop() : null;
  if (!p) {
    p = {
      alive: false, kind: "", x: 0, y: 0, px: 0, py: 0, angle: 0, speed: 0,
      damage: 0, splash: 0, slow: 0, slowTime: 0, chain: 0,
      traveled: 0, maxDist: 0,
    };
  }
  p.alive = true;
  p.kind = kind;
  p.x = x;
  p.y = y;
  p.px = x;
  p.py = y;
  p.angle = angle;
  p.speed = SPEEDS[kind] ?? 500;
  p.damage = damage;
  p.splash = 0;
  p.slow = 0;
  p.slowTime = 0;
  p.chain = 0;
  p.traveled = 0;
  p.maxDist = 0;
  run.projectiles.push(p);
  return p;
}

function release(run, p) {
  p.alive = false;
  run.projectilePool.push(p);
}

/** Radial damage query (splash). */
export function splashDamage(run, x, y, radius, dmg) {
  const rSq = radius * radius;
  for (const e of run.enemies) {
    if (!e.alive) continue;
    const dx = e.x - x, dy = e.y - y;
    if (dx * dx + dy * dy <= rSq) damageEnemy(run, e, dmg);
  }
}

/** Tesla chain: primary already damaged; hop to nearest others. */
function chainDamage(run, first, dmg, chainCount) {
  _chainSeen.length = 0;
  _chainSeen.push(first);
  let from = first;
  for (let i = 0; i < chainCount; i++) {
    let best = null;
    let bestD = CHAIN_RADIUS * CHAIN_RADIUS;
    for (const e of run.enemies) {
      if (!e.alive || _chainSeen.includes(e)) continue;
      const dx = e.x - from.x, dy = e.y - from.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) break;
    _chainSeen.push(best);
    damageEnemy(run, best, dmg);
    from = best;
  }
}

/**
 * Advance all projectiles. `grid` is the spatial hash from battle.js
 * ({ enemiesAt(x, y, r) → array }). `now` is battle time for slows.
 */
export function updateProjectiles(run, dt, grid, now) {
  for (let i = run.projectiles.length - 1; i >= 0; i--) {
    const p = run.projectiles[i];
    if (!p.alive) {
      run.projectiles.splice(i, 1);
      continue;
    }
    const step = p.speed * dt;
    p.px = p.x;
    p.py = p.y;
    p.x += Math.cos(p.angle) * step;
    p.y += Math.sin(p.angle) * step;
    p.traveled += step;

    // Mortar: flies to a fixed impact point, splashes on arrival.
    if (p.kind === "mortar") {
      if (p.traveled >= p.maxDist) {
        splashDamage(run, p.x, p.y, p.splash, p.damage);
        emitSparks(run, p.x, p.y, HIT_COLORS.mortar, 5);
        pushSfx(run, "hit");
        release(run, p);
      }
      continue;
    }

    // Collision: swept segment (prev → current) vs enemy circles, so fast
    // projectiles can't tunnel and moving enemies get hit reliably.
    const near = grid.enemiesAt(p.x, p.y, 48);
    const abx = p.x - p.px, aby = p.y - p.py;
    const abSq = abx * abx + aby * aby || 1;
    let hit = null;
    let bestU = Infinity;
    for (const e of near) {
      if (!e.alive) continue;
      let u = ((e.x - p.px) * abx + (e.y - p.py) * aby) / abSq;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const dx = p.px + abx * u - e.x;
      const dy = p.py + aby * u - e.y;
      const r = e.def.radius + PROJ_RADIUS;
      if (dx * dx + dy * dy <= r * r && u < bestU) { bestU = u; hit = e; }
    }
    if (hit) {
      emitSparks(run, hit.x, hit.y, HIT_COLORS[p.kind] ?? "#fff", 2);
      pushSfx(run, "hit");
      switch (p.kind) {
        case "frost":
          damageEnemy(run, hit, p.damage);
          if (hit.alive) applySlow(hit, p.slow, p.slowTime, now);
          break;
        case "tesla":
          damageEnemy(run, hit, p.damage);
          chainDamage(run, hit, p.damage, p.chain);
          break;
        default: // gun
          damageEnemy(run, hit, p.damage);
      }
      release(run, p);
      continue;
    }

    if (p.traveled >= p.maxDist) release(run, p); // flew its range: miss
  }
}