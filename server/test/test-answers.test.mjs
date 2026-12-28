import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { VARIANT_FAMILIES } from "../../public/js/variant-families.js";

const require = createRequire(import.meta.url);
const { loadQuizEntries, listQuizIds } = require("../services/testStockCatalog");
const {
  normalizeAnswer,
  answerForms,
  oneEditApart,
  matchesWrittenAnswer,
  birdFamilies,
  isCloseNeighbour,
  closeChoices,
} = require("../services/testAnswers");

const quizzes = new Map(listQuizIds().map((id) => [id, loadQuizEntries(id)]));

function find(quizId, name) {
  const quiz = quizzes.get(quizId);
  const entry = quiz.entries.find((item) => item.nomCommun === name);
  assert.ok(entry, `${quizId}: ${name}`);
  return { quiz, entry, check: (input) => matchesWrittenAnswer(input, entry, quiz) };
}

test("normalization ignores accents, case, hyphens, apostrophes, œ and parentheses", () => {
  assert.equal(normalizeAnswer("  MÉSANGE   bleue "), "mesange bleue");
  assert.equal(normalizeAnswer("Œuf de dinosaure"), "oeuf de dinosaure");
  assert.equal(normalizeAnswer("Loutre d’Europe"), normalizeAnswer("loutre d'europe"));
  assert.equal(normalizeAnswer("Busard Saint-Martin"), "busard saint martin");
  assert.deepEqual(answerForms("Tuba (ébauche)"), ["tuba (ebauche)", "tuba"]);
  assert.equal(find("mammiferes-france", "Loutre d'Europe").check("LOUTRE D EUROPE"), true);
  assert.equal(find("nuages", "Tuba (ébauche)").check("tuba"), true);
  assert.equal(find("nuages", "Tuba (ébauche)").check("Tuba (ébauche)"), true);
  assert.equal(find("fossiles", "Œuf de dinosaure").check("oeuf de dinosaure"), true);
});

test("the full name is required and the scientific name is accepted", () => {
  const merle = find("oiseaux-francais", "Merle noir");
  assert.equal(merle.check("Merle noir"), true);
  assert.equal(merle.check("turdus merula"), true);
  assert.equal(merle.check("Merle"), false);
  assert.equal(merle.check("Turdus"), false);
  assert.equal(merle.check(""), false);
});

test("one typo is forgiven on names of six letters or more", () => {
  const merle = find("oiseaux-francais", "Merle noir");
  assert.equal(merle.check("Merle noire"), true);
  assert.equal(merle.check("Merl noir"), true);
  assert.equal(merle.check("Marle noir"), true);
  assert.equal(merle.check("Marle noire"), false);
  const brochet = find("poissons-france", "Brochet");
  assert.equal(brochet.check("Broche"), true);
  const rome = find("capitales-monde", "Rome");
  assert.equal(rome.check("Rone"), false);
  const paris = find("capitales-monde", "Paris");
  assert.equal(paris.check("Pariss"), false);
});

test("another answer of the quiz is never forgiven as a typo", () => {
  assert.equal(find("pays-monde", "Islande").check("Irlande"), false);
  assert.equal(find("pays-monde", "Irlande").check("Islande"), false);
  let pairs = 0;
  for (const quiz of quizzes.values()) {
    const forms = quiz.entries.map((entry) => ({ entry, form: normalizeAnswer(entry.nomCommun) }));
    for (const a of forms) {
      for (const b of forms) {
        if (a === b || !oneEditApart(a.form, b.form)) continue;
        pairs += 1;
        assert.equal(matchesWrittenAnswer(b.entry.nomCommun, a.entry, quiz), false, `${a.form} / ${b.form}`);
      }
    }
  }
  assert.ok(pairs > 0);
});

test("every entry accepts its own names and gets four close choices", () => {
  for (const quiz of quizzes.values()) {
    const names = new Set(quiz.entries.map((entry) => entry.nomCommun));
    for (const entry of quiz.entries) {
      assert.equal(matchesWrittenAnswer(entry.nomCommun, entry, quiz), true, entry.nomCommun);
      assert.equal(matchesWrittenAnswer(entry.nomScientifique, entry, quiz), true, entry.nomScientifique);
      const choices = closeChoices(entry, quiz);
      assert.equal(new Set(choices).size, 4, entry.nomCommun);
      assert.ok(choices.includes(entry.nomCommun));
      assert.ok(choices.every((choice) => names.has(choice)));
    }
  }
});

test("correction reads the quiz answer field, not only the common name", () => {
  const quiz = {
    entries: [
      {
        entryKey: "a",
        nomCommun: "Notre-Dame de Paris",
        nomScientifique: "Notre-Dame de Paris",
        champReponse: "style",
        reponse: "Gothique",
        kind: "species",
      },
      {
        entryKey: "b",
        nomCommun: "Opéra Garnier",
        nomScientifique: "Opéra Garnier",
        champReponse: "style",
        reponse: "Éclectique",
        kind: "species",
      },
    ],
  };
  const entry = quiz.entries[0];
  assert.equal(matchesWrittenAnswer("Gothique", entry, quiz), true);
  assert.equal(matchesWrittenAnswer("gothique", entry, quiz), true);
  assert.equal(matchesWrittenAnswer("Notre-Dame de Paris", entry, quiz), false);
  assert.equal(matchesWrittenAnswer("Eclectique", entry, quiz), false);
  const sculptor = {
    entries: [
      { entryKey: "s", nomCommun: "Le Penseur", champReponse: "sculpteur", reponse: "Auguste Rodin", kind: "species" },
    ],
  };
  assert.equal(matchesWrittenAnswer("Auguste Rodin", sculptor.entries[0], sculptor), true);
  assert.equal(matchesWrittenAnswer("Le Penseur", sculptor.entries[0], sculptor), false);
});

test("department numbers, 2A, 2B and chemical symbols compare exactly", () => {
  const quiz = {
    entries: [
      { entryKey: "dept", nomCommun: "Corse-du-Sud", champReponse: "code", reponse: "2A", correctionExacte: true },
      { entryKey: "hb", nomCommun: "Haute-Corse", champReponse: "code", reponse: "2B", correctionExacte: true },
      { entryKey: "num", nomCommun: "Paris", champReponse: "code", reponse: "75", correctionExacte: true },
      { entryKey: "na", nomCommun: "Sodium", champReponse: "symbole", reponse: "Na", correctionExacte: true },
    ],
  };
  assert.equal(matchesWrittenAnswer("2A", quiz.entries[0], quiz), true);
  assert.equal(matchesWrittenAnswer("2a", quiz.entries[0], quiz), false);
  assert.equal(matchesWrittenAnswer("2B", quiz.entries[1], quiz), true);
  assert.equal(matchesWrittenAnswer("2b", quiz.entries[1], quiz), false);
  assert.equal(matchesWrittenAnswer("75", quiz.entries[2], quiz), true);
  assert.equal(matchesWrittenAnswer("75 ", quiz.entries[2], quiz), true);
  assert.equal(matchesWrittenAnswer("075", quiz.entries[2], quiz), false);
  assert.equal(matchesWrittenAnswer("Na", quiz.entries[3], quiz), true);
  assert.equal(matchesWrittenAnswer("na", quiz.entries[3], quiz), false);
  assert.equal(matchesWrittenAnswer("NA", quiz.entries[3], quiz), false);
  assert.equal(matchesWrittenAnswer("Ma", quiz.entries[3], quiz), false);
  const ifTree = find("plantes-france", "If");
  assert.equal(ifTree.check("if"), true);
});

test("existing quizzes still answer with the common name", () => {
  for (const quiz of quizzes.values()) {
    assert.equal(quiz.champReponse, "nom_commun");
    for (const entry of quiz.entries) {
      assert.equal(entry.reponse, entry.nomCommun);
      assert.equal(entry.correctionExacte, false);
    }
  }
});

test("close choices use genus, first word and bird family before group and difficulty", () => {
  assert.equal(birdFamilies().size, VARIANT_FAMILIES.flat().length);
  const { quiz, entry } = find("oiseaux-francais", "Merle noir");
  const grive = find("oiseaux-francais", "Grive musicienne").entry;
  assert.equal(isCloseNeighbour(entry, grive), true);
  const byName = new Map(quiz.entries.map((item) => [item.nomCommun, item]));
  for (const choice of closeChoices(entry, quiz)) {
    if (choice !== entry.nomCommun) assert.equal(isCloseNeighbour(entry, byName.get(choice)), true, choice);
  }

  const minerals = quizzes.get("rochers-mineraux");
  const mineral = minerals.entries.find(
    (item) =>
      !minerals.entries.some((other) => other !== item && isCloseNeighbour(item, other)) &&
      minerals.entries.filter((other) => other !== item && other.groupId === item.groupId && other.difficulte === item.difficulte)
        .length >= 3,
  );
  const mineralByName = new Map(minerals.entries.map((item) => [item.nomCommun, item]));
  for (const choice of closeChoices(mineral, minerals)) {
    const other = mineralByName.get(choice);
    assert.equal(other.groupId, mineral.groupId);
    assert.equal(other.difficulte, mineral.difficulte);
  }
});
