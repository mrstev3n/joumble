# Joumble · Édition communautaire

Préparez un quiz ou un défi, ouvrez une partie, rejoignez-la avec un code et affichez les résultats sur l’écran de projection.

## Démarrer

Avec Node.js 22.18 ou plus récent et npm, depuis la racine du dépôt :

```sh
npm ci --ignore-scripts
npm run dev:local
```

Ouvrez [Joumble en local](http://127.0.0.1:15173) et choisissez **Ouvrir la démonstration** sur la page de connexion. Créez un quiz ou un défi dans l’espace organisateur. Pour rejoindre la partie, entrez son code dans une autre fenêtre du navigateur. Utilisez des données fictives.

Le serveur de démonstration écoute sur la boucle locale et stocke ses données dans `.local/database/`. Il délivre des identités de test, dont un compte administrateur. Gardez ce serveur sur l’ordinateur où il tourne. Il est conçu pour essayer Joumble dans plusieurs fenêtres locales. La mise en service multi-utilisateur demande un serveur, un fournisseur d’identité et une base PostgreSQL configurés pour l’instance.

## Vérifier

```sh
npm run check
npm test
npm run build
```

`src/` contient l’interface React, `shared/` les contrats et `worker/` le moteur et l’API. Les migrations SQL se trouvent dans `database/` et `supabase/migrations/`. Le banc charge les migrations dans PGlite. Le build produit les fichiers statiques dans `dist/`. Le serveur de démonstration fournit l’API pendant le développement.

Le démarrage local utilise des comptes et une banque d’images de démonstration. La génération de quiz y utilise un exemple simulé. Les applaudissements peuvent être activés sur la projection. La télémétrie est désactivée.

Le code est sous licence [Apache-2.0](LICENSE). La police embarquée conserve sa [licence OFL 1.1](public/licenses/inter-OFL.txt). Voir les [attributions](ATTRIBUTIONS.md) et le [guide de contribution](CONTRIBUTING.md).
