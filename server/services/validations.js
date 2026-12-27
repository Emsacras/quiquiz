/**
 * Normalisation et fusion des validations de quiz (paquet de progression).
 * Même règles que public/js/validation.js : une validation acquise n’est jamais retirée.
 */

function emptyRecord() {
    return {
        validated: false,
        firstValidatedAt: 0,
        bestScore: 0,
        bestTotal: 0,
        attempts: 0,
        lastAttemptAt: 0
    };
}

function normalizeRecord(raw) {
    const base = emptyRecord();
    if (!raw || typeof raw !== "object") return base;
    const bestScore = Math.max(0, Number(raw.bestScore) || 0);
    const bestTotal = Math.max(0, Number(raw.bestTotal) || 0);
    return {
        validated: Boolean(raw.validated),
        firstValidatedAt: Math.max(0, Number(raw.firstValidatedAt) || 0),
        bestScore: bestTotal > 0 ? Math.min(bestScore, bestTotal) : 0,
        bestTotal,
        attempts: Math.max(0, Math.floor(Number(raw.attempts) || 0)),
        lastAttemptAt: Math.max(0, Number(raw.lastAttemptAt) || 0)
    };
}

function emptyStore() {
    return { quizzes: {}, groups: {} };
}

function normalizeValidations(raw) {
    const store = emptyStore();
    if (!raw || typeof raw !== "object") return store;
    const quizzes = raw.quizzes && typeof raw.quizzes === "object" ? raw.quizzes : {};
    const groups = raw.groups && typeof raw.groups === "object" ? raw.groups : {};
    for (const [key, value] of Object.entries(quizzes)) {
        const id = String(key || "").trim();
        if (!id) continue;
        store.quizzes[id] = normalizeRecord(value);
    }
    for (const [key, value] of Object.entries(groups)) {
        const id = String(key || "").trim();
        if (!id || !id.includes("::")) continue;
        store.groups[id] = normalizeRecord(value);
    }
    return store;
}

function betterBest(prev, score, total) {
    if (!(total > 0)) return { bestScore: prev.bestScore, bestTotal: prev.bestTotal };
    if (!(prev.bestTotal > 0)) return { bestScore: score, bestTotal: total };
    const prevRatio = prev.bestScore / prev.bestTotal;
    const nextRatio = score / total;
    if (nextRatio > prevRatio) return { bestScore: score, bestTotal: total };
    if (nextRatio === prevRatio && score > prev.bestScore) return { bestScore: score, bestTotal: total };
    return { bestScore: prev.bestScore, bestTotal: prev.bestTotal };
}

function mergeValidationRecord(leftRaw, rightRaw) {
    const left = normalizeRecord(leftRaw);
    const right = normalizeRecord(rightRaw);
    const best = betterBest(left, right.bestScore, right.bestTotal);
    const validated = left.validated || right.validated;
    const times = [left.firstValidatedAt, right.firstValidatedAt].filter((value) => value > 0);
    return {
        validated,
        firstValidatedAt: validated && times.length ? Math.min(...times) : 0,
        bestScore: best.bestScore,
        bestTotal: best.bestTotal,
        attempts: Math.max(left.attempts, right.attempts),
        lastAttemptAt: Math.max(left.lastAttemptAt, right.lastAttemptAt)
    };
}

function mergeValidationBucket(leftRaw, rightRaw, requireGroupKey) {
    const left = leftRaw && typeof leftRaw === "object" ? leftRaw : {};
    const right = rightRaw && typeof rightRaw === "object" ? rightRaw : {};
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    const out = {};
    for (const key of keys) {
        const id = String(key || "").trim();
        if (!id) continue;
        if (requireGroupKey && !id.includes("::")) continue;
        out[id] = mergeValidationRecord(left[id], right[id]);
    }
    return out;
}

function mergeValidations(leftRaw, rightRaw) {
    const left = normalizeValidations(leftRaw);
    const right = normalizeValidations(rightRaw);
    return {
        quizzes: mergeValidationBucket(left.quizzes, right.quizzes, false),
        groups: mergeValidationBucket(left.groups, right.groups, true)
    };
}

module.exports = {
    emptyStore,
    normalizeValidations,
    mergeValidationRecord,
    mergeValidations
};
