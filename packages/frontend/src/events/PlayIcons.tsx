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

/** Two tones: panels and patches are colored by `.play-ball`. */
export const BallIcon = () => (
  <svg className="play-icon play-ball" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.4" />
    <path
      className="play-ball__seams"
      d="M12.0 8.0L12.0 4.4M14.4 3.6L19.2 7.1M15.8 10.8L19.2 9.7M20.7 11.7L18.9 17.4M14.4 15.2L16.5 18.1M15.0 20.2L9.0 20.2M9.6 15.2L7.5 18.1M5.1 17.4L3.3 11.7M8.2 10.8L4.8 9.7M4.8 7.1L9.6 3.6"
    />
    <path d="M12.0 8.0L15.8 10.8L14.4 15.2L9.6 15.2L8.2 10.8zM12.0 4.4L14.4 3.6L14.3 1.9L9.7 1.9L9.6 3.6zM19.2 9.7L20.7 11.7L22.4 11.1L20.9 6.6L19.2 7.1zM16.5 18.1L15.0 20.2L16.1 21.6L19.8 18.8L18.9 17.4zM7.5 18.1L5.1 17.4L4.2 18.8L7.9 21.6L9.0 20.2zM4.8 9.7L4.8 7.1L3.1 6.6L1.6 11.1L3.3 11.7z" />
  </svg>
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
const solid = (path: string) => (
  <svg className="play-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d={path} />
  </svg>
);
const surfaces = {
  NATURAL_GRASS: () =>
    solid(
      "M12 21c-2.6-3-3.6-8.5 0-15 3.6 6.5 2.6 12 0 15zM10.3 20.8C5.8 19.8 3 15.5 3 9.5c4.7 2 7 6 7.3 11.3zM13.7 20.8C18.2 19.8 21 15.5 21 9.5c-4.7 2-7 6-7.3 11.3z",
    ),
  SYNTHETIC_TURF: () =>
    solid(
      "M2 4h2.5v9H2zM6.4 4h2.5v9H6.4zM10.8 4h2.5v9h-2.5zM15.2 4h2.5v9h-2.5zM19.5 4H22v9h-2.5zM2 14.5h20V17H2zM2 18.5h20V21H2z",
    ),
  HYBRID: () =>
    icon(<path d="M4 4h16v16H4zM4 12l8-8M4 20 20 4M12 20l8-8M12 4l8 8M4 4l16 16M4 12l8 8" />),
  HARD_OR_INFORMAL: () => solid("M6.5 5h11L21 15H3zM2 16.5h20V20H2z"),
  OTHER: () =>
    solid(
      "M6 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM18 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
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
export const CheckIcon = () => icon(<path d="m5 12.5 4.5 4.5L19 7" />);
export const MapIcon = () => icon(<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />);
export const ShirtIcon = () =>
  icon(<path d="M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3c-1 2-7 2-8 0z" />);
export const LevelIcon = () => icon(<path d="M5 20v-6M12 20V9M19 20V4" strokeWidth="2.4" />);
export const HoomaIcon = () => icon(<path d="m3 11 9-7 9 7M5 10v10h14V10M10 20v-6h4v6" />);
export const RepeatIcon = () =>
  icon(<path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5" />);
export const TicketIcon = () =>
  icon(<path d="M3 7h18v3.5a1.7 1.7 0 0 0 0 3V17H3v-3.5a1.7 1.7 0 0 0 0-3zM14 7v10" />);
export const RefereeIcon = () =>
  icon(
    <>
      <rect x="5" y="4" width="9" height="13" rx="1.5" />
      <path d="M10 20h9V8" />
    </>,
  );
