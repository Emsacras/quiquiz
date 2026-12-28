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
    "traces-animaux": "track"
};

const SINGLETON_KINDS = new Set(["flag", "map"]);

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

function mediaKindForQuizId(quizId) {
    return KIND_BY_QUIZ[String(quizId || "").trim()] || "species";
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

function loadQuizEntries(quizId) {
    const id = String(quizId || "").trim();
    const catalog = readJson(path.join(publicRoot(), "data", "catalog.json"));
    const leaf = catalogLeaves(catalog.domains).find((item) => {
        const fileId = String(item.fichier || "")
            .replace(/^data\//, "")
            .replace(/\.json$/i, "");
        return fileId === id || item.id === id;
    });
    if (!leaf) return null;
    const fileId = String(leaf.fichier || "")
        .replace(/^data\//, "")
        .replace(/\.json$/i, "");
    const quiz = readJson(path.join(publicRoot(), leaf.fichier));
    const kind = mediaKindForQuizId(fileId);
    const entries = [];
    let index = 0;
    for (const groupRef of quiz.groupes || []) {
        const group = loadGroupQuestions(quiz, groupRef);
        for (const question of group.questions) {
            const groupId = String(question.groupe || group.groupId || "").trim();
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
                kind
            });
            index += 1;
        }
    }
    return { quizId: fileId, catalogId: leaf.id, nom: leaf.nom || quiz.categorie || fileId, kind, entries };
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
    mediaKindForQuizId,
    isSingletonKind,
    readyThreshold,
    entryKey,
    loadQuizEntries,
    listQuizIds,
    loadAllQuizzes
};
