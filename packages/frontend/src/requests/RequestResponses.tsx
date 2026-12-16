import { requestStatusLabel } from "./request-status-label";
import { useCommunityText } from "../communities/use-community-text";
import type { MeResponse } from "@hooma/contracts";
import type { HelpRequestResponse } from "@hooma/contracts/requests";
import { RequestProfileLink } from "./RequestRequester";

/**
 * One-shot coordination responses: compose, list, and the manager or responder
 * actions allowed by the current response status. Never a chat thread.
 */
export function RequestResponses({
  me,
  responses,
  manager,
  pendingAction,
  onAccept,
  onDecline,
  onWithdraw,
}: {
  readonly me: MeResponse;
  readonly responses: readonly HelpRequestResponse[];
  readonly manager: boolean;
  readonly pendingAction: string;
  readonly onAccept: (responseId: string) => void;
  readonly onDecline: (responseId: string) => void;
  readonly onWithdraw: (responseId: string) => void;
}) {
  const { t } = useCommunityText();
  if (responses.length === 0) return null;

  return (
    <section className="request-responses panel">
      <div className="request-responses__heading">
        <h2>{manager ? t("responses") : t("yourResponse")}</h2>
        {manager ? <span className="request-responses__count">{responses.length}</span> : null}
      </div>
      <p className="request-responses__privacy">
        {manager ? t("responseManagerPrivacy") : t("responseOwnPrivacy")}
      </p>
      <div className="request-responses__list">
        {responses.map((response) => {
          const own = response.responderUserId === me.id;
          return (
            <article className="request-response" key={response.id}>
              <div className="request-card__topline">
                <span className="request-response__author">
                  {response.responder ? (
                    <RequestProfileLink presentation={response.responder} />
                  ) : own ? null : (
                    <span>{t("playerResponse")}</span>
                  )}
                </span>
                <span className={`request-status request-status--${response.status.toLowerCase()}`}>
                  <span className="request-status__dot" aria-hidden="true" />
                  {requestStatusLabel(t, response.status)}
                </span>
              </div>
              <p>{response.message}</p>
              {manager && response.status === "PENDING" ? (
                <div className="request-action-row">
                  <button
                    type="button"
                    className="help-action hooma-outline-control hooma-action hooma-outline-control--primary"
                    disabled={Boolean(pendingAction)}
                    onClick={() => onAccept(response.id)}
                  >
                    {pendingAction === `accept:${response.id}` ? t("accepting") : t("accept")}
                  </button>
                  <button
                    type="button"
                    className="help-action hooma-outline-control hooma-action hooma-outline-control--quiet"
                    disabled={Boolean(pendingAction)}
                    onClick={() => onDecline(response.id)}
                  >
                    {pendingAction === `decline:${response.id}` ? t("declining") : t("decline")}
                  </button>
                </div>
              ) : null}
              {own && (response.status === "PENDING" || response.status === "ACCEPTED") ? (
                <div className="request-action-row">
                  <button
                    type="button"
                    className="help-action hooma-outline-control hooma-action hooma-outline-control--quiet"
                    disabled={Boolean(pendingAction)}
                    onClick={() => onWithdraw(response.id)}
                  >
                    {pendingAction === `withdraw:${response.id}`
                      ? t("withdrawing")
                      : t("withdrawResponse")}
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
