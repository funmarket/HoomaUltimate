import { useEffect, useRef, useState } from "react";
import type { PitchOwnerCalendarDay } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

export type PitchFieldDayState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly day: PitchOwnerCalendarDay }
  | { readonly status: "failed"; readonly message: string };

const PITCH_ALL_FIELDS_CONCURRENCY = 3;

type ProtectedError = (reason: unknown, fallback: string) => string;
type Snapshot = {
  readonly key: string;
  readonly byId: Readonly<Record<string, PitchFieldDayState>>;
};

/**
 * Reads the existing owner-day endpoint once per active field for ONE date. One queue per
 * (venue, date, field list, refresh) owns every read — the initial loads and each Retry — so
 * at most PITCH_ALL_FIELDS_CONCURRENCY are in flight and a field that is already queued or
 * loading is never requested twice. A change of key drops the queued work and aborts the
 * active requests through the transport's existing `signal` support, and a snapshot taken for
 * another key is never shown. A failed field stays "failed" (never an empty day).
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
  const enqueueRetry = useRef<((fieldId: string) => void) | null>(null);

  useEffect(() => {
    enqueueRetry.current = null;
    if (!enabled || !idsKey) return;
    const controller = new AbortController();
    const queued: string[] = [];
    const active = new Set<string>();
    let current = true;
    const put = (fieldId: string, state: PitchFieldDayState) =>
      setSnapshot((previous) => ({
        key,
        byId: { ...(previous.key === key ? previous.byId : {}), [fieldId]: state },
      }));
    const pump = () => {
      while (current && active.size < PITCH_ALL_FIELDS_CONCURRENCY && queued.length) {
        const fieldId = queued.shift()!;
        active.add(fieldId);
        void run(fieldId);
      }
    };
    const run = async (fieldId: string) => {
      try {
        const day = await api.getOwnerCalendarDay(placeId, fieldId, date, controller.signal);
        if (current) put(fieldId, { status: "ready", day });
      } catch (reason) {
        if (current)
          put(fieldId, {
            status: "failed",
            message: protectedError(reason, "Unable to load this field's day"),
          });
      } finally {
        active.delete(fieldId);
        pump();
      }
    };
    const enqueue = (fieldId: string) => {
      if (!current || active.has(fieldId) || queued.includes(fieldId)) return;
      queued.push(fieldId);
      pump();
    };
    enqueueRetry.current = (fieldId) => {
      if (active.has(fieldId) || queued.includes(fieldId)) return;
      put(fieldId, { status: "loading" });
      enqueue(fieldId);
    };
    setSnapshot({ key, byId: {} });
    idsKey.split(",").forEach(enqueue);
    return () => {
      current = false;
      queued.length = 0;
      controller.abort();
    };
  }, [api, date, enabled, idsKey, key, placeId, protectedError]);

  const byId = snapshot.key === key ? snapshot.byId : {};
  return {
    states: fieldIds.map((id): readonly [string, PitchFieldDayState] => [
      id,
      byId[id] ?? { status: "loading" },
    ]),
    retry: (fieldId: string) => enqueueRetry.current?.(fieldId),
  };
}
