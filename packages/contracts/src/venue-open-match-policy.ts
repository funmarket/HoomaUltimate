/** The approved HTML's Open Match eligibility, mapped to canonical activity IDs.
 * Open places are part of a single reservation. The organizer pays for the complete quantity.
 */
const OPEN_MATCH_ACTIVITIES: ReadonlySet<string> = new Set([
  "rental-padel",
  "rental-tennis",
  "rental-pickleball",
  "rental-squash",
  "rental-badminton",
  "rental-table-tennis",
  "rental-touchtennis",
  "rental-racquetball",
  "rental-beach-tennis",
  "rental-basketball",
  "rental-volleyball",
  "rental-beach-volleyball",
  "rental-handball",
  "rental-dodgeball",
  "rental-sepak-takraw",
  "rental-netball",
  "rental-cricket-nets",
  "rental-baseball-softball-training",
  "rental-field-hockey",
  "rental-rugby-training",
  "rental-athletics-track-field",
  "rental-lan-arena",
  "rental-sim-racing",
  "rental-console-lounge",
  "rental-hado-ar-dodgeball",
  "rental-free-roam-vr",
  "rental-vr-pods",
  "rental-motion-tracking-court",
  "rental-bowling",
  "rental-billiards",
  "rental-snooker",
  "rental-darts",
  "rental-shuffleboard",
  "rental-tech-mini-golf",
  "rental-game-show",
  "rental-arcade-bar",
  "rental-curling",
  "rental-board-games",
  "rental-mahjong",
  "rental-sporting-clays-venue",
  "rental-petanque-boules",
  "rental-jeu-provencal",
  "rental-bocce",
  "rental-paintball",
  "rental-airsoft",
  "rental-laser-tag",
  "rental-escape-room",
  "rental-axe-throwing",
  "rental-nerf-arena",
]);
export function canOpenVenueMatch(
  listing: { kind: string; activityId: string },
  option: { unit: string; maxQuantity: number },
) {
  return (
    listing.kind === "RENTAL" &&
    option.unit === "SESSION" &&
    option.maxQuantity > 1 &&
    OPEN_MATCH_ACTIVITIES.has(listing.activityId)
  );
}
export function validOpenMatchSpots(reservedQuantity: number, spots: number) {
  return Number.isInteger(spots) && spots >= 1 && spots < reservedQuantity;
}
export function openMatchRemaining(spotLimit: number, joined: number, open: boolean) {
  return open ? Math.max(0, spotLimit - joined) : 0;
}
