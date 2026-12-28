/** Page unique d’un quiz : « Jouer », « Passer le test » et « Personnaliser ». */

import { GRAND_MIX_IDS, LEGACY_MIXES, REGION_META, collectAllLeaves, parseRegionSessionId } from "./catalog-nav.js";

export const DIFFICULTIES = [
  { id: "facile", label: "Facile" },
  { id: "moyen", label: "Moyen" },
  { id: "difficile", label: "Difficile" },
  { id: "melange", label: "Mélange" },
];

export const DEFAULT_DIFFICULTY = "facile";
const DIFFICULTY_PREFIX = "quiquiz:difficulty:";
const REGION_PREFIX = "quiquiz:region:";
const LAST_KEY = "quiquiz:last:v1";

function store(storage) {
  try {
    return storage || globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function read(key, storage) {
  try {
    return store(storage)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key, value, storage) {
  try {
    store(storage)?.setItem(key, value);
  } catch {
    // Le quiz reste jouable si le stockage est bloqué.
  }
}

export function isDifficulty(id) {
  return DIFFICULTIES.some((level) => level.id === id);
}

export function loadDifficulty(quizId, storage) {
  const raw = read(DIFFICULTY_PREFIX + quizId, storage);
  return isDifficulty(raw) ? raw : DEFAULT_DIFFICULTY;
}

export function saveDifficulty(quizId, difficulty, storage) {
  if (!quizId || !isDifficulty(difficulty)) return;
  write(DIFFICULTY_PREFIX + quizId, difficulty, storage);
}

export function loadMixRegion(mixId, storage) {
  return read(REGION_PREFIX + mixId, storage) || "";
}

export function saveMixRegion(mixId, regionId, storage) {
  if (!mixId) return;
  write(REGION_PREFIX + mixId, regionId || "", storage);
}

export function saveLastQuiz(quizId, storage, at = Date.now()) {
  if (!quizId) return;
  write(LAST_KEY, JSON.stringify({ quizId, at }), storage);
}

/**
 * Dernier quiz joué. Sans trace, reprend le dernier quiz découvert
 * dans les statistiques déjà enregistrées.
 */
export function loadLastQuiz(storage) {
  try {
    const last = JSON.parse(read(LAST_KEY, storage) || "null");
    if (typeof last?.quizId === "string" && last.quizId) return last.quizId;
  } catch {
    // Valeur illisible : on se rabat sur les statistiques.
  }
  try {
    const played = JSON.parse(read("quiquiz:stats:v1", storage) || "null")?.playedCategories;
    if (Array.isArray(played)) {
      const ids = played.filter((id) => typeof id === "string" && id);
      return ids[ids.length - 1] || "";
    }
  } catch {
    // Statistiques illisibles : rien à reprendre.
  }
  return "";
}

/** Niveau suivant proposé après une partie réussie à 80 % ou plus. */
export function nextDifficulty(difficulty, score, total) {
  if (!(total > 0) || score / total < 0.8) return "";
  if (difficulty === "facile") return "moyen";
  if (difficulty === "moyen") return "difficile";
  return "";
}

/**
 * « Tous » au départ. Toucher un groupe depuis « Tous » ne garde que lui.
 * Ensuite, toucher un autre groupe l’ajoute, et retirer le dernier revient à « Tous ».
 */
export function toggleGroupChoice(allIds, selectedIds, groupId) {
  const all = [...allIds];
  if (!all.includes(groupId)) return selectedIds.filter((id) => all.includes(id));
  const selected = new Set(selectedIds.filter((id) => all.includes(id)));
  if (!selected.size || selected.size === all.length) return [groupId];
  if (selected.has(groupId)) selected.delete(groupId);
  else selected.add(groupId);
  if (!selected.size) return all;
  return all.filter((id) => selected.has(id));
}

export function isAllGroups(allIds, selectedIds) {
  const selected = new Set(selectedIds);
  return allIds.every((id) => selected.has(id));
}

function gameId(leaf) {
  return String(leaf?.fichier || "")
    .replace(/^data\//, "")
    .replace(/\.json$/i, "");
}

function regionName(id) {
  return REGION_META[id]?.nom || id;
}

/**
 * Choix de région pour une page de quiz ou de mélange.
 * - switch : passe à un autre quiz ou mélange (oiseaux, mélanges régionaux).
 * - filter : filtre les quiz d’un Grand mélange.
 * Renvoie null quand il n’y a pas de choix.
 */
export function regionChoices(domains, { id, merged = false, groupIds = [] } = {}) {
  const leaves = collectAllLeaves(domains).filter((leaf) => leaf.fichier && !leaf.aVenir);
  const byId = new Map(leaves.map((leaf) => [leaf.id, leaf]));

  if (!merged) {
    const family = LEGACY_MIXES.oiseaux.leafIds.map((leafId) => byId.get(leafId)).filter(Boolean);
    const current = family.find((leaf) => gameId(leaf) === id || leaf.id === id);
    if (!current || family.length < 2) return null;
    return {
      kind: "switch",
      current: current.id,
      options: family.map((leaf) => ({
        id: leaf.id,
        label: regionName(leaf.regions[0]),
        file: leaf.fichier,
      })),
    };
  }

  const sessionRegion = parseRegionSessionId(id);
  if (sessionRegion) {
    const options = GRAND_MIX_IDS.filter((mixId) => parseRegionSessionId(mixId)).map((mixId) => ({
      id: mixId,
      label: regionName(parseRegionSessionId(mixId)),
      mixId,
    }));
    if (options.length < 2 || !options.some((option) => option.id === id)) return null;
    return { kind: "switch", current: id, options };
  }

  if (!GRAND_MIX_IDS.includes(id) && id !== LEGACY_MIXES.plantes.id) return null;
  const regions = new Map();
  for (const groupId of groupIds) {
    for (const region of byId.get(groupId)?.regions || []) {
      if (!regions.has(region)) regions.set(region, []);
      regions.get(region).push(groupId);
    }
  }
  const options = [...regions.entries()]
    .filter(([, ids]) => ids.length < groupIds.length)
    .map(([region, ids]) => ({ id: region, label: regionName(region), groupIds: ids }))
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));
  if (options.length < 2) return null;
  return { kind: "filter", options };
}

/** Groupes visibles pour la région filtrée. */
export function groupsInRegion(allIds, choices, regionId) {
  if (choices?.kind !== "filter" || !regionId) return [...allIds];
  const option = choices.options.find((item) => item.id === regionId);
  return option ? allIds.filter((id) => option.groupIds.includes(id)) : [...allIds];
}

export function restrictGroups(visibleIds, selectedIds) {
  const kept = visibleIds.filter((id) => selectedIds.includes(id));
  return kept.length ? kept : [...visibleIds];
}

export function playSummary({ modeLabel, difficultyLabel, countLabel, groupLabel, regionLabel, best }) {
  return [
    modeLabel,
    difficultyLabel,
    regionLabel,
    groupLabel,
    countLabel,
    best ? `Record ${best.score}/${best.total}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function chip(h, { key, label, count, selected, disabled, title, onClick }) {
  return h(
    "button",
    {
      class: selected ? "qp-chip is-selected" : "qp-chip",
      type: "button",
      "data-setting": key,
      "aria-pressed": selected == null ? undefined : selected ? "true" : "false",
      disabled: disabled ? true : undefined,
      title: title || undefined,
      onClick,
    },
    h("span", { text: label }),
    count != null ? h("span", { class: "qp-chip-count", text: String(count) }) : null,
  );
}

function setting(h, label, children, help) {
  return h(
    "div",
    { class: "qp-setting", role: "group", "aria-label": label },
    h("h3", { class: "qp-setting-title", text: label }),
    h("div", { class: "qp-chips" }, children),
    help ? h("p", { class: "qp-help", text: help }) : null,
  );
}

function shortcut(h, { label, detail, onClick, disabled, href }) {
  const body = [h("strong", { text: label }), h("span", { text: detail })];
  if (href && !disabled) {
    return h(
      "a",
      {
        class: "qp-shortcut",
        href,
        onClick: (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onClick();
        },
      },
      body,
    );
  }
  return h(
    "button",
    { class: "qp-shortcut", type: "button", disabled: disabled ? true : undefined, onClick },
    body,
  );
}

function header(h, model) {
  return h(
    "header",
    { class: "qp-head" },
    model.logo
      ? h("img", {
          class: "qp-logo",
          src: model.logo,
          alt: "",
          "aria-hidden": "true",
          decoding: "async",
          onError: (event) => event.currentTarget.remove(),
        })
      : null,
    h(
      "div",
      { class: "qp-head-copy" },
      h("h1", { text: model.title }),
      model.subtitle ? h("p", { class: "qp-subtitle", text: model.subtitle }) : null,
    ),
  );
}

export function renderQuizPage(h, model) {
  const play = h(
    "div",
    { class: "qp-play-block" },
    h("button", {
      class: "btn qp-play",
      type: "button",
      text: "Jouer",
      disabled: model.blocked ? true : undefined,
      onClick: model.onPlay,
    }),
    h("p", { class: "qp-summary", text: model.summary }),
    model.blocked ? h("p", { class: "note qp-note", text: model.blocked }) : null,
    model.notice ? h("p", { class: "note qp-note", text: model.notice }) : null,
  );

  const test = model.test
    ? h(
        "section",
        { class: "qp-card qp-test", "aria-label": "Test de validation" },
        h(
          "div",
          { class: "qp-test-head" },
          h("h2", { text: "Test de validation" }),
          model.test.validated ? h("span", { class: "validated-pastille", text: "Validé" }) : null,
        ),
        h("p", {
          class: "qp-test-copy",
          text: model.test.validated
            ? "Quiz validé. Tu peux retenter le test quand tu veux."
            : "Entraîne-toi, révise tes erreurs, puis passe le test.",
        }),
        h("button", {
          class: "btn qp-test-btn",
          type: "button",
          text: "Passer le test",
          onClick: model.test.onOpen,
        }),
        h("p", { class: "qp-summary", text: `${model.test.count} questions · sans faute pour valider` }),
      )
    : null;

  const panelId = "qp-custom-body";
  const custom = h(
    "section",
    { class: model.open ? "qp-card qp-custom is-open" : "qp-card qp-custom", "data-onboarding": "groups" },
    h(
      "button",
      {
        class: "qp-custom-toggle",
        type: "button",
        "data-setting": "toggle",
        "aria-expanded": model.open ? "true" : "false",
        "aria-controls": panelId,
        onClick: model.onToggle,
      },
      h("span", { text: "Personnaliser l’entraînement" }),
      h("span", { class: "qp-chevron", "aria-hidden": "true", text: "⌄" }),
    ),
    model.open ? renderSettings(h, model, panelId) : null,
  );

  const shortcuts = h(
    "div",
    { class: "qp-shortcuts" },
    model.shortcuts.map((item) => shortcut(h, item)),
  );

  return h(
    "div",
    { class: "quiz-page" },
    header(h, model),
    h("div", { class: "qp-main" }, play, test),
    h("div", { class: "qp-side" }, custom, shortcuts),
  );
}

function renderSettings(h, model, panelId) {
  const region = model.region
    ? setting(
        h,
        "Région",
        model.region.options.map((option) =>
          chip(h, {
            key: `region:${option.id}`,
            label: option.label,
            selected: option.id === model.region.current,
            onClick: () => model.region.onPick(option),
          }),
        ),
      )
    : null;

  const modes = setting(
    h,
    "Type de jeu",
    model.modes.map((mode) =>
      chip(h, {
        key: `mode:${mode.id}`,
        label: mode.label,
        selected: mode.id === model.mode,
        onClick: () => model.onMode(mode.id),
      }),
    ),
    model.modeHelp,
  );

  const levels = setting(
    h,
    "Difficulté",
    model.levels.map((level) =>
      chip(h, {
        key: `level:${level.id}`,
        label: level.label,
        selected: level.id === model.level,
        disabled: level.empty && level.id !== model.level,
        title: level.empty ? "Aucune question avec ces réglages" : level.help,
        onClick: () => model.onLevel(level.id),
      }),
    ),
    model.levelHelp,
  );

  const groups = model.groups.length
    ? setting(h, model.groupLegend, [
        chip(h, {
          key: "group:__all__",
          label: "Tous",
          count: model.groups.reduce((sum, group) => sum + group.count, 0),
          selected: model.allGroups,
          onClick: model.onAllGroups,
        }),
        ...model.groups.map((group) =>
          chip(h, {
            key: `group:${group.id}`,
            label: group.validated ? `${group.label} ✓` : group.label,
            count: group.count,
            selected: !model.allGroups && group.selected,
            title: group.validated ? "Validé" : undefined,
            onClick: () => model.onGroup(group.id),
          }),
        ),
      ])
    : null;

  const fish = model.safeFish
    ? setting(
        h,
        "Photos",
        chip(h, {
          key: "safe-fish",
          label: "Poissons vivants",
          selected: model.safeFish.enabled,
          onClick: () => model.safeFish.onToggle(!model.safeFish.enabled),
        }),
        "Uniquement des poissons vivants dans leur milieu, pas de poissons morts, de marché, de plat ou d’aquarium.",
      )
    : null;

  return h(
    "div",
    { class: "qp-custom-body", id: panelId },
    region,
    modes,
    levels,
    groups,
    fish,
    h("button", {
      class: "btn qp-play-custom",
      type: "button",
      text: "Jouer avec ces réglages",
      disabled: model.blocked ? true : undefined,
      onClick: model.onPlay,
    }),
    h("button", {
      class: "qp-reset",
      type: "button",
      "data-setting": "reset",
      text: "Revenir aux réglages de base",
      onClick: model.onReset,
    }),
  );
}

export function renderTestConfirm(h, model) {
  return h(
    "div",
    { class: "quiz-page qp-confirm" },
    header(h, model),
    h(
      "section",
      { class: "qp-card qp-test", "aria-label": "Test de validation" },
      h(
        "div",
        { class: "qp-test-head" },
        h("h2", { text: "Test de validation" }),
        model.validated ? h("span", { class: "validated-pastille", text: "Validé" }) : null,
      ),
      h(
        "ul",
        { class: "qp-rules" },
        h("li", { text: `${model.count} questions à choix multiple, tirées dans tout le quiz.` }),
        h("li", { text: "Sans indice, et la correction arrive à la fin." }),
        h("li", { text: "Il faut tout juste pour valider. Les tentatives sont illimitées." }),
      ),
      model.notice ? h("p", { class: "note qp-note", text: model.notice }) : null,
      h("button", {
        class: "btn qp-test-btn",
        type: "button",
        text: "Commencer le test",
        onClick: model.onStart,
      }),
      model.groups.length
        ? setting(
            h,
            model.groupLegend,
            model.groups.map((group) =>
              chip(h, {
                key: `test:${group.id}`,
                label: group.validated ? `${group.label} · Validé` : group.label,
                count: group.count,
                onClick: () => model.onGroup(group.id),
              }),
            ),
            "Tu peux aussi tester un seul groupe.",
          )
        : null,
    ),
  );
}
