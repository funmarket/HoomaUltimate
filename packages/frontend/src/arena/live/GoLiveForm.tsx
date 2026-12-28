import { useEffect, useMemo, useState } from "react";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { streamLinkAddress } from "@hooma/contracts/arena-live";
import { useHoomaFrontend } from "../../context";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayStep } from "../../events/PlayStepFlow";
import { shortName } from "../athlete-name";
import { ArenaForm, type ArenaFormProps } from "../challenges/ArenaForm";
import { agreedText, whenText } from "../challenges/arena-challenge-text";
import { sidesOf } from "../challenges/challenge-stage";
import { useSendChallenge } from "../challenges/use-send-challenge";
import { createArenaLiveApi } from "./arena-live-api";

/** An athlete's own live link, or the opponent's when one camera shows them both. */
export function GoLiveForm({
  challenge,
  onClose,
  onDone,
}: ArenaFormProps & { readonly challenge: ArenaChallenge }) {
  const { transport } = useHoomaFrontend();
  const live = useMemo(() => createArenaLiveApi(transport), [transport]);
  const { api, pending, error, setError, send } = useSendChallenge(onDone, "Unable to go live");
  const [camera, setCamera] = useState("OWN");
  const [theirs, setTheirs] = useState<string | null>(null);
  const { id, viewerRole, startsAt } = challenge;
  const name = shortName(sidesOf(challenge).opponent);
  const together = camera === "SAME";

  // Asked again each time it is chosen: they may have gone live in between.
  useEffect(() => {
    if (!together) return;
    const abort = new AbortController();
    void live.watch(id, abort.signal).then(
      ({ streams }) => {
        const found = streams.find(({ role }) => role !== viewerRole);
        if (!abort.signal.aborted) setTheirs(found ? streamLinkAddress(found) : null);
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [live, id, viewerRole, together]);

  function submit(data: FormData) {
    const link = together ? theirs : String(data.get("link") ?? "").trim();
    if (!link) return setError(`${name} isn't live yet. Use your own link, or wait for them.`);
    void send(async () => {
      await live.save(id, link);
      await live.goLive(id);
      return api.get(id);
    });
  }

  return (
    <ArenaForm
      label="Go live"
      publish="I'm live"
      pending={pending}
      alert={error}
      describe={() => [agreedText(challenge), startsAt ? whenText(startsAt) : ""]}
      onClose={onClose}
      onSubmit={submit}
    >
      <PlayStep id="live" title="Where are you streaming?">
        <PlayChoices
          legend="Camera"
          hideLegend
          name="camera"
          layout="switch"
          value={camera}
          onChange={(value) => {
            setCamera(value);
            setError("");
          }}
          options={[
            { value: "OWN", label: "My own live" },
            { value: "SAME", label: `In ${name}'s video` },
          ]}
        />
        {together ? (
          <p className="play-hint">One camera shows you both.</p>
        ) : (
          <label className="play-field">
            <span>Your live link</span>
            <input
              className="play-input"
              name="link"
              type="url"
              inputMode="url"
              required
              autoComplete="off"
              maxLength={300}
              placeholder="YouTube, Twitch or Kick link"
            />
          </label>
        )}
        <p className="play-hint">
          Voting opens when you are both live. If one of you isn't live 30 minutes after the start
          time, the other wins.
        </p>
      </PlayStep>
    </ArenaForm>
  );
}
