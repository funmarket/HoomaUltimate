import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import english from "@hooma/ui/teams-english";
import { useCallback, useRef } from "react";
import { useHoomaFrontend } from "../context";

type TeamsTextKey = keyof typeof english;

/** The route owns its immediate English fallback without adding it to the shell bundle. */
export function useTeamsText() {
  const { t } = useHoomaTranslation("teams");
  return (key: TeamsTextKey, options?: TranslateOptions) =>
    t(key, { ...options, defaultValue: english[key] });
}

/** The translator itself, for wording helpers that are not components. */
export type TeamsText = ReturnType<typeof useTeamsText>;

/** Describes a failed request in the language on screen. The function itself never changes with it. */
export function useTeamsFailure() {
  const { protectedError } = useHoomaFrontend();
  const t = useTeamsText();
  const text = useRef(t);
  text.current = t;
  return useCallback(
    (reason: unknown, fallback: TeamsTextKey) => protectedError(reason, text.current(fallback)),
    [protectedError],
  );
}
