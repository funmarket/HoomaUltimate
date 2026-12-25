/** The small drawings on the Driver Card. */
function Icon({ children }: { readonly children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const CarIcon = () => (
  <Icon>
    <path d="M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11a2 2 0 0 1 1.5 1.9V18a1 1 0 0 1-1 1h-1.3a1 1 0 0 1-1-1v-1H6.8v1a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-5.1A2 2 0 0 1 5 11zm2.2 0h9.6l-1.3-3.5h-7zM7 15.2a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6zm10 0a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z" />
  </Icon>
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

export const ShieldIcon = () => (
  <Icon>
    <path d="M12 2.500l8 3v6c0 5-3.4 8.6-8 10-4.600-1.400-8-5-8-10v-6z" />
    <path className="driver-licence__tick" d="M8 12l2.800 2.800L16.300 9.300" />
  </Icon>
);
