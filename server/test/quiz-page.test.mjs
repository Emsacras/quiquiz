import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { GRAND_MIX_IDS, LEGACY_MIXES, collectAllLeaves } from "../../public/js/catalog-nav.js";
import {
  groupsInRegion,
  isAllGroups,
  loadDifficulty,
  loadMixRegion,
  nextDifficulty,
  playSummary,
  regionChoices,
  restrictGroups,
  saveDifficulty,
  saveLastQuiz,
  saveMixRegion,
  toggleGroupChoice,
} from "../../public/js/quiz-page.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { domains } = JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8"));

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

test("difficulty defaults to facile and remembers the last choice per quiz", () => {
  const storage = memoryStorage({ "birdquiz:mode:oiseaux-francais": "chant" });
  assert.equal(loadDifficulty("oiseaux-francais", storage), "facile");
  saveDifficulty("oiseaux-francais", "moyen", storage);
  assert.equal(loadDifficulty("oiseaux-francais", storage), "moyen");
  assert.equal(loadDifficulty("nuages", storage), "facile");
  saveDifficulty("nuages", "inconnu", storage);
  assert.equal(storage.getItem("quiquiz:difficulty:nuages"), null);
  assert.equal(storage.getItem("birdquiz:mode:oiseaux-francais"), "chant");
});

test("blocked storage keeps the defaults", () => {
  const blocked = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.equal(loadDifficulty("nuages", blocked), "facile");
  assert.doesNotThrow(() => saveDifficulty("nuages", "moyen", blocked));
  assert.doesNotThrow(() => saveLastQuiz("nuages", blocked));
});

test("last quiz and mix region are stored under their own keys", () => {
  const storage = memoryStorage();
  saveLastQuiz("nuages", storage, 42);
  assert.deepEqual(JSON.parse(storage.getItem("quiquiz:last:v1")), { quizId: "nuages", at: 42 });
  saveMixRegion("biologie", "france", storage);
  assert.equal(loadMixRegion("biologie", storage), "france");
});

test("touching one group from all keeps only that group", () => {
  const all = ["a", "b", "c"];
  assert.equal(isAllGroups(all, all), true);
  assert.deepEqual(toggleGroupChoice(all, all, "b"), ["b"]);
  assert.deepEqual(toggleGroupChoice(all, ["b"], "a"), ["a", "b"]);
  assert.deepEqual(toggleGroupChoice(all, ["a", "b"], "a"), ["b"]);
  assert.deepEqual(toggleGroupChoice(all, ["b"], "b"), all);
  assert.deepEqual(toggleGroupChoice(all, ["a", "b"], "c"), all);
});

test("region is offered only where there is a choice", () => {
  const withRegion = collectAllLeaves(domains)
    .map((leaf) => leaf.fichier.replace(/^data\//, "").replace(/\.json$/, ""))
    .filter((id) => regionChoices(domains, { id }));
  assert.deepEqual(withRegion, ["oiseaux-francais", "oiseaux-royaume-uni"]);

  const birds = regionChoices(domains, { id: "oiseaux-francais" });
  assert.equal(birds.kind, "switch");
  assert.equal(birds.current, "oiseaux-france");
  assert.deepEqual(birds.options.map((option) => option.label), ["France", "Royaume-Uni"]);

  const bio = regionChoices(domains, { id: "biologie", merged: true, groupIds: LEGACY_MIXES.biologie.leafIds });
  assert.equal(bio.kind, "filter");
  assert.deepEqual(groupsInRegion(LEGACY_MIXES.biologie.leafIds, bio, "royaume-uni"), ["oiseaux-royaume-uni"]);
  assert.deepEqual(restrictGroups(["a", "b"], ["c"]), ["a", "b"]);

  const france = regionChoices(domains, { id: GRAND_MIX_IDS[1], merged: true });
  assert.equal(france.kind, "switch");
  assert.equal(regionChoices(domains, { id: "geographie", merged: true, groupIds: ["capitales", "drapeaux"] }), null);
});

test("next level is proposed from 80 percent", () => {
  assert.equal(nextDifficulty("facile", 8, 10), "moyen");
  assert.equal(nextDifficulty("moyen", 16, 16), "difficile");
  assert.equal(nextDifficulty("facile", 7, 10), "");
  assert.equal(nextDifficulty("difficile", 10, 10), "");
  assert.equal(nextDifficulty("melange", 10, 10), "");
  assert.equal(nextDifficulty("facile", 0, 0), "");
});

test("play summary shows the record", () => {
  assert.equal(
    playSummary({ modeLabel: "Choix multiple", difficultyLabel: "Facile", countLabel: "16 questions", best: { score: 14, total: 16 } }),
    "Choix multiple · Facile · 16 questions · Record 14/16",
  );
});
