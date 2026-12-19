// Tower & ghost rendering: bodies, facing, range/arc/precision wedges.

import { TOWER_TYPES, TOWER_RADIUS, deg2rad } from "../towers.js";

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
    drawTower(ctx, t, selected);
  }
  if (visual.ghost && visual.heldType) drawGhost(ctx, visual);
}

function drawTower(ctx, t, selected) {
  const def = TOWER_TYPES[t.type];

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

function drawGhost(ctx, visual) {
  const def = TOWER_TYPES[visual.heldType];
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