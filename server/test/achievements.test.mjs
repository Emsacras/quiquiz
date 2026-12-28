import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { achievementLogoSvg, hasAchievementLogo } from "../../public/js/achievement-logos.js";
import { renderUnlockCard, unlockTitle } from "../../public/js/achievement-unlock.js";
import { GRAND_MIX_IDS, LEGACY_MIXES, collectAllLeaves, normalizeCatalog } from "../../public/js/catalog-nav.js";
import { configureAchievementCategories, ensureCategoryAchievement, getBadge, listBadges } from "../../public/js/progress.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const catalog = normalizeCatalog(JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8")));
const entries = collectAllLeaves(catalog.domains).filter((leaf) => leaf.fichier).map((leaf) => ({
  id: leaf.fichier.replace(/^data\//, "").replace(/\.json$/, ""),
  nom: leaf.nom,
}));

test("loading a quiz keeps the achievement name from the catalog", () => {
  configureAchievementCategories(entries);
  ensureCategoryAchievement("pays-monde", "Contours des pays");
  const badge = listBadges().find((item) => item.id === "cat_play:pays-monde");
  assert.equal(badge.label, "Pays du monde · première partie");
  assert.equal(getBadge(badge.id).label, badge.label);
  ensureCategoryAchievement("biologie", "Mélange Biologie");
  ensureCategoryAchievement("biologie", "Biologie");
  assert.equal(getBadge("cat_perfect:biologie").label, "Mélange Biologie · sans faute");
});

test("every achievement has its own illustrated logo", () => {
  configureAchievementCategories(entries);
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
