import { useEffect, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { ArenaEnrollmentPanel } from "./ArenaEnrollmentPanel";

const sections = ["Gladiators", "Challengers", "Arena", "Champions Board"] as const;
type Section = (typeof sections)[number];

export function SportingArenaPage() {
  const { api, authenticationHref } = useHoomaFrontend();
  const accountScope = useIdentityScope();
  const [section, setSection] = useState<Section>(() =>
    new URLSearchParams(window.location.search).get("section") === "gladiators"
      ? "Gladiators"
      : "Arena",
  );
  const [account, setAccount] = useState<MeResponse | null>();
  const [accountError, setAccountError] = useState(false);
  const me = accountScope === undefined || account?.id === accountScope ? account : null;
  const signInHref = authenticationHref("/gamers?section=gladiators");

  useEffect(() => {
    if (section !== "Gladiators" || accountScope === null) return;
    let active = true;
    setAccountError(false);
    void api.identity.meOptional().then(
      (result) => {
        if (active) setAccount(result);
      },
      () => {
        if (active) setAccountError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [accountScope, api, section]);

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
              <span aria-disabled="true">HOOMA Stream</span>
              <span aria-disabled="true">Sports Venues</span>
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
      <div className="hooma-lane--content">
        {section === "Gladiators" ? (
          me ? (
            <ArenaEnrollmentPanel key={me.id} presentation={me.presentation} />
          ) : accountScope !== null && accountError ? (
            <p role="alert">Unable to load your HOOMA account.</p>
          ) : typeof accountScope === "string" ||
            (accountScope === undefined && account === undefined) ? (
            <p role="status">Checking your HOOMA account…</p>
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
    </div>
  );
}
