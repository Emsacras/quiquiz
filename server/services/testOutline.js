/**
 * Contours fixes Natural Earth pour la réserve des tests.
 * Le fichier local porte le nom du pays ; le SVG servi n'en garde que la forme.
 */
const fs = require("fs");
const path = require("path");
const { config } = require("../config");

const OUTLINE_URL = /^\/assets\/contours\/([a-z0-9]+(?:-[a-z0-9]+)*)\.svg$/;

let outlinesModule = null;

function loadOutlines() {
    if (!outlinesModule) outlinesModule = import("../../public/js/country-outlines.js");
    return outlinesModule;
}

function outlineSlug(name) {
    return String(name || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function outlineTitle(slug) {
    return `Outline:${slug}`;
}

function outlineFile(url) {
    const match = OUTLINE_URL.exec(String(url || ""));
    if (!match) return "";
    const file = path.join(config.publicRoot, "assets", "contours", `${match[1]}.svg`);
    return fs.existsSync(file) ? file : "";
}

function isEntryOutline(entry, photo) {
    const slug = outlineSlug(entry?.nomScientifique);
    if (!slug || !photo) return false;
    return photo.title === outlineTitle(slug) && photo.url === `/assets/contours/${slug}.svg` && Boolean(outlineFile(photo.url));
}

async function outlineForEntry(entry) {
    const outlines = await loadOutlines();
    const name = entry?.nomScientifique || "";
    const url = outlines.countryOutlineUrl(name);
    if (!url || !outlineFile(url)) return null;
    return {
        title: outlineTitle(outlines.countryOutlineSlug(name)),
        url,
        thumbUrl: url,
        artist: "Natural Earth",
        license: "domaine public",
        licenseUrl: outlines.COUNTRY_OUTLINE_SOURCE,
        commonsPage: "",
        creditLabel: outlines.COUNTRY_OUTLINE_CREDIT
    };
}

/** Reconstruit le SVG à partir du seul tracé, sans attribut ni commentaire d'origine. */
function neutralOutlineSvg(source) {
    const text = String(source || "");
    const paths = text.match(/<path\b[^>]*>/g) || [];
    if (paths.length !== 1) return null;
    const d = /\sd="([^"]*)"/.exec(paths[0])?.[1] || "";
    const stroke = /\sstroke-width="([^"]*)"/.exec(paths[0])?.[1] || "";
    if (!/^M[0-9.,\- MlLz]+$/.test(d)) return null;
    if (!/^\d+(?:\.\d+)?$/.test(stroke)) return null;
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">' +
        '<rect width="800" height="600" fill="#eef3fb"/>' +
        `<path fill="#1f3f7a" stroke="#1f3f7a" stroke-width="${stroke}" stroke-linejoin="round" d="${d}"/>` +
        "</svg>\n"
    );
}

async function serveOutline(entry, photo) {
    const outlines = await loadOutlines();
    const expected = outlines.countryOutlineUrl(entry?.nomScientifique);
    if (!expected || photo?.url !== expected) return null;
    const file = outlineFile(expected);
    if (!file) return null;
    const svg = neutralOutlineSvg(fs.readFileSync(file, "utf8"));
    return svg ? Buffer.from(svg, "utf8") : null;
}

module.exports = {
    outlineSlug,
    outlineFile,
    isEntryOutline,
    outlineForEntry,
    neutralOutlineSvg,
    serveOutline
};
