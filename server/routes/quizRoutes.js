/**
 * Bassin de photos sous /api/ + modération admin sous /api/admin/photos/.
 */
const express = require("express");
const {
    getPool,
    getThemedPool,
    blockedAmong,
    listCandidates,
    validatePhoto,
    confirmImage,
    normalizeName,
    normalizeFileTitle,
    isModerationTitle,
    blacklistPhoto,
    restoreValidatedFromBlacklist,
    listValidated,
    listBlacklist,
    removeFromBlacklist,
    resolveMediaFile,
    addReport,
    listReports,
    dismissReport
} = require("../services/quizPoolService");
const { issueImageGrant } = require("../services/imageGrant");
const { isThemedKind, themedEntry } = require("../services/photoCatalog");
const { servePhoto, readyCounts } = require("../services/testStockService");
const { requireAdmin } = require("../middleware/requireAdmin");
const { requireUser } = require("../middleware/requireUser");
const { createRateLimit } = require("../http/rateLimit");

function createQuizRoutes() {
    const router = express.Router();
    router.use(express.json({ limit: "8kb" }));
    const poolLimit = createRateLimit({ windowMs: 60_000, max: 600 });
    const grantLimit = createRateLimit({ windowMs: 10 * 60_000, max: 100 });
    const confirmLimit = createRateLimit({ windowMs: 10 * 60_000, max: 100 });

    router.post("/reports", requireUser, (req, res) => {
        const result = addReport({
            name: req.body?.name,
            title: req.body?.title,
            url: req.body?.url,
            categoryId: req.body?.categoryId,
            ip: req.ip || ""
        });
        if (!result.ok) {
            res.status(result.error === "rate" ? 429 : 400).json({ error: result.error || "report" });
            return;
        }
        res.json({ ok: true, duplicate: Boolean(result.duplicate) });
    });

    /** Jeton court après une bonne réponse enregistrée côté serveur. */
    router.post("/image-grant", grantLimit, (req, res) => {
        const name = normalizeName(req.body?.name);
        const title = normalizeFileTitle(req.body?.title);
        if (!name || name.length > 120) {
            res.status(400).json({ error: "name" });
            return;
        }
        if (!isModerationTitle(title) || title.length > 300) {
            res.status(400).json({ error: "title" });
            return;
        }
        const result = issueImageGrant({
            name,
            title,
            answer: req.body?.answer,
            kind: req.body?.kind
        });
        if (!result.ok) {
            res.status(400).json({ error: result.error || "grant" });
            return;
        }
        res.json({ ok: true, token: result.token });
    });

    /** Auto-validation après une bonne réponse (image non signalée). */
    router.post("/confirm-image", confirmLimit, async (req, res) => {
        try {
            const result = await confirmImage({
                name: req.body?.name,
                title: req.body?.title,
                token: req.body?.token,
                ip: req.ip || ""
            });
            if (!result.ok) {
                res.status(result.error === "rate" ? 429 : 400).json({ error: result.error || "confirm" });
                return;
            }
            res.json({ ok: true, duplicate: Boolean(result.duplicate), item: result.item || null });
        } catch (error) {
            console.error("[confirm-image]", error);
            res.status(502).json({ error: "confirm" });
        }
    });

    router.get("/pool", poolLimit, async (req, res) => {
        const name = String(req.query.name || "").trim().replace(/\s+/g, " ");
        if (!name || name.length > 120) {
            res.status(400).json({ error: "name" });
            return;
        }
        try {
            const validatedOnly =
                String(req.query.validatedOnly || "") === "1" ||
                String(req.query.validatedOnly || "").toLowerCase() === "true";
            const kind = String(req.query.kind || "").trim().toLowerCase();
            if (isThemedKind(kind) && !themedEntry(kind, name)) {
                res.status(404).json({ error: "entry" });
                return;
            }
            const items = await getPool(name, { validatedOnly, kind });
            res.set("Cache-Control", "no-store");
            if (isThemedKind(kind) && !validatedOnly && !items.length) {
                const themed = await getThemedPool(kind, name);
                res.json({ name, kind, items, incomplete: themed.incomplete });
                return;
            }
            res.json(isThemedKind(kind) ? { name, kind, items } : { name, items });
        } catch (error) {
            console.error("[quiz-pool]", error);
            res.status(502).json({ error: "pool" });
        }
    });

    router.get("/blocked-titles", requireUser, (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ titles: listBlacklist().map((entry) => entry.title) });
    });

    /** Vérifie seulement les titres envoyés : liste noire et candidats signalés. */
    router.post("/blocked-check", poolLimit, (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ titles: blockedAmong(req.body?.titles) });
    });

    /** Image de test : adresse neutre, aucun nom dans l'URL ni les en-têtes. */
    router.get("/test-images/:token", async (req, res) => {
        try {
            const result = await servePhoto(req.params.token);
            if (!result.ok) {
                res.status(result.status || 404).json({ error: "missing" });
                return;
            }
            res.set("Cache-Control", "no-store");
            res.set("Content-Type", result.contentType || "image/jpeg");
            res.set("Content-Disposition", "inline");
            res.set("X-Content-Type-Options", "nosniff");
            res.send(result.buffer);
        } catch (error) {
            console.error("[test-image]", error && error.message ? error.message : error);
            res.status(502).json({ error: "image" });
        }
    });

    /** Nombre d'entrées prêtes par quiz, sans nom d'espèce. */
    router.get("/test-stock/ready", (_req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ quizzes: readyCounts() });
    });

    router.get("/media/:speciesDir/:filename", (req, res) => {
        const abs = resolveMediaFile(req.params.speciesDir, req.params.filename);
        if (!abs) {
            res.status(404).json({ error: "missing" });
            return;
        }
        res.set("Cache-Control", "public, max-age=31536000, immutable");
        res.sendFile(abs);
    });

    /** Proxy drapeau same-origin (évite blocages flagcdn côté navigateur). */
    router.get("/flag/:iso2", async (req, res) => {
        const iso = String(req.params.iso2 || "")
            .trim()
            .toLowerCase();
        if (!/^[a-z]{2}$/.test(iso)) {
            res.status(400).json({ error: "iso2" });
            return;
        }
        try {
            const upstream = await fetch(`https://flagcdn.com/w1280/${iso}.png`, {
                headers: { "User-Agent": "QuiQuiz/1.0 (https://quiquiz.fr)", Accept: "image/png,*/*" }
            });
            if (!upstream.ok) {
                res.status(502).json({ error: "flag" });
                return;
            }
            const buffer = Buffer.from(await upstream.arrayBuffer());
            if (!buffer.length) {
                res.status(502).json({ error: "flag" });
                return;
            }
            res.set("Cache-Control", "public, max-age=604800, immutable");
            res.set("Content-Type", upstream.headers.get("content-type") || "image/png");
            res.send(buffer);
        } catch (error) {
            console.error("[flag-proxy]", iso, error && error.message ? error.message : error);
            res.status(502).json({ error: "flag" });
        }
    });

    return router;
}

function createQuizAdminRoutes() {
    const router = express.Router();
    router.use(express.json({ limit: "16kb" }));
    router.use(requireAdmin);

    router.get("/candidates", async (req, res) => {
        const name = String(req.query.name || "").trim().replace(/\s+/g, " ");
        if (!name || name.length > 120) {
            res.status(400).json({ error: "name" });
            return;
        }
        try {
            const data = await listCandidates(name, String(req.query.kind || ""));
            res.set("Cache-Control", "no-store");
            res.json(data);
        } catch (error) {
            console.error("[quiz-admin-candidates]", error);
            res.status(502).json({ error: "candidates" });
        }
    });

    router.get("/validated", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ items: listValidated() });
    });

    router.get("/blacklist", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ items: listBlacklist() });
    });

    router.post("/validate", async (req, res) => {
        const result = await validatePhoto({
            name: req.body?.name,
            title: req.body?.title,
            url: req.body?.url,
            kind: req.body?.kind
        });
        if (!result.ok) {
            res.status(400).json({ error: result.error || "validate" });
            return;
        }
        res.json(result);
    });

    router.post("/blacklist", (req, res) => {
        const result = blacklistPhoto({
            name: req.body?.name,
            title: req.body?.title,
            url: req.body?.url,
            kind: req.body?.kind
        });
        if (!result.ok) {
            res.status(400).json({ error: result.error || "blacklist" });
            return;
        }
        res.json(result);
    });

    router.post("/restore-validated", async (req, res) => {
        const result = await restoreValidatedFromBlacklist({ title: req.body?.title });
        if (!result.ok) {
            res.status(400).json({ error: result.error || "restore" });
            return;
        }
        res.json(result);
    });

    router.post("/unblacklist", (req, res) => {
        const title = String(req.body?.title || "").trim();
        if (!title) {
            res.status(400).json({ error: "title" });
            return;
        }
        removeFromBlacklist(title);
        res.json({ ok: true });
    });

    router.get("/reports", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ items: listReports() });
    });

    router.post("/reports/dismiss", (req, res) => {
        const result = dismissReport(req.body?.title);
        if (!result.ok) {
            res.status(400).json({ error: result.error || "dismiss" });
            return;
        }
        res.json({ ok: true });
    });

    return router;
}

module.exports = { createQuizRoutes, createQuizAdminRoutes };
