import { lazy, Suspense, useEffect, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { keepArena } from "../offline/keep-arena";
import { ReadyTrainings } from "../training/ReadyTrainings";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { ArenaChallengeList } from "./ArenaChallengeList";
import type { WhistleWindow } from "./GladiatorsSection";
import "./athlete-card.css";
const GladiatorsSection = lazy(() =>
  import("./GladiatorsSection").then((module) => ({ default: module.GladiatorsSection })),
);
const ArenaChallengesPanel = lazy(() =>
  import("./ArenaChallengesPanel").then((module) => ({ default: module.ArenaChallengesPanel })),
);

const sections = ["Gladiators", "Challengers", "Arena", "Champions Board"] as const;
type Section = (typeof sections)[number];

const sectionSlugs: Record<Section, string> = {
  Gladiators: "gladiators",
  Challengers: "challengers",
  Arena: "arena",
  "Champions Board": "champions-board",
};

function readSectionFromLocation(): Section {
  const slug = new URLSearchParams(window.location.search).get("section");
  return sections.find((item) => sectionSlugs[item] === slug) ?? "Arena";
}

export function SportingArenaPage({
  me,
  offlineOwnerId = null,
  accountLoading,
  accountError,
  Whistle,
}: {
  readonly me: MeResponse | null;
  /** Who may train here while HOOMA cannot be reached. */
  readonly offlineOwnerId?: string | null;
  readonly accountLoading: boolean;
  readonly accountError: string;
  /** The app's own Whistle conversation with one person. */
  readonly Whistle?: WhistleWindow;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const [section, setSection] = useState<Section>(readSectionFromLocation);
  useEffect(() => {
    const syncSection = () => setSection(readSectionFromLocation());
    window.addEventListener("popstate", syncSection);
    return () => window.removeEventListener("popstate", syncSection);
  }, []);
  useEffect(keepArena, []);
  function navigateSection(next: Section) {
    const url = new URL(window.location.href);
    if (readSectionFromLocation() === next) {
      setSection(next);
      return;
    }
    url.searchParams.set("section", sectionSlugs[next]);
    window.history.pushState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    setSection(next);
  }
  function showChallenge(challenge: ArenaChallenge) {
    window.history.pushState(
      window.history.state,
      "",
      `/gamers?section=${sectionSlugs.Challengers}&challenge=${encodeURIComponent(challenge.id)}`,
    );
    setSection("Challengers");
  }
  const gladiators = section === "Gladiators";
  const signInHref = authenticationHref(`/gamers?section=${sectionSlugs.Gladiators}`);

  return (
    <div className="page gamers-page gamers-home-page">
      <PageBanner placementId="ARENA_TOP" className="page-banner--arena" />
      <div className="hooma-lane--nav">
        <h1 className="sporting-arena-title">HOOMA Arena</h1>
        <div className="sporting-arena-nav">
          <nav className="sporting-arena-primary" aria-label="Arena sections">
            {sections.map((item) => (
              <button
                type="button"
                key={item}
                aria-current={section === item ? "true" : undefined}
                onClick={() => navigateSection(item)}
              >
                {item}
              </button>
            ))}
          </nav>
          {section === "Arena" ? (
            <div className="sporting-arena-secondary" aria-label="Arena subsections" role="group">
              <span aria-current="true">HOOMA Arena</span>
              <span aria-disabled="true">Sports Venues</span>
              <span aria-disabled="true">HOOMA Stream</span>
            </div>
          ) : section === "Champions Board" ? (
            <div
              className="sporting-arena-secondary"
              aria-label="Champions Board subsections"
              role="group"
            >
              {["HOOMA Champions", "Rising Stars", "New Talents"].map((item) => (
                <span key={item} aria-disabled="true">
                  {item}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      {gladiators && !accountLoading ? (
        <div className="hooma-lane--content">
          {accountError ? <p role="alert">Unable to load your HOOMA account.</p> : null}
          {me || accountError || !signInHref ? null : (
            <a className="hooma-touch-action arena-join" href={signInHref}>
              Sign in to join them
            </a>
          )}
          <Suspense fallback={<p role="status">Loading athletes…</p>}>
            <GladiatorsSection
              key={me?.id ?? "guest"}
              me={me}
              Whistle={Whistle}
              onSent={showChallenge}
              onOpen={showChallenge}
            />
          </Suspense>
        </div>
      ) : null}
      {me && section === "Challengers" ? (
        <Suspense fallback={<p role="status">Loading private challenges…</p>}>
          <ArenaChallengesPanel key={me.id} userId={me.id} />
        </Suspense>
      ) : null}
      {(gladiators && !accountLoading) || (me && section === "Challengers") ? null : (
        <div className="hooma-lane--content">
          {gladiators ? (
            <p role="status">Checking your HOOMA account…</p>
          ) : section === "Arena" ? (
            <>
              <ReadyTrainings
                userId={me?.id ?? offlineOwnerId}
                signInHref={accountLoading ? null : authenticationHref("/gamers")}
              />
              <ArenaChallengeList
                enabled={me !== null}
                onSent={showChallenge}
                onOpen={showChallenge}
              >
                {me ? (
                  <div className="training-list__more">
                    <button
                      type="button"
                      className="hooma-touch-action"
                      onClick={() => navigateSection("Challengers")}
                    >
                      My challenges
                    </button>
                    <button
                      type="button"
                      className="hooma-touch-action"
                      onClick={() => navigateSection("Gladiators")}
                    >
                      My sports
                    </button>
                  </div>
                ) : offlineOwnerId ? null : accountLoading ? (
                  <p role="status">Checking your HOOMA account…</p>
                ) : accountError ? (
                  <p role="alert">Unable to load your HOOMA account.</p>
                ) : null}
              </ArenaChallengeList>
            </>
          ) : (
            <section className="state-card">
              <strong>{section}</strong>
              <p className="muted">
                {section === "Champions Board"
                  ? "Champions Board sections are not available yet."
                  : "Challenge navigation is not available yet."}
              </p>
            </section>
          )}
        </div>
      )}
      <div className="hooma-lane--content">
        <a className="sporting-arena-gaming" href="/gamers?view=gaming">
          Gaming history &amp; games
        </a>
      </div>
    </div>
  );
}
