import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { creditLabel, getSpeciesImages, metaForUrl } from "../../public/js/images.js";

const require = createRequire(import.meta.url);
const { loadQuizEntries } = require("../services/testStockCatalog");
const { collectEntryPhotos } = require("../services/testPhotoSearch");

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pub = (rel) => path.join(root, "public", rel);

const LOT2 = [
  ["departements", 101, "carte"],
  ["constellations", 88, "sky"],
  ["panneaux-routiers", 47, "sign"],
  ["pictogrammes", 54, "pictogram"],
];

test("lot 2 quizzes keep a complete recounted list and a local image", async () => {
  for (const [quizId, count, kind] of LOT2) {
    const quiz = loadQuizEntries(quizId);
    assert.equal(quiz.entries.length, count, quizId);
    assert.equal(quiz.kind, kind, quizId);
    assert.ok(quiz.entries.length >= 40, quizId);
    const answers = new Set();
    for (const entry of quiz.entries) {
      assert.ok(entry.image.startsWith("/assets/lot2/"), entry.entryKey);
      assert.equal(entry.image.includes(entry.nomCommun), false, entry.image);
      assert.ok(fs.existsSync(pub(entry.image.slice(1))), entry.image);
      assert.ok(entry.credit?.artist, entry.entryKey);
      assert.equal(answers.has(entry.reponse), false, entry.reponse);
      answers.add(entry.reponse);
      const collected = await collectEntryPhotos(entry);
      assert.equal(collected.today.length, 1);
      assert.equal(collected.today[0].url, entry.image);
    }
  }
});

test("fixed quiz credits survive the absolute image URL shown in the page", async () => {
  const quiz = JSON.parse(fs.readFileSync(pub("data/departements.json"), "utf8"));
  const question = quiz.groupes[0].questions[0];
  const result = await getSpeciesImages(question.nom_scientifique, {
    kind: "carte",
    imageUrl: question.image,
    credit: question.credit,
  });
  assert.deepEqual(result.urls, [question.image]);
  const meta = metaForUrl(`http://127.0.0.1:4789${question.image}`);
  assert.equal(creditLabel(meta, "carte"), question.credit.label);
  assert.match(question.credit.label, /IGN/);
});

test("department maps do not print the department name", () => {
  const quiz = loadQuizEntries("departements");
  for (const entry of quiz.entries) {
    const svg = fs.readFileSync(pub(entry.image.slice(1)), "utf8");
    assert.equal(svg.includes(entry.nomCommun), false, entry.nomCommun);
    assert.equal(/<text/i.test(svg), false, entry.nomCommun);
  }
});
