/**
 * Recherche de photos pour la réserve des tests.
 * `today` reprend les sources actuelles du site.
 * `wide` ajoute sous-catégories Commons, recherche par nom scientifique
 * et Wikipédia dans d'autres langues.
 */
const { commonsQuery, wikidataQuery, wikipediaSummary } = require("./commonsClient");
const {
    normalizeFileTitle,
    isUsefulSubcategory,
    isReusableLicense,
    kindAcceptsTitle,
    licenseLabel,
    creditFromExtmetadata,
    isFlagTitle
} = require("./testPhotoFilter");

const TARGET = 20;
const WIKI_LANGS_TODAY = ["fr", "en"];
const WIKI_LANGS_WIDE = ["de", "es", "it", "nl", "pt", "pl", "sv", "ca"];

function isHttps(value) {
    return typeof value === "string" && value.startsWith("https://");
}

function categoryTitle(name) {
    return `Category:${String(name || "")
        .trim()
        .replace(/\s+/g, "_")}`;
}

function binomialName(scientificName) {
    const parts = String(scientificName || "")
        .trim()
        .split(/\s+/);
    if (parts.length <= 2) return "";
    return parts.slice(0, 2).join(" ");
}

function fileFromWikiUrl(url) {
    try {
        const parsed = new URL(url);
        const thumb = parsed.pathname.match(/\/wikipedia\/commons\/thumb\/[^/]+\/[^/]+\/([^/]+)\//);
        const plain = parsed.pathname.match(/\/wikipedia\/(?:commons|[a-z-]+)\/[^/]+\/[^/]+\/([^/]+)$/);
        const file = decodeURIComponent((thumb || plain)?.[1] || "").replace(/_/g, " ");
        if (!file) return "";
        return `File:${file}`;
    } catch {
        return "";
    }
}

function itemFromPage(page, kind, { requireHint = false, allowAnyLicense = false, extraNeedles = null } = {}) {
    const title = normalizeFileTitle(page?.title);
    if (!kindAcceptsTitle(kind, title, { requireHint, extraNeedles })) return null;
    const info = page?.imageinfo?.[0];
    if (!info) return null;
    const mime = String(info.mime || "");
    if (kind === "map") {
        if (mime && !/^image\/(jpeg|png|svg\+xml)$/i.test(mime)) return null;
    } else if (kind !== "flag") {
        if (mime && !/^image\/(jpeg|png)$/i.test(mime)) return null;
    }
    if (info.width && info.height && Math.min(info.width, info.height) < 120) return null;
    const license = licenseLabel(info.extmetadata);
    if (!allowAnyLicense && kind !== "flag" && !isReusableLicense(license)) return null;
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

async function resolveTitles(titles, kind, options = {}) {
    const items = [];
    const unique = [...new Set((titles || []).map(normalizeFileTitle).filter(Boolean))];
    for (let index = 0; index < unique.length; index += 10) {
        const batch = unique.slice(index, index + 10);
        let data;
        try {
            data = await commonsQuery({
                titles: batch.join("|"),
                prop: "imageinfo",
                iiprop: "url|thumburl|mime|size|extmetadata",
                iiextmetadatafilter: "LicenseShortName|License|Artist|Credit|LicenseUrl|UsageTerms",
                iiurlwidth: "1400"
            });
        } catch {
            continue;
        }
        for (const page of Object.values(data?.query?.pages || {})) {
            const item = itemFromPage(page, kind, options);
            if (item) items.push(item);
        }
    }
    return items;
}

async function categoryFiles(category, kind, limit, options = {}) {
    const titles = [];
    let cont = "";
    while (titles.length < limit) {
        let data;
        try {
            data = await commonsQuery({
                generator: "categorymembers",
                gcmtitle: category,
                gcmtype: "file",
                gcmlimit: "40",
                gcmcontinue: cont,
                prop: "imageinfo",
                iiprop: "url|thumburl|mime|size|extmetadata",
                iiextmetadatafilter: "LicenseShortName|License|Artist|Credit|LicenseUrl|UsageTerms",
                iiurlwidth: "1400"
            });
        } catch {
            break;
        }
        for (const page of Object.values(data?.query?.pages || {})) {
            const item = itemFromPage(page, kind, options);
            if (item) titles.push(item);
            if (titles.length >= limit) break;
        }
        cont = data?.continue?.gcmcontinue || "";
        if (!cont) break;
    }
    return titles;
}

async function listSubcats(category, limit) {
    const titles = [];
    let cont = "";
    while (titles.length < limit) {
        let data;
        try {
            data = await commonsQuery({
                list: "categorymembers",
                cmtitle: category,
                cmtype: "subcat",
                cmlimit: "40",
                cmcontinue: cont
            });
        } catch {
            break;
        }
        for (const member of data?.query?.categorymembers || []) {
            if (typeof member.title === "string" && isUsefulSubcategory(member.title)) titles.push(member.title);
            if (titles.length >= limit) break;
        }
        cont = data?.continue?.cmcontinue || "";
        if (!cont) break;
    }
    return titles;
}

async function searchFiles(query, kind, limit, options = {}) {
    let data;
    try {
        data = await commonsQuery({
            list: "search",
            srsearch: `${query} filetype:bitmap`,
            srnamespace: "6",
            srlimit: String(Math.min(30, Math.max(limit, 10)))
        });
    } catch {
        return [];
    }
    const titles = (data?.query?.search || []).map((hit) => hit.title).filter(Boolean);
    if (titles.length) return resolveTitles(titles.slice(0, limit), kind, options);
    // La recherche Cirrus est parfois saturée : les catégories restent disponibles.
    return categoryFiles(categoryTitle(query), kind, limit, options);
}

function babyNeedles(entry) {
    if (entry.kind !== "baby") return null;
    const generic = new Set(["baby", "young", "chick", "puppy", "lamb", "calf", "foal", "kitten", "juvenile"]);
    const words = `${entry.nomCommun} ${entry.nomScientifique} ${entry.imageQuery}`
        .toLowerCase()
        .split(/[^a-zàâäéèêëïîôùûüç0-9]+/i)
        .filter((word) => word.length >= 4 && !generic.has(word));
    if (entry.nomCommun) words.push(String(entry.nomCommun).toLowerCase());
    if (entry.imageQuery && !generic.has(String(entry.imageQuery).toLowerCase())) {
        words.push(String(entry.imageQuery).toLowerCase());
    }
    return [...new Set(words)];
}

function categoryGuesses(entry) {
    const scientific = entry.nomScientifique;
    const common = entry.nomCommun;
    const hint = entry.imageQuery;
    const guesses = [];
    if (hint && entry.kind !== "baby") guesses.push(hint, `${hint}s`);
    if (entry.kind === "baby") {
        if (hint) guesses.push(`${hint}s`, hint);
        if (common && hint) guesses.push(`${common} ${hint}`);
    }
    if (entry.kind === "leaf" && scientific) {
        guesses.push(`Leaves of ${scientific}`, `${scientific} leaves`, `Leaves of ${common}`);
    }
    if (entry.kind === "cloud") {
        guesses.push(scientific, `${scientific} clouds`, `${scientific} cloud`);
    }
    if (entry.kind === "fossil") guesses.push(scientific, `${scientific} fossils`, common);
    if (entry.kind === "shell") guesses.push(scientific, `${common} shells`, common);
    if (entry.kind === "track") guesses.push(hint, `${common} tracks`, `${scientific} tracks`);
    if (entry.kind === "fruit") guesses.push(common, `${common}s`, scientific);
    if (entry.kind === "mineral") guesses.push(scientific, common);
    if (entry.kind === "capital") guesses.push(scientific, `${scientific} skylines`, entry.pays ? `${scientific} ${entry.pays}` : "");
    if (scientific) guesses.push(scientific);
    return [...new Set(guesses.map((value) => String(value || "").trim()).filter(Boolean))];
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

async function wikiImage(lang, title, kind, options = {}) {
    const summary = await wikipediaSummary(lang, title);
    if (!summary || summary.type === "disambiguation") return null;
    const source = summary.originalimage?.source || summary.thumbnail?.source || "";
    const fileTitle = fileFromWikiUrl(source);
    if (!fileTitle) return null;
    const items = await resolveTitles([fileTitle], kind, options);
    return items[0] || null;
}

async function wikidataCategory(scientificName) {
    try {
        const search = await wikidataQuery({
            action: "wbsearchentities",
            search: scientificName,
            language: "en",
            type: "item",
            limit: "5"
        });
        const epithet = scientificName.trim().split(/\s+/).pop().toLowerCase();
        const hit = (search.search || []).find((item) => String(item.label || item.description || "").toLowerCase().includes(epithet));
        if (!hit?.id) return "";
        const claims = await wikidataQuery({
            action: "wbgetclaims",
            entity: hit.id,
            property: "P373"
        });
        const value = claims?.claims?.P373?.[0]?.mainsnak?.datavalue?.value;
        return typeof value === "string" ? value : "";
    } catch {
        return "";
    }
}

function themedQueries(entry) {
    const scientific = entry.nomScientifique;
    const common = entry.nomCommun;
    const hint = entry.imageQuery;
    const kind = entry.kind;
    if (kind === "capital") {
        return [`${scientific} skyline`, `${scientific} cityscape`, entry.pays ? `${scientific} ${entry.pays}` : "", `${scientific} city`, scientific];
    }
    if (kind === "mineral") return [`${scientific} mineral`, `${scientific} crystal`, `${scientific} gemstone`, scientific];
    if (kind === "fruit") return [`${common} fruit`, `${common} vegetable`, `${common} légume`, common, scientific];
    if (kind === "baby") {
        return [
            hint && scientific ? `${scientific} ${hint}` : "",
            hint || "",
            common ? `${common} animal` : "",
            scientific ? `${scientific} young` : "",
            scientific ? `${scientific} baby` : ""
        ];
    }
    if (kind === "leaf") {
        return [
            scientific ? `${scientific} leaf` : "",
            scientific ? `${scientific} leaves` : "",
            common ? `${common} feuille` : "",
            common ? `${common} leaf` : "",
            scientific ? `${scientific} needles` : ""
        ];
    }
    if (kind === "cloud") return [`${scientific} cloud`, `${common} nuage`, scientific, common];
    if (kind === "fossil") return [`${scientific} fossil`, `${common} fossile`, scientific, `${common} fossil`];
    if (kind === "shell") return [hint, `${scientific} shell`, `${common} coquillage`, `${common} shell`, scientific];
    if (kind === "track") {
        return [hint, `${scientific} track`, `${common} empreinte`, `${common} track`, `${common} footprint`, `${scientific} footprint`];
    }
    return [scientific, common];
}

function mapCategories(countryName) {
    const name = String(countryName || "")
        .trim()
        .replace(/_/g, " ");
    return [
        `Category:SVG blank maps of ${name}`,
        `Category:Blank SVG maps of ${name}`,
        `Category:Blank maps of ${name}`,
        `Category:Outline maps of ${name}`,
        `Category:Location maps of ${name}`
    ];
}

async function collectMaps(entry, cap) {
    let items = [];
    for (const category of mapCategories(entry.nomScientifique || entry.nomCommun)) {
        if (items.length >= cap) break;
        items = mergeItems(items, await categoryFiles(category, "map", cap, { allowAnyLicense: true }), cap);
    }
    if (items.length < 1) {
        const name = entry.nomScientifique || entry.nomCommun;
        for (const query of [`${name} blank map`, `${name} outline map`, `${name} location map`]) {
            items = mergeItems(items, await searchFiles(query, "map", 12, { allowAnyLicense: true }), cap);
            if (items.length >= 1) break;
        }
    }
    return items.filter((item) => !isFlagTitle(item.title));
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

async function collectSpeciesToday(entry, cap) {
    const name = entry.nomScientifique;
    let items = await categoryFiles(categoryTitle(name), "species", cap);
    if (items.length < 20) {
        const subs = (await listSubcats(categoryTitle(name), 30)).slice(0, 6);
        for (const sub of subs) {
            if (items.length >= cap) break;
            items = mergeItems(items, await categoryFiles(sub, "species", 20), cap);
        }
    }
    const shortName = binomialName(name);
    if (items.length < 12 && shortName) {
        items = mergeItems(items, await categoryFiles(categoryTitle(shortName), "species", cap), cap);
    }
    if (items.length < 12) {
        const alias = await wikidataCategory(name);
        if (alias && alias.replace(/_/g, " ").toLowerCase() !== name.toLowerCase()) {
            items = mergeItems(items, await categoryFiles(categoryTitle(alias), "species", cap), cap);
        }
    }
    if (items.length < 1) {
        for (const lang of WIKI_LANGS_TODAY) {
            const wiki = await wikiImage(lang, name, "species");
            if (wiki) {
                items = mergeItems(items, [wiki], cap);
                break;
            }
        }
    }
    return items;
}

async function collectThemedToday(entry, cap) {
    let items = [];
    const hintOpts = {
        requireHint: entry.kind === "baby" || entry.kind === "leaf" || entry.kind === "track",
        extraNeedles: null
    };
    for (const query of themedQueries(entry).filter(Boolean)) {
        if (items.length >= cap) break;
        items = mergeItems(items, await searchFiles(query, entry.kind, 12, hintOpts), cap);
    }
    if (items.length < cap) {
        for (const guess of categoryGuesses(entry)) {
            if (items.length >= cap) break;
            items = mergeItems(items, await categoryFiles(categoryTitle(guess), entry.kind, Math.min(cap, 16), hintOpts), cap);
        }
    }
    if (items.length < 1) {
        const langs = entry.kind === "capital" ? ["en", "fr"] : ["fr"];
        const title = entry.kind === "fruit" ? entry.nomCommun : entry.nomScientifique || entry.nomCommun;
        for (const lang of langs) {
            const wiki = await wikiImage(lang, title, entry.kind);
            if (wiki) {
                items = mergeItems(items, [wiki], cap);
                break;
            }
        }
    }
    if (items.length < 1 && entry.kind !== "capital") {
        items = mergeItems(items, await collectSpeciesToday(entry, cap), cap);
    }
    return items;
}

async function collectToday(entry, cap = TARGET) {
    if (entry.kind === "flag") return collectFlag(entry);
    if (entry.kind === "map") return collectMaps(entry, 1);
    if (entry.kind === "species") return collectSpeciesToday(entry, cap);
    return collectThemedToday(entry, cap);
}

async function collectWide(entry, existing, cap = TARGET) {
    if (entry.kind === "flag" || entry.kind === "map") return existing.slice(0, 1);
    let items = [...existing];
    const name = entry.nomScientifique;
    const requireHint = false;

    if (items.length < cap) {
        const roots = [categoryTitle(name)];
        const shortName = binomialName(name);
        if (shortName) roots.push(categoryTitle(shortName));
        for (const root of roots) {
            const subs = await listSubcats(root, 40);
            for (const sub of subs.slice(0, 12)) {
                if (items.length >= cap) break;
                items = mergeItems(
                    items,
                    await categoryFiles(sub, entry.kind === "species" ? "species" : entry.kind, 16, { requireHint }),
                    cap
                );
            }
            if (items.length >= cap) break;
        }
    }

    if (items.length < cap) {
        const queries = [];
        if (entry.kind === "species") {
            queries.push(name);
            if (entry.nomCommun) queries.push(entry.nomCommun);
        } else {
            queries.push(...categoryGuesses(entry));
            queries.push(...themedQueries(entry));
            queries.push(`${name} ${entry.imageQuery || ""}`.trim());
        }
        for (const query of queries.filter(Boolean)) {
            if (items.length >= cap) break;
            items = mergeItems(items, await searchFiles(query, entry.kind, 16, { requireHint }), cap);
        }
    }

    if (items.length < cap) {
        const titles = [name, entry.nomCommun].filter(Boolean);
        for (const lang of WIKI_LANGS_WIDE) {
            if (items.length >= cap) break;
            for (const title of titles) {
                const wiki = await wikiImage(lang, title, entry.kind, { requireHint });
                if (wiki) items = mergeItems(items, [wiki], cap);
            }
        }
    }
    return items.filter((item) => entry.kind !== "map" || !isFlagTitle(item.title));
}

async function collectEntryPhotos(entry, { wide = true, cap = TARGET } = {}) {
    const today = await collectToday(entry, cap);
    if (!wide) return { today, wide: today };
    if (entry.kind === "flag" || entry.kind === "map") return { today, wide: today };
    if (today.length >= cap) return { today, wide: today };
    const widened = await collectWide(entry, today, cap);
    return { today, wide: widened };
}

module.exports = {
    TARGET,
    collectToday,
    collectWide,
    collectEntryPhotos,
    mergeItems
};
