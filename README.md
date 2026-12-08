# 💡 PhoneLight

**Les téléphones du public deviennent des projecteurs.** Les spectateurs scannent un QR code, l'écran de leur téléphone s'allume, et tu pilotes toute la salle comme une console lumière. Pas d'application à installer, pas de compte, pas d'abonnement.

Pensé pour les congrès, conventions, soirées d'entreprise et spectacles.

[![Licence AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-blue)](LICENSE)
![Node.js 18+](https://img.shields.io/badge/node-%E2%89%A5%2018-339933)
![Zéro dépendance](https://img.shields.io/badge/d%C3%A9pendances-0-brightgreen)
![Langue : français](https://img.shields.io/badge/langue-fran%C3%A7ais-lightgrey)

![La régie de PhoneLight : aperçu de la salle et grille de presets](docs/images/regie.png)

## Fonctionnalités

- **Régie façon console** : grille de presets (Go, Flash, Toggle) avec restitution LTP, fondus in/out, Master, mode édition.
- **Effets** : strobe foule, strobe aléatoire, pulse, vague, scintille, arc-en-ciel, cycle, couleurs aléatoires, vagues par zone.
- **Médias** : images et vidéos affichées sur les téléphones, messages à l'écran, torche (Android).
- **Tirage au sort** : gagnants désignés au hasard parmi les téléphones connectés, avec un code unique.
- **Pilotage externe** : OSC (Bitfocus Companion), HTTP, Art-Net depuis une console (grandMA3, Eos…).
- **QR code** généré hors ligne, avec le logo du client au centre, en PNG ou projeté en plein écran.
- **Page Live** : une tablette simplifiée, protégée par code PIN, pour un régisseur ou un client.
- **Plan de salle** (prototype) : chaque participant indique sa zone pour de vraies vagues.
- **Événements** : sauvegarde et chargement de conduites, export/import en .zip avec les médias.
- **Éditeur de textes** intégré pour modifier tout ce que voit le public, sans toucher au code.

| Côté public | Côté tablette (page Live) |
|---|---|
| <img src="docs/images/phone-accueil.png" alt="Écran d'accueil sur un téléphone" width="260"> | <img src="docs/images/live.png" alt="Page Live sur tablette" width="520"> |

## Démarrage rapide

Il faut seulement [Node.js](https://nodejs.org) 18 ou plus récent (version LTS). Aucune dépendance à installer.

1. **Télécharge PhoneLight** : bouton vert **Code → Download ZIP** en haut de cette page (ou la dernière version dans **Releases**), puis décompresse-le.
   Avec Git : `git clone https://github.com/TheoPhilippot/phonelight.git`
2. **Lance le serveur** dans un Terminal :

   ```bash
   cd phonelight
   ADMIN_PASSWORD=monmotdepasse node server.js
   ```

3. **Ouvre la régie** sur `http://localhost:8080/admin`.
4. Le Terminal affiche l'adresse du réseau local (`http://192.168.x.x:8080/`) : c'est elle que les téléphones ouvrent, via le QR code de l'onglet **QR code**.

Sur Windows (PowerShell) : `$env:ADMIN_PASSWORD="monmotdepasse"; node server.js`

## En congrès (Wi-Fi public)

Sur un Wi-Fi public, les appareils ne peuvent pas se voir entre eux. Passe par un tunnel Cloudflare gratuit, qui apporte aussi le HTTPS (écran toujours allumé, torche) :

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:8080
```

Colle l'adresse `https://….trycloudflare.com` affichée dans l'onglet **QR code**. Companion et l'Art-Net continuent de fonctionner en local.

## Piloter depuis Companion ou une console

- **OSC** (port 9000) : `/phonelight/preset/1`, `/phonelight/color/rouge`, `/phonelight/strobe`, `/phonelight/master 80`…
- **HTTP** : `http://IP:8080/api/osc/preset/1?key=MOTDEPASSE`
- **Art-Net** (`ARTNET=1`) : 8 canaux (gradateur, RVB, média, torche, tirage, preset).

La liste complète des commandes, des canaux et des réglages est dans le **[guide d'utilisation](docs/GUIDE.md)**.

## Mettre à jour sans perdre ses données

Tes données ne font pas partie du code et ne sont jamais publiées ici :

- `data/` : conduite, presets, événements, textes modifiés ;
- `public/media/` : ta médiathèque.

Pour mettre à jour, **copie les nouveaux fichiers par-dessus les anciens** au lieu de remplacer tout le dossier (avec Git : `git pull`). Pour passer d'un ordinateur à l'autre, utilise l'export .zip de l'onglet **Événements**.

## Sécurité et public

- **Change le mot de passe de la régie** (`ADMIN_PASSWORD`). Par défaut, c'est `regie`, ce qui suffit pour tester chez soi mais pas en public.
- **Strobe et épilepsie photosensible** : annonce les effets stroboscopiques au public et évite les flashs rapides sur de longues durées.
- Une page web ne peut pas régler la luminosité de l'écran : demande au public de la monter au maximum.

## Contribuer

Les retours de terrain, idées et corrections sont les bienvenus. Ouvre une [issue](../../issues) pour signaler un bug ou proposer une idée, et lis [CONTRIBUTING.md](CONTRIBUTING.md) avant d'envoyer du code.

## Licence

© 2026 Théo Philippot. PhoneLight est distribué sous licence **[GNU AGPL v3](LICENSE)**.

En clair : tu peux l'utiliser gratuitement, y compris pour des prestations payantes, le modifier et le partager. Si tu distribues une version modifiée, ou si tu la proposes comme service en ligne, tu dois publier son code source sous la même licence.
