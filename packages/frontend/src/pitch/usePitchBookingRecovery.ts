import { useEffect, useState } from "react";
import type { PitchBookingPaymentMethod, PitchRentalQuote } from "@hooma/contracts/pitch";
import type { HoomaApi } from "../api";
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

type ProtectedError = (reason: unknown, fallback: string) => string;

export function usePitchBookingRecovery({
  hoomaApi,
  bookingApi,
  protectedError,
  loadStoredAttempts,
  quoteRequestSequence,
  bookingRequestSequence,
  currentSearchContext,
  bookingAttemptKeys,
  setBookingError,
  setBookingMessage,
  setPendingSlot,
  closeReservation,
  onBooked,
}: {
  readonly hoomaApi: HoomaApi;
  readonly bookingApi: PitchApi;
  readonly protectedError: ProtectedError;
  readonly loadStoredAttempts: boolean;
  readonly quoteRequestSequence: { current: number };
  readonly bookingRequestSequence: { current: number };
  readonly currentSearchContext: { current: string };
  readonly bookingAttemptKeys: { current: Map<string, string> };
  readonly setBookingError: (message: string) => void;
  readonly setBookingMessage: (message: string) => void;
  readonly setPendingSlot: (slot: string | null) => void;
  readonly closeReservation: () => void;
  /** Called once a reservation exists, so the caller can open it. */
  readonly onBooked: (bookingId: string) => void;
}) {
  const [attempts, setAttempts] = useState<readonly PitchBookingRecoveryAttempt[]>([]);
  const [pendingAttemptKey, setPendingAttemptKey] = useState<string | null>(null);
  const [changedQuotes, setChangedQuotes] = useState<Record<string, PitchRentalQuote>>({});

  useEffect(() => {
    if (!loadStoredAttempts) return;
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
  }, [hoomaApi, loadStoredAttempts]);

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
  ) {
    clearPitchBookingAttemptKey(input, getPitchBookingAttemptStorage(), bookingAttemptKeys.current);
    if (input.userId) {
      const attempt: PitchBookingRecoveryAttempt = {
        input: { ...input, userId: input.userId },
        idempotencyKey,
      };
      const storage = getPitchBookingAttemptStorage();
      setAttempts((current) => forgetPitchBookingRecoveryAttempt(attempt, storage, current));
    }
    closeReservation();
    onBooked(bookingId);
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
    setPendingSlot(null);
    closeReservation();
    try {
      const session = await hoomaApi.identity.meOptional();
      if (session?.id !== attempt.input.userId) {
        throw new Error("Sign in with the account that started this reservation.");
      }
      const created = await bookingApi.createBooking(input.placeId, input.resourceId, {
        startsAt: input.startsAt,
        durationMinutes: input.durationMinutes,
        idempotencyKey,
        callbackPhone: input.callbackPhone,
        ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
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
      completeBooking(input, idempotencyKey, created.id);
    } catch (reason) {
      if (
        requestSequence === bookingRequestSequence.current &&
        requestContext === currentSearchContext.current
      ) {
        setBookingError(protectedError(reason, "Unable to check this reservation yet"));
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
    rememberAttempt,
    completeBooking,
    rejectChangedQuote,
    retryUncertainBooking,
  };
}
