import { useEffect, useRef, useState } from "react";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import type { RideCommunityTargets } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";

type CommunityChoice = { id: string; name: string; kind?: "ATHLETES" | undefined };

export function rideCommunityKey({ id, kind }: CommunityChoice) {
  return kind === "ATHLETES" ? `athletes:${id}` : `hooma:${id}`;
}

export function rideCommunityTargets(keys: readonly string[]): RideCommunityTargets {
  return {
    communityIds: keys.filter((key) => key.startsWith("hooma:")).map((key) => key.slice(6)),
    athletesCommunityIds: keys
      .filter((key) => key.startsWith("athletes:"))
      .map((key) => key.slice(9)),
  };
}

export function RideCommunityChoices({
  communities,
  selected,
  onChange,
  disabled,
}: {
  communities: readonly CommunityChoice[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
}) {
  const { t } = useHoomaTranslation();
  const chosen = communities.filter((one) => selected.includes(rideCommunityKey(one)));
  return (
    <fieldset className="ride-checks" disabled={disabled} aria-label={t("rideSharing.choose")}>
      <details className="ride-dropdown">
        <summary>
          <bdi>{chosen.map((one) => one.name).join(", ") || t("rideSharing.choose")}</bdi>
        </summary>
        <div className="ride-dropdown__list">
          {communities.map((community) => {
            const key = rideCommunityKey(community);
            return (
              <label className="ride-check" key={key}>
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, key]
                        : selected.filter((item) => item !== key),
                    )
                  }
                />
                <span>
                  <bdi>{community.name}</bdi> ·{" "}
                  {t(community.kind === "ATHLETES" ? "rideSharing.athletes" : "rideSharing.hooma")}
                </span>
              </label>
            );
          })}
        </div>
      </details>
    </fieldset>
  );
}

export function RideOfferCommunitySharing({ offerId }: { offerId: string }) {
  const { t } = useHoomaTranslation();
  const { transport, protectedError } = useHoomaFrontend();
  const [communities, setCommunities] = useState<CommunityChoice[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<"loadedFailed" | "saveFailed" | "saved" | "">("");
  const [saving, setSaving] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void createRideApi(transport)
      .getOfferCommunityTargets(offerId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setCommunities(data.communities);
        setSelected(
          data.communities
            .filter(({ id, kind }) =>
              (kind === "ATHLETES"
                ? (data.athletesCommunityIds ?? [])
                : data.communityIds
              ).includes(id),
            )
            .map(rideCommunityKey),
        );
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          protectedError(reason, "");
          setStatus("loadedFailed");
        }
      });
    return () => controller.abort();
  }, [offerId, protectedError, transport]);

  async function save() {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || saving) return;
    setSaving(true);
    setStatus("");
    try {
      await createRideApi(transport).setOfferCommunityTargets(
        offerId,
        rideCommunityTargets(selected),
        signal,
      );
      if (signal.aborted) return;
      setStatus("saved");
    } catch (reason) {
      if (!signal.aborted) {
        protectedError(reason, "");
        setStatus("saveFailed");
      }
    } finally {
      if (!signal.aborted) setSaving(false);
    }
  }

  return (
    <section className="ride-card">
      <h2 className="ride-heading">{t("rideSharing.shareWith")}</h2>
      {communities?.length ? (
        <>
          <RideCommunityChoices
            communities={communities}
            selected={selected}
            onChange={setSelected}
            disabled={saving}
          />
          <button
            type="button"
            className="ride-button"
            disabled={saving}
            onClick={() => void save()}
          >
            {t("rideSharing.save")}
          </button>
        </>
      ) : communities ? (
        <p>{t("rideSharing.join")}</p>
      ) : null}
      <p role="status">{status ? t(`rideSharing.${status}`) : null}</p>
    </section>
  );
}
