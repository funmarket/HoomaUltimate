import { useEffect, useState } from "react";
import type { PitchResourceSummary } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api";
import { HoomaApiError } from "../http";

export type PitchManagedResources =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string; readonly accessDenied: boolean }
  | { readonly status: "ready"; readonly items: readonly PitchResourceSummary[] };

export function usePitchManagedResources(
  api: PitchApi,
  placeId: string | null,
  revision: number,
  protectedError: (reason: unknown, fallback: string) => string,
): PitchManagedResources {
  const [read, setRead] = useState<{
    readonly api: PitchApi;
    readonly placeId: string;
    readonly revision: number;
    readonly result: Exclude<PitchManagedResources, { status: "loading" }>;
  } | null>(null);

  useEffect(() => {
    if (!placeId) return;
    let current = true;
    void api.listResources(placeId).then(
      (items) => {
        if (current) setRead({ api, placeId, revision, result: { status: "ready", items } });
      },
      (reason: unknown) => {
        if (current) {
          const message = protectedError(reason, "Unable to load Pitch fields");
          const accessDenied =
            reason instanceof HoomaApiError && (reason.status === 401 || reason.status === 403);
          setRead({ api, placeId, revision, result: { status: "failed", message, accessDenied } });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [api, placeId, revision, protectedError]);

  return read?.api === api && read.placeId === placeId && read.revision === revision
    ? read.result
    : { status: "loading" };
}
