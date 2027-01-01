import { translate } from "@hooma/ui";
import { HoomaBackIcon } from "@hooma/ui/shell";
import { useAthletesText } from "./use-athletes-text";
import { CommunityNowBoard } from "../discovery/CommunityNowBoard";
import { useAthletesDetail } from "./useAthletesDetail";
import { useAthletesMembershipPages } from "./useAthletesMembershipPages";
import { sports, sportLabel } from "./sports";
import { AthletesCommunityForm } from "./AthletesCommunityForm";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { PublicAthletesSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { successNavigationState } from "../interaction-feedback";
import { AthletesWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { AthletesCalendar } from "./AthletesCalendar";
import { AthletesPhotoBoard } from "./AthletesPhotoBoard";
import { ActiveAthletesList } from "./ActiveAthletesList";
import { AthletesHubTabs, type AthletesHubDestination } from "./AthletesHubTabs";
import { AthletesHubTitle } from "./AthletesHubTitle";
import { AthleteDirectory } from "./directory/AthleteDirectory";
import type { MeResponse } from "@hooma/contracts";
import { PageBanner } from "../page-banner/PageBanner";

function report(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

function locationLabel(item: Pick<PublicAthletesSummary, "city" | "houma" | "slug">): string {
  return [item.city, item.houma].filter(Boolean).join(" · ") || `@${item.slug}`;
}

export function AthletesPage({
  me = null,
  onCreateCommunity,
  createCommunityDisabled = false,
  showVenues = false,
}: {
  readonly me?: MeResponse | null;
  readonly onCreateCommunity: () => void;
  readonly createCommunityDisabled?: boolean;
  readonly showVenues?: boolean;
}) {
  const { t, language } = useAthletesText();
  const { api } = useHoomaFrontend();
  const navigate = useNavigate();
  const [items, setItems] = useState<PublicAthletesSummary[]>([]);
  const [searchParams] = useSearchParams();
  const tab = searchParams.get("tab");
  const activeView: AthletesHubDestination = showVenues
    ? "venues"
    : tab === "communities"
      ? "communities"
      : "athletes";
  const [sport, setSport] = useState<AthletesSport | "ALL">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const pagePending = useRef(false);
  const load = useCallback(
    async (cursor?: string) => {
      if (cursor && pagePending.current) return;
      const version = generation.current;
      pagePending.current = true;
      if (cursor) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const response = await api.athletes.publicList({
          limit: 30,
          ...(sport === "ALL" ? {} : { sport }),
          ...(cursor ? { cursor } : {}),
        });
        if (version !== generation.current) return;
        setItems((previous) =>
          cursor
            ? [
                ...previous,
                ...response.items.filter(
                  (item) => !previous.some((existing) => existing.id === item.id),
                ),
              ]
            : response.items,
        );
        setNextCursor(response.nextCursor);
      } catch (reason) {
        if (version === generation.current) {
          const fallback = translate("athletes", "loadAthletesError");
          setError(report(reason, fallback) || fallback);
        }
      } finally {
        if (version === generation.current) {
          pagePending.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [api, sport],
  );
  useEffect(() => {
    generation.current += 1;
    pagePending.current = false;
    setItems([]);
    setNextCursor(null);
    // Load Squad discovery only when its tab is open.
    if (activeView === "communities") void load();
    return () => {
      generation.current += 1;
    };
  }, [load, activeView]);

  return (
    <div className="page athletes-page">
      <PageBanner placementId="ATHLETES_TOP" className="page-banner--athletes-hub" />

      <div className="hooma-lane--content">
        <AthletesHubTitle me={me} />
      </div>

      <div className="hooma-lane--nav">
        <AthletesHubTabs active={activeView} />
      </div>

      {activeView === "athletes" ? (
        <div className="hooma-lane--content">
          <AthleteDirectory />
        </div>
      ) : null}

      {activeView === "communities" ? (
        <div className="hooma-lane--content">
          <div className="athletes-actions athletes-hub-create">
            <button
              className="button athletes-action athletes-action--primary"
              type="button"
              onClick={onCreateCommunity}
              disabled={createCommunityDisabled}
            >
              <span className="athletes-action__icon" aria-hidden="true">
                +
              </span>
              {t("createCommunity")}
            </button>
          </div>
        </div>
      ) : null}

      {activeView === "communities" ? (
        <div className="hooma-lane--content">
          <section className="athletes-surface athletes-filter" aria-label={t("filterSport")}>
            <div className="athletes-section-heading">
              <span className="eyebrow">{t("sportEyebrow")}</span>
              <span className="athletes-section-heading__hint">{t("findPace")}</span>
            </div>
            <div className="athletes-sport-chips">
              <button
                className={sport === "ALL" ? "is-active" : ""}
                type="button"
                aria-pressed={sport === "ALL"}
                onClick={() => setSport("ALL")}
              >
                {t("all")}
              </button>
              {sports.map((option) => (
                <button
                  key={option.value}
                  className={sport === option.value ? "is-active" : ""}
                  type="button"
                  aria-pressed={sport === option.value}
                  onClick={() => setSport(option.value)}
                >
                  {language === "en" ? option.label : t(`sport${option.value}`)}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {activeView === "communities" && error ? (
        <div className="hooma-lane--content">
          <div className="error-box" role="alert">
            {error} <button onClick={() => void load(nextCursor ?? undefined)}>{t("retry")}</button>
          </div>
        </div>
      ) : null}
      {activeView === "communities" && loading ? (
        <div className="hooma-lane--content">
          <div className="state-card">{t("loadingCommunities")}</div>
        </div>
      ) : null}
      {activeView === "communities" && !loading && !items.length && !error ? (
        <div className="hooma-lane--content">
          <div className="state-card">{t("noCommunities")}</div>
        </div>
      ) : null}
      {activeView === "communities" && items.length ? (
        <div className="hooma-lane--content">
          <section className="athletes-grid" aria-label={t("athletesCommunities")}>
            {items.map((item) => (
              <button
                className="athletes-card"
                data-sport={item.sport}
                type="button"
                key={item.id}
                onClick={() => navigate(`/athletes/${item.id}`)}
              >
                <AthletesImage
                  src={item.bannerUrl}
                  fallbackSrc={
                    item.bannerMediaPath ? api.athletes.identityMediaUrl(item.id, "banner") : null
                  }
                  className="athletes-banner"
                  alt={t("bannerAlt", { name: item.name })}
                />
                <AthletesImage
                  src={
                    item.logoMediaPath
                      ? api.athletes.identityMediaUrl(item.id, "logo")
                      : item.logoUrl
                  }
                  className="athletes-logo"
                  alt={t("logoAlt", { name: item.name })}
                />
                <span className="athletes-card__motif" aria-hidden="true" />
                <span className="athletes-sport">
                  {language === "en" ? sportLabel(item.sport) : t(`sport${item.sport}`)}
                </span>
                <h2>{item.name}</h2>
                <p>{item.description || t("trainNearby")}</p>
                <div className="athletes-card__footer">
                  <small>{locationLabel(item)}</small>
                  <span>
                    {item.visibility === "PRIVATE"
                      ? t("approvalRequired")
                      : item.joinPolicy === "OPEN"
                        ? t("openToJoin")
                        : t("requestToJoin")}{" "}
                    · {t("memberCount", { count: item.memberCount })}
                  </span>
                </div>
              </button>
            ))}
          </section>
        </div>
      ) : null}
      {activeView === "communities" && nextCursor ? (
        <div className="hooma-lane--content">
          <button
            className="button athletes-action athletes-action--secondary"
            disabled={loadingMore}
            onClick={() => void load(nextCursor)}
          >
            {loadingMore ? t("loading") : t("loadCommunities")}
          </button>
        </div>
      ) : null}

      {activeView === "venues" ? (
        <div className="hooma-lane--content">
          <section
            className="athletes-surface athletes-section"
            aria-labelledby="athletes-venues-title"
          >
            <h2 id="athletes-venues-title">{t("venuesAndClasses")}</h2>
            <p>{t("venuesAndClassesUnavailable")}</p>
          </section>
        </div>
      ) : null}
    </div>
  );
}

export function CreateAthletesPage() {
  const { t } = useAthletesText();
  const navigate = useNavigate();
  return (
    <AthletesCommunityForm
      onSaved={(id) =>
        navigate(`/athletes/${id}`, {
          replace: true,
          state: successNavigationState(t("communityCreated")),
        })
      }
      onCancel={() => navigate("/athletes?tab=communities")}
    />
  );
}

export function AthletesDetailPage({
  athletesCommunityId,
}: {
  readonly athletesCommunityId: string;
}) {
  return (
    <AthletesDetailContent key={athletesCommunityId} athletesCommunityId={athletesCommunityId} />
  );
}

function AthletesDetailContent({
  athletesCommunityId: id,
}: {
  readonly athletesCommunityId: string;
}) {
  const { t, language } = useAthletesText();
  const { api } = useHoomaFrontend();
  const navigate = useNavigate();
  const state = useAthletesDetail(id);
  const { detail, error, notice, loading, busy, reload, refreshDetail, act } = state;
  const [username, setUsername] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [calendarVersion, setCalendarVersion] = useState(0);
  const founder = detail?.viewerRole === "FOUNDER";
  const canManage = founder || detail?.viewerRole === "MODERATOR";
  const membership = useAthletesMembershipPages(id, Boolean(detail?.viewerRole), canManage);
  const {
    members,
    requests,
    membersNextCursor,
    requestsNextCursor,
    membersError,
    requestsError,
    loadingMoreMembers,
    loadingMoreRequests,
    refreshMembers,
    refreshRequests,
    refreshMembership,
    loadMoreMembers,
    loadMoreRequests,
  } = membership;
  const refreshMembershipAfterAction = () => {
    void refreshMembership();
  };
  const refreshDetailAndMembershipAfterAction = async () => {
    await Promise.all([refreshDetail(), refreshMembership()]);
  };

  if (loading)
    return (
      <div className="page athletes-page">
        <div className="hooma-lane--content">
          <div className="state-card" role="status">
            {t("loadingCommunity")}
          </div>
        </div>
      </div>
    );
  if (!detail)
    return (
      <div className="page athletes-page">
        <div className="hooma-lane--content">
          <div className="error-box" role="alert">
            {error || t("communityUnavailable")}
          </div>
        </div>
        <div className="hooma-lane--content">
          <button className="button" onClick={() => void reload()}>
            {t("retry")}
          </button>
        </div>
      </div>
    );
  if (editing && founder)
    return (
      <AthletesCommunityForm
        community={detail}
        onSaved={() => {
          setEditing(false);
          void reload();
        }}
        onCancel={() => setEditing(false)}
      />
    );

  return (
    <div className="page athletes-page athletes-detail-page" data-sport={detail.sport}>
      <div className="hooma-lane--content">
        <button
          type="button"
          className="hooma-back-link"
          onClick={() => navigate("/athletes?tab=communities")}
        >
          <HoomaBackIcon />
          {t("backAthletes")}
        </button>
      </div>
      <div className="hooma-lane--media">
        <section
          className="athletes-surface athletes-hero athletes-hero--detail"
          data-sport={detail.sport}
        >
          <AthletesImage
            src={detail.bannerUrl}
            fallbackSrc={
              detail.bannerMediaPath ? api.athletes.identityMediaUrl(id, "banner") : null
            }
            className="athletes-banner"
            alt={t("bannerAlt", { name: detail.name })}
          />
          <div className="athletes-hero__content">
            <AthletesImage
              src={
                detail.logoMediaPath ? api.athletes.identityMediaUrl(id, "logo") : detail.logoUrl
              }
              className="athletes-logo"
              alt={t("logoAlt", { name: detail.name })}
            />
            <span className="eyebrow">
              {language === "en" ? sportLabel(detail.sport) : t(`sport${detail.sport}`)}
            </span>
            <h1>{detail.name}</h1>
            <p>{detail.description || t("trainHere")}</p>
            <div className="athletes-hero__meta">
              <span>{locationLabel(detail)}</span>
              <span>{t("athleteCount", { count: detail.memberCount })}</span>
            </div>
          </div>
        </section>
      </div>
      {detail.viewerRole ? (
        <div className="hooma-lane--content">
          <CommunityNowBoard
            group={{ kind: "ATHLETES", targetId: id }}
            isMember
            onCalendarPromoted={() => setCalendarVersion((value) => value + 1)}
          />
        </div>
      ) : null}
      {notice ? (
        <div className="hooma-lane--content">
          <div className="success-box" role="status">
            {notice}
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="hooma-lane--content">
          <div className="error-box" role="alert">
            {error}
          </div>
        </div>
      ) : null}
      <div className="hooma-lane--content">
        <section className="athletes-surface athletes-join-panel">
          <div className="athletes-join-panel__status">
            <span>{detail.visibility === "PRIVATE" ? t("private") : t("public")}</span>
            <span>{detail.joinPolicy === "OPEN" ? t("openJoin") : t("approvalRequired")}</span>
          </div>
          {detail.viewerRole ? (
            <strong className="athletes-role">{t(`role${detail.viewerRole}`)}</strong>
          ) : detail.viewerJoinRequestStatus === "PENDING" ? (
            <>
              <span role="status">{t("pendingJoin")}</span>
              <button
                type="button"
                className="button secondary athletes-action athletes-action--secondary"
                disabled={busy}
                onClick={() =>
                  void act(() => api.athletes.cancelJoinRequest(id), t("joinCancelled"))
                }
              >
                {t("cancelRequest")}
              </button>
            </>
          ) : (
            <button
              className="button athletes-action athletes-action--primary"
              disabled={busy}
              onClick={() =>
                void act(
                  () => api.athletes.join(id),
                  detail.joinPolicy === "OPEN" ? t("joined") : t("joinSent"),
                )
              }
            >
              {detail.joinPolicy === "OPEN" ? t("join") : t("requestToJoin")}
            </button>
          )}
        </section>
      </div>
      {founder ? (
        <div className="hooma-lane--content">
          <section className="athletes-surface athletes-section">
            <h2>{t("communitySettings")}</h2>
            <div className="athletes-actions">
              <button
                className="button athletes-action athletes-action--secondary"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                {t("editCommunity")}
              </button>
              <button
                className="athletes-mini-action athletes-mini-action--decline"
                disabled={busy}
                onClick={() => setConfirmArchive(true)}
              >
                {t("archiveCommunity")}
              </button>
            </div>
            {confirmArchive ? (
              <div role="group" aria-label={t("confirmArchive")}>
                <p>{t("archiveConfirm", { name: detail.name })}</p>
                <button
                  className="athletes-mini-action athletes-mini-action--decline"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      () => api.athletes.archive(id),
                      t("communityArchived"),
                      () => navigate("/athletes?tab=communities", { replace: true }),
                    )
                  }
                >
                  {t("confirmArchive")}
                </button>{" "}
                <button
                  className="athletes-mini-action"
                  disabled={busy}
                  onClick={() => setConfirmArchive(false)}
                >
                  {t("keepCommunity")}
                </button>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
      {detail.viewerRole ? (
        <>
          <div className="hooma-lane--content">
            <AthletesCalendar key={calendarVersion} athletesCommunityId={id} founder={founder} />
          </div>
          <div className="hooma-lane--content">
            <AthletesPhotoBoard
              athletesCommunityId={id}
              communityStatus={detail.status}
              viewerRole={detail.viewerRole}
            />
          </div>
          <div className="hooma-lane--content">
            <AthletesWhistleBoard athletesCommunityId={id} />
          </div>
          <div className="hooma-lane--content">
            <section className="athletes-surface athletes-section">
              <h2>{t("activeAthletes")}</h2>
              {membersError ? (
                <div role="alert" className="error-box">
                  {membersError}{" "}
                  <button onClick={() => void refreshMembers()}>{t("retryMembers")}</button>
                </div>
              ) : (
                <>
                  <ActiveAthletesList
                    members={members}
                    founder={founder}
                    canManage={canManage}
                    busy={busy}
                    onToggleRole={(member) =>
                      void act(
                        () =>
                          api.athletes.setMemberRole(
                            id,
                            member.userId,
                            member.role === "MODERATOR" ? "MEMBER" : "MODERATOR",
                          ),
                        t("memberRoleUpdated"),
                        refreshMembershipAfterAction,
                      )
                    }
                    onRemove={(member) =>
                      void act(
                        () => api.athletes.removeMember(id, member.userId),
                        t("memberRemoved"),
                        refreshDetailAndMembershipAfterAction,
                      )
                    }
                  />
                  {membersNextCursor ? (
                    <button
                      className="button athletes-action athletes-action--secondary"
                      disabled={loadingMoreMembers}
                      onClick={() => void loadMoreMembers()}
                    >
                      {loadingMoreMembers ? t("loading") : t("loadAthletes")}
                    </button>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </>
      ) : null}
      {canManage ? (
        <div className="hooma-lane--content">
          <section className="athletes-surface athletes-section athletes-manage-section">
            <div className="athletes-section-heading athletes-manage-heading">
              <div>
                <span className="eyebrow">{t("membership")}</span>
                <h2>{t("joinRequests")}</h2>
              </div>
              <span
                className="athletes-section-count"
                aria-label={t(requests.length === 1 ? "pendingCountOne" : "pendingCountMany", {
                  count: requests.length,
                })}
              >
                {requests.length}
              </span>
            </div>
            {requestsError ? (
              <div className="error-box" role="alert">
                {requestsError}{" "}
                <button onClick={() => void refreshRequests()}>{t("retryRequests")}</button>
              </div>
            ) : requests.length ? (
              <>
                <div className="athletes-member-list athletes-request-list">
                  {requests.map((request) => (
                    <div className="athletes-member-row athletes-request-row" key={request.id}>
                      <span>
                        {request.requester.presentation?.displayName ?? "Member"}
                        {request.requester.presentation ? (
                          <small>@{request.requester.presentation.username}</small>
                        ) : null}
                      </span>
                      <span className="athletes-request-actions">
                        <button
                          className="athletes-mini-action athletes-mini-action--approve"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () => api.athletes.approveJoinRequest(id, request.userId),
                              t("joinApproved"),
                              refreshDetailAndMembershipAfterAction,
                            )
                          }
                        >
                          {t("approve")}
                        </button>
                        <button
                          className="athletes-mini-action athletes-mini-action--decline"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () => api.athletes.declineJoinRequest(id, request.userId),
                              t("joinDeclined"),
                              refreshMembershipAfterAction,
                            )
                          }
                        >
                          {t("decline")}
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
                {requestsNextCursor ? (
                  <button
                    className="button athletes-action athletes-action--secondary"
                    disabled={loadingMoreRequests}
                    onClick={() => void loadMoreRequests()}
                  >
                    {loadingMoreRequests ? t("loading") : t("loadRequests")}
                  </button>
                ) : null}
              </>
            ) : (
              <p className="muted">{t("noPending")}</p>
            )}
            <details className="athletes-direct-add">
              <summary>{t("addMemberDirect")}</summary>
              <div className="athletes-direct-add__body">
                <p className="muted">{t("addUserByName")}</p>
                <form
                  className="athletes-inline-form athletes-direct-add__form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void act(
                      async () => {
                        await api.athletes.addMember(id, username);
                        setUsername("");
                      },
                      t("memberAdded"),
                      refreshDetailAndMembershipAfterAction,
                    );
                  }}
                >
                  <label className="athletes-direct-add__field">
                    <span>{t("hoomaUsername")}</span>
                    <input
                      value={username}
                      onChange={(event) => setUsername(event.currentTarget.value)}
                      placeholder="username"
                      autoComplete="off"
                      required
                      maxLength={50}
                      disabled={busy}
                    />
                  </label>
                  <button
                    className="button athletes-action athletes-action--secondary"
                    type="submit"
                    disabled={busy}
                  >
                    {t("addMember")}
                  </button>
                </form>
              </div>
            </details>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function AthletesImage({
  src,
  fallbackSrc = null,
  alt,
  className,
}: {
  readonly src: string | null;
  readonly fallbackSrc?: string | null;
  readonly alt: string;
  readonly className: string;
}) {
  const [failedSources, setFailedSources] = useState<readonly string[]>([]);
  const sources = [src, fallbackSrc].filter((candidate): candidate is string => Boolean(candidate));
  const activeSrc = sources.find((candidate) => !failedSources.includes(candidate));
  if (!activeSrc) return null;
  const image = (
    <img
      src={activeSrc}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailedSources((previous) => [...previous, activeSrc])}
    />
  );
  return className === "athletes-banner" ? (
    <span className="athletes-banner-frame">{image}</span>
  ) : (
    image
  );
}
