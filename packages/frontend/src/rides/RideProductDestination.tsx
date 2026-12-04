import { useCallback, useMemo, useState } from "react";
import {
  rideProducts,
  type RideDestinationCatalogue,
  type RideProductId,
} from "@hooma/contracts/ride-products";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideProductOptionalMatch } from "./RideProductOptionalMatch";
import { useDestinationPages } from "./useRideDestinationPages";
import type { RideProductDestinationDraft } from "./ride-product-draft-state";
import { emptyDestination } from "./ride-view-model";

import { RideCustomDestinationFields } from "./RideCustomDestinationFields";

export type RideProductDestinationValue = RideProductDestinationDraft;

type DestinationProps = {
  readonly product: RideProductId;
  readonly value: RideProductDestinationValue;
  readonly onChange: (value: RideProductDestinationValue) => void;
  readonly disabled?: boolean;
};

const pageLimit = 20;
const control = "hooma-outline-control";
type PlaceChoice = RideDestinationCatalogue["items"][number];
function placeLabel(place: PlaceChoice) {
  return [place.name, place.city].filter(Boolean).join(", ");
}
const placeChoiceKey = (place: PlaceChoice) => place.placeId;

export function RideProductDestination(props: DestinationProps) {
  const { product, value, onChange, disabled } = props;
  const strategy = rideProducts[product].destination;
  if (strategy === "NONE" || strategy === "SERVICE_COVERAGE") return null;
  const arbitrary = strategy === "ARBITRARY";
  return (
    <div className="ride-form__destination">
      {arbitrary ? (
        <label className="ride-field">
          <span>Destination type</span>
          <select
            value={value.type === "PLACE" ? "PLACE" : "CUSTOM"}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                ...emptyDestination,
                type: event.target.value === "PLACE" ? "PLACE" : "CUSTOM",
                matchEventId: null,
              })
            }
          >
            <option value="CUSTOM">Custom destination</option>
            <option value="PLACE">Approved place</option>
          </select>
        </label>
      ) : null}
      {arbitrary && value.type !== "PLACE" ? (
        <CustomRideDestination {...props} />
      ) : (
        <CanonicalRideDestination key={product} {...props} />
      )}
      {strategy === "FOOTBALL_VENUE" && value.placeId ? (
        <RideProductOptionalMatch
          key={value.placeId}
          placeId={value.placeId}
          value={value}
          onChange={onChange}
          {...(disabled === undefined ? {} : { disabled })}
        />
      ) : null}
    </div>
  );
}

function CustomRideDestination({ value, onChange, disabled }: DestinationProps) {
  return (
    <RideCustomDestinationFields
      value={value}
      onChange={onChange}
      {...(disabled === undefined ? {} : { disabled })}
    />
  );
}

function CanonicalRideDestination({ product, value, onChange, disabled }: DestinationProps) {
  const { transport } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [input, setInput] = useState("");
  const [q, setQuery] = useState("");
  const load = useCallback(
    (cursor: string | null) =>
      rideApi.products.destinations({
        product,
        limit: pageLimit,
        ...(q ? { q } : {}),
        ...(cursor ? { cursor } : {}),
      }),
    [product, q, rideApi],
  );
  const page = useDestinationPages(load, placeChoiceKey);
  const selected = page.items.find((item) => item.placeId === value.placeId);

  function search() {
    const next = input.trim();
    if (next === q) {
      void page.requestPage(null);
    } else {
      page.reset();
      setQuery(next);
    }
  }

  function choose(place: PlaceChoice) {
    onChange({
      ...emptyDestination,
      type: "PLACE",
      placeId: place.placeId,
      selectionLabel: placeLabel(place),
      ...(place.placeId === value.placeId && value.matchEventId
        ? {
            matchEventId: value.matchEventId,
            ...(value.matchEventLabel ? { matchEventLabel: value.matchEventLabel } : {}),
          }
        : { matchEventId: null }),
    });
  }

  return (
    <div className="ride-form__destination">
      {value.placeId ? (
        <>
          <p role="status">
            Selected destination:{" "}
            {value.selectionLabel || (selected ? placeLabel(selected) : "Previously saved place")}
          </p>
          <button
            type="button"
            className={control}
            onClick={() => onChange({ ...emptyDestination, type: "PLACE", matchEventId: null })}
            disabled={disabled}
          >
            Clear destination
          </button>
        </>
      ) : null}
      <label className="ride-field">
        <span>Search destinations</span>
        <input
          type="search"
          value={input}
          maxLength={100}
          disabled={disabled}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || disabled) return;
            event.preventDefault();
            search();
          }}
        />
      </label>
      <button type="button" className={control} onClick={search} disabled={disabled}>
        Search destinations
      </button>
      {page.loading ? <p role="status">Loading destinations…</p> : null}
      {page.error ? (
        <>
          <p role="alert">{page.error}</p>
          <button
            type="button"
            className={control}
            disabled={disabled}
            onClick={() => void page.requestPage(page.retryCursor)}
          >
            Retry destinations
          </button>
        </>
      ) : null}
      {!page.loading && !page.error && !page.items.length ? (
        <p role="status">No eligible destinations found.</p>
      ) : null}
      <div className="ride-form__destination" role="group" aria-label="Eligible destinations">
        {page.items.map((place) => (
          <button
            key={place.placeId}
            type="button"
            className={control}
            disabled={disabled}
            aria-pressed={value.placeId === place.placeId}
            onClick={() => choose(place)}
          >
            Choose {placeLabel(place)}
          </button>
        ))}
      </div>
      {!page.error && page.nextCursor ? (
        <button
          type="button"
          className={control}
          disabled={disabled || page.loading}
          onClick={() => void page.requestPage(page.nextCursor)}
        >
          Load more destinations
        </button>
      ) : null}
    </div>
  );
}
