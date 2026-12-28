import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import sharp from "sharp";
import { createRequire } from "node:module";
import {
  countryOutlineUrl,
  countryOutlineSlug,
  COUNTRY_OUTLINE_CREDIT,
  COUNTRY_OUTLINE_SOURCE
} from "../../public/js/country-outlines.js";

const require = createRequire(import.meta.url);

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-stock-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";

const {
  isPhotoTitle,
  isMapTitle,
  isFlagTitle,
  isReusableLicense,
  kindAcceptsTitle
} = require("../services/testPhotoFilter");
const { loadQuizEntries, entryKey, readyThreshold, isSingletonKind } = require("../services/testStockCatalog");
const {
  drawEntries,
  markAnswered,
  creditForToken,
  servePhoto,
  reportShownPhoto,
  readyCounts,
  photoIdFor,
  readQuizStock,
  buildQuizStock,
  validateShownPhoto,
  tokenForPhoto,
  usablePhotos
} = require("../services/testStockService");
const { outlineSlug, neutralOutlineSvg } = require("../services/testOutline");
const { config } = require("../config");
const { createQuizRoutes } = require("../routes/quizRoutes");

function writeStock(quizId, kind, entries) {
  const dir = path.join(runtime, "test-stock", "quizzes");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${quizId}.json`),
    JSON.stringify({
      quizId,
      kind,
      savedAt: Date.now(),
      entries: Object.fromEntries(Object.entries(entries).map(([key, row]) => [key, { searchVersion: 2, ...row }]))
    })
  );
}

function photos(quizId, entryKey, count, { validated = 0, prefix = "Photo" } = {}) {
  return Array.from({ length: count }, (_, index) => {
    const title = `File:${prefix} ${index + 1}.jpg`;
    return {
      id: photoIdFor(quizId, entryKey, title),
      title,
      url: "https://upload.wikimedia.org/wikipedia/commons/a/a1/Example.jpg",
      thumbUrl: "https://upload.wikimedia.org/wikipedia/commons/a/a1/Example.jpg",
      artist: "Auteur",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      commonsPage: "https://commons.wikimedia.org/wiki/File:Example.jpg",
      validated: index < validated
    };
  });
}

test("écarte cartes, drapeaux, logos, dessins et peintures", () => {
  assert.equal(isPhotoTitle("File:France location map.svg"), false);
  assert.equal(isPhotoTitle("File:Flag of France.svg"), false);
  assert.equal(isPhotoTitle("File:Logo entreprise.png"), false);
  assert.equal(isPhotoTitle("File:Bird drawing.jpg"), false);
  assert.equal(isPhotoTitle("File:Robin painting.jpg"), false);
  assert.equal(isPhotoTitle("File:Puppy sculpture.jpg"), false);
  assert.equal(isPhotoTitle("File:Erithacus rubecula 01.jpg"), true);
  assert.equal(isReusableLicense("No restrictions"), true);
  assert.equal(isFlagTitle("File:Flag of France.svg"), true);
  assert.equal(isMapTitle("File:Flag of France.svg"), false);
  assert.equal(kindAcceptsTitle("map", "File:Flag of France.svg"), false);
  assert.equal(kindAcceptsTitle("map", "File:France blank map.svg"), false);
  assert.equal(kindAcceptsTitle("map", "Outline:france"), true);
});

test("chaque type de média a son filtre, sans écarter les dessins", () => {
  assert.equal(kindAcceptsTitle("species", "File:Bird drawing.jpg"), false);
  assert.equal(kindAcceptsTitle("diagram", "File:Bird drawing.jpg"), true);
  assert.equal(kindAcceptsTitle("diagram", "File:Skeleton diagram.svg"), true);
  assert.equal(kindAcceptsTitle("carte", "File:France blank map.svg"), true);
  assert.equal(kindAcceptsTitle("sign", "File:France road sign B14 (60).svg"), true);
  assert.equal(kindAcceptsTitle("pictogram", "File:DANGER-electricite.jpg"), true);
  assert.equal(kindAcceptsTitle("arms", "File:Blason ville.svg"), true);
  assert.equal(kindAcceptsTitle("sky", "File:Celestial map Ori.svg"), true);
  assert.equal(kindAcceptsTitle("writing", "File:Greek inscription.jpg"), true);
  assert.equal(kindAcceptsTitle("audio", "File:Bird drawing.jpg"), false);
  assert.equal(kindAcceptsTitle("audio", "File:Turdus merula song.ogg"), true);
  assert.equal(kindAcceptsTitle("carte", "File:Flag of France.svg"), false);
  for (const kind of ["carte", "diagram", "sign", "pictogram", "arms", "sky", "writing"]) {
    assert.equal(isSingletonKind(kind), true, kind);
    assert.equal(readyThreshold(kind), 1, kind);
  }
  assert.equal(isSingletonKind("audio"), false);
  assert.equal(readyThreshold("audio"), 10);
});

test("n'accepte que les licences réutilisables avec crédit", () => {
  assert.equal(isReusableLicense("CC0"), true);
  assert.equal(isReusableLicense("CC BY 4.0"), true);
  assert.equal(isReusableLicense("CC BY-SA 3.0"), true);
  assert.equal(isReusableLicense("Public domain"), true);
  assert.equal(isReusableLicense("CC BY-NC 4.0"), false);
  assert.equal(isReusableLicense("GFDL"), false);
  assert.equal(isReusableLicense(""), false);
});

test("range les photos par quiz et par entrée, ids de capitales compris", () => {
  const leaves = loadQuizEntries("feuilles-arbres");
  const trees = loadQuizEntries("arbres-france");
  const leaf = leaves.entries.find((entry) => entry.nomScientifique === "Quercus robur");
  const tree = trees.entries.find((entry) => entry.nomScientifique === "Quercus robur");
  assert.ok(leaf && tree);
  assert.notEqual(`${leaves.quizId}:${leaf.entryKey}`, `${trees.quizId}:${tree.entryKey}`);
  assert.notEqual(photoIdFor(leaves.quizId, leaf.entryKey, "File:Oak.jpg"), photoIdFor(trees.quizId, tree.entryKey, "File:Oak.jpg"));

  const capitals = loadQuizEntries("capitales-monde");
  const keys = new Set(capitals.entries.map((entry) => entry.entryKey));
  assert.equal(keys.size, capitals.entries.length);
  assert.equal(capitals.entries[0].entryKey, entryKey(capitals.entries[0].groupId, capitals.entries[0].questionId, 0));
  assert.equal(readyThreshold("flag"), 1);
  assert.equal(readyThreshold("map"), 1);
  assert.equal(readyThreshold("species"), 10);
});

test("ne tire pas une entrée sous le seuil, puis seulement les photos validées", () => {
  const quiz = loadQuizEntries("reptiles-france");
  const short = quiz.entries[0];
  const full = quiz.entries[1];
  const validated = quiz.entries[2];
  writeStock("reptiles-france", "species", {
    [short.entryKey]: { entryKey: short.entryKey, photos: photos("reptiles-france", short.entryKey, 4) },
    [full.entryKey]: { entryKey: full.entryKey, photos: photos("reptiles-france", full.entryKey, 10) },
    [validated.entryKey]: {
      entryKey: validated.entryKey,
      photos: photos("reptiles-france", validated.entryKey, 12, { validated: 10, prefix: "Valid" })
    }
  });

  const counts = readyCounts();
  assert.equal(counts["reptiles-france"].ready, 2);
  assert.equal(counts["reptiles-france"].openForTests, false);

  const drawn = drawEntries("reptiles-france", 2);
  assert.equal(drawn.ok, true);
  const keys = drawn.items.map((item) => item.entryKey).sort();
  assert.deepEqual(keys, [full.entryKey, validated.entryKey].sort());
  for (const item of drawn.items) {
    assert.match(item.imageUrl, /^\/api\/test-images\/[A-Za-z0-9_-]+$/);
    assert.equal(item.imageUrl.includes("reptile"), false);
    assert.equal(JSON.stringify(item).includes(full.nomScientifique), false);
  }

  const validatedDraw = drawn.items.find((item) => item.entryKey === validated.entryKey);
  const stored = readQuizStock("reptiles-france").entries[validated.entryKey].photos;
  const chosen = stored.find((photo) => photo.id === validatedDraw.photoId);
  assert.equal(chosen.validated, true);
});

test("une bonne réponse valide la photo, le crédit attend la réponse", async () => {
  const quiz = loadQuizEntries("nuages");
  const entry = quiz.entries[0];
  writeStock("nuages", "cloud", {
    [entry.entryKey]: { entryKey: entry.entryKey, photos: photos("nuages", entry.entryKey, 10, { prefix: "Cloud" }) }
  });
  const drawn = drawEntries("nuages", 1);
  assert.equal(drawn.ok, true);
  const token = drawn.items[0].token;
  assert.equal(creditForToken(token), null);
  markAnswered(token, { correct: true });
  const credit = creditForToken(token);
  assert.equal(credit.license, "CC BY-SA 4.0");
  assert.equal(credit.artist, "Auteur");
  const stored = readQuizStock("nuages").entries[entry.entryKey].photos.find((photo) => photo.id === drawn.items[0].photoId);
  assert.equal(stored.validated, true);
});

test("un dessin de schéma n'est pas écarté de la réserve", () => {
  const quiz = loadQuizEntries("nuages");
  const entry = quiz.entries[0];
  const title = "File:Cloud diagram.svg";
  const photo = {
    id: photoIdFor("nuages", entry.entryKey, title),
    title,
    url: "https://upload.wikimedia.org/wikipedia/commons/a/a1/Cloud_diagram.svg",
    validated: false
  };
  assert.equal(usablePhotos({ photos: [photo] }, "species", new Set(), new Set()).length, 0);
  assert.equal(usablePhotos({ photos: [photo] }, "diagram", new Set(), new Set()).length, 1);
});

test("l'audio de test passe par une adresse neutre et le crédit attend la réponse", async () => {
  const quiz = loadQuizEntries("nuages");
  const entry = quiz.entries[0];
  const title = "File:Turdus merula song.ogg";
  const photo = {
    id: photoIdFor("nuages", entry.entryKey, title),
    title,
    url: "https://upload.wikimedia.org/wikipedia/commons/a/a1/Turdus_merula_song.ogg",
    artist: "Auteur",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    commonsPage: "https://commons.wikimedia.org/wiki/File:Turdus_merula_song.ogg",
    validated: false
  };
  writeStock("nuages", "cloud", {
    [entry.entryKey]: { entryKey: entry.entryKey, photos: [photo] }
  });
  const ogg = Buffer.concat([Buffer.from("OggS"), Buffer.alloc(32, 1)]);
  const cacheDir = path.join(runtime, "test-stock", "cache", photo.id.slice(0, 2));
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, `${photo.id}.aud`), ogg);
  const token = tokenForPhoto({ quizId: "nuages", entryKey: entry.entryKey, photoId: photo.id });
  assert.match(`/api/test-images/${token}`, /^\/api\/test-images\/[A-Za-z0-9_-]+$/);
  assert.equal(`/api/test-images/${token}`.includes("Turdus"), false);
  assert.equal(creditForToken(token), null);
  const served = await servePhoto(token);
  assert.equal(served.ok, true);
  assert.equal(served.contentType, "audio/ogg");
  markAnswered(token, { correct: true });
  assert.equal(creditForToken(token).artist, "Auteur");
});

test("sert une image neutre depuis le cache, sans nom dans les en-têtes", async () => {
  const quiz = loadQuizEntries("nuages");
  const entry = quiz.entries[0];
  const list = photos("nuages", entry.entryKey, 10, { prefix: "CloudServe" });
  writeStock("nuages", "cloud", {
    [entry.entryKey]: { entryKey: entry.entryKey, photos: list }
  });
  const drawn = drawEntries("nuages", 1);
  const photo = list.find((item) => item.id === drawn.items[0].photoId);
  const jpeg = await sharp({
    create: { width: 80, height: 60, channels: 3, background: { r: 20, g: 40, b: 80 } }
  })
    .jpeg()
    .toBuffer();
  const cacheDir = path.join(runtime, "test-stock", "cache", photo.id.slice(0, 2));
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, `${photo.id}.jpg`), jpeg);

  const app = express();
  app.use("/api", createQuizRoutes());
  const server = await new Promise((resolve) => {
    const httpServer = http.createServer(app);
    httpServer.listen(0, "127.0.0.1", () => resolve(httpServer));
  });
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${drawn.items[0].imageUrl}`);
  const body = Buffer.from(await response.arrayBuffer());
  const headers = Object.fromEntries(response.headers.entries());
  await new Promise((resolve) => server.close(resolve));

  assert.equal(response.status, 200);
  assert.equal(headers["content-type"], "image/jpeg");
  assert.equal(headers["cache-control"], "no-store");
  assert.equal(headers["content-disposition"], "inline");
  const blob = `${JSON.stringify(headers)} ${drawn.items[0].imageUrl}`.toLowerCase();
  assert.equal(blob.includes(entry.nomScientifique.toLowerCase()), false);
  assert.equal(blob.includes(entry.nomCommun.toLowerCase()), false);
  const meta = await sharp(body).metadata();
  assert.equal(meta.format, "jpeg");
  const served = await servePhoto(drawn.items[0].token);
  assert.equal(served.ok, true);
});

test("une photo signalée suit la modération et sort du tirage", () => {
  const quiz = loadQuizEntries("champignons-france");
  const entry = quiz.entries[0];
  writeStock("champignons-france", "species", {
    [entry.entryKey]: { entryKey: entry.entryKey, photos: photos("champignons-france", entry.entryKey, 10, { prefix: "Mushroom" }) }
  });
  const drawn = drawEntries("champignons-france", 1);
  assert.equal(drawn.ok, true);
  const reported = reportShownPhoto(drawn.items[0].token, { ip: "test" });
  assert.equal(reported.ok, true);
  const reports = JSON.parse(fs.readFileSync(path.join(runtime, "quiz-reports.json"), "utf8"));
  assert.equal(reports.items[0].title, reported.title);
  assert.equal(readyCounts()["champignons-france"].ready, 0);
});

test("un fichier de quiz déjà écrit reste lisible si l'index manque", () => {
  const quiz = loadQuizEntries("fossiles");
  const entry = quiz.entries[0];
  writeStock("fossiles", "fossil", {
    [entry.entryKey]: { entryKey: entry.entryKey, photos: photos("fossiles", entry.entryKey, 10, { prefix: "Fossil" }) }
  });
  const index = path.join(runtime, "test-stock", "index.json");
  if (fs.existsSync(index)) fs.unlinkSync(index);
  const counts = readyCounts();
  assert.equal(counts.fossiles.ready, 1);
  assert.equal(readQuizStock("fossiles").entries[entry.entryKey].photos.length, 10);
});

test("les 197 contours de test sont les SVG fixes Natural Earth, servis sans nom", async () => {
  const quiz = loadQuizEntries("pays-monde");
  assert.equal(quiz.entries.length, 197);
  const first = quiz.entries[0];
  writeStock("pays-monde", "map", {
    [first.entryKey]: {
      entryKey: first.entryKey,
      photos: [{ id: "a".repeat(24), title: "File:France blank map.svg", url: "https://upload.wikimedia.org/x.svg" }]
    }
  });
  assert.equal(readyCounts()["pays-monde"].ready, 0);

  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    throw new Error("no network for outlines");
  };
  try {
    const stock = await buildQuizStock("pays-monde");
    assert.equal(readyCounts()["pays-monde"].ready, 197);
    for (const entry of quiz.entries) {
      const list = stock.entries[entry.entryKey].photos;
      assert.equal(list.length, 1);
      assert.equal(list[0].url, countryOutlineUrl(entry.nomScientifique));
      assert.equal(outlineSlug(entry.nomScientifique), countryOutlineSlug(entry.nomScientifique));
    }

    const drawn = drawEntries("pays-monde", 197);
    assert.equal(drawn.ok, true);
    const byKey = new Map(quiz.entries.map((entry) => [entry.entryKey, entry]));
    for (const item of drawn.items) {
      const entry = byKey.get(item.entryKey);
      assert.match(item.imageUrl, /^\/api\/test-images\/[A-Za-z0-9_-]+$/);
      const served = await servePhoto(item.token);
      assert.equal(served.ok, true);
      assert.equal(served.contentType, "image/svg+xml");
      const svg = served.buffer.toString("utf8");
      const source = fs.readFileSync(path.join(config.publicRoot, countryOutlineUrl(entry.nomScientifique)), "utf8");
      assert.equal(svg, source);
      assert.doesNotMatch(svg, /<(text|title|desc|metadata|image|use|script)\b|<!--|\sid=|\sclass=/);
      assert.equal(creditForToken(item.token), null);
    }

    const item = drawn.items[0];
    assert.equal(markAnswered(item.token, { correct: true }).ok, true);
    const credit = creditForToken(item.token);
    assert.equal(credit.label, COUNTRY_OUTLINE_CREDIT);
    assert.equal(credit.artist, "Natural Earth");
    assert.equal(credit.license, "domaine public");
    assert.equal(credit.licenseUrl, COUNTRY_OUTLINE_SOURCE);
    assert.equal(validateShownPhoto("pays-monde", item.entryKey, item.photoId).skipped, true);
    assert.equal(readQuizStock("pays-monde").entries[item.entryKey].photos[0].validated, false);
    assert.equal(reportShownPhoto(item.token, { ip: "test" }).ok, false);
    assert.equal(readyCounts()["pays-monde"].ready, 197);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(calls, []);

  const leaked = '<svg><title>France</title><path id="france" stroke-width="1.5" d="M1 2l3 4z"/></svg>';
  assert.equal(neutralOutlineSvg(leaked).includes("rance"), false);
});

test("la route neutre sert un contour SVG sans nom dans les en-têtes", async () => {
  await buildQuizStock("pays-monde");
  const quiz = loadQuizEntries("pays-monde");
  const item = drawEntries("pays-monde", 1).items[0];
  const entry = quiz.entries.find((row) => row.entryKey === item.entryKey);
  const app = express();
  app.use("/api", createQuizRoutes());
  const server = await new Promise((resolve) => {
    const httpServer = http.createServer(app);
    httpServer.listen(0, "127.0.0.1", () => resolve(httpServer));
  });
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${item.imageUrl}`);
  const body = await response.text();
  const headers = Object.fromEntries(response.headers.entries());
  await new Promise((resolve) => server.close(resolve));
  assert.equal(response.status, 200);
  assert.match(headers["content-type"], /^image\/svg\+xml/);
  assert.equal(headers["content-disposition"], "inline");
  const blob = `${JSON.stringify(headers)} ${body}`.toLowerCase();
  assert.equal(blob.includes(countryOutlineSlug(entry.nomScientifique)), false);
  assert.equal(blob.includes("contours"), false);
});
