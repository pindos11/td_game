// Persistence: one versioned JSON blob in localStorage.
// Pure module — no DOM access at import time. `storage` parameters default
// to the global localStorage when available, so this is smoke-testable in
// Node with a fake storage object.

export const SAVE_KEY = "cone-defense-save-v1";
export const SAVE_VERSION = 1;

/** Fresh save blob (no scrap, no upgrades, nothing cleared). */
export function defaultSave() {
  return {
    version: SAVE_VERSION,
    scrap: 0,
    upgrades: {
      damage: 0, fireRate: 0, range: 0, precision: 0,
      baseHp: 0, bounty: 0, supply: 0,
    },
    clearedMaps: [],
    lastMap: "the-fork",
    settings: { sound: true, speed: 1, reduceEffects: false },
  };
}

/**
 * Migration chain: `migrations[n]` upgrades a blob of version n to n+1.
 * Only needed when the blob shape changes; v1 is the first format.
 */
const migrations = {
  // 0: (blob) => ({ ...blob, version: 1 })  // example for a future v0
};

function migrate(blob) {
  let v = blob.version;
  while (typeof v === "number" && migrations[v]) {
    blob = migrations[v](blob);
    v = blob.version;
  }
  return blob;
}

function getStorage(injected) {
  if (injected !== undefined) return injected; // may be null (tests / headless)
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null; // private mode etc.
  }
}

/**
 * Load + migrate the save blob. Never throws:
 * - missing/corrupt JSON → fresh default
 * - unknown (future) version → fresh default, read-only semantics: the
 *   caller should avoid writing until the app understands the format
 *   (we simply return a default and flag `stale`).
 */
export function loadSave(storage) {
  const store = getStorage(storage);
  const fallback = defaultSave();
  if (!store) return fallback;
  let raw;
  try {
    raw = store.getItem(SAVE_KEY);
  } catch {
    return fallback;
  }
  if (!raw) return fallback;
  let blob;
  try {
    blob = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (!blob || typeof blob !== "object") return fallback;
  if (typeof blob.version !== "number" || blob.version > SAVE_VERSION) {
    // Future format we don't understand: don't clobber it, act fresh.
    return { ...fallback, stale: true };
  }
  blob = migrate(blob);
  // Merge over defaults so missing keys (older partial blobs) are safe.
  const base = defaultSave();
  return {
    ...base,
    ...blob,
    upgrades: { ...base.upgrades, ...(blob.upgrades || {}) },
    settings: { ...base.settings, ...(blob.settings || {}) },
    clearedMaps: Array.isArray(blob.clearedMaps) ? blob.clearedMaps : [],
  };
}

/** Persist the blob. Cheap (small JSON); wrapped in try/catch. */
export function writeSave(save, storage) {
  const store = getStorage(storage);
  if (!store || save.stale) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** Mark a map cleared (idempotent). */
export function markCleared(save, mapId) {
  if (!save.clearedMaps.includes(mapId)) save.clearedMaps.push(mapId);
}