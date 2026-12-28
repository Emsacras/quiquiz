import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { achievementLogoSvg, hasAchievementLogo } from "../../public/js/achievement-logos.js";
import { renderUnlockCard, unlockTitle } from "../../public/js/achievement-unlock.js";
import { GRAND_MIX_IDS, LEGACY_MIXES, collectAllLeaves, normalizeCatalog } from "../../public/js/catalog-nav.js";
import {
  configureAchievementCategories,
  ensureCategoryAchievement,
  getBadge,
  listBadges,
  onQuizFinished,
} from "../../public/js/progress.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const catalog = normalizeCatalog(JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8")));
const entries = collectAllLeaves(catalog.domains).filter((leaf) => leaf.fichier).map((leaf) => ({
  id: leaf.fichier.replace(/^data\//, "").replace(/\.json$/, ""),
  nom: leaf.nom,
  domainId: catalog.domains.find((domain) => (domain.children || []).some((child) => child.id === leaf.id))?.id || "",
}));

function withStorage(run) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  try {
    return run(store);
  } finally {
    delete globalThis.localStorage;
  }
}

test("loading a quiz keeps the achievement name from the catalog", () => {
  configureAchievementCategories(entries, catalog.domains);
  ensureCategoryAchievement("pays-monde", "Contours des pays");
  const badge = listBadges().find((item) => item.id === "cat_play:pays-monde");
  assert.equal(badge.label, "Pays du monde · première partie");
  assert.equal(getBadge(badge.id).label, badge.label);
  ensureCategoryAchievement("biologie", "Mélange Biologie");
  ensureCategoryAchievement("biologie", "Biologie");
  assert.equal(getBadge("cat_perfect:biologie").label, "Mélange Biologie · sans faute");
});

test("an unlocked Tour du catalogue stays unlocked when the catalogue grows", () => {
  withStorage(() => {
    configureAchievementCategories(entries, catalog.domains);
    for (const entry of entries) {
      onQuizFinished({ mode: "qcm", score: 1, total: 10, categoryId: entry.id });
    }
    assert.equal(listBadges().find((badge) => badge.id === "explorer_all").unlocked, true);
    configureAchievementCategories([...entries, { id: "departements", nom: "Départements" }]);
    assert.equal(listBadges().find((badge) => badge.id === "explorer_all").unlocked, true);
    onQuizFinished({ mode: "qcm", score: 1, total: 10, categoryId: entries[0].id });
    assert.equal(listBadges().find((badge) => badge.id === "explorer_all").unlocked, true);
  });
});

test("Tour du catalogue asks for every quiz currently in the catalogue", () => {
  withStorage(() => {
    configureAchievementCategories(entries.slice(0, 3));
    onQuizFinished({ mode: "qcm", score: 1, total: 10, categoryId: entries[0].id });
    onQuizFinished({ mode: "qcm", score: 1, total: 10, categoryId: entries[1].id });
    ensureCategoryAchievement("biologie", "Mélange Biologie");
    onQuizFinished({ mode: "qcm", score: 1, total: 10, categoryId: "biologie" });
    assert.equal(listBadges().find((badge) => badge.id === "explorer_all").unlocked, false);
    onQuizFinished({ mode: "qcm", score: 1, total: 10, categoryId: entries[2].id });
    assert.equal(listBadges().find((badge) => badge.id === "explorer_all").unlocked, true);
  });
});

test("every achievement has its own illustrated logo", () => {
  configureAchievementCategories(entries, catalog.domains);
  const mixes = new Set([...GRAND_MIX_IDS, ...Object.keys(LEGACY_MIXES), ...catalog.domains.map((d) => d.id)]);
  for (const id of mixes) ensureCategoryAchievement(id, id);
  const badges = listBadges();
  const logos = new Set();
  for (const badge of badges) {
    assert.ok(hasAchievementLogo(badge), badge.id);
    assert.equal(badge.glyph, undefined);
    const svg = achievementLogoSvg(badge);
    assert.doesNotMatch(svg, /<text|undefined|NaN/);
    logos.add(svg);
  }
  assert.equal(logos.size, badges.length);
});

test("several unlocks share one card title", () => {
  assert.equal(unlockTitle(1), "Succès débloqué");
  assert.equal(unlockTitle(4), "4 succès débloqués");
  assert.equal(renderUnlockCard(() => null, []), null);
});

test("the daily challenge shows unlocks only on its result screen", () => {
  const daily = fs.readFileSync(path.join(root, "public/js/daily-page.js"), "utf8");
  const calls = daily.match(/deps\.unlocks\?\.\(/g) || [];
  assert.equal(calls.length, 1);
  assert.ok(daily.indexOf("deps.unlocks?.(") > daily.indexOf('if (current.phase === "result")'));
});

test("unlock animations only run without reduced motion", () => {
  const css = fs.readFileSync(path.join(root, "public/css/theme-cuicui.css"), "utf8");
  const motion = css.split("@media (prefers-reduced-motion: no-preference)")[1].split("\n}\n")[0];
  assert.match(motion, /unlock-confetti/);
  const outside = css.replace(motion, "");
  assert.doesNotMatch(outside, /animation: unlock-/);
  const reduce = css.split("@media (prefers-reduced-motion: reduce)").slice(1).find((part) => part.includes(".unlock-confetti"));
  assert.ok(reduce);
});
