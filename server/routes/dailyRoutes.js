const express = require("express");
const crypto = require("crypto");
const { createRateLimit } = require("../http/rateLimit");
const { createDailyEngine } = require("../services/dailyChallengeService");

const GUEST_COOKIE = "quiquiz.daily";

function readGuestId(req) {
    const header = String(req.headers.cookie || "");
    for (const part of header.split(";")) {
        const [name, value] = part.trim().split("=");
        if (name === GUEST_COOKIE && /^[a-f0-9]{32}$/.test(value || "")) return value;
    }
    return "";
}

function guestCookieOptions() {
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.COOKIE_SECURE === "1",
        path: "/"
    };
}

/** Après une connexion : l’essai invité du jour rejoint le compte. */
function claimGuestDaily(engine, req, res) {
    const userId = req.user && req.user.id != null ? String(req.user.id) : "";
    const guestId = readGuestId(req);
    if (!userId || !guestId) return;
    try {
        engine.claim(userId, guestId);
    } catch (error) {
        console.error("[daily] claim", error.message);
        return;
    }
    res.clearCookie(GUEST_COOKIE, guestCookieOptions());
}

function createDailyRoutes(engine = createDailyEngine()) {
    const router = express.Router();
    const json = express.json({ limit: "8kb" });
    const limit = createRateLimit({ windowMs: 60_000, max: 600 });
    const guestStarts = createRateLimit({ windowMs: 60 * 60_000, max: 60 });

    router.use("/daily", (_req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    }, limit);

    const send = (handler) => async (req, res, next) => {
        try {
            const userId = req.user && req.user.id != null ? String(req.user.id) : "";
            if (userId) claimGuestDaily(engine, req, res);
            const who = { userId, guestId: userId ? "" : readGuestId(req) };
            const result = await handler(who, req, res);
            if (result.ok === false) {
                const { status, ...body } = result;
                res.status(status || 400).json(body);
                return;
            }
            res.json(result);
        } catch (error) {
            next(error);
        }
    };

    router.get("/daily/today", send((who) => engine.today(who)));
    router.get("/daily/leaderboard", send((who, req) => engine.leaderboard(String(req.query.date || ""), req.query.limit, who.userId)));

    router.post(
        "/daily/start",
        (req, res, next) => (req.user || readGuestId(req) ? next() : guestStarts(req, res, next)),
        send((who, _req, res) => {
            if (!who.userId) {
                who.guestId = who.guestId || crypto.randomBytes(16).toString("hex");
                res.cookie(GUEST_COOKIE, who.guestId, { ...guestCookieOptions(), maxAge: 2 * 24 * 60 * 60_000 });
            }
            return engine.start(who);
        })
    );
    router.get("/daily/question", send((who) => engine.question(who)));
    router.post("/daily/answer", json, send((who, req) => engine.answer(who, req.body?.index, req.body?.value)));
    router.post("/daily/abandon", send((who) => engine.abandon(who)));
    router.get("/daily/result", send((who) => engine.result(who)));
    router.post("/daily/report", json, send((who, req) => engine.report(who, req.body?.index, req.ip)));

    // Les scores envoyés par le navigateur ne sont plus acceptés.
    router.post("/daily/submit", (_req, res) => {
        res.status(410).json({ ok: false, error: "gone" });
    });

    return router;
}

module.exports = { createDailyRoutes, claimGuestDaily, GUEST_COOKIE };
