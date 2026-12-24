import { useLayoutEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createEventApi } from "../events/api";
import { HoomaApiError } from "../http";

export type JoinState =
  | { readonly phase: "pending" }
  | { readonly phase: "accepted"; readonly status: "JOINED" | "WAITLISTED" }
  | { readonly phase: "failed"; readonly reason: "full" | "closed" | "error" };

/** The board is keyed by viewer and community. A slide can move or disappear within that scope. */
export function useCommunityNowJoin(refreshPlay: () => Promise<boolean>) {
  const { transport } = useHoomaFrontend();
  const current = useRef(new Map<string, JoinState>());
  const [joins, setJoins] = useState<ReadonlyMap<string, JoinState>>(current.current);
  useLayoutEffect(() => {
    current.current = new Map();
    setJoins(current.current);
    return () => {
      current.current = new Map();
    };
  }, [transport]);

  async function refreshAccepted(scope: Map<string, JoinState>) {
    const accepted = [...scope].filter(([, state]) => state.phase === "accepted");
    if (!(await refreshPlay()) || current.current !== scope) return;
    for (const [eventId, state] of accepted) {
      if (scope.get(eventId) === state) scope.delete(eventId);
    }
    if (accepted.length) setJoins(new Map(scope));
  }

  async function join(eventId: string) {
    const scope = current.current;
    const existing = scope.get(eventId);
    if (
      existing?.phase === "pending" ||
      existing?.phase === "accepted" ||
      (existing?.phase === "failed" && existing.reason === "closed")
    )
      return;

    const save = (state: JoinState) => {
      scope.set(eventId, state);
      if (current.current === scope) setJoins(new Map(scope));
    };

    save({ phase: "pending" });
    let result;
    try {
      result = await createEventApi(transport).join(eventId);
      if (result.status !== "CONFIRMED" && result.status !== "WAITLISTED")
        throw new Error("Unexpected RSVP status");
    } catch (error) {
      const code = error instanceof HoomaApiError ? error.code : null;
      const reason =
        code === "EVENT_FULL"
          ? "full"
          : code === "EVENT_NOT_FOUND" || code === "EVENT_NOT_ACTIVE"
            ? "closed"
            : "error";
      save({ phase: "failed", reason });
      return;
    }

    save({ phase: "accepted", status: result.status === "CONFIRMED" ? "JOINED" : "WAITLISTED" });
    if (current.current === scope) await refreshAccepted(scope);
  }

  return { joins, join, retry: () => refreshAccepted(current.current) };
}
