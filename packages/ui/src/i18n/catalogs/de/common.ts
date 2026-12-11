import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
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
      "Schon übersetzt: Startseite und dieses Menü. Andere Bildschirme bleiben vorerst auf Englisch.",
    saveFailed:
      "Wir konnten deine Sprache nicht in deinem Konto speichern. Auf diesem Gerät bleibt sie aktiv.",
  },
};

export default common;
