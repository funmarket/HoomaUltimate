import type { RideProductId } from "@hooma/contracts/ride-products";
import { RideIconOutline } from "./RideControlIcon";

// Official Lucide 0.456.0 geometry. See LUCIDE-LICENSE.txt.
const paths = {
  goal: (
    <>
      <path d="M12 13V2l8 4-8 4" />
      <path d="M20.561 10.222a9 9 0 1 1-12.55-5.29" />
      <path d="M8.002 9.997a5 5 0 1 0 8.9 2.02" />
    </>
  ),
  mapPinned: (
    <>
      <path d="M18 8c0 3.613-3.869 7.429-5.393 8.795a1 1 0 0 1-1.214 0C9.87 15.429 6 11.613 6 8a6 6 0 0 1 12 0" />
      <circle cx="12" cy="8" r="2" />
      <path d="M8.714 14h-3.71a1 1 0 0 0-.948.683l-2.004 6A1 1 0 0 0 3 22h18a1 1 0 0 0 .948-1.316l-2-6a1 1 0 0 0-.949-.684h-3.712" />
    </>
  ),
  navigation: <polygon points="3 11 22 2 13 21 11 13 3 11" />,
  fuel: (
    <>
      <line x1="3" x2="15" y1="22" y2="22" />
      <line x1="4" x2="14" y1="9" y2="9" />
      <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />
      <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5" />
    </>
  ),
  hand: (
    <>
      <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
      <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
      <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </>
  ),
  locateFixed: (
    <>
      <line x1="2" x2="5" y1="12" y2="12" />
      <line x1="19" x2="22" y1="12" y2="12" />
      <line x1="12" x2="12" y1="2" y2="5" />
      <line x1="12" x2="12" y1="19" y2="22" />
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  carFront: (
    <>
      <path d="m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8" />
      <path d="M7 14h.01" />
      <path d="M17 14h.01" />
      <rect width="18" height="8" x="3" y="10" rx="2" />
      <path d="M5 18v2" />
      <path d="M19 18v2" />
    </>
  ),
} as const;

type RideIconAccent = "mint" | "ice-blue" | "champagne-gold" | "lavender" | "dusty-rose";
const productArtwork = {
  MATCHDAY_RIDE: { icon: "goal", accent: "mint" },
  HOOMA_RIDE: { icon: "mapPinned", accent: "ice-blue" },
  ON_MY_WAY: { icon: "navigation", accent: "mint" },
  SPLIT_GAS: { icon: "fuel", accent: "champagne-gold" },
  REQUEST_RIDE: { icon: "hand", accent: "lavender" },
  PICK_ME_UP: { icon: "locateFixed", accent: "dusty-rose" },
  RIDE_SERVICE: { icon: "carFront", accent: "champagne-gold" },
} as const satisfies Record<RideProductId, { icon: keyof typeof paths; accent: RideIconAccent }>;

export function RideProductIcon({ product }: { product: RideProductId }) {
  const { accent, icon } = productArtwork[product];
  return (
    <span
      className="ride-hub__icon-slot"
      data-ride-icon-slot={product}
      data-ride-icon={icon}
      data-ride-icon-accent={accent}
      aria-hidden="true"
    >
      <RideIconOutline size={40} strokeWidth={1.8}>
        {paths[icon]}
      </RideIconOutline>
    </span>
  );
}
