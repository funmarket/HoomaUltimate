import { useEffect, useMemo, useRef, useState } from "react";
import type { ArenaPassportRow } from "@hooma/contracts/arena-passport";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { CountryCode } from "@hooma/contracts/countries";
import { useHoomaFrontend } from "../../context";
import { sports } from "../sports";
import { AthleteRow } from "./AthleteRow";
import { COUNTRIES } from "./country-names";
import { createDirectoryApi, type DirectoryFilters } from "./directory-api";

/** How long typing must pause before the names are searched. */
const TYPING_PAUSE_MS = 300;

/** Athletes who published their Passport: search, narrow down, open one. */
export function AthleteDirectory() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createDirectoryApi(transport), [transport]);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [sport, setSport] = useState<AthletesSport | "">("");
  const [country, setCountry] = useState<CountryCode | "">("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<readonly ArenaPassportRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  // The request whose answer is still wanted; a newer one cancels it.
  const current = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(typed.trim()), TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const filters = useMemo<DirectoryFilters>(
    () => ({
      ...(q ? { q } : {}),
      ...(sport ? { sport } : {}),
      ...(country ? { country } : {}),
      ...(open ? { open: "true" as const } : {}),
    }),
    [q, sport, country, open],
  );

  async function load(cursor: string | null) {
    current.current?.abort();
    const abort = new AbortController();
    current.current = abort;
    setLoading(true);
    setError("");
    try {
      const page = await api.list(filters, cursor, abort.signal);
      if (abort.signal.aborted) return;
      setItems((previous) => (cursor ? [...previous, ...page.items] : page.items));
      setNext(page.nextCursor);
    } catch (reason) {
      if (!abort.signal.aborted) setError(protectedError(reason, "Unable to load athletes"));
    } finally {
      if (!abort.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    setItems([]);
    setNext(null);
    void load(null);
    return () => current.current?.abort();
    // `load` reads the filters of this render; they are what restarts the list.
  }, [api, filters, attempt]);

  const narrowed = Object.keys(filters).length > 0;
  return (
    <section className="athlete-directory" aria-label="Athletes">
      <input
        className="athlete-directory__search"
        type="search"
        dir="auto"
        maxLength={60}
        aria-label="Search name, club or city"
        placeholder="Search name, club or city"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <div className="athlete-directory__choices">
        <select
          aria-label="Sport"
          value={sport}
          onChange={(event) => setSport(event.target.value as AthletesSport | "")}
        >
          <option value="">All sports</option>
          {sports.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Country"
          value={country}
          onChange={(event) => setCountry(event.target.value as CountryCode | "")}
        >
          <option value="">All countries</option>
          {COUNTRIES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" aria-pressed={open} onClick={() => setOpen((value) => !value)}>
          Open to opportunities
        </button>
      </div>
      <ul className="athlete-directory__list">
        {items.map((athlete) => (
          <AthleteRow key={athlete.username} athlete={athlete} />
        ))}
      </ul>
      {error ? (
        <p className="athlete-directory__note" role="alert">
          {error}{" "}
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </p>
      ) : loading ? (
        <p className="athlete-directory__note" role="status">
          Loading athletes…
        </p>
      ) : !items.length ? (
        <p className="athlete-directory__note" role="status">
          {narrowed
            ? "No athlete matches this search."
            : "No athlete has published a Passport yet. Be the first."}
        </p>
      ) : next ? (
        <button type="button" className="athlete-directory__more" onClick={() => void load(next)}>
          Show more athletes
        </button>
      ) : null}
    </section>
  );
}
