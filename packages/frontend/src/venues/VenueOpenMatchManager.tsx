import { useCallback, useEffect, useState } from "react";
import type { VenueBooking, VenueOpenMatchGroupQuery } from "@hooma/contracts/venues";
import { useHoomaFrontend } from "../context";
import { useVenuesApi } from "./api";
import { useVenuesText } from "./use-venues-text";
import { VenueQuantityControl } from "./VenueQuantityControl";
import { VenueFeedback } from "./VenueFrame";
import { venueError, venueMoney } from "./venue-presentation";
import { openMatchHref } from "./VenueOpenMatches";
import { useVenueRead } from "./use-venue-read";

type Group = VenueOpenMatchGroupQuery & { name: string };
const groupKey = (group: VenueOpenMatchGroupQuery) => group.targetType + ":" + group.targetId;

function GroupShare({ bookingId }: { readonly bookingId: string }) {
  const { api: hoomaApi } = useHoomaFrontend();
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const [groups, setGroups] = useState<Group[]>([]);
  const [targets, setTargets] = useState<readonly VenueOpenMatchGroupQuery[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([hoomaApi.identity.me(), api.openMatchShares(bookingId)])
      .then(([me, shared]) => {
        if (!active) return;
        setGroups([
          ...me.communities.map((group) => ({
            targetType: "COMMUNITY" as const,
            targetId: group.id,
            name: group.name,
          })),
          ...me.athletesCommunities.map((group) => ({
            targetType: "ATHLETES" as const,
            targetId: group.id,
            name: group.name,
          })),
        ]);
        setTargets(shared.targets);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setLoading(false);
          setError(t("readError"));
        }
      });
    return () => {
      active = false;
    };
  }, [api, hoomaApi, bookingId]);
  async function toggle(group: Group) {
    if (busy) return;
    const key = groupKey(group);
    const shared = targets.some((target) => groupKey(target) === key);
    setBusy(key);
    setError("");
    try {
      const result = await api.shareOpenMatch(bookingId, {
        targetType: group.targetType,
        targetId: group.targetId,
        shared: !shared,
      });
      setTargets((previous) =>
        result.shared
          ? [...previous, { targetType: group.targetType, targetId: group.targetId }]
          : previous.filter((target) => groupKey(target) !== key),
      );
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="venues-fields">
      <VenueFeedback loading={loading} error={error} />
      {!loading && !groups.length && !error ? <p>{t("noShareCommunities")}</p> : null}
      {groups.map((group) => (
        <button
          type="button"
          key={groupKey(group)}
          className="hooma-touch-action"
          aria-pressed={targets.some((target) => groupKey(target) === groupKey(group))}
          disabled={!!busy}
          onClick={() => void toggle(group)}
        >
          {group.name}
        </button>
      ))}
    </div>
  );
}

/** Invites one HOOMA member, who gets a notification that opens this match. */
function MemberInvite({ bookingId }: { readonly bookingId: string }) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const [username, setUsername] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [invited, setInvited] = useState("");
  async function invite() {
    const name = username.trim().replace(/^@/, "");
    if (!name || pending) return;
    setPending(true);
    setError("");
    setInvited("");
    try {
      const result = await api.inviteToOpenMatch(bookingId, name);
      setInvited(result.invited.displayName);
      setUsername("");
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="venues-fields">
      <label className="venue-prototype-field">
        {t("inviteUsername")}
        <input
          value={username}
          maxLength={65}
          autoCapitalize="none"
          autoComplete="off"
          onChange={(event) => setUsername(event.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        className="hooma-touch-action"
        disabled={pending || !username.trim()}
        onClick={() => void invite()}
      >
        {t("sendInvite")}
      </button>
      <VenueFeedback error={error} />
      {invited ? <p role="status">{t("inviteSent", { name: invited })}</p> : null}
    </div>
  );
}

export function VenueOpenMatchManager({
  booking,
  onChanged,
}: {
  readonly booking: VenueBooking;
  readonly onChanged: (booking: VenueBooking) => void;
}) {
  const api = useVenuesApi();
  const { t, language } = useVenuesText();
  const [spots, setSpots] = useState(
    booking.openMatch?.spotLimit ?? Math.min(2, booking.quantity - 1),
  );
  const [pending, setPending] = useState(false);
  const [shareGroups, setShareGroups] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const active = booking.status === "CONFIRMED" && Date.parse(booking.startsAt) > Date.now();
  if (!active || (!booking.canOpenMatch && !booking.openMatch)) return null;
  async function update(open: boolean) {
    if (pending) return;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await api.updateOpenMatch(booking.id, {
        revision: booking.revision,
        spots,
        open,
      });
      onChanged(result.booking);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }
  async function shareLink() {
    const url = new URL(
      openMatchHref({ bookingId: booking.id, listingId: booking.listingId }),
      window.location.origin,
    ).toString();
    setError("");
    setMessage("");
    if (navigator.share) {
      try {
        await navigator.share({ title: booking.listingTitle, url });
        return;
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage(t("shareCopied"));
    } catch {
      setError(t("saveError"));
    }
  }
  return (
    <section className="venues-fields">
      <h3>{t("openMatch")}</h3>
      <p>{t("reservedOpenSpots")}</p>
      <VenueQuantityControl
        label={t("openSpots")}
        value={spots}
        min={Math.max(1, booking.openMatch?.joined ?? 0)}
        max={booking.quantity - 1}
        onChange={setSpots}
      />
      <p>
        {t("total")}: {venueMoney(booking.totalMinor, booking.currency, language)} ·{" "}
        {t("estimatedShare")}:{" "}
        {venueMoney(Math.round(booking.totalMinor / booking.quantity), booking.currency, language)}
      </p>
      {booking.openMatch ? (
        <p>
          {booking.openMatch.joined} / {booking.openMatch.spotLimit} · {booking.openMatch.remaining}{" "}
          {t("openSpots")}
        </p>
      ) : null}
      {booking.openMatch?.open && booking.openMatch.remaining > 0 ? (
        <MemberInvite bookingId={booking.id} />
      ) : null}
      <VenueFeedback error={error} />
      {message ? <p role="status">{message}</p> : null}
      <div className="venues-row">
        <button
          type="button"
          className="venues-primary"
          disabled={
            pending ||
            !Number.isInteger(spots) ||
            spots < Math.max(1, booking.openMatch?.joined ?? 0) ||
            spots > booking.quantity - 1
          }
          onClick={() => void update(true)}
        >
          {t(booking.openMatch?.open ? "saveOpenSpots" : "openMatch")}
        </button>
        {booking.openMatch?.open ? (
          <button
            type="button"
            className="hooma-touch-action"
            disabled={pending}
            onClick={() => void update(false)}
          >
            {t("closeOpenMatch")}
          </button>
        ) : null}
      </div>
      {booking.openMatch?.open && booking.openMatch.remaining > 0 ? (
        <div className="venues-row">
          <button type="button" className="hooma-touch-action" onClick={() => void shareLink()}>
            {t("inviteOpenMatch")}
          </button>
          <button
            type="button"
            className="hooma-touch-action"
            aria-expanded={shareGroups}
            onClick={() => setShareGroups(!shareGroups)}
          >
            {t("shareCommunity")}
          </button>
        </div>
      ) : null}
      {shareGroups && booking.openMatch?.open ? <GroupShare bookingId={booking.id} /> : null}
    </section>
  );
}

export function VenueParticipantAnswers({ bookingId }: { readonly bookingId: string }) {
  const { t, catalogue } = useVenuesText();
  const api = useVenuesApi();
  const [expanded, setExpanded] = useState(false);
  const read = useCallback(
    (signal: AbortSignal) => api.openMatchParticipants(bookingId, signal),
    [api, bookingId],
  );
  const participants = useVenueRead(expanded ? read : null);
  return (
    <div className="venues-fields">
      <button
        type="button"
        className="hooma-touch-action"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {t("participantDetails")}
      </button>
      {expanded ? (
        <>
          <VenueFeedback
            loading={participants.loading}
            error={participants.error ? t("readError") : undefined}
            retry={participants.retry}
          />
          {participants.value?.participants.map(({ answers }, index) => (
            <section key={index} className="venues-fields">
              <strong>
                {t("participants")} {index + 1}
              </strong>
              <dl className="venues-quote">
                {answers.map((answer) => (
                  <div key={answer.id}>
                    <dt>{catalogue(answer.label)}</dt>
                    <dd>
                      {answer.kind === "choice" ? catalogue(String(answer.value)) : answer.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </>
      ) : null}
    </div>
  );
}
