import { useEffect, useMemo, useState } from "react";
import { usePitchText } from "./use-pitch-text";
import { pitchSetupMissing, type PitchResourceSummary } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { pitchManageHref, type PitchManageSection } from "./pitch-manage-sections";

type Props = {
  readonly placeId: string;
  readonly countryCode: string | null;
  readonly timeZone: string | null;
  /** Fields already loaded by the field manager for this venue; null until it has loaded. */
  readonly resources: readonly PitchResourceSummary[] | null;
  /** Bump after any successful weekly-hours change so cached schedule counts are re-read. */
  readonly scheduleVersion?: number;
  /** Opens the management section in place; without it the rows link to the section URL. */
  readonly onOpenSection?: (section: PitchManageSection) => void;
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
  readonly section?: PitchManageSection;
};

/**
 * Guidance only: reads the same venue location, field pricing and weekly-hours data the existing
 * editors write, derives gaps with the shared Pitch setup rule, and links to those editors. It owns
 * no setup state and never disables an operation.
 */
export function PitchSetupChecklist({
  placeId,
  countryCode,
  timeZone,
  resources,
  scheduleVersion = 0,
  onOpenSection,
}: Props) {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  // Schedule window counts are cached per venue + field + scheduleVersion. They change only
  // through the schedule editor (which bumps scheduleVersion), so a resource reload (pricing,
  // archive, new field) never re-requests known schedules.
  const [schedules, setSchedules] = useState<{
    readonly placeId: string;
    readonly version: number;
    readonly counts: Readonly<Record<string, number>>;
  }>({ placeId, version: scheduleVersion, counts: {} });
  const [error, setError] = useState("");

  const active = useMemo(
    () => (resources ?? []).filter((resource) => !resource.archivedAt),
    [resources],
  );
  const cacheCurrent = schedules.placeId === placeId && schedules.version === scheduleVersion;
  const knownCounts = cacheCurrent ? schedules.counts : {};

  useEffect(() => {
    if (!resources) return;
    const missing = active.filter((resource) => knownCounts[resource.id] === undefined);
    if (!missing.length) return;
    let cancelled = false;
    setError("");
    void (async () => {
      try {
        const loaded = await Promise.all(
          missing.map(
            async (resource) =>
              [resource.id, (await api.listSchedule(placeId, resource.id)).length] as const,
          ),
        );
        if (cancelled) return;
        setSchedules((current) => ({
          placeId,
          version: scheduleVersion,
          counts: {
            ...(current.placeId === placeId && current.version === scheduleVersion
              ? current.counts
              : {}),
            ...Object.fromEntries(loaded),
          },
        }));
      } catch (reason) {
        if (!cancelled) setError(protectedError(reason, "Unable to load Pitch setup"));
      }
    })();
    return () => {
      cancelled = true;
    };
    // knownCounts is read only to decide what is missing; it changes only via this effect.
  }, [api, placeId, protectedError, resources, active, scheduleVersion]);

  const ready =
    resources !== null && active.every((resource) => knownCounts[resource.id] !== undefined);
  const fields: readonly FieldSetup[] | null = ready
    ? active.map((resource) => ({ resource, scheduleWindowCount: knownCounts[resource.id]! }))
    : null;

  const rows: Row[] | null = fields ? buildRows(fields, countryCode, timeZone, t) : null;

  return (
    <section className="pitch-sheet-fields">
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!rows && !error ? <p className="status">{t("loadingSetup")}</p> : null}
      {rows ? (
        <ul>
          {rows.map((row) => {
            const content = (
              <>
                <div>
                  <strong>{row.label}</strong>
                  {row.done ? null : <small>{row.detail}</small>}
                </div>
                <span className={row.done ? "pitch-tag pitch-tag--good" : "pitch-tag"}>
                  {t(row.done ? "readyBadge" : "todoBadge")}
                </span>
              </>
            );
            return (
              <li key={row.key} data-setup-row={row.key} data-setup-done={row.done}>
                {row.section ? (
                  <a
                    className="pitch-row"
                    href={pitchManageHref(placeId, row.section)}
                    onClick={
                      onOpenSection
                        ? (event) => {
                            event.preventDefault();
                            onOpenSection(row.section!);
                          }
                        : undefined
                    }
                  >
                    {content}
                  </a>
                ) : (
                  <div className="pitch-row">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function buildRows(
  fields: readonly FieldSetup[],
  countryCode: string | null,
  timeZone: string | null,
  t: ReturnType<typeof usePitchText>["t"],
): Row[] {
  const location = pitchSetupMissing({
    countryCode,
    timeZone,
    baseRateMinor: 0,
    currency: "-",
    scheduleWindowCount: 1,
  });
  const locationPending = location.length > 0;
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
      label: t("setupVenueLocation"),
      done: !locationPending,
      detail: locationPending ? "set automatically when you open this page" : "set",
      section: "location",
    },
    {
      key: "fields",
      label: t("manageRentableFields"),
      done: fields.length > 0,
      detail: fields.length ? `${fields.length} active` : "add a field",
      section: "fields",
    },
    {
      key: "pricing",
      label: t("setupFieldPricing"),
      done: fields.length > 0 && unpriced.length === 0,
      detail: !fields.length
        ? "add a field first"
        : unpriced.length
          ? `needs a rate and currency: ${names(unpriced)}`
          : "set for every field",
      section: "pricing",
    },
    {
      key: "hours",
      label: t("weeklyHours"),
      done: fields.length > 0 && noHours.length === 0,
      detail: !fields.length
        ? "add a field first"
        : noHours.length
          ? `no weekly hours yet: ${names(noHours)}`
          : "set for every field",
      section: "hours",
    },
  ];
}
