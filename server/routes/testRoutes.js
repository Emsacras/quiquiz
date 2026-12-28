const express = require("express");
const { requireUser } = require("../middleware/requireUser");
const { createRateLimit } = require("../http/rateLimit");
const { createTestEngine } = require("../services/testEngine");

function createTestRoutes(engine = createTestEngine()) {
    const router = express.Router();
    const json = express.json({ limit: "8kb" });
    const limit = createRateLimit({ windowMs: 60_000, max: 240 });

    const noStore = (_req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    };

    const send = (handler) => async (req, res, next) => {
        try {
            const userId = req.user && req.user.id != null ? String(req.user.id) : "";
            const result = await handler(userId, req);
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

    router.use("/tests", noStore, limit);
    router.get("/tests/status/:quizId", send((userId, req) => engine.status(userId, req.params.quizId)));
    router.post("/tests", requireUser, json, send((userId, req) => engine.create(userId, req.body?.quizId, req.body?.tier)));
    router.get("/tests/:id/question", requireUser, send((userId, req) => engine.question(userId, req.params.id)));
    router.post(
        "/tests/:id/answer",
        requireUser,
        json,
        send((userId, req) => engine.answer(userId, req.params.id, req.body?.index, req.body?.value))
    );
    router.post(
        "/tests/:id/image-error",
        requireUser,
        json,
        send((userId, req) => engine.imageFailed(userId, req.params.id, req.body?.index))
    );
    router.post("/tests/:id/abandon", requireUser, send((userId, req) => engine.abandon(userId, req.params.id)));
    router.get("/tests/:id/result", requireUser, send((userId, req) => engine.result(userId, req.params.id)));
    router.post(
        "/tests/:id/report",
        requireUser,
        json,
        send((userId, req) => engine.report(userId, req.params.id, req.body?.index, req.ip))
    );
    router.get("/me/stamps", noStore, requireUser, send((userId) => engine.stamps(userId)));

    return router;
}

module.exports = { createTestRoutes };
