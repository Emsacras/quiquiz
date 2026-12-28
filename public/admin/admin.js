import {
  getSpeciesImages,
  pickRandomImage,
  setCapitalImages,
  setFlagImages,
  setFruitImages,
  setMineralImages,
  setOutlineMaps,
  setSafeFish,
} from "../js/images.js";
import { flattenCatalogLeaves, normalizeCatalog } from "../js/catalog-nav.js";
import { isThemedKind } from "../js/photo-search.js";
import { moderationErrorMessage } from "../js/moderation-errors.js";

const KIND_BY_QUIZ = {
  "drapeaux-monde": "flag",
  "pays-monde": "map",
  "capitales-monde": "capital",
  "rochers-mineraux": "mineral",
  "fruits-legumes": "fruit",
  "bebes-animaux": "baby",
  "feuilles-arbres": "leaf",
  nuages: "cloud",
  fossiles: "fossil",
  coquillages: "shell",
  "traces-animaux": "track",
};

const KIND_LABELS = {
  baby: "Bébés",
  leaf: "Feuilles",
  track: "Traces",
  fruit: "Fruits et légumes",
  fossil: "Fossiles",
  shell: "Coquillages",
  cloud: "Nuages",
  mineral: "Minéraux",
  capital: "Capitales",
};

function kindForQuiz(id) {
  return KIND_BY_QUIZ[String(id || "").trim()] || "species";
}

function kindForEntry(entry) {
  const fileId = String(entry?.fichier || "").replace(/^.*\//, "").replace(/\.json$/i, "");
  return KIND_BY_QUIZ[fileId] || kindForQuiz(entry?.id);
}

function currentKind() {
  return state.category?._entry ? kindForEntry(state.category._entry) : kindForQuiz(state.category?.id);
}

function splitPoolName(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^([a-z]+)::(.+)$/);
  if (match && isThemedKind(match[1])) return { kind: match[1], name: match[2] };
  return { kind: "", name: raw };
}

function displayPoolName(value) {
  const { kind, name } = splitPoolName(value);
  return kind ? `${name} (${KIND_LABELS[kind]})` : name;
}

const QUIZ_BASE = "/";
const PLACEHOLDER =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect fill="#d7e4f7" width="100%" height="100%"/><text x="50%" y="50%" fill="#5a6a86" font-size="14" text-anchor="middle" dy=".3em">…</text></svg>`
  );

const gate = document.getElementById("gate");
const app = document.getElementById("app");
const panel = document.getElementById("panel");
const nav = document.getElementById("nav");

const state = {
  tab: "browse",
  view: "home", // home | category | species
  catalog: null,
  quizEntries: [],
  category: null,
  species: null,
  validatedByName: new Map(),
  categoryByFile: new Map(),
  nameToCategoryIds: null,
  scrollGroupId: "",
  flash: null,
};

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function post(path, body) {
  return api(`/api/admin/photos/${path}`, {
    method: "POST",
    body: JSON.stringify(body || {}),
  });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function showModerationError(code, status) {
  const text = moderationErrorMessage(code, status);
  setFlash("err", text);
  const panel = document.getElementById("panel");
  if (panel) {
    panel.querySelectorAll(".flash").forEach((node) => node.remove());
    renderFlash(panel);
  }
  window.alert(text);
}

function setFlash(kind, text) {
  state.flash = kind && text ? { kind, text } : null;
}

function renderFlash(container) {
  if (!state.flash || !container) return;
  const box = el(
    "p",
    state.flash.kind === "ok" ? "flash flash--ok" : "flash flash--err",
    state.flash.text
  );
  box.setAttribute("role", "status");
  if (container.firstChild) container.insertBefore(box, container.firstChild);
  else container.appendChild(box);
  state.flash = null;
}

function openLightbox(url, caption = "") {
  const root = document.getElementById("lightbox");
  const img = document.getElementById("lightboxImg");
  const cap = document.getElementById("lightboxCaption");
  if (!root || !img || !url || url === PLACEHOLDER) return;
  img.src = url;
  img.alt = caption || "Aperçu";
  if (cap) cap.textContent = caption || "";
  root.hidden = false;
  root.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  const root = document.getElementById("lightbox");
  const img = document.getElementById("lightboxImg");
  if (!root) return;
  root.hidden = true;
  root.classList.add("hidden");
  if (img) img.removeAttribute("src");
  document.body.style.overflow = "";
}

function bindZoom(img, url, caption) {
  if (!img || !url || url === PLACEHOLDER) return;
  img.classList.add("is-zoomable");
  img.title = "Cliquer pour agrandir";
  img.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openLightbox(url, caption);
  });
}

function quizUrl(file) {
  const clean = String(file || "").replace(/^\.\//, "").replace(/^\/+/, "");
  return new URL(clean, window.location.origin + QUIZ_BASE).pathname;
}

function flattenCatalogEntries(catalog) {
  return flattenCatalogLeaves(normalizeCatalog(catalog));
}

function shortQuizName(label, kicker) {
  const name = String(label || "");
  const prefix = `${kicker} · `;
  return kicker && name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

function normalizeSpeciesKey(name) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ");
}

async function loadCategory(file) {
  const key = String(file || "");
  if (state.categoryByFile.has(key)) return state.categoryByFile.get(key);

  const response = await fetch(quizUrl(file));
  if (!response.ok) throw new Error(file);
  const category = await response.json();
  if (Array.isArray(category.groupes) && typeof category.groupes[0] === "string") {
    const groupes = [];
    const questions = [];
    for (const groupFile of category.groupes) {
      const groupResponse = await fetch(quizUrl(groupFile));
      if (!groupResponse.ok) throw new Error(groupFile);
      const group = await groupResponse.json();
      const tagged = (group.questions || []).map((question) => ({
        ...question,
        groupe: question.groupe || group.id,
      }));
      groupes.push({
        id: group.id,
        label: group.label,
        defaut: Boolean(group.defaut),
        questions: tagged,
      });
      questions.push(...tagged);
    }
    category.groupes = groupes;
    category.questions = questions;
  } else if (Array.isArray(category.groupes) && category.groupes[0]?.questions) {
    const questions = [];
    for (const group of category.groupes) {
      const tagged = (group.questions || []).map((question) => ({
        ...question,
        groupe: question.groupe || group.id,
      }));
      group.questions = tagged;
      questions.push(...tagged);
    }
    category.questions = questions;
  }
  const result = category.questions?.length ? category : null;
  state.categoryByFile.set(key, result);
  return result;
}

async function ensureSpeciesCategoryIndex() {
  if (state.nameToCategoryIds) return state.nameToCategoryIds;
  const map = new Map();
  await Promise.all(
    state.quizEntries.map(async (entry) => {
      try {
        const category = await loadCategory(entry.fichier);
        if (!category) return;
        for (const question of category.questions || []) {
          const name = normalizeSpeciesKey(question.nom_scientifique);
          if (!name) continue;
          const list = map.get(name) || [];
          if (!list.includes(entry.id)) list.push(entry.id);
          map.set(name, list);
        }
      } catch (error) {
        console.warn(error);
      }
    })
  );
  state.nameToCategoryIds = map;
  return map;
}

function groupItemsByCategory(items) {
  const index = state.nameToCategoryIds || new Map();
  const buckets = new Map();
  for (const entry of state.quizEntries) {
    buckets.set(entry.id, {
      id: entry.id,
      label: entry.nom,
      kicker: entry.kicker || "",
      items: [],
    });
  }
  const other = {
    id: "__other__",
    label: "Sans catégorie",
    kicker: "",
    items: [],
  };

  const sortedItems = [...items].sort(
    (a, b) =>
      normalizeSpeciesKey(a.name).localeCompare(normalizeSpeciesKey(b.name), "fr") ||
      String(a.title || "").localeCompare(String(b.title || ""), "fr")
  );

  for (const item of sortedItems) {
    const pool = splitPoolName(item.name);
    const name = normalizeSpeciesKey(pool.name);
    const catIds = (index.get(name) || []).filter((id) => {
      if (!buckets.has(id)) return false;
      if (!pool.kind) return true;
      return kindForEntry(state.quizEntries.find((entry) => entry.id === id)) === pool.kind;
    });
    if (!catIds.length) {
      other.items.push(item);
      continue;
    }
    for (const catId of catIds) buckets.get(catId).items.push(item);
  }

  const groups = state.quizEntries
    .map((entry) => buckets.get(entry.id))
    .filter((group) => group?.items?.length);
  if (other.items.length) groups.push(other);
  return groups;
}

function renderCategoryFolders(title, items, renderRow) {
  const section = el("section", "list-section");
  section.appendChild(el("h2", "list-title", `${title} (${items.length})`));
  if (!items.length) {
    section.appendChild(
      el("p", "empty", title === "Validées" ? "Aucune photo validée." : "Aucune photo blacklistée.")
    );
    return section;
  }

  const groups = groupItemsByCategory(items);
  for (const group of groups) {
    const details = el("details", "folder");
    const summary = el("summary", "folder-summary");
    const labels = el("span", "folder-labels");
    if (group.kicker) labels.appendChild(el("span", "folder-kicker", group.kicker));
    labels.appendChild(el("span", "folder-label", shortQuizName(group.label, group.kicker)));
    summary.appendChild(labels);
    summary.appendChild(el("span", "folder-count", String(group.items.length)));
    details.appendChild(summary);
    const queue = el("div", "queue folder-body");
    for (const item of group.items) queue.appendChild(renderRow(item));
    details.appendChild(queue);
    section.appendChild(details);
  }
  return section;
}

async function refreshValidatedIndex() {
  const { res, data } = await api("/api/admin/photos/validated");
  const map = new Map();
  if (res.ok) {
    for (const item of data.items || []) {
      const key = String(item.name || "").trim();
      if (!key) continue;
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }
  }
  state.validatedByName = map;
}

function validatedCount(scientificName) {
  const name = String(scientificName || "").trim();
  const kind = currentKind();
  return (state.validatedByName.get(isThemedKind(kind) ? `${kind}::${name}` : name) || []).length;
}

function setNav(parts) {
  nav.replaceChildren();
  parts.forEach((part, index) => {
    if (index) {
      const sep = el("span", "nav-sep", "›");
      sep.setAttribute("aria-hidden", "true");
      nav.appendChild(sep);
    }
    if (part.onClick) {
      const btn = el("button", "linkish", part.label);
      btn.type = "button";
      btn.addEventListener("click", part.onClick);
      nav.appendChild(btn);
    } else {
      const current = el("span", "nav-current", part.label);
      current.setAttribute("aria-current", "page");
      nav.appendChild(current);
    }
  });
}

function sortedGroupBirds(group) {
  return [...(group.questions || [])].sort((left, right) =>
    String(left.nom_commun || "").localeCompare(String(right.nom_commun || ""), "fr", {
      sensitivity: "base",
    })
  );
}

function applyImagePolicy(category) {
  const id = category?.id || category?._entry?.id || "";
  // Même politique que le jeu : contours / drapeaux / capitales / minéraux / fruits.
  setOutlineMaps(id === "pays-monde");
  setFlagImages(id === "drapeaux-monde");
  setCapitalImages(id === "capitales-monde");
  setMineralImages(id === "rochers-mineraux");
  setFruitImages(id === "fruits-legumes");
  setSafeFish(false);
}

function adminImageOptions(questionOrName) {
  const q = typeof questionOrName === "object" && questionOrName ? questionOrName : null;
  return {
    kind: currentKind(),
    commonsFile: q ? String(q.commonsFile || "").trim() : "",
    iso2: q ? String(q.iso2 || "").trim() : "",
    commonName: q ? String(q.nom_commun || "").trim() : "",
    imageQuery: q ? String(q.imageQuery || "").trim() : "",
    country: q ? String(q.paysEn || q.pays || "").trim() : "",
  };
}

async function loadThumb(img, scientificName, question = null) {
  try {
    applyImagePolicy(state.category);
    const result = await getSpeciesImages(scientificName, adminImageOptions(question));
    img.src = pickRandomImage(result.urls || [], result.items || []) || PLACEHOLDER;
  } catch {
    img.src = PLACEHOLDER;
  }
}

async function loadGameCandidates(scientificName, question = null) {
  applyImagePolicy(state.category);
  const result = await getSpeciesImages(scientificName, adminImageOptions(question));
  return (result.items || [])
    .filter((item) => item?.url && item?.title)
    .map((item) => ({
      title: item.title,
      url: item.url,
      validated: Boolean(item.validated),
      name: scientificName,
    }));
}

function photoCard(item, speciesName, onChanged) {
  const card = el("div", item.validated ? "photo-card is-validated" : "photo-card");
  const img = document.createElement("img");
  img.alt = "";
  img.loading = "lazy";
  const url = item.url || item.sourceUrl || PLACEHOLDER;
  img.src = url;
  bindZoom(img, url, item.title || "");
  card.appendChild(img);

  const meta = el("div", "meta");
  meta.appendChild(el("span", item.validated ? "badge" : "badge warn", item.validated ? "Validée (locale)" : "Candidate"));
  if (item.title) meta.appendChild(el("span", "photo-title", item.title));
  card.appendChild(meta);

  const actions = el("div", "actions");
  if (item.validated) {
    const blacklistBtn = el("button", "btn danger", "Blacklist");
    blacklistBtn.type = "button";
    blacklistBtn.addEventListener("click", async () => {
      blacklistBtn.disabled = true;
      const r = await post("blacklist", {
        name: speciesName,
        kind: currentKind(),
        title: item.title,
        url: item.sourceUrl || item.url || "",
      });
      if (r.res.ok) {
        setFlash("ok", "Photo retirée de la liste des validées (blacklist).");
        onChanged();
      } else {
        showModerationError(r.data.error, r.res.status);
        blacklistBtn.disabled = false;
      }
    });
    actions.appendChild(blacklistBtn);
  } else {
    const approve = el("button", "btn primary", "Valider");
    approve.type = "button";
    approve.addEventListener("click", async () => {
      approve.disabled = true;
      const r = await post("validate", {
        name: speciesName,
        kind: currentKind(),
        title: item.title,
        url: item.sourceUrl || item.url,
      });
      if (r.res.ok) {
        setFlash("ok", `Photo validée : « ${item.title || "sans titre"} » est enregistrée sur le serveur.`);
        onChanged();
      } else {
        showModerationError(r.data.error, r.res.status);
        approve.disabled = false;
      }
    });
    const reject = el("button", "btn danger", "Blacklist");
    reject.type = "button";
    reject.addEventListener("click", async () => {
      reject.disabled = true;
      const r = await post("blacklist", {
        name: speciesName,
        kind: currentKind(),
        title: item.title,
        url: item.sourceUrl || item.url,
      });
      if (r.res.ok) {
        setFlash("ok", "Photo blacklistée.");
        onChanged();
      } else {
        showModerationError(r.data.error, r.res.status);
        reject.disabled = false;
      }
    });
    actions.appendChild(approve);
    actions.appendChild(reject);
  }
  card.appendChild(actions);
  return card;
}

function renderHome() {
  state.view = "home";
  state.category = null;
  state.species = null;
  setNav([{ label: "Quiz" }]);
  panel.replaceChildren();
  panel.appendChild(
    el("p", "hint", "Choisis un quiz, puis une espèce — comme la page référence.")
  );
  const cards = el("div", "cards");
  for (const entry of state.quizEntries) {
    const btn = el("button", "card");
    btn.type = "button";
    if (entry.id) {
      const logo = el("img", "tile-logo");
      logo.src = `/assets/catalog/${encodeURIComponent(entry.id)}.png`;
      logo.alt = "";
      logo.loading = "lazy";
      logo.decoding = "async";
      logo.addEventListener("error", () => logo.remove(), { once: true });
      btn.appendChild(logo);
    }
    const copy = el("span", "card-copy");
    copy.appendChild(el("span", "card-kicker", entry.kicker || "Quiz"));
    copy.appendChild(el("strong", "", shortQuizName(entry.nom, entry.kicker)));
    if (entry.description) copy.appendChild(el("span", "meta", entry.description));
    btn.appendChild(copy);
    btn.addEventListener("click", () => void openCategory(entry));
    cards.appendChild(btn);
  }
  if (!state.quizEntries.length) {
    panel.appendChild(el("p", "empty", "Aucun quiz trouvé dans le catalogue."));
  } else {
    panel.appendChild(cards);
  }
}

async function openCategory(entry) {
  panel.replaceChildren(el("p", "status", `Chargement de ${entry.nom}…`));
  setNav([
    { label: "Quiz", onClick: () => renderHome() },
    { label: shortQuizName(entry.nom, entry.kicker) },
  ]);
  try {
    const category = await loadCategory(entry.fichier);
    if (!category) {
      panel.replaceChildren(el("p", "empty", "Ce quiz ne contient pas d’espèces."));
      return;
    }
    category._entry = entry;
    state.category = category;
    state.view = "category";
    state.species = null;
    applyImagePolicy(category);
    await refreshValidatedIndex();
    renderCategory();
  } catch (error) {
    console.warn(error);
    panel.replaceChildren(el("p", "empty", "Impossible de charger ce quiz."));
  }
}

function renderCategory() {
  const category = state.category;
  if (!category) {
    renderHome();
    return;
  }
  state.view = "category";
  state.species = null;
  const entry = category._entry;
  setNav([
    { label: "Quiz", onClick: () => renderHome() },
    { label: shortQuizName(entry?.nom, entry?.kicker) || category.categorie || category.id },
  ]);

  panel.replaceChildren();
  panel.appendChild(
    el(
      "p",
      "hint",
      "Les espèces par groupe. Ouvre une fiche pour valider ou blacklist les photos."
    )
  );

  for (const group of category.groupes || []) {
    const birds = sortedGroupBirds(group);
    const section = el("section", "group-block");
    section.id = `groupe-${group.id}`;
    const head = el("div", "group-head");
    head.appendChild(el("h2", "", group.label || group.id));
    head.appendChild(
      el("p", "meta", `${birds.length} espèce${birds.length > 1 ? "s" : ""}`)
    );
    section.appendChild(head);
    const grid = el("div", "ref-grid");
    for (const question of birds) {
      const card = el("button", "ref-card");
      card.type = "button";
      const img = document.createElement("img");
      img.className = "ref-thumb";
      img.alt = question.nom_commun || "";
      img.src = PLACEHOLDER;
      img.loading = "lazy";
      card.appendChild(img);
      card.appendChild(el("strong", "", question.nom_commun || question.nom_scientifique));
      card.appendChild(el("span", "latin", question.nom_scientifique || ""));
      const count = validatedCount(question.nom_scientifique);
      card.appendChild(
        el(
          "span",
          count ? "badge" : "badge warn",
          count ? `${count} validée${count > 1 ? "s" : ""}` : "À modérer"
        )
      );
      card.addEventListener("click", () => void openSpecies(question));
      grid.appendChild(card);
      void loadThumb(img, question.nom_scientifique, question);
    }
    section.appendChild(grid);
    panel.appendChild(section);
  }

  if (state.scrollGroupId) {
    const groupId = state.scrollGroupId;
    state.scrollGroupId = "";
    requestAnimationFrame(() => {
      document.getElementById(`groupe-${groupId}`)?.scrollIntoView({ block: "start" });
    });
  }
}

async function openSpecies(question) {
  state.species = question;
  state.view = "species";
  state.scrollGroupId = question.groupe || "";
  const entry = state.category?._entry;
  setNav([
    { label: "Quiz", onClick: () => renderHome() },
    {
      label: shortQuizName(entry?.nom, entry?.kicker) || state.category?.categorie || "Quiz",
      onClick: () => renderCategory(),
    },
    { label: question.nom_commun || question.nom_scientifique },
  ]);
  await renderSpecies();
}

async function renderSpecies() {
  const question = state.species;
  if (!question) {
    renderCategory();
    return;
  }
  const name = String(question.nom_scientifique || "").trim();
  panel.replaceChildren();
  renderFlash(panel);

  const head = el("div", "species-head");
  head.appendChild(el("h2", "", question.nom_commun || name));
  head.appendChild(el("p", "latin", name));
  const status = el("p", "hint", "Chargement des photos…");
  head.appendChild(status);
  panel.appendChild(head);

  const grid = el("div", "photo-grid");
  panel.appendChild(grid);

  const reload = () => void renderSpecies();

  try {
    applyImagePolicy(state.category);
    const categoryId = state.category?.id || "";
    const useGamePipeline = categoryId === "pays-monde" || categoryId === "drapeaux-monde";
    let validated = [];
    let candidates = [];

    if (useGamePipeline) {
      // Contours / drapeaux : même résolution que le jeu (pas le bassin photo espèces).
      const [valRes, gameItems, bl] = await Promise.all([
        api(`/api/admin/photos/validated`),
        loadGameCandidates(name, question),
        api("/api/admin/photos/blacklist"),
      ]);
      validated = (valRes.data.items || []).filter(
        (item) => String(item.name || "").trim() === name
      );
      const validatedTitles = new Set(validated.map((item) => item.title));
      const blocked = new Set((bl.data.items || []).map((item) => item.title).filter(Boolean));
      candidates = gameItems.filter(
        (item) => !item.validated && !validatedTitles.has(item.title) && !blocked.has(item.title)
      );
      const modeLabel =
        categoryId === "drapeaux-monde" ? "drapeau (jeu)" : "recherche contours (jeu)";
      status.textContent = `${validated.length} validée(s) · ${candidates.length} candidate(s) · ${modeLabel}`;
    } else {
      const { res, data } = await api(
        `/api/admin/photos/candidates?name=${encodeURIComponent(name)}&kind=${encodeURIComponent(currentKind())}`
      );
      if (!res.ok) {
        status.textContent = `Erreur ${res.status}`;
        return;
      }
      validated = Array.isArray(data.validated) ? data.validated : [];
      candidates = Array.isArray(data.candidates) ? data.candidates : [];
      status.textContent = `${validated.length} validée(s) · ${candidates.length} candidate(s)`;
    }

    for (const item of validated) {
      grid.appendChild(photoCard(item, name, reload));
    }
    for (const item of candidates) {
      grid.appendChild(photoCard(item, name, reload));
    }
    if (!validated.length && !candidates.length) {
      grid.appendChild(el("p", "empty", "Aucune photo trouvée pour cette espèce."));
    }
    await refreshValidatedIndex();
  } catch (error) {
    console.warn(error);
    status.textContent = "Impossible de charger les photos.";
  }
}

function listPhotoRow(item, buttons) {
  const row = el("div", "row");
  const img = document.createElement("img");
  img.className = "thumb";
  img.alt = "";
  img.loading = "lazy";
  const url = item.url || item.sourceUrl || PLACEHOLDER;
  img.src = url;
  bindZoom(img, url, [item.name, item.title].filter(Boolean).join(" · "));
  row.appendChild(img);
  const meta = el("div", "meta");
  meta.textContent = [
    item.name ? `Espèce : ${displayPoolName(item.name)}` : "",
    item.title || "",
    item.validated ? "Validée (locale)" : "",
  ]
    .filter(Boolean)
    .join("\n");
  row.appendChild(meta);
  const actions = el("div", "actions");
  buttons.forEach((btn) => actions.appendChild(btn));
  row.appendChild(actions);
  return row;
}

async function renderReports() {
  setNav([{ label: "Signalements joueurs" }]);
  panel.replaceChildren(el("p", "status", "Chargement des signalements…"));
  try {
    const { res, data } = await api("/api/admin/photos/reports");
    if (!res.ok) {
      panel.replaceChildren(el("p", "empty", `Erreur signalements (${res.status})`));
      return;
    }
    const items = Array.isArray(data.items) ? data.items : [];
    panel.replaceChildren();
    panel.appendChild(
      el(
        "p",
        "hint",
        "Photos signalées par les joueurs. Une candidate signalée n’est plus montrée tant qu’elle est dans la file ; une photo validée reste visible. Blacklist pour tous, ou Ignorer pour la remettre en jeu."
      )
    );
    panel.appendChild(el("h2", "list-title", `File (${items.length})`));
    const queue = el("div", "queue");
    if (!items.length) {
      queue.appendChild(el("p", "empty", "Aucun signalement en attente."));
    } else {
      for (const item of items) {
        const blacklistBtn = el("button", "btn danger", "Blacklist");
        blacklistBtn.type = "button";
        blacklistBtn.addEventListener("click", async () => {
          const r = await post("blacklist", {
            name: item.name,
            title: item.title,
            url: item.url || "",
          });
          if (r.res.ok) {
            await api("/api/admin/photos/reports/dismiss", {
              method: "POST",
              body: JSON.stringify({ title: item.title }),
            });
            void renderReports();
          } else showModerationError(r.data.error, r.res.status);
        });
        const dismissBtn = el("button", "btn secondary", "Ignorer");
        dismissBtn.type = "button";
        dismissBtn.addEventListener("click", async () => {
          const r = await api("/api/admin/photos/reports/dismiss", {
            method: "POST",
            body: JSON.stringify({ title: item.title }),
          });
          if (r.res.ok) void renderReports();
          else showModerationError(r.data.error, r.res.status);
        });
        queue.appendChild(listPhotoRow(item, [blacklistBtn, dismissBtn]));
      }
    }
    panel.appendChild(queue);
  } catch (error) {
    console.warn(error);
    panel.replaceChildren(el("p", "empty", "Impossible de charger les signalements."));
  }
}

async function renderLists() {
  setNav([{ label: "Listes globales" }]);
  panel.replaceChildren(el("p", "status", "Chargement des listes…"));
  try {
    const [val, bl] = await Promise.all([
      api("/api/admin/photos/validated"),
      api("/api/admin/photos/blacklist"),
      ensureSpeciesCategoryIndex(),
    ]);
    if (!val.res.ok || !bl.res.ok) {
      panel.replaceChildren(
        el("p", "empty", `Erreur listes (${val.res.status} / ${bl.res.status})`)
      );
      return;
    }
    const validated = Array.isArray(val.data.items) ? val.data.items : [];
    const blocked = Array.isArray(bl.data.items) ? bl.data.items : [];
    panel.replaceChildren();
    panel.appendChild(
      el(
        "p",
        "hint",
        "Photos regroupées par quiz. Clique un dossier pour le déplier ou le replier."
      )
    );

    panel.appendChild(
      renderCategoryFolders("Validées", validated, (item) => {
        const blacklistBtn = el("button", "btn danger", "Blacklist");
        blacklistBtn.type = "button";
        blacklistBtn.addEventListener("click", async () => {
          const r = await post("blacklist", {
            name: item.name,
            title: item.title,
            url: item.sourceUrl || "",
          });
          if (r.res.ok) void renderLists();
          else showModerationError(r.data.error, r.res.status);
        });
        return listPhotoRow(item, [blacklistBtn]);
      })
    );

    panel.appendChild(
      renderCategoryFolders("Blacklist", blocked, (item) => {
        const restoreBtn = el("button", "btn primary", "Valider");
        restoreBtn.type = "button";
        restoreBtn.disabled = !(item.name && item.url);
        restoreBtn.addEventListener("click", async () => {
          restoreBtn.disabled = true;
          const r = await post("restore-validated", { title: item.title });
          if (r.res.ok) void renderLists();
          else {
            showModerationError(r.data.error, r.res.status);
            restoreBtn.disabled = false;
          }
        });
        const dropBtn = el("button", "btn secondary", "Retirer");
        dropBtn.type = "button";
        dropBtn.addEventListener("click", async () => {
          const r = await post("unblacklist", { title: item.title });
          if (r.res.ok) void renderLists();
          else showModerationError(r.data.error, r.res.status);
        });
        return listPhotoRow(item, [restoreBtn, dropBtn]);
      })
    );
  } catch (error) {
    console.warn(error);
    panel.replaceChildren(el("p", "empty", "Impossible de charger les listes."));
  }
}

function setTab(which) {
  state.tab = which;
  document.querySelectorAll(".tab").forEach((tab) => {
    const active = tab.dataset.tab === which;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  if (which === "lists") {
    void renderLists();
    return;
  }
  if (which === "reports") {
    void renderReports();
    return;
  }
  if (state.view === "species" && state.species) void openSpecies(state.species);
  else if (state.view === "category" && state.category) renderCategory();
  else renderHome();
}

async function boot() {
  const lightbox = document.getElementById("lightbox");
  if (lightbox) {
    lightbox.querySelector(".lightbox-backdrop")?.addEventListener("click", closeLightbox);
    lightbox.querySelector(".lightbox-close")?.addEventListener("click", closeLightbox);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !lightbox.hidden) closeLightbox();
    });
  }

  try {
    const { res, data } = await api("/admin/session");
    if (!res.ok || !data.isAdmin) {
      gate.replaceChildren();
      gate.appendChild(el("h2", "", "Accès réservé"));
      const signedIn = Boolean(data.userId);
      gate.appendChild(
        el(
          "p",
          "status",
          signedIn
            ? "Ce compte n’a pas encore accès à l’admin. Reconnecte-toi avec le compte administrateur Steam ou Google, ou déconnecte-toi pour changer de compte."
            : "Connecte-toi via Steam ou Google avec le compte administrateur."
        )
      );
      const links = el("div", "gate-actions");
      for (const [provider, label, style] of [
        ["steam", "Connexion Steam", "btn"],
        ["google", "Connexion Google", "btn secondary"],
      ]) {
        const a = el("a", style, label);
        a.href = `/auth/${provider}?returnTo=admin`;
        links.appendChild(a);
      }
      if (signedIn) {
        const out = el("button", "btn secondary", "Se déconnecter");
        out.type = "button";
        out.addEventListener("click", async () => {
          out.disabled = true;
          await api("/auth/logout", { method: "POST" }).catch(() => null);
          window.location.replace("/admin/");
        });
        links.appendChild(out);
      }
      gate.appendChild(links);
      return;
    }

    const catalogRes = await fetch(quizUrl("data/catalog.json"));
    if (!catalogRes.ok) throw new Error("catalog");
    state.catalog = await catalogRes.json();
    state.quizEntries = flattenCatalogEntries(state.catalog);
    await refreshValidatedIndex();

    gate.classList.add("hidden");
    app.classList.remove("hidden");
    document.body.classList.add("has-tabs");
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => setTab(tab.dataset.tab));
    });
    setTab("browse");
  } catch (error) {
    console.warn(error);
    gate.replaceChildren(el("p", "status", "Impossible de démarrer l’admin quiz."));
  }
}

void boot();
