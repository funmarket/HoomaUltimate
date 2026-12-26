/** The small drawings on the Driver Card. */
function Icon({ children }: { readonly children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const CAR =
  "M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11a2 2 0 0 1 1.5 1.9V18a1 1 0 0 1-1 1h-1.3a1 1 0 0 1-1-1v-1H6.8v1a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-5.1A2 2 0 0 1 5 11zm2.2 0h9.6l-1.3-3.5h-7zM7 15.2a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6zm10 0a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z";

export const CarIcon = () => (
  <Icon>
    <path d={CAR} />
  </Icon>
);

/** The line under the HOOMA name, with its ball. */
export const Swoosh = () => (
  <svg viewBox="0 0 114 14" aria-hidden="true" focusable="false">
    <path d="M1 12C20 5 36 4 50 7c20 4 42 5 63-3-18 12-44 12-64 7C33 7 18 8 1 12z" />
    <circle cx="51" cy="7.500" r="4.200" />
  </svg>
);

/** The gold tab on the card's edge, with the car on it. */
export const CardTab = () => (
  <svg className="driver-licence__tab" viewBox="0 0 54 32" aria-hidden="true" focusable="false">
    <path
      className="driver-licence__gold"
      d="M17 0h24q3 0 5 2l6 6q2 2 1 5l-6 15q-1.500 4-6 4H0L11 4q1.500-4 6-4z"
    />
    <path transform="translate(13.500 2.500) scale(1.12)" d={CAR} />
  </svg>
);

export const WheelIcon = () => (
  <Icon>
    <path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2.400a7.600 7.600 0 0 0-7.400 6c2-.900 4.600-1.400 7.400-1.4s5.400.5 7.400 1.4a7.600 7.600 0 0 0-7.400-6zM4.500 13a7.600 7.600 0 0 0 6.3 6.500V16c0-1.700-1.600-3-3.8-3zm15 0H17c-2.200 0-3.8 1.3-3.8 3v3.500a7.600 7.600 0 0 0 6.3-6.5z" />
  </Icon>
);

export const PeopleIcon = () => (
  <Icon>
    <path d="M12 5a3.200 3.200 0 1 1 0 6.400A3.200 3.200 0 0 1 12 5zM5 7.500a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600zm14 0a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.6zM6.500 18.500c0-3.200 2.500-5.500 5.500-5.500s5.500 2.3 5.5 5.5zM1.500 17c0-2.3 1.6-4 3.500-4 .8 0 1.5.2 2.1.700A7 7 0 0 0 5 17zm17.5 0a7 7 0 0 0-2.100-3.300c.6-.5 1.3-.700 2.1-.700 1.9 0 3.500 1.7 3.500 4z" />
  </Icon>
);

/** Two shields: the record, and what was kept of it. */
export const ShieldsIcon = () => (
  <svg viewBox="0 0 36 24" aria-hidden="true" focusable="false">
    <path d="M9.500 1l8 2.800V12c0 5-3.200 8.700-8 11-4.800-2.300-8-6-8-11V3.800z" />
    <path className="driver-licence__tick" d="M6 12l2.500 2.500 4.500-5" stroke="#dfe3e2" />
    <path
      className="driver-licence__mint"
      d="M26 1l8.500 2.800V12c0 5-3.500 8.700-8.500 11-5-2.300-7.500-6-7.500-11V3.800z"
    />
    <path className="driver-licence__tick" d="M22 12l3 3 5.500-6" stroke="#0c1712" />
  </svg>
);

/** The two small marks on the plate's blue strip. */
export const PlateMarks = () => (
  <svg viewBox="0 0 15 35" aria-hidden="true" focusable="false">
    <circle cx="7.500" cy="11" r="3.200" strokeDasharray="1.200 .8" />
    <path d="M4.800 26.500v-4.200l2.700-2.100 2.700 2.100v4.200z" />
  </svg>
);
