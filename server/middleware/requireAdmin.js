const { config } = require("../config");
const { getUser } = require("../services/userStore");

/**
 * Admin si le compte porte un Steam ID de `ADMIN_STEAM_IDS`
 * ou une adresse Google vérifiée de `ADMIN_GOOGLE_EMAILS`.
 */
function adminAccess(sessionUser) {
    const userId = sessionUser && sessionUser.id != null ? String(sessionUser.id) : "";
    // Compat anciennes sessions { steamId } le temps d’une migration douce.
    const legacySteam = sessionUser && sessionUser.steamId != null ? String(sessionUser.steamId) : "";
    const user = userId ? getUser(userId) : null;
    const steamId = user?.steamId || legacySteam;
    const googleEmail = user?.googleId && user.googleEmail ? user.googleEmail : "";
    const isAdmin = Boolean(
        (steamId && config.adminSteamIds.includes(steamId)) ||
            (googleEmail && config.adminGoogleEmails.includes(googleEmail))
    );
    return { userId, steamId, isAdmin };
}

/** Session joueur requise ; le compte doit être admin. */
function requireAdmin(req, res, next) {
    const { userId, steamId, isAdmin } = adminAccess(req.user);
    if (!userId && !steamId) {
        return res.status(401).json({
            error: "Unauthorized",
            hint: "Connexion Steam ou Google requise (/auth/steam ou /auth/google avec ?returnTo=admin)."
        });
    }
    if (!isAdmin) {
        return res.status(403).json({ error: "forbidden" });
    }
    next();
}

module.exports = { requireAdmin, adminAccess };
