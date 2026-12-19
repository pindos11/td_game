import { Phase, createRun, initRun, syncScrap } from "./state.js";
import { startWave, endAttempt, updateBattle, isFinalWave, nextWave } from "./battle.js";
import { Camera } from "./camera.js";
import { createRenderer } from "./render/renderer.js";
import { createInput } from "./input.js";
import { loadSave, writeSave, markCleared } from "./save.js";
import { resolveEconomy } from "./economy.js";
import { upgradeCost, isMaxed } from "./upgrades.js";
import { initUI } from "./ui.js";
import { createSound } from "./sound.js";

// --- URL hash flags (debug tooling) ----------------------------------------
// #debug — overlay + stats panel; #nofx — force reduce effects;
// #mute — force sound off; #fast — force 2× battle speed.
const DEBUG = location.hash.includes("debug");
const FLAG_NOFX = location.hash.includes("nofx");
const FLAG_MUTE = location.hash.includes("mute");
const FLAG_FAST = location.hash.includes("fast");
document.getElementById("debug-panel").classList.toggle("hidden", !DEBUG);

// ---------------------------------------------------------------- DOM refs
const canvas = document.getElementById("game");
const hudMapName = document.getElementById("map-name");
const hudPhase = document.getElementById("phase-name");
const hudScrap = document.getElementById("scrap");
const hudBaseHp = document.getElementById("base-hp");
const btnWave = document.getElementById("btn-wave");
const btnUpgrades = document.getElementById("btn-upgrades");
const btnMenu = document.getElementById("btn-menu");
const btnSpeed = document.getElementById("btn-speed");
const btnSound = document.getElementById("btn-sound");
const btnFx = document.getElementById("btn-fx");
const waveBar = document.getElementById("wave-bar");
const waveFill = document.getElementById("wave-fill");
const waveText = document.getElementById("wave-text");

// ---------------------------------------------------------------- meta state
const save = loadSave();
const run = createRun(save.lastMap, save);
const camera = new Camera(run.map.size.w, run.map.size.h);
const renderer = createRenderer(canvas);
const input = createInput(run, camera);
const sound = createSound(save.settings);

let upgradesFromEnd = false; // re-show end overlay when upgrades close

/** Apply persisted settings + hash-flag overrides to the run/sound. */
function applySettings() {
  run.speed = FLAG_FAST ? 2 : (save.settings.speed === 2 ? 2 : 1);
  run.reduceEffects = FLAG_NOFX || !!save.settings.reduceEffects;
  sound.setEnabled(!FLAG_MUTE && save.settings.sound !== false);
  refreshSettingButtons();
}

function refreshSettingButtons() {
  btnSpeed.textContent = `Speed ${run.speed}×`;
  btnSpeed.classList.toggle("off", run.speed === 1);
  const soundOn = !FLAG_MUTE && sound.isEnabled();
  btnSound.textContent = soundOn ? "Sound: on" : "Sound: off";
  btnSound.classList.toggle("off", !soundOn);
  btnFx.textContent = run.reduceEffects ? "FX: off" : "FX: on";
  btnFx.classList.toggle("off", run.reduceEffects);
}

// Audio contexts start suspended; unlock on the first user gesture.
window.addEventListener("pointerdown", () => sound.unlock());
window.addEventListener("keydown", () => sound.unlock());

btnSpeed.addEventListener("click", () => {
  run.speed = run.speed === 1 ? 2 : 1;
  save.settings.speed = run.speed;
  writeSave(save);
  sound.play("ui");
  refreshSettingButtons();
});

btnSound.addEventListener("click", () => {
  save.settings.sound = !sound.isEnabled();
  writeSave(save);
  sound.setEnabled(save.settings.sound && !FLAG_MUTE);
  sound.play("ui");
  refreshSettingButtons();
});

btnFx.addEventListener("click", () => {
  save.settings.reduceEffects = !run.reduceEffects;
  writeSave(save);
  run.reduceEffects = FLAG_NOFX || !!save.settings.reduceEffects;
  sound.play("ui");
  refreshSettingButtons();
});

applySettings();

// ---------------------------------------------------------------- UI wiring
const ui = initUI({
  onPickMap(id) {
    initRun(run, id, save); // in-place: input/renderer keep their references
    save.lastMap = id;
    writeSave(save);
    ui.hideMapMenu();
    ui.hideEnd();
    hudMapName.textContent = run.map.name;
    input.cancel();
    applySettings(); // initRun re-reads settings; re-apply hash overrides
  },

  onBuyUpgrade(id) {
    const level = save.upgrades[id] ?? 0;
    if (isMaxed(id, level)) return;
    const cost = upgradeCost(id, level);
    if (run.scrap < cost) return;
    run.scrap -= cost;
    save.upgrades[id] = level + 1;
    writeSave(save);
    // Re-resolve the economy table (applies to all maps, tech doc §7).
    const econ = resolveEconomy(save.upgrades);
    run.stats = econ.stats;
    run.bountyMult = econ.bountyMult;
    run.baseHpBonus = econ.baseHpBonus;
    run.supplyBonus = econ.supplyBonus;
    run.maxBaseHp = run.map.baseHp + run.baseHpBonus;
    syncScrap(run);
    ui.openUpgrades(save, run); // refresh cards + scrap readout
  },

  onEndAction(action) {
    if (action === "next") {
      ui.hideEnd();
      nextWave(run);
      endAttempt(run);
    } else if (action === "retry") {
      ui.hideEnd();
      endAttempt(run);
    } else if (action === "upgrades") {
      upgradesFromEnd = true;
      ui.hideEnd();
      ui.openUpgrades(save, run);
    } else if (action === "menu") {
      ui.hideEnd();
      ui.showMapMenu(save.clearedMaps, run.map.id);
    }
  },
});

document.getElementById("btn-upgrade-close").addEventListener("click", () => {
  ui.closeUpgrades();
  if (upgradesFromEnd) {
    upgradesFromEnd = false;
    showEndOverlay();
  }
});

btnWave.addEventListener("click", () => {
  if (run.phase !== Phase.BUILD) return;
  startWave(run);
  sound.play("wave");
});

btnUpgrades.addEventListener("click", () => {
  if (run.phase !== Phase.BUILD) return;
  upgradesFromEnd = false;
  ui.openUpgrades(save, run);
});

btnMenu.addEventListener("click", () => {
  if (run.phase === Phase.BATTLE) return;
  ui.hideEnd();
  ui.showMapMenu(save.clearedMaps, run.map.id);
});

// ---------------------------------------------------------------- end overlay
function showEndOverlay() {
  sound.play(run.phase === Phase.WIN ? "win" : "lose");
  if (run.phase === Phase.WIN) {
    const final = isFinalWave(run);
    if (final) {
      markCleared(save, run.map.id);
      writeSave(save);
    }
    const actions = [];
    if (!final) actions.push({ label: "Next wave", action: "next" });
    actions.push({ label: "Upgrades", action: "upgrades" });
    actions.push({ label: "Map select", action: "menu" });
    ui.showEnd({
      title: final ? "Map cleared!" : `Wave ${run.waveIndex + 1} cleared`,
      sub: `${run.kills} kills · ${run.leaked} leaked · ${Math.floor(run.scrap)} scrap`,
      actions,
    });
  } else if (run.phase === Phase.LOSE) {
    ui.showEnd({
      title: "Base destroyed",
      sub: `${run.kills} kills · ${Math.floor(run.scrap)} scrap`,
      actions: [
        { label: "Retry wave", action: "retry" },
        { label: "Upgrades", action: "upgrades" },
        { label: "Map select", action: "menu" },
      ],
    });
  }
}

// ---------------------------------------------------------------- sizing
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  camera.resize(w, h, dpr);
}
window.addEventListener("resize", resize);
resize();

// ---------------------------------------------------------------- main loop
const STEP = 1 / 60;
let last = performance.now();
let acc = 0;
let prevPhase = run.phase;

function frame(now) {
  acc += Math.min((now - last) / 1000, 0.25); // clamp hiccups
  last = now;
  while (acc >= STEP) {
    // 2× speed runs the sim twice per fixed step (same dt → same results,
    // just more of them; deterministic per tick).
    const reps = run.phase === Phase.BATTLE ? run.speed : 0;
    for (let i = 0; i < reps; i++) updateBattle(run, STEP);
    acc -= STEP;
  }

  // Drain queued sfx names into WebAudio (sim stays DOM-free).
  if (run.sfx.length > 0) {
    for (const name of run.sfx) sound.play(name);
    run.sfx.length = 0;
  }

  // React to wave end transitions.
  if (run.phase !== prevPhase) {
    if (run.phase === Phase.WIN || run.phase === Phase.LOSE) showEndOverlay();
    prevPhase = run.phase;
  }

  renderer.draw(run, camera, {
    debug: DEBUG,
    visual: input.visual,
    debugText: DEBUG ? debugText() : "",
  });
  updateHud();
  requestAnimationFrame(frame);
}

function updateHud() {
  hudPhase.textContent = run.phase;
  hudScrap.textContent = Math.floor(run.scrap);
  hudBaseHp.textContent = run.baseHp;
  btnWave.disabled = run.phase !== Phase.BUILD;
  btnUpgrades.disabled = run.phase !== Phase.BUILD;

  // Wave progress bar: resolved (kills + leaks) over wave total.
  if (run.phase === Phase.BATTLE && run.wave) {
    const done = run.kills + run.leaked;
    waveBar.classList.remove("hidden");
    waveFill.style.width = `${Math.min(100, (100 * done) / run.wave.total)}%`;
    waveText.textContent = `${done}/${run.wave.total}`;
  } else {
    waveBar.classList.add("hidden");
  }
}

function debugText() {
  const w = run.wave;
  const lines = [
    `fps: ${Math.round(1 / Math.max(STEP, 1e-6))} (fixed)`,
    `phase: ${run.phase}`,
    `towers: ${run.towers.length}`,
    `enemies: ${run.enemies.length}`,
    `projectiles: ${run.projectiles.length}`,
    `wave: ${w ? `${w.spawned}/${w.total} @ ${w.time.toFixed(1)}s` : "—"}`,
    `waveIndex: ${run.waveIndex}/${run.map.waves.length}`,
    `kills: ${run.kills}  leaked: ${run.leaked}`,
    `baseHp: ${run.baseHp}  scrap: ${Math.floor(run.scrap)}`,
    `speed: ${run.speed}×  effects: ${run.effects.length}  reduceFx: ${run.reduceEffects}`,
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------- boot
hudMapName.textContent = run.map.name;
run.phase = Phase.MENU; // map select is up; sim stays idle
ui.showMapMenu(save.clearedMaps, run.map.id);
requestAnimationFrame(frame);