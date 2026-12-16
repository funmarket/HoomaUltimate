import { requestStatusLabel } from "./request-status-label";
import { useCommunityText, type CommunityTranslator } from "../communities/use-community-text";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { HelpRequest, HelpRequestResponse } from "@hooma/contracts/requests";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { HoomaApiError } from "../http";
import { ChevronRightIcon } from "../help/HelpIcons";
import { createRequestsApi } from "./api";
import { RequestRequester } from "./RequestRequester";
import { RequestResponses } from "./RequestResponses";

type RequestActionErrorKey =
  | "sendResponseError"
  | "acceptResponseError"
  | "declineResponseError"
  | "withdrawResponseError"
  | "fulfillRequestError"
  | "cancelRequestError"
  | "refreshResponseError";

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatDate(value: string, locale?: string): string {
  return new Date(value).toLocaleDateString(locale);
}

function terminalMessage(t: CommunityTranslator, status: HelpRequest["status"]): string | null {
  if (status === "FULFILLED") return t("fulfilledTerminal");
  if (status === "CANCELLED") return t("cancelledTerminal");
  if (status === "EXPIRED") return t("expiredTerminal");
  return null;
}

/**
 * Presentation-only manager check: the backend remains the authority for
 * visibility, response privacy and every lifecycle transition.
 */
function canManage(me: MeResponse | null, item: HelpRequest | null): boolean {
  if (!me || !item) return false;
  if (item.publisherCommunityId) {
    return me.communities.some(
      (community) =>
        community.id === item.publisherCommunityId &&
        (community.role === "FOUNDER" || community.role === "COACH"),
    );
  }
  if (item.publisherTeamId) {
    return me.teams.some(
      (team) => team.id === item.publisherTeamId && team.responsibilities.includes("COACH"),
    );
  }
  if (item.publisherAthletesCommunityId) {
    return me.athletesCommunities.some(
      (community) =>
        community.id === item.publisherAthletesCommunityId &&
        (community.role === "FOUNDER" || community.role === "MODERATOR"),
    );
  }
  return item.createdByUserId === me.id;
}

export function RequestDetailPage({ requestId }: { readonly requestId: string }) {
  const identity = useIdentityScope();
  return (
    <RequestDetailPageContent
      key={identity === undefined ? "unscoped" : identity === null ? "guest" : `user:${identity}`}
      requestId={requestId}
    />
  );
}

function RequestDetailPageContent({ requestId }: { readonly requestId: string }) {
  const { t, language } = useCommunityText();
  const { api, transport, protectedError, authenticationHref } = useHoomaFrontend();
  const requestsApi = useMemo(() => createRequestsApi(transport), [transport]);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [item, setItem] = useState<HelpRequest | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [responses, setResponses] = useState<HelpRequestResponse[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState<{
    message: string;
    key: RequestActionErrorKey;
  } | null>(null);
  const [pendingAction, setPendingAction] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      setError("");
      setMediaError("");
      setImageUrl("");
      try {
        const current = await api.identity.meOptional();
        const detail = current
          ? await requestsApi.memberDetail(requestId)
          : await requestsApi.publicDetail(requestId);
        let deliveredImageUrl = "";
        if (detail.image) {
          try {
            const delivery = current
              ? await requestsApi.memberImageDelivery(requestId)
              : await requestsApi.publicImageDelivery(requestId);
            deliveredImageUrl = delivery.contentUrl;
          } catch (reason) {
            if (active) {
              setMediaError(protectedError(reason, "Unable to load Request image"));
            }
          }
        }
        let visible: HelpRequestResponse[] = [];
        if (current) {
          try {
            visible = (await requestsApi.responses(requestId)).items;
          } catch (reason) {
            if (!(reason instanceof HoomaApiError && reason.status === 404)) throw reason;
          }
        }
        if (active) {
          setMe(current);
          setItem(detail);
          setImageUrl(deliveredImageUrl);
          setResponses(visible);
        }
      } catch (reason) {
        if (active) setError(protectedError(reason, "Unable to load Request"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [api, protectedError, requestId, requestsApi]);

  async function refreshMemberState(): Promise<void> {
    const [detail, visible] = await Promise.all([
      requestsApi.memberDetail(requestId),
      requestsApi.responses(requestId),
    ]);
    setItem(detail);
    setResponses(visible.items);
  }

  async function reconcileConflict(
    reason: unknown,
    fallback: string,
    key: RequestActionErrorKey,
  ): Promise<void> {
    const originalError = protectedError(reason, fallback);
    setActionError({ message: originalError, key });
    if (!(reason instanceof HoomaApiError && reason.status === 409)) return;
    try {
      await refreshMemberState();
    } catch {
      // Preserve the original conflict. A failed readback must not hide its cause.
    }
  }

  const manager = canManage(me, item);
  const ownResponse = me
    ? responses.find((response) => response.responderUserId === me.id)
    : undefined;
  const mutable = item?.status === "OPEN" || item?.status === "IN_PROGRESS";
  const originalCreator = Boolean(me && item && item.createdByUserId === me.id);
  const canRespond = Boolean(me && item && mutable && !manager && !originalCreator && !ownResponse);

  async function submitResponse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim() || pendingAction) return;
    setPendingAction("respond");
    setActionError(null);
    try {
      const created = await requestsApi.respond(requestId, { message });
      setResponses((current) => [...current, created]);
      setMessage("");
    } catch (reason) {
      await reconcileConflict(reason, "Unable to send response", "sendResponseError");
    } finally {
      setPendingAction("");
    }
  }

  async function decide(responseId: string, decision: "accept" | "decline") {
    if (pendingAction) return;
    setPendingAction(`${decision}:${responseId}`);
    setActionError(null);
    try {
      const updated =
        decision === "accept"
          ? await requestsApi.acceptResponse(requestId, responseId)
          : await requestsApi.declineResponse(requestId, responseId);
      setResponses((current) =>
        current.map((response) => (response.id === responseId ? updated : response)),
      );
      if (decision === "accept") {
        try {
          await refreshMemberState();
        } catch (reason) {
          setActionError({
            message: protectedError(reason, "Response accepted, but unable to refresh Request"),
            key: "refreshResponseError",
          });
        }
      }
    } catch (reason) {
      await reconcileConflict(
        reason,
        `Unable to ${decision} response`,
        decision === "accept" ? "acceptResponseError" : "declineResponseError",
      );
    } finally {
      setPendingAction("");
    }
  }

  async function withdraw(responseId: string) {
    if (pendingAction) return;
    setPendingAction(`withdraw:${responseId}`);
    setActionError(null);
    try {
      const updated = await requestsApi.withdrawResponse(requestId, responseId);
      setResponses((current) =>
        current.map((response) => (response.id === responseId ? updated : response)),
      );
    } catch (reason) {
      await reconcileConflict(reason, "Unable to withdraw response", "withdrawResponseError");
    } finally {
      setPendingAction("");
    }
  }

  async function transition(next: "fulfill" | "cancel") {
    if (pendingAction) return;
    setPendingAction(next);
    setActionError(null);
    try {
      const updated =
        next === "fulfill"
          ? await requestsApi.fulfill(requestId)
          : await requestsApi.cancel(requestId);
      setItem(updated);
    } catch (reason) {
      await reconcileConflict(
        reason,
        `Unable to ${next} Request`,
        next === "fulfill" ? "fulfillRequestError" : "cancelRequestError",
      );
    } finally {
      setPendingAction("");
    }
  }

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingRequest")}</p>
      </div>
    );
  if (error || !item)
    return (
      <div className="hooma-lane--content">
        <p className="status request-error">
          {error ? (language === "en" ? error : t("loadRequestError")) : t("requestNotFound")}
        </p>
      </div>
    );

  const loginHref = authenticationHref(`/requests/${requestId}`);
  const terminal = terminalMessage(t, item.status);

  return (
    <div className="hooma-lane--content">
      <section className="page requests-page">
        <a className="request-back-link" href="/requests">
          <ChevronRightIcon className="request-back-link__icon" />
          <span>Requests</span>
        </a>

        <article className="request-detail panel">
          <header className="request-detail__header">
            <div className="request-card__topline">
              <span className="request-chip">
                {item.taxonomy?.need.label ?? titleCase(item.category)}
              </span>
              <span className={`request-status request-status--${item.status.toLowerCase()}`}>
                <span className="request-status__dot" aria-hidden="true" />
                {requestStatusLabel(t, item.status)}
              </span>
            </div>
            <RequestRequester requester={item.requester} />
          </header>

          {imageUrl ? (
            <img className="request-detail__image" src={imageUrl} alt={t("requestImage")} />
          ) : mediaError ? (
            <p className="request-media-feedback" role="status">
              {language === "en" ? mediaError : t("loadRequestImageError")}
            </p>
          ) : null}

          <div className="request-detail__copy">
            <h1>{item.title}</h1>
            <p>{item.description}</p>
          </div>

          <section className="request-detail__section" aria-labelledby="request-detail-facts">
            <h2 id="request-detail-facts">{t("requestDetails")}</h2>
            <dl className="request-detail__facts">
              {item.taxonomy ? (
                <>
                  <div>
                    <dt>{t("requestTypeHeading")}</dt>
                    <dd>{titleCase(item.taxonomy.requestType)}</dd>
                  </div>
                  {item.taxonomy.sportLabel ? (
                    <div>
                      <dt>{t("sport")}</dt>
                      <dd>{item.taxonomy.sportLabel}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>{t("category")}</dt>
                    <dd>{item.taxonomy.subcategory.label}</dd>
                  </div>
                  <div>
                    <dt>{t("specificNeedHeading")}</dt>
                    <dd>{item.taxonomy.need.label}</dd>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <dt>{t("category")}</dt>
                    <dd>{titleCase(item.category)}</dd>
                  </div>
                  {item.sport ? (
                    <div>
                      <dt>{t("sport")}</dt>
                      <dd>{titleCase(item.sport)}</dd>
                    </div>
                  ) : null}
                </>
              )}
              {item.customNeed ? (
                <div className="request-detail__fact-wide">
                  <dt>{t("customNeed")}</dt>
                  <dd>{item.customNeed}</dd>
                </div>
              ) : null}
              {item.houma ? (
                <div>
                  <dt>{t("houma")}</dt>
                  <dd>{item.houma}</dd>
                </div>
              ) : null}
              {item.city ? (
                <div>
                  <dt>{t("city")}</dt>
                  <dd>{item.city}</dd>
                </div>
              ) : null}
              {item.locationNote ? (
                <div className="request-detail__fact-wide">
                  <dt>{t("locationNote")}</dt>
                  <dd>{item.locationNote}</dd>
                </div>
              ) : null}
              {item.neededByAt ? (
                <div>
                  <dt>{t("neededBy")}</dt>
                  <dd>{formatDate(item.neededByAt, language === "en" ? undefined : language)}</dd>
                </div>
              ) : null}
              {item.expiresAt ? (
                <div>
                  <dt>{t("expires")}</dt>
                  <dd>{formatDate(item.expiresAt, language === "en" ? undefined : language)}</dd>
                </div>
              ) : null}
              {item.quantityNeeded ? (
                <div>
                  <dt>{t("quantity")}</dt>
                  <dd>{item.quantityNeeded}</dd>
                </div>
              ) : null}
              {item.sizeLabel ? (
                <div>
                  <dt>{t("size")}</dt>
                  <dd>{item.sizeLabel}</dd>
                </div>
              ) : null}
              {item.conditionPreference ? (
                <div>
                  <dt>{t("condition")}</dt>
                  <dd>{titleCase(item.conditionPreference)}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          {terminal ? (
            <p className="request-terminal-note" role="status">
              {terminal}
            </p>
          ) : null}

          {manager && mutable ? (
            <section className="request-detail__section request-detail__management">
              <div>
                <h2>{t("manageRequest")}</h2>
                <p>{t("manageRequestHint")}</p>
              </div>
              <div className="request-action-row">
                <button
                  type="button"
                  className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
                  disabled={Boolean(pendingAction)}
                  onClick={() => void transition("fulfill")}
                >
                  {pendingAction === "fulfill" ? t("markingFulfilled") : t("markFulfilled")}
                </button>
                <button
                  type="button"
                  className="help-action hooma-outline-control hooma-action hooma-outline-control--danger"
                  disabled={Boolean(pendingAction)}
                  data-light-action="danger"
                  onClick={() => void transition("cancel")}
                >
                  {pendingAction === "cancel" ? t("cancelling") : t("cancelRequest")}
                </button>
              </div>
            </section>
          ) : null}
        </article>

        {actionError ? (
          <p className="status request-error" role="alert">
            {language === "en" ? actionError.message : t(actionError.key)}
          </p>
        ) : null}

        {!me && mutable ? (
          <section className="request-response-panel panel">
            <h2>{t("canHelp")}</h2>
            <p className="muted">{t("signInRespondHint")}</p>
            {loginHref ? (
              <a
                className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
                href={loginHref}
              >
                {t("signInToRespond")}
              </a>
            ) : null}
          </section>
        ) : null}

        {canRespond ? (
          <form className="request-response-panel panel" onSubmit={submitResponse}>
            <h2>{t("respondPrivately")}</h2>
            <p className="muted">{t("responsePrivacy")}</p>
            <label className="request-field__label" htmlFor="request-response-message">
              {t("yourMessage")}
            </label>
            <textarea
              id="request-response-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <div className="request-action-row">
              <button
                className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
                type="submit"
                disabled={pendingAction === "respond"}
              >
                {pendingAction === "respond" ? t("sending") : t("sendResponse")}
              </button>
            </div>
          </form>
        ) : null}

        {me ? (
          <RequestResponses
            me={me}
            responses={responses}
            manager={manager}
            pendingAction={pendingAction}
            onAccept={(responseId) => void decide(responseId, "accept")}
            onDecline={(responseId) => void decide(responseId, "decline")}
            onWithdraw={(responseId) => void withdraw(responseId)}
          />
        ) : null}
      </section>
    </div>
  );
}
