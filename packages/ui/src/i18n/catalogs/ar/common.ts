import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
  playGamesOrganized: "ماتشات نظّمها",
  playAttended: "حضر",
  playNoShows: "لم يحضر",
  playSharedMatches: "الماتشات المشاركة",
  playSharedMatchesError: "ما نجّمناش نحمّلو الماتشات المشاركة.",
  account: {
    menuLabel: "حساب HOOMA",
    loading: "جارٍ تحميل الحساب",
    open: "الملف الشخصي والحساب",
    guest: "سجّل الدخول أو أنشئ حسابًا",
    home: "رئيسية HOOMA",
    signOut: "تسجيل الخروج",
    signOutFailed: "تعذّر تأكيد تسجيل الخروج. حاول مرة أخرى.",
    sections: {
      controlCenters: "مراكز التحكم",
      account: "الحساب",
      platform: "المنصة",
    },
    items: {
      coachControlRoom: "أدِر Teams الخاصة بك",
      whistleBoard: "محادثاتك النشطة",
      settingsTitle: "الإعدادات والأمان",
      settings: "الحساب وتسجيل الدخول والمظهر",
      platformControlRoom: "العمليات والسلامة والإدارة",
    },
  },
  language: {
    title: "اللغة",
    choose: "اختر لغتك",
    coverage:
      "الترجمة متاحة في الرئيسية وPlay وتصفّح Watch وهذه القائمة. بعض الشاشات والأدوات ما زالت بالإنجليزية.",
    screenLoading: "جاري تحميل الشاشة…",
    screenUnavailable: "تعذّر تحميل الشاشة.",
    reloadScreen: "أعد التحميل",
    switchFailed: "تعذّر تحميل هذه اللغة. لم تتغيّر لغتك. حاول مرة أخرى.",
    saveFailed: "تعذّر حفظ اللغة في حسابك. ستبقى مفعّلة على هذا الجهاز.",
  },
};

export default common;
