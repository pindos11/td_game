// Enemy types, object pool, spawn scheduler helpers, movement, slow
// debuffs, leaks and deaths. Pure simulation — no DOM access.
//
// Enemy state = (pathId, distance along path, speed, hp, ...). Position is
// derived each tick from the arc-length parametrized path plus a fixed
// lateral lane offset so masses don't render as a single line.

import { bountyFor } from "./economy.js";
import { emitDeath, emitLeak, pushSfx } from "./effects.js";

export const ENEMY_TYPES = {
  runner: {
    name: "Runner", hp: 30, speed: 95, radius: 9,
    color: "#ff6e6e", bounty: 2,
  },
  grunt: {
    name: "Grunt", hp: 80, speed: 60, radius: 11,
    color: "#ffd166", bounty: 3,
  },
  tank: {
    name: "Tank", hp: 450, speed: 34, radius: 16,
    color: "#aab6c8", bounty: 8,
  },
  swarmlet: {
    name: "Swarmlet", hp: 12, speed: 135, radius: 6,
    color: "#8ef0d2", bounty: 1,
  },
};

export const LEAK_COST = 1; // base HP lost per leaked enemy (v1: flat)
const LANE_MAX = 12;        // lateral offset range (world units)

// Scratch vectors reused across the hot loop (no per-frame allocation).
const _pos = { x: 0, y: 0 };
const _head = { x: 1, y: 0 };

function makeEnemy() {
  return {
    alive: false, type: null, def: null, pathId: 0, path: null,
    dist: 0, hp: 0, maxHp: 0, speed: 0, lane: 0, x: 0, y: 0,
    slowUntil: 0, slowFactor: 1,
  };
}

/** Take an enemy from the free list (or grow the pool). */
export function acquireEnemy(run) {
  const pool = run.enemyPool;
  const e = pool.length > 0 ? pool.pop() : makeEnemy();
  e.alive = true;
  return e;
}

/**
 * Spawn one enemy. `dist` and `lane` are optional overrides (tests use
 * them for deterministic setups); production always uses defaults.
 */
export function spawnEnemy(run, pathId, type, dist = 0, lane = null) {
  const def = ENEMY_TYPES[type];
  const path = run.paths.find((p) => p.id === pathId).path;
  const e = acquireEnemy(run);
  e.type = type;
  e.def = def;
  e.pathId = pathId;
  e.path = path;
  e.dist = dist;
  e.hp = e.maxHp = def.hp;
  e.speed = def.speed;
  e.lane = lane !== null ? lane : (Math.random() * 2 - 1) * LANE_MAX;
  e.slowUntil = 0;
  e.slowFactor = 1;
  run.enemies.push(e);
  run.spawned++;
  positionEnemy(e);
  return e;
}

/** Refresh cached world position from path distance + lane offset. */
export function positionEnemy(e) {
  e.path.posAt(e.dist, _pos);
  e.path.headingAt(e.dist, _head);
  // Left normal of the heading.
  e.x = _pos.x - _head.y * e.lane;
  e.y = _pos.y + _head.x * e.lane;
}

/**
 * Apply a slow debuff (strongest factor wins; duration extends).
 * Timestamped, not a per-frame mutation stack.
 */
export function applySlow(e, factor, time, now) {
  if (factor <= e.slowFactor || now >= e.slowUntil) {
    e.slowFactor = factor;
  }
  e.slowUntil = Math.max(e.slowUntil, now + time);
}

export function isSlowed(e, now) {
  return now < e.slowUntil;
}

/** Current effective speed (slow debuff applied). */
export function enemySpeed(e, now) {
  return e.speed * (isSlowed(e, now) ? e.slowFactor : 1);
}

/** Deal damage; on death award scrap and release to the pool. */
export function damageEnemy(run, e, dmg) {
  if (!e.alive) return;
  e.hp -= dmg;
  if (e.hp <= 0) {
    // Capture position/color before the enemy returns to the pool.
    emitDeath(run, e.x, e.y, e.def.color);
    pushSfx(run, "kill");
    e.alive = false;
    run.enemyPool.push(e);
    run.kills++;
    run.scrap += bountyFor(e.def, run.bountyMult ?? 1);
  }
}

/**
 * Movement + leak resolution. Returns the number of enemies that leaked
 * this tick. `now` is battle time (seconds) for slow bookkeeping.
 */
export function updateEnemies(run, dt, now) {
  let leaked = 0;
  for (let i = run.enemies.length - 1; i >= 0; i--) {
    const e = run.enemies[i];
    if (!e.alive) {
      run.enemies.splice(i, 1);
      continue;
    }
    const slow = isSlowed(e, now) ? e.slowFactor : 1;
    e.dist += e.speed * slow * dt;
    if (e.dist >= e.path.total) {
      // Leaked: costs base HP, no scrap.
      emitLeak(run, e.x, e.y);
      pushSfx(run, "leak");
      e.alive = false;
      run.enemyPool.push(e);
      run.enemies.splice(i, 1);
      run.leaked++;
      run.baseHp -= LEAK_COST;
      leaked++;
      continue;
    }
    positionEnemy(e);
  }
  return leaked;
}

/** Count of live enemies (cheap; pool arrays are small). */
export function aliveEnemyCount(run) {
  let n = 0;
  for (const e of run.enemies) if (e.alive) n++;
  return n;
}