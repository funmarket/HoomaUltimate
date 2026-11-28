export function resolveCanonicalUserPhotoUrl(
  value: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!value) return null;
  if (!/^\/api\/public\/v1\/profiles\/avatar\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(value)) {
    return value;
  }
  return `${apiBaseUrl.replace(/\/$/, "")}${value}`;
}
