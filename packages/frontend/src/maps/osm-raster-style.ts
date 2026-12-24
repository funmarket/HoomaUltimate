import { setWorkerUrl, type MapOptions, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

setWorkerUrl(workerUrl);

export const osmMapOptions = {
  // The credit is drawn under each map box by OsmCredit.
  attributionControl: false,
  cooperativeGestures: true,
} satisfies Partial<MapOptions>;

export const tileFreeRouteStyle: StyleSpecification = { version: 8, sources: {}, layers: [] };

export const osmRasterSourceId = "openstreetmap";

export const osmRasterStyle: StyleSpecification = {
  version: 8,
  sources: {
    [osmRasterSourceId]: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    },
  },
  layers: [{ id: "openstreetmap-raster", type: "raster", source: osmRasterSourceId }],
};
