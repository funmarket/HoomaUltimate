import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  playGamesOrganized: "Partidos organizados",
  playAttended: "Asistió",
  playNoShows: "No asistió",
  playSharedMatches: "Partidos compartidos",
  playSharedMatchesError: "No se pudieron cargar los partidos compartidos.",
  account: {
    menuLabel: "Cuenta de HOOMA",
    loading: "Cargando cuenta",
    open: "Perfil y cuenta",
    guest: "Inicia sesión o crea una cuenta",
    home: "Inicio de HOOMA",
    signOut: "Cerrar sesión",
    signOutFailed: "No pudimos confirmar el cierre de sesión. Inténtalo de nuevo.",
    sections: {
      controlCenters: "Centros de control",
      account: "Cuenta",
      platform: "Plataforma",
    },
    items: {
      coachControlRoom: "Gestiona tus Teams",
      whistleBoard: "Tus conversaciones activas",
      settingsTitle: "Ajustes y seguridad",
      settings: "Cuenta, acceso y apariencia",
      platformControlRoom: "Operaciones, seguridad y administración",
    },
  },
  language: {
    title: "Idioma",
    choose: "Elige tu idioma",
    coverage:
      "Ya traducidos: Inicio, Play, la búsqueda en Watch y este menú. Otras pantallas siguen en inglés.",
    screenLoading: "Cargando esta pantalla…",
    screenUnavailable: "No se pudo cargar esta pantalla.",
    reloadScreen: "Recargar",
    switchFailed:
      "No se pudo cargar ese idioma. Tu idioma actual no ha cambiado. Inténtalo de nuevo.",
    saveFailed: "No pudimos guardar el idioma en tu cuenta. Sigue activo en este dispositivo.",
  },
};

export default common;
