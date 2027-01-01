import {
  CircleDot,
  Trophy,
  Dumbbell,
  ShieldCheck,
  Medal,
  Mountain,
  HeartPulse,
  Music2,
  Gamepad2,
  Headset,
  Paintbrush,
  Target,
  CarFront,
  Snowflake,
  Waves,
} from "lucide-react";
const categoryIcons: Record<string, typeof CircleDot> = {
  RACQUET: CircleDot,
  COURT_TEAM: Trophy,
  FITNESS_HYBRID: Dumbbell,
  COMBAT_MARTIAL: ShieldCheck,
  GYMNASTICS_ACRO: Medal,
  EQUESTRIAN: Mountain,
  RECOVERY_THERMAL: HeartPulse,
  DANCE_STUDIO: Music2,
  ESPORTS_GAMING: Gamepad2,
  TECHNO_AR_SPORTS: Headset,
  BOWLING_SOCIAL: Paintbrush,
  ACTION_TACTICAL: Target,
  MOTOR_OFFROAD: CarFront,
  WINTER_CLIMB_WHEELS: Snowflake,
  WATER_OUTDOOR: Waves,
};
export function venueCategoryIcon(category: string | undefined) {
  return categoryIcons[category ?? ""] ?? CircleDot;
}
