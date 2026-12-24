import english from "../../packages/ui/src/i18n/catalogs/en/teams.js";
import type { TeamsText } from "../../packages/frontend/src/teams/use-teams-text.js";

/** The English wording, for wording helpers tested without a screen. */
export const t = ((key: keyof typeof english, options?: Record<string, unknown>) =>
  String(english[key]).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(options?.[name]),
  )) as TeamsText;
