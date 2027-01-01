# DofusPocket

Petit compagnon Windows en français pour jouer à DOFUS 3. Il reconnaît les noms visibles, propose les guides de [Dofus pour les Noobs](https://www.dofuspourlesnoobs.com/) et conserve une liste de courses. Dans **Équipe**, il permet de passer d’un personnage à l’autre au clavier ou à la souris. Dans **Stuff**, il compare les objets équipés à un build DofusBook ou Huz et repère aussi les objets visibles dans le sac.

## Lancer la version Windows

Extrais le ZIP complet et lance **DofusPocket.exe**. Laisse le dossier `app`, les bibliothèques et `runtimes` à côté de l’exécutable. Tu peux créer un raccourci. L’archive du code source de GitHub nécessite une compilation.

La cible est Windows 11 x64 avec .NET Framework 4.8 et [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). L’exécutable est non signé. L’application ne requiert ni droits administrateur ni compte.

## Télécommande mobile en Wi-Fi et en 5G

La télécommande est facultative et désactivée à l’installation. Elle fonctionne dans le navigateur du téléphone. Le PC doit rester allumé et déverrouillé avec le widget et DOFUS ouverts. Vérifie les règles du jeu avant utilisation.

### Première installation sur le PC

1. Dans [Cloudflare One](https://one.dash.cloudflare.com/), active le code à usage unique par e-mail (One-time PIN) ou utilise ton fournisseur d’identité. Dans Access → Applications, ajoute une application auto-hébergée pour le sous-domaine choisi, par exemple `dofus.exemple.ch`, sur tous les chemins. Ajoute une règle Allow avec ton adresse e-mail exacte. Évite Bypass et Everyone.
2. Dans Réseaux → Connecteurs → Cloudflare Tunnels, crée un tunnel dédié au PC. Sélectionne Windows 64 bits. Installe cloudflared puis exécute la commande d’installation du service fournie par Cloudflare dans un terminal administrateur sur ce PC. Garde son jeton secret. N’écrase aucun service existant.
3. Ajoute une route d’application publiée au tunnel pour ce même sous-domaine, service HTTP vers `127.0.0.1:17861`. Conserve le Host d’origine. Dans les options Access de la route, active **Protect with Access** pour que cloudflared vérifie le jeton de cette application avant chaque requête. Si demandé, renseigne le nom d’équipe et l’AUD de l’application. N’ouvre aucun port entrant et ne configure aucun cache sur cette route. Vérifie en navigation privée que l’accès exige une authentification.
4. Sur le widget, ouvre **Réglages → Télécommande mobile**. Entre le domaine seul, sans https ni barre finale, et la même adresse e-mail. Règle les touches selon tes raccourcis DOFUS. Les dix premières utilisent la rangée des chiffres par défaut. Les autres et la fin du tour sont désactivées. Clique sur un emplacement puis tape le raccourci, par exemple Ctrl + 1 sur le 11. Échap annule, Suppr efface. Les modifications prennent effet immédiatement sur le téléphone associé. Tu peux combiner Ctrl, Alt et Maj avec une lettre, un chiffre, le pavé numérique, Espace, une apostrophe, ^ ou F1 à F12. Alt + F4 est exclu. Au besoin, sélectionne la zone du cœur avant l’association. Clique sur **Activer**.
5. Ouvre le domaine en HTTPS sur le téléphone et connecte-toi à Access. Clique sur **Associer** sur le PC puis scanne le QR ou saisis les 12 chiffres dans le navigateur déjà connecté. Le code est valable deux minutes, pour une seule association et cinq essais. Si le navigateur du QR ne reprend pas ta connexion, utilise la saisie manuelle.

### En jeu

Coller (Ctrl+V), Copier (Ctrl+C), Entrée, W et Z sont cinq boutons indépendants. Touche W ou Z brièvement pour une pression simple, ou garde le doigt dessus pour maintenir la touche. Une seule touche peut être maintenue à la fois. Relâche le doigt ou glisse hors du bouton pour arrêter. Un changement de fenêtre ou une autre commande arrête aussi le maintien. Si le téléphone ne donne plus signe de vie, le PC relâche la touche après environ 1,2 seconde. Ils agissent sur la fenêtre DOFUS active. Place le curseur dans le champ voulu ou sélectionne le texte sur le PC. Le presse-papiers utilisé est celui de Windows. Coller ne valide rien sans appui sur Entrée.

Sur le téléphone, Quêtes et Échap se trouvent au-dessus de Précédent et Suivant. Quêtes envoie Q par défaut. Si ton journal utilise une autre touche dans DOFUS, règle Quêtes dans les raccourcis de la télécommande sur le PC puis ferme le chat du jeu. Échap envoie une pression sur la touche Échap à la fenêtre DOFUS active.

Après une mise à jour du widget, actualise la page sur le téléphone et associe-le de nouveau. Attends que le nom du personnage voulu apparaisse avant de choisir un sort. Un appui pendant une actualisation est conservé brièvement. Si le personnage change avant l’envoi, le sort est annulé. Une commande sans confirmation ne se répète pas automatiquement.

Dans Télécommande mobile, choisis le personnage puis clique sur « Modifier l’apparence des boutons ». Encadre les deux rangées de 12 sorts sans titre ni boutons de page. Un seul scan suffit. Le PC ajuste la grille aux marges et compare les cases aux sorts de la classe indiquée dans le titre de la fenêtre, aux sorts communs et aux icônes d’armes. Les styles 101 à 126 sont partagés entre les classes et les styles 201 à 213 correspondent aux armes. Il conserve 24 numéros de style par pseudo et par classe, de gauche à droite, rangée du haut puis du bas. Un zéro indique une case vide ou non reconnue, qui garde son numéro de bouton. Les raccourcis non configurés sont masqués. La capture reste sur le PC. Les images HD de DofusDB sont mises en cache et réutilisées entre personnages. Changer de barre ou de fenêtre ne relance aucune reconnaissance. Les apparences de la version 1.15.2 restent utilisables. Refais une sélection pour passer aux styles numérotés ou pour les remplacer.

Les portraits suivent l’ordre du widget. Précédent et Suivant utilisent sa rotation et ses exclusions KO. Windows peut refuser le passage au premier plan. Dans ce cas, reviens dans DOFUS sur le PC. Un bouton de sort envoie une pression de touche au personnage actif. Ferme d’abord le chat et les menus, car une touche peut aussi y écrire. Vise et clique à la souris sur le PC. Un seul appui sur Fin de tour envoie le raccourci au personnage actif. Un accusé d’envoi ne confirme pas le résultat en jeu.

Le service cloudflared reste installé sur Windows. Le serveur écoute exclusivement sur 127.0.0.1 pendant l’exécution du widget après activation. Les noms, classes, états KO, raccourcis et éventuels aperçus transitent par Cloudflare vers le téléphone associé. Les aperçus peuvent inclure des fenêtres superposées. Retire-les dans les réglages pour interrompre leur envoi. **Arrêter** coupe le serveur et son démarrage automatique. La pause de lecture OCR laisse la télécommande active. Réappliquer, réassocier ou relancer le widget invalide la session. Le navigateur garde le jeton dans l’onglet et la session expire après 30 minutes sans requête.

Si la page indique 502, vérifie le serveur local et la route. Pour une erreur 403, vérifie l’e-mail, le domaine et Access. Si la page ne se reconnecte pas, recharge-la pour renouveler l’accès.

[Créer un tunnel](https://developers.cloudflare.com/tunnel/get-started/) · [Application Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Validation du jeton](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/#access)

## Fenêtres et lisibilité

![Widget violet nuit avec le guide du donjon et les quêtes](docs/widget.png)

Le thème violet nuit est commun au widget, aux miniatures et aux fenêtres détachées. La lavande identifie les commandes, l’or les guides et les kamas, le vert les objectifs terminés et le corail les alertes.

Le bouton en forme de petit écran passe en **miniature**. Il conserve les portraits, le chrono, le lien du donjon et la cloche. Les quatre coins restaurent la fenêtre. Dans **Réglages → Affichage**, active le mode transparent et choisis une opacité de 30 à 100 %. La miniature et l’opacité sont mémorisées.

Les **deux carrés** ouvrent l’onglet courant dans une fenêtre indépendante. Plusieurs onglets peuvent rester visibles. Clique sur un onglet détaché pour retrouver sa fenêtre. Ferme celle-ci pour rattacher le contenu, ou utilise **Tout rattacher** dans les réglages. Les fenêtres suivent l’épingle et l’opacité du widget. Elles partagent les mêmes données et n’exécutent aucune lecture en double.

Pour les fonds lumineux, le lecteur de lieu isole le texte clair et son ombre avant le redimensionnement. Si le nom reste illisible, utilise **Réglages → Zones de lecture → Donjon** et cadre le titre de près.

## Alertes d’archimonstres

Laisse DOFUS au premier plan. Une flamme bleue reconnue sur deux lectures successives déclenche un jingle de découverte à quatre notes intégré à DofusPocket. Survole le groupe pour ajouter son nom. Le nom complet dans l’infobulle peut aussi déclencher l’alerte seul. Le lecteur vérifie les coordonnées visibles en haut à gauche sur la même image. Un signalement ne coche aucune capture.

**Cloche** ou **Avancée → Alertes** ouvre les signalements des 30 dernières minutes, y compris en cas de redémarrage. Clique sur une position pour la copier. Un même archimonstre revu sur la même carte ne relance ni le son ni le délai. Le nom peut rester inconnu et des coordonnées illisibles sont signalées. La position indique la carte au moment de la détection. Le monstre peut avoir disparu depuis. Les interfaces déplacées, les effets visuels et les éléments masqués peuvent fausser la reconnaissance.

Dans les alertes, **Tester le son** joue le jingle même si les alertes sonores sont coupées. Le curseur **Volume** règle uniquement le son du coffre. Le réglage est mémorisé sur ce PC. Dans les réglages, désactive la lecture des archimonstres pour arrêter l’analyse de la carte. Le bouton de pause général suspend toutes les lectures.

## Mise à jour depuis GitHub

Clique sur le **numéro de version** en bas à gauche, même si tu as désactivé les mises à jour automatiques. Le bouton affiche **À jour** ou propose **Installer** avec le numéro de la nouvelle version. Après le téléchargement, clique sur **Relancer** et confirme pour appliquer la mise à jour tout de suite. Tu peux aussi attendre le prochain lancement. Seul DofusPocket redémarre.

À partir de la v1.10, l’application vérifie les [versions stables](https://github.com/Rkasorth/DofusPocket/releases) au lancement puis toutes les six heures. **Réglages → Mises à jour GitHub** permet de couper la vérification automatique ou de la lancer manuellement. Les anciennes versions nécessitent une première installation manuelle du ZIP. Utilise le compte Windows habituel sans élévation.

Seule une version supérieure avec le ZIP Windows x64 attendu et une empreinte SHA-256 correspondante peut être installée. Le ZIP est extrait dans un dossier distinct sous <code>%LOCALAPPDATA%\DofusPocket\versions</code>. Le raccourci habituel démarre la nouvelle version au lancement suivant. L’ancienne copie reste en place. En cas de problème de lancement, ferme le widget et renomme uniquement le dossier <code>versions</code> pour revenir à la copie extraite.

## Stats et records de combat

Clique sur **Stats** en haut. Pendant un combat, le bouton affiche le chrono, quel que soit l’onglet ouvert. Le temps sur DOFUS correspond au temps observé avec un personnage au premier plan et la détection active. Le compteur de quêtes indique les nouvelles validations enregistrées dans Avancée, y compris les quêtes anciennes découvertes pendant un scan. Les transferts comptés sont ceux que tu enregistres dans Banque.

- **Combats** regroupe tes fenêtres dans un seul combat. La détection utilise la barre des combattants en bas à gauche. Laisse le bilan « Combat terminé » visible quelques secondes sur la vue Personnage. Sa durée remplace le chrono du widget qui peut inclure le placement. Les gains en XP et en kamas sont des estimations pour les personnages reconnus parmi tes fenêtres ouvertes. Une ligne manquée peut réduire le total.
- **Quêtes et succès** détaille les gains du chat intégrés aux totaux. Laisse la validation et les lignes « Vous avez gagné » visibles ensemble dans les messages système jaunes du personnage actif. Si le chat est déplacé, cadre-le dans **Réglages → Journal de combat**. Le crayon permet de corriger ou d’ignorer une récompense. Le widget compare l’empreinte du titre par personnage pour éviter de compter plusieurs fois le même message. Deux validations d’une même quête dans la journée peuvent être confondues. Un montant seul, sans validation lisible, est ignoré.
- **Records par donjon** conserve le combat victorieux le plus rapide par donjon et par salle reconnue. Une victoire peut être lue sur le bilan ou indiquée à la main. Un résultat incertain reste **À confirmer**. Clique sur le crayon pour corriger le résultat, le lieu ou la durée. Pour une interface déplacée, utilise **Démarrer** puis **Terminer**. **Ignorer** annule le chrono.
- **Historique** conserve les 30 dernières sessions sur ce PC et les meilleurs temps au-delà. Une session commence à l’ouverture du widget ou avec **Nouvelle session**. Les combats en cours sont temporaires. Termine-les avant de quitter. Les statistiques restent dans le profil WebView2, séparément de la sauvegarde des inventaires.

## Quêtes par donjon et courses

Dans **Guides**, ouvre **Quêtes** à côté du donjon détecté ou d’un résultat de recherche. Les filtres **En cours** et **À terminer** utilisent les personnages cochés dans **Avancée**. Le catalogue de la v1.8 relie 342 quêtes à 135 entrées de donjons ou boss. Il indique les objectifs de victoire, les âmes à rapporter, les étapes sur place et les liens signalés dans les guides. Certains objectifs sont facultatifs ou événementiels. Les variantes Aventure ont leurs propres fiches.

Le bouton panier d’une quête ouvre un aperçu depuis **Guides**, la liste du donjon ou **Avancée**. Décoche les ressources inutiles, choisis le nombre de personnages et ajoute la sélection. L’option de stock compte les quantités enregistrées dans les sacs et les banques de tous les personnages, même déconnectés. Vérifie les relevés en cas de banque partagée. Le bouton **Équipe** utilise le nombre de personnages cochés dans Avancée.

L’application inclut 685 listes hors ligne. Quand la rubrique « À prévoir » manque dans l’index, le bouton panier peut consulter la page publique de la quête sur Dofus pour les Noobs. La requête utilise le chemin du guide, sans les noms des personnages ni leur inventaire. Seuls les objets du catalogue avec des quantités reconnues sont proposés. Vérifie les étapes déjà faites, les choix et les objets de quête dans le guide. Tu peux toujours coller une liste à la main.

## Mode Comte Harebourg

1. Dans **Réglages → Combat**, active **Mode Comte Harebourg**, puis ouvre **Guides**. Le bouton est aussi disponible sous le nom du donjon quand il est détecté. Laisse la détection automatique, la timeline, les PV du cœur et le bouton **Fin de tour** visibles.
2. À ton tour, vérifie le pourcentage et la confusion dans le widget. Il lit le pourcentage ou les deux lignes de PV et conserve la première lecture confirmée du tour pour ce personnage. Les dégâts et soins ultérieurs ne recalculent pas l’angle.
3. **Dès le début du tour**, place la souris au centre de ta case, aux pieds de ton personnage, et presse **Ctrl + Alt gauche**. Tu peux le faire pendant la lecture des PV. Le widget garde ta position et affiche la visée dès que l’angle est confirmé. Recommence à chaque tour et après un déplacement. Si tu joues avec un zoom personnalisé, garde les touches enfoncées, passe au centre d’une case adjacente en diagonale à l’écran, puis relâche. Cette deuxième position mesure la largeur des cases.
4. Survole la cible. Le losange **Viser ici** montre où lancer le sort. Avec le second mode, survole la case de lancement pour voir **Impact ici**. Le repère laisse passer les clics. Il ne vérifie ni la portée, ni la ligne de vue, ni les obstacles.
5. Si tes éléments sont décalés, ouvre **Zoom, PV et état** et recadre les chiffres du cœur et l’intérieur jaune du bouton **Fin de tour**. Le menu **Auto · PV du tour** permet de choisir l’état manuellement. Utilise **+** pour chaque ligne de dégâts au contact qui a modifié ta confusion. Choisir un état remet ce compteur à zéro. **Relire** reprend les PV actuellement visibles, à utiliser en début de tour.

Le bouton de tour est surveillé indépendamment du chat. Pendant l’attente, le widget prépare la lecture des PV. Il la réutilise uniquement si l’image du cœur de ce personnage est identique au début du tour. Sinon, il relit les PV. Deux lectures doivent donner le même résultat.

Le mode utilise le [tableau de Dofus pour les Noobs](https://www.dofuspourlesnoobs.com/donjon-du-comte-harebourg.html). La sélection manuelle permet de corriger un état différent ou de choisir **Sans confusion**. Désactive ce mode à la sortie du donjon. Les lectures et positions restent en mémoire uniquement pendant l’utilisation. La détection visuelle peut échouer avec une interface masquée ou déplacée.

## Patrimoine, radar et mouvements automatiques

Dans **Banque**, quatre vues partagent les données locales de tous les personnages.

- **Inventaires** garde les scans et les corrections manuelles. Le scan **Banque + sac** propose les soldes de kamas qu’il a pu lire deux fois. Vérifie les chiffres avant d’enregistrer ou décoche les soldes. Un scan remplace les quantités observées.
- **Patrimoine** additionne les kamas en poche et en banque, l’équipement porté et les objets stockés. Utilise **Kamas** pour corriger un solde et **Estimer** pour fixer le prix unitaire d’un objet. Les prix sont communs à tes personnages et restent modifiables. Les valeurs inconnues sont exclues de l’estimation. Pour une banque partagée, conserve son contenu et son solde sur une seule fiche. Le total dépend des scans, des opérations reconnues et de tes corrections.
- **Radar** compare les ingrédients aux sacs et aux banques, sans consommer les équipements portés. Ouvre une fiche **Recettes** en jeu ou saisis un nom dans la recherche. Le radar utilise les 4 768 recettes locales de DOFUS 3.8.4.9. Choisis le nombre de fabrications, consulte les détenteurs, copie les manquants ou ajoute-les aux courses. Le bouton **Radar** de la liste de courses vérifie les besoins de la liste sans toucher aux coches.
- **Activité** conserve les 100 dernières opérations automatiques. **Vérifier** permet de corriger une icône ambiguë ou une quantité incertaine avant de la comptabiliser. **Annuler** restaure les valeurs précédentes si les stocks concernés n’ont pas changé depuis. Les trois lectures automatiques sont activées par défaut et peuvent être désactivées séparément.

Pour un **échange** entre deux personnages connectés, laisse visibles les pseudos, les cases et un côté validé en vert. Garde le chat d’information visible sur le même personnage après validation. Le widget attend la disparition de la fenêtre et une nouvelle ligne jaune **Échange effectué** dans le chat dans les 12 secondes. Le libellé de validation de l’offre ne suffit jamais. Le transfert concerne les sacs. Si le stock de départ était incomplet, le reliquat est ramené à zéro et signalé. Seules les cases visibles dans la grille de six colonnes et trois lignes peuvent être lues. Une annulation, une fenêtre masquée, un changement trop rapide ou une confirmation manquée peuvent empêcher la lecture. Vérifie **Activité** avant de saisir un transfert manuellement.

Pour les **drops**, laisse la timeline visible et le bilan de victoire ouvert sur **Personnage** pendant quelques secondes. Chaque ligne reconnue parmi tes fenêtres est rattachée à son personnage. Le butin visible est ajouté une seule fois par combat détecté automatiquement. Les gains en kamas du bilan alimentent les soldes déjà renseignés. Les prix de l’hôtel de vente et les achats ne sont pas suivis en continu. Les très petites icônes, les infobulles, une autre disposition ou un thème différent peuvent perturber la lecture. Refais un scan en cas de doute.

Toutes ces lectures utilisent les pixels de la fenêtre DOFUS active en français. Les captures et le texte du chat restent temporaires. DofusPocket ne valide aucun échange dans le jeu.

## Avancée et Banque

Les cartes Dofus utilisent les icônes des objets du jeu. Tape « veilleurs » pour ouvrir le Dofus des Veilleurs et ses 15 quêtes. La carte Réunification rassemble les six Dofus primordiaux.

**Avancée → Archimonstres** suit les captures de toute l’équipe. Coche une ligne pour compter une capture. Ajuste ensuite avec **−**, **+** ou le champ numérique. Une quantité nulle ou une case décochée efface le compte de cette espèce. La liste regroupe les archimonstres par zone d’apparition et par nom. Choisis une zone pour préparer ta tournée. Un archimonstre présent dans plusieurs zones apparaît dans chacune, avec un seul compteur partagé. Les totaux de l’équipe comptent chaque espèce une seule fois. Les filtres par zone, état et doublons fonctionnent aussi hors ligne. La recherche accepte le nom de l’archimonstre, le monstre de base et ses zones. Le suivi distingue les 286 archimonstres de L’éternelle moisson des 20 de Vulkania. L’obtention du Dofus Ocre reste liée à la progression de la quête.

**Personnages** mémorise les pseudos des fenêtres DOFUS, y compris après leur fermeture. Tu peux aussi entrer un pseudo à la main. Coche les personnages à comparer dans Avancée. La recherche Banque inclut tous les personnages mémorisés. Deux personnages homonymes sur des serveurs différents ont la même fiche, car le titre de la fenêtre ne contient pas le serveur. La lecture directe est bloquée si deux fenêtres ouvertes portent le même nom.

### Survol automatique des ressources

Dans **Banque → Inventaires → Scanner → Survol automatique**, commence par **Tester une case**. Passe sur DOFUS avec Alt + Tab. Le test lit le premier objet visible de la sélection sans faire défiler la grille ni enregistrer de stock. Vérifie le nom et le nombre, puis lance le scan complet.

Le curseur entre dans la case en deux mouvements. Si le titre tarde à apparaître, le widget attend environ deux secondes sur place. Il peut ensuite sortir de la grille puis revenir sur la même case pour un dernier essai. Une case sans titre confirmé est ignorée. Même si plusieurs titres sont illisibles à la suite, la lecture continue sur les autres cases. Si le test échoue, vérifie que l’infobulle apparaît quand tu survoles la ressource à la main. Le scan classique reste disponible.

1. Dans DOFUS, ouvre les deux grilles ou l’inventaire complet pour le sac seul. Sélectionne les **Ressources** et laisse les infobulles activées. Les filtres en jeu déterminent les objets visibles.
2. Dans **Banque → Inventaires → Scanner → Survol automatique**, choisis ton personnage et les grilles. Clique sur **Démarrer le survol**. Passe sur ce personnage avec Alt + Tab sous 25 secondes, le pointeur hors des cases.
3. En mode **Banque + sac**, le widget remonte la banque, la parcourt jusqu’en bas, puis remonte le sac et le parcourt à son tour. Il compare les rangées communes pour éviter de relire les mêmes piles. Il suit aussi la barre de défilement quand elle est visible. Si la grille ne bouge pas, il réessaie à plusieurs endroits du panneau. Le bilan indique le nombre de cases parcourues dans chaque grille et signale les blocages détectés. Il lit les noms en français dans les infobulles et les quantités sur les cases. Un repère affiche l’emplacement et le numéro de la case.
4. **Bouge la souris ou appuie sur Échap pour arrêter.** Un changement de fenêtre, de personnage ou de taille interrompt aussi la lecture. Reviens au widget pour corriger les lignes incertaines et enregistrer celles que tu coches. Un scan interrompu conserve ses propositions. Les stocks hors filtre sont préservés.

Cette option déplace le pointeur et actionne la molette sans cliquer. [Ankama indique que l’automatisation en jeu peut être sanctionnée](https://support.ankama.com/hc/fr/articles/360015168678). Le scan classique reste sélectionné par défaut. Le mode automatique peut manquer des cases masquées, des infobulles retardées ou des piles dont les chiffres sont peu lisibles. Si le défilement reste bloqué, le widget conserve les lectures et passe à la grille suivante. La limite de sécurité est de 2 000 crans par sens et par grille. Si les panneaux changent ou disparaissent, le scan s’arrête. Au besoin, utilise un filtre plus précis et vérifie les quantités.

### Lire un journal ou un inventaire avec le scan classique

1. Clique sur **Scanner les quêtes** ou **Scanner**. Vérifie le personnage et le mode. Tu peux aussi choisir plusieurs captures locales du même personnage.
2. Pour une lecture en direct, clique sur **Démarrer le scan** puis retourne sur la fenêtre de ce personnage. Le widget suspend temporairement l’épingle et la lecture habituelle. Fais défiler manuellement et laisse chaque page immobile environ trois secondes. Reviens au widget avec Alt + Tab.
3. Clique sur **Vérifier**. Corrige les propositions et les quantités avant d’enregistrer. Fermer la fenêtre de vérification annule l’import. Seuls les éléments cochés sont enregistrés.

- **Avancée** compare les quêtes relevées aux étapes des succès. Clique sur un Dofus pour voir les quêtes par personnage. Gris indique qu’aucun début n’a été relevé, corail qu’une partie de l’équipe a commencé, jaune que tout le monde a commencé et vert que tous ont terminé. Une case vide peut aussi correspondre à une quête jamais scannée. Clique sur une case pour corriger son état. Le menu sous chaque pseudo permet de confirmer l’obtention ou de revenir au calcul automatique. Les objectifs hors journal, les échanges et les données incomplètes demandent une confirmation.
- Pour **Terminées**, laisse les trois onglets du journal visibles, avec « Terminées » en vert et la colonne des niveaux. Déplie les catégories. Le compteur de l’onglet ne permet pas de connaître les titres hors écran. **En cours** et les titres identifiés sous « Quêtes suivies » ne déclassent jamais une quête terminée. Les titres ambigus ou illisibles peuvent être renseignés dans **Toutes les quêtes**.
- **Banque** recherche par mots, même sans accents. Ctrl + F place le curseur dans la recherche. Le mode **Banque + sac** détecte les deux grilles de cinq colonnes, banque à gauche. Garde les deux panneaux et leurs filtres visibles, même si la banque contient très peu d’objets. Le scan repère les cases dans les thèmes clair et sombre. Si les filtres sont masqués, il peut utiliser les contours de plusieurs rangées complètes. Les compteurs distinguent les cases occupées en banque et dans le sac pour la dernière page lue. La vérification regroupe ensuite les doublons. Le mode **Sac + équipement porté** attend l’inventaire complet. Les cases dont les bords sont coupés ou masqués par une infobulle sombre sont écartées. Une icône entière qui correspond à plusieurs noms reste proposée à vérifier. Clique sur son nom pour corriger la proposition. Vérifie aussi les quantités, particulièrement les piles proposées à l’unité.
- Le total d’un objet additionne les différents personnages et emplacements. Une même pile de ressources est comptée une fois par personnage et emplacement. Le scan recoupe les icônes des pages qui se chevauchent et privilégie les quantités lisibles et répétées. Les ressources à vérifier passent en tête, suivies des autres propositions incertaines puis des objets reconnus. Les quantités contradictoires signalées restent décochées. Une nouvelle session de scan actualise les quantités cochées et préserve les autres stocks par défaut. Après un relevé complet, le remplacement efface les autres objets des seuls emplacements validés. Utilise **+ Ajouter** pour ajouter une quantité et le crayon pour corriger le total d’un emplacement ou le mettre à zéro. Les observations temporaires de Stuff sont indépendantes.
- **Vider tous les stocks** affiche le nombre de personnages, de références et d’unités concernés avant confirmation. Cette action efface les stocks enregistrés de tous les personnages, y compris les équipements portés et les objets masqués par les filtres. Les objets dans DOFUS, les quêtes, les builds et l’historique des transferts restent intacts.
- **Déplacer** enregistre un échange, un dépôt ou un retrait déjà effectué dans le jeu. Vérifie la destination et la quantité avant confirmation. **Transferts** affiche les 100 derniers mouvements. Les stocks correspondent aux dernières observations et corrections.

### Garder les données en changeant de version

Ferme le widget, extrais la nouvelle version dans un autre dossier et lance-la sous le même utilisateur Windows. Le stockage local et sa copie dans %LOCALAPPDATA%\DofusPocket\accounts.json restent hors du ZIP. Le fichier accounts.bak contient la copie précédente. Pour migrer sur un autre PC, copie accounts.json dans le même dossier du nouveau profil Windows avant le premier lancement. Une remise à zéro du dossier DofusPocket efface aussi ces sauvegardes.

## Pendant le jeu

Le numéro de version du widget apparaît en bas à gauche, juste avant le point d’état de la lecture.

- Déplace la fenêtre par son titre. L’épingle active ou coupe le premier plan. Tire le coin inférieur droit pour adapter la taille.
- Utilise le mode fenêtré ou plein écran fenêtré de DOFUS. Le mode exclusif peut cacher le compagnon. La lecture fonctionne sur la fenêtre DOFUS active, en français.
- Laisse le nom du donjon visible en haut à gauche. Pour une quête, affiche le suivi à droite ou le journal centré. Une lecture prend quelques secondes. Le titre du journal est prioritaire. Clique sur le résultat pour ouvrir la page dans le navigateur par défaut.
- Un changement de fenêtre, une lecture vide ou un titre inconnu conserve le dernier donjon. Un autre donjon prend sa place directement. La lecture d’un lieu extérieur connu efface le résultat. Si le jeu ne montre plus le nom du lieu, le dernier guide peut donc rester visible.
- Les quêtes restent affichées quand tu changes de fenêtre ou que le suivi est masqué ou illisible. Dès que le suivi ou le journal fournit de nouveaux titres, ils remplacent les précédents. La liste s’efface si le jeu indique explicitement qu’aucune quête n’est suivie ou en cours et qu’aucun titre n’est reconnu.
- Dans **Aventure / Guide**, ouvre une fiche Dofus. Le bouton correspondant apparaît dans **Guides**. La grille générale ne suffit pas pour déterminer la sélection. Si la fiche est déplacée, utilise **Réglages → Fiche Dofus** et sélectionne le titre à droite de l’œuf.
- Si les titres sont ailleurs, clique sur **Cadrer**, reviens dans le jeu sous 30 secondes et trace un rectangle autour du texte. Pour suivre une seule quête, cadre son titre dans le journal. Échap annule. Le cadre personnalisé remplace les zones automatiques de cette catégorie. Il est conservé en proportion de la taille de la fenêtre.
- Les réglages permettent de rétablir les zones, de voir le dernier texte reconnu et de suspendre l’analyse. Évite de recouvrir les titres. Une autre fenêtre superposée, le HDR, une petite police ou un fond chargé peuvent gêner la lecture.
- La recherche manuelle accepte aussi un boss et ignore les accents. Le raccourci **Ctrl+F** fonctionne dans DofusPocket.

## Jouer avec plusieurs fenêtres

- **F8** avance et **F7** recule, même depuis une autre application. Le raccourci part du dernier personnage actif et ramène le jeu au premier plan. Sans personnage précédent, F8 ouvre le premier et F7 le dernier. Avec une seule fenêtre du jeu, les deux touches la rappellent. Après le dernier personnage, tu reviens au premier. Une pression change de fenêtre une seule fois.
- Dans **Équipe**, fais glisser une ligne depuis le nom ou la poignée puis relâche-la à la position voulue. Les flèches permettent aussi de déplacer un personnage. Les fenêtres ouvertes rejoignent automatiquement la rotation. Les fenêtres fermées en sortent et leur place reste réservée au retour du personnage.
- Les icônes sous les onglets suivent cet ordre. Le cadre vert signale le personnage actif. Clique sur son icône pour le rejoindre directement. Pour une longue équipe, la molette permet de parcourir la rangée.
- Dans **Réglages → Rotation des fenêtres**, clique sur une touche, appuie sur la nouvelle combinaison et valide avec **Enregistrer**. Tu peux utiliser Ctrl, Alt ou Maj. Ces raccourcis globaux réservent les touches dans toutes les applications tant qu’une fenêtre DOFUS est ouverte. Évite les lettres seules si tu les utilises pour écrire. Windows réserve certaines combinaisons. Si une autre application bloque un raccourci, un avertissement apparaît. Tu peux désactiver les raccourcis indépendamment de la lecture de l’écran.
- Le titre Windows renseigne le pseudo et la classe. Dans le titre « Mon-Perso - Eniripsa - 3..8.4.9 - release », le pseudo reste « Mon-Perso ». Seuls les tirets entourés d’espaces séparent les champs. Une fenêtre sans personnage identifié reste accessible avec une icône générique. Deux personnages de même nom sur des serveurs différents peuvent échanger leur position après reconnexion.
- Le fichier local `%LOCALAPPDATA%\DofusPocket\rotation.json` conserve l’ordre des pseudos et les raccourcis. Pour réinitialiser uniquement la rotation, ferme le widget et supprime ce fichier. L’application demande à Windows d’activer la fenêtre choisie sans transmettre de touche au jeu.

### Fermer toutes les fenêtres DOFUS

Dans **Équipe**, clique sur **Fermer tous les DOFUS**. La confirmation affiche le nombre de fenêtres et les personnages concernés, y compris ceux qui sont KO ou dont la fenêtre est réduite. **Tout fermer** envoie la demande de fermeture à toutes les fenêtres en même temps. **Annuler** ou **Échap** laisse le jeu ouvert. Si la liste change avant la confirmation, la demande est annulée.

DofusPocket et le launcher restent ouverts. Tu retrouves ton ordre et tes raccourcis à la prochaine connexion. Si DOFUS demande une confirmation dans une fenêtre, termine la fermeture dans celle-ci. Le widget ne force pas l’arrêt du jeu.

### Personnages KO en combat

La version 1.5 ignore les personnages KO dans les deux sens de la rotation, même quand tu rappelles DOFUS depuis une autre application. Avec un seul survivant, le raccourci peut le ramener au premier plan. Si tout le monde est KO, la fenêtre active reste en place. L’ordre enregistré ne change pas.

1. Laisse la détection automatique active et les messages de combat visibles. Le widget cherche les lignes rouges de mort dans le journal de la fenêtre active. Il compare le pseudo lu aux titres des fenêtres ouvertes. Deux personnages de la même classe restent distincts. En cas d’homonymie, choisis le bon portrait à la main.
2. Un badge **KO** apparaît sur le portrait grisé. Un clic gauche ouvre toujours la fenêtre. Un clic droit sur le portrait ou le bouton **KO** dans **Équipe** corrige le statut. Une réanimation en cours de combat nécessite cette correction si tu veux réintégrer le personnage immédiatement.
3. Le bilan **Combat terminé** ou le message correspondant dans le journal après la disparition de la timeline rétablit la rotation. L’application traite les comptes comme une équipe dans le même combat. Les KO ne sont pas enregistrés sur disque.

La timeline aide à repérer le combat en cours. Un portrait absent ne suffit pas à identifier un personnage. Une ligne masquée, trop petite, recolorée ou déjà sortie du journal peut passer inaperçue. Si le journal est déplacé, utilise **Réglages → Journal de combat**. Si le bilan et le message de fin ont été manqués, clique sur **Équipe → Fin du combat**. Pour revenir à la rotation classique, décoche **Détecter les KO en combat** dans les réglages.

## Ticket de courses

Dans **Courses**, colle des lignes comme celles-ci et clique sur **Créer ma liste**.

```text
- 1 x Tige de Bambouto.
- 1 x Tête de mort.
```

Clique sur le nom d’une ressource pour copier son nom seul dans le presse-papiers. La colonne numérique indique ton stock. La case complète la quantité demandée. Décocher restaure le stock partiel précédent. Le bouton **Ajouter** additionne les doublons et conserve les quantités déjà saisies. **Copier les manquants** ne reprend que ce qui reste à trouver. Une ligne avec un simple nom vaut une unité. Vérifie la liste avant de faire les achats.

## Comparer deux équipements

1. Clique sur **Stuff**. Le widget s’agrandit. Guides, Courses et Équipe retrouvent la taille compacte à ton retour.
2. Pour comparer avec un personnage, ouvre son inventaire dans DOFUS sans masquer les icônes. Tu peux aussi importer directement un build sans lancer le jeu. Le détecteur localise les deux colonnes et les six cases du bas. **Cadrer** permet de délimiter le panneau complet avec une marge, y compris le sac à droite. Sur un écran très large, cela réduit aussi le travail de lecture.
3. Choisis **Stuff Huz** pour charger une fiche PvM ou colle un lien de partage public de DofusBook ou un lien court d-bk.net et clique sur **Importer**. Une fenêtre WebView2 isolée lit les noms et les références des icônes visibles puis se ferme. L’import nécessite Internet. Une page privée, un blocage du site ou une modification de son affichage peut empêcher cette lecture. Dans ce cas, **Coller des noms** accepte une liste, un objet par ligne.
4. **À acheter** affiche dès l’import tous les objets du build qui ne sont pas encore repérés. Les objets équipés ou vus dans le sac sont soustraits au fur et à mesure. Les doublons sont regroupés avec leur quantité. Clique sur l’en-tête pour replier la liste et retrouver les deux colonnes.
5. Clique sur le nom d’un objet pour le copier. Le crayon et le bouton **+** ouvrent la recherche par emplacement. Pour une case sans objet, choisis **Marquer la case vide**. Vérifie les choix incertains et les cases manquantes après un import partiel.
6. Consulte **À changer** sous les deux colonnes. Les anneaux et les six Dofus ou trophées peuvent être permutés. La comparaison porte sur les noms. Elle ignore les jets, les exos, les consommables et les compagnons.

La détection du stuff fonctionne dans cet onglet. Elle conserve le dernier inventaire de la même fenêtre quand tu le refermes. Une autre fenêtre DOFUS active efface ce résultat et ses corrections. Le build cible reste enregistré après le changement de fenêtre ou le redémarrage de l’application. Les icônes identiques, les objets d’apparat, le HDR et les infobulles peuvent fausser la reconnaissance.

### Objets du sac

Dans **En jeu**, clique sur **Vider → Vider les relevés** pour effacer ensemble les données de l’équipement, les corrections manuelles et le contenu du sac dans le widget. Le build cible et son lien restent enregistrés. La liste des achats redevient complète. Si la détection est active, la prochaine lecture de l’inventaire la mettra à jour. Cette commande ne modifie aucun objet dans DOFUS.

La lecture des 16 emplacements équipés reste indépendante. Le scan repère aussi la grille de cinq colonnes à droite. Si tu avais déjà cadré la partie gauche, refais le cadrage avec les deux parties. Dans DOFUS, sélectionne la catégorie des équipements et fais défiler le sac en laissant chaque page immobile le temps d’une lecture.

La colonne cible distingue **Équipé**, **En sac** et **Non vu**. Seuls les objets reconnus comptent comme acquis. Un objet non vu peut être plus bas, masqué ou trop proche visuellement d’un autre. Les cases déjà parcourues restent en mémoire pour la fenêtre active. **Relire le sac** réinitialise cette liste après une vente ou un transfert. Un changement de fenêtre DOFUS efface cette lecture. La liste **À changer** inclut aussi les objets du sac qui restent à équiper. Les piles et les exemplaires identiques répartis sur plusieurs pages peuvent être sous-comptés.

### Stuffs PvM de Huz

Ouvre **Stuff → Stuff Huz** et choisis obligatoirement un niveau. En haut à gauche, **Huzounet ↗** ouvre le catalogue du site dans ton navigateur. Les filtres de classe et d’élément sont facultatifs. Tu peux cocher plusieurs classes et combiner des éléments. Au niveau 200, règle le curseur sur Abordable, Confort, Prestige ou Ultime. Clique sur une ligne pour charger la cible et conserver son lien **Voir sur DofusBook**. Les emplacements laissés vides par Huz restent vides. Modifier la cible à la main détache le lien d’origine.

Le catalogue [Huzounet](https://huzounet.fr/equipments) du 17 décembre 2026 contient 1 158 builds PvM. Il fonctionne hors ligne. **Actualiser** interroge uniquement le catalogue public de Huzounet et vérifie les noms, les icônes et les emplacements avant de remplacer la copie locale. En cas d’échec, l’ancienne liste reste disponible. Les liens DofusBook peuvent changer ou devenir privés.

## Données et limites

Le catalogue du 17 décembre 2026 contient 144 entrées de donjons ou boss et 1 545 titres de quêtes, ainsi que 32 fiches du [répertoire des Dofus](https://www.dofuspourlesnoobs.com/les-dofus.html). Certaines variantes partagent la même page. Il associe les noms français de [DofusDB](https://dofusdb.fr/) aux chemins du [plan du site](https://www.dofuspourlesnoobs.com/sitemap.xml) et du [répertoire des donjons](https://www.dofuspourlesnoobs.com/donjons.html). Les pages de guide restent chez leur auteur. Une quête absente du catalogue, masquée ou illisible ne peut pas être identifiée. Les liens peuvent évoluer.

L’index de 3 877 équipements utilise les données de [DofusDude](https://dofusdu.de/). Les empreintes visuelles sont des grilles de 12 × 12 valeurs quantifiées. Le moteur recherche d’abord la géométrie des emplacements, puis compare chaque case aux objets du même type. La luminosité et l’échelle varient pendant cette comparaison. Les captures des utilisateurs ne font pas partie de cet index.

`python tools/index_recipes.py` reconstruit le catalogue des recettes à partir de [DofusDude 3.8.4.9](https://github.com/dofusdude/dofus3-main/releases/tag/3.8.4.9) et vérifie chaque identifiant d’ingrédient.

Le moteur Tesseract français est fourni localement. Les icônes mémorisées restent dans le dossier SpellIcons du profil DofusPocket. Les autres images des zones visibles passent en mémoire sans être archivées. Seuls les aperçus mobiles activés sont envoyés au téléphone. La sélection d’une zone utilise temporairement une image de la fenêtre du jeu. Les autres fenêtres au-dessus du jeu peuvent apparaître dans les pixels. Le dernier résultat reste affiché quand DOFUS perd le focus. Seul le survol automatique utilise le pointeur et la molette. L’application n’accède ni à la mémoire du jeu ni à son trafic réseau.

Les préférences, le profil WebView2, le build cible et le ticket restent dans `%LOCALAPPDATA%\DofusPocket`. Le dernier texte OCR est conservé en mémoire pendant la session. Fermer le programme avant d’effacer le dossier de profil pour une remise à zéro.

## Compiler et tester

Avec Node.js 22, npm et le SDK .NET 8 sur Windows x64 ou Linux, depuis la racine du dépôt, exécute les commandes suivantes.

```sh
npm ci --ignore-scripts
npm run build
npm test
npx playwright install chromium --only-shell
npm run test:ui
npm run test:panels
node tests/mobile.cjs
npm run test:daylight
python tools/package.py
```

Le résultat portable est dans `bin/Release/net48/`. Le script de paquetage crée le ZIP dans <code>dist</code>. Pour la publication, joins ce ZIP à une release stable dont le tag correspond à la version complète, par exemple <code>v1.13.0</code>. Le test d’interface utilise des pixels synthétiques, un serveur temporaire sur l’interface locale et une simulation de la liaison Windows. Il vérifie entre autres la lecture hors ligne, la navigation, la persistance et le presse-papiers.

Pour vérifier le démarrage, la liaison native et le moteur local sur une session de test Windows avec WebView2, lance les commandes suivantes. Ce test utilise un profil temporaire et quatre fenêtres de démonstration. Il simule la réception des messages de raccourci Windows pour contrôler le changement de fenêtre, la reconnexion et la sauvegarde.

```powershell
dotnet build -c Release -p:PocketSmoke=true -o dist/check
.\dist\check\PocketSmoke.exe
```

Pour actualiser les liens, utilise Python 3, lxml et curl. La commande `python tools/index_guides.py` utilise le cache de téléchargement `.cache/`. Renomme ce dossier au préalable pour obtenir des données fraîches. Contrôle la différence Git et relance les tests avant de reconstruire l’application.

Après la génération des collections, `python tools/index_errands.py --download-guides` prépare l’index des donjons et des courses avec les objectifs, recettes et cartes DOFUS 3.8.4.9 et les rubriques des guides principaux. Sans cette option, seules les pages déjà en cache sont utilisées. Les fichiers HTML restent dans le cache local.

Pour reconstruire les builds PvM, exécute `node tools/index_huz.cjs` avec curl disponible. Le script refuse une réponse partielle ou un objet inconnu. Les données du sac utilisent les mêmes empreintes que les objets équipés.

Après les index de collections et d’équipements, exécute `python tools/index_hunts.py` pour régénérer les visuels des Dofus et la liste des archimonstres. Les liens entre monstres et les objectifs de la quête 439 proviennent des données DOFUS 3.8.4.9. Les noms des sous-zones proviennent de DofusDB.

Pour actualiser les lieux, exécute `python tools/places.py`. Pour les objets, installe NumPy et Pillow puis exécute `python tools/index_gear.py`. Le script vérifie l’empreinte de l’archive source et régénère ensemble `equipment.json` et `features.bin`. Les deux fichiers sont versionnés pour permettre la compilation hors connexion une fois les dépendances installées.

Projet personnel indépendant. DOFUS appartient à Ankama. Voir [TIERS.txt](TIERS.txt) pour les sources et les dépendances.
