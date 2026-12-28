import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-leaderboard-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const require = createRequire(import.meta.url);
const express = require("express");
const { leaderboard, updateProfile, periodRange, publicPseudo } = require("../services/leaderboard");
const { awardPoints } = require("../services/pointsLedger");
const { createUser } = require("../services/userStore");
const { createLeaderboardRoutes } = require("../routes/leaderboardRoutes");
const { returnPath } = require("../auth/returnTo");
const { periodLabel } = await import("../../public/js/classement.js");

const user = (name = "someone@example.com") => createUser({ displayName: name }).id;
const give = (userId, points, day, key = `${day}:${Math.random()}`, kind = "test") => awardPoints({ userId, kind, key, points, day });
const NOW = Date.parse("2026-12-30T12:00:00+01:00");

test("periods follow Paris time, Monday to Sunday", () => {
  assert.deepEqual(periodRange("week", Date.parse("2026-12-27T22:59:59Z")), { from: "2026-12-21", to: "2026-12-27" });
  assert.deepEqual(periodRange("week", Date.parse("2026-12-27T23:00:00Z")), { from: "2026-12-28", to: "2027-01-03" });
  assert.deepEqual(periodRange("week", Date.parse("2026-03-29T21:59:59Z")), { from: "2026-03-23", to: "2026-03-29" });
  assert.deepEqual(periodRange("week", Date.parse("2026-10-25T23:00:00Z")), { from: "2026-10-26", to: "2026-11-01" });
  assert.deepEqual(periodRange("month", Date.parse("2028-02-10T10:00:00Z")), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(periodRange("month", Date.parse("2026-12-31T23:00:00Z")), { from: "2027-01-01", to: "2027-01-31" });
  assert.deepEqual(periodRange("all", NOW), { from: "", to: "" });
  assert.equal(periodLabel({ period: "week", from: "2026-12-21", to: "2026-12-27" }), "Du lundi 21 au dimanche 27 décembre, heure de Paris");
  assert.equal(periodLabel({ period: "week", from: "2026-12-28", to: "2027-01-03" }), "Du lundi 28 décembre au dimanche 3 janvier, heure de Paris");
  assert.equal(periodLabel({ period: "month", from: "2026-12-01" }), "Décembre 2026, heure de Paris");
});

test("only opted-in players appear, and ties share a rank", () => {
  const a = user();
  const b = user();
  const c = user();
  const hidden = user();
  give(a, 100, "2026-12-28", "reptiles-france:bronze");
  give(a, 2, "2026-12-29", "2026-12-29:0", "daily");
  give(b, 102, "2026-12-30");
  give(c, 50, "2026-12-29");
  give(c, 300, "2026-12-02");
  give(c, 500, "2026-11-15");
  give(hidden, 1000, "2026-12-29");

  assert.deepEqual(leaderboard("week", a, NOW).entries, []);
  assert.equal(leaderboard("week", a, NOW).me.points, 102);
  assert.equal(updateProfile(a, { optedIn: true }).error, "pseudo");
  for (const [id, pseudo] of [[a, "Alice"], [b, "Bob"], [c, "Chloé"]]) assert.equal(updateProfile(id, { optedIn: true, pseudo }).ok, true);

  const week = leaderboard("week", a, NOW);
  assert.deepEqual(week.entries.map((e) => [e.rank, e.pseudo, e.points, e.me]), [[1, "Alice", 102, true], [1, "Bob", 102, false], [3, "Chloé", 50, false]]);
  assert.deepEqual(week.me.breakdown, [{ label: "Test Bronze · Reptiles", points: 100 }, { label: "Défis du jour (1 joué)", points: 2 }]);
  assert.equal(leaderboard("month", "", NOW).entries[0].points, 350);
  assert.equal(leaderboard("all", "", NOW).entries[0].points, 850);
  assert.equal(leaderboard("bogus", "", NOW).period, "week");

  const sent = JSON.stringify(leaderboard("all", a, NOW));
  for (const id of [a, b, c, hidden]) assert.ok(!sent.includes(id));
  assert.ok(!sent.includes("@"));

  assert.equal(updateProfile(b, { optedIn: false }).optedIn, false);
  assert.equal(publicPseudo(b), "");
  assert.deepEqual(leaderboard("week", "", NOW).entries.map((e) => [e.rank, e.pseudo]), [[1, "Alice"], [2, "Chloé"]]);
  assert.equal(updateProfile(b, { optedIn: true }).pseudo, "Bob");
});

test("pseudos are unique, editable and never an email or id", () => {
  const d = user();
  assert.equal(updateProfile(d, { optedIn: true, pseudo: "chloe" }).error, "taken");
  assert.equal(updateProfile(d, { optedIn: true, pseudo: "C.H-L O É" }).error, "taken");
  assert.equal(updateProfile(d, { optedIn: true, pseudo: "me@example.com" }).error, "chars");
  assert.equal(updateProfile(d, { optedIn: true, pseudo: "76561198000000000" }).error, "chars");
  assert.equal(updateProfile(d, { optedIn: true, pseudo: "x" }).error, "length");
  assert.equal(updateProfile(d, { optedIn: true, pseudo: { a: 1 } }).error, "chars");
  assert.equal(updateProfile(d, { optedIn: true, pseudo: "  Dina   B " }).pseudo, "Dina B");
  assert.equal(updateProfile(d, { pseudo: "Dina" }).pseudo, "Dina");
  assert.equal(publicPseudo(d), "Dina");
  const stored = JSON.parse(fs.readFileSync(path.join(runtime, "leaderboard-profiles.json"), "utf8"));
  assert.equal(stored.players[d].pseudo, "Dina");
});

test("routes require an account to join", async () => {
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers["x-user"]) req.user = { id: req.headers["x-user"] };
    next();
  });
  app.use("/api", createLeaderboardRoutes());
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const put = (who, body) => fetch(`${base}/me/leaderboard`, { method: "PUT", headers: { "Content-Type": "application/json", ...(who ? { "x-user": who } : {}) }, body: JSON.stringify(body) });
  try {
    assert.equal((await put("", { optedIn: true, pseudo: "Zoé" })).status, 401);
    const e = user();
    assert.equal((await put(e, { optedIn: true, pseudo: "alice" })).status, 409);
    assert.equal((await put(e, { optedIn: true, pseudo: "Zoé" })).status, 200);
    const guest = await (await fetch(`${base}/leaderboard?period=all`)).json();
    assert.equal(guest.me, null);
    assert.equal(guest.period, "all");
  } finally {
    server.close();
  }
  assert.equal(returnPath("classement", "ok"), "/#/classement?auth=ok");
});
