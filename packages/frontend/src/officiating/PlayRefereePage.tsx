import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { createRefereeBoardApi } from "./api";
import { RefereeBoardPanel } from "./RefereeBoardPanel";

export function PlayRefereePage({ eventId }: { eventId: string }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRefereeBoardApi(transport, "PLAY"), [transport]);
  return (
    <main className="hooma-lane--content">
      <Link to={`/events/${encodeURIComponent(eventId)}`}>Back to game</Link>
      <RefereeBoardPanel api={api} tournamentId={eventId} matchId={eventId} />
    </main>
  );
}
