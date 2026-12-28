/**
 * Client Wikimedia volontairement lent : une requête à la fois, pause fixe,
 * nouvel essai après 429, respect de maxlag.
 */
const USER_AGENT = "QuiQuiz/1.0 (educational species quiz; https://quiquiz.fr)";
const GAP_MS = Number(process.env.COMMONS_GAP_MS) || 400;

let lastAt = 0;
let chain = Promise.resolve();

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueue(task) {
    const run = chain.then(task, task);
    chain = run.then(
        () => undefined,
        () => undefined
    );
    return run;
}

async function throttle() {
    const wait = Math.max(0, lastAt + GAP_MS - Date.now());
    if (wait) await sleep(wait);
    lastAt = Date.now();
}

async function fetchJson(url, { tries = 4 } = {}) {
    return enqueue(async () => {
        let lastError = null;
        for (let attempt = 0; attempt < tries; attempt += 1) {
            await throttle();
            let response;
            try {
                response = await fetch(url, {
                    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
                    signal: AbortSignal.timeout(20000)
                });
            } catch (error) {
                lastError = error;
                await sleep(800 * (attempt + 1));
                continue;
            }
            if (response.status === 429 || response.status === 503) {
                const retry = Number(response.headers.get("retry-after")) || 4 + attempt * 2;
                await sleep(retry * 1000);
                continue;
            }
            if (!response.ok) {
                lastError = new Error(`HTTP ${response.status}`);
                await sleep(600 * (attempt + 1));
                continue;
            }
            const data = await response.json();
            const code = String(data?.error?.code || "");
            if (code === "maxlag" || code === "cirrussearch-too-busy-error" || /too-busy|ratelimit|maxlag/i.test(code)) {
                await sleep(2500 + attempt * 1500);
                continue;
            }
            if (data?.error) {
                lastError = new Error(code || "api");
                await sleep(800 * (attempt + 1));
                continue;
            }
            return data;
        }
        throw lastError || new Error("commons");
    });
}

function apiUrl(endpoint, params) {
    const url = new URL(endpoint);
    url.searchParams.set("format", "json");
    url.searchParams.set("maxlag", "5");
    for (const [key, value] of Object.entries(params || {})) {
        if (value != null && value !== "") url.searchParams.set(key, String(value));
    }
    return url.toString();
}

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";

async function commonsQuery(params) {
    return fetchJson(apiUrl(COMMONS, { action: "query", ...params }));
}

async function wikidataQuery(params) {
    return fetchJson(apiUrl(WIKIDATA, params));
}

async function wikipediaSummary(lang, title) {
    const encoded = encodeURIComponent(String(title || "").trim().replace(/\s+/g, "_"));
    if (!encoded) return null;
    try {
        return await fetchJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encoded}`, { tries: 2 });
    } catch {
        return null;
    }
}

module.exports = {
    USER_AGENT,
    GAP_MS,
    commonsQuery,
    wikidataQuery,
    wikipediaSummary,
    fetchJson,
    sleep
};
