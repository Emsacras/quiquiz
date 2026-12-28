/** Défi du jour contrôlé par le serveur : question, correction et résultat. */

import { creditLine } from "./test-page.js";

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
    return { status: res.status, ok: res.ok, data };
  } catch {
    return { status: 0, ok: false, data: { error: "network" } };
  }
}

export const dailyApi = {
  today: () => call("/api/daily/today"),
  start: () => call("/api/daily/start", { method: "POST" }),
  question: () => call("/api/daily/question"),
  answer: (index, value) => call("/api/daily/answer", { method: "POST", body: { index, value } }),
  abandon: () => call("/api/daily/abandon", { method: "POST" }),
  result: () => call("/api/daily/result"),
  report: (index) => call("/api/daily/report", { method: "POST", body: { index } }),
};

export function dailyErrorMessage(error) {
  if (error === "images") return "Les images du défi ne se chargent pas. Réessaie dans un instant.";
  if (error === "stock") return "Le défi du jour n’est pas encore prêt.";
  if (error === "attempt") return "Tu n’as pas encore commencé le défi du jour.";
  if (error === "rate") return "Trop de demandes. Réessaie dans un instant.";
  return "Impossible de joindre le serveur. Réessaie dans un instant.";
}

export function formatDailyMs(ms) {
  const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
  const m = Math.floor(s / 60);
  return m <= 0 ? `${s}s` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

const pointsLabel = (n) => `${n} point${n > 1 ? "s" : ""}`;

export function dailyOutcome(result) {
  if (result.guest) return "Sans compte, ce défi ne rapporte pas de points.";
  const bonus = result.score === result.total ? " dont 10 pour le sans-faute" : "";
  return result.points ? `+${pointsLabel(result.points)}${bonus}` : "Aucun point cette fois.";
}

/** Texte et bouton du bloc Défi du jour de l’accueil. */
export function dailyPanel(payload, local) {
  const daily = payload?.daily;
  if (!daily) return { kicker: "10 questions · 1 essai", blurb: "Aujourd’hui : un quiz surprise", cta: "Jouer", done: false };
  if (daily.mode === "practice") {
    return local
      ? { kicker: "10 questions · sans points", blurb: `Déjà joué · ${local.score}/${local.total}`, cta: "Classement", done: true }
      : { kicker: "10 questions · sans points", blurb: `Aujourd’hui : ${daily.label}`, cta: "Jouer", done: false };
  }
  const kicker = payload.signedIn ? "10 questions · jusqu’à 30 points" : "10 questions · 1 essai";
  const mine = payload.mine;
  if (mine?.status === "active") {
    return { kicker, blurb: `En cours · question ${mine.index + 1} sur ${mine.total}`, cta: "Reprendre", done: false };
  }
  if (mine) {
    const points = mine.guest ? "" : ` · ${pointsLabel(mine.points)}`;
    return { kicker, blurb: `Déjà joué · ${mine.score}/${mine.total}${points}`, cta: "Résultat", done: true };
  }
  return { kicker, blurb: `Aujourd’hui : ${daily.label}`, cta: "Jouer", done: false };
}

function correctionLinks(h, item, deps) {
  const links = [deps.wikiLink(item.answer, item.nomScientifique), deps.ficheLink(item)].filter(Boolean);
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
  return links.length ? h("div", { class: "test-links" }, links) : null;
}

function latinLine(h, item) {
  return item.nomScientifique && item.nomScientifique !== item.answer
    ? h("p", { class: "meta test-latin", text: item.nomScientifique })
    : null;
}

export function renderDailyQuestion(h, question, deps) {
  const correction = deps.correction;
  const img = h("img", {
    class: "test-photo",
    src: question.imageUrl,
    alt: correction ? correction.answer : "Image à reconnaître",
    decoding: "async",
    referrerpolicy: "no-referrer",
    onError: () => deps.onImageError(),
  });
  const buttons = deps.optionButtons(question.choices, deps.onAnswer);
  if (correction) {
    for (const button of buttons) {
      button.disabled = true;
      const value = button.dataset.answer;
      if (value === correction.answer) {
        button.classList.add("is-correct");
        button.append(h("small", { text: "Bonne réponse" }));
      } else if (value === correction.given) {
        button.classList.add("is-wrong");
        button.append(h("small", { text: "Ton choix" }));
      }
    }
  }
  const last = question.index + 1 >= question.total;
  return h(
    "div",
    { class: correction ? "test-play daily-play is-answered" : "test-play daily-play" },
    correction
      ? null
      : h(
          "div",
          { class: "test-timer", role: "timer", "aria-label": "Temps restant" },
          h("div", { class: "test-timer-track", "aria-hidden": "true" }, h("span", { class: "test-timer-bar", "data-test-bar": "true" })),
          h("span", { class: "test-timer-value", "data-test-timer": "true" }),
        ),
    h("div", { class: "frame test-frame" }, img),
    correction ? creditLine(h, correction.credit) : null,
    deps.notice ? h("p", { class: "note", role: "alert", text: deps.notice }) : null,
    h("div", { class: "options", role: "group", "aria-label": "Réponses" }, buttons),
    correction
      ? h(
          "div",
          { class: correction.correct ? "feedback is-correct daily-feedback" : "feedback is-wrong daily-feedback", role: "status" },
          deps.feedbackHead(correction.correct),
          h("p", { class: "daily-answer", text: correction.answer }),
          latinLine(h, correction),
          !correction.given ? h("p", { text: "Le temps est écoulé." }) : null,
          correction.correct && !question.guest ? h("p", { class: "daily-gain", text: "+2 points" }) : null,
          correction.explication ? h("p", { text: correction.explication }) : null,
          correctionLinks(h, correction, deps),
        )
      : h("p", { class: "note test-hint", text: "Pas d’indice pendant le défi. La correction arrive après ta réponse." }),
    correction
      ? h(
          "div",
          { class: "quiz-actions" },
          h("button", {
            class: "btn daily-next",
            type: "button",
            text: last ? "Voir le résultat" : "Question suivante",
            onClick: deps.onNext,
          }),
        )
      : null,
    correction && last
      ? null
      : deps.confirmQuit
        ? h(
            "div",
            { class: "test-quit" },
            h("p", { text: question.guest ? "Arrêter le défi ? Les questions restantes compteront faux." : "Arrêter le défi ? Tu gardes les points déjà gagnés." }),
            h("button", { class: "btn secondary", type: "button", text: "Oui, arrêter", onClick: deps.onQuit }),
            h("button", { class: "btn", type: "button", text: "Continuer", onClick: deps.onCancelQuit }),
          )
        : h("button", { class: "text-btn test-quit-btn", type: "button", text: "Arrêter le défi", onClick: deps.onAskQuit }),
  );
}

export function renderDailyResult(h, result, deps) {
  const entries = result.leaderboard?.entries || [];
  const providers = deps.providers || {};
  return h(
    "div",
    { class: "test-result daily-result" },
    deps.unlocks || null,
    h(
      "section",
      { class: "qp-card test-score" },
      deps.mascot,
      h("p", { class: "score-xl", text: `${result.score}/${result.total}` }),
      h("p", { class: "test-outcome", text: dailyOutcome(result) }),
      result.claimed ? h("p", { class: "meta", text: "Ton défi joué sans compte a rejoint ton compte." }) : null,
      result.reason === "abandoned" ? h("p", { class: "meta", text: "Défi arrêté. Les questions restantes comptent faux." }) : null,
      result.totalMs ? h("p", { class: "meta", text: `Temps de réponse : ${formatDailyMs(result.totalMs)}` }) : null,
      result.guest
        ? h(
            "div",
            { class: "test-actions daily-claim" },
            h("p", {
              class: "qp-test-copy",
              text: result.pointsPossible
                ? `Connecte-toi aujourd’hui dans ce navigateur pour garder ${pointsLabel(result.pointsPossible)}.`
                : "Connecte-toi aujourd’hui dans ce navigateur pour garder ce résultat sur ton compte.",
            }),
            providers.steam ? h("button", { class: "btn", type: "button", text: "Continuer avec Steam", onClick: () => deps.onLogin("steam") }) : null,
            providers.google ? h("button", { class: "btn secondary", type: "button", text: "Continuer avec Google", onClick: () => deps.onLogin("google") }) : null,
          )
        : null,
      h("p", { class: "meta", text: "Nouveau défi à minuit, heure de Paris." }),
      h("div", { class: "test-actions" }, h("button", { class: "btn secondary", type: "button", text: "Accueil", onClick: deps.onHome })),
    ),
    h(
      "section",
      { class: "daily-ranking" },
      h("h2", { text: "Classement du jour" }),
      h("p", { class: "meta", text: `${result.label} · score puis temps` }),
      result.rank ? h("p", { class: "note", text: `Ta place : #${result.rank}` }) : null,
      !result.guest && !result.ranked
        ? h(
            "div",
            { class: "daily-join" },
            h("p", { class: "note", text: "Tu n’apparais pas au classement. Tes points sont gardés." }),
            h("button", { class: "btn secondary", type: "button", text: "Choisir d’apparaître", onClick: deps.onRanking }),
          )
        : null,
      entries.length
        ? h(
            "ol",
            { class: "daily-ranking-list" },
            entries.map((entry) =>
              h(
                "li",
                { class: entry.me ? "daily-ranking-row is-me" : "daily-ranking-row" },
                h("span", { class: "daily-rank", text: `#${entry.rank}` }),
                h("span", { class: "daily-name", text: entry.displayName || "Joueur" }),
                h("span", { class: "daily-score", text: `${entry.score}/${entry.total}` }),
                h("span", { class: "daily-time meta", text: formatDailyMs(entry.totalMs) }),
              ),
            ),
          )
        : h("p", { class: "meta", text: "Personne n’est encore au classement aujourd’hui." }),
    ),
    result.corrections.length ? h("h2", { class: "test-corrections-title", text: "Corrections" }) : null,
    h(
      "ol",
      { class: "test-corrections" },
      result.corrections.map((item) =>
        h(
          "li",
          { class: item.correct ? "test-correction is-ok" : "test-correction is-ko" },
          item.imageUrl ? h("img", { class: "test-thumb", src: item.imageUrl, alt: item.answer, loading: "lazy", decoding: "async" }) : null,
          h(
            "div",
            { class: "test-correction-body" },
            h("p", { class: "test-correction-title" }, h("span", { class: "test-mark", "aria-hidden": "true", text: item.correct ? "✓" : "✗" }), `${item.index + 1}. ${item.answer}`),
            latinLine(h, item),
            h("p", { class: "test-given", text: item.correct ? "Bonne réponse" : item.given ? `Ta réponse : ${item.given}` : "Pas de réponse" }),
            item.explication ? h("p", { class: "test-explain", text: item.explication }) : null,
            creditLine(h, item.credit),
            correctionLinks(h, item, deps),
          ),
        ),
      ),
    ),
  );
}

/** Déroulé d’un défi à l’écran. deps fournit l’affichage et les actions de l’application. */
export function createDailyFlow(deps) {
  const { h, view } = deps;
  let flow = { phase: "idle" };
  let timer = 0;

  const stopTimer = () => {
    clearInterval(timer);
    timer = 0;
  };
  const live = (current) => flow === current && deps.isOpen();

  function fail(current, res) {
    stopTimer();
    current.phase = "error";
    current.error = res.data?.error || "network";
    deps.remount();
  }

  async function loadResult(current) {
    stopTimer();
    const res = await dailyApi.result();
    if (!live(current)) return;
    if (!res.ok) return fail(current, res);
    current.phase = "result";
    current.result = res.data;
    deps.onResult(res.data);
    deps.remount();
    window.scrollTo(0, 0);
  }

  async function loadQuestion(current) {
    stopTimer();
    current.phase = "loading";
    const res = await dailyApi.question();
    if (!live(current)) return;
    if (!res.ok) return fail(current, res);
    if (res.data.status !== "active") return loadResult(current);
    Object.assign(current, {
      phase: "question",
      question: res.data,
      correction: null,
      score: res.data.score,
      endsAt: Date.now() + Math.max(0, res.data.deadline - res.data.serverNow),
      sending: false,
      confirmQuit: false,
      notice: "",
      retried: false,
    });
    deps.onUpdate(res.data);
    deps.remount();
    window.scrollTo(0, 0);
    paintTimer(current);
    timer = setInterval(() => paintTimer(current), 200);
  }

  function paintTimer(current) {
    if (!live(current) || current.phase !== "question") return stopTimer();
    const left = Math.max(0, current.endsAt - Date.now());
    const value = view.querySelector("[data-test-timer]");
    const bar = view.querySelector("[data-test-bar]");
    if (value) value.textContent = `${Math.ceil(left / 1000)} s`;
    if (bar) bar.style.width = `${Math.round((left / current.question.timeMs) * 100)}%`;
    view.querySelector(".test-timer")?.classList.toggle("is-low", left <= 5000);
    if (left <= 0 && !current.sending) void answer(null);
  }

  async function answer(value) {
    const current = flow;
    if (current.phase !== "question" || current.sending) return;
    current.sending = true;
    stopTimer();
    for (const button of view.querySelectorAll("[data-answer]")) button.disabled = true;
    const res = await dailyApi.answer(current.question.index, value);
    if (!live(current)) return;
    if (!res.ok) {
      if (res.data?.error === "stale" || res.data?.error === "closed") return loadQuestion(current);
      return fail(current, res);
    }
    current.phase = "correction";
    current.correction = res.data.correction;
    current.score = res.data.score;
    current.confirmQuit = false;
    current.notice = "";
    deps.onUpdate(res.data);
    deps.remount();
    view.querySelector(".daily-next")?.focus({ preventScroll: true });
    view.querySelector(".daily-next")?.scrollIntoView({ block: "nearest" });
  }

  async function quit() {
    const current = flow;
    stopTimer();
    current.phase = "loading";
    deps.remount();
    const res = await dailyApi.abandon();
    if (!live(current)) return;
    if (!res.ok) return fail(current, res);
    await loadResult(current);
  }

  async function report(item, button) {
    button.disabled = true;
    const res = await dailyApi.report(item.index);
    if (res.ok) {
      item.reported = true;
      button.textContent = "Photo signalée";
      return;
    }
    button.disabled = false;
    button.textContent = "Réessayer le signalement";
  }

  /** start : crée l’essai du jour. Sinon reprend ou montre le résultat. */
  async function open({ start = false } = {}) {
    stopTimer();
    const current = { phase: "loading", start };
    flow = current;
    deps.show();
    if (start) {
      const res = await dailyApi.start();
      if (!live(current)) return;
      if (!res.ok && res.data?.error !== "used") return fail(current, res);
      current.start = false;
    }
    await loadQuestion(current);
  }

  function leave() {
    stopTimer();
    flow = { phase: "idle" };
  }

  function onKey(event) {
    if (flow.phase !== "question" || event.metaKey || event.ctrlKey || event.altKey) return;
    const index = Number(event.key) - 1;
    const choice = Number.isInteger(index) ? flow.question.choices[index] : undefined;
    if (choice === undefined) return;
    event.preventDefault();
    void answer(choice);
  }

  function mount() {
    const current = flow;
    const shared = {
      wikiLink: deps.wikiLink,
      ficheLink: (item) => deps.ficheLink(current.question?.quizId || current.result?.quizId, item),
      onReport: (item, button) => void report(item, button),
    };
    if (current.phase === "question" || current.phase === "correction") {
      const question = current.question;
      deps.renderTop({
        kicker: `Défi du jour · ${question.label} · Score ${current.score}`,
        title: `Question ${question.index + 1} sur ${question.total}`,
      });
      deps.guardTop(() => {
        current.confirmQuit = true;
        deps.remount();
        view.querySelector(".test-quit")?.scrollIntoView({ block: "nearest" });
      });
      view.replaceChildren(
        renderDailyQuestion(h, question, {
          ...shared,
          optionButtons: deps.optionButtons,
          feedbackHead: deps.feedbackHead,
          correction: current.correction,
          notice: current.notice,
          confirmQuit: current.confirmQuit,
          onAnswer: (value) => void answer(value),
          onNext: () => {
            if (question.index + 1 >= question.total) void loadResult(current);
            else {
              current.phase = "loading";
              deps.remount();
              void loadQuestion(current);
            }
          },
          onImageError: () => {
            if (current.phase !== "question" || current.notice) return;
            const img = view.querySelector(".test-photo");
            if (!current.retried && img) {
              current.retried = true;
              img.src = `${question.imageUrl}?r=1`;
              return;
            }
            current.notice = "L’image ne s’affiche pas. Vérifie ta connexion.";
            deps.remount();
          },
          onAskQuit: () => {
            current.confirmQuit = true;
            deps.remount();
          },
          onCancelQuit: () => {
            current.confirmQuit = false;
            deps.remount();
          },
          onQuit: () => void quit(),
        }),
      );
      if (current.phase === "question") paintTimer(current);
      return;
    }
    if (current.phase === "result") {
      const result = current.result;
      deps.renderTop({ kicker: result.label, title: "Défi du jour", onBack: deps.onHome, backLabel: "Accueil" });
      view.replaceChildren(
        renderDailyResult(h, result, {
          ...shared,
          mascot: deps.mascot(result.score / result.total),
          unlocks: deps.unlocks?.(result),
          providers: deps.providers(),
          onRanking: deps.onRanking,
          onLogin: deps.onLogin,
          onHome: deps.onHome,
        }),
      );
      return;
    }
    if (current.phase === "error") {
      deps.renderTop({ title: "Défi du jour", onBack: deps.onHome, backLabel: "Accueil" });
      view.replaceChildren(
        h(
          "div",
          { class: "qp-card qp-test" },
          h("p", { role: "alert", text: dailyErrorMessage(current.error) }),
          h("button", {
            class: "btn",
            type: "button",
            text: current.error === "attempt" ? "Commencer le défi" : "Réessayer",
            onClick: () => void open({ start: current.start || current.error === "attempt" }),
          }),
        ),
      );
      return;
    }
    deps.renderTop({ title: "Défi du jour" });
    view.replaceChildren(h("p", { class: "lede", text: "Préparation du défi du jour…" }));
  }

  return { open, leave, mount, onKey };
}
