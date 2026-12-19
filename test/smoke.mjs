// M1 smoke test: map data, terrain buildability, path parametrization.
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
  makeGrid, setSeed,
} from "../src/battle.js";
import {
  ENEMY_TYPES, spawnEnemy, damageEnemy, applySlow, isSlowed,
  updateEnemies,
} from "../src/enemies.js";
import { spawnProjectile, updateProjectiles } from "../src/projectiles.js";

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
check("wave 0 totals 140 enemies", bRun.wave.total === 140);

tick(bRun, 1.0);
// runner @0.2s → 6 spawns, grunt @0.3s → 4 spawns (±1 for float drift).
check("spawn scheduler on pace after 1s",
  bRun.spawned >= 9 && bRun.spawned <= 11, `got ${bRun.spawned}`);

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

// --- summary ---------------------------------------------------------------

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");