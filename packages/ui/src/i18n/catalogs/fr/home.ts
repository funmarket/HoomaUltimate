import type { HomeCatalog } from "../types.js";

const home: HomeCatalog = {
  quickActions: "Accès rapide",
  featuresLabel: "Fonctionnalités HOOMA",
  hero: {
    eyebrow: "TON FOOT DE QUARTIER",
    title: "Trouve tes potes. Trouve le match.",
  },
  gateways: {
    hooma: "Communauté",
    teams: "Gère ton effectif",
    pitch: "Trouve un terrain",
    spots: "Cafés & bars",
    ride: "Direction le match",
    requests: "Matos & coups de main",
  },
  now: {
    useLocation: "Utiliser ma position",
    findingLocation: "Localisation en cours…",
    partial: "Certaines activités sont temporairement indisponibles.",
    clearLocation: "Désactiver la localisation",
    locationUnavailable: "Position indisponible. Les cartes restent triées par heure de début.",
    eyebrow: "EN DIRECT PRÈS DE TOI",
    introFocused: "Ton HOOMA d’abord, puis tout ce qui bouge sur HOOMA en ce moment.",
    intro: "Tout ce qui bouge sur HOOMA en ce moment.",
    liveLabel: "Fil d’activité en direct",
    live: "LIVE",
    loading: "On regarde ce qui se passe…",
    empty: "Rien d’urgent pour l’instant. Repasse un peu plus tard.",
    retry: "Réessayer",
    loadFailed: "Impossible de charger l’activité en direct",
    refreshPaused: "Actualisation en pause. Voici la dernière activité disponible.",
  },
  feed: {
    urgency: {
      LIVE_NOW: "EN DIRECT",
      JUST_STARTED: "COUP D’ENVOI",
      ACTIVE: "EN COURS",
      STARTING_SOON: "ÇA COMMENCE BIENTÔT",
      ENDING_SOON: "BIENTÔT FINI",
      FINAL_MINUTES: "DERNIÈRES MINUTES",
      UPCOMING: "À VENIR",
    },
    viewActivity: "Voir l’activité",
    hideDetails: "Masquer les détails",
    openActivity: "Ouvrir l’activité ↗",
  },
};

export default home;
