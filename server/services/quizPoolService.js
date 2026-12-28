/**
 * Bassins de photos du quiz, validation admin et liste noire.
 * Les photos validées sont téléchargées dans data-runtime/quiz-images/.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { config } = require("../config");
const { fetchAllowlisted, reencodeRaster } = require("./safeImageFetch");
const { takeImageGrant } = require("./imageGrant");
const photoCatalog = require("./photoCatalog");
const { mediaKindForQuizId } = require("./testStockCatalog");

let searchModule = null;
function photoSearch() {
    if (!searchModule) searchModule = import("../../public/js/photo-search.js");
    return searchModule;
}

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";
const SERVE_CAP = 10;
/** Un drapeau national = une image ; pas de bassin multi-photos. */
const FLAG_SERVE_CAP = 1;
const CANDIDATE_CAP = 40;
const POOL_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Change quand le tri des photos change : les anciens bassins sont refaits. */
const POOL_VERSION = 2;
const THEMED_CAP = 15;
const EMPTY_TTL_MS = 6 * 60 * 60 * 1000;
const PARTIAL_TTL_MS = 20 * 60 * 1000;
const USER_AGENT = "QuiQuiz/1.0 (educational species quiz; https://quiquiz.fr)";

const FILE_REJECT =
    /distribution|r[ée]partition|verbreitung|locator|drawing|illustration|diagram|schematic|lithograph|engraving|gravure|spectrogram|sonogram|skeleton|skull|painting|artwork|cladogram|\bmaps?\b|\brange\b|\bicon\b|\blogo\b|\beggs?\b|\bnests?\b|\bcartes?\b|\bkarte\b|\bstamp\b|\bfossil\b|\bplate\b/i;

const SUBCAT_REJECT =
    /distribution|r[ée]partition|verbreitung|\bmaps?\b|\bcartes?\b|\beggs?\b|\bnests?\b|skeleton|skull|fossil|anatomy|artwork|\bin art\b|stamp|icon|logo|diagram|cultural|\bvideos?\b|\baudio\b|\bcalls?\b|\bsongs?\b|sonogram|spectrogram/i;

const inflight = new Map();

function runtimeDir() {
    return config.runtimeDataDir;
}

function blacklistFile() {
    return path.join(runtimeDir(), "quiz-blacklist.json");
}

function validatedFile() {
    return path.join(runtimeDir(), "quiz-validated.json");
}

function reportsFile() {
    return path.join(runtimeDir(), "quiz-reports.json");
}

function imagesRoot() {
    return path.join(runtimeDir(), "quiz-images");
}

function safeSpeciesDir(name) {
    return (
        String(name || "")
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 80) || "species"
    );
}

function poolFile(name) {
    return path.join(runtimeDir(), "quiz-pools", `${safeSpeciesDir(name)}.json`);
}

function normalizeName(scientificName) {
    return String(scientificName || "")
        .trim()
        .replace(/\s+/g, " ");
}

/** Titres File: comparables (espaces, underscores, préfixe). */
function normalizeFileTitle(title) {
    let value = String(title || "").trim().replace(/_/g, " ");
    if (!value) return "";
    if (/^file:/i.test(value)) value = `File:${value.slice(5).trim()}`;
    return value.replace(/\s+/g, " ");
}

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return fallback;
    }
}

function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
}

function isHttps(value) {
    return typeof value === "string" && value.startsWith("https://");
}

/** Même choix d’URL que le client (photo-search) : évite les originaux trop lourds. */
function commonsRasterUrl(info) {
    if (!info) return "";
    const tooHeavy = typeof info.size === "number" && info.size > 1_800_000;
    const original = String(info.url || "");
    const thumb = String(info.thumburl || "");
    let chosen =
        original && !tooHeavy && isHttps(original)
            ? original
            : isHttps(thumb)
              ? thumb
              : isHttps(original)
                ? original
                : "";
    if (!chosen) return "";
    try {
        const parsed = new URL(chosen);
        if (parsed.hostname === "thumb.wikimedia.org") parsed.hostname = "upload.wikimedia.org";
        return parsed.toString();
    } catch {
        return "";
    }
}

function isPhotoTitle(title) {
    if (typeof title !== "string" || !title.startsWith("File:")) return false;
    const file = title.slice(5);
    if (!/\.(jpe?g|png)$/i.test(file)) return false;
    return !FILE_REJECT.test(file);
}

const MAP_FILE_REJECT =
    /province|department|d[ée]partement|arrondissement|municip|communes?\b|county|oblast|canton|district|electoral|election|[ée]lection|population|language|religion|climate|satellite|relief|orthophoto|historical|history|histoire|flag map|locator map of|highlighted|globe scheme|subdivisions?|\bregions?\b|r[ée]gions?\b|states of|borders of (states|provinces|regions|departments|communes)|gemeinden|kommunen|prefectur|\badm\b|overseas territories|maploc|basemap|physical map|topograph/i;

function isMapTitle(title) {
    if (typeof title !== "string" || !title.startsWith("File:")) return false;
    const file = title.slice(5);
    if (!/\.(jpe?g|png|svg)$/i.test(file)) return false;
    return !MAP_FILE_REJECT.test(file);
}

function isFlagTitle(title) {
    const clean = normalizeFileTitle(title);
    // flagcdn : Flag:fr
    if (/^Flag:[a-z]{2}$/i.test(clean)) return true;
    if (!clean.startsWith("File:")) return false;
    const file = clean.slice(5).replace(/_/g, " ");
    if (!/\.(svg|png|jpe?g)$/i.test(file)) return false;
    return /^Flag of /i.test(file);
}

/** Toute image affichable peut être signalée ou mise en liste noire. */
function isModerationTitle(title) {
    const clean = normalizeFileTitle(title);
    if (/^Flag:[a-z]{2}$/i.test(clean)) return true;
    return clean.startsWith("File:") && /\.(jpe?g|png|svg|webp|gif)$/i.test(clean);
}

function serveCapForKind(kind) {
    return kind === "flag" ? FLAG_SERVE_CAP : SERVE_CAP;
}

function mediaPublicUrl(localRel) {
    const parts = String(localRel || "")
        .split(/[/\\]/)
        .filter(Boolean);
    if (parts.length !== 2) return "";
    return `/api/media/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`;
}

function readBlacklistEntries() {
    const data = readJson(blacklistFile(), []);
    if (!Array.isArray(data)) return [];
    const out = [];
    const seen = new Set();
    for (const entry of data) {
        let title = "";
        let url = "";
        let name = "";
        let savedAt = 0;
        if (typeof entry === "string") {
            title = normalizeFileTitle(entry);
        } else if (entry && typeof entry === "object") {
            title = normalizeFileTitle(entry.title || "");
            url = isHttps(entry.url) ? entry.url : "";
            name = normalizeName(entry.name || "");
            savedAt = Number(entry.savedAt) || 0;
        }
        if (!isModerationTitle(title) || seen.has(title)) continue;
        seen.add(title);
        out.push({ title, url, name, savedAt });
    }
    return out;
}

function writeBlacklistEntries(entries) {
    writeJson(
        blacklistFile(),
        entries.map((entry) => ({
            title: entry.title,
            url: entry.url || "",
            name: entry.name || "",
            savedAt: entry.savedAt || Date.now()
        }))
    );
}

function blacklistTitleSet() {
    return new Set(readBlacklistEntries().map((entry) => normalizeFileTitle(entry.title)));
}

/** Photos candidates écartées : liste noire et signalements en attente. */
function candidateBlockSet() {
    const blocked = blacklistTitleSet();
    for (const report of readReports()) {
        const title = normalizeFileTitle(report?.title);
        if (title) blocked.add(title);
    }
    return blocked;
}

function themedPoolFile(kind, name) {
    return path.join(runtimeDir(), "quiz-pools-themed", kind, `${safeSpeciesDir(name)}.json`);
}

function removeTitleFromPool(scientificName, title) {
    const name = normalizeName(scientificName);
    const clean = normalizeFileTitle(title);
    if (!name || !clean) return;
    const stored = readPool(name);
    if (!stored?.items?.length) return;
    const next = stored.items.filter((item) => normalizeFileTitle(item.title) !== clean);
    if (next.length !== stored.items.length) writeJson(poolFile(name), { ...stored, items: next });
}

function purgeTitleFromAllPools(title) {
    const clean = normalizeFileTitle(title);
    if (!clean) return;
    const roots = [path.join(runtimeDir(), "quiz-pools")];
    const themedRoot = path.join(runtimeDir(), "quiz-pools-themed");
    try {
        for (const kind of fs.readdirSync(themedRoot)) roots.push(path.join(themedRoot, kind));
    } catch {
        /* aucun bassin à thème */
    }
    for (const root of roots) purgeTitleFromDir(root, clean);
}

function purgeTitleFromDir(root, clean) {
    let files = [];
    try {
        files = fs.readdirSync(root).filter((file) => file.endsWith(".json"));
    } catch {
        return;
    }
    for (const file of files) {
        const abs = path.join(root, file);
        const data = readJson(abs, null);
        if (!data || !Array.isArray(data.items)) continue;
        const next = data.items.filter((item) => normalizeFileTitle(item?.title) !== clean);
        if (next.length !== data.items.length) {
            writeJson(abs, { ...data, items: next });
        }
    }
}

function readValidatedStore() {
    const data = readJson(validatedFile(), {});
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
}

function writeValidatedStore(store) {
    writeJson(validatedFile(), store);
}

function validatedEntriesFor(name) {
    const store = readValidatedStore();
    const list = store[name];
    if (!Array.isArray(list)) return [];
    return list.filter(
        (entry) =>
            entry &&
            isModerationTitle(normalizeFileTitle(entry.title)) &&
            typeof entry.local === "string" &&
            entry.local.includes("/")
    );
}

function absoluteLocalPath(localRel) {
    const parts = String(localRel || "")
        .split(/[/\\]/)
        .filter(Boolean);
    if (parts.length !== 2) return "";
    if (!/^[a-z0-9-]{1,80}$/.test(parts[0])) return "";
    if (!/^[a-f0-9]{8,40}\.(jpe?g|png)$/i.test(parts[1])) return "";
    return path.join(imagesRoot(), parts[0], parts[1]);
}

function deleteLocalFile(localRel) {
    const abs = absoluteLocalPath(localRel);
    if (!abs) return;
    try {
        fs.unlinkSync(abs);
    } catch {
        /* déjà absent */
    }
}

function toValidatedPublic(entry) {
    const title = normalizeFileTitle(entry.title);
    return {
        title,
        url: mediaPublicUrl(entry.local),
        validated: true,
        sourceUrl: isHttps(entry.sourceUrl) ? entry.sourceUrl : "",
        artist: entry.artist || "",
        license: entry.license || "",
        licenseUrl: entry.licenseUrl || "",
        commonsPage: entry.commonsPage || ""
    };
}

function readPool(name) {
    const data = readJson(poolFile(name), null);
    if (!data || data.name !== name || !Array.isArray(data.items)) return null;
    return data;
}

function writePool(name, items) {
    writeJson(poolFile(name), { name, v: POOL_VERSION, savedAt: Date.now(), items });
}

function filterItems(items, blacklist) {
    const blocked = blacklist instanceof Set ? blacklist : new Set(blacklist || []);
    const seen = new Set();
    const out = [];
    for (const item of items || []) {
        const title = normalizeFileTitle(item?.title);
        if (!item || !isPhotoTitle(title) || !isHttps(item.url)) continue;
        if (blocked.has(title) || seen.has(title)) continue;
        seen.add(title);
        out.push({
            title,
            url: item.url,
            artist: item.artist || "",
            license: item.license || "",
            licenseUrl: item.licenseUrl || "",
            commonsPage: item.commonsPage || "",
        });
    }
    return out.slice(0, CANDIDATE_CAP);
}

function mergeItems(previous, incoming) {
    const seen = new Set();
    const out = [];
    for (const item of [...(incoming || []), ...(previous || [])]) {
        const title = normalizeFileTitle(item?.title);
        if (!item || !isPhotoTitle(title) || !isHttps(item.url) || seen.has(title)) continue;
        seen.add(title);
        out.push({
            title,
            url: item.url,
            artist: item.artist || "",
            license: item.license || "",
            licenseUrl: item.licenseUrl || "",
            commonsPage: item.commonsPage || "",
        });
        if (out.length >= CANDIDATE_CAP) break;
    }
    return out;
}

function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

async function commonsJson(params) {
    const url = new URL(COMMONS);
    url.searchParams.set("format", "json");
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        let response;
        try {
            response = await fetch(url, {
                headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
                signal: AbortSignal.timeout(12000)
            });
        } catch (error) {
            lastError = error;
            continue;
        }
        if (response.status === 429 || response.status >= 500) {
            lastError = new Error(`commons ${response.status}`);
            continue;
        }
        if (!response.ok) throw new Error(`commons ${response.status}`);
        const data = await response.json();
        const code = String(data?.error?.code || "");
        if (code && /busy|ratelimit|maxlag/i.test(code)) {
            lastError = new Error(`commons ${code}`);
            continue;
        }
        return data;
    }
    throw lastError || new Error("commons");
}

async function listMembers(categoryTitle, cmtype, limit) {
    const titles = [];
    let cont = "";
    while (titles.length < limit) {
        const params = {
            action: "query",
            list: "categorymembers",
            cmtitle: categoryTitle,
            cmtype,
            cmlimit: "50"
        };
        if (cont) params.cmcontinue = cont;
        const data = await commonsJson(params);
        for (const member of data?.query?.categorymembers || []) {
            if (typeof member.title === "string") titles.push(member.title);
            if (titles.length >= limit) break;
        }
        cont = data?.continue?.cmcontinue || "";
        if (!cont) break;
    }
    return titles;
}

async function resolveItems(fileTitles, scientificName = "") {
    const search = await photoSearch();
    const items = [];
    for (let index = 0; index < fileTitles.length; index += 20) {
        const batch = fileTitles.slice(index, index + 20).filter(isPhotoTitle);
        if (!batch.length) continue;
        let data;
        try {
            data = await commonsJson({
                action: "query",
                titles: batch.join("|"),
                prop: "imageinfo",
                iiprop: "url|mime|size|extmetadata",
                iiextmetadatafilter: "LicenseShortName|Artist|Credit|LicenseUrl|Categories|ImageDescription|ObjectName"
            });
        } catch {
            continue;
        }
        for (const page of Object.values(data?.query?.pages || {})) {
            const info = page?.imageinfo?.[0];
            const title = page?.title;
            if (!info || !isPhotoTitle(title)) continue;
            if (info.mime && !/^image\/(jpeg|png)$/i.test(info.mime)) continue;
            if (!search.speciesPageAccepted(search.describePage(page), scientificName)) continue;
            const chosen = commonsRasterUrl(info);
            if (!isHttps(chosen)) continue;
            const credit = creditFromExtmetadata(info.extmetadata, title);
            items.push({ title, url: chosen, ...credit });
        }
    }
    return items;
}

async function categoryItems(scientificName, cap) {
    const search = await photoSearch();
    const category = `Category:${scientificName.trim().replace(/\s+/g, "_")}`;
    const keep = (title) => isPhotoTitle(title) && search.acceptableStoredTitle("species", title);
    const files = (await listMembers(category, "file", cap * 2)).filter(keep);
    const picked = search.diversify(files.map((title) => ({ title })), cap).map((item) => item.title);
    const items = await resolveItems(picked, scientificName);
    if (items.length >= 20) return items.slice(0, cap);
    const subs = search
        .rankSpeciesSubcategories(
            (await listMembers(category, "subcat", 100)).filter((title) => !SUBCAT_REJECT.test(String(title).replace(/^Category:/i, ""))),
            scientificName
        )
        .slice(0, 6);
    const seen = new Set(picked);
    for (const sub of subs) {
        if (items.length >= cap) break;
        const nested = (await listMembers(sub, "file", 20)).filter((title) => keep(title) && !seen.has(title));
        nested.forEach((title) => seen.add(title));
        items.push(...(await resolveItems(nested, scientificName)));
    }
    return items.slice(0, cap);
}

async function wikidataCategory(scientificName) {
    const epithet = scientificName.trim().split(/\s+/).pop().toLowerCase();
    const searchUrl = new URL(WIKIDATA);
    searchUrl.searchParams.set("action", "wbsearchentities");
    searchUrl.searchParams.set("search", scientificName);
    searchUrl.searchParams.set("language", "en");
    searchUrl.searchParams.set("type", "item");
    searchUrl.searchParams.set("limit", "5");
    searchUrl.searchParams.set("format", "json");
    const searchResponse = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } });
    if (!searchResponse.ok) return "";
    const search = await searchResponse.json();
    const wanted = scientificName.trim().toLowerCase();
    const hit = (search.search || []).find((item) => {
        const description = String(item.description || "").toLowerCase();
        const label = String(item.label || "").toLowerCase();
        const matched = String(item.match?.text || "").toLowerCase();
        if (label === wanted || matched === wanted) return true;
        const taxon = /species|subspecies|taxon|genus|variety|breed|cultivar|hybrid|bird|fungus|mushroom|plant|tree|insect|fish|mammal|moth|butterfly/.test(description);
        return taxon && `${label} ${description} ${matched}`.includes(epithet);
    });
    if (!hit?.id) return "";
    const claimsUrl = new URL(WIKIDATA);
    claimsUrl.searchParams.set("action", "wbgetclaims");
    claimsUrl.searchParams.set("entity", hit.id);
    claimsUrl.searchParams.set("property", "P373");
    claimsUrl.searchParams.set("format", "json");
    const claimsResponse = await fetch(claimsUrl, { headers: { "User-Agent": USER_AGENT } });
    if (!claimsResponse.ok) return "";
    const claims = await claimsResponse.json();
    const value = claims?.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
    return typeof value === "string" ? value : "";
}

async function fetchCommonsItems(scientificName) {
    let items = await categoryItems(scientificName, CANDIDATE_CAP);
    if (items.length >= 12) return items.slice(0, CANDIDATE_CAP);
    const parts = scientificName.trim().split(/\s+/);
    if (parts.length > 2) {
        const shortItems = await categoryItems(parts.slice(0, 2).join(" "), CANDIDATE_CAP);
        items = mergeItems(items, shortItems);
    }
    if (items.length < 12) {
        try {
            const alias = await wikidataCategory(scientificName);
            const aliasName = alias.replace(/_/g, " ").trim();
            if (aliasName && aliasName.toLowerCase() !== scientificName.trim().toLowerCase()) {
                const aliasItems = await categoryItems(aliasName, CANDIDATE_CAP);
                items = mergeItems(items, aliasItems);
            }
        } catch {
            /* Wikidata facultatif */
        }
    }
    return items.slice(0, CANDIDATE_CAP);
}

async function loadCandidatePool(name) {
    const search = await photoSearch();
    const blocked = candidateBlockSet();
    const stored = readPool(name);
    const current = stored && stored.v === POOL_VERSION ? stored : null;
    const fresh = current && Date.now() - Number(current.savedAt) < POOL_TTL_MS && current.items.length > 0;
    if (fresh) return filterItems(current.items, blocked);

    let incoming = [];
    try {
        incoming = await fetchCommonsItems(name);
    } catch (error) {
        console.warn("[quiz-pool]", name, error && error.message ? error.message : error);
    }
    if (!incoming.length) {
        const fallback = (stored?.items || []).filter((item) => search.acceptableStoredTitle("species", item?.title));
        return filterItems(fallback, blocked);
    }
    const merged = mergeItems(current?.items || [], incoming);
    writePool(name, merged);
    return filterItems(merged, candidateBlockSet());
}

const themedPace = { lastAt: 0 };

function filterThemedItems(items, blocked) {
    const seen = new Set();
    const out = [];
    for (const item of items || []) {
        const title = normalizeFileTitle(item?.title);
        if (!title.startsWith("File:") || !/\.(jpe?g|png)$/i.test(title) || !isHttps(item.url)) continue;
        if (blocked.has(title) || seen.has(title)) continue;
        seen.add(title);
        out.push({
            title,
            url: item.url,
            artist: item.artist || "",
            license: item.license || "",
            licenseUrl: item.licenseUrl || "",
            commonsPage: item.commonsPage || ""
        });
    }
    return out;
}

async function loadThemedPool(kind, name) {
    const entry = photoCatalog.themedEntry(kind, name);
    if (!entry) return { items: [], incomplete: false };
    const file = themedPoolFile(kind, entry.name);
    const raw = readJson(file, null);
    const stored = raw && raw.name === entry.name && raw.v === POOL_VERSION && Array.isArray(raw.items) ? raw : null;
    if (stored) {
        const ttl = stored.incomplete ? PARTIAL_TTL_MS : stored.items.length ? POOL_TTL_MS : EMPTY_TTL_MS;
        if (Date.now() - Number(stored.savedAt) < ttl) {
            return { items: filterThemedItems(stored.items, candidateBlockSet()), incomplete: Boolean(stored.incomplete) };
        }
    }
    const search = await photoSearch();
    const themedClient = search.createWikiClient({
        gapMs: 120,
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        pace: themedPace,
        budgetMs: 12000
    });
    let result = { items: [], incomplete: true };
    try {
        result = await search.findThemedPhotos(entry, { client: themedClient, cap: THEMED_CAP });
    } catch (error) {
        console.warn("[quiz-pool]", kind, name, error && error.message ? error.message : error);
    }
    let items = result.items;
    if (result.incomplete && stored?.items?.length > items.length) items = stored.items;
    writeJson(file, { name: entry.name, kind, v: POOL_VERSION, savedAt: Date.now(), incomplete: result.incomplete, items });
    return { items: filterThemedItems(items, candidateBlockSet()), incomplete: result.incomplete };
}

function getThemedPool(kind, scientificName) {
    const name = normalizeName(scientificName);
    if (!name || name.length > 120 || !photoCatalog.isThemedKind(kind)) return Promise.resolve({ items: [], incomplete: false });
    const key = photoCatalog.poolName(kind, name);
    if (inflight.has(key)) return inflight.get(key);
    const task = loadThemedPool(kind, name).finally(() => inflight.delete(key));
    inflight.set(key, task);
    return task;
}

/** Validées d'un nom pour un type de quiz. Les anciennes validées rangées par nom seul sont triées. */
async function validatedForKind(name, kind) {
    if (photoCatalog.isThemedKind(kind)) {
        const entry = photoCatalog.themedEntry(kind, name);
        return validatedEntriesFor(photoCatalog.poolName(kind, entry ? entry.name : name));
    }
    const entries = validatedEntriesFor(name);
    if (!entries.length || kind === "flag" || kind === "map") return entries;
    const kinds = photoCatalog.kindsFor(name);
    if (kinds.length && !kinds.includes("species")) return entries;
    const search = await photoSearch();
    const others = kinds.filter(photoCatalog.isThemedKind).map((other) => photoCatalog.themedEntry(other, name));
    return entries.filter((entry) => {
        if (entry.v >= POOL_VERSION) return true;
        const title = normalizeFileTitle(entry.title);
        if (isFlagTitle(title)) return true;
        if (others.length && search.looksLikeOtherKind(title, others, name)) return false;
        if (entry.auto === false) return true;
        return search.acceptableStoredTitle("species", title);
    });
}

function getCandidatePool(scientificName) {
    const name = normalizeName(scientificName);
    if (!name || name.length > 120) return Promise.resolve([]);
    if (inflight.has(name)) return inflight.get(name);
    const task = loadCandidatePool(name).finally(() => inflight.delete(name));
    inflight.set(name, task);
    return task;
}

async function getPool(scientificName, options = {}) {
    const name = normalizeName(scientificName);
    if (!name || name.length > 120) return [];
    const kind = String(options.kind || "").trim().toLowerCase();
    const cap = serveCapForKind(kind);

    const validated = (await validatedForKind(name, kind))
        .map(toValidatedPublic)
        .filter((item) => item.url);
    // Drapeaux : uniquement l’image validée (sinon le client résout le SVG Commons).
    if (kind === "flag") {
        return shuffle(validated).slice(0, cap);
    }
    if (options && options.validatedOnly) {
        return shuffle(validated).slice(0, cap);
    }
    if (validated.length >= cap) {
        return shuffle(validated).slice(0, cap);
    }

    const validatedTitles = new Set(validated.map((item) => normalizeFileTitle(item.title)));
    const candidates = photoCatalog.isThemedKind(kind) ? (await getThemedPool(kind, name)).items : await getCandidatePool(name);
    const blocked = candidateBlockSet();
    const fillers = shuffle(
        candidates.filter((item) => {
            const title = normalizeFileTitle(item.title);
            return title && !validatedTitles.has(title) && !blocked.has(title);
        })
    ).slice(0, cap - validated.length);

    return [
        ...shuffle(validated),
        ...fillers.map((item) => ({
            title: normalizeFileTitle(item.title),
            url: item.url,
            validated: false,
            artist: item.artist || "",
            license: item.license || "",
            licenseUrl: item.licenseUrl || "",
            commonsPage: item.commonsPage || "",
        })),
    ];
}

async function lookupCommonsRasterUrl(title) {
    const data = await commonsJson({
        action: "query",
        titles: title,
        prop: "imageinfo",
        iiprop: "url|mime|size",
        iiurlwidth: "1600"
    });
    const page = Object.values(data?.query?.pages || {})[0];
    if (!page || page.missing !== undefined || page.invalid !== undefined) return "";
    const info = page.imageinfo?.[0];
    if (!info) return "";
    if (!/^image\/(jpeg|png)$/i.test(String(info.mime || ""))) return "";
    const size = Number(info.size) || 0;
    const original = String(info.url || "");
    const thumb = String(info.thumburl || "");
    const fileUrl =
        isHttps(original) && (!size || size <= 8 * 1024 * 1024)
            ? original
            : isHttps(thumb)
              ? thumb
              : original;
    if (!isHttps(fileUrl)) return "";
    const returned = normalizeFileTitle(page.title || "").toLowerCase();
    if (!returned || returned !== normalizeFileTitle(title).toLowerCase()) return "";
    return fileUrl;
}

async function resolveAutoDownloadUrl(cleanTitle) {
    const flag = String(cleanTitle).match(/^Flag:([a-z]{2})$/i);
    if (flag) return `https://flagcdn.com/w1280/${flag[1].toLowerCase()}.png`;
    try {
        return await lookupCommonsRasterUrl(cleanTitle);
    } catch (error) {
        console.warn("[quiz-validate] commons", error && error.message ? error.message : "commons");
        return "";
    }
}

async function downloadLocalImage(name, title, sourceUrl) {
    const fetched = await fetchAllowlisted(sourceUrl);
    const encoded = await reencodeRaster(fetched.body);
    const dirName = safeSpeciesDir(name);
    const hash = crypto.createHash("sha1").update(title).digest("hex").slice(0, 16);
    const filename = `${hash}.${encoded.ext}`;
    const absDir = path.join(imagesRoot(), dirName);
    fs.mkdirSync(absDir, { recursive: true });
    const abs = path.join(absDir, filename);
    fs.writeFileSync(abs, encoded.buffer);
    return `${dirName}/${filename}`;
}

function removeFromBlacklist(title) {
    const clean = normalizeFileTitle(title);
    const next = readBlacklistEntries().filter((entry) => normalizeFileTitle(entry.title) !== clean);
    writeBlacklistEntries(next);
}

function removeValidatedByTitle(title) {
    const clean = normalizeFileTitle(title);
    const store = readValidatedStore();
    let removed = null;
    for (const [name, list] of Object.entries(store)) {
        if (!Array.isArray(list)) continue;
        const idx = list.findIndex((entry) => entry && normalizeFileTitle(entry.title) === clean);
        if (idx < 0) continue;
        removed = { name, entry: list[idx] };
        list.splice(idx, 1);
        if (!list.length) delete store[name];
        else store[name] = list;
        break;
    }
    if (removed) {
        writeValidatedStore(store);
        if (removed.entry?.local) deleteLocalFile(removed.entry.local);
    }
    return removed;
}

async function fetchCreditForTitle(title) {
    try {
        const data = await commonsJson({
            action: "query",
            titles: title,
            prop: "imageinfo",
            iiprop: "extmetadata",
            iiextmetadatafilter: "LicenseShortName|Artist|Credit|LicenseUrl"
        });
        const page = Object.values(data?.query?.pages || {})[0];
        const info = page?.imageinfo?.[0];
        return creditFromExtmetadata(info?.extmetadata, title);
    } catch {
        return creditFromExtmetadata(null, title);
    }
}

function preferredDownloadUrl(title, url) {
    const cleanTitle = normalizeFileTitle(title);
    const flagIso = cleanTitle.match(/^Flag:([a-z]{2})$/i);
    if (flagIso) return `https://flagcdn.com/w1280/${flagIso[1].toLowerCase()}.png`;
    let sourceUrl = String(url || "").trim();
    if (sourceUrl.startsWith("/api/flag/")) {
        const iso = sourceUrl.split("/").pop();
        if (/^[a-z]{2}$/i.test(iso || "")) return `https://flagcdn.com/w1280/${iso.toLowerCase()}.png`;
    }
    if (sourceUrl.startsWith("/api/media/")) return "";
    return isHttps(sourceUrl) ? sourceUrl : "";
}

function storageName(name, kind) {
    const clean = normalizeName(name);
    const wanted = String(kind || "").trim().toLowerCase();
    if (!photoCatalog.isThemedKind(wanted)) return clean;
    const base = photoCatalog.splitPoolName(clean).name;
    const entry = photoCatalog.themedEntry(wanted, base);
    return photoCatalog.poolName(wanted, entry ? entry.name : base);
}

async function validatePhoto({ name, title, url, auto = false, kind = "" }) {
    const species = storageName(name, kind);
    const cleanTitle = normalizeFileTitle(title);
    if (!species || species.length > 130) return { ok: false, error: "name" };
    if (!isModerationTitle(cleanTitle) || cleanTitle.length > 300) return { ok: false, error: "title" };
    let sourceUrl = auto ? await resolveAutoDownloadUrl(cleanTitle) : preferredDownloadUrl(cleanTitle, url);
    if (!auto && !isHttps(sourceUrl)) sourceUrl = await resolveAutoDownloadUrl(cleanTitle);
    if (!isHttps(sourceUrl)) return { ok: false, error: auto ? "commons" : "url" };
    if (auto && blacklistTitleSet().has(cleanTitle)) return { ok: false, error: "blacklisted" };

    if (!auto) {
        removeFromBlacklist(cleanTitle);
        if (isReportedTitle(cleanTitle)) dismissReport(cleanTitle);
    }
    removeValidatedByTitle(cleanTitle);
    removeTitleFromPool(species, cleanTitle);

    let local;
    let usedUrl = sourceUrl;
    try {
        local = await downloadLocalImage(species, cleanTitle, usedUrl);
    } catch (error) {
        const fallback = !auto ? await resolveAutoDownloadUrl(cleanTitle) : "";
        if (isHttps(fallback) && fallback !== usedUrl) {
            try {
                usedUrl = fallback;
                local = await downloadLocalImage(species, cleanTitle, usedUrl);
            } catch (retryError) {
                console.warn("[quiz-validate]", retryError && retryError.message ? retryError.message : retryError);
                return { ok: false, error: "download" };
            }
        } else {
            console.warn("[quiz-validate]", error && error.message ? error.message : error);
            return { ok: false, error: "download" };
        }
    }

    // Un signalement peut arriver pendant le téléchargement.
    if (auto && (blacklistTitleSet().has(cleanTitle) || isReportedTitle(cleanTitle))) {
        if (local) deleteLocalFile(local);
        return { ok: false, error: blacklistTitleSet().has(cleanTitle) ? "blacklisted" : "reported" };
    }

    const credit = await fetchCreditForTitle(cleanTitle);
    const store = readValidatedStore();
    const list = Array.isArray(store[species]) ? store[species] : [];
    list.push({
        title: cleanTitle,
        sourceUrl: usedUrl,
        local,
        savedAt: Date.now(),
        auto: Boolean(auto),
        v: POOL_VERSION,
        ...credit
    });
    store[species] = list;
    writeValidatedStore(store);

    return {
        ok: true,
        item: {
            name: species,
            title: cleanTitle,
            url: mediaPublicUrl(local),
            sourceUrl: usedUrl,
            validated: true,
            savedAt: Date.now(),
            ...credit
        }
    };
}

const confirmHits = new Map();

function allowConfirm(ip, title) {
    const key = `${ip || "anon"}|${title}`;
    const now = Date.now();
    const prev = confirmHits.get(key) || 0;
    if (now - prev < 8_000) return false;
    confirmHits.set(key, now);
    if (confirmHits.size > 3000) {
        for (const [k, t] of confirmHits) {
            if (now - t > 60_000) confirmHits.delete(k);
        }
    }
    return true;
}

/** Auto-validation : jeton d'une bonne réponse, fichier Wikimedia (ou drapeau flagcdn), image ré-encodée. */
async function confirmImage({ name, title, token, ip }) {
    const species = normalizeName(name);
    const cleanTitle = normalizeFileTitle(title);
    if (!species || species.length > 120) return { ok: false, error: "name" };
    if (!isModerationTitle(cleanTitle) || cleanTitle.length > 300) return { ok: false, error: "title" };
    if (!allowConfirm(ip, cleanTitle)) return { ok: false, error: "rate" };
    const grant = takeImageGrant(token, { name: species, title: cleanTitle });
    if (!grant.ok) return { ok: false, error: "token" };
    if (blacklistTitleSet().has(cleanTitle)) return { ok: false, error: "blacklisted" };
    if (isReportedTitle(cleanTitle)) return { ok: false, error: "reported" };
    const kind = grant.kind || "species";
    if (kind === "unknown") return { ok: false, error: "kind" };
    const target = storageName(species, kind);
    if (validatedEntriesFor(target).some((entry) => normalizeFileTitle(entry.title) === cleanTitle)) {
        return { ok: true, duplicate: true };
    }
    if (kind !== "flag" && kind !== "map") {
        const search = await photoSearch();
        if (!search.acceptableStoredTitle(kind, cleanTitle)) return { ok: false, error: "title" };
    }
    return validatePhoto({ name: target, title: cleanTitle, auto: true });
}

function blacklistPhoto({ name, title, url, kind = "" }) {
    const cleanTitle = normalizeFileTitle(title);
    if (!isModerationTitle(cleanTitle) || cleanTitle.length > 300) return { ok: false, error: "title" };
    const removed = removeValidatedByTitle(cleanTitle);
    purgeTitleFromAllPools(cleanTitle);
    if (isReportedTitle(cleanTitle)) dismissReport(cleanTitle);
    const species = removed?.name || storageName(name || "", kind);
    if (species) removeTitleFromPool(species, cleanTitle);
    const list = readBlacklistEntries();
    if (!list.some((entry) => normalizeFileTitle(entry.title) === cleanTitle)) {
        list.push({
            title: cleanTitle,
            url: isHttps(url) ? String(url).trim() : "",
            name: species,
            savedAt: Date.now()
        });
        writeBlacklistEntries(list);
    }
    return { ok: true };
}

async function restoreValidatedFromBlacklist({ title }) {
    const cleanTitle = String(title || "").trim();
    const entry = readBlacklistEntries().find((item) => item.title === cleanTitle);
    if (!entry) return { ok: false, error: "missing" };
    if (!entry.url || !entry.name) return { ok: false, error: "incomplete" };
    return validatePhoto({ name: entry.name, title: entry.title, url: entry.url });
}

function listValidated() {
    const store = readValidatedStore();
    const items = [];
    for (const [name, list] of Object.entries(store)) {
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
            if (!entry || !isModerationTitle(entry.title) || !entry.local) continue;
            items.push({
                name,
                title: entry.title,
                url: mediaPublicUrl(entry.local),
                sourceUrl: isHttps(entry.sourceUrl) ? entry.sourceUrl : "",
                savedAt: Number(entry.savedAt) || 0,
                validated: true
            });
        }
    }
    items.sort((a, b) => String(a.name).localeCompare(String(b.name), "fr") || String(a.title).localeCompare(String(b.title)));
    return items;
}

function listBlacklist() {
    return readBlacklistEntries()
        .map((entry) => ({
            title: entry.title,
            url: entry.url || "",
            name: entry.name || "",
            savedAt: entry.savedAt || 0
        }))
        .sort((a, b) => String(a.title).localeCompare(String(b.title)));
}

async function listCandidates(scientificName, kind = "") {
    const name = normalizeName(scientificName);
    if (!name || name.length > 120) return { name: "", validated: [], candidates: [] };
    const wanted = String(kind || "").trim().toLowerCase();
    const validated = (await validatedForKind(name, wanted)).map((entry) => ({
        ...toValidatedPublic(entry),
        title: normalizeFileTitle(entry.title),
        name,
        savedAt: Number(entry.savedAt) || 0
    }));
    const validatedTitles = new Set(validated.map((item) => normalizeFileTitle(item.title)));
    const pool = photoCatalog.isThemedKind(wanted) ? (await getThemedPool(wanted, name)).items : await getCandidatePool(name);
    const blocked = candidateBlockSet();
    const candidates = pool
        .filter((item) => {
            const title = normalizeFileTitle(item.title);
            return title && !validatedTitles.has(title) && !blocked.has(title);
        })
        .map((item) => ({
            title: normalizeFileTitle(item.title),
            url: item.url,
            validated: false,
            name,
        }));
    return { name, validated, candidates };
}

function resolveMediaFile(speciesDir, filename) {
    const dir = String(speciesDir || "");
    const file = String(filename || "");
    if (!/^[a-z0-9-]{1,80}$/.test(dir)) return null;
    if (!/^[a-f0-9]{8,40}\.(jpe?g|png|svg)$/i.test(file)) return null;
    const root = path.resolve(imagesRoot());
    const abs = path.resolve(root, dir, file);
    if (!abs.startsWith(root + path.sep)) return null;
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
    return abs;
}

function stripHtml(value) {
    return String(value || "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function creditFromExtmetadata(extmetadata, title) {
    const meta = extmetadata || {};
    const license = stripHtml(meta.LicenseShortName?.value || "");
    const artist = stripHtml(meta.Artist?.value || meta.Credit?.value || "");
    const licenseUrl = String(meta.LicenseUrl?.value || "").trim();
    const commonsPage = title
        ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(title).replace(/\s+/g, "_"))}`
        : "";
    return {
        artist: artist.slice(0, 200),
        license: license.slice(0, 80),
        licenseUrl: isHttps(licenseUrl) ? licenseUrl : "",
        commonsPage
    };
}

function readReports() {
    const data = readJson(reportsFile(), { items: [] });
    return Array.isArray(data.items) ? data.items : [];
}

function isReportedTitle(title) {
    const clean = normalizeFileTitle(title);
    if (!clean) return false;
    return readReports().some((item) => normalizeFileTitle(item?.title) === clean);
}

function writeReports(items) {
    writeJson(reportsFile(), { items, savedAt: Date.now() });
}

const reportHits = new Map();

function allowReport(ip, title) {
    const key = `${ip || "anon"}|${title}`;
    const now = Date.now();
    const prev = reportHits.get(key) || 0;
    if (now - prev < 15_000) return false;
    reportHits.set(key, now);
    if (reportHits.size > 2000) {
        for (const [k, t] of reportHits) {
            if (now - t > 60_000) reportHits.delete(k);
        }
    }
    return true;
}

function findValidatedByTitle(title) {
    const clean = normalizeFileTitle(title);
    if (!clean) return null;
    const store = readValidatedStore();
    for (const [name, list] of Object.entries(store)) {
        if (!Array.isArray(list)) continue;
        const entry = list.find((item) => item && normalizeFileTitle(item.title) === clean);
        if (entry) return { name, entry };
    }
    return null;
}

function addReport({ name, title, url, categoryId, ip }) {
    const cleanTitle = normalizeFileTitle(title);
    if (!isModerationTitle(cleanTitle) || cleanTitle.length > 300) {
        return { ok: false, error: "title" };
    }
    if (!allowReport(ip, cleanTitle)) return { ok: false, error: "rate" };
    const reportedKind = mediaKindForQuizId(categoryId);
    const rawName = normalizeName(name || "");
    const species =
        rawName && photoCatalog.isThemedKind(reportedKind) && photoCatalog.themedEntry(reportedKind, rawName)
            ? storageName(rawName, reportedKind)
            : rawName;
    const validated = findValidatedByTitle(cleanTitle);
    // Image déjà validée : on file juste le signalement à l’admin, sans la retirer du pool.
    // Sinon (candidat Commons) : on retire du pool candidat pour ne plus la resservir.
    if (!validated) {
        if (species) removeTitleFromPool(species, cleanTitle);
    }
    const items = readReports();
    if (items.some((item) => normalizeFileTitle(item.title) === cleanTitle)) {
        return { ok: true, duplicate: true, validated: Boolean(validated) };
    }
    items.unshift({
        name: validated?.name || species || "",
        title: cleanTitle,
        url: isHttps(url) || String(url || "").startsWith("/api/media/") || String(url || "").startsWith("/api/flag/")
            ? String(url).trim()
            : "",
        categoryId: String(categoryId || "").slice(0, 80),
        validated: Boolean(validated),
        savedAt: Date.now()
    });
    writeReports(items.slice(0, 2000));
    return { ok: true, validated: Boolean(validated) };
}

function listReports() {
    return readReports().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

function dismissReport(title) {
    const clean = normalizeFileTitle(title);
    if (!clean) return { ok: false, error: "title" };
    const next = readReports().filter((item) => normalizeFileTitle(item.title) !== clean);
    writeReports(next);
    return { ok: true };
}

/** Anciennes validées que l'entraînement ne montre plus. Avec apply, les retire du stock. */
async function cleanLegacyValidated({ apply = false } = {}) {
    const store = readValidatedStore();
    const hidden = [];
    for (const [name, list] of Object.entries(store)) {
        if (!Array.isArray(list) || photoCatalog.splitPoolName(name).kind !== "species") continue;
        const kinds = photoCatalog.kindsFor(name);
        if (!kinds.length || kinds.includes("flag") || kinds.includes("map")) continue;
        const kept = kinds.includes("species")
            ? new Set((await validatedForKind(name, "species")).map((entry) => normalizeFileTitle(entry.title)))
            : new Set();
        for (const entry of list) {
            const title = normalizeFileTitle(entry?.title);
            if (!title || entry.v >= POOL_VERSION || kept.has(title)) continue;
            hidden.push({ name, title, kinds });
        }
    }
    if (apply && hidden.length) {
        const drop = new Set(hidden.map((row) => `${row.name}|${row.title}`));
        const next = readValidatedStore();
        for (const [name, list] of Object.entries(next)) {
            if (!Array.isArray(list)) continue;
            const keep = [];
            for (const entry of list) {
                if (drop.has(`${name}|${normalizeFileTitle(entry?.title)}`)) deleteLocalFile(entry.local);
                else keep.push(entry);
            }
            if (keep.length) next[name] = keep;
            else delete next[name];
        }
        writeValidatedStore(next);
    }
    return hidden;
}

/** Parmi les titres proposés, ceux qu'il ne faut pas montrer. */
function blockedAmong(titles) {
    const blacklist = blacklistTitleSet();
    const reported = new Set(readReports().map((item) => normalizeFileTitle(item?.title)));
    const validated = new Set();
    if (reported.size) {
        for (const list of Object.values(readValidatedStore())) {
            if (!Array.isArray(list)) continue;
            for (const entry of list) validated.add(normalizeFileTitle(entry?.title));
        }
    }
    const out = [];
    for (const raw of Array.isArray(titles) ? titles.slice(0, 60) : []) {
        const title = normalizeFileTitle(raw);
        if (!title || out.includes(title)) continue;
        if (blacklist.has(title) || (reported.has(title) && !validated.has(title))) out.push(title);
    }
    return out;
}

module.exports = {
    SERVE_CAP,
    POOL_VERSION,
    getPool,
    getCandidatePool,
    getThemedPool,
    blockedAmong,
    cleanLegacyValidated,
    listCandidates,
    validatePhoto,
    confirmImage,
    normalizeName,
    normalizeFileTitle,
    isModerationTitle,
    blacklistPhoto,
    restoreValidatedFromBlacklist,
    listValidated,
    listBlacklist,
    removeFromBlacklist,
    resolveMediaFile,
    addReport,
    listReports,
    dismissReport
};

