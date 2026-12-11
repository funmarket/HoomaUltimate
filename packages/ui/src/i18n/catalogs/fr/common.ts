import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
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
      "Déjà traduit : l’accueil et ce menu. Les autres écrans restent en anglais pour l’instant.",
    saveFailed:
      "Impossible d’enregistrer ta langue sur ton compte. Elle reste active sur cet appareil.",
  },
};

export default common;
