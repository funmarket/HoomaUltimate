import { useCallback, useEffect, useRef, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { OpenPlayCalendar, PublicEvent } from "@hooma/contracts/events";
import type { FootballFormatInput } from "@hooma/contracts";
import { dayRange } from "./open-match-days";
import type { createPlayApi, OpenPlayMatchQuery } from "./play-api";

export type MatchFilters = {
  day: string | null;
  format: FootballFormatInput | null;
  community: string | null;
  showFull: boolean;
};

export const NO_MATCH_FILTERS: MatchFilters = {
  day: null,
  format: null,
  community: null,
  showFull: false,
};

function queryFor(filters: MatchFilters): OpenPlayMatchQuery {
  return {
    limit: 50,
    availableOnly: !filters.showFull,
    organiser: true,
    location: true,
    ...(filters.format ? { format: filters.format } : {}),
    ...(filters.community ? { community: filters.community } : {}),
    ...(filters.day ? dayRange(filters.day) : {}),
  };
}

/** The Games tab's list and calendar. Each new choice or account drops the answers still on the way. */
export function useOpenMatches(
  playApi: ReturnType<typeof createPlayApi>,
  { ready, me }: { ready: boolean; me: MeResponse | null },
  describe: (reason: unknown) => string,
) {
  const [filters, setFilters] = useState<MatchFilters>(NO_MATCH_FILTERS);
  const [matches, setMatches] = useState<PublicEvent[]>([]);
  const [calendarResult, setCalendar] = useState<{
    value: OpenPlayCalendar;
    playApi: typeof playApi;
    me: MeResponse | null;
    showFull: boolean;
  } | null>(null);
  const calendar =
    ready &&
    calendarResult?.playApi === playApi &&
    calendarResult.me === me &&
    calendarResult.showFull === filters.showFull
      ? calendarResult.value
      : null;
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const describeRef = useRef(describe);
  describeRef.current = describe;

  useEffect(() => {
    if (!ready) return;
    const current = ++generation.current;
    setLoading(true);
    setError("");
    setMatches([]);
    setNextCursor(null);
    void playApi
      .openMatches(queryFor(filters))
      .then((page) => {
        if (current !== generation.current) return;
        setMatches(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((reason) => {
        if (current === generation.current) setError(describeRef.current(reason));
      })
      .finally(() => {
        if (current === generation.current) setLoading(false);
      });
  }, [playApi, ready, me, filters]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setCalendar(null);
    // Without it the list still works and the strip has no counts.
    void playApi
      .openMatchCalendar(!filters.showFull)
      .then((result) => {
        if (active) setCalendar({ value: result, playApi, me, showFull: filters.showFull });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [playApi, ready, me, filters.showFull]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loading) return;
    const current = generation.current;
    setLoading(true);
    setError("");
    try {
      const page = await playApi.openMatches({ ...queryFor(filters), cursor: nextCursor });
      if (current !== generation.current) return;
      setMatches((shown) => [...shown, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      if (current === generation.current) setError(describeRef.current(reason));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [playApi, filters, nextCursor, loading]);

  return { filters, setFilters, matches, calendar, nextCursor, loading, error, loadMore };
}
