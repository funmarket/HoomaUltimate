import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  account: {
    menuLabel: "Account HOOMA",
    loading: "Caricamento account",
    open: "Profilo e account",
    guest: "Accedi o crea un account",
    home: "Home di HOOMA",
    signOut: "Esci",
    signOutFailed: "Non siamo riusciti a confermare l’uscita. Riprova.",
    sections: {
      controlCenters: "Centri di controllo",
      account: "Account",
      platform: "Piattaforma",
    },
    items: {
      coachControlRoom: "Gestisci i tuoi Teams",
      whistleBoard: "Le tue conversazioni attive",
      settingsTitle: "Impostazioni e sicurezza",
      settings: "Account, accesso e aspetto",
      platformControlRoom: "Operazioni, sicurezza e amministrazione",
    },
  },
  language: {
    title: "Lingua",
    choose: "Scegli la tua lingua",
    coverage: "Già tradotti: la Home e questo menu. Le altre schermate per ora restano in inglese.",
    saveFailed:
      "Non siamo riusciti a salvare la lingua nel tuo account. Resta attiva su questo dispositivo.",
  },
};

export default common;
