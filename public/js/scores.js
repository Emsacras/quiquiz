const PREFIX = "quiquiz:score:";
const LEGACY_PREFIX = "birdquiz:score:";

function storageKey(categoryId, difficulty, mode, prefix = PREFIX) {
  const base = `${prefix}${categoryId}:${difficulty}`;
  if (!mode || mode === "qcm") return base;
  return `${base}:${mode}`;
}

function readBest(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Number.isInteger(data?.score) || !Number.isInteger(data?.total) || data.total <= 0) {
      return null;
    }
    return { score: data.score, total: data.total };
  } catch {
    return null;
  }
}

export function getBest(categoryId, difficulty, mode) {
  const current = readBest(storageKey(categoryId, difficulty, mode, PREFIX));
  if (current) return current;
  const legacy = readBest(storageKey(categoryId, difficulty, mode, LEGACY_PREFIX));
  if (legacy) {
    try {
      localStorage.setItem(storageKey(categoryId, difficulty, mode, PREFIX), JSON.stringify(legacy));
    } catch {
      /* ignore */
    }
  }
  return legacy;
}

const SCORE_DIFFICULTIES = new Set(["facile", "moyen", "difficile", "melange"]);

function readBestFrom(storage, key) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Number.isInteger(data?.score) || !Number.isInteger(data?.total) || data.total <= 0) {
      return null;
    }
    return { score: data.score, total: data.total };
  } catch {
    return null;
  }
}

/** Tous les records lisibles, y compris l’ancien préfixe birdquiz. */
export function listBests(storage = globalThis.localStorage) {
  const out = [];
  if (!storage || typeof storage.length !== "number" || typeof storage.key !== "function") return out;
  const seen = new Set();
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key) continue;
    const prefix = key.startsWith(PREFIX) ? PREFIX : key.startsWith(LEGACY_PREFIX) ? LEGACY_PREFIX : "";
    if (!prefix) continue;
    const rest = key.slice(prefix.length);
    const parts = rest.split(":");
    if (parts.length < 2 || parts.length > 3) continue;
    const [categoryId, difficulty, mode = "qcm"] = parts;
    if (!categoryId || !SCORE_DIFFICULTIES.has(difficulty)) continue;
    const id = `${categoryId}:${difficulty}:${mode || "qcm"}`;
    if (seen.has(id)) continue;
    const best =
      readBestFrom(storage, storageKey(categoryId, difficulty, mode || "qcm", PREFIX)) ||
      readBestFrom(storage, storageKey(categoryId, difficulty, mode || "qcm", LEGACY_PREFIX));
    if (!best) continue;
    seen.add(id);
    out.push({ categoryId, difficulty, mode: mode || "qcm", score: best.score, total: best.total });
  }
  return out.sort(
    (a, b) => a.categoryId.localeCompare(b.categoryId, "fr") || a.difficulty.localeCompare(b.difficulty),
  );
}

export function recordScore(categoryId, difficulty, score, total, mode) {
  const previous = getBest(categoryId, difficulty, mode);
  const ratio = total > 0 ? score / total : 0;
  const previousRatio = previous ? previous.score / previous.total : -1;
  const improved =
    !previous || ratio > previousRatio || (ratio === previousRatio && score > previous.score);
  const best = improved ? { score, total } : previous;

  if (improved) {
    try {
      localStorage.setItem(storageKey(categoryId, difficulty, mode, PREFIX), JSON.stringify(best));
    } catch {
      // Le quiz reste jouable si le navigateur bloque le stockage.
    }
  }

  return { improved, best, previous };
}
