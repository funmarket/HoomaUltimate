import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type {
  PitchAvailableSlot,
  PitchRentalQuote,
  PitchAvailabilitySearchResult,
} from "@hooma/contracts/pitch";
import type { HoomaApi } from "../api";
import type { PitchApi } from "./api";
import {
  clearPitchBookingAttemptKey,
  forgetPitchBookingRecoveryAttempt,
  getPitchBookingRecoveryAttempts,
  getPitchBookingAttemptStorage,
  rememberPitchBookingRecoveryAttempt,
  type PitchBookingAttemptInput,
  type PitchBookingRecoveryAttempt,
} from "./pitch-booking-attempt";

type QuotedBooking = { readonly slot: PitchAvailableSlot; readonly quote: PitchRentalQuote };
type ProtectedError = (reason: unknown, fallback: string) => string;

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

  async function retryUncertainBooking(attempt: PitchBookingRecoveryAttempt) {
    quoteRequestSequence.current += 1;
    const requestSequence = ++bookingRequestSequence.current;
    const requestContext = currentSearchContext.current;
    setPendingAttemptKey(attempt.idempotencyKey);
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
      const created = await bookingApi.createBooking(
        attempt.input.placeId,
        attempt.input.resourceId,
        {
          startsAt: attempt.input.startsAt,
          durationMinutes: attempt.input.durationMinutes,
          idempotencyKey: attempt.idempotencyKey,
          ...(attempt.input.paymentMethod ? { paymentMethod: attempt.input.paymentMethod } : {}),
        },
      );
      if (
        requestSequence !== bookingRequestSequence.current ||
        requestContext !== currentSearchContext.current
      )
        return;
      completeBooking(
        attempt.input,
        attempt.idempotencyKey,
        created.id,
        "Your reservation is confirmed or already recorded.",
      );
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

  return { attempts, pendingAttemptKey, rememberAttempt, completeBooking, retryUncertainBooking };
}
