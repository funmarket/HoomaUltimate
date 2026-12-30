import { useCallback, useEffect, useState } from "react";
import type { PublicTeamFixture } from "@hooma/contracts/team-games";
import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { isElapsedUnfinishedFixture, publicTeamFixtures } from "../teams/public-team-fixtures";
import { PublicTeamFixtureCard } from "../teams/PublicTeamFixtureCard";
import { PublicListFoot } from "./PublicListFoot";
import { usePublicList } from "./use-public-list";
import "./arena-parts.css";
import "./live/live-event.css";

type Cursor = { challenge: string | null; tournament: string | null };
const FILTERS = ["all", "upcoming", "results"] as const;

export function TeamFixtures({ live = false }: { readonly live?: boolean }) {
  const { transport } = useHoomaFrontend();
  const { t, language } = useHoomaTranslation("common");
  useEffect(() => {
    void prepareInterfaceOverlay("teams", language).catch(() => undefined);
  }, [language]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const load = useCallback(
    async (token: string | undefined, signal: AbortSignal) => {
      const cursor: Cursor | undefined = token ? JSON.parse(token) : undefined;
      const kinds = ["challenge", "tournament"] as const;
      const [challenge, tournament] = await Promise.all(
        kinds.map((kind) =>
          cursor && !cursor[kind]
            ? { items: [], nextCursor: null }
            : publicTeamFixtures(transport, kind, cursor?.[kind] ?? null, live, signal),
        ),
      );
      return {
        items: [...challenge!.items, ...tournament!.items],
        nextCursor:
          challenge!.nextCursor || tournament!.nextCursor
            ? JSON.stringify({
                challenge: challenge!.nextCursor,
                tournament: tournament!.nextCursor,
              })
            : null,
      };
    },
    [transport, live],
  );
  const list = usePublicList<PublicTeamFixture>(load);
  const now = Date.now();
  const rows = (list.items ?? []).filter((one) => {
    if (live) return one.stream !== null;
    if (filter === "results") return one.status === "COMPLETED";
    if (filter === "upcoming")
      return (
        !one.inProgress &&
        !isElapsedUnfinishedFixture(one, now) &&
        ["PENDING", "ACCEPTED", "SCHEDULING", "CONFIRMED"].includes(one.status)
      );
    return true;
  });
  if (live && list.items && !rows.length && !list.more) return null;
  return (
    <section className="arena-canvas" aria-label={t("arenaLabels.teams")}>
      {!live ? (
        <div className="arena-seg" role="group" aria-label={t("arenaLabels.fixtureFilter")}>
          {FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {t(`arenaLabels.fixtureFilter_${id}`)}
            </button>
          ))}
        </div>
      ) : null}
      {rows.map((fixture) => (
        <PublicTeamFixtureCard
          key={`${fixture.kind}:${fixture.id}`}
          fixture={fixture}
          player={live}
        />
      ))}
      <PublicListFoot
        list={list}
        messages={{
          failed: t("arenaLabels.fixturesFailed"),
          loading: t("arenaLabels.fixturesLoading"),
          more: t("arenaLabels.fixturesMore"),
          retry: t("arenaLabels.fixturesRetry"),
        }}
        empty={rows.length ? null : t("arenaLabels.fixturesEmpty")}
      />
    </section>
  );
}
