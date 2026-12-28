/** Classements par points et participation au choix. */

import { formatDailyMs } from "./daily-page.js";

export const PERIODS = [
  { id: "week", label: "Semaine", mine: "Tes points cette semaine" },
  { id: "month", label: "Mois", mine: "Tes points ce mois-ci" },
  { id: "all", label: "Toujours", mine: "Tes points depuis toujours" },
];

async function call(path, { method = "GET", body } = {}) {
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "network" } };
  }
}

export const rankingApi = {
  load: (period) => call(`/api/leaderboard?period=${encodeURIComponent(period)}`),
  save: (body) => call("/api/me/leaderboard", { method: "PUT", body }),
};

export function pseudoErrorMessage(error) {
  switch (error) {
    case "taken":
      return "Ce pseudo est déjà pris. Choisis-en un autre.";
    case "length":
      return "Le pseudo doit faire entre 2 et 20 caractères.";
    case "chars":
      return "Utilise des lettres, des chiffres, des espaces, des points ou des tirets.";
    case "pseudo":
      return "Choisis d’abord un pseudo.";
    case "rate":
      return "Trop de changements. Réessaie dans une minute.";
    default:
      return "Impossible d’enregistrer. Réessaie dans un instant.";
  }
}

const dayOf = (key) => new Date(`${key}T12:00:00Z`);
const fmt = (key, options) => dayOf(key).toLocaleDateString("fr-FR", { ...options, timeZone: "UTC" });
const dayNumber = (key) => {
  const n = dayOf(key).getUTCDate();
  return n === 1 ? "1er" : String(n);
};

export function periodLabel(board) {
  if (board.period === "week" && board.from && board.to) {
    const month = (key) => fmt(key, { month: "long" });
    const start = month(board.from) === month(board.to) ? dayNumber(board.from) : `${dayNumber(board.from)} ${month(board.from)}`;
    return `Du lundi ${start} au dimanche ${dayNumber(board.to)} ${month(board.to)}, heure de Paris`;
  }
  if (board.period === "month" && board.from) {
    const label = fmt(board.from, { month: "long", year: "numeric" });
    return `${label.charAt(0).toUpperCase()}${label.slice(1)}, heure de Paris`;
  }
  return "Depuis toujours";
}

const points = (n) => `${Number(n || 0).toLocaleString("fr-FR")} pts`;

function row(h, entry) {
  return h(
    "li",
    { class: entry.me ? "lb-row is-me" : "lb-row" },
    h("span", { class: "lb-rank", text: String(entry.rank) }),
    h("span", { class: "lb-name", text: entry.me ? `${entry.pseudo} (toi)` : entry.pseudo }),
    h("span", { class: "lb-points", text: points(entry.points) }),
  );
}

function boardList(h, board) {
  const entries = board.entries || [];
  if (!entries.length) {
    return h("p", { class: "lb-empty", text: "Personne n’est encore au classement sur cette période." });
  }
  const rows = entries.map((entry) => row(h, entry));
  if (board.me?.rank && !entries.some((entry) => entry.me)) {
    rows.push(h("li", { class: "lb-gap", "aria-hidden": "true", text: "…" }));
    rows.push(row(h, { rank: board.me.rank, pseudo: board.me.pseudo, points: board.me.points, me: true }));
  }
  return h("ol", { class: "lb-list", "aria-label": "Classement" }, rows);
}

function myPoints(h, board, period) {
  const me = board.me;
  const lines = me.breakdown || [];
  return h(
    "section",
    { class: "lb-card lb-mine" },
    h("h2", { text: period.mine }),
    lines.length
      ? h(
          "ul",
          { class: "lb-breakdown" },
          lines.map((line) => h("li", {}, h("span", { text: line.label }), h("strong", { text: Number(line.points).toLocaleString("fr-FR") }))),
        )
      : h("p", { class: "meta", text: "Aucun point sur cette période. Passe un test ou joue le défi du jour." }),
    !me.optedIn && me.points > 0 ? h("p", { class: "meta", text: `Total : ${points(me.points)}. Toi seul les vois.` }) : null,
    me.optedIn && !me.points ? h("p", { class: "meta", text: "Tu apparaîtras dès tes premiers points." }) : null,
  );
}

function dailySection(h, model) {
  const { daily, dailyMine } = model;
  const entries = daily?.entries || [];
  return h(
    "section",
    { class: model.dailyOpen ? "carnet-section is-open lb-daily" : "carnet-section lb-daily" },
    h(
      "button",
      {
        class: "carnet-section-toggle",
        type: "button",
        "aria-expanded": model.dailyOpen ? "true" : "false",
        "aria-controls": "lb-daily-body",
        "data-lb-daily": "true",
        onClick: model.onToggleDaily,
      },
      h("span", { class: "carnet-section-copy" }, h("strong", { text: "Classement du défi du jour" }), h("span", { text: "Score, puis temps" })),
      h("span", { class: "carnet-chevron", "aria-hidden": "true", text: "›" }),
    ),
    model.dailyOpen
      ? h(
          "div",
          { class: "carnet-section-body", id: "lb-daily-body" },
          daily?.label ? h("p", { class: "meta", text: daily.label }) : null,
          dailyMine
            ? h("p", { class: "note", text: `Ton défi : ${dailyMine.score}/${dailyMine.total}${dailyMine.totalMs ? ` · ${formatDailyMs(dailyMine.totalMs)}` : ""}` })
            : h("p", { class: "meta", text: "Tu n’as pas encore joué le défi aujourd’hui." }),
          entries.length
            ? h(
                "ol",
                { class: "lb-list lb-list--inner" },
                entries.map((entry) =>
                  h(
                    "li",
                    { class: entry.me ? "lb-row is-me" : "lb-row" },
                    h("span", { class: "lb-rank", text: String(entry.rank) }),
                    h("span", { class: "lb-name", text: entry.me ? `${entry.displayName} (toi)` : entry.displayName }),
                    h("span", { class: "lb-points", text: `${entry.score}/${entry.total} · ${formatDailyMs(entry.totalMs)}` }),
                  ),
                ),
              )
            : h("p", { class: "meta", text: daily ? "Personne n’est encore au classement aujourd’hui." : "Classement indisponible pour le moment." }),
        )
      : null,
  );
}

function participation(h, model) {
  const me = model.board.me;
  if (!me) {
    const providers = model.providers || {};
    return h(
      "section",
      { class: "lb-card lb-join" },
      h("h2", { text: "Apparaître au classement" }),
      h("p", { class: "meta", text: "Connecte-toi pour gagner des points et choisir d’apparaître au classement." }),
      h(
        "div",
        { class: "lb-actions" },
        providers.steam ? h("button", { class: "btn", type: "button", text: "Continuer avec Steam", onClick: () => model.onLogin("steam") }) : null,
        providers.google ? h("button", { class: "btn secondary", type: "button", text: "Continuer avec Google", onClick: () => model.onLogin("google") }) : null,
      ),
    );
  }
  const on = me.optedIn || model.editing === "join";
  const detail = me.optedIn
    ? h(
        "span",
        { class: "lb-join-detail" },
        `Pseudo : ${me.pseudo} · `,
        h("button", { class: "text-btn lb-edit", type: "button", text: "modifier", "data-lb-edit": "true", onClick: () => model.onEdit("edit") }),
      )
    : h("span", { class: "lb-join-detail", text: "Tu n’apparais dans aucun classement." });

  let form = null;
  if (model.editing) {
    const input = h("input", {
      type: "text",
      class: "test-written-input lb-input",
      id: "lb-pseudo",
      "data-lb-pseudo": "true",
      maxlength: "20",
      autocomplete: "off",
      spellcheck: "false",
      value: model.draft,
      onInput: (event) => model.onDraft(event.currentTarget.value),
    });
    form = h(
      "form",
      {
        class: "lb-form",
        onSubmit: (event) => {
          event.preventDefault();
          model.onSave(input.value);
        },
      },
      h("label", { for: "lb-pseudo", text: "Ton pseudo au classement" }),
      input,
      h("p", { class: "meta", text: "Ce pseudo sera visible par tous. Évite ton vrai nom." }),
      h(
        "div",
        { class: "lb-actions" },
        h("button", { class: "btn", type: "submit", disabled: model.busy ? true : undefined, text: model.editing === "join" ? "Apparaître" : "Enregistrer" }),
        h("button", { class: "btn secondary", type: "button", text: "Annuler", onClick: model.onCancel }),
      ),
    );
  }

  return h(
    "section",
    { class: "lb-card lb-join" },
    h(
      "div",
      { class: "lb-join-head" },
      h("div", { class: "lb-join-copy" }, h("h2", { id: "lb-join-label", text: "Apparaître au classement" }), detail),
      h(
        "button",
        {
          class: on ? "qp-switch lb-switch is-on" : "qp-switch lb-switch",
          type: "button",
          role: "switch",
          "aria-checked": on ? "true" : "false",
          "aria-labelledby": "lb-join-label",
          "data-lb-switch": "true",
          disabled: model.busy ? true : undefined,
          onClick: () => model.onSwitch(!on),
        },
        h("span", { class: "qp-switch-knob", "aria-hidden": "true" }),
      ),
    ),
    form,
    model.error ? h("p", { class: "note lb-error", role: "alert", text: model.error }) : null,
  );
}

export function renderClassement(h, model) {
  const board = model.board;
  const period = PERIODS.find((item) => item.id === board.period) || PERIODS[0];
  return h(
    "div",
    { class: "lb" },
    h(
      "div",
      { class: "lb-main" },
      h(
        "div",
        { class: "carnet-tabs lb-tabs", role: "tablist", "aria-label": "Période du classement" },
        PERIODS.map((item) =>
          h("button", {
            class: item.id === model.period ? "carnet-tab is-selected" : "carnet-tab",
            type: "button",
            role: "tab",
            "aria-selected": item.id === model.period ? "true" : "false",
            "data-lb-period": item.id,
            text: item.label,
            onClick: () => model.onPeriod(item.id),
          }),
        ),
      ),
      h("p", { class: "meta lb-period", text: periodLabel(board) }),
      boardList(h, board),
    ),
    h("div", { class: "lb-side" }, board.me ? myPoints(h, board, period) : null, dailySection(h, model), participation(h, model)),
  );
}
