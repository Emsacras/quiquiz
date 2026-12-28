/**
 * Diplômes de Cui-Cui : un par catégorie quand tous ses tests Or sont réussis.
 * Tous les quiz du catalogue comptent, même ceux dont les tests ne sont pas encore ouverts.
 * Un diplôme déjà obtenu reste obtenu si la catégorie grandit.
 */
const fs = require("fs");
const path = require("path");
const { config } = require("../config");

function quizIdsOf(nodes, out = []) {
    for (const node of nodes || []) {
        if (node?.fichier && !node.aVenir) {
            out.push(String(node.fichier).replace(/^data\//, "").replace(/\.json$/i, ""));
        }
        if (Array.isArray(node?.children)) quizIdsOf(node.children, out);
    }
    return out;
}

function categories() {
    const catalog = JSON.parse(fs.readFileSync(path.join(config.publicRoot, "data", "catalog.json"), "utf8"));
    return (catalog.domains || [])
        .map((domain) => ({ id: domain.id, name: domain.nom || domain.id, quizIds: quizIdsOf(domain.children) }))
        .filter((category) => category.quizIds.length);
}

/** Pseudo affichable sur une image partagée, sans adresse e-mail ni identifiant. */
function diplomaPseudo(displayName) {
    const name = String(displayName || "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name || name.includes("@") || /^\d{8,}$/.test(name) || /^[a-f0-9-]{20,}$/i.test(name)) return "Joueur";
    return name;
}

function diplomaDir() {
    return path.join(config.runtimeDataDir, "diplomas");
}

function diplomaFile(userId) {
    if (!/^[a-f0-9-]{8,64}$/i.test(String(userId || ""))) throw new Error("user");
    return path.join(diplomaDir(), `${userId}.json`);
}

function readStoredDiplomas(userId) {
    if (!userId) return {};
    try {
        const data = JSON.parse(fs.readFileSync(diplomaFile(userId), "utf8"));
        return data && typeof data === "object" && data.earned && typeof data.earned === "object" ? data.earned : {};
    } catch {
        return {};
    }
}

function writeStoredDiplomas(userId, earned) {
    fs.mkdirSync(diplomaDir(), { recursive: true });
    const file = diplomaFile(userId);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ earned }));
    fs.renameSync(tmp, file);
}

function diplomasFor(records, displayName, stored = {}) {
    const pseudo = diplomaPseudo(displayName);
    return categories().map((category) => {
        const passed = category.quizIds.map((quizId) => records?.[`${quizId}:or`]).filter((record) => record?.passedAt);
        const computed = passed.length === category.quizIds.length && category.quizIds.length > 0;
        const kept = stored?.[category.id];
        const earned = computed || Boolean(kept?.at);
        const last = computed ? passed.reduce((a, b) => (b.passedAt > a.passedAt ? b : a)) : null;
        const day = earned ? kept?.day || last?.passedDay || "" : "";
        const at = earned ? Number(kept?.at) || last?.passedAt || 0 : 0;
        return {
            categoryId: category.id,
            category: category.name,
            passed: passed.length,
            total: category.quizIds.length,
            earned,
            ...(earned ? { pseudo, day, at } : {})
        };
    });
}

/** Enregistre les diplômes tout juste obtenus, sans jamais en retirer. */
function rememberDiplomas(userId, records, displayName) {
    const stored = readStoredDiplomas(userId);
    const next = { ...stored };
    let changed = false;
    for (const diploma of diplomasFor(records, displayName, stored)) {
        if (!diploma.earned || next[diploma.categoryId]?.at) continue;
        next[diploma.categoryId] = { at: diploma.at, day: diploma.day };
        changed = true;
    }
    if (changed) writeStoredDiplomas(userId, next);
    return diplomasFor(records, displayName, changed ? next : stored);
}

function diplomasForUser(userId, records, displayName) {
    return rememberDiplomas(userId, records, displayName);
}

/** Au démarrage : fige les diplômes déjà obtenus avant tout agrandissement du catalogue. */
function rememberAllDiplomas() {
    const testsDir = path.join(config.runtimeDataDir, "tests");
    let names = [];
    try {
        names = fs.readdirSync(testsDir);
    } catch {
        return;
    }
    const { getUser } = require("./userStore");
    for (const name of names) {
        if (!name.endsWith(".json")) continue;
        const userId = name.slice(0, -5);
        if (!/^[a-f0-9-]{8,64}$/i.test(userId)) continue;
        try {
            const data = JSON.parse(fs.readFileSync(path.join(testsDir, name), "utf8"));
            rememberDiplomas(userId, data?.records || {}, getUser(userId)?.displayName);
        } catch {
            /* fichier illisible */
        }
    }
}

module.exports = {
    diplomasFor,
    diplomasForUser,
    diplomaPseudo,
    categories,
    readStoredDiplomas,
    rememberDiplomas,
    rememberAllDiplomas
};
