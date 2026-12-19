import { theFork } from "./the-fork.js";

// Map registry. Add new maps here as they land (M4).
const MAPS = {
  "the-fork": theFork,
};

export const MAP_IDS = Object.keys(MAPS);

export function getMap(id) {
  const map = MAPS[id];
  if (!map) throw new Error(`Unknown map: ${id}`);
  return map;
}