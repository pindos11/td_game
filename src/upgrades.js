// Upgrade definitions + cost curves (pure data). Effects are applied by
// economy.js into a resolved-stats table once per map load (tech doc §7).

export const UPGRADE_ORDER = [
  "damage", "fireRate", "range", "precision", "baseHp", "bounty", "supply",
];

export const UPGRADES = {
  damage: {
    name: "Damage",
    maxLevel: 6,
    baseCost: 60,
    growth: 1.7,
    effect: (lvl) => `+${lvl * 10}% tower damage`,
  },
  fireRate: {
    name: "Fire Rate",
    maxLevel: 6,
    baseCost: 60,
    growth: 1.7,
    effect: (lvl) => `+${lvl * 6}% tower fire rate`,
  },
  range: {
    name: "Range",
    maxLevel: 5,
    baseCost: 50,
    growth: 1.6,
    effect: (lvl) => `+${lvl * 5}% tower range`,
  },
  precision: {
    name: "Precision",
    maxLevel: 5,
    baseCost: 40,
    growth: 1.6,
    effect: (lvl) => `-${Math.round((1 - 1 / (1 + lvl * 0.1)) * 100)}% aim deviation`,
  },
  baseHp: {
    name: "Base HP",
    maxLevel: 5,
    baseCost: 45,
    growth: 1.6,
    effect: (lvl) => `+${lvl * 2} base HP`,
  },
  bounty: {
    name: "Bounty",
    maxLevel: 5,
    baseCost: 50,
    growth: 1.6,
    effect: (lvl) => `+${lvl * 10}% scrap per kill`,
  },
  supply: {
    name: "Supply",
    maxLevel: 4,
    baseCost: 80,
    growth: 1.8,
    effect: (lvl) => `+${lvl} tower of each type`,
  },
};

/** Cost to buy the *next* level (level = current level, 0-based). */
export function upgradeCost(id, level) {
  const def = UPGRADES[id];
  if (!def) throw new Error(`Unknown upgrade: ${id}`);
  return Math.round(def.baseCost * Math.pow(def.growth, level));
}

export function isMaxed(id, level) {
  return level >= UPGRADES[id].maxLevel;
}