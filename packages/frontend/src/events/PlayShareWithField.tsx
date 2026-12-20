import type { PlayShareGroup, PlayShareTarget } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { useEventApi } from "./useEventApi";

type ShareKind = PlayShareGroup["kind"] | "EVERYONE";

export function PlayShareWithField({
  kind,
  onKindChange,
  enabled,
  communityOnly = false,
}: {
  readonly kind: ShareKind;
  readonly onKindChange: (kind: ShareKind) => void;
  readonly enabled: boolean;
  readonly communityOnly?: boolean;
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
      <label className="hooma-touch-field" dir="auto">
        {t("playShareWith")}
        <select
          value={kind}
          onChange={(event) => {
            const next = event.target.value;
            if (next !== "EVERYONE" && next !== "ATHLETES" && next !== "HOOMA") return;
            setTargetId("");
            if (next === "EVERYONE") {
              setTargets([]);
              setState("loading");
            }
            onKindChange(next);
          }}
        >
          <option value="EVERYONE">
            {t(communityOnly ? "playShareChooseTarget" : "playShareEveryone")}
          </option>
          <option value="ATHLETES">{t("playShareAthletes")}</option>
          <option value="HOOMA">{t("playShareHooma")}</option>
        </select>
      </label>
      {kind !== "EVERYONE" ? (
        <label className="hooma-touch-field" dir="auto">
          {t("playShareChooseTarget")}
          <select
            name="shareTargetId"
            required
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
          >
            <option value="">
              {t(
                state === "loading"
                  ? "playShareLoading"
                  : state === "failed"
                    ? "playShareUnavailable"
                    : options.length
                      ? "playShareChooseTarget"
                      : "playShareNoTargets",
              )}
            </option>
            {options.map((target) => (
              <option key={target.id} value={target.id}>
                {target.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {kind !== "EVERYONE" && state === "failed" ? (
        <button
          className="hooma-touch-action"
          type="button"
          onClick={() => setRetry((value) => value + 1)}
        >
          {t("playShareRetry")}
        </button>
      ) : null}
      <small className="muted">{t("playShareVisibilityHint")}</small>
    </div>
  );
}
