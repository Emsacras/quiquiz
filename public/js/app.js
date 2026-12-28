import {
  creditHref,
  creditLabel,
  getSexImages,
  getSpeciesAudio,
  flagCdnUrl,
  getSpeciesImages,
  getVernacularImage,
  metaForUrl,
  pickRandomImage,
  preloadSpeciesAudio,
  setCapitalImages,
  setFlagImages,
  setFruitImages,
  setMineralImages,
  setOutlineMaps,
  setSafeFish,
} from "./images.js";
import { getBest, listBests, recordScore } from "./scores.js";
import {
  createEntrySpares,
  descriptionModeText,
  needsCountryDescriptions,
  shouldRecordTrainingScore,
  sortCardKey,
} from "./quiz-play.js";
import {
  DEFAULT_DIFFICULTY,
  groupsInRegion,
  isAllGroups,
  loadDifficulty,
  loadLastQuiz,
  loadMixRegion,
  nextDifficulty,
  playSummary,
  regionChoices,
  renderQuizPage,
  renderQuizHeader,
  restrictGroups,
  saveDifficulty,
  saveLastQuiz,
  saveMixRegion,
  toggleGroupChoice,
} from "./quiz-page.js";
import { startOnboarding } from "./onboarding.js";
import { loadAdminSession, syncPhotoModFromImg } from "./admin-mod.js";
import { attachReportControl, confirmGoodImage, hydrateReportedTitles, replacementPhotos } from "./report.js";
import { allDueCards, dueCards, dueCount, markCardAgain, markCardOk, upsertMissedCards } from "./learning.js";
import {
  buildDailyPerfectMonth,
  claimDailyAttempt,
  configureAchievementCategories,
  countDailyPerfectEntries,
  dailySeed,
  ensureCategoryAchievement,
  getBadge,
  finalizeStaleDailyAttempt,
  getDailyPerfectLog,
  getGlobalDailyResult,
  getStreak,
  listBadgesByGroup,
  onQuizFinished,
  parisDateKey,
  recordServerDaily,
  rememberParisTransition,
  saveDailyResult,
  seededShuffle,
} from "./progress.js";
import { achievementLogo } from "./achievement-logos.js";
import { renderUnlockCard } from "./achievement-unlock.js";
import { onHashChange, parseHash, setHashRoute } from "./router.js";
import {
  GRAND_MIX_IDS,
  LEGACY_MIXES,
  collectAllLeaves,
  collectLeaves,
  findCategoryForLeaf,
  findNodeById,
  flattenCatalogLeaves,
  isFolder,
  leafDisplayLabel,
  leavesForLegacyMix,
  leavesForRegion,
  listRegions,
  normalizeCatalog,
  parseRegionSessionId,
  playableLeaves,
} from "./catalog-nav.js";
import {
  authFlashFromLocation,
  bootstrapProfile,
  clearAuthFlashFromLocation,
  getCachedMe,
  getProviders,
  getSyncStatus,
  installProgressSyncHooks,
  loginGoogle,
  loginSteam,
  loginForTest,
  loginForDaily,
  loginForRanking,
  logout,
  saveDisplayName,
  scheduleProgressSync,
  syncProgressNow,
  unlinkProvider,
} from "./profile.js";
import {
  bindDuelUi,
  challengeFriend,
  clearPendingChallenge,
  fetchDuelMeta,
  getDuelUi,
  joinDuel,
  mountFriendsSection,
  onDuelEvent,
  renderDuelView,
  resetDuelUi,
  warmDuelSocket,
} from "./duel.js";
import { VARIANT_FAMILIES } from "./variant-families.js";
import { openDiploma, renderDiplomaCard } from "./diplome.js";
import { pseudoErrorMessage, rankingApi, renderClassement } from "./classement.js";
import { createDailyFlow, dailyApi, dailyPanel, formatDailyMs } from "./daily-page.js";
import { notebookPages, notebookSummary, plural, renderCarnet, reviewGroups, stampTotals } from "./carnet.js";
import { pickGroupTestQuestions, pickQuizTestQuestions, purgeLegacyValidations } from "./validation.js";
import {
  nextTier,
  renderTestCard,
  renderTestQuestion,
  renderTestResult,
  renderTestRules,
  takeTestMistakes,
  testApi,
  testErrorMessage,
} from "./test-page.js";

const OPTION_LETTERS = ["a", "b", "c", "d"];

const MASCOT = {
  idle: "assets/mascot/cui-cui.webp",
  think: "assets/mascot/cui-cui.webp",
  love: "assets/mascot/love.webp",
  point: "assets/mascot/point-left.webp",
  investigator: "assets/mascot/investigator.webp",
  victory: "assets/mascot/victory.webp",
  cool: "assets/mascot/flexing-cool.webp",
  sleepy: "assets/mascot/sleepy.webp",
  fail: "assets/mascot/fail.webp",
};

function mascotImg(src, className = "results-mascot", width = "120") {
  return h("img", {
    class: className,
    src,
    alt: "",
    width,
    height: width,
    decoding: "async",
  });
}

function resultsMascot(percent, perfect) {
  if (perfect) return MASCOT.love;
  if (percent >= 80) return MASCOT.victory;
  if (percent >= 50) return MASCOT.cool;
  return MASCOT.sleepy;
}

function feedbackHead(correct) {
  return h(
    "div",
    { class: "feedback-head" },
    mascotImg(correct ? MASCOT.victory : MASCOT.fail, "feedback-mascot", "56"),
    h("h2", { text: correct ? "Bonne réponse" : "Mauvaise réponse" }),
  );
}

function updateShownCredit(url) {
  const credit = document.querySelector("[data-credit]");
  if (!credit || !url) return;
  const meta = metaForUrl(url);
  const media = quizCopy().media;
  const label = creditLabel(
    meta,
    media === "carte" || media === "sky" ? "carte" : media === "drapeau" ? "drapeau" : "photo",
  );
  const href = creditHref(meta);
  credit.replaceChildren();
  if (href) {
    credit.append(
      h("a", {
        class: "credit-link",
        href,
        target: "_blank",
        rel: "noopener noreferrer",
        text: label,
      }),
    );
  } else {
    credit.textContent = label;
  }
}

function attachPlayerMediaTools(frame, img, scientificName, onSkip) {
  if (!frame || !img || !scientificName) return;
  const url = img.currentSrc || img.src;
  const meta = metaForUrl(url);
  const validated =
    img.dataset.validated === "1" || Boolean(meta.validated);
  syncPhotoModFromImg(frame, img, scientificName, ({ action }) => {
    if (action === "blacklist") onSkip?.();
  });
  attachReportControl(frame, {
    name: scientificName,
    url,
    title: img.dataset.photoTitle || meta.title,
    validated,
    categoryId: state.category?.id || "",
    onReported: () => onSkip?.(),
  });
  updateShownCredit(url);
}

/** Bonne réponse + pas de signalement local → propose l’image au pool validé. */
function confirmImageIfGood(img, scientificName, commonName) {
  if (!img || !scientificName) return;
  const url = img.currentSrc || img.src || "";
  if (!url || url.includes("placeholder")) return;
  const meta = metaForUrl(url);
  const title = img.dataset.photoTitle || meta.title || "";
  if (!title) return;
  confirmGoodImage({
    name: scientificName,
    title,
    url: meta.sourceUrl || url,
    answer: commonName || "",
  });
}

/** Carte des succès gagnés. L’animation ne joue qu’à son premier affichage. */
function unlockCard(unlocks) {
  if (!unlocks?.badges.length) return null;
  const card = renderUnlockCard(
    h,
    unlocks.badges.map((badge) => getBadge(badge.id) || badge),
    { animate: !unlocks.seen },
  );
  unlocks.seen = true;
  return card;
}

let applyingRoute = false;

function writeRoute(route) {
  setHashRoute(route, { replace: applyingRoute });
}

function quizRouteId(category = state.category) {
  if (!category?.id) return "";
  if (category._merged) return category.id;
  const leaf = flattenCatalogLeaves(state.catalog || { domains: [] }).find((entry) => {
    const fromFile = String(entry.fichier || "")
      .replace(/^data\//, "")
      .replace(/\.json$/i, "");
    return entry.id === category.id || fromFile === category.id;
  });
  return leaf
    ? String(leaf.fichier || "")
        .replace(/^data\//, "")
        .replace(/\.json$/i, "") || leaf.id
    : category.id;
}

function syncRouteFromScreen() {
  if (screen === "profil") {
    writeRoute({ name: "profil" });
    return;
  }
  if (screen === "carnet") {
    writeRoute({ name: "carnet" });
    return;
  }
  if (screen === "classement") {
    writeRoute({ name: "classement" });
    return;
  }
  if (screen === "defi") {
    writeRoute({ name: "defi" });
    return;
  }
  if (screen === "grand-melange") {
    writeRoute({ name: "grand-melange" });
    return;
  }
  if (screen === "categorie") {
    writeRoute({ name: "categorie", categoryId: state.nav.categoryId });
    return;
  }
  if (screen === "duel") {
    const ui = getDuelUi();
    writeRoute({ name: "duel", code: ui.code || undefined });
    return;
  }
  if (screen === "home" || !state.category) {
    writeRoute({ name: "home" });
    return;
  }
  const routeId = quizRouteId();
  if (state.category._merged) {
    if (screen === "levels" || screen === "preparing" || screen === "quiz" || screen === "results") {
      writeRoute({ name: "melange", mixId: routeId });
      return;
    }
  }
  if (screen === "test") {
    if (testFlow.id) writeRoute({ name: "test", testId: testFlow.id });
    else writeRoute({ name: "test-rules", categoryId: routeId });
    return;
  }
  if (screen === "levels" || screen === "preparing" || screen === "quiz" || screen === "results") {
    writeRoute({ name: "levels", categoryId: routeId });
    return;
  }
  if (screen === "reference") {
    writeRoute({ name: "reference", categoryId: routeId });
    return;
  }
  if (screen === "fiche" && state.fiche) {
    writeRoute({
      name: "fiche",
      categoryId: routeId,
      scientificName: state.fiche.nom_scientifique,
    });
    return;
  }
  if (screen === "revise") {
    writeRoute(state.reviseFromCarnet ? { name: "carnet-revise" } : { name: "revise", categoryId: routeId });
  }
}

function catalogDomains() {
  return Array.isArray(state.catalog?.domains) ? state.catalog.domains : [];
}

/** Nom stable d’un quiz ou d’un mélange pour ses succès. */
function achievementCategoryName(category) {
  const leaf = collectAllLeaves(catalogDomains()).find((entry) => entry.fichier && gameIdOfLeaf(entry) === category.id);
  if (leaf) return leaf.nom || leaf.id;
  if (LEGACY_MIXES[category.id]) return `Mélange ${LEGACY_MIXES[category.id].nom}`;
  const label = quizLabelForRecord(category.id);
  if (label === category.id) return category.categorie || category.id;
  return parseRegionSessionId(category.id) ? `Mélange ${label}` : label;
}

function rememberCategory(category) {
  if (!category?.id) return category;
  const index = state.categories.findIndex((item) => item.id === category.id);
  if (index >= 0) state.categories[index] = category;
  else state.categories.push(category);
  ensureCategoryAchievement(category.id, achievementCategoryName(category));
  return category;
}

async function buildMergedCategory(sessionId, sessionLabel, leaves, description = "") {
  const playable = playableLeaves(leaves);
  if (!playable.length) return null;
  if (playable.length === 1) {
    const single = await loadCategory(playable[0].fichier);
    return single || null;
  }

  const groupes = [];
  const questions = [];
  for (const leaf of playable) {
    const loaded = await loadCategory(leaf.fichier);
    if (!loaded?.questions?.length) continue;
    const groupId = leaf.id;
    const mediaKind = mediaKindForQuizId(loaded.id);
    const tagged = loaded.questions.map((question) => ({
      ...question,
      groupe: groupId,
      sourceQuizId: loaded.id,
      mediaKind,
    }));
    groupes.push({
      id: groupId,
      label: leafDisplayLabel(leaf),
      defaut: true,
      questions: tagged,
    });
    questions.push(...tagged);
  }
  if (!questions.length) return null;
  return {
    id: sessionId,
    categorie: sessionLabel,
    description: description || "",
    groupes,
    questions,
    _merged: true,
  };
}

async function openMergedLeaves(sessionId, sessionLabel, leaves, description = "") {
  try {
    const playable = playableLeaves(leaves);
    if (!playable.length) {
      state.notice = "Aucun quiz jouable ici pour le moment.";
      mount();
      return;
    }
    if (playable.length === 1) {
      await openQuizFile(playable[0].fichier);
      return;
    }
    const merged = await buildMergedCategory(sessionId, sessionLabel, leaves, description);
    if (!merged) {
      state.notice = "Impossible de charger ce mélange.";
      mount();
      return;
    }
    rememberCategory(merged);
    openCategory(merged);
  } catch {
    state.notice = "Impossible de charger ces quiz.";
    mount();
  }
}

async function buildMixById(mixId) {
  const id = String(mixId || "").trim();
  if (!id) return null;
  const existing = state.categories.find((item) => item.id === id && item._merged);
  if (existing) return existing;

  const regionId = parseRegionSessionId(id);
  if (regionId) {
    const leaves = leavesForRegion(catalogDomains(), regionId);
    const meta = listRegions(catalogDomains()).find((item) => item.id === regionId);
    const merged = await buildMergedCategory(id, meta?.nom || regionId, leaves, meta?.description || "");
    if (merged) return rememberCategory(merged);
  }

  if (LEGACY_MIXES[id]) {
    const mix = LEGACY_MIXES[id];
    const merged = await buildMergedCategory(mix.id, mix.nom, leavesForLegacyMix(catalogDomains(), id), mix.description);
    if (merged) return rememberCategory(merged);
  }

  const folder = findNodeById(catalogDomains(), id);
  if (folder && isFolder(folder)) {
    const leaves = collectLeaves(folder);
    const merged = await buildMergedCategory(folder.id, folder.nom, leaves, folder.description || "");
    if (merged) return rememberCategory(merged);
  }
  return null;
}

async function ensureCategoryById(categoryId) {
  if (!categoryId) return null;
  const resolvedId = CATALOG_ID_ALIASES[categoryId] || categoryId;
  // #/quiz/plantes reste le quiz Plantes de France, même si le mélange Plantes est déjà en mémoire.
  const preferQuiz = categoryId === "plantes" || Boolean(CATALOG_ID_ALIASES[categoryId]);
  let category = state.categories.find((item) => {
    if (preferQuiz && item._merged) return false;
    return item.id === categoryId || item.id === resolvedId;
  });
  if (category) return category;

  if (!preferQuiz) {
    const mix = await buildMixById(categoryId);
    if (mix) return mix;
  }

  const leaves = flattenCatalogLeaves(state.catalog || { domains: [] });
  const entry =
    leaves.find((leaf) => [gameIdOfLeaf(leaf), leaf.id].some((id) => id === categoryId || id === resolvedId)) || null;
  if (!entry) return null;
  try {
    category = await loadCategory(entry.fichier);
  } catch {
    return null;
  }
  return category?.id ? rememberCategory(category) : null;
}

function optionButtons(options, onPick) {
  return (options || []).map((option, index) => {
    const letter = OPTION_LETTERS[index] || "a";
    return h(
      "button",
      {
        class: "option",
        type: "button",
        "data-answer": option,
        onClick: () => onPick(option),
      },
      h("span", {
        class: `option-letter option-letter--${letter}`,
        text: letter.toUpperCase(),
        "aria-hidden": "true",
      }),
      h("span", { class: "option-label", text: option }),
    );
  });
}

const LEVELS = [
  { id: "facile", label: "Facile" },
  { id: "moyen", label: "Moyen" },
  { id: "difficile", label: "Difficile" },
  { id: "melange", label: "Mélange" },
];

const LEVEL_QCM_CAP = 16;

const LEVEL_LABEL = {
  facile: "Facile",
  moyen: "Moyen",
  difficile: "Difficile",
  melange: "Mélange",
};

const MODES = [
  { id: "qcm", label: "Choix multiple" },
  { id: "texte", label: "Texte libre" },
  { id: "description", label: "Description" },
  { id: "groupes", label: "Ranger par groupe" },
  { id: "paire", label: "Même espèce" },
  { id: "variantes", label: "Variantes" },
  { id: "sexes", label: "Mâle ou femelle" },
  { id: "chant", label: "Chant" },
];

const CORE_MODES = ["qcm", "texte", "description", "groupes"];
const BIO_MODES = [...CORE_MODES, "paire"];
const BIRD_MODES = [...BIO_MODES, "variantes", "sexes", "chant"];

/** Modes autorisés par kind (allowlist). */
const MODES_BY_KIND = {
  oiseaux: BIRD_MODES,
  reptiles: BIO_MODES,
  poissons: BIO_MODES,
  insectes: BIO_MODES,
  mammiferes: BIO_MODES,
  plantes: BIO_MODES,
  champignons: BIO_MODES,
  fruits: BIO_MODES,
  mineraux: BIO_MODES,
  bebes: BIO_MODES,
  feuilles: BIO_MODES,
  nuages: CORE_MODES,
  fossiles: CORE_MODES,
  coquillages: CORE_MODES,
  traces: CORE_MODES,
  departements: CORE_MODES,
  constellations: CORE_MODES,
  panneaux: CORE_MODES,
  pictogrammes: CORE_MODES,
  capitales: BIO_MODES,
  pays: CORE_MODES,
  drapeaux: CORE_MODES,
  mixed: CORE_MODES,
};

const CATALOG_ID_ALIASES = {
  capitales: "capitales-monde",
  drapeaux: "drapeaux-monde",
  insectes: "insectes-france",
  mammiferes: "mammiferes-france",
  arbres: "arbres-france",
  "fruits-legumes": "fruits-legumes",
  "rochers-mineraux": "rochers-mineraux",
  "pays-monde-quiz": "pays-monde",
  plantes: "plantes-france",
  champignons: "champignons-france",
  reptiles: "reptiles-france",
  poissons: "poissons-france",
};

function mediaKindForQuizId(quizId) {
  const id = String(quizId || "").trim();
  // Chaîne vide si inconnu : NE PAS renvoyer "species" (truthy), sinon
  // `mediaKindForQuizId(undefined) || mediaKindForQuizId(category.id)`
  // court-circuite toujours vers espèces — drapeaux/cartes jamais utilisés.
  if (!id) return "";
  switch (id) {
    case "pays-monde":
      return "map";
    case "drapeaux-monde":
      return "flag";
    case "capitales-monde":
      return "capital";
    case "rochers-mineraux":
      return "mineral";
    case "fruits-legumes":
      return "fruit";
    case "bebes-animaux":
      return "baby";
    case "feuilles-arbres":
      return "leaf";
    case "nuages":
      return "cloud";
    case "fossiles":
      return "fossil";
    case "coquillages":
      return "shell";
    case "traces-animaux":
      return "track";
    case "departements":
      return "carte";
    case "constellations":
      return "sky";
    case "panneaux-routiers":
      return "sign";
    case "pictogrammes":
      return "pictogram";
    default:
      return "";
  }
}

function quizKind(category = state.category) {
  if (category?._merged || String(category?.id || "").startsWith("region-")) {
    return "mixed";
  }
  switch (category?.id) {
    case "pays-monde":
      return "pays";
    case "capitales-monde":
      return "capitales";
    case "drapeaux-monde":
      return "drapeaux";
    case "champignons-france":
      return "champignons";
    case "plantes-france":
    case "arbres-france":
      return "plantes";
    case "fruits-legumes":
      return "fruits";
    case "poissons-france":
      return "poissons";
    case "reptiles-france":
      return "reptiles";
    case "insectes-france":
      return "insectes";
    case "mammiferes-france":
      return "mammiferes";
    case "rochers-mineraux":
      return "mineraux";
    case "bebes-animaux":
      return "bebes";
    case "feuilles-arbres":
      return "feuilles";
    case "nuages":
      return "nuages";
    case "fossiles":
      return "fossiles";
    case "coquillages":
      return "coquillages";
    case "traces-animaux":
      return "traces";
    case "departements":
      return "departements";
    case "constellations":
      return "constellations";
    case "panneaux-routiers":
      return "panneaux";
    case "pictogrammes":
      return "pictogrammes";
    case "oiseaux-francais":
    case "oiseaux-royaume-uni":
      return "oiseaux";
    default:
      return "oiseaux";
  }
}

function modesForKind(kind) {
  return MODES_BY_KIND[kind] || CORE_MODES;
}

function flagUrlsForQuestion(question) {
  const urls = [];
  const name = String(question?.nom_scientifique || "").trim();
  const iso = String(question?.iso2 || "")
    .trim()
    .toLowerCase();
  // 1) Wikimedia Special:FilePath — même CDN que l’utilisateur arrive déjà à joindre.
  if (name) {
    const filePath = (file) =>
      `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, "_"))}`;
    urls.push(filePath(`Flag of ${name}.svg`));
    urls.push(filePath(`Flag of the ${name}.svg`));
  }
  // 2) Proxy same-origin (si le VPS joint flagcdn).
  if (iso) urls.push(`/api/flag/${iso}`);
  // 3) flagcdn direct.
  const cdn = flagCdnUrl(iso, 1280);
  if (cdn) urls.push(cdn);
  return [...new Set(urls.filter(Boolean))];
}

function imageOptionsForQuestion(question, category = state.category) {
  const iso2 = String(question?.iso2 || "").trim().toLowerCase();
  // Drapeaux : forcer flag+iso2 (ignore mediaKind/sourceQuizId pourris).
  if (
    category?.id === "drapeaux-monde" ||
    quizKind(category) === "drapeaux" ||
    question?.mediaKind === "flag" ||
    mediaKindForQuizId(question?.sourceQuizId) === "flag"
  ) {
    return {
      kind: "flag",
      country: question?.paysEn || question?.pays || "",
      commonName: question?.nom_commun || "",
      commonsFile: question?.commonsFile || "",
      iso2,
    };
  }
  const qk = quizKind(category);
  const fromQuizKind =
    qk === "capitales"
      ? "capital"
      : qk === "pays"
        ? "map"
        : qk === "mineraux"
          ? "mineral"
          : qk === "fruits"
            ? "fruit"
            : qk === "bebes"
              ? "baby"
              : qk === "feuilles"
                ? "leaf"
                : qk === "nuages"
                  ? "cloud"
                  : qk === "fossiles"
                    ? "fossil"
                    : qk === "coquillages"
                      ? "shell"
                      : qk === "traces"
                        ? "track"
                        : "";
  const kind =
    question?.mediaKind ||
    mediaKindForQuizId(question?.sourceQuizId) ||
    mediaKindForQuizId(category?.id) ||
    fromQuizKind ||
    "species";
  return {
    kind,
    country: question?.paysEn || question?.pays || "",
    commonName: question?.nom_commun || "",
    commonsFile: question?.commonsFile || "",
    imageQuery: question?.imageQuery || "",
    iso2,
    imageUrl: question?.image || "",
    credit: question?.credit || null,
  };
}

function imageSearchName(question) {
  return String(question?.nom_scientifique || question?.nom_commun || "").trim();
}

function preloadQuizQuestions(questions, priorityQuestion = null) {
  const list = [...(questions || [])].filter(Boolean);
  // Précharge la question courante + les 3 suivantes (pas tout le quiz d’un coup).
  const ordered = [];
  if (priorityQuestion && list.includes(priorityQuestion)) {
    const start = list.indexOf(priorityQuestion);
    for (let i = start; i < list.length && ordered.length < 4; i += 1) {
      ordered.push(list[i]);
    }
  } else {
    ordered.push(...list.slice(0, 4));
  }
  for (const question of ordered) {
    const opts = imageOptionsForQuestion(question);
    if (opts.kind === "flag") {
      const url = flagUrlsForQuestion(question)[0];
      if (url) {
        const warm = new Image();
        warm.decoding = "async";
        warm.src = url;
      }
      continue;
    }
    const name = imageSearchName(question);
    if (!name) continue;
    if (opts.kind === "map") {
      getSpeciesImages(name, opts)
        .then((result) => {
          if (result.urls?.[0]) new Image().src = result.urls[0];
        })
        .catch(() => {});
      continue;
    }
    getSpeciesImages(name, opts).catch(() => {});
  }
}

const LEVEL_COPY = {
  facile: "Jusqu’à 16 questions · les plus reconnaissables.",
  moyen: "Jusqu’à 16 questions · il faut y regarder de plus près.",
  difficile: "Jusqu’à 16 questions · espèces ou formes proches.",
  melange: "Toutes les questions · une seule fois chacune · arrêt possible.",
};

const PAYS_LEVEL_COPY = {
  facile: "Jusqu’à 16 questions · pays les plus connus.",
  moyen: "Jusqu’à 16 questions · pays moins familiers.",
  difficile: "Jusqu’à 16 questions · pays rares ou formes proches.",
  melange: "Tous les pays · une seule fois chacun · arrêt possible.",
};

const CAPITALES_LEVEL_COPY = {
  facile: "Jusqu’à 16 questions · capitales les plus connues.",
  moyen: "Jusqu’à 16 questions · capitales moins familières.",
  difficile: "Jusqu’à 16 questions · capitales rares ou proches.",
  melange: "Toutes les capitales · une seule fois chacune · arrêt possible.",
};

const DRAPEAUX_LEVEL_COPY = {
  facile: "Jusqu’à 16 questions · drapeaux les plus connus.",
  moyen: "Jusqu’à 16 questions · drapeaux moins familiers.",
  difficile: "Jusqu’à 16 questions · drapeaux rares ou très proches.",
  melange: "Tous les drapeaux · une seule fois chacun · arrêt possible.",
};

const FIXED_COPY = {
  departements: {
    unit: "département",
    units: "départements",
    media: "carte",
    qcm: "Une carte, quatre départements.",
    texte: "Une carte, tu écris le nom du département.",
    description: "Pas de carte : la région est indiquée, puis quatre départements.",
    alt: "Département à identifier",
    groupes: "Ranger par région",
    otherMedia: "Autres cartes",
  },
  constellations: {
    unit: "constellation",
    units: "constellations",
    media: "sky",
    qcm: "Une carte du ciel, quatre constellations.",
    texte: "Une carte du ciel, tu écris le nom de la constellation.",
    description: "Pas de carte : la zone du ciel est indiquée, puis quatre constellations.",
    alt: "Constellation à identifier",
    groupes: "Ranger par zone du ciel",
    otherMedia: "Autres cartes",
  },
  panneaux: {
    unit: "panneau",
    units: "panneaux",
    media: "sign",
    qcm: "Un panneau, quatre sens.",
    texte: "Un panneau, tu écris son sens.",
    description: "Pas de dessin : la famille est indiquée, puis quatre sens.",
    alt: "Panneau à identifier",
    groupes: "Ranger par famille",
    otherMedia: "Autres panneaux",
  },
  pictogrammes: {
    unit: "pictogramme",
    units: "pictogrammes",
    media: "pictogram",
    qcm: "Un pictogramme, quatre noms.",
    texte: "Un pictogramme, tu écris son nom.",
    description: "Pas de dessin : la famille est indiquée, puis quatre noms.",
    alt: "Pictogramme à identifier",
    groupes: "Ranger par famille",
    otherMedia: "Autres pictogrammes",
  },
};

function quizCopy(category = state.category) {
  const kind = quizKind(category);
  const fixed = FIXED_COPY[kind];
  if (fixed) {
    return {
      kind,
      unit: fixed.unit,
      units: fixed.units,
      groupLegend: "Groupes",
      levels: {
        facile: "Jusqu’à 16 questions · les plus reconnaissables.",
        moyen: "Jusqu’à 16 questions · il faut y regarder de plus près.",
        difficile: "Jusqu’à 16 questions · formes proches.",
        melange: "Toutes les questions · une seule fois chacune · arrêt possible.",
      },
      modes: {
        qcm: { label: "Choix multiple", blurb: fixed.qcm },
        texte: { label: "Texte libre", blurb: fixed.texte },
        description: { label: "Description", blurb: fixed.description },
        groupes: { label: fixed.groupes, blurb: "Jusqu’à six images à classer dans les groupes cochés." },
      },
      media: fixed.media,
      loading: "Chargement de l’image…",
      alt: fixed.alt,
      mediaSignaled: "Image signalée",
      noMedia: "Pas d’image pour cette entrée.",
      creditCommons: "Image : source créditée",
      creditWiki: "Image : source créditée",
      creditList: "Images : sources créditées",
      otherMedia: fixed.otherMedia,
      nameField: "Réponse",
      sameItemPrompt: "Ces deux images montrent-elles la même entrée ?",
      sortLede: "Choisis le groupe de chaque image, puis valide.",
      pairAria: "Même entrée",
      compareAlt: fixed.alt,
      preparingTitle: "Préparation des images",
      preparingPair: `On tire des images pour comparer les ${fixed.units}.`,
      preparingDefault: "On prépare les images de la partie.",
      pairFail: "Pas assez d’images différentes pour ce mode.",
      resultsPerfectGroupes: "Toutes les images sont dans le bon groupe.",
      resultsPerfect: `Tous les ${fixed.units} ont été reconnus.`,
      referenceEmpty: `Aucun ${fixed.unit} à afficher.`,
      referenceLede: `Les ${fixed.units} par groupe. Ouvre une fiche pour l’image.`,
      ficheNoMedia: "Pas d’image pour cette fiche.",
      groupWord: "groupe",
    };
  }
  if (kind === "pays") {
    return {
      kind,
      unit: "pays",
      units: "pays",
      groupLegend: "Continents",
      levels: { ...PAYS_LEVEL_COPY },
      modes: {
        qcm: { label: "Choix multiple", blurb: "Une carte, quatre pays." },
        texte: {
          label: "Texte libre",
          blurb: "Une carte, tu écris le nom. Les suggestions viennent des pays de la partie.",
        },
        description: {
          label: "Description",
          blurb: "Pas de carte : un texte décrit le contour, puis quatre choix.",
        },
        groupes: {
          label: "Ranger par continent",
          blurb: "Jusqu'à six cartes à classer dans les continents cochés.",
        },
        paire: { label: "Même pays", blurb: "Deux cartes : est-ce le même pays ?" },
      },
      media: "carte",
      loading: "Chargement de la carte…",
      alt: "Contour de pays à identifier",
      mediaSignaled: "Carte signalée",
      noMedia: "Pas de carte pour ce nom.",
      creditCommons: "Carte : Natural Earth · domaine public",
      creditWiki: "Carte : Natural Earth · domaine public",
      creditList: "Cartes : Natural Earth · domaine public",
      otherMedia: "Autres cartes",
      nameField: "Nom du pays",
      sameItemPrompt: "Ces deux cartes montrent-elles le même pays ?",
      sortLede: "Choisis le continent de chaque carte, puis valide.",
      pairAria: "Même pays",
      compareAlt: "Contour de pays à comparer",
      preparingTitle: "Préparation des cartes",
      preparingPair: "On tire des cartes pour comparer les pays.",
      preparingDefault: "On prépare les cartes de la partie.",
      pairFail: "Pas assez de cartes différentes pour ce mode.",
      resultsPerfectGroupes: "Toutes les cartes sont dans le bon continent.",
      resultsPerfect: "Tous les pays ont été reconnus.",
      referenceEmpty: "Aucun pays à afficher.",
      referenceLede: "Les pays par continent. Ouvre une fiche pour la carte et les critères.",
      ficheNoMedia: "Pas de carte pour ce pays.",
      groupWord: "continent",
    };
  }
  if (kind === "capitales") {
    return {
      kind,
      unit: "capitale",
      units: "capitales",
      groupLegend: "Continents",
      levels: { ...CAPITALES_LEVEL_COPY },
      modes: {
        qcm: { label: "Choix multiple", blurb: "Une photo de ville, quatre capitales." },
        texte: {
          label: "Texte libre",
          blurb: "Une photo, tu écris le nom de la capitale.",
        },
        description: {
          label: "Description",
          blurb: "Un texte indique le pays, puis quatre capitales.",
        },
        groupes: {
          label: "Ranger par continent",
          blurb: "Jusqu'à six photos à classer dans les continents cochés.",
        },
        paire: { label: "Même capitale", blurb: "Deux photos : est-ce la même capitale ?" },
      },
      media: "photo",
      loading: "Chargement de la photo…",
      alt: "Capitale à identifier",
      mediaSignaled: "Photo signalée",
      noMedia: "Pas de photo pour cette capitale.",
      creditCommons: "Photo : Wikimedia Commons",
      creditWiki: "Photo : Wikipédia",
      creditList: "Photos : Wikimedia Commons",
      otherMedia: "Autres photos",
      nameField: "Nom de la capitale",
      sameItemPrompt: "Ces deux photos montrent-elles la même capitale ?",
      sortLede: "Choisis le continent de chaque photo, puis valide.",
      pairAria: "Même capitale",
      compareAlt: "Capitale à comparer",
      preparingTitle: "Préparation des photos",
      preparingPair: "On tire des photos pour comparer les capitales.",
      preparingDefault: "On prépare les photos de la partie.",
      pairFail: "Pas assez de photos différentes pour ce mode.",
      resultsPerfectGroupes: "Toutes les photos sont dans le bon continent.",
      resultsPerfect: "Toutes les capitales ont été reconnues.",
      referenceEmpty: "Aucune capitale à afficher.",
      referenceLede: "Les capitales par continent. Ouvre une fiche pour la photo.",
      ficheNoMedia: "Pas de photo pour cette capitale.",
      groupWord: "continent",
    };
  }
  if (kind === "drapeaux") {
    return {
      kind,
      unit: "pays",
      units: "pays",
      groupLegend: "Continents",
      levels: { ...DRAPEAUX_LEVEL_COPY },
      modes: {
        qcm: { label: "Choix multiple", blurb: "Un drapeau, quatre pays." },
        texte: {
          label: "Texte libre",
          blurb: "Un drapeau, tu écris le nom du pays.",
        },
        description: {
          label: "Description",
          blurb: "Un texte décrit le drapeau, puis quatre pays.",
        },
        groupes: {
          label: "Ranger par continent",
          blurb: "Jusqu'à six drapeaux à classer dans les continents cochés.",
        },
        paire: { label: "Même pays", blurb: "Deux drapeaux : est-ce le même pays ?" },
      },
      media: "drapeau",
      loading: "Chargement du drapeau…",
      alt: "Drapeau à identifier",
      mediaSignaled: "Drapeau signalé",
      noMedia: "Pas de drapeau pour ce pays.",
      creditCommons: "Drapeau : Wikimedia Commons",
      creditWiki: "Drapeau : Wikipédia",
      creditList: "Drapeaux : Wikimedia Commons",
      otherMedia: "Autres drapeaux",
      nameField: "Nom du pays",
      sameItemPrompt: "Ces deux drapeaux montrent-ils le même pays ?",
      sortLede: "Choisis le continent de chaque drapeau, puis valide.",
      pairAria: "Même pays",
      compareAlt: "Drapeau à comparer",
      preparingTitle: "Préparation des drapeaux",
      preparingPair: "On tire des drapeaux pour comparer les pays.",
      preparingDefault: "On prépare les drapeaux de la partie.",
      pairFail: "Pas assez de drapeaux différents pour ce mode.",
      resultsPerfectGroupes: "Tous les drapeaux sont dans le bon continent.",
      resultsPerfect: "Tous les drapeaux ont été reconnus.",
      referenceEmpty: "Aucun drapeau à afficher.",
      referenceLede: "Les drapeaux par continent. Ouvre une fiche pour le drapeau.",
      ficheNoMedia: "Pas de drapeau pour ce pays.",
      groupWord: "continent",
    };
  }
  if (kind === "champignons") {
    return {
      kind,
      unit: "espèce",
      units: "espèces",
      groupLegend: "Groupes",
      levels: { ...LEVEL_COPY },
      modes: {
        qcm: { label: "Choix multiple", blurb: "Une photo, quatre noms." },
        texte: {
          label: "Texte libre",
          blurb: "Une photo, tu écris le nom. Les suggestions viennent des espèces de la partie.",
        },
        description: {
          label: "Description",
          blurb: "Pas de photo : un texte décrit le champignon, puis quatre choix.",
        },
        groupes: {
          label: "Ranger par groupe",
          blurb: "Jusqu'à six photos à classer dans les groupes cochés.",
        },
        paire: { label: "Même espèce", blurb: "Deux photos : est-ce la même espèce ?" },
      },
      media: "photo",
      loading: "Chargement de la photo…",
      alt: "Champignon à identifier",
      mediaSignaled: "Photo signalée",
      noMedia: "Pas de photo pour ce nom.",
      creditCommons: "Photo : Wikimedia Commons",
      creditWiki: "Photo : Wikipédia",
      creditList: "Photos : Wikimedia Commons",
      otherMedia: "Autres photos",
      nameField: "Nom de l'espèce",
      sameItemPrompt: "Ces deux photos montrent-elles la même espèce ?",
      sortLede: "Choisis le groupe de chaque photo, puis valide.",
      pairAria: "Même espèce",
      compareAlt: "Champignon à comparer",
      preparingTitle: "Préparation des photos",
      preparingPair: "On tire des photos pour comparer les espèces.",
      preparingDefault: "On prépare les photos de la partie.",
      pairFail: "Pas assez de photos différentes pour ce mode.",
      resultsPerfectGroupes: "Toutes les photos sont dans le bon groupe.",
      resultsPerfect: "Toutes les espèces ont été reconnues.",
      referenceEmpty: "Aucune espèce à afficher.",
      referenceLede: "Les espèces par groupe. Ouvre une fiche pour les photos et les critères.",
      ficheNoMedia: "Pas de photo pour cette espèce.",
      groupWord: "groupe",
    };
  }

  const subject =
    kind === "plantes"
      ? {
          description: "Pas de photo : un texte décrit la plante, puis quatre choix.",
          alt: "Plante à identifier",
          unit: "espèce",
          units: "espèces",
          nameField: "Nom de l'espèce",
        }
      : kind === "fruits"
        ? {
            description: "Pas de photo : un texte décrit le fruit ou légume, puis quatre choix.",
            alt: "Fruit ou légume à identifier",
            unit: "aliment",
            units: "aliments",
            nameField: "Nom de l'aliment",
          }
        : kind === "poissons"
          ? {
              description: "Pas de photo : un texte décrit le poisson, puis quatre choix.",
              alt: "Poisson à identifier",
              unit: "espèce",
              units: "espèces",
              nameField: "Nom de l'espèce",
            }
          : kind === "reptiles"
            ? {
                description: "Pas de photo : un texte décrit le reptile, puis quatre choix.",
                alt: "Reptile à identifier",
                unit: "espèce",
                units: "espèces",
                nameField: "Nom de l'espèce",
              }
            : kind === "insectes"
              ? {
                  description: "Pas de photo : un texte décrit l'insecte, puis quatre choix.",
                  alt: "Insecte à identifier",
                  unit: "espèce",
                  units: "espèces",
                  nameField: "Nom de l'espèce",
                }
              : kind === "mammiferes"
                ? {
                    description: "Pas de photo : un texte décrit le mammifère, puis quatre choix.",
                    alt: "Mammifère à identifier",
                    unit: "espèce",
                    units: "espèces",
                    nameField: "Nom de l'espèce",
                  }
                : kind === "mineraux"
                  ? {
                      description: "Pas de photo : un texte décrit le minéral, puis quatre choix.",
                      alt: "Minéral à identifier",
                      unit: "minéral",
                      units: "minéraux",
                      nameField: "Nom du minéral",
                    }
                  : kind === "bebes"
                    ? {
                        description: "Pas de photo : un texte décrit le petit, puis quatre noms de bébés.",
                        alt: "Bébé animal à identifier",
                        unit: "bébé",
                        units: "bébés",
                        nameField: "Nom du bébé",
                      }
                    : kind === "feuilles"
                      ? {
                          description: "Pas de photo : un texte décrit la feuille, puis quatre arbres.",
                          alt: "Feuille d’arbre à identifier",
                          unit: "arbre",
                          units: "arbres",
                          nameField: "Nom de l’arbre",
                        }
                      : kind === "nuages"
                        ? {
                            description: "Pas de photo : un texte décrit le nuage, puis quatre types.",
                            alt: "Nuage à identifier",
                            unit: "nuage",
                            units: "nuages",
                            nameField: "Type de nuage",
                          }
                        : kind === "fossiles"
                          ? {
                              description: "Pas de photo : un texte décrit le fossile, puis quatre noms.",
                              alt: "Fossile à identifier",
                              unit: "fossile",
                              units: "fossiles",
                              nameField: "Nom du fossile",
                            }
                          : kind === "coquillages"
                            ? {
                                description: "Pas de photo : un texte décrit le coquillage, puis quatre noms.",
                                alt: "Coquillage à identifier",
                                unit: "coquillage",
                                units: "coquillages",
                                nameField: "Nom du coquillage",
                              }
                            : kind === "traces"
                              ? {
                                  description: "Pas de photo : un texte décrit la trace, puis quatre choix.",
                                  alt: "Trace d’animal à identifier",
                                  unit: "trace",
                                  units: "traces",
                                  nameField: "Nom de la trace",
                                }
                              : kind === "mixed"
                                ? {
                                    description: "Pas de photo : un texte décrit l’élément, puis quatre choix.",
                                    alt: "Élément à identifier",
                                    unit: "entrée",
                                    units: "entrées",
                                    nameField: "Nom",
                                  }
                                : {
                                    description: "Pas de photo : un texte décrit l'oiseau, puis quatre choix.",
                                    alt: "Oiseau à identifier",
                                    unit: "espèce",
                                    units: "espèces",
                                    nameField: "Nom de l'espèce",
                                  };

  const species = subject.unit === "espèce";
  const feminine = ["trace", "entrée"].includes(subject.unit);

  return {
    kind,
    unit: subject.unit,
    units: subject.units,
    groupLegend: "Groupes",
    levels: { ...LEVEL_COPY },
    modes: {
      qcm: {
        label: "Choix multiple",
        blurb:
          kind === "bebes"
            ? "Une photo de petit, quatre noms de bébés."
            : kind === "feuilles"
              ? "Une feuille, quatre arbres."
              : kind === "nuages"
                ? "Une photo de nuage, quatre types."
                : kind === "fossiles"
                  ? "Une photo de fossile, quatre noms."
                  : kind === "coquillages"
                    ? "Une photo de coquillage, quatre noms."
                    : kind === "traces"
                      ? "Une photo de trace, quatre choix."
                      : "Une photo, quatre noms.",
      },
      texte: {
        label: "Texte libre",
        blurb: "Une photo, tu écris le nom. Les suggestions viennent des espèces de la partie.",
      },
      description: { label: "Description", blurb: subject.description },
      groupes: {
        label: "Ranger par groupe",
        blurb: "Jusqu'à six photos à classer dans les groupes cochés.",
      },
      paire: { label: "Même espèce", blurb: "Deux photos : est-ce la même entrée ?" },
      variantes: {
        label: "Variantes",
        blurb: "Deux photos d'espèces proches, tirées chacune au hasard. Le même nom peut revenir deux fois.",
      },
      sexes: {
        label: "Mâle ou femelle",
        blurb: "Le nom est donné. Deux photos tirées au hasard : les deux peuvent être des mâles, ou des femelles.",
      },
      chant: {
        label: "Chant",
        blurb: "D'abord le chant, puis une photo très pixelisée qui s'éclaircit.",
      },
    },
    media: "photo",
    loading: "Chargement de la photo…",
    alt: subject.alt,
    mediaSignaled: "Photo signalée",
    noMedia: "Pas de photo pour ce nom.",
    creditCommons: "Photo : Wikimedia Commons",
    creditWiki: "Photo : Wikipédia",
    creditList: "Photos : Wikimedia Commons",
    otherMedia: "Autres photos",
    nameField: subject.nameField,
    sameItemPrompt: "Ces deux photos montrent-elles la même entrée ?",
    sortLede: "Choisis le groupe de chaque photo, puis valide.",
    pairAria: "Même entrée",
    compareAlt: subject.alt.replace("à identifier", "à comparer"),
    preparingTitle: "Préparation des photos",
    preparingPair: `On tire des photos pour comparer les ${subject.units}.`,
    preparingDefault: "On prépare les photos de la partie.",
    pairFail: "Pas assez de photos différentes pour ce mode.",
    resultsPerfectGroupes: "Toutes les photos sont dans le bon groupe.",
    resultsPerfect: species || feminine
      ? `Toutes les ${subject.units} ont été reconnues.`
      : `Tous les ${subject.units} ont été reconnus.`,
    referenceEmpty: `${species || feminine ? "Aucune" : "Aucun"} ${subject.unit} à afficher.`,
    referenceLede: `Les ${subject.units} par groupe. Ouvre une fiche pour les photos et les critères.`,
    ficheNoMedia: species ? "Pas de photo pour cette espèce." : "Pas de photo pour cette fiche.",
    groupWord: "groupe",
  };
}

function availableModes(category = state.category) {
  const copy = quizCopy(category);
  const allowed = new Set(modesForKind(quizKind(category)));
  return MODES.filter((mode) => allowed.has(mode.id)).map((mode) => ({
    id: mode.id,
    label: copy.modes[mode.id]?.label || mode.label || mode.id,
    blurb: copy.modes[mode.id]?.blurb || "",
  }));
}

const SITE_FOOTER = "© 2026 Emsacras";
const SITE_ORIGIN = "https://quiquiz.fr/";

const DEFAULT_SEO = {
  title: "QuiQuiz — Quiz nature, oiseaux, plantes et géographie",
  description:
    "QuiQuiz : quiz gratuits en images pour reconnaître oiseaux, plantes, champignons, animaux, coquillages, traces, minéraux, pays, drapeaux, nuages et fossiles. Jouable tout de suite avec Cui-Cui.",
};

function setMetaContent(selector, content, attr = "content") {
  const node = document.querySelector(selector);
  if (node) node.setAttribute(attr, content);
}

function setPageSeo({ title, description } = {}) {
  const nextTitle = title || DEFAULT_SEO.title;
  const nextDescription = description || DEFAULT_SEO.description;
  document.title = nextTitle;
  setMetaContent('meta[name="description"]', nextDescription);
  setMetaContent('meta[property="og:title"]', nextTitle);
  setMetaContent('meta[property="og:description"]', nextDescription);
  setMetaContent('meta[property="og:url"]', SITE_ORIGIN);
  setMetaContent('meta[name="twitter:title"]', nextTitle);
  setMetaContent('meta[name="twitter:description"]', nextDescription);
  setMetaContent('link[rel="canonical"]', SITE_ORIGIN, "href");
}

function categorySeo(category = state.category) {
  const name = category ? quizTitle(category) : "Quiz";
  return {
    title: `Quiz ${name} — QuiQuiz`,
    description:
      category?.description ||
      `Quiz ${name} en images sur QuiQuiz : QCM, texte libre, groupes et plus.`,
  };
}

function applyPlaySeo(position, total) {
  const name = state.category ? quizTitle(state.category) : "Quiz";
  setPageSeo({
    title: `Question ${position} sur ${total} — ${name} — QuiQuiz`,
    description: categorySeo().description,
  });
}

function catalogQuizHref(entry) {
  if (!entry || entry.aVenir) return "";
  if (entry.fichier) {
    const id =
      String(entry.fichier)
        .replace(/^data\//, "")
        .replace(/\.json$/i, "") || entry.id;
    return id ? `#/quiz/${encodeURIComponent(id)}` : "";
  }
  if (entry.id && (entry.categorie || entry.questions)) {
    return `#/quiz/${encodeURIComponent(entry.id)}`;
  }
  return "";
}

function updateFooter() {
  const node = document.querySelector(".site-footer p");
  if (!node) return;
  node.textContent = SITE_FOOTER;
}

function ficheHref(question) {
  const categoryId = question?.sourceQuizId || state.category?.id;
  const scientificName = question?.nom_scientifique;
  if (!categoryId || !scientificName) return "";
  const hash = `#/fiche/${categoryId}/${encodeURIComponent(scientificName)}`;
  return `${location.origin}${location.pathname}${location.search}${hash}`;
}

function ficheLinkButton(question, label = "Voir la fiche") {
  const href = ficheHref(question);
  if (!href) return null;
  return h("a", {
    class: "btn secondary fiche-link",
    href,
    target: "_blank",
    rel: "noopener noreferrer",
    text: label,
  });
}

const VOLUME_KEY = "birdquiz:volume";

const CHANT_LOOKS = [
  null,
  { cells: 8, blur: 18 },
  { cells: 16, blur: 10 },
  { cells: 28, blur: 5 },
  { cells: 48, blur: 2 },
  { cells: 0, blur: 0 },
];

const CHANT_LABELS = ["", "Très pixelisé", "Pixelisé", "Flou", "Presque net", "Photo nette"];


const DIMORPHIC = new Set([
  "Merle noir",
  "Moineau domestique",
  "Pinson des arbres",
  "Bouvreuil pivoine",
  "Verdier d'Europe",
  "Linotte mélodieuse",
  "Tarin des aulnes",
  "Serin cini",
  "Bruant jaune",
  "Canard colvert",
  "Sarcelle d'hiver",
  "Sarcelle d'été",
  "Canard souchet",
  "Canard chipeau",
  "Fuligule milouin",
  "Fuligule morillon",
  "Fuligule milouinan",
  "Nette rousse",
  "Harle bièvre",
  "Harle huppé",
  "Macreuse noire",
  "Faucon crécerelle",
  "Busard Saint-Martin",
  "Busard cendré",
  "Busard des roseaux",
  "Épervier d'Europe",
  "Pic épeiche",
  "Pic épeichette",
  "Pic vert",
  "Loriot d'Europe",
  "Rougequeue noir",
  "Tarier des prés",
  "Fauvette à tête noire",
]);

const MODE_LABEL = Object.fromEntries(
  MODES.map((mode) => [mode.id, mode.label || mode.id]),
);

function modeLabel(modeId, category = state.category) {
  return quizCopy(category).modes[modeId]?.label || MODE_LABEL[modeId] || modeId;
}

const PLACEHOLDER = "assets/placeholder.svg";
const SAFE_FISH_KEY = "birdquiz:safe-fish";

function loadSafeFish() {
  try {
    return localStorage.getItem(SAFE_FISH_KEY) === "1";
  } catch {
    return false;
  }
}

function syncSafeFish() {
  // Réglage d’entraînement : le test garde les photos habituelles.
  setSafeFish(state.category?.id === "poissons-france" && state.safeFish && !state.isValidationTest);
}

function syncOutlineMaps() {
  setOutlineMaps(state.category?.id === "pays-monde");
}

function syncFlagImages() {
  setFlagImages(state.category?.id === "drapeaux-monde");
}

function syncCapitalImages() {
  setCapitalImages(state.category?.id === "capitales-monde");
}

function syncMineralImages() {
  setMineralImages(state.category?.id === "rochers-mineraux");
}

function syncFruitImages() {
  setFruitImages(state.category?.id === "fruits-legumes");
}

function syncImagePolicy() {
  syncSafeFish();
  syncOutlineMaps();
  syncFlagImages();
  syncCapitalImages();
  syncMineralImages();
  syncFruitImages();
}

function saveSafeFish(enabled) {
  state.safeFish = Boolean(enabled);
  try {
    localStorage.setItem(SAFE_FISH_KEY, state.safeFish ? "1" : "0");
  } catch {
    // Le quiz reste jouable si le stockage est bloqué.
  }
  syncSafeFish();
}

const state = {
  categories: [],
  category: null,
  difficulty: null,
  mode: "qcm",
  selectedGroups: [],
  notice: "",
  prepToken: 0,
  questions: [],
  index: 0,
  score: 0,
  missed: [],
  revealed: false,
  outcome: null,
  error: "",
  pointTotal: 0,
  fiche: null,
  referenceGroup: "",
  catalog: null,
  nav: { categoryId: "" },
  safeFish: loadSafeFish(),
  isDaily: false,
  dailyStartedAt: 0,
  dailyMeta: null,
  dailyToday: null,
  dailyFor: "",
  reviseQueue: [],
  reviseIndex: 0,
  reviseRevealed: false,
  reviseFromCarnet: false,
  resultUnlocks: null,
  dailyUnlocks: null,
  calendarMonth: null,
  isValidationTest: false,
  validationGroupId: "",
  lastValidation: null,
  lastValidationScore: null,
  replayMissed: false,
  trainDifficulty: DEFAULT_DIFFICULTY,
  mixRegion: "",
  customizeOpen: false,
  mockExam: false,
  searchQuery: "",
};

let searchIndexPromise = null;

let countryDescriptions = null;
let countryDescriptionsPromise = null;

let screen = "loading";

const top = document.querySelector("#top");
const view = document.querySelector("#view");

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "hidden") node.hidden = Boolean(value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const GROUPS_PREFIX = "birdquiz:groupes:";

function defaultGroupIds(category) {
  // Par défaut : tous les groupes cochés (premier lancement).
  return (category.groupes || []).map((group) => group.id).filter(Boolean);
}

function loadSelectedGroups(category) {
  try {
    const raw = localStorage.getItem(GROUPS_PREFIX + category.id);
    if (!raw) return defaultGroupIds(category);
    const known = new Set((category.groupes || []).map((group) => group.id));
    const ids = JSON.parse(raw).filter((id) => known.has(id));
    return ids.length ? ids : defaultGroupIds(category);
  } catch {
    return defaultGroupIds(category);
  }
}

function saveSelectedGroups(category, ids) {
  try {
    localStorage.setItem(GROUPS_PREFIX + category.id, JSON.stringify(ids));
  } catch {
    // Le quiz reste jouable si le stockage est bloqué.
  }
}

const MODE_PREFIX = "birdquiz:mode:";

function loadMode(category) {
  try {
    const raw = localStorage.getItem(MODE_PREFIX + category.id);
    if (availableModes(category).some((mode) => mode.id === raw)) return raw;
    if (raw && MODES.some((mode) => mode.id === raw)) {
      saveMode(category, "qcm");
    }
  } catch {
    // Le choix multiple reste le mode par défaut.
  }
  return "qcm";
}

function saveMode(category, mode) {
  try {
    localStorage.setItem(MODE_PREFIX + category.id, mode);
  } catch {
    // Le quiz reste jouable si le stockage est bloqué.
  }
}

function fold(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function groupLabel(groupId) {
  return state.category?.groupes?.find((group) => group.id === groupId)?.label || groupId;
}

function questionsFor(category, levelId) {
  const selected = new Set(state.selectedGroups || []);
  const pool = category.questions.filter((question) => !question.groupe || selected.has(question.groupe));
  if (levelId === "melange") return pool;
  return pool.filter((question) => question.difficulte === levelId);
}

/** Compteur affiché sur les cartes niveau (plafond 16 sauf mélange). */
function levelDisplayCount(rawCount, levelId) {
  const n = Number(rawCount) || 0;
  if (levelId === "melange") return n;
  return Math.min(n, LEVEL_QCM_CAP);
}

/** Pool jouable : mélange = tout ; sinon max 16 après mélange. */
function pickLevelQuestions(source, difficulty) {
  const shuffled = shuffle(source);
  if (difficulty === "melange") return shuffled;
  return shuffled.slice(0, LEVEL_QCM_CAP);
}

function variantRounds(category, levelId) {
  const selected = new Set(state.selectedGroups || []);
  const known = category.questions.filter((question) => !question.groupe || selected.has(question.groupe));
  const byName = new Map(known.map((question) => [fold(question.nom_commun), question]));
  const rounds = [];
  for (const names of VARIANT_FAMILIES) {
    const members = names.map((name) => byName.get(fold(name))).filter(Boolean);
    if (members.length < 2) continue;
    if (levelId !== "melange" && !members.some((member) => member.difficulte === levelId)) continue;
    rounds.push(members);
  }
  return rounds;
}

function sexCandidates(category, levelId) {
  const wanted = new Set([...DIMORPHIC].map((name) => fold(name)));
  return questionsFor(category, levelId).filter((question) => wanted.has(fold(question.nom_commun)));
}


function scoreTotal() {
  if (state.mode === "variantes" || state.mode === "sexes") {
    return state.pointTotal || state.questions.length;
  }
  return state.questions.length;
}

function normalizeQuestion(question) {
  const options = [...new Set([question.nom_commun, ...(question.options || [])])].slice(0, 4);
  return { ...question, options };
}

function currentQuestion() {
  return state.questions[state.index];
}

let entrySpares = createEntrySpares([]);

function setEntrySpares(pools, options = {}) {
  entrySpares = createEntrySpares(pools, { shuffle, ...options });
}

/**
 * Remplace une entrée sans photo par une autre entrée de la partie.
 * Sans remplaçant, la question sort de cette partie. Les données ne changent pas.
 * Renvoie "swapped", "dropped" ou "".
 */
function replaceEntryWithoutPhoto(question) {
  const index = state.questions.indexOf(question);
  if (index < 0 || state.revealed || navigator.onLine === false) return "";
  if (!entrySpares.miss(question)) return "";
  const spare = entrySpares.take(state.questions, state.isValidationTest ? question : null);
  if (spare) {
    const next = { ...spare, options: shuffle(spare.options || [spare.nom_commun]) };
    if (question.sortKey) Object.assign(next, { chosenGroup: "", sortKey: question.sortKey });
    state.questions[index] = next;
    return "swapped";
  }
  state.questions.splice(index, 1);
  return "dropped";
}

function replaceCurrentEntry(question) {
  const outcome = replaceEntryWithoutPhoto(question);
  if (!outcome) return false;
  if (!state.questions.length) {
    state.notice = "Aucune photo disponible pour ce niveau. Choisis un autre niveau, ou réessaie.";
    setScreen("levels");
    return true;
  }
  if (state.index >= state.questions.length) {
    state.index = state.questions.length - 1;
    finishQuiz();
    return true;
  }
  setScreen("quiz");
  return true;
}

function show(parent, ...nodes) {
  parent.replaceChildren(...nodes.filter((node) => node instanceof Node));
}

function setScreen(next) {
  closePhoto();
  const screenChanged = screen !== next;
  if (next === "levels" && screenChanged) restoreTrainingSettings();
  if (screen === "test" && next !== "test") leaveTestScreen();
  if (screen === "defi" && next !== "defi") dailyFlow.leave();
  if (next !== "revise") state.reviseFromCarnet = false;
  screen = next;
  if (next === "levels" && (screenChanged || testStatusFor !== state.category?.id)) void refreshTestStatus();
  if (next === "carnet" && screenChanged) void refreshCarnetStamps();
  mount();
  syncRouteFromScreen();
  // Ne pas remonter en haut entre deux questions du même quiz.
  if (screenChanged) window.scrollTo(0, 0);
}

function abandonValidationTestIfNeeded() {
  if (!state.isValidationTest || screen !== "quiz") return;
  state.isValidationTest = false;
  state.validationGroupId = "";
  state.lastValidation = null;
}

function goHome() {
  abandonValidationTestIfNeeded();
  state.prepToken += 1;
  state.category = null;
  state.difficulty = null;
  state.questions = [];
  state.notice = "";
  state.nav = { categoryId: "" };
  state.isValidationTest = false;
  state.validationGroupId = "";
  state.lastValidation = null;
  syncImagePolicy();
  updateFooter(null);
  setScreen("home");
}

function openTrainTab() {
  if (state.category && (screen === "levels" || screen === "reference" || screen === "fiche" || screen === "revise")) {
    setScreen("levels");
    return;
  }
  if (screen === "categorie" && state.nav.categoryId) {
    setScreen("categorie");
    return;
  }
  goHome();
}

function openCategoryPage(categoryId) {
  abandonValidationTestIfNeeded();
  state.prepToken += 1;
  state.category = null;
  state.difficulty = null;
  state.questions = [];
  state.notice = "";
  state.nav = { categoryId };
  state.isValidationTest = false;
  syncImagePolicy();
  updateFooter(null);
  setScreen("categorie");
}

function openGrandMix() {
  abandonValidationTestIfNeeded();
  state.category = null;
  state.notice = "";
  setScreen("grand-melange");
}

function openCarnet() {
  abandonValidationTestIfNeeded();
  setScreen("carnet");
}

function openClassement() {
  abandonValidationTestIfNeeded();
  setScreen("classement");
}

function parentCategoryId(category = state.category) {
  if (!category || category._merged) return "";
  const found = findCategoryForLeaf(catalogDomains(), category.id);
  if (found) return found.id;
  const leaf = flattenCatalogLeaves(state.catalog || { domains: [] }).find((entry) => {
    const fromFile = String(entry.fichier || "")
      .replace(/^data\//, "")
      .replace(/\.json$/i, "");
    return entry.id === category.id || fromFile === category.id;
  });
  return leaf ? findCategoryForLeaf(catalogDomains(), leaf.id)?.id || "" : "";
}

function leaveQuizPage() {
  const parent = parentCategoryId();
  state.category = null;
  state.notice = "";
  syncImagePolicy();
  updateFooter(null);
  if (parent) openCategoryPage(parent);
  else goHome();
}

function quizRegionChoices(category = state.category) {
  if (!category) return null;
  return regionChoices(catalogDomains(), {
    id: category.id,
    merged: Boolean(category._merged),
    groupIds: defaultGroupIds(category),
  });
}

function visibleGroupIds(category = state.category) {
  return groupsInRegion(defaultGroupIds(category), quizRegionChoices(category), state.mixRegion);
}

/** Recharge les réglages d’entraînement, que le test, le défi ou les erreurs ont pu remplacer. */
function restoreTrainingSettings() {
  const category = state.category;
  if (!category) return;
  state.isValidationTest = false;
  state.validationGroupId = "";
  state.isDaily = false;
  state.dailyStartedAt = 0;
  state.replayMissed = false;
  state.lastValidation = null;
  state.mode = loadMode(category);
  state.trainDifficulty = loadDifficulty(category.id);
  const choices = quizRegionChoices(category);
  const region = loadMixRegion(category.id);
  state.mixRegion =
    choices?.kind === "filter" && choices.options.some((option) => option.id === region) ? region : "";
  state.selectedGroups = restrictGroups(visibleGroupIds(category), loadSelectedGroups(category));
  syncImagePolicy();
}

function openCategory(category, { keepCustomize = false } = {}) {
  state.category = category;
  state.customizeOpen = keepCustomize;
  state.mockExam = false;
  restoreTrainingSettings();
  state.notice = "";
  updateFooter(category);
  setScreen("levels");
}

/** Redessine la page du quiz en gardant le focus sur le réglage touché. */
function remountQuizPage() {
  const key = document.activeElement?.getAttribute?.("data-setting") || "";
  mount();
  if (!key) return;
  const target = [...view.querySelectorAll("[data-setting]")].find(
    (node) => node.getAttribute("data-setting") === key,
  );
  target?.focus({ preventScroll: true });
}

function selectMode(mode) {
  if (!availableModes().some((item) => item.id === mode)) return;
  state.mode = mode;
  state.notice = "";
  saveMode(state.category, mode);
  remountQuizPage();
}

function selectDifficulty(difficulty) {
  state.trainDifficulty = difficulty;
  state.notice = "";
  saveDifficulty(state.category.id, difficulty);
  remountQuizPage();
}

function setTrainingGroups(ids) {
  state.selectedGroups = ids;
  state.notice = "";
  saveSelectedGroups(state.category, ids);
}

function toggleGroup(groupId) {
  setTrainingGroups(toggleGroupChoice(visibleGroupIds(), state.selectedGroups, groupId));
  remountQuizPage();
}

async function pickRegion(option) {
  const choices = quizRegionChoices();
  if (!choices) return;
  if (choices.kind === "filter") {
    state.mixRegion = option.id;
    saveMixRegion(state.category.id, option.id);
    setTrainingGroups(visibleGroupIds());
    remountQuizPage();
    return;
  }
  if (option.id === choices.current) return;
  try {
    const next = option.mixId ? await buildMixById(option.mixId) : await loadCategory(option.file);
    if (!next) return;
    rememberCategory(next);
    openCategory(next, { keepCustomize: true });
    view.querySelector(`[data-setting="region:${option.id}"]`)?.focus({ preventScroll: true });
  } catch {
    state.notice = "Impossible de charger ce quiz.";
    mount();
  }
}

function resetTrainingSettings() {
  const category = state.category;
  state.mode = "qcm";
  saveMode(category, "qcm");
  state.trainDifficulty = DEFAULT_DIFFICULTY;
  saveDifficulty(category.id, DEFAULT_DIFFICULTY);
  if (state.mixRegion) saveMixRegion(category.id, "");
  state.mixRegion = "";
  setTrainingGroups(defaultGroupIds(category));
  if (category.id === "poissons-france") saveSafeFish(false);
  state.mockExam = false;
  remountQuizPage();
}

function playTraining() {
  const difficulty = state.trainDifficulty;
  saveDifficulty(state.category.id, difficulty);
  void startQuiz(difficulty);
}

function resetRound() {
  state.index = 0;
  state.score = 0;
  state.missed = [];
  state.revealed = false;
  state.outcome = null;
  state.notice = "";
}

function canLaunchValidationTest(category) {
  if (!category || category._merged || !state.catalog) return false;
  const leaves = flattenCatalogLeaves(state.catalog);
  return leaves.some((leaf) => {
    const gameId = String(leaf.fichier || "")
      .replace(/^data\//, "")
      .replace(/\.json$/i, "");
    return gameId === category.id || leaf.id === category.id;
  });
}

function mockExamGroups(category) {
  const all = defaultGroupIds(category);
  const chosen = state.selectedGroups.filter((id) => all.includes(id));
  return chosen.length && chosen.length < all.length ? chosen : [];
}

function mockExamCount(category) {
  const groups = mockExamGroups(category);
  const pool = (category.questions || []).filter((question) => !groups.length || groups.includes(question.groupe));
  return Math.min(groups.length === 1 ? 10 : 20, pool.length);
}

function startMockExam() {
  const groups = mockExamGroups(state.category);
  if (groups.length === 1) startValidationTest(groups[0]);
  else startValidationTest("", groups);
}

function startValidationTest(groupId = "", groupIds = []) {
  if (!canLaunchValidationTest(state.category)) return;
  const pool = state.category.questions || [];
  const questions = groupId
    ? pickGroupTestQuestions(pool, groupId)
    : pickQuizTestQuestions(groupIds.length ? pool.filter((question) => groupIds.includes(question.groupe)) : pool);
  if (!questions.length) {
    state.notice = "Pas assez de questions pour cet examen blanc.";
    mount();
    return;
  }
  state.isDaily = false;
  state.isValidationTest = true;
  syncImagePolicy();
  state.replayMissed = false;
  state.validationGroupId = String(groupId || "");
  state.lastValidation = { groupId: String(groupId || ""), groupIds };
  state.mode = "qcm";
  state.difficulty = "melange";
  state.resultTotal = null;
  resetRound();
  state.questions = questions.map((question) => {
    const normalized = normalizeQuestion(question);
    return { ...normalized, options: shuffle(normalized.options) };
  });
  const examPool = groupId
    ? pool.filter((question) => question.groupe === groupId)
    : groupIds.length
      ? pool.filter((question) => groupIds.includes(question.groupe))
      : pool;
  setEntrySpares([examPool.map(normalizeQuestion)]);
  setScreen("quiz");
  preloadQuizQuestions(state.questions, state.questions[0]);
}

async function ensureCountryDescriptions() {
  if (countryDescriptions) return countryDescriptions;
  if (!countryDescriptionsPromise) {
    countryDescriptionsPromise = loadCategory("data/pays-monde.json")
      .then((category) => {
        const map = new Map();
        for (const question of category?.questions || []) {
          if (question?.nom_commun && question.description) {
            map.set(question.nom_commun, question.description);
          }
        }
        countryDescriptions = map;
        return map;
      })
      .catch(() => {
        countryDescriptionsPromise = null;
        return new Map();
      });
  }
  return countryDescriptionsPromise;
}

async function startQuiz(difficulty) {
  syncImagePolicy();
  const groupsBlocked = state.mode === "groupes" && state.selectedGroups.length < 2;
  const source = questionsFor(state.category, difficulty).map(normalizeQuestion);
  if (!source.length || groupsBlocked) return;
  state.isDaily = false;
  state.isValidationTest = false;
  state.validationGroupId = "";
  state.lastValidation = null;
  state.lastValidationScore = null;
  state.replayMissed = false;
  state.difficulty = difficulty;
  state.resultTotal = null;
  saveLastQuiz(state.category.id);
  resetRound();

  if (state.mode === "description") {
    const quizId = state.category?.id || "";
    const sample = source.find((question) => needsCountryDescriptions(question, quizId));
    if (sample || quizId === "capitales-monde") {
      await ensureCountryDescriptions();
    }
  }

  setEntrySpares([source, questionsFor(state.category, "melange").map(normalizeQuestion)]);

  if (state.mode === "groupes") {
    state.questions = shuffle(source)
      .slice(0, 6)
      .map((question, index) => ({ ...question, chosenGroup: "", sortKey: sortCardKey(index) }));
    setScreen("quiz");
    preloadQuizQuestions(state.questions, state.questions[0]);
    return;
  }

  const capped = pickLevelQuestions(source, difficulty);

  if (state.mode === "paire") {
    state.questions = [];
    state.pointTotal = 0;
    state.prepToken += 1;
    const token = state.prepToken;
    setScreen("preparing");
    buildPairs(capped, token, entrySpares);
    return;
  }

  if (state.mode === "variantes") {
    let rounds = variantRounds(state.category, difficulty);
    if (!rounds.length) return;
    let spareRounds = [];
    if (difficulty !== "melange") {
      const mixed = shuffle(rounds);
      rounds = mixed.slice(0, LEVEL_QCM_CAP);
      spareRounds = mixed.slice(LEVEL_QCM_CAP);
    }
    state.questions = [];
    state.pointTotal = 0;
    state.prepToken += 1;
    const token = state.prepToken;
    setScreen("preparing");
    buildVariants(rounds, token, spareRounds);
    return;
  }

  if (state.mode === "sexes") {
    const sexPool = sexCandidates(state.category, difficulty);
    const candidates = pickLevelQuestions(sexPool, difficulty);
    if (!candidates.length) return;
    state.questions = [];
    state.pointTotal = 0;
    state.prepToken += 1;
    const token = state.prepToken;
    setScreen("preparing");
    buildSexes(candidates, token, shuffle(sexPool.filter((bird) => !candidates.includes(bird))));
    return;
  }


  state.questions = capped.map((question) => ({
    ...question,
    options: shuffle(question.options),
  }));
  setScreen("quiz");
  if (state.mode !== "description") {
    preloadQuizQuestions(state.questions, state.questions[0]);
  }
  if (state.mode === "chant") {
    preloadSpeciesAudio(
      state.questions.slice(0, 2).map((question) => question.nom_scientifique),
      state.questions[0]?.nom_scientifique,
    );
  }
}

function restartQuiz() {
  if (state.lastValidation) {
    startValidationTest(state.lastValidation.groupId, state.lastValidation.groupIds || []);
    return;
  }
  startQuiz(state.difficulty);
}

function dailyElapsedMs() {
  if (!state.dailyStartedAt) return 0;
  return Math.max(0, Math.min(60 * 60 * 1000, Date.now() - state.dailyStartedAt));
}

async function fetchDailyLeaderboard(date = parisDateKey()) {
  try {
    const res = await fetch(`/api/daily/leaderboard?date=${encodeURIComponent(date)}`, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

async function fetchDailyToday() {
  const res = await dailyApi.today();
  if (!res.ok || !res.data?.daily) return null;
  const payload = res.data;
  state.dailyToday = payload;
  state.dailyFor = `${parisDateKey()}:${getCachedMe()?.id || ""}`;
  state.dailyMeta = payload.daily;
  rememberParisTransition(payload.transitionDay);
  if (payload.mine?.status === "closed") keepDailyResult(payload.mine);
  return payload;
}

function keepDailyResult(result) {
  const unlocked = recordServerDaily(result);
  if (!unlocked) return;
  scheduleProgressSync();
  if (unlocked.length) state.dailyUnlocks = { attemptId: result.id, badges: unlocked, seen: false };
}

const dailyFlow = createDailyFlow({
  h,
  view,
  renderTop,
  optionButtons,
  feedbackHead,
  wikiLink: wikipediaLink,
  isOpen: () => screen === "defi",
  show: () => {
    state.notice = "";
    setScreen("defi");
  },
  remount: () => {
    if (screen === "defi") mount();
  },
  guardTop: (ask) => {
    for (const button of top.querySelectorAll(".brand, .profile-account-btn")) {
      button.addEventListener(
        "click",
        (event) => {
          event.stopImmediatePropagation();
          ask();
        },
        { capture: true },
      );
    }
  },
  onUpdate: (summary) => {
    if (state.dailyToday?.daily?.date === summary.date) state.dailyToday.mine = summary;
    if (summary.status === "closed") keepDailyResult(summary);
  },
  unlocks: (result) => (state.dailyUnlocks?.attemptId === result.id ? unlockCard(state.dailyUnlocks) : null),
  onResult: (result) => {
    if (state.dailyToday?.daily?.date === result.date) state.dailyToday.mine = result;
    else state.dailyToday = null;
    keepDailyResult(result);
  },
  ficheLink: (quizId, item) =>
    quizId && item.nomScientifique
      ? h("a", {
          class: "wiki-link",
          href: `#/fiche/${encodeURIComponent(quizId)}/${encodeURIComponent(item.nomScientifique)}`,
          target: "_blank",
          rel: "noopener",
          text: "Fiche et autres photos",
        })
      : null,
  mascot: (ratio) => mascotImg(ratio >= 0.5 ? MASCOT.victory : MASCOT.fail, "results-mascot", "96"),
  providers: getProviders,
  onRanking: () => openClassement(),
  onLogin: loginForDaily,
  onHome: () => goHome(),
});

function mountDaily() {
  setPageSeo({ title: "Défi du jour — QuiQuiz", description: "Le défi du jour de QuiQuiz." });
  dailyFlow.mount();
}

function backToMenu() {
  abandonValidationTestIfNeeded();
  if (state.isDaily && state.category) {
    // Abandon = tentative consommée (score partiel / total du défi).
    const total = scoreTotal();
    const totalMs = dailyElapsedMs();
    saveDailyResult(state.category.id, state.score, total, state.dailyMeta?.date || parisDateKey(), totalMs);
    state.isDaily = false;
    state.dailyStartedAt = 0;
    scheduleProgressSync();
  }
  state.prepToken += 1;
  state.questions = [];
  state.index = 0;
  state.score = 0;
  state.missed = [];
  state.revealed = false;
  state.outcome = null;
  state.isValidationTest = false;
  state.validationGroupId = "";
  setScreen("levels");
}

function answeredCount() {
  if (state.revealed) return state.index + 1;
  return state.index;
}

function finishQuiz(options = {}) {
  const early = Boolean(options.early);
  let total = scoreTotal();
  if (early) {
    total = answeredCount();
    if (total <= 0) {
      backToMenu();
      return;
    }
  }
  if (state.isValidationTest) {
    upsertMissedCards(state.category.id, state.missed);
    state.outcome = null;
    state.resultUnlocks = null;
    state.resultTotal = state.questions.length;
    state.lastValidationScore = { score: state.score, total: state.questions.length };
    state.isValidationTest = false;
    scheduleProgressSync();
    setScreen("results");
    return;
  }
  // Rejouer quelques erreurs ne doit pas remplacer le record Mélange du quiz entier.
  state.outcome = shouldRecordTrainingScore(state.replayMissed)
    ? recordScore(state.category.id, state.difficulty, state.score, total, state.mode)
    : null;
  upsertMissedCards(state.category.id, state.missed);
  const unlocked = onQuizFinished({
    mode: state.mode,
    score: state.score,
    total,
    isDaily: state.isDaily,
    categoryId: state.category?.id,
  });
  if (state.isDaily) {
    const totalMs = dailyElapsedMs();
    unlocked.push(...saveDailyResult(state.category.id, state.score, total, state.dailyMeta?.date || parisDateKey(), totalMs));
  }
  state.resultUnlocks = { badges: unlocked.filter(Boolean), seen: false };
  state.resultTotal = total;
  scheduleProgressSync();
  setScreen("results");
}

function stopMelangeQuiz() {
  if (state.difficulty !== "melange" || state.isDaily || state.isValidationTest) return;
  finishQuiz({ early: true });
}

function replayMissed() {
  if (!state.category || !state.missed.length) return;
  const names = [...new Set(state.missed.map((item) => item.nom_commun))];
  const pool = state.category.questions || [];
  const questions = names
    .map((name) => pool.find((q) => fold(q.nom_commun) === fold(name)))
    .filter(Boolean)
    .map((question) => {
      const distractors = shuffle(
        pool.filter((q) => fold(q.nom_commun) !== fold(question.nom_commun)).map((q) => q.nom_commun),
      ).slice(0, 3);
      return normalizeQuestion({
        ...question,
        options: shuffle([question.nom_commun, ...distractors]).slice(0, 4),
      });
    });
  if (!questions.length) {
    state.notice = "Pas assez d’espèces pour rejouer les erreurs.";
    setScreen("levels");
    return;
  }
  state.isDaily = false;
  state.isValidationTest = false;
  state.validationGroupId = "";
  state.lastValidation = null;
  state.replayMissed = true;
  state.mode = "qcm";
  state.difficulty = "melange";
  state.questions = shuffle(questions).map((question) => ({
    ...question,
    options: shuffle(question.options),
  }));
  setEntrySpares([]);
  state.index = 0;
  state.score = 0;
  state.missed = [];
  state.revealed = false;
  state.outcome = null;
  setScreen("quiz");
}

async function startDailyChallenge() {
  state.notice = "Préparation du défi du jour…";
  mount();

  const payload = await fetchDailyToday();
  const daily = payload?.daily;
  if (!daily?.categoryId) {
    state.notice = "Impossible de charger le défi du jour.";
    mount();
    return;
  }
  if (daily.mode === "server") {
    state.notice = "";
    await dailyFlow.open({ start: !payload.mine });
    return;
  }

  const already = finalizeStaleDailyAttempt("", daily.date) || getGlobalDailyResult(daily.date);
  if (already?.status === "done" || already?.status === "started") {
    state.notice = `Défi du jour déjà joué : ${already.score}/${already.total}.`;
    mount();
    return;
  }

  const category = await ensureCategoryById(daily.quizId || daily.categoryId);
  if (!category) {
    state.notice = "Catégorie du défi introuvable.";
    mount();
    return;
  }

  // Sans réserve de photos : défi local, sans points ni classement.
  const source = [...(category.questions || [])]
    .map(normalizeQuestion)
    .sort((a, b) =>
      String(a.nom_scientifique || a.nom_commun).localeCompare(
        String(b.nom_scientifique || b.nom_commun),
        "en",
      ),
    );
  if (source.length < 4) {
    state.notice = "Pas assez de questions pour le défi du jour.";
    mount();
    return;
  }

  const seed = dailySeed(category.id, daily.date);
  const count = Math.min(Number(daily.questionCount) || 10, source.length, 10);
  const picked = seededShuffle(source, seed).slice(0, count);
  if (!claimDailyAttempt(category.id, picked.length, daily.date)) {
    state.notice = "Défi du jour déjà tenté aujourd’hui.";
    mount();
    return;
  }

  rememberCategory(category);
  state.category = category;
  state.selectedGroups = loadSelectedGroups(category);
  state.mode = "qcm";
  syncImagePolicy();
  updateFooter(category);

  scheduleProgressSync();
  state.isDaily = true;
  state.replayMissed = false;
  state.isValidationTest = false;
  state.lastValidation = null;
  state.dailyMeta = daily;
  state.dailyStartedAt = Date.now();
  state.difficulty = "melange";
  state.questions = picked.map((question, index) => ({
    ...question,
    options: seededShuffle(question.options || [question.nom_commun], `${seed}:opt:${index}`),
  }));
  setEntrySpares([seededShuffle(source, `${seed}:spare`)], { shuffle: (list) => [...list] });
  state.index = 0;
  state.score = 0;
  state.missed = [];
  state.revealed = false;
  state.outcome = null;
  state.notice = "";
  setScreen("quiz");
}

function startRevise() {
  if (!state.category) return;
  const queue = dueCards(state.category.id, 20);
  if (!queue.length) {
    state.notice = "Rien à réviser pour le moment.";
    setScreen("levels");
    return;
  }
  state.reviseQueue = queue;
  setEntrySpares([]);
  state.reviseIndex = 0;
  state.reviseRevealed = false;
  state.reviseFromCarnet = false;
  setScreen("revise");
}

function goNext() {
  state.revealed = false;
  if (state.index + 1 >= state.questions.length) {
    finishQuiz();
    return;
  }
  state.index += 1;
  setScreen("quiz");
}

function choose(option) {
  if (screen !== "quiz" || state.revealed) return;
  if (state.mode !== "qcm" && state.mode !== "texte" && state.mode !== "description" && state.mode !== "chant") return;
  const question = currentQuestion();
  state.revealed = true;
  const correct = option === question.nom_commun;
  if (correct) state.score += 1;
  else {
    state.missed.push({
      nom_commun: question.nom_commun,
      nom_scientifique: question.nom_scientifique,
      explication: question.explication,
      given: option,
    });
  }
  if (state.isValidationTest) {
    goNext();
    return;
  }
  paintReveal(option, correct);
}

function quizNames() {
  return [...new Set(state.questions.map((question) => question.nom_commun))];
}

function renderSuggestions(raw) {
  const box = document.querySelector("[data-suggestions]");
  if (!box || state.revealed) return;
  const query = fold(raw.trim());
  box.replaceChildren();
  if (!query) {
    box.hidden = true;
    return;
  }
  const matches = quizNames().filter((name) => fold(name).includes(query)).slice(0, 8);
  if (!matches.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  for (const name of matches) {
    box.append(
      h("button", {
        type: "button",
        class: "suggestion",
        text: name,
        onClick: () => submitText(name),
      }),
    );
  }
}

function submitText(raw) {
  if (screen !== "quiz" || state.revealed || state.mode !== "texte") return;
  const value = String(raw || "").trim();
  if (!value) return;
  const match = quizNames().find((name) => fold(name) === fold(value));
  choose(match || value);
}

function choosePair(answer) {
  if (screen !== "quiz" || state.revealed || state.mode !== "paire") return;
  const question = currentQuestion();
  state.revealed = true;
  const saidYes = answer === "oui";
  const correct = saidYes === question.same;
  if (correct) state.score += 1;
  else {
    state.missed.push({
      nom_commun: question.nom_commun,
      nom_scientifique: question.nom_scientifique,
      explication: question.explication,
      given: saidYes ? "Oui" : "Non",
    });
  }
  paintPairReveal(answer, correct);
}

function pickSortGroup(sortKey, groupId) {
  if (state.revealed || state.mode !== "groupes") return;
  const question = state.questions.find((item) => item.sortKey === sortKey);
  if (!question) return;
  question.chosenGroup = groupId;
  const card = document.querySelector(`[data-sort="${CSS.escape(sortKey)}"]`);
  if (!card) return;
  for (const chip of card.querySelectorAll("[data-group]")) {
    chip.classList.toggle("is-picked", chip.dataset.group === groupId);
  }
  const validate = document.querySelector("[data-validate]");
  if (validate) validate.disabled = state.questions.some((item) => !item.chosenGroup);
}

function validateSort() {
  if (screen !== "quiz" || state.revealed || state.mode !== "groupes") return;
  if (state.questions.some((question) => !question.chosenGroup)) return;
  state.revealed = true;
  let score = 0;
  for (const question of state.questions) {
    const correct = question.chosenGroup === question.groupe;
    if (correct) score += 1;
    else {
      state.missed.push({
        nom_commun: question.nom_commun,
        nom_scientifique: question.nom_scientifique,
        explication: `Bon ${quizCopy().groupWord} : ${groupLabel(question.groupe)}.`,
        given: groupLabel(question.chosenGroup),
      });
    }
    const card = document.querySelector(`[data-sort="${CSS.escape(question.sortKey || question.id)}"]`);
    if (!card) continue;
    for (const chip of card.querySelectorAll("[data-group]")) {
      chip.disabled = true;
      if (chip.dataset.group === question.groupe) chip.classList.add("is-correct");
      else if (chip.dataset.group === question.chosenGroup) chip.classList.add("is-wrong");
    }
    const photo = card.querySelector("[data-photo]");
    if (photo) photo.alt = question.nom_commun;
    if (correct && photo) {
      confirmImageIfGood(photo, imageSearchName(question), question.nom_commun);
    }
    card.append(
      h("p", { class: "caption", text: `Bon ${quizCopy().groupWord} : ${groupLabel(question.groupe)}` }),
      h("p", { class: "latin", text: question.nom_commun }),
      imageSearchLink(question.nom_commun, question.nom_scientifique),
    );
  }
  state.score = score;
  const scoreNode = document.querySelector("[data-score]");
  if (scoreNode) scoreNode.textContent = String(score);
  const validate = document.querySelector("[data-validate]");
  validate?.remove();
  document.querySelector("[data-actions]")?.append(
    h("button", {
      class: "btn",
      type: "button",
      text: "Voir le résultat",
      onClick: finishQuiz,
    }),
  );
}

function skipQuestion() {
  if (screen !== "quiz" || state.revealed || state.isValidationTest) return;
  const question = currentQuestion();
  state.missed.push({
    nom_commun: question.nom_commun,
    nom_scientifique: question.nom_scientifique,
    explication: question.explication,
    given: null,
  });
  goNext();
}

function showHint() {
  if (state.revealed || state.isValidationTest) return;
  const box = document.querySelector("[data-hint]");
  const button = document.querySelector("[data-hint-btn]");
  if (!box) return;
  box.hidden = false;
  box.textContent = currentQuestion().indice;
  button?.remove();
}

function paintReveal(selected, correct) {
  if (state.mode === "chant") finishChantReveal();
  const question = currentQuestion();
  for (const button of document.querySelectorAll("[data-answer]")) {
    button.disabled = true;
    const value = button.dataset.answer;
    if (value === question.nom_commun) {
      button.classList.add("is-correct", "is-pop");
      button.append(h("small", { text: "Bonne réponse" }));
    } else if (value === selected) {
      button.classList.add("is-wrong", "is-shake");
      button.append(h("small", { text: "Ton choix" }));
    }
  }

  const input = document.querySelector("[data-answer-input]");
  if (input) input.disabled = true;
  const suggestions = document.querySelector("[data-suggestions]");
  if (suggestions) {
    suggestions.replaceChildren();
    suggestions.hidden = true;
  }

  const feedback = document.querySelector("[data-feedback]");
  feedback.className = correct ? "feedback is-correct" : "feedback is-wrong";
  feedback.replaceChildren(
    ...[
      feedbackHead(correct),
      h("p", {
        text: correct
          ? question.explication
          : `La bonne réponse est ${question.nom_commun}. ${question.explication}`,
      }),
      latinWithWiki(question.nom_commun, question.nom_scientifique),
      !correct ? ficheLinkButton(question) : null,
    ].filter((node) => node instanceof Node),
  );

  const photo = document.querySelector("[data-photo]");
  if (photo && photo.dataset.final !== "1") {
    photo.alt = question.nom_commun;
  }
  if (correct && photo) {
    confirmImageIfGood(photo, imageSearchName(question), question.nom_commun);
  }

  if (!correct && selected && selected !== question.nom_commun) {
    const listed = (question.options || []).some((option) => fold(option) === fold(selected));
    if (findSpecies(selected) || listed) showChoicePhoto(selected, question);
  }

  revealImageSearches(question, selected);

  const score = document.querySelector("[data-score]");
  if (score) score.textContent = String(state.score);

  const live = document.querySelector("[data-live]");
  if (live) {
    live.textContent = correct
      ? `Bonne réponse : ${question.nom_commun}.`
      : `Mauvaise réponse. La bonne réponse est ${question.nom_commun}.`;
  }

  document.querySelector("[data-pass]")?.setAttribute("hidden", "");
  document.querySelector("[data-hint-btn]")?.remove();

  const actions = document.querySelector("[data-actions]");
  const last = state.index + 1 >= state.questions.length;
  actions.replaceChildren(
    h("button", {
      class: "btn",
      type: "button",
      text: last ? "Voir le résultat" : "Question suivante",
      onClick: goNext,
    }),
  );
}

function imageSearchUrl(commonName, scientificName) {
  const query = [commonName, scientificName].filter(Boolean).join(" ");
  return `https://www.google.com/search?hl=fr&tbm=isch&q=${encodeURIComponent(query)}`;
}

function wikipediaTitle(commonName, scientificName) {
  if (quizKind() === "pays") return String(commonName || scientificName || "").trim();
  const scientific = String(scientificName || "").trim();
  if (scientific && !scientific.includes(" · ")) return scientific;
  return String(commonName || scientific.split(" · ")[0] || "").trim();
}

function wikipediaUrl(commonName, scientificName) {
  const title = wikipediaTitle(commonName, scientificName);
  if (!title) return "";
  return `https://fr.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, "_"))}`;
}

function wikipediaLink(commonName, scientificName) {
  const href = wikipediaUrl(commonName, scientificName);
  if (!href) return null;
  const title = wikipediaTitle(commonName, scientificName);
  return h("a", {
    class: "wiki-link",
    href,
    target: "_blank",
    rel: "noopener noreferrer",
    text: "Wikipédia",
    "aria-label": `Page Wikipédia : ${title}`,
  });
}

function latinWithWiki(commonName, scientificName, className = "latin") {
  const scientific = String(scientificName || "").trim();
  const link = wikipediaLink(commonName, scientificName);
  if (!scientific && !link) return null;
  return h(
    "p",
    { class: className },
    scientific ? h("span", { class: "latin-name", text: scientific }) : null,
    scientific && link ? h("span", { class: "latin-sep", text: " · " }) : null,
    link,
  );
}

function imageSearchLink(commonName, scientificName) {
  const mediaWord = quizCopy().otherMedia;
  const label = `${mediaWord} de ${commonName}`;
  return h("a", {
    class: "image-search",
    href: imageSearchUrl(commonName, scientificName),
    target: "_blank",
    rel: "noopener noreferrer",
    text: mediaWord,
    "aria-label": label,
  });
}

function attachImageSearch(frame, commonName, scientificName) {
  if (!frame) return;
  const link = imageSearchLink(commonName, scientificName);
  if (frame.parentElement?.classList.contains("pair")) {
    const wrap = h("div", { class: "photo-block" });
    frame.replaceWith(wrap);
    wrap.append(frame, link);
    return;
  }
  frame.after(link);
}

function revealImageSearches(question, selected) {
  const answerFrame = document.querySelector(".compare-col.is-answer [data-frame]");
  const choiceFrame = document.querySelector(".compare-col.is-choice [data-frame]");
  if (answerFrame || choiceFrame) {
    attachImageSearch(answerFrame, question.nom_commun, question.nom_scientifique);
    if (choiceFrame && selected) {
      const known = findSpecies(selected);
      attachImageSearch(choiceFrame, known?.nom_commun || selected, known?.nom_scientifique || "");
    }
    return;
  }
  const frame = document.querySelector("[data-frame]");
  if (frame) {
    attachImageSearch(frame, question.nom_commun, question.nom_scientifique);
    return;
  }
  const anchor = document.querySelector(".description-card") || document.querySelector("[data-feedback]");
  anchor?.after(imageSearchLink(question.nom_commun, question.nom_scientifique));
}

function findSpecies(commonName) {
  const folded = fold(commonName);
  return state.category?.questions?.find((question) => fold(question.nom_commun) === folded) || null;
}

function showChoicePhoto(selected, question) {
  const position = state.index + 1;
  const chosenFrame = photoFrame();
  const choiceLabel = `Ton choix : ${findSpecies(selected)?.nom_commun || selected}`;
  const answerLabel = `Bonne réponse : ${question.nom_commun}`;
  const existing = document.querySelector("[data-frame]");

  if (existing) {
    const compare = h("div", { class: "compare" });
    const next = existing.nextSibling;
    const parent = existing.parentNode;
    compare.append(
      h("figure", { class: "compare-col is-answer" }, h("figcaption", { text: answerLabel }), existing),
      h("figure", { class: "compare-col is-choice" }, h("figcaption", { text: choiceLabel }), chosenFrame),
    );
    parent.insertBefore(compare, next);
  } else {
    const correctFrame = photoFrame();
    const compare = h(
      "div",
      { class: "compare" },
      h("figure", { class: "compare-col is-answer" }, h("figcaption", { text: answerLabel }), correctFrame),
      h("figure", { class: "compare-col is-choice" }, h("figcaption", { text: choiceLabel }), chosenFrame),
    );
    const description = document.querySelector(".description-card");
    if (description) description.after(compare);
    else document.querySelector("[data-feedback]")?.before(compare);
    const stillCorrect = () => screen === "quiz" && state.index + 1 === position && correctFrame.isConnected;
    fillSpeciesFrame(
      correctFrame,
      imageSearchName(question),
      stillCorrect,
      () => {
        const img = correctFrame.querySelector("[data-photo]");
        if (img && stillCorrect()) img.alt = question.nom_commun;
      },
      imageOptionsForQuestion(question),
    );
  }

  const known = findSpecies(selected);
  const stillChosen = () => screen === "quiz" && state.index + 1 === position && chosenFrame.isConnected;
  if (known) {
    fillSpeciesFrame(
      chosenFrame,
      imageSearchName(known),
      stillChosen,
      () => {
        const img = chosenFrame.querySelector("[data-photo]");
        if (img && stillChosen()) img.alt = known.nom_commun;
      },
      imageOptionsForQuestion(known),
    );
    return;
  }

  fillVernacularFrame(chosenFrame, selected, stillChosen);
}

async function fillVernacularFrame(frame, commonName, stillHere) {
  let url = null;
  try {
    url = await getVernacularImage(commonName);
  } catch {
    url = null;
  }
  if (!stillHere()) return;
  if (!url) {
    const spinner = frame.querySelector("[data-spinner]");
    const status = frame.querySelector("[data-status]");
    if (spinner) spinner.hidden = true;
    frame.classList.remove("is-loading");
    if (status) status.textContent = quizCopy().noMedia;
    return;
  }
  const known = findSpecies(commonName);
  fillKnownFrame(frame, url, stillHere, known?.nom_scientifique || "");
  const img = frame.querySelector("[data-photo]");
  if (img) img.alt = commonName;
}

function openProfile() {
  abandonValidationTestIfNeeded();
  state.prepToken += 1;
  setScreen("profil");
}

const TAB_SCREENS = new Set(["home", "categorie", "levels", "grand-melange", "carnet", "classement", "profil", "duel"]);

function mountTabBar() {
  const host = document.getElementById("tabs");
  if (!host) return;
  const show = TAB_SCREENS.has(screen);
  host.hidden = !show;
  document.body.classList.toggle("has-tabs", show);
  if (!show) {
    host.replaceChildren();
    return;
  }
  const current =
    screen === "carnet" ? "carnet" : screen === "classement" ? "classement" : "train";
  const tab = (id, label, href, onClick) =>
    h("a", {
      class: current === id ? "tab-bar-btn is-selected" : "tab-bar-btn",
      href,
      text: label,
      "aria-current": current === id ? "page" : undefined,
      onClick: (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onClick();
      },
    });
  host.replaceChildren(
    tab("train", "S’entraîner", "#/", openTrainTab),
    tab("carnet", "Mon carnet", "#/carnet", openCarnet),
    tab("classement", "Classement", "#/classement", openClassement),
  );
}

function profileChip() {
  const me = getCachedMe();
  if (me?.avatarUrl) {
    return h("img", {
      class: "profile-chip-avatar",
      src: me.avatarUrl,
      alt: "",
      width: "28",
      height: "28",
    });
  }
  if (me) {
    return h("span", {
      class: "profile-chip-letter",
      text: (me.displayName || "?").slice(0, 1).toUpperCase(),
    });
  }
  return null;
}

function googleDisabledHint(providers) {
  const detail = providers?.googleDetail;
  if (!detail || detail.ok) return "";
  if (!detail.packageOk) {
    return "Google : lance `npm install` sur le serveur, puis redémarre QuiQuiz.";
  }
  if (!detail.hasClientId || !detail.hasClientSecret) {
    return "Google : ajoute GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET dans le .env du serveur.";
  }
  if (!detail.hasCallbackUrl) {
    return "Google : ajoute GOOGLE_CALLBACK_URL=https://quiquiz.fr/auth/google/callback dans le .env.";
  }
  return "Google n’est pas encore activé sur le serveur.";
}

function achievementCard(badge) {
  return h(
    "article",
    {
      class: badge.unlocked ? "profile-badge is-on" : "profile-badge",
      title: badge.description || "",
    },
    achievementLogo(badge, { locked: !badge.unlocked }),
    h("strong", { text: badge.label }),
    h("span", {
      class: "meta",
      text: badge.unlocked ? badge.unlockedLabel || "Débloqué" : badge.description || "À débloquer",
    }),
  );
}

function profileDailyCalendar() {
  const today = parisDateKey();
  if (!state.calendarMonth) {
    state.calendarMonth = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 };
  }
  const { year, month } = state.calendarMonth;
  const log = getDailyPerfectLog();
  const cells = buildDailyPerfectMonth(year, month, log);
  const label = new Date(Date.UTC(year, month, 1)).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const total = countDailyPerfectEntries(log);
  const weekdays = ["L", "M", "M", "J", "V", "S", "D"];

  return h(
    "section",
    { class: "daily-calendar" },
    h("h2", { text: "Défis du jour" }),
    h("p", {
      class: "meta",
      text: `${total} sans faute · une pastille = un quiz parfait ce jour-là`,
    }),
    h(
      "div",
      { class: "daily-cal-nav" },
      h("button", {
        class: "btn secondary daily-cal-nav-btn",
        type: "button",
        text: "←",
        "aria-label": "Mois précédent",
        onClick: () => {
          const prev = new Date(Date.UTC(year, month - 1, 1));
          state.calendarMonth = { year: prev.getUTCFullYear(), month: prev.getUTCMonth() };
          mount();
        },
      }),
      h("strong", { class: "daily-cal-label", text: label }),
      h("button", {
        class: "btn secondary daily-cal-nav-btn",
        type: "button",
        text: "→",
        "aria-label": "Mois suivant",
        onClick: () => {
          const next = new Date(Date.UTC(year, month + 1, 1));
          state.calendarMonth = { year: next.getUTCFullYear(), month: next.getUTCMonth() };
          mount();
        },
      }),
    ),
    h(
      "div",
      { class: "daily-cal-grid", role: "grid", "aria-label": `Calendrier ${label}` },
      ...weekdays.map((day) => h("div", { class: "daily-cal-dow", text: day })),
      ...cells.map((cell) => {
        if (cell.empty) return h("div", { class: "daily-cal-cell is-empty" });
        const title = cell.quizzes.length
          ? cell.quizzes.map((q) => q.label).join(" · ")
          : "Aucun défi parfait";
        return h(
          "div",
          {
            class: cell.date === today ? "daily-cal-cell is-today" : "daily-cal-cell",
            title,
          },
          h("span", { class: "daily-cal-day", text: String(cell.day) }),
          h(
            "div",
            { class: "daily-cal-dots" },
            ...cell.quizzes.map((quiz) =>
              h("span", {
                class: `daily-cal-dot tint-${quiz.tint}`,
                title: quiz.label,
              }),
            ),
          ),
        );
      }),
    ),
  );
}

function achievementGroups() {
  const groups = listBadgesByGroup();
  const all = [...groups.global, ...groups.category];
  return { groups, total: all.length, unlocked: all.filter((b) => b.unlocked).length };
}

function profileAchievements() {
  const { groups } = achievementGroups();
  const section = (title, list, open = false) => {
    if (!list.length) return null;
    return h(
      "details",
      { class: "profile-ach-group", open },
      h("summary", { class: "profile-ach-heading", text: `${title} (${list.filter((b) => b.unlocked).length}/${list.length})` }),
      h("div", { class: "profile-badge-grid" }, ...list.map(achievementCard)),
    );
  };
  return h(
    "div",
    { class: "profile-achievements" },
    section("Globaux", groups.global, true),
    section("Par quiz", groups.category, false),
  );
}

function renderTop({ kicker, title, score, onBack, backLabel, onMenu, menuLabel }) {
  top.replaceChildren();
  const row = h("div", { class: "top-row" });
  const quizOn = screen !== "reference" && screen !== "fiche" && screen !== "profil";
  const refOn = screen === "reference" || screen === "fiche";
  const showReference =
    Boolean(state.category) &&
    screen !== "levels" &&
    screen !== "test" &&
    screen !== "defi" &&
    !(screen === "revise" && state.reviseFromCarnet) &&
    screen !== "profil" &&
    screen !== "duel" &&
    screen !== "carnet" &&
    screen !== "classement" &&
    screen !== "home" &&
    screen !== "categorie" &&
    screen !== "grand-melange";
  row.append(
    h(
      "button",
      { class: "brand", type: "button", onClick: goHome, "aria-label": "QuiQuiz — accueil" },
      mascotImg(MASCOT.idle, "brand-mark", "56"),
      h("span", { text: "QuiQuiz" }),
    ),
  );
  if (showReference) {
    const catId = state.category?.id || "";
    const levelsHref = catId ? `#/quiz/${encodeURIComponent(catId)}/levels` : "#/";
    const refHref = catId ? `#/ref/${encodeURIComponent(catId)}` : "#/";
    row.append(
      h(
        "div",
        { class: "app-tabs", role: "tablist", "aria-label": "Sections" },
        h("a", {
          class: quizOn ? "app-tab is-selected" : "app-tab",
          href: levelsHref,
          role: "tab",
          text: "Quiz",
          "aria-selected": quizOn ? "true" : "false",
          onClick: (event) => {
            event.preventDefault();
            if (!state.category || screen === "levels") return;
            abandonValidationTestIfNeeded();
            state.prepToken += 1;
            setScreen("levels");
          },
        }),
        h("a", {
          class: refOn ? "app-tab is-selected" : "app-tab",
          href: refHref,
          role: "tab",
          text: "Fiches",
          "aria-selected": refOn ? "true" : "false",
          onClick: (event) => {
            event.preventDefault();
            openReference();
          },
        }),
      ),
    );
  }
  const end = h("div", { class: "top-end" });
  if (typeof score === "number") {
    end.append(
      h("p", { class: "score-pill" }, "Score ", h("strong", { "data-score": "true", text: String(score) })),
    );
  }
  const me = getCachedMe();
  const chip = profileChip();
  const accountClass = [
    "profile-account-btn",
    me ? "is-user" : "",
    screen === "profil" ? "is-selected" : "",
  ]
    .filter(Boolean)
    .join(" ");
  end.append(
    h(
      "button",
      {
        class: accountClass,
        type: "button",
        title: "Mon compte",
        "aria-label": "Mon compte",
        onClick: openProfile,
      },
      chip,
      h("span", {
        class: "profile-account-label",
        text: "Mon compte",
      }),
    ),
  );
  row.append(end);
  top.append(row);
  if (onBack || onMenu) {
    const nav = h("div", { class: "page-nav" });
    if (onBack) {
      nav.append(
        h(
          "button",
          { class: "back-link", type: "button", onClick: onBack },
          h("span", { class: "nav-arrow", "aria-hidden": "true", text: "←" }),
          h("span", { text: backLabel || "Retour" }),
        ),
      );
    }
    if (onMenu) {
      nav.append(
        h("button", {
          class: "menu-link",
          type: "button",
          text: menuLabel || "Menu",
          onClick: onMenu,
        }),
      );
    }
    top.append(nav);
  }
  if (kicker) top.append(h("p", { class: "kicker", text: kicker }));
  if (title) top.append(h("h1", { text: title }));
}

/** Ce que lancerait « Jouer » avec ce niveau et les réglages courants. */
function trainingLevelInfo(levelId, category = state.category, copy = quizCopy(category)) {
  const rawCount =
    state.mode === "variantes"
      ? variantRounds(category, levelId).length
      : state.mode === "sexes"
        ? sexCandidates(category, levelId).length
        : questionsFor(category, levelId).length;
  const count = state.mode === "groupes" ? Math.min(rawCount, 6) : levelDisplayCount(rawCount, levelId);
  const label =
    state.mode === "groupes"
      ? `${count} ${copy.media}${count > 1 ? "s" : ""}`
      : state.mode === "variantes"
        ? `${count} série${count > 1 ? "s" : ""}`
        : state.mode === "sexes"
          ? `${count} ${count > 1 ? copy.units : copy.unit}`
          : `${count} question${count > 1 ? "s" : ""}`;
  const playable = rawCount > 0 && questionsFor(category, levelId).length > 0;
  return { count, label, empty: !playable, best: getBest(category.id, levelId, state.mode) };
}

function authFlashMessage(code) {
  if (code === "ok") return "Connexion réussie. Progression synchronisée.";
  if (code === "linked") return "Compte lié. Tu peux utiliser Steam et Google.";
  if (code === "conflict") return "Ce compte est déjà lié à un autre profil.";
  if (code === "failed") return "Connexion impossible. Réessaie.";
  return "";
}

function profileIdentityCard(me) {
  const nameInput = h("input", {
    class: "profile-name-input",
    type: "text",
    maxlength: "40",
    value: me.displayName || "",
    "aria-label": "Pseudo",
  });
  return h(
    "div",
    { class: "profile-card" },
    me.avatarUrl
      ? h("img", { class: "profile-avatar", src: me.avatarUrl, alt: "", width: "72", height: "72" })
      : h("div", {
          class: "profile-avatar is-placeholder",
          text: (me.displayName || "?").slice(0, 1).toUpperCase(),
        }),
    h(
      "div",
      { class: "profile-card-copy" },
      h("label", { class: "field-label", text: "Pseudo" }),
      nameInput,
      h("div", { class: "profile-inline-actions" },
        h("button", {
          class: "btn secondary",
          type: "button",
          text: "Enregistrer",
          onClick: async () => {
            const result = await saveDisplayName(nameInput.value);
            state.notice = result.ok ? "Pseudo enregistré." : "Pseudo invalide (2–40 caractères).";
            mountProfile();
          },
        }),
      ),
      h("p", { class: "meta profile-sync-line", text: getSyncStatus() || "Sync prête." }),
    ),
  );
}

function profileSettingsPanel(me, providers, googleHint) {
  return h(
    "details",
    { class: "profile-settings" },
    h("summary", { text: "Réglages du compte" }),
    h(
      "div",
      { class: "profile-settings-body" },
      h(
        "div",
        { class: "profile-links" },
        h("h3", { text: "Comptes liés" }),
        h(
          "div",
          { class: "profile-link-row" },
          h("span", { text: me.steamLinked ? "Steam · lié" : "Steam · non lié" }),
          me.steamLinked
            ? h("button", {
                class: "text-btn",
                type: "button",
                text: "Délier",
                disabled: !me.googleLinked,
                title: me.googleLinked ? "Délier Steam" : "Impossible : dernier compte",
                onClick: async () => {
                  const result = await unlinkProvider("steam");
                  state.notice = result.ok ? "Steam délié." : "Impossible de délier.";
                  mountProfile();
                },
              })
            : providers.steam
              ? h("button", { class: "text-btn", type: "button", text: "Lier Steam", onClick: loginSteam })
              : null,
        ),
        h(
          "div",
          { class: "profile-link-row" },
          h("span", { text: me.googleLinked ? "Google · lié" : "Google · non lié" }),
          me.googleLinked
            ? h("button", {
                class: "text-btn",
                type: "button",
                text: "Délier",
                disabled: !me.steamLinked,
                title: me.steamLinked ? "Délier Google" : "Impossible : dernier compte",
                onClick: async () => {
                  const result = await unlinkProvider("google");
                  state.notice = result.ok ? "Google délié." : "Impossible de délier.";
                  mountProfile();
                },
              })
            : providers.google
              ? h("button", { class: "text-btn", type: "button", text: "Lier Google", onClick: loginGoogle })
              : h("span", { class: "meta", text: googleHint || "Google inactif" }),
        ),
      ),
      h(
        "div",
        { class: "profile-actions" },
        h("button", {
          class: "btn secondary",
          type: "button",
          text: "Synchroniser",
          onClick: async () => {
            await syncProgressNow();
            mountProfile();
          },
        }),
        h("button", {
          class: "btn",
          type: "button",
          text: "Se déconnecter",
          onClick: async () => {
            await logout();
            state.dailyToday = null;
            state.dailyMeta = null;
            mountProfile();
          },
        }),
      ),
    ),
  );
}

function duelAccountContext() {
  return {
    onChallengeFriend: (friend) => {
      const leaves = flattenCatalogLeaves(state.catalog || { domains: [] });
      const categoryId = state.category?.id || leaves[0]?.id || "oiseaux-francais";
      resetDuelUi({ phase: "lobby", categoryId });
      setScreen("duel");
      challengeFriend({
        friendId: friend.id,
        categoryId,
        difficulty: "melange",
        questionCount: 10,
      }).catch(() => {
        state.notice = "Impossible de défier cet ami.";
      });
    },
  };
}

function mountProfile() {
  setPageSeo({
    title: "Mon compte — QuiQuiz",
    description: "Connecte-toi pour synchroniser ta progression QuiQuiz (scores, défi du jour, succès).",
  });
  const me = getCachedMe();
  const providers = getProviders();
  const flash = authFlashMessage(authFlashFromLocation());
  if (flash) clearAuthFlashFromLocation();
  const googleHint = googleDisabledHint(providers);

  renderTop({
    title: "Mon compte",
    onBack: () => {
      if (state.category) setScreen("levels");
      else goHome();
    },
    backLabel: state.category ? "Retour au quiz" : "S’entraîner",
  });

  const nodes = [];
  if (state.notice) {
    nodes.push(h("p", { class: "note", text: state.notice }));
    state.notice = "";
  }
  if (flash) nodes.push(h("p", { class: "note", text: flash }));

  if (!me) {
    nodes.push(
      h("p", {
        class: "lede",
        text: "Connecte-toi pour synchroniser ta progression, créer un duel et apparaître au classement du jour.",
      }),
      h(
        "div",
        { class: "profile-auth-grid" },
        providers.steam
          ? h("button", {
              class: "btn",
              type: "button",
              text: "Continuer avec Steam",
              onClick: loginSteam,
            })
          : h("p", { class: "meta", text: "Steam non configuré sur le serveur." }),
        providers.google
          ? h("button", {
              class: "btn secondary",
              type: "button",
              text: "Continuer avec Google",
              onClick: loginGoogle,
            })
          : h("p", {
              class: "note",
              text: googleHint || "Google non configuré sur le serveur.",
            }),
      ),
    );
    show(view, ...nodes.filter(Boolean));
    return;
  }

  nodes.push(
    profileIdentityCard(me),
    h("p", {
      class: "lede profile-tab-lede",
      text: "Ton identité QuiQuiz. Les réglages (liaisons, sync, déconnexion) sont juste en dessous.",
    }),
    profileSettingsPanel(me, providers, googleHint),
  );

  show(view, ...nodes.filter(Boolean));
}

async function openQuizFile(file) {
  try {
    const category = await loadCategory(file);
    if (!category) {
      state.notice = "Ce quiz ne contient pas encore de questions.";
      mount();
      return;
    }
    rememberCategory(category);
    openCategory(category);
  } catch {
    state.notice = "Impossible de charger ce quiz.";
    mount();
  }
}

function catalogLogoSrc(entry) {
  const id = String(entry?.id || "").trim();
  if (!id) return "";
  return `/assets/catalog/${id}.png`;
}

function homeCard(entry, onClick, kicker = "", href = "") {
  const disabled = Boolean(entry.aVenir);
  const logoSrc = catalogLogoSrc(entry);
  const logo = logoSrc
    ? h("img", {
        class: "card-logo",
        src: logoSrc,
        alt: "",
        "aria-hidden": "true",
        decoding: "async",
        onError: (event) => {
          const wrap = event.currentTarget.closest(".card-wrap");
          event.currentTarget.remove();
          wrap?.classList.remove("has-logo");
        },
      })
    : null;
  const linkHref = !disabled ? href || catalogQuizHref(entry) : "";
  const body = [
    h("span", { class: "card-kicker", text: entry.aVenir ? "À venir" : kicker || "Ouvrir" }),
    h("strong", { text: entry.nom || entry.categorie || "" }),
    h("span", { text: entry.description || (entry.aVenir ? "Pas encore de partie." : "") }),
  ];
  const card = linkHref
    ? h(
        "a",
        {
          class: "card",
          href: linkHref,
          onClick: (event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (typeof onClick === "function") onClick();
          },
        },
        ...body,
      )
    : h(
        "button",
        {
          class: "card",
          type: "button",
          disabled: disabled ? true : undefined,
          onClick: disabled ? undefined : onClick,
        },
        ...body,
      );
  if (!logo) return card;
  return h("div", { class: "card-wrap has-logo" }, logo, card);
}

function loadedQuiz(leaf) {
  const gameId =
    String(leaf?.fichier || "")
      .replace(/^data\//, "")
      .replace(/\.json$/i, "") || leaf?.id;
  return state.categories.find((category) => category.id === gameId) || null;
}

function quizCountLabel(leaf) {
  const loaded = loadedQuiz(leaf);
  const n = loaded?.questions?.length || Number(leaf.entrees) || 0;
  if (!n) return leaf.description || "";
  const kind = loaded?.id || gameIdOfLeaf(leaf);
  if (kind === "traces-animaux") return `${n} traces`;
  if (kind === "coquillages") return `${n} coquillages`;
  if (kind === "bebes-animaux") return `${n} petits`;
  if (kind === "pays-monde" || kind === "drapeaux-monde") return `${n} pays`;
  if (kind === "capitales-monde") return `${n} capitales`;
  if (kind === "nuages") return `${n} nuages`;
  if (kind === "fossiles") return `${n} fossiles`;
  if (kind === "rochers-mineraux") return `${n} roches`;
  if (kind === "champignons-france") return `${n} champignons`;
  if (kind === "fruits-legumes") return `${n} fruits et légumes`;
  if (kind === "departements") return `${n} départements`;
  if (kind === "constellations") return `${n} constellations`;
  if (kind === "panneaux-routiers") return `${n} panneaux`;
  if (kind === "pictogrammes") return `${n} pictogrammes`;
  return `${n} espèces`;
}

function logoImg(id) {
  return h("img", {
    class: "tile-logo",
    src: catalogLogoSrc({ id }),
    alt: "",
    "aria-hidden": "true",
    decoding: "async",
    onError: (event) => event.currentTarget.remove(),
  });
}

function homeTile(entry, href, onClick) {
  return h(
    "a",
    {
      class: "home-tile",
      href,
      onClick: (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onClick();
      },
    },
    logoImg(entry.id),
    h("strong", { text: entry.nom }),
    h("span", { class: "meta", text: entry.description || "" }),
  );
}

function homeRow(entry, href, onClick) {
  return h(
    "a",
    {
      class: "home-row",
      href,
      onClick: (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onClick();
      },
    },
    logoImg(entry.id),
    h("span", { class: "home-row-copy" }, h("strong", { text: entry.nom }), h("span", { class: "meta", text: entry.description || "" })),
    h("span", { class: "home-row-go", "aria-hidden": "true", text: "›" }),
  );
}

function gameIdOfLeaf(leaf) {
  return String(leaf?.fichier || "")
    .replace(/^data\//, "")
    .replace(/\.json$/i, "");
}

/** Quiz ou mélange à reprendre, sans charger le mélange à l’affichage de l’accueil. */
function resumeTarget(domains, id) {
  if (!id) return null;
  const leaf = playableLeaves(collectAllLeaves(domains)).find((item) => gameIdOfLeaf(item) === id);
  if (leaf) return { id, leaf, title: leaf.nom, logoId: leaf.id, merged: false };
  const domain = domains.find((item) => item.id === id);
  if (domain) {
    return {
      id,
      title: categoryMixSpec(domain).nom,
      logoId: id === "plantes-champignons" ? "plantes" : id,
      merged: true,
    };
  }
  if (LEGACY_MIXES[id]) return { id, title: `Mélange ${LEGACY_MIXES[id].nom}`, logoId: id, merged: true };
  const regionId = parseRegionSessionId(id);
  const region = regionId ? listRegions(domains).find((item) => item.id === regionId) : null;
  if (region && region.count > 1) return { id, title: `Mélange ${region.nom}`, logoId: regionId, merged: true };
  return null;
}

function resumeCard(domains) {
  const target = resumeTarget(domains, loadLastQuiz());
  if (!target) return null;
  const loaded = target.merged
    ? { id: target.id, _merged: true }
    : loadedQuiz(target.leaf) || { id: target.id };
  const mode = loadMode(loaded);
  const level = loadDifficulty(target.id);
  const summary = `${modeLabel(mode, loaded)} · ${LEVEL_LABEL[level]}`;
  return h(
    "button",
    {
      class: "home-resume",
      type: "button",
      "aria-label": `Reprendre ${target.title}, ${summary}`,
      onClick: (event) => {
        event.currentTarget.disabled = true;
        void resumeLastQuiz(target);
      },
    },
    logoImg(target.logoId),
    h(
      "span",
      { class: "home-resume-copy" },
      h("span", { class: "home-resume-kicker", text: "Reprendre" }),
      h("strong", { text: target.title }),
      h("span", { class: "home-resume-summary", text: summary }),
    ),
    h("span", { class: "home-resume-play", "aria-hidden": "true", text: "▶" }),
  );
}

/** Relance une nouvelle partie du dernier quiz avec ses réglages. */
async function resumeLastQuiz(target) {
  let category = null;
  try {
    category = target.merged
      ? await buildMixById(target.id)
      : loadedQuiz(target.leaf) || (await loadCategory(target.leaf.fichier));
  } catch {
    category = null;
  }
  if (screen !== "home") return;
  if (!category) {
    state.notice = "Impossible de charger ce quiz.";
    mount();
    return;
  }
  rememberCategory(category);
  state.category = category;
  state.customizeOpen = false;
  restoreTrainingSettings();
  updateFooter(category);
  const blocked =
    (state.mode === "groupes" && state.selectedGroups.length < 2) ||
    trainingLevelInfo(state.trainDifficulty, category).empty;
  if (blocked) {
    state.customizeOpen = true;
    setScreen("levels");
    return;
  }
  void startQuiz(state.trainDifficulty);
}

function loadSearchIndex(domains) {
  if (!searchIndexPromise) {
    searchIndexPromise = (async () => {
      const search = await import("./search.js");
      const leaves = playableLeaves(collectAllLeaves(domains));
      const quizzes = await Promise.all(
        leaves.map(async (leaf) => {
          let category = loadedQuiz(leaf);
          if (!category) {
            try {
              category = await loadCategory(leaf.fichier);
              if (category) rememberCategory(category);
            } catch {
              category = null;
            }
          }
          return { leaf, category };
        }),
      );
      return { search, index: search.buildSearchIndex(quizzes) };
    })().catch((error) => {
      searchIndexPromise = null;
      throw error;
    });
  }
  return searchIndexPromise;
}

function searchResultLink({ href, logoId, title, detail, onClick }) {
  return h(
    "li",
    {},
    h(
      "a",
      {
        class: "search-result",
        href,
        onClick: (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onClick();
        },
      },
      logoImg(logoId),
      h(
        "span",
        { class: "search-result-copy" },
        h("strong", { text: title }),
        detail ? h("span", { text: detail }) : null,
      ),
      h("span", { class: "home-row-go", "aria-hidden": "true", text: "›" }),
    ),
  );
}

function openSearchFiche(entry) {
  const category = state.categories.find((item) => item.id === entry.quiz.id && !item._merged);
  if (!category) return;
  state.category = category;
  state.customizeOpen = false;
  restoreTrainingSettings();
  updateFooter(category);
  openFiche(entry.question);
}

function homeSearch(domains, browse) {
  const results = h("div", { class: "home-search-results", "aria-live": "polite", hidden: true });
  const input = h("input", {
    class: "home-search-input",
    type: "search",
    placeholder: "Chercher un quiz, un animal, un pays…",
    "aria-label": "Chercher un quiz ou une fiche",
    autocomplete: "off",
    enterkeyhint: "search",
    value: state.searchQuery,
    onFocus: () => void loadSearchIndex(domains).catch(() => {}),
    onInput: (event) => {
      state.searchQuery = event.currentTarget.value;
      void paint();
    },
    onKeydown: (event) => {
      if (event.key === "Escape" && state.searchQuery) {
        event.preventDefault();
        input.value = "";
        state.searchQuery = "";
        void paint();
      } else if (event.key === "Enter") {
        const first = results.querySelector(".search-result");
        if (first) {
          event.preventDefault();
          first.click();
        }
      }
    },
  });

  async function paint() {
    const query = state.searchQuery.trim();
    const active = query.length > 0;
    browse.hidden = active;
    results.hidden = !active;
    if (!active) {
      results.replaceChildren();
      return;
    }
    if (query.length < 2) {
      results.replaceChildren(h("p", { class: "search-status", text: "Tape au moins deux lettres." }));
      return;
    }
    if (!results.childElementCount) {
      results.replaceChildren(h("p", { class: "search-status", text: "Recherche…" }));
    }
    let found;
    try {
      const { search, index } = await loadSearchIndex(domains);
      found = search.searchIndex(index, query);
    } catch {
      if (state.searchQuery.trim() === query) {
        results.replaceChildren(h("p", { class: "search-status", text: "La recherche est indisponible pour le moment." }));
      }
      return;
    }
    if (state.searchQuery.trim() !== query) return;
    if (!found.quizzes.length && !found.entries.length) {
      results.replaceChildren(h("p", { class: "search-status", text: `Aucun résultat pour « ${query} ».` }));
      return;
    }
    const sections = [];
    if (found.quizzes.length) {
      sections.push(
        h(
          "section",
          { class: "search-section" },
          h("h2", { text: "Quiz" }),
          h(
            "ul",
            { class: "search-list" },
            found.quizzes.map((quiz) =>
              searchResultLink({
                href: `#/quiz/${encodeURIComponent(quiz.id)}`,
                logoId: quiz.leafId,
                title: quiz.title,
                detail: quiz.matches
                  ? `${quiz.matches} fiche${quiz.matches > 1 ? "s" : ""} trouvée${quiz.matches > 1 ? "s" : ""}`
                  : quiz.category,
                onClick: () => void openQuizFile(quiz.file),
              }),
            ),
          ),
        ),
      );
    }
    if (found.entries.length) {
      sections.push(
        h(
          "section",
          { class: "search-section" },
          h("h2", { text: "Fiches" }),
          h(
            "ul",
            { class: "search-list" },
            found.entries.map((entry) =>
              searchResultLink({
                href: `#/fiche/${entry.quiz.id}/${encodeURIComponent(entry.question.nom_scientifique)}`,
                logoId: entry.quiz.leafId,
                title: entry.title,
                detail: entry.quiz.title,
                onClick: () => openSearchFiche(entry),
              }),
            ),
          ),
          found.totalEntries > found.entries.length
            ? h("p", {
                class: "search-status",
                text: `${found.entries.length} fiches affichées sur ${found.totalEntries}. Précise ta recherche pour voir les autres.`,
              })
            : null,
        ),
      );
    }
    results.replaceChildren(...sections);
  }

  if (state.searchQuery.trim()) void paint();
  return h("div", { class: "home-search", role: "search" }, input, results);
}

let dailyLoading = "";

function mountHomeRoot(domains) {
  const today = parisDateKey();
  const meId = getCachedMe()?.id || "";
  const dailyKey = `${today}:${meId}`;
  if (state.dailyToday && state.dailyFor !== dailyKey) state.dailyToday = null;
  if (!state.dailyToday && dailyLoading !== dailyKey) {
    dailyLoading = dailyKey;
    void fetchDailyToday().then((payload) => {
      dailyLoading = "";
      if (!payload) return;
      if (screen === "home") mount();
    });
  }
  const dailyLocal = state.dailyToday?.daily.mode === "practice" ? finalizeStaleDailyAttempt("", today) || getGlobalDailyResult(today) : null;
  const panel = dailyPanel(state.dailyToday, dailyLocal);
  renderTop({ title: "S’entraîner" });
  const searchFocused = document.activeElement?.classList?.contains("home-search-input");
  const browse = h("div", { class: "home-browse" });
  view.replaceChildren(
    ...[
      state.notice ? h("p", { class: "note", text: state.notice }) : null,
      h(
        "section",
        { class: panel.done ? "challenge-panel is-done" : "challenge-panel" },
        h(
          "div",
          { class: "challenge-panel-copy" },
          h("p", { class: "challenge-kicker", text: panel.kicker }),
          h("h2", { class: "challenge-title", text: "Défi du jour" }),
          h("p", {
            class: "challenge-blurb",
            text: panel.blurb,
          }),
        ),
        h("button", {
          class: "challenge-cta",
          type: "button",
          text: panel.cta,
          onClick: () => {
            if (dailyLocal) {
              openClassement();
              return;
            }
            void startDailyChallenge();
          },
        }),
      ),
      resumeCard(domains),
      homeSearch(domains, browse),
      browse,
    ].filter((node) => node instanceof Node),
  );
  browse.append(
      h(
        "div",
        { class: "category-grid" },
        domains.map((domain) => {
          const count = playableLeaves(collectLeaves(domain)).length;
          return homeTile(
            {
              id: domain.id === "plantes-champignons" ? "plantes" : domain.id,
              nom: domain.nom,
              description: `${count} quiz`,
            },
            `#/categorie/${encodeURIComponent(domain.id)}`,
            () => openCategoryPage(domain.id),
          );
        }),
      ),
      homeRow(
        { id: "monde", nom: "Grand mélange", description: "Plusieurs quiz à la fois, par région ou au choix" },
        "#/grand-melange",
        openGrandMix,
      ),
      homeRow(
        { id: "oiseaux", nom: "Duel en direct", description: "1 contre 1, avec un lien ou un ami" },
        "#/duel",
        () => {
          state.category = null;
          resetDuelUi({ phase: "idle", categoryId: "" });
          setScreen("duel");
        },
      ),
  );
  if (searchFocused) {
    const input = view.querySelector(".home-search-input");
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(input.value.length, input.value.length);
  }
}

function categoryMixSpec(domain) {
  if (!domain) return null;
  if (domain.id === "plantes-champignons") {
    return {
      id: "plantes-champignons",
      nom: "Mélange Plantes et champignons",
      description: "Les 5 quiz réunis",
      leaves: collectLeaves(domain),
    };
  }
  if (domain.id === "animaux") {
    return {
      id: "animaux",
      nom: "Mélange Animaux",
      description: "Les 9 quiz réunis",
      leaves: collectLeaves(domain),
    };
  }
  const leaves = collectLeaves(domain);
  return {
    id: domain.id,
    nom: `Mélange ${domain.nom}`,
    description: `Les ${playableLeaves(leaves).length} quiz réunis`,
    leaves,
  };
}

function mountCategoryPage(domains) {
  const categoryId = state.nav.categoryId || "";
  const domain = domains.find((item) => item.id === categoryId) || null;
  if (!domain) {
    goHome();
    return;
  }
  const leaves = collectLeaves(domain);
  const mix = categoryMixSpec(domain);
  setPageSeo({
    title: `${domain.nom} — QuiQuiz`,
    description: domain.description || `Quiz ${domain.nom} sur QuiQuiz.`,
  });
  renderTop({
    title: domain.nom,
    onBack: goHome,
    backLabel: "S’entraîner",
  });

  const rows = leaves.map((leaf) =>
    homeCard(
      {
        id: leaf.id,
        nom: leaf.nom,
        description: quizCountLabel(leaf),
        fichier: leaf.fichier,
        aVenir: leaf.aVenir,
      },
      () => void openQuizFile(leaf.fichier),
      "Quiz",
    ),
  );

  if (mix && playableLeaves(mix.leaves).length > 1) {
    rows.push(
      homeCard(
        {
          id: domain.id === "animaux" ? "animaux" : domain.id === "plantes-champignons" ? "plantes" : domain.id,
          nom: mix.nom,
          description: mix.description,
        },
        () => void openMergedLeaves(mix.id, mix.nom, mix.leaves, mix.description),
        "Mélange",
        `#/melange/${encodeURIComponent(mix.id)}`,
      ),
    );
  }
  if (domain.id === "animaux") {
    const birds = LEGACY_MIXES.oiseaux;
    rows.push(
      homeCard(
        { id: "oiseaux", nom: "Mélange Oiseaux", description: birds.description },
        () => void openMergedLeaves(birds.id, birds.nom, leavesForLegacyMix(domains, "oiseaux"), birds.description),
        "Mélange",
        "#/melange/oiseaux",
      ),
    );
  }

  view.replaceChildren(
    ...[
      state.notice ? h("p", { class: "note", text: state.notice }) : null,
      h("div", { class: "cards category-cards" }, ...rows),
    ].filter((node) => node instanceof Node),
  );
}

function mixChoices() {
  const domains = catalogDomains();
  const choices = [];
  for (const id of GRAND_MIX_IDS) {
    if (id.startsWith("region-")) {
      const regionId = id.slice("region-".length);
      const meta = listRegions(domains).find((item) => item.id === regionId);
      choices.push({
        id,
        nom: meta?.nom || regionId,
        description: meta ? `${meta.count} quiz · ${meta.description}` : "Mélange de la région",
        leaves: leavesForRegion(domains, regionId),
      });
      continue;
    }
    const legacy = LEGACY_MIXES[id];
    if (legacy) {
      choices.push({
        id: legacy.id,
        nom: legacy.nom,
        description: legacy.description,
        leaves: leavesForLegacyMix(domains, legacy.id),
      });
    }
  }
  const plantes = LEGACY_MIXES.plantes;
  choices.push({
    id: plantes.id,
    nom: "Plantes",
    description: "Le mélange des quiz de plantes, sans les champignons.",
    leaves: leavesForLegacyMix(domains, "plantes"),
  });
  return choices;
}

function mountGrandMix() {
  setPageSeo({
    title: "Grand mélange — QuiQuiz",
    description: "Mélanges de plusieurs quiz QuiQuiz : biologie, France, monde et plantes.",
  });
  renderTop({
    title: "Grand mélange",
    onBack: goHome,
    backLabel: "S’entraîner",
  });
  show(
    view,
    h("p", {
      class: "lede",
      text: "Un mélange réunit plusieurs quiz. Les records restent attachés à chaque mélange.",
    }),
    state.notice ? h("p", { class: "note", text: state.notice }) : null,
    h(
      "div",
      { class: "cards" },
      mixChoices().map((mix) =>
        homeCard(
          { id: mix.id === "region-france" ? "france" : mix.id === "region-monde" ? "monde" : mix.id, nom: mix.nom, description: mix.description },
          () => void openMergedLeaves(mix.id, mix.nom, mix.leaves, mix.description),
          "Mélange",
          `#/melange/${encodeURIComponent(mix.id)}`,
        ),
      ),
    ),
  );
}

function quizLabelForRecord(categoryId) {
  const leaf = flattenCatalogLeaves(state.catalog || { domains: [] }).find((entry) => {
    const fromFile = String(entry.fichier || "")
      .replace(/^data\//, "")
      .replace(/\.json$/i, "");
    return entry.id === categoryId || fromFile === categoryId;
  });
  if (leaf) return leaf.nom;
  if (LEGACY_MIXES[categoryId]) return `Mélange ${LEGACY_MIXES[categoryId].nom}`;
  if (categoryId.startsWith("region-")) {
    const regionId = categoryId.slice("region-".length);
    return listRegions(catalogDomains()).find((item) => item.id === regionId)?.nom || categoryId;
  }
  const domain = catalogDomains().find((item) => item.id === categoryId);
  if (domain) return `Mélange ${domain.nom}`;
  if (categoryId === "plantes-champignons") return "Mélange Plantes et champignons";
  return categoryId;
}

const carnet = { page: "", open: new Set(), stamps: null, diplomas: [], userId: "", error: "" };

async function refreshCarnetStamps() {
  const me = getCachedMe();
  if (!me) {
    carnet.stamps = null;
    carnet.diplomas = [];
    carnet.userId = "";
    carnet.error = "";
    return;
  }
  if (carnet.userId !== me.id) {
    carnet.stamps = null;
    carnet.diplomas = [];
    carnet.userId = me.id;
  }
  const res = await testApi.stamps();
  if (getCachedMe()?.id !== me.id) return;
  if (res.ok) {
    carnet.stamps = Array.isArray(res.data.stamps) ? res.data.stamps : [];
    carnet.diplomas = Array.isArray(res.data.diplomas) ? res.data.diplomas : [];
    carnet.error = "";
  } else {
    carnet.error = "Impossible de charger tes tampons pour le moment.";
  }
  if (screen === "carnet") remountCarnet();
}

async function showDiploma(diploma) {
  if (!diploma?.earned || document.querySelector(".diploma-dialog")) return;
  try {
    await openDiploma(h, diploma);
  } catch {
    carnet.error = "Impossible de créer l’image du diplôme.";
    if (screen === "carnet") mount();
  }
}

function remountCarnet(focus) {
  mount();
  if (focus) view.querySelector(focus)?.focus({ preventScroll: true });
}

async function carnetCategory(categoryId) {
  const loaded = state.categories.find((item) => item.id === categoryId);
  if (loaded) return loaded;
  try {
    const leaf = flattenCatalogLeaves(state.catalog || { domains: [] }).find(
      (entry) => entry.fichier === `data/${categoryId}.json`,
    );
    if (leaf) return rememberCategory(await loadCategory(leaf.fichier));
    return await buildMixById(categoryId);
  } catch {
    return null;
  }
}

async function openCarnetQuiz(quizId) {
  const category = await carnetCategory(quizId);
  if (category && screen === "carnet") openCategory(category);
}

async function startCarnetReview(categoryId = "") {
  const cards = allDueCards().filter((card) => !categoryId || card.categoryId === categoryId);
  const queue = [];
  for (const card of cards) {
    if (queue.length >= 20) break;
    if (await carnetCategory(card.categoryId)) queue.push(card);
  }
  if (screen !== "carnet") return;
  if (!queue.length) {
    mount();
    return;
  }
  state.reviseQueue = queue;
  setEntrySpares([]);
  state.reviseIndex = 0;
  state.reviseRevealed = false;
  state.reviseFromCarnet = true;
  useReviewCategory();
  setScreen("revise");
}

function useReviewCategory() {
  if (!state.reviseFromCarnet) return;
  const card = state.reviseQueue[state.reviseIndex];
  const category = card && state.categories.find((item) => item.id === card.categoryId);
  if (!category) return;
  state.category = category;
  syncImagePolicy();
  updateFooter(category);
}

function leaveCarnetReview() {
  state.reviseFromCarnet = false;
  state.category = null;
  updateFooter(null);
  openCarnet();
}

function carnetReviewBody(cards) {
  if (!cards.length) return h("p", { class: "meta", text: "Rien à réviser pour le moment." });
  return [
    h("button", { class: "btn carnet-review-all", type: "button", text: "Tout réviser", onClick: () => void startCarnetReview() }),
    h(
      "ul",
      { class: "carnet-review-list" },
      reviewGroups(cards).map((group) =>
        h(
          "li",
          {},
          h(
            "button",
            { class: "carnet-review-item", type: "button", onClick: () => void startCarnetReview(group.categoryId) },
            h("strong", { text: quizLabelForRecord(group.categoryId) }),
            h("span", { class: "meta", text: plural(group.count, "carte") }),
          ),
        ),
      ),
    ),
  ];
}

function carnetRecordsBody(records) {
  if (!records.length) {
    return h("p", { class: "meta", text: "Aucun record pour l’instant. Termine une partie pour en garder un." });
  }
  return h(
    "ul",
    { class: "record-list" },
    records.map((record) =>
      h(
        "li",
        {},
        h("strong", { text: quizLabelForRecord(record.categoryId) }),
        h("span", {
          class: "meta",
          text: [
            LEVEL_LABEL[record.difficulty] || record.difficulty,
            record.mode && record.mode !== "qcm" ? MODE_LABEL[record.mode] || record.mode : "",
            `${record.score}/${record.total}`,
          ]
            .filter(Boolean)
            .join(" · "),
        }),
      ),
    ),
  );
}

function mountCarnet() {
  setPageSeo({
    title: "Mon carnet — QuiQuiz",
    description: "Tampons, cartes à réviser, succès, records et calendrier des défis.",
  });
  renderTop({ title: "Mon carnet" });
  const me = getCachedMe();
  const stamps = me && carnet.userId === me.id ? carnet.stamps : null;
  const pages = me ? notebookPages(catalogDomains(), stamps || []) : [];
  const records = listBests();
  const cards = allDueCards();
  const achievements = achievementGroups();
  const perfect = countDailyPerfectEntries();
  view.replaceChildren(
    renderCarnet(h, {
      signedIn: Boolean(me),
      summary: notebookSummary({ stamps: stamps ? stampTotals(pages) : null, streak: getStreak() }),
      pages,
      current: carnet.page,
      error: me ? carnet.error : "",
      onPage: (id) => {
        carnet.page = id;
        remountCarnet(`[data-carnet-tab="${id}"]`);
      },
      onQuiz: (quizId) => void openCarnetQuiz(quizId),
      diploma: (page) => {
        const diploma = stamps ? carnet.diplomas.find((item) => item.categoryId === page.id) : null;
        return renderDiplomaCard(h, diploma, {
          mascot: diploma?.earned ? MASCOT.victory : MASCOT.love,
          onOpen: (item) => void showDiploma(item),
        });
      },
      open: carnet.open,
      onSection: (id) => {
        if (carnet.open.has(id)) carnet.open.delete(id);
        else carnet.open.add(id);
        remountCarnet(`[data-carnet-section="${id}"]`);
      },
      sections: [
        {
          id: "revise",
          title: "À réviser",
          detail: cards.length ? plural(cards.length, "carte") : "Rien à revoir",
          body: () => carnetReviewBody(cards),
        },
        {
          id: "achievements",
          title: "Mes succès",
          detail: `${achievements.unlocked} sur ${achievements.total}`,
          body: profileAchievements,
        },
        {
          id: "records",
          title: "Mes records",
          detail: records.length ? plural(records.length, "record") : "Aucun record",
          body: () => carnetRecordsBody(records),
        },
        {
          id: "calendar",
          title: "Calendrier des défis",
          detail: `${perfect} sans-faute`,
          body: profileDailyCalendar,
        },
      ],
    }),
  );
}

const ranking = { period: "week", board: null, daily: null, dailyMine: null, dailyOpen: false, editing: "", draft: "", error: "", busy: false, token: 0 };

async function loadRanking() {
  const token = ++ranking.token;
  const date = parisDateKey();
  const [board, daily, payload] = await Promise.all([rankingApi.load(ranking.period), fetchDailyLeaderboard(date), fetchDailyToday()]);
  if (token !== ranking.token) return;
  ranking.board = board.ok ? board.data : null;
  ranking.daily = daily;
  ranking.dailyMine = payload?.daily.mode === "server" ? payload.mine : finalizeStaleDailyAttempt("", date) || getGlobalDailyResult(date);
  if (screen === "classement") paintClassement();
}

async function saveRanking(body) {
  if (ranking.busy) return;
  ranking.busy = true;
  ranking.error = "";
  paintClassement();
  const res = await rankingApi.save(body);
  ranking.busy = false;
  if (!res.ok) {
    ranking.error = pseudoErrorMessage(res.data?.error);
    if (screen === "classement") {
      paintClassement();
      view.querySelector("[data-lb-pseudo]")?.focus();
    }
    return;
  }
  ranking.editing = "";
  await loadRanking();
}

function editRankingPseudo(mode) {
  ranking.editing = mode;
  ranking.draft = ranking.board?.me?.pseudo || "";
  ranking.error = "";
  paintClassement();
  view.querySelector("[data-lb-pseudo]")?.focus();
}

function paintClassement() {
  if (!ranking.board) {
    show(
      view,
      h("p", { class: "note", text: "Classement indisponible pour le moment." }),
      h("button", { class: "btn secondary", type: "button", text: "Réessayer", onClick: () => void loadRanking() }),
    );
    return;
  }
  show(
    view,
    renderClassement(h, {
      ...ranking,
      providers: getProviders(),
      onLogin: loginForRanking,
      onPeriod: (period) => {
        if (period === ranking.period) return;
        ranking.period = period;
        paintClassement();
        void loadRanking().then(() => view.querySelector(`[data-lb-period="${period}"]`)?.focus({ preventScroll: true }));
      },
      onToggleDaily: () => {
        ranking.dailyOpen = !ranking.dailyOpen;
        paintClassement();
        view.querySelector("[data-lb-daily]")?.focus({ preventScroll: true });
      },
      onSwitch: (on) => {
        if (on) {
          editRankingPseudo("join");
        } else if (ranking.board.me?.optedIn) {
          void saveRanking({ optedIn: false });
        } else {
          ranking.editing = "";
          ranking.error = "";
          paintClassement();
        }
      },
      onEdit: editRankingPseudo,
      onDraft: (value) => {
        ranking.draft = value;
      },
      onSave: (pseudo) => void saveRanking({ optedIn: true, pseudo }),
      onCancel: () => {
        ranking.editing = "";
        ranking.error = "";
        paintClassement();
      },
    }),
  );
}

function mountClassement() {
  setPageSeo({
    title: "Classement — QuiQuiz",
    description: "Classements de la semaine, du mois et depuis toujours.",
  });
  renderTop({ title: "Classement" });
  ranking.editing = "";
  ranking.error = "";
  view.replaceChildren(h("p", { class: "lede", text: "Chargement du classement…" }));
  void loadRanking();
}

function mountHome() {
  setPageSeo();
  const domains = catalogDomains();
  if (!domains.length) {
    renderTop({ title: "S’entraîner" });
    view.replaceChildren(h("p", { class: "lede", text: "Les quiz n’ont pas pu être chargés." }));
    return;
  }
  mountHomeRoot(domains);
}

function catalogLeafFor(category) {
  if (!category || category._merged) return null;
  return (
    collectAllLeaves(catalogDomains()).find((leaf) => {
      const fromFile = String(leaf.fichier || "")
        .replace(/^data\//, "")
        .replace(/\.json$/i, "");
      return leaf.id === category.id || fromFile === category.id;
    }) || null
  );
}

function mixParentCategory(category) {
  if (!category?._merged) return null;
  const id = category.id === "oiseaux" ? "animaux" : category.id;
  return catalogDomains().find((domain) => domain.id === id) || null;
}

function quizPageHead(category) {
  const n = (category.questions || []).length;
  if (category._merged) {
    const regionId = parseRegionSessionId(category.id);
    const logoId = regionId || (category.id === "plantes-champignons" ? "plantes" : category.id);
    const domain = catalogDomains().find((item) => item.id === category.id);
    const quizCount = (category.groupes || []).length;
    return {
      title: domain ? categoryMixSpec(domain).nom : `Mélange ${category.categorie || category.id}`,
      subtitle: `${quizCount} quiz · ${n} entrées`,
      logo: catalogLogoSrc({ id: logoId }),
    };
  }
  const leaf = catalogLeafFor(category);
  const countLabel = leaf ? quizCountLabel(leaf) : `${n} entrées`;
  return {
    title: leaf?.nom || category.categorie,
    subtitle: `${countLabel} à reconnaître`,
    logo: catalogLogoSrc({ id: leaf?.id || category.id }),
  };
}

function openQuizDuel(category) {
  const leaf = catalogLeafFor(category);
  resetDuelUi({
    phase: "idle",
    categoryId: leaf?.id || category.id,
    difficulty: state.trainDifficulty,
    questionCount: 10,
    groupIds: [],
  });
  setScreen("duel");
}

function mountLevels() {
  const category = state.category;
  const copy = quizCopy(category);
  const modes = availableModes(category);
  setPageSeo(categorySeo(category));
  const head = quizPageHead(category);
  const groups = category.groupes || [];
  const canTest = canLaunchValidationTest(category);

  const parent = category._merged
    ? mixParentCategory(category)
    : catalogDomains().find((domain) => domain.id === parentCategoryId(category)) || null;
  renderTop({
    onBack: () => {
      if (category._merged) {
        if (parent) openCategoryPage(parent.id);
        else openGrandMix();
      } else leaveQuizPage();
    },
    backLabel: parent?.nom || (category._merged ? "Grand mélange" : "S’entraîner"),
  });

  const selectedMode = modes.find((mode) => mode.id === state.mode) || modes[0];
  const level = state.trainDifficulty;
  const info = trainingLevelInfo(level, category, copy);
  const groupsBlocked = state.mode === "groupes" && state.selectedGroups.length < 2;
  const geo = copy.groupLegend === "Continents";
  const blocked = groupsBlocked
    ? geo
      ? "Ranger par continent demande au moins deux continents."
      : "Ranger par groupe demande au moins deux groupes."
    : info.empty
      ? "Aucune question avec ces réglages. Change-les dans Personnaliser."
      : "";

  const choices = quizRegionChoices(category);
  const visible = visibleGroupIds(category);
  const allGroups = isAllGroups(visible, state.selectedGroups);
  const leafNames = new Map(collectAllLeaves(catalogDomains()).map((leaf) => [leaf.id, leaf.nom]));
  const groupName = (group) => (category._merged ? leafNames.get(group.id) || group.label : group.label);
  const chosen = groups.filter((group) => state.selectedGroups.includes(group.id));
  const groupSummary = allGroups
    ? ""
    : chosen.length === 1
      ? groupName(chosen[0])
      : `${chosen.length} ${geo ? "continents" : "groupes"}`;
  const regionSummary =
    choices?.kind === "filter" && state.mixRegion
      ? choices.options.find((option) => option.id === state.mixRegion)?.label || ""
      : "";

  const reviseN = dueCount(category.id);
  const routeId = quizRouteId(category);
  const levelHelp = [copy.levels?.[level], info.best ? `Record ${info.best.score}/${info.best.total}` : ""]
    .filter(Boolean)
    .join(" · ");

  show(
    view,
    renderQuizPage(h, {
      ...head,
      summary: playSummary({
        modeLabel: selectedMode.label,
        difficultyLabel: LEVEL_LABEL[level],
        regionLabel: regionSummary,
        groupLabel: groupSummary,
        countLabel: info.empty ? "" : info.label,
        best: info.best,
      }),
      blocked,
      notice: state.notice,
      onPlay: playTraining,
      test: canTest ? testCardFor(category) : null,
      mockExam: canTest
        ? {
            enabled: state.mockExam,
            help: state.mockExam
              ? `${mockExamCount(category)} choix multiples, sans aide, correction à la fin. Aucun point.`
              : "Sans aide, correction à la fin. Aucun point.",
            onToggle: (enabled) => {
              state.mockExam = enabled;
              remountQuizPage();
            },
            onStart: startMockExam,
          }
        : null,
      open: state.customizeOpen,
      onToggle: () => {
        state.customizeOpen = !state.customizeOpen;
        remountQuizPage();
      },
      region: choices
        ? {
            current: choices.kind === "filter" ? state.mixRegion : choices.current,
            options: choices.kind === "filter" ? [{ id: "", label: "Toutes" }, ...choices.options] : choices.options,
            onPick: (option) => void pickRegion(option),
          }
        : null,
      modes,
      mode: state.mode,
      modeHelp: selectedMode.blurb,
      onMode: selectMode,
      levels: LEVELS.map((item) => ({
        id: item.id,
        label: item.label,
        help: copy.levels?.[item.id] || "",
        empty: trainingLevelInfo(item.id, category, copy).empty,
      })),
      level,
      levelHelp,
      onLevel: selectDifficulty,
      groupLegend: category._merged ? "Quiz" : copy.groupLegend,
      groups: groups
        .filter((group) => visible.includes(group.id))
        .map((group) => ({
          id: group.id,
          label: groupName(group),
          count: (group.questions || []).length,
          selected: state.selectedGroups.includes(group.id),
        })),
      allGroups,
      onAllGroups: () => {
        setTrainingGroups(visibleGroupIds());
        remountQuizPage();
      },
      onGroup: toggleGroup,
      safeFish:
        category.id === "poissons-france"
          ? {
              enabled: state.safeFish,
              onToggle: (enabled) => {
                saveSafeFish(enabled);
                remountQuizPage();
              },
            }
          : null,
      onReset: resetTrainingSettings,
      shortcuts: [
        {
          label: "Fiches",
          detail: String((category.questions || []).length),
          href: `#/ref/${encodeURIComponent(routeId)}`,
          onClick: openReference,
        },
        {
          label: "Réviser",
          detail: reviseN ? `${reviseN} carte${reviseN > 1 ? "s" : ""}` : "Rien à revoir",
          disabled: !reviseN,
          onClick: startRevise,
        },
        {
          label: "Duel",
          detail: "1 contre 1",
          href: "#/duel",
          onClick: () => openQuizDuel(category),
        },
      ],
    }),
  );
}

const testStatuses = new Map();
let testStatusFor = "";
let testFlow = { phase: "idle", id: "" };
let testTimer = 0;

async function fetchTestStatus(category) {
  if (!canLaunchValidationTest(category)) return null;
  const res = await testApi.status(quizRouteId(category));
  if (!res.ok) return testStatuses.get(category.id) || null;
  testStatuses.set(category.id, res.data);
  return res.data;
}

async function refreshTestStatus() {
  const category = state.category;
  testStatusFor = category?.id || "";
  if (!canLaunchValidationTest(category)) return;
  const before = JSON.stringify(testStatuses.get(category.id) || null);
  const status = await fetchTestStatus(category);
  if (screen === "levels" && state.category?.id === category.id && JSON.stringify(status) !== before) {
    // Ne remplace que la carte du test, pour ne pas perdre un clic en cours ailleurs.
    const main = view.querySelector(".qp-main");
    if (!main) return remountQuizPage();
    while (main.children.length > 1) main.lastElementChild.remove();
    const card = testCardFor(category);
    if (card) main.append(card);
  }
}

function testCardFor(category) {
  return renderTestCard(h, testStatuses.get(category.id), {
    onOpen: (tierId) => void openTestRules(tierId),
    onResume: (id) => void openTestSession(id),
  });
}

function stopTestTimer() {
  clearInterval(testTimer);
  testTimer = 0;
}

/** Quitter l’écran pendant un test l’arrête. */
function leaveTestScreen() {
  stopTestTimer();
  const flow = testFlow;
  testFlow = { phase: "idle", id: "" };
  if (flow.id && (flow.phase === "question" || flow.phase === "loading" || flow.phase === "offline")) {
    const category = state.category;
    void testApi.abandon(flow.id).then(() => {
      if (category && screen === "levels" && state.category?.id === category.id) void refreshTestStatus();
    });
  }
}

function isCurrentFlow(flow) {
  return testFlow === flow && screen === "test";
}

async function openTestRules(tierId = "", notice = "") {
  const category = state.category;
  if (!canLaunchValidationTest(category)) {
    setScreen("levels");
    return;
  }
  const status = await fetchTestStatus(category);
  if (state.category?.id !== category.id) return;
  if (status?.active) {
    await openTestSession(status.active.id);
    return;
  }
  const tier = status?.open
    ? status.tiers.find((item) => item.id === tierId) || nextTier(status) || status.tiers[0]
    : null;
  if (!tier) {
    state.notice = status ? testErrorMessage("stock") : testErrorMessage("network");
    setScreen("levels");
    return;
  }
  stopTestTimer();
  testFlow = { phase: "rules", id: "", tier, signedIn: status.signedIn, notice, busy: false };
  setScreen("test");
}

async function beginTest() {
  const flow = testFlow;
  if (flow.phase !== "rules" || flow.busy) return;
  flow.busy = true;
  flow.notice = "";
  mount();
  const res = await testApi.create(quizRouteId(), flow.tier.id);
  if (!isCurrentFlow(flow)) return;
  if (!res.ok) {
    if (res.data.error === "active" && res.data.activeId) {
      await openTestSession(res.data.activeId);
      return;
    }
    const status = await fetchTestStatus(state.category);
    if (!isCurrentFlow(flow)) return;
    flow.busy = false;
    flow.notice = testErrorMessage(res.data.error);
    const tier = status?.tiers?.find((item) => item.id === flow.tier.id);
    if (tier) flow.tier = tier;
    if (status) flow.signedIn = status.signedIn;
    if (tier && (tier.usedToday || tier.passed)) flow.notice = "";
    mount();
    return;
  }
  flow.id = res.data.id;
  flow.phase = "loading";
  setHashRoute({ name: "test", testId: flow.id }, { replace: true });
  mount();
  await loadTestQuestion(flow);
}

async function openTestSession(id) {
  if (screen === "test" && testFlow.id && testFlow.id !== id) leaveTestScreen();
  stopTestTimer();
  const flow = { phase: "loading", id };
  testFlow = flow;
  const res = await testApi.question(id);
  if (testFlow !== flow) return;
  let data = res.data;
  if (!res.ok && data.error === "refunded") data = (await testApi.result(id)).data;
  if (testFlow !== flow) return;
  const category = data.quizId ? await ensureCategoryById(data.quizId) : null;
  if (testFlow !== flow) return;
  if (!category) {
    testFlow = { phase: "idle", id: "" };
    if (!getCachedMe()) {
      setScreen("profil");
      return;
    }
    goHome();
    return;
  }
  state.category = category;
  updateFooter(category);
  if (!testStatuses.has(category.id)) await fetchTestStatus(category);
  if (testFlow !== flow) return;
  setScreen("test");
  await handleTestQuestion(flow, res);
}

async function loadTestQuestion(flow) {
  stopTestTimer();
  flow.phase = "loading";
  const res = await testApi.question(flow.id);
  if (!isCurrentFlow(flow)) return;
  await handleTestQuestion(flow, res);
}

async function handleTestQuestion(flow, res) {
  if (!isCurrentFlow(flow)) return;
  if (!res.ok) {
    if (res.data.error === "refunded") {
      await loadTestResult(flow);
      return;
    }
    if (res.status === 0 || res.status === 429 || res.status >= 500) {
      flow.phase = "offline";
      mount();
      return;
    }
    flow.phase = "error";
    flow.notice = testErrorMessage(res.data.error);
    mount();
    return;
  }
  if (res.data.status !== "active") {
    await loadTestResult(flow);
    return;
  }
  showTestQuestion(flow, res.data);
}

function showTestQuestion(flow, question) {
  stopTestTimer();
  flow.phase = "question";
  flow.question = question;
  flow.endsAt = Date.now() + Math.max(0, question.deadline - question.serverNow);
  flow.sending = false;
  flow.confirmQuit = false;
  flow.notice = "";
  flow.imageRetried = false;
  flow.imageChecked = false;
  flow.draft = "";
  mount();
  window.scrollTo(0, 0);
  view.querySelector("[data-test-input]")?.focus({ preventScroll: true });
  paintTestTimer(flow);
  testTimer = setInterval(() => paintTestTimer(flow), 200);
}

function paintTestTimer(flow) {
  if (!isCurrentFlow(flow) || flow.phase !== "question") {
    stopTestTimer();
    return;
  }
  const left = Math.max(0, flow.endsAt - Date.now());
  const value = view.querySelector("[data-test-timer]");
  const bar = view.querySelector("[data-test-bar]");
  if (value) value.textContent = `${Math.ceil(left / 1000)} s`;
  if (bar) bar.style.width = `${Math.round((left / flow.question.timeMs) * 100)}%`;
  view.querySelector(".test-timer")?.classList.toggle("is-low", left <= 5000);
  if (left <= 0 && !flow.sending) void sendTestAnswer(flow.draft?.trim() || null);
}

async function sendTestAnswer(value) {
  const flow = testFlow;
  if (flow.phase !== "question" || flow.sending) return;
  flow.sending = true;
  stopTestTimer();
  for (const control of view.querySelectorAll("[data-answer], .test-written input, .test-written button")) {
    control.disabled = true;
  }
  const res = await testApi.answer(flow.id, flow.question.index, value);
  if (!isCurrentFlow(flow)) return;
  if (!res.ok && (res.status === 0 || res.status === 429 || (res.status >= 500 && res.data.error !== "refunded"))) {
    flow.phase = "offline";
    mount();
    return;
  }
  if (res.data.error === "refunded") {
    await loadTestResult(flow);
    return;
  }
  await loadTestQuestion(flow);
}

async function onTestImageError() {
  const flow = testFlow;
  if (flow.phase !== "question" || flow.sending || flow.imageChecked) return;
  if (!flow.imageRetried) {
    flow.imageRetried = true;
    const img = view.querySelector(".test-photo");
    if (img) img.src = `${flow.question.imageUrl}?r=1`;
    return;
  }
  flow.imageChecked = true;
  const index = flow.question.index;
  const res = await testApi.imageError(flow.id, index);
  if (!isCurrentFlow(flow) || flow.phase !== "question" || flow.question.index !== index) return;
  if (res.ok && res.data.replaced) {
    showTestQuestion(flow, res.data);
    return;
  }
  if (res.data.error === "refunded" || (res.ok && res.data.status !== "active")) {
    await loadTestResult(flow);
    return;
  }
  flow.notice = "L’image ne s’affiche pas. Vérifie ta connexion.";
  mount();
  paintTestTimer(flow);
}

async function quitTest() {
  const flow = testFlow;
  if (!flow.id) return;
  stopTestTimer();
  flow.phase = "loading";
  mount();
  const res = await testApi.abandon(flow.id);
  if (!isCurrentFlow(flow)) return;
  if (!res.ok && res.data.error !== "refunded") {
    flow.phase = "offline";
    mount();
    return;
  }
  await loadTestResult(flow);
}

async function loadTestResult(flow) {
  stopTestTimer();
  const res = await testApi.result(flow.id);
  if (!isCurrentFlow(flow)) return;
  if (!res.ok) {
    flow.phase = res.status === 0 || res.status >= 500 ? "offline" : "error";
    flow.notice = testErrorMessage(res.data.error);
    mount();
    return;
  }
  if (res.data.status === "refunded") {
    flow.phase = "error";
    flow.notice = testErrorMessage("refunded");
    mount();
    return;
  }
  flow.phase = "result";
  flow.result = res.data;
  const mistakes = takeTestMistakes(res.data);
  if (mistakes.length) {
    upsertMissedCards(state.category.id, mistakes);
    scheduleProgressSync();
  }
  void fetchTestStatus(state.category);
  mount();
  window.scrollTo(0, 0);
}

async function reportTestPhoto(item, button) {
  const flow = testFlow;
  button.disabled = true;
  const res = await testApi.report(flow.id, item.index);
  if (res.ok) {
    item.reported = true;
    button.textContent = "Photo signalée";
    return;
  }
  button.disabled = false;
  button.textContent = "Réessayer le signalement";
}

function mountTest() {
  const flow = testFlow;
  const head = quizPageHead(state.category);
  const back = () => setScreen("levels");
  setPageSeo({ title: `Test · ${head.title} — QuiQuiz`, description: "Test QuiQuiz." });

  if (flow.phase === "rules") {
    renderTop({ onBack: back, backLabel: head.title });
    show(
      view,
      renderTestRules(h, {
        header: renderQuizHeader(h, head),
        tier: flow.tier,
        scientific: !["pays-monde", "capitales-monde", "drapeaux-monde"].includes(quizRouteId()),
        signedIn: flow.signedIn,
        providers: getProviders(),
        notice: flow.notice,
        busy: flow.busy,
        onStart: () => void beginTest(),
        onLogin: (provider) => loginForTest(provider, quizRouteId()),
      }),
    );
    return;
  }
  if (flow.phase === "question") {
    const question = flow.question;
    const tierLabel = testStatuses.get(state.category.id)?.tiers?.find((tier) => tier.id === question.tier)?.label;
    renderTop({
      kicker: `${head.title} · Test${tierLabel ? ` ${tierLabel}` : ""}`,
      title: `Question ${question.index + 1} sur ${question.total}`,
    });
    for (const button of top.querySelectorAll(".brand, .profile-account-btn")) {
      button.addEventListener(
        "click",
        (event) => {
          event.stopImmediatePropagation();
          flow.confirmQuit = true;
          mount();
          paintTestTimer(flow);
          view.querySelector(".test-quit")?.scrollIntoView({ block: "nearest" });
        },
        { capture: true },
      );
    }
    show(
      view,
      renderTestQuestion(h, question, {
        optionButtons,
        notice: flow.notice,
        fieldLabel: quizCopy().nameField,
        draft: flow.draft,
        onDraft: (value) => {
          flow.draft = value;
        },
        confirmQuit: flow.confirmQuit,
        onAnswer: (value) => void sendTestAnswer(value),
        onImageError: () => void onTestImageError(),
        onAskQuit: () => {
          flow.confirmQuit = true;
          mount();
          paintTestTimer(flow);
        },
        onCancelQuit: () => {
          flow.confirmQuit = false;
          mount();
          paintTestTimer(flow);
          view.querySelector("[data-test-input]")?.focus({ preventScroll: true });
        },
        onQuit: () => void quitTest(),
      }),
    );
    return;
  }
  if (flow.phase === "result") {
    renderTop({ kicker: head.title, title: `Test ${flow.result.tier.label}`, onBack: back, backLabel: head.title });
    show(
      view,
      renderTestResult(h, flow.result, {
        canRevise: dueCount(state.category.id) > 0,
        onRevise: () => {
          restoreTrainingSettings();
          startRevise();
        },
        onBack: back,
        onDiploma: () => {
          carnet.page = flow.result.diploma.categoryId;
          state.category = null;
          updateFooter(null);
          openCarnet();
        },
        wikiLink: wikipediaLink,
        ficheLink: (item) => {
          const question = (state.category.questions || []).find(
            (entry) => entry.nom_commun === item.answer && (entry.nom_scientifique || entry.nom_commun) === item.nomScientifique,
          );
          if (!question) return null;
          return h("a", {
            class: "wiki-link",
            href: `#/fiche/${quizRouteId()}/${encodeURIComponent(question.nom_scientifique || "")}`,
            text: "Fiche et autres photos",
            onClick: (event) => {
              event.preventDefault();
              restoreTrainingSettings();
              openFiche(question);
            },
          });
        },
        onReport: (item, button) => void reportTestPhoto(item, button),
      }),
    );
    return;
  }
  if (flow.phase === "offline") {
    renderTop({ kicker: head.title, title: "Test" });
    show(
      view,
      h(
        "div",
        { class: "qp-card qp-test" },
        h("p", { text: "Connexion perdue. Le temps continue. Si le serveur est tombé, ton essai te sera rendu." }),
        h("button", { class: "btn", type: "button", text: "Réessayer", onClick: () => void loadTestQuestion(flow) }),
      ),
    );
    return;
  }
  if (flow.phase === "error") {
    renderTop({ onBack: back, backLabel: head.title });
    show(
      view,
      h(
        "div",
        { class: "qp-card qp-test" },
        h("p", { role: "alert", text: flow.notice }),
        h("button", { class: "btn", type: "button", text: "Retour au quiz", onClick: back }),
      ),
    );
    return;
  }
  renderTop({ kicker: head.title, title: "Test" });
  show(view, h("p", { class: "lede", text: "Préparation du test…" }));
}

function validationResultMessage() {
  if (!state.lastValidation || !state.category) return null;
  const total = state.resultTotal || state.lastValidationScore?.total || 0;
  const score = state.lastValidationScore?.score ?? state.score;
  return h("p", {
    class: "note validation-result",
    text: `Examen blanc · ${score}/${total} · aucun point`,
  });
}

function quizTitle(category) {
  if (category._merged) return quizPageHead(category).title;
  return catalogLeafFor(category)?.nom || category.categorie || "Quiz";
}

function quizKicker() {
  const cat = state.category ? quizTitle(state.category) : state.dailyMeta?.label || "Quiz";
  if (state.isValidationTest || (screen === "results" && state.lastValidation)) {
    const groupId = state.validationGroupId || state.lastValidation?.groupId || "";
    const group = groupId ? groupLabel(groupId) : "";
    return group ? `${cat} · Examen blanc · ${group}` : `${cat} · Examen blanc`;
  }
  const level = LEVEL_LABEL[state.difficulty] || "Mélange";
  const mode = modeLabel(state.mode || "qcm");
  return `${cat} · ${level} · ${mode}`;
}

function photoFrame() {
  const copy = quizCopy();
  return h(
    "div",
    { class: "frame is-loading", "data-frame": "true" },
    h("div", { class: "spinner", "data-spinner": "true" }),
    h("p", { class: "frame-status", "data-status": "true", text: copy.loading }),
    h("img", {
      "data-photo": "true",
      alt: copy.alt,
      decoding: "async",
    }),
  );
}

const IMAGE_LOAD_TIMEOUT_MS = 14000;
const SPECIES_RESOLVE_TIMEOUT_MS = 22000;

function withTimeout(promise, ms, label = "timeout") {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Bind load/error with a watchdog — hanging URLs (mobile) used to spin forever. */
function bindImageAttempt(img, { onLoad, onFail }) {
  let settled = false;
  const cleanup = () => {
    img.removeEventListener("load", onLoadEvent);
    img.removeEventListener("error", onErrorEvent);
    clearTimeout(timer);
  };
  const finish = (fn) => {
    if (settled) return;
    settled = true;
    cleanup();
    fn();
  };
  const onLoadEvent = () => finish(() => onLoad?.());
  const onErrorEvent = () => finish(() => onFail?.());
  const timer = setTimeout(() => finish(() => onFail?.()), IMAGE_LOAD_TIMEOUT_MS);
  img.addEventListener("load", onLoadEvent);
  img.addEventListener("error", onErrorEvent);
  return cleanup;
}

function progressBar(position, total) {
  const bar = h("span");
  bar.style.width = `${Math.round((position / total) * 100)}%`;
  return h("div", { class: "progress-wrap" }, h("div", { class: "progress", "aria-hidden": "true" }, bar));
}

function mountQuiz() {
  if (state.mode === "groupes") {
    mountSortQuiz();
    return;
  }
  if (state.mode === "paire") {
    mountPairQuiz();
    return;
  }
  if (state.mode === "variantes") {
    mountVariantQuiz();
    return;
  }
  if (state.mode === "sexes") {
    mountSexQuiz();
    return;
  }
  if (state.mode === "chant") {
    mountChantQuiz();
    return;
  }
  mountClassicQuiz();
}

function loadVolume() {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw == null || raw === "") return 0.8;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0 && value <= 1) return value;
  } catch {
    // Le volume par défaut reste utilisable.
  }
  return 0.8;
}

function saveVolume(level) {
  try {
    localStorage.setItem(VOLUME_KEY, String(level));
  } catch {
    // Le quiz reste jouable si le stockage est bloqué.
  }
}

function applyChantVolume() {
  const level = loadVolume();
  const audio = document.querySelector("[data-chant-audio]");
  if (audio) audio.volume = level;
  return level;
}

function loadCrossOriginImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = url;
  });
}

function drawContain(ctx, image, width, height) {
  const ratio = image.naturalWidth / Math.max(1, image.naturalHeight);
  let drawWidth = width;
  let drawHeight = width / ratio;
  if (drawHeight > height) {
    drawHeight = height;
    drawWidth = height * ratio;
  }
  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

let chantPicture = null;
let chantPictureUrl = "";
let chantPictureFailed = false;

function paintChantPixels(stage) {
  const look = CHANT_LOOKS[stage];
  const canvas = document.querySelector("[data-chant-canvas]");
  const frame = document.querySelector("[data-chant-frame]");
  const label = document.querySelector("[data-chant-stage]");
  if (label && !state.revealed) label.textContent = CHANT_LABELS[stage] || "";
  if (!look) return;
  if (stage >= CHANT_LOOKS.length - 1) {
    showChantSharp();
    return;
  }
  const ctx = canvas?.getContext?.("2d");
  if (!canvas || !ctx || !chantPicture) {
    if (chantPictureFailed) showChantFallback(stage);
    return;
  }
  canvas.hidden = false;
  const fallback = document.querySelector("[data-chant-fallback]");
  if (fallback) {
    fallback.hidden = true;
    fallback.removeAttribute("data-photo");
  }
  if (frame) frame.classList.remove("is-loading");
  const status = frame?.querySelector("[data-status]");
  if (status) status.textContent = "";
  canvas.style.filter = look.blur ? `blur(${look.blur}px)` : "";
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  const tiny = document.createElement("canvas");
  tiny.width = look.cells;
  tiny.height = Math.max(1, Math.round(look.cells * (height / width)));
  const tinyCtx = tiny.getContext("2d");
  tinyCtx.imageSmoothingEnabled = true;
  drawContain(tinyCtx, chantPicture, tiny.width, tiny.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, width, height);
}

function showChantFallback(stage) {
  const look = CHANT_LOOKS[stage];
  const canvas = document.querySelector("[data-chant-canvas]");
  const fallback = document.querySelector("[data-chant-fallback]");
  const frame = document.querySelector("[data-chant-frame]");
  if (canvas) canvas.hidden = true;
  if (!fallback || !chantPictureUrl || !look) return;
  fallback.hidden = false;
  fallback.removeAttribute("data-photo");
  fallback.alt = quizCopy().alt;
  if (fallback.getAttribute("src") !== chantPictureUrl) fallback.src = chantPictureUrl;
  fallback.style.filter = look.blur ? `blur(${look.blur}px)` : "";
  if (frame) frame.classList.remove("is-loading");
  const status = frame?.querySelector("[data-status]");
  if (status) status.textContent = "";
}

function showChantSharp() {
  const canvas = document.querySelector("[data-chant-canvas]");
  const fallback = document.querySelector("[data-chant-fallback]");
  const frame = document.querySelector("[data-chant-frame]");
  const label = document.querySelector("[data-chant-stage]");
  if (canvas) {
    canvas.hidden = true;
    canvas.style.filter = "";
  }
  if (!fallback) return;
  if (!chantPictureUrl) {
    fallback.hidden = false;
    fallback.alt = "Image indisponible";
    fallback.src = PLACEHOLDER;
    fallback.removeAttribute("data-photo");
    return;
  }
  fallback.hidden = false;
  fallback.style.filter = "";
  fallback.alt = state.revealed ? currentQuestion()?.nom_commun || "Photo nette" : "Photo nette";
  if (fallback.getAttribute("src") !== chantPictureUrl) fallback.src = chantPictureUrl;
  fallback.setAttribute("data-photo", "true");
  if (frame) frame.classList.remove("is-loading");
  const status = frame?.querySelector("[data-status]");
  if (status) status.textContent = "";
  if (label) label.textContent = state.revealed ? "" : "Photo nette";
}

function revealChantStep() {
  if (screen !== "quiz" || state.revealed || state.mode !== "chant") return;
  const question = currentQuestion();
  const next = Math.min(CHANT_LOOKS.length - 1, (question.chantStage || 0) + 1);
  question.chantStage = next;
  paintChantPixels(next);
  const button = document.querySelector("[data-chant-step]");
  if (!button) return;
  if (next >= CHANT_LOOKS.length - 1) button.remove();
  else button.textContent = "Éclaircir";
}

function finishChantReveal() {
  const audio = document.querySelector("[data-chant-audio]");
  if (audio) audio.pause();
  document.querySelector("[data-chant-step]")?.remove();
  const play = document.querySelector("[data-chant-play]");
  if (play) play.disabled = true;
  const question = currentQuestion();
  if (question) question.chantStage = CHANT_LOOKS.length - 1;
  if (chantPicture || chantPictureUrl) showChantSharp();
}

function toggleChant() {
  const audio = document.querySelector("[data-chant-audio]");
  const button = document.querySelector("[data-chant-play]");
  if (!audio?.src || audio.disabled) return;
  applyChantVolume();
  if (audio.paused) {
    audio.play().then(() => {
      if (button) button.textContent = "Pause";
    }).catch(() => {});
    return;
  }
  audio.pause();
  if (button) button.textContent = "Écouter";
}

function onChantVolume(event) {
  const level = Number(event.currentTarget.value) / 100;
  saveVolume(level);
  applyChantVolume();
}

async function loadChant(question, position) {
  const still = () => screen === "quiz" && state.mode === "chant" && state.index + 1 === position;
  chantPicture = null;
  chantPictureUrl = "";
  chantPictureFailed = false;
  let audioUrls = [];
  let imageResult = { urls: [] };
  let resolved = true;
  try {
    [audioUrls, imageResult] = await Promise.all([
      getSpeciesAudio(question.nom_scientifique),
      getSpeciesImages(imageSearchName(question), imageOptionsForQuestion(question)),
    ]);
  } catch {
    resolved = false;
    audioUrls = [];
    imageResult = { urls: [] };
  }
  if (!still() || currentQuestion() !== question) return;
  if (resolved && !(imageResult.urls || []).length && replaceCurrentEntry(question)) return;
  if ((imageResult.urls || []).length) entrySpares.found();

  const audioUrl = pickRandomImage(audioUrls);
  const imageUrl = pickRandomImage(imageResult.urls || [], imageResult.items || []);
  const audio = document.querySelector("[data-chant-audio]");
  const play = document.querySelector("[data-chant-play]");
  const volumeWrap = document.querySelector("[data-volume-wrap]");
  const missing = document.querySelector("[data-chant-missing]");
  const credit = document.querySelector("[data-credit]");
  if (audioUrl && audio) {
    audio.src = audioUrl;
    applyChantVolume();
    if (play) play.disabled = false;
    if (volumeWrap) volumeWrap.hidden = false;
    if (credit) credit.textContent = "Chant : Wikimedia Commons";
  } else if (missing) {
    missing.hidden = false;
    if (play) play.hidden = true;
    if (volumeWrap) volumeWrap.hidden = true;
  }

  const upcoming = state.questions[position];
  if (upcoming) preloadSpeciesAudio([upcoming.nom_scientifique]);

  if (!imageUrl) {
    const status = document.querySelector("[data-chant-frame] [data-status]");
    if (status) status.textContent = "Image indisponible. Tu peux répondre quand même.";
    const frame = document.querySelector("[data-chant-frame]");
    if (frame) frame.classList.remove("is-loading");
    return;
  }
  chantPictureUrl = imageUrl;
  try {
    chantPicture = await loadCrossOriginImage(imageUrl);
    chantPictureFailed = false;
  } catch {
    chantPicture = null;
    chantPictureFailed = true;
  }
  if (!still()) return;
  if ((question.chantStage || 0) > 0) paintChantPixels(question.chantStage);
}

function mountChantQuiz() {
  const question = currentQuestion();
  const total = state.questions.length;
  const position = state.index + 1;
  question.chantStage = 0;
  chantPicture = null;
  chantPictureUrl = "";
  chantPictureFailed = false;
  applyPlaySeo(position, total);
  renderTop({
    kicker: quizKicker(),
    title: `Question ${position} sur ${total}`,
    score: state.score,
    onBack: backToMenu,
  });

  const audio = h("audio", { "data-chant-audio": "true", preload: "none" });
  audio.addEventListener("ended", () => {
    const button = document.querySelector("[data-chant-play]");
    if (button) button.textContent = "Écouter";
  });

  const frame = h(
    "div",
    { class: "frame is-loading", "data-frame": "true", "data-chant-frame": "true" },
    h("canvas", { "data-chant-canvas": "true", width: "960", height: "720", hidden: true }),
    h("img", {
      "data-chant-fallback": "true",
      "data-species": question.nom_scientifique,
      alt: quizCopy().alt,
      hidden: true,
      decoding: "async",
    }),
    h("p", { class: "frame-status", "data-status": "true", text: "Écoute le chant, puis demande la photo." }),
  );

  show(
    view,
    progressBar(position, total),
    h(
      "div",
      { class: "chant-player" },
      audio,
      h("button", {
        class: "btn",
        type: "button",
        text: "Écouter",
        disabled: true,
        "data-chant-play": "true",
        onClick: toggleChant,
      }),
      h(
        "label",
        { class: "volume", "data-volume-wrap": "true", hidden: true },
        h("span", { text: "Volume" }),
        Object.assign(
          h("input", {
            type: "range",
            min: "0",
            max: "100",
            "aria-label": "Volume",
            onInput: onChantVolume,
          }),
          { value: String(Math.round(loadVolume() * 100)) },
        ),
      ),
    ),
    h("p", {
      class: "note",
      "data-chant-missing": "true",
      hidden: true,
      text: "Pas de chant trouvé pour cette espèce.",
    }),
    frame,
    h("p", { class: "chant-stage-label", "data-chant-stage": "true" }),
    h("p", { class: "credit", "data-credit": "true", text: quizCopy().creditCommons }),
    h(
      "div",
      { class: "options", role: "group", "aria-label": "Réponses" },
      ...optionButtons(question.options, choose),
    ),
    h("div", { "data-feedback": "true" }),
    h(
      "div",
      { class: "quiz-actions", "data-actions": "true" },
      h("button", {
        class: "btn secondary",
        type: "button",
        text: "Voir la photo",
        "data-chant-step": "true",
        onClick: revealChantStep,
      }),
    ),
    h("p", { class: "sr-only", "data-live": "true", "aria-live": "polite" }),
  );

  loadChant(question, position);
}

function mountClassicQuiz() {
  const question = currentQuestion();
  const total = state.questions.length;
  const position = state.index + 1;
  const showPhoto = state.mode !== "description";
  applyPlaySeo(position, total);
  renderTop({
    kicker: quizKicker(),
    title: `Question ${position} sur ${total}`,
    score: state.isValidationTest ? undefined : state.score,
    onBack: backToMenu,
  });

  const frame = showPhoto
    ? photoFrame()
    : h("p", {
        class: "description-card",
        text: descriptionModeText(question, {
          quizId: state.category?.id || "",
          countryDescriptions,
        }),
      });

  const actions = h("div", { class: "quiz-actions", "data-actions": "true" });
  if (!state.isValidationTest && showPhoto) {
    actions.append(
      h("button", {
        class: "btn secondary",
        type: "button",
        text: "Passer",
        hidden: true,
        "data-pass": "true",
        onClick: skipQuestion,
      }),
    );
  }
  if (!state.isValidationTest && !state.isDaily) {
    actions.append(
      h("button", {
        class: "btn secondary",
        type: "button",
        text: "Indice",
        "data-hint-btn": "true",
        onClick: showHint,
      }),
    );
  }
  if (!state.isValidationTest && state.difficulty === "melange" && !state.isDaily && !state.revealed) {
    actions.append(
      h("button", {
        class: "btn secondary",
        type: "button",
        text: "Arrêter",
        title: "Sauvegarde le score actuel et termine la partie",
        onClick: stopMelangeQuiz,
      }),
    );
  }

  const answer =
    state.mode === "texte"
      ? h(
          "div",
          { class: "answer-field" },
          h(
            "label",
            { class: "field-label", text: quizCopy().nameField },
            h("input", {
              type: "text",
              "data-answer-input": "true",
              autocomplete: "off",
              "aria-label": quizCopy().nameField,
              onInput: (event) => renderSuggestions(event.currentTarget.value),
              onKeydown: (event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                submitText(event.currentTarget.value);
              },
            }),
          ),
          h("div", { class: "suggestions", "data-suggestions": "true", hidden: true }),
        )
      : h(
          "div",
          { class: "options", role: "group", "aria-label": "Réponses" },
          ...optionButtons(question.options, choose),
        );

  show(
    view,
    progressBar(position, total),
    state.isValidationTest
      ? h("p", { class: "note", text: "Examen blanc : pas d’indice, correction à la fin." })
      : null,
    !state.isValidationTest && state.difficulty === "melange"
      ? h("p", { class: "pill", text: LEVEL_LABEL[question.difficulte] || question.difficulte })
      : null,
    frame,
    showPhoto ? h("p", { class: "credit", "data-credit": "true" }) : null,
    h("p", { class: "hint", "data-hint": "true", hidden: true }),
    answer,
    h("div", { "data-feedback": "true" }),
    actions,
    h("p", { class: "sr-only", "data-live": "true", "aria-live": "polite" }),
  );

  if (showPhoto) {
    preloadQuizQuestions(state.questions, question);
    void loadPhoto(question, position);
  }
  if (state.mode === "texte") document.querySelector("[data-answer-input]")?.focus();
}

function mountSortQuiz() {
  const copy = quizCopy();
  const title = copy.modes.groupes?.label || "Ranger par groupe";
  const catName = state.category ? quizTitle(state.category) : "Quiz";
  setPageSeo({
    title: `${title} — ${catName} — QuiQuiz`,
    description: categorySeo().description,
  });
  renderTop({
    kicker: quizKicker(),
    title,
    score: state.score,
    onBack: backToMenu,
  });

  const sortCard = (question) => {
    const frame = photoFrame();
    const card = h(
      "article",
      { class: "sort-card", "data-sort": question.sortKey || question.id },
      frame,
      h(
        "div",
        {
          class: "chips",
          role: "group",
          "aria-label": `${copy.groupWord[0].toUpperCase()}${copy.groupWord.slice(1)} de cette ${copy.media}`,
        },
        state.selectedGroups.map((groupId) =>
          h("button", {
            class: "chip",
            type: "button",
            text: groupLabel(groupId),
            "data-group": groupId,
            onClick: () => pickSortGroup(question.sortKey || question.id, groupId),
          }),
        ),
      ),
    );
    fillSpeciesFrame(
      frame,
      imageSearchName(question),
      () => screen === "quiz" && frame.isConnected,
      undefined,
      imageOptionsForQuestion(question),
      () => {
        const index = state.questions.indexOf(question);
        const outcome = replaceEntryWithoutPhoto(question);
        if (!outcome) return false;
        if (!state.questions.length) {
          state.notice = "Aucune photo disponible pour ce niveau. Choisis un autre niveau, ou réessaie.";
          setScreen("levels");
          return true;
        }
        if (outcome === "swapped") card.replaceWith(sortCard(state.questions[index]));
        else card.remove();
        const validate = document.querySelector("[data-validate]");
        if (validate) validate.disabled = state.questions.some((item) => !item.chosenGroup);
        return true;
      },
    );
    return card;
  };
  const cards = state.questions.map(sortCard);

  const actions = h(
    "div",
    { class: "quiz-actions", "data-actions": "true" },
    h("button", {
      class: "btn",
      type: "button",
      text: "Valider",
      disabled: true,
      "data-validate": "true",
      onClick: validateSort,
    }),
  );

  show(
    view,
    h("p", { class: "lede", text: copy.sortLede }),
    h("div", { class: "sort-grid" }, cards),
    h("p", { class: "credit", text: copy.creditList }),
    actions,
  );
}

function mountPairQuiz() {
  const question = currentQuestion();
  const total = state.questions.length;
  const position = state.index + 1;
  applyPlaySeo(position, total);
  renderTop({
    kicker: quizKicker(),
    title: `Question ${position} sur ${total}`,
    score: state.score,
    onBack: backToMenu,
  });

  const left = photoFrame();
  const right = photoFrame();
  show(
    view,
    progressBar(position, total),
    h("p", { class: "lede", text: quizCopy().sameItemPrompt }),
    h("div", { class: "pair" }, left, right),
    h("p", { class: "credit", text: quizCopy().creditList }),
    h(
      "div",
      { class: "pair-actions", role: "group", "aria-label": quizCopy().pairAria },
      h("button", {
        class: "option",
        type: "button",
        text: "Oui",
        "data-pair": "oui",
        onClick: () => choosePair("oui"),
      }),
      h("button", {
        class: "option",
        type: "button",
        text: "Non",
        "data-pair": "non",
        onClick: () => choosePair("non"),
      }),
    ),
    h("div", { "data-feedback": "true" }),
    h("div", { class: "quiz-actions", "data-actions": "true" }),
    h("p", { class: "sr-only", "data-live": "true", "aria-live": "polite" }),
  );

  const still = () => screen === "quiz" && state.index + 1 === position;
  fillKnownFrame(left, question.left.url, still, question.left.nom_scientifique, spareFor(question.left, [question.right]));
  fillKnownFrame(right, question.right.url, still, question.right.nom_scientifique, spareFor(question.right, [question.left]));
}

function paintPairReveal(answer, correct) {
  const question = currentQuestion();
  for (const button of document.querySelectorAll("[data-pair]")) {
    button.disabled = true;
    const expected = question.same ? "oui" : "non";
    if (button.dataset.pair === expected) {
      button.classList.add("is-correct", "is-pop");
      button.append(h("small", { text: "Bonne réponse" }));
    } else if (button.dataset.pair === answer) {
      button.classList.add("is-wrong", "is-shake");
      button.append(h("small", { text: "Ton choix" }));
    }
  }

  const mediaPlural =
    quizCopy().media === "carte" ? "cartes" : quizCopy().media === "drapeau" ? "drapeaux" : "photos";
  const detail = question.same
    ? `Les deux ${mediaPlural} montrent ${question.left.nom_commun}.`
    : `À gauche : ${question.left.nom_commun}. À droite : ${question.right.nom_commun}.`;
  const feedback = document.querySelector("[data-feedback]");
  if (!feedback) return;
  feedback.className = correct ? "feedback is-correct" : "feedback is-wrong";
  const latinLine = question.same
    ? latinWithWiki(question.left.nom_commun, question.left.nom_scientifique)
    : h(
        "p",
        { class: "latin" },
        h("span", { class: "latin-name", text: question.left.nom_scientifique }),
        h("span", { class: "latin-sep", text: " · " }),
        wikipediaLink(question.left.nom_commun, question.left.nom_scientifique),
        h("br"),
        h("span", { class: "latin-name", text: question.right.nom_scientifique }),
        h("span", { class: "latin-sep", text: " · " }),
        wikipediaLink(question.right.nom_commun, question.right.nom_scientifique),
      );
  feedback.replaceChildren(
    ...[
      feedbackHead(correct),
      h("p", { text: detail }),
      latinLine,
      !correct
        ? ficheLinkButton(question.same ? question.left : question.left, "Voir la fiche (gauche)")
        : null,
      !correct && !question.same ? ficheLinkButton(question.right, "Voir la fiche (droite)") : null,
    ].filter((node) => node instanceof Node),
  );

  const frames = document.querySelectorAll(".pair [data-frame]");
  const leftPhoto = frames[0]?.querySelector("[data-photo]");
  const rightPhoto = frames[1]?.querySelector("[data-photo]");
  if (leftPhoto) leftPhoto.alt = question.left.nom_commun;
  if (rightPhoto) rightPhoto.alt = question.right.nom_commun;
  const rightBird = question.same ? question.left : question.right;
  if (correct) {
    confirmImageIfGood(leftPhoto, imageSearchName(question.left), question.left.nom_commun);
    confirmImageIfGood(rightPhoto, imageSearchName(rightBird), rightBird.nom_commun);
  }
  attachImageSearch(frames[0], question.left.nom_commun, question.left.nom_scientifique);
  attachImageSearch(frames[1], rightBird.nom_commun, rightBird.nom_scientifique);

  const score = document.querySelector("[data-score]");
  if (score) score.textContent = String(state.score);
  const live = document.querySelector("[data-live]");
  if (live) live.textContent = detail;

  const last = state.index + 1 >= state.questions.length;
  document.querySelector("[data-actions]")?.replaceChildren(
    h("button", {
      class: "btn",
      type: "button",
      text: last ? "Voir le résultat" : "Question suivante",
      onClick: goNext,
    }),
  );
}

function pairMediaWord() {
  return quizCopy().media === "carte" ? "cartes" : "photos";
}

function pairQuestion(same, left, leftUrl, right, rightUrl) {
  const sameName = left.nom_commun === right.nom_commun;
  return {
    same,
    left: { nom_commun: left.nom_commun, nom_scientifique: left.nom_scientifique, url: leftUrl, urls: left.urls || [] },
    right: { nom_commun: right.nom_commun, nom_scientifique: right.nom_scientifique, url: rightUrl, urls: right.urls || [] },
    nom_commun: sameName ? left.nom_commun : `${left.nom_commun} / ${right.nom_commun}`,
    nom_scientifique: sameName
      ? left.nom_scientifique
      : `${left.nom_scientifique} · ${right.nom_scientifique}`,
    explication: sameName
      ? `Les deux ${pairMediaWord()} montrent ${left.nom_commun}.`
      : `À gauche ${left.nom_commun}, à droite ${right.nom_commun}.`,
  };
}

function assemblePairs(loaded, total) {
  const yesPool = loaded.filter((item) => item.urls.length >= 2);
  const anyPool = loaded.filter((item) => item.urls.length >= 1);
  const canYes = yesPool.length > 0;
  const canNo = anyPool.length >= 2;
  if (!canYes && !canNo) return [];

  let yesCount = 0;
  let noCount = 0;
  if (canYes && canNo) {
    yesCount = Math.floor(total / 2);
    noCount = total - yesCount;
  } else if (canYes) yesCount = total;
  else noCount = total;

  const pairs = [];
  const cursor = new Map();

  const takeYes = (item) => {
    const urls = item.urls;
    const start = cursor.get(item.nom_scientifique) || 0;
    for (let step = 0; step < urls.length; step += 1) {
      const leftUrl = urls[(start + step) % urls.length];
      const rightUrl = urls[(start + step + 1) % urls.length];
      if (leftUrl !== rightUrl) {
        cursor.set(item.nom_scientifique, start + step + 2);
        return [leftUrl, rightUrl];
      }
    }
    return null;
  };

  const takeOne = (item) => {
    const start = cursor.get(item.nom_scientifique) || 0;
    cursor.set(item.nom_scientifique, start + 1);
    return item.urls[start % item.urls.length];
  };

  const yesOrder = shuffle(yesPool);
  for (let index = 0; index < yesCount; index += 1) {
    const item = yesOrder[index % yesOrder.length];
    const photos = takeYes(item);
    if (!photos) continue;
    pairs.push(pairQuestion(true, item, photos[0], item, photos[1]));
  }

  const noOrder = shuffle(anyPool);
  for (let index = 0; pairs.length < yesCount + noCount && noOrder.length >= 2; index += 1) {
    const left = noOrder[index % noOrder.length];
    let right = noOrder[(index + 1) % noOrder.length];
    if (right.nom_scientifique === left.nom_scientifique) {
      right = noOrder[(index + 2) % noOrder.length];
    }
    if (right.nom_scientifique === left.nom_scientifique) break;
    pairs.push(pairQuestion(false, left, takeOne(left), right, takeOne(right)));
  }

  return pairs;
}

async function buildPairs(source, token, spares = null) {
  const loaded = [];
  const tried = [...source];
  for (let index = 0; index < tried.length; index += 1) {
    const question = tried[index];
    let result = { urls: [] };
    try {
      result = await getSpeciesImages(
        imageSearchName(question),
        imageOptionsForQuestion(question)
      );
    } catch {
      result = { urls: [] };
    }
    if (token !== state.prepToken || screen !== "preparing") return;
    const urls = [...new Set(result.urls || [])];
    if (urls.length) {
      loaded.push({ ...question, urls: shuffle(urls) });
      spares?.found();
    } else if (spares?.miss(question)) {
      const spare = spares.take(tried);
      if (spare) tried.push(spare);
    }
  }
  if (token !== state.prepToken || screen !== "preparing") return;

  const pairs = assemblePairs(loaded, source.length);
  if (!pairs.length) {
    state.notice = `${quizCopy().pairFail} Choisis un autre niveau, ou réessaie.`;
    setScreen("levels");
    return;
  }
  state.questions = shuffle(pairs);
  setScreen("quiz");
}

function sexLabel(sex) {
  return sex === "male" ? "mâle" : "femelle";
}

function paintVariantPicks() {
  const question = currentQuestion();
  for (const card of document.querySelectorAll("[data-member]")) {
    const member = question.members[Number(card.dataset.member)];
    for (const chip of card.querySelectorAll("[data-name]")) {
      chip.classList.toggle("is-picked", chip.dataset.name === member?.chosen);
    }
  }
  const validate = document.querySelector("[data-validate]");
  if (validate) validate.disabled = question.members.some((member) => !member.chosen);
}

function pickVariantName(memberIndex, name) {
  if (state.revealed || state.mode !== "variantes") return;
  const question = currentQuestion();
  const member = question.members[memberIndex];
  if (!member) return;
  member.chosen = member.chosen === name ? "" : name;
  paintVariantPicks();
}

function validateVariants() {
  if (screen !== "quiz" || state.revealed || state.mode !== "variantes") return;
  const question = currentQuestion();
  if (question.members.some((member) => !member.chosen)) return;
  state.revealed = true;
  let correctCount = 0;
  for (const [index, member] of question.members.entries()) {
    const correct = member.chosen === member.nom_commun;
    if (correct) correctCount += 1;
    else {
      state.missed.push({
        nom_commun: member.nom_commun,
        nom_scientifique: member.nom_scientifique,
        explication: member.explication,
        given: member.chosen,
      });
    }
    const card = document.querySelector(`[data-member="${index}"]`);
    if (!card) continue;
    for (const chip of card.querySelectorAll("[data-name]")) {
      chip.disabled = true;
      if (chip.dataset.name === member.nom_commun) chip.classList.add("is-correct");
      else if (chip.dataset.name === member.chosen) chip.classList.add("is-wrong");
    }
    const photo = card.querySelector("[data-photo]");
    if (photo) photo.alt = member.nom_commun;
    card.append(
      h("p", { class: "caption", text: member.nom_commun }),
      latinWithWiki(member.nom_commun, member.nom_scientifique),
      imageSearchLink(member.nom_commun, member.nom_scientifique),
    );
  }
  state.score += correctCount;
  const scoreNode = document.querySelector("[data-score]");
  if (scoreNode) scoreNode.textContent = String(state.score);
  const validate = document.querySelector("[data-validate]");
  validate?.remove();
  const last = state.index + 1 >= state.questions.length;
  const live = document.querySelector("[data-live]");
  if (live) {
    live.textContent =
      correctCount === question.members.length
        ? "Toute la série est juste."
        : `${correctCount} photo${correctCount > 1 ? "s" : ""} sur ${question.members.length}.`;
  }
  document.querySelector("[data-actions]")?.append(
    h("button", {
      class: "btn",
      type: "button",
      text: last ? "Voir le résultat" : "Série suivante",
      onClick: goNext,
    }),
  );
}

function mountVariantQuiz() {
  const question = currentQuestion();
  const total = state.questions.length;
  const position = state.index + 1;
  const catName = state.category ? quizTitle(state.category) : "Quiz";
  setPageSeo({
    title: `Série ${position} sur ${total} — ${catName} — QuiQuiz`,
    description: categorySeo().description,
  });
  renderTop({
    kicker: quizKicker(),
    title: `Série ${position} sur ${total}`,
    score: state.score,
    onBack: backToMenu,
  });

  const names = question.names;
  const cards = question.members.map((member, index) => {
    const frame = photoFrame();
    const card = h(
      "article",
      { class: "sort-card", "data-member": String(index) },
      frame,
      h(
        "div",
        { class: "chips", role: "group", "aria-label": "Nom de cette photo" },
        names.map((name) =>
          h("button", {
            class: "chip",
            type: "button",
            text: name,
            "data-name": name,
            onClick: () => pickVariantName(index, name),
          }),
        ),
      ),
    );
    fillKnownFrame(
      frame,
      member.url,
      () => screen === "quiz" && state.index + 1 === position && frame.isConnected,
      member.nom_scientifique,
      spareFor(member, question.members.filter((other) => other !== member)),
    );
    return card;
  });

  show(
    view,
    progressBar(position, total),
    h("p", { class: "lede", text: "Deux photos tirées au hasard. Le même nom peut revenir deux fois." }),
    h("div", { class: "match-grid" }, cards),
    h("p", { class: "credit", text: quizCopy().creditList }),
    h(
      "div",
      { class: "quiz-actions", "data-actions": "true" },
      h("button", {
        class: "btn",
        type: "button",
        text: "Valider",
        disabled: true,
        "data-validate": "true",
        onClick: validateVariants,
      }),
    ),
    h("p", { class: "sr-only", "data-live": "true", "aria-live": "polite" }),
  );
}

function sexSentence(leftSex, rightSex) {
  if (leftSex === rightSex) {
    return leftSex === "male"
      ? "Les deux photos montrent un mâle."
      : "Les deux photos montrent une femelle.";
  }
  return leftSex === "male"
    ? "La première photo est un mâle, la seconde une femelle."
    : "La première photo est une femelle, la seconde un mâle.";
}

function paintSexPicks() {
  const question = currentQuestion();
  for (const column of document.querySelectorAll("[data-side]")) {
    const chosen = column.dataset.side === "left" ? question.leftChoice : question.rightChoice;
    for (const chip of column.querySelectorAll("[data-sex]")) {
      chip.classList.toggle("is-picked", chip.dataset.sex === chosen);
    }
  }
  const validate = document.querySelector("[data-validate]");
  if (validate) validate.disabled = !question.leftChoice || !question.rightChoice;
}

function pickSex(side, sex) {
  if (screen !== "quiz" || state.revealed || state.mode !== "sexes") return;
  const question = currentQuestion();
  const key = side === "left" ? "leftChoice" : "rightChoice";
  question[key] = question[key] === sex ? "" : sex;
  paintSexPicks();
}

function validateSex() {
  if (screen !== "quiz" || state.revealed || state.mode !== "sexes") return;
  const question = currentQuestion();
  if (!question.leftChoice || !question.rightChoice) return;
  state.revealed = true;
  const sides = [
    ["left", question.leftChoice, question.left.sex],
    ["right", question.rightChoice, question.right.sex],
  ];
  let correctCount = 0;
  for (const [, chosen, actual] of sides) {
    if (chosen === actual) correctCount += 1;
  }
  state.score += correctCount;
  if (correctCount < sides.length) {
    state.missed.push({
      nom_commun: question.nom_commun,
      nom_scientifique: question.nom_scientifique,
      explication: question.explication,
      given: `Première photo : ${sexLabel(question.leftChoice)}. Seconde : ${sexLabel(question.rightChoice)}.`,
    });
  }
  paintSexReveal(correctCount === sides.length, correctCount);
}

function paintSexReveal(correct, correctCount) {
  const question = currentQuestion();
  for (const column of document.querySelectorAll("[data-side]")) {
    const side = column.dataset.side;
    const actual = question[side].sex;
    const chosen = side === "left" ? question.leftChoice : question.rightChoice;
    for (const chip of column.querySelectorAll("[data-sex]")) {
      chip.disabled = true;
      if (chip.dataset.sex === actual) chip.classList.add("is-correct");
      else if (chip.dataset.sex === chosen && chosen !== actual) chip.classList.add("is-wrong");
    }
    const photo = column.querySelector("[data-photo]");
    const label = `${question.nom_commun}, ${sexLabel(actual)}`;
    if (photo) photo.alt = label;
    column.append(imageSearchLink(`${question.nom_commun} ${sexLabel(actual)}`, question.nom_scientifique));
  }

  const feedback = document.querySelector("[data-feedback]");
  feedback.className = correct ? "feedback is-correct" : "feedback is-wrong";
  feedback.replaceChildren(
    ...[
      feedbackHead(correct),
      h("p", { text: question.explication }),
      latinWithWiki(question.nom_commun, question.nom_scientifique),
      !correct ? ficheLinkButton(question) : null,
    ].filter((node) => node instanceof Node),
  );
  const score = document.querySelector("[data-score]");
  if (score) score.textContent = String(state.score);
  const live = document.querySelector("[data-live]");
  if (live) {
    live.textContent = correct
      ? "Les deux photos sont justes."
      : `${correctCount} photo${correctCount > 1 ? "s" : ""} sur 2.`;
  }
  document.querySelector("[data-validate]")?.remove();
  const last = state.index + 1 >= state.questions.length;
  document.querySelector("[data-actions]")?.append(
    h("button", {
      class: "btn",
      type: "button",
      text: last ? "Voir le résultat" : "Question suivante",
      onClick: goNext,
    }),
  );
}

function sexColumn(side, bird, position) {
  const frame = photoFrame();
  const column = h(
    "figure",
    { class: "sex-col", "data-side": side },
    frame,
    h(
      "div",
      { class: "chips", role: "group", "aria-label": "Sexe de cette photo" },
      h("button", {
        class: "chip",
        type: "button",
        text: "Mâle",
        "data-sex": "male",
        onClick: () => pickSex(side, "male"),
      }),
      h("button", {
        class: "chip",
        type: "button",
        text: "Femelle",
        "data-sex": "female",
        onClick: () => pickSex(side, "female"),
      }),
    ),
  );
  fillKnownFrame(
    frame,
    bird.url,
    () => screen === "quiz" && state.index + 1 === position && frame.isConnected,
    currentQuestion().nom_scientifique,
    spareFor(bird, [currentQuestion()[side === "left" ? "right" : "left"]]),
  );
  return column;
}

function mountSexQuiz() {
  const question = currentQuestion();
  const total = state.questions.length;
  const position = state.index + 1;
  applyPlaySeo(position, total);
  renderTop({
    kicker: quizKicker(),
    title: `Question ${position} sur ${total}`,
    score: state.score,
    onBack: backToMenu,
  });
  show(
    view,
    progressBar(position, total),
    h("p", { class: "lede", text: "Indique le sexe de chaque photo. Les deux peuvent être des mâles, ou des femelles." }),
    h("p", { class: "species-title", text: question.nom_commun }),
    h("div", { class: "pair" }, sexColumn("left", question.left, position), sexColumn("right", question.right, position)),
    h("p", { class: "credit", text: quizCopy().creditList }),
    h("div", { "data-feedback": "true" }),
    h(
      "div",
      { class: "quiz-actions", "data-actions": "true" },
      h("button", {
        class: "btn",
        type: "button",
        text: "Valider",
        disabled: true,
        "data-validate": "true",
        onClick: validateSex,
      }),
    ),
    h("p", { class: "sr-only", "data-live": "true", "aria-live": "polite" }),
  );
}

function drawSpeciesPhoto(ready, avoidUrl) {
  const candidates = [];
  for (const species of ready) {
    const urls = species.urls.filter((url) => url !== avoidUrl);
    if (urls.length) candidates.push({ species, urls });
  }
  if (!candidates.length) return null;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    nom_commun: chosen.species.nom_commun,
    nom_scientifique: chosen.species.nom_scientifique,
    explication: chosen.species.explication,
    url: chosen.urls[Math.floor(Math.random() * chosen.urls.length)],
    urls: chosen.species.urls,
    chosen: "",
  };
}

function drawSexPhoto(photos, avoidUrl) {
  const first = Math.random() < 0.5 ? "male" : "female";
  const order = first === "male" ? ["male", "female"] : ["female", "male"];
  for (const sex of order) {
    const urls = (photos[sex] || []).filter((url) => url && url !== avoidUrl);
    if (!urls.length) continue;
    return { sex, url: urls[Math.floor(Math.random() * urls.length)], urls: photos[sex] };
  }
  return null;
}

async function buildVariants(rounds, token, spareRounds = []) {
  const questions = [];
  for (const members of [...shuffle(rounds), ...spareRounds]) {
    if (questions.length >= rounds.length) break;
    const status = document.querySelector(".frame-status");
    if (status) status.textContent = `Série ${questions.length + 1}…`;
    const ready = [];
    for (const member of members) {
      let result = { urls: [] };
      try {
        result = await getSpeciesImages(
          imageSearchName(member),
          imageOptionsForQuestion(member)
        );
      } catch {
        result = { urls: [] };
      }
      if (token !== state.prepToken || screen !== "preparing") return;
      const urls = [...new Set(result.urls || [])];
      if (urls.length) ready.push({ ...member, urls });
    }
    if (ready.length < 2) continue;
    const left = drawSpeciesPhoto(ready, null);
    const right = drawSpeciesPhoto(ready, left?.url);
    if (!left || !right) continue;
    questions.push({
      members: [left, right],
      names: shuffle(ready.map((member) => member.nom_commun)),
    });
  }
  if (token !== state.prepToken || screen !== "preparing") return;
  if (!questions.length) {
    state.notice = "Pas assez de photos pour ces espèces proches. Choisis un autre niveau, ou réessaie.";
    setScreen("levels");
    return;
  }
  state.questions = questions;
  state.pointTotal = questions.reduce((sum, question) => sum + question.members.length, 0);
  setScreen("quiz");
}

async function buildSexes(candidates, token, spareBirds = []) {
  const questions = [];
  for (const bird of [...shuffle(candidates), ...spareBirds]) {
    if (questions.length >= candidates.length) break;
    const status = document.querySelector(".frame-status");
    if (status) status.textContent = `${bird.nom_commun}…`;
    let photos = { male: [], female: [] };
    try {
      photos = await getSexImages(bird.nom_scientifique);
    } catch {
      photos = { male: [], female: [] };
    }
    if (token !== state.prepToken || screen !== "preparing") return;
    const maleUrls = [...new Set(photos.male || [])];
    const femaleUrls = [...new Set(photos.female || [])];
    if (!maleUrls.length || !femaleUrls.length) continue;
    const left = drawSexPhoto({ male: maleUrls, female: femaleUrls }, null);
    const right = drawSexPhoto({ male: maleUrls, female: femaleUrls }, left?.url);
    if (!left || !right) continue;
    questions.push({
      nom_commun: bird.nom_commun,
      nom_scientifique: bird.nom_scientifique,
      explication: `${sexSentence(left.sex, right.sex)} ${bird.explication || ""}`.trim(),
      left,
      right,
      leftChoice: "",
      rightChoice: "",
    });
  }
  if (token !== state.prepToken || screen !== "preparing") return;
  if (!questions.length) {
    state.notice = "Pas de couple mâle et femelle trouvé pour ce niveau. Choisis un autre niveau, ou réessaie.";
    setScreen("levels");
    return;
  }
  state.questions = questions;
  state.pointTotal = questions.length * 2;
  setScreen("quiz");
}


function mountPreparing() {
  const copy = quizCopy();
  const catName = state.category ? quizTitle(state.category) : "Quiz";
  setPageSeo({
    title: `Préparation — ${catName} — QuiQuiz`,
    description: categorySeo().description,
  });
  renderTop({
    kicker: quizKicker(),
    title: copy.preparingTitle,
    onBack: backToMenu,
  });
  const lines =
    state.mode === "variantes"
      ? ["Deux photos tirées au hasard parmi des espèces proches.", "Chargement des photos des espèces proches…"]
      : state.mode === "sexes"
        ? ["Deux photos tirées au hasard. Les deux peuvent montrer le même sexe.", "Recherche des photos de mâle et de femelle…"]
        : [copy.preparingPair, copy.preparingDefault];
  const frame = h(
    "div",
    { class: "frame is-loading" },
    h("div", { class: "spinner" }),
    h("p", { class: "frame-status", text: lines[1] }),
  );
  view.replaceChildren(
    h(
      "div",
      { class: "prep-hero" },
      mascotImg(MASCOT.investigator, "prep-mascot", "96"),
      h("p", { class: "lede", text: lines[0] }),
    ),
    frame,
  );
}

function fillFlagFrame(frame, question, stillHere, onReady) {
  const img = frame.querySelector("[data-photo]");
  const spinner = frame.querySelector("[data-spinner]");
  const status = frame.querySelector("[data-status]");
  if (!img) return;
  const urls = flagUrlsForQuestion(question);
  const name = imageSearchName(question);
  const iso = String(question?.iso2 || "")
    .trim()
    .toLowerCase();
  img.dataset.species = name;
  let cursor = 0;
  let cancelAttempt = null;

  const fail = () => {
    if (!stillHere()) return;
    cancelAttempt?.();
    img.dataset.final = "1";
    img.alt = "Image indisponible";
    img.src = PLACEHOLDER;
    if (spinner) spinner.hidden = true;
    frame.classList.remove("is-loading");
    if (status) status.textContent = "Image indisponible.";
    onReady?.({ failed: true, source: "none" });
  };

  const sourceForUrl = (url) => {
    if (String(url).includes("commons.wikimedia.org") || String(url).includes("upload.wikimedia.org")) {
      return "commons";
    }
    if (String(url).includes("flagcdn.com")) return "flagcdn";
    if (String(url).startsWith("/api/flag/")) return "flagcdn";
    return "flagcdn";
  };

  const tryNext = () => {
    if (!stillHere()) return;
    cancelAttempt?.();
    if (cursor >= urls.length) {
      fail();
      return;
    }
    const url = urls[cursor];
    cursor += 1;
    img.alt = quizCopy().alt;
    img.dataset.photoTitle = iso ? `Flag:${iso}` : `Flag:${name}`;
    img.dataset.sourceUrl = url;
    img.dataset.final = "";
    frame.classList.add("is-loading");
    if (spinner) spinner.hidden = false;
    cancelAttempt = bindImageAttempt(img, {
      onLoad: () => {
        if (!stillHere()) return;
        if (img.naturalWidth === 0) {
          tryNext();
          return;
        }
        if (spinner) spinner.hidden = true;
        frame.classList.remove("is-loading");
        if (status) status.textContent = "";
        const source = sourceForUrl(url);
        const credit = document.querySelector("[data-credit]");
        if (credit) {
          credit.textContent =
            source === "commons"
              ? "Drapeau : Wikimedia Commons"
              : quizCopy().creditCommons || "Drapeau : flagcdn.com";
        }
        attachPlayerMediaTools(frame, img, name, () => tryNext());
        onReady?.({ failed: false, source });
      },
      onFail: () => tryNext(),
    });
    img.src = url;
  };

  if (!urls.length) {
    fail();
    return;
  }
  tryNext();
}

async function loadPhoto(question, position) {
  const frame = document.querySelector("[data-frame]");
  if (!frame) return;
  const stillHere = () => screen === "quiz" && state.index + 1 === position && frame.isConnected;
  const onReady = ({ failed, source }) => {
    if (!stillHere()) return;
    const credit = document.querySelector("[data-credit]");
    const status = frame.querySelector("[data-status]");
    if (failed) {
      if (status) {
        status.textContent = "Image indisponible. Tu peux répondre quand même, ou passer.";
      }
      const pass = document.querySelector("[data-pass]");
      if (pass && !state.revealed) pass.hidden = false;
      return;
    }
    if (credit) {
      const copy = quizCopy();
      const shown = frame.querySelector("[data-photo]");
      const shownUrl = shown?.currentSrc || shown?.src || "";
      if (shownUrl && !shownUrl.includes("placeholder")) {
        updateShownCredit(shownUrl);
      } else {
        credit.textContent = source === "wikipedia" ? copy.creditWiki : copy.creditCommons;
      }
    }
  };

  // QCM / texte drapeaux : URLs drapeau dédiées, jamais le pipeline espèces.
  const opts = imageOptionsForQuestion(question);
  if (opts.kind === "flag" && flagUrlsForQuestion(question).length) {
    fillFlagFrame(frame, question, stillHere, onReady);
    return;
  }

  await fillSpeciesFrame(
    frame,
    imageSearchName(question),
    stillHere,
    onReady,
    opts,
    () => replaceCurrentEntry(question),
  );
}

async function fillSpeciesFrame(frame, scientificName, stillHere, onReady, imageOptions = {}, onMissing = null) {
  // Raccourci drapeau si iso2 fourni (sort / revise / etc.).
  if (imageOptions?.kind === "flag" && imageOptions?.iso2) {
    fillFlagFrame(frame, { nom_scientifique: scientificName, iso2: imageOptions.iso2 }, stillHere, onReady);
    return;
  }

  let result = { urls: [], source: "none" };
  let resolved = true;
  try {
    result = await withTimeout(
      getSpeciesImages(scientificName, imageOptions),
      SPECIES_RESOLVE_TIMEOUT_MS,
      "species-timeout",
    );
  } catch {
    resolved = false;
    result = { urls: [], source: "none" };
  }
  if (!stillHere()) return;
  const img = frame.querySelector("[data-photo]");
  const spinner = frame.querySelector("[data-spinner]");
  const status = frame.querySelector("[data-status]");
  if (!img) return;
  img.dataset.species = scientificName;

  let cancelAttempt = null;
  const showPlaceholder = () => {
    if (!stillHere()) return;
    cancelAttempt?.();
    if (onMissing && resolved && !img.dataset.shown && onMissing()) return;
    img.dataset.final = "1";
    img.alt = "Image indisponible";
    img.src = PLACEHOLDER;
    if (spinner) spinner.hidden = true;
    frame.classList.remove("is-loading");
    if (status) status.textContent = "Image indisponible.";
    onReady?.({ failed: true, source: result.source });
  };

  const validatedUrls = (result.items || [])
    .filter((item) => item?.validated && item.url)
    .map((item) => item.url);
  const urls = shuffle(validatedUrls.length ? validatedUrls : result.urls || []);
  if (!urls.length) {
    showPlaceholder();
    return;
  }

  let cursor = 0;
  const tryNext = () => {
    if (!stillHere()) return;
    cancelAttempt?.();
    if (cursor >= urls.length) {
      showPlaceholder();
      return;
    }
    const url = urls[cursor];
    cursor += 1;
    img.dataset.final = "";
    img.alt = quizCopy().alt;
    frame.classList.add("is-loading");
    if (spinner) spinner.hidden = false;
    cancelAttempt = bindImageAttempt(img, {
      onLoad: () => {
        if (!stillHere() || img.dataset.final === "1") return;
        if (img.naturalWidth === 0) {
          tryNext();
          return;
        }
        if (spinner) spinner.hidden = true;
        frame.classList.remove("is-loading");
        if (status) status.textContent = "";
        img.dataset.shown = "1";
        if (onMissing) entrySpares.found();
        const shownUrl = img.currentSrc || img.src;
        const meta = metaForUrl(shownUrl);
        img.dataset.photoTitle = meta.title || "";
        img.dataset.validated = meta.validated ? "1" : "";
        if (meta.sourceUrl) img.dataset.sourceUrl = meta.sourceUrl;
        else delete img.dataset.sourceUrl;
        attachPlayerMediaTools(frame, img, scientificName, () => {
          // Après les photos validées, le reste du bassin de la même réponse.
          urls.push(...shuffle(replacementPhotos(result.urls || [], urls)));
          tryNext();
        });
        onReady?.({ failed: false, source: result.source });
      },
      onFail: () => {
        if (img.dataset.final === "1") return;
        tryNext();
      },
    });
    img.src = url;
  };

  tryNext();
}

/** Autres photos de la même réponse, sans reprendre celle affichée ou signalée à côté. */
function spareFor(photo, siblings) {
  return {
    urls: photo.urls || [],
    avoid: () => siblings.flatMap((other) => [other?.url, ...(other?.reported || [])]).filter(Boolean),
    onReport: () => {
      photo.reported = [...(photo.reported || []), photo.url];
    },
    onSwap: (url) => {
      photo.url = url;
    },
  };
}

function fillKnownFrame(frame, url, stillHere, scientificName = "", spare = null) {
  const img = frame.querySelector("[data-photo]");
  const spinner = frame.querySelector("[data-spinner]");
  const status = frame.querySelector("[data-status]");
  if (!img) return;
  if (scientificName) img.dataset.species = scientificName;

  let cancelAttempt = null;
  const fail = () => {
    if (!stillHere()) return;
    cancelAttempt?.();
    img.dataset.final = "1";
    img.alt = "Image indisponible";
    img.src = PLACEHOLDER;
    if (spinner) spinner.hidden = true;
    frame.classList.remove("is-loading");
    if (status) status.textContent = "Image indisponible.";
    frame.querySelector("[data-admin-mod]")?.remove();
  };

  const tried = [url];
  const replace = () => {
    if (!stillHere()) return;
    cancelAttempt?.();
    spare?.onReport();
    const [next] = spare ? replacementPhotos(spare.urls, [...tried, ...spare.avoid()]) : [];
    if (!next) {
      fail();
      if (status) status.textContent = quizCopy().mediaSignaled;
      return;
    }
    tried.push(next);
    spare.onSwap(next);
    show(next, replace);
  };

  const show = (src, onError) => {
    img.dataset.final = "";
    frame.classList.add("is-loading");
    if (spinner) spinner.hidden = false;
    cancelAttempt = bindImageAttempt(img, {
      onLoad: () => {
        if (!stillHere() || img.dataset.final === "1") return;
        if (img.naturalWidth === 0) {
          onError();
          return;
        }
        if (spinner) spinner.hidden = true;
        frame.classList.remove("is-loading");
        if (status) status.textContent = "";
        const shownUrl = img.currentSrc || img.src;
        const meta = metaForUrl(shownUrl);
        img.dataset.photoTitle = meta.title || "";
        img.dataset.validated = meta.validated ? "1" : "";
        if (meta.sourceUrl) img.dataset.sourceUrl = meta.sourceUrl;
        else delete img.dataset.sourceUrl;
        attachPlayerMediaTools(frame, img, scientificName || img.dataset.species || "", replace);
      },
      onFail: () => onError(),
    });
    img.src = src;
  };

  img.alt = quizCopy().compareAlt;
  show(url, fail);
}

function mountResults() {
  const total =
    Number.isInteger(state.resultTotal) && state.resultTotal > 0
      ? state.resultTotal
      : scoreTotal();
  const outcome = state.outcome;
  const catName = state.category ? quizTitle(state.category) : "Quiz";
  setPageSeo({
    title: `Résultat — ${catName} — QuiQuiz`,
    description: categorySeo().description,
  });
  renderTop({
    kicker: quizKicker(),
    title: "Résultat",
  });

  const percent = total ? Math.round((state.score / total) * 100) : 0;
  const perfect = total > 0 && state.score === total;
  const mascotPose = resultsMascot(percent, perfect);
  const recordLine = outcome?.improved
    ? "Nouveau record pour ce mode."
    : outcome?.best
      ? `Meilleur score : ${outcome.best.score}/${outcome.best.total}`
      : "";

  const missed = state.missed.length
    ? h(
        "section",
        { class: "missed" },
        h("h2", { text: "À revoir" }),
        state.missed.map((item) =>
          h(
            "article",
            { class: "missed-card" },
            h("h3", { text: item.nom_commun }),
            latinWithWiki(item.nom_commun, item.nom_scientifique),
            h("p", {
              text: item.given ? `Ta réponse : ${item.given}` : "Question passée, sans réponse.",
            }),
            h("p", { text: item.explication }),
            ficheLinkButton(item),
          ),
        ),
      )
    : h("p", {
        class: "lede",
        text:
          state.mode === "groupes"
            ? `Aucune erreur. ${quizCopy().resultsPerfectGroupes}`
            : state.mode === "paire"
              ? "Aucune erreur. Toutes les paires ont été reconnues."
              : state.mode === "variantes"
                ? `Aucune erreur. Chaque ${quizCopy().media} a été reliée au bon nom.`
                : state.mode === "sexes"
                  ? "Aucune erreur. Mâles et femelles ont été reconnus."
                    : `Aucune erreur. ${quizCopy().resultsPerfect}`,
      });

  const dailyDone = state.isDaily;
  const dailyLocal = getGlobalDailyResult();
  const dailyMs = state.dailyStartedAt
    ? dailyElapsedMs()
    : dailyLocal?.totalMs || 0;
  const ranking = dailyDone
    ? h("p", { class: "note", text: "Les photos du défi ne sont pas encore prêtes : ce défi compte pour ta série, sans points ni classement." })
    : null;

  show(
    view,
    h(
      "div",
      { class: "results-hero" },
      mascotImg(mascotPose, "results-mascot", "120"),
      h(
        "div",
        { class: "results-score-wrap" },
        h("p", { class: "score-xl", text: `${state.score}/${total}` }),
        h("p", { class: "percent", text: `${percent} %` }),
        recordLine ? h("p", { class: "record", text: recordLine }) : null,
        validationResultMessage(),
        dailyDone
          ? h("p", {
              class: "record",
              text: `Défi du jour${dailyMs ? ` · ${formatDailyMs(dailyMs)}` : ""} · sans points`,
            })
          : null,
      ),
    ),
    unlockCard(state.resultUnlocks),
    nextLevelOffer(total),
    ranking,
    missed,
    h(
      "div",
      { class: "actions" },
      state.missed.length && !dailyDone
        ? h("button", {
            class: "btn",
            type: "button",
            text: "Rejouer mes erreurs",
            onClick: replayMissed,
          })
        : null,
      !dailyDone
        ? h("button", { class: "btn secondary", type: "button", text: "Recommencer", onClick: restartQuiz })
        : null,
      state.category
        ? h("button", {
            class: "btn secondary",
            type: "button",
            text: "Retour au quiz",
            onClick: () => {
              state.isDaily = false;
              state.dailyStartedAt = 0;
              backToMenu();
            },
          })
        : null,
      h("button", {
        class: "btn secondary",
        type: "button",
        text: "Accueil",
        onClick: () => {
          state.isDaily = false;
          state.dailyStartedAt = 0;
          goHome();
        },
      }),
    ),
  );
}

function nextLevelOffer(total) {
  if (!state.category || state.isDaily || state.lastValidation || state.replayMissed) return null;
  const next = nextDifficulty(state.difficulty, state.score, total);
  if (!next || trainingLevelInfo(next).empty) return null;
  return h(
    "section",
    { class: "qp-card qp-next" },
    h("p", { text: `Bien joué ! Prêt pour le niveau ${LEVEL_LABEL[next]} ?` }),
    h("button", {
      class: "btn",
      type: "button",
      text: `Passer en ${LEVEL_LABEL[next]}`,
      onClick: () => {
        state.trainDifficulty = next;
        saveDifficulty(state.category.id, next);
        void startQuiz(next);
      },
    }),
  );
}

function referenceCategory() {
  return state.category || state.categories[0] || null;
}

function sortedGroupBirds(group) {
  return [...(group.questions || [])].sort((left, right) =>
    left.nom_commun.localeCompare(right.nom_commun, "fr", { sensitivity: "base" }),
  );
}

function similarSpecies(question) {
  const family = VARIANT_FAMILIES.find((names) => names.some((name) => fold(name) === fold(question.nom_commun)));
  if (!family) return [];
  return family
    .map((name) => findSpecies(name))
    .filter((item) => item && fold(item.nom_commun) !== fold(question.nom_commun));
}

function openReference() {
  abandonValidationTestIfNeeded();
  state.prepToken += 1;
  const category = referenceCategory();
  if (!category) return;
  state.category = category;
  state.fiche = null;
  syncImagePolicy();
  updateFooter(category);
  setScreen("reference");
}

function openFiche(question) {
  state.fiche = question;
  state.referenceGroup = question.groupe || "";
  setScreen("fiche");
}

function backToReference() {
  state.fiche = null;
  setScreen("reference");
}

async function loadThumb(img, scientificName, still, imageOptions = {}) {
  let result = { urls: [] };
  try {
    result = await getSpeciesImages(scientificName, imageOptions);
  } catch {
    result = { urls: [] };
  }
  if (!still()) return;
  const url = pickRandomImage(result.urls || [], result.items || []);
  img.hidden = false;
  img.alt = img.alt || "";
  img.src = url || PLACEHOLDER;
  img.addEventListener(
    "error",
    () => {
      if (img.getAttribute("src") !== PLACEHOLDER) img.src = PLACEHOLDER;
    },
    { once: true },
  );
}

function referenceCard(question) {
  const img = h("img", {
    alt: question.nom_commun,
    hidden: true,
    decoding: "async",
    loading: "lazy",
  });
  const card = h(
    "button",
    { class: "ref-card", type: "button", onClick: () => openFiche(question) },
    h("div", { class: "frame ref-thumb" }, img),
    h("strong", { text: question.nom_commun }),
    h("span", { class: "latin", text: question.nom_scientifique }),
  );
  const still = () => screen === "reference" && img.isConnected;
  const imageOptions = imageOptionsForQuestion(question);
  const observe = () => {
    if (!("IntersectionObserver" in window)) {
      loadThumb(img, question.nom_scientifique, still, imageOptions);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        io.disconnect();
        loadThumb(img, question.nom_scientifique, still, imageOptions);
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(card);
  };
  requestAnimationFrame(observe);
  return card;
}

function mountReference() {
  const category = referenceCategory();
  if (!category) {
    setPageSeo({
      title: "Fiches — QuiQuiz",
      description: "Fiches de référence QuiQuiz pour réviser les espèces et entrées des quiz.",
    });
    renderTop({ title: "Fiches" });
    view.replaceChildren(h("p", { class: "lede", text: quizCopy().referenceEmpty }));
    return;
  }
  state.category = category;
  syncImagePolicy();
  updateFooter(category);
  const copy = quizCopy(category);
  setPageSeo({
    title: `Fiches — ${quizTitle(category)} — QuiQuiz`,
    description:
      copy.referenceLede ||
      `Fiches ${quizTitle(category)} : fiches et photos pour réviser sur QuiQuiz.`,
  });
  renderTop({ kicker: "Fiches", title: quizTitle(category) });
  const sections = (category.groupes || []).map((group) => {
    const birds = sortedGroupBirds(group);
    const n = birds.length;
    return h(
      "section",
      { class: "ref-group", id: `groupe-${group.id}` },
      h("h2", { text: group.label }),
      h("p", { class: "meta", text: `${n} ${n > 1 ? copy.units : copy.unit}` }),
      h("div", { class: "ref-grid" }, birds.map((question) => referenceCard(question))),
    );
  });
  show(
    view,
    h("p", { class: "lede", text: copy.referenceLede }),
    ...sections,
  );
  if (state.referenceGroup) {
    const groupId = state.referenceGroup;
    requestAnimationFrame(() => {
      if (screen !== "reference") return;
      document.getElementById(`groupe-${groupId}`)?.scrollIntoView({ block: "start" });
    });
  }
}

function mountFiche() {
  const question = state.fiche;
  if (!question) {
    setScreen("reference");
    return;
  }
  const category = referenceCategory();
  state.category = category;
  syncImagePolicy();
  updateFooter(category);
  const groupName = category?.groupes?.find((group) => group.id === question.groupe)?.label || "";
  const ficheDesc = String(
    question.description ||
      question.explication ||
      `Fiche ${question.nom_commun}${category?.categorie ? ` — ${quizTitle(category)}` : ""} sur QuiQuiz.`,
  ).slice(0, 160);
  setPageSeo({
    title: `${question.nom_commun} — fiche QuiQuiz`,
    description: ficheDesc,
  });
  renderTop({
    kicker: groupName || category?.categorie || "Fiche",
    title: question.nom_commun,
    onBack: backToReference,
    backLabel: "Retour à la liste",
  });

  const gallery = h("div", { class: "ref-gallery", "data-gallery": "true" });
  const similars = similarSpecies(question);
  show(
    view,
    latinWithWiki(question.nom_commun, question.nom_scientifique, "latin fiche-latin"),
    gallery,
    imageSearchLink(question.nom_commun, question.nom_scientifique),
    h("section", { class: "fiche-block" },
      h("h2", { text: "Le reconnaître" }),
      question.description ? h("p", { text: question.description }) : null,
      question.explication ? h("p", { text: question.explication }) : null,
    ),
    similars.length
      ? h(
          "section",
          { class: "fiche-block" },
          h("h2", { text: "Ne pas confondre" }),
          h(
            "div",
            { class: "similar-list" },
            similars.map((item) =>
              h(
                "button",
                { class: "similar-card", type: "button", onClick: () => openFiche(item) },
                h("strong", { text: item.nom_commun }),
                h("span", { class: "latin", text: item.nom_scientifique }),
                item.description ? h("span", { text: item.description }) : null,
              ),
            ),
          ),
        )
      : null,
  );

  const still = () => screen === "fiche" && state.fiche?.nom_scientifique === question.nom_scientifique;
  loadFicheGallery(gallery, question, still);
}

async function loadFicheGallery(gallery, question, still) {
  let result = { urls: [] };
  try {
    result = await getSpeciesImages(
      imageSearchName(question),
      imageOptionsForQuestion(question)
    );
  } catch {
    result = { urls: [] };
  }
  if (!still()) return;
  const urls = [...new Set(result.urls || [])].slice(0, 6);
  if (!urls.length) {
    gallery.replaceChildren(h("p", { class: "meta", text: quizCopy().ficheNoMedia }));
    return;
  }
  gallery.replaceChildren(
    ...urls.map((url) => {
      const meta = metaForUrl(url);
      const frame = h(
        "div",
        { class: "frame" },
        h("img", {
          "data-photo": "true",
          "data-species": question.nom_scientifique,
          "data-photo-title": meta.title || "",
          "data-validated": meta.validated ? "1" : "",
          "data-source-url": meta.sourceUrl || "",
          alt: question.nom_commun,
          decoding: "async",
          src: url,
        }),
      );
      const img = frame.querySelector("img");
      const shot = h("div", { class: "ref-shot" }, frame);
      img.addEventListener(
        "error",
        () => {
          img.src = PLACEHOLDER;
          img.alt = "Image indisponible";
          img.removeAttribute("data-photo");
          frame.querySelector("[data-admin-mod]")?.remove();
        },
        { once: true },
      );
      const wire = () => {
        if (!still()) return;
        attachPlayerMediaTools(frame, img, question.nom_scientifique, () => shot.remove());
      };
      img.addEventListener("load", wire, { once: true });
      if (img.complete && img.naturalWidth) wire();
      return shot;
    }),
  );
}

function mountRevise() {
  useReviewCategory();
  const category = state.category;
  const fromCarnet = state.reviseFromCarnet;
  const back = fromCarnet ? leaveCarnetReview : backToMenu;
  const card = state.reviseQueue[state.reviseIndex];
  setPageSeo({
    title: `Réviser — ${category?.categorie || "Quiz"} — QuiQuiz`,
    description: categorySeo(category).description,
  });
  renderTop({
    kicker: category?.categorie || "Révision",
    title: "Réviser",
    onBack: back,
    backLabel: fromCarnet ? "Mon carnet" : undefined,
  });
  if (!card) {
    show(
      view,
      h("p", { class: "lede", text: "Session de révision terminée." }),
      h("button", { class: "btn", type: "button", text: fromCarnet ? "Retour au carnet" : "Retour aux niveaux", onClick: back }),
    );
    return;
  }

  const frame = photoFrame();
  const answer = h("div", { class: "revise-answer", hidden: !state.reviseRevealed },
    h("h2", { text: card.commonName }),
    h("p", { class: "latin", text: card.scientificName }),
  );
  const actions = state.reviseRevealed
    ? h(
        "div",
        { class: "actions" },
        h("button", {
          class: "btn secondary",
          type: "button",
          text: "Encore",
          onClick: () => {
            markCardAgain(category.id, card.scientificName);
            scheduleProgressSync();
            state.reviseIndex += 1;
            state.reviseRevealed = false;
            mountRevise();
          },
        }),
        h("button", {
          class: "btn",
          type: "button",
          text: "OK",
          onClick: () => {
            markCardOk(category.id, card.scientificName);
            scheduleProgressSync();
            state.reviseIndex += 1;
            state.reviseRevealed = false;
            mountRevise();
          },
        }),
      )
    : h("button", {
        class: "btn",
        type: "button",
        text: "Voir la réponse",
        onClick: () => {
          state.reviseRevealed = true;
          mountRevise();
        },
      });

  show(
    view,
    h("p", {
      class: "lede",
      text: `Carte ${state.reviseIndex + 1} / ${state.reviseQueue.length}`,
    }),
    frame,
    h("p", { class: "credit", "data-credit": "true" }),
    answer,
    actions,
  );
  const knownQuestion = (category?.questions || []).find(
    (question) => imageSearchName(question) === card.scientificName || question.nom_scientifique === card.scientificName,
  );
  const reviseQuestion = {
    ...(knownQuestion || {}),
    nom_scientifique: card.scientificName,
    nom_commun: card.commonName || knownQuestion?.nom_commun || card.scientificName,
  };
  fillSpeciesFrame(
    frame,
    imageSearchName(reviseQuestion),
    () => screen === "revise" && state.reviseQueue[state.reviseIndex]?.scientificName === card.scientificName,
    undefined,
    imageOptionsForQuestion(reviseQuestion),
    () => {
      // La carte reste due : elle sort seulement de cette session.
      if (state.reviseRevealed || navigator.onLine === false || !entrySpares.miss(reviseQuestion)) return false;
      state.reviseQueue = state.reviseQueue.filter((item) => item !== card);
      mountRevise();
      return true;
    },
  );
}

function mountError() {
  setPageSeo();
  renderTop({ title: "QuiQuiz" });
  view.replaceChildren(h("p", { class: "lede", text: state.error }));
}

let duelUnsub = null;
let duelBound = false;

function duelLeaves() {
  return flattenCatalogLeaves(state.catalog || { domains: [] }).filter(
    (leaf) => leaf?.id && !leaf.aVenir,
  );
}

function paintDuel() {
  if (screen !== "duel") return;
  setPageSeo({
    title: "Duel live — QuiQuiz",
    description: "Affronte un ami ou un invité en duel QCM synchronisé sur QuiQuiz.",
  });
  const leaves = duelLeaves();
  const catId = state.category?.id || "";
  const leafMatch = catId
    ? leaves.find((leaf) => {
        const fromFile = String(leaf.fichier || "")
          .replace(/^data\//, "")
          .replace(/\.json$/i, "");
        return leaf.id === catId || fromFile === catId;
      })
    : null;
  renderDuelView({
    view,
    renderTop,
    goHome,
    openProfile,
    leaves,
    defaultCategoryId: leafMatch?.id || catId || leaves[0]?.id || "",
    backToLevels: () => {
      if (state.category) setScreen("levels");
      else goHome();
    },
    friendsSection: getCachedMe() ? mountFriendsSection(duelAccountContext()) : null,
    onNeedRemount: () => paintDuel(),
  });
}

function mountDuel() {
  if (!duelBound) {
    duelBound = true;
    duelUnsub = bindDuelUi(() => paintDuel());
    warmDuelSocket();
  }
  paintDuel();
}

function mount() {
  if (screen !== "duel" && duelUnsub) {
    duelUnsub();
    duelUnsub = null;
    duelBound = false;
  }
  if (screen === "home") mountHome();
  else if (screen === "categorie") mountCategoryPage(catalogDomains());
  else if (screen === "grand-melange") mountGrandMix();
  else if (screen === "carnet") mountCarnet();
  else if (screen === "classement") mountClassement();
  else if (screen === "levels") mountLevels();
  else if (screen === "test") mountTest();
  else if (screen === "defi") mountDaily();
  else if (screen === "preparing") mountPreparing();
  else if (screen === "quiz") mountQuiz();
  else if (screen === "results") mountResults();
  else if (screen === "reference") mountReference();
  else if (screen === "fiche") mountFiche();
  else if (screen === "revise") mountRevise();
  else if (screen === "profil") mountProfile();
  else if (screen === "duel") mountDuel();
  else if (screen === "error") mountError();
  else {
    renderTop({ title: "QuiQuiz" });
    view.replaceChildren(h("p", { class: "lede", text: "Chargement…" }));
  }
  mountTabBar();
}

async function applyRoute(route) {
  applyingRoute = true;
  try {
    await applyRouteInner(route);
  } finally {
    applyingRoute = false;
  }
}

async function applyRouteInner(route) {
  if (!route || route.name === "home") {
    if (screen !== "home" || state.category) goHome();
    else mount();
    return;
  }
  if (route.name === "profil") {
    setScreen("profil");
    return;
  }
  if (route.name === "carnet") {
    openCarnet();
    return;
  }
  if (route.name === "carnet-revise") {
    openCarnet();
    await startCarnetReview();
    return;
  }
  if (route.name === "classement") {
    if (authFlashFromLocation()) clearAuthFlashFromLocation();
    openClassement();
    return;
  }
  if (route.name === "defi") {
    if (screen === "defi") return;
    if (authFlashFromLocation()) clearAuthFlashFromLocation();
    void dailyFlow.open();
    return;
  }
  if (route.name === "grand-melange") {
    openGrandMix();
    return;
  }
  if (route.name === "categorie") {
    const domain = catalogDomains().find((item) => item.id === route.categoryId);
    if (!domain) {
      goHome();
      return;
    }
    openCategoryPage(domain.id);
    return;
  }
  if (route.name === "melange") {
    const mix = await buildMixById(route.mixId);
    if (!mix) {
      goHome();
      return;
    }
    rememberCategory(mix);
    openCategory(mix);
    return;
  }
  if (route.name === "duel") {
    if (route.code) {
      const meta = await fetchDuelMeta(route.code);
      const me = getCachedMe();
      resetDuelUi({
        phase: me ? "lobby" : "join",
        code: route.code,
        categoryId: meta?.config?.categoryId || state.category?.id || "",
      });
      if (!meta) {
        getDuelUi().error = "Duel introuvable ou expiré.";
        getDuelUi().phase = "join";
      } else if (me) {
        joinDuel(route.code).catch(() => {
          getDuelUi().error = "Impossible de rejoindre.";
          getDuelUi().phase = "join";
        });
      }
    } else {
      resetDuelUi({
        phase: "idle",
        categoryId: state.category?.id || "",
      });
    }
    setScreen("duel");
    return;
  }
  if (route.name === "test") {
    if (screen === "test" && testFlow.id === route.testId) return;
    await openTestSession(route.testId);
    return;
  }
  const category = await ensureCategoryById(route.categoryId);
  if (!category) {
    goHome();
    return;
  }
  if (state.category?.id !== category.id) {
    state.customizeOpen = false;
    state.mockExam = false;
  }
  state.category = category;
  restoreTrainingSettings();
  updateFooter(category);
  if (route.name === "levels" || route.name === "quiz-entry") {
    setScreen("levels");
    return;
  }
  if (route.name === "test-rules") {
    const flash = authFlashFromLocation();
    if (flash) clearAuthFlashFromLocation();
    await openTestRules("", flash && flash !== "ok" && flash !== "linked" ? authFlashMessage(flash) : "");
    return;
  }
  if (route.name === "reference") {
    setScreen("reference");
    return;
  }
  if (route.name === "revise") {
    startRevise();
    return;
  }
  if (route.name === "fiche") {
    const species = category.questions?.find(
      (q) => fold(q.nom_scientifique) === fold(route.scientificName),
    );
    if (species) openFiche(species);
    else setScreen("reference");
  }
}

const GENERIC_ALT = new Set([
  "",
  "Oiseau à identifier",
  "Oiseau à comparer",
  "Champignon à identifier",
  "Champignon à comparer",
  "Plante à identifier",
  "Plante à comparer",
  "Poisson à identifier",
  "Poisson à comparer",
  "Reptile à identifier",
  "Reptile à comparer",
  "Coquillage à identifier",
  "Trace d’animal à identifier",
  "Contour de pays à identifier",
  "Contour de pays à comparer",
  "Image indisponible",
]);

function isPhotoOpen() {
  const modal = document.querySelector("[data-lightbox]");
  return Boolean(modal && !modal.hidden);
}

function closePhoto() {
  const modal = document.querySelector("[data-lightbox]");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove("lightbox-open");
}

function openPhoto(src, alt) {
  let modal = document.querySelector("[data-lightbox]");
  if (!modal) {
    modal = h(
      "div",
      { class: "lightbox", "data-lightbox": "true", hidden: true, role: "dialog", "aria-modal": "true", "aria-label": "Photo agrandie" },
      h("button", { class: "lightbox-backdrop", type: "button", "aria-label": "Fermer", onClick: closePhoto }),
      h(
        "figure",
        { class: "lightbox-figure" },
        h("img", { "data-lightbox-img": "true", alt: "" }),
        h("figcaption", { "data-lightbox-caption": "true" }),
      ),
      h("button", { class: "lightbox-close", type: "button", text: "Fermer", onClick: closePhoto }),
    );
    document.body.append(modal);
  }
  const img = modal.querySelector("[data-lightbox-img]");
  const caption = modal.querySelector("[data-lightbox-caption]");
  img.src = src;
  img.alt = alt || "Photo agrandie";
  const label = GENERIC_ALT.has(alt) ? "" : alt;
  caption.textContent = label;
  caption.hidden = !label;
  modal.hidden = false;
  document.body.classList.add("lightbox-open");
  modal.querySelector(".lightbox-close")?.focus();
}

document.addEventListener("click", (event) => {
  const img = event.target.closest?.("[data-photo]");
  if (!img) return;
  const src = img.currentSrc || img.src;
  if (img.hidden || !img.naturalWidth || !src || src.includes("placeholder.svg")) return;
  openPhoto(src, img.alt);
});


document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !isPhotoOpen()) return;
  event.preventDefault();
  closePhoto();
});

document.addEventListener("keydown", (event) => {
  if (screen === "defi") dailyFlow.onKey(event);
});

document.addEventListener("keydown", (event) => {
  if (screen !== "test" || testFlow.phase !== "question" || !Array.isArray(testFlow.question.choices)) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const index = Number(event.key) - 1;
  const choice = Number.isInteger(index) ? testFlow.question.choices[index] : undefined;
  if (choice === undefined) return;
  event.preventDefault();
  void sendTestAnswer(choice);
});

document.addEventListener("keydown", (event) => {
  if (isPhotoOpen()) return;
  if (screen !== "quiz" || state.revealed) return;
  if (state.mode !== "qcm" && state.mode !== "description" && state.mode !== "chant") return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const index = Number(event.key) - 1;
  if (index < 0 || index > 3) return;
  const button = document.querySelectorAll("[data-answer]")[index];
  if (!button) return;
  event.preventDefault();
  choose(button.dataset.answer);
});

async function loadCategory(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(file);
  const category = await response.json();
  if (Array.isArray(category.groupes) && typeof category.groupes[0] === "string") {
    const groupes = [];
    const questions = [];
    for (const groupFile of category.groupes) {
      const groupResponse = await fetch(groupFile);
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
  } else if (Array.isArray(category.groupes) && category.groupes[0] && typeof category.groupes[0] === "object") {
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
  if (!category.questions?.length) return null;
  return category;
}

function showFriendChallengeToast(challenge) {
  if (!challenge?.code) return;
  const host = document.getElementById("badge-toasts") || (() => {
    const node = h("div", { id: "badge-toasts", class: "badge-toasts", "aria-live": "polite" });
    document.body.append(node);
    return node;
  })();
  const fromName = challenge.from?.displayName || "Un ami";
  const toast = h(
    "div",
    { class: "badge-toast is-pop duel-challenge-toast" },
    h("strong", { text: `${fromName} te défie` }),
    h("span", { text: challenge.label || "Duel live" }),
    h("button", {
      class: "btn",
      type: "button",
      text: "Rejoindre",
      onClick: () => {
        clearPendingChallenge();
        toast.remove();
        resetDuelUi({ phase: "lobby", code: challenge.code });
        joinDuel(challenge.code).catch(() => {
          getDuelUi().error = "Impossible de rejoindre.";
          getDuelUi().phase = "join";
        });
        setHashRoute({ name: "duel", code: challenge.code });
        setScreen("duel");
      },
    }),
  );
  host.append(toast);
  setTimeout(() => {
    toast.classList.add("is-out");
    setTimeout(() => toast.remove(), 400);
  }, 12000);
}

async function boot() {
  updateFooter();
  hydrateReportedTitles();
  purgeLegacyValidations();
  installProgressSyncHooks();
  await bootstrapProfile();
  warmDuelSocket();
  onDuelEvent((msg) => {
    if (msg?.type === "friend:challenge") showFriendChallengeToast(msg);
  });
  await loadAdminSession();
  try {
    const catalogResponse = await fetch("data/catalog.json");
    if (!catalogResponse.ok) throw new Error("catalog");
    const catalog = await catalogResponse.json();
    if (Array.isArray(catalog)) {
      const categories = [];
      for (const file of catalog) {
        const category = await loadCategory(file);
        if (category) categories.push(category);
      }
      if (!categories.length) throw new Error("empty");
      state.categories = categories;
    } else {
      state.catalog = normalizeCatalog(catalog);
      state.categories = [];
      if (!flattenCatalogLeaves(state.catalog).length) throw new Error("empty");
    }
    const leaves = state.catalog
      ? collectAllLeaves(catalogDomains()).filter((leaf) => leaf.fichier)
      : state.categories.map((category) => ({
          id: category.id,
          nom: category.categorie,
          fichier: `data/${category.id}.json`,
        }));
    configureAchievementCategories(
      leaves.map((leaf) => ({
        id: String(leaf.fichier || "")
          .replace(/^data\//, "")
          .replace(/\.json$/i, "") || leaf.id,
        nom: leaf.nom || leaf.id,
        domainId: findCategoryForLeaf(catalogDomains(), leaf.id)?.id || "",
      })),
      catalogDomains(),
    );
    screen = "home";
  } catch {
    state.error =
      "Impossible de charger les quiz. Vérifie ta connexion, puis recharge la page.";
    screen = "error";
  }

  const initial = parseHash();
  if (initial.name !== "home" && screen !== "error") {
    void fetchDailyToday();
    applyingRoute = true;
    try {
      await applyRouteInner(initial);
    } finally {
      applyingRoute = false;
    }
  } else {
    mount();
    if (screen === "home") startOnboarding();
  }

  onHashChange((route) => {
    void applyRoute(route);
  });

  if ("serviceWorker" in navigator) {
    const ok =
      location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1";
    if (ok) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }
}

boot();
