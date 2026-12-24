import { HoomaBackIcon } from "@hooma/ui/shell";
import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState } from "react";
import {
  footballFormatLabel,
  footballFormatSchema,
  type FootballFormatInput,
} from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { FormationBench } from "../formation/FormationBench";
import { FormationPitch } from "../formation/FormationPitch";
import { FORMATION_PRESETS, defaultPreset } from "../formation/formation-presets";
import type { EventLineup, EventLineupSlot, FormationRosterPlayer, PublicEvent } from "./api";
import "./formation-builder-pitch.css";
import { PlayMatchChat } from "./PlayMatchChat";
import { PlayRoster, type PlayerCardComponent } from "./PlayRoster";
import { createPlayApi } from "./play-api";
import { useEventApi } from "./useEventApi";

type Format = FootballFormatInput;
type Team = "A" | "B";
type Slot = {
  id: string;
  team: Team;
  position: string;
  x: number;
  y: number;
  label: string;
  userId: string | null;
};

function isFormat(value: string | null | undefined): value is Format {
  return footballFormatSchema.safeParse(value).success;
}

function makeSlots(format: Format, presetId = defaultPreset(format).id): Slot[] {
  const preset =
    FORMATION_PRESETS[format].find((candidate) => candidate.id === presetId) ??
    defaultPreset(format);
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
    presetId: defaultPreset(format).id,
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

function formatLabel(format: Format): string {
  return footballFormatLabel(format);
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
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [players, setPlayers] = useState<FormationRosterPlayer[]>([]);
  const [currentRecord, setCurrentRecord] = useState<CurrentRecord | null>(null);
  const [editableTeams, setEditableTeams] = useState<Team[]>([]);
  const [format, setFormat] = useState<Format>("SEVEN_V_SEVEN");
  const [formationId, setFormationId] = useState(() => defaultPreset("SEVEN_V_SEVEN").id);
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
          : { presetId: defaultPreset(eventFormat).id, slots: makeSlots(eventFormat) };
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
  const pitchPlayers = useMemo(
    () =>
      new Map(
        players.map((player) => [
          player.userId,
          { name: playerName(player), photoUrl: player.presentation?.photoUrl },
        ]),
      ),
    [players],
  );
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

  function assign(slotId: string, userId: string | null) {
    setSlots((previous) =>
      previous.map((slot) => {
        if (slot.id === slotId) return { ...slot, userId };
        if (userId && slot.userId === userId) return { ...slot, userId: null };
        return slot;
      }),
    );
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
            return (
              <section
                key={team}
                className={`formation-team formation-team--game${team === "B" ? " formation-team--away" : ""}`}
              >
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

                <FormationPitch
                  slots={slots
                    .filter((slot) => slot.team === team)
                    .map((slot) => ({ ...slot, playerId: slot.userId }))}
                  players={pitchPlayers}
                  picker={
                    canEditTeam(team)
                      ? {
                          tapLabel: ({ position }) => t("editFormationSlot", { team, position }),
                          selectLabel: ({ position }) => t("formationSlot", { team, position }),
                          taken: assigned,
                          onPick: (slot, playerId) => assign(slot.id, playerId),
                        }
                      : undefined
                  }
                />

                {canEditTeam(team) ? (
                  <FormationBench
                    label={t("benchAvailable", { team })}
                    title={t("bench")}
                    count={t("availableCount", { count: benchPlayers.length })}
                    players={benchPlayers.map((player) => ({
                      id: player.userId,
                      name: playerName(player),
                      photoUrl: player.presentation?.photoUrl,
                    }))}
                  >
                    {benchPlayers.length ? null : <p className="muted">{t("noBench")}</p>}
                    <p className="formation-bench__hint">{t("formationAssignHelp")}</p>
                  </FormationBench>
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
