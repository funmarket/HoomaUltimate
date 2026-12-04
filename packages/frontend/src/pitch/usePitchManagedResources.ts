import { useEffect, useState } from "react";
import type { PitchResourceSummary } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api";

export type PitchManagedResources =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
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
          setRead({ api, placeId, revision, result: { status: "failed", message } });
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
