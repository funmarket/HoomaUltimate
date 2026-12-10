import type { Map as MapLibreMap } from "maplibre-gl";
import { osmRasterSourceId } from "./osm-raster-style";

/** Source metadata is not a loaded tile. Wait for the initial tile batch to settle. */
export function observeOsmMapFailure(map: MapLibreMap, fail: () => void) {
  let requestedRasterTile = false;
  let loadedRasterTile = false;

  map.on("sourcedataloading", (event) => {
    if (event.sourceId === osmRasterSourceId && event.tile) requestedRasterTile = true;
  });
  map.on("sourcedata", (event) => {
    if (event.sourceId === osmRasterSourceId && event.tile) loadedRasterTile = true;
  });
  map.on("error", (event) => {
    if (event && typeof event === "object" && "tile" in event) requestedRasterTile = true;
    else fail();
  });
  map.on("idle", () => {
    if (requestedRasterTile && !loadedRasterTile) fail();
  });
}
