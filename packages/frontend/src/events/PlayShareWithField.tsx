import type { PlayShareGroup, PlayShareTarget } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { PlayChoices } from "./PlayChoices";
import { useEventApi } from "./useEventApi";

type ShareKind = PlayShareGroup["kind"] | "EVERYONE";

export function PlayShareWithField({
  kind,
  onKindChange,
  enabled,
}: {
  readonly kind: ShareKind;
  readonly onKindChange: (kind: ShareKind) => void;
  readonly enabled: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const api = useEventApi();
  const [targets, setTargets] = useState<PlayShareTarget[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [targetId, setTargetId] = useState("");
  const [retry, setRetry] = useState(0);
  const needsTargets = enabled && kind !== "EVERYONE";
  useEffect(() => {
    if (!needsTargets) return;
    const controller = new AbortController();
    setTargets([]);
    setState("loading");
    void api.playShareTargets(controller.signal).then(
      ({ items }) => {
        if (controller.signal.aborted) return;
        setTargets(items);
        setState("ready");
      },
      () => {
        if (!controller.signal.aborted) setState("failed");
      },
    );
    return () => controller.abort();
  }, [api, needsTargets, retry]);
  const options = targets.filter((target) => target.kind === kind);
  return (
    <div className="event-form__share">
      <PlayChoices
        legend={t("playShareWith")}
        layout="three"
        name="shareKind"
        value={kind}
        onChange={(next) => {
          if (next !== "EVERYONE" && next !== "ATHLETES" && next !== "HOOMA") return;
          setTargetId("");
          if (next === "EVERYONE") {
            setTargets([]);
            setState("loading");
          }
          onKindChange(next);
        }}
        options={[
          { value: "EVERYONE", label: t("playShareEveryone") },
          { value: "HOOMA", label: t("playShareHooma") },
          { value: "ATHLETES", label: t("playShareAthletes") },
        ]}
      />
      {kind !== "EVERYONE" ? (
        <PlayChoices
          legend={t("playShareChooseTarget")}
          layout="two"
          name="shareTargetId"
          required
          value={targetId}
          onChange={setTargetId}
          options={options.map((target) => ({ value: target.id, label: target.name }))}
        >
          {/* With nothing to pick, this still holds Next, as the required list did. */}
          {options.length ? null : (
            <input className="play-required" required value="" onChange={() => {}} tabIndex={-1} />
          )}
          {options.length ? null : (
            <p role="status">
              {t(
                state === "loading"
                  ? "playShareLoading"
                  : state === "failed"
                    ? "playShareUnavailable"
                    : "playShareNoTargets",
              )}
            </p>
          )}
        </PlayChoices>
      ) : null}
      {kind !== "EVERYONE" && state === "failed" ? (
        <button type="button" onClick={() => setRetry((value) => value + 1)}>
          {t("playShareRetry")}
        </button>
      ) : null}
    </div>
  );
}
