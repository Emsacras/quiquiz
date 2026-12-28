/**
 * Réserve photo des tests et du défi du jour.
 * Métadonnées sur disque, images récupérées à la demande dans un cache borné.
 * Clé : quiz + entrée. Une feuille ne sert jamais pour l'arbre.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { config } = require("../config");
const { fetchAllowlisted } = require("./safeImageFetch");
const { loadQuizEntries, listQuizIds, readyThreshold, isSingletonKind, mediaKindForQuizId } = require("./testStockCatalog");
const { collectEntryPhotos, TARGET, SEARCH_VERSION, photoSearchReady, storedTitleAccepted, recheckSpeciesPhotos } = require("./testPhotoSearch");
const { isThemedKind } = require("./photoCatalog");
const { normalizeFileTitle, isFlagTitle, isAudioTitle, kindAcceptsTitle } = require("./testPhotoFilter");
const { outlineFile, isEntryOutline, serveOutline } = require("./testOutline");

const CACHE_MAX_BYTES = Number(process.env.TEST_STOCK_CACHE_BYTES) || 400 * 1024 * 1024;
const TOKEN_TTL_MS = 6 * 60 * 60 * 1000;
const RETIRED_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const sharp = require("sharp");

const tokens = new Map();

function tokensFile() {
    return path.join(stockRoot(), "tokens.json");
}

function loadTokens() {
    const data = readJson(tokensFile(), {});
    const now = Date.now();
    tokens.clear();
    for (const [key, row] of Object.entries(data || {})) {
        if (row && row.exp > now) tokens.set(key, row);
    }
}

function saveTokens() {
    const out = {};
    const now = Date.now();
    for (const [key, row] of tokens) {
        if (row.exp > now) out[key] = row;
    }
    writeJsonAtomic(tokensFile(), out);
}

loadTokens();

function runtimeDir() {
    return config.runtimeDataDir;
}

function stockRoot() {
    return path.join(runtimeDir(), "test-stock");
}

function quizFile(quizId) {
    return path.join(stockRoot(), "quizzes", `${safeId(quizId)}.json`);
}

function indexFile() {
    return path.join(stockRoot(), "index.json");
}

function cacheRoot() {
    return path.join(stockRoot(), "cache");
}

function safeId(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80);
}

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return fallback;
    }
}

function writeJsonAtomic(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
}

function photoIdFor(quizId, entryKey, title) {
    return crypto.createHash("sha256").update(`${quizId}\n${entryKey}\n${normalizeFileTitle(title)}`).digest("hex").slice(0, 24);
}

function blacklistTitles() {
    const data = readJson(path.join(runtimeDir(), "quiz-blacklist.json"), []);
    const set = new Set();
    for (const entry of Array.isArray(data) ? data : []) {
        const title = typeof entry === "string" ? entry : entry?.title;
        const clean = normalizeFileTitle(title);
        if (clean) set.add(clean);
    }
    return set;
}

function reportedTitles() {
    const data = readJson(path.join(runtimeDir(), "quiz-reports.json"), { items: [] });
    const set = new Set();
    for (const item of data.items || []) {
        const clean = normalizeFileTitle(item?.title);
        if (clean) set.add(clean);
    }
    return set;
}

function readQuizStock(quizId) {
    const data = readJson(quizFile(quizId), null);
    if (!data || data.quizId !== quizId || !data.entries || typeof data.entries !== "object") return null;
    return data;
}

function isFixedOutline(quizId) {
    return mediaKindForQuizId(quizId) === "map";
}

/** Entrée construite avec l'ancienne recherche. */
function isLegacyEntry(entry, kind) {
    return Boolean(entry) && !isSingletonKind(kind) && !(Number(entry.searchVersion) >= SEARCH_VERSION);
}

function usablePhotos(entry, kind, blocked, reported, catalogEntry = null) {
    const photos = Array.isArray(entry?.photos) ? entry.photos : [];
    const legacy = isLegacyEntry(entry, kind);
    // Les anciennes photos à thème attendent une reconstruction.
    if (legacy && isThemedKind(kind)) return [];
    if (kind === "map") {
        return photos
            .filter((photo) => kindAcceptsTitle(kind, photo?.title) && Boolean(outlineFile(photo.url)))
            .filter((photo) => !catalogEntry || isEntryOutline(catalogEntry, photo))
            .slice(0, 1);
    }
    const kept = photos.filter((photo) => {
        const title = normalizeFileTitle(photo?.title);
        if (!title || photo.rejected) return false;
        if (blocked.has(title) || reported.has(title)) return false;
        if (kind === "flag") return isFlagTitle(title) && Boolean(photo.url);
        if (!kindAcceptsTitle(kind, title)) return false;
        if (legacy && !storedTitleAccepted(kind, title)) return false;
        return Boolean(photo.url || photo.title);
    });
    return isSingletonKind(kind) ? kept.slice(0, 1) : kept;
}

function drawPool(entry, kind, blocked, reported, catalogEntry = null) {
    const usable = usablePhotos(entry, kind, blocked, reported, catalogEntry);
    const validated = usable.filter((photo) => photo.validated);
    if (!isSingletonKind(kind) && validated.length >= 10) return validated;
    return usable;
}

function isEntryReady(entry, kind, blocked, reported, catalogEntry = null) {
    return drawPool(entry, kind, blocked, reported, catalogEntry).length >= readyThreshold(kind);
}

function readyCounts() {
    const blocked = blacklistTitles();
    const reported = reportedTitles();
    const quizzes = {};
    for (const quizId of listQuizIds()) {
        const quizMeta = loadQuizEntries(quizId);
        const stored = readQuizStock(quizId);
        const kind = quizMeta?.kind || "species";
        let ready = 0;
        const total = quizMeta?.entries.length || 0;
        if (stored) {
            for (const entry of quizMeta.entries) {
                if (isEntryReady(stored.entries[entry.entryKey], kind, blocked, reported, entry)) ready += 1;
            }
        }
        quizzes[quizId] = {
            quizId,
            kind,
            total,
            ready,
            threshold: readyThreshold(kind),
            openForTests: ready >= 30,
            openForDaily: ready >= 10
        };
    }
    return quizzes;
}

/** Entrées prêtes d’un seul quiz, sans relire tout le stock. */
function readyCountFor(quizId) {
    const quiz = loadQuizEntries(quizId);
    if (!quiz) return 0;
    const stored = readQuizStock(quiz.quizId);
    if (!stored) return 0;
    const blocked = blacklistTitles();
    const reported = reportedTitles();
    return quiz.entries.filter((entry) => isEntryReady(stored.entries[entry.entryKey], quiz.kind, blocked, reported, entry)).length;
}

function rebuildIndex() {
    const quizzes = readyCounts();
    writeJsonAtomic(indexFile(), { savedAt: Date.now(), quizzes });
    return quizzes;
}

function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function issueToken(payload) {
    const token = crypto.randomBytes(18).toString("base64url");
    tokens.set(token, { ...payload, exp: Date.now() + TOKEN_TTL_MS });
    if (tokens.size > 8000) {
        const now = Date.now();
        for (const [key, value] of tokens) {
            if (value.exp < now) tokens.delete(key);
        }
    }
    saveTokens();
    return token;
}

function readToken(token) {
    const key = String(token || "");
    if (!/^[A-Za-z0-9_-]{16,40}$/.test(key)) return null;
    const row = tokens.get(key);
    if (!row || row.exp < Date.now()) {
        tokens.delete(key);
        return null;
    }
    return row;
}

function findPhoto(quizId, entryKey, photoId) {
    const stored = readQuizStock(quizId);
    const entry = stored?.entries?.[entryKey];
    if (!entry) return null;
    const photo = (entry.photos || []).find((item) => item.id === photoId);
    if (photo) return photo;
    const old = (entry.retired || []).find((item) => item.id === photoId);
    return old && Date.now() - (Number(old.retiredAt) || 0) < RETIRED_TTL_MS ? old : null;
}

/**
 * Tire N entrées prêtes, une photo chacune.
 * Ne renvoie ni le nom ni la réponse.
 */
function drawEntries(quizId, count) {
    const quiz = loadQuizEntries(quizId);
    if (!quiz) return { ok: false, error: "quiz" };
    const stored = readQuizStock(quiz.quizId);
    if (!stored) return { ok: false, error: "stock" };
    const blocked = blacklistTitles();
    const reported = reportedTitles();
    const ready = quiz.entries.filter((entry) => isEntryReady(stored.entries[entry.entryKey], quiz.kind, blocked, reported, entry));
    const need = Math.max(0, Number(count) || 0);
    if (ready.length < need) return { ok: false, error: "short", ready: ready.length };
    const picked = shuffle(ready).slice(0, need);
    const items = [];
    for (const entry of picked) {
        const pool = drawPool(stored.entries[entry.entryKey], quiz.kind, blocked, reported, entry);
        const photo = shuffle(pool)[0];
        const token = issueToken({
            quizId: quiz.quizId,
            entryKey: entry.entryKey,
            photoId: photo.id
        });
        items.push({
            quizId: quiz.quizId,
            entryKey: entry.entryKey,
            photoId: photo.id,
            token,
            imageUrl: `/api/test-images/${token}`
        });
    }
    return { ok: true, items };
}

/** Nouvelle adresse neutre pour une photo déjà tirée. */
function tokenForPhoto({ quizId, entryKey, photoId }) {
    return issueToken({ quizId, entryKey, photoId });
}

function creditForToken(token) {
    const row = readToken(token);
    if (!row) return null;
    if (!row.answered) return null;
    return creditForPhoto(row);
}

/** Crédit d’une photo. À n’envoyer qu’après la réponse. */
function creditForPhoto({ quizId, entryKey, photoId }) {
    const photo = findPhoto(quizId, entryKey, photoId);
    if (!photo) return null;
    const credit = {
        artist: photo.artist || "",
        license: photo.license || "",
        licenseUrl: photo.licenseUrl || "",
        commonsPage: photo.commonsPage || ""
    };
    if (photo.creditLabel) credit.label = photo.creditLabel;
    return credit;
}

function markAnswered(token, { correct = false } = {}) {
    const row = readToken(token);
    if (!row) return { ok: false, error: "token" };
    row.answered = true;
    tokens.set(String(token), row);
    saveTokens();
    if (correct && !isFixedOutline(row.quizId)) validateShownPhoto(row.quizId, row.entryKey, row.photoId);
    return { ok: true };
}

/** Fin de test : ouvre les crédits et valide les photos réussies en une seule écriture. */
function markAnsweredBatch(items) {
    const stocks = new Map();
    const changed = new Set();
    for (const { token, correct } of items || []) {
        const row = readToken(token);
        if (!row) continue;
        row.answered = true;
        if (!correct || isFixedOutline(row.quizId)) continue;
        if (!stocks.has(row.quizId)) stocks.set(row.quizId, readQuizStock(row.quizId));
        const entry = stocks.get(row.quizId)?.entries?.[row.entryKey];
        const photo = (entry?.photos || []).find((item) => item.id === row.photoId);
        if (!photo) continue;
        photo.validated = true;
        photo.validatedAt = Date.now();
        changed.add(row.quizId);
    }
    saveTokens();
    for (const quizId of changed) {
        const stored = stocks.get(quizId);
        stored.savedAt = Date.now();
        writeJsonAtomic(quizFile(quizId), stored);
    }
    if (changed.size) rebuildIndex();
}

function validateShownPhoto(quizId, entryKey, photoId) {
    if (isFixedOutline(quizId)) return { ok: true, skipped: true };
    const stored = readQuizStock(quizId);
    const entry = stored?.entries?.[entryKey];
    if (!entry) return { ok: false, error: "missing" };
    const photo = (entry.photos || []).find((item) => item.id === photoId);
    if (!photo) return { ok: false, error: "photo" };
    photo.validated = true;
    photo.validatedAt = Date.now();
    stored.savedAt = Date.now();
    writeJsonAtomic(quizFile(quizId), stored);
    rebuildIndex();
    return { ok: true };
}

function reportShownPhoto(token, { ip = "", categoryId = "" } = {}) {
    const row = readToken(token);
    if (!row) return { ok: false, error: "token" };
    const photo = findPhoto(row.quizId, row.entryKey, row.photoId);
    if (!photo) return { ok: false, error: "photo" };
    if (isFixedOutline(row.quizId)) return { ok: false, error: "fixed" };
    const { addReport } = require("./quizPoolService");
    const reported = addReport({
        name: `${row.quizId}::${row.entryKey}`,
        title: photo.title,
        url: photo.url,
        categoryId: categoryId || row.quizId,
        ip
    });
    if (!reported.ok) return reported;
    return { ok: true, duplicate: Boolean(reported.duplicate), title: photo.title, quizId: row.quizId, entryKey: row.entryKey };
}

function cachePath(photoId, ext = "jpg") {
    const id = String(photoId || "");
    if (!/^[a-f0-9]{16,40}$/.test(id)) return "";
    const suffix = ext === "aud" ? "aud" : "jpg";
    return path.join(cacheRoot(), id.slice(0, 2), `${id}.${suffix}`);
}

function localPublicFile(url) {
    const value = String(url || "");
    if (!value.startsWith("/assets/") || value.includes("..")) return "";
    const abs = path.normalize(path.join(config.publicRoot, value.replace(/^\//, "")));
    const root = path.normalize(config.publicRoot + path.sep);
    if (!abs.startsWith(root) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return "";
    return abs;
}

function audioContentType(buffer, title = "") {
    if (!Buffer.isBuffer(buffer) || buffer.length < 4) return "";
    if (buffer.slice(0, 4).toString("ascii") === "OggS") return "audio/ogg";
    if (buffer.slice(0, 3).toString("ascii") === "ID3") return "audio/mpeg";
    if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return "audio/mpeg";
    if (buffer.slice(0, 4).toString("ascii") === "RIFF") return "audio/wav";
    if (buffer.slice(0, 4).toString("ascii") === "fLaC") return "audio/flac";
    if (/\.mp3$/i.test(title)) return "audio/mpeg";
    if (/\.wav$/i.test(title)) return "audio/wav";
    if (/\.flac$/i.test(title)) return "audio/flac";
    if (/\.(ogg|oga|opus)$/i.test(title)) return "audio/ogg";
    return "application/octet-stream";
}

function isAudioPhoto(photo) {
    return isAudioTitle(photo?.title) || /\.(ogg|oga|opus|mp3|wav|flac|webm|m4a)(\?|$)/i.test(String(photo?.url || ""));
}

function mediaCandidates(photo, { preferThumb = false } = {}) {
    const urls = [];
    const add = (value) => {
        const url = String(value || "").trim();
        if (url && !urls.includes(url)) urls.push(url);
    };
    if (preferThumb) {
        add(photo.thumbUrl);
        add(photo.url);
    } else {
        add(photo.url);
        add(photo.thumbUrl);
    }
    return urls;
}

async function readMediaBytes(photo) {
    const local = localPublicFile(photo.url) || localPublicFile(photo.thumbUrl);
    if (local) return fs.readFileSync(local);
    const audio = isAudioPhoto(photo);
    // Les originaux Commons dépassent souvent 12 Mo ou 16 Mpx : la vignette ~1400 px passe.
    const preferThumb = !audio;
    const accept = audio ? "audio/*,application/ogg,*/*" : "image/jpeg,image/png,image/svg+xml";
    let lastError = null;
    for (const source of mediaCandidates(photo, { preferThumb })) {
        try {
            return (await fetchAllowlisted(source, { accept })).body;
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError || new Error("media");
}

async function encodeRasterPhoto(photo) {
    const local = localPublicFile(photo.url) || localPublicFile(photo.thumbUrl);
    if (local) return reencodeNeutral(fs.readFileSync(local), photo.id);
    const accept = "image/jpeg,image/png,image/svg+xml";
    let lastError = null;
    for (const source of mediaCandidates(photo, { preferThumb: true })) {
        try {
            const body = (await fetchAllowlisted(source, { accept })).body;
            return await reencodeNeutral(body, photo.id);
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError || new Error("media");
}

function cacheSizeBytes() {
    const root = cacheRoot();
    let total = 0;
    const walk = (dir) => {
        let names = [];
        try {
            names = fs.readdirSync(dir);
        } catch {
            return;
        }
        for (const name of names) {
            const abs = path.join(dir, name);
            let stat;
            try {
                stat = fs.statSync(abs);
            } catch {
                continue;
            }
            if (stat.isDirectory()) walk(abs);
            else total += stat.size;
        }
    };
    walk(root);
    return total;
}

function evictCacheIfNeeded() {
    const root = cacheRoot();
    const files = [];
    const walk = (dir) => {
        let names = [];
        try {
            names = fs.readdirSync(dir);
        } catch {
            return;
        }
        for (const name of names) {
            const abs = path.join(dir, name);
            let stat;
            try {
                stat = fs.statSync(abs);
            } catch {
                continue;
            }
            if (stat.isDirectory()) walk(abs);
            else files.push({ abs, size: stat.size, atime: stat.atimeMs || stat.mtimeMs });
        }
    };
    walk(root);
    let total = files.reduce((sum, file) => sum + file.size, 0);
    if (total <= CACHE_MAX_BYTES) return total;
    files.sort((a, b) => a.atime - b.atime);
    for (const file of files) {
        if (total <= CACHE_MAX_BYTES) break;
        try {
            fs.unlinkSync(file.abs);
            total -= file.size;
        } catch {
            /* ignore */
        }
    }
    return total;
}

async function reencodeNeutral(buffer, photoId) {
    const hash = parseInt(String(photoId).slice(0, 8), 16) || 1;
    const inset = 1 + (hash % 3);
    const image = sharp(buffer, { failOn: "error", animated: false, pages: 1, limitInputPixels: 16_000_000 }).rotate();
    const meta = await image.metadata();
    const width = Number(meta.width) || 0;
    const height = Number(meta.height) || 0;
    let pipeline = sharp(buffer, { failOn: "error", animated: false, pages: 1, limitInputPixels: 16_000_000 }).rotate();
    if (width > 40 && height > 40) {
        pipeline = pipeline.extract({
            left: inset,
            top: inset,
            width: Math.max(1, width - inset * 2),
            height: Math.max(1, height - inset * 2)
        });
    }
    const out = await pipeline
        .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: false })
        .toBuffer();
    return out;
}

async function servePhoto(token) {
    const row = readToken(token);
    if (!row) return { ok: false, status: 404 };
    const photo = findPhoto(row.quizId, row.entryKey, row.photoId);
    if (!photo) return { ok: false, status: 404 };
    if (isFixedOutline(row.quizId)) {
        const entry = loadQuizEntries(row.quizId)?.entries.find((item) => item.entryKey === row.entryKey);
        const svg = entry ? await serveOutline(entry, photo) : null;
        if (!svg) return { ok: false, status: 404 };
        return { ok: true, buffer: svg, contentType: "image/svg+xml" };
    }
    if (isAudioPhoto(photo)) {
        const abs = cachePath(photo.id, "aud");
        if (abs && fs.existsSync(abs)) {
            fs.utimesSync(abs, new Date(), new Date());
            const buffer = fs.readFileSync(abs);
            return { ok: true, buffer, contentType: audioContentType(buffer, photo.title) };
        }
        let body;
        try {
            body = await readMediaBytes(photo);
        } catch {
            return { ok: false, status: 502 };
        }
        const contentType = audioContentType(body, photo.title);
        if (!contentType.startsWith("audio/") && contentType !== "application/ogg") return { ok: false, status: 502 };
        if (abs) {
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            const tmp = `${abs}.${process.pid}.tmp`;
            fs.writeFileSync(tmp, body);
            fs.renameSync(tmp, abs);
            evictCacheIfNeeded();
        }
        return { ok: true, buffer: body, contentType };
    }
    const abs = cachePath(photo.id);
    if (abs && fs.existsSync(abs)) {
        fs.utimesSync(abs, new Date(), new Date());
        return { ok: true, buffer: fs.readFileSync(abs), contentType: "image/jpeg" };
    }
    let encoded;
    try {
        encoded = await encodeRasterPhoto(photo);
    } catch {
        return { ok: false, status: 502 };
    }
    if (abs) {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const tmp = `${abs}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, encoded);
        fs.renameSync(tmp, abs);
        evictCacheIfNeeded();
    }
    return { ok: true, buffer: encoded, contentType: "image/jpeg" };
}

function photosFromCollect(quizId, entryKey, items, kind) {
    return (items || []).map((item) => ({
        id: photoIdFor(quizId, entryKey, item.title),
        title: normalizeFileTitle(item.title),
        url: item.url,
        thumbUrl: item.thumbUrl || item.url,
        artist: item.artist || "",
        license: item.license || "",
        licenseUrl: item.licenseUrl || "",
        commonsPage: item.commonsPage || "",
        ...(item.creditLabel ? { creditLabel: item.creditLabel } : {}),
        validated: false,
        singleton: isSingletonKind(kind)
    }));
}

function mergePhotoLists(previous, incoming) {
    const byTitle = new Map();
    for (const photo of previous || []) {
        if (photo?.title) byTitle.set(normalizeFileTitle(photo.title), photo);
    }
    for (const photo of incoming || []) {
        const title = normalizeFileTitle(photo.title);
        const old = byTitle.get(title);
        if (old) {
            byTitle.set(title, { ...photo, validated: Boolean(old.validated), validatedAt: old.validatedAt || 0, rejected: Boolean(old.rejected) });
        } else {
            byTitle.set(title, photo);
        }
    }
    return [...byTitle.values()];
}

async function buildQuizStock(quizId, { extend = true, legacyOnly = false } = {}) {
    const quiz = loadQuizEntries(quizId);
    if (!quiz) throw new Error(`quiz ${quizId}`);
    if (quiz.kind === "map") {
        const entries = {};
        for (const entry of quiz.entries) {
            const collected = await collectEntryPhotos(entry, { wide: true, cap: 1 });
            entries[entry.entryKey] = {
                entryKey: entry.entryKey,
                photos: photosFromCollect(quiz.quizId, entry.entryKey, collected.wide.slice(0, 1), quiz.kind)
            };
        }
        const fixed = { quizId: quiz.quizId, kind: quiz.kind, savedAt: Date.now(), entries };
        writeJsonAtomic(quizFile(quiz.quizId), fixed);
        rebuildIndex();
        return fixed;
    }
    const previous = readQuizStock(quiz.quizId) || { quizId: quiz.quizId, kind: quiz.kind, entries: {} };
    const next = {
        quizId: quiz.quizId,
        kind: quiz.kind,
        savedAt: Date.now(),
        entries: { ...previous.entries }
    };
    await photoSearchReady;
    const blocked = blacklistTitles();
    for (const entry of quiz.entries) {
        const current = next.entries[entry.entryKey];
        const legacy = isLegacyEntry(current, quiz.kind);
        if (legacyOnly && !legacy && !current?.incomplete) continue;
        const usable = usablePhotos(current, quiz.kind, blocked, reportedTitles());
        if (!legacy && extend && usable.length >= Math.max(readyThreshold(quiz.kind), isSingletonKind(quiz.kind) ? 1 : TARGET)) {
            continue;
        }
        const cap = isSingletonKind(quiz.kind) ? 1 : TARGET;
        let kept = current?.photos || [];
        if (legacy) {
            kept = quiz.kind === "species" ? await recheckSpeciesPhotos(entry, kept) : [];
        }
        const seed = legacy && quiz.kind === "species" ? usablePhotos({ photos: kept, searchVersion: SEARCH_VERSION }, quiz.kind, blocked, reportedTitles()) : [];
        const collected = seed.length >= cap
            ? { wide: [], incomplete: false }
            : await collectEntryPhotos(entry, { wide: true, cap, seed });
        const incoming = photosFromCollect(quiz.quizId, entry.entryKey, collected.wide, quiz.kind);
        const merged = mergePhotoLists(kept, incoming);
        if (legacy) {
            // Une photo retrouvée par la nouvelle recherche garde sa validation.
            const before = new Map((current.photos || []).map((photo) => [normalizeFileTitle(photo?.title), photo]));
            for (const photo of merged) {
                const old = before.get(normalizeFileTitle(photo.title));
                if (old && !photo.validated && old.validated) {
                    photo.validated = true;
                    photo.validatedAt = old.validatedAt || 0;
                }
                if (old?.rejected) photo.rejected = true;
            }
        }
        // Les photos retirées restent lisibles pour un test ou un défi déjà tiré.
        const mergedIds = new Set(merged.map((photo) => photo.id));
        const now = Date.now();
        const retired = [
            ...(current?.retired || []),
            ...(legacy ? (current.photos || []).map((photo) => ({ ...photo, retiredAt: now })) : [])
        ].filter((photo) => photo?.id && !mergedIds.has(photo.id) && now - (Number(photo.retiredAt) || 0) < RETIRED_TTL_MS);
        next.entries[entry.entryKey] = {
            entryKey: entry.entryKey,
            searchVersion: SEARCH_VERSION,
            ...(retired.length ? { retired } : {}),
            ...(collected.incomplete && merged.length < readyThreshold(quiz.kind) ? { incomplete: true } : {}),
            photos: merged
        };
        next.savedAt = Date.now();
        writeJsonAtomic(quizFile(quiz.quizId), next);
    }
    writeJsonAtomic(quizFile(quiz.quizId), next);
    rebuildIndex();
    return next;
}

/** Quiz dont la réserve contient encore des entrées de l'ancienne recherche. */
function legacyQuizIds() {
    return listQuizIds().filter((id) => {
        const quiz = loadQuizEntries(id);
        const stored = quiz && readQuizStock(quiz.quizId);
        return Boolean(stored) && quiz.entries.some((entry) => {
            const row = stored.entries[entry.entryKey];
            return isLegacyEntry(row, quiz.kind) || Boolean(row?.incomplete);
        });
    });
}

async function buildAllStocks({ quizId = "", extend = true, legacyOnly = false } = {}) {
    fs.mkdirSync(path.join(stockRoot(), "quizzes"), { recursive: true });
    let ids = quizId ? [quizId] : listQuizIds();
    if (legacyOnly) {
        const legacy = new Set(legacyQuizIds());
        ids = ids.filter((id) => legacy.has(loadQuizEntries(id)?.quizId));
    }
    for (const id of ids) {
        await buildQuizStock(id, { extend, legacyOnly });
    }
    return rebuildIndex();
}

function stockDiskEstimate() {
    const meta = (() => {
        let total = 0;
        const root = path.join(stockRoot(), "quizzes");
        try {
            for (const name of fs.readdirSync(root)) {
                total += fs.statSync(path.join(root, name)).size;
            }
        } catch {
            /* empty */
        }
        try {
            total += fs.statSync(indexFile()).size;
        } catch {
            /* empty */
        }
        return total;
    })();
    return {
        metadataBytes: meta,
        cacheBytes: cacheSizeBytes(),
        cacheCapBytes: CACHE_MAX_BYTES,
        expectedMaxBytes: meta + CACHE_MAX_BYTES
    };
}

module.exports = {
    CACHE_MAX_BYTES,
    readyCounts,
    rebuildIndex,
    drawEntries,
    creditForToken,
    creditForPhoto,
    tokenForPhoto,
    markAnswered,
    markAnsweredBatch,
    readyCountFor,
    validateShownPhoto,
    reportShownPhoto,
    servePhoto,
    readToken,
    buildQuizStock,
    legacyQuizIds,
    isLegacyEntry,
    buildAllStocks,
    stockDiskEstimate,
    readQuizStock,
    isEntryReady,
    drawPool,
    usablePhotos,
    photoIdFor
};
