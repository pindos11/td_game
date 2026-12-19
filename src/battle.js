// Battle simulation: spawn scheduler → movement → spatial grid → tower
// cooldowns/targeting/firing → projectiles → hits → wave end detection.
// Pure simulation — no DOM access (smoke-testable in Node).

import { Phase } from "./state.js";
import { TOWER_TYPES, TOWER_RADIUS, deg2rad, angleDiff } from "./towers.js";
import { spawnEnemy, updateEnemies, damageEnemy, enemySpeed } from "./enemies.js";
import { spawnProjectile, updateProjectiles, projectileSpeed } from "./projectiles.js";
import { emitMuzzle, emitSparks, pushSfx, updateEffects, clearEffects } from "./effects.js";

// --- seeded RNG (xorshift32): precision deviations reproducible in tests ---

let _seed = 0x9e3779b9;
export function setSeed(s) { _seed = (s | 0) || 1; }
export function rng() {
  _seed ^= _seed << 13;
  _seed ^= _seed >>> 17;
  _seed ^= _seed << 5;
  return ((_seed >>> 0) % 100000) / 100000;
}

// --- spatial hash grid ------------------------------------------------------
// Cell size ~ typical tower range; rebuilt each tick. Towers and projectiles
// query nearby cells instead of scanning all enemies.

const GRID_CELL = 160;

export function makeGrid(map) {
  const cols = Math.ceil(map.size.w / GRID_CELL) + 2;
  const rows = Math.ceil(map.size.h / GRID_CELL) + 2;
  const cells = new Array(cols * rows);
  for (let i = 0; i < cells.length; i++) cells[i] = [];
  return {
    mapId: map.id,
    cols, rows, cells,

    rebuild(run) {
      for (let i = 0; i < cells.length; i++) cells[i].length = 0;
      for (const e of run.enemies) {
        if (!e.alive) continue;
        const c = Math.floor(e.x / GRID_CELL) + 1;
        const r = Math.floor(e.y / GRID_CELL) + 1;
        if (c >= 0 && c < cols && r >= 0 && r < rows) {
          cells[r * cols + c].push(e);
        }
      }
    },

    /** Enemies in cells overlapping the circle (x, y, r). May include
     *  out-of-range candidates — callers do the exact distance test. */
    enemiesAt(x, y, r, out = []) {
      out.length = 0;
      // Same +1 offset as rebuild() (world coords can be negative).
      const c0 = Math.max(0, Math.floor((x - r) / GRID_CELL) + 1);
      const c1 = Math.min(cols - 1, Math.floor((x + r) / GRID_CELL) + 1);
      const r0 = Math.max(0, Math.floor((y - r) / GRID_CELL) + 1);
      const r1 = Math.min(rows - 1, Math.floor((y + r) / GRID_CELL) + 1);
      for (let rr = r0; rr <= r1; rr++) {
        for (let cc = c0; cc <= c1; cc++) {
          const cell = cells[rr * cols + cc];
          for (let i = 0; i < cell.length; i++) out.push(cell[i]);
        }
      }
      return out;
    },
  };
}

// --- wave lifecycle ----------------------------------------------------------

/** BUILD → BATTLE: start the current wave (run.waveIndex) of the map. */
export function startWave(run) {
  const wave = run.map.waves[run.waveIndex] ?? run.map.waves[0];
  let total = 0;
  const entries = wave.entries.map((en) => {
    total += en.count;
    return { ...en, spawned: 0, timer: 0 };
  });
  run.wave = { wave, time: 0, entries, total, spawned: 0 };
  run.kills = 0;
  run.leaked = 0;
  run.spawned = 0;
  run.baseHp = run.maxBaseHp ?? run.map.baseHp;
  run.phase = Phase.BATTLE;
}

/** Clear entities and return to BUILD (towers persist for the whole run). */
export function endAttempt(run) {
  run.enemies.length = 0;
  run.projectiles.length = 0;
  run.wave = null;
  run.baseHp = run.maxBaseHp ?? run.map.baseHp;
  run.phase = Phase.BUILD;
  clearEffects(run);
}

/** True if the wave that just ended was the map's last one. */
export function isFinalWave(run) {
  return run.waveIndex >= run.map.waves.length - 1;
}

/** Advance to the next wave (win → BUILD with the following wave queued). */
export function nextWave(run) {
  if (!isFinalWave(run)) run.waveIndex++;
}

// --- targeting ----------------------------------------------------------------

const _near = [];

/**
 * Best target for a tower: within range (and minRange), within its arc of
 * facing; mode "first" = furthest along its path.
 */
export function acquireTarget(run, grid, t, def) {
  const rangeSq = def.range * def.range;
  const minSq = (def.minRange ?? 0) ** 2;
  const arcRad = deg2rad(def.arcDeg);
  const omni = arcRad >= Math.PI * 2 - 0.01;
  const c = Math.cos(t.angle), s = Math.sin(t.angle);

  let best = null;
  let bestProg = -1;
  const near = grid.enemiesAt(t.x, t.y, def.range, _near);
  for (const e of near) {
    if (!e.alive) continue;
    const dx = e.x - t.x, dy = e.y - t.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > rangeSq || dSq < minSq) continue;
    if (!omni) {
      const dot = (dx * c + dy * s) / Math.sqrt(dSq || 1);
      if (Math.acos(Math.min(1, Math.max(-1, dot))) > arcRad / 2) continue;
    }
    const prog = e.pathId * 1e6 + e.dist;
    if (prog > bestProg) { bestProg = prog; best = e; }
  }
  return best;
}

// --- hitscan weapons -------------------------------------------------------------

const _coneBuf = [];

/** Flamer: instant damage to everything in the (deviated) cone. */
export function coneDamage(run, grid, t, def, angle) {
  const arcRad = deg2rad(def.arcDeg);
  const near = grid.enemiesAt(t.x, t.y, def.range, _coneBuf);
  for (const e of near) {
    if (!e.alive) continue;
    const dx = e.x - t.x, dy = e.y - t.y;
    if (dx * dx + dy * dy > def.range * def.range) continue;
    const d = angleDiff(angle, Math.atan2(dy, dx));
    if (Math.abs(d) <= arcRad / 2) {
      damageEnemy(run, e, def.damage);
      emitSparks(run, e.x, e.y, def.color ?? "#ff8a5c", 1);
    }
  }
}

/** Railgun: pierce every enemy whose circle touches the ray segment. */
export function rayDamage(run, grid, t, def, angle) {
  const ex = t.x + Math.cos(angle) * def.range;
  const ey = t.y + Math.sin(angle) * def.range;
  const abx = ex - t.x, aby = ey - t.y;
  const abSq = abx * abx + aby * aby;
  const near = grid.enemiesAt(t.x, t.y, def.range, _coneBuf);
  for (const e of near) {
    if (!e.alive) continue;
    let u = ((e.x - t.x) * abx + (e.y - t.y) * aby) / abSq;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const px = t.x + abx * u - e.x;
    const py = t.y + aby * u - e.y;
    const r = e.def.radius + 3;
    if (px * px + py * py <= r * r) {
      damageEnemy(run, e, def.damage);
      emitSparks(run, e.x, e.y, def.color ?? "#b8ff7f", 1);
    }
  }
}

// --- firing ---------------------------------------------------------------------

const _head = { x: 1, y: 0 };

/**
 * Fire one tower shot. `angleOverride` skips targeting (used by tests and
 * debug tooling). Cooldown is advanced by the caller — this only fires.
 */
export function fireTower(run, grid, t, angleOverride = null, now = 0) {
  const def = (run.stats && run.stats[t.type]) || TOWER_TYPES[t.type];
  let angle = angleOverride;
  let target = null;
  let aimDist = def.range;

  if (angle === null) {
    target = acquireTarget(run, grid, t, def);
    if (!target) return null; // cadence keeps running; shot is wasted
    angle = Math.atan2(target.y - t.y, target.x - t.x);
    // Lead moving targets: aim where they will be at intercept time.
    const tof = Math.hypot(target.x - t.x, target.y - t.y) /
      projectileSpeed(t.type);
    const spd = enemySpeed(target, now);
    target.path.headingAt(target.dist + spd * tof, _head);
    const ax = target.x + _head.x * spd * tof;
    const ay = target.y + _head.y * spd * tof;
    aimDist = Math.hypot(ax - t.x, ay - t.y);
    angle = Math.atan2(ay - t.y, ax - t.x);
  }

  // Precision deviation: ±precisionDeg/2, Gaussian-ish (sum of two uniforms).
  const dev = (rng() + rng() - 1) * deg2rad(def.precisionDeg) * 0.5;
  angle += dev;

  switch (t.type) {
    case "flamer":
      coneDamage(run, grid, t, def, angle);
      break;
    case "railgun":
      rayDamage(run, grid, t, def, angle);
      break;
    case "mortar": {
      const p = spawnProjectile(run, "mortar", t.x, t.y, angle, def.damage);
      p.splash = def.splash;
      p.maxDist = aimDist;
      break;
    }
    default: {
      // gun / frost / tesla: travelling projectile.
      const p = spawnProjectile(run, t.type, t.x, t.y, angle, def.damage);
      p.maxDist = def.range * 1.15;
      if (t.type === "frost") {
        p.slow = def.slow;
        p.slowTime = def.slowTime;
      } else if (t.type === "tesla") {
        p.chain = def.chain;
      }
    }
  }

  // Muzzle flash at the barrel tip + shot blip (queued for the shell).
  emitMuzzle(run,
    t.x + Math.cos(angle) * (TOWER_RADIUS + 4),
    t.y + Math.sin(angle) * (TOWER_RADIUS + 4),
    angle, def.color);
  pushSfx(run, "shot");
  return angle;
}

// --- main tick ------------------------------------------------------------------

let _grid = null;

/** One fixed-timestep battle tick. */
export function updateBattle(run, dt) {
  const w = run.wave;
  if (!w) return;
  w.time += dt;
  // Grid is per-map; rebuild it when the run switches maps.
  if (!_grid || _grid.mapId !== run.map.id) _grid = makeGrid(run.map);
  const grid = _grid;

  // 1. Spawn scheduler (per-entry interval timers).
  for (const en of w.entries) {
    en.timer -= dt;
    while (en.timer <= 0 && en.spawned < en.count) {
      spawnEnemy(run, en.pathId, en.type);
      en.spawned++;
      w.spawned++;
      en.timer += en.interval;
    }
  }

  // 2. Enemy movement + leaks.
  updateEnemies(run, dt, w.time);

  // 3. Spatial grid rebuild.
  grid.rebuild(run);

  // 4. Tower cooldowns + firing (cadence runs regardless of targets).
  for (const t of run.towers) {
    t.cooldown -= dt;
    let guard = 0;
    while (t.cooldown <= 0 && guard++ < 4) {
      t.cooldown += (run.stats && run.stats[t.type] || TOWER_TYPES[t.type]).cooldown;
      fireTower(run, grid, t, null, w.time);
    }
    if (t.cooldown < -1) t.cooldown = 0;
  }

  // 5. Projectiles + hits.
  updateProjectiles(run, dt, grid, w.time);

  // 5b. Visual effects (pooled, capped; see effects.js).
  updateEffects(run, dt);

  // 6. End detection: base destroyed → immediate loss; otherwise once
  //    everything has spawned and nothing is alive → win.
  if (run.baseHp <= 0) {
    run.phase = Phase.LOSE;
    run.wave = null;
  } else if (w.spawned >= w.total && run.enemies.length === 0) {
    run.phase = Phase.WIN;
    run.wave = null;
  }
}