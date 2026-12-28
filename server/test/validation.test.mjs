import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  VALIDATIONS_KEY,
  pickGroupTestQuestions,
  pickQuizTestQuestions,
  purgeLegacyValidations,
} from "../../public/js/validation.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

function loadQuizQuestions(fichier) {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "public", fichier), "utf8"));
  if (!Array.isArray(raw.groupes) || !raw.groupes.length) return [];
  if (typeof raw.groupes[0] === "string") {
    return raw.groupes.flatMap((groupFile) => {
      const group = JSON.parse(fs.readFileSync(path.join(root, "public", groupFile), "utf8"));
      return (group.questions || []).map((question) => ({
        ...question,
        groupe: question.groupe || group.id,
      }));
    });
  }
  return raw.groupes.flatMap((group) =>
    (group.questions || []).map((question) => ({
      ...question,
      groupe: question.groupe || group.id,
    })),
  );
}

function seededRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

test("purges only the legacy validation badges", () => {
  const storage = memoryStorage({
    [VALIDATIONS_KEY]: JSON.stringify({ quizzes: { "reptiles-france": { validated: true } }, groups: {} }),
    "quiquiz:score:reptiles-france:facile": JSON.stringify({ score: 8, total: 10 }),
  });
  purgeLegacyValidations(storage);
  assert.equal(storage.getItem(VALIDATIONS_KEY), null);
  assert.ok(storage.getItem("quiquiz:score:reptiles-france:facile"));
  purgeLegacyValidations({
    removeItem() {
      throw new Error("blocked");
    },
  });
});

test("group test uses 10 questions, or every question when the group is smaller", () => {
  const reptiles = loadQuizQuestions("data/reptiles-france.json");
  const eau = pickGroupTestQuestions(reptiles, "eau", seededRng(1));
  const sec = pickGroupTestQuestions(reptiles, "sec", seededRng(2));
  assert.equal(eau.length, 5);
  assert.equal(eau.every((question) => question.groupe === "eau"), true);
  assert.equal(sec.length, 10);
  assert.equal(sec.every((question) => question.groupe === "sec"), true);
  assert.equal(new Set(sec.map((question) => question.id)).size, 10);
});

test("quiz test draws 20 existing questions across groups and difficulties", () => {
  const reptiles = loadQuizQuestions("data/reptiles-france.json");
  const picked = pickQuizTestQuestions(reptiles, seededRng(3));
  const poolIds = new Set(reptiles.map((question) => question.id));
  assert.equal(picked.length, 20);
  assert.equal(picked.every((question) => poolIds.has(question.id)), true);
  assert.equal(new Set(picked.map((question) => question.id)).size, 20);
  for (const groupId of ["murs", "sec", "eau", "montagne", "mer"]) {
    assert.equal(picked.some((question) => question.groupe === groupId), true);
  }
  for (const level of ["facile", "moyen", "difficile"]) {
    assert.equal(picked.some((question) => question.difficulte === level), true);
  }

  const birds = loadQuizQuestions("data/oiseaux-francais.json");
  const birdPick = pickQuizTestQuestions(birds, seededRng(4));
  assert.equal(birdPick.length, 20);
  assert.equal(birdPick.every((question) => birds.some((item) => item.id === question.id)), true);
  for (const groupId of ["jardin", "eau", "rapaces", "littoral", "montagne"]) {
    assert.equal(birdPick.some((question) => question.groupe === groupId), true);
  }
});
