// Playability check for all maps: a supply-respecting tower layout must be
// able to win every wave. Lane jitter uses Math.random(), so exact kill
// counts vary; the win/lose outcome is what we assert.

import { createRun, Phase } from "../src/state.js";
import { startWave, updateBattle, endAttempt, nextWave } from "../src/battle.js";
import { makeTerrain } from "../src/terrain.js";
import { createTower } from "../src/towers.js";

let failures = 0;
function check(name, cond, extra = "") {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.log(`  FAIL  ${name} ${extra}`); }
}

for (const mapId of ["the-fork", "serpentine", "gauntlet"]) {
  const run = createRun(mapId, null);
  const terrain = makeTerrain(run.map);
  // Respect the map's supply table: guns first, then a mixed composition.
  const budget = { ...run.map.supply };
  const order = ["gun", "gun", "gun", "gun", "gun", "gun", "gun", "gun",
    "tesla", "tesla", "tesla", "tesla", "mortar", "mortar", "mortar"];
  let placed = 0;
  for (const p of run.paths) {
    const path = p.path;
    for (let f = 0.15; f <= 0.9; f += 0.1) {
      const pos = path.posAt(path.total * f);
      outer:
      for (const type of order) {
        if ((budget[type] ?? 0) <= 0) continue;
        for (let r = type === "mortar" ? 100 : 40; r <= 140; r += 20) {
          for (let a = 0; a < 12; a++) {
            const x = pos.x + Math.cos((a / 12) * 2 * Math.PI) * r;
            const y = pos.y + Math.sin((a / 12) * 2 * Math.PI) * r;
            if (terrain.isBuildableAt(x, y) &&
                !run.towers.some((t) => (t.x - x) ** 2 + (t.y - y) ** 2 < 50 * 50)) {
              run.towers.push(createTower(type, x, y, Math.atan2(pos.y - y, pos.x - x)));
              budget[type]--;
              placed++;
              break outer;
            }
          }
        }
      }
    }
  }
  const counts = {};
  for (const t of run.towers) counts[t.type] = (counts[t.type] ?? 0) + 1;
  const supplyOk = Object.entries(counts)
    .every(([type, n]) => n <= (run.map.supply[type] ?? 0));
  check(`${mapId}: ${placed} towers fit within map supply`, supplyOk,
    JSON.stringify(counts));
  for (let w = 0; w < run.map.waves.length; w++) {
    startWave(run);
    let t = 0;
    while (run.phase === Phase.BATTLE && t < 900) {
      updateBattle(run, 1 / 60);
      t += 1 / 60;
    }
    check(`${mapId}: wave ${w} is winnable`, run.phase === Phase.WIN,
      `phase=${run.phase} hp=${run.baseHp} leaked=${run.leaked}`);
    if (run.phase !== Phase.WIN) break;
    endAttempt(run);
    if (w < run.map.waves.length - 1) nextWave(run);
  }
}

if (failures) {
  console.error(`\n${failures} playability check(s) failed.`);
  process.exit(1);
}
console.log("\nAll playability checks passed.");