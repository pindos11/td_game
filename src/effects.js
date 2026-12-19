// Pooled, capped visual effects (muzzle flash, hit sparks, death pops,
// leak pops) + a capped sfx event queue the shell drains into WebAudio.
// Pure simulation support — no DOM access (smoke-testable in Node).
//
// Effects live on the run (`run.effects` live list, `run.effectPool` free
// list). The live list is hard-capped: when full, new emissions are dropped
// (cheap, and the oldest visuals are the least important). `run.sfx` is a
// queue of sound names; the shell (main.js) drains it each frame, so the
// sim never touches AudioContext directly.

export const MAX_EFFECTS = 240; // live particle cap
export const MAX_SFX = 24;      // sfx queue cap per frame

// Per-kind tuning: lifetime (s) and default size.
const KIND_DEF = {
  muzzle: { life: 0.09, size: 10 },
  spark:  { life: 0.22, size: 2 },
  death:  { life: 0.38, size: 14 },
  leak:   { life: 0.5,  size: 16 },
};

function makeFx() {
  return { kind: "", x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0, color: "#fff", size: 0 };
}

/** Queue a sound name for the shell to play (capped; sim stays DOM-free). */
export function pushSfx(run, name) {
  if (!run.sfx || run.sfx.length >= MAX_SFX) return;
  run.sfx.push(name);
}

/**
 * Emit one effect. Returns the effect or null (suppressed by
 * `run.reduceEffects` or the live cap). `opts`: { vx, vy, color, size }.
 */
export function emit(run, kind, x, y, opts = {}) {
  if (run.reduceEffects || run.effects.length >= MAX_EFFECTS) return null;
  const def = KIND_DEF[kind];
  if (!def) return null;
  const fx = run.effectPool.length > 0 ? run.effectPool.pop() : makeFx();
  fx.kind = kind;
  fx.x = x;
  fx.y = y;
  fx.vx = opts.vx ?? 0;
  fx.vy = opts.vy ?? 0;
  fx.t = 0;
  fx.life = def.life;
  fx.color = opts.color ?? "#ffd166";
  fx.size = opts.size ?? def.size;
  run.effects.push(fx);
  return fx;
}

/** Muzzle flash at the barrel tip, along `angle`. */
export function emitMuzzle(run, x, y, angle, color) {
  return emit(run, "muzzle", x, y, {
    vx: Math.cos(angle) * 30,
    vy: Math.sin(angle) * 30,
    color,
  });
}

/** A few radial hit sparks. */
export function emitSparks(run, x, y, color, count = 3) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 60 + Math.random() * 90;
    emit(run, "spark", x, y, {
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      color,
    });
  }
}

/** Death pop: expanding ring in the enemy's color + sparks. */
export function emitDeath(run, x, y, color) {
  emit(run, "death", x, y, { color });
  emitSparks(run, x, y, color, 4);
}

/** Leak pop: red ring where the enemy reached the base. */
export function emitLeak(run, x, y) {
  emit(run, "leak", x, y, { color: "#ff5566" });
}

/** Advance lifetimes; recycle expired effects to the pool. */
export function updateEffects(run, dt) {
  const fx = run.effects;
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    if (f.t >= f.life) {
      fx.splice(i, 1);
      run.effectPool.push(f);
      continue;
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    // Light drag so sparks settle instead of flying forever.
    const drag = 1 - 3 * dt;
    f.vx *= drag;
    f.vy *= drag;
  }
}

/** Drop all live effects (wave end / map switch). */
export function clearEffects(run) {
  for (const f of run.effects) run.effectPool.push(f);
  run.effects.length = 0;
  if (run.sfx) run.sfx.length = 0;
}