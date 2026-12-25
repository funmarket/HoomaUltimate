import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaEnrollment } from "@hooma/contracts/arena";
import {
  createArenaEnrollmentApi,
  resolveCanonicalUserPhotoUrl,
  SportingHudRail,
  SportingHudPortrait,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import { formatPassportLabel } from "./passport-labels";

export function AthleteIdentityCard({
  presentation,
}: {
  presentation: MeResponse["presentation"];
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaEnrollmentApi(transport), [transport]);
  const [enrollment, setEnrollment] = useState<ArenaEnrollment | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void api.mine(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setEnrollment(value);
      },
      () => {
        if (!controller.signal.aborted) setError(true);
      },
    );
    return () => controller.abort();
  }, [api, attempt]);

  return (
    <section className="athlete-identity-card" aria-label="Athlete Card">
      <div className="athlete-identity-card__face">
        <SportingHudRail label="ATHLETE CARD" className="athlete-identity-card__rail" />
        <div className="athlete-identity-card__identity">
          <SportingHudPortrait
            panelClass="athlete-identity-card__portrait"
            portraitClass="athlete-identity-card__photo"
            photoUrl={resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl)}
            fallback={presentation.displayName.slice(0, 1).toUpperCase()}
          >
            <img
              className="athlete-identity-card__art"
              src="/brand/profile/A01.webp"
              width="660"
              height="660"
              loading="lazy"
              alt=""
            />
          </SportingHudPortrait>
          <div>
            <p className="profile-kicker">SPORTING IDENTITY</p>
            <h2>{enrollment?.nickname || presentation.displayName}</h2>
            <p>@{presentation.username}</p>
            {enrollment?.enrolled ? (
              <>
                <strong className="athlete-identity-card__status">Gladiator</strong>
                <p>{enrollment.sports.map(formatPassportLabel).join(" · ")}</p>
              </>
            ) : enrollment ? (
              <p>Not enrolled in Arena</p>
            ) : error ? (
              <button
                className="profile-text-action"
                type="button"
                onClick={() => {
                  setError(false);
                  setAttempt((value) => value + 1);
                }}
              >
                Retry Arena status
              </button>
            ) : (
              <p role="status">Loading Arena status…</p>
            )}
          </div>
        </div>
      </div>
      <Link className="profile-context-link" to="/gamers?section=gladiators">
        Manage Athlete Profile <span aria-hidden="true">›</span>
      </Link>
      <Link className="profile-context-link" to="/gamers/training">
        Training <span aria-hidden="true">›</span>
      </Link>
    </section>
  );
}
