import { useEffect, useRef, useState } from "react";

export function summaryStart(data: FormData, language: string): string {
  const start = String(data.get("startsAt") ?? "");
  return start
    ? new Intl.DateTimeFormat(language, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(start))
    : "";
}

/** One line of what is about to be sent, read from the form itself. */
export function PlaySummary({
  describe,
}: {
  /** The parts of the line; an empty one is left out. */
  readonly describe: (data: FormData) => readonly string[];
}) {
  const node = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState("");
  const latest = useRef(describe);
  latest.current = describe;
  const read = () => {
    const form = node.current?.closest("form");
    if (!form) return;
    const data = new form.ownerDocument.defaultView!.FormData(form);
    setText(latest.current(data).filter(Boolean).join(" - "));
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
  }, []);
  return (
    <p className="play-summary" ref={node} dir="auto">
      {text}
    </p>
  );
}
