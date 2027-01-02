import { usePitchText } from "./use-pitch-text";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  pitchCallbackPhoneSchema,
  type PitchBookingPaymentMethod,
  type PitchCustomerStanding,
  type PitchRentalQuote,
} from "@hooma/contracts/pitch";
import type { HoomaApi } from "../api";
import { HoomaApiError } from "../http";
import type { PitchApi } from "./api";
import {
  getOrCreatePitchBookingAttemptKey,
  getPitchBookingAttemptStorage,
} from "./pitch-booking-attempt";
import { pitchBookedNavigationState, pitchBookingDetailPath } from "./pitch-booking-actions";
import {
  pitchReservationDuration,
  pitchReservationTargetKey,
  type PitchReservationTarget,
} from "./pitch-reservation-target";
import { usePitchBookingRecovery } from "./usePitchBookingRecovery";

const BOOKING_INTENT_PARAMS = [
  "bookResource",
  "bookStartsAt",
  "bookPaymentMethod",
  "bookDuration",
] as const;

export interface PitchReservationState {
  readonly target: PitchReservationTarget;
  /** `null` while the server is still pricing the time. */
  readonly quote: PitchRentalQuote | null;
}

/**
 * The single customer reservation flow (server quote → payment choice → create) used by every
 * Pitch surface that can start one. The URL carries the booking intent so a guest can sign in and
 * return to the same field and time; a successful reservation clears it and opens the reservation.
 */
export function usePitchReservation({
  hoomaApi,
  api,
  protectedError,
  searchParams,
  setSearchParams,
  contextFor,
  extraIntentParams,
  loadStoredAttempts = true,
}: {
  readonly hoomaApi: HoomaApi;
  readonly api: PitchApi;
  readonly protectedError: (reason: unknown, fallback: string) => string;
  readonly searchParams: URLSearchParams;
  readonly setSearchParams: (
    next: URLSearchParams,
    options?: { readonly replace?: boolean },
  ) => void;
  /** Stable identity of everything in `params` that scopes an in-flight reservation. */
  readonly contextFor: (params: URLSearchParams) => string;
  readonly extraIntentParams?: (target: PitchReservationTarget) => Record<string, string>;
  readonly loadStoredAttempts?: boolean;
}) {
  const { t } = usePitchText();
  const navigate = useNavigate();
  const searchContext = contextFor(searchParams);
  const [reservation, setReservation] = useState<PitchReservationState | null>(null);
  const [pendingSlot, setPendingSlot] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PitchBookingPaymentMethod>(
    searchParams.get("bookPaymentMethod") === "PAY_BY_PHONE" ? "PAY_BY_PHONE" : "CASH",
  );
  const [loadedPhone, setLoadedPhone] = useState<{
    readonly placeId: string;
    readonly phone: string | null;
  } | null>(null);
  const [callbackPhone, setCallbackPhone] = useState("");
  const [noShowWarning, setNoShowWarning] = useState<PitchCustomerStanding["noShowWarning"]>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const quoteRequestSequence = useRef(0);
  const bookingRequestSequence = useRef(0);
  const currentSearchContext = useRef(searchContext);
  const previousSearchContext = useRef(searchContext);
  const renderedSearchContext = useRef(searchContext);
  const latestSearchParams = useRef(searchParams);
  const bookingAttemptKeys = useRef(new Map<string, string>());
  latestSearchParams.current = searchParams;
  if (renderedSearchContext.current !== searchContext) {
    renderedSearchContext.current = searchContext;
    currentSearchContext.current = searchContext;
  }

  useEffect(() => {
    // Browser history changes before a concurrent router render commits. Invalidate old
    // responses immediately, while preserving the persisted attempt for recovery.
    function onHistoryChange() {
      quoteRequestSequence.current += 1;
      bookingRequestSequence.current += 1;
      setPendingSlot(null);
      setReservation(null);
      setError("");
      setNotice("");
    }
    window.addEventListener("popstate", onHistoryChange);
    return () => {
      window.removeEventListener("popstate", onHistoryChange);
      quoteRequestSequence.current += 1;
      bookingRequestSequence.current += 1;
    };
  }, []);

  function finishBooking(bookingId: string) {
    const cleared = new URLSearchParams(latestSearchParams.current);
    const hadIntent = BOOKING_INTENT_PARAMS.some((name) => cleared.has(name));
    for (const name of BOOKING_INTENT_PARAMS) cleared.delete(name);
    if (hadIntent) {
      const clearedContext = contextFor(cleared);
      previousSearchContext.current = clearedContext;
      currentSearchContext.current = clearedContext;
      setSearchParams(cleared, { replace: true });
    }
    navigate(pitchBookingDetailPath(bookingId), { state: pitchBookedNavigationState(bookingId) });
  }

  const recovery = usePitchBookingRecovery({
    hoomaApi,
    bookingApi: api,
    protectedError,
    loadStoredAttempts,
    quoteRequestSequence,
    bookingRequestSequence,
    currentSearchContext,
    bookingAttemptKeys,
    setBookingError: setError,
    setBookingMessage: setNotice,
    setPendingSlot,
    closeReservation: () => setReservation(null),
    onBooked: finishBooking,
  });

  function reset() {
    quoteRequestSequence.current += 1;
    bookingRequestSequence.current += 1;
    setPendingSlot(null);
    setReservation(null);
    setError("");
    setNotice("");
  }

  // Router transitions can render pending UI before the updated URL commits. Only a
  // committed context change may supersede the optimistic booking context.
  useLayoutEffect(() => {
    currentSearchContext.current = searchContext;
    if (previousSearchContext.current === searchContext) return;
    previousSearchContext.current = searchContext;
    reset();
  }, [searchContext]);

  async function open(target: PitchReservationTarget, durationChange = false) {
    target = {
      ...target,
      slotDurationMinutes: target.slotDurationMinutes ?? target.durationMinutes,
    };
    if (
      !durationChange &&
      searchParams.get("bookResource") === target.resourceId &&
      searchParams.get("bookStartsAt") === target.startsAt
    ) {
      target = {
        ...target,
        durationMinutes: pitchReservationDuration(target, searchParams.get("bookDuration")),
      };
    }
    bookingRequestSequence.current += 1;
    const requestSequence = ++quoteRequestSequence.current;
    const requestContext = currentSearchContext.current;
    setPendingSlot(pitchReservationTargetKey(target));
    setError("");
    setNotice("");
    setReservation({ target, quote: null });
    if (!durationChange)
      setPaymentMethod(
        searchParams.get("bookResource") === target.resourceId &&
          searchParams.get("bookStartsAt") === target.startsAt &&
          searchParams.get("bookPaymentMethod") === "PAY_BY_PHONE"
          ? "PAY_BY_PHONE"
          : "CASH",
      );
    const current = () =>
      requestSequence === quoteRequestSequence.current &&
      requestContext === currentSearchContext.current;
    // A guest has no standing; a failure only hides the notice, never blocks the reservation.
    void api
      .getCustomerStanding()
      .then((standing) => {
        if (current()) setNoShowWarning(standing.noShowWarning);
      })
      .catch(() => {
        if (current()) setNoShowWarning(null);
      });
    if (target.placePhone === undefined) {
      // Only needed to offer "Call now" for payment by phone; a failure just hides that button.
      void api
        .get(target.placeId)
        .then((place) => {
          if (current())
            setLoadedPhone({ placeId: target.placeId, phone: place.place.phone ?? null });
        })
        .catch(() => undefined);
    }
    try {
      const quote = await api.getRentalQuote(target.placeId, target.resourceId, {
        startsAt: target.startsAt,
        durationMinutes: target.durationMinutes,
      });
      if (current()) setReservation({ target, quote });
    } catch (reason) {
      if (current()) {
        setError(
          reason instanceof HoomaApiError && reason.code === "PITCH_QUOTE_INVALID"
            ? t("unableQuote")
            : protectedError(reason, t("unableQuote")),
        );
      }
    } finally {
      if (current()) setPendingSlot(null);
    }
  }

  async function confirm(selectedPaymentMethod?: PitchBookingPaymentMethod) {
    if (!reservation?.quote) return;
    const { target, quote } = reservation;
    const phone = pitchCallbackPhoneSchema.safeParse(callbackPhone);
    if (!phone.success) {
      setError(phone.error.issues[0]?.message ?? "Enter a valid phone number");
      return;
    }
    const requestSequence = ++bookingRequestSequence.current;
    const isPaidReservation = quote.amountMinor > 0;
    if (isPaidReservation && !selectedPaymentMethod) return;
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.set("bookResource", target.resourceId);
    nextSearchParams.set("bookStartsAt", target.startsAt);
    nextSearchParams.set("bookDuration", String(target.durationMinutes));
    if (isPaidReservation && selectedPaymentMethod) {
      nextSearchParams.set("bookPaymentMethod", selectedPaymentMethod);
    } else {
      nextSearchParams.delete("bookPaymentMethod");
    }
    for (const [name, value] of Object.entries(extraIntentParams?.(target) ?? {})) {
      nextSearchParams.set(name, value);
    }
    const requestContext = contextFor(nextSearchParams);
    previousSearchContext.current = requestContext;
    currentSearchContext.current = requestContext;
    const attempt = {
      placeId: target.placeId,
      resourceId: target.resourceId,
      startsAt: target.startsAt,
      durationMinutes: target.durationMinutes,
      paymentMethod: isPaidReservation ? (selectedPaymentMethod ?? null) : null,
      callbackPhone: phone.data,
      expectedAmountMinor: quote.amountMinor,
      expectedCurrency: quote.currency,
      userId: null,
    };
    const current = () =>
      requestSequence === bookingRequestSequence.current &&
      requestContext === currentSearchContext.current;
    setPendingSlot(pitchReservationTargetKey(target));
    setError("");
    setNotice("");
    setSearchParams(nextSearchParams);
    try {
      const session = await hoomaApi.identity.meOptional();
      if (!current()) return;
      const scopedAttempt = { ...attempt, userId: session?.id ?? null };
      const idempotencyKey = getOrCreatePitchBookingAttemptKey(
        scopedAttempt,
        getPitchBookingAttemptStorage(),
        bookingAttemptKeys.current,
      );
      recovery.rememberAttempt(scopedAttempt, idempotencyKey);
      const created = await api.createBooking(target.placeId, target.resourceId, {
        startsAt: target.startsAt,
        durationMinutes: target.durationMinutes,
        idempotencyKey,
        callbackPhone: phone.data,
        expectedAmountMinor: quote.amountMinor,
        expectedCurrency: quote.currency,
        ...(isPaidReservation ? { paymentMethod: selectedPaymentMethod } : {}),
      });
      if (!current()) return;
      if ("kind" in created) {
        if (created.kind === "PRICE_CHANGED") {
          recovery.rejectChangedQuote(scopedAttempt, idempotencyKey);
          setReservation({ target, quote: created.quote });
          setNotice(t("priceChangedNotice"));
          return;
        }
        throw new Error(t("unableBook"));
      }
      recovery.completeBooking(scopedAttempt, idempotencyKey, created.id);
    } catch (reason) {
      if (current()) setError(protectedError(reason, t("unableBook")));
    } finally {
      if (current()) setPendingSlot(null);
    }
  }

  const placePhone =
    reservation?.target.placePhone !== undefined
      ? reservation.target.placePhone
      : loadedPhone && loadedPhone.placeId === reservation?.target.placeId
        ? loadedPhone.phone
        : null;

  return {
    reservation,
    placePhone,
    pendingSlot,
    paymentMethod,
    setPaymentMethod,
    callbackPhone,
    setCallbackPhone,
    noShowWarning,
    error,
    notice,
    recovery,
    open,
    changeDuration: (minutes: number) => {
      if (!reservation || (reservation.quote && pendingSlot)) return;
      const target = reservation.target;
      if (
        pitchReservationDuration(target, String(minutes)) !== minutes ||
        minutes === target.durationMinutes
      )
        return;
      void open({ ...target, durationMinutes: minutes }, true);
    },
    confirm,
    close: reset,
  };
}
