import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { collectAllLeaves, playableLeaves } from "../../public/js/catalog-nav.js";
import { WELCOME_POINTS, shouldShowOnboarding } from "../../public/js/onboarding.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pub = (file) => path.join(root, "public", file);
const read = (file) => fs.readFileSync(pub(file), "utf8");
const json = (file) => JSON.parse(read(file));

function countEntries(file) {
  const quiz = json(file);
  if (Array.isArray(quiz.groupes) && quiz.groupes.length) {
    return quiz.groupes.reduce((sum, group) => {
      const data = typeof group === "string" ? json(group) : group;
      return sum + (data.questions || []).length;
    }, 0);
  }
  return (quiz.questions || []).length;
}

test("catalog entry counts match the quiz files", () => {
  const leaves = playableLeaves(collectAllLeaves(json("data/catalog.json").domains));
  assert.equal(leaves.length, 20);
  for (const leaf of leaves) {
    assert.equal(leaf.entrees, countEntries(leaf.fichier), leaf.fichier);
    assert.ok(fs.existsSync(pub(`assets/catalog/${leaf.id}.png`)), leaf.id);
    assert.equal(json(leaf.fichier).id, leaf.fichier.replace(/^data\//, "").replace(/\.json$/, ""));
  }
});

test("welcome screen presents the three tabs and keeps its storage key", () => {
  assert.deepEqual(
    WELCOME_POINTS.map(([label]) => label),
    ["S’entraîner", "Mon carnet", "Classement"],
  );
  const store = new Map();
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null };
  try {
    assert.equal(shouldShowOnboarding(), true);
    store.set("quiquiz:onboarding:v2", "1");
    assert.equal(shouldShowOnboarding(), false);
  } finally {
    delete globalThis.localStorage;
  }
});

test("service worker cache is newer than v50 and every precached file exists", () => {
  const sw = read("sw.js");
  const version = Number(sw.match(/quiquiz-shell-v(\d+)/)?.[1]);
  assert.ok(version > 50);
  const list = sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1];
  const files = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  for (const file of files) {
    if (file !== "/") assert.ok(fs.existsSync(pub(file)), file);
  }
  for (const name of fs.readdirSync(pub("js")).filter((item) => item.endsWith(".js"))) {
    assert.ok(files.includes(`/js/${name}`), name);
  }
});

test("referenced mascot and decor images exist and stay light", () => {
  const sources = ["index.html", "manifest.webmanifest", ...fs.readdirSync(pub("js")).filter((n) => n.endsWith(".js")).map((n) => `js/${n}`)];
  const refs = new Set(sources.flatMap((file) => read(file).match(/assets\/(?:mascot|filler)\/[\w-]+\.\w+/g) || []));
  assert.ok(refs.size > 5);
  for (const ref of refs) assert.ok(fs.existsSync(pub(ref)), ref);
  let total = 0;
  for (const dir of ["assets/mascot", "assets/filler"]) {
    for (const name of fs.readdirSync(pub(dir))) total += fs.statSync(pub(`${dir}/${name}`)).size;
  }
  assert.ok(total < 1024 * 1024, `${total} bytes`);
});

test("the server has no local login or stock shortcut", () => {
  const index = fs.readFileSync(path.join(root, "server/index.js"), "utf8");
  const authRoutes = [...index.matchAll(/app\.(?:get|post)\(\s*"(\/auth\/[^"]+)"/g)].map((match) => match[1]).sort();
  assert.deepEqual(authRoutes, [
    "/auth/failed",
    "/auth/google",
    "/auth/google/callback",
    "/auth/logout",
    "/auth/providers",
    "/auth/steam",
    "/auth/steam/return",
  ]);
  assert.match(index, /createTestEngine\(\)/);
  assert.match(index, /createDailyEngine\(\)/);
  const quizRoutes = fs.readFileSync(path.join(root, "server/routes/quizRoutes.js"), "utf8");
  const stockRoutes = [...quizRoutes.matchAll(/router\.(\w+)\("(\/test-[^"]+)"/g)].map((match) => `${match[1]} ${match[2]}`);
  assert.deepEqual(stockRoutes, ["get /test-images/:token", "get /test-stock/ready"]);
});
