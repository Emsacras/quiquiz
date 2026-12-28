/**
 * Classements par points : semaine, mois et depuis toujours.
 * Seuls les joueurs qui ont choisi d’apparaître, avec un pseudo, y figurent.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { config } = require("../config");
const ledger = require("./pointsLedger");
const { loadQuizEntries } = require("./testStockCatalog");
const { tierById } = require("./testTiers");

const PERIODS = ["week", "month", "all"];
const LIMIT = 50;
const DAY_MS = 24 * 60 * 60_000;

const parisFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

function parisDay(at = Date.now()) {
    const parts = Object.fromEntries(parisFormat.formatToParts(new Date(at)).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftDay(day, delta) {
    return new Date(Date.parse(`${day}T12:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
}

function profilesFile() {
    return path.join(config.runtimeDataDir, "leaderboard-profiles.json");
}

let cache = null;

function profiles() {
    if (cache) return cache;
    try {
        const data = JSON.parse(fs.readFileSync(profilesFile(), "utf8"));
        cache = data && typeof data.players === "object" && data.players ? data.players : {};
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        cache = {};
    }
    return cache;
}

function saveProfiles() {
    const file = profilesFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ players: profiles() }));
    fs.renameSync(tmp, file);
}

function cleanPseudo(raw) {
    return String(raw ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
}

function foldPseudo(pseudo) {
    return cleanPseudo(pseudo)
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/œ/g, "oe")
        .replace(/æ/g, "ae")
        .replace(/[\s._-]+/g, "");
}

function pseudoError(pseudo) {
    const length = [...pseudo].length;
    if (length < 2 || length > 20) return "length";
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]*$/u.test(pseudo)) return "chars";
    const folded = foldPseudo(pseudo);
    if (folded.length < 2) return "length";
    if (/^\d{6,}$/.test(folded) || /^[a-f0-9]{16,}$/.test(folded)) return "chars";
    return "";
}

/** Pseudo public d’un joueur inscrit au classement, sinon une chaîne vide. */
function publicPseudo(userId) {
    const profile = userId && Object.prototype.hasOwnProperty.call(profiles(), userId) ? profiles()[userId] : null;
    return profile?.optedIn && profile.pseudo ? profile.pseudo : "";
}

function profileOf(userId) {
    const profile = Object.prototype.hasOwnProperty.call(profiles(), userId) ? profiles()[userId] : null;
    return { optedIn: Boolean(profile?.optedIn && profile.pseudo), pseudo: profile?.pseudo || "" };
}

function fail(status, error) {
    return { ok: false, status, error };
}

function updateProfile(userId, { optedIn, pseudo } = {}) {
    if (!userId) return fail(401, "auth");
    const current = profileOf(userId);
    const nextOptIn = typeof optedIn === "boolean" ? optedIn : current.optedIn;
    let nextPseudo = current.pseudo;
    if (pseudo !== undefined && pseudo !== null) {
        if (typeof pseudo !== "string") return fail(400, "chars");
        nextPseudo = cleanPseudo(pseudo);
        const error = pseudoError(nextPseudo);
        if (error) return fail(400, error);
        const folded = foldPseudo(nextPseudo);
        const taken = Object.entries(profiles()).some(([id, other]) => id !== userId && other?.pseudo && foldPseudo(other.pseudo) === folded);
        if (taken) return fail(409, "taken");
    }
    if (nextOptIn && !nextPseudo) return fail(400, "pseudo");
    if (!nextPseudo) return { ok: true, ...current };
    profiles()[userId] = { pseudo: nextPseudo, optedIn: nextOptIn, updatedAt: Date.now() };
    saveProfiles();
    return { ok: true, ...profileOf(userId) };
}

function periodRange(period, at = Date.now()) {
    const today = parisDay(at);
    if (period === "week") {
        const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
        const from = shiftDay(today, -weekday);
        return { from, to: shiftDay(from, 6) };
    }
    if (period === "month") {
        const [year, month] = today.split("-").map(Number);
        const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const prefix = today.slice(0, 7);
        return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, "0")}` };
    }
    return { from: "", to: "" };
}

function rowDay(row) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(row.day || "")) ? row.day : parisDay(row.at || 0);
}

function rowsIn(range) {
    const rows = ledger.ledgerRows();
    if (!range.from) return rows;
    return rows.filter((row) => {
        const day = rowDay(row);
        return day >= range.from && day <= range.to;
    });
}

const quizNames = new Map();
function quizName(quizId) {
    if (!quizNames.has(quizId)) quizNames.set(quizId, loadQuizEntries(quizId)?.nom || quizId);
    return quizNames.get(quizId);
}

function breakdown(rows) {
    const tests = [];
    let daily = 0;
    const dailyDays = new Set();
    for (const row of rows) {
        const points = Number(row.points) || 0;
        if (row.kind === "daily") {
            daily += points;
            dailyDays.add(rowDay(row));
        } else if (row.kind === "test") {
            const [quizId, tierId] = String(row.key).split(":");
            tests.push({ label: `Test ${tierById(tierId)?.label || ""}`.trim() + ` · ${quizName(quizId)}`, points, at: row.at || 0 });
        }
    }
    tests.sort((a, b) => b.at - a.at);
    const lines = tests.slice(0, 8).map(({ label, points }) => ({ label, points }));
    const rest = tests.slice(8);
    if (rest.length) lines.push({ label: `${rest.length} autre${rest.length > 1 ? "s" : ""} test${rest.length > 1 ? "s" : ""}`, points: rest.reduce((s, t) => s + t.points, 0) });
    if (daily) lines.push({ label: `Défis du jour (${dailyDays.size} joué${dailyDays.size > 1 ? "s" : ""})`, points: daily });
    return lines;
}

function leaderboard(rawPeriod, viewerId = "", at = Date.now()) {
    const period = PERIODS.includes(rawPeriod) ? rawPeriod : "week";
    const range = periodRange(period, at);
    const rows = rowsIn(range);
    const totals = new Map();
    for (const row of rows) totals.set(row.userId, (totals.get(row.userId) || 0) + (Number(row.points) || 0));

    const ranked = [];
    for (const [userId, points] of totals) {
        const pseudo = publicPseudo(userId);
        if (pseudo && points > 0) ranked.push({ userId, pseudo, points });
    }
    ranked.sort((a, b) => b.points - a.points || a.pseudo.localeCompare(b.pseudo, "fr"));
    let rank = 0;
    const entries = ranked.map((entry, index) => {
        if (index === 0 || entry.points !== ranked[index - 1].points) rank = index + 1;
        return { rank, pseudo: entry.pseudo, points: entry.points, me: Boolean(viewerId) && entry.userId === viewerId };
    });

    let me = null;
    if (viewerId) {
        const mine = entries.find((entry) => entry.me);
        me = {
            ...profileOf(viewerId),
            points: totals.get(viewerId) || 0,
            rank: mine ? mine.rank : null,
            breakdown: breakdown(rows.filter((row) => row.userId === viewerId))
        };
    }
    return {
        ok: true,
        period,
        from: range.from,
        to: range.to,
        players: entries.length,
        entries: entries.slice(0, LIMIT),
        me
    };
}

module.exports = { PERIODS, leaderboard, updateProfile, profileOf, publicPseudo, periodRange, foldPseudo };
