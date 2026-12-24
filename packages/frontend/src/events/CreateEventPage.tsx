import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useIdentityScope } from "../identity-scope";
import type { PublicEvent } from "./api";
import { CreatePlayGame } from "./CreatePlayGame";
import { CreateWatchEvent } from "./CreateWatchEvent";
import { canPopAppHistory } from "../navigation/back-history";
import { PlayFlowOpening } from "./PlayFlowOpening";
import { canReplayPlayMatch } from "./play-event-prefill";
import { useEventApi } from "./useEventApi";

export function CreateEventPage() {
  const [params] = useSearchParams();
  const accountId = useIdentityScope();
  if (params.get("type") === "WATCH") return <CreateWatchEvent />;
  const source = params.get("bookingId") ? null : params.get("replayFrom");
  return source ? (
    <ReplayCreateMatch key={JSON.stringify([accountId, source])} source={source} />
  ) : (
    <CreatePlayGame />
  );
}

function ReplayCreateMatch({ source }: { readonly source: string }) {
  const { t, ready, unavailable } = useHoomaTranslation("play");
  const api = useEventApi();
  const navigate = useNavigate();
  const [match, setMatch] = useState<PublicEvent | null>();
  useEffect(() => {
    const controller = new AbortController();
    void api.manage(source, controller.signal).then(
      (game) => {
        if (!controller.signal.aborted)
          setMatch(game.id === source && canReplayPlayMatch(game) ? game : null);
      },
      () => {
        if (!controller.signal.aborted) setMatch(null);
      },
    );
    return () => controller.abort();
  }, [api, source]);
  if (match) return <CreatePlayGame replay={match} />;
  return (
    <div className="hooma-lane--content">
      {match === undefined || !ready ? (
        <PlayFlowOpening
          onExit={() =>
            canPopAppHistory(window.history.state?.idx)
              ? navigate(-1)
              : navigate("/play", { replace: true })
          }
          failed={unavailable}
        />
      ) : (
        <div className="panel">
          <p role="alert">{t("playAgainUnavailable")}</p>
          <Link to="/events/new">{t("createMatch")}</Link>
        </div>
      )}
    </div>
  );
}
