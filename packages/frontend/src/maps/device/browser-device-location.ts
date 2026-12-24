import type {
  DeviceLocationAdapter,
  DeviceLocationAdapterFailure,
  LocationPermissionState,
} from "./device-location.js";

type BrowserLocationSource = {
  readonly geolocation?: Pick<Geolocation, "getCurrentPosition"> &
    Partial<Pick<Geolocation, "watchPosition" | "clearWatch">>;
  readonly permissions?: Pick<Permissions, "query">;
};

const permissionStates: Record<PermissionState, LocationPermissionState> = {
  granted: "GRANTED",
  denied: "DENIED",
  prompt: "PROMPT",
};

function positionFailure(code: number): DeviceLocationAdapterFailure {
  switch (code) {
    case 1:
      return "PERMISSION_DENIED";
    case 3:
      return "TIMEOUT";
    default:
      return "UNAVAILABLE";
  }
}

export function createBrowserDeviceLocation(
  browser: BrowserLocationSource = typeof navigator === "undefined" ? {} : navigator,
): DeviceLocationAdapter {
  return {
    acquire(options, onPosition, onFailure) {
      if (!browser.geolocation?.getCurrentPosition) {
        onFailure("UNSUPPORTED");
        return;
      }
      try {
        browser.geolocation.getCurrentPosition(
          onPosition,
          (error) => onFailure(positionFailure(error.code)),
          options,
        );
      } catch {
        onFailure("UNAVAILABLE");
      }
    },

    follow(options, onPosition, onFailure) {
      const source = browser.geolocation;
      if (!source?.watchPosition || !source.clearWatch) {
        onFailure("UNSUPPORTED");
        return () => {};
      }
      try {
        const id = source.watchPosition(
          onPosition,
          (error) => onFailure(positionFailure(error.code)),
          options,
        );
        return () => source.clearWatch!(id);
      } catch {
        onFailure("UNAVAILABLE");
        return () => {};
      }
    },

    observePermission(listener) {
      let active = true;
      let stopListening: (() => void) | undefined;

      async function observe() {
        if (!browser.geolocation?.getCurrentPosition) {
          listener("UNAVAILABLE");
          return;
        }
        let status: PermissionStatus | undefined;
        try {
          status = await browser.permissions?.query({ name: "geolocation" });
        } catch {
          // A failed permission query does not prevent an explicit location request.
        }
        if (!active || !status) return;
        const permission = status;
        const update = () => {
          if (active) listener(permissionStates[permission.state]);
        };
        permission.addEventListener("change", update);
        stopListening = () => permission.removeEventListener("change", update);
        update();
      }

      void observe();
      return () => {
        active = false;
        stopListening?.();
      };
    },
  };
}
