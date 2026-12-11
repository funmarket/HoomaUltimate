import { useEffect, useMemo, useState } from "react";
import { TEAM_POSITION_ROLES, type TeamLineupInput } from "@hooma/contracts";
import type { TeamControlDetail, TeamLineupView, TeamRosterPlayer } from "../api";
import {
  FORMATIONS,
  defaultFormation,
  formationFitsFormat,
  matchSize,
  presetSlots as presetFormationSlots,
} from "./team-formation-presets";
import { TeamLineupPitch } from "./TeamLineupPitch";
import "./TeamLineupPitch.css";

type FootballFormat = TeamLineupInput["matchFormat"];
type PositionRole = TeamLineupInput["slots"][number]["position"];

type DraftSlot = {
  teamPlayerId: string | null;
  position: PositionRole;
  x: number;
  y: number;
  isStarter: boolean;
  sortOrder: number;
};

function presetDraftSlots(formation: string, format: FootballFormat): DraftSlot[] {
  return presetFormationSlots(formation, format).map((slot) => ({ ...slot, teamPlayerId: null }));
}

const MATCH_FORMATS: Array<{ value: FootballFormat; label: string }> = [
  { value: "FIVE_V_FIVE", label: "5v5" },
  { value: "SIX_V_SIX", label: "6v6" },
  { value: "SEVEN_V_SEVEN", label: "7v7" },
  { value: "EIGHT_V_EIGHT", label: "8v8" },
  { value: "NINE_V_NINE", label: "9v9" },
  { value: "TEN_V_TEN", label: "10v10" },
  { value: "ELEVEN_V_ELEVEN", label: "11v11" },
];

type TeamApi = {
  currentLineup: (teamId: string) => Promise<TeamLineupView | null>;
  saveCurrentLineup: (teamId: string, input: TeamLineupInput) => Promise<TeamLineupView>;
};

type TeamLineupManagerProps = {
  readonly api: TeamApi;
  readonly team: TeamControlDetail;
  readonly onRun: (
    action: () => Promise<unknown>,
    success: string,
    refreshTeam?: boolean,
  ) => Promise<void>;
};

export function TeamLineupManager({ api, team, onRun }: TeamLineupManagerProps) {
  const initialFormat: FootballFormat = "ELEVEN_V_ELEVEN";
  const initialFormation = defaultFormation(initialFormat);
  const [name, setName] = useState(`${team.name} Matchday`);
  const [format, setFormat] = useState<FootballFormat>(initialFormat);
  const [formation, setFormation] = useState(initialFormation);
  const [customFormation, setCustomFormation] = useState("4-1-4-1");
  const [slots, setSlots] = useState<DraftSlot[]>(() =>
    presetDraftSlots(initialFormation, initialFormat),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  const roster: TeamRosterPlayer[] = team.players;
  const selectedIds = useMemo(
    () => new Set(slots.flatMap((slot) => (slot.teamPlayerId ? [slot.teamPlayerId] : []))),
    [slots],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");

    void api
      .currentLineup(team.id)
      .then((lineup) => {
        if (!active) return;
        if (!lineup) {
          const nextFormat: FootballFormat = "ELEVEN_V_ELEVEN";
          const nextFormation = defaultFormation(nextFormat);
          setName(`${team.name} Matchday`);
          setFormat(nextFormat);
          setFormation(nextFormation);
          setCustomFormation("4-1-4-1");
          setSlots(presetDraftSlots(nextFormation, nextFormat));
          return;
        }

        const nextFormat = lineup.matchFormat as FootballFormat;
        const isPreset = FORMATIONS[nextFormat]?.includes(lineup.formation) ?? false;
        setName(lineup.name);
        setFormat(nextFormat);
        setFormation(isPreset ? lineup.formation : "CUSTOM");
        setCustomFormation(isPreset ? "4-1-4-1" : lineup.formation);
        setSlots(
          lineup.slots.map((slot, index) => ({
            teamPlayerId: slot.teamPlayerId,
            position: slot.position as PositionRole,
            x: slot.x,
            y: slot.y,
            isStarter: slot.isStarter,
            sortOrder: index,
          })),
        );
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setLoadError(reason instanceof Error ? reason.message : "Unable to load current lineup");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [api, team.id, team.name, loadAttempt]);

  const effectiveFormation = formation === "CUSTOM" ? customFormation.trim() : formation;
  const assignedCount = slots.filter((slot) => slot.teamPlayerId).length;
  const requiredCount = matchSize(format);
  const validFormation = formationFitsFormat(effectiveFormation, format);
  const canSave = name.trim().length > 0 && validFormation && slots.length === requiredCount;
  const canPublish =
    canSave && assignedCount === requiredCount && slots.every((slot) => slot.isStarter);

  const previewLineup: TeamLineupView = {
    id: "draft",
    name,
    formation: effectiveFormation,
    matchFormat: format,
    published: false,
    isCurrent: true,
    slots: slots.map((slot, index) => ({
      id: `draft-${index}`,
      teamPlayerId: slot.teamPlayerId,
      position: slot.position,
      x: slot.x,
      y: slot.y,
      isStarter: slot.isStarter,
      sortOrder: index,
    })),
  };

  function chooseFormat(next: FootballFormat) {
    const nextFormation = defaultFormation(next);
    setFormat(next);
    setFormation(nextFormation);
    setCustomFormation(nextFormation);
    setSlots(presetDraftSlots(nextFormation, next));
  }

  function chooseFormation(next: string) {
    setFormation(next);
    if (next !== "CUSTOM") {
      setSlots(presetDraftSlots(next, format));
    } else {
      setCustomFormation(defaultFormation(format));
      setSlots(presetDraftSlots("CUSTOM", format));
    }
  }

  async function save(publish: boolean) {
    if (!canSave || (publish && !canPublish)) return;
    const input: TeamLineupInput = {
      name: name.trim(),
      formation: effectiveFormation,
      matchFormat: format,
      published: publish,
      slots: slots.map((slot, index) => ({
        teamPlayerId: slot.teamPlayerId,
        position: slot.position,
        x: slot.x,
        y: slot.y,
        isStarter: slot.isStarter,
        sortOrder: index,
      })),
    };
    await onRun(
      () => api.saveCurrentLineup(team.id, input),
      publish ? "Lineup published." : "Lineup draft saved.",
    );
  }

  if (loading) {
    return (
      <section className="panel team-lineup-manager">
        <p className="status">Loading current lineup…</p>
      </section>
    );
  }

  // A failed read is not "no lineup": never offer a writable board that could overwrite the saved one.
  if (loadError) {
    return (
      <section className="panel team-lineup-manager">
        <p className="error" role="alert">
          {loadError}
        </p>
        <button type="button" onClick={() => setLoadAttempt((value) => value + 1)}>
          Try again
        </button>
      </section>
    );
  }

  return (
    <section className="panel team-lineup-manager">
      <div
        style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}
      >
        <div>
          <p className="eyebrow">MATCHDAY SHAPE</p>
          <h3 style={{ margin: "4px 0 0" }}>Formation &amp; Lineup</h3>
        </div>
        <span className="count-chip">
          {assignedCount}/{requiredCount}
        </span>
      </div>

      <label>
        Lineup name
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </label>

      <div>
        <strong style={{ display: "block", marginBottom: 8 }}>Match size</strong>
        <div className="format-grid">
          {MATCH_FORMATS.map((item) => (
            <button
              type="button"
              key={item.value}
              className={format === item.value ? "format-chip active" : "format-chip"}
              onClick={() => chooseFormat(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <label>
        Formation
        <select value={formation} onChange={(event) => chooseFormation(event.target.value)}>
          {FORMATIONS[format].map((item) => (
            <option key={item} value={item}>
              {item === "CUSTOM" ? "Custom shape…" : item}
            </option>
          ))}
        </select>
      </label>

      {formation === "CUSTOM" ? (
        <label>
          Custom formation
          <input
            value={customFormation}
            onChange={(event) => setCustomFormation(event.target.value)}
            placeholder={defaultFormation(format)}
            pattern="[0-9]+(-[0-9]+){1,4}"
            maxLength={20}
          />
          {!validFormation ? (
            <small className="muted">
              Formation must total {requiredCount - 1} outfield players for {requiredCount}v
              {requiredCount}.
            </small>
          ) : null}
        </label>
      ) : null}

      <TeamLineupPitch teamName={team.name} lineup={previewLineup} roster={roster} />

      <div style={{ display: "grid", gap: 10 }}>
        {slots.map((slot, index) => (
          <article className="slot-card" key={index}>
            <div className="slot-row">
              <label>
                Player
                <select
                  value={slot.teamPlayerId ?? ""}
                  onChange={(event) => {
                    const teamPlayerId = event.target.value || null;
                    setSlots((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, teamPlayerId } : item,
                      ),
                    );
                  }}
                >
                  <option value="">Choose player</option>
                  {roster.map((player) => {
                    const label =
                      player.user.presentation?.displayName ??
                      player.user.presentation?.username ??
                      player.userId;
                    const disabled = selectedIds.has(player.id) && slot.teamPlayerId !== player.id;
                    return (
                      <option key={player.id} value={player.id} disabled={disabled}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label>
                Role
                <select
                  value={slot.position}
                  onChange={(event) => {
                    const position = event.target.value as PositionRole;
                    setSlots((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, position } : item,
                      ),
                    );
                  }}
                >
                  {TEAM_POSITION_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {formation === "CUSTOM" ? (
              <div className="slot-row">
                <label>
                  Horizontal {Math.round(slot.x)}%
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={slot.x}
                    onChange={(event) => {
                      const x = Number(event.target.value);
                      setSlots((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, x } : item,
                        ),
                      );
                    }}
                  />
                </label>
                <label>
                  Vertical {Math.round(slot.y)}%
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={slot.y}
                    onChange={(event) => {
                      const y = Number(event.target.value);
                      setSlots((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, y } : item,
                        ),
                      );
                    }}
                  />
                </label>
              </div>
            ) : null}
          </article>
        ))}
      </div>

      {!roster.length ? (
        <p className="muted">Add players to the Team roster before assigning lineup slots.</p>
      ) : null}

      <div className="slot-actions">
        <button type="button" disabled={!canSave} onClick={() => void save(false)}>
          Save draft
        </button>
        <button type="button" disabled={!canPublish} onClick={() => void save(true)}>
          Publish lineup
        </button>
      </div>

      {!canPublish ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Assign all {requiredCount} starters and use a valid {requiredCount}v{requiredCount}{" "}
          formation before publishing. Drafts may keep slots unassigned.
        </p>
      ) : null}
    </section>
  );
}
