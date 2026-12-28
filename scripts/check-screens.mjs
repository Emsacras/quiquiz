/**
 * Parcourt les écrans de QuiQuiz dans Chrome et vérifie qu’aucun n’affiche « null » ou « undefined ».
 * Usage : npm run check:screens   (CHROME_PATH pour un autre navigateur)
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const WebSocket = require("ws");

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-screens-"));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-chrome-"));
const secret = crypto.randomBytes(16).toString("hex");
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = secret;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function findChrome() {
  const candidates = [process.env.CHROME_PATH, "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes("/")) {
      if (fs.existsSync(candidate)) return candidate;
      continue;
    }
    for (const dir of String(process.env.PATH || "").split(path.delimiter)) {
      const file = path.join(dir, candidate);
      if (fs.existsSync(file)) return file;
    }
  }
  throw new Error("Chrome introuvable : indique CHROME_PATH.");
}

async function seed() {
  const stock = require("../server/services/testStockService");
  const { createUser } = require("../server/services/userStore");
  const { awardPoints } = require("../server/services/pointsLedger");
  const { parisDay } = require("../server/services/testEngine");
  await stock.buildQuizStock("pays-monde");
  const user = createUser({ displayName: "Testeur", steamId: "1" });
  awardPoints({ userId: user.id, kind: "test", key: "pays-monde:bronze", points: 100, day: parisDay() });
  const sid = crypto.randomBytes(18).toString("hex");
  fs.mkdirSync(path.join(runtime, "sessions"), { recursive: true });
  fs.writeFileSync(
    path.join(runtime, "sessions", `${sid}.json`),
    JSON.stringify({
      cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: "/", sameSite: "lax" },
      passport: { user: { id: user.id } },
      __lastAccess: Date.now(),
    }),
  );
  const signature = crypto.createHmac("sha256", secret).update(sid).digest("base64").replace(/=+$/, "");
  return encodeURIComponent(`s:${sid}.${signature}`);
}

class Browser {
  constructor(socket) {
    this.socket = socket;
    this.next = 0;
    this.pending = new Map();
    this.listeners = [];
    socket.on("message", (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const listener of this.listeners) listener(msg);
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.next;
    this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

const failures = [];
let checked = 0;

async function openPage(browser, base, viewport, cookie) {
  const { browserContextId } = await browser.send("Target.createBrowserContext");
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  browser.listeners.push((msg) => {
    if (msg.sessionId === sessionId && msg.method === "Runtime.exceptionThrown") {
      failures.push(`erreur JavaScript : ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
    }
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });
  await send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 1, mobile: viewport.width < 600 });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: 'try { localStorage.setItem("quiquiz:onboarding:v2", "1"); } catch {}',
  });
  if (cookie) await send("Network.setCookie", { name: "quiquiz.sid", value: cookie, url: base });

  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const waitFor = async (selector, timeout = 20000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`).catch(() => false)) return;
      await sleep(100);
    }
    throw new Error(`introuvable : ${selector}`);
  };
  const click = async (selector) => {
    await waitFor(selector);
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await sleep(250);
  };
  const clickText = async (label) => {
    const found = await evaluate(`(() => {
      const node = [...document.querySelectorAll("button, a")].find((n) => n.textContent.trim().includes(${JSON.stringify(label)}));
      node?.click();
      return Boolean(node);
    })()`);
    if (!found) throw new Error(`bouton introuvable : ${label}`);
    await sleep(250);
  };
  const go = async (hash, selector) => {
    await evaluate(`location.hash = ${JSON.stringify(hash)}`);
    await sleep(200);
    await waitFor(selector);
    await sleep(400);
  };
  const check = async (name) => {
    const stray = await evaluate(`(() => {
      const found = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement?.closest("script, style, noscript")) continue;
        if (/(^|[^\\p{L}])(null|undefined|NaN|\\[object Object\\])($|[^\\p{L}])/u.test(node.textContent)) found.push(node.textContent.trim());
      }
      return found;
    })()`);
    checked += 1;
    if (stray.length) failures.push(`${name} : ${stray.join(" | ")}`);
  };
  await send("Page.navigate", { url: base });
  await waitFor(".challenge-panel");
  await sleep(800);
  return { evaluate, waitFor, click, clickText, go, check, close: () => browser.send("Target.disposeBrowserContext", { browserContextId }) };
}

async function walk(browser, base, label, viewport, cookie) {
  const page = await openPage(browser, base, viewport, cookie);
  const check = (name) => page.check(`${label} · ${name}`);
  try {
    await check("accueil");
    await page.evaluate(`(() => { const i = document.querySelector(".home-search-input"); i.value = "reptile"; i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(800);
    await check("recherche");
    await page.go("#/categorie/animaux", ".category-grid, #view a, #view button");
    await check("catégorie");
    await page.go("#/grand-melange", "#view .lede");
    await check("grand mélange");
    await page.go("#/melange/animaux", ".quiz-page");
    await check("mélange");
    if (label === "invité téléphone") {
      const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
      for (const leaf of catalog.domains.flatMap((domain) => domain.children).filter((item) => item.fichier && !item.aVenir)) {
        const id = leaf.fichier.replace(/^data\//, "").replace(/\.json$/, "");
        await page.evaluate(`location.hash = "#/quiz/${id}/levels"`);
        const end = Date.now() + 20000;
        while ((await page.evaluate(`document.querySelector(".qp-head h1")?.textContent`)) !== leaf.nom) {
          if (Date.now() > end) throw new Error(`quiz introuvable : ${id}`);
          await sleep(100);
        }
        await check(`quiz ${id}`);
      }
    }
    await page.go("#/quiz/pays-monde/levels", ".qp-test-btn");
    await check("page du quiz");
    await page.click(".qp-custom-toggle");
    await check("personnaliser");
    await page.click(".qp-test-btn");
    await page.waitFor(".qp-confirm");
    await check("règles du test");
    if (cookie) {
      await page.clickText("Commencer le test");
      await page.waitFor(".test-play [data-answer]");
      await check("question du test");
      await page.click(".test-quit-btn");
      await page.clickText("Oui, arrêter");
      await page.waitFor(".test-result");
      await check("résultat du test");
    }
    await page.go("#/quiz/pays-monde/levels", ".qp-play");
    await page.click(".qp-play");
    await page.waitFor("[data-answer]", 30000);
    await check("entraînement");
    for (let i = 0; i < 40; i += 1) {
      if (await page.evaluate(`Boolean(document.querySelector(".results-hero"))`)) break;
      await page.waitFor("[data-answer]:not([disabled]), .results-hero");
      if (await page.evaluate(`Boolean(document.querySelector(".results-hero"))`)) break;
      await page.click("[data-answer]:not([disabled])");
      if (i === 0) await check("correction de l’entraînement");
      await page.click("[data-actions] .btn");
    }
    await page.waitFor(".results-hero");
    await check("résultat de l’entraînement");
    await page.go("#/ref/pays-monde", "#view a, #view button");
    await check("fiches");
    await page.go("#/fiche/pays-monde/France", "#view h1, #view h2, #top h1");
    await check("fiche");
    await page.go("#/revise/pays-monde", "#view button");
    await check("révision");
    await page.go("#/carnet", ".carnet-section-toggle");
    await check("carnet");
    const sections = await page.evaluate(`document.querySelectorAll(".carnet-section-toggle").length`);
    for (let i = 0; i < sections; i += 1) {
      await page.evaluate(`document.querySelectorAll(".carnet-section-toggle")[${i}].click()`);
      await sleep(250);
      await check(`carnet section ${i + 1}`);
    }
    await page.go("#/classement", ".lb");
    await check("classement");
    for (const period of ["month", "all", "week"]) {
      await page.click(`[data-lb-period="${period}"]`);
      await sleep(500);
      await check(`classement ${period}`);
    }
    await page.click("[data-lb-daily]");
    await check("classement du défi");
    if (cookie) {
      await page.click("[data-lb-switch]");
      await check("choix du pseudo");
      await page.evaluate(`(() => { const i = document.querySelector("[data-lb-pseudo]"); i.value = "Testeur"; i.form.requestSubmit(); })()`);
      await page.waitFor("[data-lb-edit]");
      await check("classement rejoint");
    }
    await page.go("#/duel", "#view button, #view input");
    await check("duel");
    await page.go("#profil", "#view button");
    await check("compte");
    await page.go("#/", ".challenge-cta");
    await page.click(".challenge-cta");
    await page.waitFor(".daily-play [data-answer]");
    await check("défi du jour");
    await page.click(".daily-play [data-answer]");
    await page.waitFor(".daily-feedback");
    await check("correction du défi");
    await page.click(".test-quit-btn");
    await page.clickText("Oui, arrêter");
    await page.waitFor(".daily-result");
    await check("résultat du défi");
    await page.go("#/classement", ".lb");
    await check("classement après le défi");
  } catch (error) {
    failures.push(`${label} : ${error.message}`);
  } finally {
    await page.close();
  }
}

let server;
let chrome;
try {
  const cookie = await seed();
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/`;
  server = spawn(process.execPath, ["server/index.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), STEAM_WEB_API_KEY: "local", GOOGLE_CLIENT_ID: "local", GOOGLE_CLIENT_SECRET: "local" },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i += 1) {
    if (await fetch(`${base}api/daily/today`).then((res) => res.ok, () => false)) break;
    await sleep(100);
  }
  chrome = spawn(findChrome(), ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {
    stdio: "ignore",
  });
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i += 1) await sleep(100);
  const [debugPort, debugPath] = fs.readFileSync(portFile, "utf8").trim().split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${debugPort}${debugPath}`);
  await new Promise((resolve, reject) => socket.once("open", resolve).once("error", reject));
  const browser = new Browser(socket);
  const phone = { width: 390, height: 844 };
  const desktop = { width: 1280, height: 800 };
  await walk(browser, base, "invité téléphone", phone);
  await walk(browser, base, "compte téléphone", phone, cookie);
  await walk(browser, base, "invité ordinateur", desktop);
  socket.close();
} catch (error) {
  failures.push(error.message);
} finally {
  chrome?.kill();
  server?.kill();
  await sleep(500);
  fs.rmSync(runtime, { recursive: true, force: true });
  fs.rmSync(profile, { recursive: true, force: true });
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`${checked} écrans vérifiés, aucun « null » ni « undefined ».`);
process.exit(0);
