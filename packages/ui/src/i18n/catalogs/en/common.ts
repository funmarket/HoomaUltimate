const common = {
  account: {
    menuLabel: "HOOMA account",
    loading: "Loading account",
    open: "Profile and account",
    guest: "Sign in or create account",
    home: "HOOMA home",
    signOut: "Sign out",
    signOutFailed: "We couldn't confirm your sign-out. Please try again.",
    sections: {
      controlCenters: "Control centers",
      account: "Account",
      platform: "Platform",
    },
    items: {
      coachControlRoom: "Manage your Teams",
      whistleBoard: "Your active conversations",
      settingsTitle: "Settings & Security",
      settings: "Account, login & appearance",
      platformControlRoom: "Operations, safety & administration",
    },
  },
  language: {
    title: "Language",
    choose: "Choose your language",
    coverage: "Translated so far: Home and this menu. Other screens stay in English for now.",
    saveFailed: "We couldn't save your language to your account. It's still set on this device.",
  },
} as const;

export default common;
