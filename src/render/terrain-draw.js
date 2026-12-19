// Static terrain rendering, cached to an offscreen canvas.
// Rendered at buildability-grid resolution then smoothed on upscale, which
// gives clean union edges without worrying about polygon seams/overlaps.

import { pointInTerrain } from "../terrain.js";

const COLOR_BLOCKED = "#1b2130";
const COLOR_WALKABLE = "#46536e";

export function renderTerrainToCanvas(run) {
  const { map, terrain } = run;
  const { w, h } = map.size;

  // Small canvas: one pixel per grid cell, walkable test per cell center.
  const small = document.createElement("canvas");
  small.width = terrain.cols;
  small.height = terrain.rows;
  const sctx = small.getContext("2d");
  const img = sctx.createImageData(terrain.cols, terrain.rows);
  const data = img.data;

  // Parse colors once.
  const blocked = hexToRgb(COLOR_BLOCKED);
  const walkable = hexToRgb(COLOR_WALKABLE);

  for (let r = 0; r < terrain.rows; r++) {
    for (let c = 0; c < terrain.cols; c++) {
      const i = (r * terrain.cols + c) * 4;
      // Use the same center test as buildability, but walkable = inside
      // terrain (regardless of edge margin).
      const cx = (c + 0.5) * terrain.cell;
      const cy = (r + 0.5) * terrain.cell;
      const inside = pointInTerrainCached(run, cx, cy);
      const col = inside ? walkable : blocked;
      data[i] = col.r;
      data[i + 1] = col.g;
      data[i + 2] = col.b;
      data[i + 3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);

  // Upscale to world resolution with smoothing for soft edges.
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, terrain.cols, terrain.rows, 0, 0, w, h);

  return cv;
}

function pointInTerrainCached(run, x, y) {
  return pointInTerrain(x, y, run.map.terrain.walkable);
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}