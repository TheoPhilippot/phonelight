# Guide d'utilisation — PhoneLight v0.8

> Retour à la [présentation du projet](../README.md).

Les téléphones du public deviennent des projecteurs, sans application à installer. Les spectateurs scannent un QR code, et tu pilotes depuis une page régie (clavier, souris, grille de presets), depuis Bitfocus Companion en OSC, ou depuis ta console en Art-Net.

## Lancer (Mac)

Il faut seulement Node.js 18 ou plus récent (nodejs.org, version LTS). Aucune dépendance.

```bash
cd phonelight   # le dossier téléchargé ou cloné
ADMIN_PASSWORD=monmotdepasse node server.js
```

- Régie : `http://localhost:8080/admin`
- Textes : `http://localhost:8080/textes` (aussi via le bouton **✎ Textes** de la régie)
- Public : l'adresse `http://192.168.x.x:8080/` affichée dans le Terminal

### Variables

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `8080` | Port HTTP |
| `ADMIN_PASSWORD` | `regie` | Mot de passe régie (protège aussi l'API HTTP) |
| `OSC_PORT` | `9000` | Port OSC UDP (`0` = désactivé) |
| `ARTNET` | (désactivé) | `1` pour écouter l'Art-Net (UDP 6454) |
| `ARTNET_UNIVERSE` / `ARTNET_ADDRESS` | `0` / `1` | Univers et canal de départ |
| `MAX_UPLOAD_MB` | `300` | Taille maximale d'un média importé |

## La régie

### Onglet Programmation

C'est l'onglet qui sert à **programmer** les presets. Il tient sur un seul écran, sans défilement (à partir d'environ 1280 × 720) :

- **À gauche**, les réglages manuels :
  - **Couleur** : nuancier, pad et fondu.
  - **Sortie & média** : Master, niveau, Noir, Plein, Flash, Torche, média et message.
  - **Effets**, avec la vitesse.
- **Au centre**, le **grand aperçu de la salle** et la **grille de presets**, avec Release tout, Clear, Enregistrer et Mode édition. L'aperçu montre les couleurs, les effets, les médias (un par téléphone) et le message. Si un plan de salle est activé, les téléphones sont placés dans les zones.
- **À droite**, l'**éditeur de la case** sélectionnée en mode édition.
- Le **tirage au sort** a son propre onglet **Tirage**. La touche D fonctionne depuis Programmation et Tirage.
- Le **Master** multiplie l'intensité de tous les téléphones sans modifier les presets, comme un Grand Master. En OSC : `/phonelight/master` avec une valeur de 0 à 100. Sur Companion, un fader ou des boutons peuvent l'envoyer.
- En haut de la régie, la **latence** mesurée par les téléphones s'affiche : la médiane, et la valeur sous laquelle se trouvent 90 % des téléphones.


- **Couleurs** : la bibliothèque complète. Les 9 premières sont sur les touches 1 à 9. Un fondu réglable s'applique aux changements de couleur.
- **Presets**, une grille façon console (8×4 par défaut) :
  - **● Enregistrer** : coche ce que tu veux stocker (couleur, intensité, effet, média, message, torche), puis clique une case. Comme sur une console, un preset ne contient que ce qui a été coché.
  - **✎ Mode édition** (gros bouton bleu, avec un bandeau « MODE ÉDITION » et un cadre bleu autour de la grille ; en édition, les boutons ne déclenchent rien) : clique une case pour la renommer, choisir la couleur du bouton, régler le temps de fondu (0 à 30 s au curseur, jusqu'à 60 s en tapant la valeur) et l'intensité du preset, la remplacer par l'état actuel ou l'effacer. Glisse-dépose une case pour la déplacer.
  - **Mode du bouton**, avec une restitution façon console (grandMA3, ChamSys) en **LTP** : pour chaque paramètre (couleur, intensité, effet, média…), c'est la dernière source prise qui gagne.
    - **Go** : active la case et relâche la case Go précédente. Les cases Toggle et Flash restent actives.
    - **⚡ Flash** : la case est active tant que le bouton est maintenu, puis **release**.
    - **⇄ Toggle** : le premier appui active la case, le deuxième fait un **release**.
    - Au release, chaque paramètre revient à la source active la plus récente (une autre case, ou les réglages manuels). Ce n'est pas un retour à une photo de l'état d'avant.
    - Un réglage manuel (couleur, noir, pad…) est la source la plus récente : il passe devant les cases actives jusqu'au **Clear**.
    - **Release tout** relâche toutes les cases. **Clear** fait que les réglages manuels ne priment plus. En OSC : `/phonelight/release`, `/phonelight/release/N`, `/phonelight/clear`.
  - **Fondu in / fondu out** : un temps à l'activation et un temps au release, par case. Pratique pour des flashs en fondu. Les couleurs et l'intensité suivent le fondu, les effets, médias et messages changent d'un coup.
  - **Édition en direct** (deux options en haut de l'éditeur, cochées par défaut) :
    - 📡 La case sélectionnée est envoyée tout de suite aux téléphones : on voit le résultat de chaque modification.
    - ⟳ Mise à jour auto : les réglages faits dans les commandes live (couleur, effet, intensité, média, message) s'enregistrent aussitôt dans la case, pour les éléments qu'elle contient. Un « ✓ Enregistré » vert le confirme.
  - **Média du preset** : choisis un fichier de la médiathèque, « Aucun » ou « Garder le média en cours ».
    - « Aucun » efface le média à l'envoi du preset. C'est aussi le comportement par défaut d'un preset qui ne contient pas de média.
    - « Garder » laisse le média affiché tel quel.
    - La vignette du média en cours apparaît en haut à droite de l'aperçu salle.
  - En lecture, un clic envoie le preset.
- **Effets** : Fixe, **Strobe foule** (tous les téléphones ensemble), **Strobe aléatoire** (chaque téléphone flashe à son propre rythme), Pulse, Vague, Scintille, Arc-en-ciel, Cycle, Couleurs aléatoires. La vitesse se règle.
- **Pad souris** : horizontal pour la teinte, vertical pour l'intensité. Clic droit = noir.
- **Tirage au sort** : nombre de gagnants, texte, média, couleur, message pour les perdants. Chaque gagnant affiche un code unique.

### Onglet Couleurs

Ajoute, renomme, réordonne ou supprime des couleurs. « Ajouter la couleur actuelle » enregistre ce qui est envoyé en ce moment (pratique après un réglage au pad).

### Onglet Médias

Glisse-dépose des images ou des vidéos. Chaque carte permet de l'afficher, de la choisir comme logo du QR code ou de la supprimer.

L'option **Précharger** fait télécharger toute la médiathèque par chaque téléphone dès sa connexion. Les médias s'affichent alors instantanément, mais ça consomme beaucoup de débit avec beaucoup de monde.

### Onglet QR code

Adresse publique (par exemple celle du tunnel Cloudflare), logo du client au centre, taille du logo, couleurs et titre. Tu peux **télécharger un PNG** (1400 px) ou **projeter** le QR en plein écran. Le code utilise la correction d'erreur maximale (30 %), ce qui laisse de la place au logo. Il est généré hors ligne, sans service extérieur. **Teste toujours le scan avant l'événement**, surtout avec des couleurs claires.

### Plan de salle (prototype)

Ouvre `http://IP:8080/plan`, ou passe par Réglages & OSC → « Ouvrir l'éditeur de plan ».

- Dessine les zones de la salle : ajout, déplacement, redimensionnement, nom, couleur. Des modèles sont proposés : plénière 3 blocs, théâtre 2 × 3, rangées A à F, cabaret 8 tables.
- Coche **« Demander la zone aux participants »** : après « Rejoindre », chaque téléphone affiche le plan et le participant touche sa zone. Il peut aussi répondre « Je ne sais pas ». Le choix est mémorisé, et il peut le changer avec le bouton 📍 en haut à gauche.
- Nouveaux effets qui utilisent la vraie position : **Vague gauche → droite** (touche G), **Vague scène → fond** (H) et **Couleur par zone** (Z). Les téléphones sans zone font une vague désordonnée.
- L'éditeur affiche le nombre de téléphones par zone et peut simuler 300 téléphones pour tester les effets.

### Onglet Événements

- **Événement en cours** : son nom s'affiche sur la page Live.
- **Enregistrer dans mes événements** : coche la grille et les presets, les couleurs, le QR code et/ou les textes. L'événement est gardé sur l'ordinateur, dans `data/events/`.
- **Mes événements** : choisis ce qui doit être remplacé (grille, couleurs, QR, textes), puis clique **Charger**.
- **Exporter un .zip** : la conduite avec les médias utilisés, toute la médiathèque ou aucun média. C'est la méthode à utiliser pour passer d'un ordinateur à l'autre ou pour archiver.
- **Importer un .zip** :
  1. Le fichier est d'abord analysé.
  2. Coche ce que tu veux charger : grille, couleurs, QR, textes et chaque média. Les médias déjà présents sont signalés et conservés, sauf si tu coches « Remplacer ».
  3. Tu peux aussi ajouter l'événement à « Mes événements ».
  Les zips refaits avec le Finder sont acceptés.

## Éditeur de textes (`/textes`)

Une petite page d'administration façon CMS pour changer **tous les textes et titres**, sans toucher au code. On y entre avec le mot de passe de la régie. À gauche les champs, à droite un aperçu : **un clic sur un texte de l'aperçu ouvre le champ correspondant**. `Cmd + S` enregistre.

- **📱 Participants** : tout ce que voit le public (titre, explication, bouton « Rejoindre », choix de la zone, code du gagnant, messages de connexion). Les boutons au-dessus de l'aperçu montrent chaque écran : Accueil, Choix de zone, Gagnant…
- **📟 Page Live** : tous les libellés de la tablette (écran du code PIN, bandeau, boutons, commandes du bas).
- À l'enregistrement, **les téléphones et tablettes déjà connectés se mettent à jour tout de suite**, sans recharger la page.
- Dans les textes longs : `**mot**` met en gras, Entrée passe à la ligne. Un champ vide ou « ↺ Texte d'origine » reprend le texte de base.
- Les textes modifiés sont gardés dans `data/show.json`. Une mise à jour de PhoneLight ne les écrase donc pas. Ils peuvent aussi être enregistrés avec un événement et exportés dans le .zip (case **Textes**).
- Le texte « GAGNÉ ! » et le message des perdants restent dans l'onglet **Tirage**. La question du plan de salle est la même que le titre de l'éditeur de plan.

### 🌐 Page web (page de présentation, ou toute autre page HTML)

1. Glisse le fichier `.html` dans l'onglet, ou clique **Ouvrir une page HTML…**.
2. Tous les textes sont listés par section : titres, paragraphes, listes, boutons, pied de page, **adresses des liens**, textes alternatifs des images, textes des formulaires, et le **référencement** (titre de l'onglet, description Google, partage sur les réseaux sociaux). Une recherche permet de retrouver un texte.
3. Gras et italique : boutons **G** et *I*, ou `Cmd + B` / `Cmd + I`. Le bouton 💻 / 📱 bascule l'aperçu entre ordinateur et téléphone.
4. Enregistrer :
   - **Chrome ou Edge** : le fichier d'origine est réécrit directement.
   - **Safari ou Firefox** : la page modifiée est téléchargée. Remplace l'ancien fichier par celui-ci, puis mets-le en ligne.
- Le fichier n'est jamais envoyé au serveur. Seuls les blocs modifiés changent, le reste de la page (mise en forme, scripts) est conservé.
- Un brouillon est gardé dans le navigateur : si l'onglet est fermé avant d'enregistrer, le bouton « Reprendre le brouillon » apparaît.
- Limites : les images dont l'adresse est relative (`images/photo.jpg`) peuvent ne pas s'afficher dans l'aperçu, mais elles restent dans le fichier. Les textes écrits par un script de la page ne sont pas modifiables ici.

### Ajouter un nouveau texte modifiable (pour le développement)

Tout est décrit dans `public/texts.js` : ajoute une ligne (clé, libellé, texte par défaut), puis dans la page HTML mets `data-t="ma.cle"` (texte simple) ou `data-t-rich="ma.cle"` (avec gras et retours à la ligne). Pour un texte écrit par le script : `PLTexts.t('ma.cle')`.

## Page Live (tablette régisseur ou client)

Adresse : `http://IP:8080/live`. Un QR code et l'adresse sont affichés dans Réglages & OSC → Page Live.

- On y accède avec un **code PIN** à 4 chiffres, créé au premier lancement et modifiable dans les réglages. Changer le code déconnecte les tablettes.
- La page n'affiche que les **boutons de la grille**, en grand. Les modes Flash et Toggle fonctionnent.
- Selon ce que tu coches dans les réglages, elle peut aussi proposer l'intensité générale, Noir, Flash et le tirage au sort.
- La tablette ne peut modifier ni les presets ni les réglages.
- Elle se reconnecte automatiquement, mémorise le code, garde l'écran allumé et peut passer en plein écran.

### Onglet Réglages

Taille de la grille, export et import de la conduite (presets, couleurs, QR), aide-mémoire OSC.

La conduite est sauvegardée automatiquement dans `data/show.json`.

## Bitfocus Companion

1. Dans Companion, ajoute une connexion **Generic OSC**.
   - Hôte : `127.0.0.1` si Companion tourne sur le même ordinateur, sinon l'IP du PC PhoneLight.
   - Port : `9000`.
2. Sur un bouton, ajoute l'action **Send message without arguments** avec le chemin, par exemple `/phonelight/preset/1`.
3. Pour un preset en mode **Flash** : dans l'action « press » du bouton, envoie `/phonelight/preset/N` avec l'entier `1`, et dans l'action « release », le même chemin avec l'entier `0`. Le même principe marche pour `/phonelight/flash` (plein feu temporaire).

| Adresse OSC | Effet |
|---|---|
| `/phonelight/preset/N` | Case N de la grille |
| `/phonelight/color/N` ou `/phonelight/color/rouge` | Couleur de la bibliothèque, par numéro ou par nom |
| `/phonelight/color` r g b | Couleur libre (0–255) |
| `/phonelight/dim` x | Intensité (0–1 ou 0–100) |
| `/phonelight/blackout`, `/phonelight/full` | Noir, plein feu |
| `/phonelight/flash` 1 / 0 | Flash |
| `/phonelight/strobe` | Strobe de toute la foule |
| `/phonelight/strobe/random` | Strobe aléatoire |
| `/phonelight/strobe/off` | Arrête l'effet |
| `/phonelight/effect/nom` | none, strobe, strobe_random, pulse, wave, sparkle, rainbow, colorcycle, random |
| `/phonelight/speed` x | Vitesse (1 = normal) |
| `/phonelight/media/N`, `/phonelight/media/off` | Média N (ordre alphabétique), aucun |
| `/phonelight/message` "texte", `/phonelight/message/clear` | Message à l'écran |
| `/phonelight/torch` 1 / 0 | Torche (Android) |
| `/phonelight/draw` N, `/phonelight/draw/clear` | Tirage de N gagnants, effacer |

Un argument `0` (bouton relâché) est ignoré pour les déclencheurs. Le préfixe `/phonelight` est facultatif.

**En HTTP** (module Generic HTTP de Companion, ou un simple navigateur), les mêmes adresses fonctionnent :

```
http://IP:8080/api/osc/preset/1?key=MOTDEPASSE
http://IP:8080/api/osc/dim?key=MOTDEPASSE&a=50
```

## Art-Net (optionnel, `ARTNET=1`)

| Canal | Fonction |
|---|---|
| 1 | Gradateur |
| 2 | Rouge |
| 3 | Vert |
| 4 | Bleu |
| 5 | Média (0 = aucun, puis 1, 2… dans l'ordre alphabétique) |
| 6 | Torche (> 50 %) |
| 7 | Tirage au sort : passer au-dessus de 50 % tire 1 gagnant |
| 8 | Preset de la grille (1 = case 1… ; 0 = canaux 1 à 6 actifs) |

## Réseau et QR code

Dans **Réglages & OSC → Réseau**, choisis l'adresse que les téléphones doivent ouvrir. Le QR code l'utilise automatiquement.

- **Automatique (recommandé)** : le serveur détecte l'adresse de la carte réseau réellement utilisée (Wi-Fi ou Ethernet), en écartant les interfaces virtuelles (VPN, partage Internet, machines virtuelles). Il la revérifie toutes les 15 s. Le bouton « Re-détecter le réseau » force la détection.
- Le Terminal affiche aussi au démarrage l'adresse détectée (« ← adresse détectée »).
- **N'utilise jamais `localhost`** : sur un téléphone, `localhost` désigne le téléphone lui-même. Une alerte s'affiche si c'est le cas.
- Si tu changes de réseau (maison, puis salle de congrès), l'adresse change. La régie le signale : choisis la nouvelle adresse, puis régénère ou réimprime le QR code.
- Si le téléphone n'arrive pas à se connecter :
  - Vérifie qu'il est sur le même Wi-Fi (pas sur le réseau invité de la box).
  - Autorise « node » dans le pare-feu macOS.
  - Sinon, passe par le tunnel ci-dessous.

## Accès depuis le Wi-Fi public (congrès)

Sur un Wi-Fi public, les appareils sont isolés : passe par un tunnel Cloudflare (gratuit).

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:8080
```

Mets l'adresse `https://….trycloudflare.com` affichée dans l'onglet QR code. Le tunnel apporte aussi le HTTPS, ce qui permet de garder l'écran allumé et d'utiliser la torche. L'adresse change à chaque lancement : pour une adresse fixe, crée un tunnel nommé avec ton propre domaine.

Companion et l'Art-Net continuent de fonctionner en local sur le PC.

## Limites connues

- Une page web ne peut pas régler la luminosité de l'écran : il faut demander au public de mettre la luminosité au maximum.
- La torche ne fonctionne que sur Android avec Chrome, en HTTPS.
- Sur iPhone, le vrai plein écran demande d'ajouter la page à l'écran d'accueil.
- Le strobe passe par l'écran du téléphone. Il est limité par le rafraîchissement de l'écran et du navigateur (environ 60 images/s), ce qui reste largement suffisant pour l'effet.
- **Strobe et épilepsie photosensible** : annonce les effets stroboscopiques au public, et évite de dépasser environ 3 flashs par seconde sur de longues durées (le réglage par défaut est à 8 flashs/s, à baisser avec la vitesse si besoin).
