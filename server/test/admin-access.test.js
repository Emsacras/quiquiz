const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const express = require("express");

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), "quiquiz-admin-"));
process.env.RUNTIME_DATA_DIR = runtime;
process.env.SESSION_SECRET = "test-only-session-secret";
process.env.NODE_ENV = "test";
process.env.ADMIN_STEAM_IDS = "11111111111";
process.env.ADMIN_GOOGLE_EMAILS = " Admin@Example.com , pas-une-adresse,";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

const { config } = require("../config");
const { adminAccess } = require("../middleware/requireAdmin");
const { verifiedGoogleEmail, installGoogleStrategy } = require("../auth/googlePassport");
const { createUser, upsertFromProvider, unlinkProvider, publicUser, getUser } = require("../services/userStore");
const { createQuizAdminRoutes } = require("../routes/quizRoutes");
const { createProfileRoutes } = require("../routes/profileRoutes");
const passport = require("passport");
const openid = require("passport-google-oauth20/lib/profile/openid");

function googleLogin(sub, email, verified = true, linkUserId = null) {
    installGoogleStrategy();
    const profile = openid.parse({ sub, name: "Joueur", email, email_verified: verified });
    const req = { session: { linkUserId } };
    let out;
    passport._strategy("google")._verify(req, "a", "r", profile, (err, user) => {
        assert.ifError(err);
        out = user;
    });
    return out;
}

test("the Google allowlist is read from ADMIN_GOOGLE_EMAILS", () => {
    assert.deepEqual(config.adminGoogleEmails, ["admin@example.com"]);
});

test("Steam and allowlisted Google accounts are admins", () => {
    const steam = createUser({ displayName: "Steam", steamId: "11111111111" });
    assert.equal(adminAccess({ id: steam.id }).isAdmin, true);
    const otherSteam = createUser({ displayName: "Autre", steamId: "22222222222" });
    assert.equal(adminAccess({ id: otherSteam.id }).isAdmin, false);

    const google = googleLogin("g-admin", "ADMIN@example.com");
    assert.equal(adminAccess(google).isAdmin, true);
    assert.equal(JSON.stringify(publicUser(getUser(google.id))).includes("example.com"), false);

    const player = googleLogin("g-player", "joueur@example.com");
    assert.equal(adminAccess(player).isAdmin, false);
    assert.equal(getUser(player.id).googleEmail, undefined);
    assert.equal(adminAccess(undefined).isAdmin, false);
});

test("an unverified email or a display name never grants admin", () => {
    assert.equal(verifiedGoogleEmail({ emails: [{ value: "admin@example.com" }] }), "");
    assert.equal(verifiedGoogleEmail({ emails: [{ value: "admin@example.com", verified: false }] }), "");
    const unverified = googleLogin("g-unverified", "admin@example.com", false);
    assert.equal(adminAccess(unverified).isAdmin, false);
    const named = createUser({ displayName: "admin@example.com", googleId: "g-named" });
    assert.equal(adminAccess({ id: named.id }).isAdmin, false);
});

test("admin access follows re-login, linking, unlinking and the current allowlist", () => {
    const before = upsertFromProvider("google", { id: "g-old", displayName: "Ancien" }).user;
    assert.equal(adminAccess({ id: before.id }).isAdmin, false);
    googleLogin("g-old", "admin@example.com");
    assert.equal(adminAccess({ id: before.id }).isAdmin, true);

    const saved = config.adminGoogleEmails;
    config.adminGoogleEmails = [];
    assert.equal(adminAccess({ id: before.id }).isAdmin, false);
    config.adminGoogleEmails = saved;

    googleLogin("g-old", "admin@example.com", false);
    assert.equal(adminAccess({ id: before.id }).isAdmin, false);

    const steam = createUser({ displayName: "Lié", steamId: "33333333333" });
    const linked = googleLogin("g-linked", "admin@example.com", true, steam.id);
    assert.equal(linked.id, steam.id);
    assert.equal(adminAccess(linked).isAdmin, true);
    unlinkProvider(steam.id, "google");
    assert.equal(adminAccess(linked).isAdmin, false);
    assert.equal(getUser(steam.id).googleEmail, undefined);
});

test("admin routes and /me use the same check", async () => {
    const admin = googleLogin("g-route", "admin@example.com");
    const player = googleLogin("g-route-player", "autre@example.com");
    const app = express();
    app.use((req, _res, next) => {
        const id = req.get("x-test-user");
        if (id) req.user = { id };
        next();
    });
    app.use("/api", createProfileRoutes());
    app.use("/api/admin/photos", createQuizAdminRoutes());
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const get = (route, user) => fetch(base + route, { headers: user ? { "x-test-user": user.id } : {} });
    try {
        assert.equal((await get("/api/admin/photos/reports")).status, 401);
        assert.equal((await get("/api/admin/photos/reports", player)).status, 403);
        assert.equal((await get("/api/admin/photos/reports", admin)).status, 200);
        assert.equal((await (await get("/api/me", admin)).json()).isAdmin, true);
        assert.equal((await (await get("/api/me", player)).json()).isAdmin, false);
    } finally {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
    }
});
