import type { GroupPlayMatch, PlayShareGroup } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useEventApi } from "./useEventApi";

export function GroupPlayMatchLinks({ kind, targetId }: PlayShareGroup) {
  const api = useEventApi();
  const { t, language } = useHoomaTranslation("common");
  const [matches, setMatches] = useState<GroupPlayMatch[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setMatches([]);
    void api.sharedPlay({ kind, targetId }, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setMatches(items);
      },
      () => {
        if (!controller.signal.aborted) setMatches([]);
      },
    );
    return () => controller.abort();
  }, [api, kind, targetId]);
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
