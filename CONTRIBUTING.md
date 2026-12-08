# Contribuer à PhoneLight

Merci de ton intérêt ! PhoneLight est né sur le terrain (congrès, théâtre), et les retours d'utilisation réelle sont les plus précieux.

## Signaler un bug ou proposer une idée

Ouvre une [issue](../../issues/new/choose) en choisissant le bon modèle. Pour un bug, précise :

- ce que tu as fait, ce qui s'est passé, et ce que tu attendais ;
- l'ordinateur qui fait tourner le serveur (macOS, Windows, Linux) et la version de Node.js (`node -v`) ;
- les téléphones concernés (iPhone / Android, navigateur) ;
- le réseau : réseau local, Wi-Fi public, tunnel Cloudflare ;
- le message d'erreur du Terminal, s'il y en a un.

## Proposer du code

1. Fais un *fork* du dépôt, puis crée une branche (`correction-qr-code`, `effet-vague-circulaire`…).
2. Garde l'esprit du projet :
   - **zéro dépendance** : uniquement Node.js et les modules intégrés (`http`, `fs`, `dgram`…) ;
   - **code lisible et commenté en français**, pour que n'importe qui puisse passer derrière ;
   - tout texte visible par le public passe par `public/texts.js` (voir le [guide](docs/GUIDE.md#ajouter-un-nouveau-texte-modifiable-pour-le-développement)).
3. Teste avec au moins un vrai téléphone, et si possible avec plusieurs onglets ouverts pour simuler du public.
4. Mets à jour le [guide d'utilisation](docs/GUIDE.md) si ton changement modifie une commande, un réglage ou une adresse OSC.
5. Ouvre une *pull request* qui explique ce que ça change et pourquoi.

## Licence des contributions

En proposant du code, tu acceptes qu'il soit publié sous la même licence que le projet, la [GNU AGPL v3](LICENSE).
