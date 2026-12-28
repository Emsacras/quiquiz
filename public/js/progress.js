const BADGES_KEY = "quiquiz:badges:v1";
const STREAK_KEY = "quiquiz:streak:v1";
const DAILY_PREFIX = "quiquiz:daily:";
const STATS_KEY = "quiquiz:stats:v1";
/** { "YYYY-MM-DD": ["categoryId", ...] } — défis du jour réussis sans faute. */
const DAILY_PERFECT_LOG_KEY = "quiquiz:daily-perfect-log:v1";

const PASTILLE_COLORS = ["accent", "ok", "tassel", "bec", "letter-a", "letter-b", "letter-c", "letter-d"];

/** Succès de base. Leurs logos sont dessinés dans achievement-logos.js. */
const GLOBAL_BADGES = [
  {
    id: "first_play",
    group: "global",
    label: "Première partie",
    description: "Termine n’importe quel quiz.",
    tint: "accent",
  },
  {
    id: "perfect",
    group: "global",
    label: "Sans faute",
    description: "Termine un quiz avec 100 %.",
    tint: "ok",
  },
  {
    id: "perfect_5",
    group: "global",
    label: "Cinq sans faute",
    description: "Cumule 5 parties parfaites.",
    tint: "ok",
  },
  {
    id: "perfect_25",
    group: "global",
    label: "Vingt-cinq sans faute",
    description: "Cumule 25 parties parfaites.",
    tint: "ok",
  },
  {
    id: "streak_3",
    group: "global",
    label: "Série de 3 jours",
    description: "Joue 3 jours d’affilée.",
    tint: "tassel",
  },
  {
    id: "streak_7",
    group: "global",
    label: "Série de 7 jours",
    description: "Joue 7 jours d’affilée.",
    tint: "tassel",
  },
  {
    id: "first_chant",
    group: "global",
    label: "Oreille fine",
    description: "Termine une partie en mode chant.",
    tint: "bec",
  },
  {
    id: "first_texte",
    group: "global",
    label: "Plume libre",
    description: "Termine une partie en texte libre.",
    tint: "accent",
  },
  {
    id: "first_paire",
    group: "global",
    label: "Œil double",
    description: "Termine une partie en mode paire.",
    tint: "accent",
  },
  {
    id: "first_groupes",
    group: "global",
    label: "Range-tout",
    description: "Termine une partie en mode groupes.",
    tint: "accent",
  },
  {
    id: "explorer_3",
    group: "global",
    label: "Explorateur",
    description: "Joue dans 3 quiz différents.",
    tint: "bec",
  },
  {
    id: "explorer_all",
    group: "global",
    label: "Tour du catalogue",
    description: "Joue au moins une fois dans chaque quiz du catalogue.",
    tint: "tassel",
  },
];

/** @type {Map<string, { id: string, nom: string }>} */
const categoryMeta = new Map();
const domainMeta = new Map();
const quizDomain = new Map();
const DOMAIN_ACHIEVEMENTS = new Set(["france", "vie-quotidienne", "ecritures", "arts"]);
/** Quiz présents dans le catalogue, hors mélanges. */
const catalogQuizIds = new Set();
/** @type {Record<string, object>} */
let badgeDefs = Object.fromEntries(GLOBAL_BADGES.map((b) => [b.id, b]));

function categoryBadgeDefs(categoryId, nom) {
  const label = String(nom || categoryId).trim() || categoryId;
  return [
    {
      id: `cat_play:${categoryId}`,
      group: "category",
      categoryId,
      label: `${label} · première partie`,
      description: `Termine une partie dans « ${label} ».`,
      tint: "accent",
    },
    {
      id: `cat_perfect:${categoryId}`,
      group: "category",
      categoryId,
      label: `${label} · sans faute`,
      description: `Termine un quiz parfait dans « ${label} ».`,
      tint: "ok",
    },
  ];
}

function rebuildBadgeDefs() {
  const list = [...GLOBAL_BADGES];
  for (const meta of categoryMeta.values()) {
    list.push(...categoryBadgeDefs(meta.id, meta.nom));
  }
  for (const meta of domainMeta.values()) {
    list.push(
      {
        id: `domain_play:${meta.id}`,
        group: "category",
        categoryId: meta.id,
        label: `${meta.nom} · première partie`,
        description: `Termine une partie dans la catégorie « ${meta.nom} ».`,
        tint: "accent",
      },
      {
        id: `domain_perfect:${meta.id}`,
        group: "category",
        categoryId: meta.id,
        label: `${meta.nom} · sans faute`,
        description: `Termine un quiz parfait dans la catégorie « ${meta.nom} ».`,
        tint: "ok",
      },
    );
  }
  badgeDefs = Object.fromEntries(list.map((b) => [b.id, b]));
}

/** Enregistre les quiz du catalogue pour les succès par catégorie. */
export function configureAchievementCategories(entries, domains = []) {
  categoryMeta.clear();
  catalogQuizIds.clear();
  domainMeta.clear();
  quizDomain.clear();
  for (const entry of entries || []) {
    const id = String(entry?.id || "").trim();
    if (!id) continue;
    categoryMeta.set(id, { id, nom: String(entry.nom || entry.categorie || id) });
    catalogQuizIds.add(id);
    const domainId = String(entry?.domainId || "").trim();
    if (domainId) quizDomain.set(id, domainId);
  }
  for (const domain of domains || []) {
    const id = String(domain?.id || "").trim();
    if (!DOMAIN_ACHIEVEMENTS.has(id)) continue;
    if (!(domain.children || []).some((leaf) => leaf?.fichier && !leaf.aVenir)) continue;
    domainMeta.set(id, { id, nom: String(domain.nom || id) });
  }
  rebuildBadgeDefs();
}

function ownsBadge(id) {
  return readJson(BADGES_KEY, []).includes(id);
}

function catalogTourComplete(played) {
  if (!catalogQuizIds.size) return false;
  return [...catalogQuizIds].every((id) => played.includes(id));
}

/** Ajoute un quiz absent du catalogue (mélanges). Un nom déjà connu ne change jamais. */
export function ensureCategoryAchievement(categoryId, nom) {
  const id = String(categoryId || "").trim();
  if (!id || categoryMeta.has(id)) return;
  categoryMeta.set(id, { id, nom: String(nom || id) });
  rebuildBadgeDefs();
}

/** Définition à jour d’un succès, pour afficher partout le même nom. */
export function getBadge(id) {
  const def = badgeDefs[id];
  return def ? { ...def } : null;
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function readStats() {
  const data = readJson(STATS_KEY, {});
  return {
    perfectCount: Math.max(0, Number(data.perfectCount) || 0),
    playedCategories: Array.isArray(data.playedCategories)
      ? data.playedCategories.filter((id) => typeof id === "string")
      : [],
  };
}

function writeStats(stats) {
  writeJson(STATS_KEY, stats);
}

export function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

const PARIS_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const TRANSITION_KEY = "quiquiz:paris-day-since:v1";

/** Jour de Paris, celui du défi du jour et de la série. */
export function parisDateKey(date = new Date()) {
  const parts = Object.fromEntries(PARIS_FORMAT.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftDateKey(key, delta) {
  return new Date(Date.parse(`${key}T12:00:00Z`) + delta * 86400000).toISOString().slice(0, 10);
}

/** Mémorise le jour du passage de l’heure UTC à l’heure de Paris. */
export function rememberParisTransition(day) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) writeJson(TRANSITION_KEY, day);
}

function inParisTransition(today) {
  let since = readJson(TRANSITION_KEY, "");
  if (!since) {
    since = today;
    writeJson(TRANSITION_KEY, since);
  }
  return today >= since && today <= shiftDateKey(since, 1);
}

/** Vrai si la série se poursuit depuis `last`. */
export function streakContinues(last, now = new Date()) {
  const today = parisDateKey(now);
  if (!last) return false;
  if (last === shiftDateKey(today, -1)) return true;
  if (!inParisTransition(today)) return false;
  const utcToday = utcDateKey(now);
  return last === utcToday || last === shiftDateKey(utcToday, -1);
}

export function listBadges() {
  const owned = new Set(readJson(BADGES_KEY, []));
  return Object.values(badgeDefs).map((def) => ({
    ...def,
    unlocked: owned.has(def.id),
  }));
}

export function listBadgesByGroup() {
  const all = listBadges();
  return {
    global: all.filter((b) => b.group === "global"),
    category: all.filter((b) => b.group === "category"),
  };
}

function normalizePerfectLog(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [date, list] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const ids = Array.isArray(list)
      ? [...new Set(list.map((id) => String(id || "").trim()).filter(Boolean))]
      : [];
    if (ids.length) out[date] = ids;
  }
  return out;
}

/** Reconstruit le journal depuis les résultats de défi stockés (migration). */
function hydratePerfectLogFromDailyResults(log) {
  const next = { ...log };
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(DAILY_PREFIX)) continue;
      const short = key.slice(DAILY_PREFIX.length);
      const colon = short.indexOf(":");
      if (colon < 0) continue;
      const date = short.slice(0, colon);
      const suffix = short.slice(colon + 1);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !suffix) continue;
      const data = readJson(key, null);
      if (!data || data.status === "started") continue;
      const categoryId = suffix === "__global__" ? String(data.categoryId || "") : suffix;
      if (!categoryId) continue;
      const score = Number(data.score) || 0;
      const total = Number(data.total) || 0;
      if (total <= 0 || score !== total) continue;
      const list = Array.isArray(next[date]) ? next[date] : [];
      if (!list.includes(categoryId)) next[date] = [...list, categoryId];
    }
  } catch {
    /* ignore */
  }
  return next;
}

export function getDailyPerfectLog() {
  const stored = normalizePerfectLog(readJson(DAILY_PERFECT_LOG_KEY, {}));
  const merged = hydratePerfectLogFromDailyResults(stored);
  if (JSON.stringify(merged) !== JSON.stringify(stored)) writeJson(DAILY_PERFECT_LOG_KEY, merged);
  return merged;
}

export function setDailyPerfectLog(log) {
  writeJson(DAILY_PERFECT_LOG_KEY, normalizePerfectLog(log));
}

export function pastilleTintForCategory(categoryId) {
  const idx = hashSeed(String(categoryId || "")) % PASTILLE_COLORS.length;
  return PASTILLE_COLORS[idx];
}

export function categoryLabel(categoryId) {
  return categoryMeta.get(categoryId)?.nom || categoryId;
}

function recordDailyPerfect(categoryId, date = parisDateKey()) {
  const id = String(categoryId || "").trim();
  if (!id) return;
  const log = getDailyPerfectLog();
  const list = Array.isArray(log[date]) ? log[date] : [];
  if (list.includes(id)) return;
  log[date] = [...list, id];
  writeJson(DAILY_PERFECT_LOG_KEY, log);
}

/** Jours du mois (lundi → dimanche) pour le calendrier défis. */
export function buildDailyPerfectMonth(year, monthIndex, log = getDailyPerfectLog()) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  // Lundi = 0 … Dimanche = 6
  const startPad = (first.getUTCDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < startPad; i += 1) cells.push({ empty: true });
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const quizzes = Array.isArray(log[date]) ? log[date] : [];
    cells.push({
      empty: false,
      day,
      date,
      quizzes: quizzes.map((categoryId) => ({
        categoryId,
        label: categoryLabel(categoryId),
        tint: pastilleTintForCategory(categoryId),
      })),
    });
  }
  while (cells.length % 7 !== 0) cells.push({ empty: true });
  return cells;
}

export function countDailyPerfectEntries(log = getDailyPerfectLog()) {
  return Object.values(log).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
}

export function unlockBadge(id) {
  const owned = readJson(BADGES_KEY, []);
  if (owned.includes(id)) return null;
  const def = badgeDefs[id];
  if (!def) return null;
  owned.push(id);
  writeJson(BADGES_KEY, owned);
  return { ...def };
}

export function recordPlayDay(now = new Date()) {
  const today = parisDateKey(now);
  const data = readJson(STREAK_KEY, { last: "", count: 0 });
  if (data.last && data.last >= today) return { count: data.count, unlocked: [] };
  const count = streakContinues(data.last, now) ? Number(data.count || 0) + 1 : 1;
  writeJson(STREAK_KEY, { last: today, count });
  const unlocked = [];
  if (count >= 3) {
    const b = unlockBadge("streak_3");
    if (b) unlocked.push(b);
  }
  if (count >= 7) {
    const b = unlockBadge("streak_7");
    if (b) unlocked.push(b);
  }
  return { count, unlocked };
}

export function getStreak(now = new Date()) {
  const data = readJson(STREAK_KEY, { last: "", count: 0 });
  const today = parisDateKey(now);
  if (data.last !== today && !streakContinues(data.last, now)) return 0;
  return Number(data.count || 0);
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle(items, seedStr) {
  const copy = [...items];
  let seed = hashSeed(seedStr);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Clé locale du défi global du jour (une tentative / jour de Paris pour tout le monde). */
export function globalDailyStorageKey(date = parisDateKey()) {
  return `${date}:__global__`;
}

export function dailySeed(categoryId, date = parisDateKey()) {
  return `${date}:${categoryId}`;
}

export function getDailyResult(categoryId, date = parisDateKey()) {
  // Nouveau défi global
  const global = readJson(`${DAILY_PREFIX}${globalDailyStorageKey(date)}`, null);
  if (global) return global;
  // Ancien format par catégorie (compat)
  if (categoryId) return readJson(`${DAILY_PREFIX}${date}:${categoryId}`, null);
  return null;
}

export function getGlobalDailyResult(date = parisDateKey()) {
  return readJson(`${DAILY_PREFIX}${globalDailyStorageKey(date)}`, null);
}

/** Réserve la tentative du jour (une seule, même en cas d’abandon). */
export function claimDailyAttempt(categoryId, total, date = parisDateKey()) {
  if (getGlobalDailyResult(date) || (categoryId && getDailyResult(categoryId, date))) return false;
  const n = Math.max(0, Number(total) || 0);
  writeJson(`${DAILY_PREFIX}${globalDailyStorageKey(date)}`, {
    score: 0,
    total: n,
    totalMs: 0,
    categoryId: String(categoryId || ""),
    at: Date.now(),
    status: "started",
  });
  return true;
}

/**
 * Clôture le défi du jour. Un sans-faute ajoute une pastille au calendrier.
 * @returns {object[]} badges débloqués (vide — le calendrier remplace les succès défi)
 */
export function saveDailyResult(categoryId, score, total, date = parisDateKey(), totalMs = 0) {
  const payload = {
    score: Math.max(0, Number(score) || 0),
    total: Math.max(0, Number(total) || 0),
    totalMs: Math.max(0, Number(totalMs) || 0),
    categoryId: String(categoryId || ""),
    at: Date.now(),
    status: "done",
  };
  writeJson(`${DAILY_PREFIX}${globalDailyStorageKey(date)}`, payload);
  if (payload.total > 0 && payload.score === payload.total && categoryId) {
    recordDailyPerfect(categoryId, date);
  }
  return [];
}

/** Si une partie a été interrompue (rechargement), clôture la tentative. */
export function finalizeStaleDailyAttempt(categoryId, date = parisDateKey()) {
  const current = getGlobalDailyResult(date) || (categoryId ? getDailyResult(categoryId, date) : null);
  if (!current || current.status !== "started") return current;
  writeJson(`${DAILY_PREFIX}${globalDailyStorageKey(date)}`, {
    score: Math.max(0, Number(current.score) || 0),
    total: Math.max(0, Number(current.total) || 0),
    totalMs: Math.max(0, Number(current.totalMs) || 0),
    categoryId: String(current.categoryId || categoryId || ""),
    at: Date.now(),
    status: "done",
  });
  return getGlobalDailyResult(date);
}

/** Recopie une seule fois le résultat vérifié du défi dans la progression locale. */
export function recordServerDaily(result) {
  const key = `${DAILY_PREFIX}${globalDailyStorageKey(result.date)}`;
  const current = readJson(key, null);
  if (current?.attemptId === result.id) return null;
  const categoryId = result.quizId || result.categoryId;
  const unlocked = onQuizFinished({ mode: "qcm", score: result.score, total: result.total, isDaily: true, categoryId });
  saveDailyResult(categoryId, result.score, result.total, result.date, result.totalMs);
  writeJson(key, { ...readJson(key, {}), attemptId: result.id });
  return unlocked;
}

function modeBadgeId(mode) {
  if (mode === "chant") return "first_chant";
  if (mode === "texte") return "first_texte";
  if (mode === "paire") return "first_paire";
  if (mode === "groupes") return "first_groupes";
  return "";
}

export function onQuizFinished({ mode, score, total, isDaily, categoryId }) {
  const unlocked = [];
  const first = unlockBadge("first_play");
  if (first) unlocked.push(first);

  const catId = String(categoryId || "").trim();
  if (catId) {
    const catPlay = unlockBadge(`cat_play:${catId}`);
    if (catPlay) unlocked.push(catPlay);
    const domainId = quizDomain.get(catId);
    if (domainId && domainMeta.has(domainId)) {
      const domainPlay = unlockBadge(`domain_play:${domainId}`);
      if (domainPlay) unlocked.push(domainPlay);
    }

    const stats = readStats();
    if (!stats.playedCategories.includes(catId)) {
      stats.playedCategories.push(catId);
      writeStats(stats);
    }
    if (stats.playedCategories.length >= 3) {
      const explorer = unlockBadge("explorer_3");
      if (explorer) unlocked.push(explorer);
    }
    // Un « Tour du catalogue » déjà obtenu reste obtenu si le catalogue grandit.
    if (!ownsBadge("explorer_all") && catalogTourComplete(stats.playedCategories)) {
      const all = unlockBadge("explorer_all");
      if (all) unlocked.push(all);
    }
  }

  if (total > 0 && score === total) {
    const perfect = unlockBadge("perfect");
    if (perfect) unlocked.push(perfect);
    if (catId) {
      const catPerfect = unlockBadge(`cat_perfect:${catId}`);
      if (catPerfect) unlocked.push(catPerfect);
      const domainId = quizDomain.get(catId);
      if (domainId && domainMeta.has(domainId)) {
        const domainPerfect = unlockBadge(`domain_perfect:${domainId}`);
        if (domainPerfect) unlocked.push(domainPerfect);
      }
    }
    const stats = readStats();
    stats.perfectCount = Number(stats.perfectCount || 0) + 1;
    writeStats(stats);
    if (stats.perfectCount >= 5) {
      const b = unlockBadge("perfect_5");
      if (b) unlocked.push(b);
    }
    if (stats.perfectCount >= 25) {
      const b = unlockBadge("perfect_25");
      if (b) unlocked.push(b);
    }
  }

  const modeId = modeBadgeId(mode);
  if (modeId) {
    const modeBadge = unlockBadge(modeId);
    if (modeBadge) unlocked.push(modeBadge);
  }

  const streak = recordPlayDay();
  unlocked.push(...(streak.unlocked || []));

  if (isDaily) {
    /* daily accomplishments handled in saveDailyResult */
  }
  return unlocked.filter(Boolean);
}
