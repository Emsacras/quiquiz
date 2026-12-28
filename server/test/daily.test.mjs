import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-daily-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  key: (i) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
};

const require = createRequire(import.meta.url);
const express = require("express");
const stock = require("../services/testStockService");
const { loadQuizEntries } = require("../services/testStockCatalog");
const { createDailyEngine, TIME_MS } = require("../services/dailyChallengeService");
const { createDailyRoutes } = require("../routes/dailyRoutes");
const { TRANSFER_GRACE_MS } = require("../services/testEngine");
const { createUser } = require("../services/userStore");
const { ledgerRows, userPoints } = require("../services/pointsLedger");
const { returnPath } = require("../auth/returnTo");
const { updateProfile } = require("../services/leaderboard");
const progress = await import("../../public/js/progress.js");
const { dailyPanel, dailyOutcome } = await import("../../public/js/daily-page.js");
const { parseHash, routeToHash } = await import("../../public/js/router.js");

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

const images = {
  ...stock,
  async servePhoto(token) {
    return stock.readToken(token) ? { ok: true, buffer: Buffer.from("x"), contentType: "image/jpeg" } : { ok: false, status: 404 };
  },
};

let clock = Date.parse("2026-12-28T10:00:00+01:00");
const engine = createDailyEngine({ now: () => clock, images });
engine.recover();

const user = () => ({ userId: createUser({ displayName: "Joueur" }).id, guestId: "" });
const guest = (n) => ({ userId: "", guestId: n.toString(16).padStart(32, "0") });
const challenge = (day) => JSON.parse(fs.readFileSync(path.join(runtime, "daily", "challenges", `${day}.json`), "utf8"));

async function play(who, correctCount, count = 10) {
  for (let i = 0; i < count; i += 1) {
    const q = await engine.question(who);
    const answer = challenge(q.date).questions[q.index].answer;
    clock += 1000;
    const res = await engine.answer(who, q.index, q.index < correctCount ? answer : q.choices.find((c) => c !== answer));
    assert.equal(res.correction.answer, answer);
  }
}

test("without stock the challenge stays playable locally and awards nothing", async () => {
  seedStock("nuages", 9);
  const who = user();
  const today = engine.today(who);
  assert.equal(today.daily.mode, "practice");
  assert.equal(today.daily.seed, undefined);
  assert.equal((await engine.start(who)).status, 423);
  assert.equal(userPoints(who.userId), 0);
  assert.match(dailyPanel(today, null).kicker, /sans points/);
});

test("everyone gets the same 10 questions from a quiz with 10 ready entries", async () => {
  seedStock("reptiles-france", 10);
  clock += 61_000;
  const a = user();
  const b = user();
  const today = engine.today(a);
  assert.equal(today.daily.mode, "server");
  assert.equal(today.daily.quizId, "reptiles-france");
  assert.equal(today.daily.seed, undefined);
  await engine.start(a);
  await engine.start(b);
  const qa = await engine.question(a);
  const qb = await engine.question(b);
  assert.deepEqual(qa.choices, qb.choices);
  assert.equal(qa.total, 10);
  assert.equal(qa.timeMs, 20_000);
  assert.match(qa.imageUrl, /^\/api\/test-images\/[A-Za-z0-9_-]+$/);
  assert.notEqual(qa.imageUrl, qb.imageUrl);
  const first = challenge(qa.date).questions[0];
  const sent = JSON.stringify(qa);
  for (const hidden of ["answer", "nomScientifique", "explication", "credit", "indice", "entryKey"]) assert.equal(qa[hidden], undefined);
  if (!qa.choices.includes(first.nomScientifique)) assert.ok(!sent.includes(first.nomScientifique));

  const res = await engine.answer(a, 0, first.answer);
  assert.equal(res.correction.correct, true);
  assert.equal(res.correction.credit.artist, "Auteur");
  assert.equal(res.points, 2);
  const again = await engine.answer(a, 0, first.answer);
  assert.equal(again.points, 2);
  assert.equal(userPoints(a.userId), 2);
});

test("a perfect score gives 30 points and the try is used once a day", async () => {
  const who = user();
  await engine.start(who);
  await play(who, 10);
  const result = await engine.result(who);
  assert.equal(result.score, 10);
  assert.equal(result.points, 30);
  assert.equal(userPoints(who.userId), 30);
  assert.equal(result.corrections.length, 10);
  assert.equal((await engine.start(who)).error, "used");
  assert.equal(result.ranked, false);
  assert.equal(result.rank, null);
  assert.equal(engine.leaderboard().entries.length, 0);
  updateProfile(who.userId, { optedIn: true, pseudo: "Parfait" });
  const board = engine.leaderboard(undefined, 50, who.userId);
  assert.deepEqual(board.entries.map((entry) => [entry.displayName, entry.me]), [["Parfait", true]]);
  assert.ok(!JSON.stringify(board).includes(who.userId));
  assert.equal((await engine.result(who)).rank, 1);
  updateProfile(who.userId, { optedIn: false });
  assert.equal(engine.leaderboard().entries.length, 0);
});

test("late answers are refused and an interrupted challenge keeps its points", async () => {
  const who = user();
  await engine.start(who);
  await play(who, 3, 3);
  const q = await engine.question(who);
  clock += TIME_MS + TRANSFER_GRACE_MS + 1;
  const late = await engine.answer(who, 3, challenge(q.date).questions[3].answer);
  assert.equal(late.correction.correct, false);
  assert.equal(late.correction.given, null);
  assert.equal(userPoints(who.userId), 6);
  assert.equal((await engine.start(who)).index, 4);
  await engine.abandon(who);
  const result = await engine.result(who);
  assert.equal(result.score, 3);
  assert.equal(result.points, 6);
  assert.equal(result.corrections.length, 4);
});

test("a guest result moves to the account once, the same day", async () => {
  const g = guest(1);
  await engine.start(g);
  await play(g, 4);
  const before = ledgerRows().length;
  const result = await engine.result(g);
  assert.equal(result.guest, true);
  assert.equal(result.points, 0);
  assert.equal(result.rank, null);
  assert.equal(ledgerRows().length, before);

  const who = user();
  assert.equal(engine.claim(who.userId, g.guestId), true);
  assert.equal(userPoints(who.userId), 8);
  assert.equal(engine.today(who).mine.claimed, true);
  const other = user();
  assert.equal(engine.claim(other.userId, g.guestId), false);
  assert.equal(userPoints(other.userId), 0);

  const g2 = guest(2);
  await engine.start(g2);
  await play(g2, 10);
  assert.equal(engine.claim(who.userId, g2.guestId), false);
  assert.equal(userPoints(who.userId), 8);
  assert.equal(engine.claim(other.userId, g2.guestId), false);
});

test("routes: guest cookie, claim after login and the old submit endpoint", async () => {
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers["x-user"]) req.user = { id: req.headers["x-user"] };
    next();
  });
  app.use("/api", createDailyRoutes(engine));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (route, { who, cookie, method = "GET", body } = {}) => {
    const res = await fetch(base + route, {
      method,
      headers: { "Content-Type": "application/json", ...(who ? { "x-user": who } : {}), ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, headers: res.headers, data: await res.json() };
  };
  try {
    const started = await call("/daily/start", { method: "POST" });
    const setCookie = started.headers.get("set-cookie");
    assert.match(setCookie, /HttpOnly/);
    const cookie = setCookie.split(";")[0];
    const q = await call("/daily/question", { cookie });
    const answer = challenge(q.data.date).questions[0].answer;
    const res = await call("/daily/answer", { cookie, method: "POST", body: { index: 0, value: answer } });
    assert.equal(res.data.correction.correct, true);
    await call("/daily/abandon", { cookie, method: "POST" });

    const who = user().userId;
    const today = await call("/daily/today", { who, cookie });
    assert.equal(today.data.mine.points, 2);
    assert.equal(userPoints(who), 2);

    const submit = await call("/daily/submit", { who, method: "POST", body: { score: 10, total: 10, totalMs: 1 } });
    assert.equal(submit.status, 410);
    updateProfile(who, { optedIn: true, pseudo: "Invité devenu" });
    const board = await call("/daily/leaderboard?date=../../x", { who });
    assert.equal(board.data.date, q.data.date);
    assert.equal(board.data.entries.find((entry) => entry.me).score, 1);
  } finally {
    server.close();
  }
});

test("the day changes at Paris midnight and old challenges give no points", async () => {
  const g = guest(3);
  await engine.start(g);
  await play(g, 5);
  const old = user();
  fs.writeFileSync(
    path.join(runtime, "daily", "2026-12-29.json"),
    JSON.stringify({ date: "2026-12-29", entries: [{ userId: old.userId, score: 10, total: 10, totalMs: 1, at: 1 }] }),
  );
  clock = Date.parse("2026-12-28T23:30:00Z");
  const today = engine.today(old);
  assert.equal(today.daily.date, "2026-12-29");
  assert.equal(today.mine, null);
  assert.equal(today.transitionDay, "2026-12-28");
  assert.equal(engine.claim(old.userId, g.guestId), false);
  assert.deepEqual(engine.leaderboard().entries, []);
  assert.equal(userPoints(old.userId), 0);
  assert.equal((await engine.start(old)).date, "2026-12-29");
  await play(old, 1, 1);
  assert.equal(ledgerRows().find((row) => row.userId === old.userId).day, "2026-12-29");
});

test("the streak accepts the old UTC key on release day", () => {
  memory.clear();
  progress.rememberParisTransition("2026-12-28");
  const release = new Date("2026-12-27T23:30:00Z");
  assert.equal(progress.parisDateKey(release), "2026-12-28");
  localStorage.setItem("quiquiz:streak:v1", JSON.stringify({ last: "2026-12-26", count: 4 }));
  assert.equal(progress.getStreak(release), 4);
  assert.equal(progress.recordPlayDay(release).count, 5);
  assert.equal(progress.recordPlayDay(release).count, 5);

  localStorage.setItem("quiquiz:streak:v1", JSON.stringify({ last: "2026-12-27", count: 2 }));
  assert.equal(progress.recordPlayDay(release).count, 3);

  const later = new Date("2027-01-04T23:30:00Z");
  localStorage.setItem("quiquiz:streak:v1", JSON.stringify({ last: "2027-01-03", count: 4 }));
  assert.equal(progress.getStreak(later), 0);
  assert.equal(progress.recordPlayDay(later).count, 1);
  assert.equal(progress.shiftDateKey("2026-03-29", 1), "2026-03-30");
});

test("a verified result is recorded once and keeps the calendar", () => {
  memory.clear();
  progress.setDailyPerfectLog({ "2026-12-01": ["nuages"] });
  const result = { id: "a1", date: "2026-12-28", quizId: "reptiles-france", categoryId: "reptiles", score: 10, total: 10, totalMs: 5000 };
  assert.ok(Array.isArray(progress.recordServerDaily(result)));
  assert.equal(progress.recordServerDaily(result), null);
  assert.deepEqual(progress.getDailyPerfectLog(), { "2026-12-01": ["nuages"], "2026-12-28": ["reptiles-france"] });
  assert.equal(progress.getGlobalDailyResult("2026-12-28").score, 10);
});

test("daily panel, outcome and route", () => {
  const daily = { mode: "server", label: "Reptiles" };
  assert.equal(dailyPanel({ daily, signedIn: true, mine: null }, null).cta, "Jouer");
  assert.equal(dailyPanel({ daily, mine: { status: "active", index: 2, total: 10 } }, null).cta, "Reprendre");
  assert.equal(dailyPanel({ daily, mine: { status: "closed", score: 7, total: 10, points: 14 } }, null).blurb, "Déjà joué · 7/10 · 14 points");
  assert.match(dailyOutcome({ score: 10, total: 10, points: 30 }), /\+30 points/);
  assert.deepEqual(parseHash("#/defi?auth=ok"), { name: "defi" });
  assert.equal(routeToHash({ name: "defi" }), "#/defi");
  assert.equal(returnPath("daily", "ok"), "/#/defi?auth=ok");
});
