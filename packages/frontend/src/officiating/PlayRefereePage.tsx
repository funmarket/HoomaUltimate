import { HoomaBackIcon } from "@hooma/ui/shell";
import { useCallback, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { useEventApi } from "../events/useEventApi";
import { createRefereeBoardApi } from "./api";
import { readHireCandidate } from "./referee-hire-path";
import { RefereeBoardPanel } from "./RefereeBoardPanel";

export function PlayRefereePage({ eventId }: { eventId: string }) {
  const { transport } = useHoomaFrontend();
  const location = useLocation();
  const api = useMemo(() => createRefereeBoardApi(transport, "PLAY"), [transport]);
  const eventApi = useEventApi();
  const searchAppointmentUsers = useCallback(
    (query: string, signal: AbortSignal) => eventApi.refereeCandidates(query, { eventId }, signal),
    [eventApi, eventId],
  );
  return (
    <div className="hooma-lane--content">
      <Link className="hooma-back-link" to={`/events/${encodeURIComponent(eventId)}`}>
        <HoomaBackIcon />
        Back to game
      </Link>
      <RefereeBoardPanel
        api={api}
        tournamentId={eventId}
        matchId={eventId}
        searchAppointmentUsers={searchAppointmentUsers}
        initialDirectoryUsername={readHireCandidate(location.search)}
      />
    </div>
  );
}
