import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  playGamesOrganized: "Organisierte Spiele",
  playAttended: "Anwesend",
  playNoShows: "Nicht erschienen",
  playSharedMatches: "Geteilte Spiele",
  playSharedMatchesError: "Geteilte Spiele konnten nicht geladen werden.",
  account: {
    menuLabel: "HOOMA-Konto",
    loading: "Konto wird geladen",
    open: "Profil und Konto",
    guest: "Anmelden oder Konto erstellen",
    home: "HOOMA Startseite",
    signOut: "Abmelden",
    signOutFailed: "Wir konnten deine Abmeldung nicht bestätigen. Bitte versuch es nochmal.",
    sections: {
      controlCenters: "Kontrollzentren",
      account: "Konto",
      platform: "Plattform",
    },
    items: {
      coachControlRoom: "Deine Teams verwalten",
      whistleBoard: "Deine aktiven Unterhaltungen",
      settingsTitle: "Einstellungen & Sicherheit",
      settings: "Konto, Login & Darstellung",
      platformControlRoom: "Betrieb, Sicherheit & Verwaltung",
    },
  },
  language: {
    title: "Sprache",
    choose: "Wähle deine Sprache",
    coverage:
      "Übersetzt: Startseite, Play, die Suche in Watch und dieses Menü. Andere Seiten bleiben auf Englisch.",
    screenLoading: "Diese Ansicht wird geladen…",
    screenUnavailable: "Diese Ansicht konnte nicht geladen werden.",
    reloadScreen: "Neu laden",
    switchFailed:
      "Diese Sprache konnte nicht geladen werden. Deine aktuelle Sprache bleibt unverändert. Versuch es erneut.",
    saveFailed:
      "Wir konnten deine Sprache nicht in deinem Konto speichern. Auf diesem Gerät bleibt sie aktiv.",
  },
};

export default common;
