import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Ride map rendering and location lookup use MapLibre/OpenStreetMap without an alternate map API path", () => {
  const config = source("packages/config/src/index.ts");
  const container = source("apps/api/src/bootstrap/container.ts");
  const envExample = source(".env.example");
  const rasterStyle = source("packages/frontend/src/maps/osm-raster-style.ts");
  const picker = source("packages/frontend/src/maps/OsmLocationPicker.tsx");
  const rideBackend = source(
    "apps/api/src/modules/geolocation/infrastructure/openstreetmap-location.provider.ts",
  );

  assert.match(config, /RIDE_NOMINATIM_BASE_URL/);
  assert.match(container, /OpenStreetMapLocationProvider/);
  assert.match(rasterStyle, /https:\/\/tile\.openstreetmap\.org/);
  assert.match(picker, /createDeviceLocationSession\(createBrowserDeviceLocation\(\)\)/);
  assert.doesNotMatch(picker, /navigator\.geolocation/);
  assert.doesNotMatch(
    source("packages/frontend/src/gear-up/GearUpShopDetailPage.tsx"),
    /google\.com\/maps|maps\.google/,
  );
  assert.match(rideBackend, /provider: "openstreetmap"/);
  assert.doesNotMatch(
    `${config}\n${container}\n${envExample}`,
    /GOOGLE_MAPS_API_KEY|RIDE_STATIC_MAP_PROVIDER/,
  );
  assert.equal(
    existsSync(
      new URL(
        "../apps/api/src/modules/rides/infrastructure/google-ride-static-map-provider.ts",
        import.meta.url,
      ),
    ),
    false,
  );
  assert.equal(
    existsSync(
      new URL(
        "../apps/api/src/modules/rides/infrastructure/stadia-ride-static-map-provider.ts",
        import.meta.url,
      ),
    ),
    false,
  );
});
