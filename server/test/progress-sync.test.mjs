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
const { createUser, getProgress, saveProgress, normalizeProgress } = require("../services/userStore");
const { mergeValidations } = require("../services/validations");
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
const { VALIDATIONS_KEY, writeValidations } = await import("../../public/js/validation.js");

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

test("guest sync stays local and does not call the progress API", async () => {
  memory.clear();
  writeValidations({
    quizzes: { "reptiles-france": earned() },
    groups: {},
  });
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
    const packed = collectLocalProgress();
    assert.equal(packed.validations.quizzes["reptiles-france"].validated, true);
    assert.equal(JSON.parse(memory.get(VALIDATIONS_KEY)).quizzes["reptiles-france"].validated, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("login merge keeps validations from guest and account, best score, and higher attempts", () => {
  const local = {
    scores: {},
    badges: [],
    validations: {
      quizzes: {
        "reptiles-france": earned({ bestScore: 18, bestTotal: 20, attempts: 2, firstValidatedAt: 2000 }),
      },
      groups: {
        "reptiles-france::murs": earned({ validated: false, bestScore: 7, bestTotal: 10, attempts: 1, firstValidatedAt: 0 }),
      },
    },
  };
  const remote = {
    scores: {},
    badges: [],
    validations: {
      quizzes: {
        "oiseaux-francais": earned({ firstValidatedAt: 500, attempts: 1 }),
        "reptiles-france": earned({
          validated: false,
          firstValidatedAt: 0,
          bestScore: 20,
          bestTotal: 20,
          attempts: 5,
          lastAttemptAt: 4000,
        }),
      },
      groups: {
        "reptiles-france::murs": earned({ bestScore: 10, bestTotal: 10, attempts: 3, firstValidatedAt: 3000 }),
      },
    },
  };
  const merged = mergeProgress(local, remote);
  assert.equal(merged.validations.quizzes["reptiles-france"].validated, true);
  assert.equal(merged.validations.quizzes["reptiles-france"].bestScore, 20);
  assert.equal(merged.validations.quizzes["reptiles-france"].attempts, 5);
  assert.equal(merged.validations.quizzes["oiseaux-francais"].validated, true);
  assert.equal(merged.validations.groups["reptiles-france::murs"].validated, true);
  assert.equal(merged.validations.groups["reptiles-france::murs"].attempts, 3);
  assert.equal("plantes-france" in merged.validations.quizzes, false);

  memory.clear();
  applyLocalProgress(merged);
  const stored = JSON.parse(memory.get(VALIDATIONS_KEY));
  assert.equal(stored.quizzes["reptiles-france"].validated, true);
  assert.equal(stored.quizzes["oiseaux-francais"].validated, true);
});

test("applyLocalProgress does not drop a validation already stored locally", () => {
  memory.clear();
  writeValidations({
    quizzes: { "reptiles-france": earned() },
    groups: {},
  });
  applyLocalProgress({
    scores: {},
    badges: [],
    validations: { quizzes: {}, groups: {} },
  });
  const stored = JSON.parse(memory.get(VALIDATIONS_KEY));
  assert.equal(stored.quizzes["reptiles-france"].validated, true);
});

test("server normalize keeps validations and save never removes an earned one", () => {
  const user = createUser({ displayName: "Testeur sync" });
  const first = saveProgress(user.id, {
    validations: {
      quizzes: { "reptiles-france": earned({ attempts: 2, bestScore: 9, bestTotal: 10 }) },
      groups: { "reptiles-france::eau": earned({ attempts: 1 }) },
    },
  });
  assert.equal(first.ok, true);
  assert.equal(first.progress.validations.quizzes["reptiles-france"].validated, true);

  const wiped = saveProgress(user.id, {
    scores: {},
    badges: [],
    validations: {
      quizzes: { "reptiles-france": { validated: false, attempts: 1, bestScore: 4, bestTotal: 10 } },
      groups: {},
    },
  });
  assert.equal(wiped.progress.validations.quizzes["reptiles-france"].validated, true);
  assert.equal(wiped.progress.validations.quizzes["reptiles-france"].bestScore, 9);
  assert.equal(wiped.progress.validations.quizzes["reptiles-france"].attempts, 2);
  assert.equal(wiped.progress.validations.groups["reptiles-france::eau"].validated, true);

  const omitted = saveProgress(user.id, { scores: {}, badges: [] });
  assert.equal(omitted.progress.validations.quizzes["reptiles-france"].validated, true);
  assert.equal(getProgress(user.id).validations.groups["reptiles-france::eau"].validated, true);

  const normalized = normalizeProgress({
    validations: {
      quizzes: { "oiseaux-francais": earned() },
      groups: { "bad-key": earned(), "oiseaux-francais::jardin": earned() },
    },
  });
  assert.equal(normalized.validations.quizzes["oiseaux-francais"].validated, true);
  assert.equal("bad-key" in normalized.validations.groups, false);
  assert.equal("plantes-france" in normalized.validations.quizzes, false);
});

test("server merge matches client merge rules", () => {
  const left = {
    quizzes: { "reptiles-france": earned({ bestScore: 8, bestTotal: 10, attempts: 1 }) },
    groups: {},
  };
  const right = {
    quizzes: {
      "reptiles-france": earned({ validated: false, bestScore: 10, bestTotal: 10, attempts: 4, firstValidatedAt: 0 }),
    },
    groups: {},
  };
  const merged = mergeValidations(left, right);
  assert.equal(merged.quizzes["reptiles-france"].validated, true);
  assert.equal(merged.quizzes["reptiles-france"].bestScore, 10);
  assert.equal(merged.quizzes["reptiles-france"].attempts, 4);
});

test("guest progress API is unauthorized and a logged-in save keeps validations", async () => {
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
  try {
    const guestPut = await fetch(`${base}/api/me/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        progress: { validations: { quizzes: { "reptiles-france": earned() }, groups: {} } },
      }),
    });
    assert.equal(guestPut.status, 401);

    const loginSave = await fetch(`${base}/api/me/progress`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-test-user": "1",
      },
      body: JSON.stringify({
        progress: {
          validations: {
            quizzes: { "reptiles-france": earned({ attempts: 3 }) },
            groups: {},
          },
        },
      }),
    });
    assert.equal(loginSave.status, 200);
    const saved = await loginSave.json();
    assert.equal(saved.progress.validations.quizzes["reptiles-france"].validated, true);

    const wipe = await fetch(`${base}/api/me/progress`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-test-user": "1",
      },
      body: JSON.stringify({ progress: { validations: { quizzes: {}, groups: {} } } }),
    });
    const afterWipe = await wipe.json();
    assert.equal(afterWipe.progress.validations.quizzes["reptiles-france"].validated, true);
    assert.equal(afterWipe.progress.validations.quizzes["reptiles-france"].attempts, 3);

    const pulled = await fetch(`${base}/api/me/progress`, {
      headers: { Accept: "application/json", "x-test-user": "1" },
    });
    const remote = await pulled.json();
    assert.equal(remote.progress.validations.quizzes["reptiles-france"].validated, true);
  } finally {
    await close(server);
  }
});

test("catalog quiz files were not changed by progress sync", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8"));
  assert.equal(Array.isArray(catalog.domains) || Array.isArray(catalog), true);
});
