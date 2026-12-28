/**
 * Recherche de photos pour la réserve des tests.
 * Même recherche et mêmes filtres que l'entraînement (public/js/photo-search.js),
 * avec en plus la licence réutilisable exigée par les tests.
 */
const crypto = require("crypto");
const { commonsQuery, wikidataQuery, fetchJson } = require("./commonsClient");
const { normalizeFileTitle, isUsefulSubcategory, isReusableLicense, kindAcceptsTitle, mimeAccepted, drawingKind, licenseLabel, creditFromExtmetadata } = require("./testPhotoFilter");
const { outlineForEntry } = require("./testOutline");
const { isThemedKind } = require("./photoCatalog");

const TARGET = 20;
const READY = 10;
const SEARCH_VERSION = 2;
const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";

let photoSearch = null;
try {
    photoSearch = require("../../public/js/photo-search.js");
} catch {
    photoSearch = null;
}
const photoSearchReady = photoSearch
    ? Promise.resolve(photoSearch)
    : import("../../public/js/photo-search.js").then((mod) => {
          photoSearch = mod;
          return mod;
      });

function imageProps(search) {
    return {
        ...search.IMAGE_PROPS,
        iiextmetadatafilter: `${search.IMAGE_PROPS.iiextmetadatafilter}|License|UsageTerms`,
        iiurlwidth: "1400"
    };
}

function isHttps(value) {
    return typeof value === "string" && value.startsWith("https://");
}

function itemFromPage(page, kind) {
    const title = normalizeFileTitle(page?.title);
    if (!kindAcceptsTitle(kind, title)) return null;
    const info = page?.info;
    if (!info) return null;
    const mime = String(info.mime || "");
    if (mime && !mimeAccepted(kind, mime)) return null;
    if (kind !== "audio" && info.width && info.height && Math.min(info.width, info.height) < 120) return null;
    if (!isReusableLicense(licenseLabel(info.extmetadata))) return null;
    const chosen = isHttps(info.thumburl) ? info.thumburl : info.url;
    const original = isHttps(info.url) ? info.url : chosen;
    if (!isHttps(original) && !isHttps(chosen)) return null;
    return {
        title,
        url: original || chosen,
        thumbUrl: chosen || original,
        ...creditFromExtmetadata(info.extmetadata, title)
    };
}

function mergeItems(current, extra, cap) {
    const seen = new Set(current.map((item) => item.title));
    const out = [...current];
    for (const item of extra || []) {
        if (!item?.title || seen.has(item.title)) continue;
        seen.add(item.title);
        out.push(item);
        if (out.length >= cap) break;
    }
    return out;
}

/** Client de photo-search branché sur la file lente de la réserve. */
function stockClient(search) {
    let failures = 0;
    async function get(endpoint, params) {
        const url = new URL(endpoint);
        url.searchParams.set("format", "json");
        url.searchParams.set("maxlag", "5");
        const merged = params.iiextmetadatafilter ? { ...params, ...imageProps(search) } : params;
        for (const [key, value] of Object.entries(merged)) {
            if (value != null && value !== "") url.searchParams.set(key, String(value));
        }
        try {
            return await fetchJson(url.toString(), { tries: params.gsrsearch ? 6 : 4 });
        } catch {
            failures += 1;
            return null;
        }
    }
    return {
        commons: (params) => get(COMMONS, { action: "query", ...params }),
        wikidata: (params) => get(WIKIDATA, params),
        wikipedia: (lang, params) => get(`https://${lang}.wikipedia.org/w/api.php`, { action: "query", ...params }),
        failures: () => failures
    };
}

/** Contrôle sans réseau d'un titre déjà stocké. */
function storedTitleAccepted(kind, title) {
    if (kind === "audio" || drawingKind(kind) || kind === "flag" || kind === "map") {
        return kindAcceptsTitle(kind, title);
    }
    if (!photoSearch) return false;
    return photoSearch.acceptableStoredTitle(kind, normalizeFileTitle(title));
}

function describe(search, data) {
    return Object.values(data?.query?.pages || {})
        .sort((a, b) => (a.index || 0) - (b.index || 0))
        .map(search.describePage)
        .filter(Boolean);
}

async function speciesCategoryItems(client, search, category, name, cap, pages = 2) {
    const items = [];
    let cont = "";
    for (let index = 0; index < pages && items.length < cap; index += 1) {
        const data = await client.commons({
            generator: "categorymembers",
            gcmtitle: `Category:${category}`,
            gcmtype: "file",
            gcmlimit: "40",
            gcmcontinue: cont,
            ...search.IMAGE_PROPS
        });
        for (const page of describe(search, data)) {
            if (!search.speciesPageAccepted(page, name)) continue;
            const item = itemFromPage(page, "species");
            if (item) items.push(item);
        }
        cont = data?.continue?.gcmcontinue || "";
        if (!cont) break;
    }
    return search.diversify(items, cap);
}

async function speciesSubcats(client, search, category, name) {
    const data = await client.commons({ list: "categorymembers", cmtitle: `Category:${category}`, cmtype: "subcat", cmlimit: "100" });
    const titles = (data?.query?.categorymembers || [])
        .map((member) => String(member.title || "").replace(/^Category:/, ""))
        .filter((title) => title && isUsefulSubcategory(title) && !/fossil/i.test(title));
    return search.rankSpeciesSubcategories(titles, name);
}

async function wikidataCategory(scientificName) {
    try {
        const search = await wikidataQuery({ action: "wbsearchentities", search: scientificName, language: "en", type: "item", limit: "5" });
        const wanted = scientificName.trim().toLowerCase();
        const epithet = wanted.split(/\s+/).pop();
        const hit = (search.search || []).find((item) => {
            const description = String(item.description || "").toLowerCase();
            const label = String(item.label || "").toLowerCase();
            const matched = String(item.match?.text || "").toLowerCase();
            if (label === wanted || matched === wanted) return true;
            const taxon = /species|subspecies|taxon|genus|variety|breed|cultivar|hybrid|bird|fungus|mushroom|plant|tree|insect|fish|mammal|moth|butterfly/.test(description);
            return taxon && `${label} ${description} ${matched}`.includes(epithet);
        });
        if (!hit?.id) return "";
        const claims = await wikidataQuery({ action: "wbgetclaims", entity: hit.id, property: "P373" });
        const value = claims?.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
        return typeof value === "string" ? value.replace(/_/g, " ").trim() : "";
    } catch {
        return "";
    }
}

async function walkSpecies(client, search, category, name, items, cap, { from = 0, count = 6, nested = false } = {}) {
    let out = items;
    if (!from) out = mergeItems(out, await speciesCategoryItems(client, search, category, name, cap), cap);
    if (out.length >= cap) return out;
    const subs = (await speciesSubcats(client, search, category, name)).slice(from, from + count);
    for (const sub of subs) {
        if (out.length >= cap) break;
        out = mergeItems(out, await speciesCategoryItems(client, search, sub, name, cap, 1), cap);
        if (nested && out.length < cap) {
            for (const grand of (await speciesSubcats(client, search, sub, name)).slice(0, 2)) {
                if (out.length >= cap) break;
                out = mergeItems(out, await speciesCategoryItems(client, search, grand, name, cap, 1), cap);
            }
        }
    }
    return out;
}

async function collectSpeciesToday(entry, cap, seed = []) {
    const search = await photoSearchReady;
    const client = stockClient(search);
    const name = entry.nomScientifique;
    let items = await walkSpecies(client, search, name, name, [...seed], cap);
    const parts = name.split(/\s+/);
    if (items.length < 12 && parts.length > 2) {
        items = await walkSpecies(client, search, parts.slice(0, 2).join(" "), name, items, cap);
    }
    if (items.length < 12) {
        const alias = await wikidataCategory(name);
        if (alias && alias.toLowerCase() !== name.toLowerCase()) {
            items = await walkSpecies(client, search, alias, name, items, cap);
        }
    }
    return { items: items.slice(0, cap), incomplete: client.failures() > 0 };
}

async function collectSpeciesWide(entry, existing, cap) {
    const search = await photoSearchReady;
    const client = stockClient(search);
    const name = entry.nomScientifique;
    let items = await walkSpecies(client, search, name, name, [...existing], cap, { from: 6, count: 10, nested: true });
    if (items.length < cap) {
        const subs = (await speciesSubcats(client, search, name, name)).slice(0, 6);
        for (const sub of subs) {
            if (items.length >= cap) break;
            for (const grand of (await speciesSubcats(client, search, sub, name)).slice(0, 2)) {
                if (items.length >= cap) break;
                items = mergeItems(items, await speciesCategoryItems(client, search, grand, name, cap, 1), cap);
            }
        }
    }
    if (items.length < cap) {
        const data = await client.commons({
            generator: "search",
            gsrsearch: `"${name}" filetype:bitmap`,
            gsrnamespace: "6",
            gsrlimit: "30",
            ...search.IMAGE_PROPS
        });
        const key = search.fold(name);
        const named = describe(search, data)
            .filter((page) => ` ${page.titleText} `.includes(` ${key} `) || page.categories.some((cat) => search.fold(cat) === key))
            .filter((page) => search.speciesPageAccepted(page, name))
            .map((page) => itemFromPage(page, "species"))
            .filter(Boolean);
        items = mergeItems(items, named, cap);
    }
    return { items: items.slice(0, cap), incomplete: client.failures() > 0 };
}

/** Revérifie des photos d'espèce déjà stockées avec leurs catégories et leur description. */
async function recheckSpeciesPhotos(entry, photos) {
    const search = await photoSearchReady;
    const titles = [...new Set((photos || []).map((photo) => normalizeFileTitle(photo?.title)).filter(Boolean))];
    const kept = new Set();
    for (let index = 0; index < titles.length; index += 20) {
        const data = await commonsQuery({ titles: titles.slice(index, index + 20).join("|"), ...imageProps(search) });
        for (const page of describe(search, data)) {
            if (search.speciesPageAccepted(page, entry.nomScientifique) && itemFromPage(page, "species")) {
                kept.add(normalizeFileTitle(page.title));
            }
        }
    }
    return (photos || []).filter((photo) => kept.has(normalizeFileTitle(photo?.title)));
}

async function collectThemed(entry, cap) {
    const search = await photoSearchReady;
    const kind = entry.kind;
    const result = await search.findThemedPhotos(
        { kind, name: entry.nomScientifique, commonName: entry.nomCommun, imageQuery: entry.imageQuery, country: entry.pays },
        {
            client: stockClient(search),
            cap,
            minItems: Math.min(READY, cap),
            deep: true,
            keep: (page) => Boolean(itemFromPage(page, kind)),
            toItem: (page) => itemFromPage(page, kind)
        }
    );
    return { items: result.items.slice(0, cap), incomplete: result.incomplete };
}

async function collectOutline(entry) {
    const outline = await outlineForEntry(entry);
    return outline ? [outline] : [];
}

async function collectFlag(entry) {
    const iso = String(entry.iso2 || "")
        .trim()
        .toLowerCase();
    if (!/^[a-z]{2}$/.test(iso)) return [];
    return [
        {
            title: `Flag:${iso}`,
            url: `https://flagcdn.com/w1280/${iso}.png`,
            thumbUrl: `https://flagcdn.com/w1280/${iso}.png`,
            artist: "flagcdn.com",
            license: "Public domain / country flag",
            licenseUrl: "https://flagcdn.com/",
            commonsPage: ""
        }
    ];
}

function mediaSearchName(entry) {
    return String(entry.imageQuery || entry.nomScientifique || entry.nomCommun || "").trim();
}

async function mediaCategoryItems(client, search, category, kind, cap) {
    const data = await client.commons({
        generator: "categorymembers",
        gcmtitle: `Category:${category}`,
        gcmtype: "file",
        gcmlimit: "40",
        ...imageProps(search)
    });
    const items = [];
    for (const page of describe(search, data)) {
        const item = itemFromPage(page, kind);
        if (item) items.push(item);
        if (items.length >= cap) break;
    }
    return items;
}

/** Réserve d’un type à filtre propre : dessins, cartes, panneaux, audio. */
async function collectMedia(entry, cap = TARGET) {
    const search = await photoSearchReady;
    const client = stockClient(search);
    const kind = entry.kind;
    const name = mediaSearchName(entry);
    if (!name) return { items: [], incomplete: false };
    let items = await mediaCategoryItems(client, search, name, kind, cap);
    if (items.length < cap) {
        const data = await client.commons({ list: "categorymembers", cmtitle: `Category:${name}`, cmtype: "subcat", cmlimit: "40" });
        const subs = (data?.query?.categorymembers || [])
            .map((member) => String(member.title || "").replace(/^Category:/, ""))
            .filter((title) => title && isUsefulSubcategory(title, kind));
        for (const sub of subs.slice(0, 8)) {
            if (items.length >= cap) break;
            items = mergeItems(items, await mediaCategoryItems(client, search, sub, kind, cap), cap);
        }
    }
    if (items.length < cap) {
        const filetypes = kind === "audio" ? "ogg|oga|mp3|wav|flac" : "bitmap|svg";
        const data = await client.commons({
            generator: "search",
            gsrsearch: `"${name}" filetype:${filetypes}`,
            gsrnamespace: "6",
            gsrlimit: "30",
            ...imageProps(search)
        });
        const found = describe(search, data)
            .map((page) => itemFromPage(page, kind))
            .filter(Boolean);
        items = mergeItems(items, found, cap);
    }
    return { items: items.slice(0, cap), incomplete: client.failures() > 0 };
}

function isFixedMediaKind(kind) {
    return kind === "flag" || kind === "map";
}

function isOwnFilterKind(kind) {
    return kind === "audio" || drawingKind(kind);
}

async function collectToday(entry, cap = TARGET) {
    if (entry.kind === "flag") return collectFlag(entry);
    if (entry.kind === "map") return collectOutline(entry);
    if (isOwnFilterKind(entry.kind)) return (await collectMedia(entry, cap)).items;
    if (isThemedKind(entry.kind)) return (await collectThemed(entry, cap)).items;
    return (await collectSpeciesToday(entry, cap)).items;
}

async function collectWide(entry, existing, cap = TARGET) {
    if (isFixedMediaKind(entry.kind)) return existing.slice(0, 1);
    if (drawingKind(entry.kind)) return existing.slice(0, 1);
    if (isOwnFilterKind(entry.kind)) return existing.slice(0, cap);
    if (isThemedKind(entry.kind)) return existing.slice(0, cap);
    return (await collectSpeciesWide(entry, existing, cap)).items;
}

function fixedLocalPhoto(entry) {
    const url = String(entry?.image || "").trim();
    if (!url.startsWith("/assets/") || url.includes("..")) return null;
    const ext = (url.match(/\.(svg|png|jpe?g|webp)$/i) || [])[1] || "png";
    const credit = entry.credit || {};
    return {
        title: `File:fixed-${crypto.createHash("sha256").update(url).digest("hex").slice(0, 16)}.${ext === "jpeg" ? "jpg" : ext}`,
        url,
        thumbUrl: url,
        artist: String(credit.artist || ""),
        license: String(credit.license || ""),
        licenseUrl: String(credit.licenseUrl || ""),
        commonsPage: String(credit.sourceUrl || credit.commonsPage || ""),
        creditLabel: String(credit.label || "")
    };
}

async function collectEntryPhotos(entry, { wide = true, cap = TARGET, seed = [] } = {}) {
    const fixed = fixedLocalPhoto(entry);
    if (fixed) return { today: [fixed], wide: [fixed], incomplete: false };
    if (isFixedMediaKind(entry.kind)) {
        const today = await collectToday(entry, cap);
        return { today, wide: today, incomplete: false };
    }
    if (isOwnFilterKind(entry.kind)) {
        const { items, incomplete } = await collectMedia(entry, cap);
        const kept = drawingKind(entry.kind) ? items.slice(0, 1) : items;
        return { today: kept, wide: kept, incomplete };
    }
    if (isThemedKind(entry.kind)) {
        const { items, incomplete } = await collectThemed(entry, cap);
        return { today: items, wide: items, incomplete };
    }
    const first = await collectSpeciesToday(entry, cap, seed);
    if (!wide || first.items.length >= cap) return { today: first.items, wide: first.items, incomplete: first.incomplete };
    const widened = await collectSpeciesWide(entry, first.items, cap);
    return { today: first.items, wide: widened.items, incomplete: first.incomplete || widened.incomplete };
}

module.exports = {
    TARGET,
    SEARCH_VERSION,
    photoSearchReady,
    storedTitleAccepted,
    recheckSpeciesPhotos,
    collectToday,
    collectWide,
    collectEntryPhotos,
    collectMedia,
    mergeItems
};
