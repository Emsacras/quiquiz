import { isLocalMediaUrl, kindForPhoto, markTitleRejected, metaForUrl, titleForUrl } from "./images.js";

const STORAGE_KEY = "quiquiz:reported:v1";

function loadReported() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((t) => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function saveReported(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 400)));
  } catch {
    /* ignore */
  }
}

export function hydrateReportedTitles() {
  for (const title of loadReported()) markTitleRejected(title);
}

export function rememberReportedLocally(title) {
  const clean = String(title || "").trim();
  if (!clean) return;
  markTitleRejected(clean);
  const list = loadReported();
  if (!list.includes(clean)) {
    list.push(clean);
    saveReported(list);
  }
}

export function wasReportedLocally(title) {
  const clean = String(title || "").trim();
  if (!clean) return false;
  return loadReported().includes(clean);
}

async function postReport(body) {
  try {
    const res = await fetch("/api/reports", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    if (res.status === 401) return { ok: false, error: "auth" };
    if (res.status === 429) return { ok: false, error: "rate" };
    if (!res.ok) return { ok: false, error: "report" };
    return { ok: true };
  } catch {
    return { ok: false, error: "report" };
  }
}

/**
 * Auto-validation : bonne réponse + image non signalée (localement).
 * Les autres joueurs peuvent encore signaler ensuite.
 */
export function confirmGoodImage({ name, title, url, answer } = {}) {
  const cleanName = String(name || "").trim();
  const cleanTitle = String(title || "").trim();
  const cleanAnswer = String(answer || "").trim();
  const source = String(url || "").trim();
  if (!cleanName || !cleanTitle || !cleanAnswer || !source) return;
  if (source.includes("placeholder")) return;
  // Images déjà validées / hébergées localement : pas de re-confirm.
  if (isLocalMediaUrl(source)) return;
  if (wasReportedLocally(cleanTitle)) return;
  void (async () => {
    const grantRes = await fetch("/api/image-grant", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        name: cleanName,
        title: cleanTitle,
        answer: cleanAnswer,
        kind: kindForPhoto(cleanName, source),
      }),
    });
    if (!grantRes.ok) return;
    const grant = await grantRes.json().catch(() => null);
    if (!grant?.token) return;
    await fetch("/api/confirm-image", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        name: cleanName,
        title: cleanTitle,
        token: grant.token,
      }),
    });
  })().catch(() => {});
}

function photoKey(url) {
  const title = metaForUrl(url).title || titleForUrl(url);
  return title ? String(title).replace(/_/g, " ") : String(url || "");
}

/** Photos de la même réponse qui ne sont pas déjà affichées ou essayées. */
export function replacementPhotos(urls, used = []) {
  const seen = new Set((used || []).filter(Boolean).map(photoKey));
  const out = [];
  for (const url of urls || []) {
    if (!url) continue;
    const key = photoKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url);
  }
  return out;
}

export function attachReportControl(host, options = {}) {
  if (!host) return;
  host.querySelector("[data-report-mod]")?.remove();

  const name = String(options.name || "").trim();
  const url = options.url || "";
  if (!name || !url || String(url).includes("placeholder")) return;

  const meta = metaForUrl(url);
  const title = options.title || meta.title || titleForUrl(url);
  if (!title) return;

  const validated = Boolean(
    options.validated || meta.validated || isLocalMediaUrl(url),
  );

  const bar = document.createElement("div");
  bar.className = "report-mod";
  bar.dataset.reportMod = "true";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "report-btn";
  btn.textContent = "Signaler";
  btn.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!window.confirm("Signaler cette image comme incorrecte ou inappropriée ?")) return;
    btn.disabled = true;
    const posted = await postReport({
      name,
      title,
      url: meta.sourceUrl || url,
      categoryId: options.categoryId || "",
    });
    if (!posted.ok) {
      btn.disabled = false;
      window.alert(
        posted.error === "auth"
          ? "Connecte-toi pour signaler une image."
          : posted.error === "rate"
            ? "Patiente un instant avant de signaler à nouveau."
            : "Le signalement n’a pas pu être envoyé.",
      );
      return;
    }
    // Validée : pas de rejet local (sinon hydrateReportedTitles la retirerait du pool).
    if (!validated) rememberReportedLocally(title);
    bar.remove();
    // Validée ou non : une autre photo de la même réponse. Le signalement reste en modération.
    options.onReported?.({ title, name, url, host, validated });
  });
  bar.appendChild(btn);
  host.appendChild(bar);
}
