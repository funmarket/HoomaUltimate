import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  playGamesOrganized: "Partite organizzate",
  playAttended: "Presenze",
  playNoShows: "Assenze",
  playSharedMatches: "Partite condivise",
  playSharedMatchesError: "Impossibile caricare le partite condivise.",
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
    coverage:
      "Tradotti: Home, Play, la ricerca in Watch e questo menu. Altre schermate restano in inglese.",
    screenLoading: "Caricamento della schermata…",
    screenUnavailable: "Non è stato possibile caricare la schermata.",
    reloadScreen: "Ricarica",
    switchFailed:
      "Non è stato possibile caricare la lingua. La lingua attuale non è cambiata. Riprova.",
    saveFailed:
      "Non siamo riusciti a salvare la lingua nel tuo account. Resta attiva su questo dispositivo.",
  },
};

export default common;
