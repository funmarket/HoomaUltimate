import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { MyPlaceItem, PlaceModerationStatus } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { CheckCircleIcon, ChevronRightIcon, FootballIcon, PinIcon } from "../ui/HoomaIcons";
import { createPlacesApi } from "./api";
import { usePlacesText } from "./use-places-text";

function PlaceRow({ item }: { readonly item: MyPlaceItem }) {
  const { t } = usePlacesText();
  const id = encodeURIComponent(item.id);
  const isPitch = item.pitchStatus !== null;
  const status: PlaceModerationStatus =
    item.moderationStatus === "APPROVED" && item.pitchStatus
      ? item.pitchStatus
      : item.moderationStatus;
  const statusLabel =
    status === "APPROVED"
      ? t("mineApproved")
      : status === "PENDING"
        ? t("minePending")
        : t("mineRejected");
  const destination =
    isPitch && item.verifiedOwner && item.moderationStatus === "APPROVED"
      ? { to: `/pitch/manage?placeId=${id}`, label: t("mineManagePitch") }
      : item.canEditPitchListing
        ? { to: `/pitch/edit?placeId=${id}`, label: t("mineEditListing") }
        : !isPitch && item.canManagePlace
          ? { to: `/places/${id}/edit`, label: t("editPlace") }
          : status === "APPROVED"
            ? { to: isPitch ? `/pitch/${id}` : `/places/${id}`, label: t("mineView") }
            : null;
  const content = (
    <>
      <span className="my-places-row__icon" aria-hidden="true">
        {isPitch ? <FootballIcon size={24} /> : <PinIcon size={24} />}
      </span>
      <div className="my-places-row__body">
        <h3 dir="auto">{item.name}</h3>
        <p className="my-places-row__location" dir="auto">
          {[item.city, item.houma, item.countryCode].filter(Boolean).join(" · ")}
        </p>
        <div className="my-places-row__status">
          <span>{isPitch ? t("minePitch") : t("minePlace")}</span>
          <span className="my-places-status" data-status={status}>
            {statusLabel}
          </span>
          {item.verifiedOwner ? (
            <span className="my-places-row__verified">
              <CheckCircleIcon size={15} />
              {t("mineVerified")}
            </span>
          ) : null}
        </div>
        {item.verifiedOwner && item.submittedByMe ? <small>{t("mineSubmitted")}</small> : null}
        {destination ? <span className="my-places-row__action">{destination.label}</span> : null}
      </div>
      {destination ? <ChevronRightIcon className="my-places-row__chevron" size={22} /> : null}
    </>
  );
  return (
    <li className="my-places-row">
      {destination ? (
        <Link className="my-places-row__target" to={destination.to}>
          {content}
        </Link>
      ) : (
        <div className="my-places-row__target">{content}</div>
      )}
    </li>
  );
}

export function MyPlacesPage() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const { t } = usePlacesText();
  const [view, setView] = useState<"places" | "listings">("places");
  const [items, setItems] = useState<readonly MyPlaceItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const load = useCallback(
    async (after?: string) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setLoading(true);
      setError(false);
      try {
        const result = await api.mine(after, controller.signal);
        if (controller.signal.aborted) return;
        setItems((current) =>
          after
            ? [
                ...current,
                ...result.items.filter(
                  (item) => !current.some((previous) => previous.id === item.id),
                ),
              ]
            : result.items,
        );
        setCursor(result.nextCursor);
      } catch (reason) {
        if (!controller.signal.aborted) {
          protectedError(reason, "Unable to load My Places");
          setError(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [api, protectedError],
  );
  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  const added = items.filter((item) => !item.verifiedOwner);
  const owned = items.filter((item) => item.verifiedOwner);
  return (
    <div className="hooma-lane--content">
      <section className="my-places" aria-labelledby="my-places-title">
        <header className="my-places__header">
          <h1 id="my-places-title">{t("mineTitle")}</h1>
          <p>{t("mineIntro")}</p>
        </header>
        <div className="my-places__views" aria-label={t("mineTitle")} role="group">
          <button
            type="button"
            className="hooma-touch-action hooma-touch-action--selection"
            aria-pressed={view === "places"}
            onClick={() => setView("places")}
          >
            {t("minePlaces")}
          </button>
          <button
            type="button"
            className="hooma-touch-action hooma-touch-action--selection"
            aria-pressed={view === "listings"}
            onClick={() => setView("listings")}
          >
            {t("mineListings")}
          </button>
        </div>
        {view === "places" ? (
          <section className="my-places__groups" aria-label={t("minePlaces")}>
            {error ? (
              <div role="alert" className="my-places__state">
                <p>{t("mineError")}</p>
                <button
                  type="button"
                  className="hooma-outline-control hooma-action"
                  onClick={() => void load(items.length ? (cursor ?? undefined) : undefined)}
                >
                  {t("mineRetry")}
                </button>
              </div>
            ) : null}
            {!loading && !error && !items.length ? (
              <p className="my-places__state">{t("mineEmpty")}</p>
            ) : null}
            {owned.length ? (
              <section className="my-places__group" aria-labelledby="my-places-owned">
                <h2 id="my-places-owned">{t("mineOwned")}</h2>
                <ul>
                  {owned.map((item) => (
                    <PlaceRow key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            ) : null}
            {added.length ? (
              <section className="my-places__group" aria-labelledby="my-places-added">
                <h2 id="my-places-added">{t("mineAdded")}</h2>
                <ul>
                  {added.map((item) => (
                    <PlaceRow key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            ) : null}
            {loading ? (
              <p className="my-places__state" role="status">
                {t("loading")}
              </p>
            ) : cursor && !error ? (
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => void load(cursor)}
              >
                {t("mineMore")}
              </button>
            ) : null}
          </section>
        ) : (
          <section className="my-places__state" aria-label={t("mineListings")}>
            <h2>{t("mineListings")}</h2>
            <p>{t("mineListingsComing")}</p>
          </section>
        )}
      </section>
    </div>
  );
}
