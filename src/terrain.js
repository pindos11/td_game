// Terrain: walkable polygons + a hidden coarse buildability grid.
// The grid is an implementation detail for tower snapping/validation only —
// there is no visible grid and enemies never use it.

const CELL = 20;          // grid cell size (world units)
const TOWER_RADIUS = 22;  // tower footprint radius
const EDGE_MARGIN = 6;    // extra clearance required from walkable edges

/** Even-odd ray casting point-in-polygon. */
export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) &&
        x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** True if (x, y) is inside any walkable polygon. */
export function pointInTerrain(x, y, polys) {
  for (let i = 0; i < polys.length; i++) {
    if (pointInPolygon(x, y, polys[i])) return true;
  }
  return false;
}

function distSqToSegmentSq(px, py, ax, ay, bx, by) {
  const abx = bx - ax, aby = by - ay;
  const apx = px - ax, apy = py - ay;
  const abSq = abx * abx + aby * aby;
  let t = abSq > 0 ? (apx * abx + apy * aby) / abSq : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  return dx * dx + dy * dy;
}

/** Precompute a flat segment list from polygons (for distance queries). */
function flattenSegments(polys) {
  const segs = [];
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      segs.push(poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
    }
  }
  return segs;
}

function distSqToTerrain(x, y, segs) {
  let best = Infinity;
  for (let i = 0; i < segs.length; i += 4) {
    const d = distSqToSegmentSq(x, y, segs[i], segs[i + 1], segs[i + 2], segs[i + 3]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Build terrain info for a map:
 * - coarse buildability grid (cell center in blocked terrain AND far enough
 *   from walkable edges)
 * - O(1) buildable lookup by world coordinates
 */
export function makeTerrain(map) {
  const { w, h } = map.size;
  const polys = map.terrain.walkable;
  const cols = Math.ceil(w / CELL);
  const rows = Math.ceil(h / CELL);
  const buildable = new Uint8Array(cols * rows);
  const segs = flattenSegments(polys);
  const minDistSq = (TOWER_RADIUS + EDGE_MARGIN) * (TOWER_RADIUS + EDGE_MARGIN);

  let buildableCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * CELL;
      const cy = (r + 0.5) * CELL;
      let ok = !pointInTerrain(cx, cy, polys);
      if (ok && distSqToTerrain(cx, cy, segs) < minDistSq) ok = false;
      buildable[r * cols + c] = ok ? 1 : 0;
      if (ok) buildableCount++;
    }
  }

  return {
    cell: CELL,
    cols,
    rows,
    buildable,
    buildableCount,
    towerRadius: TOWER_RADIUS,

    /** Is world position (x, y) a legal tower spot? */
    isBuildableAt(x, y) {
      const c = Math.floor(x / CELL);
      const r = Math.floor(y / CELL);
      if (c < 0 || r < 0 || c >= cols || r >= rows) return false;
      return buildable[r * cols + c] === 1;
    },

    /** Center of grid cell (c, r) in world coordinates. */
    cellCenter(c, r) {
      return { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL };
    },

    /** Nearest buildable cell center to world position, or null. */
    nearestBuildable(x, y, maxRadiusCells = 4) {
      const c0 = Math.floor(x / CELL);
      const r0 = Math.floor(y / CELL);
      let best = null;
      let bestD = Infinity;
      for (let dr = -maxRadiusCells; dr <= maxRadiusCells; dr++) {
        for (let dc = -maxRadiusCells; dc <= maxRadiusCells; dc++) {
          const c = c0 + dc, r = r0 + dr;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          if (buildable[r * cols + c] !== 1) continue;
          const p = this.cellCenter(c, r);
          const d = (p.x - x) ** 2 + (p.y - y) ** 2;
          if (d < bestD) { bestD = d; best = p; }
        }
      }
      return best;
    },
  };
}