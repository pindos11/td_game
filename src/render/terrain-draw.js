// Static terrain rendering, cached to an offscreen canvas at the current
// device resolution (re-rendered when the effective scale changes).
// Terrain is drawn as clean vectors: blocked background, walkable polygon
// fill, and an inner edge rim clipped to the walkable region.

const COLOR_BLOCKED = "#1b2130";
const COLOR_WALKABLE = "#46536e";
const COLOR_EDGE = "#66799c";

/**
 * @param {object} map        map data
 * @param {number} pxPerWorld device pixels per world unit (>= what the
 *                            screen shows, for crisp rendering)
 */
export function renderTerrainToCanvas(map, pxPerWorld) {
  const { w, h } = map.size;
  const polys = map.terrain.walkable;

  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.ceil(w * pxPerWorld));
  cv.height = Math.max(1, Math.ceil(h * pxPerWorld));
  const ctx = cv.getContext("2d");
  ctx.scale(pxPerWorld, pxPerWorld); // draw in world units from here on

  // Blocked background.
  ctx.fillStyle = COLOR_BLOCKED;
  ctx.fillRect(0, 0, w, h);

  // Walkable fill.
  ctx.fillStyle = COLOR_WALKABLE;
  tracePolys(ctx, polys);
  ctx.fill();

  // Inner edge rim: stroke boundaries, clipped to the walkable region so
  // the rim reads as the corridor wall without bleeding into blocked ground.
  ctx.save();
  tracePolys(ctx, polys);
  ctx.clip();
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = COLOR_EDGE;
  tracePolys(ctx, polys);
  ctx.stroke();
  ctx.restore();

  return cv;
}

function tracePolys(ctx, polys) {
  ctx.beginPath();
  for (const poly of polys) {
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
  }
}