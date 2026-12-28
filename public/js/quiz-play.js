/**
 * Règles de partie partagées par les réparations de l'étape 1.
 * Les ids de quiz et les textes des fichiers de données restent inchangés.
 */

export function foldText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function textContainsAnswer(text, answer) {
  const foldedAnswer = foldText(answer).trim();
  if (!foldedAnswer) return false;
  return foldText(text).includes(foldedAnswer);
}

/** Clé d'affichage d'une carte à ranger. L'id du fichier de quiz ne change pas. */
export function sortCardKey(index) {
  return `sort-${index}`;
}

function countryDescriptionOf(question, countryDescriptions) {
  if (!countryDescriptions) return "";
  const country = String(question?.pays || question?.nom_commun || "").trim();
  if (!country) return "";
  if (typeof countryDescriptions.get === "function") {
    return String(countryDescriptions.get(country) || "");
  }
  return String(countryDescriptions[country] || "");
}

function isFlagQuestion(question, quizId) {
  return (
    quizId === "drapeaux-monde" ||
    question?.sourceQuizId === "drapeaux-monde" ||
    question?.mediaKind === "flag"
  );
}

function isCapitalQuestion(question, quizId) {
  return quizId === "capitales-monde" || question?.sourceQuizId === "capitales-monde";
}

/**
 * Texte du mode Description. Si la description donne la réponse,
 * on prend un texte déjà présent : l'indice, puis la description du pays.
 */
export function descriptionModeText(question, options = {}) {
  const description = String(question?.description || "");
  const quizId = String(options.quizId || "");
  if (!isFlagQuestion(question, quizId) && !isCapitalQuestion(question, quizId)) {
    return description;
  }
  const answer = question?.nom_commun || "";
  if (!textContainsAnswer(description, answer)) return description;

  const hint = String(question?.indice || "");
  if (hint && !textContainsAnswer(hint, answer)) return hint;

  const countryDescription = countryDescriptionOf(question, options.countryDescriptions);
  if (countryDescription && !textContainsAnswer(countryDescription, answer)) {
    return countryDescription;
  }
  return hint || description;
}

/** Rejouer ses erreurs ne doit pas écrire un record. */
export function shouldRecordTrainingScore(replayMissed) {
  return !replayMissed;
}

export function needsCountryDescriptions(question, quizId) {
  if (!isCapitalQuestion(question, quizId) && quizId !== "capitales-monde") return false;
  const text = descriptionModeText(question, { quizId });
  return textContainsAnswer(text, question?.nom_commun || "");
}

/** Identité d'une entrée dans une partie, sans toucher aux données. */
export function entryIdentity(question) {
  return [question?.sourceQuizId || "", question?.groupe || "", question?.id || "", question?.nom_scientifique || "", question?.nom_commun || ""]
    .map((value) => foldText(value).trim())
    .join("|");
}

/**
 * Remplaçants d'une partie : les entrées sans photo sont écartées pour cette
 * partie seulement. `pools` va du plus proche (même niveau) au plus large.
 */
export function createEntrySpares(pools, { shuffle = (list) => [...list], maxMisses = 6 } = {}) {
  const queue = [];
  const queued = new Set();
  for (const pool of pools || []) {
    for (const question of shuffle(pool || [])) {
      const key = entryIdentity(question);
      if (queued.has(key)) continue;
      queued.add(key);
      queue.push(question);
    }
  }
  const missing = new Set();
  let misses = 0;
  return {
    /** Faux quand trop d'échecs d'affilée font penser à une panne réseau. */
    miss(question) {
      if (misses >= maxMisses) return false;
      misses += 1;
      missing.add(entryIdentity(question));
      return true;
    },
    found() {
      misses = 0;
    },
    isMissing(question) {
      return missing.has(entryIdentity(question));
    },
    take(inUse, like = null) {
      const used = new Set((inUse || []).map(entryIdentity));
      const free = (question) => {
        const key = entryIdentity(question);
        return !used.has(key) && !missing.has(key);
      };
      let index = like ? queue.findIndex((question) => free(question) && question.groupe === like.groupe) : -1;
      if (index < 0) index = queue.findIndex(free);
      if (index < 0) return null;
      return queue.splice(index, 1)[0];
    },
  };
}
