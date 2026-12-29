import { parseStreamLink } from "@hooma/contracts/arena-live";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../../context";
import { request } from "../../http";

export function FixtureBroadcastEditor({
  endpoint,
  checkAccess = false,
}: {
  readonly endpoint: string;
  readonly checkAccess?: boolean;
}) {
  const { t } = useHoomaTranslation("common");
  const { transport } = useHoomaFrontend();
  const [available, setAvailable] = useState(!checkAccess);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<"invalid" | "failed" | "saved" | null>(null);
  const pending = useRef(false);
  useEffect(() => {
    if (!checkAccess) return;
    const controller = new AbortController();
    void request<{ broadcastLink: string | null }>(transport, endpoint, {
      signal: controller.signal,
      cache: "no-store",
    }).then(
      (value) => {
        if (controller.signal.aborted) return;
        setLink(value.broadcastLink ?? "");
        setAvailable(true);
      },
      () => {
        if (!controller.signal.aborted) setAvailable(false);
      },
    );
    return () => controller.abort();
  }, [transport, endpoint, checkAccess]);

  async function save(value: string) {
    if (pending.current) return;
    if (value && !parseStreamLink(value)) {
      setFeedback("invalid");
      return;
    }
    pending.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      await request<void>(transport, endpoint, {
        method: "PUT",
        body: JSON.stringify({ link: value }),
      });
      setLink(value);
      setFeedback("saved");
    } catch {
      setFeedback("failed");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!available) return null;
  return (
    <details>
      <summary>{t("arenaLabels.streamHeading")}</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save(link.trim());
        }}
      >
        <label>
          {t("arenaLabels.streamInput")}
          <input
            type="url"
            value={link}
            maxLength={300}
            onChange={(event) => setLink(event.currentTarget.value)}
            disabled={busy}
          />
        </label>
        <button type="submit" disabled={busy || !link.trim()}>
          {t("arenaLabels.streamShare")}
        </button>
        <button type="button" disabled={busy} onClick={() => void save("")}>
          {t("arenaLabels.streamRemove")}
        </button>
        {feedback ? <p role="status">{t(`arenaLabels.stream_${feedback}`)}</p> : null}
      </form>
    </details>
  );
}
