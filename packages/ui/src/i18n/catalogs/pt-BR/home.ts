import type { HomeCatalog } from "../types.js";

const home: HomeCatalog = {
  quickActions: "Atalhos",
  featuresLabel: "Recursos do HOOMA",
  hero: {
    eyebrow: "O FUTEBOL DO SEU BAIRRO",
    title: "Ache sua galera. Ache o jogo.",
  },
  gateways: {
    hooma: "Comunidade",
    teams: "Gerencie o elenco",
    pitch: "Ache um campo",
    spots: "Cafés e barzinhos",
    ride: "Partiu jogo",
    requests: "Material e apoio",
  },
  now: {
    useLocation: "Usar minha localização atual",
    findingLocation: "Buscando sua localização…",
    partial: "Algumas atividades estão indisponíveis no momento.",
    clearLocation: "Desativar localização",
    locationUnavailable: "Localização indisponível. Os cartões continuam em ordem de início.",
    eyebrow: "AO VIVO PERTO DE VOCÊ",
    introFocused: "Seu HOOMA primeiro, depois tudo que tá rolando no HOOMA agora.",
    intro: "Tudo que tá rolando no HOOMA agora.",
    liveLabel: "Atividade ao vivo",
    live: "AO VIVO",
    loading: "Vendo o que tá rolando…",
    empty: "Nada urgente agora. Dá uma passada daqui a pouco.",
    retry: "Tentar de novo",
    loadFailed: "Não foi possível carregar a atividade ao vivo",
    refreshPaused: "Atualização pausada. Mostrando a atividade mais recente que temos.",
  },
  feed: {
    urgency: {
      LIVE_NOW: "AO VIVO",
      JUST_STARTED: "BOLA ROLANDO",
      ACTIVE: "EM ANDAMENTO",
      STARTING_SOON: "COMEÇA JÁ JÁ",
      ENDING_SOON: "TÁ ACABANDO",
      FINAL_MINUTES: "MINUTOS FINAIS",
      UPCOMING: "EM BREVE",
    },
    viewActivity: "Ver atividade",
    hideDetails: "Esconder detalhes",
    openActivity: "Abrir atividade ↗",
  },
};

export default home;
