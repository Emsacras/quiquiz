const express = require("express");
const { requireUser } = require("../middleware/requireUser");
const { createRateLimit } = require("../http/rateLimit");
const { leaderboard, updateProfile } = require("../services/leaderboard");

function createLeaderboardRoutes() {
    const router = express.Router();
    const read = createRateLimit({ windowMs: 60_000, max: 240 });
    const write = createRateLimit({ windowMs: 60_000, max: 30 });

    router.get("/leaderboard", read, (req, res) => {
        const userId = req.user && req.user.id != null ? String(req.user.id) : "";
        res.set("Cache-Control", "no-store");
        res.json(leaderboard(String(req.query.period || "week"), userId));
    });

    router.put("/me/leaderboard", write, requireUser, express.json({ limit: "4kb" }), (req, res) => {
        const result = updateProfile(String(req.user.id), { optedIn: req.body?.optedIn, pseudo: req.body?.pseudo });
        res.set("Cache-Control", "no-store");
        if (!result.ok) {
            res.status(result.status).json({ ok: false, error: result.error });
            return;
        }
        res.json(result);
    });

    return router;
}

module.exports = { createLeaderboardRoutes };
