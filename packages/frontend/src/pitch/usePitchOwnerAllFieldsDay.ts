import { useEffect, useRef, useState } from "react";
import type { PitchOwnerCalendarDay } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

export type PitchFieldDayState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly day: PitchOwnerCalendarDay }
  | { readonly status: "failed"; readonly message: string };

export const PITCH_ALL_FIELDS_CONCURRENCY = 3;

type ProtectedError = (reason: unknown, fallback: string) => string;
type Snapshot = {
  readonly key: string;
  readonly byId: Readonly<Record<string, PitchFieldDayState>>;
};

/**
 * Reads the existing owner-day endpoint once per active field for ONE date, with at most
 * PITCH_ALL_FIELDS_CONCURRENCY reads in flight. A date, venue, field-list or refresh change
 * discards every in-flight read, and a snapshot taken for another key is never shown, so a
 * stale response cannot appear under the wrong date or venue. A failed field stays "failed"
 * (never an empty day) and can be retried on its own.
 */
export function usePitchOwnerAllFieldsDay(
  api: PitchApi,
  placeId: string,
  fieldIds: readonly string[],
  date: string,
  enabled: boolean,
  readEpoch: number,
  protectedError: ProtectedError,
) {
  const idsKey = fieldIds.join(",");
  const key = `${placeId}|${date}|${readEpoch}|${idsKey}`;
  const [snapshot, setSnapshot] = useState<Snapshot>({ key: "", byId: {} });
  const loader = useRef<((fieldId: string) => Promise<void>) | null>(null);

  useEffect(() => {
    loader.current = null;
    if (!enabled || !idsKey) return;
    const ids = idsKey.split(",");
    let current = true;
    const put = (fieldId: string, state: PitchFieldDayState) =>
      setSnapshot((previous) => ({
        key,
        byId: { ...(previous.key === key ? previous.byId : {}), [fieldId]: state },
      }));
    const load = async (fieldId: string) => {
      try {
        const day = await api.getOwnerCalendarDay(placeId, fieldId, date);
        if (current) put(fieldId, { status: "ready", day });
      } catch (reason) {
        if (current)
          put(fieldId, {
            status: "failed",
            message: protectedError(reason, "Unable to load this field's day"),
          });
      }
    };
    loader.current = async (fieldId) => {
      put(fieldId, { status: "loading" });
      await load(fieldId);
    };
    setSnapshot({ key, byId: {} });
    const queue = [...ids];
    const worker = async () => {
      for (let next = queue.shift(); current && next; next = queue.shift()) await load(next);
    };
    for (let index = 0; index < Math.min(PITCH_ALL_FIELDS_CONCURRENCY, ids.length); index += 1)
      void worker();
    return () => {
      current = false;
    };
  }, [api, date, enabled, idsKey, key, placeId, protectedError]);

  const byId = snapshot.key === key ? snapshot.byId : {};
  return {
    states: fieldIds.map((id): readonly [string, PitchFieldDayState] => [
      id,
      byId[id] ?? { status: "loading" },
    ]),
    retry: (fieldId: string) => void loader.current?.(fieldId),
  };
}
