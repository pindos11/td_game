// Game phase state machine + run state construction.

import { getMap } from "./maps/index.js";
import { makeTerrain } from "./terrain.js";
import { buildPath } from "./paths.js";

export const Phase = {
  BUILD: "build",
  BATTLE: "battle",
  UPGRADE: "upgrade",
  MENU: "menu",
};

/** Construct all derived data for a map (terrain grid, paths). */
export function createRun(mapId) {
  const map = getMap(mapId);
  return {
    map,
    terrain: makeTerrain(map),
    paths: map.paths.map((p) => ({ id: p.id, path: buildPath(p.points) })),
    phase: Phase.BUILD,
    // Filled in later milestones:
    towers: [],
    enemies: [],
    projectiles: [],
    scrap: 0,
    baseHp: map.baseHp,
  };
}