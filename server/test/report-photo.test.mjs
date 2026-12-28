import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import express from "express";
import { attachReportControl, replacementPhotos, wasReportedLocally } from "../../public/js/report.js";

const require = createRequire(import.meta.url);
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-report-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const { createQuizRoutes } = require("../routes/quizRoutes");
const { listReports } = require("../services/quizPoolService");

const species = "Erithacus rubecula";
const validatedTitle = "File:Erithacus rubecula one.jpg";
const candidateTitle = "File:Erithacus rubecula two.jpg";
const validatedUrl = "/api/media/erithacus-rubecula/abcdef0123.jpg";
const candidateUrl = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Erithacus_rubecula_two.jpg";
const otherUrl = "https://upload.wikimedia.org/wikipedia/commons/c/cd/Erithacus_rubecula_three.jpg";

function fakeNode() {
  const listeners = {};
  return {
    dataset: {},
    children: [],
    removed: false,
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    click() {
      return listeners.click({ preventDefault() {}, stopPropagation() {} });
    },
    appendChild(child) {
      this.children.push(child);
    },
    querySelector() {
      return null;
    },
    remove() {
      this.removed = true;
    },
  };
}

test("reporting a validated or candidate photo swaps it and stays in the moderation queue", async () => {
  fs.writeFileSync(
    path.join(runtime, "quiz-validated.json"),
    JSON.stringify({ [species]: [{ title: validatedTitle, local: "erithacus-rubecula/abcdef0123.jpg" }] }),
  );
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: "player" };
    next();
  });
  app.use("/api", createQuizRoutes());
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const realFetch = globalThis.fetch;
  const store = new Map();
  globalThis.fetch = (url, init) => realFetch(`${base}${url}`, init);
  globalThis.document = { createElement: fakeNode };
  globalThis.window = { confirm: () => true, alert: (message) => assert.fail(message) };
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  };

  try {
    for (const [title, url, validated] of [
      [validatedTitle, validatedUrl, true],
      [candidateTitle, candidateUrl, false],
    ]) {
      const host = fakeNode();
      let reported = null;
      attachReportControl(host, {
        name: species,
        url,
        title,
        validated,
        categoryId: "oiseaux-france",
        onReported: (detail) => {
          reported = detail;
        },
      });
      const bar = host.children[0];
      await bar.children[0].click();
      assert.equal(bar.removed, true);
      assert.equal(reported?.title, title);
      assert.equal(reported.validated, validated);
      assert.equal("skip" in reported, false);
    }

    const queue = listReports();
    assert.deepEqual(queue.map((item) => item.title).sort(), [validatedTitle, candidateTitle].sort());
    assert.equal(queue.find((item) => item.title === validatedTitle).validated, true);
    // La photo validée reste dans le bassin jusqu'à la décision de l'admin.
    assert.equal(wasReportedLocally(validatedTitle), false);
    assert.equal(wasReportedLocally(candidateTitle), true);
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.localStorage;
    server.close();
  }
});

test("replacement photos skip the reported photo and duplicates of the same file", () => {
  const thumb = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Erithacus_rubecula_two.jpg/800px-Erithacus_rubecula_two.jpg";
  assert.deepEqual(replacementPhotos([candidateUrl, thumb, otherUrl, otherUrl], [candidateUrl]), [otherUrl]);
  assert.deepEqual(replacementPhotos([validatedUrl, otherUrl], [validatedUrl]), [otherUrl]);
  assert.deepEqual(replacementPhotos([validatedUrl], [validatedUrl]), []);
});

test("training frames replace a reported photo with another one of the same answer", () => {
  const app = fs.readFileSync(new URL("../../public/js/app.js", import.meta.url), "utf8");
  assert.match(app, /onReported: \(\) => onSkip\?\.\(\)/);
  assert.match(app, /replacementPhotos\(result\.urls \|\| \[\], urls\)/);
  assert.match(app, /urls: photos\[sex\]/);
});
