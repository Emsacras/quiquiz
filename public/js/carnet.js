/** Mon carnet : une page de cahier par catégorie, trois tampons par quiz. */

import { collectLeaves, playableLeaves } from "./catalog-nav.js";

export const STAMP_TIERS = [
  { id: "bronze", label: "Bronze", letter: "B" },
  { id: "argent", label: "Argent", letter: "A" },
  { id: "or", label: "Or", letter: "O" },
];

const SHORT_NAMES = {
  animaux: "Animaux",
  "plantes-champignons": "Plantes",
  geographie: "Géographie",
  "sciences-terre": "Sciences",
  france: "France",
  "vie-quotidienne": "Quotidien",
  ecritures: "Écritures",
};

function gameId(leaf) {
  return (
    String(leaf?.fichier || "")
      .replace(/^data\//, "")
      .replace(/\.json$/i, "") || String(leaf?.id || "")
  );
}

/** Pages du carnet, avec les tampons reçus du serveur. */
export function notebookPages(domains, stamps = []) {
  const earned = new Map();
  for (const stamp of Array.isArray(stamps) ? stamps : []) {
    if (stamp?.quizId && stamp.tier) earned.set(`${stamp.quizId}:${stamp.tier}`, stamp);
  }
  return (domains || [])
    .map((domain) => {
      const rows = playableLeaves(collectLeaves(domain)).map((leaf) => {
        const quizId = gameId(leaf);
        return {
          quizId,
          name: leaf.nom || quizId,
          stamps: STAMP_TIERS.map((tier) => {
            const stamp = earned.get(`${quizId}:${tier.id}`);
            return { ...tier, earned: Boolean(stamp), day: stamp?.day || "" };
          }),
        };
      });
      const gold = rows.filter((row) => row.stamps.some((stamp) => stamp.id === "or" && stamp.earned)).length;
      return {
        id: domain.id,
        name: domain.nom || domain.id,
        shortName: SHORT_NAMES[domain.id] || domain.nom || domain.id,
        rows,
        gold,
      };
    })
    .filter((page) => page.rows.length);
}

export function stampTotals(pages) {
  let earned = 0;
  let total = 0;
  for (const page of pages) {
    for (const row of page.rows) {
      total += row.stamps.length;
      earned += row.stamps.filter((stamp) => stamp.earned).length;
    }
  }
  return { earned, total };
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count > 1 ? many : one}`;
}

export function notebookSummary({ stamps, streak }) {
  const parts = [];
  if (stamps) parts.push(`${plural(stamps.earned, "tampon")} sur ${stamps.total}`);
  const series = streak > 0 ? `série de ${plural(streak, "jour")}` : "aucune série en cours";
  parts.push(stamps ? series : series[0].toUpperCase() + series.slice(1));
  return parts.join(" · ");
}

/** Regroupe les cartes à réviser par quiz. */
export function reviewGroups(cards) {
  const groups = new Map();
  for (const card of cards) groups.set(card.categoryId, (groups.get(card.categoryId) || 0) + 1);
  return [...groups].map(([categoryId, count]) => ({ categoryId, count }));
}

function formatDay(day) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

function miniStamp(h, stamp) {
  const label = stamp.earned
    ? `${stamp.label} réussi${stamp.day ? ` le ${formatDay(stamp.day)}` : ""}`
    : `${stamp.label} à passer`;
  return h("span", {
    class: `stamp stamp--${stamp.id} stamp--mini ${stamp.earned ? "is-earned" : "is-empty"}`,
    role: "img",
    "aria-label": label,
    title: label,
    text: stamp.letter,
  });
}

function notebook(h, model) {
  const page = model.pages.find((item) => item.id === model.current) || model.pages[0];
  if (!page) return null;
  const tabs = h(
    "div",
    { class: "carnet-tabs", role: "tablist", "aria-label": "Pages du carnet" },
    model.pages.map((item) =>
      h("button", {
        class: item.id === page.id ? "carnet-tab is-selected" : "carnet-tab",
        type: "button",
        role: "tab",
        id: `carnet-tab-${item.id}`,
        "aria-selected": item.id === page.id ? "true" : "false",
        "aria-controls": "carnet-page",
        "data-carnet-tab": item.id,
        text: item.shortName,
        onClick: () => model.onPage(item.id),
      }),
    ),
  );
  const sheet = h(
    "section",
    { class: "carnet-sheet", id: "carnet-page", role: "tabpanel", "aria-labelledby": `carnet-tab-${page.id}` },
    h("h2", { class: "carnet-sheet-title", text: page.name }),
    model.error ? h("p", { class: "note", role: "alert", text: model.error }) : null,
    h(
      "ul",
      { class: "carnet-rows" },
      page.rows.map((row) =>
        h(
          "li",
          { class: "carnet-row" },
          h("a", {
            class: "carnet-quiz",
            href: `#/quiz/${row.quizId}/levels`,
            text: row.name,
            onClick: (event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              model.onQuiz(row.quizId);
            },
          }),
          h("span", { class: "carnet-stamps" }, row.stamps.map((stamp) => miniStamp(h, stamp))),
        ),
      ),
    ),
  );
  const diploma = model.diploma ? model.diploma(page) : null;
  return h("div", { class: "carnet-book" }, tabs, sheet, diploma);
}

function section(h, item, model) {
  const open = model.open.has(item.id);
  return h(
    "section",
    { class: open ? "carnet-section is-open" : "carnet-section" },
    h(
      "button",
      {
        class: "carnet-section-toggle",
        type: "button",
        "aria-expanded": open ? "true" : "false",
        "aria-controls": `carnet-${item.id}`,
        "data-carnet-section": item.id,
        onClick: () => model.onSection(item.id),
      },
      h("span", { class: "carnet-section-copy" }, h("strong", { text: item.title }), h("span", { text: item.detail })),
      h("span", { class: "carnet-chevron", "aria-hidden": "true", text: "›" }),
    ),
    open ? h("div", { class: "carnet-section-body", id: `carnet-${item.id}` }, item.body()) : null,
  );
}

export function renderCarnet(h, model) {
  return h(
    "div",
    { class: model.signedIn ? "carnet is-signed-in" : "carnet" },
    h("p", { class: "meta carnet-summary", text: model.summary }),
    model.signedIn ? notebook(h, model) : null,
    h("div", { class: "carnet-sections" }, model.sections.map((item) => section(h, item, model))),
  );
}
