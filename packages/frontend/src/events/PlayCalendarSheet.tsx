import { useHoomaTranslation } from "@hooma/ui";
import { MonthCalendarSheet } from "../forms/MonthCalendarSheet";
import type { ComponentProps } from "react";
export function PlayCalendarSheet(
  props: Omit<ComponentProps<typeof MonthCalendarSheet>, "language" | "labels">,
) {
  const { t, language } = useHoomaTranslation("play");
  return (
    <MonthCalendarSheet
      {...props}
      language={language}
      labels={{
        close: t("closeGame"),
        previous: t("previousCalendarMonth"),
        next: t("nextCalendarMonth"),
        dayCount: (count) => t("dayGames", { count }),
      }}
    />
  );
}
