// Static camera: fits the world rect into the viewport with letterboxing.

export class Camera {
  constructor(worldW, worldH) {
    this.worldW = worldW;
    this.worldH = worldH;
    this.viewW = 1;
    this.viewH = 1;
    this.dpr = 1;
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
  }

  /** viewW/viewH in CSS pixels; dpr = devicePixelRatio. */
  resize(viewW, viewH, dpr) {
    this.viewW = viewW;
    this.viewH = viewH;
    this.dpr = dpr;
    this.scale = Math.min(viewW / this.worldW, viewH / this.worldH);
    this.ox = (viewW - this.worldW * this.scale) / 2;
    this.oy = (viewH - this.worldH * this.scale) / 2;
  }

  /** Set the canvas transform so subsequent draws are in world units. */
  applyTo(ctx) {
    const s = this.dpr * this.scale;
    ctx.setTransform(s, 0, 0, s, this.dpr * this.ox, this.dpr * this.oy);
  }

  /** Set transform for screen-space (CSS pixel) drawing. */
  applyScreenTo(ctx) {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  screenToWorld(sx, sy) {
    return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale };
  }

  worldToScreen(wx, wy) {
    return { x: wx * this.scale + this.ox, y: wy * this.scale + this.oy };
  }
}