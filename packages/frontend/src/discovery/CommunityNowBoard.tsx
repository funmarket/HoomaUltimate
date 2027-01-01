import { useId, useRef } from "react";
import type { PlayShareGroup } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useIdentityScope } from "../identity-scope";
import { CommunityNowCard, type CommunityNowCopy } from "./CommunityNowCard";
import { NowRail } from "./NowRail";
import { useCommunityNowJoin } from "./useCommunityNowJoin";
import { useCommunityNowSources } from "./useCommunityNowSources";

type BoardProps = {
  readonly group: PlayShareGroup;
  readonly isMember: boolean;
  readonly onCalendarPromoted?: () => void;
};

export function CommunityNowBoard(props: BoardProps) {
  const accountId = useIdentityScope();
  if (!accountId || !props.isMember) return null;
  const key = JSON.stringify([accountId, props.group.kind, props.group.targetId]);
  return <CommunityNowBoardContent key={key} {...props} />;
}

function CommunityNowBoardContent({ group, isMember, onCalendarPromoted }: BoardProps) {
  const { sources, enabled, slides, accessDenied, refresh, revalidatePlay } =
    useCommunityNowSources(group, isMember);
  const { joins, join, retry: retryPlay } = useCommunityNowJoin(revalidatePlay);
  const { language, t } = useHoomaTranslation();
  const squad = group.kind === "ATHLETES";
  const copy = {
    shareLink: t("nowBoard.shareLink"),
    linkCopied: t("nowBoard.linkCopied"),
    copyError: t("nowBoard.copyError"),
    departure: t("nowBoard.departure"),
    pickupDestination: t("nowBoard.pickupDestination"),
    kindPlay: t("nowBoard.kindPlay"),
    kindPitch: t("nowBoard.kindPitch"),
    kindRide: t("nowBoard.kindRide"),
    kindRideOffered: t("nowBoard.kindRideOffered"),
    kickoff: t("nowBoard.kickoff"),
    pitchSlot: t("nowBoard.pitchSlot"),
    join: t("nowBoard.join"),
    joinWaitlist: t("nowBoard.joinWaitlist"),
    joining: t("nowBoard.joining"),
    joined: t("nowBoard.joined"),
    waitlisted: t("nowBoard.waitlisted"),
    viewGame: t("nowBoard.viewGame"),
    viewPitch: t("nowBoard.viewPitch"),
    openRide: t("nowBoard.openRide"),
    uncapped: t("nowBoard.uncapped"),
    spots: t("nowBoard.spots"),
    full: t("nowBoard.full"),
    closed: t("nowBoard.closed"),
    error: t("nowBoard.error"),
    availability: t("nowBoard.availability"),
    waiting: t("nowBoard.waiting"),
    going: t("nowBoard.going"),
    maybe: t("nowBoard.maybe"),
    notGoing: t("nowBoard.notGoing"),
    answer: t("nowBoard.answer"),
    add: t("nowBoard.add"),
    calendar: t("nowBoard.calendar"),
    pitchError: t("nowBoard.pitchError"),
    sourcePlay: t("nowBoard.sourcePlay"),
    sourcePitch: t("nowBoard.sourcePitch"),
    sourceRide: t("nowBoard.sourceRide"),
    boardDenied: t("nowBoard.boardDenied"),
    boardLoading: t(squad ? "nowBoard.boardSquadLoading" : "nowBoard.boardLoading"),
    boardEmpty: t(squad ? "nowBoard.boardSquadEmpty" : "nowBoard.boardEmpty"),
    boardFailed: t("nowBoard.boardFailed"),
    boardStale: t("nowBoard.boardStale"),
    boardRetry: t("nowBoard.boardRetry"),
    boardActivities: t(squad ? "nowBoard.boardSquadActivities" : "nowBoard.boardActivities"),
    boardPrevious: t("nowBoard.boardPrevious"),
    boardNext: t("nowBoard.boardNext"),
    boardVisible: t("nowBoard.boardVisible"),
  } satisfies CommunityNowCopy;
  const sourceLabels = {
    play: copy.sourcePlay,
    pitch: copy.sourcePitch,
    ride: copy.sourceRide,
  };
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const loading = enabled.some((source) => sources[source].status === "loading");
  const empty =
    slides.length === 0 && enabled.every((source) => sources[source].status === "ready");
  return (
    <section className="community-now" aria-labelledby={headingId}>
      <h2 id={headingId} ref={heading} tabIndex={-1}>
        HOOMA NOW
      </h2>
      {accessDenied ? (
        <p role="status">{copy.boardDenied}</p>
      ) : (
        <>
          {loading && slides.length === 0 ? <p role="status">{copy.boardLoading}</p> : null}
          {empty ? <p>{copy.boardEmpty}</p> : null}
          {enabled.map((source) => {
            const state = sources[source];
            if (state.status !== "failed" && !state.stale) return null;
            return (
              <div key={source} className="community-now__notice">
                <p role="status">
                  {copy.boardFailed.replace("{source}", sourceLabels[source])}
                  {state.stale ? ` ${copy.boardStale}` : ""}
                </p>
                <button
                  type="button"
                  className="hooma-touch-action"
                  disabled={state.status === "loading"}
                  onClick={() => void (source === "play" ? retryPlay() : refresh(source))}
                >
                  {copy.boardRetry.replace("{source}", sourceLabels[source])}
                </button>
              </div>
            );
          })}
          <NowRail
            slides={slides}
            language={language}
            labels={{
              activities: copy.boardActivities,
              visible: copy.boardVisible,
              previous: copy.boardPrevious,
              next: copy.boardNext,
            }}
            fallbackFocus={heading}
            renderSlide={(slide) => (
              <CommunityNowCard
                slide={slide}
                copy={copy}
                athletesId={group.kind === "ATHLETES" ? group.targetId : null}
                playStale={sources.play.stale}
                playReady={sources.play.status === "ready" && !sources.play.stale}
                playJoin={slide.card.kind === "PLAY_MATCH" ? joins.get(slide.card.id) : undefined}
                onJoinPlay={join}
                onPitchChanged={async () => {
                  await refresh("pitch");
                }}
                onCalendarPromoted={onCalendarPromoted}
              />
            )}
          />
        </>
      )}
    </section>
  );
}
