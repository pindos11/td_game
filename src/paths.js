// Path arc-length parametrization.
// A path is a polyline; enemy position = distance along the polyline.
// This makes "first" targeting (furthest along path) and movement O(log n).

export function buildPath(points) {
  const pts = points.map(([x, y]) => ({ x, y }));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const total = cum[cum.length - 1];

  return {
    points: pts,
    cum,
    total,

    /** Position at arc-length distance `d`, written into `out`. */
    posAt(d, out = { x: 0, y: 0 }) {
      const clamped = d < 0 ? 0 : d > total ? total : d;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < clamped) i++;
      const segLen = cum[i] - cum[i - 1] || 1;
      const t = (clamped - cum[i - 1]) / segLen;
      out.x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t;
      out.y = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t;
      return out;
    },

    /** Unit heading (direction of travel) at arc-length distance `d`. */
    headingAt(d, out = { x: 1, y: 0 }) {
      const clamped = d < 0 ? 0 : d > total ? total : d;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < clamped) i++;
      const dx = pts[i].x - pts[i - 1].x;
      const dy = pts[i].y - pts[i - 1].y;
      const len = Math.hypot(dx, dy) || 1;
      out.x = dx / len;
      out.y = dy / len;
      return out;
    },
  };
}