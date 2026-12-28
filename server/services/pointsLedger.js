/**
 * Journal des points, en ajout seul.
 * Une ligne par (userId, kind, key) : un même gain ne compte qu’une fois.
 */
const fs = require("fs");
const path = require("path");
const { config } = require("../config");

let cache = null;

function ledgerDir() {
    return path.join(config.runtimeDataDir, "points");
}

function ledgerFile() {
    return path.join(ledgerDir(), "ledger.jsonl");
}

function entryKey({ userId, kind, key }) {
    return `${userId}\n${kind}\n${key}`;
}

function load() {
    if (cache) return cache;
    const rows = [];
    const seen = new Set();
    let text = "";
    try {
        text = fs.readFileSync(ledgerFile(), "utf8");
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
    for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
            const row = JSON.parse(line);
            const id = entryKey(row);
            if (seen.has(id)) continue;
            seen.add(id);
            rows.push(row);
        } catch {
            /* ligne tronquée par un arrêt brutal */
        }
    }
    cache = { rows, seen, needsNewline: text.length > 0 && !text.endsWith("\n") };
    return cache;
}

/** Ajoute un gain. Renvoie faux s’il était déjà inscrit. */
function awardPoints({ userId, kind, key, points, day, at = Date.now() }) {
    const state = load();
    const row = { userId, kind, key, points, day, at };
    const id = entryKey(row);
    if (state.seen.has(id)) return false;
    fs.mkdirSync(ledgerDir(), { recursive: true });
    fs.appendFileSync(ledgerFile(), `${state.needsNewline ? "\n" : ""}${JSON.stringify(row)}\n`);
    state.needsNewline = false;
    state.seen.add(id);
    state.rows.push(row);
    return true;
}

function userPoints(userId) {
    return load()
        .rows.filter((row) => row.userId === userId)
        .reduce((sum, row) => sum + (Number(row.points) || 0), 0);
}

function ledgerRows() {
    return [...load().rows];
}

module.exports = { awardPoints, userPoints, ledgerRows };
