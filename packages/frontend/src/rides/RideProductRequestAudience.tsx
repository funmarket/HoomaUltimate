import type { MeResponse } from "@hooma/contracts";
import type { RideRequestAudienceCommand } from "@hooma/contracts/rides";
import { useEffect, useId, useState } from "react";
import { useHoomaFrontend } from "../context";

type Membership = MeResponse["communities"][number];
type MembershipState =
  | { status: "loading" }
  | { status: "ready"; rows: readonly Membership[] }
  | { status: "error"; message: string };
type AudienceChoice = "GLOBAL" | "ONE" | "ALL_CURRENT";

const options = [
  ["GLOBAL", "Everyone", "Visible in normal Ride request discovery."],
  ["ONE", "One of my HOOMAs", "Only eligible members of the HOOMA you choose."],
  ["ALL_CURRENT", "All my HOOMAs", "Only eligible members of your current HOOMAs."],
] as const;

export function RideProductRequestAudience({
  value,
  savedLabel,
  onChange,
}: {
  readonly value: RideRequestAudienceCommand | null;
  readonly savedLabel: string;
  readonly onChange: (value: RideRequestAudienceCommand, label: string) => void;
}) {
  const { api, protectedError } = useHoomaFrontend();
  const [attempt, setAttempt] = useState(0);
  const [membership, setMembership] = useState<MembershipState>({ status: "loading" });
  const radioGroup = useId();
  const choices = membership.status === "ready" ? membership.rows : [];
  const selectedChoice = value?.scope === "COMMUNITY" ? value.selection : value?.scope;
  const currentId =
    value?.scope === "COMMUNITY" && value.selection === "ONE" ? value.communityId : "";
  const currentCommunity = choices.find((row) => row.id === currentId);

  useEffect(() => {
    let current = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (current) setMembership({ status: "ready", rows: me?.communities ?? [] });
      })
      .catch((reason) => {
        if (current)
          setMembership({
            status: "error",
            message: protectedError(reason, "Could not load your HOOMAs."),
          });
      });
    return () => {
      current = false;
    };
  }, [api, attempt, protectedError]);

  function selectCommunity(community: Membership) {
    onChange({ scope: "COMMUNITY", selection: "ONE", communityId: community.id }, community.name);
  }

  function choose(choice: AudienceChoice) {
    if (choice === "GLOBAL") {
      onChange({ scope: "GLOBAL" }, "Everyone");
    } else if (choice === "ALL_CURRENT" && choices.length) {
      onChange({ scope: "COMMUNITY", selection: "ALL_CURRENT" }, "All my HOOMAs");
    } else if (choice === "ONE") {
      const row = currentCommunity ?? choices[0];
      if (row) selectCommunity(row);
    }
  }

  return (
    <section className="ride-form-section ride-share-with">
      <h2 className="eyebrow">Share with</h2>
      <fieldset className="ride-audience-choice">
        <legend>Who should see this Ride request?</legend>
        {!value ? (
          <p className="ride-audience-current">
            Current saved audience: <strong>{savedLabel}</strong>. It stays unchanged unless you
            choose a new option.
          </p>
        ) : null}
        {options.map(([key, label, description]) => {
          const checked = selectedChoice === key;
          const disabled = key !== "GLOBAL" && choices.length === 0;
          const details = `${radioGroup}-${key}`;
          return (
            <label
              className={checked ? "is-selected" : ""}
              aria-disabled={disabled || undefined}
              key={key}
            >
              <input
                type="radio"
                name={radioGroup}
                aria-label={label}
                aria-describedby={details}
                value={key}
                checked={checked}
                disabled={disabled}
                onChange={() => choose(key)}
              />
              <span>
                <strong>{label}</strong>
                <small id={details}>{description}</small>
              </span>
            </label>
          );
        })}
      </fieldset>
      {selectedChoice === "ONE" ? (
        <label className="ride-field ride-community-select">
          <span>Choose one HOOMA</span>
          <select
            value={currentCommunity?.id ?? ""}
            required
            onChange={(event) => {
              const row = choices.find((community) => community.id === event.target.value);
              if (row) selectCommunity(row);
            }}
          >
            <option value="" disabled>
              Select a HOOMA
            </option>
            {choices.map((community) => (
              <option key={community.id} value={community.id}>
                {community.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {membership.status === "loading" ? <p role="status">Loading your HOOMAs…</p> : null}
      {membership.status === "error" ? (
        <>
          <p role="alert">{membership.message}</p>
          <button
            className="ride-button"
            type="button"
            onClick={() => {
              setMembership({ status: "loading" });
              setAttempt((value) => value + 1);
            }}
          >
            Retry loading HOOMAs
          </button>
        </>
      ) : null}
      {membership.status === "ready" ? (
        <p className="ride-audience-note">
          {choices.length
            ? "All my HOOMAs is resolved by the server when this request is saved."
            : "Join or create a HOOMA to share this Ride request with a community."}
        </p>
      ) : null}
    </section>
  );
}
