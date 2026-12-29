import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useCallback, useMemo, useState } from "react";
import type { ArenaRank, ArenaRankList } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import type { MeResponse } from "@hooma/contracts";
import { useArena } from "../arena-context";
import { arenaPath } from "../arena-path";
import { PersonButton } from "../PersonButton";
import { createArenaPublicApi } from "../arena-public-api";
import { arenaSport } from "../arena-sport";
import { athleteName } from "../athlete-name";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { DuelButton } from "../gladiators/GladiatorCard";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import "../arena-parts.css";
import "./ranks.css";

const LISTS: readonly { id: ArenaRankList; label: string; empty: string }[] = [
  { id: "top", label: "Top", empty: "arenaLabels.leaderboardTopEmpty" },
  { id: "rising", label: "Rising", empty: "arenaLabels.leaderboardRisingEmpty" },
  { id: "new", label: "New", empty: "arenaLabels.leaderboardNewEmpty" },
];

/** Athletes by the share of their public confirmed challenges they won. */
export function RanksSection({ me }: { readonly me: MeResponse | null }) {
  const { transport } = useHoomaFrontend();
  const { t } = useHoomaTranslation("common");
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const [open, setOpen] = useState(LISTS[0]!);
  const load = useCallback(
    async (_cursor: string | undefined, signal: AbortSignal) => ({
      ...(await api.ranks(open.id, signal)),
      nextCursor: null,
    }),
    [api, open],
  );
  const list = usePublicList<ArenaRank>(load);
  const { actionsFor } = useArena();
  return (
    <section aria-labelledby="arena-ranks">
      <div className="arena-seg" role="group" aria-label={t("arenaLabels.leaderboard")}>
        {LISTS.map((one) => (
          <button
            key={one.id}
            type="button"
            aria-pressed={open === one}
            onClick={() => setOpen(one)}
          >
            {one.label}
          </button>
        ))}
      </div>
      <header className="arena-head arena-canvas">
        <h2 id="arena-ranks">{t("arenaLabels.leaderboard")}</h2>
        <small>CONFIRMED RESULTS ONLY</small>
      </header>
      {list.items?.length ? (
        <ol className="arena-rows gladiator-tones">
          {list.items.map((athlete, index) => {
            const name = athleteName(athlete);
            return (
              <li key={athlete.username} aria-label={name}>
                <b className="ranks__place">{athlete.winPercent === null ? "–" : index + 1}</b>
                <PersonButton person={athlete} className="arena-rows__person">
                  <GladiatorFace athlete={athlete} />
                  <span className="arena-rows__who">
                    <b dir="auto">{name}</b>
                    <small>{recordText(athlete)}</small>
                  </span>
                </PersonButton>
                {athlete.username === me?.presentation.username ? (
                  <small className="ranks__you">You</small>
                ) : (
                  <DuelButton
                    name={name}
                    action={actionsFor(athlete, { address: arenaPath.ranks() }).challenge}
                  />
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
      <PublicListFoot
        list={list}
        messages={{
          failed: t("arenaLabels.leaderboardFailed"),
          loading: t("arenaLabels.leaderboardLoading"),
          more: t("arenaLabels.leaderboardMore"),
        }}
        empty={list.items?.length ? null : t(open.empty)}
      />
    </section>
  );
}

/** Keeps 3W–1L together on a narrow phone. */
const TOGETHER = "\u2060";

function recordText({ sports, winPercent, wins, losses }: ArenaRank) {
  const record =
    winPercent === null
      ? "No result yet"
      : `${winPercent}% · ${wins}W${TOGETHER}–${TOGETHER}${losses}L`;
  return sports[0] ? `${arenaSport(sports[0])} · ${record}` : record;
}
