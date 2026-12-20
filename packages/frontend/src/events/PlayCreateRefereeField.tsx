import { useEffect, useMemo, useState } from "react";
import { refereeUsernameSchema } from "@hooma/contracts";
import type { RefereeAppointmentCandidate, RefereeTeammatePage } from "@hooma/contracts/profile";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { createCommunitiesApi } from "../communities/api";
import { useHoomaFrontend } from "../context";
import { createProfileApi } from "../profile-api";
import { createTeamsApi } from "../teams/api";

type RefereeChoice = "" | "DIRECTORY" | "PEOPLE" | "USERNAME";

export function PlayCreateRefereeField({
  candidateCommunityId,
  organizer,
  busy,
}: {
  candidateCommunityId: string;
  organizer: RefereeAppointmentCandidate | undefined;
  busy: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const { transport } = useHoomaFrontend();
  const profiles = useMemo(() => createProfileApi(transport), [transport]);
  const teams = useMemo(() => createTeamsApi(transport), [transport]);
  const communities = useMemo(() => createCommunitiesApi(transport), [transport]);
  const [choice, setChoice] = useState<RefereeChoice>("");
  const [username, setUsername] = useState("");
  const [page, setPage] = useState<RefereeTeammatePage>({ items: [], nextCursor: null });
  const [cursor, setCursor] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (choice !== "DIRECTORY" && choice !== "PEOPLE") return;
    const controller = new AbortController();

    async function load(): Promise<RefereeTeammatePage> {
      if (choice === "DIRECTORY") return profiles.refereeDirectory(cursor, controller.signal);
      const [next, members] = await Promise.all([
        teams.refereeTeammates(cursor, controller.signal),
        !cursor && candidateCommunityId
          ? communities.members(candidateCommunityId).catch(() => [])
          : Promise.resolve([]),
      ]);
      return {
        ...next,
        items: [
          ...next.items,
          ...members.flatMap(({ presentation }) => (presentation ? [presentation] : [])),
        ],
      };
    }

    setStatus("loading");
    void load().then(
      (next) => {
        if (controller.signal.aborted) return;
        setPage((previous) => ({
          ...next,
          items: [
            ...new Map(
              [...(cursor ? previous.items : []), ...next.items].map((item) => [
                item.username,
                item,
              ]),
            ).values(),
          ],
        }));
        setStatus("ready");
      },
      () => {
        if (!controller.signal.aborted) setStatus("error");
      },
    );
    return () => controller.abort();
  }, [choice, cursor, retry, profiles, teams, communities, candidateCommunityId]);

  const people =
    choice === "PEOPLE" && organizer
      ? [organizer, ...page.items.filter((person) => person.username !== organizer.username)]
      : page.items;

  const selectedUsername = refereeUsernameSchema.safeParse(username).data;

  function choose(next: RefereeChoice) {
    setChoice(next);
    setUsername("");
    setCursor(undefined);
    setPage({ items: [], nextCursor: null });
    setStatus("loading");
  }

  return (
    <div className="play-create-referee">
      <div className="hooma-touch-field">
        <select
          aria-label={t("refereeCreateOptional")}
          value={choice}
          onChange={(event) => choose(event.target.value as RefereeChoice)}
          disabled={busy}
        >
          <option value="">{t("refereeCreateOptional")}</option>
          <option value="DIRECTORY">{t("refereeCreateDirectory")}</option>
          <option value="PEOPLE">{t("refereeCreatePeople")}</option>
          <option value="USERNAME">{t("refereeCreateUsername")}</option>
        </select>
      </div>
      {choice === "USERNAME" ? (
        <div className="hooma-touch-field">
          <input
            aria-label={t("refereeCreateUsername")}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="@username"
            maxLength={65}
            autoComplete="off"
            disabled={busy}
          />
        </div>
      ) : choice ? (
        <>
          <div className="hooma-touch-field">
            <select
              aria-label={
                choice === "DIRECTORY" ? t("refereeCreateDirectory") : t("refereeCreatePeople")
              }
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={busy || !people.length}
            >
              <option value="">
                {status === "loading" && !people.length
                  ? t("loadingReferees")
                  : t("refereeSearchChoose")}
              </option>
              {people.map((person) => (
                <option key={person.username} value={person.username}>
                  {choice === "PEOPLE" && person.username === organizer?.username
                    ? t("refereeCreateYou", { username: person.username })
                    : `${person.displayName} (@${person.username})`}
                </option>
              ))}
            </select>
          </div>
          {status === "error" ? (
            <button
              type="button"
              className="hooma-outline-control hooma-outline-control--quiet"
              onClick={() => setRetry((value) => value + 1)}
              disabled={busy}
            >
              {t("retryReferees")}
            </button>
          ) : page.nextCursor && status === "ready" ? (
            <button
              type="button"
              className="hooma-outline-control hooma-outline-control--quiet"
              onClick={() => setCursor(page.nextCursor ?? undefined)}
              disabled={busy}
            >
              {t("moreReferees")}
            </button>
          ) : status === "ready" && !people.length ? (
            <small role="status">{t("emptyReferees")}</small>
          ) : null}
        </>
      ) : null}
      {selectedUsername ? (
        <small>
          {t(
            selectedUsername === organizer?.username
              ? "refereeCreateSelfReady"
              : "refereeCreatePending",
          )}
        </small>
      ) : null}
      <input type="hidden" name="refereeUsername" value={username} />
    </div>
  );
}
