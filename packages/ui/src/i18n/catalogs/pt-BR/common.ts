import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  account: {
    menuLabel: "Conta HOOMA",
    loading: "Carregando conta",
    open: "Perfil e conta",
    guest: "Entre ou crie uma conta",
    home: "Início do HOOMA",
    signOut: "Sair",
    signOutFailed: "Não conseguimos confirmar sua saída. Tente de novo.",
    sections: {
      controlCenters: "Centrais de controle",
      account: "Conta",
      platform: "Plataforma",
    },
    items: {
      coachControlRoom: "Gerencie seus Teams",
      whistleBoard: "Suas conversas ativas",
      settingsTitle: "Configurações e segurança",
      settings: "Conta, login e aparência",
      platformControlRoom: "Operações, segurança e administração",
    },
  },
  language: {
    title: "Idioma",
    choose: "Escolha seu idioma",
    coverage: "Já traduzido: Início e este menu. As outras telas continuam em inglês por enquanto.",
    saveFailed: "Não conseguimos salvar o idioma na sua conta. Ele continua ativo neste aparelho.",
  },
};

export default common;
