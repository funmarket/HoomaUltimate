import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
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
    coverage: "Ya traducido: Inicio y este menú. El resto de pantallas sigue en inglés por ahora.",
    saveFailed: "No pudimos guardar el idioma en tu cuenta. Sigue activo en este dispositivo.",
  },
};

export default common;
