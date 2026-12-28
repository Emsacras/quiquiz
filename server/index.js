/**
 * QuiQuiz — quiz photo autonome (frontend statique + API bassin/admin + profil + duels).
 */
const fs = require("fs");
const path = require("path");
const express = require("express");
const session = require("express-session");
const FileStore = require("session-file-store")(session);
const { config, isSteamAuthConfigured, isGoogleAuthConfigured, googleAuthStatus } = require("./config");
const { createRateLimit } = require("./http/rateLimit");
const { securityHeaders } = require("./http/securityHeaders");
const { quietErrorHandler } = require("./http/errorHandler");
const { passport, installPassport } = require("./auth/passport");
const { createQuizRoutes, createQuizAdminRoutes } = require("./routes/quizRoutes");
const { createProfileRoutes } = require("./routes/profileRoutes");
const { createDuelRoutes } = require("./routes/duelRoutes");
const { createFriendRoutes } = require("./routes/friendRoutes");
const { createDailyRoutes, claimGuestDaily } = require("./routes/dailyRoutes");
const { createDailyEngine } = require("./services/dailyChallengeService");
const { attachDuelHub } = require("./realtime/duelHub");
const { createTestRoutes } = require("./routes/testRoutes");
const { createLeaderboardRoutes } = require("./routes/leaderboardRoutes");
const { createTestEngine } = require("./services/testEngine");
const { safeReturnTo, returnPath } = require("./auth/returnTo");
const { purgeLegacyValidations } = require("./services/userStore");
const { adminAccess } = require("./middleware/requireAdmin");

fs.mkdirSync(config.runtimeDataDir, { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "quiz-pools"), { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "quiz-images"), { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "test-stock", "quizzes"), { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "test-stock", "cache"), { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "users"), { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "daily"), { recursive: true });
fs.mkdirSync(path.join(config.runtimeDataDir, "points"), { recursive: true });
purgeLegacyValidations();
const testEngine = createTestEngine();
testEngine.recover();
const dailyEngine = createDailyEngine();
dailyEngine.recover();

const app = express();
app.disable("x-powered-by");
app.use(securityHeaders);
if (config.trustProxy) app.set("trust proxy", 1);

const sessionStore = new FileStore({
    path: path.join(config.runtimeDataDir, "sessions"),
    ttl: 30 * 24 * 60 * 60,
    retries: 1,
    reapInterval: 60 * 60,
    logFn() {}
});
if (sessionStore.options?.reapIntervalObject?.unref) {
    sessionStore.options.reapIntervalObject.unref();
}

const sessionMiddleware = session({
    name: "quiquiz.sid",
    store: sessionStore,
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.COOKIE_SECURE === "1",
        maxAge: 30 * 24 * 60 * 60 * 1000
    }
});

app.use("/auth", createRateLimit({ windowMs: 10 * 60 * 1000, max: 180, plain: true }));
app.use(sessionMiddleware);

try {
    installPassport();
} catch (error) {
    console.error("[auth] installPassport failed — auth désactivée:", error && error.message ? error.message : error);
}
app.use(passport.initialize());
app.use(passport.session());

function authRedirectTarget(req, status) {
    const returnTo = String(req.session?.authReturnTo || req.adminReturnTo || "profil");
    delete req.session.authReturnTo;
    delete req.session.linkUserId;
    const flash = status || req.session?.authFlash || "ok";
    delete req.session.authFlash;
    return returnPath(returnTo, flash);
}

// Passport 0.7 vide la session à la connexion : on garde le retour vers l’admin.
function keepAdminReturn(req) {
    if (req.session?.authReturnTo === "admin") req.adminReturnTo = "admin";
}

function beginAuth(req, returnToDefault) {
    req.session.authReturnTo = safeReturnTo(req.query.returnTo || returnToDefault || "profil");
    req.session.linkUserId = req.user && req.user.id ? String(req.user.id) : null;
    req.session.authFlash = null;
}

app.get("/admin/session", (req, res) => {
    const { userId, steamId, isAdmin } = adminAccess(req.user);
    res.set("Cache-Control", "no-store");
    res.json({
        isAdmin,
        steamId: steamId || null,
        userId: userId || null
    });
});

app.get("/auth/steam", (req, res, next) => {
    if (!isSteamAuthConfigured()) {
        res.status(503).json({ error: "steam_auth_disabled" });
        return;
    }
    beginAuth(req, "profil");
    req.session.save((err) => {
        if (err) return next(err);
        passport.authenticate("steam")(req, res, next);
    });
});

app.get(
    "/auth/steam/return",
    (req, res, next) => {
        if (!isSteamAuthConfigured()) {
            res.redirect(authRedirectTarget(req, "failed"));
            return;
        }
        keepAdminReturn(req);
        passport.authenticate("steam", {
            failureRedirect: "/auth/failed?provider=steam"
        })(req, res, next);
    },
    (req, res) => {
        claimGuestDaily(dailyEngine, req, res);
        res.redirect(authRedirectTarget(req));
    }
);

app.get("/auth/google", (req, res, next) => {
    if (!isGoogleAuthConfigured()) {
        res.status(503).json({ error: "google_auth_disabled" });
        return;
    }
    beginAuth(req, "profil");
    req.session.save((err) => {
        if (err) return next(err);
        passport.authenticate("google", { scope: ["profile", "email"] })(req, res, next);
    });
});

app.get(
    "/auth/google/callback",
    (req, res, next) => {
        if (!isGoogleAuthConfigured()) {
            res.redirect(authRedirectTarget(req, "failed"));
            return;
        }
        keepAdminReturn(req);
        passport.authenticate("google", {
            failureRedirect: "/auth/failed?provider=google"
        })(req, res, next);
    },
    (req, res) => {
        claimGuestDaily(dailyEngine, req, res);
        res.redirect(authRedirectTarget(req));
    }
);

app.get("/auth/failed", (req, res) => {
    const status = req.session?.authFlash === "conflict" ? "conflict" : "failed";
    res.redirect(authRedirectTarget(req, status));
});

app.post("/auth/logout", (req, res) => {
    req.logout(() => {
        req.session.destroy(() => {
            res.clearCookie("quiquiz.sid");
            res.json({ ok: true });
        });
    });
});

app.get("/auth/providers", (_req, res) => {
    const google = googleAuthStatus();
    res.json({
        steam: isSteamAuthConfigured(),
        google: google.ok,
        googleDetail: google
    });
});

app.use("/api", createProfileRoutes());
app.use("/api", createFriendRoutes());
app.use("/api", createDuelRoutes());
app.use("/api", createDailyRoutes(dailyEngine));
app.use("/api", createTestRoutes(testEngine));
app.use("/api", createLeaderboardRoutes());
app.use("/api", createQuizRoutes());
app.use("/api/admin/photos", createQuizAdminRoutes());

const dataJsonLimit = createRateLimit({ windowMs: 60_000, max: 800 });
app.use((req, res, next) => {
    if (req.method === "GET" && /^\/data\/.+\.json$/i.test(req.path)) {
        dataJsonLimit(req, res, next);
        return;
    }
    next();
});
app.use(express.static(config.publicRoot, { extensions: ["html"] }));

app.get("/admin", (req, res) => {
    res.sendFile(path.join(config.publicRoot, "admin", "index.html"));
});

app.use(quietErrorHandler);

const server = app.listen(config.port, () => {
    console.log(`[quiquiz] http://localhost:${config.port}/`);
    console.log(`[quiquiz] admin http://localhost:${config.port}/admin/`);
    console.log(`[quiquiz] ws    ws://localhost:${config.port}/ws`);
});

attachDuelHub(server, { sessionMiddleware, passport });

server.on("error", (error) => {
    console.error(`[quiquiz] listen failed: ${error.code || error.message}`);
    process.exit(1);
});
