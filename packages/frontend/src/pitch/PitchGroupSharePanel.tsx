import { useEffect, useMemo, useState } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { PitchShareTarget } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { createPitchApi } from "./api";

interface Group extends PitchShareTarget {
  readonly name: string;
}

function groupsOf(me: MeResponse): Group[] {
  return [
    ...me.communities.map((group) => ({
      targetType: "COMMUNITY" as const,
      targetId: group.id,
      name: group.name,
    })),
    ...me.teams
      .filter((team) => team.isPlayer || team.responsibilities.length > 0)
      .map((team) => ({ targetType: "TEAM" as const, targetId: team.id, name: team.name })),
    ...me.athletesCommunities.map((group) => ({
      targetType: "ATHLETES" as const,
      targetId: group.id,
      name: group.name,
    })),
  ];
}

const KIND: Record<PitchShareTarget["targetType"], string> = {
  COMMUNITY: "groupSharing.hooma",
  TEAM: "groupSharing.team",
  ATHLETES: "groupSharing.squad",
};

const keyOf = (target: PitchShareTarget) => `${target.targetType}:${target.targetId}`;

/** Lets the booker share a live reservation with the groups they belong to. */
export function PitchGroupSharePanel({ bookingId }: { readonly bookingId: string }) {
  const { api: hoomaApi, transport, protectedError } = useHoomaFrontend();
  const { t } = useHoomaTranslation();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [shared, setShared] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void Promise.all([hoomaApi.identity.me(), api.listBookingShareTargets(bookingId)])
      .then(([me, targets]) => {
        if (!current) return;
        setGroups(groupsOf(me));
        setShared(new Set(targets.targets.map(keyOf)));
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, hoomaApi, bookingId]);

  if (!groups.length) return null;

  async function toggle(group: Group) {
    const target = { targetType: group.targetType, targetId: group.targetId };
    const on = shared.has(keyOf(target));
    setBusy(keyOf(target));
    setError("");
    try {
      const result = on
        ? await api.stopSharingBookingWithGroup(bookingId, target)
        : await api.shareBookingWithGroup(bookingId, target);
      setShared(new Set(result.targets.map(keyOf)));
    } catch (reason) {
      setError(protectedError(reason, "Unable to update sharing"));
    } finally {
      setBusy("");
    }
  }

  return (
    <fieldset className="pitch-group-share" disabled={busy !== ""}>
      <legend>{t("groupSharing.shareWithMyGroups")}</legend>
      {groups.map((group) => {
        const on = shared.has(keyOf(group));
        return (
          <label key={keyOf(group)}>
            <input type="checkbox" checked={on} onChange={() => void toggle(group)} />
            {group.name} · {t(KIND[group.targetType])}
          </label>
        );
      })}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
