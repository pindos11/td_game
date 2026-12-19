// Frame draw orchestration. Terrain is cached; debug overlay is optional.

import { renderTerrainToCanvas } from "./terrain-draw.js";
import { drawTowers, drawEnemies, drawProjectiles, drawEffects } from "./entity-draw.js";

// Terrain cache resolution is quantized to 0.25 device-px steps so small
// resizes don't trigger a re-render every event.
const PX_QUANTUM = 0.25;

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  let terrainCanvas = null;
  let terrainKey = "";

  function draw(run, camera, opts = {}) {
    const { debug = false } = opts;

    // Clear (letterbox bars).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // World space.
    camera.applyTo(ctx);

    // Terrain cache at device resolution (crisp at any window size/DPR).
    const pxPerWorld =
      Math.ceil(camera.scale * camera.dpr / PX_QUANTUM) * PX_QUANTUM;
    const key = `${run.map.id}:${pxPerWorld}`;
    if (key !== terrainKey) {
      terrainCanvas = renderTerrainToCanvas(run.map, pxPerWorld);
      terrainKey = key;
    }
    ctx.drawImage(terrainCanvas, 0, 0, run.map.size.w, run.map.size.h);

    // Entities: enemies under towers, projectiles + effects on top.
    drawEnemies(ctx, run);
    if (opts.visual) drawTowers(ctx, run, opts.visual);
    drawProjectiles(ctx, run);
    drawEffects(ctx, run);

    if (debug) drawDebugWorld(ctx, run);

    // Screen space (text).
    camera.applyScreenTo(ctx);
    if (debug) drawDebugScreen(ctx, run, opts);
  }

  return { draw };
}

function drawDebugWorld(ctx, run) {
  const { terrain, paths, map } = run;

  // Buildable cells.
  ctx.fillStyle = "rgba(80, 220, 120, 0.35)";
  for (let r = 0; r < terrain.rows; r++) {
    for (let c = 0; c < terrain.cols; c++) {
      if (terrain.buildable[r * terrain.cols + c]) {
        ctx.fillRect(c * terrain.cell + 6, r * terrain.cell + 6,
                     terrain.cell - 12, terrain.cell - 12);
      }
    }
  }

  // Path centerlines.
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffb454";
  for (const { path } of paths) {
    ctx.beginPath();
    ctx.moveTo(path.points[0].x, path.points[0].y);
    for (let i = 1; i < path.points.length; i++) {
      ctx.lineTo(path.points[i].x, path.points[i].y);
    }
    ctx.stroke();
  }

  // Playfield bounds.
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.strokeRect(0, 0, map.size.w, map.size.h);
}

function drawDebugScreen(ctx, run, opts) {
  if (!opts.debugText) return;
  ctx.font = "12px monospace";
  ctx.fillStyle = "#9fb3d1";
  const lines = opts.debugText.split("\n");
  lines.forEach((line, i) => ctx.fillText(line, 12, 60 + i * 15));
}