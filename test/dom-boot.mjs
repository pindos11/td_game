// Headless boot harness: stubs the DOM and runs main.js for a few frames
// to catch wiring errors (missing element ids, undefined functions).
// Run: node test/dom-boot.mjs

function makeCtx() {
  return new Proxy({}, {
    get(t, prop) {
      if (prop === "canvas") return { width: 800, height: 600 };
      if (!(prop in t)) t[prop] = () => makeCtx();
      return t[prop];
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
}

function makeEl(id = "") {
  const el = {
    id,
    children: [],
    style: {},
    dataset: {},
    textContent: "",
    innerHTML: "",
    disabled: false,
    hidden: false,
    className: "",
    classList: {
      _set: new Set(),
      add(...c) { c.forEach((x) => this._set.add(x)); },
      remove(...c) { c.forEach((x) => this._set.delete(x)); },
      toggle(c, force) {
        const on = force === undefined ? !this._set.has(c) : force;
        if (on) this._set.add(c); else this._set.delete(c);
        return on;
      },
      contains(c) { return this._set.has(c); },
    },
    addEventListener() {},
    removeEventListener() {},
    appendChild(c) { this.children.push(c); return c; },
    append(...c) { this.children.push(...c); },
    getContext() { return makeCtx(); },
    setAttribute() {},
    getAttribute() { return null; },
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
  };
  return el;
}

const els = new Map();
const ids = [
  "game", "map-name", "phase-name", "scrap", "base-hp",
  "btn-wave", "btn-upgrades", "btn-menu", "debug-panel",
  "btn-speed", "btn-sound", "btn-fx", "wave-bar", "wave-fill", "wave-text",
  "btn-upgrade-close", "end-overlay", "end-title", "end-sub", "end-actions",
  "map-menu", "map-menu-card", "map-list",
  "upgrade-screen", "upgrade-card-panel", "upgrade-header", "upgrade-scrap",
  "upgrade-cards",
  "place-actions", "btn-cancel", "btn-confirm",
  "tower-menu", "btn-rotate", "btn-move", "btn-sell",
  "tray", "toast",
];
for (const id of ids) els.set(id, makeEl(id));

globalThis.document = {
  getElementById: (id) => els.get(id) ?? makeEl(id),
  createElement: (tag) => makeEl(`<${tag}>`),
  addEventListener() {},
  body: makeEl("body"),
};
globalThis.window = globalThis;
globalThis.innerWidth = 800;
globalThis.innerHeight = 600;
globalThis.devicePixelRatio = 1;
globalThis.addEventListener = () => {};
globalThis.location = { hash: "" };
globalThis.performance = { now: () => Date.now() };

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

// Parse index.html so the stub only serves ids that actually exist — this
// catches "index.html and JS drifted apart" boot failures (a null element
// reference would otherwise silently kill main.js).
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
for (const id of [...els.keys()]) {
  if (!htmlIds.has(id)) {
    console.error(`dom-boot: index.html is missing id="${id}" (stub had it)`);
    process.exit(1);
  }
}

let frames = 0;
globalThis.requestAnimationFrame = (cb) => {
  if (frames++ < 10) queueMicrotask(() => cb(performance.now() + frames * 16));
};

await import("../src/main.js");
console.log("boot: main.js imported and ran 10 frames without throwing");

// Simulate picking a map via the registry + run wiring.
const { createRun, initRun, Phase } = await import("../src/state.js");
const { loadSave } = await import("../src/save.js");
const save = loadSave(globalThis.localStorage);
const run = createRun("gauntlet", save);
initRun(run, "serpentine", save);
if (run.map.id !== "serpentine") {
  console.error("boot: map switch failed");
  process.exit(1);
}
console.log("dom harness: all ok");