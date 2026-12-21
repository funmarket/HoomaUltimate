import type { GroupPlayMatch, PlayShareGroup } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HoomaApiError } from "../http";
import { useEventApi } from "./useEventApi";

export function GroupPlayMatchLinks({ kind, targetId }: PlayShareGroup) {
  const api = useEventApi();
  const { t, language } = useHoomaTranslation("common");
  const [matches, setMatches] = useState<GroupPlayMatch[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setMatches([]);
    setFailed(false);
    void api.sharedPlay({ kind, targetId }, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setMatches(items);
      },
      (reason) => {
        if (controller.signal.aborted) return;
        setMatches([]);
        // Non-members are simply not shown the list; any other failure is surfaced.
        if (!(reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)))
          setFailed(true);
      },
    );
    return () => controller.abort();
  }, [api, kind, targetId]);
  if (failed)
    return (
      <div className="hooma-lane--content">
        <p className="error" role="alert">
          {t("playSharedMatchesError")}
        </p>
      </div>
    );
  if (!matches.length) return null;
  return (
    <div className="hooma-lane--content">
      <section className="panel">
        <h2>{t("playSharedMatches")}</h2>
        <ul>
          {matches.map((match) => (
            <li key={match.id}>
              <Link to={`/events/${encodeURIComponent(match.id)}`}>{match.title}</Link>
              {" · "}
              <time dateTime={match.startsAt}>
                {new Intl.DateTimeFormat(language, {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: match.timezone,
                }).format(new Date(match.startsAt))}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
