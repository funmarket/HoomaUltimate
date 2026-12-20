import { useCommunityText, type CommunityTranslator } from "./use-community-text";
import { GroupPlayMatchLinks } from "../events/GroupPlayMatchLinks";
import { PitchGroupBookingCards } from "../pitch/PitchGroupBookingCards";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { MeResponse } from "@hooma/contracts";
import type { CommunityRole } from "@hooma/contracts/communities";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type {
  CommunityJoinRequest,
  CommunityMember,
  CommunityVisibility,
  PublicCommunityDetail,
  PublicCommunitySummary,
} from "../api";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { CommunityHoomaNowSection } from "../discovery/HoomaNowSection";
import { successNavigationState } from "../interaction-feedback";
import { HoomaWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { CommunityLogo, CommunityMediaSurface } from "./CommunityMedia";
import {
  CommunityIdentityInput,
  useCommunityIdentityPreview,
  validateIdentitySelection,
  type CommunityIdentitySelection,
} from "./CommunityIdentityInputs";
import { HoomaMembershipRequests } from "./HoomaMembershipRequests";

function report(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Unexpected HOOMA error";
}

function roleLabel(t: CommunityTranslator, role: CommunityRole) {
  return t(role === "FOUNDER" ? "founderRole" : role === "COACH" ? "coachRole" : "memberRole");
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "H"
  );
}

function CommunityVisibilityIndicator({
  visibility,
}: {
  readonly visibility: CommunityVisibility;
}) {
  const { t } = useCommunityText();
  const isPrivate = visibility === "PRIVATE";
  const label = isPrivate ? t("privateHooma") : t("publicHooma");

  return (
    <span
      className={`hooma-visibility-indicator ${isPrivate ? "is-private" : "is-public"}`}
      aria-label={label}
      title={label}
    >
      {isPrivate ? (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
          <rect
            x="5"
            y="10.25"
            width="14"
            height="10"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M8 10.25V7.7a4 4 0 0 1 8 0v2.55M12 14.1v2.6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M3.75 12h16.5M12 3.75c2.05 2.15 3.15 4.9 3.15 8.25S14.05 18.1 12 20.25C9.95 18.1 8.85 15.35 8.85 12S9.95 5.9 12 3.75Z"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

export function HoomaPage() {
  const { t, language } = useCommunityText();
  const { api, authenticationHref } = useHoomaFrontend();
  const navigate = useNavigate();
  const [communities, setCommunities] = useState<PublicCommunitySummary[]>([]);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([api.communities.publicList(), api.identity.meOptional()])
      .then(([publicRows, identity]) => {
        if (!active) return;
        setCommunities(publicRows.items);
        setMe(identity);
      })
      .catch((reason) => {
        if (active) setError(report(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const signInHref = authenticationHref("/hooma");

  return (
    <div className="page hooma-page">
      <PageBanner placementId="HOOMA_TOP" className="page-banner--hooma" />

      <div className="hooma-lane--content">
        <section className="hooma-create-section">
          <div className="hooma-section-heading">
            <div>
              <span className="eyebrow">{t("createEyebrow")}</span>
              <h2>{t("createCommunity")}</h2>
            </div>
            <p className="muted">{t("communityStart")}</p>
          </div>
          <div className="panel hooma-create-callout">
            <div>
              <strong>{t("buildCommunity")}</strong>
              <span>{t("buildDescription")}</span>
              <small>{t("teamCreation")}</small>
            </div>
            <button
              className="button hooma-create-action"
              type="button"
              onClick={() => navigate("/hooma/new")}
            >
              {t("createCommunity")}
            </button>
          </div>
        </section>
      </div>

      {me ? (
        <div className="hooma-lane--content">
          <section className="panel hooma-memberships">
            <span className="eyebrow">{t("myHoomas")}</span>
            <h2>{t("yourNeighborhoods")}</h2>
            {me.communities.length ? (
              <div className="hooma-community-list">
                {me.communities.map((community) => (
                  <button
                    key={community.id}
                    type="button"
                    className="hooma-community-row"
                    onClick={() => navigate(`/hooma/${community.id}`)}
                  >
                    <div>
                      <strong>{community.name}</strong>
                      <span>@{community.slug}</span>
                    </div>
                    <span className="hooma-role-chip">{roleLabel(t, community.role)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="state-card">
                <strong>{t("noMemberships")}</strong>
                <p className="muted">{t("foundCommunity")}</p>
                <button className="button" type="button" onClick={() => navigate("/hooma/new")}>
                  {t("shortCreate")}
                </button>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="hooma-lane--content">
          <section className="member-gate">
            <strong>{t("wantCreate")}</strong>
            <span className="muted">{t("publicDiscovery")}</span>
            {signInHref ? (
              <a className="button secondary" href={signInHref}>
                {t("signIn")}
              </a>
            ) : (
              <span className="muted">{t("telegramSignIn")}</span>
            )}
          </section>
        </div>
      )}

      <div className="hooma-lane--nav">
        <section className="panel hooma-domain-links" aria-label={t("moreHooma")}>
          <span className="eyebrow">{t("moreHoomaUpper")}</span>
          <button className="hooma-domain-card" type="button" onClick={() => navigate("/teams")}>
            <strong>Teams</strong>
            <span>{t("teamsDescription")}</span>
          </button>
          <button className="hooma-domain-card" type="button" onClick={() => navigate("/athletes")}>
            <strong>Athletes</strong>
            <span>{t("athletesDescription")}</span>
          </button>
        </section>
      </div>

      <div className="hooma-lane--content">
        <section className="hooma-discovery">
          <div className="hooma-section-heading">
            <div>
              <span className="eyebrow">{t("discover")}</span>
              <h2>{t("neighborhoods")}</h2>
            </div>
          </div>
          {error ? (
            <div className="error-box">{language === "en" ? error : t("loadCommunitiesError")}</div>
          ) : null}
          {loading ? (
            <div className="state-card">
              <strong>{t("loadingHoomas")}</strong>
            </div>
          ) : null}
          {!loading && !communities.length && !error ? (
            <div className="state-card">
              <strong>{t("noHoomas")}</strong>
              <p className="muted">{t("firstHooma")}</p>
            </div>
          ) : null}
          {communities.length ? (
            <div className="hooma-discovery-grid">
              {communities.map((community) => (
                <button
                  className="hooma-discovery-card"
                  type="button"
                  key={community.id}
                  onClick={() => navigate(`/hooma/${community.id}`)}
                >
                  <CommunityMediaSurface
                    className="hooma-card-media"
                    bannerUrl={community.bannerUrl}
                  >
                    <CommunityLogo
                      className="hooma-card-logo"
                      logoUrl={community.logoUrl}
                      name={community.name}
                    />
                    <CommunityVisibilityIndicator visibility={community.visibility} />
                  </CommunityMediaSurface>
                  <div className="hooma-card-copy">
                    <span className="eyebrow">{community.houma || community.city || "HOOMA"}</span>
                    <h3>{community.name}</h3>
                    <p>{community.description || t("localCommunity")}</p>
                    <small>
                      {[community.city, community.houma].filter(Boolean).join(" · ") ||
                        `@${community.slug}`}
                    </small>
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export function CreateHoomaPage() {
  const { api, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [houma, setHouma] = useState("");
  const [logoSelection, setLogoSelection] = useState<CommunityIdentitySelection>({
    mode: "none",
    url: "",
    file: null,
  });
  const [bannerSelection, setBannerSelection] = useState<CommunityIdentitySelection>({
    mode: "none",
    url: "",
    file: null,
  });
  const logoPreview = useCommunityIdentityPreview(logoSelection, null);
  const bannerPreview = useCommunityIdentityPreview(bannerSelection, null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [logoUploaded, setLogoUploaded] = useState(false);
  const [bannerUploaded, setBannerUploaded] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [visibility, setVisibility] = useState<CommunityVisibility>("PUBLIC");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    setError("");
    const logoProblem = validateIdentitySelection(logoSelection, "logo", logoUploaded);
    const bannerProblem = validateIdentitySelection(bannerSelection, "banner", bannerUploaded);
    if (logoProblem || bannerProblem) {
      setError(logoProblem ?? bannerProblem ?? "Invalid image selection.");
      return;
    }
    setCreating(true);
    try {
      let id = createdId;
      const details = {
        name,
        description: description.trim() || null,
        city: city.trim() || null,
        houma: houma.trim() || null,
        visibility,
      };
      if (!id) {
        setUploadStatus("Creating HOOMA…");
        const created = await api.communities.create({
          ...details,
          logoUrl: logoSelection.mode === "external" ? logoSelection.url.trim() : null,
          bannerUrl: bannerSelection.mode === "external" ? bannerSelection.url.trim() : null,
        });
        id = created.id;
        setCreatedId(id);
      } else {
        setUploadStatus("Saving HOOMA details…");
        await api.communities.update(id, {
          ...details,
          ...(logoSelection.mode !== "upload"
            ? { logoUrl: logoSelection.mode === "external" ? logoSelection.url.trim() : null }
            : {}),
          ...(bannerSelection.mode !== "upload"
            ? { bannerUrl: bannerSelection.mode === "external" ? bannerSelection.url.trim() : null }
            : {}),
        });
      }
      if (logoSelection.mode === "upload" && logoSelection.file && !logoUploaded) {
        setUploadStatus("Uploading Community logo…");
        await api.communities.uploadIdentity(id, "logo", logoSelection.file);
        setLogoUploaded(true);
      }
      if (bannerSelection.mode === "upload" && bannerSelection.file && !bannerUploaded) {
        setUploadStatus("Uploading Community banner…");
        await api.communities.uploadIdentity(id, "banner", bannerSelection.file);
        setBannerUploaded(true);
      }
      const after = new URLSearchParams(window.location.search).get("after");
      if (after === "team-create") {
        const created = { id };
        navigate(`/teams/new?communityId=${encodeURIComponent(created.id)}`, {
          state: successNavigationState("HOOMA community created."),
        });
        return;
      }
      navigate("/hooma", { state: successNavigationState("HOOMA community created.") });
    } catch (reason) {
      setError(protectedError(reason, "HOOMA was not fully saved. Retry to complete its images."));
    } finally {
      setUploadStatus("");
      setCreating(false);
    }
  }

  return (
    <div className="page hooma-create-page">
      <div className="hooma-lane--media">
        <CommunityMediaSurface
          as="section"
          className="hooma-create-preview panel"
          bannerUrl={bannerPreview}
          gradient="linear-gradient(180deg, rgba(4,5,5,.12), rgba(4,5,5,.9))"
        >
          <CommunityLogo
            className="hooma-preview-logo"
            logoUrl={logoPreview}
            name={name || "HOOMA"}
            alt="Community logo preview"
          />
          <div>
            <span className="eyebrow">BUILD YOUR NEIGHBORHOOD</span>
            <h1>{name || "Your HOOMA"}</h1>
            <p>
              {description ||
                "Give your community a banner, a badge and a place people recognize as theirs."}
            </p>
            <CommunityVisibilityIndicator visibility={visibility} />
          </div>
        </CommunityMediaSurface>
      </div>
      <div className="hooma-lane--content">
        <form className="panel hooma-create-form" onSubmit={submit}>
          <div className="hooma-form-intro">
            <span className="eyebrow">IDENTITY</span>
            <h2>Make it feel like your place</h2>
            <p className="muted">
              Community identity, access and media are controlled from this canonical HOOMA record.
            </p>
          </div>
          <fieldset className="hooma-privacy-choice">
            <legend>Who can join?</legend>
            <label className={visibility === "PUBLIC" ? "is-selected" : ""}>
              <input
                type="radio"
                name="visibility"
                value="PUBLIC"
                checked={visibility === "PUBLIC"}
                onChange={() => setVisibility("PUBLIC")}
              />
              <span>
                <strong>Public</strong>
                <small>People can find this HOOMA and join immediately.</small>
              </span>
            </label>
            <label className={visibility === "PRIVATE" ? "is-selected" : ""}>
              <input
                type="radio"
                name="visibility"
                value="PRIVATE"
                checked={visibility === "PRIVATE"}
                onChange={() => setVisibility("PRIVATE")}
              />
              <span>
                <strong>Private</strong>
                <small>People can find this HOOMA but the Founder approves membership.</small>
              </span>
            </label>
          </fieldset>
          <div className="hooma-form-grid">
            <label className="field">
              <span>Name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="La Marsa HOOMA"
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label className="field">
              <span>City</span>
              <input
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="Tunis"
                maxLength={100}
              />
            </label>
            <label className="field">
              <span>Houma / neighborhood</span>
              <input
                value={houma}
                onChange={(event) => setHouma(event.target.value)}
                placeholder="La Marsa"
                maxLength={100}
              />
            </label>
            <CommunityIdentityInput
              slot="logo"
              selection={logoSelection}
              previewUrl={logoPreview}
              disabled={creating}
              onChange={(next) => {
                setLogoUploaded(false);
                setLogoSelection(next);
              }}
            />
            <CommunityIdentityInput
              slot="banner"
              selection={bannerSelection}
              previewUrl={bannerPreview}
              disabled={creating}
              onChange={(next) => {
                setBannerUploaded(false);
                setBannerSelection(next);
              }}
            />
            <label className="field hooma-span-2">
              <span>Description</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What makes this HOOMA yours? Match days, local pitches, people, history…"
                maxLength={600}
                rows={4}
              />
            </label>
          </div>
          {uploadStatus ? (
            <p className="muted" role="status">
              {uploadStatus}
            </p>
          ) : null}
          {error ? <div className="error-box">{error}</div> : null}
          <div className="hooma-form-actions">
            <button className="button secondary" type="button" onClick={() => navigate("/hooma")}>
              Cancel
            </button>
            <button
              className="button"
              disabled={creating || name.trim().length < 2}
              aria-busy={creating}
            >
              {creating ? "Creating…" : "Create HOOMA"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function HoomaDetailPage({ communityId }: { readonly communityId: string }) {
  const { t, language } = useCommunityText();
  const { api, authenticationHref, protectedError, transport } = useHoomaFrontend();
  const [community, setCommunity] = useState<PublicCommunityDetail | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [joinRequest, setJoinRequest] = useState<CommunityJoinRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function applyDetail(detail: PublicCommunityDetail, identity: MeResponse | null) {
    setCommunity(detail);
    setMe(identity);
    const currentMembership = identity?.communities.find((item) => item.id === communityId) ?? null;
    if (currentMembership) {
      const rows = await api.communities.members(communityId);
      setMembers(rows);
      setJoinRequest(null);
      return;
    }
    setMembers([]);
    if (identity) {
      const response = await api.communities.myJoinRequest(communityId);
      setJoinRequest(response.request?.status === "PENDING" ? response.request : null);
    } else {
      setJoinRequest(null);
    }
  }

  async function loadDetail() {
    const [detail, identity] = await Promise.all([
      api.communities.publicDetail(communityId),
      api.identity.meOptional(),
    ]);
    await applyDetail(detail, identity);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([api.communities.publicDetail(communityId), api.identity.meOptional()])
      .then(async ([detail, identity]) => {
        if (!active) return;
        setCommunity(detail);
        setMe(identity);
        const currentMembership =
          identity?.communities.find((item) => item.id === communityId) ?? null;
        if (currentMembership) {
          const rows = await api.communities.members(communityId);
          if (!active) return;
          setMembers(rows);
          setJoinRequest(null);
        } else {
          setMembers([]);
          if (identity) {
            const response = await api.communities.myJoinRequest(communityId);
            if (active)
              setJoinRequest(response.request?.status === "PENDING" ? response.request : null);
          } else {
            setJoinRequest(null);
          }
        }
      })
      .catch((reason) => {
        if (active) setError(report(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, communityId]);

  async function perform(label: string, action: () => Promise<unknown>) {
    setBusy(label);
    setError("");
    try {
      await action();
      await loadDetail();
    } catch (reason) {
      setError(protectedError(reason, "Could not update HOOMA membership"));
    } finally {
      setBusy("");
    }
  }

  if (loading)
    return (
      <div className="page hooma-detail-page">
        <div className="hooma-lane--content">
          <div className="state-card">{t("loadingHooma")}</div>
        </div>
      </div>
    );
  if (error && !community)
    return (
      <div className="page hooma-detail-page">
        <div className="hooma-lane--content">
          <div className="error-box">{language === "en" ? error : t("loadCommunityError")}</div>
        </div>
      </div>
    );
  if (!community)
    return (
      <div className="page hooma-detail-page">
        <div className="hooma-lane--content">
          <div className="error-box">{t("hoomaNotFound")}</div>
        </div>
      </div>
    );

  const membership = me?.communities.find((item) => item.id === community.id) ?? null;
  const signInHref = authenticationHref(`/hooma/${community.id}`);
  const canManage = membership?.role === "FOUNDER" || membership?.role === "COACH";

  return (
    <div className="page hooma-detail-page">
      <div className="hooma-lane--media">
        <CommunityMediaSurface
          as="section"
          className="hooma-hq-hero"
          bannerUrl={community.bannerUrl}
          gradient="linear-gradient(180deg, rgba(4,5,5,.08), rgba(4,5,5,.92))"
        >
          <CommunityLogo
            className="hooma-hq-logo"
            logoUrl={community.logoUrl}
            name={community.name}
            alt={t("communityLogo", { name: community.name })}
          />
          <div className="hooma-hq-copy">
            <span className="eyebrow">
              {community.houma || community.city || t("neighborhoodHooma")}
            </span>
            <h1>{community.name}</h1>
            <p>{community.description || t("aboutCommunity")}</p>
            <div className="hooma-hq-meta">
              <span>{t("membersCount", { count: community._count.memberships })}</span>
              <span>{t("teamsCount", { count: community._count.teams })}</span>
              <CommunityVisibilityIndicator visibility={community.visibility} />
              {membership ? (
                <span className="hooma-role-chip">{roleLabel(t, membership.role)}</span>
              ) : null}
            </div>
            <div className="hooma-hq-actions">
              {!me && signInHref ? (
                <a className="button" href={signInHref}>
                  {community.visibility === "PRIVATE" ? t("signInToRequest") : t("signInToJoin")}
                </a>
              ) : null}
              {me && !membership && !joinRequest ? (
                <button
                  className="button"
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void perform("join", () => api.communities.join(community.id))}
                >
                  {busy === "join"
                    ? community.visibility === "PRIVATE"
                      ? t("requesting")
                      : t("joining")
                    : community.visibility === "PRIVATE"
                      ? t("requestToJoin")
                      : t("joinHooma")}
                </button>
              ) : null}
              {me && !membership && joinRequest ? (
                <div className="hooma-pending-membership">
                  <span>{t("membershipPending")}</span>
                  <button
                    className="button secondary"
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void perform("cancel-request", () =>
                        api.communities.cancelJoinRequest(community.id),
                      )
                    }
                  >
                    {busy === "cancel-request" ? t("cancelling") : t("cancelMembershipRequest")}
                  </button>
                </div>
              ) : null}
              {membership && membership.role !== "FOUNDER" ? (
                <button
                  className="button secondary"
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void perform("leave", () => api.communities.leave(community.id))}
                >
                  {busy === "leave" ? t("leaving") : t("leaveHooma")}
                </button>
              ) : null}
            </div>
          </div>
        </CommunityMediaSurface>
      </div>

      {error ? (
        <div className="hooma-lane--content">
          <div className="error-box">{language === "en" ? error : t("membershipError")}</div>
        </div>
      ) : null}

      {membership ? (
        <>
          <GroupPlayMatchLinks key={community.id} kind="HOOMA" targetId={community.id} />
          <PitchGroupBookingCards targetType="COMMUNITY" targetId={community.id} />
        </>
      ) : null}

      {membership ? (
        <div className="hooma-lane--content">
          <CommunityHoomaNowSection communityId={community.id} />
        </div>
      ) : (
        <div className="hooma-lane--content">
          <section
            className="hooma-now hooma-now--community is-locked"
            aria-labelledby="community-hooma-now-title"
          >
            <header className="hooma-now__header">
              <div>
                <p className="hooma-now__eyebrow">{t("membersLive")}</p>
                <h2 id="community-hooma-now-title" className="hooma-now__title">
                  HOOMA NOW
                </h2>
                <p className="hooma-now__intro">{t("membersLiveHint")}</p>
              </div>
              <span className="hooma-now__live" aria-label={t("membersLiveLocked")}>
                <span aria-hidden="true" />
                {t("membersUpper")}
              </span>
            </header>
            <p className="hooma-now__state">{t("privateRides")}</p>
          </section>
        </div>
      )}

      <div className="hooma-lane--content">
        <section className="hooma-hq-grid">
          <article className="panel hooma-hq-module">
            <span className="eyebrow">{t("communityUpper")}</span>
            <h2>{t("neighborhoodHq")}</h2>
            <p>{t("neighborhoodHqHint")}</p>
            <div className="hooma-module-links">
              <a href="/teams">Teams</a>
              <a href="/play">{t("playNearby")}</a>
            </div>
          </article>
          {membership ? (
            <HoomaWhistleBoard communityId={community.id} />
          ) : (
            <article className="panel hooma-hq-module whistle-module is-locked">
              <span className="eyebrow">{t("privateUpper")}</span>
              <h2>Whistle Board</h2>
              <p>{t("privateBoardHint")}</p>
              <span className="whistle-status">{t("membersOnly")}</span>
            </article>
          )}
        </section>
      </div>

      {membership ? (
        <div className="hooma-lane--content">
          <section className="panel hooma-member-directory">
            <div className="hooma-section-heading">
              <div>
                <span className="eyebrow">{t("membersUpper")}</span>
                <h2>{t("peopleInHooma")}</h2>
              </div>
              <span className="muted">{t("privateToMembers")}</span>
            </div>
            <div className="hooma-member-list">
              {members.map((member) => {
                const name =
                  member.presentation?.displayName ||
                  member.presentation?.username ||
                  t("communityMember");
                const canRemove =
                  canManage &&
                  member.role !== "FOUNDER" &&
                  member.userId !== me?.id &&
                  (membership.role === "FOUNDER" || member.role === "MEMBER");
                return (
                  <article className="hooma-member-row" key={member.userId}>
                    <div className="hooma-member-identity">
                      {member.presentation?.photoUrl ? (
                        <img
                          src={
                            resolveCanonicalUserPhotoUrl(
                              member.presentation.photoUrl,
                              transport.baseUrl,
                            ) ?? undefined
                          }
                          alt=""
                        />
                      ) : (
                        <span className="hooma-member-avatar">{initials(name)}</span>
                      )}
                      <div>
                        <strong>{name}</strong>
                        {member.presentation?.username ? (
                          <small>@{member.presentation.username}</small>
                        ) : null}
                      </div>
                    </div>
                    <div className="hooma-member-controls">
                      <span className="hooma-role-chip">{roleLabel(t, member.role)}</span>
                      {membership.role === "FOUNDER" && member.role === "MEMBER" ? (
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            void perform(`coach-${member.userId}`, () =>
                              api.communities.appointCoach(community.id, member.userId),
                            )
                          }
                        >
                          {t("makeCoach")}
                        </button>
                      ) : null}
                      {membership.role === "FOUNDER" && member.role === "COACH" ? (
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            void perform(`member-${member.userId}`, () =>
                              api.communities.revokeCoach(community.id, member.userId),
                            )
                          }
                        >
                          {t("makeMember")}
                        </button>
                      ) : null}
                      {canRemove ? (
                        <button
                          className="danger"
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            void perform(`remove-${member.userId}`, () =>
                              api.communities.removeMember(community.id, member.userId),
                            )
                          }
                        >
                          {t("removeMember")}
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}

      {membership?.role === "FOUNDER" ? (
        <div className="hooma-lane--content">
          <HoomaMembershipRequests communityId={community.id} onChanged={loadDetail} />
        </div>
      ) : null}

      {canManage ? (
        <div className="hooma-lane--content">
          <section className="panel hooma-hq-manage">
            <span className="eyebrow">{t("communityOffice")}</span>
            <h2>{membership?.role === "FOUNDER" ? t("founderControls") : t("coachControls")}</h2>
            <p className="muted">{t("membershipAuthority")}</p>
          </section>
        </div>
      ) : null}
    </div>
  );
}
