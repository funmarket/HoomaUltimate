import type { HomeCatalog } from "../types.js";

const home: HomeCatalog = {
  quickActions: "Schnellzugriff",
  featuresLabel: "HOOMA-Funktionen",
  hero: {
    eyebrow: "DEIN FUSSBALL-VIERTEL",
    title: "Finde deine Leute. Finde dein Spiel.",
  },
  gateways: {
    hooma: "Community",
    teams: "Kader verwalten",
    pitch: "Platz finden",
    spots: "Cafés & Lounges",
    ride: "Ab zum Spiel",
    requests: "Ausrüstung & Hilfe",
  },
  now: {
    useLocation: "Meinen Standort verwenden",
    findingLocation: "Standort wird gesucht…",
    partial: "Einige Aktivitäten sind vorübergehend nicht verfügbar.",
    clearLocation: "Standort ausschalten",
    locationUnavailable: "Standort nicht verfügbar. Die Karten bleiben nach Startzeit sortiert.",
    eyebrow: "LIVE IN DEINER NÄHE",
    introFocused: "Erst dein HOOMA, dann alles, was gerade auf HOOMA los ist.",
    intro: "Alles, was gerade auf HOOMA los ist.",
    liveLabel: "Live-Aktivitäten",
    live: "LIVE",
    loading: "Wir schauen, was gerade los ist …",
    empty: "Gerade ist nichts Dringendes los. Schau später wieder rein.",
    retry: "Nochmal versuchen",
    loadFailed: "Live-Aktivitäten konnten nicht geladen werden",
    refreshPaused:
      "Live-Aktualisierung pausiert. Du siehst die letzten Aktivitäten, die wir haben.",
  },
  feed: {
    urgency: {
      LIVE_NOW: "LIVE",
      JUST_STARTED: "ANPFIFF",
      ACTIVE: "LÄUFT",
      STARTING_SOON: "GLEICH GEHT’S LOS",
      ENDING_SOON: "BALD VORBEI",
      FINAL_MINUTES: "SCHLUSSPHASE",
      UPCOMING: "DEMNÄCHST",
    },
    viewActivity: "Aktivität ansehen",
    hideDetails: "Details ausblenden",
    openActivity: "Aktivität öffnen ↗",
  },
};

export default home;
