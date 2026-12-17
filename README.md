# DofusPocket

Petit compagnon Windows en français pour jouer à DOFUS 3. Il reconnaît les noms visibles, propose les guides de [Dofus pour les Noobs](https://www.dofuspourlesnoobs.com/) et conserve une liste de courses.

## Lancer la version Windows

Extrais le ZIP complet et lance **DofusPocket.exe**. Laisse le dossier `app`, les bibliothèques et `runtimes` à côté de l’exécutable. Tu peux créer un raccourci. L’archive du code source de GitHub nécessite une compilation.

La cible est Windows 11 x64 avec .NET Framework 4.8 et [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). L’exécutable est non signé. L’application ne requiert ni droits administrateur ni compte.

## Pendant le jeu

- Déplace la fenêtre par son titre. L’épingle active ou coupe le premier plan. Tire le coin inférieur droit pour adapter la taille.
- Utilise le mode fenêtré ou plein écran fenêtré de DOFUS. Le mode exclusif peut cacher le compagnon. La lecture fonctionne sur la fenêtre DOFUS active, en français.
- Laisse le nom du donjon visible en haut à gauche. Pour une quête, affiche le suivi à droite ou le journal centré. Une lecture prend quelques secondes. Le titre du journal est prioritaire. Clique sur le résultat pour ouvrir la page dans le navigateur par défaut.
- Si les titres sont ailleurs, clique sur **Cadrer**, reviens dans le jeu sous 30 secondes et trace un rectangle autour du texte. Pour suivre une seule quête, cadre son titre dans le journal. Échap annule. Le cadre personnalisé remplace les zones automatiques de cette catégorie. Il est conservé en proportion de la taille de la fenêtre.
- Les réglages permettent de rétablir les zones, de voir le dernier texte reconnu et de suspendre l’analyse. Évite de recouvrir les titres. Une autre fenêtre superposée, le HDR, une petite police ou un fond chargé peuvent gêner la lecture.
- La recherche manuelle accepte aussi un boss et ignore les accents. Le raccourci **Ctrl+F** fonctionne dans DofusPocket.

## Ticket de courses

Dans **Courses**, colle des lignes comme celles-ci et clique sur **Créer ma liste**.

```text
- 1 x Tige de Bambouto.
- 1 x Tête de mort.
```

La colonne numérique indique ton stock. La case complète la quantité demandée. Décocher restaure le stock partiel précédent. Le bouton **Ajouter** additionne les doublons et conserve les quantités déjà saisies. **Copier les manquants** ne reprend que ce qui reste à trouver. Une ligne avec un simple nom vaut une unité. Vérifie la liste avant de faire les achats.

## Données et limites

Le catalogue du 17 décembre 2026 contient 144 entrées de donjons ou boss et 1 545 titres de quêtes. Certaines variantes partagent la même page. Il associe les noms français de [DofusDB](https://dofusdb.fr/) aux chemins du [plan du site](https://www.dofuspourlesnoobs.com/sitemap.xml) et du [répertoire des donjons](https://www.dofuspourlesnoobs.com/donjons.html). Les pages de guide restent chez leur auteur. Une quête absente du catalogue, masquée ou illisible ne peut pas être identifiée. Les liens peuvent évoluer.

Le moteur Tesseract français est fourni localement. Les images des zones visibles passent en mémoire et ne sont ni archivées ni envoyées. La sélection d’une zone utilise temporairement une image de la fenêtre du jeu. Les autres fenêtres au-dessus du jeu peuvent apparaître dans les pixels. Le dernier résultat reste affiché quand DOFUS perd le focus. L’application ne pilote aucune action du jeu et n’accède ni à sa mémoire ni à son trafic réseau.

Les préférences, le profil WebView2 et le ticket restent dans `%LOCALAPPDATA%\DofusPocket`. Le dernier texte OCR est conservé en mémoire pendant la session. Fermer le programme avant d’effacer le dossier de profil pour une remise à zéro.

## Compiler et tester

Avec Node.js 22, npm et le SDK .NET 8 sur Windows x64 ou Linux, depuis la racine du dépôt, exécute les commandes suivantes.

```sh
npm ci --ignore-scripts
npm run build
npm test
npx playwright install chromium --only-shell
npm run test:ui
```

Le résultat portable est dans `bin/Release/net48/`. Archive l’intégralité de ce répertoire. Le test d’interface utilise des pixels synthétiques, un serveur temporaire sur l’interface locale et une simulation de la liaison Windows. Il vérifie entre autres la lecture hors ligne, la navigation, la persistance et le presse-papiers.

Pour vérifier le démarrage, la liaison native et le moteur local sur une session de test Windows avec WebView2, utilise un profil Windows de test neuf. Ce test partage le profil du widget.

```powershell
dotnet build -c Release -p:PocketSmoke=true -o dist/check
.\dist\check\PocketSmoke.exe
```

Pour actualiser les liens, utilise Python 3, lxml et curl. La commande `python tools/index_guides.py` utilise le cache de téléchargement `.cache/`. Renomme ce dossier au préalable pour obtenir des données fraîches. Contrôle la différence Git et relance les tests avant de reconstruire l’application.

Projet personnel indépendant. DOFUS appartient à Ankama. Voir [TIERS.txt](TIERS.txt) pour les sources et les dépendances.
