// Boot, canvas setup, fixed-timestep main loop, debug overlay.

import { Camera } from "./camera.js";
import { createRun, Phase } from "./state.js";
import { createRenderer } from "./render/renderer.js";
import { createInput } from "./input.js";
import { pointInTerrain } from "./terrain.js";
import { startWave, endAttempt, updateBattle } from "./battle.js";

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.25; // clamp to avoid spiral of death after tab switch

const canvas = document.getElementById("game");
const hudMapName = document.getElementById("map-name");
const hudPhase = document.getElementById("phase-name");
const hudScrap = document.getElementById("scrap");
const hudBaseHp = document.getElementById("base-hp");
const waveBtn = document.getElementById("btn-wave");
const endOverlay = document.getElementById("end-overlay");
const endTitle = document.getElementById("end-title");
const endSub = document.getElementById("end-sub");
const endBtn = document.getElementById("btn-end");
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

// --- wave / end-of-battle UI --------------------------------------------------

waveBtn.addEventListener("click", () => {
  if (run.phase === Phase.BUILD) startWave(run);
});

endBtn.addEventListener("click", () => {
  // M4 replaces this with the upgrade screen; for now: back to BUILD.
  // Towers persist across the whole map run (design decision #2).
  endAttempt(run);
});

let shownPhase = null;
function refreshHud() {
  if (run.phase !== shownPhase) {
    shownPhase = run.phase;
    hudPhase.textContent = run.phase;
    const ended = run.phase === Phase.WIN || run.phase === Phase.LOSE;
    endOverlay.hidden = !ended;
    waveBtn.disabled = run.phase !== Phase.BUILD;
    if (ended) {
      const won = run.phase === Phase.WIN;
      endTitle.textContent = won ? "Wave cleared!" : "Base destroyed";
      endSub.textContent =
        `kills ${run.kills} · leaked ${run.leaked} · scrap ⚙${run.scrap}`;
      endBtn.textContent = won ? "Continue" : "Retry";
    }
  }
  hudScrap.textContent = `⚙ ${run.scrap}`;
  hudBaseHp.textContent = `♥ ${Math.max(0, run.baseHp)}`;
}

// --- simulation -----------------------------------------------------------

function update(run, dt) {
  if (run.phase === Phase.BATTLE) updateBattle(run, dt);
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
          `enemies: ${run.enemies.length}  projectiles: ${run.projectiles.length}` +
            (run.wave ? `  wave: ${run.wave.spawned}/${run.wave.total}` : ""),
          tapInfo,
        ].join("\n")
      : "",
  });

  refreshHud();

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

requestAnimationFrame(frame);