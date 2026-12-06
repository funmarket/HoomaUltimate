import type { ReactNode } from "react";

type IconProps = { readonly size?: number; readonly className?: string };

function SvgIcon({ size = 22, className, children }: IconProps & { readonly children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="4" y="5.5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M7.5 3.5v4M16.5 3.5v4M4 9h16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function CalendarPlusIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="4" y="5.5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M7.5 3.5v4M16.5 3.5v4M4 9h16M12 11.8v4.6M9.7 14.1h4.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function PinIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M12 21s6.3-5.3 6.3-11A6.3 6.3 0 1 0 5.7 10C5.7 15.7 12 21 12 21Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.6" />
    </SvgIcon>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.65" />
      <circle cx="16.5" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.45" />
      <path
        d="M3.8 19c.45-4 2.2-6 5.2-6s4.75 2 5.2 6M14.1 14.2c2.65.1 4.3 1.7 4.8 4.8"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function UserPlusIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M3.8 19c.45-4 2.2-6 5.2-6s4.75 2 5.2 6M17 8v6M14 11h6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function PhoneIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M7.1 4.5 4.9 6.7c-.8.8-.5 3.2 1.6 6.1 2.5 3.4 5.7 5.7 8.3 6.2 1.1.2 1.8 0 2.3-.5l2.1-2.1-4.2-3.1-1.7 1.7c-1.8-.8-3.8-2.8-4.7-4.7l1.7-1.7-3.2-4.1Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 10.7v5.3M12 7.4h.01"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function ShareIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="18" cy="5" r="2.2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="6" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="18" cy="19" r="2.2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="m8 11 7.9-4.7M8 13l7.9 4.7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M5 8h14M5 12h14M5 16h9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path d="M4 4h16" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </SvgIcon>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="m9 5 7 7-7 7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function EditIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="m5 16.5-.8 3.3 3.3-.8L18 8.5 15.5 6 5 16.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="m14.7 6.8 2.5 2.5" stroke="currentColor" strokeWidth="1.6" />
    </SvgIcon>
  );
}

export function NavigationIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M12 3.5 19 20l-7-4-7 4Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function FootballIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="10" fill="#fff" />
      <path
        d="M12 7.8 16 10.7 14.5 15.4H9.5L8 10.7ZM12 2 8.1 2.8 7.5 5.2 12 7.8 16.5 5.2 15.9 2.8ZM21 7.6 18.7 7.7 16 10.7 17.7 14.8 21.5 15.1 22 11.9ZM18 20 17.7 17.8 14.5 15.4 10.7 18.2 10.8 21.9 14.6 21.7ZM3.5 17.3 6.2 17.7 9.5 15.4 8 10.7 4.1 10.3 2 12.7 2.7 15.8Z"
        fill="#111"
      />
      <path
        d="m7.5 5.2-3.4 5.1m12.4-5.1 2.2 2.5m2.8 7.4-3.8 2.7m-6.9 4.1-4.6-4.2"
        stroke="#111"
        strokeWidth="0.7"
      />
      <circle cx="12" cy="12" r="10" stroke="#777" strokeWidth="0.9" />
    </SvgIcon>
  );
}

export function HandRaiseIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M7 13.5V6.2a1.2 1.2 0 0 1 2.4 0v5.1M9.4 11.3V4.8a1.2 1.2 0 0 1 2.4 0v6.5M11.8 11.3V5.6a1.2 1.2 0 0 1 2.4 0v5.7M14.2 11.8V7.4a1.2 1.2 0 0 1 2.4 0V14a5.5 5.5 0 0 1-5.5 5.5h-.9a5 5 0 0 1-3.9-1.9L4.5 14.6a1.2 1.2 0 0 1 1.7-1.7L7 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function SeatIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="m13.2 6.8.7-2.9a1 1 0 0 1 1.2-.75l1.5.35a1 1 0 0 1 .75 1.2l-.7 2.9ZM4 16.3h5.5l2.7-7.7a1.9 1.9 0 0 1 2.2-1.2l1.4.35a1.7 1.7 0 0 1 1.1 2.2l-3.4 9.1a1.8 1.8 0 0 1-1.7 1.15H4.7l-2-1.2a1.45 1.45 0 0 1 1.3-2.7ZM9.5 16.3l4.35 1.2M20.2 11.7v5.2m-2.6-2.6h5.2"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function FuelIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M5 20.5V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5v15M4 20.5h11"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M7.5 8h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M14 10h1.8a1.7 1.7 0 0 1 1.7 1.7V16a1.5 1.5 0 0 0 3 0V9l-2.6-2.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function CrosshairIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="6.5" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <path
        d="M12 2.5v3.2M12 18.3v3.2M2.5 12h3.2M18.3 12h3.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </SvgIcon>
  );
}

export function CarIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M5 16.5v-4l1.6-4.2A2 2 0 0 1 8.5 7h7a2 2 0 0 1 1.9 1.3L19 12.5v4M4 12.5h16"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 16.5v2h3v-2M16 16.5v2h3v-2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="14.3" r="0.9" fill="currentColor" />
      <circle cx="16" cy="14.3" r="0.9" fill="currentColor" />
    </SvgIcon>
  );
}
