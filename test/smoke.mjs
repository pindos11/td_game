// Smoke tests for the M0–M4 core loop (pure modules, no DOM).
// Run: node test/smoke.mjs

import { getMap, MAP_IDS } from "../src/maps/index.js";
import { makeTerrain, pointInTerrain } from "../src/terrain.js";
import { buildPath } from "../src/paths.js";
import { createRun } from "../src/state.js";
import {
  TOWER_ORDER, TOWER_TYPES, TOWER_RADIUS,
  createTower, canPlaceAt, remainingSupply, defaultFacing, angleDiff,
} from "../src/towers.js";
import { Phase } from "../src/state.js";
import {
  startWave, endAttempt, updateBattle, acquireTarget, fireTower,
  makeGrid, setSeed, isFinalWave, nextWave,
} from "../src/battle.js";
import {
  ENEMY_TYPES, spawnEnemy, damageEnemy, applySlow, isSlowed,
  updateEnemies,
} from "../src/enemies.js";
import { spawnProjectile, updateProjectiles } from "../src/projectiles.js";

/** Minimal in-memory localStorage stand-in for Node smoke tests. */
function fakeStorage(initial = {}) {
  const m = { ...initial };
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; },
  };
}

let failures = 0;
function check(name, cond, extra = "") {
  if (cond) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`FAIL  ${name} ${extra}`);
  }
}

console.log(`maps: ${MAP_IDS.join(", ")}`);
const map = getMap("the-fork");
const polys = map.terrain.walkable;

// --- terrain: buildability -------------------------------------------------

const terrain = makeTerrain(map);
console.log(
  `grid ${terrain.cols}x${terrain.rows}, ` +
    `${terrain.buildableCount}/${terrain.cols * terrain.rows} buildable`
);

check(
  "open field between arms is buildable (200,450)",
  terrain.isBuildableAt(200, 450)
);
check(
  "inside trunk is NOT buildable (640,450)",
  !terrain.isBuildableAt(640, 450)
);
check(
  "inside upper arm is NOT buildable (300,200)",
  !terrain.isBuildableAt(300, 200)
);
check(
  "just outside connector edge is NOT buildable (540,450) — edge margin",
  !terrain.isBuildableAt(540, 450)
);
check(
  "comfortably outside is buildable (400,450)",
  terrain.isBuildableAt(400, 450)
);
check(
  "outside playfield is NOT buildable (-100,-100)",
  !terrain.isBuildableAt(-100, -100)
);
check(
  "some buildable cells exist",
  terrain.buildableCount > 500
);

// nearestBuildable sanity
const near = terrain.nearestBuildable(200, 450);
check(
  "nearestBuildable finds a spot near (200,450)",
  near && terrain.isBuildableAt(near.x, near.y)
);

// --- paths -----------------------------------------------------------------

const paths = map.paths.map((p) => buildPath(p.points));

check("two paths", paths.length === 2);

const p0 = paths[0];
// Expected total: 680 + 250 + 1000 = 1930
check(
  "path 0 total length = 1930",
  Math.abs(p0.total - 1930) < 0.001,
  `got ${p0.total}`
);

const at = p0.posAt(0);
check("path 0 start at (-40,200)", at.x === -40 && at.y === 200);
const end = p0.posAt(p0.total);
check("path 0 end at (1640,450)", end.x === 1640 && end.y === 450);
const mid = p0.posAt(680 + 125); // middle of the vertical segment
check(
  "path 0 midpoint at (640,325)",
  Math.abs(mid.x - 640) < 0.001 && Math.abs(mid.y - 325) < 0.001,
  `got (${mid.x}, ${mid.y})`
);

// All on-screen path samples must lie inside walkable terrain.
let allInside = true;
const sample = { x: 0, y: 0 };
for (const path of paths) {
  for (let d = 0; d <= path.total; d += 5) {
    path.posAt(d, sample);
    if (sample.x < 0 || sample.x > map.size.w) continue; // off-screen spawn/exit
    if (!pointInTerrain(sample.x, sample.y, polys)) {
      allInside = false;
      console.error(`  path leaves walkable terrain at (${sample.x}, ${sample.y})`);
      break;
    }
  }
}
check("all on-screen path samples inside walkable terrain", allInside);

// Monotonic movement: posAt distance increases with d.
let monotonic = true;
let prev = -1;
for (let d = 0; d <= p0.total; d += 10) {
  const x = p0.posAt(d).x, y = p0.posAt(d).y;
  if (x + y <= prev) { monotonic = false; break; }
  prev = x + y;
}
check("path 0 is monotonic along travel", monotonic);

// --- towers: placement rules & supply (M2) ----------------------------------

console.log("\ntowers:");

check("six tower types defined",
  TOWER_ORDER.length === 6 && TOWER_ORDER.every((t) => TOWER_TYPES[t]));

const run = createRun("the-fork");
const spot = run.terrain.nearestBuildable(200, 450);

check("canPlaceAt at open field",
  canPlaceAt(run, spot.x, spot.y));
check("cannot place inside corridor (640,450)",
  !canPlaceAt(run, 640, 450));

run.towers.push(createTower("gun", spot.x, spot.y, 0));
check("gun supply 8 → 7 after placing one",
  remainingSupply(run, "gun") === 7);
check("overlap within footprint rejected",
  !canPlaceAt(run, spot.x + TOWER_RADIUS, spot.y));
check("gap beyond footprint allowed",
  canPlaceAt(run, spot.x + TOWER_RADIUS * 2 + 8, spot.y));

// Selling (removing) returns supply.
run.towers = run.towers.filter((t) => t.type !== "gun");
check("gun supply back to 8 after removal",
  remainingSupply(run, "gun") === 8);

const facing = defaultFacing(run, spot.x, spot.y);
check("defaultFacing is a finite angle",
  Number.isFinite(facing) && facing >= -Math.PI && facing <= Math.PI,
  `got ${facing}`);

// Default facing should point roughly toward the nearest path point.
const probe = { x: 0, y: 0 };
let nearest = null, nearestD = Infinity;
for (const { path } of run.paths) {
  for (let d = 0; d <= path.total; d += 20) {
    path.posAt(d, probe);
    const dd = (probe.x - spot.x) ** 2 + (probe.y - spot.y) ** 2;
    if (dd < nearestD) { nearestD = dd; nearest = { x: probe.x, y: probe.y }; }
  }
}
const expected = Math.atan2(nearest.y - spot.y, nearest.x - spot.x);
check("defaultFacing points at nearest path point",
  Math.abs(angleDiff(facing, expected)) < 1e-9);

// --- battle sim (M3) ----------------------------------------------------------

console.log("\nbattle:");

const DT = 1 / 60;
function tick(run, seconds) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    if (run.phase === Phase.BATTLE) updateBattle(run, DT);
    else break;
  }
}

check("four enemy types defined",
  ["runner", "grunt", "tank", "swarmlet"].every((t) => ENEMY_TYPES[t]));

// Wave lifecycle -------------------------------------------------------------

setSeed(42);
const bRun = createRun("the-fork");
startWave(bRun);
check("startWave → BATTLE phase", bRun.phase === Phase.BATTLE);
check("wave 0 totals 164 enemies", bRun.wave.total === 164);

tick(bRun, 1.0);
// runner @0.2s → ~6, grunt @0.3s → ~4, swarmlet @0.15s → ~7 spawns
// (±1 for float drift).
check("spawn scheduler on pace after 1s",
  bRun.spawned >= 14 && bRun.spawned <= 18, `got ${bRun.spawned}`);

const mover = bRun.enemies.find((e) => e.alive);
check("enemy moves along path", mover.dist > 50 && mover.dist < 150,
  `dist ${mover.dist}`);
check("enemy position cached near world", Number.isFinite(mover.x) && mover.x > 0);

// Slow debuff ------------------------------------------------------------------

const sRun = createRun("the-fork");
const slowed = spawnEnemy(sRun, 0, "runner", 100, 0);
applySlow(slowed, 0.5, 2, 0);
const d0 = slowed.dist;
updateEnemies(sRun, 0.5, 0.25);
const gained = slowed.dist - d0;
check("slow halves effective speed",
  Math.abs(gained - 95 * 0.5 * 0.5) < 1, `gained ${gained}`);
check("isSlowed reflects debuff window",
  isSlowed(slowed, 1.9) && !isSlowed(slowed, 2.1));

// Leak → base HP ----------------------------------------------------------------

const lRun = createRun("the-fork");
const leaker = spawnEnemy(lRun, 0, "runner", lRun.paths[0].path.total - 1, 0);
updateEnemies(lRun, DT, 0);
check("leak costs 1 base HP", lRun.baseHp === lRun.map.baseHp - 1);
check("leaked enemy removed", !leaker.alive && lRun.leaked === 1);

// Kill → scrap income --------------------------------------------------------------

const kRun = createRun("the-fork");
const victim = spawnEnemy(kRun, 0, "grunt", 100, 0);
damageEnemy(kRun, victim, ENEMY_TYPES.grunt.hp);
check("kill awards bounty scrap",
  kRun.scrap === ENEMY_TYPES.grunt.bounty && kRun.kills === 1 && !victim.alive);

// Targeting: range + arc + "first" ---------------------------------------------------

const tRun = createRun("the-fork");
const grid = makeGrid(tRun.map);
const T = { x: 900, y: 300 }; // buildable plateau above the trunk
check("(900,300) is buildable", tRun.terrain.isBuildableAt(T.x, T.y));

const gun = createTower("gun", T.x, T.y, Math.PI / 2); // facing down-path
tRun.towers.push(gun);
const e1 = spawnEnemy(tRun, 0, "runner", 1100, 0); // (810, 450)
const e2 = spawnEnemy(tRun, 0, "runner", 1150, 0); // (860, 450), further along
grid.rebuild(tRun);

check("target found in range+arc", acquireTarget(tRun, grid, gun, TOWER_TYPES.gun) === e2);
gun.angle = 0; // facing +x: e1/e2 at ~105–121° fall outside the 90° arc
check("arc filter rejects out-of-arc enemy",
  acquireTarget(tRun, grid, gun, TOWER_TYPES.gun) === null);
gun.angle = Math.PI / 2;
check("first = furthest along path",
  acquireTarget(tRun, grid, gun, TOWER_TYPES.gun) === e2);

// Gun projectile hit ------------------------------------------------------------------

const pRun = createRun("the-fork");
const pGrid = makeGrid(pRun.map);
const target = spawnEnemy(pRun, 0, "runner", 1100, 0); // (810, 450)
pGrid.rebuild(pRun);
const ang = Math.atan2(450 - 300, 810 - 900);
const bullet = spawnProjectile(pRun, "gun", 900, 300, ang, 8);
bullet.maxDist = 250;
for (let i = 0; i < 40 && target.alive && target.hp === 30; i++) {
  updateProjectiles(pRun, DT, pGrid, 0);
}
check("gun projectile damages on hit", target.hp === 22, `hp ${target.hp}`);

// Mortar splash -------------------------------------------------------------------------

const mRun = createRun("the-fork");
const mGrid = makeGrid(mRun.map);
const cluster = [1090, 1100, 1110].map((d) => spawnEnemy(mRun, 0, "grunt", d, 0));
mGrid.rebuild(mRun);
const mAng = Math.atan2(450 - 300, 810 - 900);
const mDist = Math.hypot(810 - 900, 450 - 300);
const shell = spawnProjectile(mRun, "mortar", 900, 300, mAng, 40);
shell.splash = 60;
shell.maxDist = mDist;
check("mortar shell launched", shell.alive && shell.kind === "mortar");
for (let i = 0; i < 60; i++) updateProjectiles(mRun, DT, mGrid, 0);
check("mortar splash hits all in radius",
  cluster.every((e) => e.hp === 40),
  cluster.map((e) => e.hp).join(","));

// Tesla chain ----------------------------------------------------------------------------

const cRun = createRun("the-fork");
const cGrid = makeGrid(cRun.map);
const chain = [1100, 1120, 1140].map((d) => spawnEnemy(cRun, 0, "grunt", d, 0));
cGrid.rebuild(cRun);
const cAng = Math.atan2(450 - 300, 810 - 900);
const bolt = spawnProjectile(cRun, "tesla", 900, 300, cAng, 6);
bolt.chain = 3;
bolt.maxDist = 250;
for (let i = 0; i < 40; i++) updateProjectiles(cRun, DT, cGrid, 0);
check("tesla chains to nearby enemies",
  chain.every((e) => e.hp === 74), chain.map((e) => e.hp).join(","));

// Frost slow-on-hit ------------------------------------------------------------------------

const fRun = createRun("the-fork");
const fGrid = makeGrid(fRun.map);
const frosted = spawnEnemy(fRun, 0, "runner", 1100, 0);
fGrid.rebuild(fRun);
const fAng = Math.atan2(450 - 300, 810 - 900);
const flake = spawnProjectile(fRun, "frost", 900, 300, fAng, 3);
flake.slow = 0.5;
flake.slowTime = 2;
flake.maxDist = 250;
for (let i = 0; i < 40; i++) updateProjectiles(fRun, DT, fGrid, 0);
check("frost hit damages + slows",
  frosted.hp === 27 && frosted.slowFactor === 0.5);

// Railgun pierce (hitscan via fireTower angle override) ------------------------------------

const rRun = createRun("the-fork");
const rGrid = makeGrid(rRun.map);
const line = [1100, 1200, 1300].map((d) => spawnEnemy(rRun, 0, "grunt", d, 0));
rGrid.rebuild(rRun);
const sniper = { id: 999, type: "railgun", x: 760, y: 450, angle: 0, cooldown: 0 };
fireTower(rRun, rGrid, sniper, 0); // ray along y=450 pierces all three
check("railgun pierces every enemy on the ray",
  line.every((e) => e.hp === 20), line.map((e) => e.hp).join(","));

// Win detection: small wave, tesla belt over the trunk ---------------------------------------

const wRun = createRun("the-fork");
wRun.map = Object.assign({}, wRun.map, {
  waves: [{ entries: [{ pathId: 0, type: "runner", count: 6, interval: 1.0 }], rewardPerKill: 2 }],
});
for (const [x, y] of [[800, 330], [950, 330], [1100, 330],
                      [800, 570], [950, 570], [1100, 570]]) {
  wRun.towers.push(createTower("tesla", x, y, 0));
}
startWave(wRun);
tick(wRun, 60);
check("all spawned runners killed → WIN",
  wRun.phase === Phase.WIN && wRun.kills === 6 && wRun.leaked === 0,
  `phase ${wRun.phase} kills ${wRun.kills} leaked ${wRun.leaked}`);
check("scrap earned during battle", wRun.scrap === 12);

// Lose detection: full wave, no towers ----------------------------------------------------------------

const loseRun = createRun("the-fork");
startWave(loseRun);
tick(loseRun, 120);
check("undefended wave → LOSE",
  loseRun.phase === Phase.LOSE && loseRun.baseHp <= 0,
  `phase ${loseRun.phase} hp ${loseRun.baseHp}`);

// endAttempt: back to BUILD, towers persist, HP reset ---------------------------------------

endAttempt(wRun);
check("endAttempt → BUILD with towers persisting",
  wRun.phase === Phase.BUILD && wRun.towers.length === 6 &&
    wRun.enemies.length === 0 && wRun.baseHp === wRun.map.baseHp);

// --- M4: save persistence ---------------------------------------------------
console.log("\nsave:");
{
  const { loadSave, writeSave, markCleared, SAVE_KEY } =
    await import("../src/save.js");

  const store = fakeStorage();
  const s0 = loadSave(store);
  check("fresh save: zero scrap", s0.scrap === 0);
  check("fresh save: all upgrades at 0",
    Object.values(s0.upgrades).every((v) => v === 0));
  check("fresh save: nothing cleared", s0.clearedMaps.length === 0);

  s0.scrap = 123;
  s0.upgrades.damage = 2;
  markCleared(s0, "the-fork");
  markCleared(s0, "the-fork");
  check("markCleared is idempotent", s0.clearedMaps.length === 1);

  check("writeSave succeeds", writeSave(s0, store) === true);
  const s1 = loadSave(store);
  check("round-trip: scrap", s1.scrap === 123);
  check("round-trip: upgrade level", s1.upgrades.damage === 2);
  check("round-trip: cleared maps", s1.clearedMaps.includes("the-fork"));

  const corrupt = fakeStorage({ [SAVE_KEY]: "{not valid json" });
  check("corrupt save → fresh default", loadSave(corrupt).scrap === 0);

  const future = fakeStorage({ [SAVE_KEY]: JSON.stringify({ version: 99 }) });
  const f = loadSave(future);
  check("future version → stale default", f.stale === true);
  check("stale save is not written", writeSave(f, future) === false);

  check("no storage (headless) → default", loadSave(null).scrap === 0);
  check("no storage → write is a no-op", writeSave(s0, null) === false);
}

// --- M4: upgrades + economy --------------------------------------------------
console.log("\nupgrades/economy:");
{
  const { resolveEconomy, bountyFor } = await import("../src/economy.js");
  const { upgradeCost, UPGRADES, isMaxed } =
    await import("../src/upgrades.js");

  const base = resolveEconomy(null);
  check("no upgrades: damage unchanged",
    base.stats.gun.damage === TOWER_TYPES.gun.damage);
  check("no upgrades: cooldown unchanged",
    base.stats.gun.cooldown === TOWER_TYPES.gun.cooldown);
  check("no upgrades: no bonuses",
    base.bountyMult === 1 && base.baseHpBonus === 0 && base.supplyBonus === 0);

  const up = resolveEconomy({
    damage: 2, fireRate: 3, range: 1, precision: 2,
    baseHp: 1, bounty: 2, supply: 1,
  });
  check("damage upgrade scales damage",
    Math.abs(up.stats.gun.damage - TOWER_TYPES.gun.damage * 1.2) < 1e-9);
  check("fireRate upgrade shortens cooldown",
    up.stats.gun.cooldown < TOWER_TYPES.gun.cooldown);
  check("range upgrade extends range", up.stats.gun.range > TOWER_TYPES.gun.range);
  check("precision upgrade tightens deviation",
    up.stats.gun.precisionDeg < TOWER_TYPES.gun.precisionDeg);
  check("every tower type gets resolved stats",
    TOWER_ORDER.every((t) => up.stats[t] && up.stats[t].damage > 0));
  check("baseHp bonus", up.baseHpBonus === 2);
  check("bounty multiplier", up.bountyMult === 1.2);
  check("supply bonus", up.supplyBonus === 1);

  check("bountyFor floors at 1", bountyFor({ bounty: 0 }, 1) === 1);
  check("bountyFor applies multiplier", bountyFor({ bounty: 2 }, 1.5) === 3);

  check("cost curve increases with level",
    upgradeCost("damage", 1) > upgradeCost("damage", 0));
  check("maxed flag at max level", isMaxed("damage", UPGRADES.damage.maxLevel));
}

// --- M4: upgrades persist + affect runs ---------------------------------------
console.log("\nupgrades in runs:");
{
  const { loadSave, writeSave } = await import("../src/save.js");
  const store = fakeStorage();
  let s = loadSave(store);
  s.scrap = 500;
  s.upgrades = {
    damage: 3, fireRate: 0, range: 0, precision: 0,
    baseHp: 2, bounty: 0, supply: 1,
  };
  writeSave(s, store);

  // Simulate a page reload: fresh load from storage, new run.
  const reloaded = loadSave(store);
  const r = createRun("the-fork", reloaded);
  check("run inherits scrap wallet", r.scrap === 500);
  check("upgrades persist across reload",
    Math.abs(r.stats.gun.damage - TOWER_TYPES.gun.damage * 1.3) < 1e-9);
  check("maxBaseHp includes baseHp upgrade", r.maxBaseHp === 24);
  check("supply bonus carried", r.supplyBonus === 1);
  check("remainingSupply includes upgrade bonus",
    remainingSupply(r, "gun") === 9); // the-fork gun supply 8 + 1 upgrade

  // Same upgrades apply to every map.
  const r2 = createRun("serpentine", reloaded);
  check("upgrades affect all maps",
    Math.abs(r2.stats.gun.damage - TOWER_TYPES.gun.damage * 1.3) < 1e-9);
}

// --- M4: upgraded damage/bounty show up in battle ------------------------------
console.log("\nupgraded battle:");
{
  const saveUp = {
    scrap: 0,
    upgrades: { damage: 5 }, // ×1.5 → gun deals 12 instead of 8
    clearedMaps: [], lastMap: "the-fork", settings: {},
  };
  const r = createRun("the-fork", saveUp);
  const grid = makeGrid(r.map);
  const t = createTower("gun", 640, 330, Math.PI / 2);
  r.towers.push(t);

  const e = spawnEnemy(r, 0, "grunt", 0, 0);
  e.x = 640; e.y = 450; e.hp = e.maxHp = 30;
  grid.rebuild(r);

  fireTower(r, grid, t, Math.PI / 2);
  check("upgraded gun fires", r.projectiles.length === 1);
  for (let i = 0; i < 30 && r.projectiles.length > 0; i++) {
    updateProjectiles(r, 1 / 60, grid, i / 60);
  }
  check("upgraded damage applied (30−12)", e.hp === 18,
    `hp ${e.hp}`);

  // Bounty multiplier scales kill scrap.
  const r2 = createRun("the-fork", null);
  r2.bountyMult = 2;
  const e2 = spawnEnemy(r2, 0, "runner", 0, 0);
  damageEnemy(r2, e2, 999);
  check("bounty upgrade doubles kill scrap", r2.scrap === e2.def.bounty * 2,
    `scrap ${r2.scrap}`);
}

// --- M4: new maps are valid -----------------------------------------------------
console.log("\nM4 maps:");
for (const id of ["serpentine", "gauntlet"]) {
  const map2 = getMap(id);
  const terrain2 = makeTerrain(map2);
  check(`${id}: has buildable ground`, terrain2.buildableCount > 200);
  check(`${id}: at least two waves`, map2.waves.length >= 2);

  let wavesOk = true;
  for (const w of map2.waves) {
    for (const g of w.entries) {
      if (g.pathId < 0 || g.pathId >= map2.paths.length ||
          !ENEMY_TYPES[g.type] || g.count <= 0) wavesOk = false;
    }
  }
  check(`${id}: waves reference valid paths/enemies`, wavesOk);

  for (const p of map2.paths) {
    const path = buildPath(p.points);
    let inside = true;
    for (let d = 0; d <= path.total; d += 8) {
      const pos = path.posAt(d);
      if (!pointInTerrain(pos.x, pos.y, map2.terrain.walkable)) { inside = false; break; }
    }
    check(`${id}: path "${p.id}" stays inside walkable terrain`, inside);
    check(`${id}: path "${p.id}" ends at the right edge`,
      path.points[path.points.length - 1].x >= map2.size.w - 10);
  }
}

// --- M4: multi-wave progression ---------------------------------------------------
console.log("\nmulti-wave:");
{
  const r = createRun("gauntlet", null);
  check("gauntlet has 3 waves", r.map.waves.length === 3);
  startWave(r);
  check("wave 0 starts", r.waveIndex === 0 && r.phase === Phase.BATTLE);
  check("wave 0 is not final", !isFinalWave(r));
  check("wave 0 totals 32 enemies", r.wave.total === 32);
  endAttempt(r);

  nextWave(r);
  check("nextWave advances index", r.waveIndex === 1);
  startWave(r);
  check("wave 1 totals 50 enemies", r.wave.total === 50);
  endAttempt(r);

  nextWave(r);
  nextWave(r); // clamped at the final wave
  check("nextWave clamps at final", r.waveIndex === 2 && isFinalWave(r));
  startWave(r);
  check("wave 2 totals 42 enemies", r.wave.total === 42);
}

// --- M5: effects, sfx queue, settings ----------------------------------------
console.log("\nM5 effects & polish:");
{
  const {
    MAX_EFFECTS, emit, emitSparks, updateEffects, clearEffects, pushSfx,
    MAX_SFX,
  } = await import("../src/effects.js");

  // Cap: emissions past MAX_EFFECTS are dropped.
  const r = createRun("the-fork", null);
  for (let i = 0; i < MAX_EFFECTS + 50; i++) emit(r, "spark", 10, 10);
  check("effects capped at MAX_EFFECTS", r.effects.length === MAX_EFFECTS);

  // reduceEffects suppresses new emissions.
  r.reduceEffects = true;
  emit(r, "spark", 10, 10);
  check("reduceEffects suppresses emission", r.effects.length === MAX_EFFECTS);
  r.reduceEffects = false;

  // update recycles expired effects into the pool.
  updateEffects(r, 1);
  check("effects expire and pool", r.effects.length === 0 &&
    r.effectPool.length === MAX_EFFECTS);

  // sfx queue is capped.
  for (let i = 0; i < MAX_SFX + 10; i++) pushSfx(r, "shot");
  check("sfx queue capped", r.sfx.length === MAX_SFX);

  // clearEffects empties both queues.
  clearEffects(r);
  check("clearEffects empties effects + sfx", r.effects.length === 0 &&
    r.sfx.length === 0);

  // Firing emits a muzzle flash + shot sfx; killing emits a death pop.
  const rf = createRun("the-fork", null);
  const grid = makeGrid(rf.map);
  const t = createTower("gun", 640, 330, Math.PI / 2);
  rf.towers.push(t);
  const e = spawnEnemy(rf, 0, "grunt", 0, 0);
  e.x = 640; e.y = 430; e.hp = e.maxHp = 1; // one shot kills
  grid.rebuild(rf);
  fireTower(rf, grid, t, Math.PI / 2);
  check("fire emits muzzle flash",
    rf.effects.some((f) => f.kind === "muzzle"));
  check("fire queues shot sfx", rf.sfx.includes("shot"));
  for (let i = 0; i < 30 && rf.enemies.length > 0; i++) {
    updateProjectiles(rf, 1 / 60, grid, i / 60);
  }
  check("kill emits death pop",
    rf.effects.some((f) => f.kind === "death"));
  check("kill queues kill sfx", rf.sfx.includes("kill"));

  // Leak emits a pop + sfx.
  const rl = createRun("the-fork", null);
  const e2 = spawnEnemy(rl, 0, "runner", 999999, 0);
  updateEnemies(rl, 1 / 60, 0);
  check("leak emits pop + sfx",
    rl.effects.some((f) => f.kind === "leak") && rl.sfx.includes("leak"),
    `effects ${rl.effects.length} sfx ${rl.sfx}`);

  // endAttempt clears effects + sfx.
  startWave(rl);
  endAttempt(rl);
  check("endAttempt clears effects + sfx",
    rl.effects.length === 0 && rl.sfx.length === 0);
}

// --- M5: settings persistence --------------------------------------------------
{
  const { loadSave, writeSave } = await import("../src/save.js");
  const store = fakeStorage();
  let s = loadSave(store);
  check("default settings include reduceEffects",
    s.settings.reduceEffects === false);
  s.settings.speed = 2;
  s.settings.reduceEffects = true;
  s.settings.sound = false;
  writeSave(s, store);
  const s2 = loadSave(store);
  check("speed setting persists", s2.settings.speed === 2);
  check("reduceEffects setting persists", s2.settings.reduceEffects === true);
  check("sound setting persists", s2.settings.sound === false);
  const r = createRun("the-fork", s2);
  check("run picks up speed + reduceEffects",
    r.speed === 2 && r.reduceEffects === true);
}

// --- M5: sound engine (stubbed AudioContext) ------------------------------------
{
  const { createSound } = await import("../src/sound.js");
  let oscCount = 0;
  const param = () => ({
    setValueAtTime() {}, exponentialRampToValueAtTime() {},
  });
  globalThis.AudioContext = class {
    constructor() {
      this.state = "running";
      this.currentTime = 0;
      this.destination = {};
    }
    createOscillator() {
      oscCount++;
      return {
        type: "", frequency: param(),
        connect() {}, start() {}, stop() {},
      };
    }
    createGain() {
      return { gain: param(), connect() {} };
    }
  };

  const snd = createSound({ sound: true });
  snd.unlock();
  snd.play("shot");
  check("sound plays with stubbed context", oscCount === 1);
  snd.play("shot"); // throttled by gap
  check("same sound throttled", oscCount === 1);
  snd.play("hit"); // different name → plays
  check("other sounds not throttled", oscCount === 2);

  const muted = createSound({ sound: false });
  muted.unlock();
  muted.play("shot");
  check("muted engine plays nothing", oscCount === 2);

  const locked = createSound({});
  locked.play("shot"); // no unlock() → no context → no-op
  check("locked engine plays nothing", oscCount === 2);
  delete globalThis.AudioContext;
}

// --- summary ---------------------------------------------------------------

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");