import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  browserImageUrl,
  isFlagPoolItem,
  isFlagPoolTitle,
  outlineItemsFromPool,
} from "../../public/js/images.js";
import {
  descriptionModeText,
  shouldRecordTrainingScore,
  sortCardKey,
  textContainsAnswer,
} from "../../public/js/quiz-play.js";
import { getBest, recordScore } from "../../public/js/scores.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function loadQuestions(file) {
  const data = JSON.parse(fs.readFileSync(path.join(root, "public/data", file), "utf8"));
  const questions = [];
  for (const group of data.groupes || []) {
    for (const question of group.questions || []) questions.push(question);
  }
  return questions;
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

test("country outlines reject stored flag titles and keep real maps", () => {
  assert.equal(isFlagPoolTitle("Flag:us"), true);
  assert.equal(isFlagPoolTitle("File:Flag of the United States.svg"), true);
  assert.equal(isFlagPoolTitle("File:Usa edcp location map.svg"), false);
  assert.equal(
    isFlagPoolItem({
      title: "Flag:fr",
      url: "/api/media/france/e57d0cfaad12cf6d.png",
      sourceUrl: "https://flagcdn.com/w1280/fr.png",
    }),
    true,
  );

  const kept = outlineItemsFromPool([
    { title: "Flag:us", url: "/api/media/united-states/f7b54a8bb6af0873.png" },
    { title: "File:Usa edcp location map.svg", url: "https://upload.wikimedia.org/wikipedia/commons/a/a1/map.svg" },
    { title: "File:Arica Departament (Chile) (1911-1921).svg", url: "/api/media/chile/abcd1234.png" },
  ]);
  assert.deepEqual(
    kept.map((item) => item.title),
    ["File:Usa edcp location map.svg", "File:Arica Departament (Chile) (1911-1921).svg"],
  );
  assert.equal(outlineItemsFromPool([{ title: "Flag:us", url: "/api/media/united-states/x.png" }]).length, 0);
  assert.equal(
    browserImageUrl(
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/Blank_schematic_map_of_the_United_States_%28opt%29.svg/1920px-Blank_schematic_map_of_the_United_States_%28opt%29.svg.png",
    ),
    "https://upload.wikimedia.org/wikipedia/commons/thumb/0/06/Blank_schematic_map_of_the_United_States_%28opt%29.svg/1920px-Blank_schematic_map_of_the_United_States_%28opt%29.svg.png",
  );
});

test("sort cards stay distinct when Capitales and Drapeaux reuse ids", () => {
  const capitals = loadQuestions("capitales-monde.json");
  const flags = loadQuestions("drapeaux-monde.json");
  assert.equal(capitals.length, 170);
  assert.equal(new Set(capitals.map((question) => question.id)).size, 100);
  assert.equal(flags.length, 197);
  assert.equal(new Set(flags.map((question) => question.id)).size, 111);

  const capitalKeys = capitals.map((_, index) => sortCardKey(index));
  const flagKeys = flags.map((_, index) => sortCardKey(index));
  assert.equal(new Set(capitalKeys).size, capitals.length);
  assert.equal(new Set(flagKeys).size, flags.length);
});

test("description mode hides flag answers and the leaking capital names", () => {
  const flags = loadQuestions("drapeaux-monde.json");
  const capitals = loadQuestions("capitales-monde.json");
  const countries = loadQuestions("pays-monde.json");
  const countryDescriptions = new Map(countries.map((question) => [question.nom_commun, question.description]));

  assert.equal(flags.length, 197);
  for (const question of flags) {
    assert.equal(textContainsAnswer(question.description, question.nom_commun), true);
    const shown = descriptionModeText(question, { quizId: "drapeaux-monde", countryDescriptions });
    assert.equal(shown, question.indice);
    assert.equal(textContainsAnswer(shown, question.nom_commun), false);
  }

  const leaking = capitals.filter((question) => textContainsAnswer(question.description, question.nom_commun));
  assert.equal(leaking.length, 11);
  for (const question of leaking) {
    const shown = descriptionModeText(question, { quizId: "capitales-monde", countryDescriptions });
    assert.equal(shown, countryDescriptions.get(question.pays));
    assert.equal(textContainsAnswer(shown, question.nom_commun), false);
  }

  const paris = capitals.find((question) => question.nom_commun === "Paris");
  assert.equal(
    descriptionModeText(paris, { quizId: "capitales-monde", countryDescriptions }),
    paris.description,
  );
});

test("replaying missed questions leaves the mélange record untouched", () => {
  globalThis.localStorage = memoryStorage();
  const first = recordScore("oiseaux-francais", "melange", 35, 40, "qcm");
  assert.equal(first.improved, true);
  assert.equal(shouldRecordTrainingScore(true), false);
  assert.equal(shouldRecordTrainingScore(false), true);
  if (shouldRecordTrainingScore(true)) {
    recordScore("oiseaux-francais", "melange", 5, 5, "qcm");
  }
  assert.deepEqual(getBest("oiseaux-francais", "melange", "qcm"), { score: 35, total: 40 });
});
