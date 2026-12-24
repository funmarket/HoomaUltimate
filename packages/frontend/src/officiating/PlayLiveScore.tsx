import { useMemo } from "react";
import { useHoomaFrontend } from "../context";
import { createRefereeBoardApi } from "./api";
import { RefereeBoardPanel } from "./RefereeBoardPanel";

/** The live score and clock on a Play match page; renders nothing until the referee starts the match. */
export function PlayLiveScore({ eventId }: { readonly eventId: string }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRefereeBoardApi(transport, "PLAY"), [transport]);
  return <RefereeBoardPanel api={api} tournamentId={eventId} matchId={eventId} scoreOnly />;
}
