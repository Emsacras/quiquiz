/** Messages français pour les codes d’erreur de modération photo (admin). */
const MESSAGES = {
  download:
    "Impossible de télécharger l’image depuis Wikimedia. Réessaie dans un instant ou choisis une autre photo.",
  url: "Cette photo n’a pas d’URL utilisable pour l’enregistrement. Choisis une autre candidate.",
  commons: "Fichier introuvable sur Wikimedia Commons pour ce titre.",
  name: "Nom d’espèce invalide.",
  title: "Titre de fichier Wikimedia invalide.",
  blacklisted: "Cette photo est blacklistée.",
  reported: "Cette photo est signalée par un joueur.",
  validate: "La validation a échoué.",
  blacklist: "Le blacklist a échoué.",
  restore: "La restauration a échoué.",
  candidates: "Impossible de charger les photos candidates.",
  forbidden: "Accès administrateur requis.",
  unauthorized: "Connecte-toi avec un compte administrateur.",
};

export function moderationErrorMessage(code, status = 0) {
  const key = String(code || "")
    .trim()
    .toLowerCase();
  if (key && MESSAGES[key]) return MESSAGES[key];
  const statusNum = Number(status) || 0;
  if (statusNum === 401) return MESSAGES.unauthorized;
  if (statusNum === 403) return MESSAGES.forbidden;
  if (statusNum >= 500) return "Le serveur est indisponible. Réessaie dans un instant.";
  if (key) return `Échec de la modération (${key}).`;
  return "Échec de la modération.";
}