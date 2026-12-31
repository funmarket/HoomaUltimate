import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { MyPlaceItem, PlaceModerationStatus } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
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
  return (
    <li className="my-places-row">
      <div>
        <p className="my-places-row__meta">
          {isPitch ? t("minePitch") : t("minePlace")} · {statusLabel}
          {item.verifiedOwner ? ` · ${t("mineVerified")}` : ""}
        </p>
        <h4 dir="auto">{item.name}</h4>
        <p dir="auto">{[item.city, item.houma, item.countryCode].filter(Boolean).join(" · ")}</p>
        {item.verifiedOwner && item.submittedByMe ? <small>{t("mineSubmitted")}</small> : null}
      </div>
      {destination ? (
        <Link className="hooma-touch-action" to={destination.to}>
          {destination.label}
        </Link>
      ) : null}
    </li>
  );
}

export function MyPlacesPage() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const { t } = usePlacesText();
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
        <header>
          <h1 id="my-places-title">{t("mineTitle")}</h1>
          <p>{t("mineIntro")}</p>
        </header>
        <section aria-labelledby="my-places-group">
          <h2 id="my-places-group">{t("minePlaces")}</h2>
          {error ? (
            <div role="alert" className="error-box">
              {t("mineError")}{" "}
              <button
                type="button"
                className="hooma-touch-action"
                onClick={() => void load(items.length ? (cursor ?? undefined) : undefined)}
              >
                {t("mineRetry")}
              </button>
            </div>
          ) : null}
          {!loading && !error && !items.length ? (
            <p className="state-card">{t("mineEmpty")}</p>
          ) : null}
          {added.length ? (
            <section aria-label={t("mineAdded")}>
              <h3>{t("mineAdded")}</h3>
              <ul>
                {added.map((item) => (
                  <PlaceRow key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ) : null}
          {owned.length ? (
            <section aria-label={t("mineOwned")}>
              <h3>{t("mineOwned")}</h3>
              <ul>
                {owned.map((item) => (
                  <PlaceRow key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ) : null}
          {loading ? (
            <p role="status">{t("loading")}</p>
          ) : cursor && !error ? (
            <button type="button" className="hooma-touch-action" onClick={() => void load(cursor)}>
              {t("mineMore")}
            </button>
          ) : null}
        </section>
        <section aria-labelledby="my-listings-group">
          <h2 id="my-listings-group">{t("mineListings")}</h2>
          <p className="muted">{t("mineListingsComing")}</p>
        </section>
      </section>
    </div>
  );
}
