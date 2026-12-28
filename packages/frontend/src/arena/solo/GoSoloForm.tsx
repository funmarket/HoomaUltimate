import { useState } from "react";
import {
  ARENA_SOLO_KINDS,
  ARENA_SOLO_NAME_MAX,
  type ArenaSoloKind,
  type ArenaSoloLive,
} from "@hooma/contracts/arena-solo";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayStep } from "../../events/PlayStepFlow";
import { ArenaForm } from "../challenges/ArenaForm";
import { useSendChallenge } from "../challenges/use-send-challenge";
import { SOLO_KIND } from "./solo-text";
import { useSoloApi } from "./use-solo";

/** Going live alone: what you are doing, then where you stream it. */
export function GoSoloForm({
  onClose,
  onDone,
}: {
  readonly onClose: () => void;
  readonly onDone: (live: ArenaSoloLive) => void;
}) {
  const api = useSoloApi();
  const { pending, error, setError, send } = useSendChallenge<ArenaSoloLive>(
    onDone,
    "Unable to go live",
  );
  const [kind, setKind] = useState<ArenaSoloKind | "">("");
  const [name, setName] = useState("");

  return (
    <ArenaForm
      label="Go solo live"
      publish="I'm live"
      pending={pending}
      alert={error}
      describe={() => [name.trim(), kind ? SOLO_KIND[kind] : ""]}
      onClose={onClose}
      onSubmit={(data) => {
        if (!kind) return;
        const link = String(data.get("link") ?? "").trim();
        void send(() => api.start({ kind, name: name.trim(), link }));
      }}
    >
      <PlayStep id="what" title="What are you doing?">
        <PlayChoices
          legend="What are you doing?"
          hideLegend
          name="kind"
          layout="pills"
          required
          value={kind}
          onChange={(value) => {
            setKind(value as ArenaSoloKind);
            setError("");
          }}
          options={ARENA_SOLO_KINDS.map((value) => ({ value, label: SOLO_KIND[value] }))}
        />
        <label className="play-field">
          <span>Name</span>
          <input
            className="play-input"
            name="name"
            required
            autoComplete="off"
            maxLength={ARENA_SOLO_NAME_MAX}
            placeholder="Hill training for beginners"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </PlayStep>
      <PlayStep id="where" title="Where are you streaming?">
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
        <p className="play-hint">
          Start your live there first, then paste its link. People watch it here in HOOMA.
        </p>
      </PlayStep>
    </ArenaForm>
  );
}
