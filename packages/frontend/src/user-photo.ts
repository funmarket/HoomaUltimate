export function resolveCanonicalUserPhotoUrl(
  value: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!value) return null;
  if (!/^\/api\/public\/v1\/profiles\/avatar\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(value)) {
    return value;
  }
  return resolveApiPathUrl(value, apiBaseUrl);
}

export function resolveApiPathUrl(
  value: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!value) return null;
  const baseUrl = apiBaseUrl.replace(/\/$/, "");
  if (!baseUrl) return value;
  try {
    return new URL(value, `${baseUrl}/`).toString();
  } catch {
    return null;
  }
}
