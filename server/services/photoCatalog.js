/**
 * Index des entrées de quiz par nom, pour ranger chaque photo dans le bon type de quiz.
 */
const { loadAllQuizzes } = require("./testStockCatalog");

const THEMED = new Set(["baby", "leaf", "track", "fruit", "fossil", "shell", "cloud", "mineral", "capital"]);

let index = null;

function key(value) {
    return String(value || "")
        .normalize("NFC")
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("fr");
}

function build() {
    if (index) return index;
    const byName = new Map();
    for (const quiz of loadAllQuizzes()) {
        for (const entry of quiz.entries) {
            const id = key(entry.nomScientifique);
            if (!id) continue;
            if (!byName.has(id)) byName.set(id, []);
            byName.get(id).push(entry);
        }
    }
    index = byName;
    return index;
}

function isThemedKind(kind) {
    return THEMED.has(String(kind || ""));
}

function entriesFor(name) {
    return build().get(key(name)) || [];
}

function kindsFor(name) {
    return [...new Set(entriesFor(name).map((entry) => entry.kind))];
}

function themedEntry(kind, name) {
    const entry = entriesFor(name).find((item) => item.kind === kind);
    if (!entry) return null;
    return {
        kind,
        name: entry.nomScientifique,
        commonName: entry.nomCommun,
        imageQuery: entry.imageQuery,
        country: entry.pays
    };
}

/** Type de quiz d'une validation : celui annoncé s'il colle à la réponse, sinon déduit de la réponse. */
function kindForAnswer(name, answer, claimed = "") {
    const given = key(answer);
    const matches = entriesFor(name).filter((entry) => key(entry.nomCommun) === given);
    const kinds = [...new Set(matches.map((entry) => entry.kind))];
    const wanted = String(claimed || "").trim().toLowerCase();
    if (wanted && kinds.includes(wanted)) return wanted;
    if (kinds.length === 1) return kinds[0];
    if (!kinds.some(isThemedKind)) return "species";
    return "";
}

function poolName(kind, name) {
    return isThemedKind(kind) ? `${kind}::${name}` : name;
}

function splitPoolName(value) {
    const raw = String(value || "");
    const match = raw.match(/^([a-z]+)::(.+)$/);
    if (match && isThemedKind(match[1])) return { kind: match[1], name: match[2] };
    return { kind: "species", name: raw };
}

module.exports = { isThemedKind, kindsFor, themedEntry, kindForAnswer, poolName, splitPoolName };
