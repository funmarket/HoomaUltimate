import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { FOOTBALL_FORMATS, FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { TournamentCreate, TournamentSummary } from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import { deviceTimezone } from "../time/device-timezone";
import { createTournamentsApi } from "./api";
import { formatLabel, statusLabel } from "./tournament-format";
import "./tournaments.css";

type Filter = "OPEN" | "RUNNING" | "DONE";

const FILTER_STATUS: Record<Filter, TournamentSummary["status"]> = {
  OPEN: "REGISTRATION_OPEN",
  RUNNING: "IN_PROGRESS",
  DONE: "COMPLETED",
};

export function TournamentsPage() {
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [items, setItems] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [format, setFormat] = useState<TournamentCreate["format"]>("FIVE_V_FIVE");
  const [maxTeams, setMaxTeams] = useState(8);
  const [timezone, setTimezone] = useState(deviceTimezone);
  const signInHref = authenticationHref("/tournaments");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems((await tournaments.list(FILTER_STATUS[filter])).items);
    } catch (reason) {
      setError(protectedError(reason, "Tournaments could not be loaded"));
    } finally {
      setLoading(false);
    }
  }, [tournaments, filter, protectedError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const created = await tournaments.create({ name: name.trim(), format, maxTeams, timezone });
      window.location.assign(`/tournaments/${encodeURIComponent(created.id)}`);
    } catch (reason) {
      setError(protectedError(reason, "The tournament could not be created"));
      setSaving(false);
    }
  }

  return (
    <div className="page tournaments-page">
      <div className="hooma-lane--nav">
        <nav className="teams-tabs" aria-label="Tournament sections">
          {(Object.keys(FILTER_STATUS) as Filter[]).map((key) => (
            <button
              key={key}
              type="button"
              className={filter === key ? "teams-tab active" : "teams-tab"}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {key === "OPEN" ? "Open" : key === "RUNNING" ? "Live" : "Finished"}
            </button>
          ))}
        </nav>
      </div>
      <div className="hooma-lane--content tournaments-stack">
        {error ? (
          <div className="error-box">
            {error}{" "}
            {signInHref ? (
              <a className="hooma-outline-control hooma-action" href={signInHref}>
                Sign in
              </a>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          className="hooma-outline-control hooma-action hooma-outline-control--primary"
          aria-expanded={creating}
          onClick={() => setCreating((open) => !open)}
        >
          {creating ? "Close" : "Organize a tournament"}
        </button>
        {creating ? (
          <form className="panel tournaments-form" onSubmit={create}>
            <label>
              Name
              <input
                value={name}
                minLength={3}
                maxLength={100}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Format
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as TournamentCreate["format"])}
              >
                {FOOTBALL_FORMATS.map((option) => (
                  <option key={option} value={option}>
                    {FOOTBALL_FORMAT_PLAYER_COUNTS[option]} a side
                  </option>
                ))}
              </select>
            </label>
            <label>
              Teams (2-64)
              <input
                type="number"
                inputMode="numeric"
                min={2}
                max={64}
                value={maxTeams}
                required
                onChange={(e) => setMaxTeams(Number(e.target.value))}
              />
            </label>
            <label>
              Time zone
              <input value={timezone} required onChange={(e) => setTimezone(e.target.value)} />
            </label>
            <button
              className="hooma-outline-control hooma-action hooma-outline-control--primary"
              type="submit"
              disabled={saving}
            >
              {saving ? "Creating..." : "Create tournament"}
            </button>
          </form>
        ) : null}
        {loading ? <p className="muted">Loading tournaments...</p> : null}
        {!loading && !error && items.length === 0 ? (
          <p className="muted">No tournaments here yet.</p>
        ) : null}
        <ul className="tournaments-list">
          {items.map((item) => (
            <li key={item.id}>
              <a
                className="panel tournaments-card"
                href={`/tournaments/${encodeURIComponent(item.id)}`}
              >
                <strong>{item.name}</strong>
                <span className="muted">
                  {formatLabel(item.format)} · {item.acceptedTeams}/{item.maxTeams} teams
                </span>
                <span className="tournaments-status">{statusLabel(item.status)}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
