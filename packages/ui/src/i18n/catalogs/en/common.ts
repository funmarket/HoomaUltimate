const common = {
  playGamesOrganized: "Games organized",
  playAttended: "Attended",
  playNoShows: "No-shows",
  playSharedMatches: "Shared matches",
  playSharedMatchesError: "Shared matches could not be loaded.",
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
    coverage:
      "Translated: Home, Play, Watch discovery and this menu. Other screens and some shared tools remain in English.",
    screenLoading: "Loading this screen…",
    screenUnavailable: "This screen could not be loaded.",
    reloadScreen: "Reload",
    switchFailed: "That language couldn’t load. Your current language is unchanged. Try again.",
    saveFailed: "We couldn't save your language to your account. It's still set on this device.",
  },
} as const;

export default common;
