import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  playGamesOrganized: "Matchs organisés",
  playAttended: "Présents",
  playNoShows: "Absences",
  playSharedMatches: "Matchs partagés",
  playSharedMatchesError: "Les matchs partagés n’ont pas pu être chargés.",
  account: {
    menuLabel: "Compte HOOMA",
    loading: "Chargement du compte",
    open: "Profil et compte",
    guest: "Se connecter ou créer un compte",
    home: "Accueil HOOMA",
    signOut: "Se déconnecter",
    signOutFailed: "Impossible de confirmer ta déconnexion. Réessaie.",
    sections: {
      controlCenters: "Centres de contrôle",
      account: "Compte",
      platform: "Plateforme",
    },
    items: {
      coachControlRoom: "Gère tes Teams",
      whistleBoard: "Tes conversations en cours",
      settingsTitle: "Paramètres & sécurité",
      settings: "Compte, connexion & apparence",
      platformControlRoom: "Opérations, sécurité & administration",
    },
  },
  language: {
    title: "Langue",
    choose: "Choisis ta langue",
    coverage:
      "Traduits : l’accueil, Play, la découverte dans Watch et ce menu. D’autres écrans restent en anglais.",
    screenLoading: "Chargement de cet écran…",
    screenUnavailable: "Impossible de charger cet écran.",
    reloadScreen: "Recharger",
    switchFailed: "Cette langue n’a pas pu charger. Ta langue actuelle n’a pas changé. Réessaie.",
    saveFailed:
      "Impossible d’enregistrer ta langue sur ton compte. Elle reste active sur cet appareil.",
  },
};

export default common;
