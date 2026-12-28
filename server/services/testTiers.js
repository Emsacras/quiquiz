/**
 * Paliers des tests et types de questions.
 * Pour ajouter Argent ou Or : enregistrer le type de question manquant dans
 * QUESTION_KINDS, puis passer `enabled` à true sur le palier.
 */
const crypto = require("crypto");

function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

const TIERS = {
    bronze: {
        id: "bronze",
        label: "Bronze",
        points: 100,
        passScore: 16,
        requires: null,
        enabled: true,
        sections: [{ kind: "qcm", count: 20, timeMs: 20_000 }]
    },
    argent: {
        id: "argent",
        label: "Argent",
        points: 200,
        passScore: 16,
        requires: "bronze",
        enabled: false,
        sections: [
            { kind: "close-qcm", count: 10, timeMs: 20_000 },
            { kind: "text", count: 10, timeMs: 30_000 }
        ]
    },
    or: {
        id: "or",
        label: "Or",
        points: 300,
        passScore: 16,
        requires: "argent",
        enabled: false,
        sections: [{ kind: "text", count: 20, timeMs: 30_000 }]
    }
};

/**
 * Chaque type de question :
 * - build(entry, quiz) : champs privés gardés côté serveur.
 * - view(question) : seuls champs envoyés au navigateur pendant le test.
 * - grade(question, value, quiz) : vrai si la réponse est juste.
 */
const QUESTION_KINDS = {
    qcm: {
        build(entry) {
            return { choices: shuffle(entry.options) };
        },
        view(question) {
            return { choices: [...question.choices] };
        },
        grade(question, value) {
            return typeof value === "string" && value === question.answer;
        }
    }
};

function tierById(id) {
    const key = String(id || "");
    return Object.prototype.hasOwnProperty.call(TIERS, key) ? TIERS[key] : null;
}

function isTierAvailable(tier) {
    return Boolean(tier?.enabled && tier.sections.every((section) => QUESTION_KINDS[section.kind]));
}

function availableTiers() {
    return Object.values(TIERS).filter(isTierAvailable);
}

function tierSlots(tier) {
    return tier.sections.flatMap((section) =>
        Array.from({ length: section.count }, () => ({ kind: section.kind, timeMs: section.timeMs }))
    );
}

function publicTier(tier) {
    const slots = tierSlots(tier);
    return {
        id: tier.id,
        label: tier.label,
        points: tier.points,
        passScore: tier.passScore,
        total: slots.length,
        requires: tier.requires,
        sections: tier.sections.map(({ kind, count, timeMs }) => ({ kind, count, timeMs }))
    };
}

module.exports = {
    TIERS,
    QUESTION_KINDS,
    shuffle,
    tierById,
    isTierAvailable,
    availableTiers,
    tierSlots,
    publicTier
};
