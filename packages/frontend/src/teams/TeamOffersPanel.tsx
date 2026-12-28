import { useCallback, useEffect, useMemo, useState } from "react";
import { TeamOfferCard } from "@hooma/ui/team";
import { useHoomaFrontend } from "../context";
import { createTeamOfferApi, type TeamPlayerOffer } from "./team-offer-api";

export function TeamOffersPanel({
  onAccepted,
  onCount,
}: {
  onAccepted?: () => void | Promise<void>;
  onCount?: (count: number) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamOfferApi(transport), [transport]);
  const [offers, setOffers] = useState<TeamPlayerOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const incoming = await api.incoming();
    setOffers(incoming);
  }, [api]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void api
      .incoming()
      .then((incoming) => {
        if (active) setOffers(incoming);
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load Team offers"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, protectedError]);

  async function accept(offer: TeamPlayerOffer) {
    setBusyOfferId(offer.id);
    setError("");
    try {
      await api.accept(offer.id);
      await onAccepted?.();
      await load();
    } catch (reason) {
      setError(protectedError(reason, "Unable to accept Team offer"));
    } finally {
      setBusyOfferId(null);
    }
  }

  async function decline(offer: TeamPlayerOffer) {
    setBusyOfferId(offer.id);
    setError("");
    try {
      await api.decline(offer.id);
      await load();
    } catch (reason) {
      setError(protectedError(reason, "Unable to decline Team offer"));
    } finally {
      setBusyOfferId(null);
    }
  }

  useEffect(() => {
    if (!loading && !error) onCount?.(offers.length);
  }, [loading, error, offers.length, onCount]);

  if (loading) return null;
  if (!offers.length && !error) return null;

  return (
    <section className="panel team-offers-panel">
      <div>
        <p className="eyebrow">TEAM OFFERS</p>
        <h3>Teams want you</h3>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="team-offers-list">
        {offers.map((offer) => (
          <TeamOfferCard
            key={offer.id}
            teamName={offer.team.name}
            badgeUrl={offer.team.badgeUrl}
            message={offer.message}
          >
            <button
              type="button"
              className="primary"
              disabled={busyOfferId === offer.id}
              onClick={() => void accept(offer)}
            >
              {busyOfferId === offer.id ? "Working…" : "Accept Spot"}
            </button>
            <button
              type="button"
              disabled={busyOfferId === offer.id}
              data-light-action="danger"
              onClick={() => void decline(offer)}
            >
              Decline
            </button>
          </TeamOfferCard>
        ))}
      </div>
    </section>
  );
}
