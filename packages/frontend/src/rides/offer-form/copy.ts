export const OFFER_SHORTCUT_COPY = new Map<
  string,
  { readonly title: string; readonly eyebrow: string; readonly purpose: string }
>([
  [
    "on-my-way",
    {
      title: "On My Way",
      eyebrow: "ALREADY-PLANNED JOURNEY",
      purpose: "You are already planning a journey. Share the seats you have available for it.",
    },
  ],
]);
/** The ordinary driver offer (Share a Seat). */
export const ORDINARY_OFFER_COPY = {
  title: "Share a Seat",
  eyebrow: "DRIVER OFFER",
  purpose:
    "Share available seats in your vehicle. Use the existing driver journey without adding a separate service.",
} as const;

/** Only a shortcut this form still names is honoured. A retired or unknown value opens the ordinary offer. */
export function shortcutFromQuery(): string {
  const requested = new URLSearchParams(window.location.search).get("shortcut") ?? "";
  return OFFER_SHORTCUT_COPY.has(requested) ? requested : "";
}
