// Scrap + upgrade effects. Resolves the upgrade table into a per-type
// stats table ONCE per map load (tech doc §7) — the hot loop never looks
// at upgrade levels. Pure module — no DOM access.

import { TOWER_TYPES, TOWER_ORDER } from "./towers.js";

/**
 * Resolve upgrade levels into multipliers/bonuses.
 * Returns { stats: {type: def...}, bountyMult, baseHpBonus, supplyBonus }.
 * `stats[type]` is a full tower def copy with damage/cooldown/range/
 * precisionDeg modified; everything else (arc, splash, slow, chain...) is
 * unchanged in v1.
 */
export function resolveEconomy(upgrades) {
  upgrades = upgrades ?? {};
  const dmg = 1 + 0.10 * (upgrades.damage ?? 0);
  const rate = 1 + 0.06 * (upgrades.fireRate ?? 0);
  const rng = 1 + 0.05 * (upgrades.range ?? 0);
  const prec = 1 / (1 + 0.10 * (upgrades.precision ?? 0));

  const stats = {};
  for (const type of TOWER_ORDER) {
    const def = TOWER_TYPES[type];
    stats[type] = {
      ...def,
      damage: def.damage * dmg,
      cooldown: def.cooldown / rate,
      range: def.range * rng,
      precisionDeg: def.precisionDeg * prec,
    };
  }

  return {
    stats,
    bountyMult: 1 + 0.10 * (upgrades.bounty ?? 0),
    baseHpBonus: 2 * (upgrades.baseHp ?? 0),
    supplyBonus: upgrades.supply ?? 0,
  };
}

/** Scrap awarded for killing an enemy of the given def. */
export function bountyFor(def, bountyMult) {
  return Math.max(1, Math.round(def.bounty * bountyMult));
}