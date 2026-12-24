import { TeamDisciplinePanel } from "./TeamDisciplinePanel";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { TeamCapabilityInput } from "@hooma/contracts";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { ManagedTeam, TeamChallengeSummary, TeamControlDetail, createHoomaApi } from "../api";
import { useHoomaFrontend } from "../context";
import { canPopAppHistory } from "../navigation/back-history";
import { createPitchApi } from "../pitch/api";
import { TeamManagementHeader } from "@hooma/ui/team";
import { TeamJoinRequestsPanel } from "./TeamJoinRequestsPanel";
import { useTeamsText } from "./use-teams-text";

const TeamChallengeComposer = lazyWithReload(() =>
  import("./TeamChallengeComposer").then((module) => ({ default: module.TeamChallengeComposer })),
);

const CAPABILITIES: readonly TeamCapabilityInput[] = [
  "EDIT_TEAM",
  "MANAGE_ROSTER",
  "MANAGE_LINEUP",
  "CREATE_CHALLENGE",
  "RESPOND_TO_CHALLENGE",
  "MANAGE_TEAM_EVENTS",
];

export function CoachControlRoomPage() {
  const { api, transport, protectedError } = useHoomaFrontend();
  const [searchParams] = useSearchParams();
  const challengedTeamId = searchParams.get("challengedTeamId")?.trim() || "";
  const text = useTeamsText();
  const navigate = useNavigate();
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const [teams, setTeams] = useState<ManagedTeam[]>([]);
  const [managedLoading, setManagedLoading] = useState(true);
  const [opponents, setOpponents] = useState<Array<{ id: string; name: string }>>([]);
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [team, setTeam] = useState<TeamControlDetail | null>(null);
  const [incoming, setIncoming] = useState<TeamChallengeSummary[]>([]);
  const [outgoing, setOutgoing] = useState<TeamChallengeSummary[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // A closed challenge keeps its draft; a sent one is gone.
  const [challenge, setChallenge] = useState<"none" | "open" | "closed">(
    challengedTeamId ? "open" : "none",
  );
  const selected = useMemo(
    () => teams.find((candidate) => candidate.id === selectedTeamId) ?? null,
    [teams, selectedTeamId],
  );

  useEffect(() => {
    void reloadManagedTeams();
    void reloadOpponentTeams();
    void reloadChallenges();
    void pitchApi
      .list()
      .then(setPitches)
      .catch(() => setPitches([]));
  }, [api, challengedTeamId, pitchApi]);

  useEffect(() => {
    // The challenge setup page shows no managed Team details.
    if (!selectedTeamId || challengedTeamId) {
      setTeam(null);
      return;
    }
    let active = true;
    setTeam(null);
    void api.teams
      .controlDetail(selectedTeamId)
      .then((detail) => {
        if (active) setTeam(detail);
      })
      .catch((reason) => {
        if (active) reportError(reason);
      });
    return () => {
      active = false;
    };
  }, [api, challengedTeamId, selectedTeamId]);

  async function reloadManagedTeams() {
    try {
      const rows = await api.teams.managed();
      setTeams(rows);
      setSelectedTeamId((current) => {
        if (
          current &&
          current !== challengedTeamId &&
          rows.some((candidate) => candidate.id === current)
        ) {
          return current;
        }
        if (challengedTeamId) {
          return rows.find((candidate) => candidate.id !== challengedTeamId)?.id || "";
        }
        return rows[0]?.id || "";
      });
    } catch (reason) {
      reportError(reason);
    } finally {
      setManagedLoading(false);
    }
  }

  async function reloadOpponentTeams() {
    try {
      const response = await api.teams.publicList({ limit: 100 });
      const rows = response.items.map(({ id, name }) => ({ id, name }));
      if (challengedTeamId && !rows.some((candidate) => candidate.id === challengedTeamId)) {
        const target = await api.teams.publicDetail(challengedTeamId);
        rows.push({ id: target.id, name: target.name });
      }
      setOpponents(rows);
    } catch (reason) {
      reportError(reason);
    }
  }

  async function reloadSelectedTeam() {
    if (selectedTeamId && !challengedTeamId) setTeam(await api.teams.controlDetail(selectedTeamId));
  }

  async function reloadChallenges() {
    try {
      const [incomingRows, outgoingRows] = await Promise.all([
        api.teams.incomingChallenges(),
        api.teams.outgoingChallenges(),
      ]);
      setIncoming(incomingRows);
      setOutgoing(outgoingRows);
    } catch (reason) {
      reportError(reason);
    }
  }

  function reportError(reason: unknown) {
    setError(protectedError(reason, "Unexpected Team error"));
  }

  async function runAction(action: () => Promise<unknown>, success: string, refreshTeam = true) {
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      if (refreshTeam) await reloadSelectedTeam();
      await reloadManagedTeams();
      await reloadChallenges();
    } catch (reason) {
      reportError(reason);
    }
  }

  if (managedLoading && !error)
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading your managed Teams…</p>
      </div>
    );

  const challengers = teams.filter((candidate) => candidate.id !== challengedTeamId);
  const opponent = opponents.find((candidate) => candidate.id === challengedTeamId);
  const canChallenge = Boolean(selected) && (!challengedTeamId || Boolean(opponent));
  const closeChallenge = () => setChallenge("closed");
  const challengeFlow =
    challenge !== "none" && canChallenge ? (
      <Suspense fallback={null}>
        <TeamChallengeComposer
          key={selectedTeamId}
          api={api.teams}
          open={challenge === "open"}
          onClose={closeChallenge}
          onExit={() => {
            // Opened from a Team's Challenge button, Back returns there.
            if (challengedTeamId && canPopAppHistory(window.history.state?.idx)) navigate(-1);
            else closeChallenge();
          }}
          onSent={() => {
            setChallenge("none");
            setError("");
            setNotice(text("challengeSent"));
            void reloadChallenges();
          }}
          initialTeamId={selectedTeamId}
          managedTeams={challengers}
          opponents={opponents}
          initialOpponentTeamId={challengedTeamId}
          pitches={pitches}
        />
      </Suspense>
    ) : null;
  const challengeButton = (
    <button
      type="button"
      className="coach-primary-action"
      data-light-action="challenge"
      aria-haspopup="dialog"
      disabled={!canChallenge}
      onClick={() => setChallenge("open")}
    >
      {text("challengeCreate")}
    </button>
  );

  // An opponent-card handoff is a challenge setup, not the managed Team overview.
  if (challengedTeamId) {
    return (
      <div className="hooma-lane--content">
        <section className="control-room">
          <header className="control-room__header">
            <div>
              <h2>Challenge {opponent ? <bdi>{opponent.name}</bdi> : "a Team"}</h2>
              <a href="/teams/control">Back to Coach Control Room</a>
            </div>
          </header>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="success" role="status">
              {notice}
            </p>
          ) : null}
          {challengers.length ? (
            canChallenge ? (
              challengeButton
            ) : error ? null : (
              <p role="status">Loading challenge setup…</p>
            )
          ) : (
            <p className="status">You do not currently manage another Team.</p>
          )}
          <ChallengeBoard
            api={api.teams}
            incoming={incoming}
            outgoing={outgoing}
            onRun={runAction}
          />
        </section>
        {challengeFlow}
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="control-room">
        {selected && team ? (
          <TeamManagementHeader
            eyebrow="TEAM MANAGEMENT"
            title="Coach Control Room"
            name={team.name}
            badgeUrl={team.badgeUrl}
            bannerUrl={team.bannerUrl}
            city={team.city}
            houma={team.houma}
            profileHref={`/teams/${team.id}`}
          >
            <label>
              Managed Team
              <select
                value={selectedTeamId}
                onChange={(event) => setSelectedTeamId(event.target.value)}
              >
                {teams.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </label>
          </TeamManagementHeader>
        ) : (
          <header className="control-room__header">
            <div>
              <p className="eyebrow control-room__section-title">TEAM MANAGEMENT</p>
              <h2>Coach Control Room</h2>
            </div>
          </header>
        )}
        {error ? <p className="error">{error}</p> : null}
        {notice ? <p className="success">{notice}</p> : null}
        {!selected ? <p className="status">You do not currently manage a Team.</p> : null}
        {selected && team ? (
          <>
            <div className="control-room__priority-stack">
              <TeamSettingsCard team={team} />
              <LineupControlCard team={team} />
              <section className="panel control-room__priority-card">
                <div>
                  <p className="eyebrow">MATCHDAY</p>
                  <h3>{text("challengeCreate")}</h3>
                  <p>{text("challengeCreateHint")}</p>
                </div>
                {challengeButton}
              </section>
            </div>

            <div className="control-room__grid">
              <TeamJoinRequestsPanel teamId={team.id} onAccepted={reloadSelectedTeam} />
              <RosterCard api={api.teams} team={team} onRun={runAction} />
              <TeamDisciplinePanel teamId={team.id} players={team.players} />
              <AssistantCard api={api.teams} team={team} onRun={runAction} />
            </div>
            <ChallengeBoard
              api={api.teams}
              incoming={incoming}
              outgoing={outgoing}
              onRun={runAction}
            />
          </>
        ) : null}
      </section>
      {challengeFlow}
    </div>
  );
}

type TeamApi = ReturnType<typeof createHoomaApi>["teams"];
type RunAction = (
  action: () => Promise<unknown>,
  success: string,
  refreshTeam?: boolean,
) => Promise<void>;
type CardProps = { api: TeamApi; team: TeamControlDetail; onRun: RunAction };

function TeamSettingsCard({ team }: { team: TeamControlDetail }) {
  return (
    <section className="panel control-room__priority-card">
      <div>
        <p className="eyebrow">TEAM IDENTITY</p>
        <h3>Edit Team</h3>
        <p>Update the Team name, location, motto, crest and banner on a dedicated settings page.</p>
      </div>
      <a className="coach-primary-action" href={`/teams/${team.id}/edit`}>
        Edit Team
      </a>
    </section>
  );
}

function LineupControlCard({ team }: { team: TeamControlDetail }) {
  return (
    <section className="panel control-room__priority-card">
      <div>
        <p className="eyebrow">MATCHDAY SHAPE</p>
        <h3>Lineup control</h3>
        <p>
          The lineup builder is the dedicated Team lineup editor. Draft, publish and update the
          matchday shape there.
        </p>
      </div>
      <a className="coach-primary-action" href={`/teams/${team.id}/lineup`}>
        Open builder
      </a>
    </section>
  );
}

function RosterCard({ api, team, onRun }: CardProps) {
  return (
    <section className="panel">
      <p className="eyebrow">SQUAD</p>
      <h3>Roster</h3>
      <div className="control-list">
        {team.players.map((player) => (
          <div key={player.userId}>
            <span>{player.user.presentation?.displayName ?? player.userId}</span>
            <button
              type="button"
              onClick={() =>
                void onRun(() => api.removePlayer(team.id, player.userId), "Player removed.")
              }
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          void onRun(
            () => api.addPlayer(team.id, String(data.get("userId"))),
            "Player added.",
          ).then(() => form.reset());
        }}
      >
        <label>
          HOOMA User ID
          <input name="userId" required />
        </label>
        <button type="submit">Add player</button>
      </form>
    </section>
  );
}

function AssistantCard({ api, team, onRun }: CardProps) {
  return (
    <section className="panel">
      <p className="eyebrow">STAFF</p>
      <h3>Assistant</h3>
      <div className="control-list">
        {team.responsibilities
          .filter((row) => row.role === "ASSISTANT")
          .map((assistant) => (
            <div key={assistant.userId}>
              <span>{assistant.user.presentation?.displayName ?? assistant.userId}</span>
              <button
                type="button"
                onClick={() =>
                  void onRun(
                    () => api.revokeAssistant(team.id, assistant.userId),
                    "Assistant authority revoked.",
                  )
                }
              >
                Revoke
              </button>
            </div>
          ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const capabilities = CAPABILITIES.filter((capability) =>
            data.getAll("capability").includes(capability),
          );
          void onRun(
            () => api.assignAssistant(team.id, String(data.get("userId")), capabilities),
            "Assistant capabilities saved.",
          ).then(() => form.reset());
        }}
      >
        <label>
          User ID
          <input name="userId" required />
        </label>
        <fieldset>
          <legend>Delegated capabilities</legend>
          {CAPABILITIES.map((capability) => (
            <label className="check-row" key={capability}>
              <input type="checkbox" name="capability" value={capability} />
              {humanize(capability)}
            </label>
          ))}
        </fieldset>
        <button type="submit">Assign / update Assistant</button>
      </form>
    </section>
  );
}

function ChallengeBoard({
  api,
  incoming,
  outgoing,
  onRun,
}: {
  api: TeamApi;
  incoming: TeamChallengeSummary[];
  outgoing: TeamChallengeSummary[];
  onRun: RunAction;
}) {
  return (
    <section className="panel challenge-board">
      <p className="eyebrow">REQUESTS</p>
      <h3>Challenges</h3>
      <div className="challenge-columns">
        <div>
          <h4>Incoming</h4>
          {incoming.map((challenge) => (
            <ChallengeRow
              key={challenge.id}
              challenge={challenge}
              actions={
                challenge.status === "PENDING" ? (
                  <>
                    <button
                      data-light-action="positive"
                      type="button"
                      onClick={() =>
                        void onRun(
                          () => api.acceptChallenge(challenge.id),
                          "Challenge accepted.",
                          false,
                        )
                      }
                    >
                      Accept
                    </button>
                    <button
                      data-light-action="danger"
                      type="button"
                      onClick={() =>
                        void onRun(
                          () => api.declineChallenge(challenge.id),
                          "Challenge declined.",
                          false,
                        )
                      }
                    >
                      Decline
                    </button>
                  </>
                ) : null
              }
            />
          ))}
        </div>
        <div>
          <h4>Outgoing</h4>
          {outgoing.map((challenge) => (
            <ChallengeRow
              key={challenge.id}
              challenge={challenge}
              actions={
                challenge.status === "PENDING" ? (
                  <button
                    data-light-action="danger"
                    type="button"
                    onClick={() =>
                      void onRun(
                        () => api.cancelChallenge(challenge.id),
                        "Challenge cancelled.",
                        false,
                      )
                    }
                  >
                    Cancel
                  </button>
                ) : null
              }
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function ChallengeRow({
  challenge,
  actions,
}: {
  challenge: TeamChallengeSummary;
  actions: ReactNode;
}) {
  const location = challenge.place?.name || challenge.venueName || challenge.address;
  return (
    <article className="challenge-row">
      <div>
        <strong>
          {challenge.challengerTeam.name} → {challenge.challengedTeam.name}
        </strong>
        <span>{challenge.status}</span>
        {location ? <span>{location}</span> : null}
        {challenge.place ? <a href={`/pitch/${challenge.place.id}`}>View Pitch</a> : null}
      </div>
      <div className="challenge-actions">
        {actions}
        <a href={`/teams/challenges/${challenge.id}`}>Open</a>
      </div>
    </article>
  );
}

function humanize(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (letter) => letter.toUpperCase());
}
