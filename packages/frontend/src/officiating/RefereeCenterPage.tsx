import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  refereeCenterDestinations,
  refereeCenterLifecycleSchema,
  refereeCenterPageSchema,
  type RefereeCenterLifecycle,
  type RefereeCenterPageData,
} from "@hooma/contracts/officiating";
import { TeamBadge } from "@hooma/ui/team";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import "@fontsource/saira-semi-condensed/latin-700.css";
import { useHoomaFrontend } from "../context";
import { request } from "../http";
import { RefereeHireDesk } from "./RefereeHireDesk";
import { refereeFixtureHref, refereeLocalDay } from "./referee-center-path";
import {
  refereeCenterArabic,
  refereeCenterEnglish,
  type RefereeCenterCopy,
} from "./referee-center-copy";
import "./referee-center.css";

type Destination = (typeof refereeCenterDestinations)[number];
type Fixture = RefereeCenterPageData["items"][number];
const root = "/referee/center";

function calendarMonth(value: string | null) {
  const match = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(value ?? "");
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, 1);
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export function RefereeCenterPage({
  destination,
  signedIn,
}: {
  destination: Destination;
  signedIn: boolean;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const { language } = useHoomaTranslation();
  const arabic = language === "ar";
  const copy = arabic ? refereeCenterArabic : refereeCenterEnglish;
  const [params] = useSearchParams();
  const scope = params.toString();
  const returnTo = `${root}/${destination}${scope ? `?${scope}` : ""}`;
  const signInHref = authenticationHref(returnTo);
  return (
    <div className="hooma-lane--content referee-center" dir="ltr" lang={language}>
      <header className="referee-center__header">
        <Link className="hooma-outline-control hooma-action" to="/profile" dir="auto">
          {copy.profile}
        </Link>
        <h1 dir={arabic ? "rtl" : "ltr"}>{copy.title}</h1>
      </header>
      {!signedIn ? (
        <section className="panel referee-center__section">
          <p dir="auto">{copy.signIn}</p>
          {signInHref ? (
            <a href={signInHref} className="hooma-outline-control hooma-action">
              {copy.signInAction}
            </a>
          ) : null}
        </section>
      ) : (
        <>
          <nav className="referee-center__nav" aria-label={copy.title}>
            {refereeCenterDestinations.map((tab) => (
              <Link
                className="hooma-outline-control hooma-action"
                to={`${root}/${tab}${tab === "calendar" && params.get("month") ? `?month=${encodeURIComponent(params.get("month")!)}` : ""}`}
                aria-current={tab === destination ? "page" : undefined}
                dir="auto"
                key={tab}
              >
                {copy[tab]}
              </Link>
            ))}
          </nav>
          {destination === "desk" ? <RefereeHireDesk arabic={arabic} /> : null}
          <CenterResults
            key={`${destination}:${scope}`}
            destination={destination}
            copy={copy}
            language={language}
          />
        </>
      )}
    </div>
  );
}

function CenterResults({
  destination,
  copy,
  language,
}: {
  destination: Destination;
  copy: RefereeCenterCopy;
  language: string;
}) {
  const { transport } = useHoomaFrontend();
  const [params, setParams] = useSearchParams();
  const monthParam = params.get("month");
  const month = useMemo(() => calendarMonth(monthParam), [monthParam]);
  const monthKey = refereeLocalDay(month).slice(0, 7);
  const dayParam = params.get("day");
  const dayParts =
    dayParam && dayParam.startsWith(`${monthKey}-`) && /^\d{4}-\d{2}-\d{2}$/.test(dayParam)
      ? dayParam.split("-").map(Number)
      : null;
  const day = dayParts ? new Date(dayParts[0]!, dayParts[1]! - 1, dayParts[2]!) : null;
  const selectedDay = day && refereeLocalDay(day) === dayParam ? day : null;
  const parsedFilter = refereeCenterLifecycleSchema.safeParse(params.get("status"));
  const lifecycle = parsedFilter.success ? parsedFilter.data : null;
  const from = destination === "calendar" ? (selectedDay ?? month).toISOString() : null;
  const until =
    destination === "calendar"
      ? (selectedDay
          ? new Date(selectedDay.getFullYear(), selectedDay.getMonth(), selectedDay.getDate() + 1)
          : new Date(month.getFullYear(), month.getMonth() + 1, 1)
        ).toISOString()
      : null;
  const [data, setData] = useState<RefereeCenterPageData | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ destination });
    if (destination === "my-games" && lifecycle) query.set("lifecycle", lifecycle);
    if (from && until) {
      query.set("from", from);
      query.set("until", until);
    }
    if (cursor) query.set("cursor", cursor);
    setStatus("loading");
    void request<unknown>(transport, `/api/v1/officiating/center?${query}`, {
      signal: controller.signal,
    })
      .then((raw) => refereeCenterPageSchema.parse(raw))
      .then((page) => {
        if (controller.signal.aborted) return;
        setData((prior) => ({
          ...page,
          items:
            cursor && prior
              ? [
                  ...new Map(
                    [...prior.items, ...page.items].map((item) => [item.id, item]),
                  ).values(),
                ]
              : page.items,
        }));
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [transport, destination, lifecycle, from, until, cursor, retry]);

  function moveMonth(offset: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    setParams({ month: refereeLocalDay(next).slice(0, 7) });
  }

  const groups = new Map<string, { label: string; day?: string; items: Fixture[] }>();
  for (const item of data?.items ?? []) {
    const date = item.scheduledAt ? new Date(item.scheduledAt) : null;
    const calendarDay = destination === "calendar" && date ? refereeLocalDay(date) : undefined;
    const label =
      destination === "desk"
        ? item.lifecycle === "INVITED"
          ? copy.invitations
          : item.lifecycle === "LIVE"
            ? copy.liveAttention
            : item.lifecycle === "AWAITING_REPORT"
              ? copy.awaiting
              : item.context.type === "PRIVATE"
                ? copy.nextPrivate
                : copy.nextAssigned
        : destination === "calendar"
          ? (date?.toLocaleDateString(language, { dateStyle: "full" }) ?? copy.unscheduled)
          : destination === "record"
            ? item.context.type === "PRIVATE"
              ? copy.private
              : copy.competition
            : copy[destination];
    const key = calendarDay ?? label;
    const existing = groups.get(key);
    if (existing) existing.items.push(item);
    else groups.set(key, { label, ...(calendarDay && { day: calendarDay }), items: [item] });
  }

  return (
    <section
      className="referee-center__section"
      aria-label={copy[destination]}
      aria-busy={status === "loading"}
    >
      {destination === "desk" && data?.canCreatePrivate ? (
        <Link className="hooma-outline-control hooma-action" to="/referee/private/new" dir="auto">
          {copy.create}
        </Link>
      ) : null}
      {destination === "calendar" ? (
        <div className="referee-center__section">
          <div className="referee-center__month">
            <button
              className="hooma-outline-control hooma-action"
              type="button"
              aria-label={copy.prev}
              onClick={() => moveMonth(-1)}
            >
              ‹
            </button>
            <h2 dir="auto">
              {month.toLocaleDateString(language, { month: "long", year: "numeric" })}
            </h2>
            <button
              className="hooma-outline-control hooma-action"
              type="button"
              aria-label={copy.next}
              onClick={() => moveMonth(1)}
            >
              ›
            </button>
          </div>
          {selectedDay ? (
            <button
              className="hooma-outline-control hooma-action"
              type="button"
              onClick={() => setParams({ month: monthKey })}
              dir="auto"
            >
              {copy.month}
            </button>
          ) : null}
        </div>
      ) : null}
      {destination === "my-games" ? (
        <label className="hooma-field">
          <span dir="auto">{copy.filter}</span>
          <select
            value={lifecycle ?? ""}
            aria-label={copy.filter}
            dir="auto"
            onChange={(event) =>
              setParams(event.target.value ? { status: event.target.value } : {})
            }
          >
            <option value="">{copy.all}</option>
            {refereeCenterLifecycleSchema.options.map((value) => (
              <option key={value} value={value}>
                {copy[value]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {data?.record ? (
        <dl className="referee-center__counts" aria-label={copy.record}>
          <div>
            <dt dir="auto">{copy.competition}</dt>
            <dd>{data.record.competitionReports}</dd>
          </div>
          <div>
            <dt dir="auto">{copy.private}</dt>
            <dd>{data.record.privateReports}</dd>
          </div>
        </dl>
      ) : null}
      {[...groups].map(([key, group]) => (
        <section className="referee-center__section" key={key}>
          {destination === "my-games" ? null : group.day && !selectedDay ? (
            <h3>
              <Link
                className="hooma-outline-control hooma-action"
                dir="auto"
                to={`${root}/calendar?month=${monthKey}&day=${group.day}`}
              >
                {group.label}
              </Link>
            </h3>
          ) : (
            <h3 dir="auto">{group.label}</h3>
          )}
          <ul className="referee-center__list">
            {group.items.map((item) => (
              <RefereeFixtureCard key={item.id} item={item} copy={copy} language={language} />
            ))}
          </ul>
        </section>
      ))}
      {status === "ready" && !data?.items.length ? <p dir="auto">{copy.empty}</p> : null}
      {status === "loading" ? (
        <p role="status" dir="auto">
          {copy.load}
        </p>
      ) : null}
      {status === "error" ? (
        <div role="alert">
          <p dir="auto">{copy.failure}</p>
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            dir="auto"
          >
            {copy.retry}
          </button>
        </div>
      ) : null}
      {status === "ready" && data?.nextCursor ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          onClick={() => setCursor(data.nextCursor ?? undefined)}
          dir="auto"
        >
          {copy.more}
        </button>
      ) : null}
    </section>
  );
}

function boardLabel(lifecycle: RefereeCenterLifecycle, copy: RefereeCenterCopy) {
  return lifecycle === "INVITED" ? copy.RESPOND : lifecycle === "LIVE" ? copy.RESUME : copy.OPEN;
}

function RefereeFixtureCard({
  item,
  copy,
  language,
}: {
  item: Fixture;
  copy: RefereeCenterCopy;
  language: string;
}) {
  const when = item.scheduledAt ?? item.confirmedAt;
  return (
    <li className="referee-center__fixture">
      <div className="referee-center__fixture-meta">
        <small dir="auto">{copy[item.context.type]}</small>
        <small dir="auto" data-lifecycle={item.lifecycle}>
          {copy[item.lifecycle]}
        </small>
      </div>
      <Link className="referee-center__fixture-link" to={refereeFixtureHref(item.context)}>
        {item.title ? (
          <strong dir="auto">{item.title}</strong>
        ) : (
          <span className="referee-center__sides">
            <span className="referee-center__side">
              {item.home ? (
                <TeamBadge
                  src={item.home.badgeUrl}
                  name={item.home.name}
                  className="referee-center__crest"
                />
              ) : null}
              <bdi>{item.home?.name ?? "–"}</bdi>
            </span>
            <span dir="auto">{copy.vs}</span>
            <span className="referee-center__side">
              {item.away ? (
                <TeamBadge
                  src={item.away.badgeUrl}
                  name={item.away.name}
                  className="referee-center__crest"
                />
              ) : null}
              <bdi>{item.away?.name ?? "–"}</bdi>
            </span>
          </span>
        )}
        <span className="referee-center__action" dir="auto">
          {boardLabel(item.lifecycle, copy)} <span aria-hidden="true">→</span>
        </span>
      </Link>
      <div className="referee-center__fixture-meta">
        {when ? (
          <time dateTime={when} dir="auto">
            {new Date(when).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" })}
          </time>
        ) : (
          <small dir="auto">{copy.unscheduled}</small>
        )}
        {item.venueLabel ? <small dir="auto">{item.venueLabel}</small> : null}
      </div>
    </li>
  );
}
