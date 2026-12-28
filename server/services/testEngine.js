/**
 * Moteur des tests Bronze, Argent et Or.
 * Le serveur tire les questions, tient le chronomètre, corrige et limite les essais.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { config } = require("../config");
const { loadQuizEntries, listQuizIds } = require("./testStockCatalog");
const stock = require("./testStockService");
const ledger = require("./pointsLedger");
const { diplomasForUser, rememberAllDiplomas } = require("./diplomas");
const { QUESTION_KINDS, tierById, isTierAvailable, availableTiers, tierSlots, publicTier } = require("./testTiers");

const MIN_READY = 30;
const TRANSFER_GRACE_MS = 3_000;
const ABSENCE_MS = 60_000;
const PENDING_TTL_MS = 30 * 60_000;
const SESSION_KEEP_MS = 2 * 24 * 60 * 60_000;
const IMAGE_TIMEOUT_MS = 12_000;
const SPARES = 10;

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

function readJson(file, fallback) {
    let text;
    try {
        text = fs.readFileSync(file, "utf8");
    } catch (error) {
        if (error.code === "ENOENT") return fallback;
        throw error;
    }
    return JSON.parse(text);
}

function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
}

function fail(status, error, extra = {}) {
    return { ok: false, status, error, ...extra };
}

function recordKey(quizId, tierId) {
    return `${quizId}:${tierId}`;
}

function createTestEngine({ now = () => Date.now(), images = stock, bootId = crypto.randomUUID() } = {}) {
    const testsDir = () => path.join(config.runtimeDataDir, "tests");
    const sessionsDir = () => path.join(config.runtimeDataDir, "test-sessions");
    const locks = new Map();
    const warming = new Map();

    function userFile(userId) {
        if (!/^[a-f0-9-]{8,64}$/i.test(String(userId || ""))) throw new Error("user");
        return path.join(testsDir(), `${userId}.json`);
    }

    function sessionFile(id) {
        return path.join(sessionsDir(), `${id}.json`);
    }

    function readUser(userId) {
        const data = readJson(userFile(userId), null);
        return {
            userId,
            records: data?.records && typeof data.records === "object" ? data.records : {},
            current: data?.current || null
        };
    }

    function writeUser(user) {
        writeJson(userFile(user.userId), user);
    }

    function readSession(id) {
        if (!/^[a-f0-9-]{36}$/.test(String(id || ""))) return null;
        return readJson(sessionFile(id), null);
    }

    function writeSession(session) {
        writeJson(sessionFile(session.id), session);
    }

    function dropSession(id) {
        try {
            fs.unlinkSync(sessionFile(id));
        } catch {
            /* déjà supprimée */
        }
    }

    function serial(userId, task) {
        const previous = locks.get(userId) || Promise.resolve();
        const run = previous.catch(() => {}).then(task);
        locks.set(userId, run);
        run.finally(() => {
            if (locks.get(userId) === run) locks.delete(userId);
        }).catch(() => {});
        return run;
    }

    function quizFor(rawId) {
        const id = String(rawId || "");
        if (!/^[a-z0-9-]{2,80}$/.test(id)) return null;
        return loadQuizEntries(id);
    }

    function loadImage(token) {
        if (warming.has(token)) return warming.get(token);
        let timer;
        const timeout = new Promise((resolve) => {
            timer = setTimeout(() => resolve(false), IMAGE_TIMEOUT_MS);
            timer.unref?.();
        });
        const job = Promise.race([
            Promise.resolve()
                .then(() => images.servePhoto(token))
                .then((served) => Boolean(served?.ok))
                .catch(() => false),
            timeout
        ]).finally(() => {
            clearTimeout(timer);
            warming.delete(token);
        });
        warming.set(token, job);
        return job;
    }

    function buildQuestion(quiz, item, slot) {
        const entry = quiz.entries.find((candidate) => candidate.entryKey === item.entryKey);
        if (!entry) throw new Error("entry");
        const kind = QUESTION_KINDS[slot.kind];
        return {
            kind: slot.kind,
            timeMs: slot.timeMs,
            entryKey: entry.entryKey,
            photoId: item.photoId,
            token: item.token,
            answer: entry.reponse || entry.nomCommun,
            nomScientifique: entry.nomScientifique,
            explication: entry.explication,
            ...kind.build(entry, quiz),
            shownAt: 0,
            deadline: 0,
            endedAt: 0,
            given: null,
            correct: false
        };
    }

    function refund(session, reason) {
        if (session.status !== "active" && session.status !== "pending") return;
        const user = readUser(session.userId);
        const key = recordKey(session.quizId, session.tier);
        const record = user.records[key];
        if (record && session.day && record.attempts?.[session.day] === session.id) {
            delete record.attempts[session.day];
        }
        if (user.current === session.id) user.current = null;
        writeUser(user);
        session.status = "refunded";
        session.closedAt = now();
        session.closeReason = reason;
        writeSession(session);
    }

    function close(session, reason) {
        if (session.status !== "active") return;
        const at = now();
        for (const question of session.questions) {
            if (!question.endedAt) {
                question.endedAt = at;
                question.correct = false;
            }
        }
        const tier = tierById(session.tier);
        session.score = session.questions.filter((question) => question.correct).length;
        session.passed = session.score >= tier.passScore;
        session.status = "closed";
        session.closedAt = at;
        session.closeReason = reason;

        const shown = session.questions.filter((question) => question.shownAt);
        try {
            images.markAnsweredBatch(shown.map((question) => ({ token: question.token, correct: question.correct })));
            for (const question of shown) question.credit = images.creditForToken(question.token);
        } catch (error) {
            console.error("test photos", error.message);
        }

        const user = readUser(session.userId);
        const key = recordKey(session.quizId, session.tier);
        const record = user.records[key] || { attempts: {} };
        record.bestScore = Math.max(Number(record.bestScore) || 0, session.score);
        record.lastScore = session.score;
        session.pointsAwarded = 0;
        if (session.passed) {
            const awarded = ledger.awardPoints({
                userId: session.userId,
                kind: "test",
                key,
                points: tier.points,
                day: session.day,
                at
            });
            if (awarded) session.pointsAwarded = tier.points;
            if (!record.passedAt) {
                record.passedAt = at;
                record.passedDay = session.day;
            }
        }
        user.records[key] = record;
        if (user.current === session.id) user.current = null;
        writeUser(user);
        writeSession(session);
    }

    function endQuestion(session, value) {
        const question = session.questions[session.index];
        const kind = QUESTION_KINDS[question.kind];
        question.given = typeof value === "string" ? value.slice(0, 200) : null;
        question.correct = question.given !== null && kind.grade(question, question.given, quizFor(session.quizId));
        question.endedAt = Math.min(now(), question.deadline);
        session.index += 1;
        if (session.index >= session.questions.length) close(session, "done");
        else writeSession(session);
    }

    /** Applique le temps écoulé : question expirée, absence, redémarrage. */
    function settle(session) {
        if (!session) return session;
        const at = now();
        if (session.status === "pending") {
            if (at - session.createdAt > PENDING_TTL_MS || session.bootId !== bootId) refund(session, "expired");
            return session;
        }
        if (session.status !== "active") return session;
        if (session.bootId !== bootId) {
            refund(session, "server");
            return session;
        }
        const question = session.questions[session.index];
        if (question.shownAt && at > question.deadline + TRANSFER_GRACE_MS) {
            endQuestion(session, null);
            if (session.status !== "active") return session;
        }
        const current = session.questions[session.index];
        const previous = session.questions[session.index - 1];
        if (!current.shownAt && previous && at > previous.endedAt + ABSENCE_MS) {
            close(session, "absent");
        }
        return session;
    }

    function currentSession(user) {
        if (!user.current) return null;
        const session = settle(readSession(user.current));
        if (!session || (session.status !== "active" && session.status !== "pending")) return null;
        return session;
    }

    function owned(userId, id) {
        const session = readSession(id);
        if (!session || session.userId !== userId) return null;
        return settle(session);
    }

    function tierStatus(user, quizId, tier) {
        const record = user?.records[recordKey(quizId, tier.id)] || {};
        const today = parisDay(now());
        const locked = Boolean(tier.requires && !user?.records[recordKey(quizId, tier.requires)]?.passedAt);
        return {
            ...publicTier(tier),
            passed: Boolean(record.passedAt),
            passedDay: record.passedDay || "",
            bestScore: Number(record.bestScore) || 0,
            usedToday: Boolean(record.attempts?.[today]),
            locked
        };
    }

    function status(userId, rawQuizId) {
        if (!userId) return Promise.resolve(statusNow(null, rawQuizId));
        return serial(userId, () => statusNow(userId, rawQuizId));
    }

    function statusNow(userId, rawQuizId) {
        const quiz = quizFor(rawQuizId);
        if (!quiz) return fail(404, "quiz");
        const ready = images.readyCountFor(quiz.quizId);
        let user = null;
        let active = null;
        if (userId) {
            const session = currentSession(readUser(userId));
            user = readUser(userId);
            if (session?.status === "active") active = { id: session.id, quizId: session.quizId, tier: session.tier };
        }
        return {
            ok: true,
            quizId: quiz.quizId,
            open: ready >= MIN_READY,
            signedIn: Boolean(userId),
            day: parisDay(now()),
            active,
            tiers: availableTiers().map((tier) => tierStatus(user, quiz.quizId, tier))
        };
    }

    function stamps(userId) {
        const user = readUser(userId);
        const list = [];
        for (const [key, record] of Object.entries(user.records)) {
            if (!record.passedAt) continue;
            const [quizId, tier] = key.split(":");
            list.push({ quizId, tier, day: record.passedDay, at: record.passedAt, bestScore: record.bestScore || 0 });
        }
        const { getUser } = require("./userStore");
        return {
            ok: true,
            stamps: list,
            points: ledger.userPoints(userId),
            diplomas: diplomasForUser(userId, user.records, getUser(userId)?.displayName)
        };
    }

    function summary(session) {
        return {
            ok: true,
            id: session.id,
            quizId: session.quizId,
            quizName: session.quizName,
            tier: publicTier(tierById(session.tier)),
            status: session.status
        };
    }

    function checkAccess(user, quiz, tier) {
        const state = tierStatus(user, quiz.quizId, tier);
        if (state.locked) return fail(403, "locked");
        if (state.passed) return fail(409, "passed");
        if (state.usedToday) return fail(409, "used");
        return null;
    }

    function create(userId, rawQuizId, tierId) {
        return serial(userId, () => {
            const quiz = quizFor(rawQuizId);
            if (!quiz) return fail(404, "quiz");
            const tier = tierById(tierId);
            if (!isTierAvailable(tier)) return fail(403, "tier");
            const existing = currentSession(readUser(userId));
            if (existing?.status === "active") {
                if (existing.quizId === quiz.quizId && existing.tier === tier.id) return summary(existing);
                return fail(409, "active", { activeId: existing.id });
            }
            const user = readUser(userId);
            const denied = checkAccess(user, quiz, tier);
            if (denied) return denied;
            const ready = images.readyCountFor(quiz.quizId);
            if (ready < MIN_READY) return fail(423, "stock");
            const slots = tierSlots(tier);
            const drawn = images.drawEntries(quiz.quizId, Math.min(ready, slots.length + SPARES));
            if (!drawn.ok) return fail(423, "stock");
            if (existing) dropSession(existing.id);
            const session = {
                id: crypto.randomUUID(),
                userId,
                quizId: quiz.quizId,
                quizName: quiz.nom,
                tier: tier.id,
                bootId,
                status: "pending",
                createdAt: now(),
                day: "",
                index: 0,
                questions: slots.map((slot, index) => buildQuestion(quiz, drawn.items[index], slot)),
                spares: drawn.items.slice(slots.length)
            };
            writeSession(session);
            user.current = session.id;
            writeUser(user);
            return summary(session);
        });
    }

    async function replaceQuestion(session) {
        const quiz = quizFor(session.quizId);
        const slot = session.questions[session.index];
        while (session.spares.length) {
            const item = session.spares.shift();
            if (await loadImage(item.token)) {
                session.questions[session.index] = buildQuestion(quiz, item, slot);
                return true;
            }
        }
        return false;
    }

    function publicQuestion(session) {
        const question = session.questions[session.index];
        const kind = QUESTION_KINDS[question.kind];
        return {
            ok: true,
            id: session.id,
            quizId: session.quizId,
            quizName: session.quizName,
            tier: session.tier,
            status: "active",
            index: session.index,
            total: session.questions.length,
            kind: question.kind,
            imageUrl: `/api/test-images/${question.token}`,
            deadline: question.deadline,
            serverNow: now(),
            timeMs: question.timeMs,
            ...kind.view(question)
        };
    }

    function guarded(userId, id, task) {
        return serial(userId, async () => {
            let session = null;
            try {
                session = owned(userId, id);
                if (!session) return fail(404, "session");
                return await task(session);
            } catch (error) {
                console.error("test engine", error);
                const fresh = readSession(id);
                if (fresh && fresh.userId === userId && (fresh.status === "active" || fresh.status === "pending")) {
                    refund(fresh, "server");
                    return fail(503, "refunded");
                }
                throw error;
            }
        });
    }

    function question(userId, id) {
        return guarded(userId, id, async (session) => {
            if (session.status !== "pending" && session.status !== "active") return summary(session);
            let current = session.questions[session.index];
            if (!current.shownAt) {
                if (!(await loadImage(current.token)) && !(await replaceQuestion(session))) {
                    refund(session, "images");
                    return fail(503, "refunded");
                }
                current = session.questions[session.index];
                const at = now();
                if (session.status === "pending") {
                    const user = readUser(userId);
                    const quiz = quizFor(session.quizId);
                    const tier = tierById(session.tier);
                    const denied = checkAccess(user, quiz, tier);
                    if (denied) {
                        refund(session, "denied");
                        return denied;
                    }
                    if (images.readyCountFor(session.quizId) < MIN_READY) {
                        refund(session, "stock");
                        return fail(423, "stock");
                    }
                    session.status = "active";
                    session.day = parisDay(at);
                    session.startedAt = at;
                    const key = recordKey(session.quizId, session.tier);
                    const record = user.records[key] || { attempts: {}, bestScore: 0 };
                    record.attempts = { ...(record.attempts || {}), [session.day]: session.id };
                    user.records[key] = record;
                    user.current = session.id;
                    current.shownAt = at;
                    current.deadline = at + current.timeMs;
                    writeSession(session);
                    writeUser(user);
                } else {
                    current.shownAt = at;
                    current.deadline = at + current.timeMs;
                    writeSession(session);
                }
                const next = session.questions[session.index + 1];
                if (next) void loadImage(next.token);
            }
            return publicQuestion(session);
        });
    }

    function answer(userId, id, index, value) {
        return guarded(userId, id, (session) => {
            if (session.status !== "active") return fail(409, "closed");
            const current = session.questions[session.index];
            if (!current.shownAt || Number(index) !== session.index) return fail(409, "stale");
            endQuestion(session, value);
            return { accepted: true };
        });
    }

    function imageFailed(userId, id, index) {
        return guarded(userId, id, async (session) => {
            if (session.status !== "active") return summary(session);
            const current = session.questions[session.index];
            if (!current.shownAt || Number(index) !== session.index) return fail(409, "stale");
            if (await loadImage(current.token)) return { ...publicQuestion(session), replaced: false };
            if (!(await replaceQuestion(session))) {
                refund(session, "images");
                return fail(503, "refunded");
            }
            const fresh = session.questions[session.index];
            fresh.shownAt = now();
            fresh.deadline = fresh.shownAt + fresh.timeMs;
            writeSession(session);
            return { ...publicQuestion(session), replaced: true };
        });
    }

    function abandon(userId, id) {
        return guarded(userId, id, (session) => {
            if (session.status === "pending") refund(session, "cancelled");
            else if (session.status === "active") close(session, "abandoned");
            return summary(session);
        });
    }

    /** Diplôme obtenu grâce à ce test Or. */
    function diplomaFrom(session) {
        if (session.tier !== "or" || !session.passed) return null;
        const records = readUser(session.userId).records;
        const diploma = diplomasForUser(session.userId, records, "").find((item) => item.earned && item.at === session.closedAt);
        return diploma ? { categoryId: diploma.categoryId, category: diploma.category } : null;
    }

    function result(userId, id) {
        return guarded(userId, id, (session) => {
            if (session.status === "refunded") return { ...summary(session), reason: session.closeReason };
            if (session.status !== "closed") return fail(409, "open");
            const fixed = session.quizId === "pays-monde";
            return {
                ...summary(session),
                reason: session.closeReason,
                day: session.day,
                score: session.score,
                total: session.questions.length,
                passed: session.passed,
                pointsAwarded: session.pointsAwarded || 0,
                diploma: diplomaFrom(session),
                corrections: session.questions.map((question, index) => ({
                    index,
                    kind: question.kind,
                    answer: question.answer,
                    nomScientifique: question.nomScientifique,
                    explication: question.explication,
                    given: question.given,
                    correct: question.correct,
                    shown: Boolean(question.shownAt),
                    imageUrl: question.shownAt && images.readToken(question.token) ? `/api/test-images/${question.token}` : "",
                    credit: question.credit || null,
                    reportable: Boolean(question.shownAt && !fixed && images.readToken(question.token)),
                    reported: Boolean(question.reported)
                }))
            };
        });
    }

    function report(userId, id, index, ip) {
        return guarded(userId, id, (session) => {
            if (session.status !== "closed") return fail(409, "open");
            const target = session.questions[Number(index)];
            if (!target?.shownAt) return fail(404, "question");
            const reported = images.reportShownPhoto(target.token, { ip, categoryId: session.quizId });
            if (!reported.ok) return fail(reported.error === "rate" ? 429 : 400, reported.error || "report");
            target.reported = true;
            writeSession(session);
            return { ok: true };
        });
    }

    /** Au démarrage : rend les essais coupés par l’arrêt et range les vieilles sessions. */
    function recover() {
        fs.mkdirSync(testsDir(), { recursive: true });
        fs.mkdirSync(sessionsDir(), { recursive: true });
        rememberAllDiplomas();
        for (const name of fs.readdirSync(sessionsDir())) {
            const file = path.join(sessionsDir(), name);
            if (!name.endsWith(".json")) {
                if (name.endsWith(".tmp")) fs.rmSync(file, { force: true });
                continue;
            }
            const session = readJson(file, null);
            if (!session) continue;
            if (session.status === "active" || session.status === "pending") {
                refund(session, "server");
            } else if (now() - (session.closedAt || session.createdAt) > SESSION_KEEP_MS) {
                fs.rmSync(file, { force: true });
            }
        }
    }

    return { status, stamps, create, question, answer, imageFailed, abandon, result, report, recover };
}

function isTestQuizId(id) {
    return listQuizIds().includes(String(id || ""));
}

module.exports = {
    MIN_READY,
    TRANSFER_GRACE_MS,
    ABSENCE_MS,
    parisDay,
    createTestEngine,
    isTestQuizId
};
