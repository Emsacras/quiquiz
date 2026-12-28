import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { createEntrySpares } from "../../public/js/quiz-play.js";

const require = createRequire(import.meta.url);
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-stock-search-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";
process.env.COMMONS_GAP_MS = "1";

const { loadQuizEntries } = require("../services/testStockCatalog");
const { collectEntryPhotos, SEARCH_VERSION } = require("../services/testPhotoSearch");
const stock = require("../services/testStockService");

function page(title, categories = [], license = "CC BY-SA 4.0") {
  const file = title.replace(/^File:/, "").replace(/ /g, "_");
  return {
    title,
    imageinfo: [
      {
        url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${file}`,
        thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${file}/1400px-${file}`,
        mime: "image/jpeg",
        width: 1200,
        height: 900,
        extmetadata: { Categories: { value: categories.join("|") }, LicenseShortName: { value: license } },
      },
    ],
  };
}

function fakeCommons(categories) {
  const all = new Map(Object.values(categories).flatMap((row) => row.files || []).map((item) => [item.title, item]));
  const pages = (list) => ({ query: { pages: Object.fromEntries(list.map((item, index) => [index, item])) } });
  const name = (value) => String(value || "").replace(/^Category:/, "").replace(/_/g, " ");
  return async (input) => {
    const url = new URL(String(input));
    const params = Object.fromEntries(url.searchParams);
    let data = {};
    if (url.host === "commons.wikimedia.org") {
      if (params.prop === "categoryinfo") {
        data = pages(params.titles.split("|").map((title) => {
          const found = categories[name(title)];
          return found ? { title, categoryinfo: { files: found.files?.length || 0, subcats: found.subcats?.length || 0 } } : { title, missing: "" };
        }));
      } else if (params.list === "categorymembers") {
        const found = categories[name(params.cmtitle)] || {};
        const titles = params.cmtype === "subcat" ? (found.subcats || []).map((sub) => `Category:${sub}`) : (found.files || []).map((item) => item.title);
        data = { query: { categorymembers: titles.map((title) => ({ title })) } };
      } else if (params.generator === "categorymembers") {
        data = pages(categories[name(params.gcmtitle)]?.files || []);
      } else if (params.generator === "search") {
        data = pages([]);
      } else if (params.titles) {
        data = pages(params.titles.split("|").map((title) => all.get(title)).filter(Boolean));
      }
    } else if (url.host.endsWith("wikipedia.org")) {
      data = pages([{ title: "x", missing: "" }]);
    }
    return new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
  };
}

async function withCommons(categories, run) {
  const real = globalThis.fetch;
  globalThis.fetch = fakeCommons(categories);
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}

function writeStock(quizId, kind, entries) {
  const dir = path.join(runtime, "test-stock", "quizzes");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${quizId}.json`), JSON.stringify({ quizId, kind, savedAt: 1, entries }));
}

function stored(quizId, entryKey, titles) {
  return titles.map((title) => ({
    id: stock.photoIdFor(quizId, entryKey, title),
    title,
    url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/x.jpg",
    validated: true,
  }));
}

const letters = "abcdefghijklmnop";

test("themed test photos use the stricter search and need a reusable license", async () => {
  const entry = loadQuizEntries("bebes-animaux").entries.find((row) => row.nomScientifique === "Ursus arctos");
  const cubs = Array.from({ length: 12 }, (_, i) => page(`File:Ursus arctos cub ${letters[i]}.jpg`, ["Ursus arctos (juvenile)"]));
  const categories = {
    "Ursus arctos": { files: [page("File:Ursus arctos adult.jpg", ["Ursus arctos"])], subcats: ["Ursus arctos (juvenile)"] },
    "Ursus arctos (juvenile)": { files: [...cubs, page("File:Ursus arctos cub zz.jpg", ["Ursus arctos (juvenile)"], "CC BY-NC 4.0")] },
  };
  const result = await withCommons(categories, () => collectEntryPhotos(entry));
  assert.equal(result.wide.length, 12);
  assert.ok(result.wide.every((item) => /^File:Ursus arctos cub [a-l]\.jpg$/.test(item.title)));
  assert.match(result.wide[0].thumbUrl, /1400px-/);
});

test("species test photos drop tracks and other species", async () => {
  const entry = { kind: "species", nomScientifique: "Vulpes vulpes", nomCommun: "Renard roux" };
  const categories = {
    "Vulpes vulpes": {
      files: [
        page("File:Vulpes vulpes 1.jpg", ["Vulpes vulpes"]),
        page("File:Vulpes vulpes 2.jpg", ["Vulpes vulpes tracks"]),
        page("File:Vulpes lagopus.jpg", ["Vulpes vulpes"]),
      ],
    },
  };
  const result = await withCommons(categories, () => collectEntryPhotos(entry));
  assert.deepEqual(result.wide.map((item) => item.title), ["File:Vulpes vulpes 1.jpg"]);
});

test("legacy stock is held back or filtered, then rebuilt on its own", async () => {
  const babies = loadQuizEntries("bebes-animaux");
  const baby = babies.entries.find((row) => row.nomScientifique === "Ursus arctos");
  const old = stored("bebes-animaux", baby.entryKey, Array.from({ length: 10 }, (_, i) => `File:Bear ${i}.jpg`));
  old[0] = stored("bebes-animaux", baby.entryKey, ["File:Ursus arctos cub a.jpg"])[0];
  writeStock("bebes-animaux", "baby", { [baby.entryKey]: { entryKey: baby.entryKey, photos: old } });

  const reptiles = loadQuizEntries("reptiles-france");
  const reptile = reptiles.entries[0];
  const name = reptile.nomScientifique;
  const good = Array.from({ length: 10 }, (_, i) => `File:${name} ${letters[i]}.jpg`);
  const kept = stored("reptiles-france", reptile.entryKey, [...good, `File:${name} skull.jpg`, `File:${name} z.jpg`]);
  writeStock("reptiles-france", "species", { [reptile.entryKey]: { entryKey: reptile.entryKey, photos: kept } });

  const clouds = loadQuizEntries("nuages");
  const cloud = clouds.entries[0];
  writeStock("nuages", "cloud", { [cloud.entryKey]: { entryKey: cloud.entryKey, searchVersion: SEARCH_VERSION, photos: stored("nuages", cloud.entryKey, good) } });

  const counts = stock.readyCounts();
  assert.equal(counts["bebes-animaux"].ready, 0);
  assert.equal(counts["reptiles-france"].ready, 1);
  assert.equal(counts.nuages.ready, 1);
  const shown = stock.usablePhotos(stock.readQuizStock("reptiles-france").entries[reptile.entryKey], "species", new Set(), new Set());
  assert.equal(shown.some((photo) => photo.title.includes("skull")), false);
  assert.deepEqual(stock.legacyQuizIds().sort(), ["bebes-animaux", "reptiles-france"]);

  const categories = {
    "Ursus arctos": { files: [], subcats: ["Ursus arctos (juvenile)"] },
    "Ursus arctos (juvenile)": { files: Array.from({ length: 10 }, (_, i) => page(`File:Ursus arctos cub ${letters[i]}.jpg`, ["Ursus arctos (juvenile)"])) },
    [name]: { files: [...good.map((title) => page(title, [name])), page(`File:${name} z.jpg`, [`${name} tracks`])] },
  };
  await withCommons(categories, () => stock.buildAllStocks({ legacyOnly: true }));

  const rebuilt = stock.readQuizStock("bebes-animaux");
  assert.deepEqual(Object.keys(rebuilt.entries), [baby.entryKey]);
  const row = rebuilt.entries[baby.entryKey];
  assert.equal(row.searchVersion, SEARCH_VERSION);
  assert.equal(row.photos.length, 10);
  assert.equal(row.photos.find((photo) => photo.id === old[0].id).validated, true);
  assert.equal(row.photos.some((photo) => photo.id === old[1].id), false);
  assert.ok(stock.creditForPhoto({ quizId: "bebes-animaux", entryKey: baby.entryKey, photoId: old[1].id }));

  const species = stock.readQuizStock("reptiles-france").entries[reptile.entryKey];
  assert.deepEqual(species.photos.map((photo) => photo.title).sort(), [...good].sort());
  assert.deepEqual(stock.legacyQuizIds(), []);
  assert.equal(stock.readyCounts()["bebes-animaux"].ready, 1);
});

test("an entry without a photo is replaced by an unused entry", () => {
  const entry = (id) => ({ id, groupe: "g", nom_scientifique: `S ${id}`, nom_commun: `C ${id}` });
  const [a, b, c, d] = ["a", "b", "c", "d"].map(entry);
  const spares = createEntrySpares([[a, b, c], [a, b, c, d]], { maxMisses: 2 });
  assert.equal(spares.miss(a), true);
  assert.equal(spares.take([a, b]).id, "c");
  assert.equal(spares.miss(c), true);
  assert.equal(spares.take([c, b]).id, "d");
  assert.equal(spares.miss(d), false);
  spares.found();
  assert.equal(spares.miss(d), true);
  assert.equal(spares.take([d, b]), null);
});
