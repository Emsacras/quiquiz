import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { normalizeCatalog } from "../../public/js/catalog-nav.js";
import { notebookPages, notebookSummary, reviewGroups, stampTotals } from "../../public/js/carnet.js";
import { parseHash, routeToHash } from "../../public/js/router.js";

const require = createRequire(import.meta.url);
const express = require("express");
const { createRateLimit } = require("../http/rateLimit");
const { listQuizIds } = require("../services/testStockCatalog");
const { TIERS } = require("../services/testTiers");

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const catalog = normalizeCatalog(JSON.parse(fs.readFileSync(path.join(root, "public/data/catalog.json"), "utf8")));

test("the notebook has one page per category and 72 stamps", () => {
  const pages = notebookPages(catalog.domains);
  assert.deepEqual(pages.map((page) => page.shortName), ["Animaux", "Plantes", "Géographie", "Sciences", "France", "Quotidien"]);
  assert.deepEqual(pages.map((page) => page.rows.length), [9, 5, 3, 4, 1, 2]);
  assert.deepEqual(stampTotals(pages), { earned: 0, total: 72 });
  const ids = pages.flatMap((page) => page.rows.map((row) => row.quizId));
  assert.deepEqual([...ids].sort(), [...listQuizIds()].sort());
  assert.deepEqual(pages[0].rows[0].stamps.map((stamp) => stamp.id), Object.keys(TIERS));
});

test("server stamps land on the right row", () => {
  const pages = notebookPages(catalog.domains, [
    { quizId: "oiseaux-francais", tier: "bronze", day: "2026-12-27" },
    { quizId: "oiseaux-francais", tier: "argent", day: "2026-12-28" },
    { quizId: "oiseaux-francais", tier: "or", day: "2026-12-28" },
    { quizId: "reptiles-france", tier: "bronze", day: "2026-12-28" },
    { quizId: "animaux", tier: "bronze" },
  ]);
  assert.deepEqual(stampTotals(pages), { earned: 4, total: 72 });
  assert.equal(pages[0].gold, 1);
  assert.deepEqual(pages[0].rows[2].stamps.map((stamp) => stamp.earned), [true, false, false]);
});

test("summary and review groups", () => {
  assert.equal(notebookSummary({ stamps: { earned: 3, total: 60 }, streak: 3 }), "3 tampons sur 60 · série de 3 jours");
  assert.equal(notebookSummary({ stamps: null, streak: 1 }), "Série de 1 jour");
  assert.deepEqual(reviewGroups([{ categoryId: "a" }, { categoryId: "b" }, { categoryId: "a" }]), [
    { categoryId: "a", count: 2 },
    { categoryId: "b", count: 1 },
  ]);
  assert.deepEqual(parseHash(routeToHash({ name: "carnet-revise" })), { name: "carnet-revise" });
});

test("rate limits behind nginx are per client", async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(createRateLimit({ windowMs: 60_000, max: 2 }));
  app.get("/", (req, res) => res.json({ ip: req.ip }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const hit = (forwarded) => fetch(url, { headers: { "X-Forwarded-For": forwarded } });
  try {
    assert.equal((await hit("203.0.113.1")).status, 200);
    assert.equal((await hit("203.0.113.1")).status, 200);
    assert.equal((await hit("203.0.113.1")).status, 429);
    assert.equal((await hit("198.51.100.9, 203.0.113.1")).status, 429);
    const other = await hit("203.0.113.2");
    assert.equal(other.status, 200);
    assert.equal((await other.json()).ip, "203.0.113.2");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  const nginx = fs.readFileSync(path.join(root, "deploy/nginx-quiquiz.fr.conf"), "utf8");
  assert.match(nginx, /X-Forwarded-For \$proxy_add_x_forwarded_for/);
});
