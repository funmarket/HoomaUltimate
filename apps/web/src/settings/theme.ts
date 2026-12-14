import type { AppearanceChoice } from "@hooma/ui/settings";

declare global {
  interface Window {
    readonly hoomaAppearance?: {
      readonly choices: readonly AppearanceChoice[];
      readonly current: string;
      set(value: string): void;
    };
  }
}

export function webAppearanceChoices(): readonly AppearanceChoice[] {
  return window.hoomaAppearance?.choices ?? [];
}

export function getWebAppearanceMode(): string {
  return window.hoomaAppearance?.current ?? "system";
}

export function saveWebAppearanceMode(mode: string): void {
  window.hoomaAppearance?.set(mode);
}
