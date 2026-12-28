/** Recherche de l’accueil : quiz et contenu des quiz. Chargée à la demande. */

import { REGION_META } from "./catalog-nav.js";

export const MIN_QUERY = 2;

export function foldText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function gameId(leaf) {
  return String(leaf?.fichier || "")
    .replace(/^data\//, "")
    .replace(/\.json$/i, "");
}

/**
 * quizzes : [{ leaf, category }] où category peut manquer si le chargement a échoué.
 */
export function buildSearchIndex(quizzes) {
  const quizEntries = [];
  const entries = [];
  for (const { leaf, category } of quizzes) {
    const id = category?.id || gameId(leaf);
    const quiz = {
      id,
      leafId: leaf.id,
      file: leaf.fichier,
      title: leaf.nom,
      category: leaf.trail?.[0] || "",
    };
    const regions = (leaf.regions || []).map((region) => REGION_META[region]?.nom || region);
    quizEntries.push({
      quiz,
      name: foldText(`${leaf.nom} ${category?.categorie || ""}`),
      extra: foldText([leaf.description, quiz.category, ...regions].join(" ")),
    });
    const groups = new Map((category?.groupes || []).map((group) => [group.id, group.label]));
    for (const question of category?.questions || []) {
      if (!question?.nom_commun || !question?.nom_scientifique) continue;
      entries.push({
        quiz,
        question,
        title: question.nom_commun,
        name: foldText(question.nom_commun),
        extra: foldText([question.nom_scientifique, question.pays, groups.get(question.groupe)].join(" ")),
      });
    }
  }
  return { quizzes: quizEntries, entries };
}

function score(text, query, tokens) {
  if (!text) return 0;
  if (text === query) return 100;
  if (text.startsWith(query)) return 80;
  const padded = ` ${text}`;
  if (padded.includes(` ${query}`)) return 60;
  if (tokens.every((token) => padded.includes(` ${token}`))) return 40;
  return 0;
}

export function searchIndex(index, raw, { quizLimit = 6, entryLimit = 12 } = {}) {
  const query = foldText(raw);
  if (query.length < MIN_QUERY) return { quizzes: [], entries: [], totalEntries: 0 };
  const tokens = query.split(" ");

  const quizHits = new Map();
  for (const item of index.quizzes) {
    const value = score(item.name, query, tokens) || score(item.extra, query, tokens) / 2;
    if (value) quizHits.set(item.quiz.id, { ...item.quiz, score: value + 1000, matches: 0 });
  }

  const entryHits = [];
  const perQuiz = new Map();
  for (const item of index.entries) {
    const value = score(item.name, query, tokens) || score(item.extra, query, tokens) / 2;
    if (!value) continue;
    entryHits.push({ ...item, score: value });
    const hit = perQuiz.get(item.quiz.id) || { quiz: item.quiz, count: 0, best: 0 };
    hit.count += 1;
    hit.best = Math.max(hit.best, value);
    perQuiz.set(item.quiz.id, hit);
  }
  for (const hit of perQuiz.values()) {
    const existing = quizHits.get(hit.quiz.id);
    if (existing) existing.matches = hit.count;
    else quizHits.set(hit.quiz.id, { ...hit.quiz, score: hit.best, matches: hit.count });
  }

  const quizzes = [...quizHits.values()]
    .sort((a, b) => b.score - a.score || b.matches - a.matches || a.title.localeCompare(b.title, "fr"))
    .slice(0, quizLimit);
  entryHits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "fr"));
  return { quizzes, entries: entryHits.slice(0, entryLimit), totalEntries: entryHits.length };
}
