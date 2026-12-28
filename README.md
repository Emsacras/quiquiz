# QuiQuiz

Quiz photo en français (oiseaux, plantes, champignons, poissons, reptiles, contours de pays).

Site : [quiquiz.fr](https://quiquiz.fr)

## Stack

- Frontend statique dans `public/`
- API Node/Express dans `server/` (bassin photos, fichiers validés, profil Steam/Google, admin Steam ou Google)
- Données runtime (pools, blacklist, images validées, profils) dans `data-runtime/` (gitignoré)

## Développement local

```bash
cp .env.example .env
npm install
npm start
```

Ouvre http://localhost:4789/ et http://localhost:4789/admin/

Après ajout ou retrait d’un quiz dans `public/data/catalog.json`, régénère le SEO :

```bash
npm run sitemap
```

Cela met à jour `public/sitemap.xml` et la liste des quiz dans `public/index.html` (JSON-LD + noscript).

Les contours de pays sont des SVG fixes dans `public/assets/contours/`, tirés de [Natural Earth](https://www.naturalearthdata.com/) (domaine public). Pour les régénérer : `node scripts/build-country-outlines.mjs`.

Pour Steam/Google en local, mets des URLs `http://localhost:4789/...` dans `.env` (voir `.env.example`).

Profil joueur : bouton en haut à droite → Steam et/ou Google ; scores, badges, défi du jour et SRS sont synchronisés sur le serveur.

## Production (même VPS que CsShowcase)

1. DNS IONOS : enregistrements A/AAAA de `quiquiz.fr` (et `www`) vers l’IP du VPS
2. Clone le repo sur le VPS, configure `.env` avec les URLs `https://quiquiz.fr/...`
3. `npm install --omit=dev && npm start` (ou systemd, voir `deploy/quiquiz.service`)
4. Nginx : fichier d’exemple `deploy/nginx-quiquiz.fr.conf` + certbot TLS

## Réserve photo des tests

Les tests et le défi du jour tirent leurs images dans `data-runtime/test-stock/`. Un quiz ouvre ses tests dès qu'il a 30 entrées prêtes.

```bash
npm run test-stock
```

La commande parcourt les 20 quiz, cherche au moins 10 photos réutilisables par entrée (drapeaux : une image), et écrit un fichier par quiz. Les contours de pays reprennent les SVG fixes Natural Earth, servis sous une adresse neutre et sans validation photo. Relancer la commande étend la réserve. Un arrêt laisse les quiz déjà écrits utilisables. `--quiz reptiles-france` limite à un quiz, `--refresh` reconstruit même les entrées déjà pleines. `--legacy` refait seulement les entrées construites avec l'ancienne recherche de photos.

Les fichiers image ne sont pas tous stockés : le serveur récupère la photo à l'affichage, la ré-encode sans métadonnée, et garde un cache d'au plus 400 Mo. Les métadonnées (titre, crédit, licence) restent à côté, hors des URL.

Mise en production, après accord et déploiement du code : sur le VPS, `npm run test-stock` dans le dossier de l'application, puis vérifier `GET /api/test-stock/ready`. Ne pas lancer cette commande depuis un autre environnement vers le serveur.

## Tests

Le serveur tire les questions, tient le chronomètre, corrige et limite les essais (`server/services/testEngine.js`). Les paliers Bronze, Argent et Or et leurs types de questions sont décrits dans `server/services/testTiers.js`. Les choix proches et la correction des réponses écrites sont dans `server/services/testAnswers.js`. Les données sont rangées dans `data-runtime/tests/`, `data-runtime/test-sessions/` et `data-runtime/points/`, à sauvegarder avec le reste.

## Admin

Compte Steam autorisé via `ADMIN_STEAM_IDS` (défaut : `76561198269405845`).  
Compte Google autorisé via `ADMIN_GOOGLE_EMAILS` (adresses e-mail séparées par des virgules, vide par défaut). Seule une adresse vérifiée par Google compte. Après avoir changé cette valeur, redémarre le serveur puis reconnecte-toi avec Google.  
Connexion : `/auth/steam?returnTo=admin` ou `/auth/google?returnTo=admin` puis `/admin/`.
