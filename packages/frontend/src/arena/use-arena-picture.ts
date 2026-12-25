import { useEffect, useState } from "react";
import { useHoomaFrontend } from "../context";
import { requestBlob } from "../http";
import { resolveApiPathUrl } from "../user-photo";

/** The address to show an athlete's picture from. A member's own are read as the member. */
export function useArenaPicture(src: string | null): string | null {
  const { transport } = useHoomaFrontend();
  const own = src?.startsWith("/api/v1/arena/") ? src : null;
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    setBlobUrl(null);
    if (!own) return;
    const abort = new AbortController();
    let url: string | null = null;
    void requestBlob(transport, own, { signal: abort.signal, cache: "no-store" }).then(
      (blob) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setBlobUrl(url);
      },
      () => undefined,
    );
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [own, transport]);

  if (own) return blobUrl;
  return src?.startsWith("/api/") ? resolveApiPathUrl(src, transport.baseUrl) : src;
}
