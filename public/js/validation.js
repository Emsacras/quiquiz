/**
 * Modèle de validation : tests sans faute, stockage local, badges dérivés.
 * Les ids de quiz sont ceux des fichiers de jeu (ex. oiseaux-francais), pas toujours ceux du catalogue.
 */

import {
  collectAllLeaves,
  collectLeaves,
  findNodeById,
  isFolder,
  isLeaf,
  leavesForRegion,
  normalizeCatalog,
  playableLeaves,
} from "./catalog-nav.js";

export const VALIDATIONS_KEY = "quiquiz:validations:v1";

/** Alias catalogue / anciens ids → id du fichier de jeu. */
export const CATALOG_ID_ALIASES = {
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
  "oiseaux-france": "oiseaux-francais",
};

export function gameQuizIdFromFichier(fichier) {
  return String(fichier || "")
    .replace(/^data\//, "")
    .replace(/\.json$/i, "")
    .trim();
}

function catalogDomains(catalog) {
  if (!catalog) return [];
  if (Array.isArray(catalog)) return [];
  if (Array.isArray(catalog.domains)) return catalog.domains;
  return normalizeCatalog(catalog).domains;
}

/**
 * Résout un id catalogue, un alias ou un id de jeu vers l’id du fichier de jeu.
 * Sans catalogue, seuls les alias connus sont appliqués.
 */
export function resolveGameQuizId(rawId, catalog) {
  const id = String(rawId || "").trim();
  if (!id) return "";
  const aliased = CATALOG_ID_ALIASES[id] || id;
  const domains = catalogDomains(catalog);
  if (!domains.length) return aliased;

  for (const leaf of collectAllLeaves(domains)) {
    const gameId = gameQuizIdFromFichier(leaf.fichier) || String(leaf.id || "");
    if (
      leaf.id === id ||
      leaf.id === aliased ||
      gameId === id ||
      gameId === aliased
    ) {
      return gameId;
    }
  }
  return aliased;
}

export function groupStorageKey(quizId, groupId) {
  return `${String(quizId || "").trim()}::${String(groupId || "").trim()}`;
}

/** Sans faute : score égal au total, total strictement positif. */
export function isPerfectPass(score, total) {
  const s = Number(score);
  const t = Number(total);
  return Number.isFinite(s) && Number.isFinite(t) && t > 0 && s === t;
}

function emptyRecord() {
  return {
    validated: false,
    firstValidatedAt: 0,
    bestScore: 0,
    bestTotal: 0,
    attempts: 0,
    lastAttemptAt: 0,
  };
}

function normalizeRecord(raw) {
  const base = emptyRecord();
  if (!raw || typeof raw !== "object") return base;
  const bestScore = Math.max(0, Number(raw.bestScore) || 0);
  const bestTotal = Math.max(0, Number(raw.bestTotal) || 0);
  return {
    validated: Boolean(raw.validated),
    firstValidatedAt: Math.max(0, Number(raw.firstValidatedAt) || 0),
    bestScore: bestTotal > 0 ? Math.min(bestScore, bestTotal) : 0,
    bestTotal,
    attempts: Math.max(0, Math.floor(Number(raw.attempts) || 0)),
    lastAttemptAt: Math.max(0, Number(raw.lastAttemptAt) || 0),
  };
}

function emptyStore() {
  return { quizzes: {}, groups: {} };
}

export function normalizeValidations(raw) {
  const store = emptyStore();
  if (!raw || typeof raw !== "object") return store;
  const quizzes = raw.quizzes && typeof raw.quizzes === "object" ? raw.quizzes : {};
  const groups = raw.groups && typeof raw.groups === "object" ? raw.groups : {};
  for (const [key, value] of Object.entries(quizzes)) {
    const id = String(key || "").trim();
    if (!id) continue;
    store.quizzes[id] = normalizeRecord(value);
  }
  for (const [key, value] of Object.entries(groups)) {
    const id = String(key || "").trim();
    if (!id || !id.includes("::")) continue;
    store.groups[id] = normalizeRecord(value);
  }
  return store;
}

function storageOrDefault(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readValidations(storage) {
  const store = storageOrDefault(storage);
  if (!store || typeof store.getItem !== "function") return emptyStore();
  try {
    const raw = store.getItem(VALIDATIONS_KEY);
    return normalizeValidations(raw ? JSON.parse(raw) : {});
  } catch {
    return emptyStore();
  }
}

export function writeValidations(data, storage) {
  const store = storageOrDefault(storage);
  if (!store || typeof store.setItem !== "function") return false;
  try {
    store.setItem(VALIDATIONS_KEY, JSON.stringify(normalizeValidations(data)));
    return true;
  } catch {
    return false;
  }
}

function betterBest(prev, score, total) {
  if (!(total > 0)) return { bestScore: prev.bestScore, bestTotal: prev.bestTotal };
  if (!(prev.bestTotal > 0)) return { bestScore: score, bestTotal: total };
  const prevRatio = prev.bestScore / prev.bestTotal;
  const nextRatio = score / total;
  if (nextRatio > prevRatio) return { bestScore: score, bestTotal: total };
  if (nextRatio === prevRatio && score > prev.bestScore) return { bestScore: score, bestTotal: total };
  return { bestScore: prev.bestScore, bestTotal: prev.bestTotal };
}

/**
 * Fusionne deux fiches de validation.
 * Une validation déjà obtenue reste acquise ; on garde le meilleur score et le plus grand nombre de tentatives.
 */
export function mergeValidationRecord(leftRaw, rightRaw) {
  const left = normalizeRecord(leftRaw);
  const right = normalizeRecord(rightRaw);
  const best = betterBest(left, right.bestScore, right.bestTotal);
  const validated = left.validated || right.validated;
  const times = [left.firstValidatedAt, right.firstValidatedAt].filter((value) => value > 0);
  return {
    validated,
    firstValidatedAt: validated && times.length ? Math.min(...times) : 0,
    bestScore: best.bestScore,
    bestTotal: best.bestTotal,
    attempts: Math.max(left.attempts, right.attempts),
    lastAttemptAt: Math.max(left.lastAttemptAt, right.lastAttemptAt),
  };
}

function mergeValidationBucket(leftRaw, rightRaw, requireGroupKey) {
  const left = leftRaw && typeof leftRaw === "object" ? leftRaw : {};
  const right = rightRaw && typeof rightRaw === "object" ? rightRaw : {};
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  const out = {};
  for (const key of keys) {
    const id = String(key || "").trim();
    if (!id) continue;
    if (requireGroupKey && !id.includes("::")) continue;
    out[id] = mergeValidationRecord(left[id], right[id]);
  }
  return out;
}

/** Union des validations : rien n’est retiré, et aucun quiz n’est inventé. */
export function mergeValidations(leftRaw, rightRaw) {
  const left = normalizeValidations(leftRaw);
  const right = normalizeValidations(rightRaw);
  return {
    quizzes: mergeValidationBucket(left.quizzes, right.quizzes, false),
    groups: mergeValidationBucket(left.groups, right.groups, true),
  };
}

/**
 * Enregistre une tentative de test.
 * Un échec ou un abandon n’enlève jamais une validation déjà obtenue.
 * Un abandon compte comme tentative, sans mettre à jour le meilleur score.
 */
export function recordTestAttempt(input, options = {}) {
  const catalog = options.catalog;
  const quizId = resolveGameQuizId(input?.quizId, catalog);
  const groupId = String(input?.groupId || "").trim();
  if (!quizId) return null;

  const abandoned = Boolean(input?.abandoned);
  const score = Math.max(0, Number(input?.score) || 0);
  const total = Math.max(0, Number(input?.total) || 0);
  const passed = !abandoned && isPerfectPass(score, total);
  const now = Number(options.now) > 0 ? Number(options.now) : Date.now();

  const data = readValidations(options.storage);
  const bucket = groupId ? data.groups : data.quizzes;
  const key = groupId ? groupStorageKey(quizId, groupId) : quizId;
  const prev = normalizeRecord(bucket[key]);
  const best = abandoned ? { bestScore: prev.bestScore, bestTotal: prev.bestTotal } : betterBest(prev, score, total);
  const next = {
    validated: prev.validated || passed,
    firstValidatedAt: prev.firstValidatedAt || (passed ? now : 0),
    bestScore: best.bestScore,
    bestTotal: best.bestTotal,
    attempts: prev.attempts + 1,
    lastAttemptAt: now,
  };
  bucket[key] = next;
  writeValidations(data, options.storage);
  return { quizId, groupId, passed, record: { ...next } };
}

export function getQuizRecord(quizId, options = {}) {
  const id = resolveGameQuizId(quizId, options.catalog);
  if (!id) return emptyRecord();
  return normalizeRecord(readValidations(options.storage).quizzes[id]);
}

export function getGroupRecord(quizId, groupId, options = {}) {
  const id = resolveGameQuizId(quizId, options.catalog);
  const group = String(groupId || "").trim();
  if (!id || !group) return emptyRecord();
  return normalizeRecord(readValidations(options.storage).groups[groupStorageKey(id, group)]);
}

export function isGroupValidated(quizId, groupId, options = {}) {
  return Boolean(getGroupRecord(quizId, groupId, options).validated);
}

function groupsForQuiz(groupsByQuizId, gameId, catalog) {
  if (!groupsByQuizId || typeof groupsByQuizId !== "object") return [];
  if (Array.isArray(groupsByQuizId[gameId])) {
    return groupsByQuizId[gameId].map((id) => String(id || "").trim()).filter(Boolean);
  }
  for (const [key, list] of Object.entries(groupsByQuizId)) {
    if (resolveGameQuizId(key, catalog) === gameId && Array.isArray(list)) {
      return list.map((id) => String(id || "").trim()).filter(Boolean);
    }
  }
  return [];
}

/**
 * Quiz validé si le test de quiz est réussi, ou si tous les groupes fournis le sont.
 * Sans liste de groupes, seul le test de quiz peut valider.
 */
export function isQuizValidated(quizId, groupIds, options = {}) {
  const id = resolveGameQuizId(quizId, options.catalog);
  if (!id) return false;
  const data = readValidations(options.storage);
  if (data.quizzes[id]?.validated) return true;
  const groups = Array.isArray(groupIds)
    ? groupIds.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  if (!groups.length) return false;
  return groups.every((groupId) => Boolean(data.groups[groupStorageKey(id, groupId)]?.validated));
}

function playableGameIds(leaves, catalog) {
  return playableLeaves(leaves).map((leaf) => resolveGameQuizId(leaf.id, catalog) || gameQuizIdFromFichier(leaf.fichier));
}

function allQuizzesValidated(gameIds, groupsByQuizId, options, catalog) {
  if (!gameIds.length) return false;
  return gameIds.every((gameId) =>
    isQuizValidated(gameId, groupsForQuiz(groupsByQuizId, gameId, catalog), options),
  );
}

/** Dossier ou domaine : tous les quiz jouables enfants sont validés. Pas d’examen propre. */
export function isFolderValidated(catalog, folderId, groupsByQuizId, options = {}) {
  const domains = catalogDomains(catalog);
  const node = findNodeById(domains, folderId);
  if (!node || !isFolder(node)) return false;
  const opts = { ...options, catalog };
  return allQuizzesValidated(playableGameIds(collectLeaves(node), catalog), groupsByQuizId, opts, catalog);
}

export function isDomainValidated(catalog, domainId, groupsByQuizId, options = {}) {
  return isFolderValidated(catalog, domainId, groupsByQuizId, options);
}

export function isRegionValidated(catalog, regionId, groupsByQuizId, options = {}) {
  const domains = catalogDomains(catalog);
  const id = String(regionId || "").trim();
  if (!id) return false;
  const opts = { ...options, catalog };
  return allQuizzesValidated(playableGameIds(leavesForRegion(domains, id), catalog), groupsByQuizId, opts, catalog);
}

export function isCatalogLeafValidated(catalog, leafOrId, groupsByQuizId, options = {}) {
  const domains = catalogDomains(catalog);
  const leafId = typeof leafOrId === "string" ? leafOrId : leafOrId?.id;
  const leaf =
    typeof leafOrId === "object" && leafOrId
      ? leafOrId
      : collectAllLeaves(domains).find((item) => item.id === leafId) ||
        collectAllLeaves(domains).find((item) => gameQuizIdFromFichier(item.fichier) === leafId);
  if (!leaf || leaf.aVenir || !leaf.fichier) return false;
  const gameId = resolveGameQuizId(leaf.id, catalog) || gameQuizIdFromFichier(leaf.fichier);
  const opts = { ...options, catalog };
  return isQuizValidated(gameId, groupsForQuiz(groupsByQuizId, gameId, catalog), opts);
}

/** Instantané des états Validé, pour un usage ultérieur dans l’interface. */
export function catalogValidationState(catalog, groupsByQuizId, options = {}) {
  const domains = catalogDomains(catalog);
  const quizzes = {};
  const folders = {};
  const regions = {};

  const walk = (nodes) => {
    for (const node of nodes || []) {
      if (isLeaf(node)) {
        const gameId = resolveGameQuizId(node.id, catalog) || gameQuizIdFromFichier(node.fichier);
        quizzes[gameId] = isCatalogLeafValidated(catalog, node, groupsByQuizId, options);
      } else if (isFolder(node)) {
        folders[node.id] = isFolderValidated(catalog, node.id, groupsByQuizId, options);
        walk(node.children);
      }
    }
  };
  walk(domains);

  const regionIds = new Set();
  for (const leaf of collectAllLeaves(domains)) {
    if (!leaf.fichier || leaf.aVenir) continue;
    for (const regionId of leaf.regions || []) regionIds.add(regionId);
  }
  for (const regionId of regionIds) {
    regions[regionId] = isRegionValidated(catalog, regionId, groupsByQuizId, options);
  }

  return { quizzes, folders, regions };
}

export const GROUP_TEST_SIZE = 10;
export const QUIZ_TEST_SIZE = 20;

function shuffleWith(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function questionKey(question, index) {
  return String(question?.id || question?.nom_scientifique || question?.nom_commun || index);
}

/** Test de groupe : 10 questions, ou toutes si le groupe est plus petit. */
export function pickGroupTestQuestions(questions, groupId, rng = Math.random) {
  const id = String(groupId || "").trim();
  const pool = (Array.isArray(questions) ? questions : []).filter(
    (question) => String(question?.groupe || "") === id,
  );
  const size = Math.min(GROUP_TEST_SIZE, pool.length);
  return shuffleWith(pool, rng).slice(0, size);
}

/**
 * Test de quiz : 20 questions, en touchant chaque groupe et chaque difficulté
 * présents dans le pool quand la longueur le permet.
 */
export function pickQuizTestQuestions(questions, rng = Math.random) {
  const pool = Array.isArray(questions) ? questions.filter(Boolean) : [];
  const target = Math.min(QUIZ_TEST_SIZE, pool.length);
  if (!target) return [];

  const picked = [];
  const used = new Set();
  const take = (question, index) => {
    const key = questionKey(question, index);
    if (used.has(key)) return false;
    used.add(key);
    picked.push(question);
    return true;
  };

  const byGroup = new Map();
  pool.forEach((question, index) => {
    const groupId = String(question.groupe || "");
    if (!byGroup.has(groupId)) byGroup.set(groupId, []);
    byGroup.get(groupId).push({ question, index });
  });

  for (const groupId of shuffleWith([...byGroup.keys()], rng)) {
    if (picked.length >= target) break;
    const members = shuffleWith(byGroup.get(groupId), rng);
    for (const member of members) {
      if (take(member.question, member.index)) break;
    }
  }

  const difficulties = ["facile", "moyen", "difficile"].filter((level) =>
    pool.some((question) => question.difficulte === level),
  );
  for (const level of difficulties) {
    if (picked.length >= target) break;
    if (picked.some((question) => question.difficulte === level)) continue;
    const candidates = shuffleWith(
      pool
        .map((question, index) => ({ question, index }))
        .filter((item) => item.question.difficulte === level && !used.has(questionKey(item.question, item.index))),
      rng,
    );
    if (candidates[0]) take(candidates[0].question, candidates[0].index);
  }

  const rest = shuffleWith(
    pool
      .map((question, index) => ({ question, index }))
      .filter((item) => !used.has(questionKey(item.question, item.index))),
    rng,
  );
  for (const item of rest) {
    if (picked.length >= target) break;
    take(item.question, item.index);
  }

  return shuffleWith(picked, rng);
}
