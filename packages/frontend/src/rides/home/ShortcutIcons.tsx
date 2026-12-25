import type { ReactNode } from "react";

/** Drawings Lucide does not have, on its own 2px round-capped line. */
function LineIcon({ width, children }: { readonly width: number; readonly children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${width} 24`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** A football stadium with its flags flying: match day. */
export function StadiumIcon() {
  return (
    <LineIcon width={32}>
      <ellipse cx="16" cy="12" rx="13" ry="4" />
      <ellipse cx="16" cy="12.2" rx="8" ry="1.7" />
      <path d="M3 12v6.5c0 2.2 5.8 4 13 4s13-1.8 13-4V12" />
      <path d="M12.5 22.3v-4.3h7v4.3" />
      <path d="M6 9.3V4l3.5 1.3L6 6.6M16 8V1.5l3.5 1.3L16 4.1M26 9.3V4l3.5 1.3L26 6.6" />
    </LineIcon>
  );
}

/** The pickup point under a target, with Lucide's own cross hairs and a solid centre. */
export function TargetIcon() {
  return (
    <LineIcon width={24}>
      <path d="M2 12h3M19 12h3M12 2v3M12 19v3" />
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </LineIcon>
  );
}

/** A saloon car seen from the side. */
export function SedanIcon() {
  return (
    <LineIcon width={56}>
      <path d="M9.5 19H5.2C3.4 19 2.5 18 2.5 16.3v-2.5c0-1.7.9-2.7 2.6-3.1l7.4-1.3 5.7-3.7C20.3 4.4 22.6 4 25 4h4.5c3 0 5.3.6 7.7 2.1l5.8 3.6 6.3 1.1c2.6.5 4.2 1.9 4.2 4.2v1.7c0 1.5-.9 2.3-2.4 2.3h-1.3M19.3 19h20.7" />
      <path d="M16.5 10l4-2.5c1.5-.9 3-1.2 4.7-1.2h4.2c2.4 0 4.3.5 6.1 1.6l3.2 2.1zM28 6.3V10M31 13h2.2" />
      <circle cx="14.4" cy="19" r="3.4" />
      <circle cx="45" cy="19" r="3.4" />
    </LineIcon>
  );
}
