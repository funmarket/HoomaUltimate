import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useIdentityScope } from "../identity-scope";
import type { PublicEvent } from "./api";
import { CreatePlayGame } from "./CreatePlayGame";
import { CreateWatchEvent } from "./CreateWatchEvent";
import { PlayCatalogPending } from "./PlayCatalogPending";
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
  const { t, ready } = useHoomaTranslation("play");
  const api = useEventApi();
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
  if (!ready) return <PlayCatalogPending />;
  if (match) return <CreatePlayGame replay={match} />;
  return (
    <div className="hooma-lane--content">
      {match === undefined ? (
        <p role="status">{t("loadingGames")}</p>
      ) : (
        <div className="panel">
          <p role="alert">{t("playAgainUnavailable")}</p>
          <Link to="/events/new">{t("createMatch")}</Link>
        </div>
      )}
    </div>
  );
}
