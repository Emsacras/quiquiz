import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { collectAllLeaves } from "../../public/js/catalog-nav.js";
import { loadLastQuiz, saveLastQuiz } from "../../public/js/quiz-page.js";
import { buildSearchIndex, foldText, searchIndex } from "../../public/js/search.js";

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(pub, file), "utf8"));
const { domains } = readJson("data/catalog.json");

const index = buildSearchIndex(
  collectAllLeaves(domains).map((leaf) => {
    const category = readJson(leaf.fichier);
    category.groupes = category.groupes.map((group) => (typeof group === "string" ? readJson(group) : group));
    category.questions = category.groupes.flatMap((group) =>
      group.questions.map((question) => ({ ...question, groupe: question.groupe || group.id })),
    );
    return { leaf, category };
  }),
);

test("search ignores accents and case", () => {
  assert.equal(foldText("  Mésange-Bleue "), "mesange bleue");
  assert.equal(foldText("Œuf"), "oeuf");
});

test("Mésange leads to bird fiches and quizzes", () => {
  const found = searchIndex(index, "mesange");
  const quizIds = found.quizzes.map((quiz) => quiz.id);
  assert.ok(quizIds.includes("oiseaux-francais"));
  assert.ok(quizIds.includes("oiseaux-royaume-uni"));
  assert.ok(found.entries.length > 0);
  assert.match(found.entries[0].title, /^Mésange/);
});

test("quiz names and countries are found", () => {
  assert.equal(searchIndex(index, "drapeaux").quizzes[0].id, "drapeaux-monde");
  const france = searchIndex(index, "France");
  assert.ok(france.entries.some((entry) => entry.quiz.id === "pays-monde" && entry.title === "France"));
  assert.ok(searchIndex(index, "Turdus merula").entries.some((entry) => entry.title === "Merle noir"));
});

test("short and unknown queries return nothing", () => {
  assert.deepEqual(searchIndex(index, "m"), { quizzes: [], entries: [], totalEntries: 0 });
  assert.equal(searchIndex(index, "zzqxw").totalEntries, 0);
  assert.equal(searchIndex(index, "zzqxw").quizzes.length, 0);
});

test("a quiz that failed to load is still found by name", () => {
  const leaf = collectAllLeaves(domains)[0];
  const partial = buildSearchIndex([{ leaf, category: null }]);
  assert.equal(searchIndex(partial, "oiseaux").quizzes[0].id, "oiseaux-francais");
});

test("last quiz falls back to the last discovered quiz", () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  assert.equal(loadLastQuiz(storage), "");
  map.set("quiquiz:stats:v1", JSON.stringify({ playedCategories: ["nuages", "fossiles"] }));
  assert.equal(loadLastQuiz(storage), "fossiles");
  saveLastQuiz("animaux", storage);
  assert.equal(loadLastQuiz(storage), "animaux");
  map.set("quiquiz:last:v1", "{oops");
  assert.equal(loadLastQuiz(storage), "fossiles");
});
