import { HoomaBackIcon } from "@hooma/ui/shell";
import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  footballFormatLabel,
  footballFormatSchema,
  type FootballFormatInput,
} from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { EventLineup, EventLineupSlot, FormationRosterPlayer, PublicEvent } from "./api";
import "./formation-builder-pitch.css";
import { PlayMatchChat } from "./PlayMatchChat";
import { PlayRoster, type PlayerCardComponent } from "./PlayRoster";
import { createPlayApi } from "./play-api";
import { useEventApi } from "./useEventApi";

type Format = FootballFormatInput;
type Team = "A" | "B";
type SlotTemplate = {
  position: string;
  x: number;
  y: number;
};
type FormationPreset = {
  id: string;
  label: string;
  slots: SlotTemplate[];
};
type Slot = SlotTemplate & {
  id: string;
  team: Team;
  label: string;
  userId: string | null;
};

const markingLine = "rgba(247, 248, 241, 0.84)";

function spreadPositions(count: number): number[] {
  if (count === 1) return [50];
  const left = count >= 4 ? 15 : 20;
  const right = 100 - left;
  return Array.from({ length: count }, (_, index) => left + ((right - left) * index) / (count - 1));
}

function makeLine(y: number, positions: string[]): SlotTemplate[] {
  return positions.map((position, index) => ({
    position,
    x: spreadPositions(positions.length)[index] ?? 50,
    y,
  }));
}

function makePreset(
  id: string,
  label: string,
  lines: ReadonlyArray<{ y: number; positions: string[] }>,
): FormationPreset {
  return {
    id,
    label,
    slots: [
      { position: "GK", x: 50, y: 91 },
      ...lines.flatMap((line) => makeLine(line.y, line.positions)),
    ],
  };
}

function explicitPreset(id: string, label: string, slots: SlotTemplate[]): FormationPreset {
  return { id, label, slots };
}

const FORMATION_PRESETS: Record<Format, FormationPreset[]> = {
  FIVE_V_FIVE: [
    explicitPreset("classic-1-2-1", "Classic 1 - 2 - 1", [
      { position: "GK", x: 50, y: 88 },
      { position: "CB", x: 50, y: 66 },
      { position: "W", x: 24, y: 40 },
      { position: "W", x: 76, y: 40 },
      { position: "ST", x: 50, y: 15 },
    ]),
    makePreset("2-1-1", "2 - 1 - 1", [
      { y: 68, positions: ["CB", "CB"] },
      { y: 43, positions: ["CM"] },
      { y: 17, positions: ["ST"] },
    ]),
    makePreset("2-2", "2 - 2", [
      { y: 66, positions: ["CB", "CB"] },
      { y: 24, positions: ["W", "ST"] },
    ]),
  ],
  SIX_V_SIX: [
    makePreset("2-2-1", "2 - 2 - 1", [
      { y: 69, positions: ["CB", "CB"] },
      { y: 44, positions: ["CM", "CM"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("1-2-2", "1 - 2 - 2", [
      { y: 69, positions: ["CB"] },
      { y: 45, positions: ["CM", "CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
    makePreset("2-1-2", "2 - 1 - 2", [
      { y: 69, positions: ["CB", "CB"] },
      { y: 45, positions: ["CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
  ],
  SEVEN_V_SEVEN: [
    explicitPreset("classic-3-1-2", "Classic 3 - 1 - 2", [
      { position: "GK", x: 50, y: 90 },
      { position: "CB", x: 50, y: 70 },
      { position: "FB", x: 20, y: 60 },
      { position: "FB", x: 80, y: 60 },
      { position: "CM", x: 50, y: 42 },
      { position: "W", x: 25, y: 20 },
      { position: "W", x: 75, y: 20 },
    ]),
    makePreset("2-3-1", "2 - 3 - 1", [
      { y: 70, positions: ["CB", "CB"] },
      { y: 45, positions: ["W", "CM", "W"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("3-2-1", "3 - 2 - 1", [
      { y: 70, positions: ["FB", "CB", "FB"] },
      { y: 43, positions: ["CM", "CM"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("2-2-2", "2 - 2 - 2", [
      { y: 70, positions: ["CB", "CB"] },
      { y: 45, positions: ["CM", "CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
  ],
  EIGHT_V_EIGHT: [
    makePreset("3-3-1", "3 - 3 - 1", [
      { y: 71, positions: ["FB", "CB", "FB"] },
      { y: 45, positions: ["CM", "DM", "CM"] },
      { y: 18, positions: ["ST"] },
    ]),
    makePreset("2-3-2", "2 - 3 - 2", [
      { y: 71, positions: ["CB", "CB"] },
      { y: 46, positions: ["W", "CM", "W"] },
      { y: 19, positions: ["ST", "ST"] },
    ]),
    makePreset("3-2-2", "3 - 2 - 2", [
      { y: 71, positions: ["FB", "CB", "FB"] },
      { y: 45, positions: ["CM", "CM"] },
      { y: 19, positions: ["W", "ST"] },
    ]),
  ],
  NINE_V_NINE: [
    makePreset("3-3-2", "3 - 3 - 2", [
      { y: 72, positions: ["FB", "CB", "FB"] },
      { y: 47, positions: ["CM", "DM", "CM"] },
      { y: 20, positions: ["ST", "ST"] },
    ]),
    makePreset("3-2-3", "3 - 2 - 3", [
      { y: 72, positions: ["FB", "CB", "FB"] },
      { y: 48, positions: ["CM", "CM"] },
      { y: 20, positions: ["W", "ST", "W"] },
    ]),
    makePreset("2-3-3", "2 - 3 - 3", [
      { y: 72, positions: ["CB", "CB"] },
      { y: 48, positions: ["CM", "DM", "CM"] },
      { y: 20, positions: ["W", "ST", "W"] },
    ]),
  ],
  TEN_V_TEN: [
    makePreset("3-4-2", "3 - 4 - 2", [
      { y: 73, positions: ["FB", "CB", "FB"] },
      { y: 49, positions: ["W", "CM", "CM", "W"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
    makePreset("4-3-2", "4 - 3 - 2", [
      { y: 73, positions: ["FB", "CB", "CB", "FB"] },
      { y: 48, positions: ["CM", "DM", "CM"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
    makePreset("3-3-3", "3 - 3 - 3", [
      { y: 73, positions: ["FB", "CB", "FB"] },
      { y: 48, positions: ["CM", "DM", "CM"] },
      { y: 21, positions: ["W", "ST", "W"] },
    ]),
  ],
  ELEVEN_V_ELEVEN: [
    explicitPreset("classic-4-1-2-3", "Classic 4 - 1 - 2 - 3", [
      { position: "GK", x: 50, y: 92 },
      { position: "FB", x: 14, y: 72 },
      { position: "CB", x: 38, y: 78 },
      { position: "CB", x: 62, y: 78 },
      { position: "FB", x: 86, y: 72 },
      { position: "DM", x: 50, y: 58 },
      { position: "CM", x: 30, y: 43 },
      { position: "CM", x: 70, y: 43 },
      { position: "W", x: 18, y: 20 },
      { position: "ST", x: 50, y: 12 },
      { position: "W", x: 82, y: 20 },
    ]),
    makePreset("4-3-3", "4 - 3 - 3", [
      { y: 74, positions: ["FB", "CB", "CB", "FB"] },
      { y: 49, positions: ["CM", "DM", "CM"] },
      { y: 21, positions: ["W", "ST", "W"] },
    ]),
    makePreset("4-4-2", "4 - 4 - 2", [
      { y: 74, positions: ["FB", "CB", "CB", "FB"] },
      { y: 49, positions: ["W", "CM", "CM", "W"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
    makePreset("4-2-3-1", "4 - 2 - 3 - 1", [
      { y: 76, positions: ["FB", "CB", "CB", "FB"] },
      { y: 58, positions: ["DM", "DM"] },
      { y: 37, positions: ["W", "AM", "W"] },
      { y: 17, positions: ["ST"] },
    ]),
    makePreset("3-5-2", "3 - 5 - 2", [
      { y: 74, positions: ["CB", "CB", "CB"] },
      { y: 49, positions: ["WB", "CM", "DM", "CM", "WB"] },
      { y: 21, positions: ["ST", "ST"] },
    ]),
  ],
};

function defaultFormation(format: Format): FormationPreset {
  const preset = FORMATION_PRESETS[format][0];
  if (!preset) throw new Error(`Missing formation preset for ${format}`);
  return preset;
}

function isFormat(value: string | null | undefined): value is Format {
  return footballFormatSchema.safeParse(value).success;
}

function makeSlots(format: Format, presetId = defaultFormation(format).id): Slot[] {
  const preset =
    FORMATION_PRESETS[format].find((candidate) => candidate.id === presetId) ??
    defaultFormation(format);
  return (["A", "B"] as const).flatMap((team) =>
    preset.slots.map((slot, index) => ({
      id: `${team}-${index}`,
      team,
      position: slot.position,
      label: slot.position,
      x: slot.x,
      y: slot.y,
      userId: null,
    })),
  );
}

/** Places the saved players on the preset whose shape matches the saved lineup; otherwise keeps the saved slots. */
function slotsFromLineup(
  format: Format,
  saved: readonly EventLineupSlot[],
): { presetId: string; slots: Slot[] } {
  const shape = (rows: readonly { team: Team; position: string }[]) =>
    (["A", "B"] as const).map((team) =>
      rows
        .filter((row) => row.team === team)
        .map((row) => row.position)
        .sort()
        .join(","),
    );
  const savedShape = shape(saved).join("|");
  for (const preset of FORMATION_PRESETS[format]) {
    const slots = makeSlots(format, preset.id);
    if (shape(slots).join("|") !== savedShape) continue;
    const unused = [...saved];
    return {
      presetId: preset.id,
      slots: slots.map((slot) => {
        const index = unused.findIndex(
          (candidate) => candidate.team === slot.team && candidate.position === slot.position,
        );
        const match = index === -1 ? undefined : unused.splice(index, 1)[0];
        if (!match) return slot;
        // Keep the saved placement: equal positions would otherwise swap sides on reload.
        return { ...slot, label: match.label, x: match.x, y: match.y, userId: match.userId };
      }),
    };
  }
  const counts: Record<Team, number> = { A: 0, B: 0 };
  return {
    presetId: defaultFormation(format).id,
    slots: saved.map((slot) => {
      const index = counts[slot.team]++;
      return {
        id: `${slot.team}-${index}`,
        team: slot.team,
        position: slot.position,
        label: slot.label,
        x: slot.x,
        y: slot.y,
        userId: slot.userId,
      };
    }),
  };
}

function reshapeSlots(previous: Slot[], format: Format, presetId: string): Slot[] {
  const next = makeSlots(format, presetId);
  return next.map((slot) => ({
    ...slot,
    userId: previous.find((candidate) => candidate.id === slot.id)?.userId ?? null,
  }));
}

function playerName(player: FormationRosterPlayer): string {
  return player.presentation?.displayName || player.presentation?.username || "HOOMA player";
}

function playerInitials(player: FormationRosterPlayer): string {
  return playerName(player)
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatLabel(format: Format): string {
  return footballFormatLabel(format);
}

function PlayerPortrait({
  player,
  fallback,
}: {
  readonly player: FormationRosterPlayer | undefined;
  readonly fallback: string;
}) {
  const { transport } = useHoomaFrontend();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photoUrl = player?.presentation?.photoUrl || null;
  if (photoUrl && failedUrl !== photoUrl) {
    return (
      <img
        src={resolveCanonicalUserPhotoUrl(photoUrl, transport.baseUrl) ?? undefined}
        alt=""
        onError={() => setFailedUrl(photoUrl)}
      />
    );
  }
  return <>{player ? playerInitials(player) : fallback}</>;
}

function PitchMarkings() {
  const lineStyle = { "--formation-line": markingLine } as CSSProperties;
  return (
    <div className="formation-pitch__markings" aria-hidden="true" style={lineStyle}>
      <span className="formation-field-boundary" />
      <span className="formation-field-half" />
      <span className="formation-field-circle" />
      <span className="formation-field-center-dot" />
      <span className="formation-field-box formation-field-box--top" />
      <span className="formation-field-six formation-field-six--top" />
      <span className="formation-field-spot formation-field-spot--top" />
      <span className="formation-field-box formation-field-box--bottom" />
      <span className="formation-field-six formation-field-six--bottom" />
      <span className="formation-field-spot formation-field-spot--bottom" />
      <span className="formation-goal formation-goal--top" />
      <span className="formation-goal formation-goal--bottom" />
    </div>
  );
}

type CurrentRecord = {
  readonly name: string;
  readonly published: boolean;
  readonly format: string;
  readonly slots: readonly { readonly userId: string | null }[];
};

export function FormationBuilderPage({
  eventId,
  PlayerCard,
}: {
  readonly eventId: string;
  readonly PlayerCard?: PlayerCardComponent | undefined;
}) {
  const { t, ready } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError, transport } = useHoomaFrontend();
  const playApi = useMemo(() => createPlayApi(transport), [transport]);
  const selectRefs = useRef<Record<string, HTMLSelectElement | null>>({});
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [players, setPlayers] = useState<FormationRosterPlayer[]>([]);
  const [currentRecord, setCurrentRecord] = useState<CurrentRecord | null>(null);
  const [editableTeams, setEditableTeams] = useState<Team[]>([]);
  const [format, setFormat] = useState<Format>("SEVEN_V_SEVEN");
  const [formationId, setFormationId] = useState(() => defaultFormation("SEVEN_V_SEVEN").id);
  const [slots, setSlots] = useState<Slot[]>(() => makeSlots("SEVEN_V_SEVEN"));
  const [name, setName] = useState("Matchday formation");
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [baseRecordId, setBaseRecordId] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [loadRequest, setLoadRequest] = useState(0);
  const [lineupManager, setLineupManager] = useState<EventLineup["lineupManager"]>(null);
  const [appointing, setAppointing] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setError("");
      setSuccess("");
      setStale(false);
      setEvent(null);
      setEditableTeams([]);
      try {
        const [eventResult, lineup] = await Promise.all([
          // The public event read answers 404 for every Play game.
          playApi.matchDetail(eventId),
          eventApi.lineup(eventId),
        ]);
        if (!active) return;
        const eventFormat = lineup.format ?? eventResult.playDetails?.format;
        if (eventResult.type !== "PLAY" || !isFormat(eventFormat)) {
          throw new Error(playText("formationAuthority"));
        }
        const saved = lineup.slots.length
          ? slotsFromLineup(eventFormat, lineup.slots)
          : { presetId: defaultFormation(eventFormat).id, slots: makeSlots(eventFormat) };
        // The editor starts from the one record the lineup came from, so an unchanged save
        // stays unchanged and a draft is not published by default.
        setCurrentRecord(
          lineup.editableTeams.length && lineup.name !== null
            ? {
                name: lineup.name,
                published: lineup.published === true,
                format: eventFormat,
                slots: lineup.slots,
              }
            : null,
        );
        setName(lineup.name ?? "Matchday formation");
        setPublished(lineup.published ?? true);
        setEvent(eventResult);
        setPlayers(lineup.players);
        setEditableTeams(lineup.editableTeams);
        setLineupManager(lineup.lineupManager);
        setBaseRecordId(lineup.recordId);
        setFormat(eventFormat);
        setFormationId(saved.presetId);
        setSlots(saved.slots);
      } catch (reason) {
        if (active) setError(playFailure(reason, "formationLoadError", protectedError));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [eventApi, eventId, loadRequest, playApi, protectedError]);

  const assigned = useMemo(
    () => new Set(slots.map((slot) => slot.userId).filter((id): id is string => Boolean(id))),
    [slots],
  );
  const byId = useMemo(() => new Map(players.map((player) => [player.userId, player])), [players]);
  const benchPlayers = useMemo(
    () => players.filter((player) => !assigned.has(player.userId)),
    [assigned, players],
  );

  const editing = editableTeams.length > 0;
  const canEditTeam = (team: Team) => editableTeams.includes(team);

  function changeFormation(nextFormationId: string) {
    setFormationId(nextFormationId);
    setSlots((previous) => reshapeSlots(previous, format, nextFormationId));
    setSuccess("");
  }

  function assign(slotId: string, userId: string) {
    setSlots((previous) =>
      previous.map((slot) => {
        if (slot.id === slotId) return { ...slot, userId: userId || null };
        if (userId && slot.userId === userId) return { ...slot, userId: null };
        return slot;
      }),
    );
  }

  function openSlotPicker(slotId: string) {
    const select = selectRefs.current[slotId];
    if (!select) return;
    const picker = select as HTMLSelectElement & { showPicker?: () => void };
    try {
      if (picker.showPicker) {
        picker.showPicker();
      } else {
        select.focus();
        select.click();
      }
    } catch {
      select.focus();
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const record = await eventApi.createFormation(eventId, {
        name: name.trim(),
        format,
        published,
        baseRecordId,
        slots: slots.map(({ team, position, label, x, y, userId }) => ({
          team,
          position,
          label,
          x,
          y,
          userId,
        })),
      });
      setCurrentRecord(record);
      setBaseRecordId(record.id);
      setStale(false);
      setSuccess(playText("formationSaved"));
    } catch (reason) {
      // The editor's changes stay on screen; loading the newer lineup is their choice.
      const newer = reason instanceof HoomaApiError && reason.code === "EVENT_FORMATION_STALE";
      setStale(newer);
      setError(
        newer
          ? playText("lineupChanged")
          : playFailure(reason, "formationSaveError", protectedError),
      );
    } finally {
      setSaving(false);
    }
  }

  async function chooseManager(userId: string) {
    setAppointing(true);
    setError("");
    try {
      const chosen = userId
        ? await eventApi.appointLineupManager(eventId, userId)
        : await eventApi.removeLineupManager(eventId);
      setLineupManager((current) => current && { ...current, userId: chosen.userId });
    } catch (reason) {
      setError(playFailure(reason, "lineupManagerError", protectedError));
    } finally {
      setAppointing(false);
    }
  }

  if (!ready || (!event && !error)) return <PlayCatalogPending />;

  return (
    <div className="hooma-lane--content">
      <section className="formation-builder">
        <header className="formation-builder__header">
          <div>
            <p className="eyebrow">{t("tacticalBoard")}</p>
            <h1>{t("formationBuilder")}</h1>
            <p>{event?.title || "Pickup match"}</p>
          </div>
          <a className="hooma-back-link" href={`/events/${eventId}`}>
            <HoomaBackIcon />
            {t("backToMatch")}
          </a>
        </header>

        {editing ? (
          <div className="formation-settings">
            <label className="formation-settings__field">
              {t("formationName")}
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
              />
            </label>
            <div className="formation-settings__row">
              <div className="formation-settings__field">
                {t("matchSize")}
                <strong dir="ltr">{formatLabel(format)}</strong>
              </div>
              <label className="formation-settings__field">
                {t("formation")}
                <select
                  value={formationId}
                  onChange={(event) => changeFormation(event.target.value)}
                >
                  {FORMATION_PRESETS[format].map((preset) => (
                    <option value={preset.id} key={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="formation-settings__publish">
              {t("publishRoster")}
              <input
                type="checkbox"
                checked={published}
                onChange={(event) => setPublished(event.target.checked)}
              />
            </label>
            {lineupManager ? (
              <label className="formation-settings__field">
                {t("lineupManager")}
                <select
                  value={
                    lineupManager.candidateIds.includes(lineupManager.userId ?? "")
                      ? (lineupManager.userId ?? "")
                      : ""
                  }
                  disabled={appointing}
                  onChange={(event) => void chooseManager(event.target.value)}
                >
                  <option value="">{t("noLineupManager")}</option>
                  {lineupManager.candidateIds.map((id) => {
                    const candidate = byId.get(id);
                    return candidate ? (
                      <option value={id} key={id}>
                        {playerName(candidate)}
                      </option>
                    ) : null;
                  })}
                </select>
              </label>
            ) : null}
          </div>
        ) : event ? (
          <p className="formation-viewer-note">
            {formatLabel(format)} ·{" "}
            {FORMATION_PRESETS[format].find((preset) => preset.id === formationId)?.label}
          </p>
        ) : null}

        <div className="formation-pitches">
          {(event ? (["A", "B"] as const) : []).map((team) => {
            const accent = team === "A" ? "#31f56f" : "#f2c94c";
            const teamStyle = { "--formation-accent": accent } as CSSProperties;
            return (
              <section key={team} className="formation-team formation-team--game" style={teamStyle}>
                <div className="formation-team__heading">
                  <h2>
                    {t("team")}
                    {team}
                  </h2>
                  <span>
                    {FORMATION_PRESETS[format].find((preset) => preset.id === formationId)?.label}
                  </span>
                  <small>{formatLabel(format)}</small>
                </div>

                <div className="formation-pitch formation-pitch--stadium">
                  <div className="formation-pitch__lights" aria-hidden="true" />
                  <div className="formation-pitch__surface">
                    <PitchMarkings />
                  </div>
                  <div className="formation-pitch__players">
                    {slots
                      .filter((slot) => slot.team === team)
                      .map((slot) => {
                        const player = slot.userId ? byId.get(slot.userId) : undefined;
                        const marker = (
                          <>
                            <span className="formation-slot__marker formation-slot__marker--game">
                              <PlayerPortrait player={player} fallback={slot.position} />
                              {player ? (
                                <span className="formation-slot__position">{slot.position}</span>
                              ) : null}
                            </span>
                            {player ? (
                              <span className="formation-slot__name">{playerName(player)}</span>
                            ) : null}
                          </>
                        );
                        return (
                          <div
                            className="formation-slot formation-slot--game"
                            data-assigned={Boolean(player)}
                            key={slot.id}
                            style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                          >
                            {canEditTeam(team) ? (
                              <button
                                className="formation-slot__tap-target"
                                type="button"
                                onClick={() => openSlotPicker(slot.id)}
                                aria-label={t("editFormationSlot", {
                                  team,
                                  position: slot.position,
                                })}
                              >
                                {marker}
                              </button>
                            ) : (
                              <div className="formation-slot__tap-target">{marker}</div>
                            )}
                            {canEditTeam(team) ? (
                              <select
                                ref={(node) => {
                                  selectRefs.current[slot.id] = node;
                                }}
                                aria-label={t("formationSlot", { team, position: slot.position })}
                                value={slot.userId || ""}
                                onChange={(event) => assign(slot.id, event.target.value)}
                              >
                                <option value="">—</option>
                                {players.map((candidate) => (
                                  <option
                                    value={candidate.userId}
                                    key={candidate.userId}
                                    disabled={
                                      assigned.has(candidate.userId) &&
                                      candidate.userId !== slot.userId
                                    }
                                  >
                                    {playerName(candidate)}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </div>
                        );
                      })}
                  </div>
                </div>

                {canEditTeam(team) ? (
                  <section className="formation-bench" aria-label={t("benchAvailable", { team })}>
                    <div className="formation-bench__header">
                      <strong>{t("bench")}</strong>
                      <span>{t("availableCount", { count: benchPlayers.length })}</span>
                    </div>
                    <div className="formation-bench__players">
                      {benchPlayers.map((player) => (
                        <button
                          type="button"
                          className="formation-bench-player"
                          key={`${team}-${player.userId}`}
                          title={`${playerName(player)} is currently unassigned`}
                        >
                          <span className="formation-bench-player__portrait">
                            <PlayerPortrait player={player} fallback={playerInitials(player)} />
                          </span>
                          <span>{playerName(player)}</span>
                        </button>
                      ))}
                      {!benchPlayers.length ? <p className="muted">{t("noBench")}</p> : null}
                    </div>
                    <p className="formation-bench__hint">{t("formationAssignHelp")}</p>
                  </section>
                ) : null}
              </section>
            );
          })}
        </div>

        {event ? <PlayRoster players={players} PlayerCard={PlayerCard} /> : null}

        {editing ? (
          <>
            <button
              className="formation-save"
              type="button"
              disabled={saving || !name.trim()}
              onClick={() => void save()}
            >
              {saving ? t("saving") : t("saveFormation")}
            </button>
            {success ? <p className="success">{success}</p> : null}
          </>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        {stale ? (
          <button
            type="button"
            className="formation-save"
            onClick={() => setLoadRequest((count) => count + 1)}
          >
            {t("loadLatestLineup")}
          </button>
        ) : null}

        {currentRecord ? (
          <section className="formation-history">
            <p className="eyebrow">{t("formation")}</p>
            <article className="panel">
              <strong>{currentRecord.name}</strong>
              <span>
                {isFormat(currentRecord.format)
                  ? formatLabel(currentRecord.format)
                  : currentRecord.format}{" "}
                ·{" "}
                {t("assignedCount", {
                  count: currentRecord.slots.filter((slot) => slot.userId).length,
                })}{" "}
                · {currentRecord.published ? t("published") : t("draft")}
              </span>
            </article>
          </section>
        ) : null}

        {event ? <PlayMatchChat key={eventId} eventId={eventId} /> : null}
      </section>
    </div>
  );
}
