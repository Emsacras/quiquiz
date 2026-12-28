import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import express from "express";
import {
  acceptableStoredTitle,
  describePage,
  findThemedPhotos,
  looksLikeOtherKind,
  rankSpeciesSubcategories,
  speciesPageAccepted,
} from "../../public/js/photo-search.js";

const require = createRequire(import.meta.url);
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-photos-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const pool = require("../services/quizPoolService");
const catalog = require("../services/photoCatalog");
const { issueImageGrant, takeImageGrant } = require("../services/imageGrant");
const { createQuizRoutes } = require("../routes/quizRoutes");
const { buildDuelPack } = require("../services/duelPackService");

function page(title, categories = [], description = "") {
  const file = title.replace(/^File:/, "").replace(/ /g, "_");
  return {
    title,
    imageinfo: [
      {
        url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${file}`,
        mime: "image/jpeg",
        width: 1200,
        height: 900,
        size: 200000,
        extmetadata: {
          Categories: { value: categories.join("|") },
          ImageDescription: { value: description },
          LicenseShortName: { value: "CC BY-SA 4.0" },
        },
      },
    ],
  };
}

function fakeClient(categories, { search = null } = {}) {
  let failures = 0;
  const queries = [];
  const pages = (list) => ({ query: { pages: Object.fromEntries(list.map((item, index) => [index, item])) } });
  return {
    queries,
    failures: () => failures,
    async commons(params) {
      if (params.prop === "categoryinfo") {
        return pages(
          params.titles.split("|").map((title) => {
            const found = categories[title.replace(/^Category:/, "")];
            return found ? { title, categoryinfo: { files: found.files?.length || 0, subcats: found.subcats?.length || 0 } } : { title, missing: "" };
          }),
        );
      }
      if (params.list === "categorymembers") {
        const found = categories[params.cmtitle.replace(/^Category:/, "")] || {};
        const titles = params.cmtype === "subcat" ? (found.subcats || []).map((name) => `Category:${name}`) : (found.files || []).map((item) => item.title);
        return { query: { categorymembers: titles.map((title) => ({ title })) } };
      }
      if (params.generator === "categorymembers") return pages(categories[params.gcmtitle.replace(/^Category:/, "")]?.files || []);
      if (params.generator === "search") {
        queries.push(params.gsrsearch);
        if (!search) {
          failures += 1;
          return null;
        }
        return pages(search);
      }
      return pages([]);
    },
    async wikipedia() {
      return pages([{ title: "x", missing: "" }]);
    },
    async wikidata() {
      return {};
    },
  };
}

test("baby photos come from the juvenile category of that species", async () => {
  const client = fakeClient({
    "Ursus arctos": { files: [page("File:Ursus arctos adult.jpg", ["Ursus arctos"])], subcats: ["Ursus arctos (juvenile)"] },
    "Ursus arctos (juvenile)": {
      files: [
        ...Array.from({ length: 7 }, (_, i) => page(`File:Ursus arctos cub ${"abcdefg"[i]}.jpg`, ["Ursus arctos (juvenile)"])),
        page("File:Ursus arctos cub drawing.jpg", ["Ursus arctos (juvenile)"]),
        page("File:Dead bear cub.jpg", ["Ursus arctos (juvenile)"]),
      ],
    },
  });
  const result = await findThemedPhotos({ kind: "baby", name: "Ursus arctos", commonName: "Ourson", imageQuery: "bear cub" }, { client });
  assert.equal(result.items.length, 7);
  assert.ok(result.items.every((item) => item.title.startsWith("File:Ursus arctos cub ")));
  assert.equal(result.incomplete, false);
});

test("a failed search never falls back to adult photos", async () => {
  const client = fakeClient({
    "Coturnix coturnix": { files: [page("File:Coturnix coturnix in field.jpg", ["Coturnix coturnix"])] },
  });
  const result = await findThemedPhotos({ kind: "baby", name: "Coturnix coturnix", commonName: "Cailleteau" }, { client });
  assert.deepEqual(result.items, []);
  assert.equal(result.incomplete, true);
  assert.ok(client.queries.every((query) => query.includes("Coturnix coturnix")));
});

test("search results must name the species and show a young animal", async () => {
  const client = fakeClient(
    { "Balaenoptera musculus": { files: [page("File:Blue whale.jpg", ["Balaenoptera musculus"])] } },
    {
      search: [
        page("File:Humpback whale calf.jpg", ["Megaptera novaeangliae (juvenile)"]),
        page("File:Balaenoptera musculus surfacing.jpg", ["Balaenoptera musculus"]),
        page("File:Balaenoptera musculus calf.jpg", ["Balaenoptera musculus"]),
      ],
    },
  );
  const result = await findThemedPhotos({ kind: "baby", name: "Balaenoptera musculus", commonName: "Baleineau", imageQuery: "whale calf" }, { client });
  assert.deepEqual(result.items.map((item) => item.title), ["File:Balaenoptera musculus calf.jpg"]);
});

test("species filters drop drawings, tracks and unrelated subcategories", () => {
  assert.equal(speciesPageAccepted(describePage(page("File:Vulpes vulpes.jpg", ["Vulpes vulpes"])), "Vulpes vulpes"), true);
  assert.equal(speciesPageAccepted(describePage(page("File:Vulpes vulpes 2.jpg", ["Vulpes vulpes tracks"])), "Vulpes vulpes"), false);
  assert.equal(speciesPageAccepted(describePage(page("File:Vulpes lagopus.jpg", ["Vulpes vulpes"])), "Vulpes vulpes"), false);
  assert.equal(acceptableStoredTitle("species", "File:Quercus robur foglia.svg"), false);
  assert.deepEqual(
    rankSpeciesSubcategories(["Category:Vulpes vulpes (dead)", "Category:Vulpes vulpes tracks", "Category:Quality images of Vulpes vulpes"], "Vulpes vulpes"),
    ["Category:Quality images of Vulpes vulpes"],
  );
  assert.equal(looksLikeOtherKind("File:Roe deer track03.jpg", ["track"]), true);
  assert.equal(looksLikeOtherKind("File:Blueberries 2.jpg", [{ kind: "fruit", commonName: "Myrtille" }]), true);
});

test("validation is stored under the quiz kind of the answer", () => {
  assert.equal(catalog.kindForAnswer("Ursus arctos", "Ourson"), "baby");
  assert.equal(catalog.kindForAnswer("Quercus robur", "Chêne pédonculé"), "");
  assert.equal(catalog.kindForAnswer("Quercus robur", "Chêne pédonculé", "leaf"), "leaf");
  assert.equal(catalog.kindForAnswer("Quercus robur", "Chêne pédonculé", "species"), "species");
  assert.equal(catalog.kindForAnswer("Turdus merula", "Merle noir", "baby"), "species");
  const grant = issueImageGrant({ name: "Ursus arctos", title: "File:Cub.jpg", answer: "Ourson" });
  assert.equal(takeImageGrant(grant.token, { name: "Ursus arctos", title: "File:Cub.jpg" }).kind, "baby");
});

function writeThemed(kind, name, titles) {
  const dir = path.join(runtime, "quiz-pools-themed", kind);
  fs.mkdirSync(dir, { recursive: true });
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  fs.writeFileSync(
    path.join(dir, `${slug}.json`),
    JSON.stringify({
      name,
      kind,
      v: pool.POOL_VERSION,
      savedAt: Date.now(),
      incomplete: false,
      items: titles.map((title) => ({ title, url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${title.slice(5).replace(/ /g, "_")}` })),
    }),
  );
}

test("themed pools are separate and reported candidates stay out until an admin decides", async () => {
  const name = "Capreolus capreolus";
  fs.writeFileSync(
    path.join(runtime, "quiz-validated.json"),
    JSON.stringify({
      [name]: [
        { title: "File:Capreolus capreolus in forest.jpg", local: "capreolus-capreolus/aaaaaaaa01.jpg", auto: true },
        { title: "File:Roe deer track03.jpg", local: "capreolus-capreolus/aaaaaaaa02.jpg", auto: true },
      ],
      [`track::${name}`]: [{ title: "File:Roe deer tracks snow.jpg", local: "track-capreolus-capreolus/aaaaaaaa03.jpg", auto: true, v: pool.POOL_VERSION }],
    }),
  );
  writeThemed("track", name, ["File:Roe deer track mud.jpg", "File:Roe deer footprint.jpg"]);

  const species = await pool.getPool(name, { validatedOnly: true });
  assert.deepEqual(species.map((item) => item.title), ["File:Capreolus capreolus in forest.jpg"]);

  const tracks = await pool.getPool(name, { kind: "track" });
  assert.deepEqual(tracks.map((item) => item.title).sort(), ["File:Roe deer footprint.jpg", "File:Roe deer track mud.jpg", "File:Roe deer tracks snow.jpg"]);

  assert.equal(pool.addReport({ name, title: "File:Roe deer track mud.jpg", categoryId: "traces-animaux", ip: "1" }).ok, true);
  assert.equal(pool.addReport({ name, title: "File:Roe deer tracks snow.jpg", categoryId: "traces-animaux", ip: "1" }).ok, true);
  assert.equal(pool.listReports().find((item) => item.title === "File:Roe deer track mud.jpg").name, `track::${name}`);

  const after = (await pool.getPool(name, { kind: "track" })).map((item) => item.title).sort();
  assert.deepEqual(after, ["File:Roe deer footprint.jpg", "File:Roe deer tracks snow.jpg"]);
  assert.deepEqual(pool.blockedAmong(["File:Roe deer track mud.jpg", "File:Roe deer tracks snow.jpg", "File:Other.jpg"]), ["File:Roe deer track mud.jpg"]);

  pool.dismissReport("File:Roe deer track mud.jpg");
  assert.ok((await pool.getPool(name, { kind: "track" })).some((item) => item.title === "File:Roe deer track mud.jpg"));

  pool.blacklistPhoto({ name, title: "File:Roe deer tracks snow.jpg", kind: "track" });
  assert.equal(pool.listReports().length, 0);
  assert.equal(pool.listBlacklist()[0].name, `track::${name}`);

  const legacy = await pool.cleanLegacyValidated();
  assert.deepEqual(legacy.map((row) => row.title), ["File:Roe deer track03.jpg"]);
  await pool.cleanLegacyValidated({ apply: true });
  assert.deepEqual(pool.listValidated().map((item) => item.title), ["File:Capreolus capreolus in forest.jpg"]);
});

test("any displayed image title can be reported", () => {
  assert.equal(pool.isModerationTitle("File:Fossil ammonite in Paris district.jpg"), true);
  assert.equal(pool.isModerationTitle("not a file"), false);
});

test("pool route serves themed entries and checks blocked titles for guests", async () => {
  writeThemed("baby", "Ursus arctos", ["File:Bear cub.jpg"]);
  const app = express();
  app.use("/api", createQuizRoutes());
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await fetch(`${base}/api/pool?name=Ursus%20arctos&kind=baby`);
    const data = await res.json();
    assert.equal(data.kind, "baby");
    assert.deepEqual(data.items.map((item) => item.title), ["File:Bear cub.jpg"]);
    assert.equal((await fetch(`${base}/api/pool?name=Unknown%20thing&kind=baby`)).status, 404);
    pool.blacklistPhoto({ name: "Ursus arctos", title: "File:Bear cub.jpg", kind: "baby" });
    const check = await fetch(`${base}/api/blocked-check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ titles: ["File:Bear cub.jpg", "File:Fine.jpg"] }),
    });
    assert.deepEqual((await check.json()).titles, ["File:Bear cub.jpg"]);
  } finally {
    server.close();
  }
});

test("duels for themed quizzes keep their photo kind", () => {
  const { pack } = buildDuelPack({ categoryId: "bebes-animaux", seed: "photos" });
  assert.ok(pack.every((question) => question.mediaKind === "baby"));
  const birds = buildDuelPack({ categoryId: "oiseaux-francais", seed: "photos" }).pack;
  assert.ok(birds.every((question) => question.mediaKind === ""));
});
