import type { CommonCatalog } from "../types.js";

const common: CommonCatalog = {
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
      "المترجَم توّا: الرئيسية وPlay والقائمة هاذي. باقي المنتجات وبعض الأدوات المشتركة مازالت بالإنجليزية.",
    screenLoading: "الشاشة قاعدة تتحمّل…",
    screenUnavailable: "ما نجمناش نحمّلوا الشاشة.",
    reloadScreen: "عاود حمّل",
    switchFailed: "ما نجمناش نحمّلوا اللغة هاذي. لغتك الحالية ما تبدّلتش. عاود جرّب.",
    saveFailed: "تعذّر حفظ اللغة في حسابك. ستبقى مفعّلة على هذا الجهاز.",
  },
};

export default common;
