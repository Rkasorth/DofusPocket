# DofusPocket pour Android

Le téléphone pilote le widget Windows avec la télécommande HTTPS du PC. L’application Android démarre en paysage et accepte une rotation de 180°. **Auto** rétablit l’orientation du téléphone. **Paysage** verrouille la disposition horizontale. Le choix est mémorisé.

## Association

1. Active la télécommande du [widget Windows](../README.md) et laisse le PC déverrouillé avec DOFUS ouvert.
2. Ouvre l’application Android et identifie-toi dans Cloudflare Access avec le code reçu par e-mail.
3. Clique sur **Associer** dans le widget puis saisis les 12 chiffres sur le téléphone. Le code du widget est distinct du code Cloudflare.
4. Touche un portrait ou les flèches pour changer de fenêtre. Sélectionne un sort sur le téléphone puis vise sur le PC. Un seul appui sur **Fin de tour** envoie le raccourci au personnage actif. Les touches et les images se configurent dans le widget.
5. Si la session Cloudflare expire, touche **Actualiser**. Après un redémarrage du widget, associe de nouveau le téléphone.

Android 8 ou supérieur avec WebView à jour. L’APK contient la disposition tactile et charge les commandes depuis le PC. Il demande uniquement l’accès Internet. La connexion par code e-mail est prévue pour Cloudflare Access. Les fournisseurs d’identité externes ne sont pas pris en charge.

## Compilation

Depuis la racine du dépôt, utilise un JDK 17 ou 21, Android SDK Platform 35, Android Build Tools 35.0.0, Python 3 et Bash. Définis les variables suivantes dans l’environnement local.

- POCKET_HOST désigne le nom DNS protégé par Access, sans protocole ni chemin.
- ANDROID_JAR pointe vers platforms/android-35/android.jar.
- BUILD_TOOLS pointe vers le dossier build-tools/35.0.0.
- KEYSTORE pointe vers un fichier de signature privé avec une seule entrée. KS_PASS contient son mot de passe et celui de la clé.

Lance `bash android/build.sh`. Conserve la clé de signature hors du dépôt pour les mises à jour. Le fichier produit est `dist/DofusPocket-Android-1.0.apk`. Avec Playwright et Chromium installés, lance `node android/test.cjs` après compilation pour tester l’interface sur un serveur simulé.
