import { detectDeviceTimezone } from "./time/device-timezone";

export class HoomaApiError extends Error {
  readonly code?: string;
  readonly status: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HoomaApiError";
    this.status = status;
    if (code !== undefined) this.code = code;
  }
}

export type HoomaTransport = {
  readonly baseUrl: string;
  readonly credentials?: RequestCredentials;
  readonly getHeaders?: () => HeadersInit;
  readonly onAuthenticationRequired?: () => void;
  readonly authenticationHref?: (returnTo: string) => string | null;
};

export async function request<T>(
  transport: HoomaTransport,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const zone = detectDeviceTimezone();
  const response = await fetch(`${transport.baseUrl}${path}`, {
    ...init,
    ...(transport.credentials ? { credentials: transport.credentials } : {}),
    headers: {
      "content-type": "application/json",
      ...(zone.kind === "detected" ? { "X-Hooma-Time-Zone": zone.timezone } : {}),
      ...(transport.getHeaders?.() ?? {}),
      ...init?.headers,
    },
  });
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: { code?: string; message?: string; details?: unknown; issues?: unknown };
  };
  if (!response.ok) {
    throw new HoomaApiError(
      body.error?.message ?? `Request failed (${response.status})`,
      response.status,
      body.error?.code,
      body.error?.details ??
        (body.error?.code === "VALIDATION_ERROR" ? body.error?.issues : undefined),
    );
  }
  return body;
}

/** True when a request was refused only because nobody is signed in. */
export function isSignedOut(reason: unknown): boolean {
  return reason instanceof HoomaApiError && reason.code === "AUTH_REQUIRED";
}

/** A browsing read: the member route, or its public twin when nobody is signed in. */
export async function requestOrGuest<T>(
  transport: HoomaTransport,
  memberPath: string,
  guestPath: string,
  init?: RequestInit,
): Promise<T> {
  try {
    return await request<T>(transport, memberPath, init);
  } catch (reason) {
    if (!isSignedOut(reason)) throw reason;
    return request<T>(transport, guestPath, init);
  }
}

export async function requestBinary<T>(
  transport: HoomaTransport,
  path: string,
  body: Blob,
  contentType: string,
  init?: Omit<RequestInit, "body">,
): Promise<T> {
  const headers = Object.fromEntries(new Headers(init?.headers).entries());
  return request<T>(transport, path, {
    ...init,
    headers: {
      ...headers,
      "content-type": contentType,
    },
    body,
  });
}

export async function requestBlob(
  transport: HoomaTransport,
  path: string,
  init?: RequestInit,
): Promise<Blob> {
  const response = await fetch(`${transport.baseUrl}${path}`, {
    ...init,
    ...(transport.credentials ? { credentials: transport.credentials } : {}),
    headers: {
      ...(transport.getHeaders?.() ?? {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
    };
    throw new HoomaApiError(
      body.error?.message ?? `Request failed (${response.status})`,
      response.status,
      body.error?.code,
    );
  }
  return response.blob();
}
