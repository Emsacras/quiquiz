import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createRequire } from "node:module";
import {
  browserImageUrl,
  creditHref,
  creditLabel,
  getSpeciesImages,
  metaForUrl,
} from "../../public/js/images.js";
import { countryOutlineUrl } from "../../public/js/country-outlines.js";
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

test("all 197 countries have a fixed outline and never search online", async () => {
  const countries = loadQuestions("pays-monde.json");
  assert.equal(countries.length, 197);

  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    throw new Error("no network for outlines");
  };
  try {
    const seen = new Set();
    for (const question of countries) {
      const url = countryOutlineUrl(question.nom_scientifique);
      assert.ok(url, `missing outline for ${question.nom_scientifique}`);
      assert.equal(seen.has(url), false, `duplicate outline ${url}`);
      seen.add(url);

      const svg = fs.readFileSync(path.join(root, "public", url), "utf8");
      assert.match(svg, /^<svg [^>]*width="800" height="600"/);
      assert.match(svg, /<path [^>]*d="M\d+ \d+l/);
      assert.doesNotMatch(svg, /<(text|image|use|script|title)\b/);
      assert.equal((svg.match(/<path\b/g) || []).length, 1);
      assert.deepEqual(new Set(svg.match(/#[0-9a-f]{6}/gi)), new Set(["#eef3fb", "#1f3f7a"]));

      const result = await getSpeciesImages(question.nom_scientifique, { kind: "map" });
      assert.deepEqual(result.urls, [url]);
    }
    const files = fs.readdirSync(path.join(root, "public/assets/contours")).filter((f) => f.endsWith(".svg"));
    assert.equal(files.length, 197);
    assert.deepEqual((await getSpeciesImages("Atlantis", { kind: "map" })).urls, []);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(calls, []);

  const meta = metaForUrl("https://quiquiz.fr/assets/contours/united-states.svg");
  assert.equal(meta.title, "");
  assert.equal(creditLabel(meta, "carte"), "Carte : Natural Earth · domaine public");
  assert.equal(creditLabel(meta, "photo"), "Carte : Natural Earth · domaine public");
  assert.equal(creditHref(meta), "https://www.naturalearthdata.com/");
});

test("duel questions for country outlines use the fixed silhouette", async () => {
  const require = createRequire(import.meta.url);
  const { buildDuelPack, attachSharedImage } = require("../services/duelPackService.js");
  const { pack } = buildDuelPack({ categoryId: "pays-monde", seed: "outlines" });
  const question = await attachSharedImage(pack[0], "outlines");
  assert.equal(question.imageUrl, countryOutlineUrl(question.nom_scientifique));
  assert.match(question.imageCredit, /Natural Earth/);
});

test("Commons thumbnails on thumb.wikimedia.org load from upload.wikimedia.org", () => {
  assert.equal(
    browserImageUrl("https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/a.svg/1920px-a.svg.png"),
    "https://upload.wikimedia.org/wikipedia/commons/thumb/0/06/a.svg/1920px-a.svg.png",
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
