// Boot, canvas setup, fixed-timestep main loop, debug overlay.

import { Camera } from "./camera.js";
import { createRun, Phase } from "./state.js";
import { createRenderer } from "./render/renderer.js";
import { createInput } from "./input.js";
import { pointInTerrain } from "./terrain.js";

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.25; // clamp to avoid spiral of death after tab switch

const canvas = document.getElementById("game");
const hudMapName = document.getElementById("map-name");
const hudPhase = document.getElementById("phase-name");
const debugPanel = document.getElementById("debug-panel");

const debug = location.hash.includes("debug");
debugPanel.hidden = !debug;

const run = createRun("the-fork");
const camera = new Camera(run.map.size.w, run.map.size.h);
const renderer = createRenderer(canvas);
const input = createInput(run, camera);

// --- sizing ---------------------------------------------------------------

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  camera.resize(w, h, dpr);
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", resize);
resize();

// --- debug: tap probe -----------------------------------------------------

let tapInfo = "";
canvas.addEventListener("pointerdown", (e) => {
  if (!debug) return;
  const p = camera.screenToWorld(e.clientX, e.clientY);
  const inside = pointInTerrainLocal(p.x, p.y);
  tapInfo =
    `tap: (${p.x.toFixed(0)}, ${p.y.toFixed(0)})\n` +
    `walkable: ${inside}\n` +
    `buildable: ${run.terrain.isBuildableAt(p.x, p.y)}`;
});

function pointInTerrainLocal(x, y) {
  return pointInTerrain(x, y, run.map.terrain.walkable);
}

// --- simulation -----------------------------------------------------------

function update(_run, _dt) {
  // M1: nothing simulates yet (BUILD phase, no entities).
  // M3 fills this in: spawns → movement → towers → projectiles → hits.
}

// --- main loop ------------------------------------------------------------

let last = performance.now();
let acc = 0;
let fps = 0;
let fpsFrames = 0;
let fpsTime = 0;

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > MAX_FRAME_DT) dt = MAX_FRAME_DT;
  acc += dt;
  while (acc >= FIXED_DT) {
    update(run, FIXED_DT);
    acc -= FIXED_DT;
  }

  fpsFrames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    fps = Math.round(fpsFrames / fpsTime);
    fpsFrames = 0;
    fpsTime = 0;
  }

  renderer.draw(run, camera, {
    debug,
    visual: input.getVisual(),
    debugText: debug
      ? [
          `fps: ${fps}`,
          `map: ${run.map.id}  phase: ${run.phase}`,
          `grid: ${run.terrain.cols}x${run.terrain.rows} ` +
            `(${run.terrain.buildableCount} buildable cells)`,
          `paths: ${run.paths.length}  waves: ${run.map.waves.length}`,
          `towers: ${run.towers.length}  mode: ${input.getVisual().mode}`,
          tapInfo,
        ].join("\n")
      : "",
  });

  if (debug) {
    debugPanel.textContent =
      `fps ${fps} | grid ${run.terrain.cols}x${run.terrain.rows} | ` +
      `buildable ${run.terrain.buildableCount} | ` +
      `towers ${run.towers.length}\n` + tapInfo;
  }

  requestAnimationFrame(frame);
}

// --- HUD ------------------------------------------------------------------

hudMapName.textContent = run.map.name;
hudPhase.textContent = Phase.BUILD;

requestAnimationFrame(frame);