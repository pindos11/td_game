// Registry of playable maps. Add new maps here as they land (M4).

import { theFork } from "./the-fork.js";
import { serpentine } from "./serpentine.js";
import { gauntlet } from "./gauntlet.js";

export const MAPS = {
  "the-fork": theFork,
  serpentine,
  gauntlet,
};

export const MAP_IDS = Object.keys(MAPS);

export function getMap(id) {
  const map = MAPS[id];
  if (!map) throw new Error(`Unknown map: ${id}`);
  return map;
}