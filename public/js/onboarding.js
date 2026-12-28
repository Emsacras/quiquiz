/** Écran de bienvenue, montré une seule fois. */

const STORAGE_KEY = "quiquiz:onboarding:v2";

export const WELCOME_POINTS = [
  ["S’entraîner", "Choisis une catégorie puis un quiz. «\u00a0Personnaliser l’entraînement\u00a0» change le type de jeu ou la difficulté."],
  ["Mon carnet", "Passe les tests Bronze, Argent et Or pour gagner des tampons."],
  ["Classement", "Joue le défi du jour et gagne des points avec un compte."],
];

function done() {
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function shouldShowOnboarding() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "1";
  } catch {
    return true;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function startOnboarding() {
  const root = document.getElementById("onboarding");
  if (!root || !shouldShowOnboarding()) return;

  const panel = el("div", "onboarding-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "onboarding-title");

  const img = el("img", "onboarding-mascot");
  img.src = "assets/mascot/love.webp";
  img.alt = "Cui-Cui";
  img.width = 120;
  img.height = 125;

  const bubble = el("div", "onboarding-bubble");
  const title = el("h2", "onboarding-title", "Bienvenue sur QuiQuiz !");
  title.id = "onboarding-title";
  const list = el("ul", "onboarding-list");
  for (const [label, text] of WELCOME_POINTS) {
    const item = el("li", "onboarding-item");
    item.append(el("strong", "onboarding-label", label), el("span", "onboarding-text", text));
    list.append(item);
  }
  bubble.append(title, el("p", "onboarding-text", "Moi, c’est Cui-Cui. Ici, on reconnaît la nature et le monde en images."), list);

  const actions = el("div", "onboarding-actions");
  const start = el("button", "btn onboarding-start", "C’est parti !");
  start.type = "button";
  actions.append(start);
  bubble.append(actions);

  const finish = () => {
    done();
    document.removeEventListener("keydown", onKey);
    root.hidden = true;
    root.replaceChildren();
  };
  const onKey = (event) => {
    if (event.key === "Escape") finish();
    if (event.key === "Tab") {
      event.preventDefault();
      start.focus();
    }
  };
  start.addEventListener("click", finish);
  document.addEventListener("keydown", onKey);

  panel.append(img, bubble);
  root.replaceChildren(panel);
  root.hidden = false;
  start.focus({ preventScroll: true });
}
