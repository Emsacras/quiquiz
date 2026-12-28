/**
 * Réponses écrites et choix très proches des tests Argent et Or.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { config } = require("../config");

const TYPO_MIN_LETTERS = 6;
const GENUS_KINDS = new Set(["species", "baby", "track", "shell", "leaf", "fruit"]);

function normalizeAnswer(value) {
    return String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/œ/g, "oe")
        .replace(/æ/g, "ae")
        .replace(/×/g, "x")
        .replace(/['’‘ʼʻ`´\-‐‑–—]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/** Le nom complet, et le même nom sans les précisions entre parenthèses. */
function answerForms(value) {
    const raw = String(value || "");
    const full = normalizeAnswer(raw);
    const bare = normalizeAnswer(raw.replace(/\([^)]*\)/g, " "));
    return [...new Set([full, bare].filter(Boolean))];
}

function letterCount(form) {
    return (form.match(/[a-z]/g) || []).length;
}

function oneEditApart(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    let j = 0;
    let edits = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            i += 1;
            j += 1;
            continue;
        }
        edits += 1;
        if (edits > 1) return false;
        if (a.length > b.length) i += 1;
        else if (b.length > a.length) j += 1;
        else {
            i += 1;
            j += 1;
        }
    }
    return edits + (a.length - i) + (b.length - j) === 1;
}

function answerLabel(entry) {
    return String(entry?.reponse || entry?.nomCommun || "").trim();
}

function entryForms(entry) {
    const label = answerLabel(entry);
    const field = String(entry?.champReponse || "nom_commun");
    if (field !== "nom_commun") return answerForms(label);
    return [...new Set([...answerForms(entry.nomCommun), ...answerForms(entry.nomScientifique)])];
}

function exactForms(entry) {
    const label = answerLabel(entry);
    const field = String(entry?.champReponse || "nom_commun");
    if (field !== "nom_commun") return label ? [label] : [];
    return [...new Set([entry.nomCommun, entry.nomScientifique].map((value) => String(value || "").trim()).filter(Boolean))];
}

function matchesExactAnswer(input, entry) {
    const typed = String(input || "").trim();
    if (!typed) return false;
    return exactForms(entry).includes(typed);
}

const formIndex = new WeakMap();

function quizForms(quiz) {
    if (formIndex.has(quiz)) return formIndex.get(quiz);
    const index = new Map();
    for (const entry of quiz.entries) {
        for (const form of entryForms(entry)) {
            if (!index.has(form)) index.set(form, new Set());
            index.get(form).add(entry.entryKey);
        }
    }
    formIndex.set(quiz, index);
    return index;
}

/**
 * Vrai si la réponse écrite désigne l’entrée.
 * Une faute est pardonnée sur un nom d’au moins 6 lettres, sauf si le mot écrit
 * est une autre réponse du quiz.
 */
function matchesWrittenAnswer(input, entry, quiz) {
    if (entry?.correctionExacte) return matchesExactAnswer(input, entry);
    const typed = answerForms(input);
    if (!typed.length) return false;
    const expected = entryForms(entry);
    if (typed.some((form) => expected.includes(form))) return true;
    const index = quizForms(quiz);
    const other = typed.some((form) => [...(index.get(form) || [])].some((key) => key !== entry.entryKey));
    if (other) return false;
    return expected.some(
        (form) => letterCount(form) >= TYPO_MIN_LETTERS && typed.some((candidate) => oneEditApart(candidate, form))
    );
}

let families = null;

function birdFamilies() {
    if (families) return families;
    const source = fs.readFileSync(path.join(config.publicRoot, "js", "variant-families.js"), "utf8");
    const body = source.slice(source.indexOf("["), source.lastIndexOf("]") + 1).replace(/,\s*\]/g, "]");
    families = new Map();
    JSON.parse(body).forEach((names, family) => {
        for (const name of names) families.set(normalizeAnswer(name), family);
    });
    return families;
}

function genusOf(entry) {
    if (!GENUS_KINDS.has(entry.kind)) return "";
    const parts = String(entry.nomScientifique || "").trim().split(/\s+/);
    if (parts.length < 2 || !/^[A-Z][a-z]+$/.test(parts[0]) || !/^([a-z]+|×)$/.test(parts[1])) return "";
    return parts[0].toLowerCase();
}

function firstWord(entry) {
    return normalizeAnswer(answerLabel(entry)).split(" ")[0] || "";
}

function isCloseNeighbour(entry, other) {
    const genus = genusOf(entry);
    if (genus && genus === genusOf(other)) return true;
    const word = firstWord(entry);
    if (word && word === firstWord(other)) return true;
    if (entry.kind === "species" && entry.quizId.startsWith("oiseaux-")) {
        const map = birdFamilies();
        const family = map.get(normalizeAnswer(entry.nomCommun));
        return family !== undefined && family === map.get(normalizeAnswer(other.nomCommun));
    }
    return false;
}

function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

/** Trois choix proches, complétés par le même groupe et la même difficulté. */
function closeChoices(entry, quiz) {
    const label = answerLabel(entry);
    const others = quiz.entries.filter((other) => other.entryKey !== entry.entryKey && answerLabel(other) !== label);
    const picked = [];
    const take = (names) => {
        for (const name of names) {
            if (picked.length >= 3) return;
            if (name && name !== label && !picked.includes(name)) picked.push(name);
        }
    };
    const names = (list) => shuffle(list).map((other) => answerLabel(other));
    take(names(others.filter((other) => isCloseNeighbour(entry, other))));
    take(names(others.filter((other) => other.groupId === entry.groupId && other.difficulte === entry.difficulte)));
    take(names(others.filter((other) => other.groupId === entry.groupId)));
    take(shuffle(entry.options || []));
    take(names(others));
    return shuffle([label, ...picked]);
}

module.exports = {
    TYPO_MIN_LETTERS,
    normalizeAnswer,
    answerForms,
    oneEditApart,
    matchesWrittenAnswer,
    matchesExactAnswer,
    answerLabel,
    birdFamilies,
    genusOf,
    isCloseNeighbour,
    closeChoices
};
