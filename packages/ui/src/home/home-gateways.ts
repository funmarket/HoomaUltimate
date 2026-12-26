export type HomeGatewayId = "hooma" | "teams" | "spots" | "pitch" | "ride" | "requests";

export type HomeGatewayAvailability = "available" | "coming-soon";

export interface HomeGatewayItem {
  readonly id: HomeGatewayId;
  readonly label: string;
  readonly subtitle: string;
  readonly href: string | null;
  readonly availability: HomeGatewayAvailability;
}

export const HOME_GATEWAYS: readonly HomeGatewayItem[] = [
  {
    id: "hooma",
    label: "THE HOOD",
    subtitle: "Community",
    href: "/hooma",
    availability: "available",
  },
  {
    id: "teams",
    label: "Teams",
    subtitle: "Manage squads",
    href: "/teams",
    availability: "available",
  },
  {
    id: "pitch",
    label: "Pitch",
    subtitle: "Find a pitch",
    href: "/pitch",
    availability: "available",
  },
  {
    id: "spots",
    label: "Places",
    subtitle: "Cafés & lounges",
    href: "/places",
    availability: "available",
  },
  {
    id: "ride",
    label: "Ride",
    subtitle: "To the match",
    href: "/rides",
    availability: "available",
  },
  {
    id: "requests",
    label: "Requests",
    subtitle: "Gear and support",
    href: "/requests",
    availability: "available",
  },
] as const;
