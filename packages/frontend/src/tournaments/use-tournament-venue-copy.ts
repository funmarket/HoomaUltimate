import { useHoomaTranslation } from "@hooma/ui";

export function useTournamentVenueCopy() {
  const { language } = useHoomaTranslation();
  const ar = language === "ar";
  return {
    community: ar ? "حومة" : "HOOMA",
    notBooked: ar ? "الملعب متحدّد، موش محجوز" : "Venue selected, not booked",
  };
}
