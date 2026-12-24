import type { HomeCatalog } from "../types.js";

const home: HomeCatalog = {
  quickActions: "Azioni rapide",
  featuresLabel: "Funzioni di HOOMA",
  hero: {
    eyebrow: "IL TUO CALCIO DI QUARTIERE",
    title: "Trova la tua gente. Trova la partita.",
  },
  gateways: {
    hooma: "Comunità",
    teams: "Gestisci la rosa",
    pitch: "Trova un campo",
    spots: "Bar e locali",
    ride: "Verso la partita",
    requests: "Attrezzatura e aiuto",
  },
  now: {
    useLocation: "Usa la mia posizione",
    findingLocation: "Ricerca della posizione…",
    partial: "Alcune attività non sono disponibili al momento.",
    clearLocation: "Disattiva la posizione",
    locationUnavailable: "Posizione non disponibile. Le schede restano in ordine di inizio.",
    eyebrow: "LIVE VICINO A TE",
    introFocused: "Prima il tuo HOOMA, poi tutto quello che succede su HOOMA adesso.",
    intro: "Tutto quello che succede su HOOMA adesso.",
    liveLabel: "Attività in diretta",
    live: "LIVE",
    loading: "Vediamo cosa succede…",
    empty: "Niente di urgente per ora. Ripassa tra un po’.",
    retry: "Riprova",
    loadFailed: "Impossibile caricare l’attività in diretta",
    refreshPaused: "Aggiornamento in pausa. Ti mostriamo l’ultima attività disponibile.",
  },
  feed: {
    urgency: {
      LIVE_NOW: "IN DIRETTA",
      JUST_STARTED: "CALCIO D’INIZIO",
      ACTIVE: "IN CORSO",
      STARTING_SOON: "TRA POCO",
      ENDING_SOON: "STA PER FINIRE",
      FINAL_MINUTES: "ULTIMI MINUTI",
      UPCOMING: "IN ARRIVO",
    },
    viewActivity: "Vedi attività",
    hideDetails: "Nascondi dettagli",
    openActivity: "Apri attività ↗",
  },
};

export default home;
