/**
 * Paliers des tests et types de questions.
 */
const crypto = require("crypto");
const { closeChoices, matchesWrittenAnswer } = require("./testAnswers");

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
        enabled: true,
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
        enabled: true,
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
            const answer = entry.reponse || entry.nomCommun;
            const options = Array.isArray(entry.options) && entry.options.length ? entry.options : [answer];
            return { choices: shuffle(options.includes(answer) ? options : [answer, ...options]) };
        },
        view(question) {
            return { choices: [...question.choices] };
        },
        grade(question, value) {
            return typeof value === "string" && value === question.answer;
        }
    },
    "close-qcm": {
        build(entry, quiz) {
            return { choices: closeChoices(entry, quiz) };
        },
        view(question) {
            return { choices: [...question.choices] };
        },
        grade(question, value) {
            return typeof value === "string" && value === question.answer;
        }
    },
    text: {
        build() {
            return {};
        },
        view() {
            return {};
        },
        grade(question, value, quiz) {
            if (typeof value !== "string") return false;
            const entry = quiz.entries.find((candidate) => candidate.entryKey === question.entryKey);
            return Boolean(entry) && matchesWrittenAnswer(value, entry, quiz);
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
