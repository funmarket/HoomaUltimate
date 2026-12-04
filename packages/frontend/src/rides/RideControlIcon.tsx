import type { ReactNode } from "react";

const paths = {
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </>
  ),
  plus: (
    <>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </>
  ),
  chevronRight: <path d="m9 18 6-6-6-6" />,
} as const;

// Lucide 0.456.0 control geometry. See LUCIDE-LICENSE.txt.
export function RideControlIcon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <RideIconOutline size={size} strokeWidth={2}>
      {paths[name]}
    </RideIconOutline>
  );
}

export function RideIconOutline({
  size,
  strokeWidth,
  children,
}: {
  size: number;
  strokeWidth: number;
  children: ReactNode;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}
