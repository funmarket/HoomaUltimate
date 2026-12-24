import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  refereeHireListSchema,
  refereeHireEligibleFixturesSchema,
  refereeHireRequestSchema,
  type RefereeHireDecision,
  type RefereeHireRequest,
} from "@hooma/contracts/officiating";
import { refereeUsernameSchema } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { request } from "../http";
import { refereeHireFixtureHref } from "./referee-hire-path";
import "../forms/hooma-form.css";

const endpoint = "/api/v1/officiating/hire";
type EligibleFixtures = ReturnType<typeof refereeHireEligibleFixturesSchema.parse>["items"];

/** Hiring first, then requests waiting for this person, the page's matches (children), then past requests. */
export function RefereeHireDesk({ arabic, children }: { arabic: boolean; children?: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const target = refereeUsernameSchema.safeParse(params.get("hireReferee"));
  const username = target.success ? target.data : null;
  const { transport, protectedError } = useHoomaFrontend();
  const [items, setItems] = useState<RefereeHireRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [matchType, setMatchType] = useState<"private" | "existing">("private");
  const [eligible, setEligible] = useState<EligibleFixtures | null>(null);
  const [fixtureReadFailed, setFixtureReadFailed] = useState(false);
  const [fixtureRetry, setFixtureRetry] = useState(0);
  const sent = useRef<{ username: string; note: string; key: string } | null>(null);
  const mounted = useRef(false);
  const pending = useRef(false);
  const copy = (en: string, ar: string) => (arabic ? ar : en);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    setFailed(false);
    void request<unknown>(transport, endpoint, { signal: abort.signal })
      .then((raw) => refereeHireListSchema.parse(raw))
      .then(({ items: next }) => {
        if (!abort.signal.aborted) setItems(next);
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [transport, retry]);

  useEffect(() => {
    if (!username || matchType !== "existing") return;
    const abort = new AbortController();
    setEligible(null);
    setFixtureReadFailed(false);
    void request<unknown>(transport, `${endpoint}/eligible-fixtures`, { signal: abort.signal })
      .then((raw) => refereeHireEligibleFixturesSchema.parse(raw))
      .then(({ items: fixtures }) => {
        if (!abort.signal.aborted) setEligible(fixtures);
      })
      .catch(() => {
        if (!abort.signal.aborted) setFixtureReadFailed(true);
      });
    return () => abort.abort();
  }, [username, matchType, fixtureRetry, transport]);

  function close() {
    params.delete("hireReferee");
    setParams(params, { replace: true });
    setNote("");
    setMatchType("private");
    setError("");
  }

  async function run(key: string, path: string, input: unknown, closeForm = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(key);
    setError("");
    try {
      const saved = refereeHireRequestSchema.parse(
        await request<unknown>(transport, path, { method: "POST", body: JSON.stringify(input) }),
      );
      if (!mounted.current) return;
      setItems((prior) => [saved, ...(prior ?? []).filter((row) => row.id !== saved.id)]);
      if (closeForm) {
        sent.current = null;
        close();
      }
      setRetry((value) => value + 1);
    } catch (cause) {
      if (mounted.current)
        setError(
          protectedError(cause, copy("Could not save this request.", "ما نجمناش نسجّلوا الطلب.")),
        );
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (!username || pending.current) return;
    const trimmed = note.trim();
    if (sent.current?.username !== username || sent.current.note !== trimmed)
      sent.current = { username, note: trimmed, key: crypto.randomUUID() };
    void run(
      "new",
      endpoint,
      {
        username,
        commandKey: sent.current.key,
        ...(trimmed && { note: trimmed }),
      },
      true,
    );
  }

  function decide(item: RefereeHireRequest, decision: RefereeHireDecision["decision"]) {
    void run(item.id, `${endpoint}/${encodeURIComponent(item.id)}/decision`, { decision });
  }

  const dir = arabic ? "rtl" : "ltr";
  const waiting = items?.filter((item) => item.status === "PENDING" || item.canCreateFixture) ?? [];
  const past = items?.filter((item) => !waiting.includes(item)) ?? [];
  const requestCard = (item: RefereeHireRequest) => {
    const received = item.direction === "RECEIVED";
    const status = {
      PENDING: copy("Pending", "في الانتظار"),
      ACCEPTED: copy("Accepted", "تقبّل"),
      DECLINED: copy("Declined", "ترفض"),
      WITHDRAWN: copy("Withdrawn", "تسحب"),
    }[item.status];
    return (
      <li className="referee-center__request" key={item.id}>
        <div className="referee-center__request-top">
          <strong dir="auto">
            {received ? copy("From", "من") : copy("To", "إلى")} <bdi>{item.other.displayName}</bdi>
          </strong>
          <small dir="auto">{status}</small>
        </div>
        {item.note ? <p dir="auto">{item.note}</p> : null}
        {item.matchCreated && !item.fixtureId ? (
          <p dir="auto">
            {copy("The referee has set up the private match.", "الحكم حضّر الماتش الخاص.")}
          </p>
        ) : null}
        {item.status === "PENDING" ? (
          <div className="referee-center__request-actions">
            {(received ? (["ACCEPT", "DECLINE"] as const) : (["WITHDRAW"] as const)).map(
              (decision) => (
                <button
                  type="button"
                  className={
                    decision === "ACCEPT"
                      ? "hooma-touch-action hooma-touch-action--primary"
                      : "hooma-touch-action hooma-touch-action--danger"
                  }
                  key={decision}
                  disabled={busy !== null}
                  onClick={() => decide(item, decision)}
                >
                  {
                    {
                      ACCEPT: copy("Accept", "اقبل"),
                      DECLINE: copy("Decline", "ارفض"),
                      WITHDRAW: copy("Withdraw request", "اسحب الطلب"),
                    }[decision]
                  }
                </button>
              ),
            )}
          </div>
        ) : null}
        {item.canCreateFixture ? (
          <Link
            dir="auto"
            className="hooma-touch-action hooma-touch-action--primary"
            to={`/referee/private/new?hire=${encodeURIComponent(item.id)}`}
          >
            {copy("Set up private match", "حضّر الماتش الخاص")}
          </Link>
        ) : null}
        {item.fixtureId ? (
          <Link
            dir="auto"
            className="hooma-touch-action"
            to={`/referee/private/${encodeURIComponent(item.fixtureId)}`}
          >
            {copy("Open private match", "حلّ الماتش الخاص")}
          </Link>
        ) : null}
      </li>
    );
  };

  return (
    <>
      {username || waiting.length || error || failed ? (
        <section
          className="referee-center__section"
          dir={dir}
          aria-label={copy("Hire requests", "طلبات الحكّام")}
        >
          {username ? (
            <>
              <div className="referee-center__hire-recipient">
                <span>{copy("Request a referee", "اطلب حكم")}</span>
                <strong>
                  <bdi dir="ltr">@{username}</bdi>
                </strong>
              </div>
              <div
                className="referee-center__choice"
                role="group"
                aria-label={copy("Match type", "نوع الماتش")}
              >
                {(
                  [
                    ["private", copy("New private match", "ماتش خاص جديد")],
                    ["existing", copy("Existing game", "ماتش موجود")],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className="hooma-touch-action hooma-touch-action--selection"
                    aria-pressed={matchType === value}
                    disabled={busy !== null}
                    onClick={() => setMatchType(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {username && matchType === "existing" ? (
            <div className="referee-center__section">
              <h3 dir="auto">
                {copy("Choose a game you manage", "اختار ماتش إنت تنظّمو")} · <bdi>@{username}</bdi>
              </h3>
              <p dir="auto">
                {copy(
                  "Open its existing referee setup. You still send the invitation there before kickoff.",
                  "حلّ إعدادات الحكم متاع الماتش. تبعث الدعوة من غادي قبل ما يبدأ.",
                )}
              </p>
              {!eligible && !fixtureReadFailed ? (
                <p role="status" dir="auto">
                  {copy("Loading your games…", "نجيبوا الماتشات…")}
                </p>
              ) : null}
              {eligible?.length ? (
                <ul className="referee-center__list">
                  {eligible.map((fixture) => {
                    const href = refereeHireFixtureHref(fixture.context, username);
                    return (
                      <li key={href}>
                        <Link className="referee-center__game" dir="auto" to={href}>
                          <strong>{fixture.title}</strong>
                          {fixture.scheduledAt ? (
                            <small>
                              {new Date(fixture.scheduledAt).toLocaleString(arabic ? "ar" : "en")}
                            </small>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : eligible ? (
                <p dir="auto">
                  {copy(
                    "No eligible games to invite a referee to yet.",
                    "ما عندكش توّا ماتش تنجّم تدعي ليه حكم.",
                  )}
                </p>
              ) : null}
              {fixtureReadFailed ? (
                <button
                  type="button"
                  className="hooma-touch-action"
                  onClick={() => setFixtureRetry((value) => value + 1)}
                >
                  {copy("Could not load games. Retry", "الماتشات ما تحملتش. عاود جرّب")}
                </button>
              ) : null}
              <button type="button" className="hooma-touch-action" onClick={close}>
                {copy("Cancel", "إلغاء")}
              </button>
            </div>
          ) : null}
          {username && matchType === "private" ? (
            <form
              onSubmit={send}
              className="referee-center__section"
              aria-label={copy("Request a referee for a private match", "اطلب حكم لماتش خاص")}
            >
              <label className="hooma-touch-field" dir="auto">
                <span>{copy("Match details (optional)", "تفاصيل الماتش (اختياري)")}</span>
                <textarea
                  rows={2}
                  maxLength={240}
                  dir="auto"
                  placeholder={copy("Add a note about the match…", "زيد ملاحظة على الماتش")}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={busy !== null}
                />
              </label>
              <p className="referee-center__hire-hint">
                {copy(
                  "The referee can set up the match after accepting. This does not book a venue or take payment.",
                  "الحكم ينظّم الماتش بعد ما يقبل. ما فماش حجز ملعب ولا خلاص.",
                )}
              </p>
              <div className="referee-center__hire-actions">
                <button
                  type="submit"
                  className="hooma-touch-action hooma-touch-action--primary"
                  disabled={busy !== null}
                >
                  {copy("Send request", "ابعث الطلب")}
                </button>
                <button
                  type="button"
                  className="hooma-touch-action"
                  onClick={close}
                  disabled={busy !== null}
                >
                  {copy("Cancel", "إلغاء")}
                </button>
              </div>
            </form>
          ) : null}
          {error ? (
            <p role="alert" dir="auto">
              {error}
            </p>
          ) : null}
          {failed ? (
            <p dir="auto">
              {copy("Could not load Hire requests.", "ما نجمناش نجيبوا الطلبات.")}{" "}
              <button
                type="button"
                className="hooma-touch-action"
                onClick={() => setRetry((value) => value + 1)}
              >
                {copy("Try again", "عاود جرّب")}
              </button>
            </p>
          ) : null}
          {waiting.length ? (
            <>
              <h2 dir="auto">{copy("Hire requests", "طلبات الحكّام")}</h2>
              <ul className="referee-center__list">{waiting.map(requestCard)}</ul>
            </>
          ) : null}
        </section>
      ) : null}
      {children}
      {past.length ? (
        <details className="referee-center__past" dir={dir}>
          <summary>
            {copy("Request history", "الطلبات السابقة")} <span>{past.length}</span>
          </summary>
          <ul className="referee-center__list">{past.map(requestCard)}</ul>
        </details>
      ) : items && !items.length && !failed ? (
        <p className="referee-center__hire-hint" dir={dir}>
          {copy("No Hire requests yet.", "ما فماش طلبات توّا.")}
        </p>
      ) : null}
    </>
  );
}
