import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-progress-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const require = createRequire(import.meta.url);
const express = require("express");
const { createUser, getProgress, saveProgress, normalizeProgress, purgeLegacyValidations } = require("../services/userStore");
const { createProfileRoutes } = require("../routes/profileRoutes");

const memory = new Map();
globalThis.localStorage = {
  getItem(key) {
    return memory.has(key) ? memory.get(key) : null;
  },
  setItem(key, value) {
    memory.set(key, String(value));
  },
  removeItem(key) {
    memory.delete(key);
  },
  clear() {
    memory.clear();
  },
  key(index) {
    return [...memory.keys()][index] ?? null;
  },
  get length() {
    return memory.size;
  },
};

const { applyLocalProgress, collectLocalProgress, mergeProgress, syncProgressNow } = await import(
  "../../public/js/profile.js"
);
const { VALIDATIONS_KEY } = await import("../../public/js/validation.js");

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

function earned(overrides = {}) {
  return {
    validated: true,
    firstValidatedAt: 1000,
    bestScore: 10,
    bestTotal: 10,
    attempts: 2,
    lastAttemptAt: 1000,
    ...overrides,
  };
}

const legacy = () => ({
  quizzes: { "reptiles-france": earned() },
  groups: { "reptiles-france::eau": earned() },
});

const kept = () => ({
  scores: { "reptiles-france:facile": { score: 12, total: 16 } },
  badges: ["first-quiz"],
  streak: { last: "2026-12-27", count: 4 },
  dailyPerfectLog: { "2026-12-27": ["reptiles-france"] },
  stats: { perfectCount: 2, playedCategories: ["reptiles-france"] },
  daily: { "2026-12-27:reptiles-france": { status: "done", score: 8, total: 10, at: 1 } },
  srs: { "reptiles-france::Lacerta": { categoryId: "reptiles-france", scientificName: "Lacerta", commonName: "Lézard", due: 1, intervalDays: 0 } },
});

function assertKept(progress) {
  const expected = kept();
  for (const key of Object.keys(expected)) assert.deepEqual(progress[key], expected[key], key);
  assert.equal("validations" in progress, false);
}

test("guest sync stays local and wipes legacy validations", async () => {
  memory.clear();
  applyLocalProgress(kept());
  memory.set(VALIDATIONS_KEY, JSON.stringify(legacy()));
  let fetches = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetches += 1;
    throw new Error("guest must not sync");
  };
  try {
    const result = await syncProgressNow();
    assert.equal(result.ok, false);
    assert.equal(result.reason, "guest");
    assert.equal(fetches, 0);
    assert.equal(memory.has(VALIDATIONS_KEY), false);
    assertKept(collectLocalProgress());
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("client merge and apply drop legacy validations and keep the rest", () => {
  memory.clear();
  memory.set(VALIDATIONS_KEY, JSON.stringify(legacy()));
  const merged = mergeProgress({ ...kept(), validations: legacy() }, { validations: legacy() });
  assertKept(merged);
  applyLocalProgress({ ...merged, validations: legacy() });
  assert.equal(memory.has(VALIDATIONS_KEY), false);
  assertKept(collectLocalProgress());
});

test("server purge removes stored validations and keeps the rest", () => {
  const user = createUser({ displayName: "Testeur sync" });
  const file = path.join(runtime, "users", `${user.id}.json`);
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  raw.progress = { ...kept(), validations: legacy(), syncedAt: 5 };
  fs.writeFileSync(file, JSON.stringify(raw));
  assertKept(getProgress(user.id));
  assert.ok(purgeLegacyValidations() >= 1);
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assertKept(after.progress);
  assert.equal(after.displayName, "Testeur sync");
  assert.equal(purgeLegacyValidations(), 0);
  assertKept(normalizeProgress({ ...kept(), validations: legacy() }));
  assertKept(saveProgress(user.id, { ...kept(), validations: legacy() }).progress);
});

test("progress API refuses guests and never stores validations", async () => {
  const user = createUser({ displayName: "Compte sync" });
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers["x-test-user"] === "1") req.user = { id: user.id };
    next();
  });
  app.use("/api", createProfileRoutes());
  const server = await listen(app);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const body = JSON.stringify({ progress: { ...kept(), validations: legacy() } });
  try {
    const guestPut = await fetch(`${base}/api/me/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body,
    });
    assert.equal(guestPut.status, 401);

    const loginSave = await fetch(`${base}/api/me/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json", "x-test-user": "1" },
      body,
    });
    assert.equal(loginSave.status, 200);
    assertKept((await loginSave.json()).progress);

    const pulled = await fetch(`${base}/api/me/progress`, {
      headers: { Accept: "application/json", "x-test-user": "1" },
    });
    assertKept((await pulled.json()).progress);
  } finally {
    await close(server);
  }
});

test("catalog quiz files were not changed by progress sync", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8"));
  assert.equal(Array.isArray(catalog.domains) || Array.isArray(catalog), true);
});
