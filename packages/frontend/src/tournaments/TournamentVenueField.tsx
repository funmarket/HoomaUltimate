import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { TournamentVenue, TournamentVenueSelection } from "@hooma/contracts/tournaments";
import { useHoomaTranslation } from "@hooma/ui";
import { useHoomaFrontend } from "../context";
import { createCommunitiesApi } from "../communities/api";
import { createPitchApi } from "../pitch/api";

export function venueSelection(
  venue: TournamentVenue | undefined,
  legacyLabel?: string | null,
): TournamentVenueSelection | null {
  switch (venue?.kind) {
    case "PITCH":
      return { kind: "PITCH", placeId: venue.placeId };
    case "COMMUNITY":
      return { kind: "COMMUNITY", communityId: venue.communityId };
    case "ADDRESS":
      return venue;
    default:
      return legacyLabel ? { kind: "ADDRESS", address: legacyLabel } : null;
  }
}

export function useTournamentVenueCopy() {
  const { language } = useHoomaTranslation();
  const ar = language === "ar";
  return {
    venue: ar ? "المكان" : "Venue",
    none: ar ? "نحدّدوه بعد" : "Set later",
    pitch: ar ? "ملعب من HOOMA" : "HOOMA Pitch",
    address: ar ? "عنوان الملعب" : "Pitch address",
    community: ar ? "حومة من HOOMA" : "HOOMA Community",
    notBooked: ar ? "الملعب متحدّد، موش محجوز" : "Venue selected, not booked",
    communityNote: ar ? "الحومة موش عنوان ملعب." : "A Community is not a pitch address.",
    pick: ar ? "اختار" : "Choose",
    loading: ar ? "قاعد يحمّل…" : "Loading venues…",
    empty: ar ? "ما فماش اختيارات." : "No venues available.",
    error: ar ? "ما نجّمناش نحمّلوا الأماكن." : "Could not load venues.",
    retry: ar ? "عاود جرّب" : "Try again",
    more: ar ? "شوف أكثر" : "More communities",
  };
}

export function TournamentVenueField({
  value,
  onChange,
  saved,
  disabled,
}: {
  value: TournamentVenueSelection | null;
  onChange: (value: TournamentVenueSelection | null) => void;
  saved?: TournamentVenue | undefined;
  disabled?: boolean | undefined;
}) {
  const copy = useTournamentVenueCopy();
  const kind = value?.kind;
  const label = (common: "PITCH" | "ADDRESS" | "COMMUNITY") =>
    common === "PITCH" ? copy.pitch : common === "ADDRESS" ? copy.address : copy.community;
  return (
    <fieldset className="tournament-venue-field" disabled={disabled}>
      <legend>{copy.venue}</legend>
      <div className="hooma-field">
        <select
          aria-label={copy.venue}
          value={kind ?? ""}
          onChange={(event) => {
            const next = event.target.value;
            onChange(
              next === "PITCH"
                ? { kind: "PITCH", placeId: "" }
                : next === "COMMUNITY"
                  ? { kind: "COMMUNITY", communityId: "" }
                  : next === "ADDRESS"
                    ? { kind: "ADDRESS", address: "" }
                    : null,
            );
          }}
        >
          <option value="">{copy.none}</option>
          <option value="PITCH">{copy.pitch}</option>
          <option value="ADDRESS">{copy.address}</option>
          <option value="COMMUNITY">{copy.community}</option>
        </select>
      </div>
      {value?.kind === "ADDRESS" ? (
        <label className="hooma-field">
          <span>{copy.address}</span>
          <input
            value={value.address}
            onChange={(event) => onChange({ kind: "ADDRESS", address: event.target.value })}
            maxLength={120}
            required
          />
        </label>
      ) : value ? (
        <VenueChoices
          key={value.kind}
          kind={value.kind}
          copy={copy}
          label={label(value.kind)}
          id={value.kind === "PITCH" ? value.placeId : value.communityId}
          saved={saved}
          onChoose={(id) =>
            onChange(
              value.kind === "PITCH"
                ? { kind: "PITCH", placeId: id }
                : { kind: "COMMUNITY", communityId: id },
            )
          }
        />
      ) : null}
      {value?.kind === "PITCH" && value.placeId ? <small>{copy.notBooked}</small> : null}
      {kind === "COMMUNITY" ? <small>{copy.communityNote}</small> : null}
    </fieldset>
  );
}

type Option = { id: string; label: string };

function VenueChoices({
  kind,
  copy,
  label,
  id,
  saved,
  onChoose,
}: {
  kind: "PITCH" | "COMMUNITY";
  copy: ReturnType<typeof useTournamentVenueCopy>;
  label: string;
  id: string;
  saved: ComponentProps<typeof TournamentVenueField>["saved"];
  onChoose: (id: string) => void;
}) {
  const { transport } = useHoomaFrontend();
  const [options, setOptions] = useState<Option[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [requestPage, setRequestPage] = useState({ cursor: undefined as string | undefined });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const describe = (item: { name: string; city: string | null }) =>
      [item.name, item.city].filter(Boolean).join(" · ");
    const pending =
      kind === "PITCH"
        ? createPitchApi(transport)
            .list(controller.signal)
            .then((pitches) => ({
              items: pitches.map(({ place }) => ({ id: place.id, label: describe(place) })),
              nextCursor: null,
            }))
        : createCommunitiesApi(transport)
            .publicList(requestPage.cursor, controller.signal)
            .then((page) => ({
              items: page.items.map((item) => ({ id: item.id, label: describe(item) })),
              nextCursor: page.nextCursor,
            }));
    void pending.then(
      ({ items, nextCursor }) => {
        if (controller.signal.aborted) return;
        setOptions((previous) =>
          requestPage.cursor
            ? [...previous, ...items.filter((item) => !previous.some((old) => old.id === item.id))]
            : items,
        );
        setCursor(nextCursor);
        setState("ready");
      },
      () => {
        if (!controller.signal.aborted) setState("error");
      },
    );
    return () => controller.abort();
  }, [kind, requestPage, transport]);

  function read(next?: string) {
    requestRef.current?.abort();
    setState("loading");
    setRequestPage({ cursor: next });
  }

  const existing =
    saved?.kind === kind &&
    (saved.kind === "PITCH" ? saved.placeId : saved.communityId) === id &&
    !options.some((item) => item.id === id)
      ? saved
      : null;

  return (
    <>
      <label className="hooma-field">
        <span>{label}</span>
        <select value={id} onChange={(event) => onChoose(event.target.value)} required>
          <option value="">{copy.pick}</option>
          {existing ? <option value={id}>{existing.name}</option> : null}
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {state === "error" ? (
        <p role="alert">
          {copy.error}{" "}
          <button type="button" onClick={() => read(requestPage.cursor)}>
            {copy.retry}
          </button>
        </p>
      ) : state === "loading" ? (
        <small role="status">{copy.loading}</small>
      ) : cursor ? (
        <button type="button" onClick={() => read(cursor)}>
          {copy.more}
        </button>
      ) : options.length === 0 && !existing ? (
        <small>{copy.empty}</small>
      ) : null}
    </>
  );
}
