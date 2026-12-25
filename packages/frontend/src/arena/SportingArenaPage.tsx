import { lazy, Suspense, useEffect, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import { ARENA_RULE_SET_IDS, type ArenaChallenge, type ArenaRuleSet } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { keepArena } from "../offline/keep-arena";
import { ReadyTrainings } from "../training/ReadyTrainings";
import type { WhistleWindow } from "./AthleteList";
import "./athlete-card.css";
const GladiatorsSection = lazy(() =>
  import("./GladiatorsSection").then((module) => ({ default: module.GladiatorsSection })),
);
const ArenaChallengesPanel = lazy(() =>
  import("./ArenaChallengesPanel").then((module) => ({ default: module.ArenaChallengesPanel })),
);
const PublicChallenges = lazy(() =>
  import("./PublicChallenges").then((module) => ({ default: module.PublicChallenges })),
);
const CatalogueSection = lazy(() =>
  import("./CatalogueSection").then((module) => ({ default: module.CatalogueSection })),
);

const sections = ["Gladiators", "Challenges", "Catalogue", "Arena"] as const;
type Section = (typeof sections)[number];
type Place = {
  readonly section: Section;
  /** The open page of the catalogue. */
  readonly type: ArenaRuleSet | null;
};

const address = (section: Section) => `/gamers?section=${section.toLowerCase()}`;

function readPlace(): Place {
  const query = new URLSearchParams(window.location.search);
  // Notifications and links from before this name still carry the old one.
  const slug = query.get("section")?.replace("challengers", "challenges");
  const section = sections.find((item) => item.toLowerCase() === slug) ?? "Arena";
  const type = ARENA_RULE_SET_IDS.find((ruleSet) => ruleSet === query.get("type"));
  return { section, type: (section === "Catalogue" && type) || null };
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
  const [{ section, type }, setPlace] = useState<Place>(readPlace);
  const [arrival, setArrival] = useState("");
  useEffect(() => {
    const sync = () => {
      setArrival("");
      setPlace(readPlace());
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(keepArena, []);
  function open(href: string, notice = "") {
    window.history.pushState(window.history.state, "", href);
    setArrival(notice);
    setPlace(readPlace());
  }
  function choose(next: Section) {
    if (next !== section || type) open(address(next));
  }
  const show = (challenge: ArenaChallenge, notice: string) =>
    open(`${address("Challenges")}&challenge=${encodeURIComponent(challenge.id)}`, notice);
  const onSent = (challenge: ArenaChallenge) =>
    show(challenge, `Challenge sent to @${challenge.challenged.username}.`);
  const onOpen = (challenge: ArenaChallenge) => show(challenge, "This challenge is still waiting.");
  const signInHref = me || accountError ? null : authenticationHref(address(section));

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
                onClick={() => choose(item)}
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
          ) : null}
        </div>
      </div>
      <div className="hooma-lane--content">
        {section === "Arena" ? (
          <ReadyTrainings
            userId={me?.id ?? offlineOwnerId}
            signInHref={accountLoading ? null : authenticationHref("/gamers")}
          />
        ) : accountLoading ? (
          <p role="status">Checking your HOOMA account…</p>
        ) : (
          <>
            {accountError ? <p role="alert">Unable to load your HOOMA account.</p> : null}
            <Suspense fallback={<p role="status">Loading…</p>}>
              {section === "Gladiators" ? (
                <>
                  {signInHref ? (
                    <a className="hooma-touch-action arena-join" href={signInHref}>
                      Sign in to join them
                    </a>
                  ) : null}
                  <GladiatorsSection
                    key={me?.id ?? "guest"}
                    me={me}
                    Whistle={Whistle}
                    onSent={onSent}
                    onOpen={onOpen}
                  />
                </>
              ) : section === "Challenges" ? (
                <>
                  {me ? (
                    <ArenaChallengesPanel
                      key={me.id}
                      userId={me.id}
                      arrival={arrival}
                      onFind={() => choose("Catalogue")}
                    />
                  ) : signInHref ? (
                    <a className="hooma-touch-action arena-join" href={signInHref}>
                      Sign in to see your challenges
                    </a>
                  ) : null}
                  <PublicChallenges title="Across HOOMA" without={me?.presentation.username} />
                </>
              ) : (
                <CatalogueSection
                  me={me}
                  chosen={type}
                  onChoose={(next) => open(`${address("Catalogue")}${next ? `&type=${next}` : ""}`)}
                  Whistle={Whistle}
                  onSent={onSent}
                  onOpen={onOpen}
                />
              )}
            </Suspense>
          </>
        )}
        <a className="sporting-arena-gaming" href="/gamers?view=gaming">
          Gaming history &amp; games
        </a>
      </div>
    </div>
  );
}
