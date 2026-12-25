/** A place in a newest-first list, exact even when several rows share one instant. */
export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString("base64url");
}

export function decodeCursor(cursor: string): { at: Date; id: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === "string" &&
      typeof parsed[1] === "string" &&
      !Number.isNaN(Date.parse(parsed[0])) &&
      parsed[1].length > 0
    ) {
      return { at: new Date(parsed[0]), id: parsed[1] };
    }
  } catch {
    // Invalid and stale cursors share the same empty result response at the service boundary.
  }
  return null;
}
