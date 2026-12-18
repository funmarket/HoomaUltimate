import { createHash } from "node:crypto";

/** An opaque equality token, not a media identifier or access credential. */
export function teamIdentityVersion(mediaId: string): string {
  return createHash("sha256").update(mediaId).digest("hex");
}
