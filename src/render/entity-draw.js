// Tower, ghost, enemy & projectile rendering. Enemies are batched by type
// color (one fillStyle + one path per type); projectiles are short lines.

import { TOWER_TYPES, TOWER_RADIUS, deg2rad } from "../towers.js";
import { ENEMY_TYPES, isSlowed } from "../enemies.js";

const TAU = Math.PI * 2;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Draw all towers plus the placement ghost / rotation preview. */
export function drawTowers(ctx, run, visual) {
  for (const t of run.towers) {
    const selected = t === visual.rotatingTower || t === visual.menuTower;
    drawTower(ctx, run, t, selected);
  }
  if (visual.ghost && visual.heldType) drawGhost(ctx, run, visual);
}

function drawTower(ctx, run, t, selected) {
  // Resolved stats reflect purchased upgrades; fall back to base defs.
  const def = (run.stats && run.stats[t.type]) || TOWER_TYPES[t.type];

  if (selected) {
    drawWedge(ctx, t.x, t.y, t.angle, def.range,
              deg2rad(def.arcDeg), deg2rad(def.precisionDeg), def.color);
  }

  // Body.
  ctx.beginPath();
  ctx.arc(t.x, t.y, TOWER_RADIUS, 0, TAU);
  ctx.fillStyle = "#222b40";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = def.color;
  ctx.stroke();

  // Barrel along facing.
  const c = Math.cos(t.angle), s = Math.sin(t.angle);
  ctx.beginPath();
  ctx.moveTo(t.x + c * 6, t.y + s * 6);
  ctx.lineTo(t.x + c * (TOWER_RADIUS + 8), t.y + s * (TOWER_RADIUS + 8));
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.strokeStyle = def.color;
  ctx.stroke();

  // Core dot.
  ctx.beginPath();
  ctx.arc(t.x, t.y, 5, 0, TAU);
  ctx.fillStyle = def.color;
  ctx.fill();
}

/** Enemies: batched circles by type, slow rings, thin HP bars. */
export function drawEnemies(ctx, run) {
  const now = run.wave ? run.wave.time : 0;

  for (const type in ENEMY_TYPES) {
    const def = ENEMY_TYPES[type];
    ctx.beginPath();
    let any = false;
    for (const e of run.enemies) {
      if (!e.alive || e.type !== type) continue;
      ctx.moveTo(e.x + def.radius, e.y);
      ctx.arc(e.x, e.y, def.radius, 0, TAU);
      any = true;
    }
    if (!any) continue;
    ctx.fillStyle = def.color;
    ctx.fill();
  }

  // Slow rings + HP bars (only for damaged/slowed enemies).
  for (const e of run.enemies) {
    if (!e.alive) continue;
    if (isSlowed(e, now)) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.def.radius + 3, 0, TAU);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(127, 227, 255, 0.9)";
      ctx.stroke();
    }
    if (e.hp < e.maxHp) {
      const w = e.def.radius * 2;
      const frac = Math.max(0, e.hp / e.maxHp);
      const bx = e.x - e.def.radius;
      const by = e.y - e.def.radius - 6;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(bx, by, w, 3);
      ctx.fillStyle = frac > 0.4 ? "#6ee07f" : "#ff5566";
      ctx.fillRect(bx, by, w * frac, 3);
    }
  }
}

const PROJ_COLORS = {
  gun: "#7fb3ff", mortar: "#ffb454", frost: "#7fe3ff", tesla: "#c99bff",
};

/** Pooled effects (effects.js): flashes, sparks, rings. Alpha-faded. */
export function drawEffects(ctx, run) {
  for (const f of run.effects) {
    const k = 1 - f.t / f.life; // 1 → 0 over lifetime
    switch (f.kind) {
      case "muzzle": {
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.6 + 0.4 * k), 0, TAU);
        ctx.fillStyle = f.color;
        ctx.fill();
        break;
      }
      case "spark": {
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(f.x - f.vx * 0.03, f.y - f.vy * 0.03);
        ctx.lineWidth = f.size;
        ctx.lineCap = "round";
        ctx.strokeStyle = f.color;
        ctx.stroke();
        break;
      }
      case "death":
      case "leak": {
        // Expanding ring.
        const grow = f.kind === "death" ? 1.6 : 2.2;
        ctx.globalAlpha = k * 0.9;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (0.4 + grow * (f.t / f.life)), 0, TAU);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = f.color;
        ctx.stroke();
        break;
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** Projectiles: short tracer lines along travel direction. */
export function drawProjectiles(ctx, run) {
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (const p of run.projectiles) {
    if (!p.alive) continue;
    const len = p.kind === "mortar" ? 5 : 10;
    const c = Math.cos(p.angle), s = Math.sin(p.angle);
    ctx.beginPath();
    ctx.moveTo(p.x - c * len, p.y - s * len);
    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = PROJ_COLORS[p.kind] ?? "#fff";
    ctx.stroke();
  }
}

function drawGhost(ctx, run, visual) {
  const def = (run.stats && run.stats[visual.heldType]) ||
    TOWER_TYPES[visual.heldType];
  const { x, y, valid, angle } = visual.ghost;
  const color = valid ? def.color : "#ff5566";

  drawWedge(ctx, x, y, angle ?? 0, def.range,
            deg2rad(def.arcDeg), deg2rad(def.precisionDeg), color);

  // Translucent body.
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.arc(x, y, TOWER_RADIUS, 0, TAU);
  ctx.fillStyle = valid ? "#222b40" : "#3a1d24";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Range circle + engagement arc + precision band. */
export function drawWedge(ctx, x, y, angle, range, arcRad, precisionRad, color) {
  // Range circle.
  ctx.beginPath();
  ctx.arc(x, y, range, 0, TAU);
  ctx.fillStyle = rgba(color, 0.05);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = rgba(color, 0.35);
  ctx.stroke();

  if (arcRad >= TAU - 0.01) {
    // Omnidirectional: fill the whole disc.
    ctx.beginPath();
    ctx.arc(x, y, range, 0, TAU);
    ctx.fillStyle = rgba(color, 0.12);
    ctx.fill();
    return;
  }

  const a0 = angle - arcRad / 2;
  const a1 = angle + arcRad / 2;

  // Engagement arc.
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, range, a0, a1);
  ctx.closePath();
  ctx.fillStyle = rgba(color, 0.14);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(color, 0.5);
  ctx.stroke();

  // Precision band (inner, brighter).
  if (precisionRad > 0.005) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, range, angle - precisionRad / 2, angle + precisionRad / 2);
    ctx.closePath();
    ctx.fillStyle = rgba(color, 0.16);
    ctx.fill();
  }
}