import type { PlayShareGroup, PlayShareTarget } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { PlayChoices } from "./PlayChoices";
import { useEventApi } from "./useEventApi";

type ShareKind = PlayShareGroup["kind"] | "EVERYONE";

export function PlayShareWithField({ enabled }: { readonly enabled: boolean }) {
  const { t } = useHoomaTranslation("play");
  const api = useEventApi();
  const [kind, setKind] = useState<ShareKind>("EVERYONE");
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
    <>
      <PlayChoices
        legend={t("playShareWith")}
        layout="fit"
        name="shareKind"
        value={kind}
        onChange={(next) => {
          if (next !== "EVERYONE" && next !== "ATHLETES" && next !== "HOOMA") return;
          setTargetId("");
          if (next === "EVERYONE") {
            setTargets([]);
            setState("loading");
          }
          setKind(next);
        }}
        options={[
          { value: "EVERYONE", label: t("playShareEveryone") },
          { value: "HOOMA", label: t("playShareHooma") },
          { value: "ATHLETES", label: t("playShareAthletes") },
        ]}
      >
        <p className="play-hint">{t("playShareVisibilityHint")}</p>
      </PlayChoices>
      {kind !== "EVERYONE" ? (
        <PlayChoices
          legend={t(kind === "ATHLETES" ? "playShareChooseSquad" : "playShareChooseTarget")}
          layout="rail"
          name="shareTargetId"
          required
          value={targetId}
          onChange={setTargetId}
          options={options.map((target) => ({ value: target.id, label: target.name }))}
        >
          {/* With nothing to pick, this still holds Next, as the required list did. */}
          {options.length ? null : (
            <input className="play-hidden" required value="" onChange={() => {}} tabIndex={-1} />
          )}
          {options.length ? null : (
            <p className="play-hint" role="status">
              {t(
                kind === "ATHLETES"
                  ? state === "loading"
                    ? "playShareSquadsLoading"
                    : state === "failed"
                      ? "playShareSquadsUnavailable"
                      : "playShareNoSquads"
                  : state === "loading"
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
        <button
          type="button"
          className="play-option"
          onClick={() => setRetry((value) => value + 1)}
        >
          {t("playShareRetry")}
        </button>
      ) : null}
    </>
  );
}
