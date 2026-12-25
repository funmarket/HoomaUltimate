import { useState, type ReactNode } from "react";
import { useArenaPicture } from "../use-arena-picture";

/** One picture, or what stands in its place when there is none or it does not load. */
export function PassportPicture({
  src,
  fallback = null,
}: {
  readonly src: string | null;
  readonly fallback?: ReactNode;
}) {
  const shown = useArenaPicture(src);
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || (shown && shown === broken)) return fallback;
  return shown ? <img src={shown} alt="" onError={() => setBroken(shown)} /> : null;
}
