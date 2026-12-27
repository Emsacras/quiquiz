/**
 * Filtres automatiques des photos de test : pas de carte, drapeau, logo,
 * dessin ni peinture. Les contours et les drapeaux gardent leur image unique.
 */

const PHOTO_REJECT =
    /distribution|r[ée]partition|verbreitung|locator|drawing|dessin|illustration|illustrated|diagram|schematic|lithograph|engraving|gravure|watercolor|watercolour|aquarelle|painting|peinture|\boil on\b|artwork|sculpture|statue|cladogram|spectrogram|sonogram|\bmaps?\b|\bcartes?\b|\bkarte\b|\brange\b|\bicon\b|\blogo\b|\bflags?\b|\bdrapeaux?\b|coat of arms|blason|\bstamp\b|timbre|\bplate\b|herbarium|planche/i;

const MAP_FILE_REJECT =
    /province|department|d[ée]partement|arrondissement|municip|communes?\b|county|oblast|canton|district|electoral|election|[ée]lection|population|language|religion|climate|satellite|relief|orthophoto|historical|history|histoire|flag map|locator map of|highlighted|globe scheme|subdivisions?|\bregions?\b|r[ée]gions?\b|states of|borders of (states|provinces|regions|departments|communes)|gemeinden|kommunen|prefectur|\badm\b|overseas territories|maploc|basemap|physical map|topograph|\bflags?\b|\bdrapeaux?\b/i;

const SUBCAT_REJECT =
    /distribution|r[ée]partition|verbreitung|\bmaps?\b|\bcartes?\b|\beggs?\b|\bnests?\b|skeleton|skull|anatomy|artwork|\bin art\b|stamp|icon|logo|diagram|cultural|\bvideos?\b|\baudio\b|\bcalls?\b|\bsongs?\b|sonogram|spectrogram|drawings?|illustrations?|paintings?|flags?/i;

const KIND_HINT = {
    leaf: /\b(leaf|leaves|leaflet|needles?|feuille|feuilles|aiguille)\b/i,
    baby: /\b(baby|babies|juvenile|chick|chicks|chicken|lamb|lambs|calf|calves|foal|foals|kitten|kittens|puppy|puppies|cub|cubs|hatchling|nestling|poussin d|veau|poulain|chaton|chiot|agneau|chevreau|porcelet|caneton|oison|cygneau|larva|tadpole|fawn|cria|pup|pups)\b/i,
    track: /\b(track|tracks| footprint|empreinte|trace|traces|paw| scat|dropping|pellet|nid|nest|burrow|terrier)\b/i,
    fossil: /\b(fossils?|fossiles?)\b/i,
    shell: /\b(shells?|coquillages?|coquilles?|valve)\b/i,
    cloud: /\b(clouds?|nuages?|cumulus|cirrus|stratus|nimbus|altocumulus|altostratus|cirrocumulus|cirrostratus|stratocumulus|nimbostratus|cumulonimbus)\b/i,
    fruit: /\b(fruit|fruits|vegetable|vegetables|l[ée]gumes?|apple|tomato|potato|onion|carrot)\b/i,
    mineral: /\b(minerals?|crystal|crystals|gemstones?|specimen|rock|minerai|cristal)\b/i,
    capital: /\b(skyline|cityscape|city|downtown|panorama|cathedral|square|bridge)\b/i
};

const KIND_REJECT = {
    leaf: /\b(flag|logo|map|person|portrait|trunk only|bark only|acorn only)\b/i,
    baby: /\b(flag|logo|map|skeleton|skull|meat|cooked|dish|adult only|nicolas|peinture|tableau|half poussin)\b/i,
    track: /\b(flag|logo|toy|cartoon|portrait|taxidermy)\b/i,
    fossil: /\b(flag|logo|toy|lego|cartoon)\b/i,
    shell: /\b(flag|logo|toy|lego|cartoon)\b/i,
    cloud: /\b(flag|logo|map|person|portrait|diagram)\b/i,
    fruit: /\b(flag|map|person|portrait|logo|recipe|cooked)\b/i,
    mineral: /\b(jewelry|jewellery|necklace|bracelet|person|portrait|logo|flag|map|coin|banknote)\b/i,
    capital: /\b(flag|map|locator|coat of arms|person|portrait|logo|metro line)\b/i,
    species: /\b(flag|logo|map of)\b/i
};

function normalizeFileTitle(title) {
    let value = String(title || "")
        .trim()
        .replace(/_/g, " ");
    if (!value) return "";
    if (/^file:/i.test(value)) value = `File:${value.slice(5).trim()}`;
    return value.replace(/\s+/g, " ");
}

function fileBase(title) {
    const clean = normalizeFileTitle(title);
    return clean.replace(/^File:/i, "");
}

function isFlagTitle(title) {
    const clean = normalizeFileTitle(title);
    if (/^Flag:[a-z]{2}$/i.test(clean)) return true;
    if (!clean.startsWith("File:")) return false;
    return /^Flag of /i.test(fileBase(clean));
}

function isMapTitle(title) {
    const clean = normalizeFileTitle(title);
    if (!clean.startsWith("File:")) return false;
    const file = fileBase(clean);
    if (!/\.(jpe?g|png|svg)$/i.test(file)) return false;
    if (isFlagTitle(clean)) return false;
    return !MAP_FILE_REJECT.test(file);
}

function isPhotoTitle(title) {
    const clean = normalizeFileTitle(title);
    if (!clean.startsWith("File:")) return false;
    const file = fileBase(clean);
    if (!/\.(jpe?g|png)$/i.test(file)) return false;
    if (isFlagTitle(clean)) return false;
    return !PHOTO_REJECT.test(file);
}

function isUsefulSubcategory(title) {
    return !SUBCAT_REJECT.test(String(title || "").replace(/^Category:/i, ""));
}

function stripHtml(value) {
    return String(value || "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function licenseLabel(extmetadata) {
    const meta = extmetadata || {};
    return stripHtml(meta.LicenseShortName?.value || meta.License?.value || meta.UsageTerms?.value || "");
}

/**
 * Réemploi avec crédit : CC0, CC BY, CC BY-SA, et domaine public
 * (équivalent à CC0 pour le crédit). GFDL seul, NC et ND sont refusés.
 */
function isReusableLicense(label) {
    const text = String(label || "")
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (!text) return false;
    if (/\b(nc|nd|non commercial|no derivatives|gfdl)\b/.test(text) && !/cc by/.test(text)) return false;
    if (/\bcc0\b|cc zero|public domain|\bpd\b|domaine public|no restrictions/.test(text)) return true;
    if (/cc by sa|cc by-sa|creativecommons attribution share/.test(text)) return true;
    if (/cc by\b|creativecommons attribution(?! share)/.test(text) && !/\bnc\b|\bnd\b/.test(text)) return true;
    return false;
}

function kindAcceptsTitle(kind, title, { requireHint = false, extraNeedles = null } = {}) {
    const clean = normalizeFileTitle(title);
    const file = fileBase(clean);
    if (kind === "flag") return isFlagTitle(clean);
    if (kind === "map") return isMapTitle(clean);
    if (!isPhotoTitle(clean)) return false;
    const reject = KIND_REJECT[kind] || KIND_REJECT.species;
    if (reject && reject.test(file)) return false;
    const hint = KIND_HINT[kind];
    // Une recherche large (nom scientifique seul) doit encore coller au sujet
    // du quiz : une feuille, une trace, un fossile, etc.
    if (requireHint && hint && !hint.test(file)) return false;
    if (kind === "baby" && extraNeedles && extraNeedles.length) {
        const blob = file.toLowerCase();
        if (!extraNeedles.some((needle) => needle && blob.includes(needle))) return false;
    }
    return true;
}

function creditFromExtmetadata(extmetadata, title) {
    const meta = extmetadata || {};
    const license = licenseLabel(meta);
    const artist = stripHtml(meta.Artist?.value || meta.Credit?.value || "");
    const licenseUrl = String(meta.LicenseUrl?.value || "").trim();
    const commonsPage = title
        ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(title).replace(/\s+/g, "_"))}`
        : "";
    return {
        artist: artist.slice(0, 200),
        license: license.slice(0, 80),
        licenseUrl: licenseUrl.startsWith("https://") ? licenseUrl : "",
        commonsPage
    };
}

module.exports = {
    PHOTO_REJECT,
    normalizeFileTitle,
    isFlagTitle,
    isMapTitle,
    isPhotoTitle,
    isUsefulSubcategory,
    isReusableLicense,
    kindAcceptsTitle,
    licenseLabel,
    creditFromExtmetadata,
    stripHtml
};
