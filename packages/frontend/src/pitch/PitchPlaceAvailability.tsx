import { useEffect, useMemo, useState } from "react";
import type { PitchAvailabilitySearchResult } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchAvailabilityResults } from "./PitchAvailabilityResults";
import { PitchAvailabilityWatchForm } from "./PitchAvailabilityWatchForm";

export function PitchPlaceAvailability({
  placeId,
  resources = [],
  timeZone = null,
}: {
  readonly placeId: string;
  readonly resources?: readonly { readonly resourceId: string; readonly name: string }[];
  readonly timeZone?: string | null;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [date, setDate] = useState(todayLocalDate);
  const [result, setResult] = useState<PitchAvailabilitySearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    setResult(null);
    void api
      .searchAvailability({ placeId, date, limit: 100 })
      .then((response) => {
        if (current) setResult(response);
      })
      .catch((reason) => {
        if (current)
          setError(reason instanceof Error ? reason.message : "Unable to load availability");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, date, placeId]);

  return (
    <section
      className="pitch-place-availability"
      aria-labelledby="pitch-place-availability-heading"
    >
      <div className="pitch-place-availability__heading">
        <div>
          <p className="pitch-detail-hero__eyebrow">REAL AVAILABILITY</p>
          <h2 id="pitch-place-availability-heading">Availability and rates</h2>
        </div>
        <label>
          Date
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.currentTarget.value)}
          />
        </label>
      </div>
      {loading ? <p className="status">Checking venue schedules…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {result && !loading && !error ? <PitchAvailabilityResults slots={result.items} /> : null}
      <PitchAvailabilityWatchForm placeId={placeId} resources={resources} timeZone={timeZone} />
    </section>
  );
}

function todayLocalDate(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
