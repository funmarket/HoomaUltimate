import { createContext, type ComponentType } from "react";

/** The Whistle sheet of one booking, supplied by the app shell. */
export type BookingWhistleWindow = ComponentType<{
  readonly bookingId: string;
  readonly title: string;
  readonly onClose: () => void;
}>;

export const VenueWhistle = createContext<BookingWhistleWindow | undefined>(undefined);
