import { useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../../context";
import { createDirectoryApi } from "./directory-api";

/**
 * The usernames among these whose Passport can be opened, in lower case. A failed look shows no
 * link rather than a link to nothing.
 */
export function usePublishedPassports(usernames: readonly string[]): ReadonlySet<string> {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createDirectoryApi(transport), [transport]);
  const [found, setFound] = useState<ReadonlySet<string>>(new Set());
  const wanted = usernames.slice(0, 100).join(",");

  useEffect(() => {
    setFound(new Set());
    if (!wanted) return;
    const abort = new AbortController();
    void api
      .published(wanted.split(","), abort.signal)
      .then((answer) => {
        if (!abort.signal.aborted)
          setFound(new Set(answer.usernames.map((name) => name.toLowerCase())));
      })
      // A failed or unreadable answer leaves the set empty.
      .catch(() => undefined);
    return () => abort.abort();
  }, [api, wanted]);

  return found;
}
