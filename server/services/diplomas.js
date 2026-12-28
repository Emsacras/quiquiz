/**
 * Diplômes de Cui-Cui : un par catégorie quand tous ses tests Or sont réussis.
 * Tous les quiz du catalogue comptent, même ceux dont les tests ne sont pas encore ouverts.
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

function diplomasFor(records, displayName) {
    const pseudo = diplomaPseudo(displayName);
    return categories().map((category) => {
        const passed = category.quizIds.map((quizId) => records?.[`${quizId}:or`]).filter((record) => record?.passedAt);
        const earned = passed.length === category.quizIds.length;
        const last = earned ? passed.reduce((a, b) => (b.passedAt > a.passedAt ? b : a)) : null;
        return {
            categoryId: category.id,
            category: category.name,
            passed: passed.length,
            total: category.quizIds.length,
            earned,
            ...(earned ? { pseudo, day: last.passedDay, at: last.passedAt } : {})
        };
    });
}

module.exports = { diplomasFor, diplomaPseudo, categories };
