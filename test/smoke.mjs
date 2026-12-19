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

// --- summary ---------------------------------------------------------------

if (failures) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");