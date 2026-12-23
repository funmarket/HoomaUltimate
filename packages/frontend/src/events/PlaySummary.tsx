import { footballFormatLabel, footballFormatSchema } from "@hooma/contracts";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useRef, useState } from "react";

/** One line of what is about to be published: format, kickoff and cost, read from the form itself. */
export function PlaySummary() {
  const { t, language } = useHoomaTranslation("play");
  const node = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState("");
  const read = () => {
    const form = node.current?.closest("form");
    if (!form) return;
    const data = new form.ownerDocument.defaultView!.FormData(form);
    const format = footballFormatSchema.safeParse(data.get("format"));
    const start = String(data.get("startsAt") ?? "");
    const amount = String(data.get("pitchAmount") ?? "").trim();
    setText(
      [
        format.success ? footballFormatLabel(format.data) : "",
        start
          ? new Intl.DateTimeFormat(language, {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
            }).format(new Date(start))
          : "",
        data.get("pitchCost") === "paid"
          ? amount
            ? t("playPerPlayer", { cost: `${amount} ${String(data.get("pitchCurrency"))}` })
            : t("pitchContributionPaid")
          : t("pitchContributionFree"),
      ]
        .filter(Boolean)
        .join(" - "),
    );
  };
  useEffect(read);
  useEffect(() => {
    const form = node.current?.closest("form");
    form?.addEventListener("input", read);
    form?.addEventListener("change", read);
    return () => {
      form?.removeEventListener("input", read);
      form?.removeEventListener("change", read);
    };
  }, [language]);
  return (
    <p className="play-summary" ref={node} dir="auto">
      {text}
    </p>
  );
}
