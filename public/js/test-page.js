/** Tests contrôlés par le serveur : appels, tampons, règles, question et résultat. */

import { diplomaTitle } from "./diplome.js";

const REVIEWED_KEY = "quiquiz:test-reviewed:v1";

async function call(path, { method = "GET", body, keepalive = false } = {}) {
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      keepalive,
      headers: body ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  } catch {
    return { status: 0, ok: false, data: { error: "network" } };
  }
}

const base = (id) => `/api/tests/${encodeURIComponent(id)}`;

export const testApi = {
  stamps: () => call("/api/me/stamps"),
  status: (quizId) => call(`/api/tests/status/${encodeURIComponent(quizId)}`),
  create: (quizId, tier) => call("/api/tests", { method: "POST", body: { quizId, tier } }),
  question: (id) => call(`${base(id)}/question`),
  answer: (id, index, value) => call(`${base(id)}/answer`, { method: "POST", body: { index, value } }),
  imageError: (id, index) => call(`${base(id)}/image-error`, { method: "POST", body: { index } }),
  abandon: (id) => call(`${base(id)}/abandon`, { method: "POST", keepalive: true }),
  result: (id) => call(`${base(id)}/result`),
  report: (id, index) => call(`${base(id)}/report`, { method: "POST", body: { index } }),
};

export function testErrorMessage(error) {
  switch (error) {
    case "used":
      return "Tu as déjà tenté ce test aujourd’hui. Reviens après minuit, heure de Paris.";
    case "passed":
      return "Tu as déjà réussi ce test.";
    case "locked":
      return "Réussis d’abord le palier précédent.";
    case "stock":
      return "Ce test n’est pas encore ouvert.";
    case "active":
      return "Un autre test est en cours.";
    case "refunded":
      return "Le test a été interrompu par une panne. Ton essai t’est rendu.";
    case "Unauthorized":
      return "Connecte-toi pour passer le test.";
    case "session":
      return "Ce test n’est plus disponible.";
    default:
      return "Impossible de joindre le serveur. Réessaie dans un instant.";
  }
}

/** Prochain palier à passer, ou null si tous sont réussis. */
export function nextTier(status) {
  return (status?.tiers || []).find((tier) => !tier.passed && !tier.locked) || null;
}

export function tierStateLabel(tier) {
  if (tier.passed) return "Réussi";
  if (tier.locked) return "Verrouillé";
  if (tier.usedToday) return "Demain";
  return "À passer";
}

export function stamp(h, tier, { large = false } = {}) {
  const classes = ["stamp", `stamp--${tier.id}`, tier.passed ? "is-earned" : "is-empty", large ? "stamp--large" : ""];
  return h("span", { class: classes.filter(Boolean).join(" "), "aria-hidden": "true" }, h("span", { text: tier.label }));
}

export function renderTestCard(h, status, { onOpen, onResume }) {
  if (!status?.open || !status.tiers?.length) return null;
  const tier = nextTier(status);
  const active = status.active;
  const stamps = h(
    "ul",
    { class: "stamp-row" },
    status.tiers.map((item) =>
      h(
        "li",
        { class: "stamp-item", "aria-label": `${item.label} : ${tierStateLabel(item)}` },
        stamp(h, item),
        h("span", { class: "stamp-state", text: tierStateLabel(item) }),
      ),
    ),
  );

  let action = null;
  let summary = "";
  if (active) {
    action = h("button", { class: "btn qp-test-btn", type: "button", text: "Reprendre le test", onClick: () => onResume(active.id) });
    summary = "Un test est en cours et le temps continue.";
  } else if (!tier) {
    const last = status.tiers[status.tiers.length - 1];
    summary = `Tampon ${last.label} obtenu · meilleur score ${last.bestScore}/${last.total}`;
  } else if (tier.usedToday) {
    action = h("button", { class: "btn qp-test-btn", type: "button", text: "Essai déjà utilisé", disabled: true });
    summary = "Nouvel essai après minuit, heure de Paris.";
  } else {
    action = h("button", {
      class: "btn qp-test-btn",
      type: "button",
      text: `Passer le test ${tier.label}`,
      onClick: () => onOpen(tier.id),
    });
    summary = status.signedIn
      ? `${tier.total} questions · 1 essai aujourd’hui`
      : `${tier.total} questions · avec un compte`;
  }
  return h(
    "section",
    { class: "qp-card qp-test", "aria-label": "Tests du quiz" },
    stamps,
    action,
    h("p", { class: "qp-summary", text: summary }),
  );
}

function sectionRule(tier) {
  const labels = { qcm: "choix multiples", "close-qcm": "choix très proches", text: "réponses écrites" };
  return tier.sections
    .map((section) => `${section.count} ${labels[section.kind] || "questions"}, ${Math.round(section.timeMs / 1000)} secondes chacune`)
    .join(", puis ");
}

export function renderTestRules(h, model) {
  const { tier, header, signedIn, providers, notice, busy } = model;
  let actions;
  if (!signedIn) {
    actions = h(
      "div",
      { class: "test-actions" },
      h("p", { class: "qp-test-copy", text: "Un compte est nécessaire pour passer le test et garder ton tampon." }),
      providers.steam
        ? h("button", { class: "btn", type: "button", text: "Continuer avec Steam", onClick: () => model.onLogin("steam") })
        : null,
      providers.google
        ? h("button", { class: "btn secondary", type: "button", text: "Continuer avec Google", onClick: () => model.onLogin("google") })
        : null,
      !providers.steam && !providers.google
        ? h("p", { class: "note", text: "La connexion n’est pas disponible pour le moment." })
        : null,
    );
  } else {
    const blocked = tier.passed || tier.usedToday || tier.locked;
    actions = h(
      "div",
      { class: "test-actions" },
      blocked ? h("p", { class: "note", text: testErrorMessage(tier.passed ? "passed" : tier.locked ? "locked" : "used") }) : null,
      h("button", {
        class: "btn qp-test-btn",
        type: "button",
        text: busy ? "Préparation…" : "Commencer le test",
        disabled: blocked || busy ? true : undefined,
        onClick: model.onStart,
      }),
    );
  }
  return h(
    "div",
    { class: "quiz-page qp-confirm" },
    header,
    h(
      "section",
      { class: "qp-card qp-test", "aria-label": `Test ${tier.label}` },
      h("div", { class: "qp-test-head" }, h("h2", { class: "test-title", text: `Test ${tier.label}` }), stamp(h, tier)),
      h(
        "ul",
        { class: "qp-rules" },
        h("li", { text: `${sectionRule(tier)}.` }),
        h("li", { text: "Les questions sont tirées au hasard dans tout le quiz." }),
        h("li", { text: `Il faut ${tier.passScore} bonnes réponses sur ${tier.total}. Tu gagnes le tampon et ${tier.points} points.` }),
        tier.sections.some((section) => section.kind === "text")
          ? h("li", {
              text: model.scientific
                ? "Écris le nom complet, sans suggestion. Le nom scientifique est accepté."
                : "Écris le nom complet, sans suggestion.",
            })
          : null,
        h("li", { text: "Sans indice ni aide. La correction arrive à la fin." }),
        h("li", { text: "Un seul essai par jour, compté dès la première question. Il revient à minuit, heure de Paris." }),
        h("li", { text: "Quitter le test l’arrête, et les questions restantes comptent faux." }),
      ),
      notice ? h("p", { class: "note qp-note", role: "alert", text: notice }) : null,
      actions,
    ),
  );
}

function choiceView(h, question, { optionButtons, onAnswer }) {
  return h("div", { class: "options", role: "group", "aria-label": "Réponses" }, optionButtons(question.choices, onAnswer));
}

function writtenView(h, _question, { onAnswer, draft = "", onDraft, fieldLabel = "Ta réponse" }) {
  const input = h("input", {
    type: "text",
    class: "test-written-input",
    "data-test-input": "true",
    autocomplete: "off",
    autocorrect: "off",
    autocapitalize: "off",
    spellcheck: "false",
    enterkeyhint: "send",
    maxlength: "120",
    "aria-label": fieldLabel,
    placeholder: fieldLabel,
    value: draft,
    onInput: (event) => onDraft?.(event.currentTarget.value),
  });
  return h(
    "form",
    {
      class: "test-written",
      autocomplete: "off",
      onSubmit: (event) => {
        event.preventDefault();
        const value = input.value.trim();
        if (value) onAnswer(value);
        else input.focus();
      },
    },
    input,
    h("button", { class: "btn", type: "submit", text: "Valider" }),
  );
}

/** Affichage de la réponse selon le type de question. */
const ANSWER_VIEWS = {
  qcm: choiceView,
  "close-qcm": choiceView,
  text: writtenView,
};

export function renderTestQuestion(h, question, deps) {
  const img = h("img", {
    class: "test-photo",
    src: question.imageUrl,
    alt: "Image à reconnaître",
    decoding: "async",
    referrerpolicy: "no-referrer",
    onError: () => deps.onImageError(),
  });
  const timer = h("span", { class: "test-timer-value", "data-test-timer": "true" });
  const bar = h("span", { class: "test-timer-bar", "data-test-bar": "true" });
  const answerView = ANSWER_VIEWS[question.kind] || ANSWER_VIEWS.qcm;
  return h(
    "div",
    { class: "test-play" },
    h(
      "div",
      { class: "test-timer", role: "timer", "aria-label": "Temps restant" },
      h("div", { class: "test-timer-track", "aria-hidden": "true" }, bar),
      timer,
    ),
    h("div", { class: "frame test-frame" }, img),
    deps.notice ? h("p", { class: "note", role: "alert", text: deps.notice }) : null,
    answerView(h, question, deps),
    h("p", { class: "note test-hint", text: "Pas d’aide pendant le test. La correction arrive à la fin." }),
    deps.confirmQuit
      ? h(
          "div",
          { class: "test-quit" },
          h("p", { text: "Arrêter le test ? Les questions restantes compteront faux." }),
          h("button", { class: "btn secondary", type: "button", text: "Oui, arrêter", onClick: deps.onQuit }),
          h("button", { class: "btn", type: "button", text: "Continuer", onClick: deps.onCancelQuit }),
        )
      : h("button", { class: "text-btn test-quit-btn", type: "button", text: "Arrêter le test", onClick: deps.onAskQuit }),
  );
}

function safeUrl(value) {
  return /^https:\/\//i.test(String(value || "")) ? String(value) : "";
}

export function creditLine(h, credit) {
  if (!credit) return null;
  if (credit.label) {
    const href = safeUrl(credit.licenseUrl);
    return h(
      "p",
      { class: "credit test-credit" },
      href ? h("a", { href, target: "_blank", rel: "noopener noreferrer", text: credit.label }) : credit.label,
    );
  }
  const parts = [];
  if (credit.artist) parts.push(credit.artist);
  const licenseUrl = safeUrl(credit.licenseUrl);
  if (credit.license) {
    if (parts.length) parts.push(" · ");
    parts.push(
      licenseUrl
        ? h("a", { href: licenseUrl, target: "_blank", rel: "noopener noreferrer", text: credit.license })
        : credit.license,
    );
  }
  const page = safeUrl(credit.commonsPage);
  if (page) {
    if (parts.length) parts.push(" · ");
    parts.push(h("a", { href: page, target: "_blank", rel: "noopener noreferrer", text: "Source" }));
  }
  return parts.length ? h("p", { class: "credit test-credit" }, "Photo : ", parts) : null;
}

export function renderTestResult(h, result, deps) {
  const tier = result.tier;
  const missed = result.corrections.filter((item) => !item.correct && item.shown).length;
  const reason =
    result.reason === "abandoned"
      ? "Test arrêté. Les questions restantes comptent faux."
      : result.reason === "absent"
        ? "Test arrêté après plus d’une minute d’absence."
        : "";
  const outcome = result.passed
    ? result.pointsAwarded
      ? `Tampon ${tier.label} obtenu · +${result.pointsAwarded} points`
      : `Tampon ${tier.label} obtenu`
    : `Il fallait ${tier.passScore} bonnes réponses. Nouvel essai après minuit, heure de Paris.`;

  const items = result.corrections.map((item) => {
    const given = item.correct
      ? "Bonne réponse"
      : !item.shown
        ? "Question non jouée"
        : item.given
          ? `Ta réponse : ${item.given}`
          : "Pas de réponse";
    const links = [];
    const wiki = deps.wikiLink(item.answer, item.nomScientifique);
    if (wiki) links.push(wiki);
    const fiche = deps.ficheLink(item);
    if (fiche) links.push(fiche);
    if (item.reportable) {
      links.push(
        h("button", {
          class: "text-btn",
          type: "button",
          text: item.reported ? "Photo signalée" : "Signaler la photo",
          disabled: item.reported ? true : undefined,
          onClick: (event) => deps.onReport(item, event.currentTarget),
        }),
      );
    }
    return h(
      "li",
      { class: item.correct ? "test-correction is-ok" : "test-correction is-ko" },
      item.imageUrl
        ? h("img", { class: "test-thumb", src: item.imageUrl, alt: item.answer, loading: "lazy", decoding: "async" })
        : null,
      h(
        "div",
        { class: "test-correction-body" },
        h("p", { class: "test-correction-title" }, h("span", { class: "test-mark", "aria-hidden": "true", text: item.correct ? "✓" : "✗" }), `${item.index + 1}. ${item.answer}`),
        item.nomScientifique && item.nomScientifique !== item.answer
          ? h("p", { class: "meta test-latin", text: item.nomScientifique })
          : null,
        h("p", { class: "test-given", text: given }),
        item.explication ? h("p", { class: "test-explain", text: item.explication }) : null,
        creditLine(h, item.credit),
        links.length ? h("div", { class: "test-links" }, links) : null,
      ),
    );
  });

  return h(
    "div",
    { class: "test-result" },
    h(
      "section",
      { class: "qp-card test-score" },
      stamp(h, { ...tier, passed: result.passed }, { large: true }),
      h("p", { class: "score-xl", text: `${result.score}/${result.total}` }),
      h("p", { class: "test-outcome", text: outcome }),
      result.diploma
        ? h("p", { class: "test-outcome", text: `Cui-Cui te remet le ${diplomaTitle(result.diploma.category).replace(/^D/, "d")}.` })
        : null,
      reason ? h("p", { class: "meta", text: reason }) : null,
      missed
        ? h("p", { class: "meta", text: `${missed} erreur${missed > 1 ? "s" : ""} ajoutée${missed > 1 ? "s" : ""} à tes cartes à réviser.` })
        : null,
      h(
        "div",
        { class: "test-actions" },
        result.diploma ? h("button", { class: "btn", type: "button", text: "Voir mon diplôme", onClick: deps.onDiploma }) : null,
        deps.canRevise ? h("button", { class: "btn", type: "button", text: "Réviser mes erreurs", onClick: deps.onRevise }) : null,
        h("button", { class: "btn secondary", type: "button", text: "Retour au quiz", onClick: deps.onBack }),
      ),
    ),
    h("h2", { class: "test-corrections-title", text: "Corrections" }),
    h("ol", { class: "test-corrections" }, items),
  );
}

/** Erreurs à verser dans les cartes à réviser, une seule fois par test. */
export function takeTestMistakes(result, storage) {
  let seen = [];
  try {
    storage = storage || globalThis.localStorage;
    seen = JSON.parse(storage.getItem(REVIEWED_KEY) || "[]");
    if (!Array.isArray(seen)) seen = [];
  } catch {
    seen = [];
  }
  if (seen.includes(result.id)) return [];
  try {
    storage.setItem(REVIEWED_KEY, JSON.stringify([...seen, result.id].slice(-50)));
  } catch {
    /* stockage bloqué */
  }
  return result.corrections
    .filter((item) => !item.correct && item.shown)
    .map((item) => ({ nom_commun: item.answer, nom_scientifique: item.nomScientifique, explication: item.explication }));
}
