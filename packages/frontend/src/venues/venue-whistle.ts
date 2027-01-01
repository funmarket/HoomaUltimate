import { createContext } from "react";
import type { WhistleWindow } from "../arena/arena-context";

/** The app's own Whistle conversation with one person, supplied by the app shell. */
export const VenueWhistle = createContext<WhistleWindow | undefined>(undefined);
