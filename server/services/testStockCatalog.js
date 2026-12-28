/**
 * Catalogue des quiz pour la réserve photo des tests.
 * Les clés d'entrée sont uniques même quand l'id de question ne l'est pas
 * (capitales, drapeaux) : groupe + id + rang dans le quiz.
 */
const fs = require("fs");
const path = require("path");
const { config } = require("../config");

const KIND_BY_QUIZ = {
    "pays-monde": "map",
    "drapeaux-monde": "flag",
    "capitales-monde": "capital",
    "rochers-mineraux": "mineral",
    "fruits-legumes": "fruit",
    "bebes-animaux": "baby",
    "feuilles-arbres": "leaf",
    nuages: "cloud",
    fossiles: "fossil",
    coquillages: "shell",
    "traces-animaux": "track",
    departements: "carte",
    constellations: "sky",
    "panneaux-routiers": "sign",
    pictogrammes: "pictogram"
};

/** Types à image unique, comme les drapeaux et les contours. */
const SINGLETON_KINDS = new Set(["flag", "map", "carte", "diagram", "sign", "pictogram", "arms", "sky", "writing"]);

const MEDIA_ALIASES = {
    carte: "carte",
    map: "carte",
    diagram: "diagram",
    schema: "diagram",
    schéma: "diagram",
    sign: "sign",
    panneau: "sign",
    pictogram: "pictogram",
    pictogramme: "pictogram",
    arms: "arms",
    blason: "arms",
    sky: "sky",
    ciel: "sky",
    audio: "audio",
    writing: "writing",
    ecriture: "writing",
    écriture: "writing"
};

const ANSWER_FIELDS = {
    nom_commun: "nom_commun",
    style: "style",
    sculpteur: "sculpteur",
    sculptor: "sculpteur",
    peintre: "peintre",
    painter: "peintre",
    region: "region",
    région: "region",
    usage: "usage",
    use: "usage",
    ecriture: "ecriture",
    écriture: "ecriture",
    writing: "ecriture",
    code: "code",
    numero: "code",
    numéro: "code",
    symbole: "symbole",
    symbol: "symbole"
};

const ANSWER_ALIASES = {
    nom_commun: ["nom_commun"],
    style: ["style"],
    sculpteur: ["sculpteur", "sculptor"],
    peintre: ["peintre", "painter"],
    region: ["region", "région"],
    usage: ["usage", "use"],
    ecriture: ["ecriture", "écriture", "writing"],
    code: ["code", "numero", "numéro"],
    symbole: ["symbole", "symbol"]
};

const EXACT_FIELDS = new Set(["code", "symbole"]);

function publicRoot() {
    return config.publicRoot;
}

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

function catalogLeaves(nodes, out = []) {
    for (const node of nodes || []) {
        if (node && node.fichier) out.push(node);
        if (node && Array.isArray(node.children)) catalogLeaves(node.children, out);
    }
    return out;
}

function normalizeMediaKind(raw) {
    const key = String(raw || "")
        .trim()
        .toLowerCase();
    return MEDIA_ALIASES[key] || "";
}

function catalogLeafFor(quizId) {
    const id = String(quizId || "").trim();
    if (!id) return null;
    const catalog = readJson(path.join(publicRoot(), "data", "catalog.json"));
    return (
        catalogLeaves(catalog.domains).find((item) => {
            const fileId = String(item.fichier || "")
                .replace(/^data\//, "")
                .replace(/\.json$/i, "");
            return fileId === id || item.id === id;
        }) || null
    );
}

function mediaKindForQuizId(quizId) {
    const id = String(quizId || "").trim();
    if (KIND_BY_QUIZ[id]) return KIND_BY_QUIZ[id];
    const leaf = catalogLeafFor(id);
    if (!leaf) return "species";
    const fileId = String(leaf.fichier || "")
        .replace(/^data\//, "")
        .replace(/\.json$/i, "");
    if (KIND_BY_QUIZ[fileId]) return KIND_BY_QUIZ[fileId];
    try {
        const quiz = readJson(path.join(publicRoot(), leaf.fichier));
        return normalizeMediaKind(quiz.media || leaf.media) || "species";
    } catch {
        return normalizeMediaKind(leaf.media) || "species";
    }
}

function isSingletonKind(kind) {
    return SINGLETON_KINDS.has(String(kind || ""));
}

function readyThreshold(kind) {
    return isSingletonKind(kind) ? 1 : 10;
}

function entryKey(groupId, questionId, index) {
    return `${String(groupId || "").trim()}::${String(questionId || "").trim()}::${Number(index) || 0}`;
}

function loadGroupQuestions(quiz, groupRef) {
    if (typeof groupRef === "string") {
        const file = path.join(publicRoot(), groupRef.replace(/^\//, ""));
        const data = readJson(file);
        return {
            groupId: String(data.id || "").trim(),
            questions: Array.isArray(data.questions) ? data.questions : []
        };
    }
    return {
        groupId: String(groupRef?.id || "").trim(),
        questions: Array.isArray(groupRef?.questions) ? groupRef.questions : []
    };
}

function canonicalAnswerField(raw) {
    const key = String(raw || "nom_commun").trim();
    return ANSWER_FIELDS[key] || ANSWER_FIELDS[key.toLowerCase()] || "nom_commun";
}

function questionField(question, names) {
    for (const name of names) {
        const value = String(question?.[name] || "").trim();
        if (value) return value;
    }
    return "";
}

function answerOf(question, field) {
    if (field === "nom_commun") return String(question.nom_commun || "").trim();
    return questionField(question, ANSWER_ALIASES[field] || [field]) || String(question.nom_commun || "").trim();
}

function wantsExactCorrection(quiz, question, field) {
    if (question?.correctionExacte === true || quiz?.correctionExacte === true) return true;
    if (String(question?.correction || quiz?.correction || "").toLowerCase() === "exacte") return true;
    return EXACT_FIELDS.has(field);
}

function fillAnswerOptions(entries) {
    const labels = [...new Set(entries.map((entry) => entry.reponse).filter(Boolean))];
    for (const entry of entries) {
        const kept = (entry.options || []).filter((option) => labels.includes(option));
        if (kept.includes(entry.reponse) && kept.length >= 4) {
            entry.options = kept;
            continue;
        }
        const others = labels.filter((label) => label !== entry.reponse);
        entry.options = [entry.reponse, ...others.slice(0, 3)];
    }
}

function loadQuizEntries(quizId) {
    const id = String(quizId || "").trim();
    const leaf = catalogLeafFor(id);
    if (!leaf) return null;
    const fileId = String(leaf.fichier || "")
        .replace(/^data\//, "")
        .replace(/\.json$/i, "");
    const quiz = readJson(path.join(publicRoot(), leaf.fichier));
    const kind = KIND_BY_QUIZ[fileId] || normalizeMediaKind(quiz.media || leaf.media) || "species";
    const champReponse = canonicalAnswerField(quiz.champReponse || quiz.answerField || leaf.champReponse);
    const entries = [];
    let index = 0;
    for (const groupRef of quiz.groupes || []) {
        const group = loadGroupQuestions(quiz, groupRef);
        for (const question of group.questions) {
            const groupId = String(question.groupe || group.groupId || "").trim();
            const field = canonicalAnswerField(question.champReponse || champReponse);
            const reponse = answerOf(question, field);
            entries.push({
                quizId: fileId,
                entryKey: entryKey(groupId, question.id, index),
                index,
                groupId,
                questionId: String(question.id || "").trim(),
                nomCommun: String(question.nom_commun || "").trim(),
                nomScientifique: String(question.nom_scientifique || question.nom_commun || "").trim(),
                imageQuery: String(question.imageQuery || "").trim(),
                options: Array.isArray(question.options) ? question.options.map((option) => String(option).trim()) : [],
                difficulte: String(question.difficulte || ""),
                explication: String(question.explication || ""),
                pays: String(question.paysEn || question.pays || "").trim(),
                iso2: String(question.iso2 || "")
                    .trim()
                    .toLowerCase(),
                kind,
                champReponse: field,
                reponse,
                correctionExacte: wantsExactCorrection(quiz, question, field),
                image: String(question.image || "").trim(),
                credit: question.credit && typeof question.credit === "object" ? question.credit : null
            });
            index += 1;
        }
    }
    if (champReponse !== "nom_commun") fillAnswerOptions(entries);
    return {
        quizId: fileId,
        catalogId: leaf.id,
        nom: leaf.nom || quiz.categorie || fileId,
        kind,
        champReponse,
        entries
    };
}

function listQuizIds() {
    const catalog = readJson(path.join(publicRoot(), "data", "catalog.json"));
    return catalogLeaves(catalog.domains).map((leaf) =>
        String(leaf.fichier || "")
            .replace(/^data\//, "")
            .replace(/\.json$/i, "")
    );
}

function loadAllQuizzes() {
    return listQuizIds()
        .map((id) => loadQuizEntries(id))
        .filter(Boolean);
}

module.exports = {
    KIND_BY_QUIZ,
    SINGLETON_KINDS,
    mediaKindForQuizId,
    normalizeMediaKind,
    canonicalAnswerField,
    isSingletonKind,
    readyThreshold,
    entryKey,
    loadQuizEntries,
    listQuizIds,
    loadAllQuizzes
};
