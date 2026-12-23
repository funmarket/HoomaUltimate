import type { ReactNode } from "react";

const icon = (children: ReactNode) => (
  <svg
    className="play-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const BallIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 8 3.8 2.8-1.45 4.45h-4.7L8.2 10.8zM12 8V3.2M15.8 10.8l4.5-1.5M14.35 15.25l2.8 3.8M9.65 15.25l-2.8 3.8M8.2 10.8 3.7 9.3" />
    </>,
  );
export const GlobeIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18" />
    </>,
  );
export const LockIcon = () =>
  icon(
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>,
  );
const surfaces = {
  NATURAL_GRASS: () =>
    icon(<path d="M4 20h16M12 20c0-6-2-10-6-12M12 20c0-7 1-12 3-15M12 20c1-5 3-8 7-9" />),
  HYBRID: () => icon(<path d="M4 4h16v16H4zM4 12h16M12 4v16" />),
  SYNTHETIC_TURF: () => icon(<path d="M4 20h16M6 20V9M10 20V7M14 20V9M18 20V7" />),
  HARD_OR_INFORMAL: () => icon(<path d="M3 17h18l-3-8H6zM9 9l-1 8M15 9l1 8" />),
  OTHER: () =>
    icon(
      <>
        <circle cx="6" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="18" cy="12" r="1" />
      </>,
    ),
} as const;
export const surfaceIcon = (surface: keyof typeof surfaces) => surfaces[surface]();

export const PitchIcon = () =>
  icon(
    <>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M12 5v14M3 9.5h3v5H3M21 9.5h-3v5h3" />
      <circle cx="12" cy="12" r="2.5" />
    </>,
  );
export const PinIcon = () =>
  icon(
    <>
      <path d="M12 21c4.5-5 7-8 7-11.5a7 7 0 0 0-14 0C5 13 7.5 16 12 21z" />
      <circle cx="12" cy="9.5" r="2.2" />
    </>,
  );
export const ClockIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>,
  );
