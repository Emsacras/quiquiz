import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { achievementLogoSvg, hasAchievementLogo } from "../../public/js/achievement-logos.js";
import { pickToastSpot, splitBadgeToasts } from "../../public/js/badge-toasts.js";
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

test("at most two toasts are shown and the rest is counted", () => {
  const badges = [1, 2, 3, 4, 5];
  assert.deepEqual(splitBadgeToasts(badges), { visible: [1, 2], hidden: [3, 4, 5] });
  assert.deepEqual(splitBadgeToasts(badges, 1), { visible: [1], hidden: [2, 3, 4, 5] });
  assert.deepEqual(splitBadgeToasts(badges, 2), { visible: [], hidden: badges });
});

test("toasts settle where no button sits", () => {
  const viewport = { width: 390, height: 844 };
  const controls = [
    { left: 14, right: 376, top: 20, bottom: 70 },
    { left: 14, right: 376, top: 780, bottom: 830 },
  ];
  const spot = pickToastSpot({ width: 320, height: 180, viewport, controls, columns: [58] });
  assert.equal(spot.clear, true);
  assert.ok(spot.top >= 70 && spot.top + 180 <= 780);
});

test("toast animations stop under reduced motion", () => {
  const css = fs.readFileSync(path.join(root, "public/css/theme-cuicui.css"), "utf8");
  const blocks = css.split("@media (prefers-reduced-motion: reduce)").slice(1).map((part) => part.split("\n}\n")[0]);
  const block = blocks.find((part) => part.includes(".badge-toast"));
  assert.ok(block);
  for (const selector of [".badge-toast .ach-logo", ".badge-toast-more", ".badge-toast-burst"]) {
    assert.ok(block.includes(selector), selector);
  }
});
