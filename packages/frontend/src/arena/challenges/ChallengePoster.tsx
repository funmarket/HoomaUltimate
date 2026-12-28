import { useId } from "react";
import { shortName } from "../athlete-name";
import { useArenaPicture } from "../use-arena-picture";
import "@fontsource/poppins/latin-900-italic.css";
import "./challenge-poster.css";

type Athlete = {
  readonly displayName: string;
  readonly nickname: string | null;
  readonly photoUrl: string | null;
  /** Drawn in the corner instead of an initial. */
  readonly mark?: string;
};

const CONFETTI = [
  [36, 372, "#ffd447", 35],
  [86, 742, "#ffd447", 28],
  [668, 315, "#ffd447", -30],
  [960, 322, "#ff5fc8", -35],
  [1550, 335, "#ffd447", 40],
  [920, 728, "#37d2ff", 38],
  [1525, 740, "#ff5fc8", -40],
  [1580, 515, "#37d2ff", 20],
] as const;
const BOLT = "912,0 836,262 884,250 806,492 852,486 786,690 822,682 728,971";
const RAYS = [-30, -18, -8, 4, 16, 28]
  .map((d) => `M810 520L-200 ${520 + d * 22}M810 520L1819 ${520 - d * 22}`)
  .join("");

/** The owner's versus artwork, drawn so any two athletes fit it. */
export function ChallengePoster({
  left,
  right,
  label,
}: {
  readonly left: Athlete;
  readonly right: Athlete;
  /** What they do, or how it ended. */
  readonly label: string;
}) {
  // Several stand on one page, and each needs its own colours and cut-outs.
  const id = `poster${useId().replace(/\W/g, "")}`;
  const url = (name: string) => `url(#${id}-${name})`;
  const [one, other] = [shortName(left), shortName(right)];
  return (
    <svg
      className="challenge-poster"
      viewBox="0 0 1619 971"
      role="img"
      aria-label={`${one} against ${other}, ${label}`}
    >
      <defs>
        <radialGradient id={`${id}-left`} cx=".35" cy=".55" r=".85">
          <stop offset="0" stopColor="#ff1f86" />
          <stop offset=".6" stopColor="#d3005f" />
          <stop offset="1" stopColor="#3d0038" />
        </radialGradient>
        <radialGradient id={`${id}-right`} cx=".65" cy=".55" r=".85">
          <stop offset="0" stopColor="#0c86ff" />
          <stop offset=".6" stopColor="#0049c9" />
          <stop offset="1" stopColor="#05103f" />
        </radialGradient>
        <linearGradient id={`${id}-one`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff5b8f" />
          <stop offset="1" stopColor="#e0003c" />
        </linearGradient>
        <linearGradient id={`${id}-other`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#55d4ff" />
          <stop offset="1" stopColor="#0a6fe8" />
        </linearGradient>
        <linearGradient id={`${id}-pill`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7a0f55" />
          <stop offset="1" stopColor="#0f3a9c" />
        </linearGradient>
        <filter id={`${id}-glow`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <clipPath id={`${id}-cut-one`}>
          <circle cx="383" cy="558" r="248" />
        </clipPath>
        <clipPath id={`${id}-cut-other`}>
          <circle cx="1222" cy="558" r="248" />
        </clipPath>
      </defs>
      <rect width="1619" height="971" fill={url("right")} />
      <polygon points={`0,0 ${BOLT} 0,971`} fill={url("left")} />
      <path d={RAYS} stroke="#fff" strokeWidth="26" opacity=".09" />
      {CONFETTI.map(([x, y, fill, turn]) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="40"
          height="17"
          rx="3"
          fill={fill}
          transform={`rotate(${turn} ${x + 20} ${y + 8})`}
        />
      ))}
      <polyline points={BOLT} fill="none" stroke="#fff" strokeWidth="34" filter={url("glow")} />
      <polyline points={BOLT} fill="none" stroke="#fff" strokeWidth="13" strokeLinejoin="bevel" />
      <Corner athlete={left} cx={383} cut={url("cut-one")} glow={url("glow")} colour="#ff2d93" />
      <Corner
        athlete={right}
        cx={1222}
        cut={url("cut-other")}
        glow={url("glow")}
        colour="#1f9bff"
      />
      <circle cx="808" cy="548" r="118" fill="#1a0f52" />
      <circle
        cx="808"
        cy="548"
        r="120"
        fill="none"
        stroke="#c94bff"
        strokeWidth="22"
        filter={url("glow")}
      />
      <circle cx="808" cy="548" r="120" fill="none" stroke="#fff" strokeWidth="6" />
      <text x="806" y="592" fontSize="130" fill="#fff" stroke="#14041f" strokeWidth="12">
        VS
      </text>
      <Name text={one} x={405} room={570} fill={url("one")} />
      <text x="808" y="222" fontSize="140" fill="#fff" stroke="#14041f" strokeWidth="26">
        VS
      </text>
      <Name text={other} x={1250} room={570} fill={url("other")} />
      <rect
        x="478"
        y="836"
        width="668"
        height="94"
        rx="47"
        fill={url("pill")}
        stroke="#cfe0ff"
        strokeWidth="5"
      />
      <text x="812" y="903" fontSize="58" fill="#fff" {...fitted(label.toUpperCase(), 58, 600)}>
        {label.toUpperCase()}
      </text>
    </svg>
  );
}

/** Roughly how wide the poster's heavy letters stand, against their size. */
const letter = (one: string) => (/[I .·:!'|-]/.test(one) ? 0.4 : /[MW]/.test(one) ? 0.95 : 0.72);

/** Squeezes words that would run past the room they have. */
function fitted(words: string, size: number, room: number) {
  const wide = [...words].reduce((sum, one) => sum + letter(one), 0) * size;
  return wide > room ? { textLength: room, lengthAdjust: "spacingAndGlyphs" } : {};
}

const NAME_SIZE = 205;

function Name({
  text,
  x,
  room,
  fill,
}: {
  readonly text: string;
  readonly x: number;
  readonly room: number;
  readonly fill: string;
}) {
  const words = text.toUpperCase();
  const shared = { x, y: 222, fontSize: NAME_SIZE, ...fitted(words, NAME_SIZE, room) };
  return (
    <>
      <text
        {...shared}
        fill="#14041f"
        stroke="#14041f"
        strokeWidth="34"
        transform="translate(0 12)"
      >
        {words}
      </text>
      <text {...shared} fill={fill} stroke="#fff" strokeWidth="9">
        {words}
      </text>
    </>
  );
}

function Corner({
  athlete,
  cx,
  cut,
  glow,
  colour,
}: {
  readonly athlete: Athlete;
  readonly cx: number;
  readonly cut: string;
  readonly glow: string;
  readonly colour: string;
}) {
  const photo = useArenaPicture(athlete.photoUrl);
  return (
    <>
      {photo ? (
        <image
          href={photo}
          x={cx - 248}
          y="310"
          width="496"
          height="496"
          clipPath={cut}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <>
          <circle cx={cx} cy="558" r="248" fill="#0b1a4a" />
          <text x={cx} y="650" fontSize="260" fill="#fff">
            {athlete.mark ?? shortName(athlete).slice(0, 1).toUpperCase()}
          </text>
        </>
      )}
      <circle cx={cx} cy="558" r="262" fill="none" stroke={colour} strokeWidth="30" filter={glow} />
      <circle cx={cx} cy="558" r="256" fill="none" stroke="#fff" strokeWidth="11" />
      <circle cx={cx} cy="558" r="267" fill="none" stroke={colour} strokeWidth="9" />
    </>
  );
}
