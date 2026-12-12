import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ATHLETES_SPORTS, type AthletesSport } from "@hooma/contracts/athletes";
import type { ArenaEnrollment } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../context";
import { createArenaEnrollmentApi } from "./arena-enrollment-api";

function sportLabel(sport: AthletesSport): string {
  return sport
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ArenaEnrollmentPanel() {
  const { transport, protectedError } = useHoomaFrontend();
  const enrollmentApi = useMemo(() => createArenaEnrollmentApi(transport), [transport]);
  const [enrollment, setEnrollment] = useState<ArenaEnrollment | null>(null);
  const [sports, setSports] = useState<AthletesSport[]>([]);
  const [nickname, setNickname] = useState("");
  const [privateConsent, setPrivateConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const requestScope = useRef(0);
  const writing = useRef(false);

  useLayoutEffect(() => {
    const scope = ++requestScope.current;
    const isCurrent = () => requestScope.current === scope;
    writing.current = false;
    setLoading(true);
    setSaving(false);
    setEnrollment(null);
    setSports([]);
    setNickname("");
    setPrivateConsent(false);
    setError("");
    setNotice("");

    async function load() {
      try {
        const current = await enrollmentApi.mine();
        if (!isCurrent()) return;
        setEnrollment(current);
        setSports(current.sports);
        setNickname(current.nickname ?? "");
        setPrivateConsent(current.enrolled);
      } catch (reason) {
        if (isCurrent()) setError(protectedError(reason, "Unable to load your private enrollment"));
      } finally {
        if (isCurrent()) setLoading(false);
      }
    }

    void load();
    return () => {
      requestScope.current++;
    };
  }, [enrollmentApi, protectedError]);

  function toggleSport(sport: AthletesSport) {
    setSports((current) =>
      current.includes(sport) ? current.filter((item) => item !== sport) : [...current, sport],
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || writing.current || !privateConsent || sports.length === 0) return;
    const scope = requestScope.current;
    writing.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await enrollmentApi.save({
        privateConsent,
        nickname: nickname.trim() || null,
        sports,
      });
      if (requestScope.current !== scope) return;
      setEnrollment(saved);
      setSports(saved.sports);
      setNickname(saved.nickname ?? "");
      setNotice("Your sporting enrollment is saved privately.");
    } catch (reason) {
      if (requestScope.current === scope) {
        setError(protectedError(reason, "Unable to save your private enrollment"));
      }
    } finally {
      if (requestScope.current === scope) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  async function withdraw() {
    if (loading || writing.current || !enrollment?.enrolled) return;
    if (!window.confirm("Withdraw your private sporting enrollment and clear your saved sports?"))
      return;
    const scope = requestScope.current;
    writing.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const withdrawn = await enrollmentApi.withdraw();
      if (requestScope.current !== scope) return;
      setEnrollment(withdrawn);
      setSports([]);
      setNickname("");
      setPrivateConsent(false);
      setNotice("Your sporting enrollment has been withdrawn.");
    } catch (reason) {
      if (requestScope.current === scope) {
        setError(protectedError(reason, "Unable to withdraw your private enrollment"));
      }
    } finally {
      if (requestScope.current === scope) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  if (loading) return <p role="status">Loading your private enrollment…</p>;

  return (
    <section className="panel gamer-profile-editor" aria-labelledby="arena-enrollment-title">
      <div className="gamers-section-heading">
        <div>
          <span className="eyebrow">HOOMA ARENA</span>
          <h2 id="arena-enrollment-title">Your sporting enrollment</h2>
        </div>
        {enrollment?.enrolled ? <span className="gamers-count">PRIVATE</span> : null}
      </div>
      <p className="muted">
        Choose sports you want to take part in. Your sports and nickname stay private to this HOOMA
        account.
      </p>
      <form onSubmit={(event) => void save(event)}>
        <fieldset className="gamers-grid" disabled={saving}>
          <legend>My sports</legend>
          {ATHLETES_SPORTS.map((sport) => (
            <label className="gamer-open-toggle" key={sport}>
              <input
                type="checkbox"
                checked={sports.includes(sport)}
                onChange={() => toggleSport(sport)}
              />
              {sportLabel(sport)}
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>Arena nickname (optional)</span>
          <input
            autoComplete="nickname"
            maxLength={100}
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            disabled={saving}
          />
        </label>
        <p className="muted">
          This nickname is private to your enrollment. You can change it later.
        </p>
        <label className="gamer-open-toggle">
          <input
            type="checkbox"
            checked={privateConsent}
            onChange={(event) => setPrivateConsent(event.target.checked)}
            disabled={saving}
          />
          I agree to save these sports privately for participation in Arena.
        </label>
        <p className="muted">
          Enrollment does not create a public Gladiator profile, sporting affiliation, eligibility,
          or results. Saving these preferences does not make you publicly discoverable.
        </p>
        <button
          className="button"
          type="submit"
          disabled={saving || sports.length === 0 || !privateConsent}
        >
          {saving ? "Saving…" : enrollment?.enrolled ? "Save sports" : "Join Arena privately"}
        </button>
        {enrollment?.enrolled ? (
          <button
            className="button secondary"
            type="button"
            disabled={saving}
            onClick={() => void withdraw()}
          >
            Withdraw
          </button>
        ) : null}
      </form>
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
