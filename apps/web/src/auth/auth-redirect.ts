export function safeAuthReturnTo(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !/[\\\s]/u.test(value)
    ? value
    : "/";
}

export function telegramSetupHref(returnTo: string): string {
  const query = new URLSearchParams({ connectTelegram: "1", returnTo: safeAuthReturnTo(returnTo) });
  return `/settings?${query}#telegram-link`;
}

type ApiError = Error & { code?: string };

export function redirectIfAuthenticationRequired(reason: unknown): boolean {
  const error = reason as Partial<ApiError>;
  if (error?.code !== "AUTH_REQUIRED") return false;

  const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.assign(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  return true;
}

export function protectedActionError(reason: unknown, fallback: string): string {
  if (redirectIfAuthenticationRequired(reason)) return "";
  return reason instanceof Error ? reason.message : fallback;
}
