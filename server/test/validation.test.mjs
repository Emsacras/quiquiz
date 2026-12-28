import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  CATALOG_ID_ALIASES,
  VALIDATIONS_KEY,
  catalogValidationState,
  gameQuizIdFromFichier,
  getGroupRecord,
  getQuizRecord,
  isCatalogLeafValidated,
  isDomainValidated,
  isFolderValidated,
  isGroupValidated,
  isPerfectPass,
  isQuizValidated,
  isRegionValidated,
  mergeValidations,
  pickGroupTestQuestions,
  pickQuizTestQuestions,
  readValidations,
  recordTestAttempt,
  resolveGameQuizId,
  writeValidations,
} from "../../public/js/validation.js";
import { collectAllLeaves, playableLeaves } from "../../public/js/catalog-nav.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8"));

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

function loadQuizGroups(fichier) {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "public", fichier), "utf8"));
  if (!Array.isArray(raw.groupes) || !raw.groupes.length) return [];
  if (typeof raw.groupes[0] === "string") {
    return raw.groupes.map((groupFile) => {
      const group = JSON.parse(fs.readFileSync(path.join(root, "public", groupFile), "utf8"));
      return String(group.id);
    });
  }
  return raw.groupes.map((group) => String(group.id));
}

function realGroupsByQuizId() {
  const leaves = playableLeaves(collectAllLeaves(catalog.domains));
  const map = {};
  for (const leaf of leaves) {
    const gameId = gameQuizIdFromFichier(leaf.fichier);
    map[gameId] = loadQuizGroups(leaf.fichier);
  }
  return map;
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

function passQuiz(storage, quizId, total = 20, now = 1_000) {
  return recordTestAttempt(
    { quizId, score: total, total },
    { storage, catalog, now },
  );
}

function passGroup(storage, quizId, groupId, total = 10, now = 1_000) {
  return recordTestAttempt(
    { quizId, groupId, score: total, total },
    { storage, catalog, now },
  );
}

test("perfect pass requires 100 percent and a positive total", () => {
  assert.equal(isPerfectPass(20, 20), true);
  assert.equal(isPerfectPass(19, 20), false);
  assert.equal(isPerfectPass(0, 0), false);
  assert.equal(isPerfectPass(10, 0), false);
  assert.equal(isPerfectPass(5, 10), false);
});

test("resolves catalog ids and aliases to game file ids", () => {
  assert.equal(resolveGameQuizId("oiseaux-france", catalog), "oiseaux-francais");
  assert.equal(resolveGameQuizId("oiseaux-francais", catalog), "oiseaux-francais");
  assert.equal(resolveGameQuizId("reptiles", catalog), "reptiles-france");
  assert.equal(resolveGameQuizId("plantes", catalog), "plantes-france");
  assert.equal(resolveGameQuizId("pays-monde-quiz", catalog), "pays-monde");
  assert.equal(resolveGameQuizId("capitales"), "capitales-monde");
  assert.equal(CATALOG_ID_ALIASES["oiseaux-france"], "oiseaux-francais");

  const leaves = playableLeaves(collectAllLeaves(catalog.domains));
  assert.equal(leaves.length, 20);
  for (const leaf of leaves) {
    const gameId = gameQuizIdFromFichier(leaf.fichier);
    assert.equal(resolveGameQuizId(leaf.id, catalog), gameId);
    assert.equal(resolveGameQuizId(gameId, catalog), gameId);
  }
});

test("reads and writes validations in local storage", () => {
  const storage = memoryStorage();
  assert.deepEqual(readValidations(storage), { quizzes: {}, groups: {} });

  const written = writeValidations(
    {
      quizzes: {
        "oiseaux-francais": {
          validated: true,
          firstValidatedAt: 42,
          bestScore: 20,
          bestTotal: 20,
          attempts: 1,
          lastAttemptAt: 42,
        },
      },
      groups: {},
    },
    storage,
  );
  assert.equal(written, true);
  const stored = JSON.parse(storage.getItem(VALIDATIONS_KEY));
  assert.equal(stored.quizzes["oiseaux-francais"].validated, true);
  assert.equal(readValidations(storage).quizzes["oiseaux-francais"].bestScore, 20);
});

test("blocked storage stays readable and does not throw", () => {
  const storage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.deepEqual(readValidations(storage), { quizzes: {}, groups: {} });
  assert.equal(writeValidations({ quizzes: {}, groups: {} }, storage), false);
  const result = recordTestAttempt(
    { quizId: "nuages", score: 20, total: 20 },
    { storage, catalog, now: 10 },
  );
  assert.equal(result.passed, true);
  assert.equal(isQuizValidated("nuages", [], { storage, catalog }), false);
});

test("records attempts under the game file id, including catalog aliases", () => {
  const storage = memoryStorage();
  const result = recordTestAttempt(
    { quizId: "oiseaux-france", score: 20, total: 20 },
    { storage, catalog, now: 50 },
  );
  assert.equal(result.quizId, "oiseaux-francais");
  assert.equal(result.passed, true);
  const data = readValidations(storage);
  assert.equal(data.quizzes["oiseaux-francais"].validated, true);
  assert.equal(data.quizzes["oiseaux-france"], undefined);
  assert.equal(getQuizRecord("oiseaux-france", { storage, catalog }).validated, true);
});

test("a failed or abandoned test does not validate, and a later fail keeps a previous pass", () => {
  const storage = memoryStorage();
  const fail = recordTestAttempt(
    { quizId: "nuages", score: 19, total: 20 },
    { storage, catalog, now: 1 },
  );
  assert.equal(fail.passed, false);
  assert.equal(isQuizValidated("nuages", realGroupsByQuizId().nuages, { storage, catalog }), false);

  const abandoned = recordTestAttempt(
    { quizId: "nuages", score: 20, total: 20, abandoned: true },
    { storage, catalog, now: 2 },
  );
  assert.equal(abandoned.passed, false);
  assert.equal(getQuizRecord("nuages", { storage, catalog }).attempts, 2);
  assert.equal(getQuizRecord("nuages", { storage, catalog }).bestTotal, 20);
  assert.equal(getQuizRecord("nuages", { storage, catalog }).bestScore, 19);

  passQuiz(storage, "nuages", 20, 3);
  assert.equal(isQuizValidated("nuages", [], { storage, catalog }), true);

  recordTestAttempt(
    { quizId: "nuages", score: 10, total: 20 },
    { storage, catalog, now: 4 },
  );
  const record = getQuizRecord("nuages", { storage, catalog });
  assert.equal(record.validated, true);
  assert.equal(record.firstValidatedAt, 3);
  assert.equal(record.attempts, 4);
  assert.equal(record.bestScore, 20);
  assert.equal(record.bestTotal, 20);
});

test("quiz is validated by a perfect quiz test or by every group", () => {
  const storage = memoryStorage();
  const groups = realGroupsByQuizId()["reptiles-france"];
  assert.deepEqual(groups, ["murs", "sec", "eau", "montagne", "mer"]);

  assert.equal(isQuizValidated("reptiles", groups, { storage, catalog }), false);

  passGroup(storage, "reptiles", "murs", 7, 10);
  passGroup(storage, "reptiles", "sec", 10, 11);
  passGroup(storage, "reptiles", "eau", 5, 12);
  passGroup(storage, "reptiles", "montagne", 8, 13);
  assert.equal(isGroupValidated("reptiles-france", "murs", { storage, catalog }), true);
  assert.equal(isQuizValidated("reptiles-france", groups, { storage, catalog }), false);

  passGroup(storage, "reptiles-france", "mer", 5, 14);
  assert.equal(isQuizValidated("reptiles", groups, { storage, catalog }), true);
  assert.equal(getQuizRecord("reptiles-france", { storage, catalog }).validated, false);

  const other = memoryStorage();
  passQuiz(other, "reptiles", 20, 20);
  assert.equal(isQuizValidated("reptiles-france", groups, { storage: other, catalog }), true);
});

test("folder, domain, and region badges are derived from child quizzes", () => {
  const storage = memoryStorage();
  const groupsByQuizId = realGroupsByQuizId();
  const opts = { storage, catalog };

  assert.equal(isFolderValidated(catalog, "animaux", groupsByQuizId, opts), false);
  passQuiz(storage, "oiseaux-france", 20, 1);
  assert.equal(isCatalogLeafValidated(catalog, "oiseaux-france", groupsByQuizId, opts), true);
  assert.equal(isFolderValidated(catalog, "animaux", groupsByQuizId, opts), false);

  passQuiz(storage, "oiseaux-royaume-uni", 20, 2);
  assert.equal(isCatalogLeafValidated(catalog, "oiseaux-royaume-uni", groupsByQuizId, opts), true);
  assert.equal(isFolderValidated(catalog, "animaux", groupsByQuizId, opts), false);

  const franceQuizzes = playableLeaves(collectAllLeaves(catalog.domains)).filter((leaf) =>
    leaf.regions.includes("france"),
  );
  for (const [index, leaf] of franceQuizzes.entries()) {
    passQuiz(storage, leaf.id, 20, 10 + index);
  }
  assert.equal(isRegionValidated(catalog, "france", groupsByQuizId, opts), true);
  assert.equal(isRegionValidated(catalog, "monde", groupsByQuizId, opts), false);
  assert.equal(isDomainValidated(catalog, "plantes-champignons", groupsByQuizId, opts), false);

  const remaining = playableLeaves(collectAllLeaves(catalog.domains)).filter(
    (leaf) => !isCatalogLeafValidated(catalog, leaf.id, groupsByQuizId, opts),
  );
  for (const [index, leaf] of remaining.entries()) {
    passQuiz(storage, gameQuizIdFromFichier(leaf.fichier), 20, 100 + index);
  }

  const state = catalogValidationState(catalog, groupsByQuizId, opts);
  assert.equal(state.folders.animaux, true);
  assert.equal(state.folders["plantes-champignons"], true);
  assert.equal(state.folders.geographie, true);
  assert.equal(state.folders["sciences-terre"], true);
  assert.equal(state.regions.france, true);
  assert.equal(state.regions["royaume-uni"], true);
  assert.equal(state.regions.monde, true);
  assert.equal(Object.keys(state.quizzes).length, 20);
  assert.equal(Object.values(state.quizzes).every(Boolean), true);
});

test("folder validation can come from group passes on every child quiz", () => {
  const storage = memoryStorage();
  const groupsByQuizId = realGroupsByQuizId();
  const opts = { storage, catalog };

  for (const groupId of groupsByQuizId["oiseaux-francais"]) {
    passGroup(storage, "oiseaux-francais", groupId, 10, 1);
  }
  assert.equal(isQuizValidated("oiseaux-francais", groupsByQuizId["oiseaux-francais"], opts), true);
  assert.equal(isFolderValidated(catalog, "animaux", groupsByQuizId, opts), false);

  for (const groupId of groupsByQuizId["oiseaux-royaume-uni"]) {
    passGroup(storage, "oiseaux-royaume-uni", groupId, 10, 2);
  }
  assert.equal(isQuizValidated("oiseaux-royaume-uni", groupsByQuizId["oiseaux-royaume-uni"], opts), true);
  assert.equal(isFolderValidated(catalog, "animaux", groupsByQuizId, opts), false);
  assert.equal(getGroupRecord("oiseaux-france", "jardin", opts).validated, true);
});

test("region mix ids and unknown folders are not treated as validated quizzes", () => {
  const storage = memoryStorage();
  const groupsByQuizId = realGroupsByQuizId();
  passQuiz(storage, "nuages", 20, 1);
  assert.equal(isFolderValidated(catalog, "nuages", groupsByQuizId, { storage, catalog }), false);
  assert.equal(isRegionValidated(catalog, "region-france", groupsByQuizId, { storage, catalog }), false);
  assert.equal(isQuizValidated("region-france", [], { storage, catalog }), false);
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

test("merge keeps a validation earned on either side and never invents quiz ids", () => {
  const local = {
    quizzes: {
      "reptiles-france": {
        validated: true,
        firstValidatedAt: 100,
        bestScore: 18,
        bestTotal: 20,
        attempts: 2,
        lastAttemptAt: 200,
      },
    },
    groups: {
      "reptiles-france::murs": {
        validated: false,
        firstValidatedAt: 0,
        bestScore: 8,
        bestTotal: 10,
        attempts: 1,
        lastAttemptAt: 150,
      },
    },
  };
  const remote = {
    quizzes: {
      "reptiles-france": {
        validated: false,
        firstValidatedAt: 0,
        bestScore: 20,
        bestTotal: 20,
        attempts: 4,
        lastAttemptAt: 300,
      },
      "oiseaux-francais": {
        validated: true,
        firstValidatedAt: 50,
        bestScore: 20,
        bestTotal: 20,
        attempts: 1,
        lastAttemptAt: 50,
      },
    },
    groups: {
      "reptiles-france::murs": {
        validated: true,
        firstValidatedAt: 180,
        bestScore: 10,
        bestTotal: 10,
        attempts: 3,
        lastAttemptAt: 180,
      },
    },
  };
  const merged = mergeValidations(local, remote);
  assert.equal(merged.quizzes["reptiles-france"].validated, true);
  assert.equal(merged.quizzes["reptiles-france"].firstValidatedAt, 100);
  assert.equal(merged.quizzes["reptiles-france"].bestScore, 20);
  assert.equal(merged.quizzes["reptiles-france"].bestTotal, 20);
  assert.equal(merged.quizzes["reptiles-france"].attempts, 4);
  assert.equal(merged.quizzes["oiseaux-francais"].validated, true);
  assert.equal(merged.groups["reptiles-france::murs"].validated, true);
  assert.equal(merged.groups["reptiles-france::murs"].bestScore, 10);
  assert.equal(merged.groups["reptiles-france::murs"].attempts, 3);
  assert.equal(Object.keys(merged.quizzes).sort().join(","), "oiseaux-francais,reptiles-france");
  assert.equal("plantes-france" in merged.quizzes, false);

  const wiped = mergeValidations(merged, { quizzes: { "reptiles-france": { validated: false, attempts: 1 } }, groups: {} });
  assert.equal(wiped.quizzes["reptiles-france"].validated, true);
  assert.equal(wiped.quizzes["oiseaux-francais"].validated, true);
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
