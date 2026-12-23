import { useState, type ReactNode } from "react";
import { CalendarIcon, CarIcon, FootballIcon, PinIcon, ShareIcon } from "../ui/HoomaIcons";

export function nowCardLocale(language: string): string {
  return language === "ar" ? "ar-u-nu-latn" : language;
}

export function NowCardHeader({
  icon,
  label,
  href,
  copy,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly href: string;
  readonly copy: {
    readonly shareLink: string;
    readonly linkCopied: string;
    readonly copyError: string;
  };
}) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  async function copyLink() {
    setResult(null);
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <header className="community-now__announcement">
      <p className="community-now__type">
        {icon}
        <span>{label}</span>
      </p>
      {href ? (
        <button
          type="button"
          className="hooma-touch-action community-now__share"
          aria-label={copy.shareLink}
          onClick={() => void copyLink()}
        >
          <ShareIcon size={22} />
        </button>
      ) : null}
      <p className="community-now__copy-status" role="status">
        {result === "copied" ? copy.linkCopied : result === "failed" ? copy.copyError : null}
      </p>
    </header>
  );
}

export function NowCardCover({
  url,
  secondary,
  fallback,
  lastResort,
  lazy,
}: {
  readonly url: string | null;
  readonly secondary?: string | null;
  readonly fallback: string;
  readonly lastResort?: string;
  readonly lazy?: boolean;
}) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const src = [url, secondary, fallback, lastResort].find(
    (candidate) => candidate && !failed.includes(candidate),
  );
  return (
    <div className="community-now__banner">
      {src ? (
        <img
          src={src}
          alt=""
          decoding="async"
          loading={lazy ? "lazy" : undefined}
          onError={() => setFailed((urls) => [...urls, src])}
        />
      ) : null}
    </div>
  );
}

export function NowCardTime({
  at,
  end,
  timeZone,
  locale,
  label,
  relativeTo,
}: {
  readonly at: string;
  readonly end?: string | null;
  readonly timeZone?: string | null;
  readonly locale: string;
  readonly label: string;
  readonly relativeTo?:
    { readonly scheduledAt: string; readonly timeZone?: string | null } | undefined;
}) {
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const start = new Date(at);
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: zone });
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: zone });
  const crossesDay = end && date.format(start) !== date.format(new Date(end));
  const clock = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    ...(crossesDay ? { day: "numeric", month: "short" } : {}),
    timeZone: zone,
  });
  const zoneLabel = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "short" })
    .formatToParts(start)
    .find(({ type }) => type === "timeZoneName")?.value;

  const time = (
    <time dateTime={at}>{end ? clock.formatRange(start, new Date(end)) : clock.format(start)}</time>
  );
  if (relativeTo) {
    const matchDay = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: relativeTo.timeZone ?? undefined,
    }).format(new Date(relativeTo.scheduledAt));
    return (
      <p>
        {label} ·{" "}
        {!crossesDay && matchDay !== date.format(start) ? <>{date.format(start)} · </> : null}
        {time}
        {zoneLabel ? (
          <>
            {" "}
            · <bdi>{zoneLabel}</bdi>
          </>
        ) : null}
      </p>
    );
  }

  return (
    <div className="community-now__schedule">
      <div className="community-now__date">
        <strong>{date.format(start)}</strong>
        <span>{day.format(start)}</span>
      </div>
      <div className="community-now__clock">
        {time}
        <span>
          {label}
          {zoneLabel ? (
            <>
              {" "}
              · <bdi>{zoneLabel}</bdi>
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}

function NowCardIcon({ kind }: { readonly kind: string }) {
  return (
    <>
      {kind !== "PLAY_MATCH" &&
      kind !== "PITCH_RENTAL" &&
      kind !== "RIDE_NEEDED" &&
      kind !== "RIDE_OFFERED" ? (
        kind === "TEAM_GAME" ? (
          <FootballIcon size={20} />
        ) : (
          <CalendarIcon size={20} />
        )
      ) : kind === "RIDE_NEEDED" || kind === "RIDE_OFFERED" ? (
        <CarIcon size={20} />
      ) : (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {kind === "PLAY_MATCH" ? (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8l4 3-1.5 4.5h-5L8 11l4-3V3m4 8 4.5-1.5m-6 6 3 3.5m-8-3.5L6.5 19M8 11 3.5 9.5" />
            </>
          ) : (
            <>
              <rect x="2.5" y="5" width="19" height="14" rx="1.5" />
              <path d="M12 5v14M2.5 9H6v6H2.5m19-6H18v6h3.5" />
              <circle cx="12" cy="12" r="2.5" />
            </>
          )}
        </svg>
      )}
    </>
  );
}

export function NowCardFrame({
  kind,
  label,
  href,
  copy,
  cover,
  children,
}: {
  readonly kind: string;
  readonly label: string;
  readonly href: string;
  readonly copy: Parameters<typeof NowCardHeader>[0]["copy"];
  readonly cover: Parameters<typeof NowCardCover>[0];
  readonly children: ReactNode;
}) {
  return (
    <article className="community-now__card" data-kind={kind}>
      <NowCardCover key={cover.url ?? cover.fallback} {...cover} />
      <NowCardHeader
        key={href}
        icon={<NowCardIcon kind={kind} />}
        label={label}
        href={href}
        copy={copy}
      />
      <div className="community-now__body">{children}</div>
    </article>
  );
}

export function NowCardVenueTitle({
  venue,
  title,
}: {
  readonly venue?: string | null;
  readonly title: string;
}) {
  return venue ? (
    <>
      <h3 className="community-now__place">
        <PinIcon size={20} />
        <bdi>{venue}</bdi>
      </h3>
      {title !== venue ? <p dir="auto">{title}</p> : null}
    </>
  ) : (
    <h3 dir="auto">{title}</h3>
  );
}

export function NowCardRideRoute({
  pickup,
  destination,
  caption,
}: {
  readonly pickup: string | null;
  readonly destination: string;
  readonly caption: string;
}) {
  return pickup ? (
    <>
      <h3 className="community-now__place community-now__route">
        <PinIcon size={20} />
        <bdi>{pickup}</bdi>
        <span aria-hidden="true">→</span>
        <bdi>{destination}</bdi>
      </h3>
      <p>{caption}</p>
    </>
  ) : (
    <h3 dir="auto">{destination}</h3>
  );
}
