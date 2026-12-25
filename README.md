# Joumble

Joumble permet d’animer des **quiz en direct** et des **défis collectifs** pendant un atelier, une formation ou un événement. L’organisateur prépare l’activité et pilote la partie. Le groupe rejoint avec un code et répond sur son téléphone. La salle suit les questions, les réponses et le classement sur l’écran projeté.

[**Voir le site Joumble**](https://joumble.pages.dev/) · [Essayer l’édition communautaire en local](#essayer-en-local) · [Contribuer](CONTRIBUTING.md)

[![Licence Apache-2.0](https://img.shields.io/github/license/mrstev3n/joumble)](LICENSE)
[![Étoiles GitHub](https://img.shields.io/github/stars/mrstev3n/joumble?style=flat)](https://github.com/mrstev3n/joumble/stargazers)
[![Forks GitHub](https://img.shields.io/github/forks/mrstev3n/joumble?style=flat)](https://github.com/mrstev3n/joumble/forks)

![Projection Joumble pendant un quiz sur les océans, avec le chrono, la question et les quatre réponses](docs/screenshots/question-projetee.jpg)

## Une partie de bout en bout

Les captures ci-dessous proviennent de l’édition communautaire, avec des participants fictifs.

| Étape | Écran |
| --- | --- |
| **Préparer le quiz.** Rédigez les questions, ajoutez les réponses et choisissez le rythme. | [Éditeur de quiz](docs/screenshots/editeur-quiz.jpg) |
| **Ouvrir le salon.** Projetez le code d’accès et voyez qui a rejoint. | [Salle d’attente](docs/screenshots/salle-attente.jpg) |
| **Répondre.** Chaque participant choisit sa réponse sur son appareil. | [Une question sur téléphone](docs/screenshots/question-mobile.jpg) |
| **Afficher le résultat.** Chacun retrouve son score et la salle voit le classement. | [Résultat sur téléphone](docs/screenshots/resultat-mobile.jpg) · [Podium projeté](docs/screenshots/podium-quiz.jpg) |

<p>
  <img alt="Question de quiz sur l’écran d’un participant" src="docs/screenshots/question-mobile.jpg" width="233" />
  <img alt="Résultat personnel et classement final sur téléphone" src="docs/screenshots/resultat-mobile.jpg" width="233" />
</p>

L’organisateur retrouve ses activités et ses parties dans le tableau de bord. Pendant un défi, il vérifie les contributions et attribue les points. [Tableau de bord](docs/screenshots/tableau-de-bord.jpg) · [Console des défis](docs/screenshots/console-defis.jpg) · [Validations](docs/screenshots/validations-defis.jpg).

<details>
<summary>Voir le tableau de bord et l’éditeur</summary>

![Tableau de bord chargé avec compteurs, parties en cours, activités à reprendre et journal](docs/screenshots/tableau-de-bord.jpg)

![Éditeur du quiz avec la liste des questions, l’aperçu et les réglages de la question](docs/screenshots/editeur-quiz.jpg)

</details>

## Essayer en local

Avec **Node.js 22.18 ou supérieur** et npm :

```sh
git clone https://github.com/mrstev3n/joumble.git
cd joumble
npm ci --ignore-scripts
npm run dev:local
```

1. Ouvrez [Joumble en local](http://127.0.0.1:15173/login), puis choisissez **Ouvrir la démonstration**.
2. Créez un quiz ou un défi dans l’espace organisateur. Ouvrez une partie et relevez son code d’accès.
3. Dans une seconde fenêtre, ouvrez [Rejoindre une partie](http://127.0.0.1:15173/join) et saisissez le code. Vous pouvez ouvrir la projection depuis la console.

Le banc de démonstration écoute sur `127.0.0.1`. Il utilise des identités de test et stocke les parties dans `.local/database/`. Gardez le serveur sur votre ordinateur et utilisez des données fictives. Le site [joumble.pages.dev](https://joumble.pages.dev/) propose le service hébergé séparément.

## Repères techniques

| | |
| --- | --- |
| **Deux modes** | Quiz synchronisé et défis à validation humaine |
| **Deux langues** | Français et anglais |
| **Interface** | React, TypeScript, Vite |
| **Moteur et données** | Hono, PostgreSQL et PGlite pour la démonstration locale |
| **Activité du dépôt** | [Contributeurs](https://github.com/mrstev3n/joumble/graphs/contributors) · [Historique](https://github.com/mrstev3n/joumble/commits/main/) |

`src/` contient l’interface, `shared/` les contrats, `worker/` le moteur et l’API. Les migrations sont dans `database/` et `supabase/migrations/`. Le build produit les fichiers statiques dans `dist/`. Pour une instance en réseau, il faut configurer un serveur, une authentification et une base propres à l’instance.

## Contribuer

Lire le [guide de contribution](CONTRIBUTING.md), puis lancer les vérifications avant d’ouvrir une pull request.

```sh
npm run check
npm test
npm run build
```

Le [canal de signalement privé](https://github.com/mrstev3n/joumble/security/advisories/new) est disponible pour les problèmes de sécurité. Le code est sous [Apache-2.0](LICENSE). Les médias et polices gardent les licences indiquées dans les [attributions](ATTRIBUTIONS.md).
