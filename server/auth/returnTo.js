const { listQuizIds } = require("../services/testStockCatalog");

/** Seules destinations acceptées après une connexion. */
function safeReturnTo(raw) {
    const value = String(raw || "").slice(0, 100);
    if (value === "admin") return "admin";
    if (value === "daily" || value === "classement") return value;
    if (value.startsWith("test:") && listQuizIds().includes(value.slice(5))) return value;
    return "profil";
}

function returnPath(raw, flash) {
    const target = safeReturnTo(raw);
    const query = `auth=${encodeURIComponent(flash)}`;
    if (target === "admin") return `/admin/?${query}`;
    if (target === "daily") return `/#/defi?${query}`;
    if (target === "classement") return `/#/classement?${query}`;
    if (target.startsWith("test:")) return `/#/quiz/${target.slice(5)}/test?${query}`;
    return `/#profil?${query}`;
}

module.exports = { safeReturnTo, returnPath };
