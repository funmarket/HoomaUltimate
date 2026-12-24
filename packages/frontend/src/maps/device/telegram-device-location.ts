import type {
  DeviceLocationAdapter,
  DeviceLocationAdapterFailure,
  LocationPermissionState,
} from "./device-location.js";

/** Telegram Mini Apps LocationManager (Bot API 8.0). Only the members this adapter uses. */
export type TelegramLocationData = {
  readonly latitude: number;
  readonly longitude: number;
  readonly horizontal_accuracy?: number | null;
};

export type TelegramLocationManager = {
  readonly isInited: boolean;
  readonly isLocationAvailable: boolean;
  readonly isAccessRequested: boolean;
  readonly isAccessGranted: boolean;
  init(callback?: () => void): void;
  getLocation(callback: (location: TelegramLocationData | null) => void): void;
};

export type TelegramLocationHost = {
  readonly initData?: string;
  readonly LocationManager?: TelegramLocationManager;
  onEvent?(eventType: "locationManagerUpdated", handler: () => void): void;
  offEvent?(eventType: "locationManagerUpdated", handler: () => void): void;
};

/** The Telegram host, only when HOOMA runs inside Telegram and the client has LocationManager. */
type TelegramSource = { readonly Telegram?: { readonly WebApp?: TelegramLocationHost } };

export function readTelegramLocationHost(
  source: TelegramSource | undefined = typeof window === "undefined"
    ? undefined
    : (window as unknown as TelegramSource),
): TelegramLocationHost | null {
  const webApp = source?.Telegram?.WebApp;
  // The browser also loads telegram-web-app.js; only a Telegram launch carries initData.
  return webApp?.initData && webApp.LocationManager ? webApp : null;
}

function permissionOf(manager: TelegramLocationManager): LocationPermissionState {
  if (!manager.isLocationAvailable) return "UNAVAILABLE";
  if (!manager.isAccessRequested) return "PROMPT";
  return manager.isAccessGranted ? "GRANTED" : "DENIED";
}

const TELEGRAM_FOLLOW_INTERVAL_MS = 2_000;

export function createTelegramDeviceLocation(host: TelegramLocationHost): DeviceLocationAdapter {
  const manager = host.LocationManager;
  const adapter: DeviceLocationAdapter = {
    acquire(options, onPosition, onFailure) {
      if (!manager) {
        onFailure("UNSUPPORTED");
        return;
      }
      let settled = false;
      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        action();
      };
      const fail = (reason: DeviceLocationAdapterFailure) => settle(() => onFailure(reason));
      // LocationManager has no timeout of its own; honour the caller's.
      const timer = setTimeout(() => fail("TIMEOUT"), options.timeout);
      const request = () => {
        // A late init callback must not start acquisition after the caller's timeout or a failure.
        if (settled) return;
        if (!manager.isLocationAvailable) {
          fail("UNAVAILABLE");
          return;
        }
        try {
          manager.getLocation((location) => {
            if (!location) {
              // Null means no fix: refusal when access was requested and not granted, otherwise unavailable.
              fail(
                manager.isAccessRequested && !manager.isAccessGranted
                  ? "PERMISSION_DENIED"
                  : "UNAVAILABLE",
              );
              return;
            }
            // Accuracy is never invented: a fix without a reported accuracy cannot satisfy the
            // strict GPS requirements, so it is treated as unavailable.
            const accuracy = location.horizontal_accuracy;
            if (typeof accuracy !== "number") {
              fail("UNAVAILABLE");
              return;
            }
            settle(() =>
              onPosition({
                coords: {
                  latitude: location.latitude,
                  longitude: location.longitude,
                  accuracy,
                },
                timestamp: Date.now(),
              }),
            );
          });
        } catch {
          fail("UNAVAILABLE");
        }
      };
      try {
        if (manager.isInited) request();
        else manager.init(request);
      } catch {
        fail("UNAVAILABLE");
      }
    },

    // LocationManager has no watch call, so following asks for one position after another.
    follow(options, onPosition, onFailure) {
      let stopped = false;
      let next: ReturnType<typeof setTimeout> | undefined;
      const poll = () => {
        const again = () => {
          if (!stopped) next = setTimeout(poll, TELEGRAM_FOLLOW_INTERVAL_MS);
        };
        adapter.acquire(
          options,
          (position) => {
            if (stopped) return;
            onPosition(position);
            again();
          },
          (reason) => {
            if (stopped) return;
            onFailure(reason);
            if (reason !== "PERMISSION_DENIED" && reason !== "UNSUPPORTED") again();
          },
        );
      };
      poll();
      return () => {
        stopped = true;
        clearTimeout(next);
      };
    },

    observePermission(listener) {
      let active = true;
      const emit = () => {
        if (active && manager) listener(permissionOf(manager));
      };
      if (!manager) {
        listener("UNAVAILABLE");
        return () => {};
      }
      host.onEvent?.("locationManagerUpdated", emit);
      // Initialization reads availability and permission; it does not start location acquisition.
      try {
        if (manager.isInited) emit();
        else manager.init(emit);
      } catch {
        listener("UNAVAILABLE");
      }
      return () => {
        active = false;
        host.offEvent?.("locationManagerUpdated", emit);
      };
    },
  };
  return adapter;
}
