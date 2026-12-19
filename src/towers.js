// Tower definitions, placement rules, and supply tracking.

export const TOWER_RADIUS = 22;
const OVERLAP_GAP = 4; // extra clearance between tower footprints

/**
 * Tower roster (v1). All types unlocked; limited by per-map supply.
 *  range/arc/precision per design doc 02 §3.3; combat fields are consumed
 *  by M3 (battle sim).
 */
export const TOWER_TYPES = {
  gun: {
    name: "Gun", color: "#7fb3ff",
    range: 220, arcDeg: 90, precisionDeg: 10,
    cooldown: 1 / 3, damage: 8,
    desc: "Reliable single-target DPS",
  },
  mortar: {
    name: "Mortar", color: "#ffb454",
    range: 320, arcDeg: 60, precisionDeg: 6,
    cooldown: 3, damage: 40, splash: 60, minRange: 80,
    desc: "Slow, heavy splash damage",
  },
  frost: {
    name: "Frost", color: "#7fe3ff",
    range: 180, arcDeg: 120, precisionDeg: 14,
    cooldown: 1, damage: 3, slow: 0.5, slowTime: 2,
    desc: "Slows enemies in its cone",
  },
  tesla: {
    name: "Tesla", color: "#c99bff",
    range: 150, arcDeg: 360, precisionDeg: 0,
    cooldown: 2 / 3, damage: 6, chain: 3,
    desc: "Omnidirectional chain lightning",
  },
  flamer: {
    name: "Flamer", color: "#ff8a5c",
    range: 130, arcDeg: 60, precisionDeg: 20,
    cooldown: 1 / 8, damage: 2,
    desc: "Rapid cone burn",
  },
  railgun: {
    name: "Railgun", color: "#b8ff7f",
    range: 450, arcDeg: 30, precisionDeg: 3,
    cooldown: 4, damage: 60, pierce: true,
    desc: "Piercing long-range shot",
  },
};

export const TOWER_ORDER = ["gun", "mortar", "frost", "tesla", "flamer", "railgun"];

let nextId = 1;

export function createTower(type, x, y, angle) {
  return { id: nextId++, type, x, y, angle, cooldown: 0 };
}

/** Legal tower spot? Buildable terrain + no overlap with other towers. */
export function canPlaceAt(run, x, y, ignoreId = null) {
  if (!run.terrain.isBuildableAt(x, y)) return false;
  const minDist = TOWER_RADIUS * 2 + OVERLAP_GAP;
  for (const t of run.towers) {
    if (t.id === ignoreId) continue;
    const dx = t.x - x, dy = t.y - y;
    if (dx * dx + dy * dy < minDist * minDist) return false;
  }
  return true;
}

export function remainingSupply(run, type) {
  const total = (run.map.supply[type] ?? 0) + (run.supplyBonus ?? 0);
  let used = 0;
  for (const t of run.towers) if (t.type === type) used++;
  return total - used;
}

/** Sensible default facing: point at the nearest point on any path. */
export function defaultFacing(run, x, y) {
  let bx = 0, by = 0, bestD = Infinity;
  const p = { x: 0, y: 0 };
  for (const { path } of run.paths) {
    for (let d = 0; d <= path.total; d += 20) {
      path.posAt(d, p);
      const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (dd < bestD) { bestD = dd; bx = p.x; by = p.y; }
    }
  }
  if (bestD === Infinity) return 0;
  return Math.atan2(by - y, bx - x);
}

/** Shortest signed difference from angle a to angle b, in (-PI, PI]. */
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export const deg2rad = (d) => (d * Math.PI) / 180;