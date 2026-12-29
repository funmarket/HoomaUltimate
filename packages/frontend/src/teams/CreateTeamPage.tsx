import { countryCodeSchema } from "@hooma/contracts/countries";
import { TeamCountryField } from "./TeamCountryField";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { successNavigationState } from "../interaction-feedback";

export function CreateTeamPage() {
  const { api, authenticationHref, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [communityId, setCommunityId] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [badgeUrl, setBadgeUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [badgeFile, setBadgeFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  // Once the Team exists it is never created again; only the remaining image uploads are retried.
  const [createdTeamId, setCreatedTeamId] = useState<string | null>(null);
  const createdTeam = useRef<string | null>(null);
  const uploaded = useRef(new Set<"badge" | "banner">());
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api.identity
      .meOptional()
      .then((response) => {
        if (!active) return;
        setMe(response);
        const requestedCommunityId = new URLSearchParams(window.location.search).get("communityId");
        const requestedEligible = response?.communities.find(
          (community) =>
            community.id === requestedCommunityId &&
            (community.role === "FOUNDER" || community.role === "COACH"),
        );
        setCommunityId(requestedEligible?.id ?? "");
      })
      .catch((reason) => {
        if (active)
          setError(reason instanceof Error ? reason.message : "Could not load Team creation");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const country = (event.currentTarget.elements.namedItem("country") as HTMLSelectElement | null)
      ?.value;
    if (inFlight.current) return;
    inFlight.current = true;
    setCreating(true);
    setError("");
    try {
      if (!createdTeam.current) {
        try {
          const created = await api.teams.create({
            communityId: communityId || null,
            name,
            city: city.trim() || null,
            ...(country ? { country: countryCodeSchema.parse(country) } : {}),
            badgeUrl: badgeUrl.trim() || null,
            bannerUrl: bannerUrl.trim() || null,
          });
          createdTeam.current = created.id;
          setCreatedTeamId(created.id);
        } catch (reason) {
          setError(protectedError(reason, "Could not create Team"));
          return;
        }
      }
      const teamId = createdTeam.current;
      for (const [slot, file] of [
        ["badge", badgeFile],
        ["banner", bannerFile],
      ] as const) {
        if (!file || uploaded.current.has(slot)) continue;
        try {
          await api.teams.uploadIdentity(teamId, slot, file);
          uploaded.current.add(slot);
        } catch (reason) {
          setError(
            `Team created, but the ${slot} image could not be uploaded. ${protectedError(reason, "Try again.")}`,
          );
          return;
        }
      }
      navigate("/teams", { state: successNavigationState("Team created.") });
    } finally {
      inFlight.current = false;
      setCreating(false);
    }
  }

  if (loading) {
    return (
      <div className="hooma-lane--content">
        <div className="page teams-page">
          <div className="state-card">
            <strong>Loading Team creation…</strong>
          </div>
        </div>
      </div>
    );
  }

  if (!me) {
    const signInHref = authenticationHref("/teams/new");
    return (
      <div className="hooma-lane--content">
        <div className="page teams-page">
          <section className="panel">
            <span className="eyebrow">CREATE TEAM</span>
            <h1>Create A Team</h1>
            <p className="muted">Team creation is a protected member action.</p>
          </section>
          <div className="member-gate">
            <strong>Sign in to create a Team.</strong>
            {signInHref ? (
              <a className="button" href={signInHref}>
                Sign in
              </a>
            ) : (
              <span className="muted">Open HOOMA through Telegram to authenticate.</span>
            )}
            <a className="button secondary" href="/teams">
              Back to Teams
            </a>
          </div>
        </div>
      </div>
    );
  }

  const locked = createdTeamId !== null;
  const eligibleCommunities = me.communities.filter(
    (community) => community.role === "FOUNDER" || community.role === "COACH",
  );

  return (
    <div className="hooma-lane--content">
      <div className="page teams-page">
        <section className="panel">
          <span className="eyebrow">CREATE TEAM</span>
          <h1>Create A Team</h1>
          <p className="muted">
            Build your football side independently, or connect it to a HOOMA community you manage.
          </p>
        </section>

        <form className="inline-form panel" onSubmit={submit}>
          <label className="field">
            <span>HOOMA community (optional)</span>
            <select
              disabled={locked}
              value={communityId}
              onChange={(event) => setCommunityId(event.target.value)}
            >
              <option value="">No HOOMA community — Independent Team</option>
              {eligibleCommunities.map((community) => (
                <option key={community.id} value={community.id}>
                  {community.name}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            Linking is optional. Choose a HOOMA only when the Team officially belongs to that
            community.
          </p>
          <label className="field">
            <span>Team name</span>
            <input
              disabled={locked}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Team name"
              required
            />
          </label>
          <label className="field">
            <span>City</span>
            <input
              disabled={locked}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="City"
            />
          </label>
          <TeamCountryField value={null} disabled={locked} />
          <label className="field">
            <span>Team logo / crest URL</span>
            <input
              type="url"
              maxLength={2000}
              disabled={locked}
              value={badgeUrl}
              onChange={(event) => setBadgeUrl(event.target.value)}
              placeholder="https://…/team-logo.png"
            />
          </label>
          <label className="field">
            <span>Or upload Team logo / crest</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setBadgeFile(event.target.files?.[0] ?? null)}
            />
          </label>{" "}
          <label className="field">
            <span>Banner image URL</span>
            <input
              type="url"
              maxLength={2000}
              disabled={locked}
              value={bannerUrl}
              onChange={(event) => setBannerUrl(event.target.value)}
              placeholder="https://…/team-banner.jpg"
            />
          </label>
          <label className="field">
            <span>Or upload banner image</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setBannerFile(event.target.files?.[0] ?? null)}
            />
          </label>{" "}
          {error ? (
            <div className="error-box" role="alert">
              {error}
            </div>
          ) : null}
          <div>
            <a className="button secondary" href="/teams">
              {locked ? "Continue without image" : "Cancel"}
            </a>{" "}
            <button className="button" disabled={creating || !name.trim()} aria-busy={creating}>
              {creating
                ? locked
                  ? "Uploading…"
                  : "Creating…"
                : locked
                  ? "Retry image upload"
                  : "Create Team"}
            </button>
          </div>
          <div>
            <a className="button secondary" href="/hooma/new?after=team-create">
              Create a HOOMA Community first
            </a>
          </div>
        </form>
      </div>
    </div>
  );
}
