// Touch-first input: tower tray, pick-up → drag → snap → place → rotate,
// and the tap-a-tower radial menu. One Pointer Events code path for
// mouse and touch.

import {
  TOWER_TYPES, TOWER_ORDER, TOWER_RADIUS,
  createTower, canPlaceAt, remainingSupply, defaultFacing,
} from "./towers.js";
import { Phase } from "./state.js";

/** Require a DOM element to exist; fail loudly at boot, not mid-frame. */
function need(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`input.js: missing #${id} in index.html`);
  return el;
}

const canvas = need("game");
const trayEl = need("tray");
const actionsEl = need("place-actions");
const menuEl = need("tower-menu");
const toastEl = need("toast");
const confirmBtn = need("btn-confirm");
const cancelBtn = need("btn-cancel");
const rotateBtn = need("btn-rotate");
const moveBtn = need("btn-move");
const sellBtn = need("btn-sell");

export function createInput(run, camera) {
  // Input state machine: idle → held → rotating, plus menu.
  let mode = "idle"; // "idle" | "held" | "rotating" | "menu"
  let heldType = null;
  let ghost = null; // { x, y, valid, angle }
  let dragging = false;
  let aiming = false;
  let rotatingTower = null;
  let rotatingIsNew = false;
  let prevAngle = 0;
  let menuTower = null;

  // --- tray ---------------------------------------------------------------

  const chips = {};
  for (const type of TOWER_ORDER) {
    const def = TOWER_TYPES[type];
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.type = "button";
    btn.title = def.desc;

    const dot = document.createElement("span");
    dot.className = "chip-dot";
    dot.style.background = def.color;
    const name = document.createElement("span");
    name.className = "chip-name";
    name.textContent = def.name;
    const count = document.createElement("span");
    count.className = "chip-count";

    btn.append(dot, name, count);
    btn.addEventListener("click", () => onChipTap(type));
    trayEl.appendChild(btn);
    chips[type] = { btn, count };
  }

  function refreshTray() {
    for (const type of TOWER_ORDER) {
      const left = remainingSupply(run, type);
      const { btn, count } = chips[type];
      count.textContent = `×${left}`;
      btn.classList.toggle("empty", left <= 0);
      btn.classList.toggle("held", mode === "held" && heldType === type);
    }
  }

  // --- toast --------------------------------------------------------------

  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1600);
  }

  // --- mode helpers ---------------------------------------------------------

  function setMode(m) {
    mode = m;
    refreshTray();
  }

  function cancelHeld() {
    heldType = null;
    ghost = null;
    dragging = false;
    setMode("idle");
  }

  function onChipTap(type) {
    if (run.phase !== Phase.BUILD) {
      toast("Towers can only be placed in BUILD phase");
      return;
    }
    if (mode === "held" && heldType === type) { cancelHeld(); return; }
    if (remainingSupply(run, type) <= 0) {
      toast(`No ${TOWER_TYPES[type].name} supply left`);
      return;
    }
    closeMenu();
    heldType = type;
    ghost = null;
    setMode("held");
  }

  // --- placement -----------------------------------------------------------

  function updateGhost(wx, wy) {
    if (!heldType) return;
    const snap = run.terrain.nearestBuildable(wx, wy);
    if (!snap) { ghost = null; return; }
    ghost = {
      x: snap.x,
      y: snap.y,
      valid: canPlaceAt(run, snap.x, snap.y),
      angle: defaultFacing(run, snap.x, snap.y),
    };
  }

  function placeHeld() {
    if (!ghost || !ghost.valid || !heldType) { cancelHeld(); return; }
    const t = createTower(
      heldType, ghost.x, ghost.y,
      ghost.angle ?? defaultFacing(run, ghost.x, ghost.y)
    );
    run.towers.push(t);
    heldType = null;
    ghost = null;
    // Immediately enter rotation mode for the freshly placed tower.
    rotatingTower = t;
    rotatingIsNew = true;
    prevAngle = t.angle;
    setMode("rotating");
    actionsEl.classList.add("show");
  }

  // --- rotation -------------------------------------------------------------

  function updateAim(wx, wy) {
    if (!rotatingTower) return;
    rotatingTower.angle = Math.atan2(wy - rotatingTower.y, wx - rotatingTower.x);
  }

  function showActions() { actionsEl.classList.add("show"); }
  function hideActions() { actionsEl.classList.remove("show"); }

  function confirmRotation() {
    rotatingTower = null;
    rotatingIsNew = false;
    hideActions();
    setMode("idle");
  }

  function cancelRotation() {
    if (rotatingTower) {
      if (rotatingIsNew) {
        // Freshly placed and rejected → back to tray.
        run.towers = run.towers.filter((t) => t !== rotatingTower);
      } else {
        rotatingTower.angle = prevAngle;
      }
    }
    rotatingTower = null;
    rotatingIsNew = false;
    hideActions();
    setMode("idle");
  }

  confirmBtn.addEventListener("click", confirmRotation);
  cancelBtn.addEventListener("click", cancelRotation);

  // --- tower menu -----------------------------------------------------------

  function openMenu(t) {
    menuTower = t;
    const s = camera.worldToScreen(t.x, t.y);
    menuEl.style.left = `${Math.min(Math.max(s.x, 80), window.innerWidth - 80)}px`;
    menuEl.style.top = `${Math.max(s.y - 12, 90)}px`;
    menuEl.classList.add("show");
    setMode("menu");
  }

  function closeMenu() {
    menuTower = null;
    menuEl.classList.remove("show");
    if (mode === "menu") setMode("idle");
  }

  rotateBtn.addEventListener("click", () => {
    if (!menuTower) return;
    const t = menuTower;
    closeMenu();
    rotatingTower = t;
    rotatingIsNew = false;
    prevAngle = t.angle;
    setMode("rotating");
    showActions();
  });

  moveBtn.addEventListener("click", () => {
    if (!menuTower) return;
    const t = menuTower;
    run.towers = run.towers.filter((x) => x !== t);
    closeMenu();
    heldType = t.type; // supply is returned automatically
    ghost = null;
    setMode("held");
  });

  sellBtn.addEventListener("click", () => {
    if (!menuTower) return;
    const t = menuTower;
    run.towers = run.towers.filter((x) => x !== t);
    closeMenu();
    toast(`${TOWER_TYPES[t.type].name} sold`);
  });

  // --- canvas pointer events ---------------------------------------------------

  function hitTestTower(sx, sy) {
    let best = null;
    let bestD = Infinity;
    const threshold = Math.max(28, TOWER_RADIUS * camera.scale);
    for (const t of run.towers) {
      const s = camera.worldToScreen(t.x, t.y);
      const d = Math.hypot(s.x - sx, s.y - sy);
      if (d < threshold && d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    const w = camera.screenToWorld(e.clientX, e.clientY);

    // Wave started mid-interaction? Drop out of build UI first.
    if (run.phase !== Phase.BUILD && mode !== "idle") {
      if (mode === "menu") closeMenu();
      else if (mode === "held") cancelHeld();
      else if (mode === "rotating") confirmRotation();
    }

    if (run.phase !== Phase.BUILD) return;

    if (mode === "held") {
      dragging = true;
      updateGhost(w.x, w.y);
    } else if (mode === "rotating") {
      aiming = true;
      updateAim(w.x, w.y);
    } else if (mode === "menu") {
      closeMenu(); // tap anywhere else dismisses
    } else if (run.phase === Phase.BUILD) {
      const t = hitTestTower(e.clientX, e.clientY);
      if (t) openMenu(t);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const w = camera.screenToWorld(e.clientX, e.clientY);
    if (mode === "held" && (dragging || e.pointerType === "mouse")) {
      updateGhost(w.x, w.y); // mouse: live preview without holding button
    } else if (mode === "rotating" && aiming) {
      updateAim(w.x, w.y);
    }
  });

  canvas.addEventListener("pointerup", () => {
    if (mode === "held" && dragging) {
      dragging = false;
      placeHeld();
    }
    aiming = false;
  });

  canvas.addEventListener("pointercancel", () => {
    if (mode === "held") cancelHeld();
    aiming = false;
  });

  refreshTray();

  /** Reset all interaction state (map switch, opening menus). */
  function cancel() {
    if (mode === "rotating") cancelRotation();
    else if (mode === "menu") closeMenu();
    else if (mode === "held") cancelHeld();
  }

  /** Visual state for the renderer (read every frame). */
  function getVisual() {
    return { mode, heldType, ghost, rotatingTower, menuTower };
  }

  return {
    get visual() {
      return getVisual();
    },
    getVisual,
    cancel,
  };
}