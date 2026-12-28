import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  GRAND_MIX_IDS,
  LEGACY_MIXES,
  collectAllLeaves,
  collectLeaves,
  findCategoryForLeaf,
  leavesForLegacyMix,
  leavesForRegion,
  playableLeaves,
} from "../../public/js/catalog-nav.js";
import { parseHash, routeToHash } from "../../public/js/router.js";
import { listBests } from "../../public/js/scores.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8"));

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

test("catalog has the lot 2 categories and keeps the twenty original quizzes", () => {
  assert.deepEqual(
    catalog.domains.map((domain) => domain.id),
    ["animaux", "plantes-champignons", "geographie", "sciences-terre", "france", "vie-quotidienne"],
  );
  assert.equal(catalog.domains.find((domain) => domain.id === "sciences-terre")?.nom, "Sciences");
  const animaux = catalog.domains.find((domain) => domain.id === "animaux");
  const animalIds = animaux.children.map((leaf) => leaf.id);
  assert.equal(animalIds.includes("oiseaux-france"), true);
  assert.equal(animalIds.includes("oiseaux-royaume-uni"), true);
  assert.equal(animalIds.includes("coquillages"), true);
  assert.equal(animalIds.length, 9);

  const plants = catalog.domains.find((domain) => domain.id === "plantes-champignons");
  assert.equal(plants.children.some((leaf) => leaf.id === "champignons"), true);
  assert.equal(plants.children.length, 5);

  const leaves = playableLeaves(collectAllLeaves(catalog.domains));
  assert.equal(leaves.length, 24);
  assert.equal(new Set(leaves.map((leaf) => leaf.id)).size, 24);
  assert.equal(leaves.filter((leaf) => ["oiseaux-france", "pays-monde-quiz", "drapeaux", "nuages"].includes(leaf.id)).length, 4);
  assert.equal(findCategoryForLeaf(catalog.domains, "oiseaux-francais")?.id, "animaux");
  assert.equal(leaves.find((leaf) => leaf.id === "oiseaux-france")?.fichier, "data/oiseaux-francais.json");
  assert.ok(leaves.some((leaf) => leaf.fichier === "data/plantes-france.json"));
});

test("legacy mixes keep their session ids and leaf lists", () => {
  assert.deepEqual(LEGACY_MIXES.oiseaux.leafIds, ["oiseaux-france", "oiseaux-royaume-uni"]);
  assert.deepEqual(LEGACY_MIXES.plantes.leafIds, [
    "plantes-france",
    "arbres",
    "fruits-legumes",
    "feuilles-arbres",
  ]);
  assert.equal(LEGACY_MIXES.biologie.leafIds.length, 14);
  assert.equal(leavesForLegacyMix(catalog.domains, "oiseaux").length, 2);
  assert.equal(leavesForLegacyMix(catalog.domains, "plantes").length, 4);
  assert.equal(leavesForRegion(catalog.domains, "france").length > 1, true);
  assert.deepEqual(GRAND_MIX_IDS, ["biologie", "region-france", "region-monde"]);
  assert.equal(collectLeaves(catalog.domains[0]).length, 9);
});

test("hash routes cover home, category, mixes, notebook and ranking", () => {
  assert.deepEqual(parseHash("#/"), { name: "home" });
  assert.deepEqual(parseHash("#/categorie/animaux"), { name: "categorie", categoryId: "animaux" });
  assert.deepEqual(parseHash("#/melange/oiseaux"), { name: "melange", mixId: "oiseaux" });
  assert.deepEqual(parseHash("#/carnet"), { name: "carnet" });
  assert.deepEqual(parseHash("#/classement"), { name: "classement" });
  assert.deepEqual(parseHash("#/grand-melange"), { name: "grand-melange" });
  assert.deepEqual(parseHash("#/quiz/oiseaux-francais"), {
    name: "quiz-entry",
    categoryId: "oiseaux-francais",
  });
  assert.deepEqual(parseHash("#/quiz/plantes"), { name: "quiz-entry", categoryId: "plantes" });
  assert.deepEqual(parseHash("#/quiz/animaux"), { name: "quiz-entry", categoryId: "animaux" });
  assert.deepEqual(parseHash("#profil"), { name: "profil" });
  assert.deepEqual(parseHash("#/duel/AB12"), { name: "duel", code: "AB12" });
  assert.equal(routeToHash({ name: "categorie", categoryId: "animaux" }), "#/categorie/animaux");
  assert.equal(routeToHash({ name: "melange", mixId: "region-france" }), "#/melange/region-france");
});

test("records stay readable for quizzes and mixes, including the legacy prefix", () => {
  const storage = memoryStorage({
    "quiquiz:score:oiseaux-francais:facile": JSON.stringify({ score: 12, total: 16 }),
    "quiquiz:score:animaux:melange": JSON.stringify({ score: 30, total: 40 }),
    "birdquiz:score:plantes:moyen:texte": JSON.stringify({ score: 8, total: 16 }),
    "quiquiz:score:region-france:difficile": JSON.stringify({ score: 10, total: 16 }),
  });
  const records = listBests(storage);
  assert.equal(records.some((row) => row.categoryId === "oiseaux-francais" && row.score === 12), true);
  assert.equal(records.some((row) => row.categoryId === "animaux" && row.total === 40), true);
  assert.equal(records.some((row) => row.categoryId === "plantes" && row.mode === "texte"), true);
  assert.equal(records.some((row) => row.categoryId === "region-france"), true);
});
