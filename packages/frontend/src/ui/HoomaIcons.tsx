import type { ReactNode } from "react";

type IconProps = { readonly size?: number; readonly className?: string };

function SvgIcon({
  size = 22,
  className,
  children,
  viewBox = "0 0 24 24",
}: IconProps & { readonly children: ReactNode; readonly viewBox?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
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
    <SvgIcon {...props} viewBox="0 0 952.432 952.432">
      {/* Owner-supplied soccer-ball-svgrepo-com.svg artwork (SVG Repo). */}
      <g fill="currentColor">
        <path d="M370.175,486.788c0-167.9,136.1-304,304-304c11.5,0,22.8,0.7,34,1.899c-2.3-2.5-11.6-7.8-14.8-9.3 c-168.601-80.6-324.9,32.7-406.8,105.2c-14.2,12.6-11.8,35,4.399,44.9c36.8,22.5,0.7,124.399-63.6,93.8 c-4-1.9-10.2-5.801-14.3-7.7c-91.7-43.5-219.8,62.7-212.8,74.1c9.6,15.601,86.8-74.6,285.4,157.3 c134.9,157.301,270.5,168.9,353,159.4c8.2-0.9,29-6.1,33.3-11.7C505.075,789.487,370.175,653.888,370.175,486.788z" />
        <path d="M927.175,371.288c-15-32.8-35.8-62-62-86.7c-27.1-25.6-58.6-45.2-93.8-58.3c-17.5-6.5-35.5-11.3-53.7-14.2 c-5-0.8-10.1-1.5-15.1-2c-5.101-0.5-10.2-0.9-15.301-1.2c-5.1-0.2-10.199-0.3-15.199-0.3s-10,0.2-14.9,0.5 c-5,0.3-9.9,0.8-14.9,1.3c-4.899,0.601-9.899,1.3-14.8,2.101c-4.899,0.8-9.8,1.8-14.7,2.899c-4.899,1.101-9.699,2.3-14.5,3.7 c-2.199,0.6-4.3,1.3-6.5,1.9c-26.5,8.199-51.5,20.3-74.5,36c-47.6,32.5-83.5,78.199-103.699,132.399 c-13.101,35.2-19,71.8-17.4,109.1c1.5,35.9,9.9,70.801,24.9,103.601s35.8,62,62,86.7c27.1,25.6,58.6,45.199,93.8,58.3 c31.3,11.7,64.1,17.6,97.2,17.6c0.8,0,1.5,0,2.3,0c27.2-0.2,54.1-4.399,80.2-12.5c26.5-8.2,51.5-20.3,74.5-36 c47.6-32.5,83.5-78.2,103.699-132.399c13.101-35.2,19-71.9,17.4-109.101C950.475,438.987,942.075,404.188,927.175,371.288z M674.175,230.588c0.2,0,0.4,0,0.5,0c-25.5,5.3-50.5,14.9-74,28.7c-1.4,0.8-2.8,1.7-4.2,2.5c-14.6-1.4-35.7-0.3-61.1,9.7 C576.375,245.088,624.575,230.588,674.175,230.588z M428.575,559.288c-15.2-51.4-14.5-108,5.699-162.101 c8.2-21.899,19.101-42.1,32.101-60.199c0.2,8.6,2.399,19.5,8.899,38.199c-16.6,32-25.8,68.5-26.8,107 c-0.5,20.7,1.4,37.7,3.2,48.601C442.975,541.188,433.575,552.987,428.575,559.288z M479.975,536.987c-10.3-28.199-8-61.399-2.8-90 c1.9-10.8,4.6-21.399,8.2-31.8c1.899-5.7,4.1-11.399,6.6-16.899c1.4-3.101,4.9-14.5,7.9-15.9l72-32.8l104.6,89.7l-17.1,101.199 l-125.101,54.7c-2.1,0.7-11.3-7.2-13.199-8.5c-4.2-3-8.101-6.2-12-9.399c-7.5-6.301-14.2-13.2-19.601-21.4 C485.475,549.788,482.375,543.487,479.975,536.987z M619.375,736.888c-11.7-2.6-23.3-6-34.8-10.3 c-35.4-13.2-66.2-33.5-91.301-58.601c13.4,6.601,28,11.5,40.101,15c30.899,29.301,65.3,45,92.2,53.301 C623.175,736.688,621.175,736.788,619.375,736.888z M748.274,699.888c-19.899,12.2-42,20.4-62.5,26c-6.8-0.4-17.5-1.4-30.5-4 c-5-1-10.3-2.2-15.899-3.8c-24-6.601-57-19.9-86.9-46.601c-6-19.5-6.6-40.699-6.2-54.5l122.7-53.6l19.2,9.3l63.5,30.7 L748.274,699.888z M722.475,416.888l-28.2,4.6l-105.1-89.999l22-49.2c27-16.2,117.6-34,117.6-34c50.9,26.399,74.2,50.7,83.2,62.2 l-26.2,96.199L722.475,416.888z M893.375,619.088c-22.2,36.8-52.8,66.6-88.4,87.7c-0.399-0.4-1.2-0.7-2.3-0.9 c-8.9-1.4-20.5-5.2-29.3-8.4l3.5-98.8l69.2-72l63.5,7.601C912.475,558.188,899.375,601.188,893.375,619.088z M911.075,509.288 l-62.5-7.5l-40.101-83.4l26.3-96.5c14.4,3.9,33.2,9.101,45.101,12.4c19.1,25.8,33.2,55.1,41.5,86.1 C923.875,452.388,916.274,489.188,911.075,509.288z" />
      </g>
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

export function FilterIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M3.5 7h8M16.5 7h4M3.5 12h3M11.5 12h9M3.5 17h10M18.5 17h2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="14" cy="7" r="2.3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="9" cy="12" r="2.3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="16" cy="17" r="2.3" stroke="currentColor" strokeWidth="1.7" />
    </SvgIcon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="m6 9 6 6 6-6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function TicketIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M4 8.5a2 2 0 0 0 0 7V18h16v-2.5a2 2 0 0 1 0-7V6H4v2.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function WalletIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M5 7.5h12.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A2.5 2.5 0 0 1 4 16.5V8a2.5 2.5 0 0 1 2.5-2.5H16"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="15.5" cy="13.5" r="1" fill="currentColor" />
    </SvgIcon>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 7.5V12l3 2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function ChecklistIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="5" y="4.5" width="14" height="16" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M9 4.5V3.5h6v1M8.8 12.2l1.7 1.7 3.2-3.4M8.8 17h6.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function ImageIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="4" y="5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="9" cy="10" r="1.4" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="m5 17 4.5-4.2 3.2 3 2.3-2 4 3.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="m8.5 12.3 2.4 2.4 4.6-4.9"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

export function GladiatorsIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="7" r="4" />
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
      </g>
    </SvgIcon>
  );
}

export function SwordsIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m14.5 17.5-11.5-11.5V3h3l11.5 11.5M13 19l6-6M16 16l4 4M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4" />
      </g>
    </SvgIcon>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 3-3 1.5-3 5M14 14.7V17c0 3 3 1.5 3 5M18 2H6v7a6 6 0 0 0 12 0Z" />
      </g>
    </SvgIcon>
  );
}

export function DumbbellIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="5.5" y="5" width="3.5" height="14" rx="1.5" />
        <rect x="15" y="5" width="3.5" height="14" rx="1.5" />
        <path d="M5.5 8H4a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 4 16h1.5M18.5 8H20a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 20 16h-1.5M9 12h6M1 12h1.5M21.5 12H23" />
      </g>
    </SvgIcon>
  );
}

export function PaletteIcon(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <g stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
        <circle cx="8" cy="10" r="1" />
        <circle cx="12" cy="7.5" r="1" />
        <circle cx="16" cy="10" r="1" />
      </g>
    </SvgIcon>
  );
}
