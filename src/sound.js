// WebAudio blips: tiny oscillator envelopes, no assets. No DOM access at
// import time — the AudioContext is created lazily on `unlock()` (first
// user gesture), so this module is safe to import in Node tests.
//
// The sim never calls play() directly: battle code queues names onto
// `run.sfx` (effects.js) and the shell drains the queue once per frame.

// Per-sound envelope + throttle (min seconds between plays of one name).
const DEFS = {
  shot:  { type: "square",   f0: 340, f1: 180, dur: 0.05, vol: 0.04, gap: 0.05 },
  hit:   { type: "triangle", f0: 620, f1: 470, dur: 0.04, vol: 0.04, gap: 0.05 },
  kill:  { type: "square",   f0: 500, f1: 110, dur: 0.12, vol: 0.045, gap: 0.07 },
  leak:  { type: "sawtooth", f0: 140, f1: 60,  dur: 0.3,  vol: 0.06, gap: 0.25 },
  wave:  { type: "square",   f0: 220, f1: 440, dur: 0.18, vol: 0.05, gap: 0.3 },
  win:   { type: "triangle", f0: 440, f1: 880, dur: 0.35, vol: 0.06, gap: 0.5 },
  lose:  { type: "sawtooth", f0: 220, f1: 55,  dur: 0.5,  vol: 0.06, gap: 0.5 },
  ui:    { type: "triangle", f0: 700, f1: 700, dur: 0.03, vol: 0.035, gap: 0.06 },
};

/**
 * Create the sound engine. `settings.sound` defaults to true.
 * Returns { unlock, play, setEnabled, isEnabled }.
 */
export function createSound(settings = {}) {
  let ctx = null;
  let enabled = settings.sound !== false;
  const lastAt = {}; // name → ctx.currentTime of last play (throttle)

  /** Create/resume the context. Call from a user-gesture handler. */
  function unlock() {
    if (!ctx) {
      const AC = typeof AudioContext !== "undefined" ? AudioContext :
        typeof webkitAudioContext !== "undefined" ? webkitAudioContext : null;
      if (!AC) return;
      try {
        ctx = new AC();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === "suspended" && ctx.resume) {
      ctx.resume().catch(() => {});
    }
  }

  function setEnabled(v) {
    enabled = !!v;
  }

  function isEnabled() {
    return enabled;
  }

  /** Play a named blip. Silently no-ops when muted/locked/throttled. */
  function play(name) {
    if (!enabled || !ctx || ctx.state !== "running") return;
    const d = DEFS[name];
    if (!d) return;
    const now = ctx.currentTime;
    if (lastAt[name] !== undefined && now - lastAt[name] < d.gap) return;
    lastAt[name] = now;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = d.type;
      osc.frequency.setValueAtTime(d.f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, d.f1), now + d.dur);
      gain.gain.setValueAtTime(d.vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + d.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + d.dur + 0.02);
    } catch {
      // Audio is best-effort; never break the game over a blip.
    }
  }

  return { unlock, play, setEnabled, isEnabled };
}