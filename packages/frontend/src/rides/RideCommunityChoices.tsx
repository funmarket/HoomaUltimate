import { useEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";

type CommunityChoice = { id: string; name: string };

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
  return (
    <fieldset className="ride-form-section" disabled={disabled}>
      <legend>Choose HOOMAs</legend>
      {communities.map(({ id, name }) => (
        <label className="hooma-touch-action" key={id}>
          <input
            type="checkbox"
            checked={selected.includes(id)}
            onChange={(event) =>
              onChange(
                event.target.checked ? [...selected, id] : selected.filter((item) => item !== id),
              )
            }
          />
          {name}
        </label>
      ))}
    </fieldset>
  );
}

export function RideOfferCommunitySharing({ offerId }: { offerId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const [communities, setCommunities] = useState<CommunityChoice[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState("");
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
          data.communityIds.filter((id) => data.communities.some((item) => item.id === id)),
        );
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setStatus(protectedError(reason, "Unable to load HOOMAs"));
      });
    return () => controller.abort();
  }, [offerId, protectedError, transport]);

  async function save() {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || saving) return;
    setSaving(true);
    setStatus("");
    try {
      const result = await createRideApi(transport).setOfferCommunityTargets(
        offerId,
        selected,
        signal,
      );
      if (signal.aborted) return;
      setSelected(result.communityIds);
      setStatus("HOOMA sharing saved");
    } catch (reason) {
      if (!signal.aborted) setStatus(protectedError(reason, "Unable to save HOOMA sharing"));
    } finally {
      if (!signal.aborted) setSaving(false);
    }
  }

  return (
    <section className="ride-form-section ride-share-with">
      <h3>Share with</h3>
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
            Save HOOMA sharing
          </button>
        </>
      ) : communities ? (
        <p>Join or create a HOOMA to share this Ride offer.</p>
      ) : null}
      <p role="status">{status}</p>
    </section>
  );
}
