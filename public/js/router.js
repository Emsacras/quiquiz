/**
 * Hash router : accueil, catégories, mélanges, carnet, classement, quiz, duel, compte.
 */

function encodeName(name) {
  return encodeURIComponent(String(name || "").trim());
}

function decodeName(value) {
  try {
    return decodeURIComponent(String(value || ""));
  } catch {
    return String(value || "");
  }
}

export function parseHash(hash = location.hash) {
  const raw = String(hash || "").replace(/^#/, "");
  const pathWithQuery = raw.startsWith("/") ? raw : `/${raw}`;
  const path = pathWithQuery.split("?")[0];
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return { name: "home" };
  if (parts[0] === "profil" || parts[0] === "profile") return { name: "profil" };
  if (parts[0] === "carnet" && parts[1] === "reviser") return { name: "carnet-revise" };
  if (parts[0] === "carnet") return { name: "carnet" };
  if (parts[0] === "classement") return { name: "classement" };
  if (parts[0] === "defi") return { name: "defi" };
  if (parts[0] === "grand-melange") return { name: "grand-melange" };
  if (parts[0] === "categorie" && parts[1]) {
    return { name: "categorie", categoryId: decodeName(parts[1]) };
  }
  if (parts[0] === "melange" && parts[1]) {
    return { name: "melange", mixId: decodeName(parts[1]) };
  }
  if (parts[0] === "duel" && parts[1]) {
    return { name: "duel", code: String(parts[1]).toUpperCase() };
  }
  if (parts[0] === "duel") return { name: "duel" };
  if (parts[0] === "test" && parts[1]) {
    return { name: "test", testId: decodeName(parts[1]) };
  }
  if (parts[0] === "quiz" && parts[1] && parts[2] === "test") {
    return { name: "test-rules", categoryId: parts[1] };
  }
  if (parts[0] === "quiz" && parts[1] && parts[2] === "levels") {
    return { name: "levels", categoryId: parts[1] };
  }
  if (parts[0] === "quiz" && parts[1]) {
    return { name: "quiz-entry", categoryId: parts[1] };
  }
  if (parts[0] === "ref" && parts[1]) {
    return { name: "reference", categoryId: parts[1] };
  }
  if (parts[0] === "fiche" && parts[1] && parts[2]) {
    return { name: "fiche", categoryId: parts[1], scientificName: decodeName(parts[2]) };
  }
  if (parts[0] === "revise" && parts[1]) {
    return { name: "revise", categoryId: parts[1] };
  }
  return { name: "home" };
}

export function routeToHash(route) {
  if (!route || route.name === "home") return "#/";
  if (route.name === "profil") return "#profil";
  if (route.name === "carnet") return "#/carnet";
  if (route.name === "carnet-revise") return "#/carnet/reviser";
  if (route.name === "classement") return "#/classement";
  if (route.name === "defi") return "#/defi";
  if (route.name === "grand-melange") return "#/grand-melange";
  if (route.name === "categorie") return `#/categorie/${encodeURIComponent(route.categoryId || "")}`;
  if (route.name === "melange") return `#/melange/${encodeURIComponent(route.mixId || "")}`;
  if (route.name === "duel") {
    return route.code ? `#/duel/${encodeURIComponent(route.code)}` : "#/duel";
  }
  if (route.name === "levels" || route.name === "quiz-entry") {
    return route.name === "levels" ? `#/quiz/${route.categoryId}/levels` : `#/quiz/${route.categoryId}`;
  }
  if (route.name === "test") return `#/test/${encodeURIComponent(route.testId)}`;
  if (route.name === "test-rules") return `#/quiz/${route.categoryId}/test`;
  if (route.name === "reference") return `#/ref/${route.categoryId}`;
  if (route.name === "fiche") {
    return `#/fiche/${route.categoryId}/${encodeName(route.scientificName)}`;
  }
  if (route.name === "revise") return `#/revise/${route.categoryId}`;
  return "#/";
}

export function setHashRoute(route, { replace = false } = {}) {
  const next = routeToHash(route);
  // Conserve ?auth=… tant qu’on reste sur le profil.
  if (route?.name === "profil" && /\?auth=/.test(location.hash)) return;
  if (location.hash === next) return;
  if (replace) history.replaceState(null, "", next);
  else history.pushState(null, "", next);
}

export function onHashChange(handler) {
  const notify = () => handler(parseHash());
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
}
