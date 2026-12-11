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
    coverage: "المترجَم حتى الآن: الرئيسية وهذه القائمة. باقي الشاشات تبقى بالإنجليزية حاليًا.",
    saveFailed: "تعذّر حفظ اللغة في حسابك. ستبقى مفعّلة على هذا الجهاز.",
  },
};

export default common;
