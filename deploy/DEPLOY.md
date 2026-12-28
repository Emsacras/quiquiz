# Déploiement quiquiz.fr (VPS partagé avec CsShowcase)

## 1. DNS IONOS

Dans la zone DNS de `quiquiz.fr` :

- `A` `@` → IP publique du VPS
- `A` `www` → même IP (ou CNAME `www` → `@`)

Propager quelques minutes à quelques heures.

## 2. Application sur le VPS

```bash
sudo mkdir -p /var/www/quiquiz
sudo chown "$USER":"$USER" /var/www/quiquiz
git clone https://github.com/Emsacras/quiquiz.git /var/www/quiquiz
cd /var/www/quiquiz
cp .env.example .env
nano .env   # STEAM_*, SESSION_SECRET, COOKIE_SECURE=1, PORT=4789
npm install --omit=dev
# Après chaque git pull qui touche package.json :
#   npm install --omit=dev && sudo systemctl restart quiquiz
```

## 3. Systemd

```bash
sudo cp deploy/quiquiz.service /etc/systemd/system/quiquiz.service
# Ajuste User/WorkingDirectory si besoin
sudo systemctl daemon-reload
sudo systemctl enable --now quiquiz
sudo systemctl status quiquiz
```

Le service force `NODE_ENV=production`. Node 20 est en fin de support depuis avril 2026 : `/usr/bin/node` sur le VPS doit être une version encore maintenue (22 LTS). Ce dépôt ne change pas la version majeure de Node.

## 4. Nginx + TLS

```bash
sudo cp deploy/nginx-quiquiz.fr.conf /etc/nginx/sites-available/quiquiz.fr
sudo ln -sf /etc/nginx/sites-available/quiquiz.fr /etc/nginx/sites-enabled/quiquiz.fr
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d quiquiz.fr -d www.quiquiz.fr
```

Vérifie que le port `4789` n’est **pas** exposé publiquement (firewall) : seul nginx écoute 80/443.

## 5. Steam

Dans `.env` production :

```
STEAM_RETURN_URL=https://quiquiz.fr/auth/steam/return
STEAM_REALM=https://quiquiz.fr/
STEAM_WEB_API_KEY=...   # même clé CsShowcase OK
```

Admin : `/auth/steam?returnTo=admin` (lien déjà dans `/admin/`).

## 6. Google OAuth

Dans Google Cloud Console, crée un ID client OAuth « Application Web » avec :

- Origines JavaScript autorisées : `https://quiquiz.fr`
- URI de redirection : `https://quiquiz.fr/auth/google/callback`

Puis dans `.env` :

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=https://quiquiz.fr/auth/google/callback
```

Admin Google : ajoute l’adresse du compte dans `.env`, puis redémarre le service et reconnecte-toi avec Google.

```
ADMIN_GOOGLE_EMAILS=adresse@exemple.com
```

```bash
sudo systemctl restart quiquiz
```

Profils joueurs + sync : `data-runtime/users/` (à sauvegarder comme le reste du runtime).

## 7. WebSocket (duels live)

Les duels 1v1 passent par `ws` sur le même process Node (`/ws`). Nginx doit proxyfier l’upgrade :

- bloc `location /ws` avec `Upgrade` / `Connection "upgrade"` (voir `deploy/nginx-quiquiz.fr.conf`)
- après `git pull` qui ajoute la dépendance : `npm install --omit=dev && sudo systemctl restart quiquiz`
- puis `sudo nginx -t && sudo systemctl reload nginx` si la conf nginx a changé

Les salles de duel sont **en mémoire** (un seul process). Pas de multi-instance / sticky Redis en v1.

## 8. Données validées

Les images validées vivent dans `data-runtime/`. Persiste ce dossier (backup) ; ne le mets pas dans git.

## 8b. Réserve photo des tests

Après le déploiement du code de cette étape, et seulement avec l'accord de mise en ligne :

```bash
cd /var/www/quiquiz
npm run test-stock
```

La réserve est dans `data-runtime/test-stock/` (métadonnées + cache d'images plafonné à 400 Mo). Inclus ce dossier dans la sauvegarde. Une exécution interrompue se reprend avec la même commande : les quiz déjà écrits restent en place.

Les entrées construites avant la recherche de photos plus stricte se refont avec `npm run test-stock -- --legacy`. D'ici là, les anciennes photos des quiz à thème ne sont plus tirées, et les anciennes photos d'espèces sont filtrées sur leur titre.

## 8c. Tests, tampons et points

Les tests Bronze, Argent et Or écrivent dans trois dossiers à part de `data-runtime/`. Inclus-les dans la sauvegarde :

- `data-runtime/tests/` : un fichier par compte, avec les essais par jour (heure de Paris), les meilleurs scores et les tampons obtenus.
- `data-runtime/test-sessions/` : les tests en cours et ceux des deux derniers jours (tirage, échéances, réponses).
- `data-runtime/points/` : `ledger.jsonl`, le journal des points gagnés.

Au démarrage, le serveur rend l’essai de tout test interrompu par l’arrêt. Il efface aussi les anciens badges « Validé » des comptes dans `data-runtime/users/`, sans toucher au reste de la progression.

## 8d. Défi du jour et classements

Inclus aussi dans la sauvegarde :

- `data-runtime/daily/` : les défis du jour (`challenges/`), les essais des joueurs (`attempts/`), les classements du jour et `transition.json`.
- `data-runtime/leaderboard-profiles.json` : les pseudos choisis par les joueurs qui apparaissent dans les classements.

## 9. SEO (sitemap / liste quiz)

Après ajout ou retrait d’un quiz dans `public/data/catalog.json` :

```bash
npm run sitemap
```

Puis commit les fichiers régénérés (`public/sitemap.xml`, `public/index.html`).
