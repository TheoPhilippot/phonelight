// PhoneLight — textes modifiables (mini CMS)
// ------------------------------------------------------------------------------------------
// Ce fichier est LA liste de tous les textes que l'on peut changer depuis la page /textes.
// Il est chargé par la page des participants (index.html), la page Live (live.html)
// et la page d'édition (textes.html).
//
// - Le serveur ne garde que les textes MODIFIÉS (dans data/show.json, rubrique "texts").
//   Un texte absent = valeur par défaut ci-dessous. Une mise à jour de PhoneLight ne touche donc
//   jamais aux textes personnalisés.
// - Pour ajouter un texte : ajoute une ligne ici, puis dans la page HTML mets data-t="la.clé"
//   (texte simple) ou data-t-rich="la.clé" (texte avec **gras** et retours à la ligne).
//   Pour un texte écrit par le script, utilise PLTexts.t('la.clé').
//
// Champs d'une ligne : key (identifiant), label (nom affiché dans l'éditeur), def (texte par défaut),
// rich (true = **gras** et retours à la ligne autorisés), max (longueur maximale),
// hint (aide affichée sous le champ), screen (écran à montrer dans l'aperçu, sinon celui du groupe).
(function () {
  'use strict';

  const SCHEMA = [
    // ===================== Page des participants (téléphones du public) =====================
    { page: 'phone', group: 'Écran d\'accueil', screen: 'join', items: [
      { key: 'page.title', label: 'Titre de l\'onglet du navigateur', def: 'PhoneLight', max: 60 },
      { key: 'join.title', label: 'Grand titre', def: '💡 Faites partie du show', max: 80 },
      { key: 'join.text', label: 'Texte d\'explication', def: 'Votre écran va s\'allumer en rythme avec la salle.\nMontez la **luminosité au maximum** et gardez cette page ouverte.', rich: true, max: 400 },
      { key: 'join.button', label: 'Bouton pour rejoindre', def: 'Rejoindre', max: 30 },
      { key: 'join.torch', label: 'Case « flash » (Android seulement)', def: 'Autoriser le flash', max: 60 },
    ] },
    { page: 'phone', group: 'Choix de la zone (plan de salle)', screen: 'zone', items: [
      { key: 'zone.title', label: 'Question posée', def: 'Où êtes-vous dans la salle ?', max: 80,
        hint: 'C\'est aussi le titre du plan dans l\'éditeur de plan.' },
      { key: 'zone.stage', label: 'Mot écrit sur la scène', def: 'SCÈNE', max: 20 },
      { key: 'zone.skip', label: 'Bouton « je ne sais pas »', def: 'Je ne sais pas', max: 30 },
      { key: 'zone.ok', label: 'Bouton de validation', def: 'C\'est ici', max: 30 },
      { key: 'zone.tag', label: 'Lien pour changer de zone (en haut à gauche)', def: '📍 choisir ma zone', max: 40 },
    ] },
    { page: 'phone', group: 'Tirage au sort', screen: 'winner', items: [
      { key: 'win.code', label: 'Devant le code du gagnant', def: 'Code :', max: 30,
        hint: 'Le texte « GAGNÉ ! » et le message des perdants se règlent dans l\'onglet Tirage de la régie.' },
    ] },
    { page: 'phone', group: 'Messages de connexion', screen: 'status', items: [
      { key: 'status.reconnect', label: 'Pendant une reconnexion', def: 'Reconnexion…', max: 60 },
      { key: 'status.tip', label: 'Conseil affiché 5 s après « Rejoindre » (sans HTTPS)', def: 'Astuce : désactivez la mise en veille', max: 80, screen: 'tip' },
    ] },

    // ===================== Page Live (tablette régisseur / client) =====================
    { page: 'live', group: 'Écran du code PIN', screen: 'login', items: [
      { key: 'live.login.title', label: 'Titre', def: '💡 PhoneLight — Live', max: 60 },
      { key: 'live.login.error', label: 'Code refusé', def: 'Code incorrect', max: 60 },
    ] },
    { page: 'live', group: 'Bandeau du haut', screen: 'app', items: [
      { key: 'live.title', label: 'Titre si aucun nom d\'événement', def: 'PhoneLight', max: 60,
        hint: 'Le nom de l\'événement (onglet Événements de la régie) passe avant ce titre.' },
      { key: 'live.conn.wait', label: 'Connexion en cours', def: 'Connexion…', max: 30 },
      { key: 'live.conn.ok', label: 'Connecté', def: '● Connecté', max: 30 },
      { key: 'live.conn.off', label: 'Déconnecté', def: 'Déconnecté', max: 30 },
      { key: 'live.count', label: 'Après le nombre de téléphones', def: 'téléphones', max: 30 },
      { key: 'live.fullscreen', label: 'Bouton plein écran', def: '⛶ Plein écran', max: 30 },
    ] },
    { page: 'live', group: 'Boutons de la grille', screen: 'app', items: [
      { key: 'live.hint.flash', label: 'Sous un bouton Flash', def: 'maintenir', max: 40 },
      { key: 'live.hint.toggleOff', label: 'Sous un bouton Toggle (inactif)', def: 'appuyer pour activer', max: 40 },
      { key: 'live.hint.toggleOn', label: 'Sous un bouton Toggle (actif)', def: 'actif · appuyer pour revenir', max: 40 },
      { key: 'live.empty', label: 'Grille vide', screen: 'empty', def: 'Aucun preset pour l\'instant.\nIls se créent dans la régie (onglet Programmation → Enregistrer).', rich: true, max: 300 },
    ] },
    { page: 'live', group: 'Commandes du bas', screen: 'app', items: [
      { key: 'live.dim', label: 'Curseur d\'intensité', def: 'Intensité', max: 30 },
      { key: 'live.flash', label: 'Bouton flash', def: 'FLASH', max: 20 },
      { key: 'live.blackout', label: 'Bouton noir', def: 'NOIR', max: 20 },
      { key: 'live.draw', label: 'Bouton tirage', def: '🎲 TIRAGE', max: 20 },
      { key: 'live.draw.prompt', label: 'Question du tirage', def: 'Nombre de gagnants ?', max: 60 },
      { key: 'live.winners', label: 'Devant la liste des gagnants', def: 'Gagnants :', max: 30 },
      { key: 'live.winners.clear', label: 'Bouton pour effacer les gagnants', def: 'Effacer', max: 20 },
    ] },
  ];

  // Index clé → définition, pour aller vite
  const BY_KEY = {};
  for (const g of SCHEMA) for (const it of g.items) BY_KEY[it.key] = it;

  // Textes personnalisés reçus du serveur (seulement ceux qui ont été modifiés)
  let custom = {};

  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));

  // Texte final d'une clé : le texte modifié s'il existe, sinon le texte par défaut
  function t(key) {
    const v = custom[key];
    if (typeof v === 'string' && v.trim() !== '') return v;
    return BY_KEY[key] ? BY_KEY[key].def : key;
  }

  // Mise en forme d'un texte « riche » : **gras** et retours à la ligne. Tout le reste est échappé (pas de HTML).
  function rich(s) {
    return esc(s).replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>').replace(/\r?\n/g, '<br>');
  }

  // Applique les textes à tous les éléments marqués data-t / data-t-rich dans « root »
  function apply(root) {
    root = root || document;
    root.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    root.querySelectorAll('[data-t-rich]').forEach(el => { el.innerHTML = rich(t(el.dataset.tRich)); });
    if (root === document && document.documentElement.dataset.tTitle) document.title = t(document.documentElement.dataset.tTitle);
  }

  // Remplace les textes personnalisés (objet { clé: texte }) puis met la page à jour
  // Sans effet si rien n'a changé : la page Live reçoit les textes avec chaque mise à jour d'état.
  const listeners = [];
  let lastJson = null;
  function set(texts) {
    const next = texts && typeof texts === 'object' ? { ...texts } : {};
    const json = JSON.stringify(next);
    if (json === lastJson) return;
    lastJson = json;
    custom = next;
    apply(document);
    listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  }
  // Pour les pages qui écrivent des textes par script : rappelées après chaque changement
  function onChange(fn) { listeners.push(fn); }

  // Chargement initial depuis le serveur (route publique, lecture seule)
  function load() {
    return fetch('/api/texts', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : {})
      .then(j => set(j.texts || {}))
      .catch(() => apply(document));   // serveur injoignable : on garde les textes par défaut
  }

  window.PLTexts = { SCHEMA, BY_KEY, t, rich, esc, apply, set, onChange, load, get custom() { return { ...custom }; } };
})();
