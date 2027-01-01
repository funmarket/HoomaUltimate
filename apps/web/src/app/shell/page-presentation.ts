import { DRIVER_REGISTRATION_PATH } from "../../profile/driver-registration-path";

export const SHELL_PRESENTATION = {
  STANDARD: "standard",
  MEDIA_FIRST: "media-first",
  /** The page alone: no account bar and no bottom navigation. */
  CHROME_FREE: "chrome-free",
  /** A page opened from another one: its own Back bar and no bottom navigation. */
  PAGE_BAR: "page-bar",
} as const;

export type ShellPresentation = (typeof SHELL_PRESENTATION)[keyof typeof SHELL_PRESENTATION];

const presentationByPath: Readonly<Record<string, ShellPresentation>> = {
  "/": SHELL_PRESENTATION.MEDIA_FIRST,
  "/telegram": SHELL_PRESENTATION.MEDIA_FIRST,
  "/play": SHELL_PRESENTATION.MEDIA_FIRST,
  "/watch": SHELL_PRESENTATION.MEDIA_FIRST,
  "/hooma": SHELL_PRESENTATION.MEDIA_FIRST,
  "/athletes": SHELL_PRESENTATION.MEDIA_FIRST,
  "/athletes/venues": SHELL_PRESENTATION.MEDIA_FIRST,
  "/teams": SHELL_PRESENTATION.MEDIA_FIRST,
  "/pitch": SHELL_PRESENTATION.MEDIA_FIRST,
  "/places": SHELL_PRESENTATION.MEDIA_FIRST,
  "/requests": SHELL_PRESENTATION.MEDIA_FIRST,
  "/requests/fundme": SHELL_PRESENTATION.MEDIA_FIRST,
  "/requests/donations": SHELL_PRESENTATION.MEDIA_FIRST,
  "/athletes/gear-up": SHELL_PRESENTATION.MEDIA_FIRST,
  "/rides": SHELL_PRESENTATION.CHROME_FREE,
  "/rides/matchday": SHELL_PRESENTATION.CHROME_FREE,
  "/rides/anywhere": SHELL_PRESENTATION.CHROME_FREE,
  "/rides/mine": SHELL_PRESENTATION.PAGE_BAR,
  [DRIVER_REGISTRATION_PATH]: SHELL_PRESENTATION.CHROME_FREE,
};

export function shellPresentationForPath(pathname: string): ShellPresentation {
  const path = pathname.replace(/\/$/, "") || "/";
  // An Athlete Passport has its own bar above and its own buttons below.
  if (/^\/arena\/athletes\/[^/]+$/.test(path)) return SHELL_PRESENTATION.CHROME_FREE;
  // Arena's tabs share one page, whose banner stands right under the account bar.
  if (/^\/arena(\/(challenges|catalogue|ranks|training|gladiators)(\/[^/]+)?)?$/.test(path))
    return SHELL_PRESENTATION.MEDIA_FIRST;
  return presentationByPath[path] ?? SHELL_PRESENTATION.STANDARD;
}
