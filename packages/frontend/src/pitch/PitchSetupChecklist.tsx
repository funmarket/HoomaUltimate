import { useEffect, useMemo, useState } from "react";
import { pitchSetupMissing, type PitchResourceSummary } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";

type Props = {
  readonly placeId: string;
  readonly countryCode: string | null;
  readonly timeZone: string | null;
  /** Bumped by the parent after any successful setup change so the backend state is re-read. */
  readonly refreshKey: number;
};

type FieldSetup = {
  readonly resource: PitchResourceSummary;
  readonly scheduleWindowCount: number;
};

type Row = {
  readonly key: string;
  readonly label: string;
  readonly done: boolean;
  readonly detail: string;
  readonly href?: string;
};

/**
 * Guidance only: reads the same venue location, field pricing and weekly-hours data the existing
 * editors write, derives gaps with the shared Pitch setup rule, and links to those editors. It owns
 * no setup state and never disables an operation.
 */
export function PitchSetupChecklist({ placeId, countryCode, timeZone, refreshKey }: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [fields, setFields] = useState<readonly FieldSetup[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setError("");
    void (async () => {
      try {
        const active = (await api.listResources(placeId)).filter(
          (resource) => !resource.archivedAt,
        );
        const loaded = await Promise.all(
          active.map(async (resource) => ({
            resource,
            scheduleWindowCount: (await api.listSchedule(placeId, resource.id)).length,
          })),
        );
        if (!cancelled) setFields(loaded);
      } catch (reason) {
        if (!cancelled) {
          setFields(null);
          setError(protectedError(reason, "Unable to load Pitch setup"));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, placeId, protectedError, refreshKey]);

  const rows: Row[] | null = fields ? buildRows(fields, countryCode, timeZone) : null;

  return (
    <section className="panel pitch-setup-checklist" aria-labelledby="pitch-setup-title">
      <p className="eyebrow">SETUP</p>
      <h3 id="pitch-setup-title">Pitch setup checklist</h3>
      <p className="muted">
        A guide to what customers need for online booking. You can still record phone reservations
        and blocks while items are open.
      </p>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!rows && !error ? <p className="status">Loading setup…</p> : null}
      {rows ? (
        <ul>
          {rows.map((row) => (
            <li key={row.key} data-setup-row={row.key} data-setup-done={row.done}>
              <strong>
                {row.done ? "Done" : "To do"} ·{" "}
                {row.href ? <a href={row.href}>{row.label}</a> : row.label}
              </strong>
              <span className="muted"> — {row.detail}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function buildRows(
  fields: readonly FieldSetup[],
  countryCode: string | null,
  timeZone: string | null,
): Row[] {
  const location = pitchSetupMissing({
    countryCode,
    timeZone,
    baseRateMinor: 0,
    currency: "-",
    scheduleWindowCount: 1,
  });
  const locationMissing = location.map((item) => (item === "COUNTRY" ? "country" : "time zone"));
  const perField = fields.map(({ resource, scheduleWindowCount }) => ({
    name: resource.name,
    missing: pitchSetupMissing({
      countryCode,
      timeZone,
      baseRateMinor: resource.baseRateMinor,
      currency: resource.currency,
      scheduleWindowCount,
    }),
  }));
  const unpriced = perField.filter(
    ({ missing }) => missing.includes("BASE_RATE") || missing.includes("CURRENCY"),
  );
  const noHours = perField.filter(({ missing }) => missing.includes("SCHEDULE"));
  const names = (list: readonly { readonly name: string }[]) =>
    list.map(({ name }) => name).join(", ");
  return [
    {
      key: "location",
      label: "Venue country and time zone",
      done: locationMissing.length === 0,
      detail: locationMissing.length ? `missing ${locationMissing.join(" and ")}` : "set",
      href: "#pitch-venue-location-title",
    },
    {
      key: "fields",
      label: "Rentable fields",
      done: fields.length > 0,
      detail: fields.length ? `${fields.length} active` : "add a field",
      href: "#pitch-resources-title",
    },
    {
      key: "pricing",
      label: "Field pricing",
      done: fields.length > 0 && unpriced.length === 0,
      detail: !fields.length
        ? "add a field first"
        : unpriced.length
          ? `needs a rate and currency: ${names(unpriced)}`
          : "set for every field",
      href: "#pitch-resources-title",
    },
    {
      key: "hours",
      label: "Weekly opening hours",
      done: fields.length > 0 && noHours.length === 0,
      detail: !fields.length
        ? "add a field first"
        : noHours.length
          ? `no weekly hours yet: ${names(noHours)}`
          : "set for every field",
    },
  ];
}
