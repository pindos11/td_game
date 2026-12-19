// DOM overlay UI: map select menu + full-screen upgrade screen.
// The canvas stays the only renderer; menus are HTML (tech doc §1).

import { MAPS, MAP_IDS } from "./maps/index.js";
import { UPGRADES, UPGRADE_ORDER, upgradeCost, isMaxed } from "./upgrades.js";

const $ = (id) => document.getElementById(id);

/**
 * Wire the overlay UI.
 * callbacks: { onPickMap(id), onBuyUpgrade(id), onEndAction(action) }
 *   onEndAction: "next" | "retry" | "upgrades" | "menu"
 */
export function initUI(callbacks) {
  const mapMenu = $("map-menu");
  const mapList = $("map-list");
  const upgradeScreen = $("upgrade-screen");
  const upgradeCards = $("upgrade-cards");
  const upgradeScrap = $("upgrade-scrap");
  const endOverlay = $("end-overlay");
  const endTitle = $("end-title");
  const endSub = $("end-sub");
  const endActions = $("end-actions");

  // ---- Map select -------------------------------------------------------
  function showMapMenu(clearedIds = [], currentId = null) {
    mapList.innerHTML = "";
    for (const id of MAP_IDS) {
      const map = MAPS[id];
      const card = document.createElement("button");
      card.className = "map-card";
      if (id === currentId) card.classList.add("current");
      const cleared = clearedIds.includes(id);
      card.innerHTML =
        `<span class="map-card-name">${map.name}</span>` +
        `<span class="map-card-sub">${map.waves.length} wave${map.waves.length > 1 ? "s" : ""}` +
        (cleared ? ` · <span class="cleared">✓ cleared</span>` : "") +
        `</span>`;
      card.addEventListener("click", () => callbacks.onPickMap(id));
      mapList.appendChild(card);
    }
    mapMenu.classList.remove("hidden");
  }

  function hideMapMenu() {
    mapMenu.classList.add("hidden");
  }

  // ---- Upgrade screen ---------------------------------------------------
  function openUpgrades(save, run) {
    upgradeScrap.textContent = Math.floor(run.scrap);
    upgradeCards.innerHTML = "";
    for (const id of UPGRADE_ORDER) {
      const def = UPGRADES[id];
      const level = save.upgrades[id] ?? 0;
      const maxed = isMaxed(id, level);
      const cost = maxed ? 0 : upgradeCost(id, level);
      const affordable = !maxed && run.scrap >= cost;

      const card = document.createElement("div");
      card.className = "upgrade-card";

      const pips = [];
      for (let i = 0; i < def.maxLevel; i++) {
        pips.push(`<span class="pip${i < level ? " on" : ""}"></span>`);
      }

      card.innerHTML =
        `<div class="upgrade-name">${def.name}</div>` +
        `<div class="upgrade-pips">${pips.join("")}</div>` +
        `<div class="upgrade-effect">${def.effect(level)}</div>` +
        (maxed
          ? `<div class="upgrade-effect next">maxed</div>`
          : `<div class="upgrade-effect next">next: ${def.effect(level + 1)}</div>`);

      const btn = document.createElement("button");
      btn.className = "buy-btn";
      btn.textContent = maxed ? "MAX" : `Buy — ${cost}`;
      btn.disabled = !affordable;
      btn.addEventListener("click", () => callbacks.onBuyUpgrade(id));
      card.appendChild(btn);

      upgradeCards.appendChild(card);
    }
    upgradeScreen.classList.remove("hidden");
  }

  function closeUpgrades() {
    upgradeScreen.classList.add("hidden");
  }

  // ---- End-of-wave overlay ----------------------------------------------
  function showEnd({ title, sub, actions }) {
    endTitle.textContent = title;
    endSub.textContent = sub;
    endActions.innerHTML = "";
    for (const { label, action } of actions) {
      const btn = document.createElement("button");
      btn.textContent = label;
      btn.addEventListener("click", () => callbacks.onEndAction(action));
      endActions.appendChild(btn);
    }
    endOverlay.classList.remove("hidden");
  }

  function hideEnd() {
    endOverlay.classList.add("hidden");
  }

  return {
    showMapMenu, hideMapMenu,
    openUpgrades, closeUpgrades,
    showEnd, hideEnd,
  };
}