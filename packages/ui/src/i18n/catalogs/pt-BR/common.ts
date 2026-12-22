import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  playGamesOrganized: "Partidas organizadas",
  playAttended: "Presenças",
  playNoShows: "Faltas",
  playSharedMatches: "Partidas compartilhadas",
  playSharedMatchesError: "Não foi possível carregar as partidas compartilhadas.",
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
    coverage:
      "Já traduzidos: Início, Play, a busca no Watch e este menu. Outras telas continuam em inglês.",
    screenLoading: "Carregando esta tela…",
    screenUnavailable: "Não deu pra carregar esta tela.",
    reloadScreen: "Recarregar",
    switchFailed: "Não deu pra carregar esse idioma. Seu idioma atual não mudou. Tente de novo.",
    saveFailed: "Não conseguimos salvar o idioma na sua conta. Ele continua ativo neste aparelho.",
  },
};

export default common;
