/**
 * Examen blanc : tirage des questions de l’ancien test de validation.
 * Les anciens badges « Validé » sont effacés.
 */

export const VALIDATIONS_KEY = "quiquiz:validations:v1";

export function purgeLegacyValidations(storage) {
  try {
    (storage || globalThis.localStorage)?.removeItem(VALIDATIONS_KEY);
  } catch {
    /* stockage bloqué */
  }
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

/** Examen blanc d’un groupe : 10 questions, ou toutes si le groupe est plus petit. */
export function pickGroupTestQuestions(questions, groupId, rng = Math.random) {
  const id = String(groupId || "").trim();
  const pool = (Array.isArray(questions) ? questions : []).filter(
    (question) => String(question?.groupe || "") === id,
  );
  const size = Math.min(GROUP_TEST_SIZE, pool.length);
  return shuffleWith(pool, rng).slice(0, size);
}

/**
 * Examen blanc du quiz : 20 questions, en touchant chaque groupe et chaque difficulté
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
