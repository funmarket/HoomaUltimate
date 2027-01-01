import { useCallback, useEffect, useState } from "react";
import type { VenueBooking, VenueOpenMatchGroupQuery } from "@hooma/contracts/venues";
import { useHoomaFrontend } from "../context";
import { useVenuesApi } from "./api";
import { useVenuesText } from "./use-venues-text";
import { VenueFeedback } from "./VenueFrame";
import { VenueSheet } from "./VenueSheet";
import { venueError } from "./venue-presentation";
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
          className="venue-prototype-outline"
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
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            void invite();
          }}
        />
      </label>
      <button
        type="button"
        className="venue-prototype-outline"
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

type SheetProps = { readonly booking: VenueBooking; readonly onClose: () => void };

export function VenueOpenSpotsSheet({
  booking,
  onClose,
  onChanged,
}: SheetProps & { readonly onChanged: (booking: VenueBooking) => void }) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const published = Boolean(booking.openMatch?.open);
  const [open, setOpen] = useState(true);
  const [spots, setSpots] = useState(
    booking.openMatch?.spotLimit ?? Math.min(2, booking.quantity - 1),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const min = Math.max(1, booking.openMatch?.joined ?? 0);
  const valid = Number.isInteger(spots) && spots >= min && spots <= booking.quantity - 1;
  async function save() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const result = await api.updateOpenMatch(booking.id, {
        revision: booking.revision,
        spots,
        open,
      });
      onChanged(result.booking);
      onClose();
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }
  return (
    <VenueSheet
      title={t("openSpotsTitle")}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <VenueFeedback error={error} />
          <button
            type="submit"
            className="venues-primary"
            disabled={pending || (open ? !valid : !published)}
          >
            {t("saveOpenSpots")}
          </button>
        </>
      }
    >
      <div className="venue-information">
        <strong dir="auto">{booking.listingTitle}</strong>
        <small>{t("keepsBooking")}</small>
      </div>
      <label className="venue-booking-check">
        <input
          type="checkbox"
          checked={open}
          onChange={(event) => setOpen(event.currentTarget.checked)}
        />
        {t("openToJoin")}
      </label>
      {open ? (
        <label className="venue-prototype-field">
          {t("spotsAvailable")}
          <input
            type="number"
            inputMode="numeric"
            required
            min={min}
            max={booking.quantity - 1}
            value={Number.isFinite(spots) ? spots : ""}
            onChange={(event) => setSpots(event.currentTarget.valueAsNumber)}
          />
        </label>
      ) : null}
    </VenueSheet>
  );
}

export function VenueShareSheet({ booking, onClose }: SheetProps) {
  const { t } = useVenuesText();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const url = new URL(
    openMatchHref({ bookingId: booking.id, listingId: booking.listingId }),
    window.location.origin,
  ).toString();
  async function copy() {
    setError("");
    setMessage("");
    try {
      await navigator.clipboard.writeText(url);
      setMessage(t("shareCopied"));
    } catch {
      setError(t("saveError"));
    }
  }
  return (
    <VenueSheet title={t("shareBooking")} onClose={onClose}>
      <div className="venue-information">
        <small>{t("shareNote")}</small>
        <label className="venue-prototype-field">
          {t("shareUrl")}
          <input dir="ltr" readOnly value={url} />
        </label>
      </div>
      <div className="venue-booking-actions">
        <button type="button" className="venue-booking-action" onClick={() => void copy()}>
          {t("copyLink")}
        </button>
      </div>
      <VenueFeedback error={error} />
      {message ? <p role="status">{message}</p> : null}
      <MemberInvite bookingId={booking.id} />
      <h3 className="venues-review__section">{t("shareCommunity")}</h3>
      <GroupShare bookingId={booking.id} />
    </VenueSheet>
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
        className="venue-booking-action"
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
