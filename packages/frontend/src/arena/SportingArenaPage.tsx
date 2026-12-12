import { useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { ArenaEnrollmentPanel } from "./ArenaEnrollmentPanel";

const sections = ["Gladiators", "Challengers", "Arena", "Champions Board"] as const;
type Section = (typeof sections)[number];

function GladiatorEnrollment({
  active,
  presentation,
}: {
  readonly active: boolean;
  readonly presentation: MeResponse["presentation"];
}) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  return opened ? (
    <div className="hooma-lane--content" hidden={!active}>
      <ArenaEnrollmentPanel presentation={presentation} />
    </div>
  ) : null;
}

export function SportingArenaPage({
  me,
  accountLoading,
  accountError,
}: {
  readonly me: MeResponse | null;
  readonly accountLoading: boolean;
  readonly accountError: string;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const [section, setSection] = useState<Section>(() =>
    new URLSearchParams(window.location.search).get("section") === "gladiators"
      ? "Gladiators"
      : "Arena",
  );
  const gladiators = section === "Gladiators";
  const signInHref = authenticationHref("/gamers?section=gladiators");

  return (
    <div className="page gamers-page gamers-home-page">
      <div className="hooma-lane--media">
        <header className="gamers-hero panel">
          <h1>HOOMA ARENA</h1>
          <a className="gamer-back-link" href="/gamers?view=gaming">
            Gaming history &amp; games
          </a>
        </header>
      </div>
      <div className="hooma-lane--nav">
        <div className="sporting-arena-nav">
          <nav className="sporting-arena-primary" aria-label="Arena sections">
            {sections.map((item) => (
              <button
                type="button"
                key={item}
                aria-current={section === item ? "true" : undefined}
                onClick={() => setSection(item)}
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
      {me ? (
        <GladiatorEnrollment key={me.id} active={gladiators} presentation={me.presentation} />
      ) : null}
      {gladiators && me ? null : (
        <div className="hooma-lane--content">
          {gladiators ? (
            accountLoading ? (
              <p role="status">Checking your HOOMA account…</p>
            ) : accountError ? (
              <p role="alert">Unable to load your HOOMA account.</p>
            ) : (
              <div className="state-card">
                <strong>Save your sporting enrollment privately</strong>
                {signInHref ? (
                  <a className="button secondary" href={signInHref}>
                    Create or sign in
                  </a>
                ) : null}
              </div>
            )
          ) : (
            <section className="state-card">
              <strong>{section === "Arena" ? "HOOMA Arena" : section}</strong>
              <p className="muted">
                {section === "Champions Board"
                  ? "Champions Board sections are not available yet."
                  : "Sporting challenges are not available yet."}
              </p>
              {section === "Arena" ? (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setSection("Gladiators")}
                >
                  Manage sporting enrollment
                </button>
              ) : null}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
