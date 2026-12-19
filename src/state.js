// Game phase state machine + run state construction.

import { getMap } from "./maps/index.js";
import { makeTerrain } from "./terrain.js";
import { buildPath } from "./paths.js";
import { resolveEconomy } from "./economy.js";

export const Phase = {
  BUILD: "build",
  BATTLE: "battle",
  UPGRADE: "upgrade",
  MENU: "menu",
  WIN: "win",
  LOSE: "lose",
};

/**
 * (Re)initialize a run object in place for `mapId`, applying the save's
 * upgrade table into a resolved-stats table (economy). In-place mutation
 * keeps references held by input/renderer valid across map switches.
 */
export function initRun(run, mapId, save = null) {
  const econ = resolveEconomy(save ? save.upgrades : null);
  run.map = getMap(mapId);
  run.terrain = makeTerrain(run.map);
  run.paths = run.map.paths.map((p) => ({ id: p.id, path: buildPath(p.points) }));
  run.phase = Phase.BUILD;
  run.towers = [];
  // Battle sim: live entities + object pools + wave state.
  run.enemies = [];
  run.enemyPool = [];
  run.projectiles = [];
  run.projectilePool = [];
  run.wave = null; // active wave schedule (battle.js), null outside battle
  run.waveIndex = 0;
  // Polish (M5): pooled effects + sfx event queue + battle speed.
  run.effects = [];
  run.effectPool = [];
  run.sfx = [];
  run.speed = save && save.settings && save.settings.speed === 2 ? 2 : 1;
  run.reduceEffects = !!(save && save.settings && save.settings.reduceEffects);
  // Meta / economy (M4).
  run.save = save;
  run.stats = econ.stats;
  run.bountyMult = econ.bountyMult;
  run.baseHpBonus = econ.baseHpBonus;
  run.supplyBonus = econ.supplyBonus;
  run.maxBaseHp = run.map.baseHp + run.baseHpBonus;
  run.scrap = save ? save.scrap : 0;
  run.kills = 0;
  run.leaked = 0;
  run.spawned = 0;
  run.baseHp = run.maxBaseHp;
  return run;
}

/** Construct all derived data for a map (terrain grid, paths, economy). */
export function createRun(mapId, save = null) {
  return initRun({}, mapId, save);
}

/** Persist the current scrap wallet back into the save blob. */
export function syncScrap(run) {
  if (run.save) run.save.scrap = run.scrap;
}