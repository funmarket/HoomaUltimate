import type { SVGProps } from "react";

export interface YellowCardIconProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  readonly size?: number;
  /** Accessible name; without it the icon is decorative and hidden from assistive technology. */
  readonly title?: string;
}

/**
 * A referee's yellow card. The card is drawn in its real colour with a dark outline so it stays
 * recognisable on both light and dark surfaces; it is an object, not a themable status tint.
 */
export function YellowCardIcon({ className, size = 24, title, ...props }: YellowCardIconProps) {
  return (
    <svg
      {...props}
      {...(title ? { role: "img" as const } : { "aria-hidden": true as const })}
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {title ? <title>{title}</title> : null}
      <rect
        x="6.2"
        y="2.6"
        width="11.6"
        height="18.8"
        rx="2"
        transform="rotate(8 12 12)"
        fill="#fcd116"
        stroke="#1b1b1b"
        strokeWidth="1.4"
      />
    </svg>
  );
}
