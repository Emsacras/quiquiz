import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { diplomaContent, diplomaDate, diplomaTitle, shareDiploma } from "../../public/js/diplome.js";

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-diploma-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const require = createRequire(import.meta.url);
const { diplomasFor, diplomasForUser, diplomaPseudo, categories } = require("../services/diplomas");
const { createTestEngine } = require("../services/testEngine");
const { createUser } = require("../services/userStore");

const pass = (day) => ({ attempts: {}, passedAt: Date.parse(`${day}T12:00:00Z`), passedDay: day });

test("a diploma needs every Or test of the category", () => {
  const geo = categories().find((category) => category.id === "geographie");
  assert.equal(geo.quizIds.length, 3);
  const records = {};
  for (const id of geo.quizIds) {
    records[`${id}:bronze`] = pass("2026-12-01");
    records[`${id}:argent`] = pass("2026-12-02");
  }
  records[`${geo.quizIds[0]}:or`] = pass("2026-12-20");
  records[`${geo.quizIds[1]}:or`] = pass("2026-12-28");
  let diploma = diplomasFor(records, "Lolo").find((item) => item.categoryId === "geographie");
  assert.equal(diploma.earned, false);
  assert.equal(diploma.passed, 2);
  assert.equal("pseudo" in diploma, false);

  records[`${geo.quizIds[2]}:or`] = pass("2026-12-10");
  diploma = diplomasFor(records, "Lolo").find((item) => item.categoryId === "geographie");
  assert.equal(diploma.earned, true);
  assert.equal(diploma.day, "2026-12-28");
  assert.equal(diploma.pseudo, "Lolo");
  assert.equal(categories().reduce((sum, category) => sum + category.quizIds.length, 0), 20);
});

test("a diploma already earned stays earned when a category grows", () => {
  const geo = categories().find((category) => category.id === "geographie");
  const records = Object.fromEntries(geo.quizIds.map((id) => [`${id}:or`, pass("2026-12-28")]));
  const earned = diplomasFor(records, "Lolo").find((item) => item.categoryId === "geographie");
  assert.equal(earned.earned, true);
  const stored = { geographie: { at: earned.at, day: earned.day } };
  const grown = { ...records };
  delete grown[`${geo.quizIds[0]}:or`];
  assert.equal(diplomasFor(grown, "Lolo").find((item) => item.categoryId === "geographie").earned, false);
  const kept = diplomasFor(grown, "Lolo", stored).find((item) => item.categoryId === "geographie");
  assert.equal(kept.earned, true);
  assert.equal(kept.day, "2026-12-28");
  assert.equal(kept.passed, 2);

  const user = createUser({ displayName: "Lolo" });
  fs.mkdirSync(path.join(runtime, "tests"), { recursive: true });
  fs.writeFileSync(path.join(runtime, "tests", `${user.id}.json`), JSON.stringify({ userId: user.id, records }));
  const first = diplomasForUser(user.id, records, "Lolo").find((item) => item.categoryId === "geographie");
  assert.equal(first.earned, true);
  const again = diplomasForUser(user.id, grown, "Lolo").find((item) => item.categoryId === "geographie");
  assert.equal(again.earned, true);
});

test("the server reports diplomas even without open tests and hides private data", () => {
  const user = createUser({ displayName: "someone@example.com", googleId: "1234567890123" });
  const geo = categories().find((category) => category.id === "geographie");
  const records = Object.fromEntries(geo.quizIds.map((id) => [`${id}:or`, pass("2026-12-28")]));
  fs.mkdirSync(path.join(runtime, "tests"), { recursive: true });
  fs.writeFileSync(path.join(runtime, "tests", `${user.id}.json`), JSON.stringify({ userId: user.id, records }));
  const { diplomas } = createTestEngine().stamps(user.id);
  const diploma = diplomas.find((item) => item.categoryId === "geographie");
  assert.equal(diploma.earned, true);
  assert.equal(diploma.pseudo, "Joueur");
  const raw = JSON.stringify(diplomas);
  assert.equal(raw.includes(user.id), false);
  assert.equal(raw.includes("1234567890123"), false);
  assert.equal(diplomaPseudo("76561198269405845"), "Joueur");
  assert.equal(diplomaPseudo("  Cui Cui  "), "Cui Cui");
});

test("diploma wording and content", () => {
  assert.equal(diplomaTitle("Animaux"), "Diplôme d’Animaux");
  assert.equal(diplomaTitle("Géographie"), "Diplôme de Géographie");
  assert.equal(diplomaDate("2026-12-28"), "28 décembre 2026");
  const content = diplomaContent({ pseudo: "a@b.c", category: "Animaux", day: "2026-12-28", total: 9, email: "x@y.z" });
  assert.equal(content.pseudo, "Joueur");
  assert.deepEqual(Object.keys(content).sort(), ["category", "date", "pseudo", "title", "total"]);
});

test("sharing uses the share sheet when possible and downloads otherwise", async () => {
  const blob = new Blob(["png"], { type: "image/png" });
  const diploma = { categoryId: "animaux", category: "Animaux" };
  const downloads = [];
  const download = (_blob, name) => downloads.push(name);
  const shared = [];
  const nav = { canShare: () => true, share: async (data) => shared.push(data) };
  assert.equal(await shareDiploma(blob, diploma, { nav, download }), "shared");
  assert.equal(shared[0].files[0].name, "diplome-quiquiz-animaux.png");
  assert.equal(await shareDiploma(blob, diploma, { nav: {}, download }), "downloaded");
  const cancel = { canShare: () => true, share: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); } };
  assert.equal(await shareDiploma(blob, diploma, { nav: cancel, download }), "cancelled");
  const broken = { canShare: () => true, share: async () => { throw new Error("no"); } };
  assert.equal(await shareDiploma(blob, diploma, { nav: broken, download }), "downloaded");
  assert.equal(downloads.length, 2);
});
