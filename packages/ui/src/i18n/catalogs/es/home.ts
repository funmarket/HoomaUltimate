import type { HomeCatalog } from "../types.js";

const home: HomeCatalog = {
  quickActions: "Accesos rápidos",
  featuresLabel: "Funciones de HOOMA",
  hero: {
    eyebrow: "TU BARRIO FUTBOLERO",
    title: "Encuentra a tu gente. Encuentra el partido.",
  },
  gateways: {
    hooma: "Comunidad",
    teams: "Gestiona tu plantilla",
    pitch: "Encuentra campo",
    spots: "Cafés y bares",
    ride: "Rumbo al partido",
    requests: "Material y ayuda",
  },
  now: {
    useLocation: "Usar mi ubicación actual",
    findingLocation: "Buscando tu ubicación…",
    partial: "Algunas actividades no están disponibles por el momento.",
    clearLocation: "Desactivar ubicación",
    locationUnavailable:
      "Ubicación no disponible. Las tarjetas siguen ordenadas por hora de inicio.",
    eyebrow: "EN VIVO CERCA DE TI",
    introFocused: "Primero tu HOOMA, luego todo lo que pasa en HOOMA ahora mismo.",
    intro: "Todo lo que pasa en HOOMA ahora mismo.",
    liveLabel: "Actividad en vivo",
    live: "EN VIVO",
    loading: "Viendo qué está pasando…",
    empty: "Nada urgente por ahora. Vuelve en un rato.",
    retry: "Reintentar",
    loadFailed: "No se pudo cargar la actividad en vivo",
    refreshPaused: "Actualización en pausa. Te mostramos la última actividad que tenemos.",
  },
  feed: {
    urgency: {
      LIVE_NOW: "EN VIVO",
      JUST_STARTED: "ARRANCÓ",
      ACTIVE: "EN JUEGO",
      STARTING_SOON: "EMPIEZA PRONTO",
      ENDING_SOON: "TERMINA PRONTO",
      FINAL_MINUTES: "MINUTOS FINALES",
      UPCOMING: "PRÓXIMAMENTE",
    },
    viewActivity: "Ver actividad",
    hideDetails: "Ocultar detalles",
    openActivity: "Abrir actividad ↗",
  },
};

export default home;
