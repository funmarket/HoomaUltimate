import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type {
  PitchAvailableSlot,
  PitchBookingPaymentMethod,
  PitchRentalQuote,
  PitchAvailabilitySearchResult,
} from "@hooma/contracts/pitch";
import type { HoomaApi } from "../api";
import { HoomaApiError } from "../http";
import type { PitchApi } from "./api";
import {
  clearPitchBookingAttemptKey,
  forgetPitchBookingRecoveryAttempt,
  getPitchBookingRecoveryAttempts,
  getPitchBookingAttemptStorage,
  getOrCreatePitchBookingAttemptKey,
  rememberPitchBookingRecoveryAttempt,
  type PitchBookingAttemptInput,
  type PitchBookingRecoveryAttempt,
} from "./pitch-booking-attempt";

import { isDefinitePitchBookingRejection } from "./pitch-booking-interaction";

type QuotedBooking = { readonly slot: PitchAvailableSlot; readonly quote: PitchRentalQuote };
type ProtectedError = (reason: unknown, fallback: string) => string;

function attemptEnd(input: PitchBookingAttemptInput, start: number): number {
  // Venue-clock duration can differ from elapsed time on a daylight-saving transition.
  return input.expectedSession
    ? Date.parse(input.expectedSession.endsAt)
    : start + input.durationMinutes * 60_000;
}

export function usePitchBookingRecovery({
  hoomaApi,
  bookingApi,
  protectedError,
  quoteRequestSequence,
  bookingRequestSequence,
  currentSearchContext,
  bookingAttemptKeys,
  setBookingError,
  setBookingMessage,
  setCreatedBookingId,
  setPendingSlot,
  setAvailability,
  setQuotedBooking,
}: {
  readonly hoomaApi: HoomaApi;
  readonly bookingApi: PitchApi;
  readonly protectedError: ProtectedError;
  readonly quoteRequestSequence: { current: number };
  readonly bookingRequestSequence: { current: number };
  readonly currentSearchContext: { current: string };
  readonly bookingAttemptKeys: { current: Map<string, string> };
  readonly setBookingError: (message: string) => void;
  readonly setBookingMessage: (message: string) => void;
  readonly setCreatedBookingId: (id: string | null) => void;
  readonly setPendingSlot: (slot: string | null) => void;
  readonly setAvailability: Dispatch<SetStateAction<PitchAvailabilitySearchResult | null>>;
  readonly setQuotedBooking: Dispatch<SetStateAction<QuotedBooking | null>>;
}) {
  const [attempts, setAttempts] = useState<readonly PitchBookingRecoveryAttempt[]>([]);
  const [pendingAttemptKey, setPendingAttemptKey] = useState<string | null>(null);
  const [changedQuotes, setChangedQuotes] = useState<Record<string, PitchRentalQuote>>({});

  useEffect(() => {
    let current = true;
    void hoomaApi.identity
      .meOptional()
      .then((session) => {
        if (current) {
          setAttempts(
            session?.id
              ? getPitchBookingRecoveryAttempts(session.id, getPitchBookingAttemptStorage())
              : [],
          );
        }
      })
      .catch(() => {
        if (current) setAttempts([]);
      });
    return () => {
      current = false;
    };
  }, [hoomaApi]);

  function hasUnresolvedAttempt(input: PitchBookingAttemptInput): boolean {
    if (!input.userId) return false;
    const start = Date.parse(input.startsAt);
    const end = attemptEnd(input, start);
    const stored = getPitchBookingRecoveryAttempts(input.userId, getPitchBookingAttemptStorage());
    return [...attempts, ...stored].some(({ input: previous }) => {
      const previousStart = Date.parse(previous.startsAt);
      return (
        previous.userId === input.userId &&
        previous.placeId === input.placeId &&
        previous.resourceId === input.resourceId &&
        previousStart < end &&
        attemptEnd(previous, previousStart) > start
      );
    });
  }

  function rememberAttempt(input: PitchBookingAttemptInput, idempotencyKey: string) {
    if (!input.userId) return;
    const attempt: PitchBookingRecoveryAttempt = {
      input: { ...input, userId: input.userId },
      idempotencyKey,
    };
    const storage = getPitchBookingAttemptStorage();
    const persisted = rememberPitchBookingRecoveryAttempt(attempt, storage);
    setAttempts((current) => (storage ? persisted : [...current, attempt]));
  }

  function completeBooking(
    input: PitchBookingAttemptInput,
    idempotencyKey: string,
    bookingId: string,
    message: string,
  ) {
    setBookingMessage(message);
    setCreatedBookingId(bookingId);
    clearPitchBookingAttemptKey(input, getPitchBookingAttemptStorage(), bookingAttemptKeys.current);
    if (input.userId) {
      const attempt: PitchBookingRecoveryAttempt = {
        input: { ...input, userId: input.userId },
        idempotencyKey,
      };
      const storage = getPitchBookingAttemptStorage();
      setAttempts((current) => forgetPitchBookingRecoveryAttempt(attempt, storage, current));
    }
    setAvailability((current) =>
      current
        ? {
            ...current,
            items: current.items.filter(
              (item) => item.resourceId !== input.resourceId || item.startsAt !== input.startsAt,
            ),
          }
        : current,
    );
    setQuotedBooking(null);
  }

  function rejectChangedQuote(input: PitchBookingAttemptInput, idempotencyKey: string) {
    clearPitchBookingAttemptKey(input, getPitchBookingAttemptStorage(), bookingAttemptKeys.current);
    if (!input.userId) return;
    const attempt: PitchBookingRecoveryAttempt = {
      input: { ...input, userId: input.userId },
      idempotencyKey,
    };
    const storage = getPitchBookingAttemptStorage();
    setAttempts((current) => forgetPitchBookingRecoveryAttempt(attempt, storage, current));
  }

  async function submitBookingAttempt(
    attempt: PitchBookingRecoveryAttempt,
    acceptedQuote?: PitchRentalQuote,
    acceptedPaymentMethod: PitchBookingPaymentMethod | null = attempt.input.paymentMethod,
  ) {
    quoteRequestSequence.current += 1;
    const requestSequence = ++bookingRequestSequence.current;
    const requestContext = currentSearchContext.current;
    const input = acceptedQuote
      ? {
          ...attempt.input,
          paymentMethod: acceptedPaymentMethod,
          expectedAmountMinor: acceptedQuote.amountMinor,
          expectedCurrency: acceptedQuote.currency,
        }
      : attempt.input;
    const idempotencyKey = acceptedQuote
      ? getOrCreatePitchBookingAttemptKey(
          input,
          getPitchBookingAttemptStorage(),
          bookingAttemptKeys.current,
        )
      : attempt.idempotencyKey;
    const submittedAttempt: PitchBookingRecoveryAttempt = { input, idempotencyKey };
    if (idempotencyKey !== attempt.idempotencyKey) {
      clearPitchBookingAttemptKey(
        attempt.input,
        getPitchBookingAttemptStorage(),
        bookingAttemptKeys.current,
      );
      const storage = getPitchBookingAttemptStorage();
      const withoutPrevious = forgetPitchBookingRecoveryAttempt(attempt, storage, attempts);
      const persisted = rememberPitchBookingRecoveryAttempt(submittedAttempt, storage);
      setAttempts(storage ? persisted : [...withoutPrevious, submittedAttempt]);
      setChangedQuotes((current) => {
        const next = { ...current };
        delete next[attempt.idempotencyKey];
        return next;
      });
    }
    setPendingAttemptKey(idempotencyKey);
    setBookingError("");
    setBookingMessage("");
    setCreatedBookingId(null);
    setPendingSlot(null);
    setQuotedBooking(null);
    try {
      const session = await hoomaApi.identity.meOptional();
      if (session?.id !== attempt.input.userId) {
        throw new Error("Sign in with the account that started this reservation.");
      }
      const created = await bookingApi.createBooking(input.placeId, input.resourceId, {
        startsAt: input.startsAt,
        durationMinutes: input.durationMinutes,
        idempotencyKey,
        ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
        ...(input.expectedSession ? { expectedSession: input.expectedSession } : {}),
        ...(input.expectedAmountMinor !== undefined && input.expectedCurrency
          ? {
              expectedAmountMinor: input.expectedAmountMinor,
              expectedCurrency: input.expectedCurrency,
            }
          : {}),
      });
      if (
        requestSequence !== bookingRequestSequence.current ||
        requestContext !== currentSearchContext.current
      )
        return;
      if ("kind" in created) {
        if (created.kind === "PRICE_CHANGED") {
          setChangedQuotes((current) => ({ ...current, [idempotencyKey]: created.quote }));
          return;
        }
        throw new Error("Unable to check this reservation yet");
      }
      completeBooking(
        input,
        idempotencyKey,
        created.id,
        "Your reservation is confirmed or already recorded.",
      );
    } catch (reason) {
      if (
        requestSequence === bookingRequestSequence.current &&
        requestContext === currentSearchContext.current
      ) {
        if (isDefinitePitchBookingRejection(reason)) rejectChangedQuote(input, idempotencyKey);
        if (reason instanceof HoomaApiError && reason.code === "PITCH_SLOT_UNAVAILABLE") {
          setBookingError("The selected session is no longer available. Choose another time.");
        } else {
          setBookingError(protectedError(reason, "Unable to check this reservation yet"));
        }
      }
    } finally {
      if (requestSequence === bookingRequestSequence.current) setPendingAttemptKey(null);
    }
  }

  async function retryUncertainBooking(
    attempt: PitchBookingRecoveryAttempt,
    selectedPaymentMethod?: PitchBookingPaymentMethod,
  ) {
    const acceptedQuote = changedQuotes[attempt.idempotencyKey];
    if (!acceptedQuote) {
      await submitBookingAttempt(attempt);
      return;
    }

    const paymentMethod =
      acceptedQuote.amountMinor === 0
        ? null
        : (attempt.input.paymentMethod ?? selectedPaymentMethod ?? null);
    if (acceptedQuote.amountMinor > 0 && !paymentMethod) return;

    await submitBookingAttempt(attempt, acceptedQuote, paymentMethod);
  }

  return {
    attempts,
    pendingAttemptKey,
    changedQuotes,
    hasUnresolvedAttempt,
    rememberAttempt,
    completeBooking,
    rejectChangedQuote,
    retryUncertainBooking,
  };
}
