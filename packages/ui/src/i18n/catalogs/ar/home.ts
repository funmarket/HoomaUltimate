import type { HomeCatalog } from "../types.js";

const home: HomeCatalog = {
  quickActions: "اختصارات",
  featuresLabel: "ميزات HOOMA",
  hero: {
    eyebrow: "الكورة في حيّك",
    title: "جمّع أصحابك. يلا نلعب!",
  },
  gateways: {
    hooma: "المجتمع",
    teams: "أدِر تشكيلتك",
    pitch: "اعثر على ملعب",
    spots: "مقاهٍ وصالات",
    ride: "يلا على المباراة",
    requests: "معدات ودعم",
  },
  now: {
    eyebrow: "مباشر بالقرب منك",
    introFocused: "مجتمعك على HOOMA أولًا، ثم آخر الأنشطة على HOOMA.",
    intro: "آخر الأنشطة على HOOMA.",
    liveLabel: "نشاط مباشر",
    live: "مباشر",
    loading: "لحظة، نشوف الجديد…",
    empty: "لا أخبار عاجلة الآن. ارجع بعد قليل.",
    retry: "حاول مرة أخرى",
    loadFailed: "تعذّر تحميل النشاط المباشر",
    refreshPaused: "التحديث المباشر متوقف مؤقتًا. نعرض لك آخر نشاط متوفر.",
  },
  feed: {
    urgency: {
      LIVE_NOW: "مباشر الآن",
      JUST_STARTED: "صافرة البداية",
      ACTIVE: "جارٍ الآن",
      STARTING_SOON: "يبدأ قريبًا",
      ENDING_SOON: "ينتهي قريبًا",
      FINAL_MINUTES: "الدقائق الأخيرة",
      UPCOMING: "قادم",
    },
    viewActivity: "عرض النشاط",
    hideDetails: "إخفاء التفاصيل",
    openActivity: "فتح النشاط ↗",
  },
};

export default home;
