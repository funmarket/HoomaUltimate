import { useEffect, useState } from "react";
import type { MatchRefereeCandidate, OfficiatingState } from "@hooma/contracts/officiating";
import type { RefereeDirectoryPage } from "@hooma/contracts/profile";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { UserAvatar } from "@hooma/ui/media";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { RefereeBoardApi } from "./api";
import { MatchRefereeCandidates } from "./MatchRefereeCandidates";
import { refereeAppointmentCopy } from "./referee-appointment-copy";
import { RefereeUserSearch, type SearchRefereeUsers } from "./RefereeUserSearch";
import "../forms/hooma-form.css";
import "./referee-appointment.css";

type DirectoryApi = Pick<RefereeBoardApi, "refereeDirectory">;

/** The organizer's referee card. The owning Board panel supplies every command. */
export function RefereeAppointment({
  api,
  search,
  initialUsername,
  candidates,
  assignment,
  beforeKickoff,
  enabled,
  canActivate,
  busy,
  onToggleBoard,
  onRemove,
  onOfficiateMyself,
  onInvite,
}: {
  readonly api: DirectoryApi;
  readonly search?: SearchRefereeUsers | undefined;
  readonly initialUsername?: string | undefined;
  readonly candidates?: readonly MatchRefereeCandidate[] | undefined;
  readonly assignment: OfficiatingState["assignment"];
  readonly beforeKickoff: boolean;
  readonly enabled: boolean;
  readonly canActivate: boolean;
  readonly busy: boolean;
  readonly onToggleBoard: () => unknown;
  readonly onRemove: () => unknown;
  readonly onOfficiateMyself: () => unknown;
  readonly onInvite: (username: string) => unknown;
}) {
  const { language } = useHoomaTranslation();
  const copy = refereeAppointmentCopy(language);
  // Tracked mode is offered only where official confirmation is enabled; a Board already on can always be managed.
  const canManage = beforeKickoff && (enabled || canActivate);
  const picker = (
    <RefereePicker
      api={api}
      search={search}
      initialUsername={initialUsername}
      candidates={candidates}
      busy={busy}
      onInvite={onInvite}
    />
  );
  return (
    <section
      className="referee-appointment"
      aria-label={copy.region}
      dir={language === "ar" ? "rtl" : undefined}
    >
      <h2>{beforeKickoff && !assignment ? copy.assign : copy.assigned}</h2>
      {assignment ? (
        <div className="referee-appointment__official">
          <span className="referee-appointment__face">
            <UserAvatar src={null} displayName={assignment.officialName ?? copy.official} />
          </span>
          <strong dir="auto">{assignment.officialName ?? copy.official}</strong>
          <span className="referee-appointment__status" data-status={assignment.status}>
            {assignment.status === "ACTIVE" ? copy.ACTIVE : copy.PENDING}
          </span>
        </div>
      ) : (
        <p className="referee-appointment__note">
          {beforeKickoff && !canManage ? copy.unavailable : copy.nobody}
        </p>
      )}
      {canManage && !enabled ? (
        <button
          type="button"
          className="hooma-touch-action hooma-touch-action--primary"
          disabled={busy}
          onClick={onToggleBoard}
        >
          {copy.assign}
        </button>
      ) : null}
      {canManage && enabled ? (
        <>
          {assignment ? (
            <details
              key={assignment.id}
              className="referee-appointment__change"
              open={initialUsername ? true : undefined}
            >
              <summary>{copy.change}</summary>
              {picker}
            </details>
          ) : (
            <>
              {picker}
              <button
                type="button"
                className="referee-board-panel__action"
                disabled={busy}
                onClick={onOfficiateMyself}
              >
                {copy.myself}
              </button>
            </>
          )}
          <div className="referee-appointment__quiet">
            {assignment ? (
              <button
                type="button"
                className="hooma-touch-action hooma-touch-action--danger"
                disabled={busy}
                onClick={onRemove}
              >
                {copy.remove}
              </button>
            ) : null}
            <button
              type="button"
              className="hooma-touch-action"
              disabled={busy}
              onClick={onToggleBoard}
            >
              {copy.off}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** The invited referee's own answer. */
export function RefereeInvitationResponse({
  busy,
  onAccept,
  onDecline,
}: {
  readonly busy: boolean;
  readonly onAccept: () => unknown;
  readonly onDecline: () => unknown;
}) {
  const { language } = useHoomaTranslation();
  const copy = refereeAppointmentCopy(language);
  return (
    <section
      className="referee-appointment"
      aria-label={copy.region}
      dir={language === "ar" ? "rtl" : undefined}
    >
      <h2>{copy.invitedTitle}</h2>
      <p className="referee-appointment__note">{copy.invited}</p>
      <div className="referee-appointment__answer">
        <button
          type="button"
          className="hooma-touch-action hooma-touch-action--primary"
          disabled={busy}
          onClick={onAccept}
        >
          {copy.accept}
        </button>
        <button
          type="button"
          className="hooma-touch-action hooma-touch-action--danger"
          disabled={busy}
          onClick={onDecline}
        >
          {copy.decline}
        </button>
      </div>
    </section>
  );
}

/** Lists opted-in officials while allowing an organizer to enter any HOOMA username. */
function RefereePicker({
  api,
  candidates,
  search,
  initialUsername,
  busy,
  onInvite,
}: {
  api: DirectoryApi;
  candidates?: readonly MatchRefereeCandidate[] | undefined;
  search?: SearchRefereeUsers | undefined;
  initialUsername?: string | undefined;
  busy: boolean;
  onInvite: (username: string) => unknown;
}) {
  const { language } = useHoomaTranslation();
  const copy = refereeAppointmentCopy(language);
  const { transport } = useHoomaFrontend();
  const [page, setPage] = useState<RefereeDirectoryPage>({
    items: [],
    nextCursor: null,
  });
  const [cursor, setCursor] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [username, setUsername] = useState(initialUsername ?? "");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void api.refereeDirectory(cursor, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        setPage((current) => ({
          ...response,
          items: cursor
            ? [
                ...new Map(
                  [...current.items, ...response.items].map((item) => [item.username, item]),
                ).values(),
              ]
            : response.items,
        }));
        setLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [api, cursor, attempt]);

  return (
    <form
      className="referee-appointment__form"
      onSubmit={(event) => {
        event.preventDefault();
        if (username && !busy) void onInvite(username);
      }}
    >
      {page.items.length ? (
        <div role="group" aria-label={copy.listed} className="referee-appointment__listed">
          <span aria-hidden="true">{copy.listed}</span>
          <ul>
            {page.items.map((item) => (
              <li key={item.username}>
                <button
                  type="button"
                  aria-pressed={item.username === username}
                  disabled={busy}
                  onClick={() => setUsername(item.username)}
                >
                  <span className="referee-appointment__face">
                    <UserAvatar
                      src={resolveCanonicalUserPhotoUrl(item.photoUrl, transport.baseUrl)}
                      displayName={item.displayName}
                    />
                  </span>
                  <span className="referee-appointment__name">
                    <strong dir="auto">{item.displayName}</strong>
                    <bdi dir="ltr">@{item.username}</bdi>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {loading ? (
        <p role="status" className="referee-appointment__note">
          {copy.loading}
        </p>
      ) : null}
      {failed ? (
        <button
          type="button"
          className="hooma-touch-action"
          onClick={() => setAttempt((value) => value + 1)}
        >
          {copy.retry}
        </button>
      ) : null}
      {!loading && !failed && page.items.length === 0 ? (
        <p className="referee-appointment__note">{copy.noneListed}</p>
      ) : null}
      {!loading && !failed && page.nextCursor ? (
        <button
          type="button"
          className="hooma-touch-action"
          onClick={() => setCursor(page.nextCursor ?? undefined)}
        >
          {copy.more}
        </button>
      ) : null}
      <MatchRefereeCandidates
        candidates={candidates}
        username={username}
        onChange={setUsername}
        disabled={busy}
      />
      {search ? (
        <RefereeUserSearch
          search={search}
          selectedUsername={username}
          onSelect={setUsername}
          disabled={busy}
        />
      ) : null}
      <label className="hooma-touch-field">
        <span>{copy.username}</span>
        <input
          list="referee-board-directory"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="off"
          maxLength={65}
          placeholder={copy.usernameHint}
          disabled={busy}
        />
      </label>
      <datalist id="referee-board-directory">
        {page.items.map((item) => (
          <option key={item.username} value={item.username}>
            {item.displayName}
          </option>
        ))}
      </datalist>
      <button
        type="submit"
        className="hooma-touch-action hooma-touch-action--primary"
        disabled={busy || !username}
      >
        {copy.send}
      </button>
    </form>
  );
}
