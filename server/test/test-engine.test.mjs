import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-tests-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const require = createRequire(import.meta.url);
const express = require("express");
const stock = require("../services/testStockService");
const { loadQuizEntries } = require("../services/testStockCatalog");
const { createTestEngine, parisDay, ABSENCE_MS, TRANSFER_GRACE_MS } = require("../services/testEngine");
const { createTestRoutes } = require("../routes/testRoutes");
const { createUser } = require("../services/userStore");
const { ledgerRows } = require("../services/pointsLedger");
const { QUESTION_KINDS } = require("../services/testTiers");
const { returnPath, safeReturnTo } = require("../auth/returnTo");
const { parseHash, routeToHash } = await import("../../public/js/router.js");
const { takeTestMistakes } = await import("../../public/js/test-page.js");

function seedStock(quizId, count) {
  const quiz = loadQuizEntries(quizId);
  const entries = {};
  for (const entry of quiz.entries.slice(0, count)) {
    entries[entry.entryKey] = {
      entryKey: entry.entryKey,
      searchVersion: 2,
      photos: Array.from({ length: 10 }, (_, i) => {
        const title = `File:${entry.nomScientifique} ${i}.jpg`;
        return {
          id: stock.photoIdFor(quizId, entry.entryKey, title),
          title,
          url: `https://upload.wikimedia.org/wikipedia/commons/a/a1/${encodeURIComponent(entry.nomScientifique)}_${i}.jpg`,
          artist: "Auteur",
          license: "CC BY-SA 4.0",
          licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
          commonsPage: "https://commons.wikimedia.org/wiki/File:Example.jpg",
          validated: false,
        };
      }),
    };
  }
  const dir = path.join(runtime, "test-stock", "quizzes");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${quizId}.json`), JSON.stringify({ quizId, kind: quiz.kind, savedAt: 1, entries }));
}

seedStock("reptiles-france", 40);
seedStock("oiseaux-francais", 60);
seedStock("nuages", 29);

const broken = new Set();
const images = {
  ...stock,
  async servePhoto(token) {
    const row = stock.readToken(token);
    if (!row || broken.has(row.entryKey) || broken.has("*")) return { ok: false, status: 502 };
    return { ok: true, buffer: Buffer.from("x"), contentType: "image/jpeg" };
  },
};

let clock = Date.parse("2026-12-28T10:00:00+01:00");
const engine = createTestEngine({ now: () => clock, images });

function session(id) {
  return JSON.parse(fs.readFileSync(path.join(runtime, "test-sessions", `${id}.json`), "utf8"));
}

function newUser() {
  return createUser({ displayName: "Joueur" }).id;
}

async function play(userId, id, correctCount) {
  for (let i = 0; i < 20; i += 1) {
    const q = await engine.question(userId, id);
    assert.equal(q.index, i);
    const answer = session(id).questions[i].answer;
    const wrong = q.choices.find((choice) => choice !== answer);
    clock += 1000;
    assert.deepEqual(await engine.answer(userId, id, i, i < correctCount ? answer : wrong), { accepted: true });
  }
  return engine.result(userId, id);
}

test("Paris day follows midnight and both clock changes", () => {
  assert.equal(parisDay(Date.parse("2026-12-28T22:59:59Z")), "2026-12-28");
  assert.equal(parisDay(Date.parse("2026-12-28T23:00:00Z")), "2026-12-29");
  assert.equal(parisDay(Date.parse("2026-03-28T23:00:00Z")), "2026-03-29");
  assert.equal(parisDay(Date.parse("2026-03-29T21:59:59Z")), "2026-03-29");
  assert.equal(parisDay(Date.parse("2026-03-29T22:00:00Z")), "2026-03-30");
  assert.equal(parisDay(Date.parse("2026-10-24T22:00:00Z")), "2026-10-25");
  assert.equal(parisDay(Date.parse("2026-10-25T22:59:59Z")), "2026-10-25");
  assert.equal(parisDay(Date.parse("2026-10-25T23:00:00Z")), "2026-10-26");
});

test("only quizzes with 30 ready entries open, mixes never", async () => {
  const user = newUser();
  assert.equal((await engine.status(null, "reptiles-france")).open, true);
  assert.equal((await engine.status(null, "nuages")).open, false);
  assert.equal((await engine.create(user, "nuages", "bronze")).status, 423);
  assert.equal((await engine.create(user, "animaux", "bronze")).status, 404);
  assert.equal((await engine.create(user, "region-france", "bronze")).status, 404);
  assert.equal((await engine.create(user, "reptiles-france", "argent")).error, "locked");
  assert.equal((await engine.create(user, "reptiles-france", "or")).error, "locked");
  assert.equal((await engine.create(user, "reptiles-france", "__proto__")).status, 403);
  assert.deepEqual((await engine.status(user, "reptiles-france")).tiers.map((tier) => tier.id), ["bronze", "argent", "or"]);
});

test("the try counts only when the first question shows", async () => {
  const user = newUser();
  const created = await engine.create(user, "reptiles-france", "bronze");
  assert.equal((await engine.status(user, "reptiles-france")).tiers[0].usedToday, false);
  await engine.abandon(user, created.id);
  const again = await engine.create(user, "reptiles-france", "bronze");
  assert.equal(again.ok, true);
  const q = await engine.question(user, again.id);
  assert.equal(q.deadline - q.serverNow, 20_000);
  assert.equal((await engine.status(user, "reptiles-france")).tiers[0].usedToday, true);
  const drawn = session(again.id).questions.map((item) => item.entryKey);
  assert.equal(new Set(drawn).size, 20);
});

test("one try per day per quiz and tier, reset at Paris midnight", async () => {
  const user = newUser();
  clock = Date.parse("2026-12-28T23:50:00+01:00");
  const first = await engine.create(user, "reptiles-france", "bronze");
  const result = await play(user, first.id, 15);
  assert.equal(result.score, 15);
  assert.equal(result.passed, false);
  assert.equal(result.pointsAwarded, 0);

  const retry = await engine.create(user, "reptiles-france", "bronze");
  assert.equal(retry.status, 409);
  assert.equal(retry.error, "used");
  assert.equal((await engine.status(user, "reptiles-france")).tiers[0].usedToday, true);

  const other = await engine.create(user, "oiseaux-francais", "bronze");
  assert.equal(other.ok, true);
  await engine.abandon(user, other.id);

  clock = Date.parse("2026-12-28T23:59:59+01:00");
  assert.equal((await engine.create(user, "reptiles-france", "bronze")).error, "used");
  clock = Date.parse("2026-12-29T00:00:00+01:00");
  const next = await engine.create(user, "reptiles-france", "bronze");
  assert.equal(next.ok, true);
  await engine.abandon(user, next.id);
});

test("concurrent starts cannot spend two tries", async () => {
  const user = newUser();
  const [a, b] = await Promise.all([
    engine.create(user, "reptiles-france", "bronze"),
    engine.create(user, "reptiles-france", "bronze"),
  ]);
  const [qa, qb] = await Promise.all([engine.question(user, a.id), engine.question(user, b.id)]);
  assert.equal([qa, qb].filter((q) => q.ok && q.status === "active").length, 1);
});

test("passing awards the stamp and 100 points once", async () => {
  const user = newUser();
  const created = await engine.create(user, "reptiles-france", "bronze");
  const result = await play(user, created.id, 16);
  assert.equal(result.passed, true);
  assert.equal(result.pointsAwarded, 100);
  assert.equal(result.corrections.length, 20);
  assert.equal(result.corrections[0].credit.artist, "Auteur");
  const stamps = engine.stamps(user);
  assert.equal(stamps.points, 100);
  assert.equal(stamps.stamps[0].tier, "bronze");
  clock += 24 * 60 * 60_000;
  assert.equal((await engine.create(user, "reptiles-france", "bronze")).error, "passed");
  assert.equal(ledgerRows().filter((row) => row.userId === user).length, 1);
  const first = session(created.id).questions[0];
  const photo = stock.readQuizStock("reptiles-france").entries[first.entryKey].photos.find((p) => p.id === first.photoId);
  assert.equal(photo.validated, true);
});

test("clock keeps running on reload and late answers are refused", async () => {
  const user = newUser();
  const { id } = await engine.create(user, "reptiles-france", "bronze");
  const q1 = await engine.question(user, id);
  clock += 5000;
  const reload = await engine.question(user, id);
  assert.equal(reload.index, 0);
  assert.equal(reload.deadline, q1.deadline);
  assert.equal(reload.imageUrl, q1.imageUrl);
  clock = q1.deadline + TRANSFER_GRACE_MS + 1;
  const late = await engine.answer(user, id, 0, session(id).questions[0].answer);
  assert.equal(late.status, 409);
  const q2 = await engine.question(user, id);
  assert.equal(q2.index, 1);
  assert.equal(session(id).questions[0].correct, false);
  await engine.answer(user, id, 1, session(id).questions[1].answer);
  clock += ABSENCE_MS + 1;
  const after = await engine.question(user, id);
  assert.equal(after.status, "closed");
  const result = await engine.result(user, id);
  assert.equal(result.reason, "absent");
  assert.equal(result.score, 1);
});

test("abandon ends the test and keeps the try used", async () => {
  const user = newUser();
  const { id } = await engine.create(user, "reptiles-france", "bronze");
  await engine.question(user, id);
  await engine.abandon(user, id);
  const result = await engine.result(user, id);
  assert.equal(result.score, 0);
  assert.equal(result.reason, "abandoned");
  assert.equal((await engine.create(user, "reptiles-france", "bronze")).error, "used");
});

test("a broken image is replaced and a total outage refunds the try", async () => {
  const user = newUser();
  const { id } = await engine.create(user, "reptiles-france", "bronze");
  const original = session(id).questions[0].entryKey;
  broken.add(original);
  const q = await engine.question(user, id);
  assert.equal(q.index, 0);
  assert.notEqual(session(id).questions[0].entryKey, original);

  const fine = await engine.imageFailed(user, id, 0);
  assert.equal(fine.replaced, false);
  broken.add(session(id).questions[0].entryKey);
  const swapped = await engine.imageFailed(user, id, 0);
  assert.equal(swapped.replaced, true);
  assert.notEqual(swapped.imageUrl, q.imageUrl);

  await engine.answer(user, id, 0, null);
  broken.add("*");
  const outage = await engine.question(user, id);
  broken.clear();
  assert.equal(outage.error, "refunded");
  assert.equal((await engine.result(user, id)).status, "refunded");
  assert.equal((await engine.status(user, "reptiles-france")).tiers[0].usedToday, false);
});

test("a server restart or crash refunds the try", async () => {
  const user = newUser();
  const { id } = await engine.create(user, "reptiles-france", "bronze");
  await engine.question(user, id);
  const restarted = createTestEngine({ now: () => clock, images });
  restarted.recover();
  assert.equal((await restarted.result(user, id)).status, "refunded");
  assert.equal((await restarted.status(user, "reptiles-france")).tiers[0].usedToday, false);

  const next = await restarted.create(user, "reptiles-france", "bronze");
  await restarted.question(user, next.id);
  const grade = QUESTION_KINDS.qcm.grade;
  const log = console.error;
  QUESTION_KINDS.qcm.grade = () => {
    throw new Error("boom");
  };
  console.error = () => {};
  try {
    assert.equal((await restarted.answer(user, next.id, 0, "x")).error, "refunded");
  } finally {
    QUESTION_KINDS.qcm.grade = grade;
    console.error = log;
  }
  assert.equal((await restarted.status(user, "reptiles-france")).tiers[0].usedToday, false);
});

async function playWritten(userId, id, correctCount) {
  for (let i = 0; i < 20; i += 1) {
    const q = await engine.question(userId, id);
    assert.equal(q.index, i);
    const secret = session(id).questions[i];
    if (q.kind === "text") {
      assert.deepEqual(Object.keys(q).sort(), [
        "deadline", "id", "imageUrl", "index", "kind", "ok", "quizId", "quizName", "serverNow", "status", "tier", "timeMs", "total",
      ]);
      const raw = JSON.stringify(q);
      assert.equal(raw.includes(secret.answer), false);
      assert.equal(raw.includes(secret.nomScientifique), false);
      assert.equal(q.timeMs, 30_000);
    } else {
      assert.equal(q.kind, "close-qcm");
      assert.equal(q.timeMs, 20_000);
      assert.equal(q.choices.length, 4);
      assert.ok(q.choices.includes(secret.answer));
    }
    clock += 1000;
    const value = i < correctCount ? secret.answer : q.kind === "text" ? "zzzz" : null;
    assert.deepEqual(await engine.answer(userId, id, i, value), { accepted: true });
  }
  return engine.result(userId, id);
}

test("Argent and Or unlock in order on the same day and pay once", async () => {
  const user = newUser();
  const bronze = await engine.create(user, "reptiles-france", "bronze");
  await play(user, bronze.id, 20);
  assert.equal((await engine.create(user, "reptiles-france", "or")).error, "locked");

  const argent = await engine.create(user, "reptiles-france", "argent");
  assert.equal(argent.ok, true);
  assert.deepEqual(session(argent.id).questions.map((q) => q.kind), [...Array(10).fill("close-qcm"), ...Array(10).fill("text")]);
  const argentResult = await playWritten(user, argent.id, 16);
  assert.equal(argentResult.passed, true);
  assert.equal(argentResult.pointsAwarded, 200);

  const gold = await engine.create(user, "reptiles-france", "or");
  assert.ok(session(gold.id).questions.every((q) => q.kind === "text" && q.timeMs === 30_000));
  const goldResult = await playWritten(user, gold.id, 20);
  assert.equal(goldResult.pointsAwarded, 300);
  const stamps = engine.stamps(user);
  assert.equal(stamps.points, 600);
  assert.deepEqual(stamps.stamps.map((stamp) => stamp.tier).sort(), ["argent", "bronze", "or"]);
  clock += 24 * 60 * 60_000;
  assert.equal((await engine.create(user, "reptiles-france", "or")).error, "passed");
  assert.equal(engine.stamps(user).points, 600);
});

test("a failed Argent try is limited to once a day", async () => {
  const user = newUser();
  const bronze = await engine.create(user, "reptiles-france", "bronze");
  await play(user, bronze.id, 20);
  const argent = await engine.create(user, "reptiles-france", "argent");
  const result = await playWritten(user, argent.id, 15);
  assert.equal(result.passed, false);
  assert.equal((await engine.create(user, "reptiles-france", "argent")).error, "used");
  clock += 24 * 60 * 60_000;
  const retry = await engine.create(user, "reptiles-france", "argent");
  assert.equal(retry.ok, true);
  await engine.abandon(user, retry.id);
});

test("HTTP routes require an account and never leak the answer before the end", async () => {
  const user = newUser();
  const other = newUser();
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers["x-user"]) req.user = { id: req.headers["x-user"] };
    next();
  });
  app.use("/api", createTestRoutes(engine));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (route, { who = user, method = "GET", body } = {}) => {
    const res = await fetch(base + route, {
      method,
      headers: { "Content-Type": "application/json", ...(who ? { "x-user": who } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, headers: res.headers, data: await res.json() };
  };
  try {
    const guest = await call("/tests", { who: "", method: "POST", body: { quizId: "oiseaux-francais", tier: "bronze" } });
    assert.equal(guest.status, 401);
    assert.equal((await call("/me/stamps", { who: "" })).status, 401);

    const created = await call("/tests", { method: "POST", body: { quizId: "oiseaux-francais", tier: "bronze" } });
    const id = created.data.id;
    assert.equal(created.headers.get("cache-control"), "no-store");
    assert.equal((await call(`/tests/${id}/question`, { who: other })).status, 404);

    const leaks = [];
    for (let i = 0; i < 20; i += 1) {
      const q = await call(`/tests/${id}/question`);
      assert.deepEqual(Object.keys(q.data).sort(), [
        "choices", "deadline", "id", "imageUrl", "index", "kind", "ok", "quizId", "quizName", "serverNow", "status", "tier", "timeMs", "total",
      ]);
      assert.match(q.data.imageUrl, /^\/api\/test-images\/[A-Za-z0-9_-]+$/);
      const secret = session(id).questions[i];
      const raw = JSON.stringify(q.data);
      for (const value of [secret.nomScientifique, secret.entryKey, secret.photoId, secret.explication, "wikimedia", "File:"]) {
        if (raw.includes(value)) leaks.push(value);
      }
      assert.equal(stock.creditForToken(secret.token), null);
      assert.equal((await call(`/tests/${id}/result`)).status, 409);
      assert.equal((await call(`/tests/${id}/report`, { method: "POST", body: { index: i } })).status, 409);
      const answered = await call(`/tests/${id}/answer`, { method: "POST", body: { index: i, value: q.data.choices[0] } });
      assert.deepEqual(answered.data, { accepted: true });
    }
    assert.deepEqual(leaks, []);
    const result = await call(`/tests/${id}/result`);
    assert.equal(result.status, 200);
    assert.ok(result.data.corrections[0].nomScientifique);
    const again = await call("/tests", { method: "POST", body: { quizId: "oiseaux-francais", tier: "bronze" } });
    assert.equal(again.status, 409);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("login return route is whitelisted", () => {
  assert.equal(safeReturnTo("test:reptiles-france"), "test:reptiles-france");
  assert.equal(safeReturnTo("test:https://evil.example"), "profil");
  assert.equal(safeReturnTo("test:../admin"), "profil");
  assert.equal(returnPath("test:reptiles-france", "ok"), "/#/quiz/reptiles-france/test?auth=ok");
  assert.equal(returnPath("admin", "ok"), "/admin/?auth=ok");
  assert.equal(returnPath("nope", "ok"), "/#profil?auth=ok");
  assert.deepEqual(parseHash("#/quiz/reptiles-france/test?auth=ok"), { name: "test-rules", categoryId: "reptiles-france" });
  assert.deepEqual(parseHash(routeToHash({ name: "test", testId: "abc" })), { name: "test", testId: "abc" });
});

test("test mistakes join review cards once", () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const result = {
    id: "t1",
    corrections: [
      { correct: false, shown: true, answer: "A", nomScientifique: "a", explication: "" },
      { correct: true, shown: true, answer: "B", nomScientifique: "b" },
      { correct: false, shown: false, answer: "C", nomScientifique: "c" },
    ],
  };
  assert.deepEqual(takeTestMistakes(result, storage).map((m) => m.nom_scientifique), ["a"]);
  assert.deepEqual(takeTestMistakes(result, storage), []);
});
