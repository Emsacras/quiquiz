/**
 * Défi du jour contrôlé par le serveur.
 * Les mêmes 10 questions pour tous, un essai par jour de Paris, points inscrits au journal.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { config } = require("../config");
const { seededShuffle } = require("./seededShuffle");
const { loadQuizEntries } = require("./testStockCatalog");
const stock = require("./testStockService");
const ledger = require("./pointsLedger");
const { QUESTION_KINDS } = require("./testTiers");
const { parisDay, TRANSFER_GRACE_MS } = require("./testEngine");
const { getUser } = require("./userStore");
const { publicPseudo } = require("./leaderboard");

const QUESTION_COUNT = 10;
const MIN_READY = 10;
const TIME_MS = 20_000;
const POINTS_PER_ANSWER = 2;
const PERFECT_BONUS = 10;
const SPARES = 6;
const IMAGE_TIMEOUT_MS = 12_000;
const OVERTIME_MS = 15 * 60_000;
const KEEP_DAYS = 3;
const DAY_MS = 24 * 60 * 60_000;

function isDay(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function shiftDay(day, delta) {
    return new Date(Date.parse(`${day}T12:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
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

function collectLeaves(nodes, out = []) {
    for (const node of nodes || []) {
        if (node?.fichier && !node.aVenir) out.push(node);
        if (Array.isArray(node?.children)) collectLeaves(node.children, out);
    }
    return out;
}

function playableLeaves() {
    const catalog = readJson(path.join(config.publicRoot, "data", "catalog.json"), { domains: [] });
    return collectLeaves(catalog.domains)
        .map((leaf) => {
            const quizId = String(leaf.fichier).replace(/^data\//, "").replace(/\.json$/i, "");
            return { id: String(leaf.id || quizId), quizId, label: String(leaf.nom || leaf.categorie || quizId) };
        })
        .sort((a, b) => a.id.localeCompare(b.id, "en"));
}

function compareEntries(a, b) {
    if (b.score !== a.score) return b.score - a.score;
    if (a.totalMs !== b.totalMs) return a.totalMs - b.totalMs;
    return a.at - b.at;
}

function createDailyEngine({ now = () => Date.now(), images = stock } = {}) {
    const root = () => path.join(config.runtimeDataDir, "daily");
    const challengeFile = (day) => path.join(root(), "challenges", `${day}.json`);
    const attemptsDir = (day) => path.join(root(), "attempts", day);
    const boardFile = (day) => path.join(root(), `${day}.json`);
    const locks = new Map();
    const warming = new Map();
    const challenges = new Map();
    let preparing = null;
    let stockCheckedAt = 0;
    let cleanedDay = "";

    function serial(key, task) {
        const previous = locks.get(key) || Promise.resolve();
        const run = previous.catch(() => {}).then(task);
        locks.set(key, run);
        run.finally(() => {
            if (locks.get(key) === run) locks.delete(key);
        }).catch(() => {});
        return run;
    }

    /** Premier jour où ce serveur compte à l’heure de Paris. */
    function transitionDay() {
        const file = path.join(root(), "transition.json");
        const saved = readJson(file, null);
        if (isDay(saved?.day)) return saved.day;
        const day = parisDay(now());
        writeJson(file, { day, at: now() });
        return day;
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

    function buildQuestion(quiz, item) {
        const entry = quiz.entries.find((candidate) => candidate.entryKey === item.entryKey);
        if (!entry) throw new Error("entry");
        const photo = { quizId: quiz.quizId, entryKey: entry.entryKey, photoId: item.photoId };
        return {
            ...photo,
            answer: entry.reponse || entry.nomCommun,
            nomScientifique: entry.nomScientifique,
            explication: entry.explication,
            credit: images.creditForPhoto(photo),
            ...QUESTION_KINDS.qcm.build(entry, quiz)
        };
    }

    function readChallenge(day) {
        if (challenges.has(day)) return challenges.get(day);
        const saved = readJson(challengeFile(day), null);
        if (saved) challenges.set(day, saved);
        return saved;
    }

    function saveChallenge(challenge) {
        writeJson(challengeFile(challenge.day), challenge);
        challenges.set(challenge.day, challenge);
    }

    function drawChallenge(day, skip = new Set()) {
        const counts = images.readyCounts();
        const leaves = playableLeaves().filter(
            (leaf) => !skip.has(leaf.quizId) && (counts[leaf.quizId]?.ready || 0) >= MIN_READY
        );
        if (!leaves.length) return null;
        const leaf = leaves[crypto.randomInt(leaves.length)];
        const quiz = loadQuizEntries(leaf.quizId);
        const drawn = images.drawEntries(quiz.quizId, Math.min(counts[quiz.quizId].ready, QUESTION_COUNT + SPARES));
        if (!drawn.ok || drawn.items.length < QUESTION_COUNT) return null;
        const items = drawn.items.map((item) => buildQuestion(quiz, item));
        return {
            day,
            quizId: quiz.quizId,
            categoryId: quiz.catalogId || quiz.quizId,
            label: quiz.nom,
            kind: quiz.kind,
            createdAt: now(),
            checked: false,
            questions: items.slice(0, QUESTION_COUNT),
            spares: items.slice(QUESTION_COUNT)
        };
    }

    function challengeFor(day) {
        const existing = readChallenge(day);
        if (existing) return existing;
        if (stockCheckedAt && now() - stockCheckedAt < 60_000) return null;
        const challenge = drawChallenge(day);
        if (!challenge) {
            stockCheckedAt = now();
            return null;
        }
        stockCheckedAt = 0;
        saveChallenge(challenge);
        return challenge;
    }

    async function checkImages(challenge) {
        const usable = (question) => loadImage(images.tokenForPhoto(question));
        const loaded = await Promise.all(challenge.questions.map(usable));
        for (let i = 0; i < loaded.length; i += 1) {
            if (loaded[i]) continue;
            let replaced = false;
            while (challenge.spares.length && !replaced) {
                const spare = challenge.spares.shift();
                if (await usable(spare)) {
                    challenge.questions[i] = spare;
                    replaced = true;
                }
            }
            if (!replaced) return false;
        }
        challenge.checked = true;
        challenge.spares = [];
        saveChallenge(challenge);
        return true;
    }

    /** Vérifie les images une seule fois, avant le premier joueur. */
    function readyChallenge(day) {
        const challenge = challengeFor(day);
        if (!challenge || challenge.checked) return Promise.resolve(challenge);
        if (preparing?.day === day) return preparing.job;
        const job = (async () => {
            if (await checkImages(challenge)) return challenge;
            challenges.delete(day);
            const skip = new Set([challenge.quizId]);
            for (let i = 0; i < 2; i += 1) {
                const other = drawChallenge(day, skip);
                if (!other) break;
                skip.add(other.quizId);
                if (await checkImages(other)) return other;
            }
            return null;
        })().finally(() => {
            if (preparing?.job === job) preparing = null;
        });
        preparing = { day, job };
        return job;
    }

    function ownerKey({ userId, guestId }) {
        if (userId) {
            if (!/^[a-f0-9-]{8,64}$/i.test(userId)) throw new Error("user");
            return `u-${userId}`;
        }
        if (/^[a-f0-9]{32}$/.test(guestId || "")) return `g-${guestId}`;
        return "";
    }

    function attemptFile(day, owner) {
        return path.join(attemptsDir(day), `${owner}.json`);
    }

    function readAttempt(day, owner) {
        return owner ? readJson(attemptFile(day, owner), null) : null;
    }

    function writeAttempt(attempt) {
        writeJson(attemptFile(attempt.day, attempt.owner), attempt);
    }

    function scoreOf(attempt) {
        return attempt.answers.filter((answer) => answer.correct).length;
    }

    function totalMsOf(attempt) {
        return attempt.answers.reduce((sum, answer) => sum + (answer.shownAt && answer.endedAt ? answer.endedAt - answer.shownAt : 0), 0);
    }

    function pointsOf(attempt) {
        const score = scoreOf(attempt);
        return score * POINTS_PER_ANSWER + (score === QUESTION_COUNT ? PERFECT_BONUS : 0);
    }

    function loadBoard(day) {
        const data = readJson(boardFile(day), null);
        return data && Array.isArray(data.entries) ? data : { date: day, entries: [] };
    }

    /** Inscrit les points gagnés et met à jour le classement du jour. */
    function publish(attempt) {
        if (!attempt.userId) return;
        const at = now();
        attempt.answers.forEach((answer, index) => {
            if (!answer.correct) return;
            ledger.awardPoints({
                userId: attempt.userId,
                kind: "daily",
                key: `${attempt.day}:${index}`,
                points: POINTS_PER_ANSWER,
                day: attempt.day,
                at: answer.endedAt || at
            });
        });
        const score = scoreOf(attempt);
        if (score === QUESTION_COUNT) {
            ledger.awardPoints({
                userId: attempt.userId,
                kind: "daily",
                key: `${attempt.day}:perfect`,
                points: PERFECT_BONUS,
                day: attempt.day,
                at
            });
        }
        if (!attempt.index && attempt.status !== "closed") return;
        const user = getUser(attempt.userId);
        if (!user) return;
        const board = loadBoard(attempt.day);
        const previous = board.entries.find((entry) => entry.userId === user.id && entry.verified);
        const entry = {
            userId: user.id,
            score,
            total: QUESTION_COUNT,
            totalMs: totalMsOf(attempt),
            at: previous?.at || at,
            categoryId: attempt.categoryId,
            verified: true
        };
        board.entries = [...board.entries.filter((item) => item !== previous), entry];
        writeJson(boardFile(attempt.day), { date: attempt.day, entries: board.entries });
    }

    function close(attempt, reason) {
        if (attempt.status !== "active") return;
        const at = now();
        for (const answer of attempt.answers) {
            if (!answer.endedAt) {
                answer.endedAt = answer.shownAt ? Math.min(at, answer.deadline) : at;
                answer.correct = false;
            }
        }
        attempt.status = "closed";
        attempt.closedAt = at;
        attempt.closeReason = reason;
        if (attempt.userId) {
            try {
                const shown = attempt.answers.filter((answer) => answer.shownAt && answer.correct && images.readToken(answer.token));
                if (shown.length) images.markAnsweredBatch(shown.map((answer) => ({ token: answer.token, correct: true })));
            } catch (error) {
                console.error("daily photos", error.message);
            }
        }
        writeAttempt(attempt);
        publish(attempt);
    }

    function endQuestion(attempt, value) {
        const challenge = readChallenge(attempt.day);
        const question = challenge.questions[attempt.index];
        const answer = attempt.answers[attempt.index];
        answer.given = typeof value === "string" && question.choices.includes(value) ? value : null;
        answer.correct = answer.given !== null && QUESTION_KINDS.qcm.grade(question, answer.given);
        answer.endedAt = Math.min(now(), answer.deadline);
        attempt.index += 1;
        attempt.touchedAt = now();
        if (attempt.index >= QUESTION_COUNT) {
            close(attempt, "done");
            return;
        }
        writeAttempt(attempt);
        publish(attempt);
    }

    function settle(attempt) {
        if (!attempt || attempt.status !== "active") return attempt;
        const at = now();
        const current = attempt.answers[attempt.index];
        if (current.shownAt && at > current.deadline + TRANSFER_GRACE_MS) {
            endQuestion(attempt, null);
            if (attempt.status !== "active") return attempt;
        }
        if (attempt.day !== parisDay(at) && at - attempt.touchedAt > OVERTIME_MS) close(attempt, "expired");
        return attempt;
    }

    /** Essai du jour, ou celui de la veille encore en cours juste après minuit. */
    function currentAttempt(owner) {
        if (!owner) return null;
        const today = parisDay(now());
        const attempt = settle(readAttempt(today, owner));
        if (attempt) return attempt;
        const yesterday = settle(readAttempt(shiftDay(today, -1), owner));
        if (yesterday && (yesterday.status === "active" || now() - (yesterday.closedAt || 0) < OVERTIME_MS)) {
            if (yesterday.status === "active" || yesterday.closeReason !== "expired") return yesterday;
        }
        return null;
    }

    function todayAttempt(owner) {
        return settle(readAttempt(parisDay(now()), owner));
    }

    /** Rattache l’essai invité de ce navigateur au compte, une seule fois. */
    function claim(userId, guestId) {
        if (!userId || !/^[a-f0-9]{32}$/.test(guestId || "")) return false;
        const today = parisDay(now());
        const guestOwner = ownerKey({ guestId });
        const userOwner = ownerKey({ userId });
        const guest = settle(readAttempt(today, guestOwner));
        if (!guest || guest.claimedBy) return false;
        guest.claimedBy = userId;
        writeAttempt(guest);
        if (readAttempt(today, userOwner)) return false;
        const moved = { ...guest, owner: userOwner, userId, claimedAt: now() };
        delete moved.claimedBy;
        writeAttempt(moved);
        publish(moved);
        return true;
    }

    function summary(attempt) {
        return {
            id: attempt.id,
            date: attempt.day,
            categoryId: attempt.categoryId,
            quizId: attempt.quizId,
            label: attempt.label,
            status: attempt.status,
            reason: attempt.closeReason || "",
            index: attempt.index,
            score: scoreOf(attempt),
            total: QUESTION_COUNT,
            totalMs: totalMsOf(attempt),
            guest: !attempt.userId,
            points: attempt.userId ? pointsOf(attempt) : 0,
            pointsPossible: pointsOf(attempt),
            claimed: Boolean(attempt.claimedAt)
        };
    }

    function meta(day) {
        const challenge = challengeFor(day);
        if (challenge) {
            return {
                date: day,
                mode: "server",
                categoryId: challenge.categoryId,
                quizId: challenge.quizId,
                label: challenge.label,
                questionCount: QUESTION_COUNT,
                timeMs: TIME_MS,
                pointsPerAnswer: POINTS_PER_ANSWER,
                perfectBonus: PERFECT_BONUS
            };
        }
        const leaf = seededShuffle(playableLeaves(), `daily-cat:${day}`)[0];
        if (!leaf) return null;
        return {
            date: day,
            mode: "practice",
            categoryId: leaf.id,
            quizId: leaf.quizId,
            label: leaf.label,
            questionCount: QUESTION_COUNT
        };
    }

    function cleanup() {
        const today = parisDay(now());
        if (cleanedDay === today) return;
        cleanedDay = today;
        const limit = shiftDay(today, -KEEP_DAYS);
        for (const folder of ["challenges", "attempts"]) {
            const dir = path.join(root(), folder);
            if (!fs.existsSync(dir)) continue;
            for (const name of fs.readdirSync(dir)) {
                const day = name.slice(0, 10);
                if (isDay(day) && day < limit) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
            }
        }
        for (const day of challenges.keys()) if (day < limit) challenges.delete(day);
    }

    function today(who) {
        cleanup();
        const day = parisDay(now());
        const daily = meta(day);
        if (!daily) return fail(400, "empty");
        const attempt = todayAttempt(ownerKey(who));
        return {
            ok: true,
            daily,
            mine: attempt ? summary(attempt) : null,
            signedIn: Boolean(who.userId),
            transitionDay: transitionDay()
        };
    }

    function start(who) {
        const owner = ownerKey(who);
        if (!owner) return Promise.resolve(fail(400, "owner"));
        return serial(owner, async () => {
            const day = parisDay(now());
            const existing = todayAttempt(owner);
            if (existing?.status === "active") return { ok: true, ...summary(existing) };
            if (existing) return fail(409, "used", { mine: summary(existing) });
            if (!challengeFor(day)) return fail(423, "stock");
            const challenge = await readyChallenge(day);
            if (!challenge) return fail(503, "images");
            const at = now();
            const attempt = {
                id: crypto.randomUUID(),
                owner,
                userId: who.userId || "",
                day,
                quizId: challenge.quizId,
                categoryId: challenge.categoryId,
                label: challenge.label,
                status: "active",
                startedAt: at,
                touchedAt: at,
                index: 0,
                answers: challenge.questions.map(() => ({ token: "", shownAt: 0, deadline: 0, endedAt: 0, given: null, correct: false }))
            };
            writeAttempt(attempt);
            return { ok: true, ...summary(attempt) };
        });
    }

    function tokenOf(attempt, index) {
        const answer = attempt.answers[index];
        if (!answer.token || !images.readToken(answer.token)) {
            answer.token = images.tokenForPhoto(readChallenge(attempt.day).questions[index]);
            writeAttempt(attempt);
        }
        return answer.token;
    }

    function correction(attempt, index) {
        const challenge = readChallenge(attempt.day);
        const question = challenge.questions[index];
        const answer = attempt.answers[index];
        return {
            index,
            answer: question.answer,
            nomScientifique: question.nomScientifique,
            explication: question.explication,
            given: answer.given,
            correct: answer.correct,
            shown: Boolean(answer.shownAt),
            imageUrl: answer.shownAt ? `/api/test-images/${tokenOf(attempt, index)}` : "",
            credit: answer.shownAt ? question.credit || null : null,
            reportable: Boolean(answer.shownAt && challenge.kind !== "map"),
            reported: Boolean(answer.reported)
        };
    }

    function withAttempt(who, task) {
        const owner = ownerKey(who);
        if (!owner) return Promise.resolve(fail(404, "attempt"));
        return serial(owner, async () => {
            const attempt = currentAttempt(owner);
            if (!attempt || attempt.claimedBy) return fail(404, "attempt");
            return task(attempt);
        });
    }

    function question(who) {
        return withAttempt(who, async (attempt) => {
            if (attempt.status !== "active") return { ok: true, ...summary(attempt) };
            const index = attempt.index;
            const answer = attempt.answers[index];
            const token = tokenOf(attempt, index);
            if (!answer.shownAt) {
                if (!(await loadImage(token))) return fail(503, "images");
                const at = now();
                answer.shownAt = at;
                answer.deadline = at + TIME_MS;
                attempt.touchedAt = at;
                writeAttempt(attempt);
                if (index + 1 < QUESTION_COUNT) void loadImage(tokenOf(attempt, index + 1));
            }
            const current = readChallenge(attempt.day).questions[index];
            return {
                ok: true,
                ...summary(attempt),
                kind: "qcm",
                imageUrl: `/api/test-images/${token}`,
                deadline: answer.deadline,
                serverNow: now(),
                timeMs: TIME_MS,
                ...QUESTION_KINDS.qcm.view(current)
            };
        });
    }

    function answer(who, rawIndex, value) {
        return withAttempt(who, (attempt) => {
            const index = Number(rawIndex);
            const replay = Number.isInteger(index) && index === attempt.index - 1 && attempt.answers[index]?.shownAt;
            if (!replay) {
                if (attempt.status !== "active") return fail(409, "closed");
                if (index !== attempt.index || !attempt.answers[index].shownAt) return fail(409, "stale");
                endQuestion(attempt, value);
            }
            return { ok: true, ...summary(attempt), correction: correction(attempt, index) };
        });
    }

    function abandon(who) {
        return withAttempt(who, (attempt) => {
            close(attempt, "abandoned");
            return { ok: true, ...summary(attempt) };
        });
    }

    function result(who) {
        return withAttempt(who, (attempt) => {
            if (attempt.status !== "closed") return fail(409, "open");
            const board = leaderboard(attempt.day, 15, attempt.userId);
            const rank = attempt.userId ? rankOf(attempt.day, attempt.userId) : null;
            return {
                ok: true,
                ...summary(attempt),
                rank,
                ranked: Boolean(attempt.userId && publicPseudo(attempt.userId)),
                leaderboard: board,
                corrections: attempt.answers
                    .map((item, index) => (item.shownAt ? correction(attempt, index) : null))
                    .filter(Boolean)
            };
        });
    }

    function report(who, rawIndex, ip) {
        return withAttempt(who, (attempt) => {
            const index = Number(rawIndex);
            const item = Number.isInteger(index) ? attempt.answers[index] : null;
            if (!item?.shownAt || !item.endedAt) return fail(404, "question");
            const reported = images.reportShownPhoto(tokenOf(attempt, index), { ip, categoryId: attempt.quizId });
            if (!reported.ok) return fail(reported.error === "rate" ? 429 : 400, reported.error || "report");
            item.reported = true;
            writeAttempt(attempt);
            return { ok: true };
        });
    }

    function verifiedEntries(day) {
        return loadBoard(day).entries.filter((entry) => entry.verified && publicPseudo(entry.userId)).sort(compareEntries);
    }

    function ranked(day) {
        const entries = verifiedEntries(day);
        let rank = 0;
        return entries.map((entry, index) => {
            const previous = entries[index - 1];
            if (!previous || previous.score !== entry.score || previous.totalMs !== entry.totalMs) rank = index + 1;
            return { entry, rank };
        });
    }

    function rankOf(day, userId) {
        return ranked(day).find(({ entry }) => entry.userId === userId)?.rank || null;
    }

    function leaderboard(rawDay, limit = 50, viewerId = "") {
        const today = parisDay(now());
        const day = isDay(rawDay) && rawDay <= today ? rawDay : today;
        const info = day === today ? meta(day) : readChallenge(day);
        const entries = ranked(day).slice(0, Math.max(1, Math.min(100, Number(limit) || 50)));
        return {
            ok: true,
            date: day,
            categoryId: info?.categoryId || null,
            label: info?.label || null,
            entries: entries.map(({ entry, rank }) => ({
                rank,
                displayName: publicPseudo(entry.userId),
                me: Boolean(viewerId) && entry.userId === viewerId,
                score: entry.score,
                total: entry.total,
                totalMs: entry.totalMs,
                at: entry.at
            }))
        };
    }

    function recover() {
        fs.mkdirSync(path.join(root(), "challenges"), { recursive: true });
        fs.mkdirSync(path.join(root(), "attempts"), { recursive: true });
        transitionDay();
        cleanup();
    }

    return { today, start, question, answer, abandon, result, report, claim, leaderboard, recover, transitionDay };
}

module.exports = {
    createDailyEngine,
    shiftDay,
    QUESTION_COUNT,
    MIN_READY,
    TIME_MS,
    POINTS_PER_ANSWER,
    PERFECT_BONUS
};
