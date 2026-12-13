// Canonical validator for same-application return paths received in a query string
// (for example `?returnTo=`). Only a same-origin path is accepted; anything else
// falls back to the supplied path. Resolution uses the WHATWG URL parser so that
// browser normalisation (backslash-as-slash, tab/newline stripping, dot segments)
// is judged after it has happened, not before.

const RETURN_PATH_MAX_LENGTH = 2048;
const RESOLUTION_BASE = "https://return-path.invalid";
// Control characters, including tab and newline which WHATWG URL parsing silently strips.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

export function safeInternalReturnPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || value.length > RETURN_PATH_MAX_LENGTH) return fallback;
  if (CONTROL_CHARACTER.test(value) || value.includes("\\")) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;

  let resolved: URL;
  try {
    resolved = new URL(value, RESOLUTION_BASE);
  } catch {
    return fallback;
  }
  if (resolved.origin !== RESOLUTION_BASE) return fallback;
  // Dot-segment normalisation can turn a single-slash input into a protocol-relative path
  // (for example `/..//evil.example` resolves to pathname `//evil.example`).
  if (!resolved.pathname.startsWith("/") || resolved.pathname.startsWith("//")) return fallback;

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}
